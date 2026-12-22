"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ASSISTANT_NAME, ASSISTANT_TAGLINE } from "@/lib/ai/persona";
import { AssistantChat } from "./AssistantChat";
import { AssistantSuggestions } from "./AssistantSuggestions";
import { useAssistant } from "./AssistantProvider";
import { OrbiAvatar } from "./OrbiAvatar";

const iconButton =
  "rounded-lg p-2 text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50";

/** Burbuja flotante presente en todas las pantallas, salvo en la de Orbi. */
export function AssistantBubble() {
  const assistant = useAssistant();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  if (!assistant || pathname === "/ai") return null;

  // En Mensajes la caja de escribir ocupa la esquina inferior derecha.
  const raised = pathname.startsWith("/messages");
  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <>
      {open && (
        <section
          aria-label={`Chat con ${ASSISTANT_NAME}`}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className={cn(
            "animate-kosmo-fade-in-up fixed right-4 z-40 flex h-[min(36rem,calc(100dvh-11rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-2xl",
            raised ? "bottom-40" : "bottom-20"
          )}
        >
          <header className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
            <OrbiAvatar size={36} busy={assistant.busy} />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">{ASSISTANT_NAME}</h2>
              <p className="text-xs text-[var(--ink-muted)]">{ASSISTANT_TAGLINE}</p>
            </div>
            <button type="button" aria-label="Nueva conversación" title="Nueva conversación" className={iconButton} disabled={assistant.busy} onClick={assistant.reset}>
              <RotateCcw size={16} aria-hidden />
            </button>
            <button type="button" aria-label="Cerrar" className={iconButton} onClick={close}>
              <X size={18} aria-hidden />
            </button>
          </header>
          <AssistantChat
            label={`Conversación con ${ASSISTANT_NAME}`}
            placeholder={`Pídele algo a ${ASSISTANT_NAME}`}
            turns={assistant.turns}
            busy={assistant.busy}
            error={assistant.error}
            onSend={assistant.ask}
            empty={<AssistantSuggestions />}
            autoFocus
          />
        </section>
      )}
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? `Cerrar ${ASSISTANT_NAME}` : `Abrir ${ASSISTANT_NAME}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "fixed right-4 z-40 rounded-full shadow-lg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-500)] active:scale-95",
          raised ? "bottom-24" : "bottom-4"
        )}
      >
        <OrbiAvatar size={52} busy={assistant.busy} />
      </button>
    </>
  );
}
