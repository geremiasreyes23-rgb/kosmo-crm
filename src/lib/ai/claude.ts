import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import type { crmTools } from "./crmTools";
import { GroqError, groqAssistant, groqJson, type GroqTool } from "./groq";

/** Proveedor según la clave configurada; Claude tiene prioridad. */
export function aiProvider(): "claude" | "groq" | null {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  return process.env.GROQ_API_KEY ? "groq" : null;
}

type TextMessage = { role: "user" | "assistant"; content: string };

// Timeout corto: hay una persona (o el scheduler) esperando la respuesta.
const claude = new Anthropic({ timeout: 60_000, maxRetries: 1 });

/** Parámetros comunes a las llamadas a Claude. `fallbacks` reintenta con otro
 * modelo si los filtros de seguridad rechazan la petición. */
const CLAUDE_PARAMS = {
  model: "claude-opus-5-6",
  max_tokens: 16000,
  output_config: { effort: "low" },
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} satisfies Partial<Anthropic.Beta.MessageCreateParamsNonStreaming>;

function textOf(message: Anthropic.Beta.BetaMessage): string {
  return message.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
}

/** Pide una respuesta que cumple `schema`. Devuelve null si el modelo no
 * completó una respuesta válida; los errores de la API se lanzan. */
export async function askJson<T>(
  system: string,
  messages: TextMessage[],
  schema: Record<string, unknown>
): Promise<T | null> {
  if (aiProvider() === "groq") return groqJson<T>(system, messages, schema);
  const message = await claude.beta.messages.create({
    ...CLAUDE_PARAMS,
    output_config: { ...CLAUDE_PARAMS.output_config, format: { type: "json_schema", schema } },
    system,
    messages,
  });
  // El esquema solo está garantizado cuando la respuesta terminó normalmente.
  return message.stop_reason === "end_turn" ? (JSON.parse(textOf(message)) as T) : null;
}

/** Conversa y usa las herramientas del CRM. Devuelve null si no terminó. */
export async function askWithTools(
  system: string,
  messages: TextMessage[],
  tools: Awaited<ReturnType<typeof crmTools>>
): Promise<string | null> {
  if (aiProvider() === "groq") return groqAssistant(system, messages, tools as unknown as GroqTool[]);
  const message = await claude.beta.messages.toolRunner({
    ...CLAUDE_PARAMS,
    thread: false, // la conversación no se guarda en los servidores del proveedor entre turnos
    max_iterations: 12,
    system,
    messages,
    tools,
  });
  return message.stop_reason === "end_turn" ? textOf(message) || null : null;
}

/** Mensaje para el usuario; el detalle técnico queda en el log del servidor. */
export function aiErrorMessage(err: unknown): string {
  console.error("[ia]", err);
  if (err instanceof GroqError && err.status === 429) return "Se alcanzó el límite del plan gratuito de IA. Espera unos minutos; si sigue igual, vuelve mañana.";
  if (err instanceof GroqError && err.status !== 401 && err.status !== 403) return "La IA no pudo responder. Intenta de nuevo.";
  if (err instanceof TypeError || (err instanceof DOMException && err.name === "TimeoutError")) return "No se pudo conectar con la IA. Intenta de nuevo.";
  if (err instanceof Anthropic.RateLimitError) return "La IA está ocupada en este momento. Intenta de nuevo en un minuto.";
  if (err instanceof Anthropic.APIConnectionError) return "No se pudo conectar con la IA. Intenta de nuevo.";
  if (err instanceof Anthropic.APIError && err.status !== 401 && err.status !== 403) return "La IA no pudo responder. Intenta de nuevo.";
  return "La IA no está disponible. Pide al administrador que revise la clave configurada.";
}
