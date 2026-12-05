import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { HOME_IMAGES } from "@/lib/home/images";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Data sources & licences" };
export const dynamic = "force-dynamic";

interface SourceRow {
  name: string;
  homepage_url: string;
  license: string | null;
  attribution: string | null;
  requires_key: boolean;
  last_run_at: string | null;
  last_run_status: string | null;
}

interface DatasetRow {
  source_name: string;
  name: string;
  license: string | null;
  attribution: string | null;
  source_url: string;
}

const SERVICES = [
  {
    name: "OpenFreeMap / OpenStreetMap",
    url: "https://openfreemap.org/",
    use: "Base map tiles",
    license: "© OpenMapTiles, data © OpenStreetMap contributors (ODbL)",
  },
  {
    name: "Nominatim (OpenStreetMap)",
    url: "https://nominatim.org/",
    use: "Geocoding of place names found by agents (max 1 request/second)",
    license: "Data © OpenStreetMap contributors (ODbL)",
  },
  {
    name: "GDELT Project",
    url: "https://www.gdeltproject.org/",
    use: "Discovery of news articles (titles and links only)",
    license: "Open for research and public use; links point to the original publishers",
  },
  {
    name: "Mastodon",
    url: "https://joinmastodon.org/",
    use: "Public hashtag posts about marine litter",
    license: "Posts belong to their authors; we link to the original post",
  },
  {
    name: "Anthropic Claude",
    url: "https://www.anthropic.com/",
    use: "Assistant answers, extraction and summaries (AI-generated text is labelled)",
    license: "Commercial API terms",
  },
];

export default async function SourcesPage() {
  const supabase = await createClient();
  const [sourcesRes, datasetsRes] = supabase
    ? await Promise.all([
        supabase
          .from("sources")
          .select(
            "name, homepage_url, license, attribution, requires_key, last_run_at, last_run_status",
          )
          .order("name"),
        supabase
          .from("datasets")
          .select("source_name, name, license, attribution, source_url")
          .order("name")
          .limit(500),
      ])
    : [{ data: [] }, { data: [] }];
  const sources = (sourcesRes.data ?? []) as SourceRow[];
  const datasets = (datasetsRes.data ?? []) as DatasetRow[];
  const obis = datasets.filter((d) => d.source_name === "OBIS");
  const obisLicences = new Map<string, number>();
  for (const d of obis)
    obisLicences.set(
      d.license ?? "Not stated",
      (obisLicences.get(d.license ?? "Not stated") ?? 0) + 1,
    );

  return (
    <Prose
      title="Data sources & licences"
      intro="Every map feature and assistant answer links to its original source. This page lists the datasets and services we use, their licences and the attribution they require."
    >
      <section>
        <h2>Datasets</h2>
        {sources.length === 0 ? (
          <p>The source registry is not available right now.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Licence and attribution</th>
                <th>Last update</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.name}>
                  <td>
                    <a href={s.homepage_url} target="_blank" rel="noopener noreferrer">
                      {s.name}
                    </a>
                  </td>
                  <td>
                    {s.license ?? "—"}
                    {s.attribution && (
                      <span className="text-ink/60 mt-1 block text-xs">{s.attribution}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-sm">
                    {s.last_run_status === "success" && s.last_run_at
                      ? s.last_run_at.slice(0, 10)
                      : s.last_run_status === "skipped"
                        ? "Not loaded yet"
                        : (s.last_run_status ?? "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-sm">
          WDPA, Global Fishing Watch and some OBIS datasets allow{" "}
          <strong>non-commercial use only</strong>. This site is non-commercial.
        </p>
      </section>

      {obis.length > 0 && (
        <section>
          <h2>OBIS datasets ({obis.length})</h2>
          <p>Species observations come from many OBIS datasets, each with its own licence:</p>
          <ul>
            {[...obisLicences.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([licence, n]) => (
                <li key={licence}>
                  {n} × {licence}
                </li>
              ))}
          </ul>
          <details>
            <summary className="cursor-pointer">Show all OBIS datasets and their citations</summary>
            <ul className="mt-3 text-sm">
              {obis.map((d) => (
                <li key={d.source_url} className="mt-2">
                  <a href={d.source_url} target="_blank" rel="noopener noreferrer">
                    {d.name}
                  </a>
                  {d.attribution && (
                    <span className="text-ink/60 block text-xs">{d.attribution}</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <section>
        <h2>Services</h2>
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Used for</th>
              <th>Terms</th>
            </tr>
          </thead>
          <tbody>
            {SERVICES.map((s) => (
              <tr key={s.name}>
                <td>
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.name}
                  </a>
                </td>
                <td>{s.use}</td>
                <td>{s.license}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Images</h2>
        <p>Satellite images and photographs on the home page, resized from Wikimedia Commons.</p>
        <table>
          <thead>
            <tr>
              <th>Image</th>
              <th>Credit</th>
              <th>Licence</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(HOME_IMAGES).map((img) => (
              <tr key={img.src}>
                <td>
                  <a href={img.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {img.caption}
                  </a>
                </td>
                <td>{img.credit}</td>
                <td>
                  {img.licenseUrl ? (
                    <a href={img.licenseUrl} target="_blank" rel="noopener noreferrer">
                      {img.license}
                    </a>
                  ) : (
                    img.license
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Sources we do not use</h2>
        <ul>
          <li>
            <strong>ACLED:</strong> its terms forbid redistributing its data through our own
            dashboard and using it in AI systems without written consent.
          </li>
          <li>
            <strong>X (Twitter):</strong> not used. We only use official APIs and do not scrape
            sites that forbid it.
          </li>
        </ul>
      </section>
    </Prose>
  );
}
