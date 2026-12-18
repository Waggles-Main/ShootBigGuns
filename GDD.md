# SHOOT BIG GUNS — Game Design Document (v0.1 Draft)

> **Elevator Pitch:** *Geometry Wars* meets Dota 2's *Midway of Madness* in a **<15-minute modular weapon-engineering neon arena roguelite**. Pilot a nimble vector gunship, assemble a ludicrous 6-slot left-to-right **Big Gun Firing Bus** with behavior-altering Augment sockets, out-engineer an **Adaptive Architect** that telegraphs its counter-waves, and shatter geometric titans in pure 60fps arcade euphoria.

---

## 1. Design Pillars & Target Experience

| Pillar | What It Means in Practice |
| :--- | :--- |
| **1. The <15-Minute "Poop Run"** | A complete 3-Act clear takes **11–14.5 minutes** (9 quick waves + 3 punchy bosses + 9 fast shops). Auto-saves at every shop so a player can pause/lock their phone mid-run and resume seamlessly. |
| **2. Ordering Is Engineering** | Your **6 Item Slots** form a live **Left → Right Firing Bus**. Dragging Slot 4 ahead of Slot 2 doesn't give a tiny stat bump—it fundamentally rewires projectile math, trigger chains, and physics. |
| **3. Behavior Over Stat Sticks** | Augments socketed into Weapons and Modifiers transform *how* bullets behave (orbital tethers, wall-bounce doubling, split-on-flight, gravity wells, recoil thrusters)—not boring `+4% damage`. |
| **4. Chess Against the Architect** | Enemies interact emergently via local physics/aura rules, and the **Adaptive Architect** analyzes your build to field counter-squads—**always telegraphed inside the Shop** so you can counter-engineer before deploying. |
| **5. Unapologetic 60fps Juice** | Spring-mesh warping neon grid, procedural WebAudio synth chimes pitched to your combo multiplier, physical Big Gun barrels that visibly mutate on your ship, crisp hitstop, and a **live firing range right inside the Shop**. |

### Target Platforms & Controls
Built web-first (HTML5 Canvas + WebAudio, zero install, GitHub Pages ready):
* **Desktop:** `WASD` / Arrows to move · Mouse to aim & fire (auto-fire toggle supported) · `Space` / Right-Click to **Dash** (short i-frames + On-Dash triggers) · `Q` / `Shift` for **Overdrive Pulse** (screen-clearing smart-bomb). Full Gamepad twin-stick support.
* **Mobile Portrait & Landscape:**
  * **Default (One-Thumb Mode):** Drag anywhere to steer; smart auto-aim targets nearest threat/boss with manual tap-to-focus override; dedicated thumb buttons for **Dash** and **Overdrive**.
  * **Optional Dual-Stick Mode:** Left thumb moves, right thumb aims & fires.
* **Accessibility First:** Screen-shake intensity slider (`0–100%`), reduced-flash toggle, colorblind-safe enemy shapes (every enemy class has a distinct silhouette, never color alone).

---

## 2. Run Structure & Pacing Budget (<15 Minutes)

Every run spans **3 Acts (Rounds 1–3)**. Each Act contains **3 combat waves** with a **Shop after every wave**, followed by an **Act Boss** and a **Boss Draft**.

```mermaid
flowchart LR
    S11["1-1\n45s"] --> SH1["Shop"] --> S12["1-2\n50s"] --> SH2["Shop"] --> S13["1-3\n55s"] --> SH3["Shop"] --> B1["ACT 1 BOSS\nPrism Warden\n~60s"]
    B1 --> D1["Boss Draft"] --> S21["2-1\n50s"] --> SH4["Shop"] --> S22["2-2\n55s"] --> SH5["Shop"] --> S23["2-3\n60s"] --> SH6["Shop"] --> B2["ACT 2 BOSS\nGraviton Loom\n~75s"]
    B2 --> D2["Boss Draft"] --> S31["3-1\n55s"] --> SH7["Shop"] --> S32["3-2\n60s"] --> SH8["Shop"] --> S33["3-3\n65s"] --> SH9["Shop"] --> B3["FINAL BOSS\nOmnigon Core\n~90s"]
    B3 --> END["Recap & Build Card\n+ Optional Endless"]
```

### Exact Run-Time Budget

| Act | Stages | Combat Time | Boss Time | Shop Time (~18s avg) | Act Subtotal |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Act 1** | `1-1`, `1-2`, `1-3` + Boss 1 | `45 + 50 + 55 = 2m 30s` | `~1m 00s` | `~50s` | **~4m 20s** |
| **Act 2** | `2-1`, `2-2`, `2-3` + Boss 2 | `50 + 55 + 60 = 2m 45s` | `~1m 15s` | `~55s` | **~4m 55s** |
| **Act 3** | `3-1`, `3-2`, `3-3` + Boss 3 | `55 + 60 + 65 = 3m 00s` | `~1m 30s` | `~55s` | **~5m 25s** |
| **Total** | **9 Waves · 9 Shops · 3 Bosses** | **8m 15s** | **~3m 45s** | **~2m 40s** | **~14m 40s max** *(typical 11–13m)* |

> **Speed-Clear Bonus:** Waves end early if you obliterate the Architect's entire wave spawn pool before the timer expires, awarding an instant **Clear-Speed Scrap Bonus** and pushing skilled broken builds down toward crisp **9–11 minute** runs.

### Wave Star Ratings (Midway of Madness DNA)
Every combat wave evaluates performance on a **1★ / 2★ / 3★** scale:
* **1★ (Survived):** Clear the wave or outlast the timer. Base Scrap payout + `+1 Cog`.
* **2★ (Dominated):** Reach ≥ 75% Kill Quota OR take ≤ 1 Hull hit. `+25% Scrap` + `+2 Cogs`.
* **3★ (Obliterated):** Reach 100% Kill Quota AND take **0 Hull damage** (Shield hits allowed!). `+50% Scrap` + `+3 Cogs` + guaranteed **Bonus Augment Roll** in the next shop.

---

## 3. Core Combat Loop (Geometry Wars DNA)

### The Arena & Ship Feel
* **Bounded Elastic Arena:** Rectangular vector arena (`1400 × 900` logical units, responsive camera zoom with smooth lead toward aim vector on mobile and desktop). Walls visibly flex and flash neon when projectiles ricochet off them.
* **High-Acceleration Drift:** Snappy twin-stick steering with minimal inertia, tight hitbox (smaller than visual hull—bullet-hell fairness), and a **visible glowing core** so the player always knows their exact hurtbox.
* **Dash (`Space` / Right-Click / Mobile Button):**
  * Short burst of velocity with **180ms invulnerability**, **1.4s cooldown**, leaves a glowing afterimage, warps the grid, and fires any **`ON DASH`** weapon/augment payloads.
* **Overdrive Pulse (`Q` / `Shift` / Mobile Button):**
  * Starts with **1 charge** per Act (recharged by collecting **100 Geoms** or killing Elites).
  * Triggers a radial shockwave that clears enemy bullets, deals heavy AoE damage, and gives 0.6s of invulnerability—a skill-expressive panic valve and greed enabler.

### Survivability Model: Hull + Kinetic Shield
Short roguelite runs feel terrible if one lucky off-screen bullet ends a 12-minute run, yet feel flat if mistakes don't matter.
* **Kinetic Shield (1 Pip):** Absorbs 1 full hit, shatters with dramatic glass audio + radial knockback pulse + **0.8s i-frames**, and **regenerates automatically after 12s without taking damage** (or between every wave). Taking a Shield hit does **not** void your 3★ No-Hull-Damage bonus!
* **Hull Integrity (3 Hearts):** Permanent across waves until repaired in the Shop (or via Vampire/Repair augments). Dropping to 0 Hull triggers a brief slow-motion ship shatter and transitions to the Run Recap.

### Geoms, Multipliers & Greed Tension
* Every destroyed enemy bursts into glowing **Geoms** (tiny green-gold geometric shards).
* Geoms stay on the field for **7 seconds** before fading (or getting eaten by *Leech Mites*!). Moving close magnetizes them cleanly into your ship.
* Collecting Geoms ramps your **Wave Multiplier (`×1.0` → `×10.0`)** in real time:
  * Higher multiplier directly increases **Scrap conversion** at wave end AND increases **Overdrive charge rate**.
  * Taking a Hull hit cuts your current Wave Multiplier in half—creating classic *Geometry Wars* risk/reward tension where diving into a freshly cleared pack for Geoms fuels your next Shop!

---

## 4. Modular Weapon Engineering — The 6-Slot Firing Bus

This is the core obsession loop of **SHOOT BIG GUNS**. Between every wave, you open your **Gunsmith Workbench** and engineer a **6-slot horizontal chassis**:

```
  [ SLOT 1 ] ──► [ SLOT 2 ] ──► [ SLOT 3 ] ──► [ SLOT 4 ] ──► [ SLOT 5 ] ──► [ SLOT 6 ]
    (Sockets)      (Sockets)      (Sockets)      (Sockets)      (Sockets)      (Sockets)
```

Each slot holds **either a Weapon Barrel OR a Chassis Modifier**. Players can freely **drag-and-drop to reorder** slots in the Shop at zero cost.

### Why Ordering Matters (3 Clear Rules Players Grasp Instantly)

#### Rule 1: Left-to-Right Pipeline Flow (`Modifier → Weapon`)
Modifiers transform the firing packet flowing into the Weapon(s) to their **right**, using crisp directional icons printed directly on every card:
* **`→` Next Slot:** Modifies only the immediately adjacent slot to its right (highest raw power).
* **`⇉` Downstream Bus:** Modifies *every* Weapon to its right (weaker per-weapon, insane with multi-barrel builds).
* **`←→` Adjacent Aura:** Buffs both immediate neighbors (Slots `i-1` and `i+1`).
* **`↺` Feedback Loop (Slot 6 Specialty):** Feeds a percentage of Slot 6's output back into Slot 1!

#### Rule 2: Additive Before Multiplicative Math
Because the Firing Bus evaluates **strictly left-to-right**, math order creates massive, rewarding optimization puzzles (just like *Balatro* Jokers):

> **Worked Example — Reordering Pays 50%+ More DPS Instantly:**
> Suppose you own **Twin Feed (`+2 Projectiles →`)**, **Splitter Prism (`×2 Projectiles →`)**, and a **Rail Lance (`1 Projectile, 60 DMG`)**:
> * **Suboptimal Order:** `[Splitter Prism ×2]` → `[Twin Feed +2]` → `[Rail Lance]` = `(1 × 2) + 2` = **4 Rail Beams** (240 DMG).
> * **Optimal Order:** `[Twin Feed +2]` → `[Splitter Prism ×2]` → `[Rail Lance]` = `(1 + 2) × 2` = **6 Rail Beams** (360 DMG — **+50% free DPS** purely from smart ordering!).

#### Rule 3: Trigger Chaining (`Weapon A → Trigger Relay → Weapon B`)
Normally, all equipped Weapons fire along your ship's main firing cycle (staggered or simultaneous based on fire-rate cadence). However, placing a **Trigger Relay Modifier** between two Weapons converts **Weapon B** from a normal turret into a **payload spawned by Weapon A**:
* `[Prism Beam]` → `[Crit Relay ⚡]` → `[Singularity Mortar]`
  * *Result:* Your continuous laser doesn't just cut enemies—every critical tick **spawns a mini black hole directly on top of the enemy being burned!**
* `[Flak Scatter]` → `[Kill Relay ☠]` → `[Sawblade Disc]`
  * *Result:* Every enemy killed by shotgun pellets **explodes into bouncing sawblades** that slice the rest of the screen!
* `[Autocannon]` → `[Bounce Relay ↩]` → `[Arc Coil]`
  * *Result:* Every time a bullet ricochets off an arena wall, it **zaps nearby enemies with chain lightning!**

*Anti-Infinite-Loop Guardrail:* Triggered payloads carry a `chainDepth` counter (default cap `depth ≤ 2`, expandable to `3` with a Legendary Augment) and inherit a crisp `0.65×` recursion scaler so chain reactions feel apocalyptic without crashing the browser.

---

### Starter Catalog: Weapons (8 Distinct Archetypes)

| Weapon | Core Fantasy | Base Profile | Signature Behavior |
| :--- | :--- | :--- | :--- |
| **1. Pulse Vulcan** *(Starter)* | Reliable neon gatling | Fast ROF · Low DMG · 1 Proj | Scales smoothly with on-hit procs & fire-rate stacks. |
| **2. Flak Scatter** | Heavy geometric shotgun | Slow ROF · 6 Pellets · Cone | Huge knockback + close-range burst; absurd with Pierce or Homing. |
| **3. Rail Lance** | Screen-splitting sniper beam | Slow ROF · High DMG · Infinite Pierce | Draws a searing neon line across the whole arena with violent screen-shake & grid-tear. |
| **4. Arc Coil** | Tesla chain lightning | Med ROF · Auto-Chains 3 targets | Bypasses directional shields; shreds clustered swarms. |
| **5. Sawblade Disc** | Spinning kinetic boomerang | Med ROF · Wall Ricochet (3×) | Gains size and damage as it bounces; slices through formations. |
| **6. Singularity Mortar** | Gravity-well grenade launcher | Very Slow ROF · AoE Vortex | Pulls enemies inward for 1.5s, then detonates—ultimate combo primer. |
| **7. Prism Beam** | Continuous laser cutter | Beam Tick (10/s) · Ramp DMG | Continuous damage heats up targets; effortless trigger engine for On-Crit Relays. |
| **8. Swarm Pod** | Micro-missile salvo | Med ROF · 4 Homing Missiles | Curves gracefully around obstacles; hunts evasive *Weaver* enemies. |

### Starter Catalog: Chassis Modifiers (10 Core Modules)

| Modifier | Direction | Effect | Build Role |
| :--- | :---: | :--- | :--- |
| **Twin Feed** | `→` | `+2 Projectiles`, `-15% Damage` | Additive projectile base (put *left* of multipliers!). |
| **Splitter Prism** | `→` | `×2 Projectiles`, `+25° Spread` | Multiplicative projectile scaling. |
| **Overclock Capacitor** | `→` | `+55% Fire Rate`, `+15% Recoil` | Hyper-speed bullet hose & proc engine. |
| **Heavy Bore** | `→` | `×1.75 Damage`, `+40% Projectile Size`, `-25% Fire Rate` | Turns tiny pellets into giant screen-shaking cannonballs. |
| **Echo Chamber** | `→` | Repeats the next Weapon's shot after `0.18s` at `70% DMG` | Double-casts high-impact weapons & relays. |
| **Crit Relay** | `⚡` | Next Weapon fires *at target* on Critical Hits (`0.25s` ICD) | Turns fast/beam weapons into remote payload spawners. |
| **Kill Relay** | `⚡` | Next Weapon fires *from corpse* on Kill (`0.15s` ICD) | Chain-reaction swarm clear explosions. |
| **Phase Converter** | `⇉` | All downstream Weapons gain `+2 Pierce` & ignore 50% Shields | Anti-shield / anti-line formation tech. |
| **Resonance Bridge** | `←→` | Adjacent slots share `+25%` of each other's Augment bonuses | Classic *Midway of Madness* adjacent-slot synergy! |
| **Cyclotron Conduit** | `↺` | *(Best in Slot 6)* Mirrors `50%` of Modifiers in Slots 4–5 back into Slot 1 | Unlocks wild late-game loop builds. |

---

### Augment Sockets & Socket Tools (Midway of Madness DNA)

Every Weapon and Modifier rolls with **1–3 Augment Sockets** based on rarity (`Common: 1`, `Uncommon: 2`, `Rare/Mythic: 3`). Augments drop from Bosses, 3★ Wave bonuses, and the Shop.

#### Rarity Tiers
* **Common (Emerald Green):** Clean foundational behavior shifts.
* **Uncommon (Cobalt Blue):** Stronger scaling & conditional triggers.
* **Rare (Amethyst Purple):** Build-defining physics mutations.
* **Legendary (Gilded Gold):** Rule-breaking transformations.
* **Corrupted (Fiery Crimson-Amber — Ascension Tier 2+):** Extreme upside paired with a mechanical curse (e.g., *"+110% Fire Rate, but shooting pushes your ship violently backward"* or *"×2.0 Damage, but shots orbit a shrinking ring around you"*).

#### Behavior-Changing Augment Examples (16 Launch Signatures)
1. **Ricochet Ramp:** Projectiles bounce off arena walls `+2/3/5` times, gaining **`+35%` damage per bounce**.
2. **Bifurcation Core:** At 50% travel distance, each projectile splits into 2 angled sub-projectiles (`60%` DMG).
3. **Orbital Tether:** Projectiles orbit your ship for `1.2s` before flinging outward toward your cursor—turns Flak Scatter into a spinning buzzsaw shield!
4. **Singularity Tip:** Critical hits create a 0.6s micro-vortex pulling nearby enemies together.
5. **Thruster Recoil *(Corrupted)*:** `+90% Fire Rate` & `+30% DMG`, massive backward recoil impulse—lets you fly across the arena strictly via gun recoil!
6. **Kinetic Charge:** Moving fast builds up to `+80%` Damage & Projectile Speed; standing still drops it to `0%`.
7. **Siphon Matrix:** Every 25th hit restores `+1` Kinetic Shield pip (or charges Overdrive by `+8%`).
8. **Executioner Lens:** `+100%` Damage to enemies below `30%` HP; overkill damage splashes in a neon shockwave.
9. **Homing Gyro:** Projectiles curve strongly toward nearby enemies (`-15%` projectile speed).
10. **Cluster Payload:** On expiry or impact, projectiles burst into 3 micro-shrapnel darts.
11. **Magnetic Harvest:** Kills with this weapon instantly pull all Geoms within `220px` straight to your ship.
12. **Adjacent Overcharge:** Grants `+25%` Fire Rate for *every filled Augment Socket* in adjacent Chassis Slots.
13. **Dash Capacitor:** Dashing instantly fires a free `150%`-damage volley from this slot.
14. **Volatile Meltdown *(Corrupted)*:** `×1.8` Damage & `+60%` Blast Radius, but sustained firing builds Heat—overheating locks this slot for `1.5s` and vents a fire ring around you.
15. **Phantom Rounds:** Projectiles wrap around the arena edge (Pacman-style) once instead of disappearing!
16. **Greedy Barrel:** Kills with this weapon have a `15%` chance to drop double Geoms (`+10%` enemy speed while equipped).

#### 4 Socket Tools (Bought in Shop / Boss Drafts)
Directly inspired by *Midway of Madness*:
* **🔧 Extractor (`$15`):** Pulls all Augments out of an item into your Augment Tray so you can sell an early weapon without losing your Rare/Legendary sockets.
* **⬆️ Upgrader (`$25`):** Promotes one socketed Augment up one rarity tier (e.g., Rare → Legendary).
* **🧬 Duplicator (`$35`):** Clones a socketed Augment into any open socket on your Chassis.
* **✨ Purifier (`$20`):** Strips the curse/downside off a **Corrupted Augment** while keeping its insane upside!

---

### Mythic Weapon Synthesis (Midway Antiques DNA)
To keep 6 slots exciting into Act 3, owning specific Weapon/Modifier pairs lets you **FORGE** them in the Shop (for a small Forge Fee) into a single **Mythic Super-Weapon**—freeing an entire Chassis Slot while keeping all socketed Augments (up to 4 sockets!):

| Recipe (2 Slots → 1 Mythic Slot) | Mythic Result | Signature Power |
| :--- | :--- | :--- |
| `Rail Lance` + `Arc Coil` | **⚡ THUNDERBOLT SIEGE** | Piercing railbeam that chains lightning off every enemy it skewers. |
| `Flak Scatter` + `Sawblade Disc` | **🌀 SHREDDER CYCLONE** | Fires a fan of 5 giant wall-bouncing sawblades that rip through packs. |
| `Singularity Mortar` + `Prism Beam` | **🕳️ EVENT HORIZON RAY** | Sweeping laser beam that drags enemies toward its focal point before imploding them. |
| `Swarm Pod` + `Splitter Prism` | **🚀 MACROSS BARRAGE** | Launches curving micro-missiles that split mid-flight into geometric firework swarms. |
| `Pulse Vulcan` + `Overclock Capacitor` | **🔥 HYPER-MINIGUN** | Spooling neon rotary cannon whose fire rate scales infinitely during continuous firing. |

---

### Live Firing Range Inside the Shop (Zero-Guesswork Engineering)
One of the biggest friction points in build-crafting roguelikes is wondering *"Wait, did moving Slot 3 before Slot 2 actually make my gun better?"*
* **The Solution:** The top 30% of the Shop screen is a **live, interactive Neon Test Range** containing a regenerating **Target Dummy + Swarm Dummies**.
* The moment you drag a slot or snap an Augment into a socket, your ship in the preview **immediately fires your live Big Gun** at the dummies, displaying:
  * **Live Single-Target DPS** (with delta arrow: `1,420 DPS ▲ +38%`)
  * **Live Swarm DPS (5-target)**
  * **Shots/sec & Projectiles/sec**
  * Visual neon beams/sparks so you *feel* your newly engineered monstrosity before clicking **`DEPLOY`**.

---

## 5. Emergent Enemy System & The Adaptive Architect

### Emergent Enemy Ecology (12 Neon Geometric Archetypes)
Every enemy is designed around **one instant-read shape**, **one simple rule**, and **at least one emergent interaction with other enemies or your bullets**:

| Archetype | Silhouette & Color | Solo Behavior | Emergent Synergy / Interaction |
| :--- | :--- | :--- | :--- |
| **1. Drifter** | Hollow Cyan Diamond | Wanders calmly; splits space. | Low threat alone, but acts as *Conduit* anchor or *Aegis* meatshield. |
| **2. Chaser** | Sharp Magenta Chevron | Directly pursues the player at steady speed. | Packs tightly—primes huge chain kills, or gets slingshotted by *Gravity Wells*. |
| **3. Weaver** | Neon Lime Square | Actively sidesteps your aim vector & incoming bullets! | Counters slow linear aim; pushes players toward wide spread, homing, or area denial. |
| **4. Splitter** | Amber Octagon | Slow tank; fractures into 3 fast mini-triangles on death. | Punishes careless point-blank kills; rewards knockback & piercing sweeps. |
| **5. Aegis Hex** | Cobalt Hexagon | Projects a 120° directional shield toward the player. | **Aura:** Extends partial shield cover to *allies directly behind it*! Flank, bounce, or Arc-chain around it. |
| **6. Gravity Well** | Violet Swirling Vortex | Stationary/slow drifter with gravitational pull. | **Physics Interaction:** Bends **your bullets** into curved orbits AND accelerates nearby *Chasers* into high-speed slingshots! Destroy it to trigger an inward implosion that damages nearby enemies! |
| **7. Conduit Pylon** | Twin Yellow Triangles | Spawns in pairs; drifts apart across the arena. | **Tether:** Forms a lethal laser tripwire between any two Pylons within `360px`, slicing the arena into tactical lanes. |
| **8. Leech Mite** | Small Crimson Swarmer | Ignores player at first—hunts your **dropped Geoms**! | **Evolution:** Eating 4 Geoms mutates it into an armored **Hyper-Elite**! Forces aggressive Geom collection! |
| **9. Sniper Needle** | Elongated White-Red Lance | Stops, draws a crisp 1.1s laser sightline, fires a fast railbolt. | Creates sharp dodging beats inside chaotic swarms; telegraph makes every hit feel fair. |
| **10. Kamikaze Spinner** | Spiked Orange Pinwheel | Charges up, then dashes in a straight line across the arena. | Leaves a fiery trail; can collide with and detonate *Gravity Wells*. |
| **11. Siege Cube** | Heavy Layered Red Square | High-HP slow juggernaut firing radial bullet rings. | Tests single-target DPS; shields *Weavers* and *Snipers* behind its bulk. |
| **12. Phase Phantom** | Flickering Cyan-Violet Kite | Teleports short distances every 3s, leaving a brief decoy. | Disrupts stationary beam camping; rewards Dash repositioning & Swarm Pods. |

#### Example Emergent Arena Moments (Zero Scripted Cutscenes Needed)
* **The Slingshot Swarm:** A *Gravity Well* spawns mid-arena while *Chasers* rush you—your own *Rail Lance* bends around the vortex while enemies whip past it at 2× speed. Pop the Gravity Well first and its implosion wipes the entire chasing pack in one glorious chain reaction!
* **The Geom Heist:** You wipe 30 *Drifters* in the corner—a massive pile of sparkling Geoms drops, and suddenly 5 *Leech Mites* sprint straight for your loot. Do you Dash in to scoop a `×8` multiplier before they evolve into Elites?
* **The Phalanx Wall:** Two *Aegis Hexes* shield a *Sniper Needle* while *Conduit Pylons* fence off your escape route—until your wall-bouncing *Sawblade Disc* ricochets behind their shields and shreds the entire formation from behind!

---

### The Adaptive Architect (Dynamic Director AI)

Instead of static, memorized wave scripts—or cheap rubber-banding that punishes you for getting strong—the **Adaptive Architect** runs a transparent, fair **Observe → Forecast → Pressure → Release** loop.

#### 1. Live Build Telemetry Vector
During each wave, the engine passively records a 6-axis fingerprint of your Big Gun:
* `singleTargetDps` — Peak damage dealt to high-HP targets / Bosses.
* `aoeDensity` — Enemies hit per second across space.
* `pierceAndChain` — Fraction of damage bypassing front-line bodies/shields.
* `trackingFactor` — Share of damage from homing/wide-spread/auto-targeting vs. narrow manual aim.
* `playerMobility` — Average distance moved & Dash frequency.
* `survivalMargin` — Hull hits taken & Shield break frequency.

#### 2. Pacing Curve Within Every Wave (Tension & Release)
Each 45–65s wave follows a deliberate **3-Beat Arcade Heartbeat**:
1. **Opening Ramp (`0–30%`):** Fast, readable swarm spawn—lets your newly upgraded Big Gun *immediately flex* in the first 5 seconds for instant dopamine.
2. **Architect Twist (`30–75%`):** Injects a **Tactical Counter-Squad** (up to **35% of wave budget**) targeting one axis of your build telemetry (e.g., *High Single-Target Beam* → injects *Splitter Swarms + Leech Mites*; *High Spray AoE* → injects *Siege Cube + Sniper Needles*; *Low Mobility Camper* → injects *Conduit Pylons + Kamikaze Spinners*).
3. **Climax Swell (`75–100%`):** A thrilling high-density finale wave ("OVERLOAD!") where multipliers soar, music swells, and clearing the final cluster triggers a massive slow-mo burst!

#### 3. Strict Fairness Guardrails (Why It Feels Fun, Never Cheap)
* **No Hard Immunities:** The Architect NEVER spawns enemies immune to your damage type. A counter-squad creates *friction and skill expression*, never a brick wall.
* **Bounded Adaptation Budget:** At most **35%** of any wave's Threat Budget is spent on Adaptive Counter-Squads; the remaining **65%** is pure fun geometric swarm fodder so your Big Gun always feels devastating.
* **Mercy Breather:** If you lost ≥ 1 Hull Heart on the previous wave, the Architect dials back Counter-Squad pressure by 40% on the next wave so runs stay tense and recoverable.
* **Shop Forecast (Counter-Engineering!):** Inside the Shop before every wave, the Architect broadcasts a crisp **1-line Tactical Forecast**:
  > `ARCHITECT SCAN: HIGH LINEAR DPS DETECTED`
  > `NEXT WAVE (2-2): SHIELDED PHALANX + WEAVER FLANKERS`
  Now you have a **meaningful shop decision**: grab *Phase Converter*, swap *Swarm Pod* into your Crit Relay, or buy a *Ricochet Ramp* augment to humiliate the Architect's plan!

---

### The 3 Act Bosses

| Act | Boss | Visual Design | Phases & Core Mechanic |
| :---: | :--- | :--- | :--- |
| **Act 1** | **THE PRISM WARDEN** | Giant nested golden-cyan hexagon with 6 destructible facet plates. | **Phase 1:** Slowly rotates armored facets while firing geometric petal spreads. Breaking a facet exposes its core for `2×` Crit damage and drops a shower of Geoms.<br>**Phase 2 (<50% HP):** Fires 3 sweeping laser walls forcing rhythmic Dashes while spawning *Drifters* to fuel your Overdrive. |
| **Act 2** | **THE GRAVITON LOOM** | Twin orbiting magenta-violet singularities linked by an energy beam. | **Phase 1:** Orbits the arena warping the spring-mesh grid and curving your bullets; launches *Conduit Pylons* to divide the floor.<br>**Phase 2 (<50% HP):** One singularity collapses into a high-speed rammer while the other pulls waves of *Splitters* inward—destroy the tether core to stun both! |
| **Act 3** | **OMNIGON (THE ARCHITECT'S CORE)** | Shifting 12-sided iridescent polyhedron that mirrors your loadout energy. | **Phase 1 (Mirror Scan):** Reads your top 2 weapon tags and spawns thematic geometric constructs (shield walls, prism mirrors, or swarm hives).<br>**Phase 2 (Overclock):** Arena walls pulse inward briefly while the Core cycles bullet-heaven spiral patterns with clear neon safe lanes.<br>**Phase 3 (Final Meltdown — <25% HP):** Core fractures into 3 orbiting shards racing to fuse—pure DPS & Dash climax ending in a 1.2-second blinding neon supernova! |

---

## 6. Economy, Shop Loop & Balancing Math

### Currencies
1. **Scrap (`$`, In-Run Only):** Earned from Wave clears, 1★–3★ bonuses, Geom Multiplier conversion, Speed Clears, and selling unwanted items (`60%` refund).
2. **Cogs (`⚙`, Permanent Account Currency):** Earned from Wave Stars (`1–3 Cogs`), Boss Kills (`+10 / +15 / +25 Cogs`), and First-Time Ascension Clears (`+50 Cogs`). Spent in **The Foundry** (reassignable meta-tree) and unlocking starting **Ship Chassis**.

### Shop Layout & Economy Rules
Between every wave (`1-1` through `3-3`), the Shop offers:
* **4 Chassis Cards** (Weapons & Modifiers, rarity odds scale by Act)
* **2 Augment Chips** (socketable into any owned item)
* **1 Utility / Socket Tool** (Hull Repair `$15`, Extractor, Upgrader, Duplicator, or Purifier)
* **Lock Toggle (`🔒`):** Click any shop slot to freeze it for the next shop (free!).
* **Reroll (`↻`):** Starts at `$5` per shop visit, increases by `+$3` per reroll (`$5 → $8 → $11`), resets every visit.
* **Interest (`+10%`):** Holding Scrap into a wave pays `+$1` per `$10` held (capped at `+$20` per wave), rewarding disciplined saving without forcing boring hoarding.
* **Guaranteed Anti-Brick Floor:** Shop `1-1` always guarantees at least **1 Weapon**, **1 Modifier**, and **1 Augment** affordable with your starting clear Scrap.

### Baseline Scaling Curves (Starting Balance Sheet)

| Stage | Wave Scrap (2★) | Expected Player DPS | Standard Enemy HP | Elite / Boss HP |
| :--- | :---: | :---: | :---: | :---: |
| **1-1** | `$22` | `60 – 90` | `25 – 45` | `180` |
| **1-2** | `$26` | `110 – 170` | `40 – 75` | `300` |
| **1-3** | `$30` | `190 – 300` | `60 – 110` | `450` |
| **Act 1 Boss** | `$45` + Draft | `260 – 420` | — | **`6,500`** (~20–30s pure DPS) |
| **2-1** | `$35` | `420 – 680` | `110 – 190` | `850` |
| **2-2** | `$40` | `650 – 1,050` | `155 – 260` | `1,250` |
| **2-3** | `$45` | `950 – 1,600` | `210 – 350` | `1,750` |
| **Act 2 Boss** | `$65` + Draft | `1,300 – 2,200` | — | **`28,000`** |
| **3-1** | `$52` | `2,000 – 3,500` | `320 – 540` | `2,800` |
| **3-2** | `$58` | `3,200 – 5,800` | `450 – 760` | `4,200` |
| **3-3** | `$65` | `4,800 – 9,000+` | `620 – 1,050` | `6,000` |
| **Final Boss** | Victory! | `6,500 – 15,000+` | — | **`140,000`** |

*Balancing Philosophy:* We want **exponential player builds** (Act 3 DPS is ~100× Act 1 DPS!) because watching your Big Gun evolve from a polite pea-shooter in `1-1` into a screen-filling geometric symphony in `3-3` IS the roguelike drug. Every balance constant will live in a pure, DOM-free `rules.js` module so we can run automated headless Monte Carlo balance simulations via `node tools/simulate.mjs`.

---

## 7. Meta-Progression, Chassis & Daily Runs

### 4 Playable Gunship Chassis (Starting Loadout Diversity)
1. **VANGUARD MK.I *(Free Starter)*:** Starts with `[Pulse Vulcan]` + `[Twin Feed]` · Balanced speed, 3 Hull, 1 Shield.
2. **KINETIC RECOILER *(60 Cogs)*:** Starts with `[Flak Scatter]` + `Thruster Recoil` Augment · Faster Dash cooldown, turns gun recoil into drift speed.
3. **CONDUIT WEAVER *(60 Cogs)*:** Starts with `[Prism Beam]` + `[Crit Relay]` + `[Arc Coil]` · Immediate trigger-chain fantasy from Wave 1-1!
4. **SCRAP MOGUL *(80 Cogs)*:** Starts with `[Sawblade Disc]` + `Greedy Barrel` Augment · +1 Shop Slot, higher Interest cap (`+$30`), 2 Hull.

### The Foundry (Reassignable Meta-Upgrade Tree)
Inspired by *Midway of Madness*'s **Strange Exchange**: Cogs purchase permanent **Foundry Points** (freely resettable before any run!) spread across **5 compact paths (5 tiers each = 25 nodes)**:
* **Ordnance:** Starting weapon rarity chance & +5–15% base Crit.
* **Sockets:** Chance for shop items to spawn with an extra Augment Socket or pre-socketed Augment.
* **Economy:** Starting Scrap, free first Reroll per Act, +1 Shop Lock slot.
* **Survival:** Faster Kinetic Shield recharge (`12s → 8s`), wider Geom magnet radius, +1 starting Overdrive.
* **Architect Intel:** Reveals exact Elite spawns in Shop Forecast & `+10%` Boss damage.

### Ascension Tiers (Replayability Ladder)
Clearing Act 3 unlocks the next tier:
* **Tier 1 — CADET:** Standard experience; full Hull heal after Bosses.
* **Tier 2 — OVERCLOCKED:** **Unlocks Corrupted Augments!** Bosses heal only 1 Hull.
* **Tier 3 — ARCHITECT'S GAMBIT:** Architect counter-budget rises from `35% → 45%`; Elites spawn starting in `1-2`.
* **Tier 4 — SINGULARITY:** Bosses unlock empowered Phase 2/3 patterns; +15% Enemy HP/Speed.
* **Tier 5 — INSANITY (Endless Scaling):** Unlimited escalating tiers for leaderboard chasers!

### Daily Seeded Run (`daily-YYYY-MM-DD`)
* Everyone gets the **exact same Chassis, Shop rolls, Augment drops, and Architect waves** for the day.
* Ends in a **Shareable Build Card** (zero spoilers, instant group-chat bragging rights):
  ```
  SHOOT BIG GUNS · Daily #14 🏆
  Clear: 11m 42s · Tier 2 · Peak DPS: 14,820
  Act 1 ★★★  Act 2 ★★☆  Act 3 ★★★
  Bus: [Twin]→[Prism]→[Rail⚡]→[Crit]→[Mortar]→[Loop]
  ```

---

## 8. The "Juiciness" Engineering Spec

Juiciness is not an afterthought—it is half the reason *Geometry Wars* feels hypnotic 20 years later. Every bullet fired in **SHOOT BIG GUNS** must hit all five sensory channels:

1. **Reactive Spring-Mesh Arena Grid:**
   * A `36 × 24` point-mass spring mesh rendered beneath the action.
   * Shots gently ripple the grid behind the barrel; explosions punch circular craters; *Gravity Wells* pinch inward; Boss roars send concentric neon shockwaves across the whole floor.
2. **Physical "Big Gun" Ship Evolution:**
   * As you populate Slots 1–6, procedural vector attachments snap onto your ship hull in real time (twin barrels, glowing prism wings, spinning sawblade rings, crackling Tesla arcs). By Wave `3-3`, your tiny starter fighter looks like an absurd flying orbital cannon!
3. **Micro-Hitstop & Directional Camera Trauma:**
   * **Hitstop:** `16ms` crisp pause on Elite kills, `40ms` on Boss phase breaks—inputs stay buffered during hitstop so controls never feel dropped.
   * **Trauma Shake:** Quadratic camera shake (`trauma²`) biased opposite your firing direction, plus subtle chromatic aberration flash on mega-crits & Overdrive pulses.
4. **Procedural WebAudio Synth Engine (Zero Asset Bloat):**
   * Pentatonic-scale harmonic chimes when collecting Geoms & chaining kills (pitch ascends cleanly with your multiplier!).
   * Layered oscillators + filtered noise for distinct weapon acoustics: punchy sub-bass Railgun *THOOM*, crisp Flak crunch, crackling Arc zap, humming Prism laser, and a reactive synth pulse that intensifies during Climax Swells.
5. **Visual Clarity & 60 FPS Performance Budget:**
   * **Strict Color/Shape Contrast:** Player fire uses luminous **White-Gold / Electric Cyan / Hot Amber**; enemy projectiles use razor-sharp **Crimson / Neon Magenta** with dark inner cores so hazards pop instantly even in bullet chaos.
   * **Dynamic Bullet Culling & Additive Batching:** Object pools for bullets, particles, and Geoms (zero per-frame GC spikes). When active projectiles exceed `250`, cosmetic sub-particles automatically scale down and overlapping bullets merge opacity so even a `500 shots/sec` broken build stays silky smooth at 60 FPS on mobile!

---

## 9. Web-First Technical Architecture

Built to ship directly on **GitHub Pages** with **zero build step, zero bundler, zero external dependencies** (pure HTML5 Canvas 2D, WebAudio API, ES modules or classic scripts, Node 22 `node --test`):

```text
ShootBigGuns/
  index.html            Entry shell (Title, Arena Canvas, Shop Workbench overlay, Recap)
  styles.css            Sleek dark-neon UI (Outfit + JetBrains Mono, mobile-first HUD)
  src/
    prng.js             Deterministic Mulberry32 / FNV-1a seeded PRNG (Daily & Free runs)
    catalog.js          Data definitions: Weapons, Modifiers, Augments, Recipes, Enemies, Bosses
    gun-engine.js       Pure Left-to-Right 6-slot Firing Bus compiler & DPS simulator (no DOM)
    architect.js        Pure Adaptive Architect telemetry analyzer & wave generator (no DOM)
    sim.js              Fixed-timestep (60Hz) headless combat simulation & collision engine
    grid-fx.js          Spring-mesh reactive background grid & particle/trail renderer
    renderer.js         Canvas 2D vector-neon renderer, procedural ship guns & screen trauma
    audio.js            Procedural WebAudio synthesizer (weapons, pentatonic Geoms, bass pulse)
    shop-ui.js          Drag-and-drop 6-slot Workbench, Socket Tools & Live Firing Range
    main.js             State machine, input (keyboard/mouse/touch/gamepad), save/load
  tests/                node --test (gun-engine math, trigger recursion caps, Architect bounds, economy)
  tools/simulate.mjs    Headless balance bot & build DPS verification
```

### Architectural Invariants
* **Deterministic Seeded Runs:** Every shop roll, augment drop, and wave composition pulls from `makeRng(seed, scope, ...)` — never `Math.random()` for game state.
* **Headless Core:** `gun-engine.js`, `architect.js`, and `catalog.js` have zero DOM imports so they can be unit-tested and balance-simulated in milliseconds via `node --test`.
* **Settle Before Show:** Wave rewards, shop buys, and Boss clears persist to `localStorage` immediately so reloads never duplicate currency or lose a run.

---

## 10. MVP Implementation Roadmap (4 Focused Milestones)

| Milestone | Scope | Playable Exit Gate |
| :--- | :--- | :--- |
| **M1 — Feel-First Prototype** | Canvas arena, spring-mesh grid, WASD/Mouse + Mobile One-Thumb controls, `Pulse Vulcan` + `Flak Scatter` + `Rail Lance`, 4 core enemies (*Drifter, Chaser, Weaver, Splitter*), Geoms, procedural WebAudio, hitstop & camera trauma. | *Shooting enemies for 60 seconds already feels ridiculously good with zero UI fluff.* |
| **M2 — The 6-Slot Gunsmith Workbench** | Full Left-to-Right `gun-engine.js`, all 8 Weapons + 10 Modifiers + 16 Augments + 4 Socket Tools, drag-and-drop ordering, **Live Test Range inside Shop**, and `node --test` math verification. | *Reordering slots visibly transforms your live DPS & firing pattern in the Shop.* |
| **M3 — Emergent Ecology, Architect & 3 Bosses** | Remaining 8 emergent enemies (*Aegis Hex, Gravity Well, Conduit Pylon, Leech Mite…*), Adaptive Architect + Shop Forecasts, full `1-1` → `3-3` loop, and all 3 Act Bosses (*Prism Warden, Graviton Loom, Omnigon*). | *Complete <15-minute playable run from Wave 1-1 through Final Boss victory.* |
| **M4 — Meta, Daily Runs & Mobile Polish** | Mythic Forging recipes, 4 Ship Chassis, The Foundry meta-tree, Ascension Tiers 1–5 (with Corrupted Augments), Daily Seeded Run + Shareable Build Card, and portrait/landscape mobile QA. | *Public v1.0 launch on GitHub Pages.* |

---

## 11. Open Design Decisions for Review

Before we start coding **Milestone 1**, here are the 4 key dials worth confirming:
1. **Mobile Orientation:** Should mobile play primarily target **Portrait** (one-handed thumb play on the toilet, tall vertical arena with Shop Workbench stacked cleanly) or **Landscape** (classic wide *Geometry Wars* aspect ratio)? *(Recommendation: **Portrait-first on phones** with automatic responsive arena framing so it truly nails the one-handed "poop run", and widescreen on desktop!)*
2. **Firing Mode:** Auto-fire by default (like *Brotato* / *Vampire Survivors* with manual aim override) vs. Hold-to-Fire (classic *Geometry Wars*)? *(Recommendation: **Auto-fire ON by default on mobile**, **Hold-to-Fire + Auto-fire toggle** on desktop!)*
3. **Slot Count Unlocking:** Start Wave `1-1` with all **6 Chassis Slots unlocked** (empty slots waiting to be filled) vs. starting with 3 slots and unlocking Slots 4–6 via Act Bosses? *(Recommendation: **All 6 slots open from Wave 1-1** so players can start experimenting with Modifiers + Trigger Chains immediately in Shop `1-1`!)*
4. **Art Direction:** Pure luminous **Geometry Wars Vector Neon** (crisp glowing geometric lines, blooms, dark obsidian grid) vs. **Tactile Neo-Arcade** (filled geometric hulls with subtle metallic bevels + neon outlines)? *(Recommendation: **Pure Vector Neon** with crisp dark-core silhouettes—maximum 60fps clarity, iconic feel, and zero visual mud when firing 100+ projectiles!)*

---

## 15. v0.2 Punch-Up Systems (Shipped in v1.0)

The following high-dopamine upgrades were integrated into the playable v1.0 release:

1. **Duplicate Tier Merging (`★ → ★★ → ★★★`):** Buying a duplicate Weapon or Modifier merges it in-place (1.0× → 1.6× → 2.5× output, +1 Augment Socket per merge) with a gold `MERGE → T2/T3` badge in the Shop.
2. **Chassis Positional Identity (Breech & Muzzle):** Slot 1 (`BREECH`) grants `+20% Fire Rate` and `+15% Crit Chance`; Slot 6 (`MUZZLE`) grants `+35% Size/Knockback` and `+15% Damage` (or mounts `Cyclotron Loop` to supercharge Slot 1).
3. **Gun Caliber Rating & Procedural Ship Mutation:** The ship visually grows barrel attachments matching Slots 1–6 and ascends across 6 Caliber tiers (`MK-I VECTOR CARBINES` → `OMEGA PLANET CRACKER`), deepening weapon bass harmonics as Caliber rises.
4. **Jury-Rigger Bench:** In the Shop Inspector, players can gamble `$18` once per Act to **Overclock** a slot (`+40%` output, `25%` chance to weld a Corrupted Augment) or spend `$20` to **Drill Socket** up to 4 sockets.
5. **Mid-Wave Override Beacons & Shootable Arena Prisms:** Capture pulsing gold zones mid-wave for bonus Scrap + FEVER burst; shoot crystalline Arena Prisms to refract shots into 360° high-damage shock-fans.
6. **Big Gun FEVER Mode:** Rapid killstreaks fill the FEVER bar; at 100%, activates 6 seconds of gold-grid overdrive (`+35%` Fire Rate, `×2` Geom drops, zero self-recoil).
7. **Per-Slot Damage Breakdown & Clickable `#gun=` Blueprints:** End-of-run Recap renders each slot's total damage contribution and generates a URL-safe `#gun=<blueprint>` link that boots directly into an interactive Live Test-Fire Showcase.
8. **Post-Victory Overdrive Endless (Act 4+):** Defeating Act 3 Boss *Omnigon Core* unlocks an optional Endless Overdrive continuation with exponential scaling.
