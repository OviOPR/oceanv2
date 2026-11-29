import { dataStatusSchema } from "@ocean/shared";
import { z } from "zod";

/**
 * data/docs/sources.json — provenance for every document. A file without an
 * entry is never ingested: the assistant must always be able to cite a source.
 */
export const manifestEntrySchema = z.object({
  file: z.string().min(1),
  title: z.string().min(1),
  source_url: z.string().url(),
  source_name: z.string().min(1),
  retrieved_at: z.string().datetime({ offset: true }).optional(),
  confidence: z.number().min(0).max(1),
  status: dataStatusSchema,
  license: z.string().optional(),
});
export const manifestSchema = z.array(manifestEntrySchema);
export type ManifestEntry = z.infer<typeof manifestEntrySchema>;
