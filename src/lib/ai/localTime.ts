/** Fecha y hora de un instante en la zona del usuario: YYYY-MM-DDTHH:mm. */
export function toLocal(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(date).replace(" ", "T");
}

/** Inverso: hora local del usuario a instante ISO, sin depender de la zona del servidor. */
export function fromLocal(local: string, timeZone: string): string {
  const asUtc = Date.parse(`${local}Z`);
  if (Number.isNaN(asUtc)) return "";
  return new Date(2 * asUtc - Date.parse(`${toLocal(new Date(asUtc), timeZone)}Z`)).toISOString();
}
