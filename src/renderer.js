// Crisp 60fps Canvas 2D Geometry-Wars Vector Neon Renderer (v3.0 — 3x3 Tactical Rig).
// Renders spring grid, Chrono-Acid aura, Fiery Path patches, Circling Orbs + Circle Web,
// Flying Strike Swords, Sky Meteor targeting rings, Companion Drones, Holo-Clones,
// 0.65s enemy warp-ins, Overloadable Pylon fences, and 3 multi-phase Act Bosses.

import { getCardDef } from './catalog.js';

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

        ctx.fillStyle = fever ? '#12100a' : '#060a10';
        ctx.fillRect(0, 0, w, h);

        if (sim.testRange) {
            this.scale = Math.min(w / sim.w, h / sim.h) * 0.96;
            this.camX = sim.w * 0.5;
            this.camY = sim.h * 0.5;
        } else {
            const fitScale = Math.min(w / sim.w, h / sim.h);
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

        const shake = sim.fx.trauma * sim.fx.trauma * 15 * sim.shakeScale;
        const sx = (Math.random() - 0.5) * 2 * shake;
        const sy = (Math.random() - 0.5) * 2 * shake;

        ctx.translate(w * 0.5 + sx, h * 0.5 + sy);
        ctx.scale(this.scale, this.scale);
        ctx.translate(-this.camX, -this.camY);

        sim.grid.draw(ctx, fever);
        this._drawWalls(ctx, sim, fever);
        this._drawFirePatchesAndAura(ctx, sim);
        this._drawBeacon(ctx, sim);
        this._drawPrisms(ctx, sim);
        this._drawTethersAndVortices(ctx, sim);
        this._drawMeteors(ctx, sim);
        this._drawGeoms(ctx, sim);

        for (const e of sim.enemies) this._drawEnemy(ctx, e, sim.time);
        if (sim.boss && sim.boss.hp > 0) this._drawBoss(ctx, sim.boss, sim.time);

        this._drawAuxEntities(ctx, sim);
        this._drawClones(ctx, sim);
        this._drawPlayer(ctx, sim);

        this._drawTracers(ctx, sim);
        this._drawBullets(ctx, sim);
        this._drawEnemyBullets(ctx, sim);
        sim.fx.draw(ctx);
        ctx.restore();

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
        ctx.lineWidth = 6; ctx.strokeStyle = '#ffffff';
        if (wf.top > 0.02) { ctx.globalAlpha = wf.top; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(sim.w, 2); ctx.stroke(); }
        if (wf.bottom > 0.02) { ctx.globalAlpha = wf.bottom; ctx.beginPath(); ctx.moveTo(0, sim.h - 2); ctx.lineTo(sim.w, sim.h - 2); ctx.stroke(); }
        if (wf.left > 0.02) { ctx.globalAlpha = wf.left; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, sim.h); ctx.stroke(); }
        if (wf.right > 0.02) { ctx.globalAlpha = wf.right; ctx.beginPath(); ctx.moveTo(sim.w - 2, 0); ctx.lineTo(sim.w - 2, sim.h); ctx.stroke(); }
        ctx.restore();
    }

    _drawFirePatchesAndAura(ctx, sim) {
        const p = sim.player;
        const aux = sim.compiled?.aux;
        ctx.save();
        // Chrono-Acid Slow Field Aura around player
        if (aux?.slowField > 0) {
            const r = 185 * aux.radiusMult;
            ctx.fillStyle = 'rgba(125, 245, 255, 0.06)';
            ctx.strokeStyle = 'rgba(125, 245, 255, 0.35)';
            ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.setLineDash([]);
        }
        // Fiery Path burning trail
        for (const fp of sim.firePatches || []) {
            const a = Math.min(0.55, (fp.life / fp.maxLife) * 0.55);
            ctx.fillStyle = `rgba(255, 138, 59, ${a * 0.5})`;
            ctx.strokeStyle = `rgba(255, 138, 59, ${a})`;
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(fp.x, fp.y, fp.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
    }

    _drawMeteors(ctx, sim) {
        ctx.save();
        for (const m of sim.meteors || []) {
            const pct = 1 - Math.max(0, m.timer / m.maxTimer);
            ctx.strokeStyle = m.color;
            ctx.fillStyle = 'rgba(255, 138, 59, 0.14)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.arc(m.x, m.y, m.r * pct, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
    }

    _drawAuxEntities(ctx, sim) {
        const aux = sim.compiled?.aux;
        ctx.save();
        // Circle Web laser cage!
        if (aux?.orbWeb && sim.orbs.length >= 2) {
            ctx.strokeStyle = '#ffd147';
            ctx.lineWidth = 3; ctx.shadowColor = '#ffd147'; ctx.shadowBlur = 10;
            ctx.beginPath();
            for (let i = 0; i < sim.orbs.length; i++) {
                const o = sim.orbs[i];
                if (i === 0) ctx.moveTo(o.x, o.y); else ctx.lineTo(o.x, o.y);
            }
            ctx.closePath(); ctx.stroke();
            ctx.shadowBlur = 0;
        }
        // Circling Orbs
        for (const o of sim.orbs || []) {
            ctx.fillStyle = o.color;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(o.x, o.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        // Flying Strike Swords
        for (const st of sim.strikes || []) {
            ctx.save();
            ctx.translate(st.x, st.y); ctx.rotate(st.angle);
            ctx.fillStyle = '#ffffff'; ctx.strokeStyle = st.color; ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(14, 0); ctx.lineTo(-8, -5); ctx.lineTo(-4, 0); ctx.lineTo(-8, 5);
            ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.restore();
        }
        // Companion Drones
        for (const dr of sim.drones || []) {
            ctx.save();
            ctx.translate(dr.x, dr.y); ctx.rotate(dr.angle);
            const r = dr.isKing ? 10 : 7;
            ctx.fillStyle = '#0d1b2a'; ctx.strokeStyle = dr.color; ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(r * 1.3, 0); ctx.lineTo(-r, -r); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r, r);
            ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    _drawBeacon(ctx, sim) {
        const b = sim.beacon;
        if (!b) return;
        ctx.save();
        const pct = Math.min(1, b.progress / b.required);
        ctx.fillStyle = 'rgba(255, 209, 71, 0.08)';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 209, 71, 0.45)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        if (pct > 0) {
            ctx.strokeStyle = '#ffd147'; ctx.lineWidth = 5;
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = '#ffd147'; ctx.font = '800 12px Outfit, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('CAPTURE', b.x, b.y + 4);
        ctx.restore();
    }

    _drawPrisms(ctx, sim) {
        for (const pr of sim.prisms) {
            ctx.save();
            ctx.translate(pr.x, pr.y);
            if (pr.cd <= 0) {
                ctx.strokeStyle = 'rgba(82, 255, 184, 0.25)'; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.arc(0, 0, pr.r + 9 + Math.sin(sim.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.rotate(sim.time * 0.9);
            const r = pr.r * (1 + pr.pulse * 0.35);
            ctx.fillStyle = pr.cd > 0 ? 'rgba(82, 255, 184, 0.08)' : 'rgba(82, 255, 184, 0.24)';
            ctx.strokeStyle = pr.color; ctx.lineWidth = 2.4;
            ctx.beginPath();
            for (let i = 0; i < 3; i++) {
                const a = (i / 3) * Math.PI * 2;
                if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.restore();
        }
    }

    _drawTethersAndVortices(ctx, sim) {
        ctx.save();
        for (const t of sim.tethers || []) {
            ctx.strokeStyle = t.friendly ? '#57f2ff' : '#ffe84d';
            ctx.lineWidth = t.friendly ? 5 : 3.8; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12;
            ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
        }
        ctx.shadowBlur = 0;
        for (const v of sim.vortices) {
            const pct = Math.max(0.1, v.life / v.maxLife);
            ctx.strokeStyle = v.color; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.55;
            ctx.beginPath(); ctx.arc(v.x, v.y, v.r * pct, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = 'rgba(217, 107, 255, 0.14)'; ctx.fill();
        }
        ctx.restore();
    }

    _drawGeoms(ctx, sim) {
        ctx.save();
        ctx.strokeStyle = '#52ffb8'; ctx.fillStyle = '#c8ffe6'; ctx.lineWidth = 1.5;
        for (const g of sim.geoms) {
            ctx.globalAlpha = Math.min(1, g.life / 1.5);
            ctx.beginPath();
            ctx.moveTo(g.x, g.y - 5); ctx.lineTo(g.x + 4, g.y);
            ctx.lineTo(g.x, g.y + 5); ctx.lineTo(g.x - 4, g.y);
            ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
    }

    _drawClones(ctx, sim) {
        for (const cl of sim.clones || []) {
            ctx.save();
            ctx.translate(cl.x, cl.y); ctx.rotate(cl.angle);
            ctx.globalAlpha = Math.min(0.85, cl.life / cl.maxLife + 0.25);
            ctx.strokeStyle = cl.color; ctx.fillStyle = 'rgba(192, 107, 255, 0.22)'; ctx.lineWidth = 2.2;
            ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-11, -11); ctx.lineTo(-6, 0); ctx.lineTo(-11, 11); ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.restore();
        }
    }

    _drawPlayer(ctx, sim) {
        const p = sim.player;
        const fever = p.feverTimer > 0;
        const surfing = sim.compiled?.ship?.recoilRam && p.recoilSpeed > 210;

        for (const img of p.afterimages) {
            ctx.save();
            ctx.translate(img.x, img.y); ctx.rotate(img.angle);
            ctx.globalAlpha = (img.life / 0.22) * 0.42;
            ctx.strokeStyle = surfing ? '#ff9d3b' : p.color; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-12, -11); ctx.lineTo(-7, 0); ctx.lineTo(-12, 11); ctx.closePath(); ctx.stroke();
            ctx.restore();
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.invuln > 0 && Math.floor(p.invuln * 22) % 2 === 0) ctx.globalAlpha = 0.45;

        // Stand Strong Turret ring
        if (p.standTimer > 0.2) {
            ctx.strokeStyle = `rgba(110, 198, 255, ${0.25 + p.standTimer * 0.6})`;
            ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(0, 0, 28, -Math.PI * 0.5, -Math.PI * 0.5 + p.standTimer * Math.PI * 2); ctx.stroke();
        }
        if (surfing) {
            ctx.strokeStyle = '#ff9d3b'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
        } else if (p.shield > 0) {
            ctx.strokeStyle = fever ? '#ffd147' : 'rgba(87, 242, 255, 0.55)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.stroke();
        }

        ctx.rotate(p.angle);

        // Mutating Big Gun Barrels matching Row 0 of the 3x3 Rig!
        const gunRow = sim.rigGrid?.[0] || [];
        const caliberTier = sim.compiled?.caliber.tier || 1;
        gunRow.forEach((cell, c) => {
            if (!cell) return;
            const def = getCardDef(cell.id);
            if (!def) return;
            ctx.strokeStyle = def.color; ctx.lineWidth = 2.4;
            const yOff = (c - 1) * 7;
            const len = 17 + caliberTier * 2.4 + (cell.level || 1) * 3;
            ctx.beginPath(); ctx.moveTo(2, yOff); ctx.lineTo(len, yOff * 0.65); ctx.stroke();
        });

        ctx.fillStyle = '#0c1622';
        ctx.strokeStyle = fever ? '#ffd147' : p.color;
        ctx.lineWidth = 2.6; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = fever ? 16 : 9;
        ctx.beginPath();
        ctx.moveTo(18 + caliberTier, 0); ctx.lineTo(-12, -12); ctx.lineTo(-7, 0); ctx.lineTo(-12, 12);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, Math.max(2.5, p.radius * 0.28), 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    _drawEnemy(ctx, e, time) {
        ctx.save();
        if (e.warpTimer > 0) {
            const pct = 1 - e.warpTimer / 0.65;
            ctx.translate(e.x, e.y); ctx.rotate(e.angle);
            ctx.globalAlpha = 0.25 + pct * 0.6; ctx.strokeStyle = e.color; ctx.lineWidth = 1.8;
            const wr = e.radius * (1.7 - pct * 0.7);
            ctx.strokeRect(-wr * 0.75, -wr * 0.75, wr * 1.5, wr * 1.5);
            ctx.restore(); return;
        }
        if (e.type === 'sniper' && e.telegraph > 0) {
            ctx.strokeStyle = `rgba(255, 64, 102, ${0.35 + (1 - e.telegraph) * 0.65})`;
            ctx.lineWidth = 1.6; ctx.setLineDash([7, 6]);
            ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.aimLocked) * 700, e.y + Math.sin(e.aimLocked) * 700); ctx.stroke();
            ctx.setLineDash([]);
        }
        ctx.translate(e.x, e.y);
        if (e.type === 'aegis' || e.shieldedByAegis || e.innateShield) {
            ctx.strokeStyle = '#4c9eff'; ctx.lineWidth = 3.5;
            ctx.beginPath(); ctx.arc(0, 0, e.radius + 6, (e.shieldAngle ?? e.angle) - 1.0, (e.shieldAngle ?? e.angle) + 1.0); ctx.stroke();
        }
        ctx.rotate(e.angle);
        const r = e.radius;
        ctx.fillStyle = e.hitFlash > 0.2 ? '#ffffff' : (e.freezeTimer > 0 ? 'rgba(125, 245, 255, 0.35)' : 'rgba(10, 14, 22, 0.85)');
        ctx.strokeStyle = e.hitFlash > 0.2 ? '#ffffff' : (e.overloaded > 0 ? '#57f2ff' : (e.burnTimer > 0 ? '#ff8a3b' : e.color));
        ctx.lineWidth = e.elite ? 3.2 : 2.2;

        ctx.beginPath();
        if (e.shape === 'diamond') { ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); }
        else if (e.shape === 'chevron' || e.shape === 'kite' || e.shape === 'flanker') { ctx.moveTo(r * 1.25, 0); ctx.lineTo(-r, -r * 0.9); ctx.lineTo(-r * 0.35, 0); ctx.lineTo(-r, r * 0.9); ctx.closePath(); }
        else if (e.shape === 'gate') { ctx.moveTo(r * 0.8, -r); ctx.lineTo(r * 0.8, r); ctx.moveTo(-r * 0.8, -r); ctx.lineTo(-r * 0.8, r); ctx.rect(-r * 0.5, -r * 0.5, r, r); }
        else if (e.shape === 'square' || e.shape === 'cube') { ctx.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7); }
        else if (e.shape === 'triangle' || e.shape === 'pylon' || e.shape === 'mite') { ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, -r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8); ctx.closePath(); }
        else if (e.shape === 'needle') { ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r, -r * 0.45); ctx.lineTo(-r * 0.6, 0); ctx.lineTo(-r, r * 0.45); ctx.closePath(); }
        else if (e.shape === 'vortex') { ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.moveTo(r * 0.55, 0); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 1.4); }
        else if (e.shape === 'pinwheel') {
            for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a + 0.5) * r * 0.6, Math.sin(a + 0.5) * r * 0.6); }
        } else {
            const sides = e.shape === 'hex' ? 6 : 8;
            for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2; if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
            ctx.closePath();
        }
        ctx.fill(); ctx.stroke();

        if (!e.dummy && e.hp < e.maxHp && (e.elite || e.maxHp >= 65)) {
            ctx.rotate(-e.angle);
            const bw = r * 1.9;
            ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(-bw * 0.5, -r - 10, bw, 4);
            ctx.fillStyle = e.color; ctx.fillRect(-bw * 0.5, -r - 10, bw * Math.max(0, e.hp / e.maxHp), 4);
        }
        ctx.restore();
    }

    _drawBoss(ctx, b, time) {
        if (b.id === 'prism_warden' && b.facets && (b.laserState === 'charge' || b.laserState === 'fire')) {
            ctx.save();
            for (const f of b.facets) {
                if (!f.alive) continue;
                const a = b.laserAngle + ((f.idx + 0.5) / 6) * Math.PI * 2;
                const ex = b.x + Math.cos(a) * 900, ey = b.y + Math.sin(a) * 900;
                if (b.laserState === 'charge') {
                    ctx.strokeStyle = 'rgba(255, 209, 71, 0.45)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
                    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
                } else {
                    ctx.strokeStyle = '#ff4a68'; ctx.lineWidth = 10; ctx.shadowColor = '#ff4a68'; ctx.shadowBlur = 16;
                    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
                    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; ctx.shadowBlur = 0;
                    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
                }
            }
            ctx.restore();
        }

        if (b.id === 'graviton_loom' && b.splitActive && b.twinA && b.twinB) {
            for (const core of [b.twinA, b.twinB]) {
                ctx.save();
                ctx.translate(core.x, core.y); ctx.rotate(b.angle * 1.5);
                ctx.strokeStyle = b.hitFlash > 0.2 ? '#ffffff' : b.color;
                ctx.fillStyle = 'rgba(18, 10, 32, 0.9)'; ctx.lineWidth = 4; ctx.shadowColor = b.color; ctx.shadowBlur = 16;
                ctx.beginPath();
                for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; if (k === 0) ctx.moveTo(Math.cos(a) * core.radius, Math.sin(a) * core.radius); else ctx.lineTo(Math.cos(a) * core.radius, Math.sin(a) * core.radius); }
                ctx.closePath(); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#ff527a'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            }
            return;
        }

        ctx.save();
        ctx.translate(b.x, b.y);
        if (b.phaseInvuln > 0) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, b.radius + 18, 0, Math.PI * 2); ctx.stroke(); }
        ctx.rotate(b.angle);
        const sides = b.id === 'prism_warden' ? 6 : b.id === 'graviton_loom' ? 8 : 12;

        ctx.strokeStyle = b.hitFlash > 0.2 ? '#ffffff' : b.color;
        ctx.fillStyle = 'rgba(14, 12, 26, 0.9)'; ctx.lineWidth = 4; ctx.shadowColor = b.color; ctx.shadowBlur = 18;
        ctx.beginPath();
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const rr = b.radius * (b.phase >= 2 ? (1 + Math.sin(time * 8 + k) * 0.04) : 1);
            if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();

        if (b.facets) {
            ctx.shadowBlur = 0;
            for (const f of b.facets) {
                if (!f.alive) continue;
                ctx.strokeStyle = '#ffd147'; ctx.lineWidth = 6;
                ctx.beginPath(); ctx.arc(0, 0, b.radius + 7, (f.idx / 6) * Math.PI * 2 + 0.08, ((f.idx + 1) / 6) * Math.PI * 2 - 0.08); ctx.stroke();
            }
        }
        if (b.id === 'omnigon_core' && b.formIndex === 0) {
            ctx.shadowBlur = 0; ctx.strokeStyle = '#4c9eff'; ctx.lineWidth = 7;
            ctx.beginPath(); ctx.arc(0, 0, b.radius + 11, -1.4, 1.4); ctx.stroke();
        }
        ctx.fillStyle = b.phase >= 2 ? '#ff527a' : '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, 14 + Math.sin(time * 7) * 3, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    _drawTracers(ctx, sim) {
        if (!sim.tracers?.length) return;
        ctx.save(); ctx.lineCap = 'round';
        for (const tr of sim.tracers) {
            ctx.globalAlpha = Math.max(0, (tr.life / tr.maxLife) * 0.7);
            ctx.strokeStyle = tr.color; ctx.lineWidth = tr.width;
            ctx.beginPath(); ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2); ctx.stroke();
        }
        ctx.restore();
    }

    _drawBullets(ctx, sim) {
        const denseDim = sim.bullets.length > 150 ? 0.72 : 1.0;
        ctx.save(); ctx.globalAlpha = sim.bulletAlpha * denseDim;
        for (const b of sim.bullets) {
            if (b.ch.pattern === 'rail') {
                ctx.strokeStyle = b.color; ctx.lineWidth = b.size * 0.9; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(b.px - Math.cos(b.angle) * 20, b.py - Math.sin(b.angle) * 20); ctx.lineTo(b.x, b.y); ctx.stroke();
            } else {
                ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.size * 0.45, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.restore();
    }

    _drawEnemyBullets(ctx, sim) {
        ctx.save();
        for (const eb of sim.enemyBullets) {
            ctx.fillStyle = '#14040a'; ctx.strokeStyle = eb.color; ctx.lineWidth = 2.8;
            ctx.beginPath(); ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
    }

    _drawOffscreenChevrons(ctx, sim, w, h) {
        const targets = [];
        if (sim.boss && sim.boss.hp > 0) targets.push({ x: sim.boss.x, y: sim.boss.y, color: '#ff527a' });
        for (const e of sim.enemies) {
            if (e.warpTimer <= 0 && (e.elite || e.type === 'sniper' || e.type === 'curtain' || e.type === 'spinner')) {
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
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
            ctx.fillStyle = t.color;
            ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
            ctx.restore();
        }
    }
}
