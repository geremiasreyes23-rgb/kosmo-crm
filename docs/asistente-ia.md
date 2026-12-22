# Asistente IA

Funciona con Groq (gratis, `openai/gpt-oss-120b`) o con Claude (de pago, `claude-opus-5-6`). Todo el código de IA está en `src/lib/ai/` y
`src/app/(app)/ai/`.

## Activarlo

1. Guardar una clave en `.env.local` (local) o en las variables de Railway (producción) y
   reiniciar la app. Si están las dos, se usa Claude.
   - `GROQ_API_KEY`: gratis, se crea en https://console.groq.com/keys. El plan gratuito limita
     peticiones por minuto y por día (ver https://console.groq.com/settings/limits); cada
     mensaje al asistente gasta varias.
   - `ANTHROPIC_API_KEY`: se crea en https://platform.claude.com y tiene costo por uso.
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
  los botones "Conectar" no enlazan cuentas, no se envía nada a clientes y el CRM no
  guarda la conversación.

## Qué datos salen hacia la IA

- Operar el CRM: nombres, etapa, línea, vendedor, fechas y tareas, además de lo que escriba
  el usuario. No se leen teléfono, correo, fecha de nacimiento, salud, notas ni datos
  restringidos.
- Seguimiento automático: solo etapa, línea, origen, idioma y antigüedad, sin nombres.
- Claude Opus 5.6 exige retención de datos de 30 días. Groq indica que por defecto no retiene
  las peticiones, salvo para investigar fallos o abuso (hasta 30 días). Antes de usarlo con clientes
  reales, revisar las obligaciones de HIPAA y CMS de la agencia.

## Para conectar canales reales

Faltan la cuenta de WhatsApp Business, el acceso al buzón, un webhook que reciba los mensajes,
guardar las conversaciones en base y el consentimiento de los clientes.
