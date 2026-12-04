import type Anthropic from "@anthropic-ai/sdk";
import { geocodeWithFallback } from "../agents/geocode";
import { startRun } from "../agents/framework/recorder";
import type { RunTrigger } from "../agents/framework/types";
import type { Sql } from "../ingest/db";
import { inRegions } from "../ingest/regions";
import { fetchSources, storeAndDedupe, type RawItem } from "../news/collect";
import { isOfficialPublisher } from "../waste/score";
import { aggregateIncident, type IncidentReportRow } from "./aggregate";
import { isCredible } from "./credibility";
import { explainIncident } from "./explain";
import { CONFLICT_MODEL, extractConflictBatch, type ConflictExtraction } from "./extract";
import { estimateImpact, type Cargo, type ImpactInputs } from "./impact";
import { looksLikeVesselIncident } from "./prefilter";
import { CONFLICT_SOURCES } from "./sources";

const BATCH = 8;
export const INCIDENT_MERGE_RADIUS_KM = 30;
export const INCIDENT_MERGE_DAYS = 3;

export interface ConflictPipelineOptions {
  sql: Sql;
  client: Anthropic;
  days: number;
  maxItems?: number;
  budgetUsd?: number;
  trigger: RunTrigger;
  items?: RawItem[];
  /** Only these source keys (e.g. a one-off Wikipedia backfill). */
  only?: readonly string[];
  log?: (m: string) => void;
}

export async function runConflictPipeline(opts: ConflictPipelineOptions) {
  const { sql, client, days } = opts;
  const sources = opts.only
    ? CONFLICT_SOURCES.filter((s) => opts.only!.includes(s.key))
    : CONFLICT_SOURCES;
  const maxItems = opts.maxItems ?? 60;
  const budget = opts.budgetUsd ?? 1.5;
  const log = opts.log ?? ((m: string) => console.log(`[conflict] ${m}`));
  const rec = await startRun(sql, {
    agent: "maritime-conflict",
    trigger: opts.trigger,
    model: CONFLICT_MODEL,
    input: {
      days,
      maxItems,
      sources: opts.items ? "provided" : sources.map((s) => s.key),
    },
    maxSteps: Math.ceil(maxItems / BATCH) + 20,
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
    incidentsCreated: 0,
    reportsMerged: 0,
    corroborated: 0,
    explained: 0,
    templateFallbacks: 0,
  };

  try {
    const raw = opts.items ?? (await fetchSources(sources, { days, rec, log }));
    const { fresh, stats: collected } = await storeAndDedupe(sql, rec, raw, {
      sourcePrefix: "conflict",
      isRelevant: looksLikeVesselIncident,
    });
    Object.assign(stats, collected);

    // Extraction (batched, budget-capped)
    const queue = fresh
      .sort((a, b) => (b.item.publishedAt ?? "").localeCompare(a.item.publishedAt ?? ""))
      .slice(0, maxItems);
    const extractions = new Map<number, ConflictExtraction>();
    for (let i = 0; i < queue.length; i += BATCH) {
      if (rec.spent() >= budget) break;
      const batch = queue.slice(i, i + BATCH);
      const t0 = Date.now();
      const out = await extractConflictBatch(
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

    // Geocode, store reports, merge into incidents
    const touched = new Set<number>();
    // Reports that name a vessel but give no locatable place get a second pass:
    // they join an incident about the same vessel within the merge window.
    const deferred: { id: number; item: RawItem; e: ConflictExtraction; date: string | null }[] =
      [];
    for (const { id, item } of queue) {
      const e = extractions.get(id);
      if (!e) continue;
      const discard = async (why: string) => {
        stats.discarded++;
        await sql`update public.agent_items set processing_status = 'discarded', relevance_note = ${why} where id = ${id}`;
      };
      if (!e.is_vessel_incident || !e.incident_type || !e.location_text) {
        await discard("not a located vessel incident");
        continue;
      }
      const place = await geocodeWithFallback(e.location_text);
      if (!place) {
        if (e.vessel_name)
          deferred.push({
            id,
            item,
            e,
            date: e.occurred_date ?? item.publishedAt?.slice(0, 10) ?? null,
          });
        else await discard(`could not geocode "${e.location_text}"`);
        continue;
      }
      if (!inRegions(place.lon, place.lat)) {
        await discard(`outside Black Sea/Mediterranean (${place.display_name})`);
        continue;
      }
      const date = e.occurred_date ?? item.publishedAt?.slice(0, 10) ?? null;
      const [report] = await sql<{ id: number }[]>`
        insert into public.incident_reports (agent_item_id, agent_run_id, incident_type, vessel_name, vessel_type, flag, cargo,
          cargo_amount_text, spill_reported, spill_tonnes_min, spill_tonnes_max, weapon_type, occurred_date, location_text,
          publisher, is_credible, summary, geom, source_url, source_name)
        values (${id}, ${rec.runId}, ${e.incident_type}, ${e.vessel_name}, ${e.vessel_type}, ${e.flag}, ${e.cargo},
          ${e.cargo_amount_text}, ${e.spill_reported}, ${e.spill_tonnes_min}, ${e.spill_tonnes_max}, ${e.weapon_type}, ${date},
          ${place.display_name}, ${item.publisher}, ${isCredible(item.publisher)}, ${e.summary_en},
          extensions.st_setsrid(extensions.st_makepoint(${place.lon}, ${place.lat}), 4326), ${item.url}, ${item.sourceName})
        on conflict (agent_item_id) do nothing
        returning id`;
      await sql`update public.agent_items set processing_status = 'analyzed' where id = ${id}`;
      if (!report) continue;
      stats.reports++;

      const [hit] = await sql<{ id: number }[]>`
        select id from public.nearby_conflict_incidents(${place.lon}, ${place.lat}, ${date}, ${e.vessel_name},
                                                        ${INCIDENT_MERGE_RADIUS_KM}, ${INCIDENT_MERGE_DAYS}) limit 1`;
      let incidentId = hit ? Number(hit.id) : null;
      if (incidentId) stats.reportsMerged++;
      else {
        const [created] = await sql<{ id: number }[]>`
          insert into public.conflict_incidents (external_id, incident_type, occurred_at, location_text, geom,
            source_url, source_name, retrieved_at, confidence, status, review_status, agent_run_id, agent_item_id)
          values (${`incident-report-${report.id}`}, ${e.incident_type}, ${date}, ${place.display_name},
            extensions.st_setsrid(extensions.st_makepoint(${place.lon}, ${place.lat}), 4326),
            ${item.url}, ${item.sourceName}, now(), 0.2, 'unverified', 'pending', ${rec.runId}, ${id})
          returning id`;
        incidentId = Number(created!.id);
        stats.incidentsCreated++;
      }
      await sql`update public.incident_reports set incident_id = ${incidentId} where id = ${report.id}`;
      touched.add(incidentId);
    }

    for (const { id, item, e, date } of deferred) {
      const [match] = await sql<
        { incident_id: number; lon: number; lat: number; location_text: string }[]
      >`
        select r.incident_id, extensions.st_x(r.geom) as lon, extensions.st_y(r.geom) as lat, r.location_text
        from public.incident_reports r
        where r.incident_id is not null and lower(r.vessel_name) = lower(${e.vessel_name})
          and (${date}::date is null or r.occurred_date is null
               or abs(r.occurred_date - ${date}::date) <= ${INCIDENT_MERGE_DAYS})
        order by r.id limit 1`;
      if (!match) {
        stats.discarded++;
        await sql`update public.agent_items set processing_status = 'discarded',
                    relevance_note = ${`could not geocode "${e.location_text}" and no incident for vessel ${e.vessel_name}`}
                  where id = ${id}`;
        continue;
      }
      const [report] = await sql<{ id: number }[]>`
        insert into public.incident_reports (incident_id, agent_item_id, agent_run_id, incident_type, vessel_name, vessel_type,
          flag, cargo, cargo_amount_text, spill_reported, spill_tonnes_min, spill_tonnes_max, weapon_type, occurred_date,
          location_text, publisher, is_credible, summary, geom, source_url, source_name)
        values (${match.incident_id}, ${id}, ${rec.runId}, ${e.incident_type!}, ${e.vessel_name}, ${e.vessel_type}, ${e.flag},
          ${e.cargo}, ${e.cargo_amount_text}, ${e.spill_reported}, ${e.spill_tonnes_min}, ${e.spill_tonnes_max}, ${e.weapon_type},
          ${date}, ${`${e.location_text} (matched by vessel name to ${match.location_text})`}, ${item.publisher},
          ${isCredible(item.publisher)}, ${e.summary_en},
          extensions.st_setsrid(extensions.st_makepoint(${match.lon}, ${match.lat}), 4326), ${item.url}, ${item.sourceName})
        on conflict (agent_item_id) do nothing
        returning id`;
      await sql`update public.agent_items set processing_status = 'analyzed' where id = ${id}`;
      if (!report) continue;
      stats.reports++;
      stats.reportsMerged++;
      touched.add(Number(match.incident_id));
    }

    // Recompute each touched incident: merge facts, impact estimate, explanation
    for (const incidentId of touched) {
      const rows = await sql<IncidentReportRow[]>`
        select r.agent_item_id, i.near_duplicate_of, r.incident_type, r.vessel_name, r.vessel_type, r.flag, r.cargo,
               r.cargo_amount_text, r.spill_reported, r.spill_tonnes_min, r.spill_tonnes_max, r.weapon_type,
               r.occurred_date::text as occurred_date, r.publisher, r.is_credible, false as is_official,
               extensions.st_x(r.geom) as lon, extensions.st_y(r.geom) as lat, r.source_url, r.source_name
        from public.incident_reports r join public.agent_items i on i.id = r.agent_item_id
        where r.incident_id = ${incidentId} order by r.id`;
      const a = aggregateIncident(
        rows.map((r) => ({
          ...r,
          agent_item_id: Number(r.agent_item_id),
          near_duplicate_of: r.near_duplicate_of ? Number(r.near_duplicate_of) : null,
          spill_tonnes_min: r.spill_tonnes_min == null ? null : Number(r.spill_tonnes_min),
          spill_tonnes_max: r.spill_tonnes_max == null ? null : Number(r.spill_tonnes_max),
          is_official: isOfficialPublisher(r.publisher),
          lon: Number(r.lon),
          lat: Number(r.lat),
        })),
      );
      if (a.status === "corroborated") stats.corroborated++;

      const [inputs] = await sql<
        { j: ImpactInputs }[]
      >`select public.incident_impact_inputs(${a.lon}, ${a.lat}, 25) as j`;
      const impact = estimateImpact(
        {
          cargo: (a.cargo as Cargo | null) ?? null,
          vessel_type: a.vessel_type,
          spill_reported: a.spill_reported,
          spill_tonnes_min: a.spill_tonnes_min,
          spill_tonnes_max: a.spill_tonnes_max,
        },
        inputs!.j,
      );
      const [loc] = await sql<
        { location_text: string }[]
      >`select location_text from public.conflict_incidents where id = ${incidentId}`;

      let explanation: string | null = null;
      if (rec.spent() < budget) {
        const t0 = Date.now();
        const facts = {
          incident: {
            ...a,
            sources: a.sources.map((s) => ({ source_name: s.source_name, date: s.observed_date })),
            location_text: loc?.location_text,
          },
          impact,
        };
        const ex = await explainIncident(client, facts);
        await rec.model(
          ex.usage,
          ex.cost,
          { incident_id: incidentId, used_template: ex.usedTemplate },
          "end_turn",
          Date.now() - t0,
        );
        explanation = ex.text;
        stats.explained++;
        if (ex.usedTemplate) stats.templateFallbacks++;
      }

      await sql`
        update public.conflict_incidents set
          incident_type = ${a.incident_type}, vessel_name = ${a.vessel_name}, vessel_type = ${a.vessel_type}, flag = ${a.flag},
          cargo = ${a.cargo}, cargo_amount_text = ${a.cargo_amount_text}, weapon_type = ${a.weapon_type},
          spill_reported = ${a.spill_reported}, spill_tonnes_min = ${a.spill_tonnes_min}, spill_tonnes_max = ${a.spill_tonnes_max},
          occurred_at = ${a.occurred_date}, first_reported = ${a.first_reported},
          geom = extensions.st_setsrid(extensions.st_makepoint(${a.lon}, ${a.lat}), 4326),
          source_count = ${a.source_count}, confidence = ${a.confidence},
          status = case review_status when 'approved' then 'confirmed'::public.data_status
                                      when 'rejected' then 'unverified'::public.data_status
                                      else ${a.status}::public.data_status end,
          sources = ${sql.json(a.sources as never)}, source_url = ${a.source_url}, source_name = ${a.source_name},
          estimated_impact = ${sql.json(impact as never)},
          explanation = coalesce(${explanation}, explanation),
          description = coalesce(${explanation}, description),
          retrieved_at = now()
        where id = ${incidentId}`;
    }

    const summary = `Fetched ${stats.fetched}, relevant ${stats.relevant}, new ${stats.newItems} (${stats.urlDuplicates} URL duplicates, ${stats.nearDuplicates} near-duplicates). Extracted ${stats.extracted}: ${stats.reports} located incident reports, ${stats.discarded} discarded. Incidents: ${stats.incidentsCreated} new, ${stats.reportsMerged} reports merged; ${stats.corroborated} corroborated; ${stats.explained} explained (${stats.templateFallbacks} template fallbacks).`;
    await rec.finish(rec.spent() >= budget ? "budget_exceeded" : "succeeded", summary);
    log(`${summary} Cost $${rec.spent().toFixed(4)}.`);
    return { runId: rec.runId, stats, costUsd: rec.spent() };
  } catch (err) {
    await rec.finish("failed", "", err instanceof Error ? err.message : String(err));
    throw err;
  }
}
