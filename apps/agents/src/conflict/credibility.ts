import { isOfficialPublisher } from "../waste/score";

// Publishers treated as credible for corroboration: official bodies plus
// established news agencies and maritime-trade outlets. Social accounts and
// unknown sites can be listed as sources but never corroborate on their own.
const CREDIBLE_NEWS = [
  "reuters.com",
  "apnews.com",
  "afp.com",
  "bbc.com",
  "bbc.co.uk",
  "theguardian.com",
  "ft.com",
  "bloomberg.com",
  "aljazeera.com",
  "dw.com",
  "france24.com",
  "euronews.com",
  "kyivindependent.com",
  "ukrinform.net",
  "pravda.com.ua",
  "defence-ua.com",
  "en.defence-ua.com",
  "agerpres.ro",
  "digi24.ro",
  "bta.bg",
  "aa.com.tr",
  "dailysabah.com",
  "ekathimerini.com",
  "ansa.it",
  "lloydslist.com",
  "tradewindsnews.com",
  "splash247.com",
  "maritime-executive.com",
  "gcaptain.com",
  "safety4sea.com",
  "seatrade-maritime.com",
  "ukmto.org",
  "ambrey.com",
  "imo.org",
];

export function isCredible(publisher: string): boolean {
  const p = publisher.toLowerCase().replace(/^www\./, "");
  if (p.includes("@") || p.includes(":")) return false;
  return isOfficialPublisher(p) || CREDIBLE_NEWS.some((d) => p === d || p.endsWith(`.${d}`));
}
