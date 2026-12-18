// Pure 3x3 Tactical Rig Compiler, Vertical Column Resonance Detector,
// Archero-2 Multi-Bucket Damage Calculator, 216-Permutation Auto-Aligner,
// and Live Draft Previewer. Zero DOM dependencies — verified by node --test.

import { GRID_ROWS, GRID_COLS, TAGS, getCardDef } from './catalog.js';

export const LEVEL_MULT = { 1: 1.0, 2: 1.28, 3: 1.62 };
export const STAMP_MULT = { gold: 1.35, devil: 1.55 };

export function makeCell(id, level = 1, stamp = null) {
    const def = getCardDef(id);
    if (!def) return null;
    return { id: def.id, level: Math.min(3, Math.max(1, level)), stamp };
}

export function cloneGrid(grid) {
    return Array.from({ length: GRID_ROWS }, (_, r) =>
        Array.from({ length: GRID_COLS }, (_, c) => {
            const cell = grid?.[r]?.[c];
            return cell ? { id: cell.id, level: cell.level || 1, stamp: cell.stamp || null } : null;
        })
    );
}

/** Find if a card ID is already mounted in its row (returns { row, col } or null). */
export function findCardInGrid(grid, cardId) {
    for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
            if (grid[r]?.[c]?.id === cardId) return { row: r, col: c };
        }
    }
    return null;
}

/**
 * Compile the 3x3 Tactical Rig!
 * - Row 0 (GUN): Weapons + Flight/On-Hit Modifiers (Archero-2 3-bucket math + Col 1/2/3 identity)
 * - Row 1 (SHIP): Movement, Recoil-Surf, Stand-Strong, Dash, Body/Defense
 * - Row 2 (AUX): Circling Orbs + Web, Flying Strikes + Beams, Meteors, Drones, Fields
 * - Vertical Columns (0, 1, 2): 2 matching tags = Resonant Column (Col2 evolution);
 *   3 matching tags = Overdrive Column (Col3 capstone)!
 */
export function compileRig(grid, metaBonuses = {}, devilCurses = []) {
    const g = cloneGrid(grid);
    const ordnanceRank = metaBonuses.ordnance || 0;

    // 1. Detect Vertical Column Resonances (Col 0, 1, 2) & Full Row Bonuses
    const columns = [];
    const activeTagTier = { bolt: 0, blaze: 0, frost: 0, kinetic: 0, void: 0 };
    const cellBonus = [
        [1, 1, 1],
        [1, 1, 1],
        [1, 1, 1],
    ];

    for (let c = 0; c < GRID_COLS; c++) {
        const tagCells = {};
        for (let r = 0; r < GRID_ROWS; r++) {
            const cell = g[r][c];
            if (!cell) continue;
            const def = getCardDef(cell.id);
            if (!def) continue;
            if (!tagCells[def.tag]) tagCells[def.tag] = [];
            tagCells[def.tag].push(r);
        }
        let bestTag = null;
        let bestRows = [];
        for (const [t, rows] of Object.entries(tagCells)) {
            if (rows.length >= 2 && rows.length > bestRows.length) {
                bestTag = t;
                bestRows = rows;
            }
        }
        if (bestTag) {
            const tier = bestRows.length >= 3 ? 3 : 2;
            activeTagTier[bestTag] = Math.max(activeTagTier[bestTag], tier);
            const mult = tier === 3 ? 1.45 : 1.22;
            for (const r of bestRows) cellBonus[r][c] *= mult;
            columns.push({
                col: c,
                tag: bestTag,
                tier,
                rows: bestRows,
                label: tier === 3 ? TAGS[bestTag].col3 : TAGS[bestTag].col2,
                color: TAGS[bestTag].color,
            });
        }
    }

    const rowFull = [0, 1, 2].map(r => g[r].every(Boolean));
    for (let r = 0; r < GRID_ROWS; r++) {
        if (rowFull[r]) {
            for (let c = 0; c < GRID_COLS; c++) cellBonus[r][c] *= 1.15;
        }
    }

    const cellPower = (r, c) => {
        const cell = g[r][c];
        if (!cell) return 1;
        const lv = LEVEL_MULT[cell.level || 1] || 1;
        const st = cell.stamp ? (STAMP_MULT[cell.stamp] || 1) : 1;
        return lv * st * cellBonus[r][c];
    };

    // 2. Global Archero-2 Attack Power Bucket (affects Gun, Orbs, Strikes, Meteors, Drones, Elements!)
    let atkMult = 1 + ordnanceRank * 0.05;
    let bonusCrit = ordnanceRank * 0.02;

    // 3. Compile Row 1 (SHIP / MOVEMENT)
    const ship = {
        moveSpeedPct: 0,
        dashCdr: 0,
        shieldCdr: 0,
        evasion: 0,
        hurtboxScale: 1.0,
        bonusHull: 0,
        vampKills: 0,
        unboundRecoil: activeTagTier.kinetic >= 2,
        recoilExhaust: activeTagTier.kinetic >= 2 ? 0.85 : 0,
        recoilRam: activeTagTier.kinetic >= 2,
        standStrong: 0,
        fieryTrail: 0,
        dashGust: 0,
        dashClone: 0,
        reflectMail: 0,
        revive: 0,
        knockbackPct: activeTagTier.kinetic >= 2 ? 0.55 : 0,
        wallSlamMult: activeTagTier.kinetic >= 2 ? 2.0 : 1.0,
    };

    for (let c = 0; c < GRID_COLS; c++) {
        const cell = g[1][c];
        if (!cell) continue;
        const def = getCardDef(cell.id);
        if (!def?.ship) continue;
        const pw = cellPower(1, c);
        const s = def.ship;
        // Column identity on Row 1: Col 0 = Dash/Speed, Col 1 = Shield/Synergy, Col 2 = Body/Nova Power
        const colSpd = c === 0 ? 1.15 : 1.0;
        const colPow = c === 2 ? 1.20 : (c === 1 ? 1.12 : 1.0);

        if (s.moveSpeedPct) ship.moveSpeedPct += s.moveSpeedPct * (s.moveSpeedPct > 0 ? pw * colSpd : 1);
        if (s.dashCdr) ship.dashCdr = Math.min(0.62, ship.dashCdr + s.dashCdr * (0.75 + 0.25 * pw) * colSpd);
        if (s.shieldCdr) ship.shieldCdr = Math.min(0.65, ship.shieldCdr + s.shieldCdr * (0.75 + 0.25 * pw) * colPow);
        if (s.evasion) ship.evasion = Math.min(0.45, ship.evasion + s.evasion * (0.8 + 0.2 * pw));
        if (s.hurtboxScale) ship.hurtboxScale = Math.min(ship.hurtboxScale, s.hurtboxScale);
        if (s.bonusHull) ship.bonusHull += s.bonusHull;
        if (s.atkPct) atkMult += s.atkPct * pw;
        if (s.vampKills) {
            const k = Math.max(12, Math.round(s.vampKills / (0.8 + 0.2 * pw)));
            ship.vampKills = ship.vampKills ? Math.min(ship.vampKills, k) : k;
        }
        if (s.unboundRecoil) ship.unboundRecoil = true;
        if (s.recoilExhaust) ship.recoilExhaust += s.recoilExhaust * pw * colPow;
        if (s.recoilRam) ship.recoilRam = true;
        if (s.standStrong) ship.standStrong += s.standStrong * pw * colPow;
        if (s.fieryTrail) ship.fieryTrail += s.fieryTrail * pw * colPow;
        if (s.dashGust) ship.dashGust += s.dashGust * pw * colPow;
        if (s.dashClone) ship.dashClone += s.dashClone * pw;
        if (s.reflectMail) ship.reflectMail += s.reflectMail * pw * colPow;
        if (s.revive) ship.revive += s.revive;
        if (s.knockbackPct) ship.knockbackPct += s.knockbackPct * pw;
    }

    // 4. Compile Row 0 (GUN — Flexible Left -> Right!)
    const gunMods = [];
    const gunWeapons = [];
    for (let c = 0; c < GRID_COLS; c++) {
        const cell = g[0][c];
        if (!cell) continue;
        const def = getCardDef(cell.id);
        if (!def) continue;
        const pw = cellPower(0, c);
        if (def.isWeapon) gunWeapons.push({ col: c, cell, def, pw });
        else if (def.mod) gunMods.push({ col: c, cell, def, pw });
    }
    // Safety fallback if player ever removes all weapons from Row 0
    if (!gunWeapons.length) {
        const fallback = getCardDef('pulse_rifle');
        gunWeapons.push({ col: 0, cell: { id: 'pulse_rifle', level: 1 }, def: fallback, pw: 1.0 });
    }

    const channels = gunWeapons.map(({ col, cell, def, pw }) => {
        const st = def.weapon;
        // Column position bonuses on Row 0: Col 0 Breech (+15% ROF), Col 1 Core (+8% Crit), Col 2 Muzzle (+20% DMG/Size)
        const breechRof = col === 0 ? 1.15 : 1.0;
        const coreCrit = col === 1 ? 0.08 : 0;
        const muzzleDmg = col === 2 ? 1.20 : 1.0;
        const muzzleSize = col === 2 ? 1.22 : 1.0;

        const ch = {
            row: 0,
            col,
            id: def.id,
            name: def.name,
            short: def.short,
            color: def.color,
            pattern: st.pattern,
            level: cell.level || 1,
            baseAtk: st.damage * pw * muzzleDmg,
            mainDmgMult: 1.0,
            fireRatePct: 0,
            fireRateBase: st.fireRate * breechRof,
            projectiles: st.projectiles,
            speed: st.speed,
            spread: st.spread,
            pierce: st.pierce || 0,
            bounces: 0,
            bounceRamp: 0,
            splitMid: false,
            homing: 0,
            chains: 0,
            chainRange: 210,
            boltDmg: 0,
            burnDmg: 0,
            frostPower: 0,
            echoCount: 0,
            echoDmgRatio: 0.90,
            size: st.size * muzzleSize,
            critChance: Math.min(0.90, st.critChance + bonusCrit + coreCrit),
            critMult: st.critMult,
            knockback: (st.knockback || 35) * (1 + ship.knockbackPct) * muzzleSize,
            recoil: st.recoil || 12,
            range: st.range || 760,
        };

        // Apply Row 0 Modifiers strictly Left -> Right!
        // Placing a Modifier to the LEFT of a Gun grants +12% sequencing synergy!
        for (const m of gunMods) {
            const md = m.def.mod;
            const seqBonus = m.col < col ? 1.12 : 1.0;
            const mp = m.pw * seqBonus;
            if (md.addProjectiles) ch.projectiles += md.addProjectiles + (m.cell.level >= 3 ? 1 : 0);
            if (md.multMainDmg) ch.mainDmgMult *= md.multMainDmg;
            if (md.addSpread) ch.spread += md.addSpread;
            if (md.addFireRatePct) ch.fireRatePct += md.addFireRatePct * (md.addFireRatePct > 0 ? mp : 1);
            if (md.multSize) ch.size *= md.multSize;
            if (md.bounces) ch.bounces += Math.round(md.bounces * (0.8 + 0.2 * mp));
            if (md.bounceRamp) ch.bounceRamp += md.bounceRamp * mp;
            if (md.addPierce) ch.pierce += Math.round(md.addPierce * (m.cell.level >= 2 ? 2 : 1));
            if (md.splitMid) ch.splitMid = true;
            if (md.addHoming) ch.homing += md.addHoming * (0.85 + 0.15 * mp);
            if (md.multSpeed) ch.speed *= md.multSpeed;
            if (md.chains) ch.chains += md.chains + (activeTagTier.bolt >= 2 ? 3 : 0);
            if (md.chainRange) ch.chainRange = Math.max(ch.chainRange, md.chainRange + (activeTagTier.bolt >= 2 ? 60 : 0));
            if (md.boltDmg) ch.boltDmg += md.boltDmg * mp * (activeTagTier.bolt >= 2 ? 1.40 : 1.0);
            if (md.burnDmg) ch.burnDmg += md.burnDmg * mp * (activeTagTier.blaze >= 2 ? 1.60 : 1.0);
            if (md.frostPower) ch.frostPower += md.frostPower * mp;
            if (md.echoCount) { ch.echoCount += md.echoCount; ch.echoDmgRatio = md.echoDmgRatio || 0.90; }
        }

        // Apply global Attack Power bucket!
        ch.damage = ch.baseAtk * atkMult * ch.mainDmgMult;
        ch.elementalAtk = ch.baseAtk * atkMult; // Archero 2 rule: elemental/proc scaling ignores main-bullet trade-off penalties!
        ch.fireRate = Math.max(0.35, Math.min(20, ch.fireRateBase * Math.max(0.45, 1 + ch.fireRatePct)));
        ch.projectiles = Math.max(1, Math.min(20, Math.round(ch.projectiles)));
        ch.size = Math.max(3, Math.min(22, ch.size));
        return ch;
    });

    // 5. Compile Row 2 (AUX / SWARM — Orbs, Strikes, Meteors, Drones, Fields!)
    const primaryAtk = channels[0].elementalAtk;
    const aux = {
        power: primaryAtk,
        orbs: 0,
        orbElement: null,
        orbLasers: false,
        orbWeb: false,
        orbDmgMult: 1.0,
        strikes: 0,
        strikeDouble: false,
        strikeBeams: false,
        strikeDmgMult: 1.0,
        magicBridge: activeTagTier.void >= 2, // Row 3 Aux inherits Row 1 Bolt/Blaze/Frost!
        meteors: 0,
        superMeteor: false,
        drones: 0,
        droneElement: 'frost',
        spriteKing: false,
        droneDmgMult: 1.0,
        slowField: 0,
        vulnField: 0,
        speedMult: 1.0,
        radiusMult: 1.0,
    };

    for (let c = 0; c < GRID_COLS; c++) {
        const cell = g[2][c];
        if (!cell) continue;
        const def = getCardDef(cell.id);
        if (!def?.aux) continue;
        const pw = cellPower(2, c);
        const a = def.aux;
        // Column identity on Row 2: Col 0 Trigger Speed, Col 1 Aux DMG, Col 2 AoE/Web Radius
        if (c === 0) aux.speedMult *= 1.18;
        if (c === 1) { aux.orbDmgMult *= 1.20; aux.strikeDmgMult *= 1.20; aux.droneDmgMult *= 1.20; }
        if (c === 2) aux.radiusMult *= 1.25;

        if (a.orbs) aux.orbs += a.orbs;
        if (a.orbElement) aux.orbElement = a.orbElement;
        if (a.orbLasers) aux.orbLasers = true;
        if (a.orbWeb) aux.orbWeb = true;
        if (a.orbDmgPct) aux.orbDmgMult += a.orbDmgPct * pw;
        if (a.strikes) aux.strikes += a.strikes * pw;
        if (a.strikeDouble) aux.strikeDouble = true;
        if (a.strikeBeams) aux.strikeBeams = true;
        if (a.strikeDmgPct) aux.strikeDmgMult += a.strikeDmgPct * pw;
        if (a.meteors) aux.meteors += a.meteors * pw;
        if (a.superMeteor) aux.superMeteor = true;
        if (a.drones) aux.drones += a.drones;
        if (a.droneElement) aux.droneElement = a.droneElement;
        if (a.spriteKing) aux.spriteKing = true;
        if (a.droneDmgPct) aux.droneDmgMult += a.droneDmgPct * pw;
        if (a.slowField) aux.slowField = Math.max(aux.slowField, 0.35 * (0.85 + 0.15 * pw));
        if (a.vulnField) aux.vulnField += a.vulnField * pw;
    }

    // 6. Estimate Combined Rig DPS (Gun + Aux) & Caliber
    const dps = estimateRigDps(channels, aux, activeTagTier);
    const caliber = caliberForDps(dps.single);

    return {
        grid: g,
        channels,
        ship,
        aux,
        columns,
        rowFull,
        activeTagTier,
        atkMult,
        devilCurses: [...(devilCurses || [])],
        dps,
        caliber,
    };
}

export function estimateRigDps(channels, aux, activeTagTier) {
    let gunSingle = 0;
    let gunSwarm = 0;
    let projPerSec = 0;
    const byRow = [0, 0, 0];

    for (const c of channels) {
        const critAvg = 1 + c.critChance * (c.critMult - 1);
        const echoMult = 1 + c.echoCount * c.echoDmgRatio;
        const splitMult = c.splitMid ? 1.85 : 1;
        const bulletShot = c.damage * c.projectiles * critAvg * echoMult * splitMult;
        const elemProc = c.elementalAtk * (c.boltDmg * 0.9 + c.burnDmg * 0.7 + c.frostPower * 0.35) * c.projectiles * echoMult * (c.splitMid ? 2.2 : 1);
        const sDps = (bulletShot + elemProc) * c.fireRate;
        const aoe = 1 + Math.min(2.2, c.pierce * 0.3) + Math.min(2.0, c.chains * 0.35) + Math.min(1.4, c.bounces * 0.35);
        gunSingle += sDps;
        gunSwarm += sDps * aoe;
        projPerSec += c.projectiles * echoMult * (c.splitMid ? 3 : 1) * c.fireRate;
    }
    byRow[0] = Math.round(gunSingle);

    let auxDps = 0;
    const ap = aux.power * aux.speedMult;
    if (aux.orbs > 0) auxDps += ap * aux.orbs * (aux.orbWeb ? 1.8 : 0.9) * aux.orbDmgMult + (aux.orbLasers ? ap * 2.2 : 0);
    if (aux.strikes > 0) auxDps += ap * aux.strikes * (aux.strikeDouble ? 2 : 1) * (aux.strikeBeams ? 2.4 : 1.1) * aux.strikeDmgMult;
    if (aux.meteors > 0) auxDps += ap * aux.meteors * (aux.superMeteor ? 3.0 : 1.4);
    if (aux.drones > 0) auxDps += ap * aux.drones * (aux.spriteKing ? 2.6 : 1.1) * aux.droneDmgMult;
    if (aux.vulnField > 0) gunSingle *= (1 + aux.vulnField * 0.5);
    if (activeTagTier.bolt >= 3) auxDps *= 1.35;
    if (activeTagTier.blaze >= 3) gunSwarm *= 1.35;
    byRow[2] = Math.round(auxDps);

    return {
        single: Math.round(gunSingle + auxDps),
        swarm: Math.round(gunSwarm + auxDps * 1.45),
        projPerSec: Math.round(projPerSec * 10) / 10,
        byRow,
    };
}

export function caliberForDps(dps) {
    if (dps >= 3200) return { label: 'OMEGA GAME-BREAKER',   tier: 6, color: '#ff527a' };
    if (dps >= 1500) return { label: 'MK-V ORBITAL TITAN',   tier: 5, color: '#ffd147' };
    if (dps >= 700)  return { label: 'MK-IV SIEGE MATRIX',   tier: 4, color: '#d96bff' };
    if (dps >= 320)  return { label: 'MK-III ASSAULT RIG',   tier: 3, color: '#38a8ff' };
    if (dps >= 150)  return { label: 'MK-II VECTOR FRAME',   tier: 2, color: '#52ffb8' };
    return { label: 'MK-I SCOUT CHASSIS', tier: 1, color: '#8ea8b3' };
}

/**
 * 1-Tap 216-Permutation Auto-Aligner!
 * Tests every possible column permutation across all 3 rows (6 * 6 * 6 = 216, <1.5ms)
 * to maximize Vertical Column Resonances + Horizontal Gun Sequencing!
 */
const PERMS3 = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
];

export function autoAlignRig(grid, metaBonuses = {}, devilCurses = []) {
    const base = cloneGrid(grid);
    let best = base;
    let bestScore = -1;

    for (const p0 of PERMS3) {
        const r0 = [base[0][p0[0]], base[0][p0[1]], base[0][p0[2]]];
        for (const p1 of PERMS3) {
            const r1 = [base[1][p1[0]], base[1][p1[1]], base[1][p1[2]]];
            for (const p2 of PERMS3) {
                const r2 = [base[2][p2[0]], base[2][p2[1]], base[2][p2[2]]];
                const candidate = [r0, r1, r2];
                const c = compileRig(candidate, metaBonuses, devilCurses);
                const colBonus = c.columns.reduce((s, col) => s + (col.tier === 3 ? 500 : 180), 0);
                const score = c.dps.single + c.dps.swarm * 0.2 + colBonus;
                if (score > bestScore) {
                    bestScore = score;
                    best = candidate;
                }
            }
        }
    }
    return best;
}

/** Preview exact DPS & Column Link gain if the player drafts a given card! */
export function previewDraftCard(grid, cardId, stamp = null, metaBonuses = {}, devilCurses = []) {
    const def = getCardDef(cardId);
    if (!def) return { before: 0, after: 0, pct: 0, mode: 'new', colSynergy: false };
    const beforeComp = compileRig(grid, metaBonuses, devilCurses);
    const clone = cloneGrid(grid);
    const existing = findCardInGrid(clone, cardId);
    let mode = 'new';

    if (existing) {
        mode = 'upgrade';
        clone[existing.row][existing.col].level = Math.min(3, (clone[existing.row][existing.col].level || 1) + 1);
        if (stamp) clone[existing.row][existing.col].stamp = stamp;
    } else {
        const emptyCol = clone[def.row].findIndex(x => x === null);
        if (emptyCol >= 0) {
            clone[def.row][emptyCol] = makeCell(cardId, 1, stamp);
        } else {
            mode = 'replace';
            // Preview replacing the lowest-level cell in that row
            let lowIdx = 0;
            for (let c = 1; c < GRID_COLS; c++) {
                if ((clone[def.row][c]?.level || 1) < (clone[def.row][lowIdx]?.level || 1)) lowIdx = c;
            }
            clone[def.row][lowIdx] = makeCell(cardId, 1, stamp);
        }
    }
    const aligned = autoAlignRig(clone, metaBonuses, devilCurses);
    const afterComp = compileRig(aligned, metaBonuses, devilCurses);
    const pct = beforeComp.dps.single > 0
        ? Math.round(((afterComp.dps.single - beforeComp.dps.single) / beforeComp.dps.single) * 100)
        : 100;
    return {
        before: beforeComp.dps.single,
        after: afterComp.dps.single,
        pct,
        mode,
        newColLinks: afterComp.columns.length - beforeComp.columns.length,
    };
}
