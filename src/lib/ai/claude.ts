import "server-only";

import Anthropic from "@anthropic-ai/sdk";

// Lee ANTHROPIC_API_KEY del entorno. Timeout corto: hay una persona (o el
// scheduler) esperando la respuesta.
export const claude = new Anthropic({ timeout: 60_000, maxRetries: 1 });

/** Sin clave, el Asistente IA funciona en modo demo. */
export const isDemo = () => !process.env.ANTHROPIC_API_KEY;

/** Parámetros comunes a todas las llamadas. `fallbacks` reintenta con otro
 * modelo si los filtros de seguridad rechazan la petición. */
export const CLAUDE_PARAMS = {
  model: "claude-opus-5-6",
  max_tokens: 16000,
  output_config: { effort: "low" },
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} satisfies Partial<Anthropic.Beta.MessageCreateParamsNonStreaming>;

export function textOf(message: Anthropic.Beta.BetaMessage): string {
  return message.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
}

/** Pide una respuesta que cumple `schema`. Devuelve null si el modelo no
 * completó una respuesta válida; los errores de la API se lanzan. */
export async function askJson<T>(
  system: string,
  messages: Anthropic.Beta.BetaMessageParam[],
  schema: Record<string, unknown>
): Promise<T | null> {
  const message = await claude.beta.messages.create({
    ...CLAUDE_PARAMS,
    output_config: { ...CLAUDE_PARAMS.output_config, format: { type: "json_schema", schema } },
    system,
    messages,
  });
  // El esquema solo está garantizado cuando la respuesta terminó normalmente.
  return message.stop_reason === "end_turn" ? (JSON.parse(textOf(message)) as T) : null;
}

/** Mensaje para el usuario; el detalle técnico queda en el log del servidor. */
export function aiErrorMessage(err: unknown): string {
  console.error("[ia]", err);
  if (err instanceof Anthropic.RateLimitError) return "La IA está ocupada en este momento. Intenta de nuevo en un minuto.";
  if (err instanceof Anthropic.APIConnectionError) return "No se pudo conectar con la IA. Intenta de nuevo.";
  if (err instanceof Anthropic.APIError && err.status !== 401 && err.status !== 403) return "La IA no pudo responder. Intenta de nuevo.";
  return "La IA no está disponible. Pide al administrador que revise ANTHROPIC_API_KEY.";
}
