import test from 'node:test';
import assert from 'node:assert/strict';

import {
    WEAPONS, MODIFIERS, AUGMENTS, MYTHIC_RECIPES, CHASSIS, ENEMIES, BOSSES,
} from '../src/catalog.js';
import {
    dailySeed, dailyNumber, encodeGunBlueprint, decodeGunBlueprint,
} from '../src/prng.js';
import {
    makeItemInstance, findMergeTarget, mergeIntoSlot,
    availableMythicRecipes, forgeMythic, applySocketTool, compileFiringBus,
} from '../src/gun-engine.js';
import {
    initialTelemetry, buildArchitectPlan, rollShopStock, rollBossDraft,
} from '../src/architect.js';
import { ArenaSim } from '../src/sim.js';

test('Catalog integrity: all mythic recipes and starter chassis reference valid IDs', () => {
    const itemIds = new Set([...WEAPONS, ...MODIFIERS].map(x => x.id));
    const augIds = new Set(AUGMENTS.map(a => a.id));
    for (const r of MYTHIC_RECIPES) {
        assert.ok(itemIds.has(r.a), `Missing recipe A: ${r.a}`);
        assert.ok(itemIds.has(r.b), `Missing recipe B: ${r.b}`);
        assert.ok(itemIds.has(r.result), `Missing recipe result: ${r.result}`);
    }
    for (const ch of CHASSIS) {
        assert.equal(ch.starter.length, 6, `${ch.id} starter must have 6 slots`);
        for (const s of ch.starter) {
            if (!s) continue;
            assert.ok(itemIds.has(s.id), `Invalid starter item ${s.id}`);
            for (const a of (s.augments || [])) {
                assert.ok(augIds.has(a.id), `Invalid starter augment ${a.id}`);
            }
        }
    }
    assert.ok(Object.keys(ENEMIES).length >= 12);
    assert.ok(BOSSES[1] && BOSSES[2] && BOSSES[3]);
});

test('Left-to-Right Firing Bus ordering: (1 + 2) * 2 = 6 vs (1 * 2) + 2 = 4', () => {
    const optimal = compileFiringBus([
        makeItemInstance('twin_feed'),
        makeItemInstance('splitter_prism'),
        makeItemInstance('rail_lance'),
        null, null, null,
    ]);
    const suboptimal = compileFiringBus([
        makeItemInstance('splitter_prism'),
        makeItemInstance('twin_feed'),
        makeItemInstance('rail_lance'),
        null, null, null,
    ]);
    assert.equal(optimal.channels[0].projectiles, 6);
    assert.equal(suboptimal.channels[0].projectiles, 4);
    assert.ok(optimal.dps.single > suboptimal.dps.single, 'Additive-before-multiplicative must yield strictly higher DPS');
});

test('Slot 1 Breech and Slot 6 Muzzle positional bonuses apply correctly', () => {
    const mid = compileFiringBus([null, null, makeItemInstance('pulse_vulcan'), null, null, null]).channels[0];
    const breech = compileFiringBus([makeItemInstance('pulse_vulcan'), null, null, null, null, null]).channels[0];
    const muzzle = compileFiringBus([null, null, null, null, null, makeItemInstance('pulse_vulcan')]).channels[0];

    assert.ok(breech.fireRate > mid.fireRate * 1.19, 'Slot 1 Breech grants +20% ROF');
    assert.ok(breech.critChance > mid.critChance + 0.14, 'Slot 1 Breech grants +15% Crit');
    assert.ok(muzzle.size > mid.size * 1.34, 'Slot 6 Muzzle grants +35% Size');
    assert.ok(muzzle.damage > mid.damage * 1.14, 'Slot 6 Muzzle grants +15% DMG');
});

test('Cyclotron Loop in Slot 6 feeds damage, fire rate, projectiles, and augments back to Slot 1', () => {
    const base = compileFiringBus([makeItemInstance('pulse_vulcan'), null, null, null, null, null]);
    const looped = compileFiringBus([
        makeItemInstance('pulse_vulcan'),
        null, null, null, null,
        makeItemInstance('cyclotron_conduit', { augments: [{ id: 'ricochet_ramp', rarity: 'rare' }] }),
    ]);
    assert.ok(looped.channels[0].damage > base.channels[0].damage * 1.4);
    assert.ok(looped.channels[0].fireRate > base.channels[0].fireRate * 1.3);
    assert.equal(looped.channels[0].projectiles, base.channels[0].projectiles + 1);
    assert.ok(looped.channels[0].bounces >= 2, 'Loop should forward its socketed augments to Slot 1');
});

test('Resonance Bridge buffs both neighbors and shares its augments', () => {
    const slots = [
        makeItemInstance('pulse_vulcan'),
        makeItemInstance('resonance_bridge', { augments: [{ id: 'homing_gyro', rarity: 'uncommon' }] }),
        makeItemInstance('rail_lance'),
        null, null, null,
    ];
    const res = compileFiringBus(slots);
    assert.equal(res.channels.length, 2);
    assert.ok(res.channels[0].homing > 0, 'Left neighbor inherits bridge augment');
    assert.ok(res.channels[1].homing > 0, 'Right neighbor inherits bridge augment');
});

test('Crit Relay binds left weapon to trigger right weapon', () => {
    const res = compileFiringBus([
        makeItemInstance('prism_beam'),
        makeItemInstance('crit_relay'),
        makeItemInstance('singularity_mortar'),
        null, null, null,
    ]);
    assert.equal(res.triggerLinks.length, 1);
    assert.equal(res.triggerLinks[0].fromSlot, 0);
    assert.equal(res.triggerLinks[0].toSlot, 2);
    assert.equal(res.channels[0].isTriggeredOnly, false);
    assert.equal(res.channels[1].isTriggeredOnly, true);
    assert.ok(res.dps.bySlot[2] > 0, 'Triggered weapon should contribute to DPS estimate');
});

test('Duplicate Tier Merging upgrades Tier I -> II -> III and caps at 3', () => {
    const slots = [makeItemInstance('pulse_vulcan'), null, null, null, null, null];
    const idx = findMergeTarget(slots, 'pulse_vulcan');
    assert.equal(idx, 0);
    assert.equal(mergeIntoSlot(slots, idx), true);
    assert.equal(slots[0].tier, 2);
    assert.equal(slots[0].sockets, 2);
    assert.equal(mergeIntoSlot(slots, idx), true);
    assert.equal(slots[0].tier, 3);
    assert.equal(findMergeTarget(slots, 'pulse_vulcan'), -1, 'Tier III cannot merge further');
});

test('Mythic Weapon Forging combines two items, keeps augments, and overflows extras to tray', () => {
    const slots = [
        makeItemInstance('rail_lance', { sockets: 3, augments: [{ id: 'ricochet_ramp', rarity: 'common' }, { id: 'homing_gyro', rarity: 'rare' }, { id: 'cluster_payload', rarity: 'uncommon' }] }),
        makeItemInstance('arc_coil', { sockets: 2, augments: [{ id: 'bifurcation', rarity: 'rare' }, { id: 'greedy_barrel', rarity: 'common' }] }),
        null, null, null, null,
    ];
    const tray = [];
    const recipes = availableMythicRecipes(slots);
    assert.equal(recipes.length, 1);
    assert.equal(recipes[0].result, 'thunderbolt_siege');
    assert.equal(forgeMythic(slots, recipes[0], tray), true);
    assert.equal(slots[0].id, 'thunderbolt_siege');
    assert.equal(slots[0].sockets, 4);
    assert.equal(slots[0].augments.length, 4);
    assert.equal(slots[1], null);
    assert.equal(tray.length, 1, '5th augment spills safely into tray');
});

test('Socket Tools: Upgrader, Duplicator, Purifier, Extractor', () => {
    const slots = [
        makeItemInstance('pulse_vulcan', {
            sockets: 3,
            augments: [
                { id: 'ricochet_ramp', rarity: 'common', purified: false },
                { id: 'thruster_recoil', rarity: 'corrupted', purified: false },
            ],
        }),
        null, null, null, null, null,
    ];
    const tray = [];
    assert.equal(applySocketTool('upgrader', slots, 0, 0, tray).ok, true);
    assert.equal(slots[0].augments[0].rarity, 'uncommon');
    assert.equal(applySocketTool('duplicator', slots, 0, 0, tray).ok, true);
    assert.equal(tray.length, 1);
    assert.equal(applySocketTool('purifier', slots, 0, 1, tray).ok, true);
    assert.equal(slots[0].augments[1].purified, true);
    assert.equal(applySocketTool('extractor', slots, 0, 0, tray).ok, true);
    assert.equal(slots[0].augments.length, 0);
    assert.equal(tray.length, 3);
});

test('#gun= Blueprint codec round-trips cleanly', () => {
    const slots = [
        makeItemInstance('twin_feed', { tier: 2, sockets: 2, overclocked: true, augments: [{ id: 'homing_gyro', rarity: 'rare', purified: false }] }),
        makeItemInstance('pulse_vulcan', { tier: 3, sockets: 3 }),
        null, null, null,
        makeItemInstance('cyclotron_conduit'),
    ];
    const code = encodeGunBlueprint(slots, 'weaver');
    const decoded = decodeGunBlueprint(code);
    assert.ok(decoded);
    assert.equal(decoded.chassisId, 'weaver');
    assert.equal(decoded.slots[0].id, 'twin_feed');
    assert.equal(decoded.slots[0].tier, 2);
    assert.equal(decoded.slots[0].overclocked, true);
    assert.equal(decoded.slots[0].augments[0].rarity, 'rare');
    assert.equal(decoded.slots[5].id, 'cyclotron_conduit');
});

test('Adaptive Architect respects 35% counter cap, Mercy Breather, and deterministic Daily seeding', () => {
    const seed = dailySeed('2026-12-18');
    assert.equal(dailyNumber('2026-12-18'), 1);
    const slots = [makeItemInstance('twin_feed'), makeItemInstance('pulse_vulcan'), null, null, null, null];

    const planA = buildArchitectPlan(seed, 3, 2, false, slots, initialTelemetry(), 1);
    const planB = buildArchitectPlan(seed, 3, 2, false, slots, initialTelemetry(), 1);
    assert.deepEqual(planA.spawns, planB.spawns, 'Same daily seed produces identical wave spawns');
    assert.ok(planA.counterShare <= 35, `Tier 1 counter share (${planA.counterShare}%) must stay <= 35%`);

    const hurtTel = { ...initialTelemetry(), lastHullLost: 1 };
    const mercyPlan = buildArchitectPlan(seed, 3, 2, false, slots, hurtTel, 1);
    assert.equal(mercyPlan.mercyActive, true);
    assert.ok(mercyPlan.counterShare < planA.counterShare, 'Mercy Breather reduces counter pressure after Hull damage');

    const shop1 = rollShopStock(seed, '1-1', 0, 1, 1, {});
    assert.equal(shop1.items.length, 4);
    assert.equal(shop1.items[0].kind, 'weapon', 'Shop 1-1 guarantees an affordable weapon');
    assert.equal(shop1.items[1].kind, 'modifier', 'Shop 1-1 guarantees an affordable modifier');
    assert.equal(rollBossDraft(seed, 1, 1).length, 3);
});

test('Headless ArenaSim runs Wave 1-1 and Boss 1 cleanly without DOM', () => {
    const slots = [makeItemInstance('twin_feed'), makeItemInstance('pulse_vulcan'), null, null, null, null];
    const plan = buildArchitectPlan('sim-test', 1, 1, false, slots, initialTelemetry(), 1);
    const sim = new ArenaSim({ width: 1200, height: 800, testRange: false });
    sim.startWave({ slots, chassisId: 'vanguard', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, plan });

    for (let i = 0; i < 180; i++) {
        sim.step(1 / 60, { moveX: 0.5, moveY: 0.2, firing: true, hasManualAim: false });
    }
    assert.ok(sim.bullets.length > 0 || sim.kills > 0, 'Weapons fire projectiles in combat');
    assert.equal(sim.triggerDash(1, 0), true);
    assert.equal(sim.triggerOverdrive(), true);

    const res = sim.waveResult();
    assert.ok(res.totalScrap > 0);
    assert.equal(res.damageBySlot.length, 6);

    // Boss 1 headless test
    const bossPlan = buildArchitectPlan('sim-test', 1, 3, true, slots, initialTelemetry(), 1);
    const bSim = new ArenaSim({ width: 1200, height: 800, testRange: false });
    bSim.startWave({ slots, chassisId: 'vanguard', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, plan: bossPlan });
    assert.ok(bSim.boss && bSim.boss.id === 'prism_warden');
    for (let i = 0; i < 60; i++) bSim.step(1 / 60, { moveX: 0, moveY: 0, firing: true, hasManualAim: false });
    assert.ok(bSim.boss.hp < bSim.boss.maxHp, 'Player weapon damages Act 1 Boss');
});
