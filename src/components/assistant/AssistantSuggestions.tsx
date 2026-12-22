"use client";

import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ASSISTANT_NAME } from "@/lib/ai/persona";
import { useAssistant } from "./AssistantProvider";

const GENERAL = [
  "¿Qué tengo pendiente hoy?",
  "¿Qué leads llevan más de 7 días sin contacto?",
  "¿Cómo va el negocio este mes?",
];
const RECORD = ["Crea una tarea para darle seguimiento mañana", "Agrega una nota a esta ficha", ...GENERAL.slice(0, 1)];

/** Saludo y primeras ideas; en la ficha de un lead o cliente hablan de esa ficha. */
export function AssistantSuggestions() {
  const assistant = useAssistant();
  const onRecord = /^\/(leads|clients)\/[^/]+$/.test(usePathname());
  if (!assistant) return null;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="mb-1 text-sm text-[var(--ink-secondary)]">
        Hola, soy {ASSISTANT_NAME}. Consulto y actualizo tus leads, tareas y citas, y te llevo a cualquier pantalla. ¿Por dónde empezamos?
      </p>
      {(onRecord ? RECORD : GENERAL).map((s) => (
        <Button key={s} variant="secondary" size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={assistant.busy} onClick={() => assistant.ask(s)}>
          {s}
        </Button>
      ))}
    </div>
  );
}
