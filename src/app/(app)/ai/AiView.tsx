"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Mail, MessageCircle, Send } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Field";
import { Tabs } from "@/components/ui/Tabs";
import { CUSTOMER_SCRIPT, SUGGESTIONS } from "@/lib/ai/demoScript";
import { cn } from "@/lib/utils";
import { askAssistantAction, replyToCustomerDemoAction, type ChatTurn, type DemoChannel } from "./actions";

type Turn = ChatTurn & { done?: string[] };

const NETWORK_ERROR = "No se pudo conectar con el servidor. Intenta de nuevo.";

const CHANNELS = [
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, detail: "WhatsApp Business" },
  { id: "email", label: "Correo electrónico", icon: Mail, detail: "Gmail, Outlook u otro buzón" },
] as const;

function Chat({
  label,
  placeholder,
  turns,
  busy,
  error,
  empty,
  demoOptions,
  onSend,
}: {
  label: string;
  placeholder: string;
  turns: Turn[];
  busy: boolean;
  error: string | null;
  empty: ReactNode;
  /** Modo demo: mensajes preparados que reemplazan al cuadro de texto. */
  demoOptions?: string[];
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [turns, busy, error]);

  function submit() {
    if (!text.trim() || busy) return;
    onSend(text.trim());
    setText("");
  }

  return (
    <Card className="flex h-[60vh] min-h-96 flex-col">
      <div ref={scrollRef} role="log" aria-label={label} className="flex-1 space-y-3 overflow-y-auto p-4">
        {turns.length === 0 && empty}
        {turns.map((t, i) => (
          <div key={i} className={cn("flex", t.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[80%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-sm",
                t.role === "user" ? "bg-[var(--brand-500)] text-white" : "bg-[var(--surface-sunken)] text-[var(--ink-primary)]"
              )}
            >
              {t.text}
              {t.done && t.done.length > 0 && <DoneList items={t.done} />}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-[var(--ink-muted)]">La IA está trabajando…</p>}
        {error && (
          <p role="alert" className="rounded-lg bg-[var(--status-critical-bg)] px-3 py-2 text-sm text-[var(--status-critical)]">
            {error}
          </p>
        )}
      </div>
      {demoOptions ? (
        <div className="flex flex-col items-start gap-2 border-t border-[var(--border-hairline)] p-3">
          {demoOptions.length === 0 && <p className="text-sm text-[var(--ink-secondary)]">Fin de la conversación de ejemplo.</p>}
          {demoOptions.map((s) => (
            <Button key={s} variant="secondary" size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={busy} onClick={() => onSend(s)}>
              {s}
            </Button>
          ))}
        </div>
      ) : (
      <form
        className="flex items-end gap-2 border-t border-[var(--border-hairline)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea
          aria-label={placeholder}
          placeholder={placeholder}
          rows={2}
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          <Send size={16} aria-hidden /> Enviar
        </Button>
      </form>
      )}
    </Card>
  );
}

function DoneList({ items }: { items: string[] }) {
  return (
    <ul className="mt-2 space-y-1 border-t border-[var(--border-hairline)] pt-2 text-xs text-[var(--status-good)]">
      {items.map((d, i) => (
        <li key={i} className="flex items-start gap-1.5">
          <CheckCircle2 size={14} className="mt-px shrink-0" aria-hidden /> {d}
        </li>
      ))}
    </ul>
  );
}

interface CustomerChat {
  turns: Turn[];
  connected: boolean;
  busy: boolean;
  error: string | null;
  summary?: string;
  needsHuman?: boolean;
}

const EMPTY_CHAT: CustomerChat = { turns: [], connected: false, busy: false, error: null };

export function AiView({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [channel, setChannel] = useState<DemoChannel>("whatsapp");
  const [chats, setChats] = useState<Record<DemoChannel, CustomerChat>>({ whatsapp: EMPTY_CHAT, email: EMPTY_CHAT });
  const chat = chats[channel];
  const patchChat = (id: DemoChannel, patch: Partial<CustomerChat>) =>
    setChats((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  // Solo texto y rol: la lista de cambios hechos es de la interfaz. Un turno
  // que falló deja dos mensajes seguidos del usuario, y la API los acepta.
  const plain = (list: Turn[]): ChatTurn[] => list.map(({ role, text }) => ({ role, text }));

  async function ask(text: string) {
    if (busy) return;
    const next: Turn[] = [...turns, { role: "user", text }];
    setTurns(next);
    setBusy(true);
    setError(null);
    try {
      const result = await askAssistantAction(plain(next), new Date().toString());
      if (result.reply) setTurns([...next, { role: "assistant", text: result.reply, done: result.done }]);
      else {
        const made = result.done.length ? ` Cambios que sí se hicieron: ${result.done.join("; ")}.` : "";
        setError((result.error ?? NETWORK_ERROR) + made);
      }
      if (result.done.length) router.refresh();
    } catch {
      setError(`${NETWORK_ERROR} Revisa el CRM antes de repetir la petición: puede que algún cambio se haya hecho.`);
    } finally {
      setBusy(false);
    }
  }

  async function writeAsCustomer(text: string) {
    const id = channel;
    const next: Turn[] = [...chats[id].turns, { role: "user", text }];
    const step = demo && CUSTOMER_SCRIPT[id].find((s) => s.customer === text);
    if (step) {
      patchChat(id, { turns: [...next, { role: "assistant", text: step.reply }], summary: step.summary, needsHuman: step.needsHuman });
      return;
    }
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
      <PageHeader title="Asistente IA" description="Pídele que consulte y actualice el CRM, o prueba cómo atendería a tus clientes." />
      {demo && (
        <p className="mb-4 rounded-lg bg-[var(--status-info-bg)] px-3 py-2 text-sm text-[var(--status-info)]">
          Modo demo: las respuestas están preparadas, no las escribe una IA. “Operar el CRM” sí usa y modifica los datos de este CRM.
        </p>
      )}
      <Tabs
        tabs={[
          {
            id: "crm",
            label: "Operar el CRM",
            content: (
              <Chat
                label="Conversación con el asistente"
                placeholder="Pide algo sobre tus leads, clientes, tareas o citas"
                turns={turns}
                busy={busy}
                error={error}
                onSend={ask}
                demoOptions={demo ? Object.values(SUGGESTIONS) : undefined}
                empty={
                  demo ? (
                    <p className="text-sm text-[var(--ink-secondary)]">Elige una petición de ejemplo.</p>
                  ) : (
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-sm text-[var(--ink-secondary)]">Prueba con una de estas peticiones:</p>
                    {Object.values(SUGGESTIONS).map((s) => (
                      <Button key={s} variant="secondary" size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={busy} onClick={() => ask(s)}>
                        {s}
                      </Button>
                    ))}
                  </div>
                  )
                }
              />
            ),
          },
          {
            id: "customers",
            label: "Atención a clientes (demo)",
            content: (
              <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
                <div className="space-y-3">
                  <p className="text-xs text-[var(--ink-muted)]">
                    Demostración: conectar un canal aquí no enlaza ninguna cuenta ni envía mensajes a clientes.{!demo && " Lo que escribas sí se procesa con la IA: no uses datos reales."}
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
                        {demo && channel === id && chats[id].turns.length > 0 && (
                          <Button size="sm" variant="ghost" onClick={() => patchChat(id, { ...EMPTY_CHAT, connected: chats[id].connected, summary: undefined })}>
                            Reiniciar
                          </Button>
                        )}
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
                        <Badge status={chat.needsHuman ? "warning" : "info"}>{chat.needsHuman ? "Pasar a un agente" : "La IA atiende"}</Badge>
                      </div>
                      <p className="text-sm text-[var(--ink-secondary)]">{chat.summary}</p>
                    </Card>
                  )}
                </div>
                {chat.connected ? (
                  <Chat
                    key={channel}
                    label={`Conversación de prueba por ${channelInfo.label}`}
                    placeholder="Escribe como si fueras el cliente"
                    turns={chat.turns}
                    busy={chat.busy}
                    error={chat.error}
                    onSend={writeAsCustomer}
                    demoOptions={demo ? CUSTOMER_SCRIPT[channel].slice(chat.turns.length / 2, chat.turns.length / 2 + 1).map((s) => s.customer) : undefined}
                    empty={
                      <p className="text-sm text-[var(--ink-secondary)]">
                        {demo
                          ? "Elige el mensaje del cliente para ver la respuesta."
                          : "Escribe como si fueras un cliente, por ejemplo: “Hola, cumplo 65 en marzo y quiero información”. La IA responderá."}
                      </p>
                    }
                  />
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
