import { resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// Single .env.local at the monorepo root, shared by web and agents.
// forceReload: Next has already loaded (and cached) env from apps/web.
loadEnvConfig(
  resolve(process.cwd(), "../.."),
  process.env.NODE_ENV !== "production",
  console,
  true,
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@ocean/shared", "@ocean/embeddings"],
  // Native/ONNX packages used by local embeddings must not be bundled.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "sharp"],
};

export default nextConfig;
