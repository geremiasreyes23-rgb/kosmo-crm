# Asistente IA

Usa la API de Claude (`claude-opus-5-6`). Todo el código de IA está en `src/lib/ai/` y
`src/app/(app)/ai/`.

## Modo demo (gratis, sin clave)

Sin `ANTHROPIC_API_KEY`, el módulo muestra "Modo demo" y solo ofrece mensajes preparados
(`demoScript.ts`). Las peticiones de "Operar el CRM" sí leen el CRM y sí crean tareas reales. No
se envía nada a ningún proveedor de IA. El seguimiento automático necesita la clave.

## Activar la IA real

1. Crear una clave en la consola de Claude y guardarla como `ANTHROPIC_API_KEY` en
   `.env.local` (local) o en las variables de Railway (producción). Tiene costo por uso.
2. El módulo **Asistente IA** arranca visible solo para Super Admin. Se habilita por rol
   (Roles y permisos → Visibilidad de módulos) o por persona.
3. El seguimiento automático arranca apagado: Configuración → Notificaciones →
   **Seguimiento automático con IA**.

## Qué hace

- **Operar el CRM**: consulta leads, clientes y tareas; crea y completa tareas, agenda citas,
  mueve leads de etapa y agrega notas. Usa las mismas Server Actions que la interfaz, así que
  respeta los permisos de cada usuario. No puede borrar nada. Herramientas: `crmTools.ts`.
- **Seguimiento automático**: en cada ciclo del scheduler (5 minutos) toma hasta 5 leads
  abiertos sin contacto, crea la tarea con un mensaje sugerido y avisa al vendedor. No envía
  el mensaje. Código: `followUpScan.ts`, prueba: `npm test`.
- **Atención a clientes (demo)**: simula WhatsApp y correo. Las respuestas son de la IA, pero
  los botones "Conectar" no enlazan cuentas no se envía nada a clientes y el CRM no
  guarda la conversación.

## Qué datos salen hacia la IA

- Operar el CRM: nombres, etapa, línea, vendedor, fechas y tareas, además de lo que escriba
  el usuario. No se leen teléfono, correo, fecha de nacimiento, salud, notas ni datos
  restringidos.
- Seguimiento automático: solo etapa, línea, origen, idioma y antigüedad, sin nombres.
- El modelo exige retención de datos de 30 días en el proveedor. Antes de usarlo con clientes
  reales, revisar las obligaciones de HIPAA y CMS de la agencia.

## Para conectar canales reales

Faltan la cuenta de WhatsApp Business, el acceso al buzón, un webhook que reciba los mensajes,
guardar las conversaciones en base y el consentimiento de los clientes.
