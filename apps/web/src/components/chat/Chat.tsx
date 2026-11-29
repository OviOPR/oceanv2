"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatEvent, Source } from "@/lib/chat/types";
import { Markdown } from "./Markdown";

interface Message {
  role: "user" | "assistant";
  content: string;
  tools?: string[];
  sources?: Source[];
  error?: string;
  pending?: boolean;
}

const EXAMPLES = [
  "Which marine protected areas are in the Black Sea?",
  "Summarise the Danube Delta protected area.",
  "Which species have been observed most often in the Black Sea since 2015?",
  "Are there any pressure events inside protected areas in the Mediterranean?",
];

const STATUS_STYLE: Record<string, string> = {
  confirmed: "border-emerald-500/60 text-emerald-200",
  corroborated: "border-sky-500/60 text-sky-200",
  unverified: "border-amber-500/60 text-amber-200",
};

function Sources({ sources }: { sources: Source[] }) {
  return (
    <details className="border-tide/30 mt-3 rounded-lg border px-3 py-2 text-sm">
      <summary className="text-foam/80 cursor-pointer font-medium">
        Sources used ({sources.length})
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {sources.slice(0, 30).map((s) => (
          <li
            key={`${s.source_name}|${s.source_url}`}
            className="flex flex-wrap items-center gap-2"
          >
            <a
              href={s.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-tide break-all underline"
            >
              {s.source_name}
            </a>
            {s.status && (
              <span className={`rounded-full border px-2 text-xs ${STATUS_STYLE[s.status] ?? ""}`}>
                {s.status}
              </span>
            )}
            {s.confidence !== undefined && Number.isFinite(s.confidence) && (
              <span className="text-foam/60 text-xs">
                {Math.round(s.confidence * 100)}% confidence
              </span>
            )}
          </li>
        ))}
      </ul>
      {sources.length > 30 && (
        <p className="text-foam/60 mt-1 text-xs">…and {sources.length - 30} more</p>
      )}
    </details>
  );
}

export function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const updateLast = (fn: (m: Message) => Message) =>
    setMessages((all) => [...all.slice(0, -1), fn(all.at(-1)!)]);

  async function send(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const history = [
      ...messages.filter((m) => !m.error && m.content),
      { role: "user" as const, content: text },
    ];
    setMessages([
      ...messages,
      { role: "user", content: text },
      { role: "assistant", content: "", pending: true, tools: [] },
    ]);
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: history.slice(-20).map(({ role, content }) => ({ role, content })),
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Request failed (${res.status}).`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as ChatEvent;
          if (event.type === "text")
            updateLast((m) => ({ ...m, content: m.content + event.delta }));
          else if (event.type === "tool")
            updateLast((m) => ({ ...m, tools: [...(m.tools ?? []), event.label] }));
          else if (event.type === "sources") updateLast((m) => ({ ...m, sources: event.sources }));
          else if (event.type === "error") updateLast((m) => ({ ...m, error: event.message }));
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        updateLast((m) => ({
          ...m,
          error: err instanceof Error ? err.message : "Request failed.",
        }));
      }
    } finally {
      updateLast((m) => ({ ...m, pending: false }));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-4 sm:px-6">
      <div className="flex-1 overflow-y-auto py-6" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex flex-col gap-5 pt-6">
            <div>
              <h1 className="text-3xl font-bold">Ask about the ocean</h1>
              <p className="text-foam/70 mt-2">
                Answers come only from our datasets — protected areas, species observations,
                fishing, pressures and reports — with a source, status and confidence for every
                claim. If the data doesn&apos;t cover your question, the assistant will say so.
              </p>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {EXAMPLES.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => send(q)}
                    className="border-tide/30 hover:bg-deep/70 w-full rounded-xl border px-4 py-3 text-left text-sm"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="flex flex-col gap-6">
            {messages.map((m, i) => (
              <li key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                {m.role === "user" ? (
                  <p className="bg-tide/25 max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm px-4 py-2.5">
                    {m.content}
                  </p>
                ) : (
                  <div className="max-w-full">
                    {m.tools && m.tools.length > 0 && (
                      <p className="text-foam/50 mb-2 text-xs">
                        {[...new Set(m.tools)].join(" · ")}
                        {m.pending && "…"}
                      </p>
                    )}
                    {m.content ? (
                      <Markdown text={m.content} />
                    ) : (
                      m.pending && !m.error && <p className="text-foam/60 text-sm">Thinking…</p>
                    )}
                    {m.error && (
                      <p
                        role="alert"
                        className="mt-2 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200"
                      >
                        {m.error}
                      </p>
                    )}
                    {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="border-tide/20 flex items-end gap-2 border-t py-3"
      >
        <label htmlFor="chat-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder="Ask about protected areas, species, fishing or pressures…"
          className="bg-deep/60 border-tide/40 focus:border-tide flex-1 resize-none rounded-xl border px-3 py-2 outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="bg-tide text-abyss rounded-xl px-4 py-2.5 font-semibold disabled:opacity-50"
        >
          {busy ? "…" : "Ask"}
        </button>
      </form>
      <p className="text-foam/40 pb-3 text-center text-xs">
        AI answers can be wrong. Check the linked sources before relying on them.
      </p>
    </div>
  );
}
