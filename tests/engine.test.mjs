import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    ROOM_W, ROOM_H, WALL_T, DOOR_X, DOOR_W,
    hasLineOfSight, checkBulletSolidHit, resolveCircleObstacles, raycastSolidWall,
} from '../src/rooms.js';
import {
    WEAPONS, SKILLS, computeHeroStats, rollSkillDraft,
} from '../src/skills.js';
import { ArcheroSim, BOSS_DEFS } from '../src/sim.js';

// ==================== 1. ROOM GEOMETRY & LINE OF SIGHT ====================
test('rooms.js: solid walls block LOS while neon pits allow shots over', () => {
    const wallObs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'wall' }];
    const pitObs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'pit' }];

    assert.equal(hasLineOfSight(240, 500, 240, 150, wallObs), false, 'solid wall must block LOS');
    assert.equal(hasLineOfSight(240, 500, 240, 150, pitObs), true, 'neon pit must NOT block LOS');

    const hit = raycastSolidWall(240, 500, -Math.PI * 0.5, 600, wallObs);
    assert.ok(hit.y >= 355 && hit.y <= 375, `laser raycast should stop at bottom edge of wall (got y=${hit.y})`);
});

test('rooms.js: checkBulletSolidHit returns exact reflection normals for walls & borders', () => {
    const obs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'wall' }];
    // Approaching from left into wall
    const leftHit = checkBulletSolidHit(198, 330, 185, 330, 5, obs);
    assert.equal(leftHit.hit, true);
    assert.equal(leftHit.nx, -1);
    assert.equal(leftHit.ny, 0);

    // Hitting top outer border
    const topHit = checkBulletSolidHit(260, WALL_T + 2, 260, WALL_T + 14, 5, []);
    assert.equal(topHit.hit, true);
    assert.equal(topHit.nx, 0);
    assert.equal(topHit.ny, 1);
});

test('rooms.js: resolveCircleObstacles unlocks top Exit Door lane only when allowDoorExit is true', () => {
    const entClosed = { x: DOOR_X + DOOR_W * 0.5, y: 10, radius: 14 };
    resolveCircleObstacles(entClosed, [], false);
    assert.equal(entClosed.y, WALL_T + 14, 'closed door must keep player below top wall');

    const entOpen = { x: DOOR_X + DOOR_W * 0.5, y: 10, radius: 14 };
    resolveCircleObstacles(entOpen, [], true);
    assert.equal(entOpen.y, 10, 'open door lane must let player walk into exit');
});

// ==================== 2. ARCHERO-2 3-BUCKET MATH & ACT GATING ====================
test('skills.js: 3-bucket math separates Main Weapon trade-offs from global ATK Power', () => {
    const base = computeHeroStats('beam_staff', {});
    const withFront = computeHeroStats('beam_staff', { front_arrow: 1 });
    const withSwift = computeHeroStats('beam_staff', { swift_arrow: 1 });
    const withDetach = computeHeroStats('beam_staff', { weapon_detach: 1 });

    // Front Shot lowers mainBulletDmg (-15%) WITHOUT lowering global atkPower (elemental/aux strength!)
    assert.equal(withFront.atkPower, base.atkPower);
    assert.ok(Math.abs(withFront.mainBulletDmg - base.mainBulletDmg * 0.85) < 0.01);
    assert.equal(withFront.frontShots, base.frontShots + 1);

    // Swift Arrow boosts attackSpeed (+70%) and lowers mainBulletDmg (-20%) without lowering atkPower
    assert.equal(withSwift.atkPower, base.atkPower);
    assert.ok(withSwift.attackSpeed > base.attackSpeed * 1.65);
    assert.ok(Math.abs(withSwift.mainBulletDmg - base.mainBulletDmg * 0.80) < 0.01);

    // Weapon Detach applies global -25% ATK and -20% AS trade-off
    assert.ok(withDetach.atkPower < base.atkPower * 0.78);
    assert.ok(withDetach.attackSpeed < base.attackSpeed * 0.85);
    assert.equal(withDetach.weaponDetach, true);
});

test('skills.js: Act 1 Level-Ups stay Fine/Rare only & requires-gating works', () => {
    for (let i = 0; i < 15; i++) {
        const draft = rollSkillDraft(`seed-${i}`, `r1-${i}`, 1, {}, 'levelup');
        assert.equal(draft.length, 3);
        for (const sk of draft) {
            assert.ok(sk.rarity === 'fine' || sk.rarity === 'rare', `Act 1 level-up should not roll ${sk.rarity} (${sk.id})`);
            assert.equal(sk.requires, undefined, `Locked evolution ${sk.id} should not appear before prerequisite`);
        }
    }

    // Devil offers Epic/Legendary in Act 1
    const [devilOffer] = rollSkillDraft('devil-seed', 'r5-1', 5, {}, 'devil');
    assert.ok(devilOffer.rarity === 'epic' || devilOffer.rarity === 'legendary');

    // All 3 signature weapons exist with valid base stats
    assert.equal(WEAPONS.length, 3);
    assert.ok(SKILLS.length >= 28);
});

// ==================== 3. ARCHERO SIM: STOP-TO-SHOOT, ROOM FLOW & BOSSES ====================
test('sim.js: true Stop-to-Shoot blocks firing while moving unless Weapon Detach is active', () => {
    const sim = new ArcheroSim();
    sim.resetRun({ seed: 'sts-test', weaponId: 'beam_staff' });
    sim.pendingEvent = null; // dismiss opening draft

    // Place a single visible tanky enemy straight ahead of hero with clear LOS
    sim.obstacles = [];
    sim.enemies = [];
    sim._createEnemy('spitter', sim.player.x, sim.player.y - 180, 1.0, 5.0);
    sim.enemies[0].warpTimer = 0;
    sim.enemies[0].hp = 9999;
    sim.enemies[0].maxHp = 9999;

    // 1. Move continuously -> MUST fire 0 bullets!
    sim.player.attackCd = 0;
    for (let i = 0; i < 30; i++) {
        sim.step(1 / 60, { moveX: 1, moveY: 0 });
    }
    assert.equal(sim.bullets.length, 0, 'Hero must NOT fire while moving without Weapon Detach');

    // 2. Stop moving -> MUST snap-aim & fire!
    for (let i = 0; i < 20; i++) {
        sim.step(1 / 60, { moveX: 0, moveY: 0 });
    }
    assert.ok(sim.bullets.length > 0, 'Hero MUST fire once planted with clear LOS');

    // 3. With Weapon Detach -> CAN fire while moving!
    sim.bullets.length = 0;
    sim.addSkill('weapon_detach');
    sim.player.attackCd = 0;
    for (let i = 0; i < 30; i++) {
        sim.step(1 / 60, { moveX: -1, moveY: 0 });
    }
    assert.ok(sim.bullets.length > 0, 'Weapon Detach MUST allow firing while moving');
});

test('sim.js: clearing a room opens top Exit Door and walking through advances to Room 2', () => {
    const sim = new ArcheroSim();
    sim.resetRun({ seed: 'door-test', weaponId: 'dragon_cannon' });
    sim.pendingEvent = null;
    assert.equal(sim.roomIndex, 1);
    assert.equal(sim.doorOpen, false);

    // Clear Room 1
    sim.devClearRoom();
    sim.step(1 / 60, { moveX: 0, moveY: 0 });
    assert.equal(sim.roomCleared, true);
    assert.equal(sim.doorOpen, true);

    // Vacuum pickups and clear any level-up modal
    for (let i = 0; i < 120; i++) {
        if (sim.pendingEvent) sim.pendingEvent = null;
        sim.step(1 / 60, { moveX: 0, moveY: 0 });
    }

    // Walk player into top Exit Door lane
    sim.player.x = DOOR_X + DOOR_W * 0.5;
    sim.player.y = WALL_T + 10;
    sim.step(1 / 60, { moveX: 0, moveY: -1 });
    assert.equal(sim.roomIndex, 2, 'Walking through open top Exit Door must enter Room 2');
});

test('sim.js: Bosses spawn on Rooms 5, 10, 15 and Devil Deal HP penalty persists across skill adds', () => {
    const sim = new ArcheroSim();
    sim.resetRun({ seed: 'boss-test', weaponId: 'griffin_claws' });
    sim.pendingEvent = null;

    for (const r of [5, 10, 15]) {
        sim.enterRoom(r);
        assert.equal(sim.isBossRoom, true);
        assert.ok(sim.boss, `Room ${r} must spawn a boss`);
        assert.equal(sim.boss.id, BOSS_DEFS[r].id);
    }

    // Devil deal reduces Max HP by 20% and persists even after drafting another skill
    const hpBefore = sim.player.maxHp;
    sim.acceptDevilDeal('multishot');
    const hpAfterDevil = sim.player.maxHp;
    assert.ok(hpAfterDevil < hpBefore, 'Devil deal must lower Max HP');
    sim.addSkill('bolt');
    assert.equal(sim.player.maxHp, hpAfterDevil, 'Devil Max HP penalty must persist across recomputeStats');
});

test('sim.js: Room 3 triggers Valkyrie and Room 4 triggers Angel after room clear', () => {
    const sim = new ArcheroSim();
    sim.resetRun({ seed: 'enc-test', weaponId: 'beam_staff' });
    sim.pendingEvent = null;

    sim.enterRoom(3);
    sim.devClearRoom();
    sim.pickups.length = 0;
    sim.step(1 / 60, { moveX: 0, moveY: 0 });
    assert.equal(sim.pendingEvent?.type, 'valkyrie');

    sim.pendingEvent = null;
    sim.enterRoom(4);
    sim.devClearRoom();
    sim.pickups.length = 0;
    sim.step(1 / 60, { moveX: 0, moveY: 0 });
    assert.equal(sim.pendingEvent?.type, 'angel');
});

test('index.html: all asset ?v= tags match v4.0.0', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const tags = [...html.matchAll(/\?v=([0-9.]+)/g)].map(m => m[1]);
    assert.ok(tags.length >= 3, 'index.html should version its assets');
    for (const t of tags) {
        assert.equal(t, '4.0.0', `Expected asset version 4.0.0, found ${t}`);
    }
});
