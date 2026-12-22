"use client";

import { useState } from "react";
import { Mail, MessageCircle, RotateCcw } from "lucide-react";
import { AssistantChat, type Turn } from "@/components/assistant/AssistantChat";
import { NETWORK_ERROR, plain, useAssistant } from "@/components/assistant/AssistantProvider";
import { AssistantSuggestions } from "@/components/assistant/AssistantSuggestions";
import { OrbiAvatar } from "@/components/assistant/OrbiAvatar";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { ASSISTANT_NAME, ASSISTANT_TAGLINE } from "@/lib/ai/persona";
import { replyToCustomerDemoAction, type DemoChannel } from "./actions";

const CHANNELS = [
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, detail: "WhatsApp Business" },
  { id: "email", label: "Correo electrónico", icon: Mail, detail: "Gmail, Outlook u otro buzón" },
] as const;

interface CustomerChat {
  turns: Turn[];
  connected: boolean;
  busy: boolean;
  error: string | null;
  summary?: string;
  needsHuman?: boolean;
}

const EMPTY_CHAT: CustomerChat = { turns: [], connected: false, busy: false, error: null };

export function AiView({ configured }: { configured: boolean }) {
  const assistant = useAssistant();
  const [channel, setChannel] = useState<DemoChannel>("whatsapp");
  const [chats, setChats] = useState<Record<DemoChannel, CustomerChat>>({ whatsapp: EMPTY_CHAT, email: EMPTY_CHAT });
  const chat = chats[channel];
  const patchChat = (id: DemoChannel, patch: Partial<CustomerChat>) =>
    setChats((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  async function writeAsCustomer(text: string) {
    const id = channel;
    const next: Turn[] = [...chats[id].turns, { role: "user", text }];
    patchChat(id, { turns: next, busy: true, error: null });
    try {
      const result = await replyToCustomerDemoAction(id, plain(next));
      if (result.reply) {
        patchChat(id, {
          turns: [...next, { role: "assistant", text: result.reply }],
          summary: result.summary,
          needsHuman: result.needsHuman,
          busy: false,
        });
      } else patchChat(id, { error: result.error ?? NETWORK_ERROR, busy: false });
    } catch {
      patchChat(id, { error: NETWORK_ERROR, busy: false });
    }
  }

  const channelInfo = CHANNELS.find((c) => c.id === channel)!;

  return (
    <div>
      <div className="flex items-start gap-3">
        <OrbiAvatar size={48} busy={assistant?.busy} />
        <div className="min-w-0 flex-1">
          <PageHeader
            title={ASSISTANT_NAME}
            description={`${ASSISTANT_TAGLINE}. Pídele que consulte y actualice el CRM, o prueba cómo atendería a tus clientes.`}
          />
        </div>
      </div>
      {!configured && (
        <p className="mb-4 rounded-lg bg-[var(--status-warning-bg)] px-3 py-2 text-sm text-[var(--status-warning)]">
          Falta conectar la IA. Crea una clave gratuita en console.groq.com/keys, guárdala como GROQ_API_KEY y reinicia la app.
        </p>
      )}
      <Tabs
        tabs={[
          {
            id: "crm",
            label: "Operar el CRM",
            content: (
              assistant && (
                <Card className="flex h-[60vh] min-h-96 flex-col">
                  <AssistantChat
                    label={`Conversación con ${ASSISTANT_NAME}`}
                    placeholder="Pide algo sobre tus leads, clientes, tareas o citas"
                    turns={assistant.turns}
                    busy={assistant.busy}
                    error={assistant.error}
                    onSend={assistant.ask}
                    empty={<AssistantSuggestions />}
                  />
                  {assistant.turns.length > 0 && (
                    <Button size="sm" variant="ghost" className="mb-2 ml-3 self-start" disabled={assistant.busy} onClick={assistant.reset}>
                      <RotateCcw size={14} aria-hidden /> Nueva conversación
                    </Button>
                  )}
                </Card>
              )
            ),
          },
          {
            id: "customers",
            label: "Atención a clientes (demo)",
            content: (
              <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
                <div className="space-y-3">
                  <p className="text-xs text-[var(--ink-muted)]">
                    Demostración: conectar un canal aquí no enlaza ninguna cuenta ni envía mensajes a clientes. Lo que escribas sí se procesa con la IA: no uses datos reales.
                  </p>
                  {CHANNELS.map(({ id, label, icon: Icon, detail }) => (
                    <Card key={id} className={cn("p-4", channel === id && "border-[var(--brand-500)]")}>
                      <div className="flex items-center gap-3">
                        <Icon size={20} className="shrink-0 text-[var(--brand-500)]" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{label}</p>
                          <p className="text-xs text-[var(--ink-muted)]">{detail}</p>
                        </div>
                        <Badge status={chats[id].connected ? "good" : "neutral"}>
                          {chats[id].connected ? "Conectado (demo)" : "Sin conectar"}
                        </Badge>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          variant={chats[id].connected ? "secondary" : "primary"}
                          onClick={() => {
                            patchChat(id, { connected: !chats[id].connected });
                            setChannel(id);
                          }}
                        >
                          {chats[id].connected ? "Desconectar" : "Conectar"}
                        </Button>
                        {channel !== id && (
                          <Button size="sm" variant="ghost" onClick={() => setChannel(id)}>
                            Ver conversación
                          </Button>
                        )}
                      </div>
                    </Card>
                  ))}
                  {chat.summary && (
                    <Card className="space-y-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">Resumen para el agente</p>
                        <Badge status={chat.needsHuman ? "warning" : "info"}>{chat.needsHuman ? "Pasar a un agente" : `${ASSISTANT_NAME} atiende`}</Badge>
                      </div>
                      <p className="text-sm text-[var(--ink-secondary)]">{chat.summary}</p>
                    </Card>
                  )}
                </div>
                {chat.connected ? (
                  <Card className="flex h-[60vh] min-h-96 flex-col">
                  <AssistantChat
                    key={channel}
                    label={`Conversación de prueba por ${channelInfo.label}`}
                    placeholder="Escribe como si fueras el cliente"
                    turns={chat.turns}
                    busy={chat.busy}
                    error={chat.error}
                    onSend={writeAsCustomer}
                    empty={
                      <p className="text-sm text-[var(--ink-secondary)]">
                        Escribe como si fueras un cliente, por ejemplo: “Hola, cumplo 65 en marzo y quiero información”. {ASSISTANT_NAME} responderá.
                      </p>
                    }
                  />
                  </Card>
                ) : (
                  <Card className="flex min-h-60 items-center justify-center p-6">
                    <p className="text-center text-sm text-[var(--ink-secondary)]">
                      Conecta {channelInfo.label} para probar la conversación con un cliente.
                    </p>
                  </Card>
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
