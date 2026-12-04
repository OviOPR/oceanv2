/** Example questions shown in the chat and on the home page. */
export const EXAMPLE_QUESTIONS = [
  "Which marine protected areas are in the Black Sea?",
  "Summarise the Danube Delta protected area.",
  "Which species have been observed most often in the Black Sea since 2015?",
  "Are there any pressure events inside protected areas in the Mediterranean?",
] as const;

/** Example questions in the assistant panel on the map (they use the current view). */
export const MAP_EXAMPLE_QUESTIONS = [
  "What are the critical points in this view?",
  "Which protected areas here have the most fishing effort?",
  "Are there incidents or waste reports near here?",
  "Which species are observed most in this area?",
] as const;

/** Link that opens the chat with a question typed in (not sent). */
export const askHref = (question: string) => `/chat?q=${encodeURIComponent(question)}`;
