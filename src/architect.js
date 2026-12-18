// Pure Adaptive Architect AI Director, Geometry Wars Formation Spawner,
// Pure Archero-2 Draft Generator (Act 1->2->3 Rarity Gating), and
// Randomly Scattered Special Events (Devil, Angel, Valkyrie, Overdrive Forge).
// Zero DOM dependencies — directly testable in node --test.

import { makeRng, seededShuffle } from './prng.js';
import {
    CARDS, RARITIES, DEVIL_CURSES, ENEMIES, BOSSES, ASCENSIONS, waveConfig,
} from './catalog.js';
import { compileRig, findCardInGrid } from './gun-engine.js';

export function initialTelemetry() {
    return {
        wavesCompleted: 0,
        lastHullLost: 0,
        avgMoveSpeed: 180,
    };
}

/**
 * Analyze the player's 3x3 Tactical Rig + Telemetry to build a dense Geometry Wars
 * formation wave plan with DOOM-chess counter-roles, always-achievable 3-star
 * quotas, and active Devil Curses.
 */
export function buildArchitectPlan(seed, act, waveInAct, isBoss, grid, telemetry, ascensionTier = 1, devilCurses = []) {
    const cfg = waveConfig(act, waveInAct, isBoss);
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const rng = makeRng(seed, 'architect', act, waveInAct, isBoss ? 'boss' : 'wave');
    const compiled = compileRig(grid, {}, devilCurses);

    const ch = compiled.channels[0];
    const hasTracking = ch.homing > 0 || ch.chains > 0 || compiled.aux.strikes > 0 || compiled.aux.orbs > 0;
    const hasHighPierce = ch.pierce >= 2 || ch.chains >= 3;
    const isTurret = compiled.ship.standStrong > 0;

    let detected = 'BALANCED RIG PROFILE';
    let counterEnemies = ['flanker', 'weaver'];
    let counterLabel = 'PINCER FLANKERS + WEAVERS';

    if (isBoss) {
        const boss = BOSSES[Math.min(3, act)] || BOSSES[3];
        detected = `ACT ${act} TITAN DEPLOYMENT`;
        counterEnemies = act === 1 ? ['drifter', 'weaver'] : act === 2 ? ['splitter', 'pylon'] : ['aegis', 'curtain', 'sniper'];
        counterLabel = `${boss.name} — ${boss.subtitle}`;
    } else if (isTurret && act >= 2) {
        detected = 'STATIONARY FORTRESS DETECTED';
        counterEnemies = ['pylon', 'curtain', 'sniper'];
        counterLabel = 'CURTAIN GATES + LASER PYLONS + SNIPERS';
    } else if (!hasTracking) {
        detected = 'LINEAR AIM PROFILE DETECTED';
        counterEnemies = act >= 2 ? ['weaver', 'flanker', 'phantom'] : ['weaver', 'flanker'];
        counterLabel = act >= 2 ? 'WEAVERS + FLANKERS + PHANTOMS' : 'WEAVER DODGERS + PINCER FLANKERS';
    } else if (hasHighPierce) {
        detected = 'HIGH PIERCE / CHAIN DETECTED';
        counterEnemies = act >= 2 ? ['well', 'curtain', 'leech'] : ['flanker', 'leech'];
        counterLabel = act >= 2 ? 'GRAVITY WELLS + CURTAIN GATES' : 'PINCER FLANKERS + GEOM LEECHES';
    } else {
        detected = 'SWARM / AUX ENGINE DETECTED';
        counterEnemies = act >= 2 ? ['aegis', 'curtain', 'siege'] : ['aegis', 'splitter'];
        counterLabel = act >= 2 ? 'AEGIS PHALANX + CURTAIN GATES' : 'AEGIS HEX SHIELDS + SPLITTERS';
    }

    const maxCounterShare = ascensionTier >= 3 ? 0.45 : 0.35;
    const mercyFactor = (telemetry.lastHullLost || 0) > 0 ? 0.60 : 1.0;
    const counterShare = isBoss ? 0.25 : Math.min(maxCounterShare, (0.22 + (act - 1) * 0.08) * mercyFactor);

    const basePool = act === 1
        ? ['drifter', 'chaser', 'drifter', 'flanker', 'splitter']
        : act === 2
            ? ['drifter', 'chaser', 'flanker', 'splitter', 'aegis', 'leech']
            : ['chaser', 'flanker', 'splitter', 'aegis', 'curtain', 'well', 'sniper'];

    const totalThreat = cfg.threatBudget * (1 + (ascensionTier - 1) * 0.14);
    const counterBudget = totalThreat * counterShare;
    const fodderBudget = totalThreat - counterBudget;

    const spawns = [];
    if (!isBoss) {
        const pushFormation = (time, type, count, formation, elite = false) => {
            const t = Math.round(time * 100) / 100;
            for (let k = 0; k < count; k++) {
                spawns.push({ time: t, type, elite, formation, slot: k, groupSize: count });
            }
        };

        const pushBeat = (startSec, endSec, budget, pool, eliteCount = 0) => {
            let rem = budget;
            let safety = 0;
            const formations = ['corner', 'pincer', 'ring', 'edge'];
            while (rem > 0.7 && safety++ < 95) {
                const type = pool[Math.floor(rng() * pool.length)];
                const def = ENEMIES[type];
                const t = startSec + rng() * Math.max(0.5, endSec - startSec);
                const packMax = def.threat <= 1.2 ? 5 : def.threat <= 2.0 ? 3 : 1;
                const packMin = def.threat <= 1.2 ? 3 : 1;
                const count = Math.min(
                    Math.max(1, Math.floor(rem / def.threat)),
                    packMin + Math.floor(rng() * (packMax - packMin + 1))
                );
                const form = type === 'flanker' ? 'pincer' : formations[Math.floor(rng() * formations.length)];
                pushFormation(t, type, count, form, false);
                rem -= def.threat * count;
            }
            for (let e = 0; e < eliteCount; e++) {
                const type = pool[Math.floor(rng() * pool.length)];
                pushFormation(startSec + (endSec - startSec) * ((e + 1) / (eliteCount + 1)), type, 1, 'edge', true);
            }
        };

        const dur = cfg.duration;
        pushBeat(0.4, dur * 0.30, fodderBudget * 0.35, basePool, 0);
        const elites = (act >= 2 || ascensionTier >= 3) ? (act === 3 ? 2 : 1) : (waveInAct === 3 ? 1 : 0);
        pushBeat(dur * 0.28, dur * 0.72, counterBudget, counterEnemies, elites);
        pushBeat(dur * 0.30, dur * 0.70, fodderBudget * 0.30, basePool, 0);
        pushBeat(dur * 0.72, dur * 0.88, fodderBudget * 0.35, [...basePool, counterEnemies[0]], act >= 2 ? 1 : 0);

        if (devilCurses.includes('tough_snipers')) {
            for (let k = 0; k < 2 + act; k++) {
                pushFormation(dur * (0.2 + k * 0.16), 'sniper', 1, 'edge', false);
            }
        }
        spawns.sort((a, b) => a.time - b.time);
        cfg.quota = Math.max(16, Math.round(spawns.length * 0.78));
    }

    const curseHpMult = devilCurses.includes('tough_snipers') ? 1.22 : 1.0;

    return {
        cfg,
        asc,
        isBoss,
        bossId: isBoss ? (BOSSES[Math.min(3, act)]?.id || 'omnigon_core') : null,
        detected,
        counterLabel,
        counterShare: Math.round(counterShare * 100),
        mercyActive: mercyFactor < 1,
        activeThreats: [...devilCurses],
        spawns,
        hpMult: cfg.hpScale * asc.hpMult * curseHpMult,
        spdMult: asc.spdMult,
    };
}

/**
 * Pure Archero-2 Draft Generator (Strict Act 1 -> 2 -> 3 Rarity Gating!).
 * Offers 3 cards — ALWAYS 1 from Row 0 (GUN), 1 from Row 1 (SHIP), 1 from Row 2 (AUX)
 * so every single wave gives clean, balanced build agency across the entire 3x3 grid!
 * - Act 1: Fine & Rare ONLY (prevents breaking the game by Wave 1-2!)
 * - Act 2: Fine, Rare, and Epic Synergies unlock!
 * - Act 3+: Rare, Epic, and Legendary Game-Breakers unlock!
 */
export function rollArcheroDraft(seed, draftKey, act, grid, metaBonuses = {}, forceHighRarity = false) {
    const rng = makeRng(seed, 'draft', draftKey);
    const fortune = metaBonuses.fortune || 0;

    const allowedRarities = (rowAct) => {
        if (forceHighRarity) return rowAct >= 2 ? ['epic', 'legendary'] : ['rare', 'epic'];
        if (rowAct <= 1) return ['fine', 'rare'];
        if (rowAct === 2) return ['fine', 'rare', 'epic'];
        return ['rare', 'epic', 'legendary'];
    };

    const rarityWeight = (r) => {
        const luck = 1 + fortune * 0.14;
        if (r === 'legendary') return (act >= 3 ? 24 : 10) * luck;
        if (r === 'epic') return (act >= 2 ? 36 : 16) * luck;
        if (r === 'rare') return 42;
        return 38;
    };

    const picks = [];
    for (let row = 0; row < 3; row++) {
        const allowed = new Set(allowedRarities(act));
        // Filter out cards already at Max Level (Lv.3)
        let pool = CARDS.filter(c => {
            if (c.row !== row || !allowed.has(c.rarity)) return false;
            const found = findCardInGrid(grid, c.id);
            if (found && (grid[found.row][found.col]?.level || 1) >= 3) return false;
            return true;
        });
        if (!pool.length) pool = CARDS.filter(c => c.row === row);

        // Weighted pick with slight bonus if card shares a Tag already on the grid (rewards building a Column!)
        const gridTags = new Set();
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                const cell = grid[r]?.[c];
                if (cell) {
                    const d = CARDS.find(x => x.id === cell.id);
                    if (d) gridTags.add(d.tag);
                }
            }
        }
        let totalW = 0;
        const weights = pool.map(c => {
            let w = rarityWeight(c.rarity);
            if (gridTags.has(c.tag)) w *= 1.35;
            totalW += w;
            return w;
        });
        let roll = rng() * totalW;
        let chosen = pool[pool.length - 1];
        for (let i = 0; i < pool.length; i++) {
            roll -= weights[i];
            if (roll <= 0) { chosen = pool[i]; break; }
        }
        picks.push({ id: chosen.id, stamp: null });
    }
    return picks;
}

/**
 * Randomly Scattered Archero-2 Special Events between waves!
 * - 'devil':    😈 Devil's Deal (Early Epic/Legendary Crimson-Stamped Card for -1 Max Hull OR Enemy Curse!)
 * - 'angel':    😇 Angel's Sanctuary (Heal + Max Hull, Cleanse Devil Curse, or Rank Up a cell!)
 * - 'valkyrie': ⚔ Valkyrie's Trial (Pick 1 of 2 High-Rarity Cards OR Upgrade 2 Random Cells!)
 * - 'forge':    🔧 Overdrive Forge (Stamp Gold +35% Overclock on any cell OR +1 Overdrive Bomb!)
 * Guaranteed after a Boss (Devil if flawless, else Valkyrie); randomly ~48% on regular waves!
 */
export function rollRandomEvent(seed, eventKey, act, waveInAct, wasBoss, hullLostThisWave, hull, maxHull, grid, devilCurses = [], ascensionTier = 1, metaBonuses = {}) {
    const rng = makeRng(seed, 'event', eventKey);
    const fortune = metaBonuses.fortune || 0;

    let kind = null;
    if (wasBoss) {
        kind = hullLostThisWave === 0 ? 'devil' : 'valkyrie';
    } else {
        // Scattered ~52% chance on regular waves (higher on Fortune or hurt!)
        const triggerChance = 0.50 + fortune * 0.04 + (hull < maxHull ? 0.12 : 0) + (ascensionTier >= 2 ? 0.06 : 0);
        if (rng() > triggerChance) return null;

        const weights = [
            { kind: 'devil',    w: (hullLostThisWave === 0 ? 34 : 20) + (ascensionTier >= 2 ? 8 : 0) },
            { kind: 'angel',    w: hull < maxHull ? 36 : 18 },
            { kind: 'valkyrie', w: 26 },
            { kind: 'forge',    w: act >= 2 ? 24 : 12 },
        ];
        const total = weights.reduce((s, x) => s + x.w, 0);
        let roll = rng() * total;
        kind = 'valkyrie';
        for (const entry of weights) {
            roll -= entry.w;
            if (roll <= 0) { kind = entry.kind; break; }
        }
    }

    if (kind === 'devil') {
        // Offers an early Epic (Act 1) or Legendary (Act 2+) with a Crimson Devil Stamp (+55% power)!
        const targetRar = act >= 2 ? ['epic', 'legendary'] : ['epic'];
        const pool = seededShuffle(CARDS.filter(c => targetRar.includes(c.rarity)), rng);
        const offerCard = pool[0] || CARDS[0];
        const unusedCurses = DEVIL_CURSES.filter(c => !devilCurses.includes(c.id));
        const curse = unusedCurses.length
            ? unusedCurses[Math.floor(rng() * unusedCurses.length)]
            : DEVIL_CURSES[Math.floor(rng() * DEVIL_CURSES.length)];
        return {
            kind: 'devil',
            title: 'THE DEVIL APPEARS',
            subtitle: 'Power before its time — if you dare pay the price.',
            offerCard: { id: offerCard.id, stamp: 'devil' },
            canPayBlood: maxHull > 1,
            curse,
        };
    }

    if (kind === 'angel') {
        return {
            kind: 'angel',
            title: 'ANGEL\'S SANCTUARY',
            subtitle: 'A quiet breath between neon storms. Choose one blessing:',
            canCleanse: devilCurses.length > 0,
            curseToCleanse: devilCurses[0] || null,
        };
    }

    if (kind === 'valkyrie') {
        const targetRar = act >= 2 ? ['epic', 'legendary'] : ['rare', 'epic'];
        const pool = seededShuffle(CARDS.filter(c => targetRar.includes(c.rarity)), rng);
        return {
            kind: 'valkyrie',
            title: 'VALKYRIE\'S CHOICE',
            subtitle: 'Claim a prized Relic or temper your existing 3×3 Rig.',
            cards: [{ id: pool[0].id, stamp: null }, { id: pool[1].id, stamp: null }],
        };
    }

    return {
        kind: 'forge',
        title: 'OVERDRIVE FORGE',
        subtitle: 'Supercharge one mounted card with a Gold Seal (+35% power) or stock Overdrive.',
    };
}
