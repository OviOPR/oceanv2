export const usd = (v: unknown) => `$${Number(v ?? 0).toFixed(4)}`;
export const when = (v: unknown) =>
  typeof v === "string" ? new Date(v).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—";

export const STATUS_STYLE: Record<string, string> = {
  succeeded: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  running: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  failed: "bg-red-500/15 text-red-700 dark:text-red-300",
  budget_exceeded: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  step_limit: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};
