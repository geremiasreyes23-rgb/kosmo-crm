import "server-only";

import type { crmTools } from "./crmTools";
import { SUGGESTIONS } from "./demoScript";

const PRIORITIES = ["URGENT", "HIGH", "MEDIUM", "LOW"];
const PRIORITY_LABEL: Record<string, string> = { URGENT: "Urgente", HIGH: "Alta", MEDIUM: "Media", LOW: "Baja" };
const DAY_MS = 24 * 60 * 60 * 1000;

interface LeadRow {
  id: string;
  nombre: string;
  etapa: string;
  creado: string;
  ultimoContacto?: string;
}
interface TaskRow {
  titulo: string;
  relacionadaCon: string;
  vence: string;
  prioridad: string;
}

/** Modo demo: ejecuta peticiones fijas con datos reales del CRM y las mismas
 * herramientas (y permisos) que usa la IA. */
export async function demoAssistant(text: string, tools: Awaited<ReturnType<typeof crmTools>>): Promise<string> {
  async function call<T>(name: string, input: Record<string, unknown>): Promise<T | null> {
    const tool = tools.find((t) => t.name === name);
    if (!tool) return null;
    return JSON.parse((await (tool.run as (args: unknown) => Promise<string>)(input)) as string) as T;
  }
  const lastContact = (l: LeadRow) => l.ultimoContacto ?? l.creado;

  if (text === SUGGESTIONS.tasks) {
    const result = await call<{ total: number; mostrados: TaskRow[] }>("list_tasks", {});
    if (!result) return "No tienes acceso a las tareas.";
    if (!result.total) return "No tienes tareas pendientes.";
    const rows = result.mostrados.sort((a, b) => PRIORITIES.indexOf(a.prioridad) - PRIORITIES.indexOf(b.prioridad)).slice(0, 10);
    return `Tareas pendientes: ${result.total}.\n${rows
      .map((t) => `• ${t.titulo} (${t.relacionadaCon}): prioridad ${PRIORITY_LABEL[t.prioridad]}${t.vence ? `, vence ${t.vence}` : ""}`)
      .join("\n")}`;
  }

  if (text === SUGGESTIONS.staleLeads || text === SUGGESTIONS.followUps) {
    const result = await call<{ total: number; mostrados: LeadRow[] }>("list_leads", { minDaysWithoutContact: 7 });
    if (!result) return "No tienes acceso a los leads.";
    if (!result.total) return "Ningún lead abierto lleva más de 7 días sin contacto.";
    const rows = result.mostrados.sort((a, b) => lastContact(a).localeCompare(lastContact(b)));
    if (text === SUGGESTIONS.staleLeads) {
      return `Leads con más de 7 días sin contacto: ${result.total}.\n${rows
        .slice(0, 10)
        .map((l) => `• ${l.nombre} (${l.etapa}): ${l.ultimoContacto ? `último contacto ${l.ultimoContacto}` : `sin contacto desde ${l.creado}`}`)
        .join("\n")}`;
    }
    const lines: string[] = [];
    for (const lead of rows.slice(0, 3)) {
      const task = await call<{ ok: boolean; error?: string }>("create_task", {
        title: `Llamar a ${lead.nombre}`,
        leadId: lead.id,
        dueDate: new Date(Date.now() + 2 * DAY_MS).toISOString().slice(0, 10),
        priority: "HIGH",
      });
      lines.push(`• ${lead.nombre}: ${task?.ok ? "tarea creada" : (task?.error ?? "no tienes acceso a las tareas")}`);
    }
    return `Seguimiento de los leads más atrasados:\n${lines.join("\n")}`;
  }

  return "En modo demo solo respondo a las peticiones de ejemplo.";
}
