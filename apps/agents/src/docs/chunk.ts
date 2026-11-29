/** Normalises whitespace while keeping paragraph breaks. */
export function normaliseText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Splits text into ~`size`-character chunks on paragraph/sentence boundaries,
 * with `overlap` characters carried into the next chunk for context.
 */
export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const clean = normaliseText(text);
  if (!clean) return [];
  // Paragraphs, then sentences for paragraphs that are too long on their own.
  const units = clean
    .split(/\n\n/)
    .flatMap((p) =>
      p.length <= size ? [p] : (p.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [p]),
    )
    .flatMap((u) => {
      const parts: string[] = [];
      for (let i = 0; i < u.length; i += size) parts.push(u.slice(i, i + size));
      return parts;
    })
    .map((u) => u.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    if (current && current.length + unit.length + 1 > size) {
      chunks.push(current);
      const tail = current.slice(-overlap);
      const cut = tail.indexOf(" ");
      current = cut >= 0 ? tail.slice(cut + 1) : "";
    }
    current = current ? `${current}\n${unit}` : unit;
  }
  if (current) chunks.push(current);
  return chunks;
}
