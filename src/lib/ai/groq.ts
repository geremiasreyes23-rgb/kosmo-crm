import "server-only";

/** Proveedor gratuito (plan Free de Groq, API compatible con OpenAI). */
const BASE_URL = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";
const MODEL = "openai/gpt-oss-120b";
const MAX_STEPS = 10;
const MAX_WAIT_S = 30;

interface ToolCall {
  id: string;
  function: { name: string; arguments: string };
}
type GroqMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export class GroqError extends Error {
  constructor(readonly status: number, body: string) {
    super(`Groq ${status}: ${body.slice(0, 500)}`);
  }
}

/** El plan gratuito limita tokens por minuto, y una petición de varios pasos
 * puede alcanzarlo: se espera lo que indique Groq, si es poco. */
async function complete(body: Record<string, unknown>) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({ model: MODEL, reasoning_effort: "low", include_reasoning: false, max_completion_tokens: 2000, ...body }),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        choices: { finish_reason: string; message: { content: string | null; tool_calls?: ToolCall[] } }[];
      };
      return data.choices[0];
    }
    const wait = Number(res.headers.get("retry-after") ?? NaN);
    if (res.status !== 429 || !(wait <= MAX_WAIT_S) || attempt >= 3) throw new GroqError(res.status, await res.text());
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
}

export async function groqJson<T>(
  system: string,
  messages: { role: "user" | "assistant"; content: string }[],
  schema: Record<string, unknown>
): Promise<T | null> {
  const choice = await complete({
    messages: [{ role: "system", content: system }, ...messages],
    response_format: { type: "json_schema", json_schema: { name: "respuesta", strict: true, schema } },
  });
  return choice.finish_reason === "stop" && choice.message.content ? (JSON.parse(choice.message.content) as T) : null;
}

/** Lo que se usa de las herramientas de crmTools.ts. */
export interface GroqTool {
  name: string;
  description?: string;
  input_schema: { properties?: unknown; required?: readonly string[] | string[] | null };
  run: (input: never) => unknown;
}

/** Ejecuta una herramienta con argumentos que el modelo pudo escribir mal:
 * se validan contra el esquema y el error vuelve al modelo para que corrija. */
async function runTool(tools: GroqTool[], call: ToolCall): Promise<string> {
  try {
    const tool = tools.find((t) => t.name === call.function.name);
    if (!tool) throw new Error("Esa herramienta no existe.");
    const properties = (tool.input_schema.properties ?? {}) as Record<string, { type: string; enum?: string[] } | undefined>;
    const raw = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
    // Los opcionales sin valor llegan a veces como null o "".
    const args = Object.fromEntries(Object.entries(raw ?? {}).filter(([, v]) => v !== null && v !== ""));
    for (const key of tool.input_schema.required ?? []) if (!(key in args)) throw new Error(`Falta "${key}".`);
    for (const [key, value] of Object.entries(args)) {
      const def = properties[key];
      const ok = def && (def.type === "integer" ? Number.isInteger(value) : typeof value === def.type) && (!def.enum || def.enum.includes(value as string));
      if (!ok) throw new Error(`Valor no válido en "${key}".`);
    }
    return await (tool.run as (input: unknown) => Promise<string>)(args);
  } catch (err) {
    return JSON.stringify({ ok: false, error: err instanceof Error ? err.message.slice(0, 300) : "Error" });
  }
}

/** Conversación con herramientas. Devuelve null si no terminó. */
export async function groqAssistant(
  system: string,
  history: { role: "user" | "assistant"; content: string }[],
  tools: GroqTool[]
): Promise<string | null> {
  const messages: GroqMessage[] = [{ role: "system", content: system }, ...history];
  const definitions = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));
  for (let step = 0; step < MAX_STEPS; step++) {
    const { finish_reason, message } = await complete({ messages, ...(definitions.length ? { tools: definitions } : {}) });
    if (finish_reason === "length") return null;
    if (!message.tool_calls?.length) return message.content?.trim() || null;
    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: message.tool_calls });
    for (const call of message.tool_calls) messages.push({ role: "tool", tool_call_id: call.id, content: await runTool(tools, call) });
  }
  return null;
}
