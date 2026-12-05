"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { startSync } from "@/lib/sync/actions";

interface Props {
  /** Pre-formatted on the server ("3 h ago"), or null before the first sync. */
  updated: string | null;
  running: boolean;
  canSync: boolean;
}

/** "Updated 3 h ago" for everyone; analysts also get the Sync button and the run history. */
export function SyncStatus({ updated, running, canSync }: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [started, setStarted] = useState(running);

  const sync = () =>
    startTransition(async () => {
      const r = await startSync();
      setMessage(r.message);
      if (r.ok) setStarted(true);
    });

  const busy = pending || started;
  return (
    <div className="relative flex items-center gap-2">
      <span
        className="text-muted hidden text-[12px] lg:inline"
        title="When the news agents last ran"
      >
        {busy ? "Syncing…" : updated ? `Updated ${updated}` : "Not synced yet"}
      </span>
      {canSync && (
        <>
          <button
            type="button"
            onClick={sync}
            disabled={busy}
            aria-label={busy ? "Syncing" : "Sync news agents now"}
            title="Run the news agents now (costs API credit)"
            className="bg-fill text-ink hover:bg-accent/15 grid h-7 w-7 place-items-center rounded-full transition-colors disabled:opacity-60"
          >
            <svg
              viewBox="0 0 24 24"
              className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9" />
              <path d="M18.5 3v4h-4M5.5 21v-4h4" />
            </svg>
          </button>
          <Link href="/admin/agents" className="text-accent hidden text-[12px] sm:inline">
            History
          </Link>
        </>
      )}
      {message && (
        <p
          role="status"
          className="material border-line absolute right-0 top-9 w-64 rounded-2xl border px-3 py-2 text-[12px] shadow-[var(--shadow-float)]"
        >
          {message}
        </p>
      )}
    </div>
  );
}
