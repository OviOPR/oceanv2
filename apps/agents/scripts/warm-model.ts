// Downloads the embedding model into EMBEDDINGS_CACHE_DIR (Docker build step).
import { EMBEDDING_MODEL, warmUp } from "@ocean/embeddings";

await warmUp();
console.log(`[warm-model] ${EMBEDDING_MODEL} cached`);
