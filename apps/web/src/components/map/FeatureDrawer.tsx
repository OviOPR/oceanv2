"use client";

import { useEffect, useRef } from "react";
import type { LayerConfig } from "@/lib/map/layers";
import type { Selection } from "@/lib/map/types";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Icon } from "@/components/ui/Icon";
import { formatFeedDate, shortPlace } from "@/lib/home/feed";
import { reportIcon, type IconName } from "@/lib/icons";
import { ImpactEstimate } from "./ImpactEstimate";

interface Props {
  selection: Selection;
  config: LayerConfig;
  onClose: () => void;
  /** Opens the assistant with a question about this feature. */
  onAsk?: () => void;
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** The icon in the drawer header: the report's own icon, or the layer's. */
function featureIcon(layerId: string, p: Record<string, unknown>): IconName {
  if (layerId === "conflict") return reportIcon("conflict", String(p.incident_type ?? "other"));
  if (layerId === "waste") return reportIcon("waste", String(p.waste_type ?? ""));
  if (layerId === "pressure") return reportIcon("pressure", String(p.type ?? ""));
  const byLayer: Record<string, IconName> = {
    protected_areas: "shield",
    species: "fish",
    fishing: "ship",
  };
  return byLayer[layerId] ?? "alert";
}

const isoDay = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v : null);

/** Grouped section with an uppercase caption, like an iOS inset list. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="text-muted mb-1.5 px-1 text-[12px] font-medium uppercase tracking-wide">
        {title}
      </h3>
      <div className="bg-surface rounded-xl">{children}</div>
    </section>
  );
}

export function FeatureDrawer({ selection, config, onClose, onAsk }: Props) {
  const p = selection.feature.properties;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, onClose]);

  const status = String(p.status ?? "");
  const [r, g, b] = config.color;
  const tint = (a = 1) => `rgb(${r} ${g} ${b} / ${a})`;
  const when = isoDay(p.occurred_at) ?? isoDay(p.last_observed) ?? isoDay(p.observed_at);
  const place = shortPlace(typeof p.location_text === "string" ? p.location_text : null);
  const meta = [when ? formatFeedDate(when) : null, place].filter(Boolean).join(" · ");
  const sourceCount = Number(p.source_count) || (Array.isArray(p.sources) ? p.sources.length : 1);
  const confidence = Number(p.confidence);
  const sourceUrl = safeHttpUrl(p.source_url);
  const satellite = safeHttpUrl(p.satellite_link);
  const rows = config.fields
    .map((f) => ({
      label: f.label,
      value: f.format ? f.format(p[f.key], p) : String(p[f.key] ?? "—"),
    }))
    .filter((r) => r.value && r.value !== "—" && r.value !== "null");
  const summaryKeys = new Set(["Summary", "Description"]);
  const facts = rows.filter((r) => !summaryKeys.has(r.label));
  const summary = rows.find((r) => summaryKeys.has(r.label))?.value;
  const sources = Array.isArray(p.sources)
    ? (p.sources as {
        source_name?: string;
        source_url?: string;
        observed_date?: string;
        independent?: boolean;
        has_photo?: boolean;
      }[])
    : [];

  return (
    <aside
      role="dialog"
      aria-labelledby="feature-title"
      className="bg-canvas/95 border-line absolute inset-x-0 bottom-0 z-20 max-h-[65%] overflow-y-auto rounded-t-[1.5rem] border-t px-4 pb-6 pt-2 shadow-[0_-8px_32px_rgb(0_0_0/0.18)] backdrop-blur-xl sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-3 sm:max-h-[calc(100%-1.5rem)] sm:w-[24rem] sm:rounded-[1.5rem] sm:border sm:pt-4"
    >
      {/* grabber (phone sheet) */}
      <div aria-hidden className="bg-fill mx-auto mb-3 h-1.5 w-10 rounded-full sm:hidden" />
      {/* Header in the same shape as the home page report cards. */}
      <div className="flex items-start justify-between gap-4 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${status === "unverified" ? "opacity-50" : ""}`}
              style={{ background: tint(0.16), color: tint() }}
            >
              <Icon name={featureIcon(selection.layerId, p)} className="h-6 w-6" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
              <span className="text-muted font-semibold uppercase tracking-[0.06em]">
                {config.label}
              </span>
              {status === "unverified" ? (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700">
                  Unverified — may be noise
                </span>
              ) : (
                status && <StatusBadge status={status} />
              )}
            </div>
          </div>
          <h2 id="feature-title" className="headline mt-4 break-words text-[24px] leading-tight">
            {config.title(p)}
          </h2>
          {meta && <p className="text-muted mt-1.5 text-[13px]">{meta}</p>}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close details"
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
      </div>

      <div className="border-line text-muted mt-4 flex items-center justify-between gap-3 border-y px-1 py-3 text-[12px]">
        <span className="tabular-nums">
          {sourceCount > 1 ? `${sourceCount} sources` : "1 source"}
          {Number.isFinite(confidence) && ` · confidence ${Math.round(confidence * 100)}%`}
        </span>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-accent shrink-0 text-[13px] font-medium"
          >
            Read source ›
          </a>
        )}
      </div>

      {status === "unverified" && (
        <p
          role="note"
          className="mt-4 rounded-2xl bg-amber-500/15 px-4 py-3 text-[13px] leading-snug text-amber-800"
        >
          <strong className="font-semibold">Unverified — may be noise.</strong> An automated agent
          found this in news or social media. No independent source has confirmed it and no analyst
          has reviewed it yet. It is not counted in our numbers.
        </p>
      )}

      {onAsk && (
        <button
          type="button"
          onClick={onAsk}
          className="bg-accent mt-4 w-full rounded-full px-4 py-2.5 text-[14px] font-medium text-white transition-opacity hover:opacity-90"
        >
          Ask Nereus about this
        </button>
      )}

      {summary && <p className="mt-4 px-1 text-[15px] leading-relaxed">{summary}</p>}

      {facts.length > 0 && (
        <Group title="Details">
          <dl className="divide-line divide-y">
            {facts.map((r) => (
              <div key={r.label} className="flex justify-between gap-4 px-4 py-2.5 text-[14px]">
                <dt className="text-muted shrink-0">{r.label}</dt>
                <dd className="break-words text-right">{r.value}</dd>
              </div>
            ))}
          </dl>
        </Group>
      )}

      {typeof p.estimated_impact === "object" && p.estimated_impact !== null && (
        <ImpactEstimate
          impact={p.estimated_impact as Parameters<typeof ImpactEstimate>[0]["impact"]}
        />
      )}

      <Group title={sources.length > 1 ? `Sources (${sources.length})` : "Source"}>
        <ul className="divide-line divide-y">
          {(sources.length > 1
            ? sources
            : [
                {
                  source_name: String(p.source_name ?? "Unknown source"),
                  source_url: sourceUrl ?? undefined,
                },
              ]
          ).map((s, i) => {
            const href = safeHttpUrl(s.source_url);
            const meta = [
              s.observed_date,
              s.has_photo ? "photo/video" : null,
              s.independent === false ? "copy of another report" : null,
            ].filter(Boolean);
            return (
              <li key={i}>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">
                        {s.source_name ?? hostname(href)}
                      </span>
                      <span className="text-muted block truncate text-[12px]">
                        {[hostname(href), ...meta].join(" · ")}
                      </span>
                    </span>
                    <span aria-hidden className="text-accent text-lg">
                      ↗
                    </span>
                  </a>
                ) : (
                  <p className="px-4 py-2.5 text-[14px]">{s.source_name}</p>
                )}
              </li>
            );
          })}
        </ul>
      </Group>
      <p className="text-muted mt-2 px-1 text-[12px]">
        Retrieved {typeof p.retrieved_at === "string" ? p.retrieved_at.slice(0, 10) : "—"}
        {selection.layerId === "overlap" &&
          " · counts include only data visible to you (point-in-polygon)"}
      </p>

      {satellite && (
        <a
          href={satellite}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent mt-4 block px-1 text-[14px] font-medium"
        >
          Sentinel-2 imagery for this area ↗{" "}
          <span className="text-muted text-[12px] font-normal">(not analysed)</span>
        </a>
      )}
    </aside>
  );
}
