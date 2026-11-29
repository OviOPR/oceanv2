import { z } from "zod";

/** Verification status every data object carries (see PLAN.md core rule). */
export const DATA_STATUSES = ["unverified", "corroborated", "confirmed"] as const;
export const dataStatusSchema = z.enum(DATA_STATUSES);
export type DataStatus = z.infer<typeof dataStatusSchema>;

/** Statuses that may be shown to anonymous/public users. */
export const PUBLIC_STATUSES: readonly DataStatus[] = ["corroborated", "confirmed"];

export function isPubliclyVisible(status: DataStatus): boolean {
  return PUBLIC_STATUSES.includes(status);
}

/** Provenance fields required on every data object. */
export const provenanceSchema = z.object({
  source_url: z.string().url(),
  source_name: z.string().min(1),
  retrieved_at: z.string().datetime({ offset: true }),
  confidence: z.number().min(0).max(1),
  status: dataStatusSchema,
});
export type Provenance = z.infer<typeof provenanceSchema>;
