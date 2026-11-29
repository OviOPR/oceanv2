// Local, free text embeddings (no API key): multilingual-e5-small via
// transformers.js. 384 dimensions, cosine-normalised. E5 models expect
// "query: " / "passage: " prefixes, which embedQuery/embedPassages add.
import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

export const EMBEDDING_MODEL = "Xenova/multilingual-e5-small";
export const EMBEDDING_DIMENSIONS = 384;

let extractor: Promise<FeatureExtractionPipeline> | null = null;

function getExtractor(): Promise<FeatureExtractionPipeline> {
  // First call downloads the model (~120 MB) into the transformers.js cache.
  // pipeline()'s overloaded typings are too complex for tsc; narrow explicitly.
  const createPipeline = pipeline as unknown as (
    task: "feature-extraction",
    model: string,
    options: { dtype: "q8" },
  ) => Promise<FeatureExtractionPipeline>;
  extractor ??= createPipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  return extractor;
}

async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const model = await getExtractor();
  const output = await model(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}

export async function embedQuery(text: string): Promise<number[]> {
  const [vector] = await embed([`query: ${text}`]);
  return vector!;
}

export async function embedPassages(texts: string[], batchSize = 16): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    vectors.push(...(await embed(texts.slice(i, i + batchSize).map((t) => `passage: ${t}`))));
  }
  return vectors;
}

/** pgvector literal, e.g. "[0.1,0.2]". */
export function toPgVector(vector: number[]): string {
  return `[${vector.join(",")}]`;
}
