// 60Hz Emergent Combat & Live Firing Range Simulation Engine (v3.0 — 3x3 Tactical Rig).
// Simulates Gun Row (Archero-2 3-bucket + Bolt/Blaze/Frost), Ship/Move Row
// (Recoil-Surfing, Stand Strong, Fiery Trail, Cloud Gust, Manta Clones, Reflector Mail,
// Revive), Aux/Swarm Row (Circling Orbs + Circle Web, Flying Strikes + Beam Strike,
// Sky Meteors, Companion Drones + Sprite King, Chrono-Acid Field), 14 DOOM/GeoWars
// Enemies, Devil Curses, and 3 Real Multi-Phase Act Bosses.

import { ENEMIES, BOSSES, CHASSIS_MAP } from './catalog.js';
import { compileRig } from './gun-engine.js';
import { SpringGrid, FxPool } from './grid-fx.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

export class ArenaSim {
    constructor({ width = 1200, height = 800, testRange = false, audio = null, shakeScale = 1.0, bulletAlpha = 1.0 } = {}) {
        this.w = width;
        this.h = height;
        this.testRange = testRange;
        this.audio = audio;
        this.shakeScale = shakeScale;
        this.bulletAlpha = bulletAlpha;
        this.grid = new SpringGrid(width, height, testRange ? 16 : 26, testRange ? 8 : 17);
        this.fx = new FxPool();
        this.resetEmpty();
    }

    resetEmpty() {
        this.time = 0;
        this.hitstop = 0;
        this.over = false;
        this.victory = false;
        this.plan = null;
        this.compiled = null;
        this.rigGrid = null;
        this.devilCurses = [];
        this.spawnIdx = 0;

        this.player = {
            x: this.w * 0.5,
            y: this.h * 0.5,
            vx: 0, vy: 0,
            angle: 0,
            radius: 13,
            speed: 325,
            color: '#57f2ff',
            hull: 3, maxHull: 3,
            revivesLeft: 0,
            shield: 1, shieldTimer: 0, shieldRecharge: 11,
            evasion: 0, invuln: 0,
            dashCd: 0, dashMaxCd: 1.3, dashTimer: 0, dashDirX: 1, dashDirY: 0,
            overdrive: 1, overdriveCharge: 0,
            fever: 0, feverTimer: 0,
            afterimages: [],
            recoilX: 0, recoilY: 0, recoilSpeed: 0,
            standTimer: 0, // Stand Strong stationary ramp (0..1)
            vampCounter: 0,
            exhaustCd: 0,
            trailCd: 0,
        };

        this.channelTimers = new Map();
        this.echoQueue = [];
        this.bullets = [];
        this.enemyBullets = [];
        this.vortices = [];
        this.clones = [];
        this.tracers = [];
        this.tethers = [];
        this.firePatches = []; // Fiery Path burning floor zones
        this.orbs = [];        // Row 2 Circling Orbs
        this.orbAngle = 0;
        this.orbLaserCd = 0.8;
        this.strikes = [];     // Row 2 Flying Strike Swords
        this.strikeAutoCd = 1.4;
        this.meteors = [];     // Row 2 Falling Sky Meteors
        this.meteorAutoCd = 1.6;
        this.drones = [];      // Row 2 Companion Drones
        this.enemies = [];
        this.geoms = [];
        this.prisms = [];
        this.beacon = null;
        this.boss = null;

        this.score = 0;
        this.kills = 0;
        this.geomsCollected = 0;
        this.multiplier = 1.0;
        this.peakMult = 1.0;
        this.hullLostThisWave = 0;
        this.beaconRewarded = false;
        this.damageByRow = [0, 0, 0]; // [GUN, SHIP/MOVE, AUX/SWARM]
        this.moveSpeedSamples = 0;
        this.moveSpeedAccum = 0;
        this.totalDamageDealt = 0;
        this.rangeWindowDmg = [];
        this.measuredDps = 0;
    }

    startWave({ rigGrid, chassisId, hull, maxHull, overdrive, metaBonuses = {}, devilCurses = [], plan }) {
        this.resetEmpty();
        this.plan = plan;
        this.metaBonuses = metaBonuses;
        this.rigGrid = rigGrid;
        this.devilCurses = devilCurses || [];
        const chDef = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
        this.compiled = compileRig(rigGrid, metaBonuses, this.devilCurses);
        const sh = this.compiled.ship;

        const survRank = metaBonuses.survival || 0;
        this.player.color = chDef.color;
        this.player.speed = Math.max(190, chDef.speed * (1 + sh.moveSpeedPct));
        this.player.radius = Math.round(13 * sh.hurtboxScale);
        this.player.evasion = sh.evasion;
        this.player.maxHull = maxHull ?? (chDef.hull + sh.bonusHull);
        this.player.hull = clamp(hull ?? this.player.maxHull, 1, this.player.maxHull);
        this.player.revivesLeft = sh.revive || 0;
        this.player.dashMaxCd = Math.max(0.42, chDef.dashCd * (1 - sh.dashCdr));
        this.player.overdrive = overdrive ?? 1;
        this.player.shieldRecharge = Math.max(3.8, (11.0 - survRank * 1.0) * (1 - sh.shieldCdr));
        this.player.magnetRadius = 120 + survRank * 25;
        this.player.shield = 1;

        this._rebuildAuxEntities();

        if (this.testRange) {
            this.player.x = this.w * 0.22;
            this.player.y = this.h * 0.5;
            this.player.angle = 0;
            this._spawnTestDummies();
            return;
        }

        this.prisms = [
            { x: this.w * 0.28, y: this.h * 0.34, r: 19, cd: 0, pulse: 0, color: '#52ffb8' },
            { x: this.w * 0.72, y: this.h * 0.66, r: 19, cd: 0, pulse: 0, color: '#57f2ff' },
        ];

        if (plan.isBoss) {
            this._spawnBoss(plan.cfg.act, plan.asc);
        }
    }

    updateTestRangeLoadout(rigGrid, chassisId, metaBonuses = {}, devilCurses = []) {
        this.rigGrid = rigGrid;
        this.devilCurses = devilCurses || [];
        const chDef = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
        this.player.color = chDef.color;
        this.compiled = compileRig(rigGrid, metaBonuses, this.devilCurses);
        this.bullets.length = 0;
        this.vortices.length = 0;
        this.tracers.length = 0;
        this.strikes.length = 0;
        this.meteors.length = 0;
        this.echoQueue.length = 0;
        this.rangeWindowDmg.length = 0;
        this.measuredDps = 0;
        this.channelTimers.clear();
        this._rebuildAuxEntities();
        if (!this.enemies.length) this._spawnTestDummies();
    }

    _rebuildAuxEntities() {
        const aux = this.compiled?.aux;
        if (!aux) return;
        this.orbs = [];
        const orbCount = Math.min(8, aux.orbs);
        for (let i = 0; i < orbCount; i++) {
            this.orbs.push({
                idx: i,
                x: this.player.x, y: this.player.y,
                color: aux.orbElement === 'blaze' ? '#ff8a3b' : '#6ec6ff',
                hitCd: new Map(),
            });
        }
        this.drones = [];
        const droneCount = Math.min(4, aux.drones);
        for (let i = 0; i < droneCount; i++) {
            const isKing = aux.spriteKing && i === 0;
            this.drones.push({
                idx: i, isKing,
                x: this.player.x, y: this.player.y,
                angle: 0,
                fireCd: 0.3 + i * 0.2,
                color: isKing ? '#ffd147' : '#7df5ff',
            });
        }
    }

    _spawnTestDummies() {
        this.enemies = [];
        const pts = [
            { x: this.w * 0.74, y: this.h * 0.50, r: 24, big: true },
            { x: this.w * 0.64, y: this.h * 0.25, r: 15, big: false },
            { x: this.w * 0.84, y: this.h * 0.27, r: 15, big: false },
            { x: this.w * 0.64, y: this.h * 0.75, r: 15, big: false },
            { x: this.w * 0.84, y: this.h * 0.73, r: 15, big: false },
        ];
        pts.forEach((p, idx) => {
            this.enemies.push({
                id: `dummy-${idx}`, type: p.big ? 'siege' : 'drifter',
                dummy: true, warpTimer: 0,
                x: p.x, y: p.y, bx: p.x, by: p.y, vx: 0, vy: 0,
                radius: p.r, hp: 999999, maxHp: 999999,
                color: p.big ? '#ff627d' : '#3cf0ff',
                shape: p.big ? 'cube' : 'diamond',
                angle: 0, hitFlash: 0, elite: p.big,
                burnTimer: 0, burnDps: 0, freezeTimer: 0,
            });
        });
    }

    _spawnBoss(act, asc) {
        const bDef = BOSSES[Math.min(3, act)] || BOSSES[3];
        const endlessScale = act > 3 ? Math.pow(2.4, act - 3) : 1;
        const hp = Math.round(bDef.hp * asc.hpMult * endlessScale);
        const boss = {
            ...bDef,
            x: this.w * 0.5, y: this.h * 0.26, vx: 0, vy: 0,
            hp, maxHp: hp, phase: 1, phaseInvuln: 0, angle: 0,
            attackTimer: 1.5, specialTimer: 3.0, summonTimer: 5.5,
            laserState: 'idle', laserTimer: 0, laserAngle: 0,
            hitFlash: 0, burnTimer: 0, burnDps: 0, freezeTimer: 0,
            facets: bDef.id === 'prism_warden' ? Array.from({ length: 6 }, (_, i) => ({
                idx: i, hp: Math.round(hp * 0.13), maxHp: Math.round(hp * 0.13), alive: true,
            })) : null,
            splitActive: false, twinA: null, twinB: null,
            formIndex: 0, formTimer: 8.5, partBreakBonus: false,
        };
        this.boss = boss;
        this.grid.applyImpulse(boss.x, boss.y, 340, 260);
        this.fx.spawnRing(boss.x, boss.y, 260, boss.color, 0.65, 5);
        this.fx.addTrauma(0.55);
        if (this.audio) this.audio.playBossRoar();
    }

    _pushBullet(bullet) {
        if (this.bullets.length >= 340) {
            const subIdx = this.bullets.findIndex(b => b.depth > 0);
            if (subIdx >= 0) this.bullets.splice(subIdx, 1);
            else this.bullets.shift();
        }
        this.bullets.push(bullet);
    }

    triggerDash(moveX, moveY) {
        const p = this.player;
        if (p.dashCd > 0 || this.over) return false;
        let dx = moveX, dy = moveY;
        const len = Math.hypot(dx, dy);
        if (len < 0.1) { dx = Math.cos(p.angle); dy = Math.sin(p.angle); }
        else { dx /= len; dy /= len; }
        p.dashCd = p.dashMaxCd;
        p.dashTimer = 0.18;
        p.invuln = Math.max(p.invuln, 0.28);
        p.dashDirX = dx;
        p.dashDirY = dy;
        this.grid.applyImpulse(p.x, p.y, 170, 140);
        this.fx.spawnBurst(p.x, p.y, p.color, 12, 240, 3.5);
        if (this.audio) this.audio.playDash();

        const sh = this.compiled?.ship;
        // Cloudfooted Dash Knockback Gust!
        if (sh?.dashGust > 0 && !this.testRange) {
            const rad = 210;
            const gustDmg = (this.compiled.aux.power || 20) * 1.4 * sh.dashGust;
            this.fx.spawnRing(p.x, p.y, rad, '#52ffb8', 0.32, 4);
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const e = this.enemies[i];
                if (e.warpTimer > 0) continue;
                if (dist2(p.x, p.y, e.x, e.y) < rad * rad) {
                    this._damageEnemy(e, gustDmg, 1, false, p.x, p.y, 260);
                }
            }
        }
        // Manta Clone on Dash!
        if (sh?.dashClone > 0 && !this.testRange) {
            this.clones.push({
                x: p.x, y: p.y, angle: p.angle,
                life: 2.4, maxLife: 2.4, fireTimer: 0.12, color: '#d96bff',
            });
            if (this.clones.length > 3) this.clones.shift();
        }
        // Void Strike bonus on Dash!
        if (this.compiled?.aux?.strikes > 0) {
            this._spawnStrike(p.x, p.y);
        }
        return true;
    }

    triggerOverdrive() {
        const p = this.player;
        if (p.overdrive <= 0 || this.over) return false;
        p.overdrive -= 1;
        p.invuln = Math.max(p.invuln, 0.95);
        this.enemyBullets.length = 0;
        this.grid.applyImpulse(p.x, p.y, 540, 340);
        this.fx.spawnRing(p.x, p.y, 480, '#ffd147', 0.55, 6);
        this.fx.spawnRing(p.x, p.y, 330, '#57f2ff', 0.42, 4);
        this.fx.flash('#ffd147', 0.34);
        this.fx.addTrauma(0.8);
        if (this.audio) this.audio.playOverdrive();

        const blastDmg = Math.max(180, (this.compiled?.dps.single || 100) * 1.5);
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.dummy || e.warpTimer > 0) continue;
            if (dist2(p.x, p.y, e.x, e.y) < 500 * 500) {
                this._damageEnemy(e, blastDmg, 1, true, p.x, p.y, 260);
            }
        }
        if (this.boss) this._damageBoss(blastDmg * 0.9, 1, true, p.x, p.y);
        return true;
    }

    step(dt, input) {
        dt = Math.min(0.05, dt);
        this.fx.update(dt);
        this.grid.update(dt);
        for (let i = this.tracers.length - 1; i >= 0; i--) {
            this.tracers[i].life -= dt;
            if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
        }

        if (this.over) return;
        if (this.hitstop > 0) { this.hitstop -= dt; return; }
        this.time += dt;

        this._updatePlayer(dt, input);
        const wantsFire = this.testRange || input.firing;
        this._updateWeapons(dt, wantsFire);

        for (let i = this.echoQueue.length - 1; i >= 0; i--) {
            const eq = this.echoQueue[i];
            eq.delay -= dt;
            if (eq.delay <= 0) {
                this._fireChannel(eq.ch, this.player.x, this.player.y, this.player.angle, eq.dmgScale, eq.depth, true);
                this.echoQueue.splice(i, 1);
            }
        }

        this._updateClones(dt);
        this._updateFirePatches(dt);
        this._updateAuxEngines(dt);

        if (this.testRange) {
            this._updateBullets(dt);
            this._updateVortices(dt);
            for (const e of this.enemies) {
                e.angle += dt * 1.2;
                e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
                e.x += (e.bx - e.x) * 8 * dt;
                e.y += (e.by - e.y) * 8 * dt;
            }
            const cutoff = this.time - 2.0;
            while (this.rangeWindowDmg.length && this.rangeWindowDmg[0].t < cutoff) this.rangeWindowDmg.shift();
            const sum = this.rangeWindowDmg.reduce((s, r) => s + r.d, 0);
            this.measuredDps = Math.round(sum / Math.min(2.0, Math.max(0.25, this.time)));
            return;
        }

        this._updateWaveDirector(dt);
        this._updatePrismsAndBeacon(dt);
        this._updateVortices(dt);
        this._updateBullets(dt);
        this._updateEnemies(dt);
        if (this.boss) this._updateBoss(dt);
        this._updateEnemyBullets(dt);
        this._updateGeoms(dt);

        if (this.plan.isBoss) {
            if (!this.boss || this.boss.hp <= 0) { this.over = true; this.victory = true; }
        } else {
            const allSpawned = this.spawnIdx >= this.plan.spawns.length;
            const speedCleared = allSpawned && this.enemies.length === 0;
            if (speedCleared || this.time >= this.plan.cfg.duration) {
                this.over = true;
                this.victory = true;
            }
        }
    }

    _updatePlayer(dt, input) {
        const p = this.player;
        const sh = this.compiled?.ship;
        p.invuln = Math.max(0, p.invuln - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.exhaustCd = Math.max(0, p.exhaustCd - dt);
        p.trailCd = Math.max(0, p.trailCd - dt);

        if (p.feverTimer > 0) {
            p.feverTimer -= dt;
            if (p.feverTimer <= 0) p.fever = 0;
        }

        if (p.shield < 1 && !this.testRange) {
            p.shieldTimer += dt;
            if (p.shieldTimer >= p.shieldRecharge) {
                p.shield = 1; p.shieldTimer = 0;
                this.fx.spawnRing(p.x, p.y, 44, '#57f2ff', 0.35, 3);
            }
        }

        if (this.testRange) {
            p.angle = Math.sin(this.time * 0.9) * 0.22;
            return;
        }

        if (p.dashTimer > 0) {
            p.dashTimer -= dt;
            p.vx = p.dashDirX * 880;
            p.vy = p.dashDirY * 880;
            p.afterimages.push({ x: p.x, y: p.y, angle: p.angle, life: 0.22 });
        } else {
            const mx = input.moveX || 0, my = input.moveY || 0;
            const len = Math.hypot(mx, my);
            const feverSpd = p.feverTimer > 0 ? 1.15 : 1.0;
            const tx = len > 0.05 ? (mx / Math.max(1, len)) * p.speed * feverSpd : 0;
            const ty = len > 0.05 ? (my / Math.max(1, len)) * p.speed * feverSpd : 0;
            p.vx += (tx - p.vx) * Math.min(1, 16 * dt);
            p.vy += (ty - p.vy) * Math.min(1, 16 * dt);
        }

        // Recoil Physics (Gentle dampener normally; UNBOUND Rocket-Surfing with Newtonian Jet / Super Kinetic!)
        const unbound = !!sh?.unboundRecoil;
        const maxRec = unbound ? 720 : 210;
        const rLen = Math.hypot(p.recoilX, p.recoilY);
        if (rLen > maxRec) { p.recoilX = (p.recoilX / rLen) * maxRec; p.recoilY = (p.recoilY / rLen) * maxRec; }
        p.recoilSpeed = Math.hypot(p.recoilX, p.recoilY);

        p.vx += p.recoilX;
        p.vy += p.recoilY;
        const decay = unbound ? 0.06 : 0.01;
        p.recoilX *= Math.pow(decay, dt);
        p.recoilY *= Math.pow(decay, dt);

        if (unbound && p.recoilSpeed > 210 && Math.random() < 0.45) {
            p.afterimages.push({ x: p.x, y: p.y, angle: p.angle, life: 0.16 });
        }

        p.x = clamp(p.x + p.vx * dt, p.radius + 8, this.w - p.radius - 8);
        p.y = clamp(p.y + p.vy * dt, p.radius + 8, this.h - p.radius - 8);

        const curSpd = Math.hypot(p.vx, p.vy);
        this.moveSpeedAccum += curSpd;
        this.moveSpeedSamples += 1;

        // Stand Strong ramp!
        if (sh?.standStrong > 0) {
            if (curSpd < 45) p.standTimer = Math.min(1, p.standTimer + dt * 0.36);
            else p.standTimer = Math.max(0, p.standTimer - dt * 0.65);
        } else {
            p.standTimer = 0;
        }

        // Fiery Path burning trail!
        if (sh?.fieryTrail > 0 && curSpd > 75 && p.trailCd <= 0) {
            p.trailCd = 0.22;
            this.firePatches.push({
                x: p.x, y: p.y, r: 30, life: 2.6, maxLife: 2.6,
                dps: (this.compiled.aux.power || 18) * 1.15 * sh.fieryTrail,
            });
            if (this.firePatches.length > 18) this.firePatches.shift();
        }

        if (input.hasManualAim) {
            p.angle = Math.atan2(input.aimY - p.y, input.aimX - p.x);
        } else {
            const target = this._findAutoAimTarget();
            if (target) {
                const desired = Math.atan2(target.y - p.y, target.x - p.x);
                let diff = desired - p.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                p.angle += diff * Math.min(1, 16 * dt);
            } else if (curSpd > 25) {
                p.angle = Math.atan2(p.vy, p.vx);
            }
        }

        for (let i = p.afterimages.length - 1; i >= 0; i--) {
            p.afterimages[i].life -= dt;
            if (p.afterimages[i].life <= 0) p.afterimages.splice(i, 1);
        }
    }

    _findAutoAimTarget() {
        const p = this.player;
        let best = null, bestScore = Infinity;
        for (const e of this.enemies) {
            if (e.warpTimer > 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            const prio = e.elite ? d * 0.72 : (e.type === 'sniper' || e.type === 'curtain' || e.type === 'well' ? d * 0.78 : d);
            if (prio < bestScore) { bestScore = prio; best = e; }
        }
        for (const pr of this.prisms) {
            if (pr.cd > 0) continue;
            let nearby = 0;
            for (const e of this.enemies) {
                if (e.warpTimer <= 0 && dist2(pr.x, pr.y, e.x, e.y) < 220 * 220) nearby++;
            }
            if (nearby >= 2) {
                const pd = Math.hypot(pr.x - p.x, pr.y - p.y) * 0.85;
                if (pd < bestScore) { bestScore = pd; best = pr; }
            }
        }
        if (this.boss && (!best || bestScore > 260)) {
            if (this.boss.splitActive && this.boss.twinA && this.boss.twinB) {
                return dist2(p.x, p.y, this.boss.twinA.x, this.boss.twinA.y) <= dist2(p.x, p.y, this.boss.twinB.x, this.boss.twinB.y)
                    ? this.boss.twinA : this.boss.twinB;
            }
            return this.boss;
        }
        return best || this.boss;
    }

    // --- ROW 2 AUX ENGINES (ORBS + WEB, STRIKES + BEAMS, METEORS, DRONES, FIELDS) ---
    _updateAuxEngines(dt) {
        const aux = this.compiled?.aux;
        if (!aux) return;
        const p = this.player;

        // 1. Circling Orbs + Beam Circle + Circle Web!
        if (this.orbs.length) {
            const orbitR = 76 * aux.radiusMult;
            const spdMult = 1 + (this.compiled.ship.moveSpeedPct > 0 ? this.compiled.ship.moveSpeedPct * 0.5 : 0);
            this.orbAngle += dt * 3.2 * aux.speedMult * spdMult;
            const orbDmg = aux.power * 1.15 * aux.orbDmgMult;

            for (let i = 0; i < this.orbs.length; i++) {
                const o = this.orbs[i];
                const a = this.orbAngle + (i / this.orbs.length) * Math.PI * 2;
                o.x = p.x + Math.cos(a) * orbitR;
                o.y = p.y + Math.sin(a) * orbitR;
                for (const [k, v] of o.hitCd.entries()) {
                    if (v - dt <= 0) o.hitCd.delete(k); else o.hitCd.set(k, v - dt);
                }
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const e = this.enemies[j];
                    if (e.warpTimer > 0 || o.hitCd.has(e)) continue;
                    if (dist2(o.x, o.y, e.x, e.y) < (e.radius + 14) ** 2) {
                        o.hitCd.set(e, 0.30);
                        this._damageEnemy(e, orbDmg, 2, false, o.x, o.y, 45);
                        if (aux.orbElement === 'bolt' || aux.magicBridge) this._chainLightning(e, orbDmg * 0.55, 3, 180, 2, '#6ec6ff');
                        if (aux.orbElement === 'blaze') this._applyBurn(e, orbDmg * 0.45);
                    }
                }
                if (this.boss && !o.hitCd.has(this.boss) && dist2(o.x, o.y, this.boss.x, this.boss.y) < (this.boss.radius + 14) ** 2) {
                    o.hitCd.set(this.boss, 0.30);
                    this._damageBoss(orbDmg, 2, false, o.x, o.y);
                }
            }

            // Circle Web: adjacent orbs connect with live laser web segments!
            if (aux.orbWeb && this.orbs.length >= 2) {
                const webDps = aux.power * 2.2 * aux.orbDmgMult;
                for (let i = 0; i < this.orbs.length; i++) {
                    const a = this.orbs[i], b = this.orbs[(i + 1) % this.orbs.length];
                    for (let j = this.enemies.length - 1; j >= 0; j--) {
                        const e = this.enemies[j];
                        if (e.warpTimer > 0) continue;
                        if (this._pointToSegmentDist(e.x, e.y, a.x, a.y, b.x, b.y) < e.radius + 7) {
                            this._damageEnemy(e, webDps * dt, 2, false, e.x, e.y, 0);
                        }
                    }
                }
            }

            // Beam Circle: Orbs periodically zap nearby enemies with lasers!
            if (aux.orbLasers) {
                this.orbLaserCd -= dt * aux.speedMult;
                if (this.orbLaserCd <= 0) {
                    this.orbLaserCd = 0.85;
                    for (const o of this.orbs) {
                        const tgt = this._closestEnemyTo(o.x, o.y, 320);
                        if (tgt) {
                            this.tracers.push({ x1: o.x, y1: o.y, x2: tgt.x, y2: tgt.y, color: '#8cecff', width: 3.5, life: 0.16, maxLife: 0.16 });
                            if (tgt === this.boss) this._damageBoss(orbDmg * 1.2, 2, false, tgt.x, tgt.y);
                            else this._damageEnemy(tgt, orbDmg * 1.2, 2, false, o.x, o.y, 20);
                        }
                    }
                }
            }
        }

        // 2. Flying Strike Swords (Assault Strike / Twin Strike / Magic Bridge / Beam Strike!)
        if (aux.strikes > 0) {
            this.strikeAutoCd -= dt * aux.speedMult;
            if (this.strikeAutoCd <= 0) {
                this.strikeAutoCd = aux.strikeBeams ? 0.95 : 1.55;
                this._spawnStrike(p.x, p.y);
            }
        }
        for (let i = this.strikes.length - 1; i >= 0; i--) {
            const st = this.strikes[i];
            st.life -= dt;
            if (st.life <= 0) { this.strikes.splice(i, 1); continue; }
            const tgt = this._closestEnemyTo(st.x, st.y, 560);
            if (tgt) {
                const desired = Math.atan2(tgt.y - st.y, tgt.x - st.x);
                let diff = desired - st.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                st.angle += clamp(diff, -8 * dt, 8 * dt);
            }
            st.x += Math.cos(st.angle) * 620 * dt;
            st.y += Math.sin(st.angle) * 620 * dt;

            // Beam Strike fires a laser bolt when lined up!
            if (aux.strikeBeams && !st.beamFired && tgt && dist2(st.x, st.y, tgt.x, tgt.y) < 280 * 280) {
                st.beamFired = true;
                this.tracers.push({ x1: st.x, y1: st.y, x2: tgt.x, y2: tgt.y, color: '#ffd147', width: 4.5, life: 0.18, maxLife: 0.18 });
                if (tgt === this.boss) this._damageBoss(st.dmg * 1.1, 2, true, tgt.x, tgt.y);
                else this._damageEnemy(tgt, st.dmg * 1.1, 2, true, st.x, st.y, 30);
            }

            let hit = false;
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const e = this.enemies[j];
                if (e.warpTimer > 0) continue;
                if (dist2(st.x, st.y, e.x, e.y) < (e.radius + 11) ** 2) {
                    this._damageEnemy(e, st.dmg, 2, false, st.x, st.y, 30);
                    if (aux.magicBridge) this._applyPrimaryElementTo(e, st.dmg, 2);
                    hit = true; break;
                }
            }
            if (!hit && this.boss && dist2(st.x, st.y, this.boss.x, this.boss.y) < (this.boss.radius + 11) ** 2) {
                this._damageBoss(st.dmg, 2, false, st.x, st.y);
                hit = true;
            }
            if (hit) this.strikes.splice(i, 1);
        }

        // 3. Sky Meteors (Meteor Pursuit / Super Meteor!)
        if (aux.superMeteor) {
            this.meteorAutoCd -= dt * aux.speedMult;
            if (this.meteorAutoCd <= 0) {
                this.meteorAutoCd = 1.25;
                this._spawnMeteor();
                this._spawnMeteor();
            }
        }
        for (let i = this.meteors.length - 1; i >= 0; i--) {
            const m = this.meteors[i];
            m.timer -= dt;
            if (m.timer <= 0) {
                this.fx.spawnRing(m.x, m.y, m.r, m.color, 0.36, 4);
                this.fx.spawnBurst(m.x, m.y, m.color, 16, 260, 3.6);
                this.grid.applyImpulse(m.x, m.y, m.r * 1.4, 180);
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const e = this.enemies[j];
                    if (e.warpTimer > 0) continue;
                    if (dist2(m.x, m.y, e.x, e.y) <= (m.r + e.radius) ** 2) {
                        this._damageEnemy(e, m.dmg, 2, true, m.x, m.y, 90);
                        this._applyBurn(e, m.dmg * 0.35);
                    }
                }
                if (this.boss && dist2(m.x, m.y, this.boss.x, this.boss.y) <= (m.r + this.boss.radius) ** 2) {
                    this._damageBoss(m.dmg, 2, true, m.x, m.y);
                }
                this.meteors.splice(i, 1);
            }
        }

        // 4. Companion Drones + Sprite King!
        for (let i = 0; i < this.drones.length; i++) {
            const dr = this.drones[i];
            const ang = this.time * 1.8 + (i / Math.max(1, this.drones.length)) * Math.PI * 2;
            const tx = p.x + Math.cos(ang) * 48;
            const ty = p.y + Math.sin(ang) * 48;
            dr.x += (tx - dr.x) * 8 * dt;
            dr.y += (ty - dr.y) * 8 * dt;
            dr.fireCd -= dt * aux.speedMult;
            if (dr.fireCd <= 0) {
                const tgt = this._closestEnemyTo(dr.x, dr.y, 460);
                if (tgt) {
                    dr.fireCd = dr.isKing ? 0.55 : 0.72;
                    dr.angle = Math.atan2(tgt.y - dr.y, tgt.x - dr.x);
                    const dmg = aux.power * (dr.isKing ? 1.6 : 0.85) * aux.droneDmgMult;
                    if (dr.isKing) {
                        this.tracers.push({ x1: dr.x, y1: dr.y, x2: tgt.x, y2: tgt.y, color: '#ffd147', width: 5, life: 0.18, maxLife: 0.18 });
                        if (tgt === this.boss) this._damageBoss(dmg, 2, true, tgt.x, tgt.y);
                        else {
                            this._damageEnemy(tgt, dmg, 2, true, dr.x, dr.y, 25);
                            if (aux.magicBridge) this._applyPrimaryElementTo(tgt, dmg, 2);
                        }
                    } else {
                        this._pushBullet({
                            row: 2, ch: this.compiled.channels[0],
                            x: dr.x, y: dr.y, px: dr.x, py: dr.y,
                            vx: Math.cos(dr.angle) * 680, vy: Math.sin(dr.angle) * 680,
                            angle: dr.angle, speed: 680, damage: dmg, isCrit: false,
                            color: '#7df5ff', size: 4.5, pierce: 0, bounces: 0, bounceRamp: 0,
                            splitDone: true, life: 0.8, maxLife: 0.8, depth: 1, hitSet: new Set(),
                            droneFrost: true,
                        });
                    }
                }
            }
        }
    }

    _spawnStrike(x, y) {
        const aux = this.compiled?.aux;
        if (!aux || this.strikes.length >= 24) return;
        const count = aux.strikeDouble ? 2 : 1;
        const dmg = aux.power * 1.15 * aux.strikeDmgMult;
        for (let k = 0; k < count; k++) {
            this.strikes.push({
                x: x + (Math.random() - 0.5) * 32,
                y: y + (Math.random() - 0.5) * 32,
                angle: Math.random() * Math.PI * 2,
                dmg, life: 2.2, beamFired: false,
                color: aux.strikeBeams ? '#ffd147' : '#d96bff',
            });
        }
    }

    _spawnMeteor(targetX = null, targetY = null) {
        const aux = this.compiled?.aux;
        if (!aux || this.meteors.length >= 12) return;
        let mx = targetX, my = targetY;
        if (mx === null || my === null) {
            const active = this.enemies.filter(e => e.warpTimer <= 0);
            if (active.length) {
                const pick = active[Math.floor(Math.random() * active.length)];
                mx = pick.x; my = pick.y;
            } else if (this.boss) {
                mx = this.boss.x; my = this.boss.y;
            } else {
                mx = this.w * (0.25 + Math.random() * 0.5);
                my = this.h * (0.25 + Math.random() * 0.5);
            }
        }
        const r = (aux.superMeteor ? 135 : 95) * aux.radiusMult;
        this.meteors.push({
            x: mx, y: my, r,
            timer: 0.52, maxTimer: 0.52,
            dmg: aux.power * (aux.superMeteor ? 2.4 : 1.75),
            color: aux.superMeteor ? '#ffd147' : '#ff8a3b',
        });
    }

    _closestEnemyTo(x, y, maxRange) {
        let best = null, bestD = maxRange * maxRange;
        for (const e of this.enemies) {
            if (e.warpTimer > 0) continue;
            const d = dist2(x, y, e.x, e.y);
            if (d < bestD) { bestD = d; best = e; }
        }
        if (!best && this.boss && dist2(x, y, this.boss.x, this.boss.y) < maxRange * maxRange) return this.boss;
        return best;
    }

    _updateFirePatches(dt) {
        for (let i = this.firePatches.length - 1; i >= 0; i--) {
            const fp = this.firePatches[i];
            fp.life -= dt;
            if (fp.life <= 0) { this.firePatches.splice(i, 1); continue; }
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const e = this.enemies[j];
                if (e.warpTimer > 0) continue;
                if (dist2(fp.x, fp.y, e.x, e.y) < (fp.r + e.radius) ** 2) {
                    this._damageEnemy(e, fp.dps * dt, 1, false, fp.x, fp.y, 0);
                    this._applyBurn(e, fp.dps * 0.4);
                }
            }
        }
    }

    _updateClones(dt) {
        for (let i = this.clones.length - 1; i >= 0; i--) {
            const cl = this.clones[i];
            cl.life -= dt;
            if (cl.life <= 0) { this.clones.splice(i, 1); continue; }
            cl.fireTimer -= dt;
            if (cl.fireTimer <= 0 && this.compiled) {
                cl.fireTimer = 0.25;
                const tgt = this._closestEnemyTo(cl.x, cl.y, 600);
                if (tgt) {
                    cl.angle = Math.atan2(tgt.y - cl.y, tgt.x - cl.x);
                    this._fireChannel(this.compiled.channels[0], cl.x, cl.y, cl.angle, 0.6, 1, true);
                }
            }
        }
    }

    _updateWeapons(dt, wantsFire) {
        if (!this.compiled) return;
        const p = this.player;
        const feverRof = p.feverTimer > 0 ? 1.4 : 1.0;
        const standRof = 1 + p.standTimer * 0.90;
        for (const ch of this.compiled.channels) {
            const key = `${ch.row}:${ch.col}`;
            const prev = this.channelTimers.get(key) || 0;
            const next = prev - dt * feverRof * standRof;
            if (wantsFire && next <= 0) {
                this.channelTimers.set(key, 1 / ch.fireRate);
                this._fireChannel(ch, p.x, p.y, p.angle, 1.0, 0);
            } else {
                this.channelTimers.set(key, Math.max(0, next));
            }
        }
    }

    _fireChannel(ch, originX, originY, aimAngle, dmgScale = 1.0, depth = 0, isEcho = false) {
        if (depth > 2) return;
        const p = this.player;
        const sh = this.compiled.ship;
        const aux = this.compiled.aux;
        const feverDmg = p.feverTimer > 0 ? 1.25 : 1.0;
        const standDmg = 1 + p.standTimer * 0.40;
        const kinCol3 = this.compiled.activeTagTier.kinetic >= 3 ? 1.45 : 1.0;
        const recoilDmg = sh.unboundRecoil ? (1 + (p.recoilSpeed / 12) * 0.012) * kinCol3 : 1.0;

        const finalDmg = ch.damage * dmgScale * feverDmg * standDmg * recoilDmg;

        if (depth === 0 && !this.testRange) {
            const feverRecoil = p.feverTimer > 0 && !sh.unboundRecoil ? 0.3 : 1.0;
            const kick = ch.recoil * 0.72 * feverRecoil;
            p.recoilX -= Math.cos(aimAngle) * kick;
            p.recoilY -= Math.sin(aimAngle) * kick;
            this.grid.applyImpulse(originX, originY, 85 + ch.size * 5, 22 + ch.recoil * 0.45);
            if (ch.recoil >= 65) {
                this.fx.addTrauma(0.08 * this.shakeScale);
                this.fx.spawnBurst(originX + Math.cos(aimAngle) * 20, originY + Math.sin(aimAngle) * 20, '#fff2b8', 4, 210, 2.5);
            }
            // Newtonian Jet Exhaust behind ship!
            if (sh.recoilExhaust > 0 && p.exhaustCd <= 0) {
                p.exhaustCd = 0.14;
                const backAng = aimAngle + Math.PI;
                const exX = originX + Math.cos(backAng) * 16;
                const exY = originY + Math.sin(backAng) * 16;
                this.fx.spawnBurst(exX, exY, '#ff9d3b', 5, 260, 3.2);
                this._pushBullet({
                    row: 1, ch,
                    x: exX, y: exY, px: exX, py: exY,
                    vx: Math.cos(backAng) * 430, vy: Math.sin(backAng) * 430,
                    angle: backAng, speed: 430,
                    damage: ch.elementalAtk * 0.75 * sh.recoilExhaust,
                    isCrit: false, color: '#ff9d3b', size: 7.5,
                    pierce: 2, bounces: 0, bounceRamp: 0, splitDone: true,
                    life: 0.24, maxLife: 0.24, depth: 1, hitSet: new Set(),
                });
            }
            // Assault Strike & Meteor Pursuit chance on shoot!
            if (aux.strikes > 0 && Math.random() < Math.min(0.45, 0.18 * aux.strikes)) {
                this._spawnStrike(originX, originY);
            }
            if (aux.meteors > 0 && Math.random() < Math.min(0.40, 0.14 * aux.meteors)) {
                this._spawnMeteor();
            }
        }
        if (this.audio && !this.testRange && depth === 0) {
            this.audio.playShoot(ch.pattern, this.compiled?.caliber.tier || 1);
        }

        if (!isEcho && ch.echoCount > 0 && depth === 0) {
            for (let e = 1; e <= ch.echoCount; e++) {
                this.echoQueue.push({ ch, delay: e * 0.14, dmgScale: dmgScale * ch.echoDmgRatio, depth });
            }
        }

        const count = ch.projectiles;
        const spreadRad = (ch.spread * Math.PI) / 180;
        const spawnDist = depth === 0 ? 18 : 4;

        for (let i = 0; i < count; i++) {
            let offset = 0;
            if (count > 1) offset = ((i / (count - 1)) - 0.5) * spreadRad;
            else if (spreadRad > 0.02) offset = (Math.random() - 0.5) * spreadRad * 0.6;
            const ang = aimAngle + offset;
            const bx = originX + Math.cos(ang) * spawnDist;
            const by = originY + Math.sin(ang) * spawnDist;
            const isCrit = Math.random() < ch.critChance;
            const maxLife = ch.range / Math.max(120, ch.speed);

            this._pushBullet({
                row: depth === 0 ? 0 : 1,
                ch,
                x: bx, y: by, px: bx, py: by,
                vx: Math.cos(ang) * ch.speed, vy: Math.sin(ang) * ch.speed,
                angle: ang, speed: ch.speed,
                damage: finalDmg * (isCrit ? ch.critMult : 1),
                isCrit,
                color: isCrit ? '#fff28a' : ch.color,
                size: ch.size * (isCrit ? 1.15 : 1),
                pierce: ch.pierce,
                bounces: ch.bounces,
                bounceRamp: ch.bounceRamp,
                splitDone: !ch.splitMid,
                life: maxLife, maxLife, depth,
                hitSet: new Set(),
            });

            if (ch.pattern === 'rail' && depth === 0) {
                this.tracers.push({
                    x1: bx, y1: by, x2: bx + Math.cos(ang) * 280, y2: by + Math.sin(ang) * 280,
                    color: isCrit ? '#fff28a' : ch.color, width: ch.size * 0.75, life: 0.15, maxLife: 0.15,
                });
            }
        }
    }

    _updateBullets(dt) {
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            b.px = b.x; b.py = b.y;
            b.life -= dt;
            if (b.life <= 0) { this.bullets.splice(i, 1); continue; }

            if (b.ch.homing > 0 && b.row === 0) {
                let target = null, bestD = 440 * 440;
                for (const e of this.enemies) {
                    if (e.warpTimer > 0 || b.hitSet.has(e)) continue;
                    const d = dist2(b.x, b.y, e.x, e.y);
                    if (d < bestD) { bestD = d; target = e; }
                }
                if (!target && this.boss) target = this.boss;
                if (target) {
                    const desired = Math.atan2(target.y - b.y, target.x - b.x);
                    let diff = desired - Math.atan2(b.vy, b.vx);
                    while (diff > Math.PI) diff -= Math.PI * 2;
                    while (diff < -Math.PI) diff += Math.PI * 2;
                    const newAng = Math.atan2(b.vy, b.vx) + clamp(diff, -b.ch.homing * dt, b.ch.homing * dt);
                    b.vx = Math.cos(newAng) * b.speed;
                    b.vy = Math.sin(newAng) * b.speed;
                }
            }

            // Gravity Wells bend bullets
            for (const e of this.enemies) {
                if (e.type !== 'well' || e.warpTimer > 0) continue;
                const dx = e.x - b.x, dy = e.y - b.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < 240 * 240 && d2 > 64) {
                    const d = Math.sqrt(d2);
                    b.vx += (dx / d) * (1 - d / 240) * 950 * dt;
                    b.vy += (dy / d) * (1 - d / 240) * 950 * dt;
                }
            }

            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.angle = Math.atan2(b.vy, b.vx);

            // Split Prism: splits into 3 angled shards mid-flight!
            if (!b.splitDone && b.life < b.maxLife * 0.62) {
                b.splitDone = true;
                for (const delta of [-0.30, 0.30]) {
                    const na = b.angle + delta;
                    this._pushBullet({
                        ...b,
                        vx: Math.cos(na) * b.speed, vy: Math.sin(na) * b.speed,
                        damage: b.damage * 0.48, size: Math.max(3, b.size * 0.78),
                        splitDone: true, depth: 1, hitSet: new Set(b.hitSet),
                    });
                }
            }

            // Wall collision / Ricochet Bounce
            let wallHit = null;
            if (b.x < 6) wallHit = 'left';
            else if (b.x > this.w - 6) wallHit = 'right';
            else if (b.y < 6) wallHit = 'top';
            else if (b.y > this.h - 6) wallHit = 'bottom';

            if (wallHit) {
                if (b.bounces > 0) {
                    b.bounces -= 1;
                    if (wallHit === 'left' || wallHit === 'right') { b.vx = -b.vx; b.x = clamp(b.x, 8, this.w - 8); }
                    else { b.vy = -b.vy; b.y = clamp(b.y, 8, this.h - 8); }
                    b.damage *= (1 + b.bounceRamp);
                    b.hitSet.clear();
                    this.fx.wallFlash[wallHit] = 1;
                    this.fx.spawnBurst(b.x, b.y, b.color, 4, 150, 2.5);
                } else {
                    this.bullets.splice(i, 1);
                    continue;
                }
            }

            // Shootable Arena Prisms
            for (const pr of this.prisms) {
                if (pr.cd <= 0 && dist2(b.x, b.y, pr.x, pr.y) < (pr.r + b.size + 10) ** 2) {
                    pr.cd = 0.50; pr.pulse = 1;
                    this.fx.spawnRing(pr.x, pr.y, 96, pr.color, 0.35, 3);
                    for (let k = 0; k < 6; k++) {
                        const a = (k / 6) * Math.PI * 2 + this.time;
                        this._pushBullet({
                            ...b, x: pr.x + Math.cos(a) * 22, y: pr.y + Math.sin(a) * 22,
                            vx: Math.cos(a) * b.speed, vy: Math.sin(a) * b.speed,
                            damage: b.damage * 0.78, bounces: 0, splitDone: true, depth: 1,
                            life: 0.6, maxLife: 0.6, hitSet: new Set(),
                        });
                    }
                    break;
                }
            }

            // Enemy collisions
            let consumed = false;
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const e = this.enemies[j];
                if (e.warpTimer > 0 || b.hitSet.has(e)) continue;
                const rr = e.radius + b.size;
                if (dist2(b.x, b.y, e.x, e.y) <= rr * rr) {
                    b.hitSet.add(e);
                    this._onBulletHitEnemy(b, e);
                    if (b.pierce > 0) { b.pierce -= 1; b.damage *= 0.92; }
                    else { consumed = true; break; }
                }
            }

            // Boss collision
            if (!consumed && this.boss && !b.hitSet.has(this.boss)) {
                const hitTargets = this.boss.splitActive && this.boss.twinA && this.boss.twinB
                    ? [this.boss.twinA, this.boss.twinB] : [this.boss];
                for (const t of hitTargets) {
                    const rr = (t.radius || this.boss.radius) + b.size;
                    if (dist2(b.x, b.y, t.x, t.y) <= rr * rr) {
                        b.hitSet.add(this.boss);
                        this._onBulletHitBoss(b, t.x, t.y);
                        if (b.pierce > 0) b.pierce -= 1;
                        else consumed = true;
                        break;
                    }
                }
            }

            if (consumed) this.bullets.splice(i, 1);
        }
    }

    _applyBurn(e, dps) {
        if (e.dummy) return;
        const blazeTier = this.compiled?.activeTagTier?.blaze || 0;
        e.burnTimer = 3.0;
        e.burnDps = Math.max(e.burnDps || 0, dps * (blazeTier >= 2 ? 1.8 : 1.0));
    }

    _applyFrost(e, power = 1.0) {
        if (e.dummy) return;
        const frostTier = this.compiled?.activeTagTier?.frost || 0;
        e.freezeTimer = Math.max(e.freezeTimer || 0, (frostTier >= 2 ? 2.1 : 1.4) * Math.min(1.5, power));
    }

    _applyPrimaryElementTo(e, baseDmg, rowIdx) {
        const ch = this.compiled?.channels[0];
        if (!ch) return;
        if (ch.chains > 0) this._chainLightning(e, ch.elementalAtk * ch.boltDmg, ch.chains, ch.chainRange, rowIdx, '#6ec6ff');
        if (ch.burnDmg > 0) this._applyBurn(e, ch.elementalAtk * ch.burnDmg);
        if (ch.frostPower > 0) this._applyFrost(e, ch.frostPower);
    }

    _onBulletHitEnemy(b, e) {
        let dmg = b.damage;
        if (!e.dummy && (e.type === 'aegis' || e.shieldedByAegis || e.innateShield)) {
            const incomingAng = Math.atan2(b.y - e.y, b.x - e.x);
            let diff = incomingAng - (e.shieldAngle ?? e.angle);
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 1.05 && b.ch.chains === 0) {
                dmg *= 0.35;
                this.fx.spawnBurst(b.x, b.y, '#4c9eff', 4, 140, 2);
            }
        }
        if (!e.dummy && e.type === 'pylon' && (b.ch.chains > 0 || b.ch.pattern === 'rail' || b.ch.pierce >= 2)) {
            if (!e.overloaded) this.fx.spawnText(e.x, e.y - 22, 'FENCE OVERLOADED!', '#57f2ff', 13);
            e.overloaded = 2.6;
        }

        const killed = this._damageEnemy(e, dmg, b.row, b.isCrit, b.x, b.y, b.ch.knockback);

        // Archero-2 Elemental On-Hit Procs (scale with elementalAtk — full power even on Split/Fan shots!)
        if (b.ch.chains > 0) {
            const boltDmg = b.ch.elementalAtk * b.ch.boltDmg;
            this._chainLightning(e, boltDmg, b.ch.chains, b.ch.chainRange, b.row, '#6ec6ff');
            if (this.compiled.activeTagTier.bolt >= 3) {
                this._chainLightning(e, boltDmg * 0.75, b.ch.chains, b.ch.chainRange, b.row, '#ffd147');
            }
        }
        if (b.ch.burnDmg > 0) this._applyBurn(e, b.ch.elementalAtk * b.ch.burnDmg);
        if (b.ch.frostPower > 0 || b.droneFrost) this._applyFrost(e, b.ch.frostPower || 1);

        // Void Col 3 Singularity Overdrive on Crit!
        if (b.isCrit && this.compiled.activeTagTier.void >= 3) {
            this.vortices.push({ x: e.x, y: e.y, r: 100, life: 0.5, maxLife: 0.5, dmg: b.ch.elementalAtk * 1.1, row: 2, color: '#d96bff' });
        }

        if (killed && this.compiled.aux.meteors > 0 && Math.random() < 0.25) {
            this._spawnMeteor(e.x, e.y);
        }
    }

    _onBulletHitBoss(b, tx, ty) {
        let dmg = b.damage;
        if (this.boss.id === 'omnigon_core' && this.boss.formIndex === 0) {
            const incomingAng = Math.atan2(b.y - ty, b.x - tx);
            let diff = incomingAng - this.boss.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 1.4 && b.ch.chains === 0) {
                dmg *= 0.38;
                this.fx.spawnBurst(b.x, b.y, '#4c9eff', 4, 150, 2);
            }
        }
        this._damageBoss(dmg, b.row, b.isCrit, b.x, b.y);
        if (b.ch.chains > 0) this._chainLightning(this.boss, b.ch.elementalAtk * b.ch.boltDmg, b.ch.chains, 260, b.row, '#6ec6ff');
        if (b.ch.burnDmg > 0) this._applyBurn(this.boss, b.ch.elementalAtk * b.ch.burnDmg);
    }

    _updateVortices(dt) {
        for (let i = this.vortices.length - 1; i >= 0; i--) {
            const v = this.vortices[i];
            v.life -= dt;
            for (const e of this.enemies) {
                if (e.dummy || e.warpTimer > 0) continue;
                const dx = v.x - e.x, dy = v.y - e.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < v.r * v.r && d2 > 4) {
                    const d = Math.sqrt(d2);
                    e.x += (dx / d) * 220 * dt; e.y += (dy / d) * 220 * dt;
                }
            }
            if (v.life <= 0) {
                this.fx.spawnRing(v.x, v.y, v.r * 1.15, v.color, 0.3, 4);
                this.fx.spawnBurst(v.x, v.y, v.color, 12, 220, 3);
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const e = this.enemies[j];
                    if (e.warpTimer > 0) continue;
                    if (dist2(v.x, v.y, e.x, e.y) <= (v.r + e.radius) ** 2) {
                        this._damageEnemy(e, v.dmg, v.row ?? 2, false, v.x, v.y, 60);
                    }
                }
                if (this.boss && dist2(v.x, v.y, this.boss.x, this.boss.y) <= (v.r + this.boss.radius) ** 2) {
                    this._damageBoss(v.dmg, v.row ?? 2, false, v.x, v.y);
                }
                this.vortices.splice(i, 1);
            }
        }
    }

    _chainLightning(firstTarget, dmg, jumps, range, rowIdx, color) {
        const hit = new Set([firstTarget]);
        let curr = firstTarget;
        for (let step = 0; step < jumps; step++) {
            let next = null, bestD = range * range;
            for (const e of this.enemies) {
                if (e.warpTimer > 0 || hit.has(e)) continue;
                const d = dist2(curr.x, curr.y, e.x, e.y);
                if (d < bestD) { bestD = d; next = e; }
            }
            if (!next) break;
            hit.add(next);
            if (next.type === 'pylon') next.overloaded = 2.6;
            this.fx.spawnBolt(curr.x, curr.y, next.x, next.y, color, 0.16, 2.5);
            this._damageEnemy(next, dmg, rowIdx, false, curr.x, curr.y, 15);
            curr = next;
            dmg *= 0.85;
        }
    }

    _damageEnemy(e, dmg, rowIdx, isCrit, hitX, hitY, knockback = 30) {
        // Chrono-Acid Field vulnerability + Super Freeze vulnerability!
        if (!e.dummy) {
            const aux = this.compiled?.aux;
            if (aux?.vulnField > 0 && dist2(this.player.x, this.player.y, e.x, e.y) < (185 * aux.radiusMult) ** 2) {
                dmg *= (1 + aux.vulnField);
            }
            if (e.freezeTimer > 0 && this.compiled.activeTagTier.frost >= 2) {
                dmg *= 1.35;
            }
        }
        if (rowIdx >= 0 && rowIdx < 3) this.damageByRow[rowIdx] += dmg;
        this.totalDamageDealt += dmg;
        e.hitFlash = 1;

        if (this.testRange) {
            this.rangeWindowDmg.push({ t: this.time, d: dmg });
            if (isCrit || Math.random() < 0.25) {
                this.fx.spawnText(e.x + (Math.random() - 0.5) * 20, e.y - e.radius, `${Math.round(dmg)}`, isCrit ? '#ffd147' : '#ffffff', isCrit ? 15 : 12);
            }
            this.fx.spawnBurst(hitX, hitY, e.color, 3, 140, 2.2);
            return false;
        }

        e.hp -= dmg;

        // Knockback + Wall-Slam Pinball!
        if (knockback !== 0 && e.type !== 'siege' && e.type !== 'well') {
            const ang = Math.atan2(e.y - hitY, e.x - hitX);
            const kb = (e.elite ? 0.4 : 1) * knockback * 0.095;
            const nx = e.x + Math.cos(ang) * kb;
            const ny = e.y + Math.sin(ang) * kb;
            const slammedWall = knockback >= 40 && (nx <= e.radius + 8 || nx >= this.w - e.radius - 8 || ny <= e.radius + 8 || ny >= this.h - e.radius - 8);
            e.x = clamp(nx, e.radius + 6, this.w - e.radius - 6);
            e.y = clamp(ny, e.radius + 6, this.h - e.radius - 6);
            if (slammedWall && e.hp > 0) {
                const mult = this.compiled?.ship?.wallSlamMult || 1.0;
                const slamDmg = Math.max(18, e.maxHp * 0.24 * mult);
                e.hp -= slamDmg;
                this.damageByRow[1] += slamDmg;
                this.fx.spawnBurst(e.x, e.y, '#ffd147', 8, 220, 3);
                this.fx.spawnText(e.x, e.y - e.radius - 6, `SLAM ${Math.round(slamDmg)}!`, '#ffd147', 13);
            }
        }

        if (isCrit) this.fx.spawnText(e.x, e.y - e.radius - 4, `${Math.round(dmg)}!`, '#ffd147', 14);

        if (e.hp <= 0) {
            const idx = this.enemies.indexOf(e);
            if (idx >= 0) this.enemies.splice(idx, 1);
            this._onEnemyKilled(e);
            return true;
        }
        return false;
    }

    _onEnemyKilled(e) {
        this.kills += 1;
        this.score += Math.round((e.elite ? 180 : 40) * this.multiplier);
        this._spawnGeoms(e.x, e.y, e.elite ? e.geoms * 2 : e.geoms);
        this.fx.spawnBurst(e.x, e.y, e.color, e.elite ? 22 : 11, e.elite ? 290 : 210, e.elite ? 4.2 : 3);
        this.grid.applyImpulse(e.x, e.y, e.elite ? 190 : 105, e.elite ? 150 : 65);
        if (e.elite) {
            this.fx.spawnRing(e.x, e.y, 110, '#ffd147', 0.38, 3.5);
            this.fx.addTrauma(0.28 * this.shakeScale);
            this.hitstop = Math.max(this.hitstop, 0.022);
            this.player.overdriveCharge += 28;
        }
        if (this.audio) this.audio.playKill(this.multiplier, e.elite);

        // Vampiric Heart kill regen
        const vampKills = this.compiled?.ship?.vampKills || 0;
        if (vampKills > 0) {
            this.player.vampCounter += 1;
            if (this.player.vampCounter >= vampKills) {
                this.player.vampCounter = 0;
                if (this.player.hull < this.player.maxHull) {
                    this.player.hull += 1;
                    this.fx.spawnRing(this.player.x, this.player.y, 70, '#52ffb8', 0.4, 3);
                    this.fx.spawnText(this.player.x, this.player.y - 28, '+1 ♥ REGEN!', '#52ffb8', 15);
                }
            }
        }

        // Blaze Col 3 Inferno Overdrive: burning enemies explode on death!
        if (e.burnTimer > 0 && this.compiled.activeTagTier.blaze >= 3) {
            this.fx.spawnRing(e.x, e.y, 115, '#ff8a3b', 0.3, 3.5);
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const o = this.enemies[j];
                if (o.warpTimer <= 0 && dist2(e.x, e.y, o.x, o.y) < 115 * 115) {
                    this._damageEnemy(o, e.maxHp * 0.45, 0, false, e.x, e.y, 50);
                }
            }
        }
        // Frost Shatter / Permafrost Col 3!
        if (e.freezeTimer > 0) {
            this.fx.spawnRing(e.x, e.y, 90, '#7df5ff', 0.28, 3);
            const shards = this.compiled.activeTagTier.frost >= 3 ? 6 : 3;
            for (let k = 0; k < shards; k++) {
                const a = (k / shards) * Math.PI * 2;
                this._pushBullet({
                    row: 0, ch: this.compiled.channels[0],
                    x: e.x, y: e.y, px: e.x, py: e.y,
                    vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
                    angle: a, speed: 560, damage: this.compiled.aux.power * 0.9,
                    isCrit: false, color: '#7df5ff', size: 4.5, pierce: 1,
                    bounces: 0, bounceRamp: 0, splitDone: true, life: 0.42, maxLife: 0.42,
                    depth: 1, hitSet: new Set([e]),
                });
            }
        }
        // Pursuit Strike on kill!
        if (this.compiled.aux.strikes > 0 && Math.random() < 0.35) this._spawnStrike(e.x, e.y);

        // Charge FEVER
        if (this.player.feverTimer <= 0) {
            const ovRank = this.metaBonuses?.overdrive || 0;
            this.player.fever = Math.min(100, this.player.fever + (e.elite ? 14 : 2.8) * (1 + ovRank * 0.15));
            if (this.player.fever >= 100) {
                this.player.feverTimer = 6.0;
                this.fx.spawnRing(this.player.x, this.player.y, 320, '#ffd147', 0.5, 5);
                this.fx.spawnText(this.player.x, this.player.y - 36, 'BIG GUN FEVER!', '#ffd147', 20);
                if (this.audio) this.audio.playFever();
            }
        }

        // Devil Curse: death_ring
        if (this.devilCurses.includes('death_ring') && e.type !== 'shard') {
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + e.angle;
                this._spawnEnemyBullet(e.x, e.y, Math.cos(a) * 180, Math.sin(a) * 180, 4.5, '#ff4a68');
            }
        }

        if (e.type === 'splitter') {
            for (let k = 0; k < 3; k++) {
                const a = (k / 3) * Math.PI * 2 + Math.random();
                this._spawnEnemy('shard', false, e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18, null, 0);
            }
        }
        if (e.type === 'well') {
            this.fx.spawnRing(e.x, e.y, 195, '#d96bff', 0.42, 4);
            this.grid.applyImpulse(e.x, e.y, 260, 220);
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const other = this.enemies[i];
                if (other.warpTimer <= 0 && dist2(e.x, e.y, other.x, other.y) < 195 * 195) {
                    this._damageEnemy(other, e.maxHp * 0.72, 2, true, e.x, e.y, -120);
                }
            }
        }
    }

    _damageBoss(dmg, rowIdx, isCrit, hitX, hitY) {
        const b = this.boss;
        if (!b || b.hp <= 0) return;
        if (b.phaseInvuln > 0) { this.fx.spawnBurst(hitX, hitY, '#ffffff', 3, 120, 2); return; }
        let effectiveDmg = dmg;

        if (b.facets) {
            const ang = Math.atan2(hitY - b.y, hitX - b.x) - b.angle;
            const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const fIdx = Math.floor((norm / (Math.PI * 2)) * 6) % 6;
            const facet = b.facets[fIdx];
            if (facet && facet.alive) {
                facet.hp -= dmg;
                effectiveDmg = dmg * 0.50;
                if (facet.hp <= 0) {
                    facet.alive = false;
                    this.fx.spawnBurst(hitX, hitY, '#ffd147', 24, 290, 4);
                    this.fx.spawnText(hitX, hitY - 12, 'FACET SHATTERED! LASER DOWN', '#ffd147', 15);
                    this._spawnGeoms(hitX, hitY, 8);
                    this.hitstop = 0.032;
                    this.fx.addTrauma(0.35 * this.shakeScale);
                    if (b.facets.every(f => !f.alive)) b.partBreakBonus = true;
                }
            } else {
                effectiveDmg = dmg * 1.45;
            }
        }

        if (rowIdx >= 0 && rowIdx < 3) this.damageByRow[rowIdx] += effectiveDmg;
        this.totalDamageDealt += effectiveDmg;
        b.hp -= effectiveDmg;
        b.hitFlash = 1;
        this.fx.spawnBurst(hitX, hitY, isCrit ? '#ffd147' : b.color, 4, 160, 2.5);

        const hpRatio = b.hp / b.maxHp;
        if (b.phase === 1 && hpRatio <= 0.55) {
            b.phase = 2; b.phaseInvuln = 1.15;
            this.fx.spawnRing(b.x, b.y, 340, '#ff527a', 0.55, 5);
            this.fx.spawnText(b.x, b.y - b.radius - 16, b.id === 'graviton_loom' ? 'TWIN CORE SPLIT!' : 'PHASE 2!', '#ff527a', 20);
            this.hitstop = 0.04; this.fx.addTrauma(0.5 * this.shakeScale);
            if (this.audio) this.audio.playBossRoar();
            if (b.id === 'graviton_loom') {
                b.splitActive = true;
                b.twinA = { x: b.x - 140, y: b.y, radius: 34 };
                b.twinB = { x: b.x + 140, y: b.y, radius: 34 };
            }
        } else if (b.id === 'omnigon_core' && b.phase === 2 && hpRatio <= 0.25) {
            b.phase = 3; b.phaseInvuln = 1.25;
            this.fx.spawnRing(b.x, b.y, 380, '#ffd147', 0.65, 6);
            this.fx.spawnText(b.x, b.y - b.radius - 16, 'FINAL MELTDOWN!', '#ffd147', 22);
            this.hitstop = 0.045; this.fx.addTrauma(0.65 * this.shakeScale);
            if (this.audio) this.audio.playBossRoar();
        }

        if (b.hp <= 0) {
            this.score += Math.round(2500 * this.multiplier);
            this.kills += 1;
            this.fx.spawnRing(b.x, b.y, 520, '#ffd147', 0.85, 8);
            this.fx.spawnBurst(b.x, b.y, b.color, 65, 420, 5.5);
            this.fx.flash('#ffffff', 0.45);
            this.grid.applyImpulse(b.x, b.y, 600, 420);
            this.fx.addTrauma(0.95 * this.shakeScale);
            if (this.audio) this.audio.playOverdrive();
            this.enemyBullets.length = 0;
            this.enemies.length = 0;
        }
    }

    _updateWaveDirector(dt) {
        if (!this.plan) return;
        while (this.spawnIdx < this.plan.spawns.length && this.plan.spawns[this.spawnIdx].time <= this.time) {
            const s = this.plan.spawns[this.spawnIdx++];
            this._spawnEnemy(s.type, s.elite, null, null, s);
        }
        if (!this.plan.isBoss && !this.beacon && !this.beaconRewarded && this.time >= this.plan.cfg.duration * 0.42) {
            this.beacon = {
                x: this.w * (0.28 + Math.random() * 0.44),
                y: this.h * (0.28 + Math.random() * 0.44),
                r: 68, progress: 0, required: 2.6, life: 14,
            };
            this.fx.spawnRing(this.beacon.x, this.beacon.y, 120, '#ffd147', 0.45, 3);
            this.fx.spawnText(this.beacon.x, this.beacon.y - 45, 'OVERRIDE BEACON!', '#ffd147', 15);
        }
    }

    _updatePrismsAndBeacon(dt) {
        for (const pr of this.prisms) { pr.cd = Math.max(0, pr.cd - dt); pr.pulse = Math.max(0, pr.pulse - dt * 2.5); }
        if (this.beacon) {
            const b = this.beacon;
            b.life -= dt;
            if (dist2(this.player.x, this.player.y, b.x, b.y) <= b.r * b.r) {
                b.progress += dt;
                if (b.progress >= b.required) {
                    this.beaconRewarded = true; this.beacon = null;
                    this.player.fever = 100; this.player.feverTimer = 5.5;
                    this.player.overdrive = Math.min(3, this.player.overdrive + 1);
                    this.score += Math.round(500 * this.multiplier);
                    this.fx.spawnRing(this.player.x, this.player.y, 260, '#ffd147', 0.5, 5);
                    this.fx.spawnText(this.player.x, this.player.y - 32, 'BEACON CRACKED! FEVER + BOMB', '#ffd147', 16);
                    if (this.audio) this.audio.playFever();
                }
            } else {
                b.progress = Math.max(0, b.progress - dt * 0.4);
            }
            if (b.life <= 0) this.beacon = null;
        }
    }

    _spawnEnemy(type, elite = false, forceX = null, forceY = null, meta = null, warpOverride = null) {
        const def = ENEMIES[type] || ENEMIES.drifter;
        let x = forceX, y = forceY;
        const slot = meta?.slot || 0, gSize = meta?.groupSize || 1, form = meta?.formation || 'edge';

        if (x === null || y === null) {
            if (form === 'corner') {
                const c = (Math.floor(this.time * 7) + slot) % 4;
                const cx = (c === 0 || c === 2) ? 60 : this.w - 60;
                const cy = (c === 0 || c === 1) ? 60 : this.h - 60;
                x = clamp(cx + (slot - gSize * 0.5) * 28, 36, this.w - 36);
                y = clamp(cy + ((slot % 2) * 28 - 14), 36, this.h - 36);
            } else if (form === 'pincer') {
                const side = slot % 2 === 0 ? -1 : 1;
                const baseAng = Math.atan2(this.player.y - this.h * 0.5, this.player.x - this.w * 0.5) + side * 1.15;
                x = clamp(this.player.x + Math.cos(baseAng) * 340, 40, this.w - 40);
                y = clamp(this.player.y + Math.sin(baseAng) * 300, 40, this.h - 40);
            } else if (form === 'ring') {
                const a = (slot / Math.max(1, gSize)) * Math.PI * 2 + this.time;
                x = clamp(this.player.x + Math.cos(a) * 320, 40, this.w - 40);
                y = clamp(this.player.y + Math.sin(a) * 280, 40, this.h - 40);
            } else {
                for (let tries = 0; tries < 8; tries++) {
                    const edge = Math.floor(Math.random() * 4);
                    if (edge === 0) { x = 35 + Math.random() * (this.w - 70); y = 35; }
                    else if (edge === 1) { x = 35 + Math.random() * (this.w - 70); y = this.h - 35; }
                    else if (edge === 2) { x = 35; y = 35 + Math.random() * (this.h - 70); }
                    else { x = this.w - 35; y = 35 + Math.random() * (this.h - 70); }
                    if (dist2(x, y, this.player.x, this.player.y) > 250 * 250) break;
                }
            }
            if (dist2(x, y, this.player.x, this.player.y) < 190 * 190) {
                const a = Math.atan2(y - this.player.y, x - this.player.x);
                x = clamp(this.player.x + Math.cos(a) * 230, 36, this.w - 36);
                y = clamp(this.player.y + Math.sin(a) * 230, 36, this.h - 36);
            }
        }

        const hpMult = (this.plan?.hpMult || 1) * (elite ? 2.5 : 1);
        const fastEliteMult = (elite && this.devilCurses.includes('fast_elites')) ? 1.25 : 1.0;
        const spdMult = (this.plan?.spdMult || 1) * (elite ? 1.08 : 1) * fastEliteMult;
        const pactShield = !!(this.devilCurses.includes('shields') && type !== 'aegis' && type !== 'shard' && Math.random() < 0.45);

        const e = {
            type: def.id, shape: def.shape, color: elite ? '#ffd147' : def.color,
            hp: Math.round(def.hp * hpMult), maxHp: Math.round(def.hp * hpMult),
            speed: def.speed * spdMult, radius: def.radius * (elite ? 1.28 : 1),
            geoms: def.geoms, elite, x, y, vx: 0, vy: 0,
            angle: Math.random() * Math.PI * 2, flankSign: (slot % 2 === 0 ? 1 : -1),
            shieldAngle: 0, shieldedByAegis: false, innateShield: pactShield,
            overloaded: 0, warpTimer: warpOverride !== null ? warpOverride : 0.65,
            hitFlash: 0, burnTimer: 0, burnDps: 0, freezeTimer: 0,
            aiTimer: 1.1 + Math.random() * 1.4, blinkTimer: 2.4,
            telegraph: 0, dashVx: 0, dashVy: 0, dashTime: 0, eatenGeoms: 0,
        };
        this.enemies.push(e);
        this.fx.spawnRing(x, y, e.radius * 2.0, e.color, 0.35, 2);
        return e;
    }

    _updateEnemies(dt) {
        const p = this.player;
        const aux = this.compiled?.aux;
        const sh = this.compiled?.ship;
        const slowRad2 = aux?.slowField > 0 ? (185 * aux.radiusMult) ** 2 : 0;
        const aegisList = [], wellList = [], pylonList = [];

        for (const e of this.enemies) {
            e.shieldedByAegis = false;
            if (e.warpTimer > 0) { e.warpTimer = Math.max(0, e.warpTimer - dt); e.angle += dt * 7; continue; }
            if (e.overloaded > 0) e.overloaded = Math.max(0, e.overloaded - dt);
            if (e.type === 'aegis') aegisList.push(e);
            else if (e.type === 'well') wellList.push(e);
            else if (e.type === 'pylon') pylonList.push(e);
        }

        // Conduit Pylon Laser Fences (normal hurts player; overloaded fries enemies!)
        this.tethers = [];
        for (let i = 0; i < pylonList.length; i++) {
            for (let j = i + 1; j < pylonList.length; j++) {
                const a = pylonList[i], b = pylonList[j];
                if (dist2(a.x, a.y, b.x, b.y) < 350 * 350) {
                    const friendly = a.overloaded > 0 || b.overloaded > 0;
                    this.tethers.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, friendly });
                    if (friendly) {
                        for (let k = this.enemies.length - 1; k >= 0; k--) {
                            const tgt = this.enemies[k];
                            if (tgt === a || tgt === b || tgt.warpTimer > 0) continue;
                            if (this._pointToSegmentDist(tgt.x, tgt.y, a.x, a.y, b.x, b.y) < tgt.radius + 8) {
                                this._damageEnemy(tgt, 90 * dt, 0, false, tgt.x, tgt.y, 0);
                            }
                        }
                    } else if (this._pointToSegmentDist(p.x, p.y, a.x, a.y, b.x, b.y) < p.radius + 5) {
                        this._hurtPlayer();
                    }
                }
            }
        }

        const fastElites = this.devilCurses.includes('fast_elites');

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.warpTimer > 0) continue;
            e.hitFlash = Math.max(0, e.hitFlash - dt * 6);

            // Elemental DoTs (Blaze Burn & Frost Chill/Freeze)
            if (e.burnTimer > 0) {
                e.burnTimer -= dt;
                if (this._damageEnemy(e, e.burnDps * dt, 0, false, e.x, e.y, 0)) continue;
            }
            if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);

            const dx = p.x - e.x, dy = p.y - e.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            const toPlayerAng = Math.atan2(dy, dx);
            if (e.innateShield) e.shieldAngle = toPlayerAng;

            const slowMult = (e.freezeTimer > 0 ? 0.32 : 1.0) * (slowRad2 > 0 && d * d < slowRad2 ? (1 - aux.slowField) : 1.0);
            const spd = e.speed * slowMult;

            if (fastElites && e.elite) {
                e.blinkTimer -= dt;
                if (e.blinkTimer <= 0) {
                    e.blinkTimer = 2.8;
                    const ba = toPlayerAng + (Math.random() > 0.5 ? 0.9 : -0.9);
                    e.x = clamp(e.x + Math.cos(ba) * 110, 30, this.w - 30);
                    e.y = clamp(e.y + Math.sin(ba) * 110, 30, this.h - 30);
                    this.fx.spawnRing(e.x, e.y, 30, '#ffd147', 0.25, 2);
                }
            }

            for (const ag of aegisList) {
                if (ag !== e && dist2(ag.x, ag.y, e.x, e.y) < 135 * 135) {
                    e.shieldedByAegis = true; e.shieldAngle = ag.shieldAngle;
                }
            }

            if (e.type === 'drifter') {
                e.angle += dt * 1.6;
                e.vx += (Math.cos(e.angle) * spd * 0.4 + (dx / d) * spd * 0.65 - e.vx) * 2.5 * dt;
                e.vy += (Math.sin(e.angle) * spd * 0.4 + (dy / d) * spd * 0.65 - e.vy) * 2.5 * dt;
            } else if (e.type === 'flanker') {
                const offset = d > 130 ? e.flankSign * 0.85 : e.flankSign * 0.25;
                const a = toPlayerAng + offset;
                e.vx = Math.cos(a) * spd; e.vy = Math.sin(a) * spd; e.angle = a;
            } else if (e.type === 'weaver') {
                const cross = (e.x - p.x) * Math.sin(p.angle) - (e.y - p.y) * Math.cos(p.angle);
                const dodgeSign = cross >= 0 ? 1 : -1;
                e.vx = (dx / d) * spd * 0.65 + (-dy / d * dodgeSign) * spd * 0.98;
                e.vy = (dy / d) * spd * 0.65 + (dx / d * dodgeSign) * spd * 0.98;
                e.angle = toPlayerAng;
            } else if (e.type === 'curtain') {
                e.angle = toPlayerAng;
                const ideal = d < 220 ? -0.8 : d > 360 ? 0.9 : 0;
                e.vx = (dx / d) * spd * ideal + (-dy / d) * spd * 0.45;
                e.vy = (dy / d) * spd * ideal + (dx / d) * spd * 0.45;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 3.1;
                    const gapSlot = 2 + Math.floor(Math.random() * 3);
                    const perpX = -Math.sin(toPlayerAng), perpY = Math.cos(toPlayerAng);
                    const bvx = Math.cos(toPlayerAng) * 205, bvy = Math.sin(toPlayerAng) * 205;
                    for (let k = 0; k < 7; k++) {
                        if (k === gapSlot) continue;
                        const off = (k - 3) * 24;
                        this._spawnEnemyBullet(e.x + perpX * off, e.y + perpY * off, bvx, bvy, 5.5, '#ff47a3');
                    }
                    this.fx.spawnRing(e.x, e.y, 44, '#ff47a3', 0.25, 2.5);
                }
            } else if (e.type === 'aegis') {
                e.shieldAngle = toPlayerAng; e.angle = toPlayerAng;
                e.vx = (dx / d) * spd; e.vy = (dy / d) * spd;
            } else if (e.type === 'well') {
                e.angle += dt * 3.5; e.vx = (dx / d) * spd; e.vy = (dy / d) * spd;
                this.grid.applyImpulse(e.x, e.y, 130, -26 * dt * 60);
            } else if (e.type === 'leech') {
                let targetGeom = null, bestG = 380 * 380;
                for (const g of this.geoms) {
                    const gd = dist2(e.x, e.y, g.x, g.y);
                    if (gd < bestG) { bestG = gd; targetGeom = g; }
                }
                if (targetGeom) {
                    const ga = Math.atan2(targetGeom.y - e.y, targetGeom.x - e.x);
                    e.vx = Math.cos(ga) * spd; e.vy = Math.sin(ga) * spd; e.angle = ga;
                    if (bestG < 20 * 20) {
                        const gi = this.geoms.indexOf(targetGeom);
                        if (gi >= 0) this.geoms.splice(gi, 1);
                        if (++e.eatenGeoms >= 4 && !e.elite) {
                            e.elite = true; e.color = '#ffd147'; e.radius *= 1.35;
                            e.hp *= 2.4; e.maxHp *= 2.4;
                            this.fx.spawnRing(e.x, e.y, 60, '#ffd147', 0.35, 3);
                            this.fx.spawnText(e.x, e.y - 20, 'EVOLVED!', '#ff527a', 13);
                        }
                    }
                } else { e.vx = (dx / d) * spd; e.vy = (dy / d) * spd; e.angle = toPlayerAng; }
            } else if (e.type === 'sniper') {
                e.aiTimer -= dt; e.angle = toPlayerAng;
                if (e.telegraph > 0) {
                    e.vx *= 0.85; e.vy *= 0.85; e.telegraph -= dt;
                    if (e.telegraph <= 0) {
                        this._spawnEnemyBullet(e.x, e.y, Math.cos(e.aimLocked) * 560, Math.sin(e.aimLocked) * 560, 5.5, '#ff4066');
                        e.aiTimer = 2.8;
                    }
                } else {
                    const ideal = d < 260 ? -1 : d > 420 ? 1 : 0;
                    e.vx = (dx / d) * spd * ideal; e.vy = (dy / d) * spd * ideal;
                    if (e.aiTimer <= 0 && d < 640) { e.telegraph = 0.95; e.aimLocked = toPlayerAng; }
                }
            } else if (e.type === 'spinner') {
                e.angle += dt * (e.dashTime > 0 ? 14 : 5);
                if (e.dashTime > 0) { e.dashTime -= dt; e.vx = e.dashVx; e.vy = e.dashVy; }
                else {
                    e.aiTimer -= dt; e.vx = (dx / d) * spd * 0.55; e.vy = (dy / d) * spd * 0.55;
                    if (e.aiTimer <= 0) { e.dashTime = 0.65; e.dashVx = (dx / d) * 440 * slowMult; e.dashVy = (dy / d) * 440 * slowMult; e.aiTimer = 2.4; }
                }
            } else if (e.type === 'siege') {
                e.angle += dt * 0.8; e.vx = (dx / d) * spd; e.vy = (dy / d) * spd;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 2.6;
                    for (let k = 0; k < 8; k++) {
                        const a = (k / 8) * Math.PI * 2 + e.angle;
                        this._spawnEnemyBullet(e.x, e.y, Math.cos(a) * 240, Math.sin(a) * 240, 5, '#ff3d54');
                    }
                }
            } else if (e.type === 'phantom') {
                e.angle = toPlayerAng; e.vx = (dx / d) * spd; e.vy = (dy / d) * spd;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 3.0;
                    const ba = toPlayerAng + (Math.random() > 0.5 ? 1.1 : -1.1);
                    e.x = clamp(e.x + Math.cos(ba) * 140, 30, this.w - 30);
                    e.y = clamp(e.y + Math.sin(ba) * 140, 30, this.h - 30);
                    this.fx.spawnRing(e.x, e.y, 32, e.color, 0.25, 2);
                }
            } else {
                e.angle = toPlayerAng; e.vx = (dx / d) * spd; e.vy = (dy / d) * spd;
            }

            if (e.type !== 'well') {
                for (const w of wellList) {
                    const wx = w.x - e.x, wy = w.y - e.y;
                    const wd2 = wx * wx + wy * wy;
                    if (wd2 < 200 * 200 && wd2 > 900) {
                        const wd = Math.sqrt(wd2);
                        e.vx += (-wy / wd) * 130; e.vy += (wx / wd) * 130;
                    }
                }
            }

            e.x = clamp(e.x + e.vx * dt, e.radius + 6, this.w - e.radius - 6);
            e.y = clamp(e.y + e.vy * dt, e.radius + 6, this.h - e.radius - 6);

            if (dist2(p.x, p.y, e.x, e.y) < (p.radius + e.radius - 3) ** 2) {
                if (sh?.recoilRam && p.recoilSpeed > 210) {
                    const ramDmg = Math.max(80, p.recoilSpeed * 0.45);
                    this.fx.spawnRing(e.x, e.y, 64, '#ff9d3b', 0.25, 3);
                    this.fx.spawnText(e.x, e.y - 18, `RAM ${Math.round(ramDmg)}!`, '#ff9d3b', 14);
                    this._damageEnemy(e, ramDmg, 1, true, p.x, p.y, 240);
                } else {
                    this._hurtPlayer();
                }
            }
        }
    }

    _updateBoss(dt) {
        const b = this.boss, p = this.player;
        if (!b || b.hp <= 0) return;
        b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
        if (b.phaseInvuln > 0) b.phaseInvuln = Math.max(0, b.phaseInvuln - dt);
        if (b.burnTimer > 0) { b.burnTimer -= dt; this._damageBoss(b.burnDps * dt, 0, false, b.x, b.y); }
        b.angle += dt * (b.phase >= 2 ? 1.15 : 0.65);
        b.attackTimer -= dt; b.specialTimer -= dt; b.summonTimer -= dt;

        const targetX = b.id === 'graviton_loom' ? this.w * 0.5 + Math.cos(this.time * 0.7) * 240 : this.w * 0.5 + Math.sin(this.time * 0.55) * 240;
        const targetY = b.id === 'prism_warden' ? this.h * 0.30 + Math.sin(this.time * 1.0) * 85 : this.h * 0.45 + Math.sin(this.time * 0.9) * 155;
        b.x += (targetX - b.x) * 2.2 * dt;
        b.y += (targetY - b.y) * 2.2 * dt;

        if (b.id === 'prism_warden') {
            if (b.laserState === 'idle' && b.specialTimer <= 0) { b.laserState = 'charge'; b.laserTimer = 1.05; b.laserAngle = b.angle; }
            else if (b.laserState === 'charge') { b.laserTimer -= dt; b.laserAngle = b.angle; if (b.laserTimer <= 0) { b.laserState = 'fire'; b.laserTimer = 1.45; } }
            else if (b.laserState === 'fire') {
                b.laserTimer -= dt; b.laserAngle = b.angle;
                for (const f of b.facets) {
                    if (!f.alive) continue;
                    const a = b.laserAngle + ((f.idx + 0.5) / 6) * Math.PI * 2;
                    if (this._pointToSegmentDist(p.x, p.y, b.x, b.y, b.x + Math.cos(a) * 900, b.y + Math.sin(a) * 900) < p.radius + 7) this._hurtPlayer();
                }
                if (b.laserTimer <= 0) { b.laserState = 'idle'; b.specialTimer = b.phase === 2 ? 2.4 : 3.2; }
            }
            if (b.attackTimer <= 0) {
                b.attackTimer = b.phase === 2 ? 1.25 : 1.65;
                const count = b.phase === 2 ? 10 : 8;
                for (let k = 0; k < count; k++) {
                    const a = b.angle + (k / count) * Math.PI * 2;
                    this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 255, Math.sin(a) * 255, 6, '#ff4070');
                }
            }
        } else if (b.id === 'graviton_loom') {
            if (b.splitActive && b.twinA && b.twinB) {
                const oa = this.time * 1.15;
                b.twinA.x = clamp(b.x + Math.cos(oa) * 165, 55, this.w - 55);
                b.twinA.y = clamp(b.y + Math.sin(oa) * 165, 55, this.h - 55);
                b.twinB.x = clamp(b.x - Math.cos(oa) * 165, 55, this.w - 55);
                b.twinB.y = clamp(b.y - Math.sin(oa) * 165, 55, this.h - 55);
                this.tethers.push({ x1: b.twinA.x, y1: b.twinA.y, x2: b.twinB.x, y2: b.twinB.y, friendly: false });
                if (this._pointToSegmentDist(p.x, p.y, b.twinA.x, b.twinA.y, b.twinB.x, b.twinB.y) < p.radius + 6) this._hurtPlayer();
            }
            if (b.attackTimer <= 0) {
                b.attackTimer = b.phase === 2 ? 1.05 : 1.45;
                this.grid.applyImpulse(b.x, b.y, 320, -180);
                const origins = b.splitActive ? [b.twinA, b.twinB] : [b];
                for (const orig of origins) {
                    const toP = Math.atan2(p.y - orig.y, p.x - orig.x);
                    for (let k = -2; k <= 2; k++) {
                        const a = toP + k * 0.25;
                        this._spawnEnemyBullet(orig.x, orig.y, Math.cos(a) * 285, Math.sin(a) * 285, 6, '#d96bff');
                    }
                }
            }
        } else {
            b.formTimer -= dt;
            if (b.formTimer <= 0) {
                b.formIndex = (b.formIndex + 1) % 3; b.formTimer = 8.0;
                const names = ['FORM: AEGIS FORTRESS', 'FORM: GRAVITY COLLAPSE', 'FORM: CURTAIN MELTDOWN'];
                this.fx.spawnRing(b.x, b.y, 260, '#ffd147', 0.45, 4);
                this.fx.spawnText(b.x, b.y - b.radius - 18, names[b.formIndex], '#ffd147', 17);
            }
            if (b.attackTimer <= 0) {
                if (b.formIndex === 0) {
                    b.attackTimer = b.phase === 3 ? 0.75 : 1.05;
                    const toP = Math.atan2(p.y - b.y, p.x - b.x);
                    for (const off of [-0.18, 0, 0.18]) this._spawnEnemyBullet(b.x, b.y, Math.cos(toP + off) * 390, Math.sin(toP + off) * 390, 5.5, '#4c9eff');
                } else if (b.formIndex === 1) {
                    b.attackTimer = b.phase === 3 ? 0.65 : 0.95;
                    this.grid.applyImpulse(b.x, b.y, 380, -240);
                    const spokes = b.phase === 3 ? 10 : 8;
                    for (let k = 0; k < spokes; k++) {
                        const a = b.angle * 2 + (k / spokes) * Math.PI * 2;
                        this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 270, Math.sin(a) * 270, 6, '#d96bff');
                    }
                } else {
                    b.attackTimer = b.phase === 3 ? 0.95 : 1.3;
                    const toP = Math.atan2(p.y - b.y, p.x - b.x);
                    const gap = 2 + Math.floor(Math.random() * 5);
                    const px = -Math.sin(toP), py = Math.cos(toP);
                    for (let k = 0; k < 9; k++) {
                        if (k === gap || k === gap + 1) continue;
                        const off = (k - 4) * 26;
                        this._spawnEnemyBullet(b.x + px * off, b.y + py * off, Math.cos(toP) * 235, Math.sin(toP) * 235, 6, '#ff47a3');
                    }
                }
            }
        }

        if (b.summonTimer <= 0 && this.enemies.length < 10) {
            b.summonTimer = b.phase >= 2 ? 4.8 : 6.2;
            const pool = b.id === 'prism_warden' ? ['drifter', 'weaver'] : b.id === 'graviton_loom' ? ['splitter', 'pylon'] : ['aegis', 'flanker', 'curtain'];
            for (let k = 0; k < 2; k++) this._spawnEnemy(pool[k % pool.length], false);
        }

        const bodies = b.splitActive && b.twinA && b.twinB ? [b.twinA, b.twinB] : [b];
        for (const body of bodies) {
            if (dist2(p.x, p.y, body.x, body.y) < (p.radius + (body.radius || b.radius) - 6) ** 2) this._hurtPlayer();
        }
    }

    _spawnEnemyBullet(x, y, vx, vy, r = 5, color = '#ff3b66') {
        if (this.enemyBullets.length >= 220) this.enemyBullets.shift();
        this.enemyBullets.push({ x, y, vx, vy, r, color, life: 4.8 });
    }

    _updateEnemyBullets(dt) {
        const p = this.player;
        const aux = this.compiled?.aux;
        const slowRad2 = aux?.slowField > 0 ? (185 * aux.radiusMult) ** 2 : 0;
        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const eb = this.enemyBullets[i];
            eb.life -= dt;
            for (const e of this.enemies) {
                if (e.type !== 'well' || e.warpTimer > 0) continue;
                const dx = e.x - eb.x, dy = e.y - eb.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < 210 * 210 && d2 > 64) {
                    const d = Math.sqrt(d2);
                    eb.vx += (dx / d) * 420 * dt; eb.vy += (dy / d) * 420 * dt;
                }
            }
            const slow = (slowRad2 > 0 && dist2(p.x, p.y, eb.x, eb.y) < slowRad2) ? (1 - aux.slowField) : 1.0;
            eb.x += eb.vx * slow * dt;
            eb.y += eb.vy * slow * dt;
            if (eb.life <= 0 || eb.x < -12 || eb.x > this.w + 12 || eb.y < -12 || eb.y > this.h + 12) {
                this.enemyBullets.splice(i, 1); continue;
            }
            if (dist2(p.x, p.y, eb.x, eb.y) < (p.radius * 0.72 + eb.r) ** 2) {
                this.enemyBullets.splice(i, 1);
                this._hurtPlayer();
            }
        }
    }

    _hurtPlayer() {
        const p = this.player;
        if (p.invuln > 0 || this.over || this.testRange) return;

        if (p.evasion > 0 && Math.random() < p.evasion) {
            p.invuln = 0.35;
            this.fx.spawnRing(p.x, p.y, 44, '#7df5ff', 0.25, 2.5);
            this.fx.spawnText(p.x, p.y - 24, 'EVADE!', '#7df5ff', 14);
            return;
        }

        p.invuln = 0.95;
        const doReflect = p.shield > 0 && (this.compiled?.ship?.reflectMail || 0) > 0;
        const clearRad = doReflect ? 260 : 160;

        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const eb = this.enemyBullets[i];
            if (dist2(p.x, p.y, eb.x, eb.y) < clearRad * clearRad) {
                if (doReflect && this.compiled?.channels[0]) {
                    this._pushBullet({
                        row: 1, ch: this.compiled.channels[0],
                        x: eb.x, y: eb.y, px: eb.x, py: eb.y,
                        vx: -eb.vx * 1.8, vy: -eb.vy * 1.8,
                        angle: Math.atan2(-eb.vy, -eb.vx), speed: 620,
                        damage: 90 * this.compiled.ship.reflectMail, isCrit: true, color: '#57f2ff',
                        size: 6, pierce: 3, bounces: 0, bounceRamp: 0, splitDone: true,
                        life: 1.0, maxLife: 1.0, depth: 1, hitSet: new Set(),
                    });
                }
                this.enemyBullets.splice(i, 1);
            }
        }

        for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            const dx = e.x - p.x, dy = e.y - p.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            if (doReflect && d < 260 && e.warpTimer <= 0) {
                this._damageEnemy(e, 140 * this.compiled.ship.reflectMail, 1, true, p.x, p.y, 180);
            } else if (d < 150) {
                e.x = clamp(e.x + (dx / d) * 65, e.radius, this.w - e.radius);
                e.y = clamp(e.y + (dy / d) * 65, e.radius, this.h - e.radius);
            }
        }

        if (p.shield > 0) {
            p.shield = 0; p.shieldTimer = 0;
            this.fx.spawnRing(p.x, p.y, doReflect ? 260 : 130, '#57f2ff', 0.42, doReflect ? 6 : 4);
            this.fx.flash('#57f2ff', 0.25);
            this.fx.addTrauma(0.45 * this.shakeScale);
            this.fx.spawnText(p.x, p.y - 24, doReflect ? 'REFLECTOR NOVA!' : 'SHIELD BROKEN', '#57f2ff', 14);
            if (this.audio) this.audio.playShieldBreak();
            return;
        }

        p.hull -= 1;
        this.hullLostThisWave += 1;
        this.multiplier = Math.max(1.0, Math.round((this.multiplier * 0.5) * 10) / 10);
        p.fever = Math.max(0, p.fever - 35);
        this.fx.spawnRing(p.x, p.y, 170, '#ff3b5c', 0.45, 5);
        this.fx.flash('#ff3b5c', 0.36);
        this.fx.addTrauma(0.75 * this.shakeScale);
        this.hitstop = 0.04;
        if (this.audio) this.audio.playHullHit();

        if (p.hull <= 0) {
            if (p.revivesLeft > 0) {
                p.revivesLeft -= 1;
                p.hull = p.maxHull;
                p.shield = 1;
                p.invuln = 2.2;
                this.enemyBullets.length = 0;
                this.fx.spawnRing(p.x, p.y, 440, '#ffd147', 0.7, 7);
                this.fx.flash('#ffd147', 0.45);
                this.fx.spawnText(p.x, p.y - 34, 'SACRED REVIVE!', '#ffd147', 22);
                if (this.audio) this.audio.playFever();
                return;
            }
            this.over = true;
            this.victory = false;
            this.fx.spawnBurst(p.x, p.y, '#ff527a', 45, 360, 5);
        }
    }

    _spawnGeoms(x, y, count) {
        const feverMult = this.player.feverTimer > 0 ? 2 : 1;
        const n = Math.min(count * feverMult, Math.max(0, 180 - this.geoms.length));
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 45 + Math.random() * 85;
            this.geoms.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 7.5, magnetized: false });
        }
    }

    _updateGeoms(dt) {
        const p = this.player;
        const mag2 = (p.magnetRadius || 120) ** 2;
        const ovRank = this.metaBonuses?.overdrive || 0;
        for (let i = this.geoms.length - 1; i >= 0; i--) {
            const g = this.geoms[i];
            g.life -= dt;
            if (g.life <= 0) { this.geoms.splice(i, 1); continue; }
            const d2 = dist2(p.x, p.y, g.x, g.y);
            if (g.magnetized || d2 < mag2) {
                g.magnetized = true;
                const a = Math.atan2(p.y - g.y, p.x - g.x);
                g.vx = Math.cos(a) * 600; g.vy = Math.sin(a) * 600;
            } else {
                g.vx *= Math.pow(0.1, dt); g.vy *= Math.pow(0.1, dt);
            }
            g.x += g.vx * dt; g.y += g.vy * dt;
            if (d2 < 24 * 24) {
                this.geoms.splice(i, 1);
                this.geomsCollected += 1;
                this.multiplier = Math.min(10, Math.round((this.multiplier + 0.08) * 100) / 100);
                this.peakMult = Math.max(this.peakMult, this.multiplier);
                p.overdriveCharge += 1.0 * (1 + ovRank * 0.15);
                if (p.overdriveCharge >= 100) {
                    p.overdriveCharge -= 100;
                    p.overdrive = Math.min(3, p.overdrive + 1);
                    this.fx.spawnText(p.x, p.y - 26, '+1 OVERDRIVE!', '#ffd147', 15);
                }
                if (this.audio) this.audio.playGeom(this.multiplier);
            }
        }
    }

    _pointToSegmentDist(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const l2 = dx * dx + dy * dy;
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    waveResult() {
        const cfg = this.plan.cfg;
        let stars = 1;
        if (this.plan.isBoss) {
            stars = this.hullLostThisWave === 0 ? 3 : 2;
        } else {
            const hitQuota = this.kills >= cfg.quota;
            if (hitQuota && this.hullLostThisWave === 0) stars = 3;
            else if (this.kills >= cfg.quota * 0.7 || this.hullLostThisWave <= 1) stars = 2;
        }
        const cogs = (this.plan.isBoss ? (this.boss?.cogs || 12) : stars) + (this.devilCurses.length > 0 ? 1 : 0);

        return {
            victory: this.victory,
            stars,
            kills: this.kills,
            quota: cfg.quota,
            hullLost: this.hullLostThisWave,
            cogs,
            peakMult: this.peakMult,
            partBreakBonus: !!(this.boss && this.boss.partBreakBonus),
            damageByRow: this.damageByRow.slice(),
            avgMoveSpeed: this.moveSpeedSamples ? Math.round(this.moveSpeedAccum / this.moveSpeedSamples) : 180,
        };
    }
}
