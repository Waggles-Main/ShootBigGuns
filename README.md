# SHOOT BIG GUNS

A fast, <15-minute **3×3 modular neon arena roguelite** fusing **Archero 2's** readable skill-drafting & scaling curve, **Geometry Wars** vector-neon combat, **DOOM** spatial enemy chess, and **Midway of Madness** Devil Pact risk-reward — pure HTML5 Canvas 2D + WebAudio + native ES Modules. Zero build step, zero `package.json`.

## Play Now

- **Live on GitHub Pages:** https://www.daddywaggles.com/ShootBigGuns/
- **Local Dev:**
  ```bash
  python3 -m http.server 4322
  # Open http://127.0.0.1:4322/  (append ?dev=1 for QA shortcuts)
  ```

## Core Loop & Features (v3.0 — 3×3 Tactical Rig)

- **Pure Archero-2 Draft Flow (Zero Shop Clutter):**
  - Clear a dense 30–46s Geometry Wars wave → draft **1 of 3 cards** (always 1 **🔵 GUN**, 1 **🟢 SHIP**, 1 **🟣 AUX**) straight onto your **3×3 Tactical Rig** → test-fire live → deploy!
  - **Strict Act 1 → 2 → 3 Power Curve:**
    - **Act 1 (`1-1`–`1-3`):** Fine & Rare cards with real Archero-2 trade-offs (`Diagonal Fan: +2 angled shots, -22% main DMG`, `Swift Trigger: +50% ROF, -20% DMG`). Boss 1 (*The Prism Warden*) is a real ~25–30s multi-phase fight.
    - **Act 2 (`2-1`–`2-3`):** Epic synergies unlock (*Tracking Eye*, *Split Prism*, *Newtonian Jet*, *Beam Circle*, *Twin Strike*, *Chrono-Acid Field*).
    - **Act 3 (`3-1`–`3-3`):** Legendary Game-Breakers unlock (*Energy Beam*, *Omega Multishot*, *Sacred Aegis*, *Circle Web*, *Beam Strike*, *Super Meteor*, *Sprite King*) so you can genuinely **break the game** across 7+ distinct build archetypes!
- **The 3×3 Tactical Rig & Vertical Column Links:**
  - **Row 1 (GUN):** Barrels, Flight Patterns & Elemental On-Hits (`⚡ Bolt`, `🔥 Blaze`, `❄ Frost`).
  - **Row 2 (SHIP / MOVE):** *Newtonian Jet* (unbound Recoil-Surfing + plasma exhaust + safe ramming!), *Stand Strong* turret ramp, *Fiery Path*, *Cloudfooted Dash*, *Manta Clone*, *Wind Blessing*, *Giant's Frame*, *Vampiric Heart*, *Reflector Mail*, *Sacred Aegis* Revive.
  - **Row 3 (AUX / SWARM):** *Circling Orbs + Circle Web*, *Flying Strikes + Beam Strike*, *Sky Meteors + Super Meteor*, *Companion Drones + Sprite King*, *Chrono-Acid Slow Field*.
  - **Flexible Columns (`COL 1 Breech · COL 2 Core · COL 3 Muzzle`) + Vertical Tag Links:** Swap cells within any row (or hit **1-Tap `✨ AUTO-ALIGN`**) to align 2 or 3 matching Tags (`⚡`/`🔥`/`❄`/`🚀`/`🌀`) down a Column for **Resonant** & **Overdrive Evolutions** (*Super Bolt*, *Super Blaze*, *Super Freeze*, *Super Kinetic*, *Magic Bridge*, *Singularity*).
- **Randomly Scattered Special Events:**
  - **😈 Devil's Deal:** Claim an early Crimson-Stamped (`+55%`) Epic/Legendary card for `-1 Max Hull` OR an **Enemy Curse** (*Shielded Foes*, *Death-Rings*, *Blink Elites*, *Sniper Surge*).
  - **😇 Angel's Sanctuary:** Full Heal + `+1 Max Hull`, Level Up a Rig card, or **Cleanse a Devil Curse** while keeping the card!
  - **⚔ Valkyrie's Choice:** Claim a high-rarity Relic or upgrade 2 mounted cards.
  - **🔧 Overdrive Forge:** Stamp a **Gold Seal (`+35%`)** onto a mounted card or stock `+1 Overdrive Bomb & +1 ♥`.
- **Daily Runs, Foundry Meta-Tree & `#gun=` 3×3 Blueprints:**
  - Deterministic Daily `#N` runs, 4 Chassis (*Vanguard*, *Kinetic Recoiler*, *Storm Weaver*, *Blade Valkyrie*), 5 Ascension Tiers, freely reassignable Foundry Cogs, Per-Row Damage Breakdown, Overdrive Endless (Act 4+), and clickable `#gun=<blueprint>` live test-fire links.

## Testing

```bash
node --test
```
