// Main Application Controller for SHOOT BIG GUNS v3.0 — 3x3 Tactical Rig Edition.
// Pure Archero-2 Draft Flow + Flexible 3x3 Rig (Row 1 GUN, Row 2 SHIP, Row 3 AUX) +
// Vertical Column Tag Links + 1-Tap Auto-Align + Randomly Scattered Special Events
// (Devil, Angel, Valkyrie, Overdrive Forge) + 60Hz Neon Arena Combat.

import {
    GRID_ROWS, GRID_COLS, ROW_META, RARITIES, TAGS, DEVIL_CURSE_MAP,
    CHASSIS, CHASSIS_MAP, FOUNDRY_PATHS, ASCENSIONS, getCardDef,
} from './catalog.js';
import {
    dailyNumber, dailySeed, dateKey, newFreeSeed,
    encodeGunBlueprint, decodeGunBlueprint,
} from './prng.js';
import {
    makeCell, cloneGrid, findCardInGrid, compileRig,
    autoAlignRig, previewDraftCard,
} from './gun-engine.js';
import {
    initialTelemetry, buildArchitectPlan, rollArcheroDraft, rollRandomEvent,
} from './architect.js';
import { SynthAudio } from './audio.js';
import { ArenaSim } from './sim.js';
import { ArenaRenderer } from './renderer.js';

const META_KEY = 'sbgMeta_v3';
const RUN_KEY = 'sbgRun_v3';
const SETTINGS_KEY = 'sbgSettings_v1';
const DEV_MODE = new URLSearchParams(location.search).get('dev') === '1';

const $ = (id) => document.getElementById(id);

function defaultMeta() {
    return {
        cogs: 0,
        unlockedChassis: ['vanguard'],
        selectedChassis: 'vanguard',
        unlockedAscension: 1,
        selectedAscension: 1,
        foundry: { ordnance: 0, fortune: 0, survival: 0, overdrive: 0 },
        dailyRecords: {},
    };
}

function loadMeta() {
    try {
        const raw = localStorage.getItem(META_KEY);
        if (!raw) return defaultMeta();
        const p = JSON.parse(raw);
        return { ...defaultMeta(), ...p, foundry: { ...defaultMeta().foundry, ...(p.foundry || {}) }, dailyRecords: p.dailyRecords || {} };
    } catch { return defaultMeta(); }
}
function saveMeta(m) { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch {} }

function loadSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        return { volume: 0.55, shake: 1.0, bulletAlpha: 1.0, autoFire: true, ...(raw ? JSON.parse(raw) : {}) };
    } catch { return { volume: 0.55, shake: 1.0, bulletAlpha: 1.0, autoFire: true }; }
}
function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {} }

function loadRun() {
    try {
        const raw = localStorage.getItem(RUN_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}
function saveRun(r) {
    try {
        if (!r) localStorage.removeItem(RUN_KEY);
        else localStorage.setItem(RUN_KEY, JSON.stringify(r));
    } catch {}
}

// --- APP STATE ---------------------------------------------------------------
const audio = new SynthAudio();
let meta = loadMeta();
let settings = loadSettings();
audio.setVolume(settings.volume);

const arenaCanvas = $('arena-canvas');
const rangeCanvas = $('range-canvas');
const bpCanvas = $('bp-canvas');

const arenaRenderer = new ArenaRenderer(arenaCanvas);
const rangeRenderer = new ArenaRenderer(rangeCanvas);
const bpRenderer = new ArenaRenderer(bpCanvas);

let combatSim = new ArenaSim({ width: 1200, height: 800, testRange: false, audio, shakeScale: settings.shake, bulletAlpha: settings.bulletAlpha });
let attractSim = new ArenaSim({ width: 960, height: 540, testRange: true, audio: null });
let rangeSim = new ArenaSim({ width: 760, height: 240, testRange: true, audio: null });
let bpSim = new ArenaSim({ width: 760, height: 260, testRange: true, audio: null });

let screen = 'title'; // 'title' | 'combat' | 'rig'
let paused = false;
let waveSettled = false;
let run = null;
let activeBlueprint = null;

// 3x3 Rig interaction state
let selectedCell = null; // { row, col }
let pendingReplace = null; // { id, stamp, row }
let dragSource = null; // { row, col }
let lastSingleDps = 0;

const keys = new Set();
const pointer = {
    mouseX: 0, mouseY: 0, hasMouse: false, mouseDown: false,
    touchId: null, touchOriginX: 0, touchOriginY: 0, touchMoveX: 0, touchMoveY: 0,
};

function toast(msg, tone = '') {
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = msg;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 2700);
}

function showScreen(name) {
    screen = name;
    $('screen-title').classList.toggle('active', name === 'title');
    $('screen-combat').classList.toggle('active', name === 'combat');
    $('screen-rig').classList.toggle('active', name === 'rig');
    if (name === 'title') renderTitle();
    if (name === 'rig') {
        syncTestRange(false);
        renderRigScreen();
    }
}

function initAttractDemo() {
    const demoGrid = [
        [makeCell('energy_beam', 2), makeCell('diagonal_fan', 2), makeCell('chain_bolt', 2)],
        [makeCell('recoil_surf_jet', 1), makeCell('stand_strong', 1), makeCell('reflector_mail', 1)],
        [makeCell('beam_circle', 2), makeCell('circle_web', 1), makeCell('beam_strike', 1)],
    ];
    attractSim.startWave({
        rigGrid: demoGrid, chassisId: 'vanguard',
        metaBonuses: {}, devilCurses: [],
        plan: { cfg: { act: 1 }, isBoss: false },
    });
}

// --- RUN LIFECYCLE -----------------------------------------------------------
function createNewRun({ mode, seed, chassisId, ascensionTier, customGrid = null }) {
    const ch = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
    const grid = customGrid ? cloneGrid(customGrid) : cloneGrid(ch.starterGrid);
    const comp = compileRig(grid, meta.foundry, []);
    const startHull = ch.hull + comp.ship.bonusHull;

    return {
        version: 3,
        mode,
        dateKey: mode === 'daily' ? dateKey() : null,
        seed,
        chassisId: ch.id,
        ascensionTier,
        act: 1,
        waveInAct: 1,
        isBoss: false,
        phase: 'combat', // 'combat' | 'rig' | 'victory'
        hull: startHull,
        maxHull: startHull,
        overdrive: 1,
        grid,
        devilCurses: [],
        telemetry: initialTelemetry(),
        draftChoices: null,
        pendingEvent: null,
        lastClearLabel: '',
        lastClearStars: 3,
        nextPlan: null,
        waveHistory: [],
        totalDamageByRow: [0, 0, 0],
        peakMult: 1.0,
        peakDps: 0,
        totalKills: 0,
        cogsEarned: 0,
        endless: false,
        devUsed: false,
    };
}

function stageLabel(act, waveInAct, isBoss) {
    return isBoss ? `ACT ${act} BOSS` : `ACT ${act}-${waveInAct}`;
}

function nextStageOf(act, waveInAct, isBoss) {
    if (isBoss) return { act: act + 1, waveInAct: 1, isBoss: false };
    if (waveInAct < 3) return { act, waveInAct: waveInAct + 1, isBoss: false };
    return { act, waveInAct: 3, isBoss: true };
}

function startRunAndDeploy(opts) {
    audio.unlock();
    run = createNewRun(opts);
    saveRun(run);
    deployCurrentWave();
}

function deployCurrentWave() {
    if (!run) return;
    paused = false;
    waveSettled = false;
    $('modal-pause').classList.add('hidden');
    $('modal-event').classList.add('hidden');
    $('modal-recap').classList.add('hidden');

    const plan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.grid, run.telemetry, run.ascensionTier, run.devilCurses
    );
    run.nextPlan = plan;
    run.phase = 'combat';
    saveRun(run);

    combatSim = new ArenaSim({
        width: 1200, height: 800, testRange: false, audio,
        shakeScale: settings.shake, bulletAlpha: settings.bulletAlpha,
    });
    combatSim.startWave({
        rigGrid: run.grid,
        chassisId: run.chassisId,
        hull: run.hull,
        maxHull: run.maxHull,
        overdrive: run.overdrive,
        metaBonuses: meta.foundry,
        devilCurses: run.devilCurses,
        plan,
    });

    $('hud-wave').textContent = stageLabel(run.act, run.waveInAct, run.isBoss);
    $('hud-curse-pip').classList.toggle('hidden', run.devilCurses.length === 0);
    $('hud-caliber-mini').textContent = combatSim.compiled.caliber.label.split(' ')[0];
    $('btn-autofire').classList.toggle('active', settings.autoFire);
    $('btn-mute').textContent = audio.muted ? '🔇' : '🔊';

    showScreen('combat');
    if (run.isBoss) toast(`WARNING: ${plan.counterLabel}`, 'danger');
    else if (run.devilCurses.length) toast(`DEVIL CURSES: ${run.devilCurses.map(c => DEVIL_CURSE_MAP[c]?.label || c).join(' · ')}`, 'danger');
}

// --- WAVE SETTLEMENT ("SETTLE BEFORE SHOW") ----------------------------------
function handleCombatFinished() {
    if (waveSettled) return;
    waveSettled = true;
    paused = true;

    const res = combatSim.waveResult();
    for (let i = 0; i < 3; i++) run.totalDamageByRow[i] += res.damageByRow[i] || 0;
    run.peakMult = Math.max(run.peakMult, res.peakMult);
    run.totalKills += res.kills;
    const compiled = compileRig(run.grid, meta.foundry, run.devilCurses);
    run.peakDps = Math.max(run.peakDps, compiled.dps.single);
    run.hull = combatSim.player.hull;
    run.overdrive = combatSim.player.overdrive;

    if (!res.victory) {
        const defeatCogs = Math.max(1, Math.floor(run.act * 2));
        run.cogsEarned += defeatCogs;
        meta.cogs += defeatCogs;
        recordDailyIfEligible(false);
        saveMeta(meta);
        saveRun(null);
        showRecap(false);
        return;
    }

    run.cogsEarned += res.cogs;
    meta.cogs += res.cogs;
    const finishedLabel = stageLabel(run.act, run.waveInAct, run.isBoss);
    run.waveHistory.push({ label: finishedLabel, stars: res.stars });
    run.lastClearLabel = `${finishedLabel} CLEAR`;
    run.lastClearStars = res.stars;

    run.telemetry.wavesCompleted += 1;
    run.telemetry.lastHullLost = res.hullLost;
    run.telemetry.avgMoveSpeed = res.avgMoveSpeed;

    const clearedAct3Boss = run.isBoss && run.act === 3 && !run.endless;
    if (clearedAct3Boss) {
        if (run.ascensionTier >= meta.unlockedAscension && meta.unlockedAscension < ASCENSIONS.length) {
            meta.unlockedAscension = run.ascensionTier + 1;
        }
        recordDailyIfEligible(true);
        saveMeta(meta);
        run.phase = 'victory';
        saveRun(run);
        showRecap(true);
        return;
    }

    const wasBoss = run.isBoss;
    const finishedAct = run.act;
    const finishedWave = run.waveInAct;
    const next = nextStageOf(run.act, run.waveInAct, run.isBoss);
    run.act = next.act;
    run.waveInAct = next.waveInAct;
    run.isBoss = next.isBoss;

    if (wasBoss) {
        const healAmt = run.ascensionTier === 1 ? run.maxHull : 1;
        run.hull = Math.min(run.maxHull, run.hull + healAmt);
    }

    const stepKey = `${finishedAct}-${finishedWave}-${wasBoss ? 'B' : 'W'}`;
    // Roll Pure Archero-2 Draft (using the ACT of the wave we're preparing for, or Boss high rarity!)
    run.draftChoices = rollArcheroDraft(run.seed, stepKey, run.act, run.grid, meta.foundry, wasBoss);
    // Roll Randomly Scattered Special Event (Devil / Angel / Valkyrie / Overdrive Forge)!
    run.pendingEvent = rollRandomEvent(
        run.seed, stepKey, finishedAct, finishedWave, wasBoss,
        res.hullLost, run.hull, run.maxHull, run.grid,
        run.devilCurses, run.ascensionTier, meta.foundry
    );
    run.nextPlan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.grid, run.telemetry, run.ascensionTier, run.devilCurses
    );
    run.phase = 'rig';
    selectedCell = null;
    pendingReplace = null;

    saveMeta(meta);
    saveRun(run);

    toast(`${finishedLabel} CLEARED · ${'★'.repeat(res.stars)} · +${res.cogs}⚙ Cogs!`, 'gold');
    showScreen('rig');
}

function recordDailyIfEligible(won) {
    if (!run || run.mode !== 'daily' || run.devUsed || !run.dateKey) return;
    if (meta.dailyRecords[run.dateKey]) return;
    meta.dailyRecords[run.dateKey] = {
        won, act: run.act, waveInAct: run.waveInAct,
        stars: run.waveHistory.reduce((s, w) => s + w.stars, 0),
        peakDps: run.peakDps,
    };
}

// --- MOUNTING A CARD INTO THE 3×3 GRID ---------------------------------------
function applyCardToRig(cardId, stamp = null, onComplete = null) {
    const def = getCardDef(cardId);
    if (!def || !run) return;
    const existing = findCardInGrid(run.grid, cardId);

    if (existing) {
        const cell = run.grid[existing.row][existing.col];
        cell.level = Math.min(3, (cell.level || 1) + 1);
        if (stamp) cell.stamp = stamp;
        applyImmediateHullBonus(def);
        audio.playShopBuy(true);
        toast(`UPGRADED ${def.icon} ${def.name} → Lv.${cell.level}!`, 'gold');
        finishDraftStep(onComplete);
        return;
    }

    const emptyCol = run.grid[def.row].findIndex(x => x === null);
    if (emptyCol >= 0) {
        run.grid[def.row][emptyCol] = makeCell(cardId, 1, stamp);
        applyImmediateHullBonus(def);
        audio.playShopBuy(true);
        toast(`Mounted ${def.icon} ${def.name} in ${ROW_META[def.row].label} Row!`, 'mint');
        finishDraftStep(onComplete);
        return;
    }

    // Row is full (3/3): let player tap which of the 3 cells in that Row to replace!
    pendingReplace = { id: cardId, stamp, row: def.row, onComplete };
    renderRigScreen();
    toast(`${ROW_META[def.row].label} Row is full — tap a glowing cell to replace!`, 'gold');
}

function applyImmediateHullBonus(def) {
    if (def?.ship?.bonusHull) {
        run.maxHull += def.ship.bonusHull;
        run.hull = Math.min(run.maxHull, run.hull + def.ship.bonusHull);
    }
}

function finishDraftStep(onComplete) {
    pendingReplace = null;
    saveRun(run);
    syncTestRange(true);
    renderRigScreen();
    if (typeof onComplete === 'function') onComplete();
}

// --- RANDOM SPECIAL EVENTS MODAL (Devil / Angel / Valkyrie / Forge) ----------
function maybeOpenPendingEvent() {
    if (!run || !run.pendingEvent) return;
    const ev = run.pendingEvent;
    const cardEl = $('event-card');
    cardEl.className = `modal-card wide event-card ${ev.kind}`;
    $('ev-eyebrow').textContent = ev.kind === 'devil' ? '😈 RANDOM ENCOUNTER · DEVIL ROOM'
        : ev.kind === 'angel' ? '😇 RANDOM ENCOUNTER · ANGEL SANCTUARY'
            : ev.kind === 'valkyrie' ? '⚔ RANDOM ENCOUNTER · VALKYRIE'
                : '🔧 RANDOM ENCOUNTER · OVERDRIVE FORGE';
    $('ev-title').textContent = ev.title;
    $('ev-sub').textContent = ev.subtitle;

    const body = $('ev-body');
    const closeEv = () => {
        run.pendingEvent = null;
        saveRun(run);
        $('modal-event').classList.add('hidden');
        syncTestRange(true);
        renderRigScreen();
    };

    if (ev.kind === 'devil') {
        const def = getCardDef(ev.offerCard.id);
        const tag = TAGS[def.tag];
        body.innerHTML = `
            <div class="event-offer-box" style="border-color:#ff4a68">
                <div style="font-size:2.2rem;color:${def.color}">${def.icon}</div>
                <div>
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                        <span class="stamp-badge devil">😈 DEVIL STAMP (+55%)</span>
                        <span class="badge" style="color:${RARITIES[def.rarity].color};border-color:${RARITIES[def.rarity].color}">${RARITIES[def.rarity].label.toUpperCase()}</span>
                        <span class="tag-pill" style="color:${tag.color}">${tag.icon} ${tag.label}</span>
                    </div>
                    <strong style="font-size:1.05rem">${def.name}</strong>
                    <div class="muted-xs">${def.desc}</div>
                </div>
            </div>
            <div class="event-choices three">
                <button id="ev-devil-blood" class="btn btn-danger" ${ev.canPayBlood ? '' : 'disabled'}>
                    <span>PAY BLOOD (-1 MAX ♥)</span>
                    <span class="btn-sub">Claim ${def.name} safely</span>
                </button>
                <button id="ev-devil-curse" class="btn btn-gold">
                    <span>ACCEPT CURSE</span>
                    <span class="btn-sub">⚠ ${ev.curse.label}</span>
                </button>
                <button id="ev-devil-refuse" class="btn btn-ghost">
                    <span>REFUSE DEVIL</span>
                    <span class="btn-sub">Walk away unharmed</span>
                </button>
            </div>
        `;
        $('ev-devil-blood').onclick = () => {
            if (run.maxHull <= 1) return;
            run.maxHull -= 1;
            run.hull = Math.min(run.hull, run.maxHull);
            run.pendingEvent = null;
            $('modal-event').classList.add('hidden');
            applyCardToRig(ev.offerCard.id, 'devil');
        };
        $('ev-devil-curse').onclick = () => {
            if (!run.devilCurses.includes(ev.curse.id)) run.devilCurses.push(ev.curse.id);
            run.pendingEvent = null;
            $('modal-event').classList.add('hidden');
            toast(`PACT SEALED: ${ev.curse.label}!`, 'danger');
            applyCardToRig(ev.offerCard.id, 'devil');
        };
        $('ev-devil-refuse').onclick = closeEv;
    } else if (ev.kind === 'angel') {
        const curseInfo = ev.curseToCleanse ? DEVIL_CURSE_MAP[ev.curseToCleanse] : null;
        body.innerHTML = `
            <div class="event-choices three">
                <button id="ev-angel-heal" class="btn btn-mint">
                    <span>♥ HEAL +1 MAX HULL</span>
                    <span class="btn-sub">Restore to full ♥</span>
                </button>
                <button id="ev-angel-rank" class="btn btn-cyan">
                    <span>⬆ LEVEL UP RIG</span>
                    <span class="btn-sub">+1 Level to a mounted card</span>
                </button>
                <button id="ev-angel-cleanse" class="btn btn-gold" ${ev.canCleanse ? '' : 'disabled'}>
                    <span>✨ CLEANSE CURSE</span>
                    <span class="btn-sub">${curseInfo ? `Erase ${curseInfo.label}` : 'No curses active'}</span>
                </button>
            </div>
        `;
        $('ev-angel-heal').onclick = () => {
            run.maxHull += 1; run.hull = run.maxHull;
            audio.playShopBuy(true);
            toast('Angel restored full Hull +1 Max ♥!', 'mint');
            closeEv();
        };
        $('ev-angel-rank').onclick = () => {
            const upgradable = [];
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
                if (run.grid[r][c] && (run.grid[r][c].level || 1) < 3) upgradable.push(run.grid[r][c]);
            }
            if (upgradable.length) {
                upgradable[0].level += 1;
                audio.playShopBuy(true);
                toast(`Angel blessed ${getCardDef(upgradable[0].id).name} → Lv.${upgradable[0].level}!`, 'mint');
            }
            closeEv();
        };
        $('ev-angel-cleanse').onclick = () => {
            if (!ev.curseToCleanse) return;
            run.devilCurses = run.devilCurses.filter(c => c !== ev.curseToCleanse);
            audio.playShopBuy(true);
            toast(`Cleansed ${curseInfo.label}! Kept your Devil Card!`, 'gold');
            closeEv();
        };
    } else if (ev.kind === 'valkyrie') {
        const cardsHtml = ev.cards.map((c, idx) => {
            const def = getCardDef(c.id);
            const rar = RARITIES[def.rarity];
            const tag = TAGS[def.tag];
            return `
                <button class="archero-card" data-valk="${idx}" style="border-color:${rar.color}">
                    <div>
                        <span class="badge" style="color:${rar.color};border-color:${rar.color}">${rar.label.toUpperCase()} · ${ROW_META[def.row].label}</span>
                        <span class="tag-pill" style="color:${tag.color};margin-left:4px">${tag.icon} ${tag.label}</span>
                        <div class="archero-icon" style="color:${def.color}">${def.icon}</div>
                        <div class="archero-name">${def.name}</div>
                        <div class="archero-desc">${def.desc}</div>
                    </div>
                    <div class="archero-foot"><span style="color:${rar.color}">CLAIM RELIC</span></div>
                </button>
            `;
        }).join('');
        body.innerHTML = `
            <div class="event-choices three">
                ${cardsHtml}
                <button id="ev-valk-temper" class="archero-card" style="border-color:#ffd147">
                    <div>
                        <span class="badge badge-gold">TEMPER RIG</span>
                        <div class="archero-icon" style="color:#ffd147">⚒</div>
                        <div class="archero-name">Upgrade 2 Cards</div>
                        <div class="archero-desc">Level up 2 mounted cards on your 3×3 Rig (+1 Level each)!</div>
                    </div>
                    <div class="archero-foot"><span class="accent-gold">INSTANT BOOST</span></div>
                </button>
            </div>
        `;
        body.querySelectorAll('[data-valk]').forEach(b => {
            b.onclick = () => {
                const pick = ev.cards[Number(b.dataset.valk)];
                run.pendingEvent = null;
                $('modal-event').classList.add('hidden');
                applyCardToRig(pick.id, null);
            };
        });
        $('ev-valk-temper').onclick = () => {
            let count = 0;
            for (let r = 0; r < 3 && count < 2; r++) for (let c = 0; c < 3 && count < 2; c++) {
                if (run.grid[r][c] && (run.grid[r][c].level || 1) < 3) { run.grid[r][c].level += 1; count++; }
            }
            audio.playShopBuy(true);
            toast(`Valkyrie tempered ${count} cards on your Rig!`, 'gold');
            closeEv();
        };
    } else {
        // Overdrive Forge!
        const mounted = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            if (run.grid[r][c] && !run.grid[r][c].stamp) mounted.push({ r, c, cell: run.grid[r][c] });
        }
        body.innerHTML = `
            <div class="event-choices">
                <button id="ev-forge-gold" class="btn btn-gold" ${mounted.length ? '' : 'disabled'}>
                    <span>★ STAMP GOLD SEAL (+35%)</span>
                    <span class="btn-sub">${mounted.length ? `Supercharge ${getCardDef(mounted[0].cell.id).name}` : 'All cards already stamped'}</span>
                </button>
                <button id="ev-forge-bomb" class="btn btn-cyan">
                    <span>✦ +1 OVERDRIVE BOMB</span>
                    <span class="btn-sub">Stock Smart-Bomb + Heal +1 ♥</span>
                </button>
            </div>
        `;
        $('ev-forge-gold').onclick = () => {
            if (mounted.length) {
                mounted[0].cell.stamp = 'gold';
                audio.playShopBuy(true);
                toast(`Stamped Gold Seal (+35%) on ${getCardDef(mounted[0].cell.id).name}!`, 'gold');
            }
            closeEv();
        };
        $('ev-forge-bomb').onclick = () => {
            run.overdrive = Math.min(3, run.overdrive + 1);
            run.hull = Math.min(run.maxHull, run.hull + 1);
            audio.playShopBuy(true);
            toast('Forged +1 Overdrive Bomb & +1 ♥!', 'mint');
            closeEv();
        };
    }

    $('modal-event').classList.remove('hidden');
}

// --- 3×3 TACTICAL RIG & DRAFT SCREEN RENDERING -------------------------------
function syncTestRange(showDelta = true) {
    if (!run) return;
    const compiled = compileRig(run.grid, meta.foundry, run.devilCurses);
    if (!rangeSim.plan) {
        rangeSim.startWave({
            rigGrid: run.grid, chassisId: run.chassisId,
            metaBonuses: meta.foundry, devilCurses: run.devilCurses,
            plan: { cfg: { act: run.act }, isBoss: false },
        });
    } else {
        rangeSim.updateTestRangeLoadout(run.grid, run.chassisId, meta.foundry, run.devilCurses);
    }

    run.nextPlan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.grid, run.telemetry, run.ascensionTier, run.devilCurses
    );

    const cal = compiled.caliber;
    const calEl = $('range-caliber');
    calEl.textContent = cal.label;
    calEl.style.borderColor = cal.color;
    calEl.style.color = cal.color;
    $('range-single').textContent = compiled.dps.single.toLocaleString();
    $('range-swarm').textContent = compiled.dps.swarm.toLocaleString();
    $('range-proj').textContent = compiled.dps.projPerSec;

    const deltaEl = $('range-delta');
    if (showDelta && lastSingleDps > 0 && compiled.dps.single !== lastSingleDps) {
        const pct = Math.round(((compiled.dps.single - lastSingleDps) / lastSingleDps) * 100);
        deltaEl.textContent = `${pct >= 0 ? '+' : ''}${pct}% DPS`;
        deltaEl.classList.toggle('neg', pct < 0);
        deltaEl.classList.remove('hidden');
    } else if (!showDelta) {
        deltaEl.classList.add('hidden');
    }
    lastSingleDps = compiled.dps.single;
}

function renderRigScreen() {
    if (!run) return;
    const compiled = compileRig(run.grid, meta.foundry, run.devilCurses);
    const hasDraft = Array.isArray(run.draftChoices) && run.draftChoices.length > 0;

    $('rig-stage-badge').textContent = run.lastClearLabel || 'RIG BAY';
    $('rig-stars').textContent = '★'.repeat(run.lastClearStars || 3);
    $('rig-hull').textContent = '♥'.repeat(run.hull) + '♡'.repeat(Math.max(0, run.maxHull - run.hull));
    $('rig-bombs').textContent = `✦ ×${run.overdrive}`;

    const deployBtn = $('btn-deploy');
    deployBtn.disabled = hasDraft || !!pendingReplace;
    deployBtn.textContent = hasDraft ? 'PICK 1 CARD BELOW' : `DEPLOY ${stageLabel(run.act, run.waveInAct, run.isBoss)} →`;

    // 1. Archero-2 Draft Panel
    const draftPanel = $('draft-panel');
    if (hasDraft && !pendingReplace) {
        draftPanel.classList.remove('hidden');
        const tierTxt = run.act <= 1 ? 'ACT 1: FINE / RARE' : run.act === 2 ? 'ACT 2: EPIC UNLOCKED' : 'ACT 3: LEGENDARY UNLOCKED';
        $('draft-act-tier').textContent = tierTxt;
        $('draft-cards').innerHTML = run.draftChoices.map((pick, idx) => {
            const def = getCardDef(pick.id);
            const rar = RARITIES[def.rarity];
            const tag = TAGS[def.tag];
            const rowMeta = ROW_META[def.row];
            const prev = previewDraftCard(run.grid, pick.id, pick.stamp, meta.foundry, run.devilCurses);
            const actionTxt = prev.mode === 'upgrade' ? '⬆ LEVEL UP!' : prev.mode === 'replace' ? '⇄ REPLACE IN ROW' : `+ MOUNT (${rowMeta.label})`;
            return `
                <button class="archero-card" data-draft="${idx}" style="border-color:${rar.color}">
                    <div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap">
                            <span class="badge" style="color:${rar.color};border-color:${rar.color}">${rar.label.toUpperCase()} · ${rowMeta.label}</span>
                            <span class="tag-pill" style="color:${tag.color}">${tag.icon} ${tag.label}</span>
                        </div>
                        <div class="archero-icon" style="color:${def.color}">${def.icon}</div>
                        <div class="archero-name">${def.name}</div>
                        <div class="mono" style="font-size:0.66rem;color:${rowMeta.color};margin:2px 0">${def.arrows}</div>
                        <div class="archero-desc">${def.desc}</div>
                    </div>
                    <div class="archero-foot">
                        <span style="color:${rar.color}">${actionTxt}</span>
                        ${prev.newColLinks > 0
                            ? `<span class="merge-badge">⚡ COL LINK!</span>`
                            : prev.pct > 0 ? `<span class="dps-preview">+${prev.pct}% DPS</span>` : '<span class="muted-xs">UTILITY</span>'}
                    </div>
                </button>
            `;
        }).join('');

        $('draft-cards').querySelectorAll('[data-draft]').forEach(btn => {
            btn.onclick = () => {
                const pick = run.draftChoices[Number(btn.dataset.draft)];
                run.draftChoices = null;
                applyCardToRig(pick.id, pick.stamp, () => maybeOpenPendingEvent());
            };
        });
    } else {
        draftPanel.classList.add('hidden');
    }

    // 2. Pending Replace Banner (when picking a 4th card for a full row)
    const repBanner = $('replace-banner');
    if (pendingReplace) {
        const def = getCardDef(pendingReplace.id);
        repBanner.classList.remove('hidden');
        repBanner.innerHTML = `
            <span>TAP A GLOWING CELL IN ROW ${pendingReplace.row + 1} (${ROW_META[pendingReplace.row].label}) TO MOUNT ${def.icon} ${def.name}</span>
            <button id="btn-cancel-replace" class="btn btn-sm btn-ghost">CANCEL</button>
        `;
        $('btn-cancel-replace').onclick = () => {
            const cb = pendingReplace.onComplete;
            pendingReplace = null;
            renderRigScreen();
            if (typeof cb === 'function') cb();
        };
    } else {
        repBanner.classList.add('hidden');
    }

    // 3. The 3×3 Tactical Rig Grid!
    const resonantSet = new Set();
    for (const col of compiled.columns) {
        for (const r of col.rows) resonantSet.add(`${r}:${col.col}`);
    }

    const gridEl = $('rig-grid');
    gridEl.innerHTML = ROW_META.map((rm, r) => {
        const cellsHtml = Array.from({ length: GRID_COLS }, (_, c) => {
            const cell = run.grid[r][c];
            const isSel = selectedCell && selectedCell.row === r && selectedCell.col === c;
            const isRep = pendingReplace && pendingReplace.row === r;
            const isRes = resonantSet.has(`${r}:${c}`);

            if (!cell) {
                return `
                    <div class="rig-cell empty ${isSel ? 'selected' : ''} ${isRep ? 'replaceable' : ''}" data-r="${r}" data-c="${c}">
                        <span class="muted-xs">EMPTY</span>
                    </div>
                `;
            }
            const def = getCardDef(cell.id);
            const tag = TAGS[def.tag];
            const rar = RARITIES[def.rarity];
            const stampCls = cell.stamp === 'gold' ? 'stamp-gold' : cell.stamp === 'devil' ? 'stamp-devil' : '';
            return `
                <div class="rig-cell ${stampCls} ${isSel ? 'selected' : ''} ${isRep ? 'replaceable' : ''} ${isRes ? 'resonant' : ''}"
                     data-r="${r}" data-c="${c}" draggable="true" style="border-color:${isSel ? '#ffd147' : rar.color + '88'}">
                    <div class="cell-top">
                        <span class="tag-pill" style="color:${tag.color}">${tag.icon} ${tag.label}</span>
                        <span class="tier-stars">Lv.${cell.level || 1}</span>
                    </div>
                    <div class="cell-mid">
                        <span class="cell-icon" style="color:${def.color}">${def.icon}</span>
                        <div>
                            <div class="cell-name">${def.name}</div>
                            <div class="cell-arrows">${def.arrows}</div>
                        </div>
                    </div>
                    <div class="cell-foot">
                        <span style="color:${rar.color}">${rar.label.toUpperCase()}</span>
                        ${cell.stamp ? `<span class="stamp-badge ${cell.stamp}">${cell.stamp === 'gold' ? '★ +35%' : '😈 +55%'}</span>` : (isRep ? '<span class="merge-badge">REPLACE</span>' : '')}
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="rig-row">
                <div class="row-label" style="color:${rm.color};border-color:${rm.color}55">
                    <span>${rm.label}</span>
                    ${compiled.rowFull[r] ? '<span class="row-full-pip">+15%</span>' : ''}
                </div>
                ${cellsHtml}
            </div>
        `;
    }).join('');

    // Wire click-to-swap (within row) + drag-and-drop (within row) + pending replace!
    gridEl.querySelectorAll('.rig-cell').forEach(el => {
        const r = Number(el.dataset.r), c = Number(el.dataset.c);
        el.onclick = () => {
            if (pendingReplace && pendingReplace.row === r) {
                const { id, stamp, onComplete } = pendingReplace;
                run.grid[r][c] = makeCell(id, 1, stamp);
                applyImmediateHullBonus(getCardDef(id));
                audio.playShopBuy(true);
                toast(`Replaced slot with ${getCardDef(id).name}!`, 'mint');
                finishDraftStep(onComplete);
                return;
            }
            if (selectedCell && selectedCell.row === r && selectedCell.col !== c) {
                [run.grid[r][selectedCell.col], run.grid[r][c]] = [run.grid[r][c], run.grid[r][selectedCell.col]];
                selectedCell = null;
                saveRun(run);
                audio.playShopBuy(false);
                syncTestRange(true);
                renderRigScreen();
                return;
            }
            selectedCell = (selectedCell && selectedCell.row === r && selectedCell.col === c) ? null : { row: r, col: c };
            renderRigScreen();
        };
        el.ondragstart = (e) => { dragSource = { row: r, col: c }; e.dataTransfer.effectAllowed = 'move'; };
        el.ondragover = (e) => { if (dragSource && dragSource.row === r) e.preventDefault(); };
        el.ondrop = (e) => {
            e.preventDefault();
            if (dragSource && dragSource.row === r && dragSource.col !== c) {
                [run.grid[r][dragSource.col], run.grid[r][c]] = [run.grid[r][c], run.grid[r][dragSource.col]];
                selectedCell = null;
                saveRun(run);
                audio.playShopBuy(false);
                syncTestRange(true);
                renderRigScreen();
            }
            dragSource = null;
        };
    });

    // 4. Vertical Column Synergies Strip!
    const synEl = $('rig-synergies');
    if (compiled.columns.length) {
        synEl.innerHTML = compiled.columns.map(col => `
            <span class="syn-pill" style="color:${col.color}">
                COL ${col.col + 1} (${col.tier}× ${TAGS[col.tag].icon}) · ${col.label}
            </span>
        `).join('');
    } else {
        synEl.innerHTML = '<span class="muted-xs">Tip: Align 2+ matching Tags (⚡🔥❄🚀🌀) in the same Column to unlock Evolution Synergies!</span>';
    }

    // 5. Next Wave Intel + Devil Curses
    const plan = run.nextPlan;
    if (plan) {
        $('intel-detected').textContent = `ARCHITECT SCAN: ${plan.detected}`;
        $('intel-counter').textContent = `NEXT (${stageLabel(run.act, run.waveInAct, run.isBoss)}): ${plan.counterLabel}`;
        const badges = [];
        badges.push(`<span class="badge badge-danger">${plan.isBoss ? 'ACT BOSS' : `${plan.counterShare}% COUNTER`}</span>`);
        if (plan.mercyActive) badges.push('<span class="badge badge-cyan">MERCY BREATHER</span>');
        for (const cId of run.devilCurses) {
            const info = DEVIL_CURSE_MAP[cId];
            badges.push(`<span class="threat-strip">😈 ${info?.label || cId}</span>`);
        }
        $('intel-badges').innerHTML = badges.join('');
    }
}

// --- TITLE, FOUNDRY, RECAP & BLUEPRINT SHOWCASE ------------------------------
function renderTitle() {
    const saved = loadRun();
    const canContinue = saved && saved.phase !== 'victory';
    $('btn-continue').classList.toggle('hidden', !canContinue);
    if (canContinue) {
        $('continue-meta').textContent = `${stageLabel(saved.act, saved.waveInAct, saved.isBoss)} · ${CHASSIS_MAP[saved.chassisId]?.name || ''}`;
    }

    const dk = dateKey();
    const dRec = meta.dailyRecords[dk];
    $('daily-label').textContent = `★ DAILY RUN #${dailyNumber(dk)}`;
    $('daily-sub').textContent = dRec
        ? (dRec.won ? `CLEARED · ${dRec.stars}★ · ${dRec.peakDps} DPS` : `ATTEMPTED · ACT ${dRec.act}-${dRec.waveInAct}`)
        : 'Shared Seed · 1st Finish Ranks';

    $('title-cogs').textContent = `⚙ ${meta.cogs} COGS`;
    const spentRanks = Object.values(meta.foundry).reduce((a, b) => a + b, 0);
    $('foundry-spent').textContent = `${spentRanks}/20`;

    $('chassis-grid').innerHTML = CHASSIS.map(ch => {
        const unlocked = meta.unlockedChassis.includes(ch.id);
        const sel = meta.selectedChassis === ch.id;
        return `
            <button class="chassis-card ${sel ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-chassis="${ch.id}">
                <div class="chassis-top">
                    <span style="color:${ch.color}">${ch.name}</span>
                    <span class="mono" style="font-size:0.72rem;color:${unlocked ? '#52ffb8' : '#ffd147'}">
                        ${unlocked ? (sel ? 'EQUIPPED' : 'READY') : `🔒 ${ch.cost}⚙`}
                    </span>
                </div>
                <div class="chassis-desc">${ch.desc}</div>
            </button>
        `;
    }).join('');
    $('chassis-grid').querySelectorAll('[data-chassis]').forEach(btn => {
        btn.onclick = () => {
            const id = btn.dataset.chassis, ch = CHASSIS_MAP[id];
            if (meta.unlockedChassis.includes(id)) { meta.selectedChassis = id; saveMeta(meta); audio.unlock(); audio.playShopBuy(false); renderTitle(); }
            else if (meta.cogs >= ch.cost) { meta.cogs -= ch.cost; meta.unlockedChassis.push(id); meta.selectedChassis = id; saveMeta(meta); audio.unlock(); audio.playShopBuy(true); toast(`Unlocked ${ch.name}!`, 'gold'); renderTitle(); }
            else { audio.unlock(); audio.playError(); toast(`Need ${ch.cost} Cogs`, 'danger'); }
        };
    });

    const asc = ASCENSIONS[meta.selectedAscension - 1] || ASCENSIONS[0];
    $('asc-badge').textContent = `TIER ${asc.tier} · ${asc.name.toUpperCase()}`;
    $('asc-desc').textContent = asc.desc;
    $('asc-pills').innerHTML = ASCENSIONS.map(a => {
        const unlocked = a.tier <= meta.unlockedAscension;
        const sel = a.tier === meta.selectedAscension;
        return `<button class="asc-btn ${sel ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-asc="${a.tier}" ${unlocked ? '' : 'disabled'}>T${a.tier}</button>`;
    }).join('');
    $('asc-pills').querySelectorAll('[data-asc]').forEach(btn => {
        btn.onclick = () => { meta.selectedAscension = Number(btn.dataset.asc); saveMeta(meta); renderTitle(); };
    });
}

function renderFoundry() {
    $('foundry-cogs').textContent = `⚙ ${meta.cogs} AVAILABLE`;
    $('foundry-list').innerHTML = FOUNDRY_PATHS.map(p => {
        const rank = meta.foundry[p.id] || 0;
        const pips = Array.from({ length: p.max }, (_, i) => `<span class="f-pip ${i < rank ? 'on' : ''}"></span>`).join('');
        return `
            <div class="foundry-row">
                <div>
                    <strong style="color:${p.color}">${p.name} (${rank}/${p.max})</strong>
                    <div class="muted-xs">${p.perRank}</div>
                    <div class="foundry-pips">${pips}</div>
                </div>
                <button class="btn btn-gold btn-sm" data-upgrade-path="${p.id}" ${rank < p.max && meta.cogs >= 5 ? '' : 'disabled'}>
                    ${rank >= p.max ? 'MAX' : '+1 (5⚙)'}
                </button>
            </div>
        `;
    }).join('');
    $('foundry-list').querySelectorAll('[data-upgrade-path]').forEach(btn => {
        btn.onclick = () => {
            const id = btn.dataset.upgradePath;
            if ((meta.foundry[id] || 0) >= 5 || meta.cogs < 5) return;
            meta.cogs -= 5; meta.foundry[id] = (meta.foundry[id] || 0) + 1;
            saveMeta(meta); audio.unlock(); audio.playShopBuy(false); renderFoundry(); renderTitle();
        };
    });
}

function showRecap(won) {
    const compiled = compileRig(run.grid, meta.foundry, run.devilCurses);
    $('recap-eyebrow').textContent = run.mode === 'daily' ? `DAILY RUN #${dailyNumber(run.dateKey)}` : 'FREE PLAY RUN';
    $('recap-title').textContent = won
        ? (run.endless ? `ENDLESS ENDED — ACT ${run.act}` : 'VICTORY — OMNIGON CORE SHATTERED!')
        : `HULL BREACHED ON ${stageLabel(run.act, run.waveInAct, run.isBoss)}`;

    $('recap-grid').innerHTML = run.waveHistory.map(w => `
        <span class="recap-wave-pill">${w.label} <span class="accent-gold">${'★'.repeat(w.stars)}</span></span>
    `).join('') || '<span class="muted-sm">No waves cleared yet.</span>';

    $('recap-stats').innerHTML = `
        <div class="stat-box"><span class="lbl">CALIBER</span><strong style="color:${compiled.caliber.color}">${compiled.caliber.label.split(' ')[0]}</strong></div>
        <div class="stat-box"><span class="lbl">PEAK DPS</span><strong class="accent-cyan">${compiled.dps.single.toLocaleString()}</strong></div>
        <div class="stat-box"><span class="lbl">COGS EARNED</span><strong class="accent-gold">+${run.cogsEarned} ⚙</strong></div>
    `;

    const maxRowDmg = Math.max(1, ...run.totalDamageByRow);
    $('recap-dps-bars').innerHTML = ROW_META.map((rm, r) => {
        const dmg = Math.round(run.totalDamageByRow[r] || 0);
        const pct = Math.max(2, Math.round((dmg / maxRowDmg) * 100));
        return `
            <div class="dps-bar-row">
                <span class="mono" style="color:${rm.color}">ROW ${r + 1} ${rm.label}</span>
                <div class="dps-track"><div class="dps-fill" style="width:${dmg > 0 ? pct : 0}%;background:${rm.color}"></div></div>
                <span class="mono">${dmg >= 1000 ? `${(dmg / 1000).toFixed(1)}k` : dmg}</span>
            </div>
        `;
    }).join('');

    $('btn-endless').classList.toggle('hidden', !won);
    $('modal-recap').classList.remove('hidden');
}

function checkBlueprintHash() {
    const hash = location.hash || '';
    if (!hash.startsWith('#gun=')) return;
    const decoded = decodeGunBlueprint(hash.slice(5));
    if (!decoded) return;
    activeBlueprint = decoded;
    const compiled = compileRig(decoded.grid, {}, []);
    bpSim.startWave({
        rigGrid: decoded.grid, chassisId: decoded.chassisId,
        metaBonuses: {}, devilCurses: [],
        plan: { cfg: { act: 1 }, isBoss: false },
    });
    $('bp-title').textContent = `${CHASSIS_MAP[decoded.chassisId]?.name || 'Custom Rig'} — 3×3 Test Fire`;
    $('bp-caliber').textContent = compiled.caliber.label;
    $('bp-dps').textContent = `${compiled.dps.single.toLocaleString()} DPS`;
    $('bp-slots').innerHTML = decoded.grid.flat().map((cell, i) => {
        const def = cell ? getCardDef(cell.id) : null;
        return `<div class="bp-slot-pill">${def ? `<span style="color:${def.color}">${def.icon} ${def.short}</span>` : `<span class="muted-xs">—</span>`}</div>`;
    }).join('');
    $('modal-blueprint').classList.remove('hidden');
}

// --- INPUTS & HUD ------------------------------------------------------------
window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (screen !== 'combat') return;
    if (k === 'escape' || k === 'p') togglePause();
    else if (k === ' ' && !paused) { e.preventDefault(); triggerDashFromInput(); }
    else if ((k === 'q' || k === 'shift' || k === 'e') && !paused) combatSim.triggerOverdrive();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

arenaCanvas.addEventListener('mousemove', (e) => { pointer.mouseX = e.clientX; pointer.mouseY = e.clientY; pointer.hasMouse = true; });
arenaCanvas.addEventListener('mousedown', (e) => {
    audio.unlock();
    if (screen !== 'combat' || paused) return;
    if (e.button === 2) triggerDashFromInput();
    else { pointer.mouseDown = true; pointer.hasMouse = true; pointer.mouseX = e.clientX; pointer.mouseY = e.clientY; }
});
window.addEventListener('mouseup', () => { pointer.mouseDown = false; });
arenaCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

arenaCanvas.addEventListener('touchstart', (e) => {
    audio.unlock();
    if (screen !== 'combat' || paused) return;
    const t = e.changedTouches[0];
    if (!t || pointer.touchId !== null) return;
    pointer.touchId = t.identifier;
    pointer.touchOriginX = t.clientX; pointer.touchOriginY = t.clientY;
    pointer.touchMoveX = 0; pointer.touchMoveY = 0; pointer.hasMouse = false;
}, { passive: true });
arenaCanvas.addEventListener('touchmove', (e) => {
    if (pointer.touchId === null) return;
    for (const t of e.changedTouches) {
        if (t.identifier === pointer.touchId) {
            const dx = t.clientX - pointer.touchOriginX, dy = t.clientY - pointer.touchOriginY;
            const d = Math.hypot(dx, dy);
            if (d > 4) { const mag = Math.min(1, d / 52); pointer.touchMoveX = (dx / d) * mag; pointer.touchMoveY = (dy / d) * mag; }
            else { pointer.touchMoveX = 0; pointer.touchMoveY = 0; }
        }
    }
}, { passive: true });
const clearTouch = (e) => {
    for (const t of e.changedTouches) {
        if (t.identifier === pointer.touchId) { pointer.touchId = null; pointer.touchMoveX = 0; pointer.touchMoveY = 0; }
    }
};
arenaCanvas.addEventListener('touchend', clearTouch, { passive: true });
arenaCanvas.addEventListener('touchcancel', clearTouch, { passive: true });

function readMoveVector() {
    let mx = pointer.touchMoveX, my = pointer.touchMoveY;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    return { mx, my };
}
function triggerDashFromInput() { const { mx, my } = readMoveVector(); combatSim.triggerDash(mx, my); }
function togglePause() {
    if (waveSettled) return;
    paused = !paused;
    $('pause-wave-info').textContent = `${stageLabel(run.act, run.waveInAct, run.isBoss)} · ${CHASSIS_MAP[run.chassisId]?.name || ''}`;
    $('modal-pause').classList.toggle('hidden', !paused);
}

function updateCombatHud() {
    const p = combatSim.player;
    $('hud-hull').textContent = '♥'.repeat(p.hull) + '♡'.repeat(Math.max(0, p.maxHull - p.hull));
    $('hud-shield').classList.toggle('ready', p.shield > 0);
    $('hud-score').textContent = combatSim.score.toLocaleString();
    $('hud-mult').textContent = `×${combatSim.multiplier.toFixed(1)}`;

    if (combatSim.plan.isBoss && combatSim.boss) {
        $('hud-timer-wrap').classList.add('hidden');
        $('hud-boss-bar').classList.remove('hidden');
        $('hud-boss-name').textContent = combatSim.boss.name;
        $('hud-boss-hp').textContent = `${Math.max(0, Math.ceil(combatSim.boss.hp)).toLocaleString()} / ${combatSim.boss.maxHp.toLocaleString()}`;
        $('hud-boss-fill').style.width = `${Math.max(0, (combatSim.boss.hp / combatSim.boss.maxHp) * 100)}%`;
    } else {
        $('hud-timer-wrap').classList.remove('hidden');
        $('hud-boss-bar').classList.add('hidden');
        $('hud-timer').textContent = Math.max(0, combatSim.plan.cfg.duration - combatSim.time).toFixed(1);
        const qEl = $('hud-quota');
        qEl.textContent = `KILLS ${combatSim.kills} / ${combatSim.plan.cfg.quota}`;
        qEl.classList.toggle('met', combatSim.kills >= combatSim.plan.cfg.quota);
    }

    const feverPct = p.feverTimer > 0 ? (p.feverTimer / 6.0) * 100 : p.fever;
    $('hud-fever-fill').style.width = `${Math.min(100, Math.max(0, feverPct))}%`;
    $('hud-fever-label').textContent = p.feverTimer > 0 ? '★ FEVER ×2!' : 'FEVER';
    $('btn-dash').classList.toggle('cooldown', p.dashCd > 0);
    $('hud-dash-cd').textContent = p.dashCd <= 0 ? 'RDY' : `${p.dashCd.toFixed(1)}s`;
    $('btn-overdrive').classList.toggle('cooldown', p.overdrive <= 0);
    $('hud-bomb-cnt').textContent = `×${p.overdrive}`;
}

function bindUiEvents() {
    $('btn-continue').onclick = () => {
        const saved = loadRun();
        if (!saved) return;
        audio.unlock();
        run = saved;
        if (run.phase === 'rig') {
            showScreen('rig');
            if (!run.draftChoices && run.pendingEvent) maybeOpenPendingEvent();
        } else {
            deployCurrentWave();
        }
    };
    $('btn-daily').onclick = () => startRunAndDeploy({ mode: 'daily', seed: dailySeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension });
    $('btn-free').onclick = () => startRunAndDeploy({ mode: 'free', seed: newFreeSeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension });

    $('btn-foundry').onclick = () => { renderFoundry(); $('modal-foundry').classList.remove('hidden'); };
    $('btn-foundry-close').onclick = () => $('modal-foundry').classList.add('hidden');
    $('btn-foundry-reset').onclick = () => {
        const total = Object.values(meta.foundry).reduce((a, b) => a + b, 0) * 5;
        if (!total) return;
        meta.cogs += total;
        for (const k of Object.keys(meta.foundry)) meta.foundry[k] = 0;
        saveMeta(meta); audio.playShopBuy(false); toast(`Refunded ${total} Cogs!`, 'mint');
        renderFoundry(); renderTitle();
    };

    $('btn-howto').onclick = () => $('modal-howto').classList.remove('hidden');
    $('btn-howto-close').onclick = () => $('modal-howto').classList.add('hidden');

    const openSettings = () => {
        $('set-volume').value = Math.round(settings.volume * 100);
        $('set-shake').value = Math.round(settings.shake * 100);
        $('set-bullet-alpha').value = Math.round(settings.bulletAlpha * 100);
        $('set-autofire').checked = settings.autoFire;
        $('modal-settings').classList.remove('hidden');
    };
    $('btn-settings-title').onclick = openSettings;
    $('btn-settings-pause').onclick = openSettings;
    $('btn-settings-close').onclick = () => {
        settings.volume = Number($('set-volume').value) / 100;
        settings.shake = Number($('set-shake').value) / 100;
        settings.bulletAlpha = Number($('set-bullet-alpha').value) / 100;
        settings.autoFire = $('set-autofire').checked;
        saveSettings(settings); audio.setVolume(settings.volume);
        combatSim.shakeScale = settings.shake; combatSim.bulletAlpha = settings.bulletAlpha;
        $('btn-autofire').classList.toggle('active', settings.autoFire);
        $('modal-settings').classList.add('hidden');
    };

    $('btn-autofire').onclick = () => { settings.autoFire = !settings.autoFire; saveSettings(settings); $('btn-autofire').classList.toggle('active', settings.autoFire); toast(`Auto-Fire ${settings.autoFire ? 'ON' : 'OFF'}`); };
    $('btn-mute').onclick = () => { audio.unlock(); $('btn-mute').textContent = audio.toggleMute() ? '🔇' : '🔊'; };
    $('btn-pause').onclick = togglePause;
    $('btn-resume').onclick = togglePause;
    $('btn-abandon').onclick = () => { paused = false; $('modal-pause').classList.add('hidden'); saveRun(run); showScreen('title'); };
    $('btn-dash').onclick = () => { audio.unlock(); triggerDashFromInput(); };
    $('btn-overdrive').onclick = () => { audio.unlock(); combatSim.triggerOverdrive(); };

    // 3×3 Rig actions
    $('btn-deploy').onclick = () => {
        if (run?.draftChoices?.length || pendingReplace) return;
        audio.unlock();
        deployCurrentWave();
    };
    $('btn-rig-menu').onclick = () => { saveRun(run); showScreen('title'); };
    $('btn-auto-align').onclick = () => {
        if (!run) return;
        const before = compileRig(run.grid, meta.foundry, run.devilCurses);
        run.grid = autoAlignRig(run.grid, meta.foundry, run.devilCurses);
        const after = compileRig(run.grid, meta.foundry, run.devilCurses);
        saveRun(run);
        audio.playShopBuy(after.dps.single > before.dps.single || after.columns.length > before.columns.length);
        toast(after.columns.length > before.columns.length
            ? `AUTO-ALIGNED! Unlocked ${after.columns.length} Vertical Column Link(s)!`
            : `AUTO-ALIGNED! DPS ${before.dps.single} → ${after.dps.single}`, 'mint');
        syncTestRange(true);
        renderRigScreen();
    };

    // Recap actions
    $('btn-share-gun').onclick = async () => {
        const code = encodeGunBlueprint(run.grid, run.chassisId);
        const url = `${location.origin}${location.pathname}#gun=${code}`;
        const compiled = compileRig(run.grid, meta.foundry, run.devilCurses);
        const stars = run.waveHistory.map(w => '★'.repeat(w.stars)).join(' ');
        const text = `SHOOT BIG GUNS 3×3 — ${compiled.caliber.label} (${compiled.dps.single} DPS)\n${stars}\nTest-fire my Rig: ${url}`;
        try { await navigator.clipboard.writeText(text); toast('Copied shareable #gun= 3×3 Blueprint link!', 'mint'); }
        catch { prompt('Copy your #gun= Blueprint:', url); }
    };
    $('btn-endless').onclick = () => {
        $('modal-recap').classList.add('hidden');
        run.endless = true;
        const next = nextStageOf(run.act, run.waveInAct, run.isBoss);
        run.act = next.act; run.waveInAct = next.waveInAct; run.isBoss = next.isBoss;
        run.hull = run.maxHull;
        run.draftChoices = rollArcheroDraft(run.seed, `endless-${run.act}`, run.act, run.grid, meta.foundry, true);
        run.pendingEvent = rollRandomEvent(run.seed, `endless-${run.act}`, 3, 3, true, 0, run.hull, run.maxHull, run.grid, run.devilCurses, run.ascensionTier, meta.foundry);
        run.phase = 'rig';
        saveRun(run);
        showScreen('rig');
    };
    $('btn-recap-again').onclick = () => { $('modal-recap').classList.add('hidden'); startRunAndDeploy({ mode: 'free', seed: newFreeSeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension }); };
    $('btn-recap-menu').onclick = () => { $('modal-recap').classList.add('hidden'); showScreen('title'); };

    $('btn-bp-close').onclick = () => { $('modal-blueprint').classList.add('hidden'); history.replaceState(null, '', location.pathname + location.search); activeBlueprint = null; };
    $('btn-bp-play').onclick = () => {
        if (!activeBlueprint) return;
        $('modal-blueprint').classList.add('hidden');
        startRunAndDeploy({ mode: 'blueprint', seed: newFreeSeed(), chassisId: activeBlueprint.chassisId, ascensionTier: meta.selectedAscension, customGrid: activeBlueprint.grid });
    };

    if (DEV_MODE) {
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:250;display:flex;gap:5px;opacity:0.85;';
        bar.innerHTML = `
            <button id="dev-win" class="btn btn-sm btn-gold" style="padding:4px 8px;font-size:0.7rem;">DEV: WIN</button>
            <button id="dev-devil" class="btn btn-sm btn-danger" style="padding:4px 8px;font-size:0.7rem;">DEV: DEVIL</button>
        `;
        document.body.appendChild(bar);
        $('dev-win').onclick = () => {
            if (screen !== 'combat' || !run || waveSettled) return;
            run.devUsed = true;
            combatSim.kills = Math.max(combatSim.kills, combatSim.plan.cfg.quota);
            combatSim.over = true; combatSim.victory = true;
        };
        $('dev-devil').onclick = () => {
            if (!run || screen !== 'rig') return;
            run.devUsed = true;
            run.pendingEvent = rollRandomEvent(run.seed, `dev-${Date.now()}`, run.act, run.waveInAct, true, 0, run.hull, run.maxHull, run.grid, run.devilCurses, run.ascensionTier, meta.foundry);
            maybeOpenPendingEvent();
        };
    }
}

// --- 60HZ FIXED-STEP LOOP ----------------------------------------------------
let lastTs = performance.now(), accum = 0;
const FIXED_DT = 1 / 60;

function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts; accum += dt;

    while (accum >= FIXED_DT) {
        accum -= FIXED_DT;
        if (screen === 'title') {
            attractSim.step(FIXED_DT, { moveX: 0, moveY: 0, firing: true });
        } else if (screen === 'combat' && !paused && !waveSettled) {
            const { mx, my } = readMoveVector();
            const worldAim = pointer.hasMouse ? arenaRenderer.screenToWorld(pointer.mouseX, pointer.mouseY, combatSim) : { x: 0, y: 0 };
            combatSim.step(FIXED_DT, {
                moveX: mx, moveY: my,
                firing: settings.autoFire || pointer.mouseDown || pointer.touchId !== null,
                hasManualAim: pointer.hasMouse,
                aimX: worldAim.x, aimY: worldAim.y,
            });
            if (combatSim.over) { handleCombatFinished(); break; }
        } else if (screen === 'rig') {
            rangeSim.step(FIXED_DT, { moveX: 0, moveY: 0, firing: true });
        }
        if (activeBlueprint && !$('modal-blueprint').classList.contains('hidden')) {
            bpSim.step(FIXED_DT, { moveX: 0, moveY: 0, firing: true });
        }
    }

    if (screen === 'title') arenaRenderer.render(attractSim);
    else if (screen === 'combat') { arenaRenderer.render(combatSim); updateCombatHud(); }
    else if (screen === 'rig') { rangeRenderer.render(rangeSim); $('range-live').textContent = rangeSim.measuredDps.toLocaleString(); }
    if (activeBlueprint && !$('modal-blueprint').classList.contains('hidden')) bpRenderer.render(bpSim);

    requestAnimationFrame(frame);
}

initAttractDemo();
bindUiEvents();
renderTitle();
checkBlueprintHash();
requestAnimationFrame(frame);
