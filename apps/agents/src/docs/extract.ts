import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { extractText as extractPdfText, getDocumentProxy } from "unpdf";

export const SUPPORTED_EXTENSIONS = [".md", ".markdown", ".txt", ".pdf"] as const;

export async function extractText(path: string): Promise<string> {
  const ext = extname(path).toLowerCase();
  if (ext === ".pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(await readFile(path)));
    const { text } = await extractPdfText(pdf, { mergePages: true });
    return text;
  }
  if ((SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) return readFile(path, "utf8");
  throw new Error(`Unsupported document type: ${ext}`);
}
