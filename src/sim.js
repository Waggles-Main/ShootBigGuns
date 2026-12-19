// 60Hz Archero-2 Core Room Simulation Engine (v4.0).
// True Stop-to-Shoot rhythm, single-screen 540x820 obstacle rooms with solid cover
// & pits, Line-of-Sight auto-aim, 5 readable 4-beat telegraphed enemies,
// 3 multi-phase Bosses, XP/Heart vacuum on room clear, top Exit Door,
// Orbs+Circle Web, Strikes+Beam Strike, Meteors, Sprites, and Slow Field.

import { makeRng } from './prng.js';
import {
    ROOM_W, ROOM_H, WALL_T, DOOR_X, DOOR_W,
    pickRoomTemplate, resolveCircleObstacles, hitsAnyObstacle,
    hasLineOfSight, raycastSolidWall, checkBulletSolidHit,
} from './rooms.js';
import { TOTAL_ROOMS, computeHeroStats } from './skills.js';
import { FxPool } from './grid-fx.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

export const ENEMY_DEFS = {
    charger:  { id: 'charger',  name: 'Charger',        color: '#ff4a68', hp: 52,  radius: 15, speed: 105, xp: 18, dmg: 18, shape: 'triangle' },
    spitter:  { id: 'spitter',  name: 'Spitter',        color: '#ff9d3b', hp: 46,  radius: 15, speed: 80,  xp: 18, dmg: 16, shape: 'hex' },
    mortar:   { id: 'mortar',   name: 'Mortar',         color: '#c06bff', hp: 58,  radius: 16, speed: 62,  xp: 22, dmg: 20, shape: 'octagon' },
    bouncer:  { id: 'bouncer',  name: 'Prism Bouncer',  color: '#ffd147', hp: 54,  radius: 15, speed: 82,  xp: 22, dmg: 18, shape: 'diamond' },
    sentinel: { id: 'sentinel', name: 'Laser Sentinel', color: '#57f2ff', hp: 62,  radius: 15, speed: 45,  xp: 26, dmg: 22, shape: 'cross' },
};

export const BOSS_DEFS = {
    5:  { id: 'crimson_warden',  name: 'CRIMSON WARDEN',  color: '#ff4a68', hp: 1450, radius: 34, dmg: 24, subtitle: 'Relentless Charger · Mortar Barrage' },
    10: { id: 'prism_architect', name: 'PRISM ARCHITECT', color: '#57f2ff', hp: 3600, radius: 36, dmg: 28, subtitle: 'Cross Laser Sweep · Ricochet Orbs' },
    15: { id: 'omnigon_emperor', name: 'OMNIGON EMPEROR', color: '#ffd147', hp: 7800, radius: 38, dmg: 32, subtitle: 'Curtain Walls · Tri-Laser Lock · Meteor Storm' },
};

export class ArcheroSim {
    constructor({ audio = null, shakeScale = 1.0 } = {}) {
        this.w = ROOM_W;
        this.h = ROOM_H;
        this.audio = audio;
        this.shakeScale = shakeScale;
        this.fx = new FxPool();
        this.resetRun({ seed: 'demo', weaponId: 'beam_staff' });
    }

    resetRun({ seed, weaponId }) {
        this.seed = seed;
        this.weaponId = weaponId;
        this.skills = {}; // skillId -> stack count
        this.skillOrder = []; // order drafted for HUD icons
        this.roomIndex = 0;
        this.time = 0;
        this.over = false;
        this.victory = false;
        this.totalKills = 0;
        this.totalDamage = 0;
        this.roomsCleared = 0;
        this.reviveUsed = false;
        this.devilHpMult = 1.0;

        this.stats = computeHeroStats(this.weaponId, this.skills);
        this.player = {
            x: ROOM_W * 0.5,
            y: ROOM_H - 96,
            vx: 0, vy: 0,
            angle: -Math.PI * 0.5,
            radius: 14,
            hurtbox: this.stats.hurtbox,
            hp: this.stats.maxHp,
            maxHp: this.stats.maxHp,
            shield: 0,
            invuln: 0,
            moving: false,
            attackCd: 0.15,
            plantTime: 0,
            standRamp: 0,
            recoilKick: 0,
            level: 1,
            xp: 0,
            xpNeeded: 52,
        };

        this.obstacles = [];
        this.roomName = '';
        this.isBossRoom = false;
        this.roomCleared = false;
        this.roomHullLost = false;
        this.doorOpen = false;
        this.doorPulse = 0;
        this.encounterTriggered = false;
        this.lockedTarget = null;

        this.enemies = [];
        this.boss = null;
        this.bullets = [];
        this.enemyBullets = [];
        this.enemyLasers = [];  // active telegraphed or firing laser beams
        this.mortarZones = [];  // enemy filling red danger rings
        this.echoQueue = [];
        this.tracers = [];
        this.pickups = [];      // { x, y, vx, vy, kind: 'xp'|'heart', val, mag }

        // Autonomous Archero-2 engines
        this.orbs = [];
        this.orbAngle = 0;
        this.orbLaserCd = 0.8;
        this.strikes = [];
        this.strikeAutoCd = 1.5;
        this.meteors = [];
        this.meteorAutoCd = 1.4;
        this.sprites = [];

        this.pendingEvent = null; // { type: 'levelup'|'valkyrie'|'angel'|'devil'|'victory'|'defeat', ... }
        this.enterRoom(1);
    }

    recomputeStats(healRatio = 0) {
        const oldMax = this.player.maxHp;
        this.stats = computeHeroStats(this.weaponId, this.skills);
        this.player.maxHp = Math.max(30, Math.round(this.stats.maxHp * this.devilHpMult));
        this.player.hurtbox = this.stats.hurtbox;
        if (this.player.maxHp > oldMax) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + (this.player.maxHp - oldMax));
        } else if (this.player.hp > this.player.maxHp) {
            this.player.hp = this.player.maxHp;
        }
        if (healRatio > 0) {
            this.player.hp = Math.min(this.player.maxHp, Math.round(this.player.hp + this.player.maxHp * healRatio));
        }
        if (this.stats.sacredShield && !this.player.shield && !this.roomHullLost) {
            this.player.shield = 1;
        }
        this._rebuildAuxEntities();
    }

    addSkill(skillId) {
        this.skills[skillId] = (this.skills[skillId] || 0) + 1;
        if (!this.skillOrder.includes(skillId)) this.skillOrder.push(skillId);
        const heal = skillId === 'hp_boost' ? 0.30 : skillId === 'giants_strength' ? 0.30 : 0;
        this.recomputeStats(heal);
    }

    acceptDevilDeal(skillId) {
        this.devilHpMult = Math.max(0.35, this.devilHpMult * 0.80);
        this.addSkill(skillId);
        this.player.hp = Math.max(1, Math.min(this.player.hp, this.player.maxHp));
        this.fx.spawnRing(this.player.x, this.player.y, 90, '#c06bff', 0.45, 4);
        this.fx.spawnText(this.player.x, this.player.y - 24, 'PACT SEALED!', '#c06bff', 15);
    }

    applyAngelChoice(choice) {
        if (choice === 'heal') {
            const heal = Math.round(this.player.maxHp * 0.45);
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
            this.fx.spawnRing(this.player.x, this.player.y, 90, '#52ffb8', 0.4, 3.5);
            this.fx.spawnText(this.player.x, this.player.y - 24, `+${heal} HP`, '#52ffb8', 15);
        } else if (choice === 'atk') {
            this.addSkill('atk_up');
            this.fx.spawnText(this.player.x, this.player.y - 24, 'ATK UP!', '#ff9d3b', 15);
        } else if (choice === 'aspd') {
            this.addSkill('aspd_up');
            this.fx.spawnText(this.player.x, this.player.y - 24, 'ATK SPD UP!', '#52ffb8', 15);
        }
    }

    devClearRoom() {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            e.warpTimer = 0;
            this._damageTarget(e, e.hp + 999, true, e.x, e.y);
        }
        if (this.boss && this.boss.hp > 0) {
            this._damageTarget(this.boss, this.boss.hp + 999, true, this.boss.x, this.boss.y);
        }
    }

    _rebuildAuxEntities() {
        const s = this.stats;
        this.orbs = [];
        const list = [];
        for (let i = 0; i < s.boltOrbs; i++) list.push({ color: '#6ec6ff', elem: 'bolt' });
        for (let i = 0; i < s.fireOrbs; i++) list.push({ color: '#ff8a3b', elem: 'blaze' });
        if (s.beamCircle) { list.push({ color: '#8cecff', elem: 'laser' }); list.push({ color: '#8cecff', elem: 'laser' }); }
        if (s.circleWeb) { list.push({ color: '#ffd147', elem: 'bolt' }); list.push({ color: '#ffd147', elem: 'bolt' }); }
        list.slice(0, 8).forEach((o, idx) => {
            this.orbs.push({ idx, x: this.player.x, y: this.player.y, color: o.color, elem: o.elem, hitCd: new Map() });
        });

        this.sprites = [];
        if (s.spriteKing) this.sprites.push({ isKing: true, x: this.player.x, y: this.player.y, angle: 0, cd: 0.4, color: '#ffd147' });
        for (let i = 0; i < Math.min(3, s.frostSprites); i++) {
            this.sprites.push({ isKing: false, x: this.player.x, y: this.player.y, angle: 0, cd: 0.45 + i * 0.2, color: '#7df5ff' });
        }
    }

    enterRoom(roomIndex) {
        this.roomIndex = roomIndex;
        this.isBossRoom = roomIndex === 5 || roomIndex === 10 || roomIndex === 15;
        this.roomCleared = false;
        this.roomHullLost = false;
        this.doorOpen = false;
        this.doorPulse = 0;
        this.encounterTriggered = false;
        this.lockedTarget = null;

        const rng = makeRng(this.seed, 'room', roomIndex);
        const tmpl = pickRoomTemplate(roomIndex, this.isBossRoom, rng);
        this.roomName = tmpl.name;
        this.obstacles = tmpl.obstacles.map(o => ({ ...o }));

        // Reset player to bottom entrance cleanly
        this.player.x = ROOM_W * 0.5;
        this.player.y = ROOM_H - 86;
        this.player.vx = 0; this.player.vy = 0;
        this.player.angle = -Math.PI * 0.5;
        this.player.attackCd = 0.28;
        this.player.standRamp = 0;
        this.player.invuln = 0.7;
        if (this.stats.sacredShield) this.player.shield = 1;

        this.bullets.length = 0;
        this.enemyBullets.length = 0;
        this.enemyLasers.length = 0;
        this.mortarZones.length = 0;
        this.echoQueue.length = 0;
        this.tracers.length = 0;
        this.strikes.length = 0;
        this.meteors.length = 0;
        this.pickups.length = 0;
        this.enemies.length = 0;
        this.boss = null;

        if (this.isBossRoom) {
            this._spawnBoss(roomIndex);
        } else {
            this._spawnRoomSquad(roomIndex, rng);
        }

        // Opening Lucky Draft on Room 1 (Archero 2 signature instant fun!)
        if (roomIndex === 1 && this.skillOrder.length === 0) {
            this.pendingEvent = { type: 'levelup', title: 'CHOOSE STARTING SKILL', roomIndex: 1 };
        }
    }

    _spawnRoomSquad(roomIndex, rng) {
        const act = roomIndex <= 5 ? 1 : roomIndex <= 10 ? 2 : 3;
        const hpScale = Math.pow(1.22, roomIndex - 1);
        const count = Math.min(8, 3 + Math.floor(roomIndex * 0.42));

        // Curated progressive enemy roster so Room 1 is super readable, Act 2 adds Bouncers/Sentinels!
        const pool = roomIndex === 1
            ? ['charger', 'spitter', 'spitter']
            : act === 1
                ? ['charger', 'spitter', 'mortar', 'bouncer']
                : act === 2
                    ? ['charger', 'spitter', 'mortar', 'bouncer', 'sentinel']
                    : ['charger', 'spitter', 'mortar', 'bouncer', 'sentinel', 'sentinel'];

        for (let i = 0; i < count; i++) {
            const type = pool[Math.floor(rng() * pool.length)];
            const def = ENEMY_DEFS[type];
            let x = ROOM_W * 0.5, y = 160;
            for (let tries = 0; tries < 24; tries++) {
                x = WALL_T + 36 + rng() * (ROOM_W - (WALL_T + 36) * 2);
                y = WALL_T + 46 + rng() * (ROOM_H * 0.56);
                if (!hitsAnyObstacle(x, y, def.radius + 8, this.obstacles) && dist2(x, y, this.player.x, this.player.y) > 220 * 220) break;
            }
            this._createEnemy(type, x, y, hpScale, 0.45 + i * 0.14);
        }
    }

    _createEnemy(type, x, y, hpScale, initialDelay = 0.7) {
        const def = ENEMY_DEFS[type] || ENEMY_DEFS.spitter;
        const hp = Math.round(def.hp * hpScale);
        this.enemies.push({
            type: def.id, shape: def.shape, color: def.color,
            x, y, vx: 0, vy: 0,
            radius: def.radius, speed: def.speed,
            hp, maxHp: hp, xp: def.xp, dmg: def.dmg,
            angle: Math.PI * 0.5,
            state: 'move',       // 'move' | 'telegraph' | 'attack' | 'recover'
            stateTimer: initialDelay + Math.random() * 0.5,
            moveDirX: (Math.random() - 0.5) * 2,
            moveDirY: (Math.random() - 0.5) * 2,
            aimAngle: Math.PI * 0.5,
            dashVx: 0, dashVy: 0,
            hitFlash: 0,
            burnTimer: 0, burnDps: 0,
            freezeTimer: 0, freezeCd: 0,
            warpTimer: 0.42,
        });
    }

    _spawnBoss(roomIndex) {
        const bDef = BOSS_DEFS[roomIndex] || BOSS_DEFS[15];
        this.boss = {
            ...bDef,
            x: ROOM_W * 0.5, y: 175, vx: 0, vy: 0,
            hp: bDef.hp, maxHp: bDef.hp,
            phase: 1, angle: Math.PI * 0.5,
            state: 'move', // 'move' | 'telegraph' | 'attack' | 'recover'
            stateTimer: 1.1,
            patternIdx: 0,
            aimAngle: Math.PI * 0.5,
            dashVx: 0, dashVy: 0,
            laserAngle: 0,
            hitFlash: 0,
            burnTimer: 0, burnDps: 0,
            freezeTimer: 0, freezeCd: 0,
        };
        this.fx.spawnRing(this.boss.x, this.boss.y, 160, this.boss.color, 0.55, 5);
        this.fx.addTrauma(0.45 * this.shakeScale);
        if (this.audio) this.audio.playBossRoar();
    }

    step(dt, input) {
        dt = Math.min(0.05, dt);
        this.fx.update(dt);
        for (let i = this.tracers.length - 1; i >= 0; i--) {
            this.tracers[i].life -= dt;
            if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
        }
        if (this.over || this.pendingEvent) return;
        this.time += dt;

        this._updatePlayer(dt, input);
        this._updateEchoes(dt);
        this._updateAuxEngines(dt);
        this._updateBullets(dt);
        this._updateEnemies(dt);
        if (this.boss && this.boss.hp > 0) this._updateBoss(dt);
        this._updateEnemyBulletsAndHazards(dt);
        this._updatePickups(dt);
        this._checkRoomClearAndDoor(dt);
    }

    _updatePlayer(dt, input) {
        const p = this.player;
        const s = this.stats;
        p.invuln = Math.max(0, p.invuln - dt);
        p.recoilKick = Math.max(0, p.recoilKick - dt * 14);
        p.attackCd = Math.max(0, p.attackCd - dt);

        const mx = input.moveX || 0;
        const my = input.moveY || 0;
        const mag = Math.hypot(mx, my);
        p.moving = mag > 0.08;

        if (p.moving) {
            const nx = mx / Math.max(1, mag);
            const ny = my / Math.max(1, mag);
            const spd = s.moveSpeed * Math.min(1, mag);
            p.vx = nx * spd;
            p.vy = ny * spd;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.angle = Math.atan2(ny, nx);
            p.plantTime = 0;
            p.standRamp = Math.max(0, p.standRamp - dt * 0.9);
        } else {
            p.vx = 0; p.vy = 0;
            p.plantTime += dt;
            if (s.standStrong) p.standRamp = Math.min(1, p.standRamp + dt * 0.32);
        }

        resolveCircleObstacles(p, this.obstacles, this.doorOpen);

        // Target Acquisition (Prefers closest living enemy with clear Line-of-Sight!)
        this.lockedTarget = this._findBestTarget();

        // --- TRUE ARCHERO-2 STOP-TO-SHOOT RHYTHM! ---
        const canShoot = !this.roomCleared && this.lockedTarget && (!p.moving || s.weaponDetach);
        if (canShoot) {
            const aimAng = Math.atan2(this.lockedTarget.y - p.y, this.lockedTarget.x - p.x);
            if (!p.moving) p.angle = aimAng;
            if (p.attackCd <= 0 && (p.plantTime >= 0.04 || s.weaponDetach)) {
                const standAs = 1 + p.standRamp * 0.95;
                p.attackCd = 1 / (s.attackSpeed * standAs);
                p.recoilKick = 1.0;
                this._fireVolley(aimAng, 1.0);
                // Schedule Multishot echo volleys!
                for (let m = 1; m <= s.multishot; m++) {
                    this.echoQueue.push({ delay: m * 0.11, scale: 1.0 });
                }
            }
        }
    }

    _findBestTarget() {
        const p = this.player;
        const ignoreWalls = this.stats.wallPierce || this.stats.homing > 0;
        let bestLos = null, bestLosD = Infinity;
        let bestAny = null, bestAnyD = Infinity;

        const candidates = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
        for (const e of candidates) {
            if (e.warpTimer > 0 || e.hp <= 0) continue;
            const d2 = dist2(p.x, p.y, e.x, e.y);
            if (d2 < bestAnyD) { bestAnyD = d2; bestAny = e; }
            if (ignoreWalls || hasLineOfSight(p.x, p.y, e.x, e.y, this.obstacles)) {
                if (d2 < bestLosD) { bestLosD = d2; bestLos = e; }
            }
        }
        return bestLos || (ignoreWalls ? bestAny : null);
    }

    _updateEchoes(dt) {
        for (let i = this.echoQueue.length - 1; i >= 0; i--) {
            this.echoQueue[i].delay -= dt;
            if (this.echoQueue[i].delay <= 0) {
                const eq = this.echoQueue.splice(i, 1)[0];
                const tgt = this._findBestTarget();
                if (tgt && !this.roomCleared) {
                    const ang = Math.atan2(tgt.y - this.player.y, tgt.x - this.player.x);
                    this._fireVolley(ang, eq.scale, true);
                }
            }
        }
    }

    _fireVolley(aimAng, dmgScale = 1.0, isEcho = false) {
        const p = this.player;
        const s = this.stats;
        const standAtk = 1 + p.standRamp * 0.35;
        const perpX = -Math.sin(aimAng), perpY = Math.cos(aimAng);

        if (this.audio && !isEcho) {
            const pat = s.pattern === 'beam' ? 'beam' : s.pattern === 'cannon' ? 'mortar' : 'bullet';
            this.audio.playShoot(pat, Math.min(6, Math.ceil(this.roomIndex / 3)));
        }

        // Front parallel shots (Front Arrow + Griffin Twin Claws)
        const fCount = s.frontShots;
        for (let i = 0; i < fCount; i++) {
            const lateral = fCount > 1 ? ((i - (fCount - 1) * 0.5) * 11) : 0;
            this._spawnPlayerBullet(
                p.x + Math.cos(aimAng) * 16 + perpX * lateral,
                p.y + Math.sin(aimAng) * 16 + perpY * lateral,
                aimAng, s.mainBulletDmg * dmgScale * standAtk, s.atkPower * standAtk, true
            );
        }

        // Diagonal shots (+2 per stack)
        for (let d = 1; d <= s.diagonalPairs; d++) {
            const spread = 0.36 + (d - 1) * 0.22;
            this._spawnPlayerBullet(p.x + Math.cos(aimAng - spread) * 14, p.y + Math.sin(aimAng - spread) * 14, aimAng - spread, s.mainBulletDmg * dmgScale * standAtk, s.atkPower * standAtk, true);
            this._spawnPlayerBullet(p.x + Math.cos(aimAng + spread) * 14, p.y + Math.sin(aimAng + spread) * 14, aimAng + spread, s.mainBulletDmg * dmgScale * standAtk, s.atkPower * standAtk, true);
        }

        // Rear shot
        if (s.rearShots > 0) {
            const back = aimAng + Math.PI;
            this._spawnPlayerBullet(p.x + Math.cos(back) * 14, p.y + Math.sin(back) * 14, back, s.mainBulletDmg * dmgScale * standAtk, s.atkPower * standAtk, true);
        }

        // Assault Strikes & Meteor Pursuit procs on attack!
        if (!isEcho && s.strikes > 0 && Math.random() < Math.min(0.65, 0.28 * s.strikes)) {
            this._spawnStrike(p.x, p.y);
        }
        if (!isEcho && s.meteors > 0 && Math.random() < Math.min(0.55, 0.20 * s.meteors)) {
            this._spawnMeteor();
        }
    }

    _spawnPlayerBullet(x, y, angle, mainDmg, elemAtk, isPrimary = true, overrides = {}) {
        const s = this.stats;
        if (this.bullets.length >= 240) this.bullets.shift();
        const closeCrit = (s.closeCritBonus && this.lockedTarget && dist2(this.player.x, this.player.y, this.lockedTarget.x, this.lockedTarget.y) < 190 * 190) ? s.closeCritBonus : 0;
        const isCrit = Math.random() < Math.min(0.95, s.critChance + closeCrit);
        const spd = overrides.speed ?? s.projSpeed;
        const life = (overrides.range ?? s.range) / Math.max(120, spd);

        this.bullets.push({
            x, y, px: x, py: y,
            vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
            angle, speed: spd,
            damage: mainDmg * (isCrit ? s.critMult : 1),
            elemAtk,
            isCrit,
            isPrimary,
            pattern: overrides.pattern ?? s.pattern,
            color: isCrit ? '#fff28a' : (overrides.color ?? s.weapon.color),
            size: overrides.size ?? s.projSize * (isCrit ? 1.15 : 1),
            pierce: overrides.pierce ?? s.pierce,
            ricochet: overrides.ricochet ?? s.ricochet,
            bounces: overrides.bounces ?? s.wallBounces,
            wallPierce: overrides.wallPierce ?? s.wallPierce,
            homing: overrides.homing ?? s.homing,
            blastRadius: overrides.blastRadius ?? s.blastRadius,
            canSplit: isPrimary && s.splitShot,
            life, maxLife: life,
            hitSet: new Set(overrides.hitSet || []),
        });
    }

    _updateBullets(dt) {
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            b.px = b.x; b.py = b.y;
            b.life -= dt;
            if (b.life <= 0) { this.bullets.splice(i, 1); continue; }

            // Tracking Eye aggressive homing!
            if (b.homing > 0) {
                const tgt = this._closestLivingEnemy(b.x, b.y, 440, b.hitSet);
                if (tgt) {
                    const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
                    let diff = desired - Math.atan2(b.vy, b.vx);
                    while (diff > Math.PI) diff -= Math.PI * 2;
                    while (diff < -Math.PI) diff += Math.PI * 2;
                    const na = Math.atan2(b.vy, b.vx) + clamp(diff, -b.homing * dt, b.homing * dt);
                    b.vx = Math.cos(na) * b.speed;
                    b.vy = Math.sin(na) * b.speed;
                }
            }

            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.angle = Math.atan2(b.vy, b.vx);

            // Solid Wall & Cover Pillar Collision (or Wall-Pierce / Bounce!)
            const outerHit = b.x < WALL_T || b.x > ROOM_W - WALL_T || b.y < WALL_T || b.y > ROOM_H - WALL_T;
            const hitCheck = b.wallPierce && !outerHit
                ? { hit: false }
                : checkBulletSolidHit(b.x, b.y, b.px, b.py, b.size, b.wallPierce ? [] : this.obstacles);

            if (hitCheck.hit) {
                if (b.bounces > 0) {
                    b.bounces -= 1;
                    const dot = b.vx * hitCheck.nx + b.vy * hitCheck.ny;
                    b.vx -= 2 * dot * hitCheck.nx;
                    b.vy -= 2 * dot * hitCheck.ny;
                    b.x = hitCheck.hitX; b.y = hitCheck.hitY;
                    b.hitSet.clear();
                    this.fx.spawnBurst(b.x, b.y, b.color, 4, 130, 2.2);
                } else {
                    if (b.blastRadius > 0) this._explodeBlast(b.x, b.y, b.blastRadius, b.elemAtk * 0.65);
                    this.fx.spawnBurst(b.x, b.y, b.color, 4, 120, 2);
                    this.bullets.splice(i, 1);
                    continue;
                }
            }

            // Enemy + Boss Hit Detection
            let consumed = false;
            const targets = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
            for (const tgt of targets) {
                if (tgt.warpTimer > 0 || tgt.hp <= 0 || b.hitSet.has(tgt)) continue;
                const rr = tgt.radius + b.size;
                if (dist2(b.x, b.y, tgt.x, tgt.y) <= rr * rr) {
                    b.hitSet.add(tgt);
                    this._onBulletImpact(b, tgt);

                    // Split Shot on impact!
                    if (b.canSplit) {
                        b.canSplit = false;
                        for (const off of [-0.55, 0, 0.55]) {
                            this._spawnPlayerBullet(tgt.x, tgt.y, b.angle + off, b.damage * 0.40, b.elemAtk, false, {
                                size: Math.max(3, b.size * 0.72), pierce: 0, ricochet: 0, bounces: 0,
                                blastRadius: b.blastRadius * 0.6, hitSet: [tgt], range: 280,
                            });
                        }
                    }

                    // Ricochet (monster-to-monster bounce!)
                    if (b.ricochet > 0) {
                        const next = this._closestLivingEnemy(tgt.x, tgt.y, 230, b.hitSet);
                        if (next) {
                            b.ricochet -= 1;
                            b.damage *= 0.72;
                            const na = Math.atan2(next.y - b.y, next.x - b.x);
                            b.vx = Math.cos(na) * b.speed;
                            b.vy = Math.sin(na) * b.speed;
                            this.fx.spawnBolt(b.x, b.y, next.x, next.y, '#ffd147', 0.1, 1.5);
                            break;
                        }
                    }

                    if (b.pierce > 0) {
                        b.pierce -= 1;
                    } else {
                        consumed = true;
                        break;
                    }
                }
            }

            if (consumed) this.bullets.splice(i, 1);
        }
    }

    _onBulletImpact(b, tgt) {
        const s = this.stats;
        this._damageTarget(tgt, b.damage, b.isCrit, b.x, b.y);

        // Dragon Crossbow Explosive Shell!
        if (b.blastRadius > 0) {
            this._explodeBlast(b.x, b.y, b.blastRadius, b.elemAtk * 0.65);
        }
        // Elemental On-Hits (always scale with full elemAtk — Archero 2 rule!)
        if (s.bolt) {
            const jumps = s.superBolt ? 8 : 4;
            const bDmg = b.elemAtk * (s.superBolt ? 0.56 : 0.35);
            this._chainBolt(tgt, bDmg, jumps, s.superBolt ? 240 : 175);
        }
        if (s.blaze) this._applyBlaze(tgt, b.elemAtk);
        if (s.freeze) this._applyFreeze(tgt, b.elemAtk);
    }

    _explodeBlast(x, y, rad, dmg) {
        this.fx.spawnRing(x, y, rad, '#ff9d3b', 0.24, 3);
        this.fx.spawnBurst(x, y, '#ff9d3b', 8, 180, 2.8);
        const targets = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
        for (const t of targets) {
            if (t.warpTimer > 0 || t.hp <= 0) continue;
            if (dist2(x, y, t.x, t.y) <= (rad + t.radius) ** 2) {
                this._damageTarget(t, dmg, false, x, y);
            }
        }
    }

    _chainBolt(first, dmg, jumps, range) {
        const hit = new Set([first]);
        let curr = first;
        const pool = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
        for (let k = 0; k < jumps; k++) {
            let next = null, bestD = range * range;
            for (const e of pool) {
                if (e.warpTimer > 0 || e.hp <= 0 || hit.has(e)) continue;
                const d = dist2(curr.x, curr.y, e.x, e.y);
                if (d < bestD) { bestD = d; next = e; }
            }
            if (!next) break;
            hit.add(next);
            this.fx.spawnBolt(curr.x, curr.y, next.x, next.y, '#6ec6ff', 0.14, 2.2);
            this._damageTarget(next, dmg, false, curr.x, curr.y);
            curr = next;
            dmg *= 0.86;
        }
    }

    _applyBlaze(tgt, atk) {
        const s = this.stats;
        tgt.burnTimer = 3.0;
        tgt.burnDps = Math.max(tgt.burnDps || 0, atk * (s.superBlaze ? 1.15 : 0.48));
    }

    _applyFreeze(tgt, atk) {
        if ((tgt.freezeCd || 0) > 0) return;
        const s = this.stats;
        const isBoss = tgt === this.boss;
        tgt.freezeTimer = isBoss ? 0.55 : (s.superFreeze ? 2.2 : 1.5);
        tgt.freezeCd = isBoss ? 6.0 : 5.5;
        this._damageTarget(tgt, atk * (s.superFreeze ? 1.2 : 0.55), false, tgt.x, tgt.y);
        this.fx.spawnRing(tgt.x, tgt.y, tgt.radius + 12, '#7df5ff', 0.25, 2.5);
    }

    _damageTarget(tgt, dmg, isCrit, hx, hy) {
        if (!tgt || tgt.hp <= 0) return false;
        if (tgt.freezeTimer > 0 && this.stats.superFreeze) dmg *= 1.45;
        tgt.hp -= dmg;
        tgt.hitFlash = 1;
        this.totalDamage += dmg;

        if (isCrit || Math.random() < 0.35) {
            this.fx.spawnText(tgt.x + (Math.random() - 0.5) * 14, tgt.y - tgt.radius - 4, `${Math.round(dmg)}${isCrit ? '!' : ''}`, isCrit ? '#ffd147' : '#ffffff', isCrit ? 14 : 11);
        }
        this.fx.spawnBurst(hx, hy, isCrit ? '#ffd147' : tgt.color, 3, 130, 2);

        if (tgt.hp <= 0) {
            if (tgt === this.boss) {
                this._onBossKilled(tgt);
            } else {
                const idx = this.enemies.indexOf(tgt);
                if (idx >= 0) this.enemies.splice(idx, 1);
                this._onEnemyKilled(tgt);
            }
            return true;
        }
        return false;
    }

    _onEnemyKilled(e) {
        this.totalKills += 1;
        this.fx.spawnBurst(e.x, e.y, e.color, 14, 210, 3.2);
        this.fx.spawnRing(e.x, e.y, e.radius * 2.2, e.color, 0.28, 2.5);
        if (this.audio) this.audio.playKill(1 + this.roomIndex * 0.2, false);

        // Drop XP shards & occasional Red Heart!
        const shards = 2 + (e.xp >= 22 ? 1 : 0);
        for (let k = 0; k < shards; k++) {
            const a = Math.random() * Math.PI * 2;
            this.pickups.push({ x: e.x, y: e.y, vx: Math.cos(a) * 65, vy: Math.sin(a) * 65, kind: 'xp', val: Math.round(e.xp / shards), mag: false });
        }
        if (Math.random() < 0.14) {
            this.pickups.push({ x: e.x, y: e.y, vx: 0, vy: -40, kind: 'heart', val: Math.round(this.player.maxHp * 0.20), mag: false });
        }

        // Super Blaze explosion on death!
        if (e.burnTimer > 0 && this.stats.superBlaze) {
            this._explodeBlast(e.x, e.y, 95, this.stats.atkPower * 1.4);
        }
        // Super Freeze ice shatter!
        if (e.freezeTimer > 0 && this.stats.superFreeze) {
            for (let k = 0; k < 5; k++) {
                const a = (k / 5) * Math.PI * 2;
                this._spawnPlayerBullet(e.x, e.y, a, this.stats.atkPower * 0.9, this.stats.atkPower, false, {
                    color: '#7df5ff', size: 4.5, pierce: 1, ricochet: 0, bounces: 0, blastRadius: 0, hitSet: [e], range: 260,
                });
            }
        }
        // Pursuit Strike & Meteor on kill!
        if (this.stats.strikes > 0 && Math.random() < 0.45) this._spawnStrike(e.x, e.y);
        if (this.stats.meteors > 0 && Math.random() < 0.35) this._spawnMeteor(e.x, e.y);
    }

    _onBossKilled(b) {
        this.totalKills += 1;
        this.enemyBullets.length = 0;
        this.enemyLasers.length = 0;
        this.mortarZones.length = 0;
        this.enemies.length = 0;
        this.fx.spawnRing(b.x, b.y, 320, '#ffd147', 0.7, 7);
        this.fx.spawnBurst(b.x, b.y, b.color, 55, 340, 5);
        this.fx.flash('#ffffff', 0.4);
        this.fx.addTrauma(0.85 * this.shakeScale);
        if (this.audio) this.audio.playOverdrive();

        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            this.pickups.push({ x: b.x, y: b.y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, kind: 'xp', val: 14, mag: true });
        }
        this.pickups.push({ x: b.x, y: b.y, vx: 0, vy: 20, kind: 'heart', val: Math.round(this.player.maxHp * 0.35), mag: true });
    }

    // --- AUTONOMOUS ARCHERO-2 ENGINES (ORBS + WEB, STRIKES, METEORS, SPRITES) ---
    _updateAuxEngines(dt) {
        const s = this.stats;
        const p = this.player;

        if (this.orbs.length) {
            const orbitR = 64;
            this.orbAngle += dt * 3.2;
            const orbDmg = s.atkPower * 1.15;
            for (let i = 0; i < this.orbs.length; i++) {
                const o = this.orbs[i];
                const a = this.orbAngle + (i / this.orbs.length) * Math.PI * 2;
                o.x = p.x + Math.cos(a) * orbitR;
                o.y = p.y + Math.sin(a) * orbitR;
                for (const [k, v] of o.hitCd.entries()) {
                    if (v - dt <= 0) o.hitCd.delete(k); else o.hitCd.set(k, v - dt);
                }
                const targets = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
                for (const t of targets) {
                    if (t.warpTimer > 0 || t.hp <= 0 || o.hitCd.has(t)) continue;
                    if (dist2(o.x, o.y, t.x, t.y) < (t.radius + 12) ** 2) {
                        o.hitCd.set(t, 0.30);
                        this._damageTarget(t, orbDmg, false, o.x, o.y);
                        if (o.elem === 'bolt') this._chainBolt(t, orbDmg * 0.5, 3, 160);
                        if (o.elem === 'blaze') this._applyBlaze(t, orbDmg);
                    }
                }
            }
            if (s.circleWeb && this.orbs.length >= 2) {
                const webDps = s.atkPower * 2.2;
                const targets = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
                for (let i = 0; i < this.orbs.length; i++) {
                    const a = this.orbs[i], b = this.orbs[(i + 1) % this.orbs.length];
                    for (const t of targets) {
                        if (t.warpTimer > 0 || t.hp <= 0) continue;
                        if (this._ptSegDist(t.x, t.y, a.x, a.y, b.x, b.y) < t.radius + 6) {
                            this._damageTarget(t, webDps * dt, false, t.x, t.y);
                        }
                    }
                }
            }
            if (s.beamCircle && !this.roomCleared) {
                this.orbLaserCd -= dt;
                if (this.orbLaserCd <= 0) {
                    this.orbLaserCd = 0.85;
                    for (const o of this.orbs) {
                        const tgt = this._closestLivingEnemy(o.x, o.y, 260);
                        if (tgt) {
                            this.tracers.push({ x1: o.x, y1: o.y, x2: tgt.x, y2: tgt.y, color: '#8cecff', width: 3.2, life: 0.15, maxLife: 0.15 });
                            this._damageTarget(tgt, orbDmg * 1.15, false, tgt.x, tgt.y);
                        }
                    }
                }
            }
        }

        // Strikes
        if (s.strikes > 0 && !this.roomCleared) {
            this.strikeAutoCd -= dt;
            if (this.strikeAutoCd <= 0) {
                this.strikeAutoCd = s.beamStrike ? 1.0 : 1.65;
                this._spawnStrike(p.x, p.y);
            }
        }
        for (let i = this.strikes.length - 1; i >= 0; i--) {
            const st = this.strikes[i];
            st.life -= dt;
            if (st.life <= 0) { this.strikes.splice(i, 1); continue; }
            const tgt = this._closestLivingEnemy(st.x, st.y, 460);
            if (tgt) {
                const desired = Math.atan2(tgt.y - st.y, tgt.x - st.x);
                let diff = desired - st.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                st.angle += clamp(diff, -8.5 * dt, 8.5 * dt);
            }
            st.x += Math.cos(st.angle) * 520 * dt;
            st.y += Math.sin(st.angle) * 520 * dt;

            if (s.beamStrike && !st.beamFired && tgt && dist2(st.x, st.y, tgt.x, tgt.y) < 230 * 230) {
                st.beamFired = true;
                this.tracers.push({ x1: st.x, y1: st.y, x2: tgt.x, y2: tgt.y, color: '#ffd147', width: 4, life: 0.16, maxLife: 0.16 });
                this._damageTarget(tgt, st.dmg * 1.1, true, tgt.x, tgt.y);
            }

            const targets = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
            let hit = false;
            for (const t of targets) {
                if (t.warpTimer > 0 || t.hp <= 0) continue;
                if (dist2(st.x, st.y, t.x, t.y) < (t.radius + 10) ** 2) {
                    this._damageTarget(t, st.dmg, false, st.x, st.y);
                    if (s.magicStrike) {
                        if (s.bolt) this._chainBolt(t, s.atkPower * 0.4, 4, 175);
                        if (s.blaze) this._applyBlaze(t, s.atkPower);
                        if (s.freeze) this._applyFreeze(t, s.atkPower);
                    }
                    hit = true; break;
                }
            }
            if (hit) this.strikes.splice(i, 1);
        }

        // Meteors
        if (s.superMeteor && !this.roomCleared) {
            this.meteorAutoCd -= dt;
            if (this.meteorAutoCd <= 0) {
                this.meteorAutoCd = 1.4;
                this._spawnMeteor(); this._spawnMeteor();
            }
        }
        for (let i = this.meteors.length - 1; i >= 0; i--) {
            const m = this.meteors[i];
            m.timer -= dt;
            if (m.timer <= 0) {
                this._explodeBlast(m.x, m.y, m.r, m.dmg);
                this.meteors.splice(i, 1);
            }
        }

        // Companion Sprites (attack even while you move!)
        for (let i = 0; i < this.sprites.length; i++) {
            const sp = this.sprites[i];
            const ang = this.time * 1.9 + (i / Math.max(1, this.sprites.length)) * Math.PI * 2;
            sp.x += (p.x + Math.cos(ang) * 40 - sp.x) * 8 * dt;
            sp.y += (p.y + Math.sin(ang) * 40 - sp.y) * 8 * dt;
            sp.cd -= dt;
            if (sp.cd <= 0 && !this.roomCleared) {
                const tgt = this._closestLivingEnemy(sp.x, sp.y, 400);
                if (tgt) {
                    sp.cd = sp.isKing ? 0.55 : 0.78;
                    sp.angle = Math.atan2(tgt.y - sp.y, tgt.x - sp.x);
                    const mult = s.spriteKing ? 1.6 : 1.0;
                    const dmg = s.atkPower * (sp.isKing ? 1.15 : 0.65) * mult;
                    if (sp.isKing) {
                        this.tracers.push({ x1: sp.x, y1: sp.y, x2: tgt.x, y2: tgt.y, color: '#ffd147', width: 4.5, life: 0.16, maxLife: 0.16 });
                        this._damageTarget(tgt, dmg, true, tgt.x, tgt.y);
                    } else {
                        this._spawnPlayerBullet(sp.x, sp.y, sp.angle, dmg, s.atkPower, false, {
                            color: '#7df5ff', size: 4, pierce: 0, ricochet: 0, bounces: 0, blastRadius: 0, range: 420,
                        });
                    }
                }
            }
        }
    }

    _spawnStrike(x, y) {
        if (this.strikes.length >= 18) return;
        const count = this.stats.magicStrike ? 2 : 1;
        for (let k = 0; k < count; k++) {
            this.strikes.push({
                x: x + (Math.random() - 0.5) * 26, y: y + (Math.random() - 0.5) * 26,
                angle: Math.random() * Math.PI * 2,
                dmg: this.stats.atkPower * 1.05, life: 2.0, beamFired: false,
                color: this.stats.beamStrike ? '#ffd147' : '#d96bff',
            });
        }
    }

    _spawnMeteor(tx = null, ty = null) {
        if (this.meteors.length >= 10) return;
        let mx = tx, my = ty;
        if (mx === null) {
            const live = this.enemies.filter(e => e.warpTimer <= 0 && e.hp > 0);
            if (live.length) { const pick = live[Math.floor(Math.random() * live.length)]; mx = pick.x; my = pick.y; }
            else if (this.boss && this.boss.hp > 0) { mx = this.boss.x; my = this.boss.y; }
            else return;
        }
        this.meteors.push({
            x: mx, y: my, r: this.stats.superMeteor ? 96 : 72,
            timer: 0.50, maxTimer: 0.50,
            dmg: this.stats.atkPower * (this.stats.superMeteor ? 1.85 : 1.35),
            color: this.stats.superMeteor ? '#ffd147' : '#ff8a3b',
        });
    }

    _closestLivingEnemy(x, y, maxR, excludeSet = null) {
        let best = null, bestD = maxR * maxR;
        const pool = this.boss && this.boss.hp > 0 ? [...this.enemies, this.boss] : this.enemies;
        for (const e of pool) {
            if (e.warpTimer > 0 || e.hp <= 0 || (excludeSet && excludeSet.has(e))) continue;
            const d = dist2(x, y, e.x, e.y);
            if (d < bestD) { bestD = d; best = e; }
        }
        return best;
    }

    // --- 5 ULTRA-READABLE 4-BEAT TELEGRAPHED ENEMIES -------------------------
    _updateEnemies(dt) {
        const p = this.player;
        const slowRad2 = this.stats.slowField ? 175 * 175 : 0;

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.warpTimer > 0) { e.warpTimer = Math.max(0, e.warpTimer - dt); continue; }
            e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
            if (e.freezeCd > 0) e.freezeCd = Math.max(0, e.freezeCd - dt);

            if (e.burnTimer > 0) {
                e.burnTimer -= dt;
                if (this._damageTarget(e, e.burnDps * dt, false, e.x, e.y)) continue;
            }
            if (e.freezeTimer > 0) {
                e.freezeTimer = Math.max(0, e.freezeTimer - dt);
                continue; // Frozen solid — interrupts telegraphs!
            }

            const slow = (slowRad2 > 0 && dist2(p.x, p.y, e.x, e.y) < slowRad2) ? 0.65 : 1.0;
            const edt = dt * slow;
            const toP = Math.atan2(p.y - e.y, p.x - e.x);
            e.stateTimer -= edt;

            if (e.state === 'move') {
                const spd = e.speed * slow;
                if (e.type === 'charger') {
                    e.vx = Math.cos(toP) * spd * 0.7;
                    e.vy = Math.sin(toP) * spd * 0.7;
                } else {
                    e.vx = e.moveDirX * spd;
                    e.vy = e.moveDirY * spd;
                }
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                e.angle = toP;
                resolveCircleObstacles(e, this.obstacles, false);

                if (e.stateTimer <= 0) {
                    e.state = 'telegraph';
                    e.aimAngle = toP;
                    if (e.type === 'charger') {
                        e.stateTimer = 0.65;
                    } else if (e.type === 'sentinel') {
                        e.stateTimer = 0.95;
                        const end = raycastSolidWall(e.x, e.y, e.aimAngle, 900, this.obstacles);
                        e.laserEnd = end;
                    } else if (e.type === 'mortar') {
                        e.stateTimer = 0.55;
                        this.mortarZones.push({ x: p.x, y: p.y, r: 52, timer: 1.05, maxTimer: 1.05, dmg: e.dmg });
                    } else {
                        e.stateTimer = 0.58;
                    }
                }
            } else if (e.state === 'telegraph') {
                e.vx = 0; e.vy = 0;
                if (e.stateTimer <= 0) {
                    e.state = 'attack';
                    if (e.type === 'charger') {
                        e.stateTimer = 0.45;
                        e.dashVx = Math.cos(e.aimAngle) * 430;
                        e.dashVy = Math.sin(e.aimAngle) * 430;
                    } else if (e.type === 'spitter') {
                        for (const off of [-0.26, 0, 0.26]) {
                            this._spawnEnemyBullet(e.x, e.y, Math.cos(e.aimAngle + off) * 225, Math.sin(e.aimAngle + off) * 225, 5.5, '#ff9d3b', 0, e.dmg);
                        }
                        e.state = 'recover'; e.stateTimer = 0.95;
                    } else if (e.type === 'bouncer') {
                        this._spawnEnemyBullet(e.x, e.y, Math.cos(e.aimAngle) * 220, Math.sin(e.aimAngle) * 220, 6.5, '#ffd147', 2, e.dmg);
                        e.state = 'recover'; e.stateTimer = 1.05;
                    } else if (e.type === 'sentinel') {
                        const end = raycastSolidWall(e.x, e.y, e.aimAngle, 900, this.obstacles);
                        this.enemyLasers.push({ x1: e.x, y1: e.y, x2: end.x, y2: end.y, life: 0.26, maxLife: 0.26, dmg: e.dmg });
                        e.state = 'recover'; e.stateTimer = 1.15;
                    } else {
                        e.state = 'recover'; e.stateTimer = 1.05;
                    }
                }
            } else if (e.state === 'attack') {
                if (e.type === 'charger') {
                    const prevX = e.x, prevY = e.y;
                    e.x += e.dashVx * edt;
                    e.y += e.dashVy * edt;
                    resolveCircleObstacles(e, this.obstacles, false);
                    if (Math.hypot(e.x - prevX, e.y - prevY) < 1.5 || e.stateTimer <= 0) {
                        e.state = 'recover'; e.stateTimer = 0.85;
                    }
                }
            } else {
                // Recover window — player's clean opening!
                if (e.stateTimer <= 0) {
                    e.state = 'move';
                    e.stateTimer = 0.85 + Math.random() * 0.65;
                    const randA = Math.random() * Math.PI * 2;
                    e.moveDirX = Math.cos(randA);
                    e.moveDirY = Math.sin(randA);
                }
            }

            if (dist2(p.x, p.y, e.x, e.y) < (p.hurtbox + e.radius - 2) ** 2) {
                this._hurtPlayer(e.dmg);
            }
        }
    }

    // --- 3 TELEGRAPHED MULTI-PHASE BOSSES (Room 5, 10, 15) -------------------
    _updateBoss(dt) {
        const b = this.boss, p = this.player;
        b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
        if (b.freezeCd > 0) b.freezeCd = Math.max(0, b.freezeCd - dt);
        if (b.burnTimer > 0) { b.burnTimer -= dt; this._damageTarget(b, b.burnDps * dt, false, b.x, b.y); if (b.hp <= 0) return; }
        if (b.freezeTimer > 0) { b.freezeTimer = Math.max(0, b.freezeTimer - dt); return; }
        if (b.phase === 1 && b.hp / b.maxHp <= 0.5) {
            b.phase = 2;
            this.fx.spawnRing(b.x, b.y, 200, '#ff4a68', 0.5, 5);
            this.fx.spawnText(b.x, b.y - b.radius - 14, 'PHASE 2!', '#ff4a68', 18);
            if (this.audio) this.audio.playBossRoar();
        }

        const toP = Math.atan2(p.y - b.y, p.x - b.x);
        b.stateTimer -= dt;

        if (b.state === 'move') {
            const tx = ROOM_W * 0.5 + Math.sin(this.time * 0.9) * 140;
            const ty = 175 + Math.cos(this.time * 1.1) * 55;
            b.x += (tx - b.x) * 2.2 * dt;
            b.y += (ty - b.y) * 2.2 * dt;
            b.angle = toP;
            if (b.stateTimer <= 0) {
                b.state = 'telegraph';
                b.patternIdx = (b.patternIdx + 1) % 3;
                b.aimAngle = toP;
                b.laserAngle = toP;
                b.stateTimer = b.phase === 2 ? 0.65 : 0.85;
                // Boss 1 Mortar pattern pre-places danger rings!
                if (b.id === 'crimson_warden' && b.patternIdx === 2) {
                    for (let k = 0; k < (b.phase === 2 ? 4 : 3); k++) {
                        const ox = k === 0 ? p.x : clamp(p.x + (Math.random() - 0.5) * 180, 60, ROOM_W - 60);
                        const oy = k === 0 ? p.y : clamp(p.y + (Math.random() - 0.5) * 180, 120, ROOM_H - 70);
                        this.mortarZones.push({ x: ox, y: oy, r: 58, timer: 1.05, maxTimer: 1.05, dmg: b.dmg });
                    }
                }
            }
        } else if (b.state === 'telegraph') {
            if (b.stateTimer <= 0) {
                if (b.id === 'crimson_warden') {
                    if (b.patternIdx === 0) {
                        b.state = 'attack'; b.stateTimer = 0.55;
                        b.dashVx = Math.cos(b.aimAngle) * 440; b.dashVy = Math.sin(b.aimAngle) * 440;
                    } else if (b.patternIdx === 1) {
                        const n = b.phase === 2 ? 12 : 9;
                        for (let k = 0; k < n; k++) {
                            const a = b.aimAngle + (k / n) * Math.PI * 2;
                            this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 225, Math.sin(a) * 225, 6, '#ff4a68', 0, b.dmg);
                        }
                        b.state = 'recover'; b.stateTimer = 0.9;
                    } else {
                        b.state = 'recover'; b.stateTimer = 0.85;
                    }
                } else if (b.id === 'prism_architect') {
                    if (b.patternIdx === 0) {
                        // 4-Way Cross Laser Burst!
                        for (let k = 0; k < 4; k++) {
                            const a = b.laserAngle + (k / 4) * Math.PI * 2;
                            const end = raycastSolidWall(b.x, b.y, a, 900, this.obstacles);
                            this.enemyLasers.push({ x1: b.x, y1: b.y, x2: end.x, y2: end.y, life: 0.35, maxLife: 0.35, dmg: b.dmg });
                        }
                        b.state = 'recover'; b.stateTimer = 0.95;
                    } else if (b.patternIdx === 1) {
                        // Wall-Bouncing 5-Orb Fan!
                        for (let k = -2; k <= 2; k++) {
                            const a = b.aimAngle + k * 0.28;
                            this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 215, Math.sin(a) * 215, 6.5, '#ffd147', 2, b.dmg);
                        }
                        b.state = 'recover'; b.stateTimer = 1.0;
                    } else {
                        if (this.enemies.length < 3) {
                            this._createEnemy('spitter', 110, 220, 2.2, 0.8);
                            this._createEnemy('spitter', ROOM_W - 110, 220, 2.2, 0.8);
                        }
                        b.state = 'recover'; b.stateTimer = 0.8;
                    }
                } else {
                    // OMNIGON EMPEROR (Final Boss!)
                    if (b.patternIdx === 0) {
                        // Sweeping Curtain Wall with 1 clear gap!
                        const gap = 2 + Math.floor(Math.random() * 4);
                        const px = -Math.sin(b.aimAngle), py = Math.cos(b.aimAngle);
                        for (let k = 0; k < 8; k++) {
                            if (k === gap || k === gap + 1) continue;
                            const off = (k - 3.5) * 34;
                            this._spawnEnemyBullet(b.x + px * off, b.y + py * off, Math.cos(b.aimAngle) * 215, Math.sin(b.aimAngle) * 215, 6.5, '#ff47a3', 0, b.dmg);
                        }
                        b.state = 'recover'; b.stateTimer = 0.85;
                    } else if (b.patternIdx === 1) {
                        // Tri-Laser Lock!
                        for (const off of [-0.35, 0, 0.35]) {
                            const end = raycastSolidWall(b.x, b.y, b.aimAngle + off, 900, this.obstacles);
                            this.enemyLasers.push({ x1: b.x, y1: b.y, x2: end.x, y2: end.y, life: 0.34, maxLife: 0.34, dmg: b.dmg });
                        }
                        b.state = 'recover'; b.stateTimer = 0.9;
                    } else {
                        // Mortar Ring + Bouncing Orbs!
                        for (let k = 0; k < 3; k++) {
                            this.mortarZones.push({ x: clamp(p.x + (k - 1) * 90, 60, ROOM_W - 60), y: clamp(p.y + (Math.random() - 0.5) * 80, 120, ROOM_H - 70), r: 58, timer: 1.0, maxTimer: 1.0, dmg: b.dmg });
                        }
                        for (let k = -1; k <= 1; k++) {
                            const a = b.aimAngle + k * 0.4;
                            this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 225, Math.sin(a) * 225, 6.5, '#ffd147', 2, b.dmg);
                        }
                        b.state = 'recover'; b.stateTimer = 0.95;
                    }
                }
            }
        } else if (b.state === 'attack') {
            b.x += b.dashVx * dt; b.y += b.dashVy * dt;
            resolveCircleObstacles(b, this.obstacles, false);
            if (b.stateTimer <= 0) { b.state = 'recover'; b.stateTimer = 0.9; }
        } else {
            if (b.stateTimer <= 0) { b.state = 'move'; b.stateTimer = b.phase === 2 ? 0.75 : 1.05; }
        }

        if (dist2(p.x, p.y, b.x, b.y) < (p.hurtbox + b.radius - 4) ** 2) this._hurtPlayer(b.dmg);
    }

    _spawnEnemyBullet(x, y, vx, vy, r, color, bounces = 0, dmg = 16) {
        if (this.enemyBullets.length >= 160) this.enemyBullets.shift();
        this.enemyBullets.push({ x, y, px: x, py: y, vx, vy, r, color, bounces, dmg, life: 5.5 });
    }

    _updateEnemyBulletsAndHazards(dt) {
        const p = this.player;
        const slowRad2 = this.stats.slowField ? 175 * 175 : 0;

        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const eb = this.enemyBullets[i];
            eb.px = eb.x; eb.py = eb.y;
            eb.life -= dt;
            const slow = (slowRad2 > 0 && dist2(p.x, p.y, eb.x, eb.y) < slowRad2) ? 0.65 : 1.0;
            eb.x += eb.vx * slow * dt;
            eb.y += eb.vy * slow * dt;
            if (eb.life <= 0) { this.enemyBullets.splice(i, 1); continue; }

            const hit = checkBulletSolidHit(eb.x, eb.y, eb.px, eb.py, eb.r, this.obstacles);
            if (hit.hit) {
                if (eb.bounces > 0) {
                    eb.bounces -= 1;
                    const dot = eb.vx * hit.nx + eb.vy * hit.ny;
                    eb.vx -= 2 * dot * hit.nx;
                    eb.vy -= 2 * dot * hit.ny;
                    eb.x = hit.hitX; eb.y = hit.hitY;
                    this.fx.spawnBurst(eb.x, eb.y, eb.color, 3, 100, 2);
                } else {
                    this.enemyBullets.splice(i, 1); continue;
                }
            }
            if (dist2(p.x, p.y, eb.x, eb.y) < (p.hurtbox + eb.r) ** 2) {
                this.enemyBullets.splice(i, 1);
                this._hurtPlayer(eb.dmg);
            }
        }

        for (let i = this.enemyLasers.length - 1; i >= 0; i--) {
            const lz = this.enemyLasers[i];
            lz.life -= dt;
            if (this._ptSegDist(p.x, p.y, lz.x1, lz.y1, lz.x2, lz.y2) < p.hurtbox + 6) {
                this._hurtPlayer(lz.dmg);
            }
            if (lz.life <= 0) this.enemyLasers.splice(i, 1);
        }

        for (let i = this.mortarZones.length - 1; i >= 0; i--) {
            const mz = this.mortarZones[i];
            mz.timer -= dt;
            if (mz.timer <= 0) {
                this.fx.spawnRing(mz.x, mz.y, mz.r, '#ff4a68', 0.3, 4);
                this.fx.spawnBurst(mz.x, mz.y, '#ff4a68', 12, 180, 3);
                if (dist2(p.x, p.y, mz.x, mz.y) <= (mz.r + p.hurtbox) ** 2) {
                    this._hurtPlayer(mz.dmg);
                }
                this.mortarZones.splice(i, 1);
            }
        }
    }

    _hurtPlayer(dmg) {
        const p = this.player;
        if (p.invuln > 0 || this.over) return;

        if (this.stats.dodge > 0 && Math.random() < this.stats.dodge) {
            p.invuln = 0.45;
            this.fx.spawnRing(p.x, p.y, 38, '#52ffb8', 0.25, 2.5);
            this.fx.spawnText(p.x, p.y - 20, 'DODGE!', '#52ffb8', 14);
            return;
        }

        p.invuln = 0.95;
        if (p.shield > 0) {
            p.shield = 0;
            this.fx.spawnRing(p.x, p.y, 110, '#ffd147', 0.38, 4);
            this.fx.spawnText(p.x, p.y - 22, 'SHIELD BLOCKED!', '#ffd147', 14);
            if (this.audio) this.audio.playShieldBreak();
            return;
        }

        this.roomHullLost = true;
        p.hp -= dmg;
        this.fx.flash('#ff3b5c', 0.3);
        this.fx.addTrauma(0.55 * this.shakeScale);
        this.fx.spawnText(p.x, p.y - 22, `-${dmg}`, '#ff527a', 15);
        if (this.audio) this.audio.playHullHit();

        if (p.hp <= 0) {
            if (this.stats.hasRevive && !this.reviveUsed) {
                this.reviveUsed = true;
                p.hp = p.maxHp;
                p.invuln = 2.0;
                this.enemyBullets.length = 0;
                this.fx.spawnRing(p.x, p.y, 260, '#ffd147', 0.65, 6);
                this.fx.spawnText(p.x, p.y - 30, 'SECOND WIND!', '#ffd147', 20);
                if (this.audio) this.audio.playFever();
                return;
            }
            p.hp = 0;
            this.over = true;
            this.victory = false;
            this.pendingEvent = { type: 'defeat' };
        }
    }

    _updatePickups(dt) {
        const p = this.player;
        if (p.xp >= p.xpNeeded && !this.pendingEvent) {
            p.xp -= p.xpNeeded;
            p.level += 1;
            p.xpNeeded = Math.round(p.xpNeeded * 1.24 + 14);
            this.pendingEvent = { type: 'levelup', title: `LEVEL ${p.level} — PICK 1 SKILL`, roomIndex: this.roomIndex };
            if (this.audio) this.audio.playFever();
            return;
        }
        for (let i = this.pickups.length - 1; i >= 0; i--) {
            const pk = this.pickups[i];
            const d2 = dist2(p.x, p.y, pk.x, pk.y);
            if (pk.mag || this.roomCleared || d2 < 95 * 95) {
                pk.mag = true;
                const a = Math.atan2(p.y - pk.y, p.x - pk.x);
                pk.vx = Math.cos(a) * 620;
                pk.vy = Math.sin(a) * 620;
            } else {
                pk.vx *= Math.pow(0.05, dt);
                pk.vy *= Math.pow(0.05, dt);
            }
            pk.x += pk.vx * dt;
            pk.y += pk.vy * dt;
            if (d2 < 22 * 22) {
                this.pickups.splice(i, 1);
                if (pk.kind === 'heart') {
                    p.hp = Math.min(p.maxHp, p.hp + pk.val);
                    this.fx.spawnText(p.x, p.y - 20, `+${pk.val} HP`, '#52ffb8', 13);
                    if (this.audio) this.audio.playShopBuy(false);
                } else {
                    p.xp += pk.val;
                    if (this.audio) this.audio.playGeom(1.5);
                    if (p.xp >= p.xpNeeded && !this.pendingEvent) {
                        p.xp -= p.xpNeeded;
                        p.level += 1;
                        p.xpNeeded = Math.round(p.xpNeeded * 1.24 + 14);
                        this.pendingEvent = { type: 'levelup', title: `LEVEL ${p.level} — PICK 1 SKILL`, roomIndex: this.roomIndex };
                        if (this.audio) this.audio.playFever();
                    }
                }
            }
        }
    }

    _checkRoomClearAndDoor(dt) {
        const bossAlive = this.boss && this.boss.hp > 0;
        if (!this.roomCleared && this.enemies.length === 0 && !bossAlive) {
            this.roomCleared = true;
            this.roomsCleared += 1;
            this.enemyBullets.length = 0;
            this.enemyLasers.length = 0;
            this.mortarZones.length = 0;
            this.doorOpen = true;
            this.fx.spawnText(ROOM_W * 0.5, 86, 'ROOM CLEARED — EXIT OPEN ▲', '#52ffb8', 16);
            if (this.audio) this.audio.playShopBuy(true);

            if (this.roomIndex >= TOTAL_ROOMS) {
                this.over = true;
                this.victory = true;
                this.pendingEvent = { type: 'victory' };
                return;
            }
        }

        // Trigger special Archero-2 Room Providers (Angel / Valkyrie / Devil) once XP vacuum finishes!
        if (this.roomCleared && !this.encounterTriggered && this.pickups.length === 0 && !this.pendingEvent) {
            this.encounterTriggered = true;
            if (this.roomIndex === 4 || this.roomIndex === 9 || this.roomIndex === 14) {
                this.pendingEvent = { type: 'angel', roomIndex: this.roomIndex };
            } else if (this.roomIndex === 3 || this.roomIndex === 8 || this.roomIndex === 12) {
                this.pendingEvent = { type: 'valkyrie', roomIndex: this.roomIndex };
            } else if ((this.roomIndex === 5 || this.roomIndex === 10) && (!this.roomHullLost || Math.random() < 0.55)) {
                this.pendingEvent = { type: 'devil', roomIndex: this.roomIndex };
            }
        }

        // Walk through the glowing Top Exit Door to enter the next room!
        if (this.doorOpen) {
            this.doorPulse += dt * 4;
            const p = this.player;
            if (p.y <= WALL_T + 14 && p.x > DOOR_X && p.x < DOOR_X + DOOR_W) {
                this.enterRoom(this.roomIndex + 1);
            }
        }
    }

    _ptSegDist(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const l2 = dx * dx + dy * dy;
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
}
