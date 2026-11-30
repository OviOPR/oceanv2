import type Anthropic from "@anthropic-ai/sdk";
import { embedPassages, toPgVector } from "@ocean/embeddings";
import { optionalEnv } from "../env";
import { geocodeWithFallback } from "../agents/geocode";
import { startRun } from "../agents/framework/recorder";
import type { RunTrigger } from "../agents/framework/types";
import type { Sql } from "../ingest/db";
import { inRegions } from "../ingest/regions";
import { EXTRACTION_MODEL, extractBatch, type Extraction } from "./extract";
import {
  aggregateHotspot,
  MERGE_RADIUS_KM,
  MERGE_WINDOW_DAYS,
  sentinelLink,
  type ReportForAggregate,
} from "./merge";
import { looksRelevant } from "./prefilter";
import { isOfficialPublisher } from "./score";
import { WASTE_SOURCES } from "./sources";
import type { RawItem } from "./types";

export const NEAR_DUPLICATE_SIMILARITY = 0.92;
const BATCH = 10;

export interface WastePipelineOptions {
  sql: Sql;
  client: Anthropic;
  days: number;
  maxItems?: number;
  budgetUsd?: number;
  trigger: RunTrigger;
  /** For tests/replays: use these items instead of fetching. */
  items?: RawItem[];
  log?: (m: string) => void;
}

export async function runWastePipeline(opts: WastePipelineOptions) {
  const { sql, client, days } = opts;
  const maxItems = opts.maxItems ?? 80;
  const budget = opts.budgetUsd ?? 1.5;
  const log = opts.log ?? ((m: string) => console.log(`[waste] ${m}`));
  const rec = await startRun(sql, {
    agent: "waste-hotspot",
    trigger: opts.trigger,
    model: EXTRACTION_MODEL,
    input: { days, maxItems, sources: opts.items ? "provided" : WASTE_SOURCES.map((s) => s.key) },
    maxSteps: Math.ceil(maxItems / BATCH),
    budgetUsd: budget,
  });
  const stats = {
    fetched: 0,
    relevant: 0,
    newItems: 0,
    urlDuplicates: 0,
    nearDuplicates: 0,
    extracted: 0,
    reports: 0,
    discarded: 0,
    outsideRegion: 0,
    geocodeFailed: 0,
    hotspotsCreated: 0,
    hotspotsMerged: 0,
    corroborated: 0,
  };

  try {
    // 1. Fetch -------------------------------------------------------------
    const raw: RawItem[] = opts.items ?? [];
    if (!opts.items) {
      for (const source of WASTE_SOURCES) {
        const missing = source.requiredEnv.filter((k) => !optionalEnv(k));
        const t0 = Date.now();
        if (missing.length) {
          await rec.tool(
            `fetch:${source.key}`,
            { days },
            { skipped: `missing ${missing.join(", ")}` },
            0,
          );
          log(`${source.key}: skipped (missing ${missing.join(", ")})`);
          continue;
        }
        try {
          const items = await source.fetch({ days, log });
          raw.push(...items);
          await rec.tool(`fetch:${source.key}`, { days }, { items: items.length }, Date.now() - t0);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await rec.tool(
            `fetch:${source.key}`,
            { days },
            { error: message },
            Date.now() - t0,
            true,
          );
          log(`${source.key}: failed (${message})`);
        }
      }
    }
    stats.fetched = raw.length;

    // 2. Keyword prefilter + in-batch URL dedupe -----------------------------
    const byUrl = new Map<string, RawItem>();
    for (const item of raw) {
      // First occurrence wins: a later repeat of the same URL must not replace it.
      if (!byUrl.has(item.url) && looksRelevant(`${item.title} ${item.content}`))
        byUrl.set(item.url, item);
    }
    stats.relevant = byUrl.size;

    // 3. URL dedupe against everything seen before ---------------------------
    const fresh: { id: number; item: RawItem }[] = [];
    for (const item of byUrl.values()) {
      const rows = await sql<{ id: number }[]>`
        insert into public.agent_items (source_key, source_name, source_url, title, content, published_at,
                                        publisher, language, has_media, discovered_by_run)
        values (${`waste:${item.sourceKey}`}, ${item.sourceName}, ${item.url}, ${item.title}, ${item.content},
                ${item.publishedAt}, ${item.publisher}, ${item.language}, ${item.hasMedia}, ${rec.runId})
        on conflict (source_url) do nothing
        returning id`;
      if (rows[0]) fresh.push({ id: Number(rows[0].id), item });
      else stats.urlDuplicates++;
    }
    stats.newItems = fresh.length;

    // 4. Text-similarity dedupe (syndicated copies, cross-posts) -----------------
    const t4 = Date.now();
    const vectors = await embedPassages(
      fresh.map((f) => `${f.item.title}\n${f.item.content}`.slice(0, 1500)),
    );
    for (const [i, f] of fresh.entries()) {
      const v = toPgVector(vectors[i]!);
      await sql`update public.agent_items set embedding = ${v}::extensions.vector where id = ${f.id}`;
      const [dup] = await sql<{ id: number; similarity: number }[]>`
        select id, 1 - (embedding <=> ${v}::extensions.vector) as similarity
        from public.agent_items
        where id < ${f.id} and embedding is not null and created_at > now() - interval '14 days'
        order by embedding <=> ${v}::extensions.vector
        limit 1`;
      if (dup && dup.similarity >= NEAR_DUPLICATE_SIMILARITY) {
        await sql`update public.agent_items set near_duplicate_of = ${dup.id} where id = ${f.id}`;
        stats.nearDuplicates++;
      }
    }
    await rec.tool(
      "dedupe",
      { fetched: stats.fetched },
      {
        relevant: stats.relevant,
        new: stats.newItems,
        url_duplicates: stats.urlDuplicates,
        near_duplicates: stats.nearDuplicates,
      },
      Date.now() - t4,
    );

    // 5. Extraction (batched, budget-capped) ------------------------------------
    const queue = fresh
      .sort((a, b) => (b.item.publishedAt ?? "").localeCompare(a.item.publishedAt ?? ""))
      .slice(0, maxItems);
    const extractions = new Map<number, Extraction>();
    for (let i = 0; i < queue.length; i += BATCH) {
      if (rec.spent() >= budget) {
        log(`budget reached; ${queue.length - i} items left for the next run`);
        break;
      }
      const batch = queue.slice(i, i + BATCH);
      const t0 = Date.now();
      const out = await extractBatch(
        client,
        batch.map((b) => ({
          item_id: b.id,
          published_at: b.item.publishedAt,
          text: `${b.item.title}\n${b.item.content}`,
        })),
      );
      await rec.model(
        out.usage,
        out.cost,
        { item_ids: batch.map((b) => b.id), results: out.results },
        out.refused ? "refusal" : "end_turn",
        Date.now() - t0,
      );
      for (const r of out.results) extractions.set(r.item_id, r);
    }
    stats.extracted = extractions.size;

    // 6. Geocode, region filter, store reports ---------------------------------
    const touched = new Set<number>();
    for (const { id, item } of queue) {
      const e = extractions.get(id);
      if (!e) continue; // not processed this run (budget); stays 'new'
      const discard = async (why: string) => {
        stats.discarded++;
        await sql`update public.agent_items set processing_status = 'discarded', relevance_note = ${why} where id = ${id}`;
      };
      if (!e.is_waste_report || !e.waste_type || !e.location_text) {
        await discard("not a located waste report");
        continue;
      }
      const place = await geocodeWithFallback(e.location_text);
      if (!place) {
        stats.geocodeFailed++;
        await discard(`could not geocode "${e.location_text}"`);
        continue;
      }
      if (!inRegions(place.lon, place.lat)) {
        stats.outsideRegion++;
        await discard(`outside Black Sea/Mediterranean (${place.display_name})`);
        continue;
      }
      const observed = e.observed_date ?? item.publishedAt?.slice(0, 10) ?? null;
      const [report] = await sql<{ id: number }[]>`
        insert into public.waste_reports (agent_item_id, agent_run_id, waste_type, size_estimate, observed_date, language,
          location_text, publisher, has_photo, is_official, summary, geom, source_url, source_name, confidence)
        values (${id}, ${rec.runId}, ${e.waste_type}, ${e.size_estimate}, ${observed}, ${e.language ?? item.language},
          ${place.display_name}, ${item.publisher}, ${item.hasMedia}, ${isOfficialPublisher(item.publisher)}, ${e.summary_en},
          extensions.st_setsrid(extensions.st_makepoint(${place.lon}, ${place.lat}), 4326),
          ${item.url}, ${item.sourceName}, 0.3)
        on conflict (agent_item_id) do nothing
        returning id`;
      await sql`update public.agent_items set processing_status = 'analyzed' where id = ${id}`;
      if (!report) continue;
      stats.reports++;

      // 7. Merge into a hotspot of the same waste type within 10 km / 7 days.
      const [hit] = await sql<{ id: number }[]>`
        select id from public.nearby_waste_hotspots(${place.lon}, ${place.lat}, ${observed}, ${MERGE_RADIUS_KM}, ${MERGE_WINDOW_DAYS})
        where waste_type = ${e.waste_type} limit 1`;
      let hotspotId = hit ? Number(hit.id) : null;
      if (hotspotId) stats.hotspotsMerged++;
      else {
        const [created] = await sql<{ id: number }[]>`
          insert into public.waste_hotspots (external_id, waste_type, observed_at, description, location_text, geom,
            source_url, source_name, retrieved_at, confidence, status, review_status, agent_run_id, agent_item_id)
          values (${`waste-report-${report.id}`}, ${e.waste_type}, ${observed}, ${e.summary_en}, ${place.display_name},
            extensions.st_setsrid(extensions.st_makepoint(${place.lon}, ${place.lat}), 4326),
            ${item.url}, ${item.sourceName}, now(), 0.3, 'unverified', 'pending', ${rec.runId}, ${id})
          returning id`;
        hotspotId = Number(created!.id);
        stats.hotspotsCreated++;
      }
      await sql`update public.waste_reports set hotspot_id = ${hotspotId} where id = ${report.id}`;
      touched.add(hotspotId);
    }

    // 8. Recompute touched hotspots (sources, confidence, corroboration) --------
    for (const hotspotId of touched) {
      const reports = await sql<ReportForAggregate[]>`
        select r.waste_type, r.size_estimate, r.observed_date::text as observed_date, r.language, r.publisher,
               r.has_photo, r.is_official, extensions.st_x(r.geom) as lon, extensions.st_y(r.geom) as lat,
               r.source_url, r.source_name, i.near_duplicate_of, r.agent_item_id
        from public.waste_reports r join public.agent_items i on i.id = r.agent_item_id
        where r.hotspot_id = ${hotspotId} order by r.observed_date nulls last, r.id`;
      const a = aggregateHotspot(
        reports.map((r) => ({
          ...r,
          lon: Number(r.lon),
          lat: Number(r.lat),
          near_duplicate_of: r.near_duplicate_of ? Number(r.near_duplicate_of) : null,
          agent_item_id: Number(r.agent_item_id),
        })),
      );
      if (a.status === "corroborated") stats.corroborated++;
      const latest = await sql<
        { summary: string | null }[]
      >`select summary from public.waste_reports where hotspot_id = ${hotspotId} and summary is not null order by observed_date desc nulls last, id desc limit 1`;
      await sql`
        update public.waste_hotspots set
          waste_type = ${a.waste_type}, estimated_size = ${a.estimated_size},
          geom = extensions.st_setsrid(extensions.st_makepoint(${a.lon}, ${a.lat}), 4326),
          observed_at = ${a.last_observed}, first_observed = ${a.first_observed}, last_observed = ${a.last_observed},
          languages = ${a.languages}, source_count = ${a.source_count}, confidence = ${a.confidence},
          -- Analyst decisions win: approved stays confirmed, rejected stays unverified.
          status = case review_status when 'approved' then 'confirmed'::public.data_status
                                      when 'rejected' then 'unverified'::public.data_status
                                      else ${a.status}::public.data_status end,
          sources = ${sql.json(a.sources as never)}, source_url = ${a.source_url}, source_name = ${a.source_name},
          description = coalesce(${latest[0]?.summary ?? null}, description),
          satellite_link = ${sentinelLink(a.lon, a.lat, a.last_observed)},
          retrieved_at = now()
        where id = ${hotspotId}`;
    }

    const summary = `Fetched ${stats.fetched}, relevant ${stats.relevant}, new ${stats.newItems} (${stats.urlDuplicates} URL duplicates, ${stats.nearDuplicates} near-duplicates). Extracted ${stats.extracted}: ${stats.reports} located waste reports, ${stats.discarded} discarded (${stats.outsideRegion} outside region, ${stats.geocodeFailed} not geocoded). Hotspots: ${stats.hotspotsCreated} new, ${stats.hotspotsMerged} reports merged into existing; ${stats.corroborated} corroborated.`;
    await rec.finish(rec.spent() >= budget ? "budget_exceeded" : "succeeded", summary);
    log(`${summary} Cost $${rec.spent().toFixed(4)}.`);
    return { runId: rec.runId, stats, costUsd: rec.spent() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await rec.finish("failed", "", message);
    throw err;
  }
}
