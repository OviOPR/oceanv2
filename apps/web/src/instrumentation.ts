import * as Sentry from "@sentry/nextjs";

// Error monitoring; a no-op unless SENTRY_DSN is set. Events are redacted.
export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const { redact } = await import("@ocean/shared");
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? process.env.VERCEL_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (event) => redact(event),
  });
}

export const onRequestError = Sentry.captureRequestError;
