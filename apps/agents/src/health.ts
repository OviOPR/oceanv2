import { ROLES } from "@ocean/shared";

export interface HealthStatus {
  service: "agents";
  ok: true;
  roles: readonly string[];
  time: string;
}

export function health(now: Date = new Date()): HealthStatus {
  return { service: "agents", ok: true, roles: ROLES, time: now.toISOString() };
}
