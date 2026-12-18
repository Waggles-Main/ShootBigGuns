# SHOOT BIG GUNS — Engineering Guardrails

Read [GDD.md](GDD.md) for the complete game design. This file captures the technical invariants as we move from concept to Milestone 1+.

## Core Constraints
1. **Zero build step, zero framework, zero bundler** unless explicitly requested. GitHub Pages serves this repository directly.
2. **Headless rules & math:** Keep `src/gun-engine.js`, `src/architect.js`, `src/catalog.js`, and `src/prng.js` 100% DOM-free so `node --test` and `tools/simulate.mjs` can verify Firing Bus math, recursion caps, economy curves, and Architect fairness budgets directly in Node 22.
3. **Deterministic seeded runs:** All shop rolls, augment drops, enemy wave rolls, and Daily seeds (`daily-YYYY-MM-DD`) must flow through `src/prng.js`. Only cosmetic particles/shake may use `Math.random()`.
4. **60 FPS object-pooling discipline:** Projectiles, enemies, Geoms, and particles should be pooled or tightly capped so broken late-game builds (`250+` bullets on screen) never stutter on mobile browsers.
5. **Mobile-first ergonomics:** Every screen (Combat, Gunsmith Shop Workbench, Boss Draft, Recap) must be verified on portrait mobile viewports (`360×640`, `375×667`, `390×844`) as well as desktop widescreen.
6. **Settle before show:** Persist wave payouts, shop transactions, and boss clears to `localStorage` before presenting reward modals.
