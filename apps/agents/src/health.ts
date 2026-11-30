import { ROLES } from "@ocean/shared";
import { optionalEnv } from "./env";

export interface HealthStatus {
  service: "agents";
  ok: boolean;
  roles: readonly string[];
  time: string;
  version: string;
  checks: {
    database: "ok" | "error" | "not_configured";
    inngest: "cloud" | "dev" | "not_configured";
    embeddings_endpoint: boolean;
  };
}

export function health(
  now: Date = new Date(),
  database: HealthStatus["checks"]["database"] = "not_configured",
): HealthStatus {
  const inngest = optionalEnv("INNGEST_SIGNING_KEY")
    ? "cloud"
    : optionalEnv("INNGEST_DEV")
      ? "dev"
      : "not_configured";
  return {
    service: "agents",
    ok: database !== "error",
    roles: ROLES,
    time: now.toISOString(),
    version: optionalEnv("FLY_IMAGE_REF") ?? optionalEnv("GIT_SHA") ?? "dev",
    checks: { database, inngest, embeddings_endpoint: Boolean(optionalEnv("INTERNAL_API_TOKEN")) },
  };
}
