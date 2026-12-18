// Reactive Spring-Mesh Neon Arena Grid + Particle / Ring / Lightning / Damage-Text FX.
// Inspired by Geometry Wars' signature warping vector floor.

export class SpringGrid {
    constructor(arenaW, arenaH, cols = 28, rows = 18) {
        this.arenaW = arenaW;
        this.arenaH = arenaH;
        this.cols = cols;
        this.rows = rows;
        this.pts = [];
        for (let r = 0; r <= rows; r++) {
            for (let c = 0; c <= cols; c++) {
                const bx = (c / cols) * arenaW;
                const by = (r / rows) * arenaH;
                this.pts.push({ bx, by, x: bx, y: by, vx: 0, vy: 0, pinned: c === 0 || c === cols || r === 0 || r === rows });
            }
        }
    }

    applyImpulse(x, y, radius, strength) {
        const r2 = radius * radius;
        for (let i = 0; i < this.pts.length; i++) {
            const p = this.pts[i];
            if (p.pinned) continue;
            const dx = p.x - x;
            const dy = p.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < r2 && d2 > 1) {
                const d = Math.sqrt(d2);
                const f = (1 - d / radius) * strength;
                p.vx += (dx / d) * f;
                p.vy += (dy / d) * f;
            }
        }
    }

    update(dt) {
        const k = 95;
        const damp = Math.pow(0.06, dt);
        for (let i = 0; i < this.pts.length; i++) {
            const p = this.pts[i];
            if (p.pinned) continue;
            p.vx += (p.bx - p.x) * k * dt;
            p.vy += (p.by - p.y) * k * dt;
            p.vx *= damp;
            p.vy *= damp;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
    }

    draw(ctx, feverActive = false) {
        const stride = this.cols + 1;
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = feverActive ? 'rgba(255, 209, 71, 0.22)' : 'rgba(56, 178, 255, 0.14)';
        ctx.beginPath();
        for (let r = 0; r <= this.rows; r++) {
            for (let c = 0; c <= this.cols; c++) {
                const p = this.pts[r * stride + c];
                if (c === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            }
        }
        for (let c = 0; c <= this.cols; c++) {
            for (let r = 0; r <= this.rows; r++) {
                const p = this.pts[r * stride + c];
                if (r === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            }
        }
        ctx.stroke();
        ctx.restore();
    }
}

export class FxPool {
    constructor() {
        this.particles = [];
        this.rings = [];
        this.bolts = [];
        this.texts = [];
        this.trauma = 0;
        this.flashAlpha = 0;
        this.flashColor = '#ffffff';
        this.wallFlash = { top: 0, bottom: 0, left: 0, right: 0 };
    }

    addTrauma(amount) {
        this.trauma = Math.min(1, this.trauma + amount);
    }

    flash(color = '#ffffff', alpha = 0.25) {
        this.flashColor = color;
        this.flashAlpha = Math.max(this.flashAlpha, alpha);
    }

    spawnBurst(x, y, color, count = 10, speed = 220, size = 3) {
        // Dynamic particle cap so 300-bullet chaos stays locked at 60fps
        const cap = 420;
        const room = Math.max(0, cap - this.particles.length);
        const n = Math.min(count, room);
        for (let i = 0; i < n; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = speed * (0.35 + Math.random() * 0.85);
            this.particles.push({
                x, y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: 0.22 + Math.random() * 0.34,
                maxLife: 0.56,
                color,
                size: size * (0.7 + Math.random() * 0.7),
            });
        }
    }

    spawnRing(x, y, maxRadius, color, dur = 0.32, width = 3) {
        if (this.rings.length > 48) this.rings.shift();
        this.rings.push({ x, y, r: 8, maxRadius, color, life: dur, maxLife: dur, width });
    }

    spawnBolt(x1, y1, x2, y2, color = '#7be6ff', dur = 0.14, width = 2.4) {
        if (this.bolts.length > 60) this.bolts.shift();
        this.bolts.push({ x1, y1, x2, y2, color, life: dur, maxLife: dur, width });
    }

    spawnText(x, y, text, color = '#ffffff', size = 14) {
        if (this.texts.length > 45) this.texts.shift();
        this.texts.push({ x, y, vy: -52, text, color, size, life: 0.55, maxLife: 0.55 });
    }

    update(dt) {
        this.trauma = Math.max(0, this.trauma - dt * 1.9);
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.6);
        for (const k of ['top', 'bottom', 'left', 'right']) {
            this.wallFlash[k] = Math.max(0, this.wallFlash[k] - dt * 3.5);
        }
        const drag = Math.pow(0.08, dt);
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            if (p.life <= 0) { this.particles.splice(i, 1); continue; }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= drag;
            p.vy *= drag;
        }
        for (let i = this.rings.length - 1; i >= 0; i--) {
            const r = this.rings[i];
            r.life -= dt;
            if (r.life <= 0) { this.rings.splice(i, 1); continue; }
            const t = 1 - r.life / r.maxLife;
            r.r = r.maxRadius * (1 - Math.pow(1 - t, 3));
        }
        for (let i = this.bolts.length - 1; i >= 0; i--) {
            this.bolts[i].life -= dt;
            if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
        }
        for (let i = this.texts.length - 1; i >= 0; i--) {
            const tx = this.texts[i];
            tx.life -= dt;
            if (tx.life <= 0) { this.texts.splice(i, 1); continue; }
            tx.y += tx.vy * dt;
            tx.vy *= 0.94;
        }
    }

    draw(ctx) {
        ctx.save();
        // Expanding shockwave rings
        for (const r of this.rings) {
            ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
            ctx.strokeStyle = r.color;
            ctx.lineWidth = r.width;
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
            ctx.stroke();
        }
        // Lightning & rail beams
        for (const b of this.bolts) {
            ctx.globalAlpha = Math.max(0, b.life / b.maxLife);
            ctx.strokeStyle = b.color;
            ctx.lineWidth = b.width;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            const midX = (b.x1 + b.x2) * 0.5 + (Math.random() - 0.5) * 14;
            const midY = (b.y1 + b.y2) * 0.5 + (Math.random() - 0.5) * 14;
            ctx.lineTo(midX, midY);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
        }
        // Neon shard particles
        for (const p of this.particles) {
            const a = Math.max(0, p.life / p.maxLife);
            ctx.globalAlpha = a;
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        }
        // Floating crit / pop numbers
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const tx of this.texts) {
            ctx.globalAlpha = Math.max(0, tx.life / tx.maxLife);
            ctx.font = `800 ${tx.size}px Outfit, system-ui, sans-serif`;
            ctx.fillStyle = tx.color;
            ctx.fillText(tx.text, tx.x, tx.y);
        }
        ctx.restore();
    }
}
