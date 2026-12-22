import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

registerHooks({
  resolve: (specifier, context, next) => next(specifier === "server-only" ? "node:path" : specifier, context),
});

test("espera ante un 429, rechaza argumentos inválidos y ejecuta la herramienta corregida", async () => {
  const requests: { messages: { role: string; content: string }[] }[] = [];
  const call = (args: object) => ({
    finish_reason: "tool_calls",
    message: { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "crear", arguments: JSON.stringify(args) } }] },
  });
  const replies = [
    null, // 429
    call({ titulo: "Llamar", prioridad: "MUY ALTA" }),
    call({ titulo: "Llamar", prioridad: "HIGH", leadId: null }),
    { finish_reason: "stop", message: { content: " Listo " } },
  ];
  const api = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    const choice = replies[requests.length - 1];
    if (!choice) return void res.writeHead(429, { "retry-after": "0.01" }).end("limite");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [choice] }));
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  process.env.GROQ_API_KEY = "test";
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

  try {
    const { groqAssistant } = await import("./groq");
    const runs: unknown[] = [];
    const reply = await groqAssistant("s", [{ role: "user", content: "crea" }], [
      {
        name: "crear",
        input_schema: {
          properties: { titulo: { type: "string" }, leadId: { type: "string" }, prioridad: { type: "string", enum: ["LOW", "HIGH"] } },
          required: ["titulo", "prioridad"],
        },
        run: (input: unknown) => {
          runs.push(input);
          return '{"ok":true}';
        },
      },
    ]);
    assert.equal(reply, "Listo");
    assert.equal(requests.length, 4);
    assert.match(requests[2].messages.at(-1)!.content, /Valor no válido en \\"prioridad\\"/);
    assert.deepEqual(runs, [{ titulo: "Llamar", prioridad: "HIGH" }]);
  } finally {
    api.close();
  }
});
