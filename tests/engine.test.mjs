import test from 'node:test';
import assert from 'node:assert/strict';

import {
    CARDS, TAGS, CHASSIS, ENEMIES, BOSSES, DEVIL_CURSES, getCardDef,
} from '../src/catalog.js';
import {
    dailySeed, dailyNumber, encodeGunBlueprint, decodeGunBlueprint,
} from '../src/prng.js';
import {
    makeCell, compileRig, autoAlignRig, previewDraftCard,
} from '../src/gun-engine.js';
import {
    initialTelemetry, buildArchitectPlan, rollArcheroDraft, rollRandomEvent,
} from '../src/architect.js';
import { ArenaSim } from '../src/sim.js';

test('Catalog integrity: all 37 cards, 3 rows, 5 tags, 4 chassis, enemies, bosses valid', () => {
    assert.ok(CARDS.length >= 36);
    for (const c of CARDS) {
        assert.ok(c.row >= 0 && c.row <= 2, `Card ${c.id} has valid row`);
        assert.ok(TAGS[c.tag], `Card ${c.id} has valid tag ${c.tag}`);
    }
    for (const ch of CHASSIS) {
        assert.equal(ch.starterGrid.length, 3);
        for (const row of ch.starterGrid) {
            assert.equal(row.length, 3);
            for (const cell of row) {
                if (cell) assert.ok(getCardDef(cell.id), `Invalid starter card ${cell.id}`);
            }
        }
    }
    assert.ok(ENEMIES.flanker && ENEMIES.curtain);
    assert.ok(BOSSES[1] && BOSSES[2] && BOSSES[3]);
    assert.ok(DEVIL_CURSES.length >= 4);
});

test('Archero-2 Act 1 -> 2 -> 3 Rarity Gating prevents Wave 1-2 game-breaking', () => {
    const startGrid = CHASSIS[0].starterGrid;
    for (let i = 0; i < 15; i++) {
        const act1 = rollArcheroDraft(`seed-${i}`, `1-${i}`, 1, startGrid, {});
        assert.equal(act1.length, 3);
        assert.equal(getCardDef(act1[0].id).row, 0, 'Card 1 is Row 0 GUN');
        assert.equal(getCardDef(act1[1].id).row, 1, 'Card 2 is Row 1 SHIP');
        assert.equal(getCardDef(act1[2].id).row, 2, 'Card 3 is Row 2 AUX');
        for (const p of act1) {
            const r = getCardDef(p.id).rarity;
            assert.ok(r === 'fine' || r === 'rare', `Act 1 draft must stay Fine/Rare (got ${p.id}:${r})`);
        }
    }

    // Trade-off check: Diagonal Fan reduces mainDmgMult but preserves elementalAtk!
    const base = compileRig([[makeCell('pulse_rifle'), null, null], [null, null, null], [null, null, null]]);
    const diag = compileRig([[makeCell('pulse_rifle'), makeCell('diagonal_fan'), makeCell('chain_bolt')], [null, null, null], [null, null, null]]);
    assert.ok(diag.channels[0].mainDmgMult < 1.0, 'Diagonal Fan carries main-bullet DMG trade-off');
    assert.ok(diag.channels[0].elementalAtk >= base.channels[0].elementalAtk, 'Elemental On-Hit ignores bullet trade-off penalty');
});

test('Vertical Column Tag Resonance & 216-Permutation Auto-Aligner', () => {
    // Bolt cards placed in DIFFERENT columns -> 0 column links
    const unaligned = [
        [makeCell('pulse_rifle'), null, makeCell('chain_bolt')],
        [makeCell('vector_thrusters'), makeCell('reflector_mail'), null],
        [makeCell('bolt_orbs'), null, null],
    ];
    const before = compileRig(unaligned);
    assert.equal(before.activeTagTier.bolt, 0);

    // Auto-Align lines up all 3 BOLT cards into a single OVERDRIVE column!
    const aligned = autoAlignRig(unaligned);
    const after = compileRig(aligned);
    assert.ok(after.columns.length >= 1, 'Auto-Align discovers vertical column link');
    assert.equal(after.activeTagTier.bolt, 3, 'All 3 Bolt cards align into Storm Overdrive (Tier 3)!');
    assert.ok(after.dps.single > before.dps.single);

    const prev = previewDraftCard(unaligned, 'bolt_orbs');
    assert.equal(prev.mode, 'upgrade');
});

test('Random Special Events: Devil, Angel, Valkyrie, Overdrive Forge', () => {
    const g = CHASSIS[0].starterGrid;
    const bossFlawless = rollRandomEvent('ev-seed', '1-3-B', 1, 3, true, 0, 3, 3, g, [], 1, {});
    assert.equal(bossFlawless.kind, 'devil', 'Flawless Boss guarantees Devil Deal');
    assert.equal(bossFlawless.offerCard.stamp, 'devil');

    const bossHurt = rollRandomEvent('ev-seed', '1-3-B', 1, 3, true, 1, 2, 3, g, [], 1, {});
    assert.equal(bossHurt.kind, 'valkyrie');

    const seenKinds = new Set();
    for (let i = 0; i < 40; i++) {
        const ev = rollRandomEvent(`rand-${i}`, `2-${i}`, 2, 1, false, i % 2, 2, 3, g, ['shields'], 1, {});
        if (ev) seenKinds.add(ev.kind);
    }
    assert.ok(seenKinds.has('devil') && seenKinds.has('angel') && seenKinds.has('valkyrie') && seenKinds.has('forge'),
        `All 4 random event rooms should appear (saw: ${[...seenKinds].join(', ')})`);
});

test('3x3 #gun= Blueprint codec round-trips levels and Gold/Devil stamps', () => {
    const grid = [
        [makeCell('energy_beam', 2, 'devil'), makeCell('diagonal_fan', 3), makeCell('tracking_eye', 1, 'gold')],
        [makeCell('recoil_surf_jet', 2), null, makeCell('sacred_aegis', 1)],
        [makeCell('circle_web', 1), makeCell('beam_strike', 2), null],
    ];
    const code = encodeGunBlueprint(grid, 'oracle');
    const decoded = decodeGunBlueprint(code);
    assert.ok(decoded);
    assert.equal(decoded.chassisId, 'oracle');
    assert.equal(decoded.grid[0][0].id, 'energy_beam');
    assert.equal(decoded.grid[0][0].level, 2);
    assert.equal(decoded.grid[0][0].stamp, 'devil');
    assert.equal(decoded.grid[0][2].stamp, 'gold');
    assert.equal(decoded.grid[2][1].id, 'beam_strike');
});

test('All 9 waves have achievable 3-star quotas and deterministic Daily seeding', () => {
    const seed = dailySeed('2026-12-18');
    assert.equal(dailyNumber('2026-12-18'), 1);
    const grid = CHASSIS[0].starterGrid;
    for (let act = 1; act <= 3; act++) {
        for (let w = 1; w <= 3; w++) {
            const plan = buildArchitectPlan(seed, act, w, false, grid, initialTelemetry(), 1, []);
            assert.ok(plan.spawns.length >= 30);
            assert.ok(plan.cfg.quota <= plan.spawns.length);
            assert.ok(plan.counterShare <= 35);
        }
    }
});

test('Headless ArenaSim v3.0 simulates Orbs+Web, Strikes+Beams, Meteors, Drones, Move, Revive & Bosses', () => {
    const rigGrid = [
        [makeCell('recoil_cannon', 2), makeCell('diagonal_fan', 2), makeCell('chain_bolt', 2)],
        [makeCell('recoil_surf_jet', 1), makeCell('fiery_trail', 1), makeCell('sacred_aegis', 1)],
        [makeCell('circle_web', 1), makeCell('beam_strike', 1), makeCell('super_meteor', 1)],
    ];
    const plan = buildArchitectPlan('v3-sim', 1, 1, false, rigGrid, initialTelemetry(), 1, ['shields']);
    const sim = new ArenaSim({ width: 1200, height: 800, testRange: false });
    sim.startWave({ rigGrid, chassisId: 'recoiler', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, devilCurses: ['shields'], plan });

    assert.ok(sim.orbs.length >= 2, 'Circle Web spawns orbiting spheres');
    assert.equal(sim.player.revivesLeft, 1, 'Sacred Aegis grants 1 Revive');
    assert.equal(sim.triggerDash(1, 0), true);

    for (let i = 0; i < 180; i++) {
        sim.step(1 / 60, { moveX: 0.4, moveY: 0.2, firing: true, hasManualAim: false });
    }
    assert.ok(sim.bullets.length > 0 || sim.kills > 0);
    assert.ok(sim.meteors.length > 0 || sim.strikes.length > 0 || sim.firePatches.length > 0, 'Row 2/3 engines actively spawn');

    // Boss 2 Twin Core split check
    const boss2Plan = buildArchitectPlan('v3-b2', 2, 3, true, rigGrid, initialTelemetry(), 1, []);
    const b2 = new ArenaSim({ width: 1200, height: 800, testRange: false });
    b2.startWave({ rigGrid, chassisId: 'vanguard', hull: 3, maxHull: 3, overdrive: 1, metaBonuses: {}, devilCurses: [], plan: boss2Plan });
    b2._damageBoss(b2.boss.maxHp * 0.5, 0, true, b2.boss.x, b2.boss.y);
    assert.equal(b2.boss.phase, 2);
    assert.equal(b2.boss.splitActive, true);
});
