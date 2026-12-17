import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { marketApi } from "@/lib/market-quotes";
import { stamp } from "@/lib/market-trip";

type Thread = {
  thread: string;
  ref: string;
  role: string;
  route: string;
  customer: string;
  provider: string;
  closed: boolean;
  messages: { by: string; text: string; at: string }[];
};

export function MarketChat({ account, customer = false }: { account: string; customer?: boolean }) {
  const token = customer ? "portal" : undefined;
  const [selected, select] = useState("");
  const [text, edit] = useState("");
  const [busy, lock] = useState(false);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["market-chat", customer, account],
    queryFn: () => marketApi<Thread[]>("chats", undefined, token),
    refetchInterval: 5000,
    gcTime: 0,
    retry: false,
  });
  const thread = query.data?.find((t) => t.thread === selected);
  async function send() {
    if (busy || !text.trim() || !thread) return;
    lock(true);
    setError("");
    try {
      await marketApi("chats/" + thread.ref, { thread: thread.thread, text }, token);
      edit("");
      await query.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (query.isError)
    return <button onClick={() => query.refetch()}>Could not load messages. Retry</button>;
  return (
    <section className="mx-auto max-w-2xl space-y-3 p-4 text-sm">
      <h2 className="text-lg font-bold">Market messages</h2>
      <p className="text-xs text-muted-foreground">
        Authorised administrators can review conversations and help resolve issues.
      </p>
      {!query.data?.length && (
        <p>
          {query.isLoading
            ? "Loading…"
            : "Your conversations will appear here when you have a request."}
        </p>
      )}
      {thread ? (
        <>
          <button
            disabled={busy}
            className="py-2 font-bold underline"
            onClick={() => {
              select("");
              edit("");
              setError("");
            }}
          >
            All conversations
          </button>
          <h3 className="font-bold">
            {thread.customer} · {thread.provider}
          </h3>
          <p>{thread.route}</p>
          <div
            className="max-h-[40dvh] space-y-3 overflow-y-auto"
            role="log"
            ref={(el) => {
              if (el && el.dataset["count"] !== String(thread.messages.length)) {
                el.scrollTop = el.scrollHeight;
                el.dataset["count"] = String(thread.messages.length);
              }
            }}
          >
            {thread.messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.by === thread.role
                    ? "ml-auto w-fit max-w-[90%] rounded-xl bg-signal/20 p-3"
                    : "w-fit max-w-[90%] rounded-xl bg-card p-3"
                }
              >
                <div className="text-xs text-muted-foreground">
                  {m.by} · {stamp(m.at)}
                </div>
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
              </div>
            ))}
          </div>
          {thread.closed ? (
            <p>Conversation archived</p>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <input
                disabled={busy}
                className="min-w-0 flex-1 rounded-xl border bg-card p-3 text-base"
                value={text}
                placeholder="Message"
                aria-label="Market message"
                maxLength={1500}
                onChange={(e) => edit(e.target.value)}
              />
              <button
                disabled={!text.trim() || busy}
                className="rounded-xl bg-signal px-4 font-bold text-black disabled:opacity-50"
              >
                Send
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        query.data?.map((t) => (
          <button
            key={t.thread}
            className="block w-full space-y-1 rounded-xl border bg-card p-4 text-left"
            onClick={() => select(t.thread)}
          >
            <strong>
              {t.customer} · {t.provider}
            </strong>
            <span className="block truncate">{t.route}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {t.ref} · {t.messages.at(-1)?.text || "Start conversation"}
            </span>
          </button>
        ))
      )}
    </section>
  );
}
