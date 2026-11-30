import "../env";
import { redact } from "@ocean/shared";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { embedPassages, EMBEDDING_MODEL, toPgVector } from "@ocean/embeddings";
import { REPO_ROOT } from "../env";
import { connect } from "../ingest/db";
import { chunkText } from "./chunk";
import { extractText, SUPPORTED_EXTENSIONS } from "./extract";
import { manifestSchema } from "./manifest";

/** Usage: pnpm ingest:docs [dir]  (default: data/docs) */
async function main() {
  const dir = resolve(REPO_ROOT, process.argv[2] ?? "data/docs");
  const manifestPath = resolve(dir, "sources.json");
  if (!existsSync(manifestPath)) {
    console.log(`[docs] no ${manifestPath}; nothing to ingest (see data/docs/README.md)`);
    return;
  }
  const manifest = manifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")));
  const byFile = new Map(manifest.map((m) => [m.file, m]));

  const files = (await readdir(dir)).filter(
    (f) =>
      (SUPPORTED_EXTENSIONS as readonly string[]).includes(extname(f).toLowerCase()) &&
      f !== "README.md",
  );
  for (const f of files) {
    if (!byFile.has(f)) console.warn(`[docs] skipping ${f}: no entry in sources.json`);
  }

  const sql = connect();
  let total = 0;
  try {
    for (const entry of manifest) {
      const path = resolve(dir, entry.file);
      if (!existsSync(path)) {
        console.warn(`[docs] ${entry.file} listed in sources.json but not found`);
        continue;
      }
      const chunks = chunkText(await extractText(path));
      if (chunks.length === 0) {
        console.warn(`[docs] ${entry.file}: no extractable text (scanned PDF?)`);
        continue;
      }
      const vectors = await embedPassages(chunks);
      const retrievedAt = entry.retrieved_at ?? new Date().toISOString();

      await sql.begin(async (tx) => {
        for (const [i, content] of chunks.entries()) {
          await tx`
            insert into public.document_chunks (document_title, document_path, chunk_index, content,
              embedding, metadata, source_url, source_name, retrieved_at, confidence, status)
            values (${entry.title}, ${entry.file}, ${i}, ${content},
              ${toPgVector(vectors[i]!)}::extensions.vector,
              ${tx.json({ license: entry.license ?? null, embedding_model: EMBEDDING_MODEL })},
              ${entry.source_url}, ${entry.source_name}, ${retrievedAt},
              ${entry.confidence}, ${entry.status})
            on conflict (source_url, chunk_index) do update set
              document_title = excluded.document_title, document_path = excluded.document_path,
              content = excluded.content, embedding = excluded.embedding,
              metadata = excluded.metadata, source_name = excluded.source_name,
              retrieved_at = excluded.retrieved_at, confidence = excluded.confidence,
              status = excluded.status`;
        }
        // Drop chunks left over from a longer previous version of the document.
        await tx`delete from public.document_chunks
                 where source_url = ${entry.source_url} and chunk_index >= ${chunks.length}`;
      });
      console.log(`[docs] ${entry.file}: ${chunks.length} chunks`);
      total += chunks.length;
    }
  } finally {
    await sql.end();
  }
  console.log(`[docs] done: ${total} chunks from ${manifest.length} documents`);
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
