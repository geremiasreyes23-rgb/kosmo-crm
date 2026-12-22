"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { createSession, setSessionCookie, verifyPassword } from "@/lib/auth";
import { parseInternalAddress } from "@/lib/mail/config";
import { checkLoginRateLimit, recordFailedLoginAttempt, resetLoginRateLimit } from "@/lib/loginRateLimit";
import { beginTwoFactor, checkTwoFactor, clearPendingLogin, readPendingLogin, type TwoFactorSetup } from "@/lib/twoFactor";

export type LoginResult =
  | { ok: false; error: string }
  /** Contraseña correcta; falta el código. `setup` si es la primera vez. */
  | { ok: true; setup: TwoFactorSetup | null };

export type VerifyResult =
  | { ok: false; error: string }
  | { ok: true; step: "setup"; setup: TwoFactorSetup }
  | { ok: true; step: "done"; firstName: string; lastName: string; redirectTo: string; recoveryCodes?: string[] };

/**
 * Acepta como identificador de login TANTO el correo real (User.email, lo de
 * siempre) COMO la dirección de correo interno (usuario@<dominio interno>) —
 * a pedido explícito, para que alguien también pueda entrar con su dirección
 * @empresa.internal. Ninguna cuenta ni contraseña nueva: el InternalMailbox
 * nunca tiene credenciales propias, solo resuelve a QUÉ User pertenece, y de
 * ahí en adelante sigue exactamente el mismo flujo (misma contraseña, mismo
 * chequeo de estado ACTIVE) que si hubiera entrado con su correo real.
 *
 * Se busca primero por dirección interna usando el dominio CON EL QUE se
 * emitió esa fila (InternalMailbox.domainAtCreation), no el dominio "actual"
 * — así sigue funcionando aunque INTERNAL_EMAIL_DOMAIN cambie después (ver
 * src/lib/mail/config.ts). Si no matchea ninguna dirección interna, se cae
 * al lookup de siempre por correo real — un correo real nunca coincide con
 * un domainAtCreation interno, así que no hay ambigüedad entre los dos.
 */
async function resolveLoginUser(identifier: string) {
  const parsed = parseInternalAddress(identifier);
  if (parsed) {
    const mailbox = await prisma.internalMailbox.findUnique({
      where: { localPart_domainAtCreation: { localPart: parsed.localPart, domainAtCreation: parsed.domain } },
      include: { user: true },
    });
    if (mailbox) return mailbox.user;
  }
  return prisma.user.findUnique({ where: { email: identifier } });
}

/** IP del cliente a partir de los headers que pone el proxy — Railway (y
 * cualquier proxy estándar) agrega `x-forwarded-for` con la cadena de IPs,
 * la primera es la del cliente real. Sin proxy (dev local) no hay header,
 * así que se cae a un valor fijo — sigue sirviendo para frenar fuerza bruta
 * local, solo que ahí todos los intentos comparten un mismo balde. */
async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return h.get("x-real-ip") ?? "local";
}

function rateLimitError(ip: string, identifier: string): { ok: false; error: string } | null {
  const rateLimit = checkLoginRateLimit(ip, identifier);
  if (rateLimit.allowed) return null;
  const minutes = Math.ceil((rateLimit.retryAfterSeconds ?? 0) / 60);
  return {
    ok: false,
    error: `Demasiados intentos. Espera ${minutes} ${minutes === 1 ? "minuto" : "minutos"} antes de volver a intentarlo.`,
  };
}

export async function loginAction(email: string, password: string): Promise<LoginResult> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return { ok: false, error: "Ingresa tu correo y contraseña." };
  }

  const ip = await clientIp();
  const blocked = rateLimitError(ip, normalizedEmail);
  if (blocked) return blocked;

  const user = await resolveLoginUser(normalizedEmail);

  // Mensaje genérico a propósito tanto si el correo no existe como si el
  // usuario está desactivado — no revelamos cuál de las dos cosas pasó.
  if (!user || user.status !== "ACTIVE") {
    recordFailedLoginAttempt(ip, normalizedEmail);
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    recordFailedLoginAttempt(ip, normalizedEmail);
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }

  resetLoginRateLimit(ip, normalizedEmail);
  return { ok: true, setup: await beginTwoFactor(user) };
}

/** Segundo paso: código del autenticador o código de respaldo. */
export async function verifyCodeAction(code: string): Promise<VerifyResult> {
  const login = await readPendingLogin();
  if (!login) return { ok: false, error: "Pasó demasiado tiempo. Vuelve a empezar con tu contraseña." };
  const { user } = login;

  // Se limita por usuario y no por IP: la IP viene de un header que se puede falsear.
  const bucket = `2fa:${user.id}`;
  const blocked = rateLimitError(bucket, "code");
  if (blocked) return blocked;

  // Se cuenta antes de comprobar, para que varias peticiones a la vez no se salten el límite.
  recordFailedLoginAttempt(bucket, "code");
  const result = await checkTwoFactor(login, String(code).slice(0, 40));
  if (result.status === "invalid") {
    return { ok: false, error: "Código incorrecto o ya usado. Espera al siguiente e intenta de nuevo." };
  }
  resetLoginRateLimit(bucket, "code");
  if (result.status === "setup") return { ok: true, step: "setup", setup: result.setup };

  await clearPendingLogin();
  const userAgent = (await headers()).get("user-agent") ?? undefined;
  const token = await createSession(user.id, userAgent);
  await setSessionCookie(token);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  // Ya NO redirigimos acá — se lo dejamos al cliente, que primero muestra la
  // animación de bienvenida (esfera al centro + nombre) y navega él mismo
  // cuando termina (ver login/page.tsx). La sesión ya quedó creada arriba,
  // así que la ruta de destino ya la va a ver autenticada cuando llegue.
  return {
    ok: true,
    step: "done",
    recoveryCodes: result.recoveryCodes,
    firstName: user.firstName,
    lastName: user.lastName,
    redirectTo: user.mustChangePassword ? "/change-password" : "/dashboard",
  };
}
