# Web-release container: the static game plus the PvP WebSocket server.
# Built for running behind a proxy that appends the caller to X-Forwarded-For
# (Cloud Run, nginx, Caddy). Exposing the container directly? Drop TRUST_PROXY.

# Built here, on the build machine, not at every start (Cloud Run's start CPU
# took 18 s to pack the tile sheet): the tiles in one picture
# (server/tile-sheet.js) and the game's JS in one bundle with a page that loads
# it (tools/web-bundle.mjs; esbuild is a dev dependency, so this stage has them).
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tools/web-bundle.mjs tools/png-read.mjs tools/png-write.mjs tools/
COPY server/ server/
COPY renderer/ renderer/
RUN node -e "import('./server/tile-sheet.js').then(m => m.writeTileSheet('renderer/assets/tiles', 'tile-sheet'))"
RUN node tools/web-bundle.mjs renderer bundle

FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY tools/web-server.mjs tools/png-read.mjs tools/png-write.mjs tools/
COPY server/ server/
COPY renderer/ renderer/
COPY --from=build /app/tile-sheet tile-sheet
COPY --from=build /app/bundle bundle
ENV TILE_SHEET_DIR=/app/tile-sheet
ENV BUNDLE_DIR=/app/bundle
ENV PORT=8080
ENV TRUST_PROXY=1
EXPOSE 8080
CMD ["node", "tools/web-server.mjs"]
