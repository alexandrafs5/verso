# API image for Render (SPEC 66). Build from the repository root:
#   docker build -f apps/api/Dockerfile .
FROM node:22-bookworm-slim AS base
# Prisma's schema engine needs OpenSSL, which the slim image lacks.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
# pnpm removes and reinstalls modules without asking when CI is set.
ENV CI=true
COPY package.json ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")"
COPY . .
RUN pnpm install --frozen-lockfile --filter "@verso/api..." \
  && pnpm --filter @verso/api build \
  && rm -rf node_modules apps/*/node_modules packages/*/node_modules \
  && pnpm install --frozen-lockfile --prod --filter "@verso/api..."

FROM base
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/api
# The same command as `npm run start`, without npm: it would keep a second Node process in memory.
# Not through pnpm either: it can restore the development dependencies first.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node --import ./register-ts.mjs dist/main.js"]
