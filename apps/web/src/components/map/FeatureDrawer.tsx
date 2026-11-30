"use client";

import { useEffect, useRef } from "react";
import { STATUS_LABEL, type LayerConfig } from "@/lib/map/layers";
import { ImpactEstimate } from "./ImpactEstimate";
import type { Selection } from "@/lib/map/types";

interface Props {
  selection: Selection;
  config: LayerConfig;
  onClose: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  confirmed: "bg-emerald-900/70 text-emerald-100 border-emerald-500/60",
  corroborated: "bg-sky-900/70 text-sky-100 border-sky-500/60",
  unverified: "bg-amber-900/70 text-amber-100 border-amber-500/60",
};

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function FeatureDrawer({ selection, config, onClose }: Props) {
  const p = selection.feature.properties;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, onClose]);

  const status = String(p.status ?? "");
  const confidence = Number(p.confidence);
  const sourceUrl = safeHttpUrl(p.source_url);
  const rows = config.fields
    .map((f) => ({
      label: f.label,
      value: f.format ? f.format(p[f.key], p) : String(p[f.key] ?? "—"),
    }))
    .filter((r) => r.value && r.value !== "—" && r.value !== "null");

  return (
    <aside
      role="dialog"
      aria-labelledby="feature-title"
      className="bg-abyss/97 border-tide/30 absolute inset-x-0 bottom-0 z-20 max-h-[60%] overflow-y-auto rounded-t-2xl border-t p-5 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-3 sm:max-h-[calc(100%-1.5rem)] sm:w-96 sm:rounded-2xl sm:border"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-tide text-xs font-semibold uppercase tracking-wider">{config.label}</p>
          <h2 id="feature-title" className="mt-1 break-words text-lg font-semibold">
            {config.title(p)}
          </h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="hover:bg-deep rounded-lg px-2 py-1 text-xl leading-none"
        >
          ×
        </button>
      </div>

      {rows.length > 0 && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-foam/60">{r.label}</dt>
              <dd className="break-words">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {typeof p.estimated_impact === "object" && p.estimated_impact !== null && (
        <ImpactEstimate
          impact={p.estimated_impact as Parameters<typeof ImpactEstimate>[0]["impact"]}
        />
      )}

      {Array.isArray(p.sources) && p.sources.length > 1 && (
        <section aria-label="All sources" className="border-tide/30 mt-5 border-t pt-4 text-sm">
          <h3 className="text-foam/60 mb-2 text-xs font-semibold uppercase tracking-wider">
            All reports ({p.sources.length})
          </h3>
          <ul className="flex flex-col gap-1.5">
            {(
              p.sources as {
                source_name?: string;
                source_url?: string;
                observed_date?: string;
                independent?: boolean;
                has_photo?: boolean;
              }[]
            ).map((s, i) => {
              const href = safeHttpUrl(s.source_url);
              return (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-tide break-all underline"
                    >
                      {s.source_name ?? href}
                    </a>
                  ) : (
                    <span>{s.source_name}</span>
                  )}
                  <span className="text-foam/50 text-xs">
                    {s.observed_date ?? ""}
                    {s.has_photo ? " · photo/video" : ""}
                    {s.independent === false ? " · copy of another report" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {safeHttpUrl(p.satellite_link) && (
        <p className="mt-4 text-sm">
          <a
            href={safeHttpUrl(p.satellite_link)!}
            target="_blank"
            rel="noopener noreferrer"
            className="text-tide underline"
          >
            Sentinel-2 imagery for this area
          </a>{" "}
          <span className="text-foam/50 text-xs">(not analysed)</span>
        </p>
      )}

      <section
        aria-label="Source and reliability"
        className="border-tide/30 mt-5 border-t pt-4 text-sm"
      >
        <h3 className="text-foam/60 mb-2 text-xs font-semibold uppercase tracking-wider">Source</h3>
        <p className="font-medium">{String(p.source_name ?? "Unknown source")}</p>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-tide break-all underline"
          >
            {sourceUrl}
          </a>
        )}
        <p className="text-foam/60 mt-1 text-xs">
          Retrieved {typeof p.retrieved_at === "string" ? p.retrieved_at.slice(0, 10) : "—"}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          {status && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status] ?? ""}`}
            >
              {STATUS_LABEL[status] ?? status}
            </span>
          )}
          {Number.isFinite(confidence) && (
            <span className="flex items-center gap-2 text-xs">
              Confidence
              <span
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(confidence * 100)}
                aria-label="Confidence"
                className="bg-deep inline-block h-1.5 w-20 overflow-hidden rounded-full"
              >
                <span className="bg-tide block h-full" style={{ width: `${confidence * 100}%` }} />
              </span>
              {Math.round(confidence * 100)}%
            </span>
          )}
        </div>
        {selection.layerId === "overlap" && (
          <p className="text-foam/60 mt-3 text-xs">
            Overlap counts only include data visible to you. Method: point-in-polygon against the
            protected area boundary.
          </p>
        )}
      </section>
    </aside>
  );
}
