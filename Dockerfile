# Shared base: DB / LiteFS env used at generate, build, and runtime.
FROM node:24-alpine AS base
ENV LITEFS_DIR="/data"
ENV DATABASE_FILENAME="sqlite.db"
ENV DATABASE_PATH="$LITEFS_DIR/$DATABASE_FILENAME"
ENV DATABASE_URL="file:$DATABASE_PATH"
ENV QUEUE_DATABASE_FILENAME="queue.db"
ENV QUEUE_DATABASE_PATH="$LITEFS_DIR/$QUEUE_DATABASE_FILENAME"
# For WAL support: https://github.com/prisma/prisma-engines/issues/4675#issuecomment-1914383246
ENV PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK="1"

# Development environment
FROM base AS development-dependencies-env
COPY . /app
WORKDIR /app
RUN npm ci

# Production environment
FROM base AS production-dependencies-env
COPY ./package.json package-lock.json .npmrc /app/
WORKDIR /app
RUN npm ci --omit=dev

# Build environment
# Themes/plugins under app/themes and app/plugins (when present in the build
# context) keep their own package.json dependencies. `prebuild` runs
# `install-extension-deps`, which installs them (production only) into nested
# node_modules for this image's platform. The server loads extensions from
# source at runtime, so those node_modules ship in the final image.
FROM base AS build-env
# Extension dependency lifecycle scripts are skipped unless the operator opts
# in, e.g. --build-arg BERMOODA_EXTENSION_INSTALL_SCRIPTS=plugins/<slug>.
ARG BERMOODA_EXTENSION_INSTALL_SCRIPTS=""
COPY . /app/
COPY --from=development-dependencies-env /app/node_modules /app/node_modules
WORKDIR /app
RUN npm run prisma:generate
RUN npm run build

# Build production image
FROM base

ENV PORT="3000"
ENV NODE_ENV="production"

# Add shortcut for connecting to the database CLI.
RUN printf '%s\n' '#!/bin/sh' 'exec sqlite3 "$DATABASE_PATH" "$@"' > /usr/local/bin/dbcli && chmod +x /usr/local/bin/dbcli

RUN apk add ca-certificates sqlite
RUN mkdir -p /data

# Copy application files
COPY ./package.json package-lock.json /app/
COPY --from=production-dependencies-env /app/node_modules /app/node_modules
COPY --from=build-env /app/prisma /app/prisma
COPY --from=build-env /app/prisma.config.js /app/prisma.config.js
COPY --from=build-env /app/build /app/build
COPY --from=build-env /app/public /app/public
# server.js runs app/ from source (scripts/node-loader/), including the
# generated Prisma client and the installed themes and plugins with their
# nested node_modules. bermooda.config.js is read at startup, and
# tsconfig.json names the JSX runtime (remix/component) for remix/node-tsx.
COPY --from=build-env /app/app /app/app
COPY --from=build-env /app/server.js /app/bermooda.config.js /app/tsconfig.json /app/
COPY --from=build-env /app/scripts/node-loader /app/scripts/node-loader
WORKDIR /app

EXPOSE 3000
CMD ["npm", "start"]
