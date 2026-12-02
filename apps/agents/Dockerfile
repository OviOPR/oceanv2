# Agents service (Inngest functions, ingestion, internal embeddings endpoint).
# Build from the repository root:  docker build -f apps/agents/Dockerfile -t ocean-agents .
FROM node:26-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true ONNXRUNTIME_NODE_INSTALL_CUDA=skip
# Node 25+ no longer bundles corepack; install it, then it provides the pinned pnpm.
RUN npm install -g corepack@0.34.0 && corepack enable
WORKDIR /app

# ---- dependencies (cached unless manifests change) ----
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/agents/package.json apps/agents/
COPY packages/shared/package.json packages/shared/
COPY packages/embeddings/package.json packages/embeddings/
RUN pnpm install --frozen-lockfile --prod --filter "@ocean/agents..." \
 # Drop what the service never loads: Next.js (an optional Inngest peer),
 # its compiler, and ONNX runtime binaries for other operating systems.
 && rm -rf node_modules/.pnpm/next@* node_modules/.pnpm/@next+swc* \
 && find node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v* \
      -mindepth 1 -maxdepth 1 -type d ! -name linux -exec rm -rf {} +

# ---- application + baked embedding model ----
FROM deps AS app
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/embeddings packages/embeddings
COPY apps/agents apps/agents
ENV EMBEDDINGS_CACHE_DIR=/app/.model-cache
RUN cd apps/agents && node_modules/.bin/tsx scripts/warm-model.ts

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production EMBEDDINGS_CACHE_DIR=/app/.model-cache PORT=8787
COPY --from=app --chown=node:node /app /app
USER node
WORKDIR /app/apps/agents
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/tsx", "src/index.ts"]
