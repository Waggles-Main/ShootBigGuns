// Main Application Controller for SHOOT BIG GUNS v2.0.
// Manages Title Screen, 60Hz Fixed-Step Combat, Mobile & Desktop Controls,
// Archero-Style Post-Wave 3-Card Draft, Visually Wired Gunsmith Workbench +
// 1-Tap Auto-Sort + 1-Tap Socketing, Ship Chips, Pact Threats, Boss Draft,
// Foundry Meta-Tree, #gun= Blueprint Showcase, and localStorage Save.

import {
    BUS_SLOTS, RARITIES, CHASSIS, CHASSIS_MAP, FOUNDRY_PATHS, ASCENSIONS,
    AUGMENTS, ENEMY_THREAT_INFO, getItemDef, getAugmentDef, getChipDef,
} from './catalog.js';
import {
    dailyNumber, dailySeed, dateKey, newFreeSeed, randomFor,
    encodeGunBlueprint, decodeGunBlueprint,
} from './prng.js';
import {
    makeItemInstance, findMergeTarget, mergeIntoSlot, countChips,
    availableMythicRecipes, forgeMythic, applySocketTool, compileFiringBus,
    autoOptimizeBus, previewItemDelta, previewAugmentDelta,
} from './gun-engine.js';
import {
    initialTelemetry, buildArchitectPlan, rollWaveDraft, rollShopStock, rollBossDraft,
} from './architect.js';
import { SynthAudio } from './audio.js';
import { ArenaSim } from './sim.js';
import { ArenaRenderer } from './renderer.js';

const META_KEY = 'sbgMeta_v1';
const RUN_KEY = 'sbgRun_v2';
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
        foundry: { ordnance: 0, sockets: 0, economy: 0, survival: 0, overdrive: 0 },
        dailyRecords: {},
    };
}

function loadMeta() {
    try {
        const raw = localStorage.getItem(META_KEY);
        if (!raw) return defaultMeta();
        const parsed = JSON.parse(raw);
        return {
            ...defaultMeta(),
            ...parsed,
            foundry: { ...defaultMeta().foundry, ...(parsed.foundry || {}) },
            dailyRecords: parsed.dailyRecords || {},
        };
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
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.shipChips)) parsed.shipChips = [];
        return parsed;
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

let screen = 'title';
let paused = false;
let waveSettled = false;
let run = null;
let activeBlueprint = null;

// Shop workbench interaction state
let selectedSlot = 0;
let armedAugmentIdx = -1;
let armedTool = null;
let lastSingleDps = 0;
let dragFromSlot = -1;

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
    setTimeout(() => el.remove(), 2600);
}

function showScreen(name) {
    screen = name;
    $('screen-title').classList.toggle('active', name === 'title');
    $('screen-combat').classList.toggle('active', name === 'combat');
    $('screen-shop').classList.toggle('active', name === 'shop');
    if (name === 'title') renderTitle();
    if (name === 'shop') {
        syncTestRange(false);
        renderShop();
    }
}

function initAttractDemo() {
    const demoSlots = [
        makeItemInstance('twin_feed'),
        makeItemInstance('splitter_prism'),
        makeItemInstance('pulse_vulcan', { tier: 2, augments: [{ id: 'ricochet_ramp', rarity: 'rare' }] }),
        makeItemInstance('crit_relay'),
        makeItemInstance('arc_coil', { tier: 2 }),
        makeItemInstance('cyclotron_conduit'),
    ];
    attractSim.startWave({
        slots: demoSlots,
        chassisId: 'vanguard',
        metaBonuses: {},
        shipChips: [],
        plan: { cfg: { act: 1 }, isBoss: false },
    });
}

// --- RUN LIFECYCLE -----------------------------------------------------------
function createNewRun({ mode, seed, chassisId, ascensionTier, customSlots = null }) {
    const ch = CHASSIS_MAP[chassisId] || CHASSIS_MAP.vanguard;
    const starter = customSlots
        ? customSlots.map(s => (s ? { ...s, augments: (s.augments || []).map(a => ({ ...a })) } : null))
        : ch.starter.map(s => (s ? makeItemInstance(s.id, s) : null));
    while (starter.length < BUS_SLOTS) starter.push(null);

    const startScrap = 10 + (meta.foundry.economy || 0) * 6;
    return {
        version: 2,
        mode,
        dateKey: mode === 'daily' ? dateKey() : null,
        seed,
        chassisId: ch.id,
        ascensionTier,
        act: 1,
        waveInAct: 1,
        isBoss: false,
        phase: 'combat',
        scrap: startScrap,
        hull: ch.hull,
        maxHull: ch.hull,
        overdrive: 1,
        slots: starter,
        shipChips: [...(ch.starterChips || [])],
        augmentTray: [],
        telemetry: initialTelemetry(),
        shopStock: null,
        shopKey: '1-1',
        rerollsThisShop: 0,
        overclockedActs: {},
        activeBounty: false,
        nextPlan: null,
        waveDraftChoices: null,
        bossDraftChoices: null,
        waveHistory: [],
        totalDamageBySlot: [0, 0, 0, 0, 0, 0],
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

function grantShipChip(chipId) {
    const def = getChipDef(chipId);
    if (!def || !run) return;
    run.shipChips.push(chipId);
    if (chipId === 'heart_core') {
        run.maxHull += 1;
        run.hull = Math.min(run.maxHull, run.hull + 1);
    }
    toast(`Installed ${def.icon} ${def.name}!`, 'mint');
}

function deployCurrentWave() {
    if (!run) return;
    paused = false;
    waveSettled = false;
    $('modal-pause').classList.add('hidden');
    $('modal-wave-clear').classList.add('hidden');
    $('modal-boss-draft').classList.add('hidden');
    $('modal-recap').classList.add('hidden');

    const plan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.slots, run.telemetry, run.ascensionTier, run.shipChips
    );
    run.nextPlan = plan;
    run.phase = 'combat';
    saveRun(run);

    combatSim = new ArenaSim({
        width: 1200,
        height: 800,
        testRange: false,
        audio,
        shakeScale: settings.shake,
        bulletAlpha: settings.bulletAlpha,
    });
    combatSim.startWave({
        slots: run.slots,
        chassisId: run.chassisId,
        hull: run.hull,
        maxHull: run.maxHull,
        overdrive: run.overdrive,
        metaBonuses: meta.foundry,
        shipChips: run.shipChips,
        plan,
        activeBounty: run.activeBounty ? plan.bounty : null,
    });

    $('hud-wave').textContent = stageLabel(run.act, run.waveInAct, run.isBoss);
    $('hud-bounty-tag').classList.toggle('hidden', !(run.activeBounty && plan.bounty));
    $('hud-caliber-mini').textContent = combatSim.compiled.caliber.label.split(' ')[0];
    $('btn-autofire').classList.toggle('active', settings.autoFire);
    $('btn-mute').textContent = audio.muted ? '🔇' : '🔊';

    showScreen('combat');
    if (run.isBoss) {
        toast(`WARNING: ${plan.counterLabel}`, 'danger');
    } else if (plan.activeThreats?.length) {
        toast(`PACT THREATS ACTIVE: ${plan.activeThreats.map(t => ENEMY_THREAT_INFO[t]?.label || t).join(' · ')}`, 'danger');
    } else if (run.activeBounty && plan.bounty) {
        toast(`BOUNTY ACTIVE: ${plan.bounty.name} (+$${plan.bounty.rewardScrap})`, 'gold');
    }
}

// --- WAVE SETTLEMENT ("SETTLE BEFORE SHOW") ----------------------------------
function handleCombatFinished() {
    if (waveSettled) return;
    waveSettled = true;
    paused = true;

    const res = combatSim.waveResult();
    for (let i = 0; i < BUS_SLOTS; i++) run.totalDamageBySlot[i] += res.damageBySlot[i] || 0;
    run.peakMult = Math.max(run.peakMult, res.peakMult);
    run.totalKills += res.kills;
    const compiled = compileFiringBus(run.slots, meta.foundry, run.shipChips);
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

    const ch = CHASSIS_MAP[run.chassisId] || CHASSIS_MAP.vanguard;
    const interestCap = (ch.interestCap || 15) + (meta.foundry.economy || 0) * 4;
    const interest = Math.min(interestCap, Math.floor(run.scrap * 0.10));
    const partBonus = res.partBreakBonus ? 20 : 0;
    const totalEarned = res.totalScrap + interest + partBonus;

    run.scrap += totalEarned;
    run.cogsEarned += res.cogs;
    meta.cogs += res.cogs;
    run.waveHistory.push({ label: stageLabel(run.act, run.waveInAct, run.isBoss), stars: res.stars });

    run.telemetry.wavesCompleted += 1;
    run.telemetry.lastHullLost = res.hullLost;
    run.telemetry.avgMoveSpeed = res.avgMoveSpeed;
    run.activeBounty = false;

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
    const finishedLabel = stageLabel(run.act, run.waveInAct, run.isBoss);
    const next = nextStageOf(run.act, run.waveInAct, run.isBoss);
    run.act = next.act;
    run.waveInAct = next.waveInAct;
    run.isBoss = next.isBoss;
    run.shopKey = wasBoss ? `${finishedAct}-B` : `${finishedAct}-${next.isBoss ? 3 : next.waveInAct - 1}`;
    run.rerollsThisShop = 0;

    if (wasBoss) {
        const healAmt = run.ascensionTier === 1 ? run.maxHull : 1;
        run.hull = Math.min(run.maxHull, run.hull + healAmt);
        run.bossDraftChoices = rollBossDraft(run.seed, finishedAct, run.ascensionTier);
        run.phase = 'boss_draft';
        saveMeta(meta);
        saveRun(run);
        showBossDraftModal(finishedLabel, res, interest, partBonus);
    } else {
        run.waveDraftChoices = rollWaveDraft(run.seed, finishedAct, finishedWave, run.slots, run.shipChips, run.ascensionTier);
        prepareShopForRun();
        run.phase = 'wave_draft';
        saveMeta(meta);
        saveRun(run);
        showArcheroWaveDraftModal(finishedLabel, res, interest);
    }
}

function recordDailyIfEligible(won) {
    if (!run || run.mode !== 'daily' || run.devUsed || !run.dateKey) return;
    if (meta.dailyRecords[run.dateKey]) return;
    meta.dailyRecords[run.dateKey] = {
        won,
        act: run.act,
        waveInAct: run.waveInAct,
        stars: run.waveHistory.reduce((s, w) => s + w.stars, 0),
        peakDps: run.peakDps,
    };
}

function prepareShopForRun() {
    run.phase = 'shop';
    const prevLocked = run.shopStock ? {
        items: run.shopStock.items.map(it => (it.locked && !it.sold ? it : null)),
        augments: run.shopStock.augments.map(a => (a.locked && !a.sold ? a : null)),
        chip: run.shopStock.chip && run.shopStock.chip.locked && !run.shopStock.chip.sold ? run.shopStock.chip : null,
        tool: run.shopStock.tool && run.shopStock.tool.locked && !run.shopStock.tool.sold ? run.shopStock.tool : null,
    } : {};
    run.shopStock = rollShopStock(
        run.seed, run.shopKey, run.rerollsThisShop,
        run.act, run.ascensionTier, meta.foundry, prevLocked, run.shipChips
    );
    run.nextPlan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.slots, run.telemetry, run.ascensionTier, run.shipChips
    );
    selectedSlot = run.slots.findIndex(Boolean);
    if (selectedSlot < 0) selectedSlot = 0;
    if (run.augmentTray.length > 0) armedAugmentIdx = run.augmentTray.length - 1;
    else armedAugmentIdx = -1;
    armedTool = null;
}

// --- ARCHERO-STYLE POST-WAVE 3-CARD DRAFT MODAL ------------------------------
function showArcheroWaveDraftModal(label, res, interest) {
    $('wc-eyebrow').textContent = `${label} CLEARED · KILLS ${res.kills}/${res.quota}`;
    $('wc-title').textContent = 'PICK 1 FREE POWER-UP';
    $('wc-stars').textContent = '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars);

    const pills = [
        `<span class="payout-pill gold">+$${res.totalScrap + interest} SCRAP</span>`,
        interest ? `<span class="payout-pill mint">+$${interest} INTEREST</span>` : '',
        res.beaconBonus ? `<span class="payout-pill gold">+$${res.beaconBonus} BEACON</span>` : '',
        res.bountyScrap ? `<span class="payout-pill gold">+$${res.bountyScrap} BOUNTY</span>` : '',
        `<span class="payout-pill">+${res.cogs} ⚙ COGS</span>`,
    ].filter(Boolean);
    $('wc-payout-strip').innerHTML = pills.join('');

    const choices = run.waveDraftChoices || [];
    $('wc-draft-cards').innerHTML = choices.map((c, idx) => {
        if (c.type === 'item') {
            const def = getItemDef(c.id);
            const prev = previewItemDelta(run.slots, c.id, meta.foundry, run.shipChips);
            const roleCol = def.kind === 'weapon' ? '#57f2ff' : '#c06bff';
            const roleLbl = def.kind === 'weapon' ? '🔵 GUN' : '🟣 MOD';
            const footRight = prev.isMerge
                ? `<span class="merge-badge">AUTO-MERGE!</span>`
                : prev.full
                    ? `<span class="muted-xs">SLOTS FULL (+$14)</span>`
                    : `<span class="dps-preview">DPS ${prev.pct >= 0 ? '+' : ''}${prev.pct}%</span>`;
            return `
                <button class="archero-card" data-wcdraft="${idx}" style="border-color:${roleCol}">
                    <div>
                        <span class="badge" style="color:${roleCol};border-color:${roleCol}">${roleLbl}</span>
                        <div class="archero-icon" style="color:${def.color}">${def.icon}</div>
                        <div class="archero-name">${def.name}</div>
                        <div class="archero-desc">${def.desc}</div>
                    </div>
                    <div class="archero-foot">
                        <span class="muted-xs">FREE DRAFT</span>
                        ${footRight}
                    </div>
                </button>
            `;
        }
        if (c.type === 'chip') {
            const def = getChipDef(c.id);
            const owned = countChips(run.shipChips)[c.id] || 0;
            return `
                <button class="archero-card" data-wcdraft="${idx}" style="border-color:#52ffb8">
                    <div>
                        <span class="badge" style="color:#52ffb8;border-color:#52ffb8">🟢 SHIP CHIP · ${def.tag}</span>
                        <div class="archero-icon" style="color:${def.color}">${def.icon}</div>
                        <div class="archero-name">${def.name} ${owned ? `×${owned + 1}` : ''}</div>
                        <div class="archero-desc">${def.desc}</div>
                    </div>
                    <div class="archero-foot">
                        <span style="color:#52ffb8">PASSIVE UPGRADE</span>
                        <span class="muted-xs">INSTANT</span>
                    </div>
                </button>
            `;
        }
        // Augment or Enemy-Buffing Pact!
        const def = getAugmentDef(c.id);
        const rar = RARITIES[c.rarity] || RARITIES.common;
        const prev = previewAugmentDelta(run.slots, c, meta.foundry, run.shipChips);
        const isPact = def.corrupted;
        return `
            <button class="archero-card" data-wcdraft="${idx}" style="border-color:${rar.color}">
                <div>
                    <span class="badge" style="color:${rar.color};border-color:${rar.color}">${isPact ? '🔴 PACT AUGMENT' : `🟡 ${rar.label.toUpperCase()} AUGMENT`}</span>
                    <div class="archero-icon" style="color:${rar.color}">${def.icon}</div>
                    <div class="archero-name">${def.name}</div>
                    <div class="archero-desc">${def.desc}</div>
                    ${def.threatLabel ? `<div class="threat-strip">⚠ ${def.threatLabel}</div>` : ''}
                </div>
                <div class="archero-foot">
                    <span style="color:${rar.color}">1-TAP SOCKET</span>
                    ${prev.pct > 0 ? `<span class="dps-preview">+${prev.pct}% DPS</span>` : '<span class="muted-xs">UTILITY</span>'}
                </div>
            </button>
        `;
    }).join('');

    $('wc-draft-cards').querySelectorAll('[data-wcdraft]').forEach(btn => {
        btn.onclick = () => {
            const pick = choices[Number(btn.dataset.wcdraft)];
            if (pick.type === 'item') {
                const mergeIdx = findMergeTarget(run.slots, pick.id);
                if (mergeIdx >= 0) {
                    mergeIntoSlot(run.slots, mergeIdx);
                    toast(`Drafted & MERGED ${getItemDef(pick.id).name} → T${run.slots[mergeIdx].tier}!`, 'gold');
                } else {
                    const emptyIdx = run.slots.findIndex(s => s === null);
                    if (emptyIdx >= 0) {
                        run.slots[emptyIdx] = makeItemInstance(pick.id, { sockets: pick.sockets });
                        toast(`Mounted ${getItemDef(pick.id).name} on your Gun!`, 'mint');
                    } else {
                        run.scrap += 14;
                        toast('Bus full — converted draft into +$14 Scrap!', 'gold');
                    }
                }
            } else if (pick.type === 'chip') {
                grantShipChip(pick.id);
            } else {
                run.augmentTray.push({ id: pick.id, rarity: pick.rarity, purified: false });
                armedAugmentIdx = run.augmentTray.length - 1;
                toast(`Drafted ${getAugmentDef(pick.id).name} — tap any glowing Slot to socket!`, 'gold');
            }
            run.waveDraftChoices = null;
            run.phase = 'shop';
            saveRun(run);
            audio.playShopBuy(true);
            $('modal-wave-clear').classList.add('hidden');
            showScreen('shop');
        };
    });

    $('btn-wc-skip').onclick = () => {
        run.scrap += 12;
        run.waveDraftChoices = null;
        run.phase = 'shop';
        saveRun(run);
        audio.playShopBuy(false);
        toast('Skipped draft for +$12 Scrap!', 'gold');
        $('modal-wave-clear').classList.add('hidden');
        showScreen('shop');
    };

    $('modal-wave-clear').classList.remove('hidden');
}

function showBossDraftModal(label = '', res = null, interest = 0, partBonus = 0) {
    if (!run || !run.bossDraftChoices) return;
    $('boss-draft-title').textContent = `ACT ${Math.max(1, run.act - 1)} BOSS SHATTERED — PICK 1 AUGMENT`;
    if (res) {
        toast(`BOSS HAUL: +$${res.totalScrap + interest + partBonus} Scrap & +${res.cogs} Cogs!`, 'gold');
    }
    $('boss-draft-cards').innerHTML = run.bossDraftChoices.map((choice, idx) => {
        const def = getAugmentDef(choice.id);
        const rar = RARITIES[choice.rarity] || RARITIES.rare;
        return `
            <button class="draft-card" data-draft="${idx}" style="border-color:${rar.color}">
                <span class="badge" style="color:${rar.color};border-color:${rar.color}">${def.corrupted ? '🔴 PACT' : rar.label.toUpperCase()}</span>
                <strong style="font-size:1.05rem">${def.icon} ${def.name}</strong>
                <span class="muted-sm">${def.desc}</span>
                ${def.threatLabel ? `<div class="threat-strip">⚠ ${def.threatLabel}</div>` : ''}
            </button>
        `;
    }).join('');
    $('boss-draft-cards').querySelectorAll('[data-draft]').forEach(btn => {
        btn.onclick = () => {
            const pick = run.bossDraftChoices[Number(btn.dataset.draft)];
            run.augmentTray.push({ ...pick });
            run.bossDraftChoices = null;
            prepareShopForRun();
            armedAugmentIdx = run.augmentTray.length - 1;
            saveRun(run);
            audio.playShopBuy(true);
            toast(`Armed ${getAugmentDef(pick.id).name} — tap any Slot to socket!`, 'gold');
            $('modal-boss-draft').classList.add('hidden');
            showScreen('shop');
        };
    });
    $('modal-boss-draft').classList.remove('hidden');
}

// --- RUN RECAP ---------------------------------------------------------------
function showRecap(won) {
    const compiled = compileFiringBus(run.slots, meta.foundry, run.shipChips);
    $('recap-eyebrow').textContent = run.mode === 'daily' ? `DAILY RUN #${dailyNumber(run.dateKey)}` : 'FREE PLAY RUN';
    $('recap-title').textContent = won
        ? (run.endless ? `ENDLESS RUN ENDED — ACT ${run.act}` : 'VICTORY — OMNIGON CORE SHATTERED!')
        : `HULL BREACHED ON ${stageLabel(run.act, run.waveInAct, run.isBoss)}`;

    $('recap-grid').innerHTML = run.waveHistory.map(w => `
        <span class="recap-wave-pill">${w.label} <span class="accent-gold">${'★'.repeat(w.stars)}</span></span>
    `).join('') || '<span class="muted-sm">No waves cleared yet.</span>';

    $('recap-stats').innerHTML = `
        <div class="stat-box"><span class="lbl">CALIBER</span><strong style="color:${compiled.caliber.color}">${compiled.caliber.label.split(' ')[0]}</strong></div>
        <div class="stat-box"><span class="lbl">PEAK SINGLE DPS</span><strong class="accent-cyan">${compiled.dps.single.toLocaleString()}</strong></div>
        <div class="stat-box"><span class="lbl">COGS EARNED</span><strong class="accent-gold">+${run.cogsEarned} ⚙</strong></div>
    `;

    const maxSlotDmg = Math.max(1, ...run.totalDamageBySlot);
    $('recap-dps-bars').innerHTML = run.slots.map((s, i) => {
        const def = s ? getItemDef(s.id) : null;
        const dmg = Math.round(run.totalDamageBySlot[i] || 0);
        const pct = Math.max(2, Math.round((dmg / maxSlotDmg) * 100));
        const label = def ? `S${i + 1} ${def.short}` : `S${i + 1} EMPTY`;
        const col = def ? def.color : '#3a4f66';
        return `
            <div class="dps-bar-row">
                <span class="mono" style="color:${col}">${label}</span>
                <div class="dps-track"><div class="dps-fill" style="width:${dmg > 0 ? pct : 0}%;background:${col}"></div></div>
                <span class="mono">${dmg >= 1000 ? `${(dmg / 1000).toFixed(1)}k` : dmg}</span>
            </div>
        `;
    }).join('');

    $('btn-endless').classList.toggle('hidden', !won);
    $('modal-recap').classList.remove('hidden');
}

// --- TITLE SCREEN ------------------------------------------------------------
function renderTitle() {
    const saved = loadRun();
    const canContinue = saved && saved.phase !== 'victory';
    $('btn-continue').classList.toggle('hidden', !canContinue);
    if (canContinue) {
        $('continue-meta').textContent = `${stageLabel(saved.act, saved.waveInAct, saved.isBoss)} · $${saved.scrap} · ${CHASSIS_MAP[saved.chassisId]?.name || ''}`;
    }

    const dk = dateKey();
    const dNum = dailyNumber(dk);
    const dRec = meta.dailyRecords[dk];
    $('daily-label').textContent = `★ DAILY RUN #${dNum}`;
    $('daily-sub').textContent = dRec
        ? (dRec.won ? `CLEARED · ${dRec.stars}★ · ${dRec.peakDps} DPS` : `ATTEMPTED · ACT ${dRec.act}-${dRec.waveInAct}`)
        : 'Shared Seed · 1st Finish Ranks';

    $('title-cogs').textContent = `⚙ ${meta.cogs} COGS`;
    const spentRanks = Object.values(meta.foundry).reduce((a, b) => a + b, 0);
    $('foundry-spent').textContent = `${spentRanks}/25`;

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
            const id = btn.dataset.chassis;
            const ch = CHASSIS_MAP[id];
            if (meta.unlockedChassis.includes(id)) {
                meta.selectedChassis = id;
                saveMeta(meta);
                audio.unlock();
                audio.playShopBuy(false);
                renderTitle();
            } else if (meta.cogs >= ch.cost) {
                meta.cogs -= ch.cost;
                meta.unlockedChassis.push(id);
                meta.selectedChassis = id;
                saveMeta(meta);
                audio.unlock();
                audio.playShopBuy(true);
                toast(`Unlocked ${ch.name}!`, 'gold');
                renderTitle();
            } else {
                audio.unlock();
                audio.playError();
                toast(`Need ${ch.cost} Cogs (you have ${meta.cogs})`, 'danger');
            }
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
        btn.onclick = () => {
            meta.selectedAscension = Number(btn.dataset.asc);
            saveMeta(meta);
            renderTitle();
        };
    });
}

function renderFoundry() {
    $('foundry-cogs').textContent = `⚙ ${meta.cogs} AVAILABLE`;
    $('foundry-list').innerHTML = FOUNDRY_PATHS.map(p => {
        const rank = meta.foundry[p.id] || 0;
        const pips = Array.from({ length: p.max }, (_, i) => `<span class="f-pip ${i < rank ? 'on' : ''}"></span>`).join('');
        const canBuy = rank < p.max && meta.cogs >= 5;
        return `
            <div class="foundry-row">
                <div>
                    <strong style="color:${p.color}">${p.name} (${rank}/${p.max})</strong>
                    <div class="muted-xs">${p.perRank}</div>
                    <div class="foundry-pips">${pips}</div>
                </div>
                <button class="btn btn-gold btn-sm" data-upgrade-path="${p.id}" ${canBuy ? '' : 'disabled'}>
                    ${rank >= p.max ? 'MAX' : '+1 (5⚙)'}
                </button>
            </div>
        `;
    }).join('');
    $('foundry-list').querySelectorAll('[data-upgrade-path]').forEach(btn => {
        btn.onclick = () => {
            const id = btn.dataset.upgradePath;
            if ((meta.foundry[id] || 0) >= 5 || meta.cogs < 5) return;
            meta.cogs -= 5;
            meta.foundry[id] = (meta.foundry[id] || 0) + 1;
            saveMeta(meta);
            audio.unlock();
            audio.playShopBuy(false);
            renderFoundry();
            renderTitle();
        };
    });
}

// --- SHOP WORKBENCH & LIVE FIRING RANGE --------------------------------------
function syncTestRange(showDelta = true) {
    if (!run) return;
    const compiled = compileFiringBus(run.slots, meta.foundry, run.shipChips);
    if (!rangeSim.plan) {
        rangeSim.startWave({
            slots: run.slots,
            chassisId: run.chassisId,
            metaBonuses: meta.foundry,
            shipChips: run.shipChips,
            plan: { cfg: { act: run.act }, isBoss: false },
        });
    } else {
        rangeSim.updateTestRangeLoadout(run.slots, run.chassisId, meta.foundry, run.shipChips);
    }

    run.nextPlan = buildArchitectPlan(
        run.seed, run.act, run.waveInAct, run.isBoss,
        run.slots, run.telemetry, run.ascensionTier, run.shipChips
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

function renderShop() {
    if (!run) return;
    const compiled = compileFiringBus(run.slots, meta.foundry, run.shipChips);
    const ch = CHASSIS_MAP[run.chassisId] || CHASSIS_MAP.vanguard;
    const interestCap = (ch.interestCap || 15) + (meta.foundry.economy || 0) * 4;
    const nextInterest = Math.min(interestCap, Math.floor(run.scrap * 0.10));

    $('shop-stage-badge').textContent = `SHOP ${run.shopKey}`;
    $('shop-scrap').textContent = `$${run.scrap}`;
    $('shop-interest').textContent = `+$${nextInterest} INT`;
    $('shop-hull').textContent = '♥'.repeat(run.hull) + '♡'.repeat(Math.max(0, run.maxHull - run.hull));
    $('btn-deploy').textContent = `DEPLOY ${stageLabel(run.act, run.waveInAct, run.isBoss)} →`;

    // Active Ship Chips & Enemy Threat Strip
    const chipEl = $('chip-strip');
    const cCounts = countChips(run.shipChips);
    const chipPills = Object.entries(cCounts).map(([id, cnt]) => {
        const d = getChipDef(id);
        return d ? `<span class="chip-pill" style="color:${d.color}" title="${d.desc}">${d.icon} ${d.short}${cnt > 1 ? ` ×${cnt}` : ''}</span>` : '';
    });
    const threatPills = compiled.activeThreats.map(t => {
        const info = ENEMY_THREAT_INFO[t];
        return `<span class="chip-pill threat-pill" title="${info?.desc || ''}">⚠ ${info?.label || t}</span>`;
    });
    if (chipPills.length || threatPills.length) {
        chipEl.classList.remove('hidden');
        chipEl.innerHTML = [...chipPills, ...threatPills].join('');
    } else {
        chipEl.classList.add('hidden');
    }

    // Mode hint banner
    const modeHint = $('bus-mode-hint');
    if (armedAugmentIdx >= 0 && run.augmentTray[armedAugmentIdx]) {
        const aDef = getAugmentDef(run.augmentTray[armedAugmentIdx].id);
        modeHint.textContent = `TAP A GLOWING SLOT FOR ${aDef.name.toUpperCase()}`;
        modeHint.classList.remove('hidden');
    } else if (armedTool) {
        modeHint.textContent = `TAP SLOT TO USE ${armedTool.name.toUpperCase()}`;
        modeHint.classList.remove('hidden');
    } else {
        modeHint.classList.add('hidden');
    }

    // Mythic Forge Banner (Progressive: appears whenever a recipe is ready!)
    const recipes = availableMythicRecipes(run.slots);
    const mythEl = $('mythic-banner');
    if (recipes.length) {
        const r = recipes[0];
        const canAfford = run.scrap >= r.fee;
        mythEl.classList.remove('hidden');
        mythEl.innerHTML = `
            <div>
                <span class="badge badge-gold">MYTHIC FORGE READY</span>
                <strong style="margin-left:6px;color:${r.resultDef.color}">${r.resultDef.icon} ${r.resultDef.name}</strong>
                <div class="muted-xs">${r.resultDef.desc}</div>
            </div>
            <button id="btn-forge-mythic" class="btn btn-gold btn-sm" ${canAfford ? '' : 'disabled'}>
                ⚒ FORGE ($${r.fee})
            </button>
        `;
        $('btn-forge-mythic').onclick = () => {
            if (run.scrap < r.fee) return;
            run.scrap -= r.fee;
            forgeMythic(run.slots, r, run.augmentTray);
            saveRun(run);
            audio.playShopBuy(true);
            toast(`FORGED MYTHIC: ${r.resultDef.name}!`, 'gold');
            syncTestRange(true);
            renderShop();
        };
    } else {
        mythEl.classList.add('hidden');
    }

    // 6-Slot Firing Bus Grid with Dead-Slot Warnings & 1-Tap Socket CTAs!
    const busGrid = $('bus-grid');
    busGrid.innerHTML = run.slots.map((s, i) => {
        const def = s ? getItemDef(s.id) : null;
        const role = i === 0 ? 'breech' : i === BUS_SLOTS - 1 ? 'muzzle' : '';
        const roleLbl = i === 0 ? 'BREECH' : i === BUS_SLOTS - 1 ? 'MUZZLE' : '';
        const isSel = selectedSlot === i;
        const canTargetAug = armedAugmentIdx >= 0 && s && s.augments.length < s.sockets;
        const canTargetTool = !!armedTool && !!s;
        const deadHint = compiled.deadSlots[i];
        const slotDps = compiled.dps.bySlot[i];

        if (!s || !def) {
            return `
                <div class="slot-card empty ${role} ${isSel ? 'selected' : ''}" data-slot="${i}" draggable="false">
                    <div class="slot-top">
                        <span>S${i + 1}</span>
                        ${roleLbl ? `<span class="slot-role ${role}">${roleLbl}</span>` : ''}
                    </div>
                    <div class="slot-mid"><span class="muted-xs">EMPTY</span></div>
                    <div class="slot-bottom"><span class="muted-xs">—</span></div>
                </div>
            `;
        }

        const pips = Array.from({ length: s.sockets }, (_, si) => {
            const aug = s.augments[si];
            if (!aug) return '<span class="socket-pip"></span>';
            const rCol = (RARITIES[aug.rarity] || RARITIES.common).color;
            return `<span class="socket-pip filled" style="background:${rCol};color:${rCol}"></span>`;
        }).join('');

        return `
            <div class="slot-card ${role} ${isSel ? 'selected' : ''} ${(canTargetAug || canTargetTool) ? 'targetable' : ''} ${deadHint ? 'dead-slot' : ''}"
                 data-slot="${i}" draggable="true" style="border-color:${isSel ? '#ffd147' : def.color + '66'}">
                <div class="slot-top">
                    <span>S${i + 1} ${def.kind === 'weapon' ? '🔵' : '🟣'}</span>
                    ${roleLbl ? `<span class="slot-role ${role}">${roleLbl}</span>` : `<span class="tier-stars">${'★'.repeat(s.tier || 1)}</span>`}
                </div>
                <div class="slot-mid">
                    <div class="slot-icon" style="color:${def.color}">${def.icon}</div>
                    <div class="slot-name">${def.name}</div>
                    <div class="slot-meta-row">
                        ${def.dirLabel ? `<span class="dir-badge">${def.dirLabel}</span>` : ''}
                        ${roleLbl ? `<span class="tier-stars">${'★'.repeat(s.tier || 1)}</span>` : ''}
                        ${s.overclocked ? '<span class="oc-tag">OC</span>' : ''}
                    </div>
                    ${deadHint ? `<div class="dead-warn">⚠ ${deadHint}</div>` : ''}
                    ${canTargetAug ? '<div class="socket-cta">TAP TO SOCKET</div>' : ''}
                </div>
                <div class="slot-bottom">
                    <div class="socket-row">${pips}</div>
                    ${slotDps ? `<span class="slot-dps">${slotDps}</span>` : ''}
                </div>
            </div>
        `;
    }).join('');

    busGrid.querySelectorAll('[data-slot]').forEach(card => {
        const idx = Number(card.dataset.slot);
        card.onclick = () => handleSlotClick(idx);
        card.ondragstart = (e) => { dragFromSlot = idx; e.dataTransfer.effectAllowed = 'move'; };
        card.ondragover = (e) => { e.preventDefault(); card.classList.add('drag-over'); };
        card.ondragleave = () => card.classList.remove('drag-over');
        card.ondrop = (e) => {
            e.preventDefault();
            card.classList.remove('drag-over');
            if (dragFromSlot >= 0 && dragFromSlot !== idx) swapSlots(dragFromSlot, idx);
            dragFromSlot = -1;
        };
    });

    // Visual Wiring Summary Strip (shows exact active Left -> Right signal paths!)
    const wiringEl = $('bus-wiring');
    if (compiled.slotLinks.length) {
        wiringEl.innerHTML = compiled.slotLinks.map(lk => {
            const fromDef = run.slots[lk.from] ? getItemDef(run.slots[lk.from].id) : null;
            const toDef = run.slots[lk.to] ? getItemDef(run.slots[lk.to].id) : null;
            if (!fromDef || !toDef) return '';
            const arrow = lk.kind === 'trigger' ? '⚡→' : lk.kind === 'adjacent' ? '←→' : lk.kind === 'loop' ? '↺→' : lk.kind === 'downstream' ? '⇉' : '→';
            return `<span class="wire-pill ${lk.kind}">S${lk.from + 1} ${fromDef.short} ${arrow} S${lk.to + 1} ${toDef.short}</span>`;
        }).join('');
    } else {
        wiringEl.innerHTML = '<span class="muted-xs">Add Modifiers (🟣) to the LEFT of Guns (🔵) to wire combo chains!</span>';
    }

    // Compact Augment Tray (Hidden when empty to keep Shop super clean!)
    const traySec = $('tray-section');
    if (run.augmentTray.length > 0) {
        traySec.classList.remove('hidden');
        $('tray-count').textContent = `${run.augmentTray.length} ready`;
        $('augment-tray').innerHTML = run.augmentTray.map((aug, i) => {
            const def = getAugmentDef(aug.id);
            const rar = RARITIES[aug.rarity] || RARITIES.common;
            const armed = armedAugmentIdx === i;
            return `
                <button class="tray-item ${armed ? 'armed' : ''}" data-tray="${i}" style="border-color:${rar.color}">
                    <span>${def.icon}</span>
                    <span>${def.name}</span>
                    <span class="mono" style="font-size:0.68rem;color:${rar.color}">${def.corrupted ? 'PACT' : rar.label[0]}</span>
                </button>
            `;
        }).join('');
        $('augment-tray').querySelectorAll('[data-tray]').forEach(btn => {
            btn.onclick = () => {
                const i = Number(btn.dataset.tray);
                armedTool = null;
                armedAugmentIdx = armedAugmentIdx === i ? -1 : i;
                renderShop();
            };
        });
    } else {
        traySec.classList.add('hidden');
    }

    renderInspector();
    renderShopStock();
    renderForecast();
}

function swapSlots(a, b) {
    [run.slots[a], run.slots[b]] = [run.slots[b], run.slots[a]];
    selectedSlot = b;
    saveRun(run);
    audio.playShopBuy(false);
    syncTestRange(true);
    renderShop();
}

function handleSlotClick(idx) {
    if (armedAugmentIdx >= 0 && run.augmentTray[armedAugmentIdx]) {
        const s = run.slots[idx];
        if (!s) { toast('Tap a mounted Gun or Mod to socket!', 'danger'); audio.playError(); return; }
        if (s.augments.length >= s.sockets) { toast('No free sockets on this slot! Pick another or Drill a Socket.', 'danger'); audio.playError(); return; }
        const aug = run.augmentTray.splice(armedAugmentIdx, 1)[0];
        s.augments.push(aug);
        armedAugmentIdx = run.augmentTray.length ? run.augmentTray.length - 1 : -1;
        selectedSlot = idx;
        saveRun(run);
        audio.playShopBuy(true);
        toast(`Socketed ${getAugmentDef(aug.id).name} into Slot ${idx + 1}!`, 'mint');
        syncTestRange(true);
        renderShop();
        return;
    }

    if (armedTool) {
        const res = applySocketTool(armedTool.id, run.slots, idx, 0, run.augmentTray);
        if (!res.ok) { toast(res.reason, 'danger'); audio.playError(); return; }
        run.scrap -= armedTool.cost;
        if (run.shopStock?.tool && run.shopStock.tool.id === armedTool.id) run.shopStock.tool.sold = true;
        armedTool = null;
        selectedSlot = idx;
        saveRun(run);
        audio.playShopBuy(true);
        toast(res.message, 'gold');
        syncTestRange(true);
        renderShop();
        return;
    }

    selectedSlot = idx;
    renderShop();
}

function renderInspector() {
    const el = $('slot-inspector');
    const s = run.slots[selectedSlot];
    if (!s) {
        el.innerHTML = `<div class="inspector-empty">Slot ${selectedSlot + 1} is empty. Buy a 🔵 Gun or 🟣 Mod below to mount it!</div>`;
        return;
    }
    const def = getItemDef(s.id);
    const sellValue = Math.max(4, Math.round(def.cost * 0.5 * (s.tier || 1)));
    const showJuryRigger = run.act >= 2 || run.ascensionTier >= 2;
    const canOverclock = !s.overclocked && !run.overclockedActs[run.act] && run.scrap >= 18;
    const canDrill = s.sockets < 4 && run.scrap >= 20;

    const augChips = s.augments.length
        ? s.augments.map(a => {
            const ad = getAugmentDef(a.id);
            const rc = (RARITIES[a.rarity] || RARITIES.common).color;
            return `<span class="aug-chip" style="color:${rc}" title="${ad.desc}">${ad.icon} ${ad.name}${a.purified ? ' (Purified)' : ''}</span>`;
        }).join('')
        : '<span class="muted-xs">No Augments socketed yet</span>';

    el.innerHTML = `
        <div class="inspector-body">
            <div class="inspector-info">
                <div class="inspector-title">
                    <span style="color:${def.color}">${def.icon} ${def.name}</span>
                    <span class="tier-stars">${'★'.repeat(s.tier || 1)}</span>
                    <span class="muted-xs">SLOT ${selectedSlot + 1} · ${s.augments.length}/${s.sockets} SOCKETS</span>
                    ${s.overclocked ? '<span class="badge badge-danger">OVERCLOCKED +40%</span>' : ''}
                </div>
                <div class="inspector-desc">${def.desc}</div>
                <div class="inspector-augs">${augChips}</div>
            </div>
            <div class="inspector-actions">
                <button class="btn btn-sm" id="btn-shift-left" ${selectedSlot === 0 ? 'disabled' : ''}>◀ LEFT</button>
                <button class="btn btn-sm" id="btn-shift-right" ${selectedSlot === BUS_SLOTS - 1 ? 'disabled' : ''}>RIGHT ▶</button>
                ${showJuryRigger ? `<button class="btn btn-gold btn-sm" id="btn-overclock" ${canOverclock ? '' : 'disabled'} title="+40% output (1/Act, 25% Pact quirk)">⚡ OC ($18)</button>` : ''}
                ${showJuryRigger ? `<button class="btn btn-cyan btn-sm" id="btn-drill" ${canDrill ? '' : 'disabled'} title="Add +1 Augment Socket (max 4)">⊕ SOCKET ($20)</button>` : ''}
                <button class="btn btn-danger btn-sm" id="btn-sell">SELL +$${sellValue}</button>
            </div>
        </div>
    `;

    $('btn-shift-left').onclick = () => { if (selectedSlot > 0) swapSlots(selectedSlot, selectedSlot - 1); };
    $('btn-shift-right').onclick = () => { if (selectedSlot < BUS_SLOTS - 1) swapSlots(selectedSlot, selectedSlot + 1); };

    if ($('btn-overclock')) {
        $('btn-overclock').onclick = () => {
            if (!canOverclock) return;
            run.scrap -= 18;
            s.overclocked = true;
            run.overclockedActs[run.act] = true;
            const roll = randomFor(run.seed, 'overclock', run.act, selectedSlot);
            if (roll < 0.25) {
                const pactPool = AUGMENTS.filter(a => a.corrupted);
                const pick = pactPool[Math.floor(randomFor(run.seed, 'oc-aug', run.act) * pactPool.length)];
                const augObj = { id: pick.id, rarity: 'corrupted', purified: false };
                if (s.augments.length < s.sockets) s.augments.push(augObj);
                else run.augmentTray.push(augObj);
                toast(`OVERCLOCKED +40%! Welded Pact: ${pick.name}!`, 'gold');
            } else {
                toast(`OVERCLOCKED ${def.name} (+40% output)!`, 'gold');
            }
            saveRun(run);
            audio.playShopBuy(true);
            syncTestRange(true);
            renderShop();
        };
    }

    if ($('btn-drill')) {
        $('btn-drill').onclick = () => {
            if (!canDrill) return;
            run.scrap -= 20;
            s.sockets = Math.min(4, s.sockets + 1);
            saveRun(run);
            audio.playShopBuy(true);
            toast(`Drilled Socket #${s.sockets} into ${def.name}!`, 'mint');
            renderShop();
        };
    }

    $('btn-sell').onclick = () => {
        const weaponsLeft = run.slots.filter((sl, i) => sl && i !== selectedSlot && getItemDef(sl.id)?.kind === 'weapon').length;
        if (def.kind === 'weapon' && weaponsLeft === 0) {
            toast('Keep at least 1 Gun mounted!', 'danger');
            audio.playError();
            return;
        }
        while (s.augments.length) run.augmentTray.push(s.augments.pop());
        run.slots[selectedSlot] = null;
        run.scrap += sellValue;
        saveRun(run);
        audio.playShopBuy(false);
        toast(`Sold ${def.name} for +$${sellValue}`);
        syncTestRange(true);
        renderShop();
    };
}

function renderShopStock() {
    const stock = run.shopStock;
    if (!stock) return;
    const rerollCost = 5 + run.rerollsThisShop * 2;
    $('btn-reroll').textContent = `↻ REROLL ($${rerollCost})`;
    $('btn-reroll').disabled = run.scrap < rerollCost;

    // 3 Clean Guns / Mods with instant DPS Preview Badges!
    $('shop-items').innerHTML = stock.items.map((it, idx) => {
        const def = getItemDef(it.id);
        const mergeIdx = findMergeTarget(run.slots, it.id);
        const canMerge = mergeIdx >= 0;
        const hasSpace = run.slots.some(s => s === null);
        const canBuy = !it.sold && run.scrap >= it.cost && (canMerge || hasSpace);
        const prev = !it.sold ? previewItemDelta(run.slots, it.id, meta.foundry, run.shipChips) : null;
        const roleTag = def.kind === 'weapon' ? '🔵 GUN' : '🟣 MOD';
        return `
            <div class="shop-card ${it.sold ? 'sold' : ''} ${canMerge && !it.sold ? 'merge-ready' : ''}">
                <div class="shop-card-top">
                    <div class="shop-card-title">
                        <span style="color:${def.color}">${def.icon} ${def.name}</span>
                        ${def.dirLabel ? `<span class="dir-badge">${def.dirLabel}</span>` : ''}
                        ${canMerge && !it.sold ? `<span class="merge-badge">MERGE → T${(run.slots[mergeIdx].tier || 1) + 1}</span>` : ''}
                    </div>
                    <button class="lock-btn ${it.locked ? 'locked' : ''}" data-lock-item="${idx}" title="Lock across rerolls">
                        ${it.locked ? '🔒' : '🔓'}
                    </button>
                </div>
                <div class="shop-card-desc">${def.desc}</div>
                <div class="shop-card-foot">
                    <div style="display:flex;gap:5px;align-items:center">
                        <span class="muted-xs">${roleTag}</span>
                        ${prev && prev.pct > 0 ? `<span class="dps-preview">+${prev.pct}%</span>` : ''}
                    </div>
                    <button class="btn btn-cyan btn-sm" data-buy-item="${idx}" ${canBuy ? '' : 'disabled'}>
                        ${it.sold ? 'SOLD' : (canMerge ? `MERGE $${it.cost}` : `$${it.cost}`)}
                    </button>
                </div>
            </div>
        `;
    }).join('');

    $('shop-items').querySelectorAll('[data-lock-item]').forEach(b => {
        b.onclick = () => { stock.items[Number(b.dataset.lockItem)].locked = !stock.items[Number(b.dataset.lockItem)].locked; saveRun(run); renderShop(); };
    });
    $('shop-items').querySelectorAll('[data-buy-item]').forEach(b => {
        b.onclick = () => {
            const it = stock.items[Number(b.dataset.buyItem)];
            if (it.sold || run.scrap < it.cost) return;
            const mergeIdx = findMergeTarget(run.slots, it.id);
            if (mergeIdx >= 0) {
                run.scrap -= it.cost;
                mergeIntoSlot(run.slots, mergeIdx);
                it.sold = true;
                selectedSlot = mergeIdx;
                audio.playShopBuy(true);
                toast(`MERGED ${getItemDef(it.id).name} → Tier ${run.slots[mergeIdx].tier}!`, 'gold');
            } else {
                const emptyIdx = run.slots.findIndex(s => s === null);
                if (emptyIdx < 0) { toast('All 6 slots full! Sell a module first.', 'danger'); return; }
                run.scrap -= it.cost;
                run.slots[emptyIdx] = makeItemInstance(it.id, { sockets: it.sockets });
                it.sold = true;
                selectedSlot = emptyIdx;
                audio.playShopBuy(false);
                toast(`Mounted ${getItemDef(it.id).name} in Slot ${emptyIdx + 1}!`, 'mint');
            }
            saveRun(run);
            syncTestRange(true);
            renderShop();
        };
    });

    // 2 Augments / Enemy-Buffing Pacts
    $('shop-augments').innerHTML = stock.augments.map((a, idx) => {
        const def = getAugmentDef(a.id);
        const rar = RARITIES[a.rarity] || RARITIES.common;
        const canBuy = !a.sold && run.scrap >= a.cost;
        return `
            <div class="shop-card ${a.sold ? 'sold' : ''}" style="border-color:${rar.color}88">
                <div class="shop-card-top">
                    <div class="shop-card-title">
                        <span style="color:${rar.color}">${def.icon} ${def.name}</span>
                    </div>
                    <button class="lock-btn ${a.locked ? 'locked' : ''}" data-lock-aug="${idx}">${a.locked ? '🔒' : '🔓'}</button>
                </div>
                <div class="shop-card-desc">${def.desc}</div>
                ${def.threatLabel ? `<div class="threat-strip">⚠ ${def.threatLabel}</div>` : ''}
                <div class="shop-card-foot">
                    <span class="mono" style="font-size:0.68rem;color:${rar.color}">${def.corrupted ? '🔴 PACT' : rar.label.toUpperCase()}</span>
                    <button class="btn btn-gold btn-sm" data-buy-aug="${idx}" ${canBuy ? '' : 'disabled'}>
                        ${a.sold ? 'SOLD' : `$${a.cost}`}
                    </button>
                </div>
            </div>
        `;
    }).join('');

    $('shop-augments').querySelectorAll('[data-lock-aug]').forEach(b => {
        b.onclick = () => { stock.augments[Number(b.dataset.lockAug)].locked = !stock.augments[Number(b.dataset.lockAug)].locked; saveRun(run); renderShop(); };
    });
    $('shop-augments').querySelectorAll('[data-buy-aug]').forEach(b => {
        b.onclick = () => {
            const a = stock.augments[Number(b.dataset.buyAug)];
            if (a.sold || run.scrap < a.cost) return;
            run.scrap -= a.cost;
            a.sold = true;
            run.augmentTray.push({ id: a.id, rarity: a.rarity, purified: false });
            armedAugmentIdx = run.augmentTray.length - 1;
            armedTool = null;
            saveRun(run);
            audio.playShopBuy(false);
            toast(`Tap any glowing Slot to snap in ${getAugmentDef(a.id).name}!`, 'mint');
            renderShop();
        };
    });

    // Ship Chip + Utility Tool column
    const extrasEl = $('shop-extras');
    const blocks = [];
    if (stock.chip) {
        const c = stock.chip;
        const cDef = getChipDef(c.id);
        const canBuyChip = !c.sold && run.scrap >= c.cost;
        blocks.push(`
            <div class="shop-card ${c.sold ? 'sold' : ''}" style="border-color:rgba(82,255,184,0.55)">
                <div class="shop-card-top">
                    <div class="shop-card-title"><span style="color:${cDef.color}">${cDef.icon} ${cDef.name}</span></div>
                </div>
                <div class="shop-card-desc">${cDef.desc}</div>
                <div class="shop-card-foot">
                    <span class="muted-xs" style="color:#52ffb8">🟢 SHIP CHIP</span>
                    <button class="btn btn-mint btn-sm" id="btn-buy-chip" ${canBuyChip ? '' : 'disabled'}>
                        ${c.sold ? 'OWNED' : `$${c.cost}`}
                    </button>
                </div>
            </div>
        `);
    }

    const tool = stock.tool;
    const isRepair = tool.id === 'repair';
    const isBomb = tool.id === 'bomb_pack';
    const isArmed = armedTool && armedTool.id === tool.id;
    const canBuyTool = !tool.sold && run.scrap >= tool.cost
        && (!isRepair || run.hull < run.maxHull)
        && (!isBomb || run.overdrive < 3);
    blocks.push(`
        <div class="shop-card ${tool.sold ? 'sold' : ''}" style="border-color:${isArmed ? '#52ffb8' : 'rgba(87,242,255,0.35)'}">
            <div class="shop-card-top">
                <div class="shop-card-title"><span>${tool.icon} ${tool.name}</span></div>
            </div>
            <div class="shop-card-desc">${tool.desc}</div>
            <div class="shop-card-foot">
                <span class="muted-xs">UTILITY</span>
                <button class="btn btn-cyan btn-sm" id="btn-use-tool" ${canBuyTool ? '' : 'disabled'}>
                    ${tool.sold ? 'USED' : (isArmed ? 'CANCEL' : `$${tool.cost}`)}
                </button>
            </div>
        </div>
    `);
    extrasEl.innerHTML = blocks.join('');

    if ($('btn-buy-chip')) {
        $('btn-buy-chip').onclick = () => {
            const c = stock.chip;
            if (!c || c.sold || run.scrap < c.cost) return;
            run.scrap -= c.cost;
            c.sold = true;
            grantShipChip(c.id);
            saveRun(run);
            audio.playShopBuy(true);
            syncTestRange(true);
            renderShop();
        };
    }
    $('btn-use-tool').onclick = () => {
        if (!canBuyTool) return;
        if (isRepair) {
            run.scrap -= tool.cost;
            run.hull = Math.min(run.maxHull, run.hull + 1);
            tool.sold = true;
            saveRun(run);
            audio.playShopBuy(true);
            toast('Hull Patched (+1 ♥)!', 'mint');
            renderShop();
            return;
        }
        if (isBomb) {
            run.scrap -= tool.cost;
            run.overdrive = Math.min(3, run.overdrive + 1);
            tool.sold = true;
            saveRun(run);
            audio.playShopBuy(true);
            toast(`Stocked +1 Overdrive Bomb (×${run.overdrive})!`, 'gold');
            renderShop();
            return;
        }
        armedAugmentIdx = -1;
        armedTool = isArmed ? null : tool;
        renderShop();
    };
}

function renderForecast() {
    const plan = run.nextPlan;
    if (!plan) return;
    $('forecast-detected').textContent = `ARCHITECT SCAN: ${plan.detected}`;
    $('forecast-counter').textContent = `INCOMING: ${plan.counterLabel}`;
    $('forecast-share').textContent = plan.isBoss ? 'BOSS WAVE' : `${plan.counterShare}% COUNTER`;
    $('forecast-mercy').classList.toggle('hidden', !plan.mercyActive);

    const thrEl = $('forecast-threats');
    if (plan.activeThreats && plan.activeThreats.length) {
        thrEl.classList.remove('hidden');
        thrEl.innerHTML = plan.activeThreats.map(t => {
            const info = ENEMY_THREAT_INFO[t];
            return `<span class="threat-strip">⚠ PACT: ${info?.label || t}</span>`;
        }).join('');
    } else {
        thrEl.classList.add('hidden');
    }

    const bEl = $('bounty-card');
    if (plan.bounty) {
        const b = plan.bounty;
        bEl.className = `bounty-card ${run.activeBounty ? 'active' : ''}`;
        bEl.innerHTML = `
            <div class="shop-card-top">
                <strong style="color:#ffd147">★ BOUNTY: ${b.name}</strong>
                <span class="mono" style="font-size:0.74rem;color:#52ffb8">+$${b.rewardScrap} · +${b.rewardCogs}⚙</span>
            </div>
            <div class="shop-card-desc" style="margin:4px 0 8px">${b.desc}</div>
            <button id="btn-toggle-bounty" class="btn ${run.activeBounty ? 'btn-gold' : 'btn-ghost'} btn-sm full-w">
                ${run.activeBounty ? '✓ CONTRACT ACCEPTED (TAP TO CANCEL)' : 'ACCEPT OPTIONAL BOUNTY'}
            </button>
        `;
        $('btn-toggle-bounty').onclick = () => {
            run.activeBounty = !run.activeBounty;
            saveRun(run);
            audio.playShopBuy(false);
            renderForecast();
        };
    } else {
        bEl.className = 'bounty-card';
        bEl.innerHTML = `<div class="muted-xs">Act Boss incoming! Prepare single-target burst &amp; Dash timing.</div>`;
    }
}

// --- SHARED #GUN= BLUEPRINT SHOWCASE -----------------------------------------
function checkBlueprintHash() {
    const hash = location.hash || '';
    if (!hash.startsWith('#gun=')) return;
    const decoded = decodeGunBlueprint(hash.slice(5));
    if (!decoded) return;
    activeBlueprint = decoded;
    const compiled = compileFiringBus(decoded.slots, {});
    bpSim.startWave({
        slots: decoded.slots,
        chassisId: decoded.chassisId,
        metaBonuses: {},
        shipChips: [],
        plan: { cfg: { act: 1 }, isBoss: false },
    });
    $('bp-title').textContent = `${CHASSIS_MAP[decoded.chassisId]?.name || 'Custom Rig'} — Test Fire`;
    $('bp-caliber').textContent = compiled.caliber.label;
    $('bp-dps').textContent = `${compiled.dps.single.toLocaleString()} DPS`;
    $('bp-slots').innerHTML = decoded.slots.map((s, i) => {
        const def = s ? getItemDef(s.id) : null;
        return `<div class="bp-slot-pill">${def ? `<span style="color:${def.color}">${def.icon} ${def.short}</span>` : `<span class="muted-xs">S${i + 1}</span>`}</div>`;
    }).join('');
    $('modal-blueprint').classList.remove('hidden');
}

// --- INPUTS (DESKTOP + MOBILE ONE-THUMB) -------------------------------------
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
    pointer.touchMoveX = 0; pointer.touchMoveY = 0;
    pointer.hasMouse = false;
}, { passive: true });
arenaCanvas.addEventListener('touchmove', (e) => {
    if (pointer.touchId === null) return;
    for (const t of e.changedTouches) {
        if (t.identifier === pointer.touchId) {
            const dx = t.clientX - pointer.touchOriginX, dy = t.clientY - pointer.touchOriginY;
            const d = Math.hypot(dx, dy);
            if (d > 4) {
                const mag = Math.min(1, d / 52);
                pointer.touchMoveX = (dx / d) * mag; pointer.touchMoveY = (dy / d) * mag;
            } else { pointer.touchMoveX = 0; pointer.touchMoveY = 0; }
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

function triggerDashFromInput() {
    const { mx, my } = readMoveVector();
    combatSim.triggerDash(mx, my);
}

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
    $('hud-scrap').textContent = `$${run.scrap}`;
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
        const rem = Math.max(0, combatSim.plan.cfg.duration - combatSim.time);
        $('hud-timer').textContent = rem.toFixed(1);
        const qEl = $('hud-quota');
        qEl.textContent = `KILLS ${combatSim.kills} / ${combatSim.plan.cfg.quota}`;
        qEl.classList.toggle('met', combatSim.kills >= combatSim.plan.cfg.quota);
    }

    const feverPct = p.feverTimer > 0 ? (p.feverTimer / 6.0) * 100 : p.fever;
    $('hud-fever-fill').style.width = `${Math.min(100, Math.max(0, feverPct))}%`;
    $('hud-fever-label').textContent = p.feverTimer > 0 ? '★ FEVER ×2!' : 'FEVER';

    const dashReady = p.dashCd <= 0;
    $('btn-dash').classList.toggle('cooldown', !dashReady);
    $('hud-dash-cd').textContent = dashReady ? 'RDY' : `${p.dashCd.toFixed(1)}s`;
    $('btn-overdrive').classList.toggle('cooldown', p.overdrive <= 0);
    $('hud-bomb-cnt').textContent = `×${p.overdrive}`;
}

function bindUiEvents() {
    $('btn-continue').onclick = () => {
        const saved = loadRun();
        if (!saved) return;
        audio.unlock();
        run = saved;
        if (run.phase === 'wave_draft' && run.waveDraftChoices) {
            showScreen('shop');
            showArcheroWaveDraftModal('WAVE', { stars: 2, kills: 0, quota: 0, totalScrap: 0, cogs: 0 }, 0);
        } else if (run.phase === 'shop') {
            if (!run.shopStock) prepareShopForRun();
            showScreen('shop');
        } else if (run.phase === 'boss_draft') {
            showBossDraftModal();
        } else {
            deployCurrentWave();
        }
    };

    $('btn-daily').onclick = () => startRunAndDeploy({ mode: 'daily', seed: dailySeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension });
    $('btn-free').onclick = () => startRunAndDeploy({ mode: 'free', seed: newFreeSeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension });

    $('btn-foundry').onclick = () => { renderFoundry(); $('modal-foundry').classList.remove('hidden'); };
    $('btn-foundry-close').onclick = () => $('modal-foundry').classList.add('hidden');
    $('btn-foundry-reset').onclick = () => {
        const totalSpent = Object.values(meta.foundry).reduce((a, b) => a + b, 0) * 5;
        if (totalSpent === 0) return;
        meta.cogs += totalSpent;
        for (const k of Object.keys(meta.foundry)) meta.foundry[k] = 0;
        saveMeta(meta);
        audio.playShopBuy(false);
        toast(`Refunded ${totalSpent} Cogs!`, 'mint');
        renderFoundry();
        renderTitle();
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
        saveSettings(settings);
        audio.setVolume(settings.volume);
        combatSim.shakeScale = settings.shake;
        combatSim.bulletAlpha = settings.bulletAlpha;
        $('btn-autofire').classList.toggle('active', settings.autoFire);
        $('modal-settings').classList.add('hidden');
    };

    $('btn-autofire').onclick = () => {
        settings.autoFire = !settings.autoFire;
        saveSettings(settings);
        $('btn-autofire').classList.toggle('active', settings.autoFire);
        toast(`Auto-Fire ${settings.autoFire ? 'ON' : 'OFF'}`);
    };
    $('btn-mute').onclick = () => { audio.unlock(); $('btn-mute').textContent = audio.toggleMute() ? '🔇' : '🔊'; };
    $('btn-pause').onclick = togglePause;
    $('btn-resume').onclick = togglePause;
    $('btn-abandon').onclick = () => { paused = false; $('modal-pause').classList.add('hidden'); saveRun(run); showScreen('title'); };
    $('btn-dash').onclick = () => { audio.unlock(); triggerDashFromInput(); };
    $('btn-overdrive').onclick = () => { audio.unlock(); combatSim.triggerOverdrive(); };

    // Shop actions
    $('btn-deploy').onclick = () => { audio.unlock(); deployCurrentWave(); };
    $('btn-shop-menu').onclick = () => { saveRun(run); showScreen('title'); };
    $('btn-auto-sort').onclick = () => {
        if (!run) return;
        const before = compileFiringBus(run.slots, meta.foundry, run.shipChips).dps.single;
        run.slots = autoOptimizeBus(run.slots, meta.foundry, run.shipChips);
        const after = compileFiringBus(run.slots, meta.foundry, run.shipChips).dps.single;
        saveRun(run);
        audio.playShopBuy(after > before);
        toast(after > before ? `AUTO-SORTED! DPS ${before} → ${after} (+${Math.round(((after - before) / Math.max(1, before)) * 100)}%)` : 'Bus is already optimally wired!', 'mint');
        syncTestRange(true);
        renderShop();
    };
    $('btn-reroll').onclick = () => {
        const cost = 5 + run.rerollsThisShop * 2;
        if (run.scrap < cost) return;
        run.scrap -= cost;
        run.rerollsThisShop += 1;
        const locked = {
            items: run.shopStock.items.map(it => (it.locked && !it.sold ? it : null)),
            augments: run.shopStock.augments.map(a => (a.locked && !a.sold ? a : null)),
            chip: run.shopStock.chip && run.shopStock.chip.locked && !run.shopStock.chip.sold ? run.shopStock.chip : null,
            tool: run.shopStock.tool && run.shopStock.tool.locked && !run.shopStock.tool.sold ? run.shopStock.tool : null,
        };
        run.shopStock = rollShopStock(
            run.seed, run.shopKey, run.rerollsThisShop,
            run.act, run.ascensionTier, meta.foundry, locked, run.shipChips
        );
        saveRun(run);
        audio.playShopBuy(false);
        renderShop();
    };

    // Recap actions
    $('btn-share-gun').onclick = async () => {
        const code = encodeGunBlueprint(run.slots, run.chassisId);
        const url = `${location.origin}${location.pathname}#gun=${code}`;
        const compiled = compileFiringBus(run.slots, meta.foundry, run.shipChips);
        const stars = run.waveHistory.map(w => '★'.repeat(w.stars)).join(' ');
        const text = `SHOOT BIG GUNS — ${compiled.caliber.label} (${compiled.dps.single} DPS)\n${stars}\nTest-fire my gun: ${url}`;
        try { await navigator.clipboard.writeText(text); toast('Copied shareable #gun= test-fire link!', 'mint'); }
        catch { prompt('Copy your #gun= test-fire blueprint:', url); }
    };
    $('btn-endless').onclick = () => {
        $('modal-recap').classList.add('hidden');
        run.endless = true;
        const next = nextStageOf(run.act, run.waveInAct, run.isBoss);
        run.act = next.act; run.waveInAct = next.waveInAct; run.isBoss = next.isBoss;
        run.shopKey = `${run.act}-E`; run.rerollsThisShop = 0; run.hull = run.maxHull;
        run.bossDraftChoices = rollBossDraft(run.seed, 3, run.ascensionTier);
        run.phase = 'boss_draft';
        saveRun(run);
        showBossDraftModal();
    };
    $('btn-recap-again').onclick = () => {
        $('modal-recap').classList.add('hidden');
        startRunAndDeploy({ mode: 'free', seed: newFreeSeed(), chassisId: meta.selectedChassis, ascensionTier: meta.selectedAscension });
    };
    $('btn-recap-menu').onclick = () => { $('modal-recap').classList.add('hidden'); showScreen('title'); };

    $('btn-bp-close').onclick = () => {
        $('modal-blueprint').classList.add('hidden');
        history.replaceState(null, '', location.pathname + location.search);
        activeBlueprint = null;
    };
    $('btn-bp-play').onclick = () => {
        if (!activeBlueprint) return;
        $('modal-blueprint').classList.add('hidden');
        startRunAndDeploy({
            mode: 'blueprint', seed: newFreeSeed(),
            chassisId: activeBlueprint.chassisId, ascensionTier: meta.selectedAscension,
            customSlots: activeBlueprint.slots,
        });
    };

    if (DEV_MODE) {
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:250;display:flex;gap:5px;opacity:0.85;';
        bar.innerHTML = `
            <button id="dev-win" class="btn btn-sm btn-gold" style="padding:4px 8px;font-size:0.7rem;">DEV: WIN</button>
            <button id="dev-cash" class="btn btn-sm btn-mint" style="padding:4px 8px;font-size:0.7rem;">+$100</button>
        `;
        document.body.appendChild(bar);
        $('dev-win').onclick = () => {
            if (screen !== 'combat' || !run || waveSettled) return;
            run.devUsed = true;
            combatSim.kills = Math.max(combatSim.kills, combatSim.plan.cfg.quota);
            combatSim.over = true;
            combatSim.victory = true;
        };
        $('dev-cash').onclick = () => {
            if (!run) return;
            run.devUsed = true;
            run.scrap += 100; meta.cogs += 50;
            saveMeta(meta); saveRun(run);
            if (screen === 'shop') renderShop();
            if (screen === 'title') renderTitle();
            toast('DEV: +$100 Scrap & +50 Cogs', 'gold');
        };
    }
}

// --- 60HZ FIXED-STEP LOOP ----------------------------------------------------
let lastTs = performance.now();
let accum = 0;
const FIXED_DT = 1 / 60;

function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    accum += dt;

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
            if (combatSim.over) {
                handleCombatFinished();
                break;
            }
        } else if (screen === 'shop') {
            rangeSim.step(FIXED_DT, { moveX: 0, moveY: 0, firing: true });
        }
        if (activeBlueprint && !$('modal-blueprint').classList.contains('hidden')) {
            bpSim.step(FIXED_DT, { moveX: 0, moveY: 0, firing: true });
        }
    }

    if (screen === 'title') {
        arenaRenderer.render(attractSim);
    } else if (screen === 'combat') {
        arenaRenderer.render(combatSim);
        updateCombatHud();
    } else if (screen === 'shop') {
        rangeRenderer.render(rangeSim);
        $('range-live').textContent = rangeSim.measuredDps.toLocaleString();
    }
    if (activeBlueprint && !$('modal-blueprint').classList.contains('hidden')) {
        bpRenderer.render(bpSim);
    }

    requestAnimationFrame(frame);
}

initAttractDemo();
bindUiEvents();
renderTitle();
checkBlueprintHash();
requestAnimationFrame(frame);
