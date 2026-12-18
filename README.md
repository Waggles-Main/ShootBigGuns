# SHOOT BIG GUNS

A fast, <15-minute **modular weapon-engineering neon arena roguelite** — pure HTML5 Canvas 2D + WebAudio + native ES Modules. Zero build step, zero framework, zero `package.json`, served straight from GitHub Pages.

## Play Now

- **Live on GitHub Pages:** https://www.daddywaggles.com/ShootBigGuns/
- **Local Dev:**
  ```bash
  python3 -m http.server 4322
  # Open http://127.0.0.1:4322/  (append ?dev=1 for QA shortcuts)
  ```

## Core Loop & Features (v2.0)

- **3 Acts × (3 Dense Swarm Waves + Archero 3-Card Draft + Gun Bench Shop + Multi-Phase Act Boss + Boss Draft):**
  `1-1 → Draft + Shop → 1-2 → Draft + Shop → 1-3 → Draft + Shop → Boss 1 → Boss Draft → 2-1 … → Boss 3 → Recap / Overdrive Endless (Act 4+)`
- **Visual 6-Slot Gun Pipeline (`Slot 1 → Slot 6`):**
  - Strict Left-to-Right math (`[Twin Feed (+2)] → [Splitter Prism (×2)] → [Rail]` fires **6** beams vs. **4** reversed), live **Wiring Strip**, amber **Dead-Slot Warnings** (`⚠ MOVE LEFT OF A GUN`), and **1-Tap `✨ AUTO-SORT`** (720-permutation DPS optimizer).
  - **Slot 1 Breech** (`+20% ROF, +15% Crit`), **Slot 6 Muzzle** (`+35% Size/KB, +15% DMG`), smart **Cyclotron Loop** (`↺`), **100% Trigger Relays** (`⚡→` / `☠→`), **Duplicate Tier Merging** (`★ → ★★ → ★★★`), **5 Mythic Forge Super-Weapons**, and **1-Tap Socketing**.
  - **Live Firing Range** inside the Shop with real-time Single/Swarm/Measured DPS, Caliber rating, and `%` Delta feedback.
- **Dota-Style Ship Chips & Enemy-Buffing Pact Augments:**
  - **8 Ship Chips:** *Heart Plating* (Max Hull + Kill Regen), *Reflector Mail* (Shield-Break Nova + Bullet Reflect), *Butterfly Drive* (Speed + Dash CDR + Evasion), **Newtonian Thruster** (Unbound Recoil-Surfing + Plasma Exhaust + Ramming Bumper!), *Manta Afterimage* (Dash Holo-Clones), *Caustic Finale* (On-Death Chain Blasts), *Octarine Core* (CDR + Relay Speed), and *Force Bumper* (Wall-Slam Pinball).
  - **6 Corrupted Pact Augments:** Massive gun power paired with **Enemy Threats** (*Shielded Foes*, *Death-Rings*, *Blink Elites*, *Sniper Surge*) — cleanse curses later with the **Purifier** tool while keeping the upside.
- **DOOM/Geometry-Wars Emergent Arena & Real Multi-Phase Bosses:**
  - 14 spatial enemy archetypes (including **Pincer Flankers**, **Curtain Gates** firing dodgeable projectile walls, aim-dodging **Weavers**, bullet-bending **Gravity Wells**, and **Overloadable Conduit Pylon Fences**), 0.65s wireframe warp-in formations, Wall-Slam physics, shootable **Arena Prisms**, **Override Beacons**, and **Big Gun FEVER**.
  - **3 Multi-Phase Bosses:** *The Prism Warden* (sweeping facet lasers), *The Graviton Loom* (Phase 2 Twin Orbiting Cores + sweeping tether), and *Omnigon Core* (cycles Aegis Fortress, Gravity Collapse, and Curtain Meltdown).
- **Daily Seeded Runs, Foundry Meta-Tree & `#gun=` Shareable Blueprints:**
  - Deterministic Daily `#N` runs, 4 Ship Chassis, 5 Ascension Tiers, freely reassignable Foundry Cogs, Per-Slot Damage Breakdown, and clickable `#gun=<blueprint>` live test-fire links.

## Testing

Run the zero-dependency test suite (Node 22+):
```bash
node --test
```

See [GDD.md](GDD.md) for the full Game Design Document.
