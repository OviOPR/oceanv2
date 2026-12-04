import { StatusBadge } from "@/components/ui/StatusBadge";
import { FEED_KIND_LABEL, formatFeedDate, type FeedItem } from "@/lib/home/feed";
import { LAYERS } from "@/lib/map/layers";

const rgb = ([r, g, b]: [number, number, number], a = 1) => `rgb(${r} ${g} ${b} / ${a})`;

/**
 * A story-style card for one agent report. Unverified reports are drawn faded,
 * with a dashed edge and the "Unverified — may be noise" label.
 */
export function ReportCard({ item }: { item: FeedItem }) {
  const colour = LAYERS[item.kind].color;
  return (
    <article
      className={`bg-surface flex flex-col overflow-hidden rounded-[var(--radius-card)] shadow-[var(--shadow-float)] ${
        item.unverified ? "border-line border border-dashed opacity-60 shadow-none" : ""
      }`}
    >
      {/* Thumbnail: the layer colour as on the map, not a photo. */}
      <div
        aria-hidden
        className="relative h-28 overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${rgb(colour, 0.32)}, ${rgb(colour, 0.08)})`,
        }}
      >
        <svg
          viewBox="0 0 300 112"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
        >
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M0 ${58 + i * 18} C 70 ${44 + i * 18}, 140 ${76 + i * 18}, 210 ${60 + i * 18} S 280 ${50 + i * 18}, 300 ${58 + i * 18}`}
              fill="none"
              stroke={rgb(colour, 0.45)}
              strokeWidth={1}
            />
          ))}
        </svg>
        <span
          className="absolute left-6 top-6 h-4 w-4 rounded-full ring-[3px] ring-white/80"
          style={{ background: rgb(colour) }}
        />
      </div>

      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-muted font-semibold uppercase tracking-[0.06em]">
            {FEED_KIND_LABEL[item.kind]}
          </span>
          {item.unverified ? (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
              Unverified — may be noise
            </span>
          ) : (
            <StatusBadge status={item.status} />
          )}
        </div>

        <h3 className="headline mt-3 text-[22px] leading-tight">{item.title}</h3>
        <p className="text-muted mt-2 text-[13px]">
          <time dateTime={item.date}>{formatFeedDate(item.date)}</time>
          {item.location && <> · {item.location}</>}
        </p>
        {item.summary && <p className="mt-3 text-[15px] leading-relaxed">{item.summary}</p>}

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
