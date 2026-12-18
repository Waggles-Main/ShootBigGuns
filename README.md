# SHOOT BIG GUNS

A fast, <15-minute **modular weapon-engineering neon arena roguelite** — pure HTML5 Canvas 2D + WebAudio + native ES Modules. Zero build step, zero framework, zero `package.json`, ready to serve straight from GitHub Pages.

## Play Now

- **GitHub Pages:** `https://waggles-main.github.io/ShootBigGuns/` (enable Pages on `main` root in repo Settings if not yet active)
- **Local Dev:**
  ```bash
  python3 -m http.server 4322
  # Open http://127.0.0.1:4322/  (append ?dev=1 for quick QA buttons)
  ```

## Core Loop & Features (v1.0)

- **3 Acts × (3 Waves + Shop between every wave + Act Boss + Boss Draft):** `1-1 → Shop → 1-2 → Shop → 1-3 → Shop → Boss 1 → Boss Draft → 2-1 ... → 3-3 → Shop → Boss 3 → Recap / Endless Overdrive (Act 4+)`
- **6-Slot Ordered Firing Bus (`Slot 1 → Slot 6`):**
  - Strict Left-to-Right math: `[Twin Feed (+2)] → [Splitter Prism (×2)] → [Rail]` fires **6** projectiles, whereas reversed fires **4**.
  - **Slot 1 Breech** (`+20% ROF, +15% Crit`) & **Slot 6 Muzzle** (`+35% Size/Knockback, +15% DMG`), plus **Cyclotron Loop** (`↺`) to feed Slot 6 back into Slot 1.
  - **Trigger Relays (`Crit Relay`, `Kill Relay`)** fire downstream weapons directly at targets/corpses.
  - **Duplicate Tier Merging (`★ → ★★ → ★★★`)**, **5 Mythic Forge Super-Weapons**, **16 Behavior-Changing Augments** (including Corrupted affixes), **5 Socket Tools**, and the **Jury-Rigger Bench** (Overclock / Drill Socket).
  - **Live Firing Range right inside the Shop** with real-time Single/Swarm/Measured DPS, Caliber rating, and `%` Delta feedback.
- **Emergent Enemy Ecosystem & Adaptive Architect:**
  - 12 interacting geometric enemy archetypes + 3 multi-phase Act Bosses (*The Prism Warden*, *The Graviton Loom*, *Omnigon Core*).
  - Adaptive Architect analyzes your live build telemetry, caps counter-squads at 35% (45% Ascension 3+), applies Mercy Breather after Hull loss, telegraphs **Incoming Forecast** in the Shop, and offers optional **Bounty Contracts**.
  - **Mid-Wave Override Beacons**, **Shootable Arena Prisms**, **Big Gun FEVER Mode**, and **Kinetic Shield + Dash + Overdrive Smart-Bomb**.
- **Daily Seeded Runs, Foundry Meta-Tree & `#gun=` Shareable Blueprints:**
  - Deterministic Daily `#N` runs, 4 unlockable Ship Chassis, 5 Ascension Tiers, freely reassignable Foundry Cogs, Per-Slot Damage Breakdown on Recap, and clickable `#gun=<blueprint>` live test-fire links.

## Architecture & Testing

```
index.html        Semantic UI shell (Title, Combat HUD, Shop Workbench, Modals)
styles.css        Responsive obsidian vector-neon styling (desktop & mobile portrait)
src/
  prng.js         Deterministic FNV-1a + Mulberry32 PRNG, Daily seeds, #gun= codec
  catalog.js      8 core + 5 mythic weapons, 10 modifiers, 16 augments, 12 enemies, 3 bosses
  gun-engine.js   Pure Left-to-Right 6-slot compiler, Tier Merge, Mythic Forge, DPS estimator
  architect.js    Adaptive Architect director, fairness caps, deterministic Shop & Boss Draft
  sim.js          60Hz fixed-step Combat & Live Firing Range simulation
  grid-fx.js      Warping spring-mesh neon floor + pooled particles & trauma shake
  renderer.js     Canvas 2D vector renderer + procedural mutating Big Gun ship attachments
  audio.js        Procedural WebAudio synthesizer (weapon acoustics & pentatonic combo chimes)
  main.js         App state machine, desktop/mobile controls, Gunsmith UI & localStorage save
tests/
  engine.test.mjs Zero-dependency Node built-in test suite
```

Run automated tests (Node 22+):
```bash
node --test
```

See [GDD.md](GDD.md) for the full Game Design Document.
