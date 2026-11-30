import * as Sentry from "@sentry/node";
import { redact } from "@ocean/shared";
import { optionalEnv } from "./env";

let enabled = false;

/** Sentry error monitoring; a no-op unless SENTRY_DSN is set. Events are redacted. */
export function initMonitoring() {
  const dsn = optionalEnv("SENTRY_DSN");
  if (!dsn || enabled) return;
  Sentry.init({
    dsn,
    environment: optionalEnv("APP_ENV") ?? "development",
    release: optionalEnv("FLY_IMAGE_REF") ?? optionalEnv("GIT_SHA"),
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (event) => redact(event),
  });
  enabled = true;
}

export function reportError(err: unknown, context: Record<string, unknown> = {}) {
  if (!enabled) return;
  Sentry.captureException(err, { extra: redact(context) });
}
