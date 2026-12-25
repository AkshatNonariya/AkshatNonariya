# Driftlight Colony
An original single-player isometric asteroid-colony strategy game. Build extractors, power stations and research infrastructure; solve logistics puzzles across three contrasting sectors and activate a deep-space beacon.

## Play locally
No game runtime dependencies, accounts, APIs, models or servers are required. From this directory:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Use a modern browser. The HTTP server is only for serving static files locally.

## Controls and strategy
- Click/tap a blueprint and a tile to construct. Orange deposits yield ore, violet deposits yield crystal. Use clear rock for most buildings.
- Construct solar fields to avoid power overload; forges turn ore into alloy and signal arrays consume crystal to produce research signals.
- Select built structures to upgrade or salvage. Place drone bays next to extractors or forges for adjacency bonuses.
- Survey teal anomalies for a one-time supply cache.
- Claim five mission contracts per sector, then launch the next expedition. Later sector objectives include drone logistics and an upgraded signal array.
- Keyboard: 1–5 select construction, arrow keys select tiles when the map has focus, Enter builds or inspects, Escape cancels selection.
- Pause and mute at any time. Progress saves automatically. No loss or penalty for taking a break; a new expedition requires explicit confirmation.

## CrazyGames integration
The optional HTML5 SDK v3 adapter initializes when the SDK is available or the game is opened in a CrazyGames context (or with `?crazygames=1`). It calls gameplayStart/gameplayStop and uses the SDK data store if initialized; otherwise localStorage is used. It does not load third-party analytics, use external login, show ads, or call paid APIs. Runtime assets are original Canvas artwork and synthesized short UI sound effects.

For the **Basic Launch** build, package only index.html, style.css, engine.js, render.js, sdk.js, and game.js at the ZIP root. All game assets use relative paths or are generated locally. Test via the Developer Portal Preview tool. Full Launch requires platform QA and verification of SDK integration; monetization is not currently implemented.

Official docs: https://docs.crazygames.com/requirements/intro/ and https://docs.crazygames.com/sdk/intro/.

## Quality
```sh
npm test
npm run check
```
The Node simulation tests include three-sector completion, deterministic generation and save validation. Browser smoke tests (hosted in CI) use Playwright to check construction, contract claim, mock SDK lifecycle, pause/resume, reload, and responsive layouts. The actual CrazyGames environment must be tested independently.

Version 0.1 is a playable prototype, not a submission approval or a measured retention result.
