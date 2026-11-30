import { STATUS_LABEL } from "@/lib/map/layers";

// Tinted capsules that read well in light and dark mode.
const TONE: Record<string, string> = {
  confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  corroborated: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  unverified: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[status] ?? "bg-fill"}`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}
