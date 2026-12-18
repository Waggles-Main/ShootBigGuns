// Deterministic seeded PRNG, Daily helpers, and Shareable #gun= Blueprint codec.
// Zero DOM dependencies.

export function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16; h = Math.imul(h, 2246822507);
    h ^= h >>> 13; h = Math.imul(h, 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
}

export function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function makeRng(...parts) {
    return mulberry32(hashString(parts.join('|')));
}

export function randomFor(...parts) {
    return makeRng(...parts)();
}

export function seededShuffle(array, rng) {
    const a = array.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export function pickWeighted(items, weightFn, rng) {
    let total = 0;
    for (const it of items) total += Math.max(0, weightFn(it));
    if (total <= 0) return items[0] || null;
    let roll = rng() * total;
    for (const it of items) {
        roll -= Math.max(0, weightFn(it));
        if (roll <= 0) return it;
    }
    return items[items.length - 1];
}

export const DAILY_EPOCH = '2026-12-18';

export function dateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function dayIndex(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function dailyNumber(key = dateKey()) {
    return Math.max(1, dayIndex(key) - dayIndex(DAILY_EPOCH) + 1);
}

export function dailySeed(key = dateKey()) {
    return `sbg-daily-${key}`;
}

export function newFreeSeed() {
    const n = Math.floor(Math.random() * 2176782336);
    return `sbg-${n.toString(36).padStart(6, '0')}`;
}

// Compact URL-safe Blueprint codec so players can share clickable "#gun=..." test-fire links.
export function encodeGunBlueprint(slots, chassisId = 'vanguard') {
    const compact = {
        c: chassisId,
        s: slots.map(sl => sl ? {
            i: sl.id,
            t: sl.tier || 1,
            k: sl.sockets || 1,
            o: sl.overclocked ? 1 : 0,
            a: (sl.augments || []).map(a => ({ i: a.id, r: a.rarity, p: a.purified ? 1 : 0 })),
        } : null),
    };
    const json = JSON.stringify(compact);
    if (typeof btoa === 'function') {
        return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return Buffer.from(json, 'utf8').toString('base64url');
}

export function decodeGunBlueprint(code) {
    try {
        let json;
        if (typeof atob === 'function') {
            const pad = code.length % 4 ? '='.repeat(4 - (code.length % 4)) : '';
            const b64 = code.replace(/-/g, '+').replace(/_/g, '/') + pad;
            json = decodeURIComponent(escape(atob(b64)));
        } else {
            json = Buffer.from(code, 'base64url').toString('utf8');
        }
        const data = JSON.parse(json);
        if (!data || !Array.isArray(data.s) || data.s.length !== 6) return null;
        return {
            chassisId: data.c || 'vanguard',
            slots: data.s.map(sl => sl ? {
                id: sl.i,
                tier: sl.t || 1,
                sockets: sl.k || 1,
                overclocked: !!sl.o,
                augments: Array.isArray(sl.a) ? sl.a.map(a => ({ id: a.i, rarity: a.r || 'common', purified: !!a.p })) : [],
            } : null),
        };
    } catch {
        return null;
    }
}
