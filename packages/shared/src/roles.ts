import { z } from "zod";

export const ROLES = ["public", "member", "analyst"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;
