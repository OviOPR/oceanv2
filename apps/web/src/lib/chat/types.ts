export interface Source {
  source_name: string;
  source_url: string;
  status?: string;
  confidence?: number;
}

/** Newline-delimited JSON events streamed from POST /api/chat. */
export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; label: string }
  | { type: "sources"; sources: Source[] }
  | { type: "error"; message: string }
  | { type: "done" };

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
