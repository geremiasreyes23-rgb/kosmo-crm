import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

// "server-only" lo resuelve Next al compilar; fuera de Next no existe.
registerHooks({
  resolve: (specifier, context, next) => next(specifier === "server-only" ? "node:path" : specifier, context),
});

test("crea la tarea, no envía datos personales y omite respuestas incompletas", async () => {
  const requests: string[] = [];
  const plan = { title: "Llamar", reason: "Sin contacto", message: "Hola {nombre}", priority: "HIGH", dueInDays: 2 };
  const api = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push(body);
    const complete = requests.length === 1;
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-6",
        content: [{ type: "text", text: complete ? JSON.stringify(plan) : '{"title":' }],
        stop_reason: complete ? "end_turn" : "max_tokens",
        usage: { input_tokens: 1, output_tokens: 1 },
      })
    );
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  process.env.ANTHROPIC_API_KEY = "test";
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

  const now = new Date("2026-12-21T12:00:00Z");
  const old = new Date("2026-12-01T12:00:00Z");
  const lead = (id: string, firstName: string) => ({
    id,
    firstName,
    lastName: "Apellido",
    createdAt: old,
    lastContactAt: null,
    preferredLanguage: null,
    stage: { name: "Nuevo" },
    source: null,
    interestedLine: null,
    activities: [{ type: "CALL", occurredAt: old }],
    agent: { user: { id: "u1" } },
  });
  const tasks: { leadId: string; description: string; dueDate: Date }[] = [];
  const notifications: { userId: string }[] = [];
  let excluded: string[] = [];
  Object.assign(globalThis, {
    prisma: {
      lead: {
        findMany: async (q: { where: { id: { notIn: string[] } } }) => {
          excluded = q.where.id.notIn;
          return [lead("l1", "Yolanda"), lead("l2", "Ramiro")].filter((l) => !excluded.includes(l.id) && !tasks.some((t) => t.leadId === l.id));
        },
      },
      task: { create: async ({ data }: { data: (typeof tasks)[number] }) => void tasks.push(data) },
      notification: {
        create: async ({ data }: { data: { userId: string } }) => {
          notifications.push(data);
          return { id: "n1", isRead: false, createdAt: now, ...data };
        },
      },
    },
  });

  try {
    const { scanAiFollowUps } = await import("./followUpScan");
    await Promise.all([scanAiFollowUps(now, 3), scanAiFollowUps(now, 3)]); // el segundo no debe solaparse
    await scanAiFollowUps(now, 3);

    assert.equal(requests.length, 2);
    assert.ok(requests.every((r) => !/Yolanda|Ramiro|Apellido/.test(r)));
    assert.equal(tasks.length, 1);
    assert.match(tasks[0].description, /Hola Yolanda/);
    assert.equal(tasks[0].dueDate.toISOString(), "2026-12-23T12:00:00.000Z");
    assert.equal(notifications[0].userId, "u1");
    assert.deepEqual(excluded, ["l2"]);
  } finally {
    api.close();
  }
});
