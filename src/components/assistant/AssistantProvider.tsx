"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { askAssistantAction, type ChatTurn } from "@/app/(app)/ai/actions";
import type { Turn } from "./AssistantChat";

export const NETWORK_ERROR = "No se pudo conectar con el servidor. Intenta de nuevo.";

// Solo texto y rol: la lista de cambios hechos es de la interfaz. Un turno
// que falló deja dos mensajes seguidos del usuario, y la API los acepta.
export const plain = (list: Turn[]): ChatTurn[] => list.map(({ role, text }) => ({ role, text }));

interface AssistantState {
  turns: Turn[];
  busy: boolean;
  error: string | null;
  ask: (text: string) => Promise<void>;
  reset: () => void;
}

const AssistantContext = createContext<AssistantState | null>(null);

/** null si el usuario no tiene acceso al asistente. */
export const useAssistant = () => useContext(AssistantContext);

/** Una sola conversación para la burbuja y la página: sigue viva al navegar. */
export function AssistantProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  async function ask(text: string) {
    if (busy) return;
    const next: Turn[] = [...turns, { role: "user", text }];
    setTurns(next);
    setBusy(true);
    setError(null);
    try {
      const result = await askAssistantAction(plain(next), {
        path: pathname,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (result.reply) setTurns([...next, { role: "assistant", text: result.reply, done: result.done }]);
      else {
        const made = result.done.length ? ` Cambios que sí se hicieron: ${result.done.join("; ")}.` : "";
        setError((result.error ?? NETWORK_ERROR) + made);
      }
      // Si la persona ya cambió de pantalla mientras esperaba, no se la mueve.
      if (result.openPath && pathRef.current === pathname) router.push(result.openPath);
      if (result.done.length) router.refresh();
    } catch {
      setError(`${NETWORK_ERROR} Revisa el CRM antes de repetir la petición: puede que algún cambio se haya hecho.`);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setTurns([]);
    setError(null);
  }

  return <AssistantContext.Provider value={enabled ? { turns, busy, error, ask, reset } : null}>{children}</AssistantContext.Provider>;
}
