# Builda a partir da raiz do monorepo: docker build -f services/tickets/Dockerfile .

FROM node:22-slim AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json
COPY services/tickets/package.json services/tickets/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS runner
WORKDIR /repo
ENV NODE_ENV=production
RUN groupadd --system nexo && useradd --system --gid nexo nexo
COPY --chown=nexo:nexo tsconfig.base.json ./
COPY --chown=nexo:nexo packages/shared packages/shared
COPY --chown=nexo:nexo services/tickets services/tickets
USER nexo
WORKDIR /repo/services/tickets
EXPOSE 4000
ENV PORT=4000
CMD ["node", "--import", "tsx", "src/index.ts"]
