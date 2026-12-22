import "server-only";

import type { TaskPriority } from "@prisma/client";
import { prisma } from "@/lib/db";
import { notifyUser } from "@/lib/notify";
import { aiProvider, askJson } from "./claude";
import { ASSISTANT_NAME } from "./persona";

const LEADS_PER_SCAN = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

interface FollowUpPlan {
  title: string;
  reason: string;
  message: string;
  priority: TaskPriority;
  dueInDays: number;
}

const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Tarea concreta para el vendedor, máximo 80 caracteres" },
    reason: { type: "string", description: "Por qué conviene hacerlo ahora, una frase" },
    message: { type: "string", description: "Mensaje listo para enviar al lead, en su idioma preferido. Usa {nombre} donde vaya su nombre" },
    priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] },
    dueInDays: { type: "integer", description: "Días para hacer la tarea, de 1 a 7" },
  },
  required: ["title", "reason", "message", "priority", "dueInDays"],
  additionalProperties: false,
};

const SYSTEM = `Eres el asistente de seguimiento de una agencia de seguros en Estados Unidos (Medicare Advantage, Obamacare, Family Heritage).
Recibes datos comerciales de un lead sin contacto reciente y propones la siguiente tarea del vendedor.
Escribe la tarea y el motivo en español. No prometas precios, beneficios, cobertura ni elegibilidad, y no pidas datos médicos, SSN ni datos bancarios en el mensaje.`;

// shortcut: se olvida al reiniciar el server; guardar en base si algún lead falla de forma repetida.
const skippedLeadIds = new Set<string>();
let running = false;

/** Crea con IA la tarea de seguimiento de los leads abiertos que llevan
 * `days` días sin contacto, actividad ni tarea nueva. A la IA solo viajan datos
 * comerciales: nunca nombre, contacto, fecha de nacimiento, salud ni notas. */
export async function scanAiFollowUps(now: Date, days: number) {
  if (!aiProvider()) return;
  if (running) return; // un ciclo lento no debe solaparse con el siguiente y duplicar tareas
  running = true;
  try {
    const threshold = new Date(now.getTime() - days * DAY_MS);
    const leads = await prisma.lead.findMany({
      where: {
        id: { notIn: [...skippedLeadIds] },
        convertedAt: null,
        createdAt: { lt: threshold },
        OR: [{ lastContactAt: null }, { lastContactAt: { lt: threshold } }],
        stage: { isWon: false, isLost: false },
        agent: { user: { status: "ACTIVE" } },
        activities: { none: { occurredAt: { gte: threshold } } },
        tasks: { none: { OR: [{ status: { in: ["PENDING", "IN_PROGRESS"] } }, { createdAt: { gte: threshold } }] } },
        appointments: { none: { startsAt: { gte: now }, status: { in: ["SCHEDULED", "CONFIRMED"] } } },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        lastContactAt: true,
        preferredLanguage: true,
        stage: { select: { name: true } },
        source: { select: { name: true } },
        interestedLine: { select: { name: true } },
        activities: { orderBy: { occurredAt: "desc" }, take: 5, select: { type: true, occurredAt: true } },
        agent: { select: { user: { select: { id: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: LEADS_PER_SCAN,
    });

    const daysAgo = (d: Date) => Math.floor((now.getTime() - d.getTime()) / DAY_MS);
    for (const lead of leads) {
      const userId = lead.agent?.user?.id;
      if (!userId) continue;

      const plan = await askJson<FollowUpPlan>(
        SYSTEM,
        [
          {
            role: "user",
            content: JSON.stringify({
              etapa: lead.stage.name,
              linea: lead.interestedLine?.name ?? null,
              origen: lead.source?.name ?? null,
              idioma: lead.preferredLanguage ?? "Español",
              diasDesdeCreacion: daysAgo(lead.createdAt),
              diasDesdeUltimoContacto: lead.lastContactAt ? daysAgo(lead.lastContactAt) : null,
              actividades: lead.activities.map((a) => ({ tipo: a.type, haceDias: daysAgo(a.occurredAt) })),
            }),
          },
        ],
        SCHEMA
      );
      if (!plan) {
        skippedLeadIds.add(lead.id);
        continue;
      }

      await prisma.task.create({
        data: {
          title: plan.title,
          description: `${plan.reason}\n\nMensaje sugerido por ${ASSISTANT_NAME} (revísalo antes de enviarlo):\n${plan.message.replaceAll("{nombre}", () => lead.firstName)}`,
          assignedToId: userId,
          leadId: lead.id,
          priority: plan.priority,
          dueDate: new Date(now.getTime() + Math.min(7, Math.max(1, plan.dueInDays)) * DAY_MS),
        },
      });
      await notifyUser({
        userId,
        type: "ai_followup",
        title: `Seguimiento sugerido por ${ASSISTANT_NAME}`,
        message: `${lead.firstName} ${lead.lastName}: ${plan.title}`,
        relatedEntityType: "Lead",
        relatedEntityId: lead.id,
      });
    }
  } finally {
    running = false;
  }
}
