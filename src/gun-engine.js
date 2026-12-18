// Pure Left-to-Right 6-Slot Firing Bus Compiler, Auto-Optimizer, Dead-Slot
// Diagnostics, Enemy Threat Collector, Tier Merger, Mythic Forge, and DPS Preview.
// Zero DOM dependencies — verified directly by node --test.

import {
    BUS_SLOTS, RARITIES, RARITY_ORDER, MYTHIC_RECIPES,
    getItemDef, getAugmentDef,
} from './catalog.js';

export const TIER_MULT = { 1: 1.0, 2: 1.6, 3: 2.5 };

export function makeItemInstance(id, opts = {}) {
    const def = getItemDef(id);
    if (!def) return null;
    const baseSockets = opts.sockets ?? def.sockets ?? 1;
    return {
        id: def.id,
        tier: opts.tier || 1,
        sockets: Math.min(4, Math.max(1, baseSockets)),
        overclocked: !!opts.overclocked,
        augments: Array.isArray(opts.augments) ? opts.augments.map(a => ({ ...a })) : [],
    };
}

export function findMergeTarget(slots, itemId) {
    for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s && s.id === itemId && (s.tier || 1) < 3) return i;
    }
    return -1;
}

export function mergeIntoSlot(slots, index, incomingAugments = []) {
    const s = slots[index];
    if (!s || s.tier >= 3) return false;
    s.tier += 1;
    s.sockets = Math.min(4, s.sockets + 1);
    for (const aug of incomingAugments) {
        if (s.augments.length < s.sockets) s.augments.push({ ...aug });
    }
    return true;
}

export function availableMythicRecipes(slots) {
    const out = [];
    for (const r of MYTHIC_RECIPES) {
        const idxA = slots.findIndex(s => s && s.id === r.a);
        const idxB = slots.findIndex((s, i) => s && s.id === r.b && i !== idxA);
        if (idxA >= 0 && idxB >= 0) {
            out.push({ ...r, idxA, idxB, resultDef: getItemDef(r.result) });
        }
    }
    return out;
}

export function forgeMythic(slots, recipe, augmentTray = []) {
    const idxA = slots.findIndex(s => s && s.id === recipe.a);
    const idxB = slots.findIndex((s, i) => s && s.id === recipe.b && i !== idxA);
    if (idxA < 0 || idxB < 0) return false;
    const itemA = slots[idxA];
    const itemB = slots[idxB];
    const combinedAugs = [...(itemA.augments || []), ...(itemB.augments || [])];
    const forged = makeItemInstance(recipe.result, {
        tier: Math.max(itemA.tier || 1, itemB.tier || 1),
        sockets: 4,
        overclocked: !!(itemA.overclocked || itemB.overclocked),
        augments: combinedAugs.slice(0, 4),
    });
    for (const extra of combinedAugs.slice(4)) augmentTray.push(extra);
    const targetIdx = Math.min(idxA, idxB);
    const clearIdx = Math.max(idxA, idxB);
    slots[targetIdx] = forged;
    slots[clearIdx] = null;
    return true;
}

export function applySocketTool(toolId, slots, slotIndex, augmentIndex, augmentTray) {
    const slot = slots[slotIndex];
    if (!slot) return { ok: false, reason: 'Empty slot' };
    if (toolId === 'extractor') {
        if (!slot.augments.length) return { ok: false, reason: 'No augments to extract' };
        while (slot.augments.length) augmentTray.push(slot.augments.pop());
        return { ok: true, message: 'Augments extracted to tray!' };
    }
    if (toolId === 'purifier') {
        // Find the first unpurified corrupted augment in this slot (or at augmentIndex)
        const targetAug = (augmentIndex !== undefined && slot.augments[augmentIndex]?.rarity === 'corrupted' && !slot.augments[augmentIndex]?.purified)
            ? slot.augments[augmentIndex]
            : slot.augments.find(a => a.rarity === 'corrupted' && !a.purified);
        if (!targetAug) return { ok: false, reason: 'No active Pact curse in this slot' };
        targetAug.purified = true;
        return { ok: true, message: 'Pact purified! Upside kept & enemy curse erased.' };
    }
    const aug = slot.augments[augmentIndex ?? 0];
    if (!aug) return { ok: false, reason: 'Select a slot with an Augment' };
    if (toolId === 'upgrader') {
        if (aug.rarity === 'corrupted') return { ok: false, reason: 'Pact augments are already max power' };
        const pos = RARITY_ORDER.indexOf(aug.rarity || 'common');
        if (pos < 0 || pos >= RARITY_ORDER.length - 1) return { ok: false, reason: 'Already Legendary' };
        aug.rarity = RARITY_ORDER[pos + 1];
        return { ok: true, message: `Upgraded to ${RARITIES[aug.rarity].label}!` };
    }
    if (toolId === 'duplicator') {
        augmentTray.push({ ...aug });
        return { ok: true, message: `Cloned ${getAugmentDef(aug.id)?.name || 'Augment'}!` };
    }
    return { ok: false, reason: 'Unknown tool' };
}

export function countChips(shipChips = []) {
    const counts = {};
    for (const id of shipChips || []) counts[id] = (counts[id] || 0) + 1;
    return counts;
}

function scaledAugmentMult(aug) {
    const r = RARITIES[aug.rarity || 'common'] || RARITIES.common;
    return r.mult;
}

function applyAugmentToChannel(ch, aug, adjAugCount, activeThreats) {
    const def = getAugmentDef(aug.id);
    if (!def) return;
    const m = scaledAugmentMult(aug);
    const fx = def.fx;
    if (fx.bounces) ch.bounces += Math.round(fx.bounces * (m >= 1.7 ? 1.5 : 1));
    if (fx.bounceRamp) ch.bounceRamp += fx.bounceRamp * (0.7 + 0.3 * m);
    if (fx.splitMid) ch.splitMid = true;
    if (fx.orbital) ch.orbital = Math.max(ch.orbital, fx.orbital);
    if (fx.critVortex) ch.critVortex = true;
    if (fx.addCrit) ch.critChance = Math.min(0.95, ch.critChance + fx.addCrit * (0.75 + 0.25 * m));
    if (fx.addCritMult) ch.critMult += fx.addCritMult * (0.75 + 0.25 * m);
    if (fx.addProjectiles) ch.projectiles += fx.addProjectiles;
    if (fx.movingDamage) ch.movingDamage += fx.movingDamage * m;
    if (fx.multSpeed) ch.speed *= fx.multSpeed;
    if (fx.siphon) ch.siphon *= 1 + (fx.siphon - 1) * m;
    if (fx.executeBonus) ch.executeBonus += fx.executeBonus * m;
    if (fx.overkillSplash) ch.overkillSplash = Math.max(ch.overkillSplash, fx.overkillSplash * (0.8 + 0.2 * m));
    if (fx.addHoming) ch.homing += fx.addHoming * (0.8 + 0.2 * m);
    if (fx.cluster) ch.cluster += Math.round(fx.cluster * (m >= 1.7 ? 1.4 : 1));
    if (fx.magnetKill) ch.magnetKill = Math.max(ch.magnetKill, fx.magnetKill);
    if (fx.scrapBonus) ch.scrapBonus += fx.scrapBonus * m;
    if (fx.adjSocketRof) ch.fireRate *= 1 + fx.adjSocketRof * adjAugCount * (0.75 + 0.25 * m);
    if (fx.fireOnDash) ch.fireOnDash = Math.max(ch.fireOnDash, fx.fireOnDash * (0.8 + 0.2 * m));
    if (fx.wrapOnce) ch.wrapOnce = true;
    if (fx.addPierce) ch.pierce += Math.round(fx.addPierce * (m >= 1.7 ? 2 : 1));
    if (fx.doubleGeom) ch.doubleGeom = Math.min(0.85, ch.doubleGeom + fx.doubleGeom * (0.75 + 0.25 * m));
    if (fx.multFireRate) ch.fireRate *= 1 + (fx.multFireRate - 1) * (0.75 + 0.25 * m);
    if (fx.multDamage) ch.damage *= 1 + (fx.multDamage - 1) * (0.75 + 0.25 * m);
    if (fx.multSize) ch.size *= fx.multSize;
    if (fx.vampiricKills) {
        ch.vampiricKills = ch.vampiricKills ? Math.min(ch.vampiricKills, fx.vampiricKills) : fx.vampiricKills;
    }
    if (!aug.purified) {
        if (fx.multRecoil) ch.recoil *= fx.multRecoil;
        if (fx.unboundRecoil) ch.unboundRecoil = true;
        if (fx.curseMoveSlow) ch.moveSlowPenalty += fx.curseMoveSlow;
        if (fx.enemyBuff) activeThreats.add(fx.enemyBuff);
    }
}

/**
 * Compile the 6-slot Firing Bus strictly Left-to-Right!
 * Returns channels, triggerLinks, slotLinks, deadSlots (with fix hints),
 * activeThreats (enemy buffs from Pacts), ship chip stats, DPS, and Caliber.
 */
export function compileFiringBus(slots, metaBonuses = {}, shipChips = []) {
    const padded = Array.from({ length: BUS_SLOTS }, (_, i) => slots[i] || null);
    const chips = countChips(shipChips);
    const ordnanceRank = metaBonuses.ordnance || 0;
    const baseDmgMult = 1 + ordnanceRank * 0.06;
    const baseCritAdd = ordnanceRank * 0.03;
    const octarineMult = 1 / (1 + (chips.octarine_capacitor || 0) * 0.25);
    const forceKbMult = 1 + (chips.force_bumper || 0) * 0.65;

    const nextOps = [];
    const downstreamOps = [];
    const triggerBoundSlots = new Set();
    const triggerLinks = [];
    const channels = [];
    const slotLinks = []; // { from, to, kind }
    const deadSlots = {}; // slotIndex -> short fix hint
    const activeThreats = new Set();

    // Find first weapon slot index (for smart Cyclotron Loop target!)
    const firstWeaponIdx = padded.findIndex(s => s && getItemDef(s.id)?.kind === 'weapon');

    // Check Slot 6 Cyclotron Loop feedback into Slot 1 (or first Weapon if Slot 1 is a Modifier!)
    let loopBonus = null;
    const slot6 = padded[5];
    if (slot6 && slot6.id === 'cyclotron_conduit') {
        if (firstWeaponIdx >= 0) {
            const tm = TIER_MULT[slot6.tier || 1] || 1;
            const oc = slot6.overclocked ? 1.35 : 1;
            loopBonus = {
                targetSlot: firstWeaponIdx,
                multDamage: 1 + (0.45 * tm * oc),
                multFireRate: 1 + (0.35 * tm * oc),
                addProjectiles: Math.round(1 * tm),
                augments: slot6.augments || [],
            };
            slotLinks.push({ from: 5, to: firstWeaponIdx, kind: 'loop' });
        } else {
            deadSlots[5] = 'NEEDS A GUN';
        }
    }

    // Pre-scan Trigger Relays (Left Weapon -> Relay -> Right Weapon)
    for (let i = 0; i < BUS_SLOTS; i++) {
        const s = padded[i];
        if (!s) continue;
        const def = getItemDef(s.id);
        if (!def) continue;
        // Also collect unpurified threats even on modifiers
        for (const aug of (s.augments || [])) {
            const ad = getAugmentDef(aug.id);
            if (ad?.fx?.enemyBuff && !aug.purified) activeThreats.add(ad.fx.enemyBuff);
        }
        if (def.dir === 'loop' && i !== 5) {
            deadSlots[i] = 'PUT IN SLOT 6';
        }
        if (def.dir !== 'trigger') continue;
        let leftW = -1;
        for (let l = i - 1; l >= 0; l--) {
            if (padded[l] && getItemDef(padded[l].id)?.kind === 'weapon') { leftW = l; break; }
        }
        let rightW = -1;
        for (let r = i + 1; r < BUS_SLOTS; r++) {
            if (padded[r] && getItemDef(padded[r].id)?.kind === 'weapon') { rightW = r; break; }
        }
        if (leftW >= 0 && rightW >= 0) {
            const tm = TIER_MULT[s.tier || 1] || 1;
            const oc = s.overclocked ? 1.25 : 1;
            triggerBoundSlots.add(rightW);
            triggerLinks.push({
                relaySlot: i,
                fromSlot: leftW,
                toSlot: rightW,
                type: def.triggerType,
                icd: Math.max(0.05, ((def.mod.triggerIcd || 0.16) * octarineMult) / (tm * oc)),
                relayAugments: s.augments || [],
                leftAddCrit: (def.mod.leftAddCrit || 0) * tm,
                leftMultDamage: def.mod.leftMultDamage ? (1 + (def.mod.leftMultDamage - 1) * tm) : 1,
            });
            slotLinks.push({ from: leftW, to: i, kind: 'trigger' });
            slotLinks.push({ from: i, to: rightW, kind: 'trigger' });
        } else {
            deadSlots[i] = 'PUT BETWEEN 2 GUNS';
        }
    }

    // Walk Left -> Right across Slots 0..5
    for (let i = 0; i < BUS_SLOTS; i++) {
        const s = padded[i];
        if (!s) continue;
        const def = getItemDef(s.id);
        if (!def) continue;
        const tierMult = TIER_MULT[s.tier || 1] || 1;
        const ocMult = s.overclocked ? 1.4 : 1;

        if (def.kind === 'modifier') {
            const entry = { slotIndex: i, def, tier: s.tier || 1, tierMult, ocMult, augments: s.augments || [] };
            if (def.dir === 'next') {
                // Find next weapon to the right for visual link / dead check
                let targetW = -1;
                for (let r = i + 1; r < BUS_SLOTS; r++) {
                    if (padded[r] && getItemDef(padded[r].id)?.kind === 'weapon') { targetW = r; break; }
                }
                if (targetW >= 0) {
                    nextOps.push(entry);
                    slotLinks.push({ from: i, to: targetW, kind: 'next' });
                } else {
                    deadSlots[i] = 'MOVE LEFT OF A GUN';
                }
            } else if (def.dir === 'downstream') {
                let anyRight = false;
                for (let r = i + 1; r < BUS_SLOTS; r++) {
                    if (padded[r] && getItemDef(padded[r].id)?.kind === 'weapon') {
                        anyRight = true;
                        slotLinks.push({ from: i, to: r, kind: 'downstream' });
                    }
                }
                if (anyRight) downstreamOps.push(entry);
                else deadSlots[i] = 'MOVE LEFT OF A GUN';
            } else if (def.dir === 'adjacent') {
                let anyAdj = false;
                if (i > 0 && padded[i - 1] && getItemDef(padded[i - 1].id)?.kind === 'weapon') {
                    anyAdj = true;
                    slotLinks.push({ from: i, to: i - 1, kind: 'adjacent' });
                }
                if (i < BUS_SLOTS - 1 && padded[i + 1] && getItemDef(padded[i + 1].id)?.kind === 'weapon') {
                    anyAdj = true;
                    slotLinks.push({ from: i, to: i + 1, kind: 'adjacent' });
                }
                if (!anyAdj) deadSlots[i] = 'PUT NEXT TO A GUN';
            }
            continue;
        }

        // Weapon slot! Build its compiled channel
        const st = def.stats;
        const ch = {
            slotIndex: i,
            id: def.id,
            name: def.name,
            short: def.short,
            tier: s.tier || 1,
            overclocked: !!s.overclocked,
            color: def.color,
            pattern: st.pattern,
            tags: [...def.tags],
            isTriggeredOnly: triggerBoundSlots.has(i),
            damage: st.damage * tierMult * ocMult * baseDmgMult,
            fireRate: st.fireRate * (1 + (tierMult - 1) * 0.25),
            projectiles: st.projectiles + (s.tier >= 3 ? 1 : 0),
            speed: st.speed,
            spread: st.spread,
            pierce: st.pierce || 0,
            bounces: st.bounces || 0,
            bounceRamp: st.bounceRamp || 0,
            chains: st.chains || 0,
            chainRange: st.chainRange || 0,
            homing: st.homing || 0,
            blastRadius: st.blastRadius || 0,
            vortexDuration: st.vortexDuration || 0,
            size: st.size,
            critChance: Math.min(0.95, st.critChance + baseCritAdd),
            critMult: st.critMult,
            knockback: (st.knockback || 25) * forceKbMult,
            recoil: st.recoil || 12,
            range: st.range || 750,
            shieldBypass: 0,
            echoCount: 0,
            echoDmgRatio: 0.80,
            splitMid: !!st.splitMid,
            orbital: 0,
            critVortex: false,
            movingDamage: 0,
            siphon: 1,
            executeBonus: 0,
            overkillSplash: 0,
            cluster: 0,
            magnetKill: 0,
            scrapBonus: 0,
            fireOnDash: 0,
            wrapOnce: false,
            doubleGeom: 0,
            moveSlowPenalty: 0,
            unboundRecoil: !!(chips.newtonian_thruster),
            vampiricKills: 0,
            slotRole: i === 0 ? 'BREECH' : i === BUS_SLOTS - 1 ? 'MUZZLE' : null,
        };

        // Chassis positional identity: Slot 1 Breech & Slot 6 Muzzle!
        if (i === 0) {
            ch.fireRate *= 1.20;
            ch.critChance = Math.min(0.95, ch.critChance + 0.15);
        }
        if (i === BUS_SLOTS - 1) {
            ch.size *= 1.35;
            ch.knockback *= 1.35;
            ch.damage *= 1.15;
        }
        // Smart Cyclotron Loop target (Slot 1 or first Weapon on Bus!)
        if (loopBonus && loopBonus.targetSlot === i) {
            ch.damage *= loopBonus.multDamage;
            ch.fireRate *= loopBonus.multFireRate;
            ch.projectiles += loopBonus.addProjectiles;
        }

        // Apply downstream ops + queued nextOps STRICTLY Left -> Right!
        const applyOp = (op) => {
            const m = op.def.mod;
            const scale = op.tierMult * op.ocMult;
            if (m.addProjectiles) ch.projectiles += Math.round(m.addProjectiles * (op.tier >= 2 ? 1.5 : 1));
            if (m.multProjectiles) ch.projectiles = Math.min(28, Math.round(ch.projectiles * (m.multProjectiles * (op.tier >= 3 ? 1.5 : op.tier >= 2 ? 1.25 : 1))));
            if (m.multDamage) ch.damage *= m.multDamage < 1 ? m.multDamage : (1 + (m.multDamage - 1) * scale);
            if (m.multFireRate) ch.fireRate *= m.multFireRate < 1 ? m.multFireRate : (1 + (m.multFireRate - 1) * scale);
            if (m.addSpread) ch.spread += m.addSpread;
            if (m.multSize) ch.size *= m.multSize;
            if (m.multKnockback) ch.knockback *= m.multKnockback;
            if (m.multRecoil) ch.recoil *= m.multRecoil;
            if (m.multSpeed) ch.speed *= m.multSpeed;
            if (m.addPierce) ch.pierce += Math.round(m.addPierce * (op.tier >= 2 ? 1.5 : 1));
            if (m.shieldBypass) ch.shieldBypass = Math.min(1, ch.shieldBypass + m.shieldBypass);
            if (m.echoCount) { ch.echoCount += op.tier >= 2 ? 2 : m.echoCount; ch.echoDmgRatio = m.echoDmgRatio || 0.80; }
        };

        const orderedOps = [...downstreamOps, ...nextOps].sort((a, b) => a.slotIndex - b.slotIndex);
        const inheritedAugs = [];
        for (const op of orderedOps) {
            applyOp(op);
            inheritedAugs.push(...op.augments);
        }
        nextOps.length = 0;

        // Check immediate neighbors for Resonance Bridge (←→)
        const neighbors = [i - 1, i + 1].filter(idx => idx >= 0 && idx < BUS_SLOTS);
        let adjAugCount = 0;
        for (const ni of neighbors) {
            const nb = padded[ni];
            if (!nb) continue;
            adjAugCount += (nb.augments || []).length;
            const nbDef = getItemDef(nb.id);
            if (nbDef && nbDef.dir === 'adjacent') {
                const nScale = (TIER_MULT[nb.tier || 1] || 1) * (nb.overclocked ? 1.35 : 1);
                ch.damage *= 1 + ((nbDef.mod.multDamage || 1) - 1) * nScale;
                ch.fireRate *= 1 + ((nbDef.mod.multFireRate || 1) - 1) * nScale;
                if (nbDef.mod.shareAugments) inheritedAugs.push(...(nb.augments || []));
            }
        }

        // Trigger Relay hooks
        for (const link of triggerLinks) {
            if (link.fromSlot === i) {
                ch.critChance = Math.min(0.95, ch.critChance + link.leftAddCrit);
                ch.damage *= link.leftMultDamage;
            }
            if (link.toSlot === i) {
                inheritedAugs.push(...link.relayAugments);
            }
        }

        const loopAugs = (loopBonus && loopBonus.targetSlot === i) ? loopBonus.augments : [];
        const allAugs = [...(s.augments || []), ...inheritedAugs, ...loopAugs];
        for (const aug of allAugs) applyAugmentToChannel(ch, aug, adjAugCount, activeThreats);

        ch.projectiles = Math.max(1, Math.min(28, Math.round(ch.projectiles)));
        ch.fireRate = Math.max(0.25, Math.min(24, ch.fireRate));
        ch.size = Math.max(3, Math.min(26, ch.size));
        channels.push(ch);
    }

    const totalMoveSlow = Math.min(0.35, channels.reduce((s, c) => s + c.moveSlowPenalty, 0));
    const totalScrapBonus = channels.reduce((s, c) => s + c.scrapBonus, 0);
    const unboundRecoil = !!chips.newtonian_thruster || channels.some(c => c.unboundRecoil);
    const vampiricThresholds = channels.map(c => c.vampiricKills).filter(v => v > 0);
    if (chips.heart_core) vampiricThresholds.push(Math.max(12, 24 - chips.heart_core * 4));
    const vampiricEvery = vampiricThresholds.length ? Math.min(...vampiricThresholds) : 0;

    const dps = estimateBusDps(channels, triggerLinks);
    const caliber = caliberForDps(dps.single);

    return {
        channels,
        triggerLinks,
        slotLinks,
        deadSlots,
        activeThreats: [...activeThreats],
        chips,
        unboundRecoil,
        vampiricEvery,
        dps,
        caliber,
        totalMoveSlow,
        totalScrapBonus,
    };
}

export function estimateBusDps(channels, triggerLinks) {
    let single = 0;
    let swarm = 0;
    let projPerSec = 0;
    const bySlot = {};
    const chBySlot = new Map(channels.map(c => [c.slotIndex, c]));

    const channelBurst = (c) => {
        const critAvg = 1 + c.critChance * (c.critMult - 1);
        const echoMult = 1 + c.echoCount * c.echoDmgRatio;
        const splitMult = c.splitMid ? 1.55 : 1;
        const clusterMult = c.cluster ? (1 + c.cluster * 0.28) : 1;
        const singleShot = c.damage * c.projectiles * critAvg * echoMult * splitMult * clusterMult;
        const aoeFactor = 1
            + Math.min(2.5, c.pierce * 0.35)
            + Math.min(2.0, c.chains * 0.45)
            + (c.blastRadius > 0 ? Math.min(2.5, c.blastRadius / 55) : 0)
            + Math.min(1.5, c.bounces * 0.3);
        return { singleShot, swarmShot: singleShot * aoeFactor, projs: c.projectiles * echoMult * (c.splitMid ? 2 : 1) };
    };

    for (const c of channels) {
        if (c.isTriggeredOnly) continue;
        const b = channelBurst(c);
        const sDps = b.singleShot * c.fireRate;
        const aDps = b.swarmShot * c.fireRate;
        single += sDps;
        swarm += aDps;
        projPerSec += b.projs * c.fireRate;
        bySlot[c.slotIndex] = Math.round(sDps);
    }

    // Triggered relay payloads now fire at 100% power!
    for (const link of triggerLinks) {
        const src = chBySlot.get(link.fromSlot);
        const dst = chBySlot.get(link.toSlot);
        if (!src || !dst) continue;
        const triggerRate = link.type === 'crit'
            ? Math.min(1 / link.icd, src.fireRate * src.projectiles * src.critChance)
            : Math.min(1 / link.icd, 2.2);
        const b = channelBurst(dst);
        const sDps = b.singleShot * triggerRate * 1.0;
        const aDps = b.swarmShot * triggerRate * 1.05;
        single += sDps;
        swarm += aDps;
        projPerSec += b.projs * triggerRate;
        bySlot[dst.slotIndex] = Math.round((bySlot[dst.slotIndex] || 0) + sDps);
    }

    return {
        single: Math.round(single),
        swarm: Math.round(swarm),
        projPerSec: Math.round(projPerSec * 10) / 10,
        bySlot,
    };
}

export function caliberForDps(dps) {
    if (dps >= 4500) return { label: 'OMEGA PLANET CRACKER', tier: 6, color: '#ff527a' };
    if (dps >= 2000) return { label: 'MK-V ORBITAL CANNON',  tier: 5, color: '#ffd147' };
    if (dps >= 900)  return { label: 'MK-IV SIEGE BATTERY',  tier: 4, color: '#d96bff' };
    if (dps >= 380)  return { label: 'MK-III HEAVY LANCE',   tier: 3, color: '#38a8ff' };
    if (dps >= 160)  return { label: 'MK-II ASSAULT RIG',    tier: 2, color: '#52ffb8' };
    return { label: 'MK-I VECTOR CARBINES', tier: 1, color: '#8ea8b3' };
}

/**
 * 1-Tap Auto-Sort Optimizer!
 * Evaluates all distinct permutations of the 6 slots (at most 720 -> <3ms)
 * and finds the mathematically strongest Left->Right arrangement!
 */
export function autoOptimizeBus(slots, metaBonuses = {}, shipChips = []) {
    const items = Array.from({ length: BUS_SLOTS }, (_, i) => slots[i] || null);
    const nonNull = items.filter(Boolean);
    if (nonNull.length <= 1) return items;

    let bestOrder = items.slice();
    let bestScore = -1;
    const seen = new Set();

    const evalArr = (arr) => {
        const key = arr.map(s => (s ? `${s.id}:${s.tier}:${s.overclocked ? 1 : 0}:${s.augments.length}` : '_')).join('|');
        if (seen.has(key)) return;
        seen.add(key);
        const c = compileFiringBus(arr, metaBonuses, shipChips);
        const deadPenalty = Object.keys(c.deadSlots).length * 25;
        const score = c.dps.single + c.dps.swarm * 0.22 - deadPenalty;
        if (score > bestScore) {
            bestScore = score;
            bestOrder = arr.slice();
        }
    };

    const used = new Array(BUS_SLOTS).fill(false);
    const cur = new Array(BUS_SLOTS);
    const permute = (depth) => {
        if (depth === BUS_SLOTS) {
            evalArr(cur);
            return;
        }
        const triedNull = { done: false };
        for (let i = 0; i < BUS_SLOTS; i++) {
            if (used[i]) continue;
            if (items[i] === null) {
                if (triedNull.done) continue;
                triedNull.done = true;
            }
            used[i] = true;
            cur[depth] = items[i];
            permute(depth + 1);
            used[i] = false;
        }
    };
    permute(0);
    return bestOrder;
}

/**
 * Preview exact DPS delta if a player buys/drafts a Weapon/Modifier (auto-merges or places in best slot!).
 */
export function previewItemDelta(slots, itemId, metaBonuses = {}, shipChips = []) {
    const before = compileFiringBus(slots, metaBonuses, shipChips).dps.single;
    const clone = slots.map(s => (s ? { ...s, augments: (s.augments || []).map(a => ({ ...a })) } : null));
    const mergeIdx = findMergeTarget(clone, itemId);
    if (mergeIdx >= 0) {
        mergeIntoSlot(clone, mergeIdx);
    } else {
        const emptyIdx = clone.findIndex(s => s === null);
        if (emptyIdx < 0) return { before, after: before, pct: 0, full: true };
        clone[emptyIdx] = makeItemInstance(itemId);
    }
    // Check optimal placement so preview shows true potential!
    const best = autoOptimizeBus(clone, metaBonuses, shipChips);
    const after = compileFiringBus(best, metaBonuses, shipChips).dps.single;
    const pct = before > 0 ? Math.round(((after - before) / before) * 100) : 100;
    return { before, after, pct, full: false, isMerge: mergeIdx >= 0 };
}

/** Preview best DPS delta if an Augment is socketed into an available slot. */
export function previewAugmentDelta(slots, aug, metaBonuses = {}, shipChips = []) {
    const before = compileFiringBus(slots, metaBonuses, shipChips).dps.single;
    let bestAfter = before;
    for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s || s.augments.length >= s.sockets) continue;
        const clone = slots.map(sl => (sl ? { ...sl, augments: (sl.augments || []).map(a => ({ ...a })) } : null));
        clone[i].augments.push({ ...aug });
        const after = compileFiringBus(clone, metaBonuses, shipChips).dps.single;
        if (after > bestAfter) bestAfter = after;
    }
    const pct = before > 0 ? Math.round(((bestAfter - before) / before) * 100) : 0;
    return { before, after: bestAfter, pct };
}
