# Builda a partir da raiz do monorepo: docker build -f apps/web/Dockerfile .
# (o contexto precisa alcançar packages/shared e o pnpm-lock.yaml do workspace)

FROM node:22-slim AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json
COPY services/tickets/package.json services/tickets/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @nexo/web build

# Imagem final: só o runtime empacotado pelo output "standalone" do Next.
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN groupadd --system nexo && useradd --system --gid nexo nexo
COPY --from=build --chown=nexo:nexo /repo/apps/web/.next/standalone ./
COPY --from=build --chown=nexo:nexo /repo/apps/web/.next/static ./apps/web/.next/static
USER nexo
EXPOSE 3000
ENV PORT=3000
CMD ["node", "apps/web/server.js"]
