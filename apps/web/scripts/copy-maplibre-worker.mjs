// MapLibre 6 loads its tile worker as a separate ES module. Next.js does not
// emit it, so we serve the package's own self-contained worker from /public.
// Runs before `dev` and `build`; the copied file is gitignored.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/dist/maplibre-gl.css"));
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "maplibre");
mkdirSync(outDir, { recursive: true });
copyFileSync(join(dist, "maplibre-gl-worker.mjs"), join(outDir, "maplibre-gl-worker.mjs"));
console.log("[maplibre] worker copied to public/maplibre/");
