// Complete Data Catalog for SHOOT BIG GUNS v3.0 — 3x3 Tactical Rig Edition.
// Inspired by Archero 2 skill rarities & trade-offs + Geometry Wars + DOOM Chess
// + Midway of Madness Devil Pacts. Zero DOM dependencies.

export const GRID_ROWS = 3; // 0 = GUN, 1 = SHIP/MOVE, 2 = AUX/SWARM
export const GRID_COLS = 3; // 0 = COL 1, 1 = COL 2, 2 = COL 3
export const MAX_ACTS = 3;
export const WAVES_PER_ACT = 3;

export const ROW_META = [
    { id: 'gun',  label: 'GUN',  color: '#57f2ff', hint: 'Row 1 · Firing & Projectiles (Left → Right)' },
    { id: 'ship', label: 'SHIP', color: '#52ffb8', hint: 'Row 2 · Movement, Dash & Defense' },
    { id: 'aux',  label: 'AUX',  color: '#c06bff', hint: 'Row 3 · Orbs, Strikes, Meteors, Drones & Fields' },
];

export const COL_META = [
    { idx: 0, label: 'COL 1 · BREECH', bonus: '+15% Speed/Rate' },
    { idx: 1, label: 'COL 2 · CORE',   bonus: '+15% Synergy' },
    { idx: 2, label: 'COL 3 · MUZZLE', bonus: '+20% Power/Size' },
];

export const RARITIES = {
    fine:      { label: 'Fine',      color: '#2de38b', rankMult: 1.0,  actMin: 1 },
    rare:      { label: 'Rare',      color: '#38a8ff', rankMult: 1.25, actMin: 1 },
    epic:      { label: 'Epic',      color: '#c06bff', rankMult: 1.55, actMin: 2 },
    legendary: { label: 'Legendary', color: '#ffd147', rankMult: 1.95, actMin: 3 },
};

// 5 Elemental / Playstyle Tags for Vertical Column Links (2-in-col = Resonance, 3-in-col = Overdrive!)
export const TAGS = {
    bolt:    { id: 'bolt',    label: 'BOLT',    icon: '⚡', color: '#6ec6ff', col2: 'SUPER BOLT: Lightning jumps to 7 foes (+40% DMG)', col3: 'STORM OVERDRIVE: All hits & aux shock twice!' },
    blaze:   { id: 'blaze',   label: 'BLAZE',   icon: '🔥', color: '#ff8a3b', col2: 'SUPER BLAZE: Burn ticks 2× faster (+60% DMG)',     col3: 'INFERNO OVERDRIVE: Burning foes explode on death!' },
    frost:   { id: 'frost',   label: 'FROST',   icon: '❄', color: '#7df5ff', col2: 'SUPER FREEZE: Chilled foes take +35% DMG & shatter',col3: 'PERMAFROST: Freeze shatters release nova shards!' },
    kinetic: { id: 'kinetic', label: 'KINETIC', icon: '🚀', color: '#ffd147', col2: 'SUPER KINETIC: Unbound Recoil-Surf + Wall-Slam ×2', col3: 'HYPER VELOCITY: Recoil ramming & speed +60% DMG!' },
    void:    { id: 'void',    label: 'VOID',    icon: '🌀', color: '#d96bff', col2: 'MAGIC BRIDGE: Row 3 Aux inherits Row 1 On-Hit!',   col3: 'SINGULARITY: Crits & kills spawn gravity implosions!' },
};

// =============================================================================
// 3x3 SKILL CARDS — 36 Distinct, Crisp Archero-2-Style Cards across 3 Rows!
// Notice Archero 2 balance: Fine/Rare have modest boosts or real trade-offs;
// Epic bridges unlock in Act 2 (or Devil Deals); Legendary game-breakers in Act 3!
// =============================================================================
export const CARDS = [
    // ==================== ROW 0: GUN (12 Cards) ==============================
    {
        id: 'pulse_rifle', row: 0, rarity: 'fine', tag: 'kinetic',
        name: 'Pulse Rifle', short: 'RIFLE', icon: '⫸', color: '#57f2ff',
        isWeapon: true,
        arrows: 'ROF ↑↑ · BALANCED',
        desc: 'Crisp rapid vector rifle. Reliable trigger for On-Hit & Strikes.',
        weapon: { damage: 14, fireRate: 4.8, projectiles: 1, speed: 780, spread: 4, pierce: 0, size: 4.5, critChance: 0.10, critMult: 1.8, knockback: 35, recoil: 12, range: 760, pattern: 'bullet' },
    },
    {
        id: 'flak_cannon', row: 0, rarity: 'rare', tag: 'kinetic',
        name: 'Flak Cannon', short: 'FLAK', icon: '⑂', color: '#ff9d3b',
        isWeapon: true,
        arrows: 'PROJ ↑↑↑ · KNOCKBACK ↑↑ · RANGE ↓',
        desc: '5-pellet scattergun with punchy knockback & heavy Recoil kick.',
        weapon: { damage: 9.5, fireRate: 1.55, projectiles: 5, speed: 670, spread: 34, pierce: 0, size: 4.2, critChance: 0.12, critMult: 1.9, knockback: 120, recoil: 85, range: 470, pattern: 'bullet' },
    },
    {
        id: 'recoil_cannon', row: 0, rarity: 'rare', tag: 'kinetic',
        name: 'Recoil Cannon', short: 'RECOIL', icon: '💥', color: '#ffd147',
        isWeapon: true,
        arrows: 'DMG ↑↑↑ · RECOIL ↑↑↑↑ · ROF ↓',
        desc: 'Massive kinetic slug that kicks your ship backward! Align with Kinetic for surfing.',
        weapon: { damage: 56, fireRate: 1.25, projectiles: 1, speed: 920, spread: 2, pierce: 2, size: 8, critChance: 0.18, critMult: 2.1, knockback: 170, recoil: 165, range: 900, pattern: 'bullet' },
    },
    {
        id: 'energy_beam', row: 0, rarity: 'legendary', tag: 'bolt',
        name: 'Energy Beam', short: 'BEAM', icon: '━▶', color: '#8cecff',
        isWeapon: true,
        arrows: 'PIERCE ∞ · MULTI-HIT ↑↑↑ · ROF ↓↓',
        desc: 'LEGENDARY: Penetrating neon railbeam (0.65× ROF). Triggers On-Hit on every pierced foe!',
        weapon: { damage: 46, fireRate: 1.45, projectiles: 1, speed: 1600, spread: 1, pierce: 14, size: 7.5, critChance: 0.24, critMult: 2.2, knockback: 100, recoil: 65, range: 1300, pattern: 'rail' },
    },
    {
        id: 'front_shot', row: 0, rarity: 'fine', tag: 'kinetic',
        name: 'Front Shot', short: '+1 FRONT', icon: '⇶', color: '#57f2ff',
        arrows: 'PROJ +1 · BULLET DMG ↓',
        desc: 'Adds +1 forward shot (-18% main bullet DMG; full On-Hit power!).',
        mod: { addProjectiles: 1, multMainDmg: 0.82, addSpread: 5 },
    },
    {
        id: 'diagonal_fan', row: 0, rarity: 'rare', tag: 'void',
        name: 'Diagonal Fan', short: '+2 DIAG', icon: '⑃', color: '#c06bff',
        arrows: 'PROJ +2 ANGLED · BULLET DMG ↓',
        desc: 'Adds +2 diagonal shots (-22% DMG). Busted once paired with Tracking Eye!',
        mod: { addProjectiles: 2, multMainDmg: 0.78, addSpread: 34 },
    },
    {
        id: 'swift_trigger', row: 0, rarity: 'fine', tag: 'bolt',
        name: 'Swift Trigger', short: 'ROF ↑↑', icon: '⏩', color: '#52ffb8',
        arrows: 'ROF ↑↑↑ · DMG ↓ · SIZE ↓',
        desc: '+50% Fire Rate, -20% DMG, smaller rounds. Rapidly procs On-Hit & Strikes!',
        mod: { addFireRatePct: 0.50, multMainDmg: 0.80, multSize: 0.82 },
    },
    {
        id: 'bounce_ricochet', row: 0, rarity: 'rare', tag: 'kinetic',
        name: 'Ricochet Bounce', short: 'BOUNCE', icon: '↩', color: '#ffe047',
        arrows: 'WALL BOUNCE +2 · +25%/BOUNCE',
        desc: 'Shots ricochet off arena walls & enemies, ramping +25% DMG per bounce.',
        mod: { bounces: 2, bounceRamp: 0.25, addPierce: 1 },
    },
    {
        id: 'split_prism', row: 0, rarity: 'epic', tag: 'void',
        name: 'Split Prism', short: 'SPLIT ×3', icon: '✳', color: '#e085ff',
        arrows: 'MID-FLIGHT SPLIT ×3 · ON-HIT ↑↑',
        desc: 'Shots split into 3 angled shards mid-flight (45% DMG, 100% On-Hit procs!).',
        mod: { splitMid: true },
    },
    {
        id: 'tracking_eye', row: 0, rarity: 'epic', tag: 'void',
        name: 'Tracking Eye', short: 'HOMING', icon: '⌖', color: '#d96bff',
        arrows: 'HOMING ↑↑↑↑ · SPD ↓ · DMG ↓',
        desc: 'EPIC: Projectiles aggressively track enemies (-10% DMG, -30% speed).',
        mod: { addHoming: 6.2, multSpeed: 0.72, multMainDmg: 0.90 },
    },
    {
        id: 'chain_bolt', row: 0, rarity: 'rare', tag: 'bolt',
        name: 'Chain Bolt', short: '⚡ BOLT', icon: '⚡', color: '#6ec6ff',
        arrows: 'ON-HIT CHAIN ×4 · BYPASS SHIELD',
        desc: 'Hits shock 4 nearby enemies for 30% ATK lightning & overload Pylon fences.',
        mod: { chains: 4, chainRange: 210, boltDmg: 0.30 },
    },
    {
        id: 'blaze_frost_orb', row: 0, rarity: 'rare', tag: 'blaze',
        name: 'Blaze Rounds', short: '🔥 BLAZE', icon: '🔥', color: '#ff8a3b',
        arrows: 'ON-HIT IGNITE · BURN DOT ↑↑',
        desc: 'Shots ignite enemies for rapid Burn ticks (scales with ATK & Blaze Column!).',
        mod: { burnDmg: 0.55 },
    },
    {
        id: 'frost_shatter', row: 0, rarity: 'rare', tag: 'frost',
        name: 'Frost Shards', short: '❄ FROST', icon: '❄', color: '#7df5ff',
        arrows: 'ON-HIT CHILL/FREEZE · SHATTER',
        desc: 'Hits chill & freeze enemies for 1.5s; frozen kills shatter in an ice burst!',
        mod: { frostPower: 1.0 },
    },
    {
        id: 'omega_multishot', row: 0, rarity: 'legendary', tag: 'kinetic',
        name: 'Omega Multishot', short: '×2 VOLLEY', icon: '⋙', color: '#ffd147',
        arrows: 'DOUBLE VOLLEY ↑↑↑↑ · ROF ↓',
        desc: 'LEGENDARY: Every trigger pull fires a full second Echo volley at 90% DMG!',
        mod: { echoCount: 1, echoDmgRatio: 0.90, addFireRatePct: -0.10 },
    },

    // ==================== ROW 1: SHIP / MOVEMENT (11 Cards) ==================
    {
        id: 'vector_thrusters', row: 1, rarity: 'fine', tag: 'kinetic',
        name: 'Vector Thrusters', short: 'THRUST', icon: '»', color: '#52ffb8',
        arrows: 'MOVE SPD ↑↑ · DASH CD ↓',
        desc: 'Agile base thrusters (+14% Move Speed, -12% Dash Cooldown).',
        ship: { moveSpeedPct: 0.14, dashCdr: 0.12 },
    },
    {
        id: 'recoil_surf_jet', row: 1, rarity: 'epic', tag: 'kinetic',
        name: 'Newtonian Jet', short: '🚀 SURF', icon: '🚀', color: '#ff9d3b',
        arrows: 'UNBOUND RECOIL · EXHAUST · RAM',
        desc: 'EPIC: Steer with your gun! Firing blasts plasma behind you, +DMG from recoil speed & safe ramming!',
        ship: { unboundRecoil: true, recoilExhaust: 1.0, recoilRam: true },
    },
    {
        id: 'stand_strong', row: 1, rarity: 'rare', tag: 'bolt',
        name: 'Stand Strong', short: 'TURRET', icon: '⛨', color: '#6ec6ff',
        arrows: 'STAND STILL → ROF ↑↑↑↑ · ATK ↑↑',
        desc: 'Standing still ramps up to +90% Fire Rate & +40% ATK! Moving resets slowly.',
        ship: { standStrong: 1.0 },
    },
    {
        id: 'wind_blessing', row: 1, rarity: 'epic', tag: 'frost',
        name: 'Wind Blessing', short: 'DODGE', icon: '🦋', color: '#7df5ff',
        arrows: 'SPD ↑↑ · DODGE +20% · SIZE ↓↓',
        desc: 'EPIC: Shrinks ship hurtbox 25%, +20% Move Speed & +20% bullet Evasion!',
        ship: { moveSpeedPct: 0.20, evasion: 0.20, hurtboxScale: 0.75 },
    },
    {
        id: 'giants_frame', row: 1, rarity: 'epic', tag: 'blaze',
        name: 'Giant\'s Frame', short: 'TITAN', icon: '◈', color: '#ff8a3b',
        arrows: 'MAX HULL +2 · ATK ↑↑ · SPD ↓',
        desc: 'EPIC: +2 Max Hull (heal +2 ♥) & +30% ATK Power, but -15% Move Speed.',
        ship: { bonusHull: 2, atkPct: 0.30, moveSpeedPct: -0.15 },
    },
    {
        id: 'fiery_trail', row: 1, rarity: 'fine', tag: 'blaze',
        name: 'Fiery Path', short: '🔥 TRAIL', icon: '🔥', color: '#ff8a3b',
        arrows: 'WALKING LEAVES PLASMA FIRE',
        desc: 'Moving drops burning plasma tiles behind you that ignite chasing swarms.',
        ship: { fieryTrail: 1.0, moveSpeedPct: 0.08 },
    },
    {
        id: 'cloud_dash', row: 1, rarity: 'rare', tag: 'kinetic',
        name: 'Cloudfooted Dash', short: 'GUST DASH', icon: '💨', color: '#52ffb8',
        arrows: 'DASH CD ↓↓ · KNOCKBACK GUSTS',
        desc: '-28% Dash CD; Dashing unleashes a massive knockback shockwave (Wall-Slam!).',
        ship: { dashCdr: 0.28, dashGust: 1.0, knockbackPct: 0.55 },
    },
    {
        id: 'manta_dash', row: 1, rarity: 'epic', tag: 'void',
        name: 'Manta Clone', short: 'CLONE', icon: '👥', color: '#d96bff',
        arrows: 'DASH SPAWNS FIRING HOLO-CLONE',
        desc: 'EPIC: Dashing leaves a Neon Holo-Clone that fires your Gun for 2.4s!',
        ship: { dashClone: 1.0, dashCdr: 0.15 },
    },
    {
        id: 'heart_regen', row: 1, rarity: 'fine', tag: 'blaze',
        name: 'Vampiric Heart', short: '♥ REGEN', icon: '♥', color: '#ff527a',
        arrows: 'MAX HULL +1 · KILL REGEN',
        desc: '+1 Max Hull (heal +1 ♥ now). Every 28 kills restores +1 Hull!',
        ship: { bonusHull: 1, vampKills: 28 },
    },
    {
        id: 'reflector_mail', row: 1, rarity: 'rare', tag: 'bolt',
        name: 'Reflector Mail', short: 'REFLECT', icon: '❖', color: '#57f2ff',
        arrows: 'SHIELD BREAK NOVA + REFLECT',
        desc: 'Shield recharges 25% faster; breaking blasts a 260px Nova & reflects enemy shots!',
        ship: { shieldCdr: 0.25, reflectMail: 1.0 },
    },
    {
        id: 'sacred_aegis', row: 1, rarity: 'legendary', tag: 'frost',
        name: 'Sacred Aegis', short: 'REVIVE', icon: '✦', color: '#ffd147',
        arrows: 'REVIVE ONCE + FAST SHIELD + ATK ↑',
        desc: 'LEGENDARY: Revive once at full Hull on lethal hit, -35% Shield CD & +20% ATK!',
        ship: { revive: 1, shieldCdr: 0.35, atkPct: 0.20 },
    },

    // ==================== ROW 2: AUX / SWARM (12 Cards) ======================
    {
        id: 'bolt_orbs', row: 2, rarity: 'fine', tag: 'bolt',
        name: 'Bolt Orbs', short: '⚡ ORBS', icon: '◎', color: '#6ec6ff',
        arrows: '2 CIRCLING SHOCK ORBS',
        desc: '2 orbiting lightning spheres that shock enemies & scale with ATK.',
        aux: { orbs: 2, orbElement: 'bolt' },
    },
    {
        id: 'fire_orbs', row: 2, rarity: 'fine', tag: 'blaze',
        name: 'Blaze Orbs', short: '🔥 ORBS', icon: '◎', color: '#ff8a3b',
        arrows: '2 CIRCLING FIRE ORBS',
        desc: '2 orbiting plasma spheres that ignite crowds on contact.',
        aux: { orbs: 2, orbElement: 'blaze' },
    },
    {
        id: 'beam_circle', row: 2, rarity: 'epic', tag: 'bolt',
        name: 'Beam Circle', short: 'LASER ORBS', icon: '☼', color: '#8cecff',
        arrows: '+2 ORBS THAT FIRE LASERS',
        desc: 'EPIC: Adds 2 Laser Orbs that periodically zap nearby enemies with piercing beams!',
        aux: { orbs: 2, orbLasers: true, orbDmgPct: 0.30 },
    },
    {
        id: 'circle_web', row: 2, rarity: 'legendary', tag: 'bolt',
        name: 'Circle Web', short: 'ORB WEB', icon: '🕸', color: '#ffd147',
        arrows: 'ORBS CONNECT INTO LASER CAGE',
        desc: 'LEGENDARY: All circling Orbs (+2 bonus!) connect into a spinning electric laser web!',
        aux: { orbs: 2, orbWeb: true, orbDmgPct: 0.45 },
    },
    {
        id: 'assault_strikes', row: 2, rarity: 'fine', tag: 'void',
        name: 'Assault Strikes', short: 'SWORDS', icon: '🗡', color: '#d96bff',
        arrows: 'SUMMON HOMING ENERGY BLADES',
        desc: 'Shooting & killing summons homing neon Strike Swords that impale foes!',
        aux: { strikes: 1.0 },
    },
    {
        id: 'twin_strikes', row: 2, rarity: 'epic', tag: 'void',
        name: 'Twin Strike', short: '×2 SWORDS', icon: '⚔', color: '#e085ff',
        arrows: 'DOUBLE STRIKES + +45% DMG',
        desc: 'EPIC: Doubles all summoned Strike Swords & boosts Strike DMG +45%!',
        aux: { strikes: 1.0, strikeDouble: true, strikeDmgPct: 0.45 },
    },
    {
        id: 'beam_strike', row: 2, rarity: 'legendary', tag: 'void',
        name: 'Beam Strike', short: 'BEAM BLADE', icon: '⚡🗡', color: '#ffd147',
        arrows: 'EVERY SWORD FIRES LASERS!',
        desc: 'LEGENDARY: Summons extra Strikes automatically & every Strike fires a piercing laser!',
        aux: { strikes: 1.5, strikeBeams: true, strikeDmgPct: 0.50 },
    },
    {
        id: 'meteor_pursuit', row: 2, rarity: 'rare', tag: 'blaze',
        name: 'Meteor Pursuit', short: '☄ METEOR', icon: '☄', color: '#ff8a3b',
        arrows: 'CHANCE ON SHOT/KILL → METEOR',
        desc: 'Shooting & killing drops burning sky Meteors with AoE shockwaves!',
        aux: { meteors: 1.0 },
    },
    {
        id: 'super_meteor', row: 2, rarity: 'legendary', tag: 'blaze',
        name: 'Super Meteor', short: 'METEOR RAIN', icon: '🌠', color: '#ffd147',
        arrows: 'CONTINUOUS DOUBLE METEORS!',
        desc: 'LEGENDARY: Rains double elemental Meteors nonstop with massive 150px shockwaves!',
        aux: { meteors: 2.0, superMeteor: true },
    },
    {
        id: 'spark_drone', row: 2, rarity: 'fine', tag: 'frost',
        name: 'Frost Drone', short: '❄ DRONE', icon: '🛰', color: '#7df5ff',
        arrows: 'AUTO-FIRING CHILL WINGMAN',
        desc: 'Companion drone orbits you, firing chilling bolts at nearby threats.',
        aux: { drones: 1, droneElement: 'frost' },
    },
    {
        id: 'sprite_king', row: 2, rarity: 'legendary', tag: 'void',
        name: 'Sprite King', short: 'KING BOT', icon: '👑', color: '#ffd147',
        arrows: 'TRACKING LASER KING + FRENZY',
        desc: 'LEGENDARY: Summons the Sprite King firing tracking laser beams & buffs all Drones +65%!',
        aux: { drones: 1, spriteKing: true, droneDmgPct: 0.65 },
    },
    {
        id: 'slow_corrosive', row: 2, rarity: 'epic', tag: 'frost',
        name: 'Chrono-Acid Field', short: 'SLOW AURA', icon: '◉', color: '#7df5ff',
        arrows: 'SLOWS FOES/BULLETS + +35% VULN',
        desc: 'EPIC: Aura slows nearby enemies & enemy bullets 35% and makes them take +35% DMG!',
        aux: { slowField: 1.0, vulnField: 0.35 },
    },
];

// Devil Pact Enemy Curses (Midway of Madness + Archero 2 Devil Deal fusion!)
export const DEVIL_CURSES = [
    { id: 'shields',       label: 'SHIELDED FOES',  desc: '45% of enemies gain Front Aegis Shields.' },
    { id: 'death_ring',    label: 'DEATH-RINGS',    desc: 'Killed enemies fire a slow 6-orb ring.' },
    { id: 'fast_elites',   label: 'BLINK ELITES',   desc: 'Elites move +25% faster & blink-dash.' },
    { id: 'tough_snipers', label: 'SNIPER SURGE',   desc: 'Enemies +22% HP & extra Snipers deploy.' },
];

export const DEVIL_CURSE_MAP = Object.fromEntries(DEVIL_CURSES.map(c => [c.id, c]));

// --- 4 PLAYABLE SHIP CHASSIS (Start lean with 2/9 cells filled!) -------------
export const CHASSIS = [
    {
        id: 'vanguard',
        name: 'Vanguard Mk.I',
        cost: 0,
        color: '#57f2ff',
        hull: 3,
        speed: 325,
        dashCd: 1.3,
        desc: 'Balanced vector frame. Starts with Pulse Rifle + Vector Thrusters.',
        starterGrid: [
            [{ id: 'pulse_rifle', level: 1 }, null, null],
            [{ id: 'vector_thrusters', level: 1 }, null, null],
            [null, null, null],
        ],
    },
    {
        id: 'recoiler',
        name: 'Kinetic Recoiler',
        cost: 30,
        color: '#ff9d3b',
        hull: 3,
        speed: 335,
        dashCd: 1.05,
        desc: 'Recoil surfer! Starts with Recoil Cannon + Newtonian Jet (Column Link ready!).',
        starterGrid: [
            [{ id: 'recoil_cannon', level: 1 }, null, null],
            [{ id: 'recoil_surf_jet', level: 1 }, null, null],
            [null, null, null],
        ],
    },
    {
        id: 'oracle',
        name: 'Storm Weaver',
        cost: 30,
        color: '#6ec6ff',
        hull: 3,
        speed: 325,
        dashCd: 1.25,
        desc: 'Orbital/Bolt caster. Starts with Pulse Rifle + Bolt Orbs.',
        starterGrid: [
            [{ id: 'pulse_rifle', level: 1 }, null, null],
            [null, null, null],
            [{ id: 'bolt_orbs', level: 1 }, null, null],
        ],
    },
    {
        id: 'valkyrie',
        name: 'Blade Valkyrie',
        cost: 45,
        color: '#d96bff',
        hull: 3,
        speed: 340,
        dashCd: 1.15,
        desc: 'Summoner frame. Starts with Pulse Rifle + Assault Strikes.',
        starterGrid: [
            [{ id: 'pulse_rifle', level: 1 }, null, null],
            [null, null, null],
            [{ id: 'assault_strikes', level: 1 }, null, null],
        ],
    },
];

// --- 14 EMERGENT ENEMIES (DOOM Chess + Geometry Wars) ------------------------
export const ENEMIES = {
    drifter:  { id: 'drifter',  name: 'Drifter',        shape: 'diamond',  color: '#3cf0ff', hp: 20,  speed: 88,  radius: 12, geoms: 2, threat: 0.75, role: 'swarm' },
    chaser:   { id: 'chaser',   name: 'Chaser',         shape: 'chevron',  color: '#ff4ab8', hp: 28,  speed: 152, radius: 13, geoms: 2, threat: 1.0,  role: 'rush' },
    flanker:  { id: 'flanker',  name: 'Pincer Flanker', shape: 'flanker',  color: '#ff66d9', hp: 32,  speed: 166, radius: 13, geoms: 3, threat: 1.35, role: 'flank' },
    weaver:   { id: 'weaver',   name: 'Weaver',         shape: 'square',   color: '#6eff6b', hp: 36,  speed: 140, radius: 14, geoms: 3, threat: 1.45, role: 'evade' },
    splitter: { id: 'splitter', name: 'Splitter',       shape: 'octagon',  color: '#ffaa38', hp: 64,  speed: 92,  radius: 19, geoms: 4, threat: 2.0,  role: 'split' },
    shard:    { id: 'shard',    name: 'Shard',          shape: 'triangle', color: '#ffd257', hp: 14,  speed: 200, radius: 9,  geoms: 1, threat: 0.5,  role: 'rush' },
    aegis:    { id: 'aegis',    name: 'Aegis Hex',      shape: 'hex',      color: '#4c9eff', hp: 80,  speed: 82,  radius: 18, geoms: 4, threat: 2.1,  role: 'shield' },
    curtain:  { id: 'curtain',  name: 'Curtain Gate',   shape: 'gate',     color: '#ff47a3', hp: 88,  speed: 74,  radius: 18, geoms: 5, threat: 2.5,  role: 'wall' },
    well:     { id: 'well',     name: 'Gravity Well',   shape: 'vortex',   color: '#b46bff', hp: 120, speed: 36,  radius: 22, geoms: 6, threat: 2.8,  role: 'physics' },
    pylon:    { id: 'pylon',    name: 'Conduit Pylon',  shape: 'pylon',    color: '#ffe84d', hp: 58,  speed: 62,  radius: 14, geoms: 4, threat: 1.9,  role: 'zone' },
    leech:    { id: 'leech',    name: 'Leech Mite',     shape: 'mite',     color: '#ff3b5c', hp: 26,  speed: 178, radius: 11, geoms: 3, threat: 1.35, role: 'greed' },
    sniper:   { id: 'sniper',   name: 'Sniper Needle',  shape: 'needle',   color: '#ff667a', hp: 48,  speed: 96,  radius: 13, geoms: 4, threat: 2.0,  role: 'sniper' },
    spinner:  { id: 'spinner',  name: 'Spinner',        shape: 'pinwheel', color: '#ff7033', hp: 58,  speed: 116, radius: 16, geoms: 4, threat: 2.0,  role: 'dash' },
    siege:    { id: 'siege',    name: 'Siege Cube',     shape: 'cube',     color: '#ff3d54', hp: 190, speed: 54,  radius: 24, geoms: 8, threat: 3.4,  role: 'tank' },
    phantom:  { id: 'phantom',  name: 'Phase Phantom',  shape: 'kite',     color: '#8f9bff', hp: 62,  speed: 126, radius: 15, geoms: 5, threat: 2.2,  role: 'blink' },
};

// --- 3 MULTI-PHASE ACT BOSSES (Tuned to Archero 2 Act 1->2->3 Power Curve!) --
export const BOSSES = {
    1: { id: 'prism_warden',  act: 1, name: 'THE PRISM WARDEN',  hp: 8200,   radius: 56, color: '#4ff0ff', cogs: 10, subtitle: '6 Armored Facets · Sweeping Prism Lasers' },
    2: { id: 'graviton_loom', act: 2, name: 'THE GRAVITON LOOM', hp: 26000,  radius: 52, color: '#c46bff', cogs: 15, subtitle: 'Splits into Twin Cores · Sweeping Tether' },
    3: { id: 'omnigon_core',  act: 3, name: 'OMNIGON CORE',      hp: 145000, radius: 60, color: '#ff527a', cogs: 25, subtitle: 'Cycles Fortress Shield, Gravity Collapse & Curtain Walls' },
};

// --- FOUNDRY META-UPGRADE TREE (Reassignable Cogs) ---------------------------
export const FOUNDRY_PATHS = [
    { id: 'ordnance',  name: 'Ordnance',  max: 5, perRank: '+5% Base ATK & +2% Crit', color: '#ff9d3b' },
    { id: 'fortune',   name: 'Fortune',   max: 5, perRank: '+8% Higher Rarity Draft & Event Odds', color: '#c06bff' },
    { id: 'survival',  name: 'Survival',  max: 5, perRank: '-1.0s Shield Recharge & +25px Geom Magnet', color: '#52ffb8' },
    { id: 'overdrive', name: 'Overdrive', max: 5, perRank: '+15% Overdrive & FEVER Charge Speed', color: '#57f2ff' },
];

export const ASCENSIONS = [
    { tier: 1, name: 'Cadet',               hpMult: 1.00, spdMult: 1.00, desc: 'Standard Archero-2 curve. Full Hull heal after Bosses.' },
    { tier: 2, name: 'Overclocked',         hpMult: 1.24, spdMult: 1.06, desc: 'Higher Devil Deal odds! Bosses heal 1 Hull.' },
    { tier: 3, name: 'Architect\'s Gambit', hpMult: 1.52, spdMult: 1.12, desc: 'Architect counter-budget rises to 45%; early Curtain Gates.' },
    { tier: 4, name: 'Singularity',         hpMult: 1.88, spdMult: 1.18, desc: 'Empowered Boss phases + denser Geometry Wars squads.' },
    { tier: 5, name: 'Insanity',            hpMult: 2.35, spdMult: 1.24, desc: 'Break the game or get shattered.' },
];

export function waveConfig(act, waveInAct, isBoss = false) {
    const idx = (act - 1) * 3 + (waveInAct - 1); // 0..8
    const duration = isBoss ? 120 : (30 + idx * 2); // 30s -> 46s crisp arcade surges!
    const hpScale = Math.pow(1.42, idx) * (act >= 4 ? Math.pow(1.40, act - 3) : 1);
    const threatBudget = isBoss ? 24 : Math.round(46 + idx * 22);
    return { act, waveInAct, idx, isBoss, duration, hpScale, quota: isBoss ? 1 : 28, threatBudget };
}

export const CARD_MAP = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const CHASSIS_MAP = Object.fromEntries(CHASSIS.map(c => [c.id, c]));
export function getCardDef(id) { return CARD_MAP[id] || null; }
