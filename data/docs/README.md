# Document library for the assistant

Put reports here (PDF, Markdown or plain text) and describe each one in `sources.json`. Then run:

```bash
pnpm ingest:docs
```

Each file is split into chunks, embedded locally (multilingual-e5-small, no API key) and stored in `document_chunks`. Re-running is safe: chunks are upserted by `(source_url, chunk_index)`.

**A file without an entry in `sources.json` is skipped.** The assistant must be able to cite every passage, so each entry needs real provenance:

```json
[
  {
    "file": "black-sea-report-2024.pdf",
    "title": "State of the Black Sea environment 2024",
    "source_url": "https://example.org/the-real-report-page",
    "source_name": "Publisher name",
    "confidence": 0.9,
    "status": "confirmed",
    "license": "CC BY 4.0"
  }
]
```

Only add documents you have the right to use, and record the licence. Scanned PDFs without a text layer produce no chunks.
