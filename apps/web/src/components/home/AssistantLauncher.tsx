"use client";

import { useEffect, useRef, useState } from "react";
import { NereusMark } from "@/components/brand/NereusMark";
import { Chat } from "@/components/chat/Chat";

/**
 * The Nereus assistant on the home page: a floating "Ask Nereus · AI" button
 * in the corner that opens the chat as a panel (a bottom sheet on phones).
 * The panel stays mounted while closed, so the conversation survives.
 */
export function AssistantLauncher() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <aside
        id="home-assistant"
        aria-label="Nereus assistant"
        hidden={!open}
        className="bg-canvas border-line fixed inset-x-0 bottom-0 z-40 h-[85dvh] overflow-hidden rounded-t-[1.5rem] border-t shadow-[0_-8px_32px_rgb(11_61_145/0.18)] sm:inset-x-auto sm:bottom-24 sm:right-5 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-[1.5rem] sm:border"
      >
        <Chat variant="panel" onClose={() => setOpen(false)} />
      </aside>

      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="home-assistant"
        className={`bg-accent fixed bottom-5 right-5 z-40 items-center gap-2.5 rounded-full py-2 pl-2 pr-5 text-white shadow-[0_10px_30px_rgb(11_61_145/0.35)] transition-transform hover:scale-[1.03] ${
          open ? "hidden sm:flex" : "flex"
        }`}
      >
        <span className="relative grid h-10 w-10 place-items-center rounded-full bg-white">
          <NereusMark size={28} />
          {/* "Online" dot, so it reads as a live assistant. */}
          <span
            aria-hidden
            className="ring-accent absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-[#7fe7d6] ring-2"
          />
        </span>
        <span className="flex flex-col items-start leading-tight">
          <span className="text-[15px] font-semibold">{open ? "Close" : "Ask Nereus"}</span>
          <span className="text-[11px] text-white/75">AI assistant</span>
        </span>
      </button>
    </>
  );
}
