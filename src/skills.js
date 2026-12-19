// Archero-2 Reverse-Engineered Weapon Archetypes, 28 Skills, Exact 3-Bucket
// Damage Formula (Attack Power × Main Weapon DMG × Elemental/Aux), and
// Pacing Draft Rollers (Level-Up, Valkyrie, Angel, Devil). Zero DOM dependencies.

import { makeRng, seededShuffle } from './prng.js';

export const TOTAL_ROOMS = 15; // Rooms 1-5 (Act 1 + Boss 1), 6-10 (Act 2 + Boss 2), 11-15 (Act 3 + Final Boss)

export const RARITIES = {
    fine:      { label: 'Fine',      color: '#2de38b' },
    rare:      { label: 'Rare',      color: '#38a8ff' },
    epic:      { label: 'Epic',      color: '#c06bff' },
    legendary: { label: 'Legendary', color: '#ffd147' },
};

// --- 3 SIGNATURE STARTING WEAPONS (Archero 2 Archetypes) ---------------------
export const WEAPONS = [
    {
        id: 'beam_staff',
        name: 'Oracle Beam Staff',
        short: 'BEAM STAFF',
        icon: '━▶',
        color: '#57f2ff',
        tagline: 'Piercing Energy Beam · Loves Tracking Eye & Diagonal',
        desc: 'Fires sleek piercing laser bolts that cleave lines of foes. Breaks the game with Tracking Eye + Diagonal + Super Bolt.',
        base: {
            atk: 26,
            attackSpeed: 1.45, // shots/sec
            speed: 740,
            pierce: 4,
            blastRadius: 0,
            projectiles: 1,
            size: 5.5,
            critChance: 0.12,
            critMult: 2.0,
            range: 860,
            moveSpeed: 235,
            maxHp: 120,
            pattern: 'beam',
        },
    },
    {
        id: 'dragon_cannon',
        name: 'Dragon Crossbow',
        short: 'CROSSBOW',
        icon: '💥',
        color: '#ff9d3b',
        tagline: 'Explosive Heavy Shells · Loves Ricochet, Split & Meteors',
        desc: 'Heavy shots detonate in a 68px fiery blast on impact. Breaks the game with Ricochet + Split Shot + Super Blaze.',
        base: {
            atk: 34,
            attackSpeed: 1.20,
            speed: 640,
            pierce: 0,
            blastRadius: 68,
            projectiles: 1,
            size: 6.5,
            critChance: 0.16,
            critMult: 2.1,
            range: 820,
            moveSpeed: 230,
            maxHp: 130,
            pattern: 'cannon',
        },
    },
    {
        id: 'griffin_claws',
        name: 'Griffin Twin Claws',
        short: 'TWIN CLAWS',
        icon: '⑂',
        color: '#52ffb8',
        tagline: 'High-Speed Twin Fury · Loves Orbs, Circle Web & Strikes',
        desc: 'Blistering twin bursts with +25% bonus Crit up close! Breaks the game with Circling Orbs + Circle Web + Strikes.',
        base: {
            atk: 17,
            attackSpeed: 2.10,
            speed: 690,
            pierce: 0,
            blastRadius: 0,
            projectiles: 2,
            size: 4.5,
            critChance: 0.18,
            critMult: 2.0,
            range: 520,
            moveSpeed: 255,
            maxHp: 125,
            pattern: 'claw',
            closeCritBonus: 0.25,
        },
    },
];

// --- 28 ARCHERO-2 SKILLS (4 Clean Buckets: Shot, Element, Aux, Body/Tempo) ---
export const SKILLS = [
    // ==================== SHOT GEOMETRY ======================================
    { id: 'front_arrow',   rarity: 'rare',      bucket: 'shot', icon: '⇶', color: '#57f2ff', max: 2, name: 'Front Shot +1',    arrows: 'FRONT +1 · MAIN DMG ↓',       desc: '+1 parallel forward shot (-15% Main DMG; full elemental procs!).' },
    { id: 'diagonal',      rarity: 'epic',      bucket: 'shot', icon: '⑃', color: '#c06bff', max: 2, name: 'Diagonal Shots',   arrows: 'DIAGONAL +2',                 desc: 'Fires 2 extra angled shots. Insane with Tracking Eye or Bounce!' },
    { id: 'rear_arrow',    rarity: 'fine',      bucket: 'shot', icon: '⇄', color: '#57f2ff', max: 1, name: 'Rear Shot',        arrows: 'BACKWARD +1',                 desc: 'Adds 1 backward shot to hit flanking chargers.' },
    { id: 'multishot',     rarity: 'legendary', bucket: 'shot', icon: '⋙', color: '#ffd147', max: 2, name: 'Multishot',        arrows: 'DOUBLE VOLLEY ↑↑↑↑',          desc: 'Launches an immediate second volley (+12% cycle time).' },
    { id: 'ricochet',      rarity: 'rare',      bucket: 'shot', icon: '⚡↩',color: '#ffd147', max: 2, name: 'Ricochet',         arrows: 'MONSTER BOUNCE +2',           desc: 'Shots jump between nearby enemies (+2 jumps, 70% DMG, 100% element!).' },
    { id: 'bounce_wall',   rarity: 'fine',      bucket: 'shot', icon: '↩', color: '#ffe047', max: 2, name: 'Bounce Wall',      arrows: 'WALL BOUNCE +2',              desc: 'Projectiles ricochet cleanly off room walls & cover pillars (+2 bounces).' },
    { id: 'piercing',      rarity: 'rare',      bucket: 'shot', icon: '━▶',color: '#8cecff', max: 1, name: 'Piercing Shot',    arrows: 'PIERCE ENEMIES',              desc: 'Main shots penetrate straight through all enemies in a line!' },
    { id: 'split_shot',    rarity: 'rare',      bucket: 'shot', icon: '✳', color: '#ff9d3b', max: 1, name: 'Split Shot',       arrows: 'ON-HIT SPLIT ×3',             desc: 'Hits burst into 3 angled sub-shots (40% DMG, full elemental procs!).' },
    { id: 'tracking_eye',  rarity: 'epic',      bucket: 'shot', icon: '⌖', color: '#d96bff', max: 1, name: 'Tracking Eye',     arrows: 'HOMING ↑↑↑↑ · SPD ↓ · DMG ↓', desc: 'Projectiles curve aggressively onto enemies (-10% DMG, -30% speed).' },
    { id: 'wall_pierce',   rarity: 'epic',      bucket: 'shot', icon: '◈', color: '#52ffb8', max: 1, name: 'Wall-Piercing',    arrows: 'SHOOT THROUGH COVER',         desc: 'Your shots pass straight through solid pillars while enemies stay blocked!' },

    // ==================== ELEMENTS & SUPER EVOLUTIONS ========================
    { id: 'bolt',          rarity: 'rare',      bucket: 'elem', icon: '⚡', color: '#6ec6ff', max: 1, name: 'Bolt',             arrows: 'CHAIN LIGHTNING ×4',          desc: 'Hits shock 4 nearby enemies for 35% ATK lightning.' },
    { id: 'super_bolt',    rarity: 'epic',      bucket: 'elem', icon: '⚡⚡',color: '#a3f7ff', max: 1, name: 'Super Bolt',       arrows: 'CHAIN ×8 · +60% BOLT DMG',    desc: 'Lightning arcs to 8 foes with +60% DMG & double-procs on beams!', requires: 'bolt' },
    { id: 'blaze',         rarity: 'rare',      bucket: 'elem', icon: '🔥', color: '#ff8a3b', max: 1, name: 'Blaze',            arrows: 'IGNITE BURN DOT',             desc: 'Hits ignite enemies for rapid burning damage over 3s.' },
    { id: 'super_blaze',   rarity: 'epic',      bucket: 'elem', icon: '🔥🔥',color: '#ffb057', max: 1, name: 'Super Blaze',      arrows: 'BURN ×2.4 · EXPLODE ON KILL', desc: 'Burn deals 2.4× damage & burning foes explode on death!', requires: 'blaze' },
    { id: 'freeze',        rarity: 'rare',      bucket: 'elem', icon: '❄', color: '#7df5ff', max: 1, name: 'Freeze',           arrows: '1.5s FREEZE + SHATTER',       desc: 'Freezes enemies solid for 1.5s, interrupting enemy telegraphs!' },
    { id: 'super_freeze',  rarity: 'epic',      bucket: 'elem', icon: '❄❄',color: '#c2fbff', max: 1, name: 'Super Freeze',     arrows: '2.2s FREEZE · +45% VULN',     desc: 'Longer Freeze; frozen foes take +45% DMG & shatter into ice shards!', requires: 'freeze' },

    // ==================== AUTONOMOUS ENGINES (ORBS / STRIKES / METEORS / SPRITES) ====
    { id: 'bolt_orbs',     rarity: 'fine',      bucket: 'aux',  icon: '◎', color: '#6ec6ff', max: 2, name: 'Bolt Orbs',        arrows: '+2 SHOCK ORBS',               desc: '2 circling lightning orbs shred nearby foes & shock on contact.' },
    { id: 'fire_orbs',     rarity: 'fine',      bucket: 'aux',  icon: '◎', color: '#ff8a3b', max: 2, name: 'Fire Orbs',        arrows: '+2 BLAZE ORBS',               desc: '2 circling plasma orbs burn everything in close range.' },
    { id: 'beam_circle',   rarity: 'epic',      bucket: 'aux',  icon: '☼', color: '#8cecff', max: 1, name: 'Beam Circle',      arrows: '+2 LASER ORBS',               desc: 'Adds 2 circling Laser Orbs that zap nearby enemies with beams!' },
    { id: 'circle_web',    rarity: 'legendary', bucket: 'aux',  icon: '🕸', color: '#ffd147', max: 1, name: 'Circle Web',       arrows: 'ORBS FORM LASER CAGE!',       desc: 'LEGENDARY: All circling Orbs (+2 bonus!) link into a spinning laser web!' },
    { id: 'assault_strike',rarity: 'fine',      bucket: 'aux',  icon: '🗡', color: '#d96bff', max: 2, name: 'Assault Strike',   arrows: 'SUMMON FLYING SWORDS',        desc: 'Attacking & killing summons homing neon Strike Swords.' },
    { id: 'magic_strike',  rarity: 'epic',      bucket: 'aux',  icon: '✨🗡',color: '#e085ff', max: 1, name: 'Magic Strike',     arrows: 'SWORDS INHERIT ELEMENTS + ×2',desc: 'Doubles Strikes & every Sword triggers your Bolt/Blaze/Freeze!', requires: 'assault_strike' },
    { id: 'beam_strike',   rarity: 'legendary', bucket: 'aux',  icon: '⚡🗡',color: '#ffd147', max: 1, name: 'Beam Strike',      arrows: 'EVERY SWORD FIRES LASERS!',   desc: 'LEGENDARY: Auto-summons extra Swords & every Sword fires a piercing laser!' },
    { id: 'meteor_pursuit',rarity: 'rare',      bucket: 'aux',  icon: '☄', color: '#ff8a3b', max: 2, name: 'Meteor Pursuit',   arrows: 'CHANCE TO DROP METEORS',      desc: 'Attacking & killing drops explosive fiery Meteors from above!' },
    { id: 'super_meteor',  rarity: 'legendary', bucket: 'aux',  icon: '🌠', color: '#ffd147', max: 1, name: 'Super Meteor',     arrows: 'CONTINUOUS DOUBLE METEORS!',  desc: 'LEGENDARY: Rains double giant elemental Meteors every 1.4s!' },
    { id: 'frost_sprite',  rarity: 'fine',      bucket: 'aux',  icon: '🛰', color: '#7df5ff', max: 2, name: 'Frost Sprite',     arrows: 'COMPANION DRONE',             desc: 'Hovering wingman fires chilling bolts even while you dodge!' },
    { id: 'sprite_king',   rarity: 'legendary', bucket: 'aux',  icon: '👑', color: '#ffd147', max: 1, name: 'Sprite King',      arrows: 'TRACKING LASER KING!',        desc: 'LEGENDARY: Summons the Sprite King firing tracking beams (+60% Sprite DMG)!' },

    // ==================== BODY, TEMPO & TRADE-OFFS ===========================
    { id: 'atk_up',        rarity: 'fine',      bucket: 'body', icon: '⚔', color: '#ff9d3b', max: 4, name: 'Warrior\'s Power', arrows: 'ATK PWR +22%',                desc: '+22% Attack Power (amplifies Gun, Elements, Orbs, Strikes & Meteors!).' },
    { id: 'aspd_up',       rarity: 'fine',      bucket: 'body', icon: '⏩', color: '#52ffb8', max: 4, name: 'Swift Hands',      arrows: 'ATK SPD +22%',                desc: '+22% Attack Speed for snappier stutter-step volleys.' },
    { id: 'swift_arrow',   rarity: 'rare',      bucket: 'body', icon: '⚡⏩',color: '#52ffb8', max: 1, name: 'Swift Arrow',      arrows: 'ATK SPD +70% · MAIN DMG ↓',   desc: '+70% Attack Speed, -20% Main DMG, smaller bolts. Insane proc machine!' },
    { id: 'stand_strong',  rarity: 'rare',      bucket: 'body', icon: '⛨', color: '#6ec6ff', max: 1, name: 'Stand Strong',     arrows: 'STAND STILL → AS ↑↑↑↑ · ATK ↑↑',desc: 'Staying planted ramps up to +95% Attack Speed & +35% ATK!' },
    { id: 'weapon_detach', rarity: 'epic',      bucket: 'body', icon: '🌀', color: '#c06bff', max: 1, name: 'Weapon Detach',    arrows: 'SHOOT WHILE MOVING! · ATK ↓', desc: 'EPIC: Weapon floats & fires WHILE moving (-25% ATK, -20% AS)!' },
    { id: 'slow_field',    rarity: 'epic',      bucket: 'body', icon: '◉', color: '#7df5ff', max: 1, name: 'Slow Field',       arrows: 'SLOWS BULLETS & FOES 35%',    desc: 'EPIC: Chrono aura around you slows nearby enemies & enemy shots 35%!' },
    { id: 'wind_blessing', rarity: 'epic',      bucket: 'body', icon: '🦋', color: '#52ffb8', max: 1, name: 'Wind Blessing',    arrows: 'SPD ↑↑ · DODGE +20% · SMALL', desc: 'EPIC: +20% Move Speed, +20% Dodge chance & 25% smaller hurtbox!' },
    { id: 'giants_strength',rarity:'epic',      bucket: 'body', icon: '♥⚔', color: '#ff6b8b', max: 1, name: 'Giant\'s Strength',arrows: 'MAX HP +30% · ATK +22% · SPD ↓',desc: 'EPIC: +30% Max HP (heals +30%), +22% ATK, -10% Move Speed.' },
    { id: 'hp_boost',      rarity: 'fine',      bucket: 'body', icon: '♥', color: '#ff527a', max: 3, name: 'Vitality Heart',   arrows: 'MAX HP +20% + HEAL',          desc: '+20% Max HP and immediately restores 30% HP.' },
    { id: 'sacred_shield', rarity: 'legendary', bucket: 'body', icon: '🛡', color: '#ffd147', max: 1, name: 'Sacred Shield',    arrows: 'BLOCKS 1 HIT EVERY ROOM!',    desc: 'LEGENDARY: Generates an invulnerable Shield every single room (blocks 1 hit)!' },
    { id: 'revive',        rarity: 'epic',      bucket: 'body', icon: '✦', color: '#ffd147', max: 1, name: 'Second Wind',      arrows: 'REVIVE ONCE AT FULL HP',      desc: 'EPIC: Upon lethal hit, revive once with 100% HP and clear all bullets!' },
];

export const WEAPON_MAP = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
export const SKILL_MAP = Object.fromEntries(SKILLS.map(s => [s.id, s]));

export function getWeaponDef(id) { return WEAPON_MAP[id] || WEAPONS[0]; }
export function getSkillDef(id) { return SKILL_MAP[id] || null; }

/**
 * Exact Archero-2 3-Bucket Stat & Damage Compiler!
 * Bucket 1: atkPower      — scales Main Weapon + ALL Elements, Orbs, Strikes, Meteors, Sprites
 * Bucket 2: mainDmgMult   — scales ONLY main projectile damage (trade-offs don't hurt Elements!)
 * Bucket 3: attackSpeed   — additive % with trade-off multipliers
 */
export function computeHeroStats(weaponId, skillCounts = {}) {
    const w = getWeaponDef(weaponId);
    const b = w.base;
    const c = (id) => skillCounts[id] || 0;

    // Bucket 1: Global Attack Power (additive within bucket, just like Archero 2!)
    let atkPct = 1.0
        + c('atk_up') * 0.22
        + c('giants_strength') * 0.22
        - (c('weapon_detach') ? 0.25 : 0);
    atkPct = Math.max(0.45, atkPct);
    const atkPower = b.atk * atkPct;

    // Bucket 2: Main Weapon Projectile Multiplier (trade-offs live here!)
    let mainDmgMult = 1.0;
    if (c('front_arrow')) mainDmgMult *= Math.pow(0.85, c('front_arrow'));
    if (c('swift_arrow')) mainDmgMult *= 0.80;
    if (c('tracking_eye')) mainDmgMult *= 0.90;

    // Bucket 3: Attack Speed
    let asPct = 1.0
        + c('aspd_up') * 0.22
        + (c('swift_arrow') ? 0.70 : 0)
        - (c('weapon_detach') ? 0.20 : 0);
    const multishotPenalty = c('multishot') ? Math.pow(0.89, c('multishot')) : 1.0;
    const attackSpeed = Math.max(0.45, Math.min(8.5, b.attackSpeed * Math.max(0.5, asPct) * multishotPenalty));

    // Max HP & Movement
    const maxHpMult = 1.0 + c('hp_boost') * 0.20 + (c('giants_strength') ? 0.30 : 0);
    const maxHp = Math.round(b.maxHp * maxHpMult);
    const moveSpeed = Math.round(b.moveSpeed * (1 + (c('wind_blessing') ? 0.20 : 0) - (c('giants_strength') ? 0.10 : 0)));
    const hurtbox = c('wind_blessing') ? 6 : 8;
    const dodge = c('wind_blessing') ? 0.20 : 0;

    return {
        weapon: w,
        atkPower,
        mainBulletDmg: atkPower * mainDmgMult,
        attackSpeed,
        projSpeed: b.speed * (c('tracking_eye') ? 0.70 : 1.0),
        projSize: b.size * (c('swift_arrow') ? 0.78 : 1.0),
        range: b.range,
        critChance: b.critChance,
        critMult: b.critMult,
        closeCritBonus: b.closeCritBonus || 0,
        blastRadius: b.blastRadius,
        pattern: b.pattern,

        // Shot Geometry
        frontShots: b.projectiles + c('front_arrow'),
        diagonalPairs: c('diagonal'),
        rearShots: c('rear_arrow'),
        multishot: c('multishot'),
        ricochet: c('ricochet') * 2,
        wallBounces: c('bounce_wall') * 2,
        pierce: b.pierce + (c('piercing') ? 6 : 0),
        splitShot: c('split_shot') > 0,
        homing: c('tracking_eye') ? 7.2 : 0,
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

        // Body & Tempo
        maxHp,
        moveSpeed,
        hurtbox,
        dodge,
        standStrong: c('stand_strong') > 0,
        weaponDetach: c('weapon_detach') > 0,
        slowField: c('slow_field') > 0,
        sacredShield: c('sacred_shield') > 0,
        hasRevive: c('revive') > 0,
    };
}

/**
 * Roll 3 Archero-2 Draft Choices gated strictly by Act (Rooms 1-5 = Act 1, 6-10 = Act 2, 11-15 = Act 3).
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
        // Level-Up: Act 1 = Fine/Rare ONLY (never accidentally break Room 2!); Act 2 = +Epic; Act 3 = +Legendary!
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

    // Encourage variety across buckets (shot / elem / aux / body) so every 3-card draft feels juicy!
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
