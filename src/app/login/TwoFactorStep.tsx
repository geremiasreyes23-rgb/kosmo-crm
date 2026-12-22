"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";
import { verifyCodeAction, type VerifyResult } from "./actions";
import type { TwoFactorSetup } from "@/lib/twoFactor";

const primaryButton =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-medium text-[#0a0a1f] transition-colors hover:bg-white/90 disabled:opacity-60";
const linkButton = "w-full text-center text-xs text-white/60 underline-offset-2 hover:text-white hover:underline";

type Verified = Extract<VerifyResult, { ok: true; step: "done" }>;

/** Segundo paso del login: configurar el autenticador, escribir el código y,
 * la primera vez, guardar los códigos de respaldo. */
export function TwoFactorStep({
  initialSetup,
  onDone,
  onRestart,
}: {
  initialSetup: TwoFactorSetup | null;
  onDone: (result: Verified) => void;
  onRestart: () => void;
}) {
  const [setup, setSetup] = useState(initialSetup);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [verified, setVerified] = useState<Verified | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await verifyCodeAction(code);
      setCode("");
      if (!result.ok) setError(result.error);
      else if (result.step === "setup") {
        setSetup(result.setup);
        setRecovery(false);
      } else if (result.recoveryCodes) setVerified(result);
      else return onDone(result);
    } catch {
      setError("No se pudo conectar. Intenta de nuevo.");
    }
    setPending(false);
  }

  if (verified) {
    const codes = verified.recoveryCodes!;
    return (
      <div className="animate-kosmo-slide-down-in space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-white">Guarda tus códigos de respaldo</h1>
          <p className="text-sm text-white/60">
            Si pierdes el teléfono, uno de estos códigos te deja configurar otro. No se vuelven a mostrar.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 rounded-lg border border-white/15 bg-white/[0.05] p-3 text-center font-mono text-xs text-white">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button
          type="button"
          className={linkButton}
          onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true))}
        >
          <span className="inline-flex items-center gap-1.5">
            {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? "Copiados" : "Copiar todos"}
          </span>
        </button>
        <button type="button" className={primaryButton} onClick={() => onDone(verified)}>
          Ya los guardé, continuar
        </button>
      </div>
    );
  }

  return (
    <form className="animate-kosmo-slide-down-in space-y-4" onSubmit={submit}>
      <div>
        <h1 className="text-lg font-semibold text-white">{setup ? "Protege tu cuenta" : "Verifica que eres tú"}</h1>
        <p className="text-sm text-white/60">
          {setup
            ? "Escanea este código con Kosmo Authenticator, u otra app de verificación, y escribe los 6 dígitos que aparecen."
            : recovery
              ? "Escribe uno de tus códigos de respaldo. Después configurarás el teléfono nuevo."
              : "Abre Kosmo Authenticator y escribe el código de 6 dígitos."}
        </p>
      </div>

      {setup && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Código QR para el autenticador" className="mx-auto h-48 w-48 rounded-xl bg-white p-1" />
          <p className="text-center text-xs text-white/60">
            ¿No tienes la app? Abre{" "}
            <a href="https://auth.kosmospaces.com" target="_blank" rel="noreferrer" className="font-medium text-white underline underline-offset-2">
              auth.kosmospaces.com
            </a>{" "}
            en tu teléfono.
          </p>
          <details className="text-xs text-white/60">
            <summary className="cursor-pointer text-center">No puedo escanearlo</summary>
            <p className="mt-2">Escribe esta clave en el autenticador:</p>
            <p className="mt-1 select-all break-all rounded-lg bg-white/[0.06] p-2 font-mono text-white">{setup.key.match(/.{4}/g)!.join(" ")}</p>
          </details>
        </>
      )}

      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-white/70">{recovery ? "Código de respaldo" : "Código de verificación"}</span>
        <input
          key={recovery ? "recovery" : "code"}
          type="text"
          name="code"
          value={code}
          onChange={(e) => setCode(recovery ? e.target.value : e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode={recovery ? "text" : "numeric"}
          autoComplete={recovery ? "off" : "one-time-code"}
          autoFocus
          required
          placeholder={recovery ? "XXXX-XXXX-XXXX" : "000000"}
          className="h-12 w-full rounded-lg border border-white/15 bg-white/[0.06] px-3 text-center font-mono text-xl tracking-[0.25em] text-white placeholder:text-white/25 outline-none transition-colors focus:border-white/40 focus:bg-white/[0.1]"
        />
      </label>

      {error && (
        <p role="alert" className="animate-kosmo-fade-in rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      <button type="submit" disabled={pending || (!recovery && code.length < 6)} className={primaryButton}>
        <ShieldCheck size={16} aria-hidden /> {pending ? "Verificando..." : "Verificar"}
      </button>
      {!setup && (
        <button
          type="button"
          className={linkButton}
          onClick={() => {
            setRecovery((v) => !v);
            setCode("");
            setError(null);
          }}
        >
          {recovery ? "Usar el código del autenticador" : "No tengo mi teléfono"}
        </button>
      )}
      <button type="button" className={linkButton} onClick={onRestart}>
        Volver a empezar
      </button>
    </form>
  );
}
