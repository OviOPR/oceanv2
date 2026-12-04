import { describe, expect, it } from "vitest";
import { parseFeed } from "../waste/sources/rss";
import { firstDate, parseShipLosses, plainText } from "./wikipedia";

describe("parseFeed", () => {
  it("reads RSS items and Atom entries, keeping only http(s) links", () => {
    const rss = `<rss><channel>
      <item><title><![CDATA[Tanker hit by drone off Odesa]]></title>
        <link>https://example.org/a</link><pubDate>Thu, 03 Dec 2026 10:00:00 +0000</pubDate>
        <description><![CDATA[<p>The crew was evacuated &amp; safe.</p>]]></description></item>
      <item><title>Bad link</title><link>javascript:alert(1)</link></item>
    </channel></rss>`;
    const [item, ...rest] = parseFeed(rss, "rss-conflict", "Example");
    expect(rest).toHaveLength(0);
    expect(item).toMatchObject({
      url: "https://example.org/a",
      title: "Tanker hit by drone off Odesa",
      publisher: "example.org",
      publishedAt: "2026-12-03T10:00:00.000Z",
      sourceName: "Example (RSS)",
    });
    expect(item!.content).toContain("The crew was evacuated & safe.");

    const atom = `<feed><entry><title>Mine near Constanta</title>
      <link href="https://www.example.com/b"/><published>2026-12-01T08:00:00Z</published>
      <summary>Bulk carrier damaged.</summary></entry></feed>`;
    expect(parseFeed(atom, "k", "Atom")[0]).toMatchObject({
      url: "https://www.example.com/b",
      publisher: "example.com",
    });
  });
});

describe("Wikipedia ship losses", () => {
  it("finds the first date in either order", () => {
    expect(firstDate("struck on 8 November 2023 near Odesa")).toBe("2023-11-08");
    expect(firstDate("On February 24, 2022 a missile")).toBe("2022-02-24");
    expect(firstDate("no date")).toBeNull();
  });

  it("turns wikitext into plain text", () => {
    expect(
      plainText(
        "* {{flagicon|Panama}} ''Kmax Ruler'' — hit near [[Odesa|Odessa]]<ref>{{cite web|url=https://x.org}}</ref> {{Efn|note}}",
      ),
    ).toBe("Kmax Ruler — hit near Odessa");
  });

  it("keeps civilian entries that cite a source, linked to that source", () => {
    const wikitext = [
      "==Naval vessels==",
      "* ''Warship'' — sunk on 14 April 2022.<ref>{{cite web|url=https://navy.example/1}}</ref>",
      "==Civilian vessels==",
      "===2023===",
      "* ''Ali Najafov'' — The oil tanker was damaged by a sea mine near Romania on 16 October 2023.<ref>{{cite web |url=https://en.defence-ua.com/news/x.html |title=t}}</ref>",
      "* ''No source'' — damaged by a mine on 1 May 2023 somewhere in the Black Sea.",
      "==See also==",
      "* [[Something]] on 1 June 2023 with a reference <ref>{{cite web|url=https://other.example}}</ref>",
    ].join("\n");
    const items = parseShipLosses(wikitext);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: "https://en.defence-ua.com/news/x.html",
      publisher: "en.defence-ua.com",
      publishedAt: "2023-10-16T00:00:00Z",
      sourceName: "en.defence-ua.com via Wikipedia (CC BY-SA 4.0)",
    });
  });
});
