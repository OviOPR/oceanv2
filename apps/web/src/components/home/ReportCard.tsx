import { StatusBadge } from "@/components/ui/StatusBadge";
import { FEED_KIND_LABEL, formatFeedDate, type FeedItem } from "@/lib/home/feed";
import { LAYERS } from "@/lib/map/layers";
import { Icon } from "@/components/ui/Icon";
import { reportIcon } from "@/lib/icons";

const rgb = ([r, g, b]: [number, number, number], a = 1) => `rgb(${r} ${g} ${b} / ${a})`;

/**
 * A story card for one agent report, with an icon for what happened in the
 * layer's map colour. Unverified reports are drawn faded (dashed edge, faded
 * icon and text) with the "Unverified — may be noise" label. `featured` is the
 * large lead story.
 */
export function ReportCard({ item, featured = false }: { item: FeedItem; featured?: boolean }) {
  const colour = LAYERS[item.kind].color;
  const faded = item.unverified;
  return (
    <article
      className={`bg-surface group flex overflow-hidden rounded-[var(--radius-card)] ${
        faded ? "border-line border border-dashed" : "shadow-[var(--shadow-float)]"
      } ${featured ? "flex-col md:flex-row" : "flex-col"}`}
    >
      {featured && (
        <div
          aria-hidden
          className={`relative grid min-h-[200px] place-items-center md:w-[42%] ${faded ? "opacity-50" : ""}`}
          style={{
            background: `radial-gradient(120% 120% at 30% 20%, ${rgb(colour, 0.35)}, ${rgb(colour, 0.06)})`,
          }}
        >
          <span
            className="grid h-24 w-24 place-items-center rounded-[28px] bg-white/85 shadow-[var(--shadow-float)]"
            style={{ color: rgb(colour) }}
          >
            <Icon name={reportIcon(item.kind, item.type)} className="h-12 w-12" />
          </span>
        </div>
      )}

      <div className={`flex flex-1 flex-col ${featured ? "p-7 sm:p-9" : "p-6"}`}>
        <div className="flex items-center gap-3">
          {!featured && (
            <span
              aria-hidden
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${faded ? "opacity-50" : ""}`}
              style={{ background: rgb(colour, 0.16), color: rgb(colour) }}
            >
              <Icon name={reportIcon(item.kind, item.type)} className="h-6 w-6" />
            </span>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
            <span className="text-muted font-semibold uppercase tracking-[0.06em]">
              {featured ? `Lead story · ${FEED_KIND_LABEL[item.kind]}` : FEED_KIND_LABEL[item.kind]}
            </span>
            {faded ? (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700">
                Unverified — may be noise
              </span>
            ) : (
              <StatusBadge status={item.status} />
            )}
          </div>
        </div>

        <div className={`mb-6 ${faded ? "text-ink/70" : ""}`}>
          <h3
            className={`headline leading-tight ${featured ? "mt-5 text-[30px] sm:text-[36px]" : "mt-4 text-[20px]"}`}
          >
            {item.title}
          </h3>
          <p className="text-muted mt-2 text-[13px]">
            <time dateTime={item.date}>{formatFeedDate(item.date)}</time>
            {item.location && <> · {item.location}</>}
          </p>
          {item.summary && (
            <p
              className={`mt-3 leading-relaxed ${featured ? "text-[17px]" : "line-clamp-3 text-[15px]"}`}
            >
              {item.summary}
            </p>
          )}
        </div>

        <div className="border-line text-muted mt-auto flex items-center justify-between gap-3 border-t pt-4 text-[12px]">
          <span className="min-w-0 truncate">
            {item.sourceCount > 1 ? `${item.sourceCount} sources` : "1 source"} · confidence{" "}
            {Math.round(item.confidence * 100)}%
          </span>
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-accent shrink-0 text-[13px] font-medium"
            title={item.sourceName}
          >
            Read source ›
          </a>
        </div>
      </div>
    </article>
  );
}
