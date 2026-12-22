import "server-only";

import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { SessionUser } from "@/lib/auth";
import { getUserVisibility } from "@/lib/visibility-server";
import { CRM_TABS, commonFieldKey, keysForPath } from "@/lib/visibility";
import { getLeadPipelineStages, getLeadsForUser } from "@/app/(app)/leads/data";
import { moveLeadStageAction } from "@/app/(app)/leads/actions";
import { getClientsForUser } from "@/app/(app)/clients/data";
import { getTasksForUser } from "@/app/(app)/tasks/data";
import { createTaskAction, updateTaskStatusAction } from "@/app/(app)/tasks/actions";
import { getDashboardSummary } from "@/app/(app)/dashboard/data";
import { getAppointmentsForUser } from "@/app/(app)/calendar/data";
import { createAppointmentAction } from "@/app/(app)/calendar/actions";
import { createNoteAction } from "@/lib/notes/actions";
import { NAV_MODULES } from "@/lib/navModules";
import { fromLocal, toLocal } from "./localTime";

const MAX_ROWS = 20; // el plan gratuito de Groq admite pocos tokens por minuto
const DAY_MS = 24 * 60 * 60 * 1000;

const list = (rows: unknown[]) => JSON.stringify({ total: rows.length, mostrados: rows.slice(0, MAX_ROWS) });
const matches = (name: string, search?: string) => !search || name.toLowerCase().includes(search.toLowerCase());

/**
 * Lo que la IA puede hacer en el CRM. Reutiliza las mismas consultas y Server
 * Actions que la interfaz, así que hereda los permisos y el alcance del
 * usuario en sesión. A propósito no puede borrar nada ni leer teléfono,
 * correo, fecha de nacimiento, datos de salud, notas o datos restringidos.
 * Cada cambio realizado se agrega a `done` para mostrárselo al usuario, y
 * `screen.openPath` indica la pantalla que pidió abrir.
 */
export async function crmTools(user: SessionUser, done: string[], screen: { timeZone: string; openPath?: string }) {
  const { hidden } = await getUserVisibility(user);
  const sees = (path: string) => keysForPath(path).every((k) => !hidden.has(k));
  const showAgent = !hidden.has(commonFieldKey("agentId"));

  function report(result: { ok: boolean; error?: string; id?: string }, label: string): string {
    if (result.ok) done.push(label);
    return JSON.stringify(result);
  }

  const leadTools = [
    betaTool({
      name: "list_leads",
      description: "Lista leads con su id, etapa, línea, vendedor y último contacto. Úsala para encontrar el id de un lead por nombre.",
      strict: true,
      inputSchema: {
        type: "object",
        properties: {
          search: { type: "string", description: "Parte del nombre" },
          stage: { type: "string", description: "Nombre exacto de la etapa" },
          minDaysWithoutContact: { type: "integer", description: "Solo leads abiertos sin contacto hace al menos estos días" },
        },
        additionalProperties: false,
      },
      run: async ({ search, stage, minDaysWithoutContact }) => {
        const [leads, stages] = await Promise.all([getLeadsForUser(user), getLeadPipelineStages()]);
        const stageById = new Map(stages.map((s) => [s.id, s]));
        return list(
          leads
            .filter((l) => {
              const s = stageById.get(l.stageId);
              if (!matches(`${l.firstName} ${l.lastName}`, search)) return false;
              if (stage && s?.name !== stage) return false;
              if (minDaysWithoutContact === undefined) return true;
              const last = new Date(l.lastContactAt ?? l.createdAt).getTime();
              return !l.convertedAt && !s?.isWon && !s?.isLost && Date.now() - last >= minDaysWithoutContact * DAY_MS;
            })
            .map((l) => ({
              id: l.id,
              codigo: l.leadCode,
              nombre: `${l.firstName} ${l.lastName}`,
              etapa: stageById.get(l.stageId)?.name,
              linea: l.productLine,
              vendedor: showAgent ? l.agentName : undefined,
              creado: l.createdAt,
              ultimoContacto: l.lastContactAt,
              convertido: Boolean(l.convertedAt),
            }))
        );
      },
    }),
    betaTool({
      name: "list_lead_stages",
      description: "Lista las etapas disponibles para los leads.",
      strict: true,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => JSON.stringify((await getLeadPipelineStages()).map((s) => s.name)),
    }),
    betaTool({
      name: "move_lead_stage",
      description: "Mueve un lead a otra etapa.",
      strict: true,
      inputSchema: {
        type: "object",
        properties: { leadId: { type: "string" }, stage: { type: "string", description: "Nombre exacto de la etapa" } },
        required: ["leadId", "stage"],
        additionalProperties: false,
      },
      run: async ({ leadId, stage }) => {
        const target = (await getLeadPipelineStages()).find((s) => s.name === stage);
        if (!target) return JSON.stringify({ ok: false, error: "Esa etapa no existe. Consulta list_lead_stages." });
        return report(await moveLeadStageAction(leadId, target.id), `Lead movido a "${stage}"`);
      },
    }),
  ];

  const clientTools = [
    betaTool({
      name: "list_clients",
      description: "Lista clientes con su id, líneas de negocio y cantidad de pólizas activas.",
      strict: true,
      inputSchema: {
        type: "object",
        properties: { search: { type: "string", description: "Parte del nombre" } },
        additionalProperties: false,
      },
      run: async ({ search }) =>
        list(
          (await getClientsForUser(user))
            .filter((c) => matches(`${c.firstName} ${c.lastName}`, search))
            .map((c) => ({
              id: c.id,
              nombre: `${c.firstName} ${c.lastName}`,
              creado: c.createdAt,
              polizasActivas: c.activePolicies,
              lineas: c.linesOfBusiness,
            }))
        ),
    }),
  ];

  const noteTools = [
    betaTool({
      name: "add_note",
      description: "Agrega una nota al expediente de un lead o de un cliente (uno de los dos ids, nunca ambos).",
      strict: true,
      inputSchema: {
        type: "object",
        properties: { leadId: { type: "string" }, clientId: { type: "string" }, body: { type: "string" } },
        required: ["body"],
        additionalProperties: false,
      },
      run: async ({ leadId, clientId, body }) =>
        report(await createNoteAction({ body, relatedLeadId: leadId, relatedClientId: clientId }), "Nota agregada"),
    }),
  ];

  const taskTools = [
    betaTool({
      name: "list_tasks",
      description: "Lista las tareas sin terminar con su id, fecha límite, prioridad y responsable.",
      strict: true,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () =>
        list(
          (await getTasksForUser(user))
            .filter((t) => t.status === "PENDING" || t.status === "IN_PROGRESS")
            .map((t) => ({ id: t.id, titulo: t.title, relacionadaCon: t.relatedTo, responsable: t.assignedTo, vence: t.dueDate, prioridad: t.priority }))
        ),
    }),
    betaTool({
      name: "create_task",
      description: "Crea una tarea para el usuario actual, ligada opcionalmente a un lead o a un cliente (nunca ambos).",
      strict: true,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          leadId: { type: "string" },
          clientId: { type: "string" },
          dueDate: { type: "string", format: "date", description: "YYYY-MM-DD" },
          priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] },
        },
        required: ["title", "dueDate", "priority"],
        additionalProperties: false,
      },
      run: async ({ title, description, leadId, clientId, dueDate, priority }) =>
        report(
          await createTaskAction({ title, description, dueDate, priority, relatedLeadId: leadId, relatedClientId: clientId }),
          `Tarea creada: ${title}`
        ),
    }),
    betaTool({
      name: "complete_task",
      description: "Marca una tarea como completada.",
      strict: true,
      inputSchema: {
        type: "object",
        properties: { taskId: { type: "string" } },
        required: ["taskId"],
        additionalProperties: false,
      },
      run: async ({ taskId }) => report(await updateTaskStatusAction(taskId, "COMPLETED"), "Tarea completada"),
    }),
  ];

  const calendarTools = [
    betaTool({
      name: "list_appointments",
      description: "Lista las citas activas desde hoy, con hora local.",
      strict: true,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => {
        const today = toLocal(new Date(), screen.timeZone).slice(0, 10);
        return list(
          (await getAppointmentsForUser(user))
            .map((a) => ({ titulo: a.title, con: a.relatedTo, inicia: toLocal(new Date(a.startsAt), screen.timeZone), minutos: a.durationMinutes, estado: a.status }))
            .filter((a) => a.inicia >= today && (a.estado === "SCHEDULED" || a.estado === "CONFIRMED"))
        );
      },
    }),
    betaTool({
      name: "create_appointment",
      description: "Agenda una cita en el calendario del usuario actual, ligada opcionalmente a un lead o a un cliente (nunca ambos).",
      strict: true,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          leadId: { type: "string" },
          clientId: { type: "string" },
          startsAt: { type: "string", description: "Hora local, YYYY-MM-DDTHH:mm" },
          durationMinutes: { type: "integer" },
        },
        required: ["title", "startsAt", "durationMinutes"],
        additionalProperties: false,
      },
      run: async ({ title, leadId, clientId, startsAt, durationMinutes }) =>
        report(
          await createAppointmentAction({ title, startsAt: fromLocal(startsAt, screen.timeZone), durationMinutes, relatedLeadId: leadId, relatedClientId: clientId }),
          `Cita agendada: ${title} (${startsAt.replace("T", " ")})`
        ),
    }),
  ];

  const summaryTools = [
    betaTool({
      name: "business_summary",
      description: "Números del negocio: leads, clientes y ventas del mes, pólizas por estado y comisiones, según lo que puede ver el usuario.",
      strict: true,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => {
        const s = await getDashboardSummary(user);
        return JSON.stringify({
          leadsNuevosEsteMes: s.newLeads,
          leadsPorContactar: s.pendingLeads,
          leadsConvertidosHistorico: s.convertedLeads,
          clientesNuevosEsteMes: s.newClients,
          ventasEsteMes: s.salesThisMonth,
          polizasActivas: s.activePolicies,
          polizasPendientes: s.pendingPolicies,
          polizasCanceladas: s.cancelledPolicies,
          ...(sees("/commissions") && { comisionesPendientesUSD: s.commissionsPending, comisionesPagadasUSD: s.commissionsPaid }),
        });
      },
    }),
  ];

  const pages = [...NAV_MODULES.map((m) => m.key), ...CRM_TABS.map((t) => t.href)].filter(
    (p, i, all) => all.indexOf(p) === i && sees(p)
  );
  const navigationTools = [
    betaTool({
      name: "open_page",
      description:
        "Abre una pantalla de la plataforma. Con recordId abre la ficha de ese lead (/leads) o cliente (/clients). /submissions son envíos, /activities actividades, /reports reportes, /mail correo interno, /messages chat del equipo.",
      strict: true,
      inputSchema: {
        type: "object",
        properties: { page: { type: "string", enum: pages }, recordId: { type: "string" } },
        required: ["page"],
        additionalProperties: false,
      },
      run: async ({ page, recordId }) => {
        if (recordId) {
          const records = page === "/leads" ? await getLeadsForUser(user) : page === "/clients" ? await getClientsForUser(user) : [];
          if (!records.some((r) => r.id === recordId)) return JSON.stringify({ ok: false, error: "No existe esa ficha." });
        }
        screen.openPath = recordId ? `${page}/${recordId}` : page;
        return JSON.stringify({ ok: true });
      },
    }),
  ];

  return [
    ...(pages.length ? navigationTools : []),
    ...(sees("/dashboard") ? summaryTools : []),
    ...(sees("/leads") ? leadTools : []),
    ...(sees("/clients") ? clientTools : []),
    ...(sees("/leads") || sees("/clients") ? noteTools : []),
    ...(sees("/tasks") ? taskTools : []),
    ...(sees("/calendar") ? calendarTools : []),
  ];
}
