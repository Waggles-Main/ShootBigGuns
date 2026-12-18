// 60Hz Emergent Combat & Live Firing Range Simulation Engine (v2.0).
// Features: 6-slot Firing Bus, 100% Trigger Relays, Dota-style Ship Chips
// (Newtonian Recoil-Surfing, Holo-Clones, Caustic Chain, Reflector Mail,
// Wall-Slam Pinball, Vampiric Regen), 0.65s Geometry Wars Warp-In Formations,
// 14 DOOM-chess Enemies, Overloadable Pylon Fences, Enemy-Buffing Pact Threats,
// and 3 Real Multi-Phase Act Bosses.

import { ENEMIES, BOSSES, CHASSIS_MAP } from './catalog.js';
import { compileFiringBus } from './gun-engine.js';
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
        this.bounty = null;
        this.compiled = null;
        this.shipChips = [];
        this.spawnIdx = 0;

        this.player = {
            x: this.w * 0.5,
            y: this.h * 0.5,
            vx: 0,
            vy: 0,
            angle: 0,
            radius: 13,
            speed: 330,
            color: '#57f2ff',
            hull: 3,
            maxHull: 3,
            shield: 1,
            shieldTimer: 0,
            shieldRecharge: 11,
            evasion: 0,
            invuln: 0,
            dashCd: 0,
            dashMaxCd: 1.3,
            dashTimer: 0,
            dashDirX: 1,
            dashDirY: 0,
            overdrive: 1,
            overdriveCharge: 0,
            fever: 0,
            feverTimer: 0,
            afterimages: [],
            recoilX: 0,
            recoilY: 0,
            recoilSpeed: 0,
            vampCounter: 0,
            exhaustCd: 0,
        };

        this.channelTimers = new Map();
        this.triggerIcd = new Map();
        this.echoQueue = [];
        this.bullets = [];
        this.enemyBullets = [];
        this.vortices = [];
        this.clones = []; // Manta Afterimage Holo-Clones!
        this.tracers = []; // Lingering Rail/Beam muzzle-to-impact lines
        this.tethers = [];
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
        this.damageBySlot = [0, 0, 0, 0, 0, 0];
        this.moveSpeedSamples = 0;
        this.moveSpeedAccum = 0;
        this.totalDamageDealt = 0;
        this.rangeWindowDmg = [];
        this.measuredDps = 0;
    }

    startWave({ slots, chassisId, hull, maxHull, overdrive, metaBonuses = {}, shipChips = [], plan, activeBounty = null }) {
        this.resetEmpty();
        this.plan = plan;
        this.bounty = activeBounty;
        this.metaBonuses = metaBonuses;
        this.shipChips = shipChips || [];
        const chDef = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
        this.compiled = compileFiringBus(slots, metaBonuses, this.shipChips);
        const chips = this.compiled.chips;

        const survRank = metaBonuses.survival || 0;
        const butterStacks = chips.butterfly_drive || 0;
        const octStacks = chips.octarine_capacitor || 0;

        this.player.color = chDef.color;
        this.player.speed = chDef.speed * (1 + butterStacks * 0.22) * (1 - this.compiled.totalMoveSlow);
        this.player.evasion = Math.min(0.48, butterStacks * 0.18);
        this.player.maxHull = maxHull ?? chDef.hull;
        this.player.hull = clamp(hull ?? this.player.maxHull, 1, this.player.maxHull);
        this.player.dashMaxCd = Math.max(0.42, chDef.dashCd * Math.pow(0.75, butterStacks));
        this.player.overdrive = overdrive ?? 1;
        this.player.shieldRecharge = Math.max(4.0, (11.0 - survRank * 1.1) * Math.pow(0.78, octStacks));
        this.player.magnetRadius = 120 + survRank * 28;
        this.player.shield = (activeBounty && activeBounty.id === 'glass_wave') ? 0 : 1;

        this.slots = slots;

        if (this.testRange) {
            this.player.x = this.w * 0.22;
            this.player.y = this.h * 0.5;
            this.player.angle = 0;
            this._spawnTestDummies();
            return;
        }

        // Spawn 2 interactive Arena Prisms
        this.prisms = [
            { x: this.w * 0.28, y: this.h * 0.34, r: 19, cd: 0, pulse: 0, color: '#52ffb8' },
            { x: this.w * 0.72, y: this.h * 0.66, r: 19, cd: 0, pulse: 0, color: '#57f2ff' },
        ];

        // Optional Bounty modifiers
        if (activeBounty && activeBounty.id === 'elite_rush' && !plan.isBoss) {
            this.plan = {
                ...plan,
                spawns: [
                    ...plan.spawns,
                    { time: 9, type: 'splitter', elite: true, formation: 'edge', slot: 0, groupSize: 1 },
                    { time: 20, type: 'aegis', elite: true, formation: 'edge', slot: 0, groupSize: 1 },
                ].sort((a, b) => a.time - b.time),
            };
        }
        if (activeBounty && activeBounty.id === 'leech_feast' && !plan.isBoss) {
            const extra = [];
            for (let i = 0; i < 6; i++) extra.push({ time: 5 + i * 5, type: 'leech', elite: false, formation: 'edge', slot: 0, groupSize: 1 });
            this.plan = { ...plan, spawns: [...plan.spawns, ...extra].sort((a, b) => a.time - b.time) };
        }

        if (plan.isBoss) {
            this._spawnBoss(plan.cfg.act, plan.asc);
        }
    }

    updateTestRangeLoadout(slots, chassisId, metaBonuses = {}, shipChips = []) {
        this.slots = slots;
        this.shipChips = shipChips || [];
        const chDef = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
        this.player.color = chDef.color;
        this.compiled = compileFiringBus(slots, metaBonuses, this.shipChips);
        this.bullets.length = 0;
        this.vortices.length = 0;
        this.tracers.length = 0;
        this.echoQueue.length = 0;
        this.rangeWindowDmg.length = 0;
        this.measuredDps = 0;
        this.channelTimers.clear();
        this.triggerIcd.clear();
        if (!this.enemies.length) this._spawnTestDummies();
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
                id: `dummy-${idx}`,
                type: p.big ? 'siege' : 'drifter',
                dummy: true,
                warpTimer: 0,
                x: p.x, y: p.y, bx: p.x, by: p.y,
                vx: 0, vy: 0,
                radius: p.r,
                hp: 999999, maxHp: 999999,
                color: p.big ? '#ff627d' : '#3cf0ff',
                shape: p.big ? 'cube' : 'diamond',
                angle: 0, hitFlash: 0, elite: p.big,
            });
        });
    }

    _spawnBoss(act, asc) {
        const bDef = BOSSES[Math.min(3, act)] || BOSSES[3];
        const endlessScale = act > 3 ? Math.pow(2.4, act - 3) : 1;
        const hp = Math.round(bDef.hp * asc.hpMult * endlessScale);
        const boss = {
            ...bDef,
            x: this.w * 0.5,
            y: this.h * 0.26,
            vx: 0, vy: 0,
            hp, maxHp: hp,
            phase: 1,
            phaseInvuln: 0,
            angle: 0,
            attackTimer: 1.5,
            specialTimer: 3.0,
            summonTimer: 5.5,
            laserState: 'idle', // 'idle' | 'charge' | 'fire'
            laserTimer: 0,
            laserAngle: 0,
            hitFlash: 0,
            facets: bDef.id === 'prism_warden' ? Array.from({ length: 6 }, (_, i) => ({
                idx: i, hp: Math.round(hp * 0.13), maxHp: Math.round(hp * 0.13), alive: true,
            })) : null,
            splitActive: false,
            twinA: null,
            twinB: null,
            formIndex: 0, // Omnigon Core: 0=FORTRESS, 1=GRAVITY, 2=CURTAIN
            formTimer: 8.5,
            partBreakBonus: false,
        };
        this.boss = boss;
        this.grid.applyImpulse(boss.x, boss.y, 340, 260);
        this.fx.spawnRing(boss.x, boss.y, 260, boss.color, 0.65, 5);
        this.fx.addTrauma(0.55);
        if (this.audio) this.audio.playBossRoar();
    }

    _pushBullet(bullet) {
        if (this.bullets.length >= 360) {
            // Smart culling: evict oldest secondary shrapnel/sub-bullet first so primary slots never drop!
            const subIdx = this.bullets.findIndex(b => b.depth > 0);
            if (subIdx >= 0) this.bullets.splice(subIdx, 1);
            else this.bullets.shift();
        }
        this.bullets.push(bullet);
    }

    triggerDash(moveX, moveY) {
        const p = this.player;
        if (p.dashCd > 0 || this.over) return false;
        let dx = moveX;
        let dy = moveY;
        const len = Math.hypot(dx, dy);
        if (len < 0.1) {
            dx = Math.cos(p.angle);
            dy = Math.sin(p.angle);
        } else {
            dx /= len;
            dy /= len;
        }
        p.dashCd = p.dashMaxCd;
        p.dashTimer = 0.18;
        p.invuln = Math.max(p.invuln, 0.28);
        p.dashDirX = dx;
        p.dashDirY = dy;
        this.grid.applyImpulse(p.x, p.y, 170, 140);
        this.fx.spawnBurst(p.x, p.y, p.color, 12, 240, 3.5);
        if (this.audio) this.audio.playDash();

        // Manta Afterimage Chip: spawn a Neon Holo-Clone that fires your gun!
        const cloneStacks = this.compiled?.chips?.blink_clone || 0;
        if (cloneStacks > 0 && !this.testRange) {
            this.clones.push({
                x: p.x, y: p.y, angle: p.angle,
                life: 2.2 + (cloneStacks - 1) * 1.1,
                maxLife: 2.2 + (cloneStacks - 1) * 1.1,
                fireTimer: 0.12,
                color: '#c06bff',
            });
            if (this.clones.length > 3) this.clones.shift();
        }

        // Fire any Dash Capacitor slots!
        if (this.compiled) {
            for (const ch of this.compiled.channels) {
                if (ch.fireOnDash > 0) {
                    this._fireChannel(ch, p.x, p.y, p.angle, ch.fireOnDash, 0);
                }
            }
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

        const blastDmg = Math.max(200, (this.compiled?.dps.single || 120) * 1.5);
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.dummy || e.warpTimer > 0) continue;
            if (dist2(p.x, p.y, e.x, e.y) < 500 * 500) {
                this._damageEnemy(e, blastDmg, -1, true, p.x, p.y, 260);
            }
        }
        if (this.boss) {
            this._damageBoss(blastDmg * 0.9, -1, true, p.x, p.y);
        }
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
        if (this.hitstop > 0) {
            this.hitstop -= dt;
            return;
        }
        this.time += dt;

        // 1. Update player ship
        this._updatePlayer(dt, input);

        // 2. Fire compiled 6-slot Bus
        const wantsFire = this.testRange || input.firing;
        this._updateWeapons(dt, wantsFire);

        // 3. Process scheduled echoes & Holo-Clones
        for (let i = this.echoQueue.length - 1; i >= 0; i--) {
            const eq = this.echoQueue[i];
            eq.delay -= dt;
            if (eq.delay <= 0) {
                this._fireChannel(eq.ch, this.player.x, this.player.y, this.player.angle, eq.dmgScale, eq.depth, true);
                this.echoQueue.splice(i, 1);
            }
        }
        this._updateClones(dt);

        // 4. Test range lightweight loop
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

        // 5. Wave spawns, Override Beacon & Arena Prisms
        this._updateWaveDirector(dt);
        this._updatePrismsAndBeacon(dt);

        // 6. Projectiles, Vortices, Enemies, Boss, Geoms
        this._updateVortices(dt);
        this._updateBullets(dt);
        this._updateEnemies(dt);
        if (this.boss) this._updateBoss(dt);
        this._updateEnemyBullets(dt);
        this._updateGeoms(dt);

        // 7. Check Wave Clear / Timer End
        if (this.plan.isBoss) {
            if (!this.boss || this.boss.hp <= 0) {
                this.over = true;
                this.victory = true;
            }
        } else {
            const allSpawned = this.spawnIdx >= this.plan.spawns.length;
            const speedCleared = allSpawned && this.enemies.length === 0;
            if (speedCleared || this.time >= this.plan.cfg.duration) {
                this.over = true;
                this.victory = true;
                this.speedClearBonus = speedCleared ? Math.max(0, Math.round((this.plan.cfg.duration - this.time) * 0.7)) : 0;
            }
        }
    }

    _updatePlayer(dt, input) {
        const p = this.player;
        p.invuln = Math.max(0, p.invuln - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.exhaustCd = Math.max(0, p.exhaustCd - dt);

        if (p.feverTimer > 0) {
            p.feverTimer -= dt;
            if (p.feverTimer <= 0) p.fever = 0;
        }

        // Kinetic Shield auto-recharge
        const glassWave = this.bounty && this.bounty.id === 'glass_wave';
        if (!glassWave && p.shield < 1 && !this.testRange) {
            p.shieldTimer += dt;
            if (p.shieldTimer >= p.shieldRecharge) {
                p.shield = 1;
                p.shieldTimer = 0;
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
            const mx = input.moveX || 0;
            const my = input.moveY || 0;
            const len = Math.hypot(mx, my);
            const feverSpd = p.feverTimer > 0 ? 1.15 : 1.0;
            const tx = len > 0.05 ? (mx / Math.max(1, len)) * p.speed * feverSpd : 0;
            const ty = len > 0.05 ? (my / Math.max(1, len)) * p.speed * feverSpd : 0;
            p.vx += (tx - p.vx) * Math.min(1, 16 * dt);
            p.vy += (ty - p.vy) * Math.min(1, 16 * dt);
        }

        // Recoil Physics: gentle dampener on normal builds; UNBOUND rocket-surfing on Newtonian Thruster / Thruster Recoil!
        const unbound = !!this.compiled?.unboundRecoil;
        const maxRec = unbound ? 720 : 240;
        const rLen = Math.hypot(p.recoilX, p.recoilY);
        if (rLen > maxRec) {
            p.recoilX = (p.recoilX / rLen) * maxRec;
            p.recoilY = (p.recoilY / rLen) * maxRec;
        }
        p.recoilSpeed = Math.hypot(p.recoilX, p.recoilY);

        p.vx += p.recoilX;
        p.vy += p.recoilY;
        const decay = unbound ? 0.06 : 0.012;
        p.recoilX *= Math.pow(decay, dt);
        p.recoilY *= Math.pow(decay, dt);

        if (unbound && p.recoilSpeed > 220 && Math.random() < 0.45) {
            p.afterimages.push({ x: p.x, y: p.y, angle: p.angle, life: 0.16 });
        }

        p.x = clamp(p.x + p.vx * dt, p.radius + 8, this.w - p.radius - 8);
        p.y = clamp(p.y + p.vy * dt, p.radius + 8, this.h - p.radius - 8);

        const curSpd = Math.hypot(p.vx, p.vy);
        this.moveSpeedAccum += curSpd;
        this.moveSpeedSamples += 1;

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
        let best = null;
        let bestScore = Infinity;
        for (const e of this.enemies) {
            if (e.warpTimer > 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            const prio = e.elite ? d * 0.72 : (e.type === 'sniper' || e.type === 'curtain' || e.type === 'well' ? d * 0.78 : d);
            if (prio < bestScore) { bestScore = prio; best = e; }
        }
        // Smart Prism assist: if a ready Prism has 2+ enemies right next to it, shoot it to refract!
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
                const dA = dist2(p.x, p.y, this.boss.twinA.x, this.boss.twinA.y);
                const dB = dist2(p.x, p.y, this.boss.twinB.x, this.boss.twinB.y);
                return dA <= dB ? this.boss.twinA : this.boss.twinB;
            }
            return this.boss;
        }
        return best || this.boss;
    }

    _updateClones(dt) {
        for (let i = this.clones.length - 1; i >= 0; i--) {
            const cl = this.clones[i];
            cl.life -= dt;
            if (cl.life <= 0) { this.clones.splice(i, 1); continue; }
            cl.fireTimer -= dt;
            if (cl.fireTimer <= 0 && this.compiled) {
                cl.fireTimer = 0.24;
                // Aim clone at closest enemy or boss
                let tgt = this.boss;
                let bestD = Infinity;
                for (const e of this.enemies) {
                    if (e.warpTimer > 0) continue;
                    const d = dist2(cl.x, cl.y, e.x, e.y);
                    if (d < bestD) { bestD = d; tgt = e; }
                }
                if (tgt) {
                    cl.angle = Math.atan2(tgt.y - cl.y, tgt.x - cl.x);
                    for (const ch of this.compiled.channels) {
                        if (!ch.isTriggeredOnly) {
                            this._fireChannel(ch, cl.x, cl.y, cl.angle, 0.55, 1, true);
                            break;
                        }
                    }
                }
            }
        }
    }

    _updateWeapons(dt, wantsFire) {
        if (!this.compiled) return;
        for (const [k, v] of this.triggerIcd.entries()) {
            if (v > 0) this.triggerIcd.set(k, Math.max(0, v - dt));
        }
        const feverRof = this.player.feverTimer > 0 ? 1.45 : 1.0;
        for (const ch of this.compiled.channels) {
            if (ch.isTriggeredOnly) continue;
            const prev = this.channelTimers.get(ch.slotIndex) || 0;
            const next = prev - dt * feverRof;
            if (wantsFire && next <= 0) {
                const interval = 1 / ch.fireRate;
                this.channelTimers.set(ch.slotIndex, interval);
                this._fireChannel(ch, this.player.x, this.player.y, this.player.angle, 1.0, 0);
            } else {
                this.channelTimers.set(ch.slotIndex, Math.max(0, next));
            }
        }
    }

    _fireChannel(ch, originX, originY, aimAngle, dmgScale = 1.0, depth = 0, isEcho = false) {
        if (depth > 2) return;
        const p = this.player;
        const movingRatio = clamp(Math.hypot(p.vx, p.vy) / Math.max(1, p.speed), 0, 1);
        const moveDmgMult = 1 + ch.movingDamage * movingRatio;
        const feverDmg = p.feverTimer > 0 ? 1.25 : 1.0;

        // Newtonian Thruster Momentum Capacitor: recoil speed amps DMG & Crit!
        const newtStacks = this.compiled?.chips?.newtonian_thruster || 0;
        const recoilDmgBonus = newtStacks > 0 ? (1 + (p.recoilSpeed / 12) * 0.01 * newtStacks) : 1;
        const recoilCritBonus = newtStacks > 0 ? Math.min(0.45, (p.recoilSpeed / 12) * 0.005 * newtStacks) : 0;

        const finalDmg = ch.damage * dmgScale * moveDmgMult * feverDmg * recoilDmgBonus;

        // Recoil, Muzzle Flash & Newtonian Plasma Exhaust!
        if (depth === 0 && !this.testRange) {
            const feverRecoil = p.feverTimer > 0 && !newtStacks ? 0.25 : 1.0;
            const kick = ch.recoil * 0.72 * feverRecoil;
            p.recoilX -= Math.cos(aimAngle) * kick;
            p.recoilY -= Math.sin(aimAngle) * kick;
            this.grid.applyImpulse(originX, originY, 85 + ch.size * 5, 22 + ch.recoil * 0.45);
            if (ch.recoil >= 65) {
                this.fx.addTrauma(0.08 * this.shakeScale);
                this.fx.spawnBurst(originX + Math.cos(aimAngle) * 20, originY + Math.sin(aimAngle) * 20, '#fff2b8', 4, 210, 2.5);
            }
            // Newtonian Thruster Exhaust Blast behind ship!
            if (newtStacks > 0 && p.exhaustCd <= 0) {
                p.exhaustCd = 0.14;
                const backAng = aimAngle + Math.PI;
                const exX = originX + Math.cos(backAng) * 16;
                const exY = originY + Math.sin(backAng) * 16;
                this.fx.spawnBurst(exX, exY, '#ff9d3b', 5, 260, 3.2);
                this._pushBullet({
                    slotIndex: ch.slotIndex, ch,
                    x: exX, y: exY, px: exX, py: exY,
                    vx: Math.cos(backAng) * 420, vy: Math.sin(backAng) * 420,
                    angle: backAng, speed: 420,
                    damage: finalDmg * 0.55 * newtStacks,
                    isCrit: false, color: '#ff9d3b', size: 7,
                    pierce: 2, bounces: 0, bounceRamp: 0, wrapLeft: 0,
                    splitDone: true, orbitTimer: 0, orbitAngle: backAng,
                    life: 0.22, maxLife: 0.22, depth: 1, hitSet: new Set(),
                });
            }
        }
        if (this.audio && !this.testRange && depth === 0) {
            this.audio.playShoot(ch.pattern, this.compiled?.caliber.tier || 1);
        }

        if (!isEcho && ch.echoCount > 0 && depth === 0) {
            for (let e = 1; e <= ch.echoCount; e++) {
                this.echoQueue.push({ ch, delay: e * 0.16, dmgScale: dmgScale * ch.echoDmgRatio, depth });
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
            const isCrit = Math.random() < Math.min(0.98, ch.critChance + recoilCritBonus);
            const maxLife = ch.range / Math.max(120, ch.speed);

            this._pushBullet({
                slotIndex: ch.slotIndex,
                ch,
                x: bx, y: by,
                px: bx, py: by,
                vx: Math.cos(ang) * ch.speed,
                vy: Math.sin(ang) * ch.speed,
                angle: ang,
                speed: ch.speed,
                damage: finalDmg * (isCrit ? ch.critMult : 1),
                isCrit,
                color: isCrit ? '#fff28a' : ch.color,
                size: ch.size * (isCrit ? 1.15 : 1),
                pierce: ch.pierce,
                bounces: ch.bounces,
                bounceRamp: ch.bounceRamp,
                wrapLeft: ch.wrapOnce ? 1 : 0,
                splitDone: !ch.splitMid,
                orbitTimer: ch.orbital,
                orbitAngle: ang,
                life: maxLife,
                maxLife,
                depth,
                hitSet: new Set(),
            });

            // Lingering translucent Rail tracer line for tactile punch!
            if ((ch.pattern === 'rail' || ch.pattern === 'rail_arc') && depth === 0) {
                this.tracers.push({
                    x1: bx, y1: by,
                    x2: bx + Math.cos(ang) * 260, y2: by + Math.sin(ang) * 260,
                    color: isCrit ? '#fff28a' : ch.color,
                    width: ch.size * 0.75,
                    life: 0.14, maxLife: 0.14,
                });
            }
        }
    }

    _triggerRelays(fromSlot, type, x, y, depth) {
        if (depth >= 2 || !this.compiled) return;
        for (const link of this.compiled.triggerLinks) {
            if (link.fromSlot !== fromSlot || link.type !== type) continue;
            const key = `${link.relaySlot}:${type}`;
            if ((this.triggerIcd.get(key) || 0) > 0) continue;
            const targetCh = this.compiled.channels.find(c => c.slotIndex === link.toSlot);
            if (!targetCh) continue;
            this.triggerIcd.set(key, link.icd);
            let aim = Math.random() * Math.PI * 2;
            let bestD = Infinity;
            for (const e of this.enemies) {
                if (e.warpTimer > 0) continue;
                const d = dist2(x, y, e.x, e.y);
                if (d > 64 && d < bestD) { bestD = d; aim = Math.atan2(e.y - y, e.x - x); }
            }
            if (this.boss && bestD > 200 * 200) aim = Math.atan2(this.boss.y - y, this.boss.x - x);
            // Full 100% power triggered payload!
            this._fireChannel(targetCh, x, y, aim, 1.0, depth + 1);
            this.fx.spawnRing(x, y, 36, type === 'crit' ? '#ffd147' : '#ff5c7a', 0.24, 2.5);
        }
    }

    _updateBullets(dt) {
        const p = this.player;
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            b.px = b.x;
            b.py = b.y;
            b.life -= dt;
            if (b.life <= 0) {
                if (b.ch.pattern === 'mortar' || b.ch.pattern === 'horizon') this._detonateMortar(b);
                this.bullets.splice(i, 1);
                continue;
            }

            if (b.orbitTimer > 0) {
                b.orbitTimer -= dt;
                b.orbitAngle += dt * 7.8;
                b.x = p.x + Math.cos(b.orbitAngle) * 56;
                b.y = p.y + Math.sin(b.orbitAngle) * 56;
                if (b.orbitTimer <= 0) {
                    b.vx = Math.cos(p.angle) * b.speed;
                    b.vy = Math.sin(p.angle) * b.speed;
                }
            } else {
                if (b.ch.homing > 0) {
                    let target = null;
                    let bestD = 430 * 430;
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

                // Gravity Wells bend player bullets!
                for (const e of this.enemies) {
                    if (e.type !== 'well' || e.warpTimer > 0) continue;
                    const dx = e.x - b.x, dy = e.y - b.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 240 * 240 && d2 > 64) {
                        const d = Math.sqrt(d2);
                        const pull = (1 - d / 240) * 950 * dt;
                        b.vx += (dx / d) * pull;
                        b.vy += (dy / d) * pull;
                    }
                }
                if (this.boss && (this.boss.id === 'graviton_loom' || (this.boss.id === 'omnigon_core' && this.boss.formIndex === 1))) {
                    const gx = this.boss.x, gy = this.boss.y;
                    const dx = gx - b.x, dy = gy - b.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 290 * 290 && d2 > 100) {
                        const d = Math.sqrt(d2);
                        b.vx += (dx / d) * 680 * dt;
                        b.vy += (dy / d) * 680 * dt;
                    }
                }

                b.x += b.vx * dt;
                b.y += b.vy * dt;
            }
            b.angle = Math.atan2(b.vy, b.vx);

            // Bifurcation mid-flight split
            if (!b.splitDone && b.life < b.maxLife * 0.55) {
                b.splitDone = true;
                for (const delta of [-0.26, 0.26]) {
                    const na = b.angle + delta;
                    this._pushBullet({
                        ...b,
                        vx: Math.cos(na) * b.speed,
                        vy: Math.sin(na) * b.speed,
                        damage: b.damage * 0.62,
                        size: Math.max(3, b.size * 0.8),
                        splitDone: true,
                        depth: Math.max(1, b.depth),
                        hitSet: new Set(b.hitSet),
                    });
                }
            }

            // Arena wall bounce / wrap / expire
            let wallHit = null;
            if (b.x < 6) wallHit = 'left';
            else if (b.x > this.w - 6) wallHit = 'right';
            else if (b.y < 6) wallHit = 'top';
            else if (b.y > this.h - 6) wallHit = 'bottom';

            if (wallHit) {
                if (b.wrapLeft > 0) {
                    b.wrapLeft -= 1;
                    if (wallHit === 'left') b.x = this.w - 10;
                    else if (wallHit === 'right') b.x = 10;
                    else if (wallHit === 'top') b.y = this.h - 10;
                    else b.y = 10;
                    b.hitSet.clear();
                } else if (b.bounces > 0) {
                    b.bounces -= 1;
                    if (wallHit === 'left' || wallHit === 'right') { b.vx = -b.vx; b.x = clamp(b.x, 8, this.w - 8); }
                    else { b.vy = -b.vy; b.y = clamp(b.y, 8, this.h - 8); }
                    b.damage *= (1 + b.bounceRamp);
                    b.size = Math.min(22, b.size * 1.08);
                    b.hitSet.clear();
                    this.fx.wallFlash[wallHit] = 1;
                    this.fx.spawnBurst(b.x, b.y, b.color, 4, 150, 2.5);
                } else {
                    if (b.ch.pattern === 'mortar') this._detonateMortar(b);
                    this.bullets.splice(i, 1);
                    continue;
                }
            }

            // Shootable Arena Prisms refraction (generous trigger radius!)
            for (const pr of this.prisms) {
                if (pr.cd <= 0 && dist2(b.x, b.y, pr.x, pr.y) < (pr.r + b.size + 10) ** 2) {
                    pr.cd = 0.50;
                    pr.pulse = 1;
                    this.fx.spawnRing(pr.x, pr.y, 96, pr.color, 0.35, 3);
                    this.grid.applyImpulse(pr.x, pr.y, 170, 120);
                    for (let k = 0; k < 6; k++) {
                        const a = (k / 6) * Math.PI * 2 + this.time;
                        this._pushBullet({
                            ...b,
                            x: pr.x + Math.cos(a) * 22,
                            y: pr.y + Math.sin(a) * 22,
                            vx: Math.cos(a) * b.speed,
                            vy: Math.sin(a) * b.speed,
                            damage: b.damage * 0.78,
                            bounces: 0,
                            splitDone: true,
                            depth: 1,
                            life: 0.6,
                            maxLife: 0.6,
                            hitSet: new Set(),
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
                    if (b.pierce > 0) {
                        b.pierce -= 1;
                        b.damage *= 0.92;
                    } else {
                        consumed = true;
                        break;
                    }
                }
            }

            // Boss collision (supports single body OR Graviton Loom Phase 2 Twin Cores!)
            if (!consumed && this.boss && !b.hitSet.has(this.boss)) {
                const hitTargets = this.boss.splitActive && this.boss.twinA && this.boss.twinB
                    ? [this.boss.twinA, this.boss.twinB]
                    : [this.boss];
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

    _onBulletHitEnemy(b, e) {
        let dmg = b.damage;
        // Directional Aegis shield mitigation (innate from Aegis Pact or Aegis Hex aura!)
        if (!e.dummy && (e.type === 'aegis' || e.shieldedByAegis || e.innateShield)) {
            const incomingAng = Math.atan2(b.y - e.y, b.x - e.x);
            let diff = incomingAng - (e.shieldAngle ?? e.angle);
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 1.05 && b.ch.pattern !== 'arc') {
                const reduction = 0.65 * (1 - (b.ch.shieldBypass || 0));
                dmg *= (1 - reduction);
                this.fx.spawnBurst(b.x, b.y, '#4c9eff', 4, 140, 2);
            }
        }
        // Emergent Pylon Fence Overload! Arc or Piercing Rail flips the fence to zap enemies!
        if (!e.dummy && e.type === 'pylon' && (b.ch.pattern === 'arc' || b.ch.pattern === 'rail' || b.ch.pattern === 'rail_arc' || b.ch.pierce >= 2)) {
            if (!e.overloaded) this.fx.spawnText(e.x, e.y - 22, 'FENCE OVERLOADED!', '#57f2ff', 13);
            e.overloaded = 2.6;
        }
        // Executioner Lens bonus below 35% HP
        if (!e.dummy && b.ch.executeBonus > 0 && e.hp / e.maxHp <= 0.35) {
            dmg *= (1 + b.ch.executeBonus);
        }

        const hpBefore = e.hp;
        const killed = this._damageEnemy(e, dmg, b.slotIndex, b.isCrit, b.x, b.y, b.ch.knockback);

        // Executioner Lens Overkill Splash AoE (now fully wired!)
        if (killed && b.ch.overkillSplash > 0) {
            const overkill = Math.max(dmg * 0.35, dmg - hpBefore);
            const r = b.ch.overkillSplash;
            this.fx.spawnRing(e.x, e.y, r, '#ffd147', 0.28, 3);
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const other = this.enemies[j];
                if (other.warpTimer > 0) continue;
                if (dist2(e.x, e.y, other.x, other.y) <= (r + other.radius) ** 2) {
                    this._damageEnemy(other, overkill * 0.75, b.slotIndex, false, e.x, e.y, 45);
                }
            }
        }

        // Siphon Matrix: charges Overdrive AND speeds up Kinetic Shield recharge!
        if (b.ch.siphon > 1 && !this.testRange) {
            this.player.overdriveCharge += 0.4 * b.ch.siphon;
            if (this.player.shield < 1) {
                this.player.shieldTimer += 0.22 * b.ch.siphon;
            }
        }
        if (b.isCrit && b.ch.critVortex) {
            this.vortices.push({ x: e.x, y: e.y, r: 95, life: 0.55, maxLife: 0.55, dmg: dmg * 0.45, slotIndex: b.slotIndex, color: '#d96bff' });
        }
        if (b.ch.pattern === 'mortar' || b.ch.pattern === 'horizon') {
            this._detonateMortar(b, e.x, e.y);
        }
        if (b.ch.chains > 0) {
            this._chainLightning(e, dmg * 0.75, b.ch.chains, b.ch.chainRange || 220, b.slotIndex, b.color);
        }
        if (b.ch.cluster > 0 && b.depth === 0) {
            for (let k = 0; k < b.ch.cluster; k++) {
                const a = Math.random() * Math.PI * 2;
                this._pushBullet({
                    ...b, x: e.x, y: e.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520,
                    damage: dmg * 0.34, size: 3.2, pierce: 0, bounces: 0, splitDone: true,
                    life: 0.28, maxLife: 0.28, depth: 1, hitSet: new Set([e]),
                });
            }
        }
        if (b.isCrit) this._triggerRelays(b.slotIndex, 'crit', e.x, e.y, b.depth);
        if (killed) {
            this._triggerRelays(b.slotIndex, 'kill', e.x, e.y, b.depth);
            if (b.ch.magnetKill > 0) {
                for (const g of this.geoms) {
                    if (dist2(g.x, g.y, e.x, e.y) < b.ch.magnetKill ** 2) g.magnetized = true;
                }
            }
            if (b.ch.doubleGeom > 0 && Math.random() < b.ch.doubleGeom) {
                this._spawnGeoms(e.x, e.y, 2);
            }
        }
    }

    _onBulletHitBoss(b, tx, ty) {
        let dmg = b.damage;
        if (b.ch.executeBonus > 0 && this.boss.hp / this.boss.maxHp <= 0.35) dmg *= (1 + b.ch.executeBonus);
        // Omnigon Core Fortress Shield Form reduces frontal damage unless bypassed
        if (this.boss.id === 'omnigon_core' && this.boss.formIndex === 0) {
            const incomingAng = Math.atan2(b.y - ty, b.x - tx);
            let diff = incomingAng - this.boss.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 1.4 && b.ch.pattern !== 'arc') {
                dmg *= (1 - 0.65 * (1 - (b.ch.shieldBypass || 0)));
                this.fx.spawnBurst(b.x, b.y, '#4c9eff', 4, 150, 2);
            }
        }
        this._damageBoss(dmg, b.slotIndex, b.isCrit, b.x, b.y);
        if (b.ch.pattern === 'mortar' || b.ch.pattern === 'horizon') this._detonateMortar(b, b.x, b.y);
        if (b.ch.chains > 0) this._chainLightning(this.boss, dmg * 0.6, b.ch.chains, 260, b.slotIndex, b.color);
        if (b.isCrit) this._triggerRelays(b.slotIndex, 'crit', b.x, b.y, b.depth);
    }

    _detonateMortar(b, cx = b.x, cy = b.y) {
        const rad = b.ch.blastRadius || 110;
        this.vortices.push({
            x: cx, y: cy, r: rad,
            life: b.ch.vortexDuration || 0.75,
            maxLife: b.ch.vortexDuration || 0.75,
            dmg: b.damage * 0.88,
            slotIndex: b.slotIndex,
            color: b.color,
        });
        this.fx.spawnRing(cx, cy, rad, b.color, 0.35, 3);
        this.grid.applyImpulse(cx, cy, rad * 1.4, -140);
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
                    e.x += (dx / d) * 220 * dt;
                    e.y += (dy / d) * 220 * dt;
                }
            }
            if (v.life <= 0) {
                this.fx.spawnRing(v.x, v.y, v.r * 1.15, v.color, 0.3, 4);
                this.fx.spawnBurst(v.x, v.y, v.color, 14, 240, 3.5);
                this.grid.applyImpulse(v.x, v.y, v.r * 1.5, 160);
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const e = this.enemies[j];
                    if (e.warpTimer > 0) continue;
                    if (dist2(v.x, v.y, e.x, e.y) <= (v.r + e.radius) ** 2) {
                        this._damageEnemy(e, v.dmg, v.slotIndex, false, v.x, v.y, 85);
                    }
                }
                if (this.boss && dist2(v.x, v.y, this.boss.x, this.boss.y) <= (v.r + this.boss.radius) ** 2) {
                    this._damageBoss(v.dmg, v.slotIndex, false, v.x, v.y);
                }
                this.vortices.splice(i, 1);
            }
        }
    }

    _chainLightning(firstTarget, dmg, jumps, range, slotIndex, color) {
        const hit = new Set([firstTarget]);
        let curr = firstTarget;
        for (let step = 0; step < jumps; step++) {
            let next = null;
            let bestD = range * range;
            for (const e of this.enemies) {
                if (e.warpTimer > 0 || hit.has(e)) continue;
                const d = dist2(curr.x, curr.y, e.x, e.y);
                if (d < bestD) { bestD = d; next = e; }
            }
            if (!next) break;
            hit.add(next);
            if (next.type === 'pylon') next.overloaded = 2.6;
            this.fx.spawnBolt(curr.x, curr.y, next.x, next.y, color, 0.16, 2.5);
            this._damageEnemy(next, dmg, slotIndex, false, curr.x, curr.y, 15);
            curr = next;
            dmg *= 0.85;
        }
    }

    _damageEnemy(e, dmg, slotIndex, isCrit, hitX, hitY, knockback = 30) {
        if (slotIndex >= 0 && slotIndex < 6) this.damageBySlot[slotIndex] += dmg;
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

        // Knockback + Emergent Wall-Slam Pinball Collision!
        if (knockback !== 0 && e.type !== 'siege' && e.type !== 'well') {
            const ang = Math.atan2(e.y - hitY, e.x - hitX);
            const kb = (e.elite ? 0.4 : 1) * knockback * 0.095;
            const nx = e.x + Math.cos(ang) * kb;
            const ny = e.y + Math.sin(ang) * kb;
            const slammedWall = knockback >= 40 && (nx <= e.radius + 8 || nx >= this.w - e.radius - 8 || ny <= e.radius + 8 || ny >= this.h - e.radius - 8);
            e.x = clamp(nx, e.radius + 6, this.w - e.radius - 6);
            e.y = clamp(ny, e.radius + 6, this.h - e.radius - 6);
            if (slammedWall && e.hp > 0) {
                const forceStacks = this.compiled?.chips?.force_bumper || 0;
                const slamDmg = Math.max(18, e.maxHp * (0.22 + forceStacks * 0.28));
                e.hp -= slamDmg;
                this.fx.spawnBurst(e.x, e.y, '#ffd147', 8, 220, 3);
                this.fx.spawnText(e.x, e.y - e.radius - 6, `SLAM ${Math.round(slamDmg)}!`, '#ffd147', 13);
            }
        }

        if (isCrit) {
            this.fx.spawnText(e.x, e.y - e.radius - 4, `${Math.round(dmg)}!`, '#ffd147', 14);
        }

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
        const pts = Math.round((e.elite ? 180 : 40) * this.multiplier);
        this.score += pts;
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

        // Vampiric Hull Regen (Heart Plating or Blood Siphon Pact!)
        const vampEvery = this.compiled?.vampiricEvery || 0;
        if (vampEvery > 0) {
            this.player.vampCounter += 1;
            if (this.player.vampCounter >= vampEvery) {
                this.player.vampCounter = 0;
                if (this.player.hull < this.player.maxHull) {
                    this.player.hull += 1;
                    this.fx.spawnRing(this.player.x, this.player.y, 70, '#52ffb8', 0.4, 3);
                    this.fx.spawnText(this.player.x, this.player.y - 28, '+1 ♥ REGEN!', '#52ffb8', 15);
                }
            }
        }

        // Charge FEVER meter
        if (this.player.feverTimer <= 0) {
            const ovRank = this.metaBonuses?.overdrive || 0;
            const octStacks = this.compiled?.chips?.octarine_capacitor || 0;
            this.player.fever = Math.min(100, this.player.fever + (e.elite ? 14 : 2.8) * (1 + ovRank * 0.15 + octStacks * 0.25));
            if (this.player.fever >= 100) {
                this.player.feverTimer = 6.0;
                this.fx.spawnRing(this.player.x, this.player.y, 320, '#ffd147', 0.5, 5);
                this.fx.spawnText(this.player.x, this.player.y - 36, 'BIG GUN FEVER!', '#ffd147', 20);
                if (this.audio) this.audio.playFever();
            }
        }

        // Caustic Finale Ship Chip: every enemy explodes in a chain blast on death!
        const causticStacks = this.compiled?.chips?.caustic_injector || 0;
        if (causticStacks > 0 && !e.causticChained) {
            const rad = 110;
            const blast = e.maxHp * 0.35 * causticStacks;
            this.fx.spawnRing(e.x, e.y, rad, '#a6ff4d', 0.3, 3);
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const other = this.enemies[j];
                if (other.warpTimer > 0) continue;
                if (dist2(e.x, e.y, other.x, other.y) <= (rad + other.radius) ** 2) {
                    other.causticChained = other.hp - blast <= 0 ? false : false; // allow satisfying chains!
                    this._damageEnemy(other, blast, -1, false, e.x, e.y, 55);
                }
            }
        }

        // Enemy-Buffing Pact Threat: death_ring releases a slow dodgeable 6-orb pulse!
        if (this.plan?.activeThreats?.includes('death_ring') && e.type !== 'shard') {
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + e.angle;
                this._spawnEnemyBullet(e.x, e.y, Math.cos(a) * 180, Math.sin(a) * 180, 4.5, '#ff4a68');
            }
        }

        // Emergent Enemy Death Effects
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
                if (other.warpTimer > 0) continue;
                if (dist2(e.x, e.y, other.x, other.y) < 195 * 195) {
                    this._damageEnemy(other, e.maxHp * 0.72, -1, true, e.x, e.y, -120);
                }
            }
        }
    }

    _damageBoss(dmg, slotIndex, isCrit, hitX, hitY) {
        const b = this.boss;
        if (!b || b.hp <= 0) return;
        if (b.phaseInvuln > 0) {
            this.fx.spawnBurst(hitX, hitY, '#ffffff', 3, 120, 2);
            return;
        }
        let effectiveDmg = dmg;

        // Prism Warden armored outer facets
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

        if (slotIndex >= 0 && slotIndex < 6) this.damageBySlot[slotIndex] += effectiveDmg;
        this.totalDamageDealt += effectiveDmg;
        b.hp -= effectiveDmg;
        b.hitFlash = 1;
        this.fx.spawnBurst(hitX, hitY, isCrit ? '#ffd147' : b.color, 4, 160, 2.5);

        const hpRatio = b.hp / b.maxHp;
        if (b.phase === 1 && hpRatio <= 0.55) {
            b.phase = 2;
            b.phaseInvuln = 1.15;
            this.fx.spawnRing(b.x, b.y, 340, '#ff527a', 0.55, 5);
            this.fx.spawnText(b.x, b.y - b.radius - 16, b.id === 'graviton_loom' ? 'TWIN CORE SPLIT!' : 'PHASE 2!', '#ff527a', 20);
            this.hitstop = 0.04;
            this.fx.addTrauma(0.5 * this.shakeScale);
            if (this.audio) this.audio.playBossRoar();
            if (b.id === 'graviton_loom') {
                b.splitActive = true;
                b.twinA = { x: b.x - 140, y: b.y, radius: 34 };
                b.twinB = { x: b.x + 140, y: b.y, radius: 34 };
            }
        } else if (b.id === 'omnigon_core' && b.phase === 2 && hpRatio <= 0.25) {
            b.phase = 3;
            b.phaseInvuln = 1.25;
            this.fx.spawnRing(b.x, b.y, 380, '#ffd147', 0.65, 6);
            this.fx.spawnText(b.x, b.y - b.radius - 16, 'FINAL MELTDOWN!', '#ffd147', 22);
            this.hitstop = 0.045;
            this.fx.addTrauma(0.65 * this.shakeScale);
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
                r: 68,
                progress: 0,
                required: 2.8,
                life: 14,
            };
            this.fx.spawnRing(this.beacon.x, this.beacon.y, 120, '#ffd147', 0.45, 3);
            this.fx.spawnText(this.beacon.x, this.beacon.y - 45, 'OVERRIDE BEACON!', '#ffd147', 15);
        }
    }

    _updatePrismsAndBeacon(dt) {
        for (const pr of this.prisms) {
            pr.cd = Math.max(0, pr.cd - dt);
            pr.pulse = Math.max(0, pr.pulse - dt * 2.5);
        }
        if (this.beacon) {
            const b = this.beacon;
            b.life -= dt;
            if (dist2(this.player.x, this.player.y, b.x, b.y) <= b.r * b.r) {
                b.progress += dt;
                if (b.progress >= b.required) {
                    this.beaconRewarded = true;
                    this.beacon = null;
                    this.player.fever = 100;
                    this.player.feverTimer = 5.5;
                    this.score += Math.round(500 * this.multiplier);
                    this.fx.spawnRing(this.player.x, this.player.y, 260, '#ffd147', 0.5, 5);
                    this.fx.spawnText(this.player.x, this.player.y - 32, 'BEACON CRACKED! +$12 & FEVER', '#ffd147', 16);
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
        let x = forceX;
        let y = forceY;
        const slot = meta?.slot || 0;
        const gSize = meta?.groupSize || 1;
        const form = meta?.formation || 'edge';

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
            // Enforce minimum safe distance from player
            if (dist2(x, y, this.player.x, this.player.y) < 190 * 190) {
                const a = Math.atan2(y - this.player.y, x - this.player.x);
                x = clamp(this.player.x + Math.cos(a) * 230, 36, this.w - 36);
                y = clamp(this.player.y + Math.sin(a) * 230, 36, this.h - 36);
            }
        }

        const hpMult = (this.plan?.hpMult || 1) * (elite ? 2.6 : 1);
        const bountySpd = (this.bounty && this.bounty.id === 'hyper_swarm') ? 1.18 : 1.0;
        const fastEliteMult = (elite && this.plan?.activeThreats?.includes('fast_elites')) ? 1.25 : 1.0;
        const spdMult = (this.plan?.spdMult || 1) * bountySpd * (elite ? 1.08 : 1) * fastEliteMult;
        const pactShield = !!(this.plan?.activeThreats?.includes('shields') && type !== 'aegis' && type !== 'shard' && Math.random() < 0.45);

        const e = {
            type: def.id,
            shape: def.shape,
            color: elite ? '#ffd147' : def.color,
            hp: Math.round(def.hp * hpMult),
            maxHp: Math.round(def.hp * hpMult),
            speed: def.speed * spdMult,
            radius: def.radius * (elite ? 1.28 : 1),
            geoms: def.geoms,
            elite,
            x, y, vx: 0, vy: 0,
            angle: Math.random() * Math.PI * 2,
            flankSign: (slot % 2 === 0 ? 1 : -1),
            shieldAngle: 0,
            shieldedByAegis: false,
            innateShield: pactShield,
            overloaded: 0,
            warpTimer: warpOverride !== null ? warpOverride : 0.65,
            hitFlash: 0,
            aiTimer: 1.1 + Math.random() * 1.4,
            blinkTimer: 2.4,
            telegraph: 0,
            dashVx: 0, dashVy: 0, dashTime: 0,
            eatenGeoms: 0,
        };
        this.enemies.push(e);
        this.fx.spawnRing(x, y, e.radius * 2.0, e.color, 0.35, 2);
        return e;
    }

    _updateEnemies(dt) {
        const p = this.player;
        const aegisList = [];
        const wellList = [];
        const pylonList = [];
        for (const e of this.enemies) {
            e.shieldedByAegis = false;
            if (e.warpTimer > 0) {
                e.warpTimer = Math.max(0, e.warpTimer - dt);
                e.angle += dt * 7;
                continue;
            }
            if (e.overloaded > 0) e.overloaded = Math.max(0, e.overloaded - dt);
            if (e.type === 'aegis') aegisList.push(e);
            else if (e.type === 'well') wellList.push(e);
            else if (e.type === 'pylon') pylonList.push(e);
        }

        // Conduit Pylon Laser Fences (normal hurts player; OVERLOADED cyan fence fries enemies!)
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
                                this._damageEnemy(tgt, 85 * dt, -1, false, tgt.x, tgt.y, 0);
                            }
                        }
                    } else if (this._pointToSegmentDist(p.x, p.y, a.x, a.y, b.x, b.y) < p.radius + 5) {
                        this._hurtPlayer();
                    }
                }
            }
        }

        const fastElites = !!this.plan?.activeThreats?.includes('fast_elites');
        const newtStacks = this.compiled?.chips?.newtonian_thruster || 0;

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.warpTimer > 0) continue;
            e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
            const dx = p.x - e.x, dy = p.y - e.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            const toPlayerAng = Math.atan2(dy, dx);
            if (e.innateShield) e.shieldAngle = toPlayerAng;

            // Pact Threat: fast_elites blink-dash periodically!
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

            // Aegis Shield Aura protects allies behind Aegis Hex
            for (const ag of aegisList) {
                if (ag === e) continue;
                if (dist2(ag.x, ag.y, e.x, e.y) < 135 * 135) {
                    e.shieldedByAegis = true;
                    e.shieldAngle = ag.shieldAngle;
                }
            }

            if (e.type === 'drifter') {
                e.angle += dt * 1.6;
                e.vx += (Math.cos(e.angle) * e.speed * 0.4 + (dx / d) * e.speed * 0.65 - e.vx) * 2.5 * dt;
                e.vy += (Math.sin(e.angle) * e.speed * 0.4 + (dy / d) * e.speed * 0.65 - e.vy) * 2.5 * dt;
            } else if (e.type === 'flanker') {
                // DOOM/GeoWars Pincer: curves wide around player aim cone to trap from behind!
                const offset = d > 130 ? e.flankSign * 0.85 : e.flankSign * 0.25;
                const a = toPlayerAng + offset;
                e.vx = Math.cos(a) * e.speed;
                e.vy = Math.sin(a) * e.speed;
                e.angle = a;
            } else if (e.type === 'weaver') {
                const aimDirX = Math.cos(p.angle), aimDirY = Math.sin(p.angle);
                const cross = (e.x - p.x) * aimDirY - (e.y - p.y) * aimDirX;
                const dodgeSign = cross >= 0 ? 1 : -1;
                e.vx = (dx / d) * e.speed * 0.65 + (-dy / d * dodgeSign) * e.speed * 0.98;
                e.vy = (dy / d) * e.speed * 0.65 + (dx / d * dodgeSign) * e.speed * 0.98;
                e.angle = toPlayerAng;
            } else if (e.type === 'curtain') {
                // Curtain Gate: keeps mid-range and fires a sweeping 7-orb PROJECTILE WALL with 1 gap!
                e.angle = toPlayerAng;
                const ideal = d < 220 ? -0.8 : d > 360 ? 0.9 : 0;
                e.vx = (dx / d) * e.speed * ideal + (-dy / d) * e.speed * 0.45;
                e.vy = (dy / d) * e.speed * ideal + (dx / d) * e.speed * 0.45;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 3.1;
                    const gapSlot = 2 + Math.floor(Math.random() * 3); // gap near center (2..4)
                    const perpX = -Math.sin(toPlayerAng), perpY = Math.cos(toPlayerAng);
                    const bvx = Math.cos(toPlayerAng) * 205;
                    const bvy = Math.sin(toPlayerAng) * 205;
                    for (let k = 0; k < 7; k++) {
                        if (k === gapSlot) continue; // dash/weave gap!
                        const off = (k - 3) * 24;
                        this._spawnEnemyBullet(e.x + perpX * off, e.y + perpY * off, bvx, bvy, 5.5, '#ff47a3');
                    }
                    this.fx.spawnRing(e.x, e.y, 44, '#ff47a3', 0.25, 2.5);
                }
            } else if (e.type === 'aegis') {
                e.shieldAngle = toPlayerAng;
                e.angle = toPlayerAng;
                e.vx = (dx / d) * e.speed;
                e.vy = (dy / d) * e.speed;
            } else if (e.type === 'well') {
                e.angle += dt * 3.5;
                e.vx = (dx / d) * e.speed;
                e.vy = (dy / d) * e.speed;
                this.grid.applyImpulse(e.x, e.y, 130, -26 * dt * 60);
            } else if (e.type === 'leech') {
                let targetGeom = null;
                let bestG = 380 * 380;
                for (const g of this.geoms) {
                    const gd = dist2(e.x, e.y, g.x, g.y);
                    if (gd < bestG) { bestG = gd; targetGeom = g; }
                }
                if (targetGeom) {
                    const ga = Math.atan2(targetGeom.y - e.y, targetGeom.x - e.x);
                    e.vx = Math.cos(ga) * e.speed;
                    e.vy = Math.sin(ga) * e.speed;
                    e.angle = ga;
                    if (bestG < 20 * 20) {
                        const gi = this.geoms.indexOf(targetGeom);
                        if (gi >= 0) this.geoms.splice(gi, 1);
                        e.eatenGeoms += 1;
                        if (e.eatenGeoms >= 4 && !e.elite) {
                            e.elite = true; e.color = '#ffd147'; e.radius *= 1.35;
                            e.hp *= 2.4; e.maxHp *= 2.4;
                            this.fx.spawnRing(e.x, e.y, 60, '#ffd147', 0.35, 3);
                            this.fx.spawnText(e.x, e.y - 20, 'EVOLVED!', '#ff527a', 13);
                        }
                    }
                } else {
                    e.vx = (dx / d) * e.speed; e.vy = (dy / d) * e.speed; e.angle = toPlayerAng;
                }
            } else if (e.type === 'sniper') {
                e.aiTimer -= dt;
                e.angle = toPlayerAng;
                if (e.telegraph > 0) {
                    e.vx *= 0.85; e.vy *= 0.85; e.telegraph -= dt;
                    if (e.telegraph <= 0) {
                        this._spawnEnemyBullet(e.x, e.y, Math.cos(e.aimLocked) * 560, Math.sin(e.aimLocked) * 560, 5.5, '#ff4066');
                        e.aiTimer = 2.8;
                    }
                } else {
                    const ideal = d < 260 ? -1 : d > 420 ? 1 : 0;
                    e.vx = (dx / d) * e.speed * ideal; e.vy = (dy / d) * e.speed * ideal;
                    if (e.aiTimer <= 0 && d < 640) { e.telegraph = 0.95; e.aimLocked = toPlayerAng; }
                }
            } else if (e.type === 'spinner') {
                e.angle += dt * (e.dashTime > 0 ? 14 : 5);
                if (e.dashTime > 0) { e.dashTime -= dt; e.vx = e.dashVx; e.vy = e.dashVy; }
                else {
                    e.aiTimer -= dt;
                    e.vx = (dx / d) * e.speed * 0.55; e.vy = (dy / d) * e.speed * 0.55;
                    if (e.aiTimer <= 0) { e.dashTime = 0.65; e.dashVx = (dx / d) * 440; e.dashVy = (dy / d) * 440; e.aiTimer = 2.4; }
                }
            } else if (e.type === 'siege') {
                e.angle += dt * 0.8;
                e.vx = (dx / d) * e.speed; e.vy = (dy / d) * e.speed;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 2.6;
                    for (let k = 0; k < 8; k++) {
                        const a = (k / 8) * Math.PI * 2 + e.angle;
                        this._spawnEnemyBullet(e.x, e.y, Math.cos(a) * 240, Math.sin(a) * 240, 5, '#ff3d54');
                    }
                }
            } else if (e.type === 'phantom') {
                e.angle = toPlayerAng;
                e.vx = (dx / d) * e.speed; e.vy = (dy / d) * e.speed;
                e.aiTimer -= dt;
                if (e.aiTimer <= 0) {
                    e.aiTimer = 3.0;
                    const ba = toPlayerAng + (Math.random() > 0.5 ? 1.1 : -1.1);
                    this.fx.spawnBurst(e.x, e.y, e.color, 6, 140, 2.5);
                    e.x = clamp(e.x + Math.cos(ba) * 140, 30, this.w - 30);
                    e.y = clamp(e.y + Math.sin(ba) * 140, 30, this.h - 30);
                    this.fx.spawnRing(e.x, e.y, 32, e.color, 0.25, 2);
                }
            } else {
                e.angle = toPlayerAng;
                e.vx = (dx / d) * e.speed;
                e.vy = (dy / d) * e.speed;
            }

            // Gravity Well slingshots nearby non-well enemies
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

            // Player collision check (Newtonian Thruster high-speed recoil = SAFE RAMMING BUMPER!)
            if (dist2(p.x, p.y, e.x, e.y) < (p.radius + e.radius - 3) ** 2) {
                if (newtStacks > 0 && p.recoilSpeed > 220) {
                    const ramDmg = Math.max(85, p.recoilSpeed * 0.45 * newtStacks);
                    this.fx.spawnRing(e.x, e.y, 64, '#ff9d3b', 0.25, 3);
                    this.fx.spawnText(e.x, e.y - 18, `RAM ${Math.round(ramDmg)}!`, '#ff9d3b', 14);
                    this._damageEnemy(e, ramDmg, -1, true, p.x, p.y, 240);
                } else {
                    this._hurtPlayer();
                }
            }
        }
    }

    _updateBoss(dt) {
        const b = this.boss;
        const p = this.player;
        if (!b || b.hp <= 0) return;
        b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
        if (b.phaseInvuln > 0) b.phaseInvuln = Math.max(0, b.phaseInvuln - dt);
        b.angle += dt * (b.phase >= 2 ? 1.15 : 0.65);
        b.attackTimer -= dt;
        b.specialTimer -= dt;
        b.summonTimer -= dt;

        // Movement
        const targetX = b.id === 'graviton_loom'
            ? this.w * 0.5 + Math.cos(this.time * 0.7) * 240
            : this.w * 0.5 + Math.sin(this.time * 0.55) * 240;
        const targetY = b.id === 'prism_warden'
            ? this.h * 0.30 + Math.sin(this.time * 1.0) * 85
            : this.h * 0.45 + Math.sin(this.time * 0.9) * 155;
        b.x += (targetX - b.x) * 2.2 * dt;
        b.y += (targetY - b.y) * 2.2 * dt;

        // --- ACT 1 BOSS: THE PRISM WARDEN (Sweeping Facet Lasers!) ---
        if (b.id === 'prism_warden') {
            if (b.laserState === 'idle' && b.specialTimer <= 0) {
                b.laserState = 'charge';
                b.laserTimer = 1.05;
                b.laserAngle = b.angle;
            } else if (b.laserState === 'charge') {
                b.laserTimer -= dt;
                b.laserAngle = b.angle;
                if (b.laserTimer <= 0) {
                    b.laserState = 'fire';
                    b.laserTimer = 1.45;
                    this.fx.addTrauma(0.25 * this.shakeScale);
                }
            } else if (b.laserState === 'fire') {
                b.laserTimer -= dt;
                b.laserAngle = b.angle;
                // Check player hit against each living facet's sweeping prism beam!
                for (const f of b.facets) {
                    if (!f.alive) continue;
                    const a = b.laserAngle + ((f.idx + 0.5) / 6) * Math.PI * 2;
                    const ex = b.x + Math.cos(a) * 900;
                    const ey = b.y + Math.sin(a) * 900;
                    if (this._pointToSegmentDist(p.x, p.y, b.x, b.y, ex, ey) < p.radius + 7) {
                        this._hurtPlayer();
                    }
                }
                if (b.laserTimer <= 0) {
                    b.laserState = 'idle';
                    b.specialTimer = b.phase === 2 ? 2.4 : 3.2;
                }
            }
            if (b.attackTimer <= 0) {
                b.attackTimer = b.phase === 2 ? 1.25 : 1.65;
                const count = b.phase === 2 ? 10 : 8;
                for (let k = 0; k < count; k++) {
                    const a = b.angle + (k / count) * Math.PI * 2;
                    this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 255, Math.sin(a) * 255, 6, '#ff4070');
                }
            }
        }
        // --- ACT 2 BOSS: THE GRAVITON LOOM (Twin Orbiting Cores + Tether!) ---
        else if (b.id === 'graviton_loom') {
            if (b.splitActive && b.twinA && b.twinB) {
                const orbitR = 165;
                const oa = this.time * 1.15;
                b.twinA.x = clamp(b.x + Math.cos(oa) * orbitR, 55, this.w - 55);
                b.twinA.y = clamp(b.y + Math.sin(oa) * orbitR, 55, this.h - 55);
                b.twinB.x = clamp(b.x - Math.cos(oa) * orbitR, 55, this.w - 55);
                b.twinB.y = clamp(b.y - Math.sin(oa) * orbitR, 55, this.h - 55);
                this.tethers.push({ x1: b.twinA.x, y1: b.twinA.y, x2: b.twinB.x, y2: b.twinB.y, friendly: false });
                if (this._pointToSegmentDist(p.x, p.y, b.twinA.x, b.twinA.y, b.twinB.x, b.twinB.y) < p.radius + 6) {
                    this._hurtPlayer();
                }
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
        }
        // --- ACT 3 BOSS: OMNIGON CORE (Cycles 3 Telegraphed Counter-Forms!) ---
        else {
            b.formTimer -= dt;
            if (b.formTimer <= 0) {
                b.formIndex = (b.formIndex + 1) % 3;
                b.formTimer = 8.0;
                const names = ['FORM: AEGIS FORTRESS', 'FORM: GRAVITY COLLAPSE', 'FORM: CURTAIN MELTDOWN'];
                this.fx.spawnRing(b.x, b.y, 260, '#ffd147', 0.45, 4);
                this.fx.spawnText(b.x, b.y - b.radius - 18, names[b.formIndex], '#ffd147', 17);
            }
            if (b.attackTimer <= 0) {
                if (b.formIndex === 0) {
                    // Fortress: aimed sniper tri-bursts
                    b.attackTimer = b.phase === 3 ? 0.75 : 1.05;
                    const toP = Math.atan2(p.y - b.y, p.x - b.x);
                    for (const off of [-0.18, 0, 0.18]) {
                        this._spawnEnemyBullet(b.x, b.y, Math.cos(toP + off) * 390, Math.sin(toP + off) * 390, 5.5, '#4c9eff');
                    }
                } else if (b.formIndex === 1) {
                    // Gravity Collapse: warp pull + spiral burst
                    b.attackTimer = b.phase === 3 ? 0.65 : 0.95;
                    this.grid.applyImpulse(b.x, b.y, 380, -240);
                    const spokes = b.phase === 3 ? 10 : 8;
                    for (let k = 0; k < spokes; k++) {
                        const a = b.angle * 2 + (k / spokes) * Math.PI * 2;
                        this._spawnEnemyBullet(b.x, b.y, Math.cos(a) * 270, Math.sin(a) * 270, 6, '#d96bff');
                    }
                } else {
                    // Curtain Meltdown: sweeping projectile walls with a clear Dash gap!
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

        // Boss adds to feed Geoms & Overdrive
        if (b.summonTimer <= 0 && this.enemies.length < 10) {
            b.summonTimer = b.phase >= 2 ? 4.8 : 6.2;
            const pool = b.id === 'prism_warden' ? ['drifter', 'weaver']
                : b.id === 'graviton_loom' ? ['splitter', 'pylon']
                    : ['aegis', 'flanker', 'curtain'];
            for (let k = 0; k < 2; k++) this._spawnEnemy(pool[k % pool.length], false);
        }

        // Body collision
        const bodies = b.splitActive && b.twinA && b.twinB ? [b.twinA, b.twinB] : [b];
        for (const body of bodies) {
            if (dist2(p.x, p.y, body.x, body.y) < (p.radius + (body.radius || b.radius) - 6) ** 2) {
                this._hurtPlayer();
            }
        }
    }

    _spawnEnemyBullet(x, y, vx, vy, r = 5, color = '#ff3b66') {
        if (this.enemyBullets.length >= 220) this.enemyBullets.shift();
        this.enemyBullets.push({ x, y, vx, vy, r, color, life: 4.8 });
    }

    _updateEnemyBullets(dt) {
        const p = this.player;
        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const eb = this.enemyBullets[i];
            eb.life -= dt;
            // Emergent Gravity Wells bend ENEMY bullets too!
            for (const e of this.enemies) {
                if (e.type !== 'well' || e.warpTimer > 0) continue;
                const dx = e.x - eb.x, dy = e.y - eb.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < 210 * 210 && d2 > 64) {
                    const d = Math.sqrt(d2);
                    eb.vx += (dx / d) * 420 * dt;
                    eb.vy += (dy / d) * 420 * dt;
                }
            }
            eb.x += eb.vx * dt;
            eb.y += eb.vy * dt;
            if (eb.life <= 0 || eb.x < -12 || eb.x > this.w + 12 || eb.y < -12 || eb.y > this.h + 12) {
                this.enemyBullets.splice(i, 1);
                continue;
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

        // Butterfly Drive Evasion chance!
        if (p.evasion > 0 && Math.random() < p.evasion) {
            p.invuln = 0.35;
            this.fx.spawnRing(p.x, p.y, 44, '#52ffb8', 0.25, 2.5);
            this.fx.spawnText(p.x, p.y - 24, 'EVADE!', '#52ffb8', 14);
            return;
        }

        p.invuln = 0.95;

        // Reflector Mail (Blade Mail Chip) on Shield Break!
        const mailStacks = this.compiled?.chips?.blade_mail || 0;
        const doReflect = p.shield > 0 && mailStacks > 0;
        const clearRad = doReflect ? 260 : 160;

        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const eb = this.enemyBullets[i];
            if (dist2(p.x, p.y, eb.x, eb.y) < clearRad * clearRad) {
                if (doReflect && this.compiled?.channels[0]) {
                    // Reflect enemy bullet back as a piercing cyan player shot!
                    this._pushBullet({
                        slotIndex: -1, ch: this.compiled.channels[0],
                        x: eb.x, y: eb.y, px: eb.x, py: eb.y,
                        vx: -eb.vx * 1.8, vy: -eb.vy * 1.8,
                        angle: Math.atan2(-eb.vy, -eb.vx), speed: 620,
                        damage: 90 * mailStacks, isCrit: true, color: '#57f2ff',
                        size: 6, pierce: 3, bounces: 0, bounceRamp: 0, wrapLeft: 0,
                        splitDone: true, orbitTimer: 0, orbitAngle: 0,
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
                this._damageEnemy(e, 140 * mailStacks, -1, true, p.x, p.y, 180);
            } else if (d < 150) {
                e.x = clamp(e.x + (dx / d) * 65, e.radius, this.w - e.radius);
                e.y = clamp(e.y + (dy / d) * 65, e.radius, this.h - e.radius);
            }
        }

        if (p.shield > 0) {
            p.shield = 0;
            p.shieldTimer = 0;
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
        const octStacks = this.compiled?.chips?.octarine_capacitor || 0;
        for (let i = this.geoms.length - 1; i >= 0; i--) {
            const g = this.geoms[i];
            g.life -= dt;
            if (g.life <= 0) { this.geoms.splice(i, 1); continue; }
            const d2 = dist2(p.x, p.y, g.x, g.y);
            if (g.magnetized || d2 < mag2) {
                g.magnetized = true;
                const a = Math.atan2(p.y - g.y, p.x - g.x);
                g.vx = Math.cos(a) * 600;
                g.vy = Math.sin(a) * 600;
            } else {
                g.vx *= Math.pow(0.1, dt);
                g.vy *= Math.pow(0.1, dt);
            }
            g.x += g.vx * dt;
            g.y += g.vy * dt;
            if (d2 < 24 * 24) {
                this.geoms.splice(i, 1);
                this.geomsCollected += 1;
                this.multiplier = Math.min(10, Math.round((this.multiplier + 0.08) * 100) / 100);
                this.peakMult = Math.max(this.peakMult, this.multiplier);
                p.overdriveCharge += 1.0 * (1 + ovRank * 0.15 + octStacks * 0.25);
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
        const starMult = stars === 3 ? 1.45 : stars === 2 ? 1.20 : 1.0;
        const geomBonus = Math.min(14, Math.round(this.geomsCollected * 0.10 * (1 + (this.compiled?.totalScrapBonus || 0))));
        const beaconBonus = this.beaconRewarded ? 12 : 0;
        const speedBonus = this.speedClearBonus || 0;
        const bountyScrap = this.bounty ? this.bounty.rewardScrap : 0;
        const bountyCogs = this.bounty ? this.bounty.rewardCogs : 0;
        const baseScrap = Math.round(cfg.baseScrap * starMult);
        const totalScrap = baseScrap + geomBonus + beaconBonus + speedBonus + bountyScrap;
        const cogs = (this.plan.isBoss ? (this.boss?.cogs || 12) : stars) + bountyCogs;

        return {
            victory: this.victory,
            stars,
            kills: this.kills,
            quota: cfg.quota,
            hullLost: this.hullLostThisWave,
            baseScrap,
            geomBonus,
            beaconBonus,
            speedBonus,
            bountyScrap,
            totalScrap,
            cogs,
            peakMult: this.peakMult,
            partBreakBonus: !!(this.boss && this.boss.partBreakBonus),
            damageBySlot: this.damageBySlot.slice(),
            avgMoveSpeed: this.moveSpeedSamples ? Math.round(this.moveSpeedAccum / this.moveSpeedSamples) : 180,
        };
    }
}
