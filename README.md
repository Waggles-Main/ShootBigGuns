# SHOOT BIG GUNS (v4.0 — Archero-2 Core Vertical Slice)

A fast, tactile **stop-to-shoot vertical dungeon roguelike** built in vanilla HTML5 Canvas 2D + WebAudio + ES Modules (zero build step, zero frameworks, zero dependencies).

**Live on GitHub Pages:** https://www.daddywaggles.com/ShootBigGuns/

## Core Gameplay Loop

1. **Choose 1 of 3 Signature Weapons**
   - **Oracle Beam Staff** — Piercing energy bolts; breaks the game with *Tracking Eye + Diagonal + Super Bolt*.
   - **Dragon Crossbow** — 68px explosive shells; breaks the game with *Ricochet + Split Shot + Super Blaze*.
   - **Griffin Twin Claws** — Blistering twin close-range bursts (+25% close Crit); breaks the game with *Circling Orbs + Circle Web + Strikes*.
2. **True Stop-to-Shoot Rhythm**
   - **Move (`WASD` / Arrows / One-Thumb Floating Joystick)** = pure zero-drift dodging.
   - **Stop Moving** = instant Line-of-Sight snap-aim & fire! (*Weapon Detach* lets you fire while moving at `-25% ATK / -20% AS`.)
3. **15 Tactical Obstacle Rooms & 3 Multi-Phase Bosses**
   - **Solid Cover Pillars** block enemy bullets, lasers, and chargers (and reflect *Bounce Wall*!).
   - **Neon Pits / Moats** block walking while letting all shots fly over.
   - **5 Telegraphed 4-Beat Enemies** (`move → telegraph → attack → recover`): *Charger*, *Spitter*, *Mortar*, *Prism Bouncer*, and *Laser Sentinel*.
   - **Kill-Clear Room Flow**: clear all foes → XP shards & Hearts vacuum in → glowing green **Top Exit Door** opens → walk straight into the next room!
4. **In-Arena Archero-2 Skill Drafts & Encounters (Zero Screen Switching)**
   - **3-Bucket Damage Math** (`Attack Power × Main Weapon DMG × Elemental/Aux`) so trade-offs like *Front Shot* and *Swift Arrow* never nerf elemental or autonomous procs.
   - **Act-Gated Rarities** (`Fine / Rare` in Act 1, `+Epic` in Act 2, `+Legendary` in Act 3).
   - **Valkyrie** (Rooms 3, 8, 12), **Angel Sanctuary** (Rooms 4, 9, 14 pre-boss), and **Devil's Bargain** (after Boss 1 & 2: early Epic/Legendary for `-20% Max HP`).
   - **3 Bosses**: *Crimson Warden* (Room 5), *Prism Architect* (Room 10), *Omnigon Emperor* (Room 15).

## Local Development & Testing

```bash
# Run unit tests (Node 22+, zero dependencies)
node --test

# Serve locally
python3 -m http.server 4322
# Open http://127.0.0.1:4322/  (add ?dev=1 for QA buttons: DEV CLEAR / LVL+ / BOSS 5)
```

## Architecture

- `index.html`, `styles.css` — Single-screen vertical arena shell, compact combat HUD, and in-arena popup modals.
- `src/rooms.js` — 540×820 room templates (`wall` + `pit` obstacles), circle-vs-AABB resolution, Line-of-Sight raycasting, and exact surface-normal reflection.
- `src/skills.js` — 3 starting weapons, 28 Archero-2 skills, 3-bucket stat compiler (`computeHeroStats`), and Act-gated draft rollers (`rollSkillDraft`).
- `src/sim.js` — 60Hz `ArcheroSim` engine (Stop-to-Shoot, 5 telegraphed enemies, 3 bosses, Orbs/Circle Web, Strikes, Meteors, Sprites, XP vacuum, Top Exit Door).
- `src/renderer.js` — Responsive Canvas 2D renderer fitting desktop & portrait mobile cleanly.
- `src/main.js` — Game loop, `WASD` + floating one-thumb joystick, HUD updates, and in-arena modals.
- `src/audio.js`, `src/grid-fx.js`, `src/prng.js` — Procedural WebAudio synth, pooled particle/ring/lightning FX, and deterministic daily seed PRNG.
- `tests/engine.test.mjs` — Unit tests for room geometry, 3-bucket math, Stop-to-Shoot, room transitions, bosses, and asset version tags.
