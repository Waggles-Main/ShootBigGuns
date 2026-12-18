// Pure Adaptive Architect AI Director & Deterministic Shop Generator.
// Zero DOM dependencies — directly testable in node --test.

import { makeRng, pickWeighted, seededShuffle } from './prng.js';
import {
    WEAPONS, MODIFIERS, AUGMENTS, SOCKET_TOOLS, BOUNTIES,
    RARITIES, ENEMIES, BOSSES, ASCENSIONS, waveConfig,
} from './catalog.js';
import { compileFiringBus } from './gun-engine.js';

export function initialTelemetry() {
    return {
        wavesCompleted: 0,
        lastHullLost: 0,
        avgMoveSpeed: 180,
        pierceRatio: 0,
        aoeRatio: 0,
        trackingRatio: 0,
        linearRatio: 0,
        peakDps: 80,
    };
}

/**
 * Analyze the player's current 6-slot Firing Bus + last-wave telemetry to choose
 * a fair, telegraphed Adaptive Architect Counter-Squad (strictly capped at 35%
 * of threat budget, or 45% on Ascension 3+, reduced by 40% after Hull damage).
 */
export function buildArchitectPlan(seed, act, waveInAct, isBoss, slots, telemetry, ascensionTier = 1) {
    const cfg = waveConfig(act, waveInAct, isBoss);
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const rng = makeRng(seed, 'architect', act, waveInAct, isBoss ? 'boss' : 'wave');
    const compiled = compileFiringBus(slots);

    // Measure build profile axes from live compiled bus + telemetry
    const channels = compiled.channels;
    const totalCh = Math.max(1, channels.length);
    const avgPierce = channels.reduce((s, c) => s + (c.pierce + c.chains), 0) / totalCh;
    const avgAoe = channels.reduce((s, c) => s + (c.blastRadius > 0 || c.projectiles >= 4 || c.bounces >= 2 ? 1 : 0), 0) / totalCh;
    const avgTracking = channels.reduce((s, c) => s + (c.homing > 0 || c.chains > 0 || c.spread >= 24 ? 1 : 0), 0) / totalCh;

    let detected = 'BALANCED VECTOR PROFILE';
    let counterTag = 'flank';
    let counterEnemies = ['weaver', 'chaser'];
    let counterLabel = 'WEAVER FLANKERS + CHASER SWARM';

    if (isBoss) {
        const boss = BOSSES[Math.min(3, act)] || BOSSES[3];
        detected = `ACT ${act} TITAN DEPLOYMENT`;
        counterTag = 'boss';
        counterEnemies = act === 1 ? ['drifter', 'weaver'] : act === 2 ? ['splitter', 'pylon'] : ['aegis', 'sniper', 'leech'];
        counterLabel = `${boss.name} — ${boss.subtitle}`;
    } else if (avgTracking < 0.35 && act >= 1) {
        detected = 'NARROW LINEAR AIM DETECTED';
        counterTag = 'evasive';
        counterEnemies = act >= 2 ? ['weaver', 'phantom', 'spinner'] : ['weaver', 'chaser'];
        counterLabel = act >= 2 ? 'EVASIVE WEAVERS + PHASE PHANTOMS' : 'WEAVER DODGERS + CHASERS';
    } else if (avgAoe >= 0.6 && avgPierce < 1.5) {
        detected = 'WIDE SPRAY AOE DETECTED';
        counterTag = 'armored';
        counterEnemies = act >= 2 ? ['aegis', 'siege', 'sniper'] : ['aegis', 'splitter'];
        counterLabel = act >= 2 ? 'SHIELDED PHALANX + SIEGE CUBES' : 'AEGIS HEX SHIELDS + SPLITTERS';
    } else if (avgPierce >= 2.2) {
        detected = 'HIGH PIERCE / CHAIN DETECTED';
        counterTag = 'gravity';
        counterEnemies = act >= 2 ? ['well', 'splitter', 'leech'] : ['splitter', 'leech'];
        counterLabel = act >= 2 ? 'GRAVITY WELLS + GEOM LEECHES' : 'SPLITTER PACKS + GEOM LEECHES';
    } else if ((telemetry.avgMoveSpeed || 200) < 130 && act >= 2) {
        detected = 'STATIC CAMPING DETECTED';
        counterTag = 'zone';
        counterEnemies = ['pylon', 'sniper', 'spinner'];
        counterLabel = 'CONDUIT LASER PYLONS + SNIPERS';
    } else {
        detected = 'HIGH VELOCITY ASSAULT DETECTED';
        counterTag = 'chaos';
        counterEnemies = act >= 2 ? ['well', 'pylon', 'leech'] : ['splitter', 'weaver'];
        counterLabel = act >= 2 ? 'GRAVITY WELLS + CONDUIT PYLONS' : 'SPLITTERS + WEAVERS';
    }

    // Strict Fairness Guardrails:
    // - Counter-squad budget capped at 35% (45% on Tier 3+)
    // - Mercy Breather: if player lost Hull on last wave, dial counter pressure down by 40%
    const maxCounterShare = ascensionTier >= 3 ? 0.45 : 0.35;
    const mercyFactor = (telemetry.lastHullLost || 0) > 0 ? 0.60 : 1.0;
    const counterShare = isBoss ? 0.25 : Math.min(maxCounterShare, (0.20 + (act - 1) * 0.08) * mercyFactor);

    // Build wave enemy roster: 65%+ fun swarm fodder + <=35% tactical counter-squad
    const basePool = act === 1
        ? ['drifter', 'chaser', 'drifter', 'splitter']
        : act === 2
            ? ['drifter', 'chaser', 'splitter', 'aegis', 'leech']
            : ['chaser', 'splitter', 'aegis', 'well', 'sniper', 'spinner'];

    const totalThreat = cfg.threatBudget * (1 + (ascensionTier - 1) * 0.14);
    const counterBudget = totalThreat * counterShare;
    const fodderBudget = totalThreat - counterBudget;

    // Pick optional Bounty Contract for this wave (non-boss waves)
    const bounty = isBoss ? null : BOUNTIES[Math.floor(rng() * BOUNTIES.length)];

    // Generate deterministic 3-Beat spawn schedule (Opening Ramp -> Architect Twist -> Climax Swell)
    const spawns = [];
    if (!isBoss) {
        const pushBeat = (startSec, endSec, budget, pool, eliteCount = 0) => {
            let rem = budget;
            let safety = 0;
            while (rem > 0.5 && safety++ < 140) {
                const type = pool[Math.floor(rng() * pool.length)];
                const def = ENEMIES[type];
                const t = startSec + rng() * Math.max(0.5, endSec - startSec);
                spawns.push({ time: Math.round(t * 100) / 100, type, elite: false });
                rem -= def.threat;
            }
            for (let e = 0; e < eliteCount; e++) {
                const type = pool[Math.floor(rng() * pool.length)];
                spawns.push({
                    time: Math.round((startSec + (endSec - startSec) * ((e + 1) / (eliteCount + 1))) * 100) / 100,
                    type,
                    elite: true,
                });
            }
        };

        const dur = cfg.duration;
        // Beat 1: Opening Ramp (0..30%) — immediate dopamine fodder
        pushBeat(0.5, dur * 0.28, fodderBudget * 0.34, basePool, 0);
        // Beat 2: Architect Twist (30..72%) — telegraphed counter-squad + fodder
        const elites = (act >= 2 || ascensionTier >= 3) ? (act === 3 ? 2 : 1) : (waveInAct === 3 ? 1 : 0);
        pushBeat(dur * 0.28, dur * 0.72, counterBudget, counterEnemies, elites);
        pushBeat(dur * 0.30, dur * 0.70, fodderBudget * 0.32, basePool, 0);
        // Beat 3: Climax Swell (72..92%) — huge satisfying swarm surge
        pushBeat(dur * 0.72, dur * 0.90, fodderBudget * 0.34, [...basePool, counterEnemies[0]], act >= 2 ? 1 : 0);
        spawns.sort((a, b) => a.time - b.time);
    }

    return {
        cfg,
        asc,
        isBoss,
        bossId: isBoss ? (BOSSES[Math.min(3, act)]?.id || 'omnigon_core') : null,
        detected,
        counterTag,
        counterLabel,
        counterShare: Math.round(counterShare * 100),
        mercyActive: mercyFactor < 1,
        bounty,
        spawns,
        hpMult: cfg.hpScale * asc.hpMult,
        spdMult: asc.spdMult,
    };
}

/**
 * Deterministic Shop Stock Generator.
 * Supports locked slots, reroll counter, Act rarity scaling, Corrupted Augments on Tier 2+,
 * and guaranteed affordable anti-brick starter stock on Shop 1-1.
 */
export function rollShopStock(seed, shopKey, rerollIndex, act, ascensionTier, metaBonuses = {}, locked = {}) {
    const rng = makeRng(seed, 'shop', shopKey, rerollIndex);
    const socketsRank = metaBonuses.sockets || 0;
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const normalWeapons = WEAPONS.filter(w => !w.mythic);
    const allNormalItems = [...normalWeapons, ...MODIFIERS];

    const itemWeight = (it) => {
        const r = RARITIES[it.rarity || 'common'];
        let w = r.weight;
        if (act >= 2 && it.rarity !== 'common') w *= 1.45;
        if (act >= 3 && (it.rarity === 'rare' || it.rarity === 'legendary')) w *= 1.85;
        return w;
    };

    const rollRarity = (allowCorrupted = false) => {
        if (allowCorrupted && asc.corrupted && rng() < 0.16) return 'corrupted';
        const luck = 1 + socketsRank * 0.12 + (act - 1) * 0.35;
        const r = rng() * 100;
        if (r < 6 * luck) return 'legendary';
        if (r < 20 * luck) return 'rare';
        if (r < 48 * luck) return 'uncommon';
        return 'common';
    };

    const items = [];
    const chosenIds = new Set();
    for (let i = 0; i < 4; i++) {
        if (locked.items && locked.items[i]) {
            items.push({ ...locked.items[i], locked: true });
            chosenIds.add(locked.items[i].id);
            continue;
        }
        // Guarantee Wave 1-1 Shop has at least 1 Weapon & 1 Modifier (anti-brick floor)
        let pool = allNormalItems.filter(it => !chosenIds.has(it.id));
        if (shopKey === '1-1' && rerollIndex === 0) {
            if (i === 0) pool = normalWeapons.filter(it => !chosenIds.has(it.id) && it.cost <= 18);
            if (i === 1) pool = MODIFIERS.filter(it => !chosenIds.has(it.id) && it.cost <= 19);
        }
        const picked = pickWeighted(pool, itemWeight, rng);
        chosenIds.add(picked.id);
        const bonusSocket = rng() < (socketsRank * 0.10 + (act - 1) * 0.08) ? 1 : 0;
        items.push({
            id: picked.id,
            kind: picked.kind,
            cost: picked.cost,
            sockets: Math.min(3, (picked.sockets || 1) + bonusSocket),
            sold: false,
            locked: false,
        });
    }

    const augments = [];
    const chosenAugs = new Set();
    const normalAugs = AUGMENTS.filter(a => !a.corrupted);
    const corruptedAugs = AUGMENTS.filter(a => a.corrupted);
    for (let i = 0; i < 2; i++) {
        if (locked.augments && locked.augments[i]) {
            augments.push({ ...locked.augments[i], locked: true });
            chosenAugs.add(locked.augments[i].id);
            continue;
        }
        const rarity = rollRarity(true);
        const pool = (rarity === 'corrupted' ? corruptedAugs : normalAugs).filter(a => !chosenAugs.has(a.id));
        const picked = pool.length ? pool[Math.floor(rng() * pool.length)] : normalAugs[0];
        chosenAugs.add(picked.id);
        const rMult = rarity === 'legendary' ? 1.55 : rarity === 'rare' ? 1.3 : rarity === 'uncommon' ? 1.12 : rarity === 'corrupted' ? 1.25 : 1.0;
        augments.push({
            id: picked.id,
            rarity,
            purified: false,
            cost: Math.round(picked.cost * rMult),
            sold: false,
            locked: false,
        });
    }

    // 1 Socket Tool / Utility
    const toolPool = SOCKET_TOOLS.filter(t => t.id !== 'purifier' || asc.corrupted);
    const toolPick = (locked.tool)
        ? { ...locked.tool, locked: true }
        : { ...toolPool[Math.floor(rng() * toolPool.length)], sold: false, locked: false };

    return { items, augments, tool: toolPick };
}

export function rollBossDraft(seed, act, ascensionTier) {
    const rng = makeRng(seed, 'boss-draft', act);
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const pool = seededShuffle(AUGMENTS.filter(a => !a.corrupted || asc.corrupted), rng);
    return pool.slice(0, 3).map(a => ({
        id: a.id,
        rarity: a.corrupted ? 'corrupted' : (act >= 2 ? 'legendary' : 'rare'),
        purified: false,
    }));
}
