import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    WALL_T, DOOR_X, DOOR_W,
    hasLineOfSight, checkBulletSolidHit, resolveCircleObstacles, raycastSolidWall,
} from '../src/rooms.js';
import {
    BASE_SHIP, SKILLS, computeHeroStats, rollSkillDraft,
} from '../src/skills.js';
import { TwinStickSim, ENEMY_DEFS, BOSS_DEFS } from '../src/sim.js';

// ==================== 1. ROOM GEOMETRY & LINE OF SIGHT ====================
test('rooms.js: solid walls block LOS while neon pits allow shots over', () => {
    const wallObs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'wall' }];
    const pitObs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'pit' }];

    assert.equal(hasLineOfSight(240, 500, 240, 150, wallObs), false);
    assert.equal(hasLineOfSight(240, 500, 240, 150, pitObs), true);

    const hit = raycastSolidWall(240, 500, -Math.PI * 0.5, 600, wallObs);
    assert.ok(hit.y >= 355 && hit.y <= 375);
});

test('rooms.js: checkBulletSolidHit & resolveCircleObstacles work cleanly', () => {
    const obs = [{ x: 200, y: 300, w: 80, h: 60, kind: 'wall' }];
    const leftHit = checkBulletSolidHit(198, 330, 185, 330, 5, obs);
    assert.equal(leftHit.hit, true);
    assert.equal(leftHit.nx, -1);

    const entClosed = { x: DOOR_X + DOOR_W * 0.5, y: 10, radius: 14 };
    resolveCircleObstacles(entClosed, [], false);
    assert.equal(entClosed.y, WALL_T + 14);

    const entOpen = { x: DOOR_X + DOOR_W * 0.5, y: 10, radius: 14 };
    resolveCircleObstacles(entOpen, [], true);
    assert.equal(entOpen.y, 10);
});

// ==================== 2. RAW START & 3-BUCKET SKILL MATH ====================
test('skills.js: raw Mk-I start has zero free powers and 3-bucket math separates trade-offs', () => {
    const base = computeHeroStats({});
    assert.equal(base.ship.id, BASE_SHIP.id);
    assert.equal(base.pierce, 0);
    assert.equal(base.blastRadius, 0);
    assert.equal(base.frontShots, 1);

    const withFront = computeHeroStats({ front_arrow: 1 });
    assert.equal(withFront.atkPower, base.atkPower);
    assert.ok(Math.abs(withFront.mainBulletDmg - base.mainBulletDmg * 0.85) < 0.01);

    const withExplosive = computeHeroStats({ explosive_shells: 1 });
    assert.ok(withExplosive.blastRadius > 50);

    for (let i = 0; i < 12; i++) {
        const draft = rollSkillDraft(`seed-${i}`, `r1-${i}`, 1, {}, 'levelup');
        assert.equal(draft.length, 3);
        for (const sk of draft) {
            assert.ok(sk.rarity === 'fine' || sk.rarity === 'rare');
            assert.equal(sk.requires, undefined);
        }
    }
    assert.ok(SKILLS.length >= 30);
});

// ==================== 3. TWIN-STICK SIM: NO START POWER, 360 MOVE+AIM, 12 ENEMIES ====================
test('sim.js: starts with ZERO powers (no opening skill popup) and supports decoupled move + aim', () => {
    const sim = new TwinStickSim();
    sim.resetRun({ seed: 'raw-twin-stick' });

    assert.equal(sim.pendingEvent, null, 'Must NOT show an opening skill draft on Room 1');
    assert.equal(sim.skillOrder.length, 0, 'Player must start with zero skills');

    const startX = sim.player.x;
    sim.player.attackCd = 0;
    // Move RIGHT (moveX: 1) while aiming UP-LEFT (aimX: -1, aimY: -1) and firing!
    for (let i = 0; i < 15; i++) {
        sim.step(1 / 60, { moveX: 1, moveY: 0, aimX: -1, aimY: -1, firing: true });
    }
    assert.ok(sim.player.x > startX + 20, 'Ship must move right from move stick');
    assert.ok(sim.bullets.length > 0, 'Ship must fire continuously while moving');
    // Bullet should travel up-left (vx < 0, vy < 0) independent of rightward movement!
    assert.ok(sim.bullets[0].vx < 0 && sim.bullets[0].vy < 0, 'Bullet velocity must match independent manual aim vector');
});

test('sim.js: diverse enemy roster includes 12+ archetypes with Splitter mitosis, Shield Phalanx block, and Snake segments', () => {
    const enemyKeys = Object.keys(ENEMY_DEFS);
    assert.ok(enemyKeys.length >= 13, `Expected 12+ enemy archetypes (+minishard), got ${enemyKeys.length}`);

    const sim = new TwinStickSim();
    sim.resetRun({ seed: 'enemies-test' });
    sim.obstacles = [];
    sim.enemies = [];

    // 1. Mitosis Splitter splits into 2 Mini Shards on death
    sim._createEnemy('splitter', 250, 260, 1.0, 1.0);
    sim.enemies[0].warpTimer = 0;
    sim._damageTarget(sim.enemies[0], 999, true, 250, 260);
    assert.equal(sim.enemies.length, 2, 'Splitter must spawn 2 Mini Shards on death');
    assert.equal(sim.enemies[0].type, 'minishard');

    // 2. Shield Phalanx blocks frontal non-piercing bullet
    sim.enemies = [];
    sim._createEnemy('phalanx', 270, 300, 1.0, 1.0);
    const ph = sim.enemies[0];
    ph.warpTimer = 0;
    ph.shieldAngle = Math.PI * 0.5; // shield facing DOWN (toward player)
    const phHp = ph.hp;
    sim.bullets = [];
    // Fire upward directly into its front shield
    sim._spawnPlayerBullet(270, 322, -Math.PI * 0.5, 25, 25, true);
    for (let i = 0; i < 5; i++) sim.step(1 / 60, { moveX: 0, moveY: 0, firing: false });
    assert.equal(ph.hp, phHp, 'Shield Phalanx must block frontal non-piercing shots');

    // 3. Neon Snake spawns with articulated trailing segments
    sim.enemies = [];
    sim._createEnemy('snake', 270, 250, 1.0, 1.0);
    assert.ok(Array.isArray(sim.enemies[0].segments) && sim.enemies[0].segments.length === 6);
});

test('sim.js: clearing room opens top Exit Door, advances Room 1 -> Room 2, and Bosses/Devil work', () => {
    const sim = new TwinStickSim();
    sim.resetRun({ seed: 'door-boss-test' });
    sim.devClearRoom();
    sim.step(1 / 60, {});
    assert.equal(sim.doorOpen, true);

    for (let i = 0; i < 120; i++) {
        if (sim.pendingEvent) sim.pendingEvent = null;
        sim.step(1 / 60, {});
    }
    sim.player.x = DOOR_X + DOOR_W * 0.5;
    sim.player.y = WALL_T + 10;
    sim.step(1 / 60, { moveX: 0, moveY: -1 });
    assert.equal(sim.roomIndex, 2);

    for (const r of [5, 10, 15]) {
        sim.enterRoom(r);
        assert.equal(sim.boss.id, BOSS_DEFS[r].id);
    }

    const hpBefore = sim.player.maxHp;
    sim.acceptDevilDeal('multishot');
    const hpAfter = sim.player.maxHp;
    assert.ok(hpAfter < hpBefore);
    sim.addSkill('bolt');
    assert.equal(sim.player.maxHp, hpAfter);
});

test('index.html: all asset ?v= tags match v5.0.0', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const tags = [...html.matchAll(/\?v=([0-9.]+)/g)].map(m => m[1]);
    assert.ok(tags.length >= 3);
    for (const t of tags) assert.equal(t, '5.0.0');
});
