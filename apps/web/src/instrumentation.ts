import * as Sentry from "@sentry/nextjs";

// Error monitoring; a no-op unless SENTRY_DSN is set. Events are redacted.
export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const { redact, SENTRY_DATA_COLLECTION } = await import("@ocean/shared");
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? process.env.VERCEL_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0,
    dataCollection: SENTRY_DATA_COLLECTION,
    beforeSend: (event) => redact(event),
  });
}

export const onRequestError = Sentry.captureRequestError;
