# SHOOT BIG GUNS (v5.0 — Twin-Stick Neon Roguelike)

A Geometry-Wars inspired **twin-stick dungeon roguelike** built in vanilla HTML5 Canvas 2D + WebAudio + ES Modules (zero build step, zero frameworks, zero dependencies).

**Live on GitHub Pages:** https://www.daddywaggles.com/ShootBigGuns/

## Controls

- **Touch (Dual Floating Sticks):**
  - **RIGHT half of screen** = **MOVE & DODGE** (cyan stick)
  - **LEFT half of screen** = **360° AIM & SHOOT** (gold stick)
  - *(Optional "Swap Touch Sides" toggle in Settings)*
- **Desktop:**
  - `WASD` = Move & Dodge
  - **Mouse Cursor + Left Click** (or `F` Auto-Fire) **OR Arrow Keys** = 360° Aim & Shoot
  - `1` / `2` / `3` = Quick-pick upgrades · `Esc` / `P` = Pause

## Core Gameplay

1. **Start Raw (Zero Starting Powers):** Every run begins with a bare Mk-I Vector Ship — no opening skill draft and no free perks. Earn upgrades by slaying enemies, chaining Kill Combos (`×1`–`×10`), and leveling up.
2. **12 Distinct Geometry Wars + Doom Enemy Types & 3 Multi-Phase Bosses:**
   - **Pinwheel** (bouncing swarm), **Chaser Grunt** (relentless hunter), **Green Weaver** (actively dodges your aim line & bullets!), **Crimson Lancer** (wall-clipped dash charge), **Plasma Hydra** (3-orb spreads), **Mitosis Core** (splits into 2 fast Mini-Shards on death), **Prism Bouncer** (wall-bouncing orbs), **Artillery** (filling floor blast rings), **Laser Sentinel** (wall-clipped sniper beam), **Shield Phalanx** (120° frontal energy shield — flank or bounce behind it!), **Gravity Well Black Hole** (warps the neon grid, pulls you inward, detonates on collapse!), and **Neon Wyrm** (articulated 6-segment slithering snake!).
   - **3 Bosses:** *Crimson Warden* (Room 5), *Prism Architect* (Room 10), *Omnigon Emperor* (Room 15).
3. **Reactive Neon SpringGrid & 38 Stackable Upgrades:**
   - Explosions, kills, and Black Holes physically warp the glowing vector mesh floor.
   - 3-bucket damage math (`Attack Power × Main Weapon DMG × Elemental/Aux`) across *Twin Barrels, Diagonal Spread, Multishot, Ricochet, Bounce Wall, Rail Pierce, Explosive Shells, Split Shot, Tracking Eye, Phase Rounds, Bolt/Blaze/Freeze + Super evolutions, Orbs + Circle Web, Strike Blades + Beam Strike, Meteors, Wing Drones, Kill Momentum, Chrono Field,* and *Aegis Shield*.
   - **Valkyrie** (Rooms 3, 8, 12), **Angel Sanctuary** (Rooms 4, 9, 14), and **Devil's Bargain** (after Boss 1 & 2).

## Local Development & Tests

```bash
node --test
python3 -m http.server 4322
# Open http://127.0.0.1:4322/ (add ?dev=1 for DEV CLEAR / LVL+ / BOSS 5)
```
