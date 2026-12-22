/** Contenido del modo demo (sin ANTHROPIC_API_KEY). Lo usan el navegador y el servidor. */

export const SUGGESTIONS = {
  staleLeads: "¿Qué leads llevan más de 7 días sin contacto?",
  tasks: "Muéstrame mis tareas pendientes por prioridad",
  followUps: "Crea tareas de seguimiento para mis 3 leads más atrasados",
};

interface DemoStep {
  customer: string;
  reply: string;
  summary: string;
  needsHuman: boolean;
}

export const CUSTOMER_SCRIPT: Record<"whatsapp" | "email", DemoStep[]> = {
  whatsapp: [
    {
      customer: "Hola, cumplo 65 en marzo y quiero información",
      reply: "¡Hola! Soy el asistente virtual de la agencia. Con gusto te ayudo con Medicare. ¿Me dices tu nombre y en qué estado vives?",
      summary: "Cumple 65 en marzo y pide información de Medicare.",
      needsHuman: false,
    },
    {
      customer: "Me llamo Rosa Martínez y vivo en Florida",
      reply: "Gracias, Rosa. Un agente con licencia puede explicarte tus opciones. ¿Qué día y hora te viene mejor para una llamada?",
      summary: "Rosa Martínez, de Florida. Cumple 65 en marzo y quiere información de Medicare.",
      needsHuman: false,
    },
    {
      customer: "Mañana a las 10 de la mañana. ¿Cuánto me va a costar?",
      reply: "Anotado: mañana a las 10 a. m. El costo depende de tu caso, así que te lo explicará el agente en la llamada. Por favor, no envíes por aquí tu Social Security ni tu número de Medicare.",
      summary: "Rosa Martínez, de Florida. Cumple 65 en marzo. Pide llamada mañana a las 10 a. m. y pregunta por el costo.",
      needsHuman: true,
    },
  ],
  email: [
    {
      customer: "Buenas tardes, me mudé de Texas a Florida. ¿Tengo que cambiar mi seguro?",
      reply: "Buenas tardes:\n\nSoy el asistente virtual de la agencia. Una mudanza a otro estado puede afectar tu seguro, y un agente con licencia debe revisarlo contigo. ¿Me indicas tu nombre completo y la fecha de la mudanza?\n\nSaludos cordiales,\nAsistente virtual",
      summary: "Se mudó de Texas a Florida y pregunta si debe cambiar su seguro.",
      needsHuman: false,
    },
    {
      customer: "Soy Carlos Rivera, me mudé el día 1. Pueden llamarme por la tarde.",
      reply: "Estimado Carlos:\n\nGracias por los datos. Dejo tu caso listo para que un agente te contacte por la tarde y revise tus opciones.\n\nSaludos cordiales,\nAsistente virtual",
      summary: "Carlos Rivera se mudó de Texas a Florida el día 1. Prefiere que lo llamen por la tarde para revisar su seguro.",
      needsHuman: true,
    },
  ],
};
