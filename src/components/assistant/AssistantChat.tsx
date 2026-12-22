"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { cn } from "@/lib/utils";
import { ASSISTANT_NAME } from "@/lib/ai/persona";
import type { ChatTurn } from "@/app/(app)/ai/actions";
import { OrbiAvatar } from "./OrbiAvatar";

export type Turn = ChatTurn & { done?: string[] };

/** Mensajes y caja de texto. La usan la página de Orbi, la burbuja y la demo. */
export function AssistantChat({
  label,
  placeholder,
  turns,
  busy,
  error,
  empty,
  onSend,
  autoFocus = false,
}: {
  label: string;
  placeholder: string;
  turns: Turn[];
  busy: boolean;
  error: string | null;
  empty: ReactNode;
  onSend: (text: string) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [turns, busy, error]);

  function submit() {
    if (!text.trim() || busy) return;
    onSend(text.trim());
    setText("");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} role="log" aria-label={label} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {turns.length === 0 && empty}
        {turns.map((t, i) => (
          <div key={i} className={cn("flex gap-2", t.role === "user" ? "justify-end" : "justify-start")}>
            {t.role === "assistant" && <OrbiAvatar size={28} className="mt-1" />}
            <div
              className={cn(
                "max-w-[80%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-sm",
                t.role === "user" ? "bg-[var(--brand-500)] text-white" : "bg-[var(--surface-sunken)] text-[var(--ink-primary)]"
              )}
            >
              {t.text}
              {t.done && t.done.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-[var(--border-hairline)] pt-2 text-xs text-[var(--status-good)]">
                  {t.done.map((d, j) => (
                    <li key={j} className="flex items-start gap-1.5">
                      <CheckCircle2 size={14} className="mt-px shrink-0" aria-hidden /> {d}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-[var(--ink-muted)]">
            <OrbiAvatar size={28} busy /> {ASSISTANT_NAME} está trabajando…
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-[var(--status-critical-bg)] px-3 py-2 text-sm text-[var(--status-critical)]">
            {error}
          </p>
        )}
      </div>
      <form
        className="flex items-end gap-2 border-t border-[var(--border-hairline)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea
          aria-label={placeholder}
          placeholder={placeholder}
          rows={2}
          maxLength={4000}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <Button type="submit" aria-label="Enviar" className="px-3" disabled={busy || !text.trim()}>
          <Send size={16} aria-hidden />
        </Button>
      </form>
    </div>
  );
}
