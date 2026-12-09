# syntax=docker/dockerfile:1
# Image for the Home Assistant app (home-assistant-app/), and for running the game with
# its two-device server anywhere else:
#   docker build -t wizard-chess . && docker run -p 8099:8099 wizard-chess
#
# The game and server are built once on the build machine's own platform (the output is
# plain JavaScript and wasm), then copied into a small Node image per architecture, so a
# multi-arch build needs no emulation.

FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /src
RUN npm install --global bun@1.4.4
COPY package.json bun.lock ./
COPY scripts ./scripts
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run build:server

# Home Assistant's own names for the architectures
FROM node:24-alpine AS runtime-amd64
LABEL io.hass.arch="amd64"
FROM node:24-alpine AS runtime-arm64
LABEL io.hass.arch="aarch64"

FROM runtime-${TARGETARCH}
ARG BUILD_VERSION=dev
LABEL \
  io.hass.type="app" \
  io.hass.version="${BUILD_VERSION}" \
  io.hass.name="Wizard Chess" \
  io.hass.description="3D wizard's chess; play a friend on their own phone over your home network" \
  io.hass.url="https://github.com/svnsundar/wizard-chess" \
  org.opencontainers.image.title="Wizard Chess" \
  org.opencontainers.image.description="3D wizard's chess with two-device play over the home network" \
  org.opencontainers.image.source="https://github.com/svnsundar/wizard-chess" \
  org.opencontainers.image.version="${BUILD_VERSION}"
ENV NODE_ENV=production PORT=8099 STATIC_DIR=/app/dist
WORKDIR /app
COPY --from=build /src/dist ./dist
COPY --from=build /src/dist-server/server.mjs ./server.mjs
EXPOSE 8099
CMD ["node", "server.mjs"]
