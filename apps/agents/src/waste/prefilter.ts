// Cheap multilingual keyword filter so only plausibly relevant items reach the
// (paid) extraction step. False positives are fine; the LLM filters further.
const TERMS = [
  // en
  "plastic",
  "litter",
  "debris",
  "rubbish",
  "garbage",
  "trash",
  "waste",
  "ghost net",
  "fishing net",
  "fishing gear",
  "oil spill",
  "oil slick",
  "oil sheen",
  "tar ball",
  "microplastic",
  "bottles",
  "beach clean",
  "pollution",
  // ro
  "plastic",
  "deșeuri",
  "deseuri",
  "gunoi",
  "poluare",
  "pată de petrol",
  "plase de pescuit",
  // bg
  "пластмас",
  "отпадъ",
  "боклук",
  "замърсяван",
  "нефтено петно",
  "мрежи",
  // tr
  "plastik",
  "çöp",
  "atık",
  "kirlilik",
  "petrol sızıntısı",
  "hayalet ağ",
  // el
  "πλαστικ",
  "απορρίμ",
  "σκουπίδ",
  "ρύπανση",
  "πετρελαιοκηλίδα",
  // it / es / fr / uk / ru
  "rifiuti",
  "plastica",
  "residuos",
  "basura",
  "déchets",
  "marée noire",
  "пластик",
  "сміття",
  "мусор",
  "забруднен",
  "загрязнен",
];

export function looksRelevant(text: string): boolean {
  const t = text.toLowerCase();
  return TERMS.some((term) => t.includes(term));
}
