// High-Clarity 2D Canvas Renderer for Shoot Big Guns v4.0 (Archero-2 Vertical Core).
// Fits the 540x820 tactical single-screen dungeon cleanly on both desktop and portrait mobile.
// Crisp solid cover pillars, neon pits, top Exit Door, unmistakable enemy telegraphs,
// Stop-to-Shoot stance ring + LOS target lock, Orbs/Circle Web, Strikes, Meteors, Sprites,
// and live floating touch joystick overlay.

import { ROOM_W, ROOM_H, WALL_T, DOOR_X, DOOR_W, raycastSolidWall } from './rooms.js';

export class ArcheroRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.dpr = 1;
        this.viewW = 1280;
        this.viewH = 800;
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
        this.resize();
    }

    resize() {
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
        this.viewW = window.innerWidth;
        this.viewH = window.innerHeight;
        this.canvas.width = Math.floor(this.viewW * this.dpr);
        this.canvas.height = Math.floor(this.viewH * this.dpr);
        this.canvas.style.width = `${this.viewW}px`;
        this.canvas.style.height = `${this.viewH}px`;

        // Reserve clean vertical margin for compact top HUD + bottom skill bar
        const isNarrow = this.viewW <= 600;
        const topMargin = isNarrow ? 58 : 62;
        const bottomMargin = isNarrow ? 44 : 46;
        const sideMargin = isNarrow ? 4 : 18;

        const availW = Math.max(240, this.viewW - sideMargin * 2);
        const availH = Math.max(320, this.viewH - topMargin - bottomMargin);
        this.scale = Math.min(availW / ROOM_W, availH / ROOM_H);
        this.offsetX = Math.floor((this.viewW - ROOM_W * this.scale) * 0.5);
        this.offsetY = Math.floor(topMargin + (availH - ROOM_H * this.scale) * 0.5);
    }

    render(sim, touchVisual = null) {
        const ctx = this.ctx;
        ctx.save();
        ctx.scale(this.dpr, this.dpr);

        // 1. Outer Dark Cabinet Backdrop
        ctx.fillStyle = '#050812';
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        // Subtle ambient room-act glow behind the dungeon frame
        const act = sim.roomIndex <= 5 ? 1 : sim.roomIndex <= 10 ? 2 : 3;
        const actAccent = act === 1 ? '#38b2ff' : act === 2 ? '#c06bff' : '#ff6b4a';
        const bgGrad = ctx.createRadialGradient(
            this.viewW * 0.5, this.viewH * 0.5, 40,
            this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.65
        );
        bgGrad.addColorStop(0, act === 1 ? 'rgba(20, 44, 78, 0.34)' : act === 2 ? 'rgba(54, 24, 86, 0.34)' : 'rgba(74, 24, 34, 0.36)');
        bgGrad.addColorStop(1, 'rgba(5, 8, 18, 0)');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        // 2. Transform into 540x820 Room Space + Trauma Screen Shake
        const shakeAmt = sim.fx.trauma * sim.fx.trauma * 12;
        const sx = shakeAmt ? (Math.random() - 0.5) * 2 * shakeAmt : 0;
        const sy = shakeAmt ? (Math.random() - 0.5) * 2 * shakeAmt : 0;

        ctx.save();
        ctx.translate(this.offsetX + sx, this.offsetY + sy);
        ctx.scale(this.scale, this.scale);

        this._drawRoomFloor(ctx, sim, actAccent);
        this._drawOuterWallsAndDoor(ctx, sim, actAccent);
        this._drawObstacles(ctx, sim.obstacles, actAccent);
        this._drawSlowField(ctx, sim);
        this._drawMortarZones(ctx, sim.mortarZones);
        this._drawEnemyTelegraphs(ctx, sim);
        this._drawPickups(ctx, sim.pickups, sim.time);
        this._drawTargetLock(ctx, sim);
        this._drawTracers(ctx, sim.tracers);
        this._drawEnemyLasers(ctx, sim.enemyLasers);
        this._drawPlayer(ctx, sim);
        this._drawOrbsAndWeb(ctx, sim);
        this._drawSprites(ctx, sim.sprites);
        this._drawStrikes(ctx, sim.strikes);
        this._drawEnemies(ctx, sim.enemies, sim.time);
        if (sim.boss && sim.boss.hp > 0) this._drawBoss(ctx, sim.boss, sim.time);
        this._drawPlayerBullets(ctx, sim.bullets);
        this._drawEnemyBullets(ctx, sim.enemyBullets);
        this._drawMeteors(ctx, sim.meteors);
        sim.fx.draw(ctx);

        // Screen flash inside room
        if (sim.fx.flashAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = Math.min(0.45, sim.fx.flashAlpha);
            ctx.fillStyle = sim.fx.flashColor;
            ctx.fillRect(WALL_T, WALL_T, ROOM_W - WALL_T * 2, ROOM_H - WALL_T * 2);
            ctx.restore();
        }

        ctx.restore(); // end room space

        // 3. Floating One-Thumb Joystick Ring (screen space)
        if (touchVisual && touchVisual.active) {
            this._drawTouchJoystick(ctx, touchVisual);
        }

        ctx.restore();
    }

    _drawRoomFloor(ctx, sim, actAccent) {
        // Base dungeon floor
        ctx.fillStyle = '#0a1020';
        ctx.fillRect(0, 0, ROOM_W, ROOM_H);

        // Subtle tiled stone/tech floor pattern
        const tile = 44;
        ctx.save();
        ctx.strokeStyle = 'rgba(110, 165, 255, 0.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = WALL_T; x <= ROOM_W - WALL_T; x += tile) {
            ctx.moveTo(x, WALL_T);
            ctx.lineTo(x, ROOM_H - WALL_T);
        }
        for (let y = WALL_T; y <= ROOM_H - WALL_T; y += tile) {
            ctx.moveTo(WALL_T, y);
            ctx.lineTo(ROOM_W - WALL_T, y);
        }
        ctx.stroke();

        // Subtle center medallion
        ctx.strokeStyle = sim.isBossRoom ? 'rgba(255, 74, 104, 0.14)' : 'rgba(87, 242, 255, 0.07)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ROOM_W * 0.5, ROOM_H * 0.5, 92, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle room number watermark on floor
        ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.font = '900 96px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sim.isBossRoom ? 'BOSS' : `${sim.roomIndex}`, ROOM_W * 0.5, ROOM_H * 0.5);

        // Floor shadow under top wall
        const topGrad = ctx.createLinearGradient(0, WALL_T, 0, WALL_T + 26);
        topGrad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
        topGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(WALL_T, WALL_T, ROOM_W - WALL_T * 2, 26);
        ctx.restore();
    }

    _drawOuterWallsAndDoor(ctx, sim, actAccent) {
        ctx.save();
        // Metallic outer border walls
        ctx.fillStyle = '#151e34';
        // Left, Right, Bottom
        ctx.fillRect(0, 0, WALL_T, ROOM_H);
        ctx.fillRect(ROOM_W - WALL_T, 0, WALL_T, ROOM_H);
        ctx.fillRect(0, ROOM_H - WALL_T, ROOM_W, WALL_T);
        // Top left & top right flanking the Exit Door
        ctx.fillRect(0, 0, DOOR_X, WALL_T);
        ctx.fillRect(DOOR_X + DOOR_W, 0, ROOM_W - (DOOR_X + DOOR_W), WALL_T);

        // Crisp inner neon border outline
        ctx.strokeStyle = sim.isBossRoom ? '#ff4a68' : actAccent;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(DOOR_X, WALL_T);
        ctx.lineTo(WALL_T, WALL_T);
        ctx.lineTo(WALL_T, ROOM_H - WALL_T);
        ctx.lineTo(ROOM_W - WALL_T, ROOM_H - WALL_T);
        ctx.lineTo(ROOM_W - WALL_T, WALL_T);
        ctx.lineTo(DOOR_X + DOOR_W, WALL_T);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Top Exit Door
        if (sim.doorOpen) {
            const pulse = 0.65 + 0.35 * Math.sin(sim.doorPulse * 1.4);
            const g = ctx.createLinearGradient(0, 0, 0, WALL_T + 46);
            g.addColorStop(0, `rgba(82, 255, 184, ${0.72 * pulse})`);
            g.addColorStop(0.5, `rgba(82, 255, 184, ${0.22 * pulse})`);
            g.addColorStop(1, 'rgba(82, 255, 184, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(DOOR_X, 0, DOOR_W, WALL_T + 46);

            // Bright portal threshold
            ctx.fillStyle = '#52ffb8';
            ctx.fillRect(DOOR_X + 4, 2, DOOR_W - 8, 6);

            // Animated upward chevrons inviting player to walk through
            const cx = DOOR_X + DOOR_W * 0.5;
            ctx.strokeStyle = '#52ffb8';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (let k = 0; k < 2; k++) {
                const off = ((sim.time * 42 + k * 16) % 32);
                const cy = WALL_T + 38 - off;
                ctx.globalAlpha = Math.max(0.15, 1 - off / 32);
                ctx.beginPath();
                ctx.moveTo(cx - 14, cy + 7);
                ctx.lineTo(cx, cy - 5);
                ctx.lineTo(cx + 14, cy + 7);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#d8ffef';
            ctx.font = '800 11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('NEXT ROOM', cx, WALL_T + 56);
        } else {
            // Locked red laser door bars
            ctx.fillStyle = '#1b1122';
            ctx.fillRect(DOOR_X, 0, DOOR_W, WALL_T);
            ctx.strokeStyle = '#ff4a68';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(DOOR_X, WALL_T - 2);
            ctx.lineTo(DOOR_X + DOOR_W, WALL_T - 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255, 74, 104, 0.45)';
            ctx.lineWidth = 2;
            for (let x = DOOR_X + 16; x < DOOR_X + DOOR_W; x += 18) {
                ctx.beginPath();
                ctx.moveTo(x, 3);
                ctx.lineTo(x, WALL_T - 4);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    _drawObstacles(ctx, obstacles, actAccent) {
        ctx.save();
        for (const ob of obstacles) {
            if (ob.kind === 'wall') {
                // Ground shadow
                ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
                ctx.fillRect(ob.x + 4, ob.y + 7, ob.w, ob.h);

                // Extruded front face (tactile 3D block feel)
                ctx.fillStyle = '#111a2e';
                ctx.fillRect(ob.x, ob.y, ob.w, ob.h);

                // Top cap raised slightly
                const capGrad = ctx.createLinearGradient(ob.x, ob.y, ob.x, ob.y + ob.h);
                capGrad.addColorStop(0, '#243556');
                capGrad.addColorStop(1, '#18243d');
                ctx.fillStyle = capGrad;
                ctx.fillRect(ob.x + 2, ob.y + 2, ob.w - 4, ob.h - 9);

                // Crisp glowing cover border
                ctx.strokeStyle = actAccent;
                ctx.globalAlpha = 0.72;
                ctx.lineWidth = 2;
                ctx.strokeRect(ob.x + 1, ob.y + 1, ob.w - 2, ob.h - 2);

                // Inner tactical bevel highlight
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
                ctx.lineWidth = 1;
                ctx.strokeRect(ob.x + 5, ob.y + 5, ob.w - 10, ob.h - 14);
                ctx.globalAlpha = 1;
            } else {
                // Neon Pit / Moat — unmistakably shoot-over chasm!
                ctx.fillStyle = '#03060d';
                ctx.fillRect(ob.x, ob.y, ob.w, ob.h);

                // Recessed diagonal energy stripes (visual cue: bullets fly over!)
                ctx.save();
                ctx.beginPath();
                ctx.rect(ob.x, ob.y, ob.w, ob.h);
                ctx.clip();
                ctx.strokeStyle = 'rgba(87, 242, 255, 0.16)';
                ctx.lineWidth = 1.5;
                for (let d = -ob.h; d < ob.w + ob.h; d += 14) {
                    ctx.beginPath();
                    ctx.moveTo(ob.x + d, ob.y);
                    ctx.lineTo(ob.x + d - ob.h, ob.y + ob.h);
                    ctx.stroke();
                }
                ctx.restore();

                // Dashed recessed cyan-violet rim
                ctx.strokeStyle = 'rgba(105, 195, 255, 0.55)';
                ctx.lineWidth = 2;
                ctx.setLineDash([6, 4]);
                ctx.strokeRect(ob.x + 1, ob.y + 1, ob.w - 2, ob.h - 2);
                ctx.setLineDash([]);
            }
        }
        ctx.restore();
    }

    _drawSlowField(ctx, sim) {
        if (!sim.stats.slowField) return;
        const p = sim.player;
        ctx.save();
        const g = ctx.createRadialGradient(p.x, p.y, 18, p.x, p.y, 175);
        g.addColorStop(0, 'rgba(125, 245, 255, 0.02)');
        g.addColorStop(0.85, 'rgba(125, 245, 255, 0.08)');
        g.addColorStop(1, 'rgba(125, 245, 255, 0.22)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 175, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 245, 255, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 175, sim.time * 0.5, sim.time * 0.5 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    _drawMortarZones(ctx, zones) {
        if (!zones.length) return;
        ctx.save();
        for (const mz of zones) {
            const prog = Math.max(0, Math.min(1, 1 - mz.timer / mz.maxTimer));
            // Outer warning perimeter
            ctx.fillStyle = 'rgba(255, 58, 92, 0.14)';
            ctx.beginPath();
            ctx.arc(mz.x, mz.y, mz.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 74, 104, 0.85)';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Inner filling countdown disc (hits edge -> BOOM!)
            ctx.fillStyle = `rgba(255, 74, 104, ${0.18 + prog * 0.35})`;
            ctx.beginPath();
            ctx.arc(mz.x, mz.y, Math.max(2, mz.r * prog), 0, Math.PI * 2);
            ctx.fill();

            // Center crosshair dot
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(mz.x, mz.y, 3, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    _drawEnemyTelegraphs(ctx, sim) {
        ctx.save();
        const blink = 0.55 + 0.45 * Math.sin(sim.time * 28);

        for (const e of sim.enemies) {
            if (e.state !== 'telegraph' || e.warpTimer > 0 || e.freezeTimer > 0) continue;
            if (e.type === 'charger') {
                // Crisp red dash arrow clipped cleanly against solid cover pillars
                const end = raycastSolidWall(e.x, e.y, e.aimAngle, 185, sim.obstacles);
                ctx.strokeStyle = `rgba(255, 74, 104, ${0.35 + blink * 0.5})`;
                ctx.lineWidth = 14;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(e.x, e.y);
                ctx.lineTo(end.x, end.y);
                ctx.stroke();
                ctx.strokeStyle = '#ff9cb0';
                ctx.lineWidth = 2;
                ctx.setLineDash([8, 6]);
                ctx.beginPath();
                ctx.moveTo(e.x, e.y);
                ctx.lineTo(end.x, end.y);
                ctx.stroke();
                ctx.setLineDash([]);
            } else if (e.type === 'sentinel' && e.laserEnd) {
                // Red laser sightline clipped cleanly by cover walls!
                ctx.strokeStyle = `rgba(255, 58, 92, ${0.4 + blink * 0.6})`;
                ctx.lineWidth = 2.5;
                ctx.setLineDash([8, 5]);
                ctx.beginPath();
                ctx.moveTo(e.x, e.y);
                ctx.lineTo(e.laserEnd.x, e.laserEnd.y);
                ctx.stroke();
                ctx.setLineDash([]);
                // Impact dot on wall
                ctx.fillStyle = '#ff4a68';
                ctx.beginPath();
                ctx.arc(e.laserEnd.x, e.laserEnd.y, 4, 0, Math.PI * 2);
                ctx.fill();
            } else {
                // Charging pulse ring for Spitter / Bouncer / Mortar
                ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + blink * 0.5})`;
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(e.x, e.y, e.radius + 7, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Boss telegraphs!
        const b = sim.boss;
        if (b && b.hp > 0 && b.state === 'telegraph' && b.freezeTimer <= 0) {
            if (b.id === 'crimson_warden' && b.patternIdx === 0) {
                const end = raycastSolidWall(b.x, b.y, b.aimAngle, 260, sim.obstacles);
                ctx.strokeStyle = `rgba(255, 74, 104, ${0.35 + blink * 0.45})`;
                ctx.lineWidth = 34;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(b.x, b.y);
                ctx.lineTo(end.x, end.y);
                ctx.stroke();
            } else if (b.id === 'prism_architect' && b.patternIdx === 0) {
                ctx.strokeStyle = `rgba(255, 74, 104, ${0.45 + blink * 0.55})`;
                ctx.lineWidth = 3;
                ctx.setLineDash([10, 6]);
                for (let k = 0; k < 4; k++) {
                    const a = b.laserAngle + (k / 4) * Math.PI * 2;
                    const end = raycastSolidWall(b.x, b.y, a, 900, sim.obstacles);
                    ctx.beginPath();
                    ctx.moveTo(b.x, b.y);
                    ctx.lineTo(end.x, end.y);
                    ctx.stroke();
                }
                ctx.setLineDash([]);
            } else if (b.id === 'omnigon_emperor' && b.patternIdx === 1) {
                ctx.strokeStyle = `rgba(255, 74, 104, ${0.45 + blink * 0.55})`;
                ctx.lineWidth = 3;
                ctx.setLineDash([10, 6]);
                for (const off of [-0.35, 0, 0.35]) {
                    const end = raycastSolidWall(b.x, b.y, b.aimAngle + off, 900, sim.obstacles);
                    ctx.beginPath();
                    ctx.moveTo(b.x, b.y);
                    ctx.lineTo(end.x, end.y);
                    ctx.stroke();
                }
                ctx.setLineDash([]);
            } else {
                // Radial charge ring for spread/curtain attacks
                ctx.strokeStyle = `rgba(255, 224, 102, ${0.4 + blink * 0.55})`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.radius + 14, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    _drawTargetLock(ctx, sim) {
        const t = sim.lockedTarget;
        if (!t || t.hp <= 0 || sim.roomCleared) return;
        const p = sim.player;
        const firingReady = !p.moving || sim.stats.weaponDetach;

        ctx.save();
        // Faint sightline when planted & locked
        if (firingReady) {
            ctx.strokeStyle = 'rgba(255, 209, 71, 0.18)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 6]);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(t.x, t.y);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Crisp rotating target reticle under locked enemy
        const r = t.radius + 8 + Math.sin(sim.time * 8) * 1.5;
        ctx.translate(t.x, t.y);
        ctx.rotate(sim.time * 2.2);
        ctx.strokeStyle = firingReady ? '#ffd147' : 'rgba(130, 210, 255, 0.55)';
        ctx.lineWidth = 2;
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(0, 0, r, a - 0.25, a + 0.25);
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawPlayer(ctx, sim) {
        const p = sim.player;
        const s = sim.stats;
        const wColor = s.weapon.color;
        const planted = !p.moving;

        ctx.save();
        if (p.invuln > 0 && Math.floor(p.invuln * 18) % 2 === 0) {
            ctx.globalAlpha = 0.45;
        }

        // Stop-to-Shoot planted stance ring (immediately teaches the rhythm visually!)
        if (planted && !sim.roomCleared) {
            const ringR = p.radius + 9;
            ctx.strokeStyle = p.standRamp > 0.15 ? '#ffd147' : wColor;
            ctx.globalAlpha = 0.38 + p.standRamp * 0.45;
            ctx.lineWidth = 2 + p.standRamp * 2;
            ctx.beginPath();
            ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
        } else if (p.moving) {
            // Crisp dodge thruster trail
            ctx.fillStyle = 'rgba(87, 242, 255, 0.22)';
            ctx.beginPath();
            ctx.arc(p.x - Math.cos(p.angle) * 10, p.y - Math.sin(p.angle) * 10, 8, 0, Math.PI * 2);
            ctx.fill();
        }

        // Sacred Shield golden energy halo
        if (p.shield > 0) {
            ctx.strokeStyle = '#ffd147';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius + 6, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Hero hull + recoil kick
        ctx.translate(p.x - Math.cos(p.angle) * p.recoilKick * 3.5, p.y - Math.sin(p.angle) * p.recoilKick * 3.5);
        ctx.rotate(p.angle);

        // Sleek twin-wing hero silhouette
        ctx.fillStyle = '#0d182e';
        ctx.strokeStyle = wColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-10, -12);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-10, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Weapon-specific glowing barrel prongs
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        if (s.pattern === 'beam') {
            ctx.beginPath();
            ctx.moveTo(6, -4); ctx.lineTo(19, -2);
            ctx.moveTo(6, 4); ctx.lineTo(19, 2);
            ctx.stroke();
        } else if (s.pattern === 'cannon') {
            ctx.fillStyle = '#ff9d3b';
            ctx.fillRect(6, -5, 13, 10);
        } else {
            ctx.beginPath();
            ctx.moveTo(4, -8); ctx.lineTo(17, -6);
            ctx.moveTo(4, 8); ctx.lineTo(17, 6);
            ctx.stroke();
        }

        // Bright exact hurtbox core dot (bullet-hell fairness!)
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, p.hurtbox * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Mini HP bar right underneath hero for zero eye-travel during dodging!
        const bw = 34, bh = 4;
        const bx = p.x - bw * 0.5, by = p.y + p.radius + 11;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        const ratio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
        ctx.fillStyle = ratio > 0.45 ? '#52ffb8' : ratio > 0.22 ? '#ffd147' : '#ff4a68';
        ctx.fillRect(bx, by, bw * ratio, bh);
    }

    _drawOrbsAndWeb(ctx, sim) {
        if (!sim.orbs.length) return;
        ctx.save();
        // Circle Web laser cage connecting all circling orbs!
        if (sim.stats.circleWeb && sim.orbs.length >= 2) {
            ctx.strokeStyle = 'rgba(255, 209, 71, 0.85)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (let i = 0; i < sim.orbs.length; i++) {
                const o = sim.orbs[i];
                if (i === 0) ctx.moveTo(o.x, o.y); else ctx.lineTo(o.x, o.y);
            }
            ctx.closePath();
            ctx.stroke();
        }
        for (const o of sim.orbs) {
            ctx.fillStyle = o.color;
            ctx.beginPath();
            ctx.arc(o.x, o.y, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(o.x, o.y, 3, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    _drawSprites(ctx, sprites) {
        if (!sprites.length) return;
        ctx.save();
        for (const sp of sprites) {
            ctx.save();
            ctx.translate(sp.x, sp.y);
            ctx.rotate(sp.angle);
            const r = sp.isKing ? 10 : 7;
            ctx.fillStyle = sp.color;
            ctx.beginPath();
            ctx.moveTo(r + 3, 0);
            ctx.lineTo(0, -r * 0.75);
            ctx.lineTo(-r, 0);
            ctx.lineTo(0, r * 0.75);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(1, 0, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }

    _drawStrikes(ctx, strikes) {
        if (!strikes.length) return;
        ctx.save();
        for (const st of strikes) {
            ctx.save();
            ctx.translate(st.x, st.y);
            ctx.rotate(st.angle);
            ctx.fillStyle = st.color;
            ctx.beginPath();
            ctx.moveTo(14, 0);
            ctx.lineTo(-6, -4.5);
            ctx.lineTo(-3, 0);
            ctx.lineTo(-6, 4.5);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-2, 0);
            ctx.lineTo(12, 0);
            ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    _drawMeteors(ctx, meteors) {
        if (!meteors.length) return;
        ctx.save();
        for (const m of meteors) {
            const prog = Math.max(0, Math.min(1, 1 - m.timer / m.maxTimer));
            // Target ring on ground
            ctx.strokeStyle = m.color;
            ctx.globalAlpha = 0.35 + prog * 0.55;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r * (0.4 + 0.6 * prog), 0, Math.PI * 2);
            ctx.stroke();
            // Falling meteor fireball
            const drop = (1 - prog) * 260;
            const mx = m.x + drop * 0.45;
            const my = m.y - drop;
            ctx.globalAlpha = 1;
            ctx.strokeStyle = m.color;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + 22, my - 46);
            ctx.stroke();
            ctx.fillStyle = '#fff3b0';
            ctx.beginPath();
            ctx.arc(mx, my, 9, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    _drawEnemies(ctx, enemies, time) {
        ctx.save();
        for (const e of enemies) {
            if (e.warpTimer > 0) {
                const t = 1 - e.warpTimer / 0.42;
                ctx.strokeStyle = e.color;
                ctx.globalAlpha = t;
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(e.x, e.y, e.radius * (2.1 - t * 1.1), 0, Math.PI * 2);
                ctx.stroke();
                ctx.globalAlpha = 1;
                continue;
            }

            ctx.save();
            ctx.translate(e.x, e.y);
            ctx.rotate(e.angle);

            const fill = e.hitFlash > 0.25 ? '#ffffff' : e.freezeTimer > 0 ? '#7df5ff' : '#141a2b';
            const stroke = e.hitFlash > 0.25 ? '#ffffff' : e.freezeTimer > 0 ? '#d8fbff' : e.color;

            ctx.fillStyle = fill;
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 2.6;

            const r = e.radius;
            ctx.beginPath();
            if (e.shape === 'triangle') {
                ctx.moveTo(r + 3, 0);
                ctx.lineTo(-r, -r * 0.85);
                ctx.lineTo(-r * 0.55, 0);
                ctx.lineTo(-r, r * 0.85);
            } else if (e.shape === 'diamond') {
                ctx.moveTo(r + 2, 0);
                ctx.lineTo(0, -r * 0.9);
                ctx.lineTo(-r - 2, 0);
                ctx.lineTo(0, r * 0.9);
            } else if (e.shape === 'cross') {
                const w = r * 0.42;
                ctx.moveTo(r, -w); ctx.lineTo(r, w); ctx.lineTo(w, w); ctx.lineTo(w, r);
                ctx.lineTo(-w, r); ctx.lineTo(-w, w); ctx.lineTo(-r, w); ctx.lineTo(-r, -w);
                ctx.lineTo(-w, -w); ctx.lineTo(-w, -r); ctx.lineTo(w, -r); ctx.lineTo(w, -w);
            } else {
                const sides = e.shape === 'octagon' ? 8 : 6;
                for (let k = 0; k < sides; k++) {
                    const a = (k / sides) * Math.PI * 2;
                    const px = Math.cos(a) * r, py = Math.sin(a) * r;
                    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Glowing eye / core
            ctx.fillStyle = e.freezeTimer > 0 ? '#ffffff' : e.color;
            ctx.beginPath();
            ctx.arc(r * 0.24, 0, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Burn ring indicator
            if (e.burnTimer > 0) {
                ctx.strokeStyle = `rgba(255, 138, 59, ${0.5 + 0.4 * Math.sin(time * 20)})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(e.x, e.y, e.radius + 4, 0, Math.PI * 2);
                ctx.stroke();
            }

            // Crisp miniature HP bar when damaged
            if (e.hp < e.maxHp) {
                const bw = 28, bh = 3.5;
                const bx = e.x - bw * 0.5, by = e.y - e.radius - 10;
                ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
                ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
                ctx.fillStyle = e.color;
                ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);
            }
        }
        ctx.restore();
    }

    _drawBoss(ctx, b, time) {
        ctx.save();
        ctx.translate(b.x, b.y);

        // Phase 2 crimson aura
        if (b.phase === 2) {
            ctx.strokeStyle = `rgba(255, 74, 104, ${0.45 + 0.35 * Math.sin(time * 12)})`;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, b.radius + 10, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Rotating outer armored chassis
        ctx.save();
        ctx.rotate(time * (b.phase === 2 ? 1.8 : 0.9));
        ctx.fillStyle = b.hitFlash > 0.25 ? '#ffffff' : b.freezeTimer > 0 ? '#7df5ff' : '#181428';
        ctx.strokeStyle = b.hitFlash > 0.25 ? '#ffffff' : b.color;
        ctx.lineWidth = 3.5;
        const sides = b.id === 'crimson_warden' ? 6 : b.id === 'prism_architect' ? 4 : 8;
        ctx.beginPath();
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const r = b.radius;
            const px = Math.cos(a) * r, py = Math.sin(a) * r;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Inner turret core facing player
        ctx.rotate(b.angle);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.radius * 0.22, 0, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    _drawPlayerBullets(ctx, bullets) {
        if (!bullets.length) return;
        ctx.save();
        for (const b of bullets) {
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(b.angle);

            if (b.pattern === 'beam') {
                // Sleek Oracle Energy Lance
                ctx.fillStyle = b.color;
                ctx.fillRect(-13, -b.size * 0.45, 22, b.size * 0.9);
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(-7, -b.size * 0.22, 15, b.size * 0.44);
            } else if (b.pattern === 'cannon') {
                // Fiery Dragon Crossbow Shell
                ctx.fillStyle = b.color;
                ctx.beginPath();
                ctx.arc(0, 0, b.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fff5cc';
                ctx.beginPath();
                ctx.arc(1.5, 0, b.size * 0.5, 0, Math.PI * 2);
                ctx.fill();
            } else {
                // Sharp Griffin Twin Claw bolt
                ctx.fillStyle = b.color;
                ctx.beginPath();
                ctx.moveTo(b.size * 1.8, 0);
                ctx.lineTo(-b.size, -b.size * 0.85);
                ctx.lineTo(-b.size * 0.4, 0);
                ctx.lineTo(-b.size, b.size * 0.85);
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }
        ctx.restore();
    }

    _drawEnemyBullets(ctx, enemyBullets) {
        if (!enemyBullets.length) return;
        ctx.save();
        for (const eb of enemyBullets) {
            // Outer neon halo for high visibility
            ctx.fillStyle = eb.color;
            ctx.beginPath();
            ctx.arc(eb.x, eb.y, eb.r + 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Bright white center
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(eb.x, eb.y, Math.max(2.2, eb.r * 0.52), 0, Math.PI * 2);
            ctx.fill();
            // Golden bounce ring indicator
            if (eb.bounces > 0) {
                ctx.strokeStyle = '#ffd147';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(eb.x, eb.y, eb.r + 3.5, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    _drawEnemyLasers(ctx, lasers) {
        if (!lasers.length) return;
        ctx.save();
        ctx.lineCap = 'round';
        for (const lz of lasers) {
            const a = Math.max(0, lz.life / lz.maxLife);
            ctx.globalAlpha = a;
            ctx.strokeStyle = '#ff3b5c';
            ctx.lineWidth = 14 * a + 4;
            ctx.beginPath();
            ctx.moveTo(lz.x1, lz.y1);
            ctx.lineTo(lz.x2, lz.y2);
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 5 * a + 1.5;
            ctx.beginPath();
            ctx.moveTo(lz.x1, lz.y1);
            ctx.lineTo(lz.x2, lz.y2);
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawTracers(ctx, tracers) {
        if (!tracers.length) return;
        ctx.save();
        ctx.lineCap = 'round';
        for (const tr of tracers) {
            const a = Math.max(0, tr.life / tr.maxLife);
            ctx.globalAlpha = a;
            ctx.strokeStyle = tr.color;
            ctx.lineWidth = tr.width;
            ctx.beginPath();
            ctx.moveTo(tr.x1, tr.y1);
            ctx.lineTo(tr.x2, tr.y2);
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawPickups(ctx, pickups, time) {
        if (!pickups.length) return;
        ctx.save();
        for (const pk of pickups) {
            if (pk.kind === 'heart') {
                const s = 1 + 0.14 * Math.sin(time * 8);
                ctx.save();
                ctx.translate(pk.x, pk.y);
                ctx.scale(s, s);
                ctx.fillStyle = '#ff527a';
                ctx.beginPath();
                ctx.arc(-3.5, -2, 4, 0, Math.PI * 2);
                ctx.arc(3.5, -2, 4, 0, Math.PI * 2);
                ctx.moveTo(-7.2, -0.5);
                ctx.lineTo(0, 7.5);
                ctx.lineTo(7.2, -0.5);
                ctx.fill();
                ctx.restore();
            } else {
                // Sparkling XP diamond shard
                ctx.save();
                ctx.translate(pk.x, pk.y);
                ctx.rotate(Math.PI * 0.25);
                ctx.fillStyle = '#57f2ff';
                ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(-1.6, -1.6, 3.2, 3.2);
                ctx.restore();
            }
        }
        ctx.restore();
    }

    _drawTouchJoystick(ctx, tv) {
        ctx.save();
        ctx.strokeStyle = 'rgba(87, 242, 255, 0.35)';
        ctx.fillStyle = 'rgba(10, 18, 36, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tv.ox, tv.oy, tv.maxR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(87, 242, 255, 0.78)';
        ctx.beginPath();
        ctx.arc(tv.kx, tv.ky, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
