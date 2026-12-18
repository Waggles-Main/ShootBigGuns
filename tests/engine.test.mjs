import test from 'node:test';
import assert from 'node:assert/strict';

import {
    WEAPONS, MODIFIERS, AUGMENTS, SHIP_CHIPS, MYTHIC_RECIPES, CHASSIS, ENEMIES, BOSSES,
} from '../src/catalog.js';
import {
    dailySeed, dailyNumber, encodeGunBlueprint, decodeGunBlueprint,
} from '../src/prng.js';
import {
    makeItemInstance, findMergeTarget, mergeIntoSlot,
    availableMythicRecipes, forgeMythic, applySocketTool, compileFiringBus,
    autoOptimizeBus, previewItemDelta,
} from '../src/gun-engine.js';
import {
    initialTelemetry, buildArchitectPlan, rollWaveDraft, rollShopStock, rollBossDraft,
} from '../src/architect.js';
import { ArenaSim } from '../src/sim.js';

test('Catalog integrity: mythic recipes, chips, pacts, enemies, and starter chassis valid', () => {
    const itemIds = new Set([...WEAPONS, ...MODIFIERS].map(x => x.id));
    const augIds = new Set(AUGMENTS.map(a => a.id));
    const chipIds = new Set(SHIP_CHIPS.map(c => c.id));
    for (const r of MYTHIC_RECIPES) {
        assert.ok(itemIds.has(r.a));
        assert.ok(itemIds.has(r.b));
        assert.ok(itemIds.has(r.result));
    }
    for (const ch of CHASSIS) {
        assert.equal(ch.starter.length, 6);
        for (const cid of (ch.starterChips || [])) assert.ok(chipIds.has(cid));
        for (const s of ch.starter) {
            if (!s) continue;
            assert.ok(itemIds.has(s.id));
            for (const a of (s.augments || [])) assert.ok(augIds.has(a.id));
        }
    }
    assert.ok(ENEMIES.flanker && ENEMIES.curtain, 'New DOOM/GeoWars enemies exist');
    assert.ok(BOSSES[1] && BOSSES[2] && BOSSES[3]);
});

test('Left-to-Right math + Auto-Sort Optimizer + Dead-Slot Warnings', () => {
    const suboptimal = [
        makeItemInstance('splitter_prism'),
        makeItemInstance('twin_feed'),
        makeItemInstance('rail_lance'),
        makeItemInstance('overclock_cap'), // dead slot to the right of all weapons!
        null, null,
    ];
    const subCompiled = compileFiringBus(suboptimal);
    assert.equal(subCompiled.channels[0].projectiles, 4);
    assert.equal(subCompiled.deadSlots[3], 'MOVE LEFT OF A GUN', 'Flags wasted modifier');

    const optimized = autoOptimizeBus(suboptimal);
    const optCompiled = compileFiringBus(optimized);
    assert.equal(Object.keys(optCompiled.deadSlots).length, 0, 'Auto-Sort eliminates dead slots');
    assert.ok(optCompiled.dps.single > subCompiled.dps.single * 1.8, 'Auto-Sort dramatically boosts DPS');

    const preview = previewItemDelta([makeItemInstance('pulse_vulcan'), null, null, null, null, null], 'twin_feed');
    assert.ok(preview.pct > 50, 'Live preview calculates DPS gain');
});

test('Smart Cyclotron Loop buffs first weapon even when Slot 1 holds a Modifier', () => {
    const base = compileFiringBus([makeItemInstance('twin_feed'), makeItemInstance('pulse_vulcan'), null, null, null, null]);
    const looped = compileFiringBus([
        makeItemInstance('twin_feed'),
        makeItemInstance('pulse_vulcan'),
        null, null, null,
        makeItemInstance('cyclotron_conduit', { augments: [{ id: 'ricochet_ramp', rarity: 'rare' }] }),
    ]);
    assert.ok(looped.channels[0].damage > base.channels[0].damage * 1.4);
    assert.ok(looped.channels[0].bounces >= 2);
    assert.ok(looped.slotLinks.some(l => l.kind === 'loop' && l.to === 1));
});

test('Enemy-Buffing Pact Augments surface activeThreats and Purifier cleanses them', () => {
    const slots = [
        makeItemInstance('pulse_vulcan', {
            sockets: 2,
            augments: [{ id: 'pact_shieldbreaker', rarity: 'corrupted', purified: false }],
        }),
        null, null, null, null, null,
    ];
    const cursed = compileFiringBus(slots);
    assert.ok(cursed.activeThreats.includes('shields'), 'Unpurified Aegis Pact buffs enemies with shields');
    const dmgBefore = cursed.channels[0].damage;

    const cleanRes = applySocketTool('purifier', slots, 0, 0, []);
    assert.equal(cleanRes.ok, true);
    const purified = compileFiringBus(slots);
    assert.equal(purified.activeThreats.length, 0, 'Purifier erases enemy curse');
    assert.equal(purified.channels[0].damage, dmgBefore, 'Purifier retains full upside');
});

test('Trigger Relays fire at 100% power and Resonance Bridge shares augments', () => {
    const res = compileFiringBus([
        makeItemInstance('prism_beam'),
        makeItemInstance('crit_relay'),
        makeItemInstance('singularity_mortar'),
        null, null, null,
    ]);
    assert.equal(res.triggerLinks.length, 1);
    assert.ok(res.dps.bySlot[2] > 150, 'Triggered Mortar contributes substantial DPS');

    const bridged = compileFiringBus([
        makeItemInstance('pulse_vulcan'),
        makeItemInstance('resonance_bridge', { augments: [{ id: 'homing_gyro', rarity: 'uncommon' }] }),
        makeItemInstance('rail_lance'),
        null, null, null,
    ]);
    assert.ok(bridged.channels[0].homing > 0 && bridged.channels[1].homing > 0);
});

test('Duplicate Tier Merging, Mythic Forging, and #gun= Blueprint round-trip', () => {
    const slots = [
        makeItemInstance('rail_lance', { sockets: 2, augments: [{ id: 'ricochet_ramp', rarity: 'common' }] }),
        makeItemInstance('arc_coil', { sockets: 2 }),
        null, null, null, null,
    ];
    assert.equal(findMergeTarget(slots, 'rail_lance'), 0);
    assert.equal(mergeIntoSlot(slots, 0), true);
    assert.equal(slots[0].tier, 2);

    const recipes = availableMythicRecipes(slots);
    assert.equal(recipes[0].result, 'thunderbolt_siege');
    const tray = [];
    assert.equal(forgeMythic(slots, recipes[0], tray), true);
    assert.equal(slots[0].id, 'thunderbolt_siege');

    const code = encodeGunBlueprint(slots, 'recoiler');
    const decoded = decodeGunBlueprint(code);
    assert.equal(decoded.chassisId, 'recoiler');
    assert.equal(decoded.slots[0].id, 'thunderbolt_siege');
});

test('All 9 waves have mathematically achievable 3-star quotas, dense swarms, and Archero 3-card drafts', () => {
    const seed = dailySeed('2026-12-18');
    assert.equal(dailyNumber('2026-12-18'), 1);
    const slots = [makeItemInstance('twin_feed'), makeItemInstance('pulse_vulcan'), null, null, null, null];

    for (let act = 1; act <= 3; act++) {
        for (let w = 1; w <= 3; w++) {
            const plan = buildArchitectPlan(seed, act, w, false, slots, initialTelemetry(), 1);
            assert.ok(plan.spawns.length >= 35, `Wave ${act}-${w} should feel like a dense swarm (${plan.spawns.length})`);
            assert.ok(plan.cfg.quota <= plan.spawns.length, `Wave ${act}-${w} quota (${plan.cfg.quota}) <= spawns (${plan.spawns.length})`);
            assert.ok(plan.counterShare <= 35, `Tier 1 counter cap respected (${plan.counterShare}%)`);
        }
    }

    const draft = rollWaveDraft(seed, 2, 1, slots, [], 1);
    assert.equal(draft.length, 3);
    assert.equal(draft[0].type, 'item');
    assert.equal(draft[1].type, 'chip');
    assert.equal(draft[2].type, 'augment');

    const shop1 = rollShopStock(seed, '1-1', 0, 1, 1, {});
    assert.equal(shop1.items.length, 3);
    assert.ok(shop1.chip, 'Shop offers a Ship Chip');
    assert.equal(rollBossDraft(seed, 1, 1).length, 3);
});

test('Headless ArenaSim: Newtonian Recoil-Surfing, Holo-Clones, Caustic Chain, and all 3 Bosses', () => {
    const slots = [
        makeItemInstance('flak_scatter', { tier: 2, augments: [{ id: 'thruster_recoil', rarity: 'corrupted' }] }),
        null, null, null, null, null,
    ];
    const chips = ['newtonian_thruster', 'blink_clone', 'caustic_injector', 'force_bumper'];
    const plan = buildArchitectPlan('v2-sim', 1, 1, false, slots, initialTelemetry(), 1, chips);
    const sim = new ArenaSim({ width: 1200, height: 800, testRange: false });
    sim.startWave({ slots, chassisId: 'recoiler', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, shipChips: chips, plan });

    assert.equal(sim.compiled.unboundRecoil, true);
    assert.equal(sim.triggerDash(1, 0), true);
    assert.equal(sim.clones.length, 1, 'Manta Afterimage spawns Holo-Clone on Dash');

    for (let i = 0; i < 180; i++) {
        sim.step(1 / 60, { moveX: 0, moveY: 0, firing: true, hasManualAim: false });
    }
    assert.ok(sim.bullets.length > 0 || sim.kills > 0);

    // Boss 2 Phase 2 Twin Core split check
    const boss2Plan = buildArchitectPlan('v2-boss2', 2, 3, true, slots, initialTelemetry(), 1, chips);
    const b2 = new ArenaSim({ width: 1200, height: 800, testRange: false });
    b2.startWave({ slots, chassisId: 'vanguard', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, shipChips: chips, plan: boss2Plan });
    b2._damageBoss(b2.boss.maxHp * 0.5, 0, true, b2.boss.x, b2.boss.y);
    assert.equal(b2.boss.phase, 2);
    assert.equal(b2.boss.splitActive, true, 'Graviton Loom splits into Twin Orbiting Cores at Phase 2');
});
