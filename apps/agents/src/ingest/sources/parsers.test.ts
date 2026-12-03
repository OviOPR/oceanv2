// Parser tests. All inputs are SYNTHETIC FIXTURES shaped like each API's
// documented response — not real data.
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseHelperOutput, toConditionRow } from "./copernicus";
import { litterPageUrl, toBeachRows, type LitterFeature } from "./emodnet-litter";
import { parseReportJson, parseReportZip, reportUrl, reportYear, toFishingRow } from "./gfw";
import { parseCount, parseEventDate, toObservationRow } from "./obis";
import { toMpaRow, wdpaPageUrl } from "./wdpa";

const T = "2026-11-29T00:00:00.000Z";
const PROVENANCE_KEYS = ["source_url", "source_name", "retrieved_at", "confidence", "status"];

describe("wdpa", () => {
  it("queries marine/coastal sites in the bbox as GeoJSON", () => {
    const url = wdpaPageUrl([27, 40.5, 42, 47], 100);
    expect(url.searchParams.get("where")).toBe("realm IN ('Marine','Coastal')");
    expect(url.searchParams.get("geometry")).toBe("27,40.5,42,47");
    expect(url.searchParams.get("resultOffset")).toBe("100");
    expect(url.searchParams.get("f")).toBe("geojson");
  });

  it("maps a feature with provenance and a Protected Planet link", () => {
    const row = toMpaRow(
      {
        properties: {
          site_id: 1,
          site_pid: "1_A",
          name_eng: null,
          name: "Fixture MPA",
          desig_eng: "Park",
          iucn_cat: "II",
        },
        geometry: { type: "Polygon" },
      },
      7,
      T,
    );
    expect(row).toMatchObject({
      external_id: "1_A",
      name: "Fixture MPA",
      source_url: "https://www.protectedplanet.net/1",
      status: "confirmed",
    });
    for (const k of PROVENANCE_KEYS) expect(row).toHaveProperty(k);
  });
});

describe("obis", () => {
  it("keeps only full calendar dates", () => {
    expect(parseEventDate("2016-05-03")).toBe("2016-05-03");
    expect(parseEventDate("2016-05-03T10:00:00Z/2016-05-04")).toBe("2016-05-03");
    expect(parseEventDate("2016-05")).toBeNull();
    expect(parseEventDate(undefined)).toBeNull();
  });

  it("parses counts defensively", () => {
    expect(parseCount("12")).toBe(12);
    expect(parseCount(3.6)).toBe(4);
    expect(parseCount("many")).toBeNull();
    expect(parseCount(-1)).toBeNull();
  });

  it("maps an occurrence to a point linked to its dataset page", () => {
    const row = toObservationRow(
      {
        id: "occ-1",
        dataset_id: "ds-1",
        scientificName: "Fixture fish",
        decimalLatitude: 44,
        decimalLongitude: 30,
      },
      3,
      T,
    );
    expect(row.geom).toEqual({ type: "Point", coordinates: [30, 44] });
    expect(row.source_url).toBe("https://obis.org/dataset/ds-1");
    for (const k of PROVENANCE_KEYS) expect(row).toHaveProperty(k);
  });
});

describe("gfw", () => {
  const report = {
    entries: [
      {
        "public-global-fishing-effort:v3.0": [
          { lat: 44.1, lon: 30.2, hours: 12.5, geartype: "trawlers" },
          { lat: 43.9, lon: 31.0, hours: 3, geartype: null },
        ],
      },
    ],
  };

  it("uses the last complete year and a LOW-resolution, gear-grouped report", () => {
    expect(reportYear(new Date("2026-11-29"))).toBe(2025);
    const p = reportUrl(2025).searchParams;
    expect(p.get("date-range")).toBe("2025-01-01,2025-12-31");
    expect(p.get("group-by")).toBe("GEARTYPE");
    expect(p.get("datasets[0]")).toBe("public-global-fishing-effort:latest");
  });

  it("reads entries from the report zip", () => {
    const zip = zipSync({
      "layer.json": strToU8(JSON.stringify(report)),
      "caveats.txt": strToU8("fixture"),
    });
    expect(parseReportZip(zip)).toHaveLength(2);
    expect(parseReportJson(report)[0]).toMatchObject({ hours: 12.5, geartype: "trawlers" });
  });

  it("builds stable ids per year, gear and cell", () => {
    const row = toFishingRow({ lat: 43.9, lon: 31, hours: 3, geartype: null }, 2025, 1, T);
    expect(row.external_id).toBe("2025:unknown:43.90:31.00");
    expect(row.intensity).toBe(3);
  });
});

describe("copernicus", () => {
  const line = JSON.stringify({
    variable: "sst",
    unit: "degC",
    value: 18.25,
    lat: 44.125,
    lon: 30.125,
    period_start: "2026-06-01",
    period_end: "2026-06-30",
    cell_size_deg: 0.25,
    dataset_id: "METOFFICE-GLO-SST-L4-REP-OBS-SST",
    doi: "https://doi.org/10.48670/moi-00168",
  });

  it("parses JSON lines and ignores other output", () => {
    const cells = parseHelperOutput(`INFO starting\n${line}\n\n`);
    expect(cells).toHaveLength(1);
    expect(cells[0]!.value).toBe(18.25);
  });

  it("cites the dataset DOI as the source", () => {
    const row = toConditionRow(parseHelperOutput(line)[0]!, 2, T);
    expect(row.source_url).toBe("https://doi.org/10.48670/moi-00168");
    expect(row.external_id).toBe("sst:2026-06-01:44.125:30.125");
  });
});

describe("emodnet beach litter", () => {
  const beach = (year: number, abundance: number | null, code = "XX0001"): LitterFeature => ({
    properties: {
      beachcode: code,
      beachname: "Test Beach",
      country_name: "Testland",
      year,
      nbsurvey: 2,
      litterabundance: abundance,
    },
    geometry: { type: "Point", coordinates: [28.5, 43.7] },
  });

  it("asks the WFS for the bbox in latitude, longitude order", () => {
    const url = litterPageUrl([-6, 30, 36.5, 46], 1000);
    expect(url.searchParams.get("bbox")).toBe("30,-6,46,36.5,urn:ogc:def:crs:EPSG::4326");
    expect(url.searchParams.get("startIndex")).toBe("1000");
  });

  it("keeps one confirmed row per beach, from its latest year", () => {
    const rows = toBeachRows(
      [beach(2016, 85.7), beach(2015, 169), beach(2017, null), beach(2015, 12, "XX0002")],
      T,
    );
    expect(rows).toHaveLength(2);
    const [first] = rows;
    expect(first).toMatchObject({
      external_id: "XX0001",
      waste_type: "beach_litter",
      estimated_size: "86 items per 100 m (median, 2016, 2 surveys)",
      first_observed: "2015-01-01",
      last_observed: "2016-12-31",
      status: "confirmed",
    });
    for (const k of PROVENANCE_KEYS) expect(first).toHaveProperty(k);
  });
});
