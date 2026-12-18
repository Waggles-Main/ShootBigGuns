// Pure Adaptive Architect AI Director, Geometry Wars Formation Spawner,
// Archero-style Post-Wave 3-Card Draft Generator, and Deterministic Shop Generator.
// Zero DOM dependencies — directly testable in node --test.

import { makeRng, pickWeighted, seededShuffle } from './prng.js';
import {
    WEAPONS, MODIFIERS, AUGMENTS, SHIP_CHIPS, SOCKET_TOOLS, BOUNTIES,
    RARITIES, ENEMIES, BOSSES, ASCENSIONS, waveConfig,
} from './catalog.js';
import { compileFiringBus, countChips } from './gun-engine.js';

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
 * Analyze the player's current 6-slot Firing Bus + Ship Chips + Telemetry to build
 * a dense Geometry Wars formation wave plan with DOOM-chess counter-roles,
 * always-achievable 3-star quotas, and Pact Enemy Threats.
 */
export function buildArchitectPlan(seed, act, waveInAct, isBoss, slots, telemetry, ascensionTier = 1, shipChips = []) {
    const cfg = waveConfig(act, waveInAct, isBoss);
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const rng = makeRng(seed, 'architect', act, waveInAct, isBoss ? 'boss' : 'wave');
    const compiled = compileFiringBus(slots, {}, shipChips);
    const threats = compiled.activeThreats || [];

    const channels = compiled.channels;
    const totalCh = Math.max(1, channels.length);
    const avgPierce = channels.reduce((s, c) => s + (c.pierce + c.chains), 0) / totalCh;
    const avgAoe = channels.reduce((s, c) => s + (c.blastRadius > 0 || c.projectiles >= 4 || c.bounces >= 2 ? 1 : 0), 0) / totalCh;
    const avgTracking = channels.reduce((s, c) => s + (c.homing > 0 || c.chains > 0 || c.spread >= 24 ? 1 : 0), 0) / totalCh;

    let detected = 'BALANCED VECTOR PROFILE';
    let counterTag = 'flank';
    let counterEnemies = ['flanker', 'weaver'];
    let counterLabel = 'PINCER FLANKERS + WEAVERS';

    if (isBoss) {
        const boss = BOSSES[Math.min(3, act)] || BOSSES[3];
        detected = `ACT ${act} TITAN DEPLOYMENT`;
        counterTag = 'boss';
        counterEnemies = act === 1 ? ['drifter', 'weaver'] : act === 2 ? ['splitter', 'pylon'] : ['aegis', 'curtain', 'sniper'];
        counterLabel = `${boss.name} — ${boss.subtitle}`;
    } else if (avgTracking < 0.35 && act >= 1) {
        detected = 'NARROW LINEAR AIM DETECTED';
        counterTag = 'evasive';
        counterEnemies = act >= 2 ? ['weaver', 'flanker', 'phantom'] : ['weaver', 'flanker'];
        counterLabel = act >= 2 ? 'WEAVERS + PINCER FLANKERS + PHANTOMS' : 'WEAVER DODGERS + PINCER FLANKERS';
    } else if (avgAoe >= 0.6 && avgPierce < 1.5) {
        detected = 'WIDE SPRAY AOE DETECTED';
        counterTag = 'armored';
        counterEnemies = act >= 2 ? ['aegis', 'curtain', 'siege'] : ['aegis', 'splitter'];
        counterLabel = act >= 2 ? 'AEGIS PHALANX + CURTAIN GATES' : 'AEGIS HEX SHIELDS + SPLITTERS';
    } else if (avgPierce >= 2.2) {
        detected = 'HIGH PIERCE / CHAIN DETECTED';
        counterTag = 'gravity';
        counterEnemies = act >= 2 ? ['well', 'curtain', 'leech'] : ['flanker', 'leech'];
        counterLabel = act >= 2 ? 'GRAVITY WELLS + CURTAIN GATES' : 'PINCER FLANKERS + GEOM LEECHES';
    } else if ((telemetry.avgMoveSpeed || 200) < 130 && act >= 2) {
        detected = 'STATIC CAMPING DETECTED';
        counterTag = 'zone';
        counterEnemies = ['pylon', 'curtain', 'sniper'];
        counterLabel = 'CONDUIT LASER FENCES + CURTAIN GATES';
    } else {
        detected = 'HIGH VELOCITY ASSAULT DETECTED';
        counterTag = 'chaos';
        counterEnemies = act >= 2 ? ['well', 'pylon', 'curtain'] : ['flanker', 'weaver'];
        counterLabel = act >= 2 ? 'GRAVITY WELLS + CURTAIN GATES' : 'PINCER FLANKERS + WEAVERS';
    }

    // Strict Fairness Guardrails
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

    const bounty = isBoss ? null : BOUNTIES[Math.floor(rng() * BOUNTIES.length)];

    // Generate dense Geometry Wars Formation Spawns!
    const spawns = [];
    if (!isBoss) {
        const pushFormation = (time, type, count, formation, elite = false) => {
            const t = Math.round(time * 100) / 100;
            for (let k = 0; k < count; k++) {
                spawns.push({
                    time: t,
                    type,
                    elite,
                    formation, // 'corner' | 'pincer' | 'ring' | 'edge'
                    slot: k,
                    groupSize: count,
                });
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
                // Swarm fodder spawns in juicy squads of 3-5; heavy units in 1-2!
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
                pushFormation(
                    startSec + (endSec - startSec) * ((e + 1) / (eliteCount + 1)),
                    type, 1, 'edge', true
                );
            }
        };

        const dur = cfg.duration;
        // Beat 1: Immediate Opening Surge (0.4s..30%) — instant action!
        pushBeat(0.4, dur * 0.30, fodderBudget * 0.35, basePool, 0);
        // Beat 2: Architect Counter-Squad + Formations (30%..72%)
        const elites = (act >= 2 || ascensionTier >= 3) ? (act === 3 ? 2 : 1) : (waveInAct === 3 ? 1 : 0);
        pushBeat(dur * 0.28, dur * 0.72, counterBudget, counterEnemies, elites);
        pushBeat(dur * 0.30, dur * 0.70, fodderBudget * 0.30, basePool, 0);
        // Beat 3: Climax Swell (72%..88%) — huge Geometry Wars finale!
        pushBeat(dur * 0.72, dur * 0.88, fodderBudget * 0.35, [...basePool, counterEnemies[0]], act >= 2 ? 1 : 0);

        // Pact Threat: tough_snipers adds extra Snipers!
        if (threats.includes('tough_snipers')) {
            for (let k = 0; k < 2 + act; k++) {
                pushFormation(dur * (0.2 + k * 0.16), 'sniper', 1, 'edge', false);
            }
        }
        spawns.sort((a, b) => a.time - b.time);

        // Dynamic, 100% mathematically achievable 3-star quota (~78% of non-shard spawns)!
        cfg.quota = Math.max(16, Math.round(spawns.length * 0.78));
    }

    const pactHpMult = threats.includes('tough_snipers') ? 1.25 : 1.0;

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
        activeThreats: threats,
        bounty,
        spawns,
        hpMult: cfg.hpScale * asc.hpMult * pactHpMult,
        spdMult: asc.spdMult,
    };
}

/**
 * Archero-style Pick-1-of-3 Post-Wave Draft!
 * Always offers 3 distinct, color-coded choices:
 *   1. Firepower (Gun or Modifier — auto-mergeable if already owned!)
 *   2. Ship Chip (Dota-style Hull / Speed / Regen / Thorns / Caustic / Recoil-Surfing!)
 *   3. Augment (Behavior-changing Augment — Act 2+ / Tier 2+ can roll Pact Augments!)
 */
export function rollWaveDraft(seed, act, waveInAct, slots, shipChips = [], ascensionTier = 1) {
    const rng = makeRng(seed, 'wave-draft', act, waveInAct);
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const normalWeapons = WEAPONS.filter(w => !w.mythic);
    const ownedIds = new Set(slots.filter(Boolean).map(s => s.id));
    const chipCounts = countChips(shipChips);

    // Card 1: Gun or Modifier (50% chance to offer a mergeable duplicate if player has < 3 tier!)
    const mergeablePool = [...normalWeapons, ...MODIFIERS].filter(it => {
        const s = slots.find(sl => sl && sl.id === it.id && (sl.tier || 1) < 3);
        return !!s;
    });
    const useMerge = mergeablePool.length > 0 && rng() < 0.42;
    const itemPool = useMerge
        ? mergeablePool
        : [...normalWeapons, ...MODIFIERS].filter(it => !ownedIds.has(it.id) || rng() < 0.3);
    const pickItem = itemPool[Math.floor(rng() * itemPool.length)] || normalWeapons[0];

    // Card 2: Ship Chip (respect maxStacks!)
    const validChips = SHIP_CHIPS.filter(c => (chipCounts[c.id] || 0) < c.maxStacks);
    const pickChip = validChips.length
        ? validChips[Math.floor(rng() * validChips.length)]
        : SHIP_CHIPS[0];

    // Card 3: Augment (Act 2+ or Tier 2+ can offer Enemy-Buffing Pact Augments!)
    const allowPacts = act >= 2 || asc.corrupted;
    const rollPact = allowPacts && rng() < (act >= 2 ? 0.40 : 0.25);
    const augPool = AUGMENTS.filter(a => (rollPact ? a.corrupted : !a.corrupted));
    const pickAug = augPool[Math.floor(rng() * augPool.length)] || AUGMENTS[0];
    const augRarity = pickAug.corrupted
        ? 'corrupted'
        : (act >= 3 ? 'rare' : act === 2 ? (rng() < 0.45 ? 'rare' : 'uncommon') : (rng() < 0.35 ? 'uncommon' : 'common'));

    return [
        { type: 'item', id: pickItem.id, sockets: pickItem.sockets || 1 },
        { type: 'chip', id: pickChip.id },
        { type: 'augment', id: pickAug.id, rarity: augRarity, purified: false },
    ];
}

/**
 * Clean, Focused Deterministic Shop Stock Generator:
 *   - 3 Guns/Modifiers (with gentle Act 2-3 price scaling)
 *   - 2 Augments (Pact Augments appear from Act 2+ or Ascension 2+)
 *   - 1 Ship Chip
 *   - 1 Utility / Socket Tool
 */
export function rollShopStock(seed, shopKey, rerollIndex, act, ascensionTier, metaBonuses = {}, locked = {}, shipChips = []) {
    const rng = makeRng(seed, 'shop', shopKey, rerollIndex);
    const socketsRank = metaBonuses.sockets || 0;
    const asc = ASCENSIONS[Math.min(ASCENSIONS.length - 1, Math.max(0, ascensionTier - 1))];
    const normalWeapons = WEAPONS.filter(w => !w.mythic);
    const allNormalItems = [...normalWeapons, ...MODIFIERS];
    const priceScale = act === 1 ? 1.0 : act === 2 ? 1.22 : 1.42;
    const allowPacts = act >= 2 || asc.corrupted;

    const itemWeight = (it) => {
        const r = RARITIES[it.rarity || 'common'];
        let w = r.weight;
        if (act >= 2 && it.rarity !== 'common') w *= 1.45;
        if (act >= 3 && (it.rarity === 'rare' || it.rarity === 'legendary')) w *= 1.85;
        return w;
    };

    const rollRarity = () => {
        if (allowPacts && rng() < 0.24) return 'corrupted';
        const luck = 1 + socketsRank * 0.12 + (act - 1) * 0.35;
        const r = rng() * 100;
        if (r < 6 * luck) return 'legendary';
        if (r < 20 * luck) return 'rare';
        if (r < 48 * luck) return 'uncommon';
        return 'common';
    };

    const items = [];
    const chosenIds = new Set();
    for (let i = 0; i < 3; i++) {
        if (locked.items && locked.items[i]) {
            items.push({ ...locked.items[i], locked: true });
            chosenIds.add(locked.items[i].id);
            continue;
        }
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
            cost: Math.round(picked.cost * priceScale),
            sockets: Math.min(3, (picked.sockets || 1) + bonusSocket),
            sold: false,
            locked: false,
        });
    }

    const augments = [];
    const chosenAugs = new Set();
    const normalAugs = AUGMENTS.filter(a => !a.corrupted);
    const pactAugs = AUGMENTS.filter(a => a.corrupted);
    for (let i = 0; i < 2; i++) {
        if (locked.augments && locked.augments[i]) {
            augments.push({ ...locked.augments[i], locked: true });
            chosenAugs.add(locked.augments[i].id);
            continue;
        }
        const rarity = rollRarity();
        const pool = (rarity === 'corrupted' ? pactAugs : normalAugs).filter(a => !chosenAugs.has(a.id));
        const picked = pool.length ? pool[Math.floor(rng() * pool.length)] : normalAugs[0];
        chosenAugs.add(picked.id);
        const rMult = rarity === 'legendary' ? 1.55 : rarity === 'rare' ? 1.3 : rarity === 'uncommon' ? 1.12 : rarity === 'corrupted' ? 1.25 : 1.0;
        augments.push({
            id: picked.id,
            rarity,
            purified: false,
            cost: Math.round(picked.cost * rMult * (act >= 3 ? 1.2 : 1.0)),
            sold: false,
            locked: false,
        });
    }

    // 1 Ship Chip
    const chipCounts = countChips(shipChips);
    const validChips = SHIP_CHIPS.filter(c => (chipCounts[c.id] || 0) < c.maxStacks);
    let chipPick = null;
    if (locked.chip) {
        chipPick = { ...locked.chip, locked: true };
    } else if (validChips.length) {
        const c = validChips[Math.floor(rng() * validChips.length)];
        chipPick = { id: c.id, cost: Math.round(c.cost * priceScale), sold: false, locked: false };
    }

    // 1 Socket / Utility Tool
    const toolPool = SOCKET_TOOLS.filter(t => t.id !== 'purifier' || allowPacts);
    const toolPick = (locked.tool)
        ? { ...locked.tool, locked: true }
        : { ...toolPool[Math.floor(rng() * toolPool.length)], sold: false, locked: false };

    return { items, augments, chip: chipPick, tool: toolPick };
}

export function rollBossDraft(seed, act, ascensionTier) {
    const rng = makeRng(seed, 'boss-draft', act);
    const allowPacts = act >= 1 || ascensionTier >= 2;
    const pool = seededShuffle(AUGMENTS.filter(a => !a.corrupted || allowPacts), rng);
    return pool.slice(0, 3).map(a => ({
        id: a.id,
        rarity: a.corrupted ? 'corrupted' : (act >= 2 ? 'legendary' : 'rare'),
        purified: false,
    }));
}
