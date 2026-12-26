# Driftlight Colony — Phase 6 — Submission Candidate (v0.6.0)
An original single-player isometric asteroid-colony strategy game. Build extractors, power stations and research infrastructure; solve logistics puzzles across three contrasting sectors and activate a deep-space beacon. Pilot a controllable ship on independent asteroid expeditions and invest your colony resources in permanent research upgrades.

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
- Pause and mute at any time. Progress saves automatically. A dismissible starter guide advances with the first four colony contracts and can be restored from How to play. No loss or penalty for taking a break; a new expedition requires explicit confirmation.

## Flight operations
- Click **Fly ship** from the colony. WebGL2 automatically enables real-time 3D spacecraft, rocks and station meshes; click **3D/2D** to switch renderers or **Focus** for an eased pilot-follow camera. The same flight controls work in both camera modes. Three.js loads only when flight starts, and render resolution adapts to sustained slow frames. Add `?graphics=2d` to start in lightweight mode. Devices without WebGL2 use the Canvas fallback.
- Choose missions and ship classes in the **Mission board & shipyard**. Each completed mission grants pilot XP; the Interceptor, Bulwark and Prospector unlock after one, two and three victories.
- After the first successful flight, unlock **Siege of the Red Meridian**: ten enemies across three waves, including gunships and an original dreadnought. Your two allied escorts engage while firing. Dodge telegraphed enemy projectiles. Press E or Shield to activate a 1.65-second protective burst with a 7-second cooldown. Return to the dock to repair or bank your victory.
- WASD/arrow keys or a mouse/touch destination control the spacecraft. Hold Space or the Beam button to mine asteroids and automatically target nearby rogue drones.
- Avoid moving meteors and enemy contact. The ship hull repairs near the home dock.
- Recover ore, crystals and rare prismatic minerals, fight rogue drones, and rescue the stranded probe.
- Each seeded expedition uses a different resource layout; mission objectives rotate through mining, rescue, combat and rare-mineral recovery.
- Click Autopilot home or steer to the dock, then **Dock & bank cargo**. Completed mission bonuses and cargo are transferred to the currently active colony. A disabled or abandoned ship loses only its unbanked cargo.
- The Research laboratory upgrades ion drive, pulse emitter, shield lattice and cargo capacity. Each has three levels; advanced upgrades require their prerequisites.
- Colony and pilot achievements/upgrades persist in version-one saves; an unfinished flight is checkpointed every five seconds, on pause and when leaving the page. Existing colony saves are migrated automatically. Pause and choose **Save flight & return to colony** to suspend a mission; resume from Flight Operations, or explicitly discard unbanked cargo. Shipyard and research are locked while a checkpoint is pending to preserve flight stats.
- An optional UTC daily contract has a stable layout for that day and sector, with a first-completion bonus of 15 alloy and 5 signal. No streaks or missed-day penalties. Repeat missions to improve personal best times. Records include the time and hull percentage at docking; ship upgrades and sector choice may affect times, so these are personal records, not competitive leaderboards. The debrief reports XP, banked materials and records.

### Graphics and sound
The game uses original procedural Canvas artwork, cached nebula fields, shaded rock strata, planetary atmospheres, metallic structure textures, spacecraft silhouettes, beam trails, particle bursts and synthesized short sound effects. The flight mode includes an original generated cinematic planet-and-nebula background (assets/battle-nebula.webp), cached metallic ship sprites, engine plumes and additive beam and explosion lighting. A procedural fallback works when the artwork is unavailable. The Three.js 0.188.0 renderer is bundled locally with its MIT license; all game models are original procedural geometry. 3D flight uses textured metallic armor, rough asteroid materials, rotating minerals, orthographic camera tracking and a dynamic point light from weapon impacts. Canvas composites glow and debris effects over the 3D scene. The original Canvas scenery is retained as a fallback. No external visual or music assets are required. All sound effects route through a master gain. In-game mute is saved separately from CrazyGames mute; platform mute takes priority, including when it changes during flight.

## CrazyGames integration
The optional HTML5 SDK v3 adapter initializes when the SDK is available or the game is opened in a CrazyGames context (or with `?crazygames=1`). It calls gameplayStart/gameplayStop and uses the SDK data store if initialized; otherwise localStorage is used in standalone play. CrazyGames SDK mute settings and change notifications control the master audio bus. The adapter will not silently fall back to local storage if an active SDK data request fails. It does not load third-party analytics, use external login, show ads, or call paid APIs. Runtime assets are original Canvas artwork, a locally bundled cinematic backdrop and synthesized short UI sound effects.

For the **Basic Launch** build, package only index.html, style.css, engine.js, render.js, sdk.js, game.js, expedition.js, flight.js, flight3d.js, the assets/ directory and the vendor/ directory (including the Three.js MIT license) at the ZIP root. All game assets use relative paths or are generated locally. Test via the Developer Portal Preview tool. Full Launch requires platform QA and verification of SDK integration; monetization is not currently implemented.

Official docs: https://docs.crazygames.com/requirements/intro/ and https://docs.crazygames.com/sdk/intro/.

## Submission metadata
Select HTML5, progress save using SDK Data Module, single player and SDK audio muting. Mobile touch/responsive layout smoke tests are included; real Android and iOS testing and the Developer Portal Preview remain required.

## Quality
```sh
npm test
npm run check
```
The Node simulation tests include three-sector completion, deterministic generation, save validation, mining, docking, research, rescue, enemies, meteors and cargo capacity. Browser smoke tests (hosted in CI) use Playwright to check construction, contract claim, mock SDK lifecycle, pause/resume, reload, ship flight and mining, docking, research, fleet mission selection, shield activation, first fleet kill, checkpoint reload, debrief, daily contract launch and responsive layouts. A deterministic simulation test completes all ten fleet enemies using ordinary steering, beam fire, shield bursts and dock repairs. The actual CrazyGames environment must be tested independently.

Version 0.6.0 is a playable prototype, not a submission approval or a measured retention result.

For software-backed WebGL verification in a Chromium test environment, set `DRIFTLIGHT_REQUIRE_3D=1` and optionally `DRIFTLIGHT_CHROMIUM` to the Chromium executable path when running `node tests/browser-smoke.cjs`. The vendored Three.js bundle is pinned and has no runtime network dependency.
