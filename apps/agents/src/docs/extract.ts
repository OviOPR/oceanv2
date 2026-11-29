import { readFile } from "node:fs/promises";
import { extname } from "node:path";
// pdf-parse 1.1.1 works on Node 20.8 (newer PDF.js builds need Node 22).
// Deep import avoids the package's debug entry point.
// @ts-expect-error untyped deep import
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export const SUPPORTED_EXTENSIONS = [".md", ".markdown", ".txt", ".pdf"] as const;

export async function extractText(path: string): Promise<string> {
  const ext = extname(path).toLowerCase();
  if (ext === ".pdf") {
    const parsed = (await pdfParse(await readFile(path))) as { text: string };
    return parsed.text;
  }
  if ((SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) return readFile(path, "utf8");
  throw new Error(`Unsupported document type: ${ext}`);
}
