"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { MapContext } from "@ocean/shared";
import { EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import type { ChatEvent, Source } from "@/lib/chat/types";
import { NereusMark } from "@/components/brand/NereusMark";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Markdown } from "./Markdown";

interface Message {
  role: "user" | "assistant";
  content: string;
  tools?: string[];
  sources?: Source[];
  error?: string;
  pending?: boolean;
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function Sources({ sources }: { sources: Source[] }) {
  return (
    <details className="group mt-3">
      <summary className="text-accent cursor-pointer list-none text-[13px] font-medium">
        <span className="inline-flex items-center gap-1">
          {sources.length} source{sources.length === 1 ? "" : "s"}
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 transition-transform group-open:rotate-90"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden
          >
            <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <ul className="bg-surface divide-line mt-2 divide-y rounded-xl">
        {sources.slice(0, 30).map((s) => (
          <li key={`${s.source_name}|${s.source_url}`}>
            <a
              href={s.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium">{s.source_name}</span>
                <span className="text-muted block truncate text-[12px]">
                  {hostname(s.source_url)}
                  {s.confidence !== undefined &&
                    Number.isFinite(s.confidence) &&
                    ` · ${Math.round(s.confidence * 100)}%`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {s.status && <StatusBadge status={s.status} />}
                <span aria-hidden className="text-accent">
                  ↗
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {sources.length > 30 && (
        <p className="text-muted mt-1 text-xs">…and {sources.length - 30} more</p>
      )}
    </details>
  );
}

interface ChatProps {
  /** "page" = the full /chat page; "panel" = the side panel on the map. */
  variant?: "page" | "panel";
  examples?: readonly string[];
  /** Map page only: what the user sees, sent with each question. */
  getMapContext?: () => MapContext | undefined;
  /** Puts text in the input (not sent) whenever `key` changes. */
  draft?: { text: string; key: number };
  onClose?: () => void;
}

export function Chat({
  variant = "page",
  examples = EXAMPLE_QUESTIONS,
  getMapContext,
  draft,
  onClose,
}: ChatProps = {}) {
  const panel = variant === "panel";
  const inputId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // /chat?q=… (links from the home page) types the question in; the visitor sends it.
  useEffect(() => {
    if (panel) return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setInput(q.slice(0, 500));
  }, [panel]);

  // "Ask about this" on the map: type the question in, focus, let the visitor send it.
  useEffect(() => {
    if (!draft) return;
    setInput(draft.text.slice(0, 500));
    inputRef.current?.focus();
  }, [draft]);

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
          map_context: getMapContext?.(),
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
    <div
      className={
        panel
          ? "flex h-full w-full flex-col px-4"
          : "mx-auto flex h-full w-full max-w-3xl flex-col px-4 sm:px-6"
      }
    >
      {panel && (
        <div className="border-line -mx-4 flex items-center gap-3 border-b px-4 py-3">
          <NereusMark size={28} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold leading-tight">Ask Nereus</h2>
            <p className="text-muted truncate text-[12px]">
              {getMapContext
                ? "Knows what\u2019s on your map"
                : "AI assistant · answers from our data"}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="bg-fill text-muted hover:text-ink grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                aria-hidden
              >
                <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      )}
      <div className={`flex-1 overflow-y-auto ${panel ? "py-4" : "py-6"}`} aria-live="polite">
        {messages.length === 0 && panel ? (
          <div className="flex flex-col gap-4 pt-2">
            <p className="text-muted text-[14px] leading-relaxed">
              {getMapContext
                ? "Ask about the ocean in general, or about what you see on the map: the area in view, the layers you have on and the point you selected. Every answer comes from our data, with sources."
                : "Ask about protected areas, wildlife, pollution or incidents in the Black Sea and the Mediterranean. Every answer comes from our data, with sources. If the data doesn\u2019t cover it, Nereus says so."}
            </p>
            <ul className="flex flex-col gap-2">
              {examples.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => send(q)}
                    className="bg-surface hover:bg-fill w-full rounded-2xl px-3.5 py-2.5 text-left text-[14px] shadow-[var(--shadow-float)] transition-colors"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center gap-8 pt-10 text-center">
            <NereusMark size={56} />
            <div>
              <h1 className="headline text-4xl sm:text-5xl">Ask Nereus</h1>
              <p className="text-muted mx-auto mt-3 max-w-xl text-[17px] leading-relaxed">
                Answers come only from our data, with a source, a status and a confidence for every
                claim. If the data doesn&apos;t cover your question, Nereus will say so.
              </p>
            </div>
            <ul className="grid w-full gap-2 text-left sm:grid-cols-2">
              {examples.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => send(q)}
                    className="bg-surface h-full w-full rounded-2xl px-4 py-3.5 text-left text-[14px] shadow-[var(--shadow-float)] transition-transform hover:-translate-y-0.5"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className={`flex flex-col ${panel ? "gap-5" : "gap-6"}`}>
            {messages.map((m, i) => (
              <li key={i} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
                {m.role === "user" ? (
                  <p
                    className={`bg-accent text-accent-ink max-w-[85%] whitespace-pre-wrap rounded-[1.25rem] rounded-br-md px-4 py-2.5 ${panel ? "text-[14px]" : "text-[15px]"}`}
                  >
                    {m.content}
                  </p>
                ) : (
                  <>
                    {!panel && <NereusMark size={28} className="mt-0.5 shrink-0" />}
                    <div className={`min-w-0 flex-1 ${panel ? "text-[14px]" : "text-[15px]"}`}>
                      {m.tools && m.tools.length > 0 && (
                        <p className="text-muted mb-2 flex items-center gap-2 text-[12px]">
                          {m.pending && (
                            <span
                              className="bg-accent h-1.5 w-1.5 animate-pulse rounded-full"
                              aria-hidden
                            />
                          )}
                          {[...new Set(m.tools)].join(" · ")}
                        </p>
                      )}
                      {m.content ? (
                        <Markdown text={m.content} />
                      ) : (
                        m.pending &&
                        !m.error && (
                          <p className="text-muted flex items-center gap-1" aria-label="Thinking">
                            <span className="bg-muted h-2 w-2 animate-bounce rounded-full [animation-delay:-0.3s]" />
                            <span className="bg-muted h-2 w-2 animate-bounce rounded-full [animation-delay:-0.15s]" />
                            <span className="bg-muted h-2 w-2 animate-bounce rounded-full" />
                          </p>
                        )
                      )}
                      {m.error && (
                        <p
                          role="alert"
                          className="mt-2 rounded-xl bg-red-500/10 px-3 py-2 text-[14px] text-red-700 dark:text-red-300"
                        >
                          {m.error}
                        </p>
                      )}
                      {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
                    </div>
                  </>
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
        className="pb-2 pt-3"
      >
        <div className="bg-surface border-line flex items-end gap-2 rounded-[1.5rem] border py-1.5 pl-4 pr-1.5 shadow-[var(--shadow-float)]">
          <label htmlFor={inputId} className="sr-only">
            Your question
          </label>
          <textarea
            ref={inputRef}
            id={inputId}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder={
              getMapContext
                ? "Ask about this area, or anything else…"
                : "Ask about protected areas, species, fishing…"
            }
            className="placeholder:text-muted max-h-40 min-h-[2.25rem] flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none [field-sizing:content]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Send"
            className="bg-accent text-accent-ink grid h-9 w-9 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-30"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              aria-hidden
            >
              <path d="M12 19V5m-6 6 6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </form>
      <p className="text-muted pb-3 text-center text-[11px]">
        AI answers can be wrong. Check the linked sources before relying on them.
      </p>
    </div>
  );
}
