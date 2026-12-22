import "server-only";

import { createHash } from "crypto";
import { cookies } from "next/headers";
import type { User } from "@prisma/client";
import { renderSVG } from "uqr";
import { prisma } from "@/lib/db";
import { decryptSensitiveValue, encryptSensitiveValue } from "@/lib/sensitiveData";
import { generateTotpSecret, matchTotp } from "@/lib/totp";

/**
 * Verificación en dos pasos. Tras validar la contraseña no se crea sesión: se
 * guarda un pase cifrado y autenticado (AES-GCM) en una cookie de 10 minutos.
 * La sesión nace solo cuando se confirma el código.
 */
const PENDING_COOKIE = "kosmo_login";
const PENDING_TTL_S = 10 * 60;
const ISSUER = "Kosmo Spaces";
const RECOVERY_CODES = 8;

interface PendingLogin {
  purpose: "login-2fa";
  userId: string;
  expiresAt: number;
  /** Cambiar la contraseña anula los pases emitidos antes. */
  passwordHash: string;
  /** Clave nueva por confirmar: primera vez, o teléfono nuevo. */
  newSecret?: string;
  /** Código de respaldo que autoriza a reemplazar el teléfono. */
  recoveryHash?: string;
}

export interface TwoFactorSetup {
  qr: string;
  key: string;
}

const hashRecovery = (code: string) => createHash("sha256").update(code).digest("hex");
const normalizeRecovery = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, "");

async function savePending(user: User, extra: Pick<PendingLogin, "newSecret" | "recoveryHash"> = {}) {
  const pending: PendingLogin = {
    purpose: "login-2fa",
    userId: user.id,
    expiresAt: Date.now() + PENDING_TTL_S * 1000,
    passwordHash: user.passwordHash,
    ...extra,
  };
  (await cookies()).set(PENDING_COOKIE, encryptSensitiveValue(JSON.stringify(pending)), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/login",
    maxAge: PENDING_TTL_S,
  });
}

export async function clearPendingLogin() {
  (await cookies()).set(PENDING_COOKIE, "", { path: "/login", maxAge: 0 });
}

/** Usuario que ya validó su contraseña y espera el código, o null. */
export async function readPendingLogin(): Promise<{ user: User; pending: PendingLogin } | null> {
  const raw = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!raw) return null;
  try {
    const pending = JSON.parse(decryptSensitiveValue(raw)) as PendingLogin;
    if (pending.purpose !== "login-2fa" || pending.expiresAt < Date.now()) return null;
    const user = await prisma.user.findUnique({ where: { id: pending.userId } });
    return user && user.status === "ACTIVE" && user.passwordHash === pending.passwordHash ? { user, pending } : null;
  } catch {
    return null;
  }
}

async function startSetup(user: User, recoveryHash?: string): Promise<TwoFactorSetup> {
  const key = generateTotpSecret();
  await savePending(user, { newSecret: key, recoveryHash });
  const label = `${encodeURIComponent(ISSUER)}:${encodeURIComponent(user.email)}`;
  const svg = renderSVG(`otpauth://totp/${label}?secret=${key}&issuer=${encodeURIComponent(ISSUER)}`, { border: 2 });
  return { qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, key };
}

/** Contraseña correcta: pide el código, o la configuración si es la primera vez. */
export async function beginTwoFactor(user: User): Promise<TwoFactorSetup | null> {
  if (!user.totpSecret) return startSetup(user);
  await savePending(user);
  return null;
}

export type TwoFactorCheck =
  | { status: "invalid" }
  | { status: "setup"; setup: TwoFactorSetup }
  | { status: "ok"; recoveryCodes?: string[] };

export async function checkTwoFactor({ user, pending }: { user: User; pending: PendingLogin }, input: string): Promise<TwoFactorCheck> {
  const code = input.replace(/\s/g, "");

  if (pending.newSecret) {
    const step = matchTotp(pending.newSecret, code);
    if (step === null) return { status: "invalid" };
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, () => generateTotpSecret().slice(0, 12));
    // La condición evita que un pase viejo reemplace un teléfono ya configurado.
    const saved = await prisma.user.updateMany({
      where: {
        id: user.id,
        ...(pending.recoveryHash ? { recoveryCodeHashes: { has: pending.recoveryHash } } : { totpSecret: null }),
      },
      data: {
        totpSecret: encryptSensitiveValue(pending.newSecret),
        totpLastStep: step,
        recoveryCodeHashes: { set: recoveryCodes.map(hashRecovery) },
      },
    });
    if (saved.count === 0) return { status: "invalid" };
    return { status: "ok", recoveryCodes: recoveryCodes.map((c) => c.match(/.{4}/g)!.join("-")) };
  }

  if (!user.totpSecret) return { status: "invalid" };
  const step = matchTotp(decryptSensitiveValue(user.totpSecret), code);
  if (step !== null) {
    // Cada código sirve una sola vez, también si llegan dos peticiones a la vez.
    const used = await prisma.user.updateMany({
      where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    return used.count ? { status: "ok" } : { status: "invalid" };
  }

  // Un código de respaldo significa "perdí el teléfono": obliga a configurar
  // otro, y al confirmarlo se reemplazan todos los códigos de respaldo.
  const recoveryHash = hashRecovery(normalizeRecovery(code));
  if (user.recoveryCodeHashes.includes(recoveryHash)) return { status: "setup", setup: await startSetup(user, recoveryHash) };
  return { status: "invalid" };
}
