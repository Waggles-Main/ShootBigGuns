// Twin-Stick Geometry-Wars × Archero-2 Skill Pool (v5.0).
// Raw Mk-I Starter Ship (NO starting powers, NO starting skill draft).
// Exact 3-Bucket Damage Formula (Attack Power × Main Weapon DMG × Elemental/Aux)
// and Act-Gated Draft Rollers (Level-Up, Valkyrie, Devil). Zero DOM dependencies.

import { makeRng, seededShuffle } from './prng.js';

export const TOTAL_ROOMS = 15; // Rooms 1-5 (Act 1 + Boss 1), 6-10 (Act 2 + Boss 2), 11-15 (Act 3 + Final Boss)

export const RARITIES = {
    fine:      { label: 'Fine',      color: '#2de38b' },
    rare:      { label: 'Rare',      color: '#38a8ff' },
    epic:      { label: 'Epic',      color: '#c06bff' },
    legendary: { label: 'Legendary', color: '#ffd147' },
};

// Raw Mk-I Twin-Stick Ship — starts completely clean with ZERO powers!
export const BASE_SHIP = {
    id: 'mk1_pulse',
    name: 'Mk-I Vector Ship',
    icon: '▲',
    color: '#57f2ff',
    base: {
        atk: 20,
        attackSpeed: 3.4, // crisp twin-stick cadence
        speed: 740,
        pierce: 0,
        blastRadius: 0,
        projectiles: 1,
        size: 4.6,
        critChance: 0.08,
        critMult: 2.0,
        range: 840,
        moveSpeed: 245,
        maxHp: 120,
        pattern: 'pulse',
    },
};

// --- 30 TWIN-STICK ARCHERO-2 SKILLS (4 Clean Buckets: Shot, Element, Aux, Ship) ---
export const SKILLS = [
    // ==================== SHOT GEOMETRY ======================================
    { id: 'front_arrow',     rarity: 'rare',      bucket: 'shot', icon: '⇶',  color: '#57f2ff', max: 2, name: 'Twin Barrels',      arrows: 'FRONT +1 · MAIN DMG ↓',       desc: '+1 parallel forward shot (-15% Main DMG; full elemental procs!).' },
    { id: 'diagonal',        rarity: 'epic',      bucket: 'shot', icon: '⑃',  color: '#c06bff', max: 2, name: 'Diagonal Spread',   arrows: 'DIAGONAL +2',                 desc: 'Fires 2 extra angled streams. Wild with Tracking Eye or Bounce!' },
    { id: 'rear_arrow',      rarity: 'fine',      bucket: 'shot', icon: '⇄',  color: '#57f2ff', max: 1, name: 'Rear Cannon',       arrows: 'BACKWARD +1',                 desc: 'Adds a tail cannon to shred flanking Grunts and Chargers.' },
    { id: 'multishot',       rarity: 'legendary', bucket: 'shot', icon: '⋙',  color: '#ffd147', max: 2, name: 'Multishot Burst',   arrows: 'DOUBLE VOLLEY ↑↑↑↑',          desc: 'Fires an instant echo volley right after every shot (+12% cycle).' },
    { id: 'ricochet',        rarity: 'rare',      bucket: 'shot', icon: '⚡↩', color: '#ffd147', max: 2, name: 'Ricochet',          arrows: 'ENEMY BOUNCE +2',             desc: 'Shots snap to nearby enemies (+2 jumps, 72% DMG, 100% element!).' },
    { id: 'bounce_wall',     rarity: 'fine',      bucket: 'shot', icon: '↩',  color: '#ffe047', max: 2, name: 'Bounce Wall',       arrows: 'WALL BOUNCE +2',              desc: 'Bank shots off room walls & pillars to hit behind Shield Phalanx!' },
    { id: 'piercing',        rarity: 'rare',      bucket: 'shot', icon: '━▶', color: '#8cecff', max: 1, name: 'Rail Pierce',       arrows: 'PIERCE ENEMIES',              desc: 'Shots slice straight through lines of enemies & Snake segments!' },
    { id: 'explosive_shells',rarity: 'rare',      bucket: 'shot', icon: '💥', color: '#ff9d3b', max: 2, name: 'Explosive Shells',  arrows: 'BLAST AOE +56px',             desc: 'Every impact detonates in a neon shockwave that warps the grid!' },
    { id: 'split_shot',      rarity: 'rare',      bucket: 'shot', icon: '✳',  color: '#ff9d3b', max: 1, name: 'Split Shot',        arrows: 'ON-HIT SPLIT ×3',             desc: 'Impacts burst into 3 shrapnel bolts (40% DMG, full elemental procs!).' },
    { id: 'tracking_eye',    rarity: 'epic',      bucket: 'shot', icon: '⌖',  color: '#d96bff', max: 1, name: 'Tracking Eye',      arrows: 'HOMING ↑↑↑↑ · SPD ↓ · DMG ↓', desc: 'Projectiles curve aggressively onto Weavers & flankers (-10% DMG).' },
    { id: 'wall_pierce',     rarity: 'epic',      bucket: 'shot', icon: '◈',  color: '#52ffb8', max: 1, name: 'Phase Rounds',      arrows: 'SHOOT THROUGH COVER',         desc: 'Your shots phase straight through solid pillars while foes stay blocked!' },

    // ==================== ELEMENTS & SUPER EVOLUTIONS ========================
    { id: 'bolt',            rarity: 'rare',      bucket: 'elem', icon: '⚡',  color: '#6ec6ff', max: 1, name: 'Bolt',              arrows: 'CHAIN LIGHTNING ×4',          desc: 'Hits arc lightning to 4 nearby enemies for 35% ATK.' },
    { id: 'super_bolt',      rarity: 'epic',      bucket: 'elem', icon: '⚡⚡', color: '#a3f7ff', max: 1, name: 'Super Bolt',        arrows: 'CHAIN ×8 · +60% BOLT DMG',    desc: 'Lightning arcs to 8 foes with +60% DMG!', requires: 'bolt' },
    { id: 'blaze',           rarity: 'rare',      bucket: 'elem', icon: '🔥', color: '#ff8a3b', max: 1, name: 'Blaze',             arrows: 'IGNITE BURN DOT',             desc: 'Hits ignite enemies for rapid plasma burn over 3s.' },
    { id: 'super_blaze',     rarity: 'epic',      bucket: 'elem', icon: '🔥🔥',color: '#ffb057', max: 1, name: 'Super Blaze',       arrows: 'BURN ×2.4 · EXPLODE ON KILL', desc: 'Burn deals 2.4× damage & burning foes detonate on death!', requires: 'blaze' },
    { id: 'freeze',          rarity: 'rare',      bucket: 'elem', icon: '❄',  color: '#7df5ff', max: 1, name: 'Freeze',            arrows: '1.5s FREEZE + INTERRUPT',     desc: 'Freezes enemies solid for 1.5s, canceling charges & lasers!' },
    { id: 'super_freeze',    rarity: 'epic',      bucket: 'elem', icon: '❄❄', color: '#c2fbff', max: 1, name: 'Super Freeze',      arrows: '2.2s FREEZE · +45% VULN',     desc: 'Longer Freeze; frozen foes take +45% DMG & shatter into shards!', requires: 'freeze' },

    // ==================== AUTONOMOUS ENGINES (ORBS / STRIKES / METEORS / DRONES) ====
    { id: 'bolt_orbs',       rarity: 'fine',      bucket: 'aux',  icon: '◎',  color: '#6ec6ff', max: 2, name: 'Bolt Orbs',         arrows: '+2 SHOCK ORBS',               desc: '2 orbiting lightning orbs shred swarms & shock on contact.' },
    { id: 'fire_orbs',       rarity: 'fine',      bucket: 'aux',  icon: '◎',  color: '#ff8a3b', max: 2, name: 'Fire Orbs',         arrows: '+2 BLAZE ORBS',               desc: '2 orbiting plasma orbs ignite everything in close range.' },
    { id: 'beam_circle',     rarity: 'epic',      bucket: 'aux',  icon: '☼',  color: '#8cecff', max: 1, name: 'Beam Circle',       arrows: '+2 LASER ORBS',               desc: 'Adds 2 Laser Orbs that zap nearby foes with beams!' },
    { id: 'circle_web',      rarity: 'legendary', bucket: 'aux',  icon: '🕸', color: '#ffd147', max: 1, name: 'Circle Web',        arrows: 'ORBS FORM LASER CAGE!',       desc: 'LEGENDARY: All orbiting Orbs (+2 bonus!) link into a spinning laser web!' },
    { id: 'assault_strike',  rarity: 'fine',      bucket: 'aux',  icon: '🗡', color: '#d96bff', max: 2, name: 'Assault Strike',    arrows: 'HOMING SWORD BLADES',         desc: 'Firing & killing launches homing neon Strike Blades.' },
    { id: 'magic_strike',    rarity: 'epic',      bucket: 'aux',  icon: '✨🗡',color: '#e085ff', max: 1, name: 'Magic Strike',      arrows: 'BLADES INHERIT ELEMENTS ×2',  desc: 'Doubles Blades & every hit triggers Bolt/Blaze/Freeze!', requires: 'assault_strike' },
    { id: 'beam_strike',     rarity: 'legendary', bucket: 'aux',  icon: '⚡🗡',color: '#ffd147', max: 1, name: 'Beam Strike',       arrows: 'EVERY BLADE FIRES LASERS!',   desc: 'LEGENDARY: Auto-summons extra Blades that zap targets with lasers!' },
    { id: 'meteor_pursuit',  rarity: 'rare',      bucket: 'aux',  icon: '☄',  color: '#ff8a3b', max: 2, name: 'Meteor Pursuit',    arrows: 'DROP EXPLOSIVE METEORS',      desc: 'Firing & killing calls down grid-warping Meteors from above!' },
    { id: 'super_meteor',    rarity: 'legendary', bucket: 'aux',  icon: '🌠', color: '#ffd147', max: 1, name: 'Super Meteor',      arrows: 'CONTINUOUS DOUBLE METEORS!',  desc: 'LEGENDARY: Rains double giant Meteors every 1.4s!' },
    { id: 'frost_sprite',    rarity: 'fine',      bucket: 'aux',  icon: '🛰', color: '#7df5ff', max: 2, name: 'Wing Drone',        arrows: 'AUTO-AIM WINGMAN',            desc: 'Hovering drone auto-fires chilling bolts at the nearest foe.' },
    { id: 'sprite_king',     rarity: 'legendary', bucket: 'aux',  icon: '👑', color: '#ffd147', max: 1, name: 'Drone Sovereign',   arrows: 'TRACKING LASER KING!',        desc: 'LEGENDARY: Summons the Sovereign Drone firing piercing gold beams!' },

    // ==================== SHIP, TEMPO & TRADE-OFFS ===========================
    { id: 'atk_up',          rarity: 'fine',      bucket: 'body', icon: '⚔',  color: '#ff9d3b', max: 4, name: 'Caliber Boost',     arrows: 'ATK PWR +22%',                desc: '+22% Attack Power (scales Gun, Elements, Orbs, Blades & Meteors!).' },
    { id: 'aspd_up',         rarity: 'fine',      bucket: 'body', icon: '⏩', color: '#52ffb8', max: 4, name: 'Rapid Cyclers',     arrows: 'FIRE RATE +22%',              desc: '+22% Fire Rate for denser neon bullet streams.' },
    { id: 'swift_arrow',     rarity: 'rare',      bucket: 'body', icon: '⚡⏩',color: '#52ffb8', max: 1, name: 'Hyper Gatling',     arrows: 'FIRE RATE +65% · MAIN DMG ↓', desc: '+65% Fire Rate, -20% Main DMG, smaller bolts. Insane proc engine!' },
    { id: 'momentum',        rarity: 'rare',      bucket: 'body', icon: '🔥⏩',color: '#ffd147', max: 1, name: 'Kill Momentum',     arrows: 'COMBO → FIRE RATE ↑↑↑ · ATK ↑',desc: 'Each kill in your combo ramps up to +75% Fire Rate & +35% ATK!' },
    { id: 'slow_field',      rarity: 'epic',      bucket: 'body', icon: '◉',  color: '#7df5ff', max: 1, name: 'Chrono Field',      arrows: 'SLOWS BULLETS & FOES 35%',    desc: 'EPIC: Temporal aura slows nearby enemies & enemy shots 35%!' },
    { id: 'wind_blessing',   rarity: 'epic',      bucket: 'body', icon: '🦋', color: '#52ffb8', max: 1, name: 'Vector Thrusters',  arrows: 'SPD ↑↑ · DODGE +20% · SMALL', desc: 'EPIC: +20% Ship Speed, +20% Dodge chance & 25% smaller hurtbox!' },
    { id: 'giants_strength', rarity: 'epic',      bucket: 'body', icon: '♥⚔', color: '#ff6b8b', max: 1, name: 'Juggernaut Core',   arrows: 'MAX HP +30% · ATK +22% · SPD ↓',desc: 'EPIC: +30% Max HP (heals +30%), +22% ATK, -10% Ship Speed.' },
    { id: 'hp_boost',        rarity: 'fine',      bucket: 'body', icon: '♥',  color: '#ff527a', max: 3, name: 'Hull Plating',      arrows: 'MAX HP +20% + HEAL',          desc: '+20% Max HP and immediately restores 30% HP.' },
    { id: 'sacred_shield',   rarity: 'legendary', bucket: 'body', icon: '🛡', color: '#ffd147', max: 1, name: 'Aegis Shield',      arrows: 'BLOCKS 1 HIT EVERY ROOM!',    desc: 'LEGENDARY: Generates an energy Shield every room (blocks 1 hit)!' },
    { id: 'revive',          rarity: 'epic',      bucket: 'body', icon: '✦',  color: '#ffd147', max: 1, name: 'Second Wind',       arrows: 'REVIVE ONCE AT FULL HP',      desc: 'EPIC: Upon lethal hit, revive once at 100% HP & wipe all bullets!' },
];

export const SKILL_MAP = Object.fromEntries(SKILLS.map(s => [s.id, s]));

export function getSkillDef(id) { return SKILL_MAP[id] || null; }

/**
 * Exact 3-Bucket Twin-Stick Stat & Damage Compiler!
 * Bucket 1: atkPower      — scales Main Gun + ALL Elements, Orbs, Strikes, Meteors, Drones
 * Bucket 2: mainDmgMult   — scales ONLY main projectile damage (trade-offs don't nerf Elements!)
 * Bucket 3: attackSpeed   — additive % with trade-off multipliers
 */
export function computeHeroStats(skillCounts = {}) {
    const b = BASE_SHIP.base;
    const c = (id) => skillCounts[id] || 0;

    // Bucket 1: Global Attack Power
    const atkPct = Math.max(0.5, 1.0 + c('atk_up') * 0.22 + c('giants_strength') * 0.22);
    const atkPower = b.atk * atkPct;

    // Bucket 2: Main Weapon Projectile Multiplier
    let mainDmgMult = 1.0;
    if (c('front_arrow')) mainDmgMult *= Math.pow(0.85, c('front_arrow'));
    if (c('swift_arrow')) mainDmgMult *= 0.80;
    if (c('tracking_eye')) mainDmgMult *= 0.90;

    // Bucket 3: Fire Rate
    const asPct = 1.0 + c('aspd_up') * 0.22 + (c('swift_arrow') ? 0.65 : 0);
    const multishotPenalty = c('multishot') ? Math.pow(0.89, c('multishot')) : 1.0;
    const attackSpeed = Math.max(1.0, Math.min(14.0, b.attackSpeed * asPct * multishotPenalty));

    // Max HP & Movement
    const maxHpMult = 1.0 + c('hp_boost') * 0.20 + (c('giants_strength') ? 0.30 : 0);
    const maxHp = Math.round(b.maxHp * maxHpMult);
    const moveSpeed = Math.round(b.moveSpeed * (1 + (c('wind_blessing') ? 0.20 : 0) - (c('giants_strength') ? 0.10 : 0)));
    const hurtbox = c('wind_blessing') ? 6 : 8;
    const dodge = c('wind_blessing') ? 0.20 : 0;

    const blastRadius = c('explosive_shells') > 0 ? 44 + c('explosive_shells') * 22 : 0;
    const pattern = c('piercing') ? 'beam' : blastRadius > 0 ? 'cannon' : 'pulse';

    return {
        ship: BASE_SHIP,
        atkPower,
        mainBulletDmg: atkPower * mainDmgMult,
        attackSpeed,
        projSpeed: b.speed * (c('tracking_eye') ? 0.72 : 1.0),
        projSize: b.size * (c('swift_arrow') ? 0.80 : 1.0) + (blastRadius > 0 ? 1.2 : 0),
        range: b.range,
        critChance: b.critChance,
        critMult: b.critMult,
        blastRadius,
        pattern,

        // Shot Geometry
        frontShots: b.projectiles + c('front_arrow'),
        diagonalPairs: c('diagonal'),
        rearShots: c('rear_arrow'),
        multishot: c('multishot'),
        ricochet: c('ricochet') * 2,
        wallBounces: c('bounce_wall') * 2,
        pierce: b.pierce + (c('piercing') ? 6 : 0),
        splitShot: c('split_shot') > 0,
        homing: c('tracking_eye') ? 7.5 : 0,
        wallPierce: c('wall_pierce') > 0,

        // Elements
        bolt: c('bolt') > 0 || c('super_bolt') > 0,
        superBolt: c('super_bolt') > 0,
        blaze: c('blaze') > 0 || c('super_blaze') > 0,
        superBlaze: c('super_blaze') > 0,
        freeze: c('freeze') > 0 || c('super_freeze') > 0,
        superFreeze: c('super_freeze') > 0,

        // Autonomous Engines
        boltOrbs: c('bolt_orbs') * 2,
        fireOrbs: c('fire_orbs') * 2,
        beamCircle: c('beam_circle') > 0,
        circleWeb: c('circle_web') > 0,
        strikes: c('assault_strike') + (c('beam_strike') ? 1 : 0),
        magicStrike: c('magic_strike') > 0,
        beamStrike: c('beam_strike') > 0,
        meteors: c('meteor_pursuit') + (c('super_meteor') ? 1 : 0),
        superMeteor: c('super_meteor') > 0,
        frostSprites: c('frost_sprite'),
        spriteKing: c('sprite_king') > 0,

        // Ship & Tempo
        maxHp,
        moveSpeed,
        hurtbox,
        dodge,
        momentum: c('momentum') > 0,
        slowField: c('slow_field') > 0,
        sacredShield: c('sacred_shield') > 0,
        hasRevive: c('revive') > 0,
    };
}

/**
 * Roll 3 Act-Gated Draft Choices (Rooms 1-5 = Act 1, 6-10 = Act 2, 11-15 = Act 3).
 * mode: 'levelup' | 'valkyrie' | 'devil'
 */
export function rollSkillDraft(seed, key, roomIndex, skillCounts = {}, mode = 'levelup') {
    const rng = makeRng(seed, 'skill', key);
    const act = roomIndex <= 5 ? 1 : roomIndex <= 10 ? 2 : 3;

    let allowed;
    if (mode === 'devil') {
        allowed = act === 1 ? ['epic', 'legendary'] : ['legendary'];
    } else if (mode === 'valkyrie') {
        allowed = act === 1 ? ['rare', 'epic'] : ['epic', 'legendary'];
    } else {
        allowed = act === 1 ? ['fine', 'rare'] : act === 2 ? ['fine', 'rare', 'epic'] : ['rare', 'epic', 'legendary'];
    }
    const allowedSet = new Set(allowed);

    const eligible = SKILLS.filter(sk => {
        if (!allowedSet.has(sk.rarity)) return false;
        if ((skillCounts[sk.id] || 0) >= sk.max) return false;
        if (sk.requires && !(skillCounts[sk.requires] > 0)) return false;
        return true;
    });

    const pool = eligible.length >= 3 ? eligible : SKILLS.filter(sk => (skillCounts[sk.id] || 0) < sk.max);

    if (mode === 'devil') {
        const shuf = seededShuffle(pool, rng);
        return [shuf[0] || SKILLS[0]];
    }

    const shuf = seededShuffle(pool, rng);
    const picked = [];
    const usedBuckets = new Set();
    for (const sk of shuf) {
        if (picked.length >= 3) break;
        if (!usedBuckets.has(sk.bucket) || picked.length === 2) {
            picked.push(sk);
            usedBuckets.add(sk.bucket);
        }
    }
    for (const sk of shuf) {
        if (picked.length >= 3) break;
        if (!picked.includes(sk)) picked.push(sk);
    }
    return picked;
}
