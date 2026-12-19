// Tactical Room Layouts (540x820 Archero-2 single-screen proportions),
// Circle-vs-AABB Wall/Pit Resolution, Line-of-Sight Raycasting, and
// Exact Wall-Normal Reflection for Bounce Arrow. Zero DOM dependencies.

export const ROOM_W = 540;
export const ROOM_H = 820;
export const WALL_T = 22; // Outer border wall thickness
export const DOOR_W = 104;
export const DOOR_X = (ROOM_W - DOOR_W) * 0.5;

// Obstacle types:
// - 'wall': solid cover pillar/block (blocks movement AND normal projectiles; reflects Bounce!)
// - 'pit':  neon chasm/moat (blocks walking, lets ALL projectiles fly over!)
export const ROOM_TEMPLATES = [
    {
        id: 'open_pillars',
        name: 'Four Pillars',
        obstacles: [
            { x: 112, y: 230, w: 68, h: 68, kind: 'wall' },
            { x: 360, y: 230, w: 68, h: 68, kind: 'wall' },
            { x: 112, y: 495, w: 68, h: 68, kind: 'wall' },
            { x: 360, y: 495, w: 68, h: 68, kind: 'wall' },
        ],
    },
    {
        id: 'twin_gates',
        name: 'Twin Gates',
        obstacles: [
            { x: 86,  y: 350, w: 126, h: 46, kind: 'wall' },
            { x: 328, y: 350, w: 126, h: 46, kind: 'wall' },
            { x: 236, y: 520, w: 68,  h: 46, kind: 'wall' },
        ],
    },
    {
        id: 'diamond_fort',
        name: 'Center Bastion',
        obstacles: [
            { x: 215, y: 345, w: 110, h: 110, kind: 'wall' },
            { x: 74,  y: 185, w: 54,  h: 54,  kind: 'wall' },
            { x: 412, y: 185, w: 54,  h: 54,  kind: 'wall' },
        ],
    },
    {
        id: 'corridors',
        name: 'Staggered Lanes',
        obstacles: [
            { x: 148, y: 215, w: 46, h: 170, kind: 'wall' },
            { x: 346, y: 415, w: 46, h: 170, kind: 'wall' },
            { x: 346, y: 215, w: 56, h: 56,  kind: 'pit' },
            { x: 140, y: 525, w: 56, h: 56,  kind: 'pit' },
        ],
    },
    {
        id: 'moat_cross',
        name: 'Laser Moat',
        obstacles: [
            { x: 90,  y: 365, w: 130, h: 54, kind: 'pit' },
            { x: 320, y: 365, w: 130, h: 54, kind: 'pit' },
            { x: 236, y: 215, w: 68,  h: 54, kind: 'wall' },
            { x: 236, y: 530, w: 68,  h: 54, kind: 'wall' },
        ],
    },
    {
        id: 'bunker_row',
        name: 'Bunker Line',
        obstacles: [
            { x: 82,  y: 255, w: 96, h: 42, kind: 'wall' },
            { x: 222, y: 255, w: 96, h: 42, kind: 'wall' },
            { x: 362, y: 255, w: 96, h: 42, kind: 'wall' },
            { x: 152, y: 500, w: 72, h: 44, kind: 'wall' },
            { x: 316, y: 500, w: 72, h: 44, kind: 'wall' },
        ],
    },
    {
        id: 'five_dice',
        name: 'Cover Grid',
        obstacles: [
            { x: 106, y: 210, w: 56, h: 56, kind: 'wall' },
            { x: 378, y: 210, w: 56, h: 56, kind: 'wall' },
            { x: 242, y: 375, w: 56, h: 56, kind: 'wall' },
            { x: 106, y: 535, w: 56, h: 56, kind: 'wall' },
            { x: 378, y: 535, w: 56, h: 56, kind: 'wall' },
        ],
    },
];

export const BOSS_ROOM_TEMPLATE = {
    id: 'boss_arena',
    name: 'Titan Chamber',
    obstacles: [
        { x: 86,  y: 555, w: 64, h: 44, kind: 'wall' },
        { x: 390, y: 555, w: 64, h: 44, kind: 'wall' },
    ],
};

export function pickRoomTemplate(roomIndex, isBoss, rng) {
    if (isBoss) return BOSS_ROOM_TEMPLATE;
    if (roomIndex === 1) return ROOM_TEMPLATES[0]; // Clean intro room with 4 pillars
    return ROOM_TEMPLATES[Math.floor(rng() * ROOM_TEMPLATES.length)];
}

/** Resolve circle against outer room walls and all obstacles (walls + pits). */
export function resolveCircleObstacles(ent, obstacles, allowDoorExit = false) {
    const r = ent.radius || 14;
    const minX = WALL_T + r;
    const maxX = ROOM_W - WALL_T - r;
    const minY = WALL_T + r;
    const maxY = ROOM_H - WALL_T - r;

    if (ent.x < minX) ent.x = minX;
    if (ent.x > maxX) ent.x = maxX;
    if (ent.y > maxY) ent.y = maxY;
    // Allow player to walk slightly into the open top Exit Door!
    const inDoorLane = allowDoorExit && ent.x > DOOR_X + r * 0.4 && ent.x < DOOR_X + DOOR_W - r * 0.4;
    if (!inDoorLane && ent.y < minY) ent.y = minY;

    for (const ob of obstacles) {
        const cx = Math.max(ob.x, Math.min(ent.x, ob.x + ob.w));
        const cy = Math.max(ob.y, Math.min(ent.y, ob.y + ob.h));
        const dx = ent.x - cx;
        const dy = ent.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r * r) {
            if (d2 > 0.0001) {
                const d = Math.sqrt(d2);
                const push = r - d;
                ent.x += (dx / d) * push;
                ent.y += (dy / d) * push;
            } else {
                // Inside AABB fallback: push out nearest edge
                const left = ent.x - ob.x;
                const right = (ob.x + ob.w) - ent.x;
                const top = ent.y - ob.y;
                const bottom = (ob.y + ob.h) - ent.y;
                const m = Math.min(left, right, top, bottom);
                if (m === left) ent.x = ob.x - r;
                else if (m === right) ent.x = ob.x + ob.w + r;
                else if (m === top) ent.y = ob.y - r;
                else ent.y = ob.y + ob.h + r;
            }
        }
    }
}

/** Check if a point/circle overlaps any obstacle (used for safe enemy spawning). */
export function hitsAnyObstacle(x, y, r, obstacles) {
    if (x < WALL_T + r || x > ROOM_W - WALL_T - r || y < WALL_T + r || y > ROOM_H - WALL_T - r) return true;
    for (const ob of obstacles) {
        const cx = Math.max(ob.x, Math.min(x, ob.x + ob.w));
        const cy = Math.max(ob.y, Math.min(y, ob.y + ob.h));
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r) return true;
    }
    return false;
}

/** Fast Liang-Barsky segment-vs-AABB test for Line-of-Sight & laser beams! */
export function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - rx, (rx + rw) - x1, y1 - ry, (ry + rh) - y1];
    for (let i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-8) {
            if (q[i] < 0) return false;
        } else {
            const r = q[i] / p[i];
            if (p[i] < 0) {
                if (r > t1) return false;
                if (r > t0) t0 = r;
            } else {
                if (r < t0) return false;
                if (r < t1) t1 = r;
            }
        }
    }
    return t0 <= t1;
}

/** Returns true if there is a clear firing Line-of-Sight (solid 'wall' blocks; 'pit' does NOT!). */
export function hasLineOfSight(x1, y1, x2, y2, obstacles) {
    for (const ob of obstacles) {
        if (ob.kind !== 'wall') continue;
        if (segmentIntersectsRect(x1, y1, x2, y2, ob.x, ob.y, ob.w, ob.h)) return false;
    }
    return true;
}

/** Raycast from (x1, y1) along angle for Laser Sentinel beams, stopping at first solid 'wall' or border. */
export function raycastSolidWall(x1, y1, angle, maxLen, obstacles) {
    const steps = 48;
    const dx = Math.cos(angle) * (maxLen / steps);
    const dy = Math.sin(angle) * (maxLen / steps);
    let x = x1, y = y1;
    for (let i = 1; i <= steps; i++) {
        x += dx; y += dy;
        if (x <= WALL_T || x >= ROOM_W - WALL_T || y <= WALL_T || y >= ROOM_H - WALL_T) {
            return { x: Math.max(WALL_T, Math.min(ROOM_W - WALL_T, x)), y: Math.max(WALL_T, Math.min(ROOM_H - WALL_T, y)) };
        }
        for (const ob of obstacles) {
            if (ob.kind !== 'wall') continue;
            if (x >= ob.x && x <= ob.x + ob.w && y >= ob.y && y <= ob.y + ob.h) {
                return { x: x - dx * 0.5, y: y - dy * 0.5 };
            }
        }
    }
    return { x, y };
}

/**
 * Test projectile collision against solid walls & outer border.
 * Returns { hit: true, nx, ny, hitX, hitY } with exact surface normal for crisp Bounce!
 */
export function checkBulletSolidHit(x, y, px, py, r, obstacles) {
    if (x - r < WALL_T) return { hit: true, nx: 1, ny: 0, hitX: WALL_T + r, hitY: y };
    if (x + r > ROOM_W - WALL_T) return { hit: true, nx: -1, ny: 0, hitX: ROOM_W - WALL_T - r, hitY: y };
    if (y - r < WALL_T) return { hit: true, nx: 0, ny: 1, hitX: x, hitY: WALL_T + r };
    if (y + r > ROOM_H - WALL_T) return { hit: true, nx: 0, ny: -1, hitX: x, hitY: ROOM_H - WALL_T - r };

    for (const ob of obstacles) {
        if (ob.kind !== 'wall') continue;
        const cx = Math.max(ob.x, Math.min(x, ob.x + ob.w));
        const cy = Math.max(ob.y, Math.min(y, ob.y + ob.h));
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r * r) {
            // Determine reflection axis from previous position (px, py)
            const prevLeft = px <= ob.x;
            const prevRight = px >= ob.x + ob.w;
            const prevTop = py <= ob.y;
            const prevBottom = py >= ob.y + ob.h;
            if (prevLeft && !prevTop && !prevBottom) return { hit: true, nx: -1, ny: 0, hitX: ob.x - r - 1, hitY: y };
            if (prevRight && !prevTop && !prevBottom) return { hit: true, nx: 1, ny: 0, hitX: ob.x + ob.w + r + 1, hitY: y };
            if (prevTop && !prevLeft && !prevRight) return { hit: true, nx: 0, ny: -1, hitX: x, hitY: ob.y - r - 1 };
            if (prevBottom && !prevLeft && !prevRight) return { hit: true, nx: 0, ny: 1, hitX: x, hitY: ob.y + ob.h + r + 1 };
            if (Math.abs(dx) > Math.abs(dy)) {
                const s = dx >= 0 ? 1 : -1;
                return { hit: true, nx: s, ny: 0, hitX: s > 0 ? ob.x + ob.w + r + 1 : ob.x - r - 1, hitY: y };
            } else {
                const s = dy >= 0 ? 1 : -1;
                return { hit: true, nx: 0, ny: s, hitX: x, hitY: s > 0 ? ob.y + ob.h + r + 1 : ob.y - r - 1 };
            }
        }
    }
    return { hit: false };
}
