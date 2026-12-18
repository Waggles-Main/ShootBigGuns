// Crisp 60fps Canvas 2D Geometry-Wars Vector Neon Renderer.
// Renders reactive spring grid, arena walls, shootable Prisms, Override Beacons,
// 12 geometric enemy silhouettes, 3 multi-phase Act Bosses, procedural mutating
// Big Gun ship attachments matching Slots 1-6, and off-screen threat chevrons.

import { getItemDef } from './catalog.js';

export class ArenaRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.camX = 0;
        this.camY = 0;
        this.scale = 1;
    }

    resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rect = this.canvas.getBoundingClientRect();
        const w = Math.max(1, Math.floor(rect.width * dpr));
        const h = Math.max(1, Math.floor(rect.height * dpr));
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        this.dpr = dpr;
        this.viewW = rect.width;
        this.viewH = rect.height;
    }

    screenToWorld(clientX, clientY, sim) {
        const rect = this.canvas.getBoundingClientRect();
        const sx = clientX - rect.left;
        const sy = clientY - rect.top;
        return {
            x: (sx - this.viewW * 0.5) / this.scale + this.camX,
            y: (sy - this.viewH * 0.5) / this.scale + this.camY,
        };
    }

    render(sim) {
        this.resize();
        const ctx = this.ctx;
        const w = this.viewW;
        const h = this.viewH;
        const fever = sim.player.feverTimer > 0;

        ctx.save();
        ctx.scale(this.dpr, this.dpr);

        // Obsidian deep space background
        ctx.fillStyle = fever ? '#12100a' : '#060a10';
        ctx.fillRect(0, 0, w, h);

        // Compute responsive camera framing (fits cleanly in testRange or tracks player smoothly in combat)
        if (sim.testRange) {
            this.scale = Math.min(w / sim.w, h / sim.h) * 0.96;
            this.camX = sim.w * 0.5;
            this.camY = sim.h * 0.5;
        } else {
            const fitScale = Math.min(w / sim.w, h / sim.h);
            // Mobile portrait zooms in gently so ship & enemies feel tactile and crisp!
            const minReadable = Math.min(w, h) < 520 ? Math.max(fitScale * 1.38, 0.52) : Math.max(fitScale * 0.96, 0.72);
            this.scale = minReadable;
            const targetX = sim.player.x + Math.cos(sim.player.angle) * 42;
            const targetY = sim.player.y + Math.sin(sim.player.angle) * 42;
            const halfW = (w * 0.5) / this.scale;
            const halfH = (h * 0.5) / this.scale;
            const clampedX = halfW * 2 >= sim.w ? sim.w * 0.5 : Math.max(halfW - 24, Math.min(sim.w - halfW + 24, targetX));
            const clampedY = halfH * 2 >= sim.h ? sim.h * 0.5 : Math.max(halfH - 24, Math.min(sim.h - halfH + 24, targetY));
            this.camX += (clampedX - this.camX) * 0.16;
            this.camY += (clampedY - this.camY) * 0.16;
        }

        // Trauma-squared screen shake
        const shake = sim.fx.trauma * sim.fx.trauma * 15 * sim.shakeScale;
        const sx = (Math.random() - 0.5) * 2 * shake;
        const sy = (Math.random() - 0.5) * 2 * shake;

        ctx.translate(w * 0.5 + sx, h * 0.5 + sy);
        ctx.scale(this.scale, this.scale);
        ctx.translate(-this.camX, -this.camY);

        // 1. Reactive Spring-Mesh Grid
        sim.grid.draw(ctx, fever);

        // 2. Arena Neon Walls (flash on ricochet!)
        this._drawWalls(ctx, sim, fever);

        // 3. Override Beacon & Shootable Prisms
        this._drawBeacon(ctx, sim);
        this._drawPrisms(ctx, sim);

        // 4. Conduit Laser Tethers & Singularity Vortices
        this._drawTethersAndVortices(ctx, sim);

        // 5. Geoms
        this._drawGeoms(ctx, sim);

        // 6. Enemies & Boss
        for (const e of sim.enemies) this._drawEnemy(ctx, e, sim.time);
        if (sim.boss && sim.boss.hp > 0) this._drawBoss(ctx, sim.boss, sim.time);

        // 7. Player Gunship with Procedural Mutating Big Gun Assembly
        this._drawPlayer(ctx, sim);

        // 8. Projectiles (Player vs. Enemy strict contrast)
        this._drawBullets(ctx, sim);
        this._drawEnemyBullets(ctx, sim);

        // 9. Particles, Shockwaves, Lightning & Floating Damage Numbers
        sim.fx.draw(ctx);

        ctx.restore();

        // 10. Screen-space overlays: Off-Screen Threat Chevrons & Impact Flash
        ctx.save();
        ctx.scale(this.dpr, this.dpr);
        if (!sim.testRange) this._drawOffscreenChevrons(ctx, sim, w, h);
        if (sim.fx.flashAlpha > 0.01) {
            ctx.globalAlpha = sim.fx.flashAlpha;
            ctx.fillStyle = sim.fx.flashColor;
            ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
    }

    _drawWalls(ctx, sim, fever) {
        const wf = sim.fx.wallFlash;
        ctx.save();
        ctx.lineWidth = 3;
        ctx.strokeStyle = fever ? '#ffd147' : 'rgba(87, 242, 255, 0.55)';
        ctx.strokeRect(2, 2, sim.w - 4, sim.h - 4);
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#ffffff';
        if (wf.top > 0.02) { ctx.globalAlpha = wf.top; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(sim.w, 2); ctx.stroke(); }
        if (wf.bottom > 0.02) { ctx.globalAlpha = wf.bottom; ctx.beginPath(); ctx.moveTo(0, sim.h - 2); ctx.lineTo(sim.w, sim.h - 2); ctx.stroke(); }
        if (wf.left > 0.02) { ctx.globalAlpha = wf.left; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, sim.h); ctx.stroke(); }
        if (wf.right > 0.02) { ctx.globalAlpha = wf.right; ctx.beginPath(); ctx.moveTo(sim.w - 2, 0); ctx.lineTo(sim.w - 2, sim.h); ctx.stroke(); }
        ctx.restore();
    }

    _drawBeacon(ctx, sim) {
        const b = sim.beacon;
        if (!b) return;
        ctx.save();
        const pct = Math.min(1, b.progress / b.required);
        ctx.fillStyle = 'rgba(255, 209, 71, 0.08)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 209, 71, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (pct > 0) {
            ctx.strokeStyle = '#ffd147';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffd147';
        ctx.font = '800 12px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CAPTURE', b.x, b.y + 4);
        ctx.restore();
    }

    _drawPrisms(ctx, sim) {
        for (const pr of sim.prisms) {
            ctx.save();
            ctx.translate(pr.x, pr.y);
            ctx.rotate(sim.time * 0.9);
            const r = pr.r * (1 + pr.pulse * 0.35);
            ctx.fillStyle = pr.cd > 0 ? 'rgba(82, 255, 184, 0.08)' : 'rgba(82, 255, 184, 0.22)';
            ctx.strokeStyle = pr.color;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            for (let i = 0; i < 3; i++) {
                const a = (i / 3) * Math.PI * 2;
                if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawTethersAndVortices(ctx, sim) {
        ctx.save();
        if (sim.tethers && sim.tethers.length) {
            ctx.strokeStyle = '#ffe84d';
            ctx.lineWidth = 3.5;
            ctx.shadowColor = '#ffe84d';
            ctx.shadowBlur = 10;
            for (const t of sim.tethers) {
                ctx.beginPath();
                ctx.moveTo(t.x1, t.y1);
                ctx.lineTo(t.x2, t.y2);
                ctx.stroke();
            }
        }
        for (const v of sim.vortices) {
            const pct = Math.max(0.1, v.life / v.maxLife);
            ctx.strokeStyle = v.color;
            ctx.lineWidth = 2.5;
            ctx.globalAlpha = 0.55;
            ctx.beginPath();
            ctx.arc(v.x, v.y, v.r * pct, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(217, 107, 255, 0.14)';
            ctx.fill();
        }
        ctx.restore();
    }

    _drawGeoms(ctx, sim) {
        ctx.save();
        ctx.strokeStyle = '#52ffb8';
        ctx.fillStyle = '#c8ffe6';
        ctx.lineWidth = 1.5;
        for (const g of sim.geoms) {
            ctx.globalAlpha = Math.min(1, g.life / 1.5);
            ctx.beginPath();
            ctx.moveTo(g.x, g.y - 5);
            ctx.lineTo(g.x + 4, g.y);
            ctx.lineTo(g.x, g.y + 5);
            ctx.lineTo(g.x - 4, g.y);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawPlayer(ctx, sim) {
        const p = sim.player;
        const fever = p.feverTimer > 0;
        const slots = sim.slots || [];

        // Dash afterimages
        for (const img of p.afterimages) {
            ctx.save();
            ctx.translate(img.x, img.y);
            ctx.rotate(img.angle);
            ctx.globalAlpha = (img.life / 0.22) * 0.4;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(16, 0); ctx.lineTo(-12, -11); ctx.lineTo(-7, 0); ctx.lineTo(-12, 11); ctx.closePath();
            ctx.stroke();
            ctx.restore();
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.invuln > 0 && Math.floor(p.invuln * 22) % 2 === 0) ctx.globalAlpha = 0.45;

        // Kinetic Shield halo
        if (p.shield > 0) {
            ctx.strokeStyle = fever ? '#ffd147' : 'rgba(87, 242, 255, 0.55)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.rotate(p.angle);

        // --- PROCEDURAL MUTATING BIG GUN ATTACHMENTS (Slots 1-6!) ---
        const filledCount = slots.filter(Boolean).length;
        const caliberTier = sim.compiled?.caliber.tier || 1;
        for (let i = 0; i < slots.length; i++) {
            const s = slots[i];
            if (!s) continue;
            const def = getItemDef(s.id);
            if (!def) continue;
            ctx.strokeStyle = def.color;
            ctx.lineWidth = 2;
            if (def.kind === 'weapon') {
                const side = i % 2 === 0 ? -1 : 1;
                const yOff = (Math.floor(i / 2) + 1) * 5 * side;
                const len = 16 + caliberTier * 2.5 + (s.tier || 1) * 3;
                ctx.beginPath();
                ctx.moveTo(2, yOff);
                ctx.lineTo(len, yOff * 0.72);
                ctx.stroke();
            } else {
                // Modifier wings / prism rings / coils
                const wing = 11 + i * 1.8;
                ctx.beginPath();
                ctx.moveTo(-4, -wing);
                ctx.lineTo(5, -wing * 0.6);
                ctx.moveTo(-4, wing);
                ctx.lineTo(5, wing * 0.6);
                ctx.stroke();
            }
        }

        // Main vector ship hull
        ctx.fillStyle = '#0c1622';
        ctx.strokeStyle = fever ? '#ffd147' : p.color;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = fever ? '#ffd147' : p.color;
        ctx.shadowBlur = fever ? 16 : 9;
        ctx.beginPath();
        ctx.moveTo(17 + Math.min(8, filledCount), 0);
        ctx.lineTo(-12, -12);
        ctx.lineTo(-7, 0);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp glowing hurtbox core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    _drawEnemy(ctx, e, time) {
        ctx.save();
        // Sniper laser telegraph!
        if (e.type === 'sniper' && e.telegraph > 0) {
            ctx.strokeStyle = `rgba(255, 64, 102, ${0.35 + (1 - e.telegraph) * 0.65})`;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([7, 6]);
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.x + Math.cos(e.aimLocked) * 700, e.y + Math.sin(e.aimLocked) * 700);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        ctx.translate(e.x, e.y);
        // Directional Aegis shield arc
        if (e.type === 'aegis' || e.shieldedByAegis) {
            ctx.strokeStyle = '#4c9eff';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(0, 0, e.radius + 6, (e.shieldAngle ?? e.angle) - 1.0, (e.shieldAngle ?? e.angle) + 1.0);
            ctx.stroke();
        }

        ctx.rotate(e.angle);
        const r = e.radius;
        ctx.fillStyle = e.hitFlash > 0.2 ? '#ffffff' : 'rgba(10, 14, 22, 0.85)';
        ctx.strokeStyle = e.hitFlash > 0.2 ? '#ffffff' : e.color;
        ctx.lineWidth = e.elite ? 3.2 : 2.2;

        ctx.beginPath();
        if (e.shape === 'diamond') {
            ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath();
        } else if (e.shape === 'chevron' || e.shape === 'kite') {
            ctx.moveTo(r * 1.15, 0); ctx.lineTo(-r, -r * 0.85); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(-r, r * 0.85); ctx.closePath();
        } else if (e.shape === 'square' || e.shape === 'cube') {
            ctx.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
        } else if (e.shape === 'triangle' || e.shape === 'pylon' || e.shape === 'mite') {
            ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, -r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8); ctx.closePath();
        } else if (e.shape === 'needle') {
            ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r, -r * 0.45); ctx.lineTo(-r * 0.6, 0); ctx.lineTo(-r, r * 0.45); ctx.closePath();
        } else if (e.shape === 'vortex') {
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.moveTo(r * 0.55, 0); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 1.4);
        } else if (e.shape === 'pinwheel') {
            for (let k = 0; k < 4; k++) {
                const a = (k / 4) * Math.PI * 2;
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                ctx.lineTo(Math.cos(a + 0.5) * r * 0.6, Math.sin(a + 0.5) * r * 0.6);
            }
        } else {
            const sides = e.shape === 'hex' ? 6 : 8;
            for (let k = 0; k < sides; k++) {
                const a = (k / sides) * Math.PI * 2;
                if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();

        // HP bar on damaged elites / heavy units
        if (!e.dummy && e.hp < e.maxHp && (e.elite || e.maxHp >= 75)) {
            ctx.rotate(-e.angle);
            const bw = r * 1.9;
            ctx.fillStyle = 'rgba(0,0,0,0.65)';
            ctx.fillRect(-bw * 0.5, -r - 10, bw, 4);
            ctx.fillStyle = e.color;
            ctx.fillRect(-bw * 0.5, -r - 10, bw * Math.max(0, e.hp / e.maxHp), 4);
        }
        ctx.restore();
    }

    _drawBoss(ctx, b, time) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        const sides = b.id === 'prism_warden' ? 6 : b.id === 'graviton_loom' ? 8 : 12;

        // Outer neon aura
        ctx.strokeStyle = b.hitFlash > 0.2 ? '#ffffff' : b.color;
        ctx.fillStyle = 'rgba(14, 12, 26, 0.9)';
        ctx.lineWidth = 4;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const rr = b.radius * (b.phase >= 2 ? (1 + Math.sin(time * 8 + k) * 0.04) : 1);
            if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Prism Warden destructible armored facets
        if (b.facets) {
            ctx.shadowBlur = 0;
            for (const f of b.facets) {
                if (!f.alive) continue;
                const a1 = (f.idx / 6) * Math.PI * 2;
                const a2 = ((f.idx + 1) / 6) * Math.PI * 2;
                ctx.strokeStyle = '#ffd147';
                ctx.lineWidth = 6;
                ctx.beginPath();
                ctx.arc(0, 0, b.radius + 7, a1 + 0.08, a2 - 0.08);
                ctx.stroke();
            }
        }

        // Inner pulsing core
        ctx.fillStyle = b.phase >= 2 ? '#ff527a' : '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 14 + Math.sin(time * 7) * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    _drawBullets(ctx, sim) {
        const denseDim = sim.bullets.length > 150 ? 0.72 : 1.0;
        ctx.save();
        ctx.globalAlpha = sim.bulletAlpha * denseDim;
        for (const b of sim.bullets) {
            if (b.ch.pattern === 'rail' || b.ch.pattern === 'rail_arc' || b.ch.pattern === 'beam' || b.ch.pattern === 'horizon') {
                ctx.strokeStyle = b.color;
                ctx.lineWidth = b.size * 0.9;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(b.px - Math.cos(b.angle) * 20, b.py - Math.sin(b.angle) * 20);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            } else if (b.ch.pattern === 'saw') {
                ctx.save();
                ctx.translate(b.x, b.y);
                ctx.rotate(sim.time * 18);
                ctx.strokeStyle = b.color;
                ctx.fillStyle = '#fff5b8';
                ctx.lineWidth = 2;
                ctx.beginPath();
                for (let k = 0; k < 6; k++) {
                    const a = (k / 6) * Math.PI * 2;
                    ctx.lineTo(Math.cos(a) * b.size, Math.sin(a) * b.size);
                    ctx.lineTo(Math.cos(a + 0.45) * b.size * 0.55, Math.sin(a + 0.45) * b.size * 0.55);
                }
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            } else {
                ctx.fillStyle = b.color;
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.size * 0.45, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    _drawEnemyBullets(ctx, sim) {
        // Strict visual clarity: sharp crimson/magenta outline + dark inner core so enemy shots pop!
        ctx.save();
        for (const eb of sim.enemyBullets) {
            ctx.fillStyle = '#14040a';
            ctx.strokeStyle = eb.color;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawOffscreenChevrons(ctx, sim, w, h) {
        const targets = [];
        if (sim.boss && sim.boss.hp > 0) targets.push({ x: sim.boss.x, y: sim.boss.y, color: '#ff527a' });
        for (const e of sim.enemies) {
            if (e.elite || e.type === 'sniper' || e.type === 'spinner') {
                targets.push({ x: e.x, y: e.y, color: e.color });
            }
        }
        if (sim.beacon) targets.push({ x: sim.beacon.x, y: sim.beacon.y, color: '#ffd147' });

        for (const t of targets) {
            const sx = (t.x - this.camX) * this.scale + w * 0.5;
            const sy = (t.y - this.camY) * this.scale + h * 0.5;
            if (sx > 20 && sx < w - 20 && sy > 60 && sy < h - 20) continue;
            const ang = Math.atan2(sy - h * 0.5, sx - w * 0.5);
            const cx = Math.max(18, Math.min(w - 18, sx));
            const cy = Math.max(66, Math.min(h - 24, sy));
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(ang);
            ctx.fillStyle = t.color;
            ctx.beginPath();
            ctx.moveTo(8, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
    }
}
