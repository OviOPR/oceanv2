// Browser error monitoring; loaded only when NEXT_PUBLIC_SENTRY_DSN is set,
// so visitors don't download Sentry otherwise.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  void Promise.all([import("@sentry/nextjs"), import("@ocean/shared")]).then(
    ([Sentry, { redact }]) => {
      Sentry.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_APP_ENV ?? "development",
        tracesSampleRate: 0,
        sendDefaultPii: false,
        beforeSend: (event) => redact(event),
      });
    },
  );
}
