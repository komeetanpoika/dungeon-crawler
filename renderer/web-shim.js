// Web-release replacement for the Electron preload bridge.
//
// Under Electron, preload.cjs exposes window.saveAPI before any page script
// runs, so this file is a no-op there. In a plain browser it installs a
// same-shape API backed by localStorage (saves) and static fetches (data),
// plus the browser-only keyboard fixes the desktop build doesn't need.
const META_KEY = 'dungeon-crawler-meta'
const CAVES_KEY = 'dungeon-crawler-caves'
const TIMEWARP_KEY = 'dungeon-crawler-timewarp'
const WILDS_KEY = 'dungeon-crawler-wilds'
const KALEVA_KEY = 'dungeon-crawler-kaleva', KALEVA_ASIDE = 'dungeon-crawler-kaleva-broken'

async function fetchJSON(url, fallback) {
  try {
    const r = await fetch(url)
    return r.ok ? await r.json() : fallback
  } catch {
    return fallback
  }
}

// The web bundle carries the data as JSON text (tools/web-bundle.mjs sets it
// before this file runs); parsed on each call, so every caller gets its own
// copy, as from a fetch. Without the bundle (`npm run web`, or the bundle's
// fallback to these files) the data is fetched.
const baked = globalThis.__webData ?? {}
function parseJSON(text, fallback) {
  try { return JSON.parse(text) } catch { return fallback }
}
const bakedOr = (part, url, fallback) => part in baked ? parseJSON(baked[part], fallback) : fetchJSON(url, fallback)

// The last request for each stored land (loadPocketLand), to let go of.
const landAsked = {}

if (!window.saveAPI) {
  window.saveAPI = {
    isWeb: true,
    saveMeta: async (data) => { localStorage.setItem(META_KEY, JSON.stringify(data)) },
    loadMeta: async () => {
      try { return JSON.parse(localStorage.getItem(META_KEY)) } catch { return null }
    },
    deleteRun: async () => {},
    saveCaves: async (data) => { try { localStorage.setItem(CAVES_KEY, JSON.stringify(data)) } catch {} },
    loadCaves: async () => {
      try { return JSON.parse(localStorage.getItem(CAVES_KEY)) } catch { return null }
    },
    saveTimewarp: async (data) => { try { localStorage.setItem(TIMEWARP_KEY, JSON.stringify(data)) } catch {} },
    loadTimewarp: async () => {
      try { return JSON.parse(localStorage.getItem(TIMEWARP_KEY)) } catch { return null }
    },
    saveWilds: async (data) => { try { localStorage.setItem(WILDS_KEY, JSON.stringify(data)) } catch {} },
    loadWilds: async () => {
      try { return JSON.parse(localStorage.getItem(WILDS_KEY)) } catch { return null }
    },
    // The Kalevanlinna map's save, a text (pocket/life-save.js). A browser that keeps nothing says so: the player is told.
    saveKaleva: async (text) => { localStorage.setItem(KALEVA_KEY, text) },
    loadKaleva: async () => { try { return localStorage.getItem(KALEVA_KEY) } catch { return null } },
    asideKaleva: async () => {
      const text = localStorage.getItem(KALEVA_KEY)
      if (text === null) return
      localStorage.setItem(KALEVA_ASIDE, text)
      localStorage.removeItem(KALEVA_KEY)
    },
    loadRulesets: async () => bakedOr('rulesets', './data/rulesets.json', {}),
    // Mirrors main.cjs's load-monsters: the index lists names, each name is
    // its own JSON def. A missing or bad file is skipped, never fatal — the
    // game's registerMonsters warns per def and the spawn rolls fall back.
    loadMonsters: async () => {
      if ('monsters' in baked) return baked.monsters.map(text => parseJSON(text, null)).filter(Boolean)
      const names = await fetchJSON('./data/monsters/index.json', [])
      if (!Array.isArray(names)) return []
      const defs = await Promise.all(names.map(n =>
        typeof n === 'string' && /^[a-z0-9_]+$/.test(n) ? fetchJSON(`./data/monsters/${n}.json`, null) : null))
      return defs.filter(Boolean)
    },
    loadStructures: async () => bakedOr('structures', './data/structures.json', {}),
    // Asked for only when a scenery look that draws pictures is on (render/canvas.js).
    loadSceneryPictures: async () => bakedOr('scenery-pictures', './data/scenery-pictures.json', {}),
    // A region of the Kalevanlinna map as stored, gzipped (pocket/land-store.js);
    // asked for only when that map is opened. Throws if it cannot be had. Asked
    // for again, it lets go of the request before: one that went quiet would
    // hold this one back (the browser waits for the first to fill its cache).
    loadPocketLand: async (name) => {
      landAsked[name]?.abort()
      const { signal } = landAsked[name] = new AbortController()
      const r = await fetch(`./data/pocket/${name}.land`, { signal })
      if (!r.ok) throw new Error(`data/pocket/${name}.land: ${r.status}`)
      return new Uint8Array(await r.arrayBuffer())
    },
    loadArenaConfig: async () => null,   // arena testing is a desktop/dev feature
    openEditor: async () => {},          // no editor in the web release
    quitApp: async () => {},
  }

  // Browser keyboard fixes:
  // - Arrows/Space must never scroll the page or re-activate whichever menu
  //   button was focused last (Space on a lingering focused button restarts
  //   the run mid-fight). Menu navigation is unaffected — menu.js drives
  //   selection from its own keydown handler, not from browser defaults.
  //   Skipped while a menu text field (name/room-code entry) has focus, so
  //   arrows and a literal space still land in the field.
  const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '])
  window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement) return
    if (GAME_KEYS.has(e.key)) e.preventDefault()
  }, { capture: true })

  // - Clicking a menu button leaves it focused; drop focus so later
  //   Space/Enter presses reach only the game.
  document.addEventListener('click', e => {
    if (e.target instanceof HTMLElement) e.target.closest('button')?.blur()
  })
}
