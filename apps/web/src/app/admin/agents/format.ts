export const usd = (v: unknown) => `$${Number(v ?? 0).toFixed(4)}`;
export const when = (v: unknown) =>
  typeof v === "string" ? new Date(v).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—";

export const STATUS_STYLE: Record<string, string> = {
  succeeded: "border-emerald-500/60 text-emerald-200",
  running: "border-sky-500/60 text-sky-200",
  failed: "border-red-500/60 text-red-200",
  budget_exceeded: "border-amber-500/60 text-amber-200",
  step_limit: "border-amber-500/60 text-amber-200",
};
