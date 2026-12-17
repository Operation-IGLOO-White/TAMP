import { MarketChat } from "@/components/tamp/MarketChat";
import { marketDriver } from "@/lib/market-fleet";
import { Link } from "react-router-dom";
import { ArrowLeft, Circle, FileText, MessageCircle, Paperclip, Send, Truck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import {
  listConversations,
  listMessages,
  markConversationRead,
  messageSocket,
  sendMessage,
} from "@/fns/messages";
import { uploadFile } from "@/fns/upload";
import { useTamp } from "@/context/TampContext";
import { userFacingError } from "@/lib/api-errors";
import type { TripConversation, TripMessage } from "@/types/domain";

const messageDateTime = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const formatMessageDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : `${messageDateTime.format(date)} SAST`;
};

export default function MessagesPage() {
  const { authParty, me, loads, parties } = useTamp();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTripId = searchParams.get("tripId");
  const requestedConversationId = searchParams.get("conversationId");
  const [conversations, setConversations] = useState<TripConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TripMessage[]>([]);
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<"connecting" | "live" | "reconnecting">(
    "connecting",
  );
  const messageViewport = useRef<HTMLDivElement>(null);
  const shouldScrollToBottom = useRef(true);
  const isNearBottom = useRef(true);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void listConversations()
        .then((items) => {
          if (!active) return;
          setConversations(items);
          setSelectedId((id) => {
            if (id) return id;
            const requested = items.find(
              (item) =>
                item.id === requestedConversationId || item.tripId === requestedTripId,
            );
            if (requested) return requested.id;
            if (requestedTripId || requestedConversationId) return null;
            return window.matchMedia("(min-width: 1024px)").matches
              ? (items[0]?.id ?? null)
              : null;
          });
        })
        .catch(() => {});
    refresh();
    const interval = window.setInterval(refresh, 10_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [requestedConversationId, requestedTripId]);
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const mergeMessages = (current: TripMessage[], incoming: TripMessage[]) => {
      const byId = new Map(current.map((message) => [message.id, message]));
      incoming.forEach((message) => byId.set(message.id, message));
      return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    };
    const receive = (message: TripMessage) => {
      if (!active || message.conversationId !== selectedId) return;
      if (isNearBottom.current || message.senderId === me.id) shouldScrollToBottom.current = true;
      setMessages((items) => mergeMessages(items, [message]));
      setConversations((items) =>
        items.map((item) =>
          item.id === selectedId
            ? {
                ...item,
                lastMessage: message.text || message.attachmentName || "Attachment",
                lastMessageAt: message.createdAt,
                unreadCount: 0,
              }
            : item,
        ),
      );
      if (message.senderId !== me.id) void markConversationRead(selectedId).catch(() => {});
    };
    const refreshMessages = () =>
      void listMessages(selectedId)
        .then((items) => {
          if (active)
            setMessages((current) => {
              if (current.length === 0 && items.length > 0) shouldScrollToBottom.current = true;
              return mergeMessages(current, items);
            });
        })
        .catch(() => {});
    const connect = () => {
      if (!active) return;
      setConnection((status) => (status === "connecting" ? status : "reconnecting"));
      socket = messageSocket(selectedId);
      socket.onopen = () => {
        if (active) setConnection("live");
      };
      socket.onmessage = (event) => {
        try {
          const incoming = JSON.parse(event.data as string) as {
            type?: string;
            message?: TripMessage;
          };
          if (incoming.type === "message" && incoming.message) receive(incoming.message);
        } catch {
          // Ignore a malformed event without breaking subsequent live messages.
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        if (!active) return;
        setConnection("reconnecting");
        reconnectTimer = window.setTimeout(connect, 2_000);
      };
    };

    setMessages([]);
    isNearBottom.current = true;
    shouldScrollToBottom.current = true;
    setConnection("connecting");
    refreshMessages();
    void markConversationRead(selectedId)
      .then(() =>
        setConversations((items) =>
          items.map((item) => (item.id === selectedId ? { ...item, unreadCount: 0 } : item)),
        ),
      )
      .catch(() => {});
    connect();
    const fallback = window.setInterval(refreshMessages, 3_000);
    return () => {
      active = false;
      window.clearInterval(fallback);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [me.id, selectedId]);
  useEffect(() => {
    if (!shouldScrollToBottom.current) return;
    const viewport = messageViewport.current;
    if (!viewport) return;
    shouldScrollToBottom.current = false;
    requestAnimationFrame(() => {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
      isNearBottom.current = true;
    });
  }, [messages]);
  const selected = conversations.find((item) => item.id === selectedId);
  const load = loads.find((item) => item.id === selected?.loadId);
  const participantNames = useMemo(
    () =>
      selected
        ? [selected.ownerId, selected.carrierId, selected.driverId]
            .filter(Boolean)
            .map((id) => parties.find((party) => party.id === id)?.contactName)
            .filter(Boolean)
            .join(", ")
        : "",
    [parties, selected],
  );
  const submit = async () => {
    if (!selectedId || (!text.trim() && !attachment) || busy) return;
    setBusy(true);
    try {
      const sent = await sendMessage(selectedId, text.trim(), attachment ?? undefined);
      shouldScrollToBottom.current = true;
      setMessages((items) =>
        items.some((item) => item.id === sent.id) ? items : [...items, sent],
      );
      setConversations((items) =>
        items.map((item) =>
          item.id === selectedId
            ? {
                ...item,
                lastMessage: sent.text || sent.attachmentName || "Attachment",
                lastMessageAt: sent.createdAt,
              }
            : item,
        ),
      );
      setText("");
      setAttachment(null);
    } catch (error) {
      toast.error("Message was not sent", {
        description: userFacingError(error, "Check your connection and try sending again."),
      });
    } finally {
      setBusy(false);
    }
  };

  const openConversation = (conversation: TripConversation) => {
    setSelectedId(conversation.id);
    setSearchParams({ conversationId: conversation.id }, { replace: true });
  };

  const closeConversation = () => {
    setSelectedId(null);
    setSearchParams({}, { replace: true });
  };

  const canChat = marketDriver(authParty) || me.role === "ADMIN";
  if (canChat && searchParams.has("market")) {
    return <AppShell>
      <PageHeader title="Messages" actions={<Link className="text-sm font-bold underline" to="/messages">Trip messages</Link>} />
      <MarketChat account={me.id} />
    </AppShell>;
  }
  return (
    <AppShell>
      <div className="hidden lg:block">
        <PageHeader title="Trip Messages" />
      </div>
      <div className="grid h-[calc(100dvh-4rem)] min-h-0 overflow-hidden bg-graphite lg:h-[calc(100vh-8rem)] lg:min-h-[650px] lg:grid-cols-[350px_1fr]">
        <aside
          className={`${selected ? "hidden lg:flex" : "flex"} min-h-0 min-w-0 flex-col border-border lg:border-r`}
        >
          <div className="border-b border-border px-4 py-4">
            <h1 className="text-lg font-bold lg:hidden">Ride chats</h1>
            {canChat && <Link className="my-2 block rounded-xl bg-signal px-3 py-3 text-center text-sm font-bold text-black" to="/messages?market=1">Market messages</Link>}
            <p className="mt-0.5 text-xs text-muted-foreground">
              Select a confirmed trip to open its conversation.
            </p>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain">
            {conversations.map((conversation) => {
              const item = loads.find((load) => load.id === conversation.loadId);
              return (
                <button
                  key={conversation.id}
                  onClick={() => openConversation(conversation)}
                  className={`w-full min-w-0 overflow-hidden p-4 text-left hover:bg-steel/20 ${selectedId === conversation.id ? "border-l-4 border-signal bg-signal/5" : ""}`}
                >
                  <div className="flex min-w-0 justify-between gap-2">
                    <strong className="min-w-0 truncate font-mono text-xs">
                      {conversation.loadId}
                    </strong>
                    {conversation.unreadCount > 0 && (
                      <span className="grid size-5 place-items-center rounded-full bg-signal text-[10px] font-black text-signal-foreground">
                        {conversation.unreadCount}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-sm font-semibold">
                    {item
                      ? `${item.origin.label} → ${item.destination.label}`
                      : conversation.tripId}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {conversation.lastMessage ?? "Conversation opened"}
                  </p>
                  <time dateTime={conversation.lastMessageAt || conversation.createdAt} className="mt-1 block text-[10px] text-muted-foreground">
                    {formatMessageDate(conversation.lastMessageAt || conversation.createdAt)}
                  </time>
                </button>
              );
            })}
            {!conversations.length && (
              <div className="p-10 text-center text-sm text-muted-foreground">
                <MessageCircle className="mx-auto mb-3 size-8" />
                Conversations appear after a match is confirmed.
              </div>
            )}
          </div>
        </aside>
        <section className={`${selected ? "flex" : "hidden lg:flex"} min-h-0 min-w-0 flex-col bg-background`}>
          {selected ? (
            <>
              <header className="border-b border-border px-3 py-3 sm:p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={closeConversation}
                      aria-label="Back to ride chats"
                      className="grid size-9 shrink-0 place-items-center rounded-lg border border-border lg:hidden"
                    >
                      <ArrowLeft className="size-4" />
                    </button>
                    <Truck className="size-4 shrink-0 text-signal" />
                    <div className="min-w-0">
                      <strong className="block truncate text-sm">
                        {load ? `${load.origin.label} → ${load.destination.label}` : selected.tripId}
                      </strong>
                      <p className="truncate text-[10px] text-muted-foreground lg:hidden">
                        {participantNames}
                      </p>
                    </div>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-semibold uppercase text-muted-foreground">
                    <Circle
                      className={`size-2 fill-current ${connection === "live" ? "text-emerald-500" : "animate-pulse text-amber-500"}`}
                    />
                    {connection === "live"
                      ? "Live"
                      : connection === "connecting"
                        ? "Connecting"
                        : "Reconnecting"}
                  </span>
                </div>
                <p className="mt-1 hidden text-xs text-muted-foreground lg:block">{participantNames}</p>
              </header>
              <div
                ref={messageViewport}
                onScroll={(event) => {
                  const viewport = event.currentTarget;
                  isNearBottom.current =
                    viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 80;
                }}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-background px-3 py-4 sm:p-4"
              >
                {messages.map((message) =>
                  message.kind === "SYSTEM" ? (
                    <div
                      key={message.id}
                      className="mx-auto max-w-md rounded-full bg-steel/60 px-4 py-1.5 text-center text-[10px] font-semibold text-muted-foreground"
                    >
                      {message.text}
                      <time dateTime={message.createdAt} className="mt-1 block font-normal opacity-70">
                        {formatMessageDate(message.createdAt)}
                      </time>
                    </div>
                  ) : (
                    <div
                      key={message.id}
                      className={`flex ${message.senderId === me.id ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[86%] rounded-xl px-3 py-2 shadow-sm sm:max-w-[78%] ${message.senderId === me.id ? "bg-signal text-signal-foreground" : "border border-border bg-graphite"}`}
                      >
                        <div className="mb-1 text-[9px] font-bold uppercase opacity-70">
                          {message.senderId === me.id
                            ? "You"
                            : (parties.find((p) => p.id === message.senderId)?.contactName ??
                              message.senderRole)}
                        </div>
                        {message.text && (
                          <p className="whitespace-pre-wrap text-sm">{message.text}</p>
                        )}
                        {message.attachmentUrl && (
                          <a
                            href={message.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 flex items-center gap-2 rounded-md bg-black/10 px-2 py-1 text-xs font-bold underline"
                          >
                            <FileText className="size-4" />
                            {message.attachmentName ?? "Attachment"}
                          </a>
                        )}
                        <time dateTime={message.createdAt} className="mt-1 block text-right text-[10px] opacity-70">
                          {formatMessageDate(message.createdAt)}
                        </time>
                      </div>
                    </div>
                  ),
                )}
              </div>
              <footer
                className={`border-t border-border px-3 pt-3 ${
                  me.role === "DRIVER"
                    ? "pb-[calc(6.75rem+env(safe-area-inset-bottom))] md:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                    : "pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                }`}
              >
                {attachment && (
                  <div className="mb-2 flex items-center justify-between rounded-md bg-steel/40 px-3 py-2 text-xs">
                    <span>{attachment.name}</span>
                    <button onClick={() => setAttachment(null)}>Remove</button>
                  </div>
                )}
                <form
                  className="flex min-w-0 gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                  }}
                >
                  <label className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-md border border-border">
                    <Paperclip className="size-4" />
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        setBusy(true);
                        try {
                          const uploaded = await uploadFile(file, "MESSAGE");
                          setAttachment({ url: uploaded.url, name: uploaded.filename });
                        } catch (error) {
                          toast.error("Attachment could not be uploaded", {
                            description: userFacingError(error, "Try selecting the file again."),
                          });
                        } finally {
                          setBusy(false);
                          event.target.value = "";
                        }
                      }}
                    />
                  </label>
                  <textarea
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void submit();
                      }
                    }}
                    rows={1}
                    placeholder="Message this trip…"
                    className="min-h-10 min-w-0 flex-1 resize-none rounded-md border border-border px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    disabled={busy || (!text.trim() && !attachment)}
                    className="grid size-10 place-items-center rounded-md bg-signal text-signal-foreground disabled:opacity-40"
                  >
                    <Send className="size-4" />
                  </button>
                </form>
              </footer>
            </>
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
              Select a trip conversation.
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
