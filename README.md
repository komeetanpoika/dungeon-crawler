# Dungeon Crawler

A tile-based action RPG built with Electron and vanilla JavaScript: no
framework, and no build step while you work on it (only the web image bundles
its JS). It has three modes, picked on the title screen:

- **Adventure**: the walled city of Kalevanlinna and the copper mountain, the
  marsh and the strand around it, with a day/night cycle, townsfolk who keep
  their hours, and one long story, the Sampo's, with two endings.
- **Dungeon Rush**: the classic crawl through five procedural dungeon levels,
  with a boss lair.
- **PvP arena**: a free-for-all, against bots or, in the browser build, online.

Earlier adventures are still in the game and start by a word typed on the
title: `wilds` is an endless world of villages, roads, caves and tales
(`?wilds` in the address does the same), and `level7` to `level18` are the
hand-made maps and story episodes before it.

Play it in a browser: <https://dungeon-crawler-254496209424.europe-west4.run.app>

The web build also serves the loot tables at `/loot.html`: what every chest,
shop and enemy gives, with the exact odds for any loot tier and outfit. The
page reads the game's own tables as it opens, so it matches the build it is
served with.

## Getting started

Needs Node.js 22.

```bash
npm install
npm start               # the game (Electron)
npm run editor          # the tile/level editor
npm test                # the test suite (node:test)
npm run web             # the browser build plus the PvP server, http://localhost:8080
npm run web:bundled     # the same with the JS in one bundle, as deployed
npm run monster-lab     # monster tuner and cutter, http://localhost:5180
npm run bench -- <name> # one monster in an arena with a live tuning panel
```

## Project layout

```
main.cjs, preload.cjs   Electron shell (main process and preload bridge)
renderer/               The game, loaded by Electron or a browser
  game.js               Entry point and main loop
  systems/              Gameplay logic, mostly pure modules with unit tests
  render/               Canvas drawing, sprites, HUD, Web Audio synthesis
  ui/                   Menus, inventory panel, touch controls
  data/                 Levels, maps, monsters, tuning
  pvp/, net/            PvP simulation, netcode and client
  assets/               Runtime art
  web-shim.js           Browser adapter (localStorage saves); a no-op under Electron
  loot.html, loot/      The loot tables page (odds worked out from systems/loot.js)
server/                 Static file server and the PvP WebSocket server
tools/                  Editor, monster lab and bench, map generators, art pipelines
assets/                 Source art the runtime art is built from
test/                   node:test suites, one per system
guide/                  Visual field guide to the mechanics and algorithms (open index.html)
```

## Testing

The tests are plain `node:test` files that import the renderer modules
directly. A few rendering checks use `playwright-core`.

```bash
npm test
node --test test/nav.test.js   # one suite
```

## Hosting the web build

`npm run web` (`tools/web-server.mjs`) serves `renderer/` and the PvP WebSocket
on `/pvp` from one port (`PORT`, default 8080). Any static host can serve the
single-player game on its own.

The Docker image is faster to load: when it is built, the tiles are packed into
one picture (`server/tile-sheet.js`) and the game's JS into one bundle
(`tools/web-bundle.mjs`, esbuild), which the server sends gzipped and lets the
browser keep. `npm run web:bundled` serves the same bundle locally. Without
them (`npm run web`, a plain static host) every module and tile is its own file.

The PvP server limits connections per IP address. Behind a proxy that appends
the caller to `X-Forwarded-For` (Cloud Run, nginx, Caddy), start it with
`TRUST_PROXY=1`. Leave that unset when clients connect to it directly.

The `Dockerfile` builds that server with `TRUST_PROXY=1` set. To run it on
Google Cloud Run:

```bash
GCP_PROJECT=<your-project-id> tools/deploy-web.sh   # REGION and SERVICE optional
```

The script keeps a single instance, because every PvP room lives in one
process.

## Notes

Code comments sometimes cite design specs under `docs/superpowers/`. Those
working notes are not part of the public repository.

## Licence

The code is MIT, see `LICENSE`. The art comes from several sources, most of it
CC0; see `CREDITS.md`.
