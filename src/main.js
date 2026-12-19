// Shoot Big Guns v5.0 — Main Entry, True Twin-Stick Controls
// (Touch: RIGHT HALF = MOVE, LEFT HALF = AIM & FIRE; Desktop: WASD + Mouse/Arrows),
// Live HUD with Combo Multiplier, and In-Arena Upgrade Modals.

import { dailySeed, dailyNumber, newFreeSeed } from './prng.js';
import { TOTAL_ROOMS, RARITIES, getSkillDef, rollSkillDraft } from './skills.js';
import { TwinStickSim } from './sim.js';
import { TwinStickRenderer } from './renderer.js';
import { SynthAudio } from './audio.js';

const $ = (id) => document.getElementById(id);

const LS_SHAKE = 'sbg_v5_shake';
const LS_VOL = 'sbg_v5_vol';
const LS_SWAP_STICKS = 'sbg_v5_swap_sticks';

const isDev = new URLSearchParams(window.location.search).get('dev') === '1';

const audio = new SynthAudio();
const savedVol = Number(localStorage.getItem(LS_VOL));
if (!Number.isNaN(savedVol) && localStorage.getItem(LS_VOL) !== null) audio.setVolume(savedVol);

let shakeScale = localStorage.getItem(LS_SHAKE) !== null ? Number(localStorage.getItem(LS_SHAKE)) : 1.0;
if (Number.isNaN(shakeScale)) shakeScale = 1.0;

// Default STRICTLY per user spec: RIGHT side = Move, LEFT side = Aim & Fire!
let swapSticks = localStorage.getItem(LS_SWAP_STICKS) === '1';

const canvas = $('game-canvas');
const renderer = new TwinStickRenderer(canvas);
const sim = new TwinStickSim({ audio, shakeScale });

let appMode = 'title'; // 'title' | 'playing' | 'paused'
let isDailyRun = false;
let draftSerial = 0;
let activeEventRef = null;
let currentDraftCards = [];
let lastSkillKey = '';

// --- TWIN-STICK INPUT STATE --------------------------------------------------
const keys = new Set();
const mouse = {
    active: false,
    down: false,
    worldX: sim.player.x,
    worldY: sim.player.y - 100,
    autoFire: false,
};

function makeStick() {
    return { active: false, pointerId: null, ox: 0, oy: 0, kx: 0, ky: 0, dx: 0, dy: 0, maxR: 54 };
}

const sticks = {
    move: makeStick(),
    aim: makeStick(),
};

function clearInputs() {
    keys.clear();
    mouse.down = false;
    for (const st of [sticks.move, sticks.aim]) {
        st.active = false;
        st.pointerId = null;
        st.dx = 0;
        st.dy = 0;
    }
}

function readTwinStickInput() {
    // 1. Movement: Touch Move Stick (Right half by default) OR WASD
    let moveX = 0, moveY = 0;
    if (sticks.move.active) {
        moveX = sticks.move.dx;
        moveY = sticks.move.dy;
    } else {
        if (keys.has('KeyA')) moveX -= 1;
        if (keys.has('KeyD')) moveX += 1;
        if (keys.has('KeyW')) moveY -= 1;
        if (keys.has('KeyS')) moveY += 1;
    }

    // 2. Aim & Fire: Touch Aim Stick (Left half by default) OR Arrow Keys OR Mouse
    let aimX = 0, aimY = 0, firing = false;

    if (sticks.aim.active) {
        aimX = sticks.aim.dx;
        aimY = sticks.aim.dy;
        firing = Math.hypot(aimX, aimY) > 0.14;
    } else {
        let kx = 0, ky = 0;
        if (keys.has('ArrowLeft')) kx -= 1;
        if (keys.has('ArrowRight')) kx += 1;
        if (keys.has('ArrowUp')) ky -= 1;
        if (keys.has('ArrowDown')) ky += 1;

        if (kx !== 0 || ky !== 0) {
            aimX = kx;
            aimY = ky;
            firing = true;
        } else if (mouse.active) {
            aimX = mouse.worldX - sim.player.x;
            aimY = mouse.worldY - sim.player.y;
            firing = mouse.down || mouse.autoFire || keys.has('Space');
        }
    }

    return { moveX, moveY, aimX, aimY, firing };
}

window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
        if (appMode === 'playing' && !sim.pendingEvent && !sim.over) openPauseModal();
        else if (appMode === 'paused') closePauseModal();
        return;
    }
    if (e.code === 'KeyF' && appMode === 'playing') {
        mouse.autoFire = !mouse.autoFire;
        return;
    }
    if (appMode === 'playing' && sim.pendingEvent && currentDraftCards.length) {
        if (e.code === 'Digit1' && currentDraftCards[0]) { currentDraftCards[0].click(); return; }
        if (e.code === 'Digit2' && currentDraftCards[1]) { currentDraftCards[1].click(); return; }
        if (e.code === 'Digit3' && currentDraftCards[2]) { currentDraftCards[2].click(); return; }
    }
    keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
});

window.addEventListener('blur', clearInputs);
window.addEventListener('resize', () => renderer.resize());

// --- MULTI-TOUCH DUAL VIRTUAL JOYSTICKS + DESKTOP MOUSE AIM -----------------
// Default: RIGHT half of screen = MOVE, LEFT half of screen = AIM & FIRE!
function stickRoleForX(clientX) {
    const isRight = clientX >= window.innerWidth * 0.5;
    if (swapSticks) return isRight ? 'aim' : 'move';
    return isRight ? 'move' : 'aim';
}

function updateStickDrag(st, clientX, clientY) {
    const dx = clientX - st.ox;
    const dy = clientY - st.oy;
    const dist = Math.hypot(dx, dy);
    const dead = 6;
    if (dist <= dead) {
        st.kx = st.ox;
        st.ky = st.oy;
        st.dx = 0;
        st.dy = 0;
    } else {
        const clamped = Math.min(dist, st.maxR);
        const ang = Math.atan2(dy, dx);
        st.kx = st.ox + Math.cos(ang) * clamped;
        st.ky = st.oy + Math.sin(ang) * clamped;
        const mag = Math.min(1, (dist - dead) / (st.maxR - dead));
        st.dx = Math.cos(ang) * mag;
        st.dy = Math.sin(ang) * mag;
    }
}

canvas.addEventListener('touchstart', (e) => {
    if (appMode === 'playing' && !sim.pendingEvent && !sim.over) e.preventDefault();
}, { passive: false });

canvas.addEventListener('pointerdown', (e) => {
    if (appMode !== 'playing' || sim.pendingEvent || sim.over) return;
    audio.unlock();

    if (e.pointerType === 'mouse') {
        mouse.active = true;
        mouse.down = true;
        const w = renderer.screenToWorld(e.clientX, e.clientY);
        mouse.worldX = w.x;
        mouse.worldY = w.y;
        return;
    }

    // Touch / Pen: Independent dual-stick tracking (Right = Move, Left = Aim by default)
    const role = stickRoleForX(e.clientX);
    const st = sticks[role];
    if (st.active) return; // already claimed by another finger
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* iOS Safari fallback via window listeners */ }
    st.active = true;
    st.pointerId = e.pointerId;
    st.ox = e.clientX;
    st.oy = e.clientY;
    st.kx = e.clientX;
    st.ky = e.clientY;
    st.dx = 0;
    st.dy = 0;
});

window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
        mouse.active = true;
        const w = renderer.screenToWorld(e.clientX, e.clientY);
        mouse.worldX = w.x;
        mouse.worldY = w.y;
        return;
    }
    if (sticks.move.active && sticks.move.pointerId === e.pointerId) {
        updateStickDrag(sticks.move, e.clientX, e.clientY);
    } else if (sticks.aim.active && sticks.aim.pointerId === e.pointerId) {
        updateStickDrag(sticks.aim, e.clientX, e.clientY);
    }
});

function releasePointer(e) {
    if (e.pointerType === 'mouse') {
        mouse.down = false;
        return;
    }
    for (const st of [sticks.move, sticks.aim]) {
        if (st.active && st.pointerId === e.pointerId) {
            st.active = false;
            st.pointerId = null;
            st.dx = 0;
            st.dy = 0;
        }
    }
}

window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);

// --- RUN LIFECYCLE -----------------------------------------------------------
function syncZoneLabels() {
    $('zone-left-lbl').textContent = swapSticks ? '✥ LEFT: MOVE' : '⌖ LEFT: AIM & FIRE';
    $('zone-right-lbl').textContent = swapSticks ? '⌖ RIGHT: AIM & FIRE' : '✥ RIGHT: MOVE';
    $('zone-left-lbl').className = `zone-pill ${swapSticks ? 'zone-move' : 'zone-aim'}`;
    $('zone-right-lbl').className = `zone-pill ${swapSticks ? 'zone-aim' : 'zone-move'}`;
}

function startRun(daily = false) {
    audio.unlock();
    isDailyRun = daily;
    draftSerial = 0;
    activeEventRef = null;
    lastSkillKey = '';
    clearInputs();

    const seed = daily ? dailySeed() : newFreeSeed();
    sim.shakeScale = shakeScale;
    sim.resetRun({ seed });

    syncZoneLabels();
    $('screen-title').classList.add('hidden');
    $('modal-overlay').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isDev) $('dev-bar').classList.remove('hidden');
    appMode = 'playing';
    updateHud(true);
}

function returnToTitle() {
    clearInputs();
    activeEventRef = null;
    currentDraftCards = [];
    appMode = 'title';
    $('modal-overlay').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('screen-title').classList.remove('hidden');
}

// --- IN-ARENA MODAL RENDERERS ------------------------------------------------
function showModal(html) {
    clearInputs();
    const box = $('modal-box');
    box.innerHTML = html;
    $('modal-overlay').classList.remove('hidden');
    return box;
}

function closeModal() {
    $('modal-overlay').classList.add('hidden');
    currentDraftCards = [];
}

function handlePendingEvent(ev) {
    activeEventRef = ev;
    draftSerial += 1;

    if (ev.type === 'levelup' || ev.type === 'valkyrie') {
        const isValk = ev.type === 'valkyrie';
        const mode = isValk ? 'valkyrie' : 'levelup';
        const cards = rollSkillDraft(sim.seed, `${ev.roomIndex || sim.roomIndex}-${draftSerial}`, sim.roomIndex, sim.skills, mode);
        const kicker = isValk ? '⚔ VALKYRIE BLESSING — HIGH-TIER UPGRADE' : '⚡ LEVEL UP';
        const title = ev.title || (isValk ? 'CHOOSE VALKYRIE POWER' : 'PICK 1 UPGRADE');
        const sub = isValk
            ? 'Valkyrie grants an elevated Rare/Epic/Legendary upgrade!'
            : 'Tap an upgrade (or press 1 / 2 / 3) to install immediately.';

        const box = showModal(`
            <div class="modal-kicker">${kicker}</div>
            <div class="modal-title">${title}</div>
            <div class="modal-sub">${sub}</div>
            <div class="draft-grid" id="draft-grid"></div>
        `);

        const grid = box.querySelector('#draft-grid');
        currentDraftCards = [];
        for (const sk of cards) {
            const rar = RARITIES[sk.rarity] || RARITIES.fine;
            const cur = sim.skills[sk.id] || 0;
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'draft-card';
            card.style.setProperty('--rarity-color', rar.color);
            card.innerHTML = `
                <div class="draft-icon">${sk.icon}</div>
                <div class="draft-card-body">
                    <span class="draft-rarity">${rar.label}</span>
                    <div class="draft-name">${sk.name}</div>
                    <div class="draft-arrows">${sk.arrows}</div>
                    <div class="draft-desc">${sk.desc}</div>
                    ${cur > 0 ? `<div class="draft-stack">Owned: ×${cur} → ×${cur + 1}</div>` : ''}
                </div>
            `;
            card.addEventListener('click', () => {
                sim.addSkill(sk.id);
                audio.playShopBuy(sk.rarity === 'epic' || sk.rarity === 'legendary');
                sim.pendingEvent = null;
                activeEventRef = null;
                closeModal();
                updateHud(true);
            });
            grid.appendChild(card);
            currentDraftCards.push(card);
        }
        return;
    }

    if (ev.type === 'angel') {
        const healAmt = Math.round(sim.player.maxHp * 0.45);
        const box = showModal(`
            <div class="modal-kicker">✦ ANGEL SANCTUARY · PRE-BOSS REST</div>
            <div class="modal-title">CHOOSE A BLESSING</div>
            <div class="modal-sub">A Boss guards the next room. Repair your hull or overclock your weapons!</div>
            <div class="draft-grid" id="angel-grid"></div>
        `);
        const grid = box.querySelector('#angel-grid');
        const opts = [
            { id: 'heal', color: '#52ffb8', badge: 'RECOVERY', icon: '💚', name: 'Hull Repair',    arrows: `+${healAmt} HP (45%)`, desc: `Restore ${healAmt} HP before entering the Boss Chamber.` },
            { id: 'atk',  color: '#ff9d3b', badge: 'OFFENSE',  icon: '⚔',  name: 'Caliber Boost',  arrows: 'ATK PWR +22%',      desc: 'Amplifies Main Gun, Elements, Orbs, Blades & Meteors.' },
            { id: 'aspd', color: '#57f2ff', badge: 'TEMPO',    icon: '⏩', name: 'Rapid Cyclers',  arrows: 'FIRE RATE +22%',    desc: 'Faster twin-stick stream and denser neon fire.' },
        ];
        currentDraftCards = [];
        for (const o of opts) {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'draft-card';
            card.style.setProperty('--rarity-color', o.color);
            card.innerHTML = `
                <div class="draft-icon">${o.icon}</div>
                <div class="draft-card-body">
                    <span class="draft-rarity">${o.badge}</span>
                    <div class="draft-name">${o.name}</div>
                    <div class="draft-arrows">${o.arrows}</div>
                    <div class="draft-desc">${o.desc}</div>
                </div>
            `;
            card.addEventListener('click', () => {
                sim.applyAngelChoice(o.id);
                audio.playShopBuy(true);
                sim.pendingEvent = null;
                activeEventRef = null;
                closeModal();
                updateHud(true);
            });
            grid.appendChild(card);
            currentDraftCards.push(card);
        }
        return;
    }

    if (ev.type === 'devil') {
        const [offer] = rollSkillDraft(sim.seed, `devil-${sim.roomIndex}-${draftSerial}`, sim.roomIndex, sim.skills, 'devil');
        const rar = RARITIES[offer.rarity] || RARITIES.epic;
        const hpCost = Math.max(1, Math.round(sim.player.maxHp * 0.20));
        const box = showModal(`
            <div class="modal-kicker" style="color:#c06bff;">😈 DEVIL'S BARGAIN</div>
            <div class="modal-title">POWER FOR BLOOD</div>
            <div class="modal-sub">Claim a rare high-tier upgrade early — for <strong>-20% Max HP (-${hpCost} HP)</strong>.</div>
            <div class="devil-offer-wrap">
                <div class="draft-card" style="--rarity-color:${rar.color}; cursor:default;">
                    <div class="draft-icon">${offer.icon}</div>
                    <div class="draft-card-body">
                        <span class="draft-rarity">${rar.label}</span>
                        <div class="draft-name">${offer.name}</div>
                        <div class="draft-arrows">${offer.arrows}</div>
                        <div class="draft-desc">${offer.desc}</div>
                    </div>
                </div>
            </div>
            <div class="modal-btn-row">
                <button class="btn-danger" id="devil-accept">😈 ACCEPT (-20% MAX HP)</button>
                <button class="btn-ghost" id="devil-refuse">REFUSE &amp; CONTINUE</button>
            </div>
        `);
        box.querySelector('#devil-accept').addEventListener('click', () => {
            sim.acceptDevilDeal(offer.id);
            audio.playFever();
            sim.pendingEvent = null;
            activeEventRef = null;
            closeModal();
            updateHud(true);
        });
        box.querySelector('#devil-refuse').addEventListener('click', () => {
            sim.pendingEvent = null;
            activeEventRef = null;
            closeModal();
        });
        return;
    }

    if (ev.type === 'victory' || ev.type === 'defeat') {
        const won = ev.type === 'victory';
        const chips = sim.skillOrder.map(id => {
            const sk = getSkillDef(id);
            if (!sk) return '';
            const cnt = sim.skills[id];
            const rar = RARITIES[sk.rarity] || RARITIES.fine;
            return `<span class="sk-pip" style="--pip-color:${rar.color}">${sk.icon} ${sk.name}${cnt > 1 ? ` <span class="sk-pip-cnt">×${cnt}</span>` : ''}</span>`;
        }).join('');

        const box = showModal(`
            <div class="modal-kicker" style="color:${won ? '#52ffb8' : '#ff4a68'};">${won ? '🏆 RUN CONQUERED' : '☠ HULL SHATTERED'}</div>
            <div class="modal-title">${won ? 'ALL 15 ROOMS CLEARED!' : `FALLEN IN ROOM ${sim.roomIndex} / ${TOTAL_ROOMS}`}</div>
            <div class="modal-sub">${isDailyRun ? `Daily #${dailyNumber()}` : 'Free Run'} · Peak Combo ×${sim.maxCombo}</div>
            <div class="recap-stats">
                <div class="stat-tile"><div class="stat-val">${sim.roomsCleared} / ${TOTAL_ROOMS}</div><div class="stat-lbl">Rooms Cleared</div></div>
                <div class="stat-tile"><div class="stat-val">LV ${sim.player.level}</div><div class="stat-lbl">Level Reached</div></div>
                <div class="stat-tile"><div class="stat-val">${sim.totalKills}</div><div class="stat-lbl">Enemies Slain</div></div>
                <div class="stat-tile"><div class="stat-val">${Math.round(sim.totalDamage).toLocaleString()}</div><div class="stat-lbl">Total Damage</div></div>
            </div>
            ${chips ? `<div class="recap-skills">${chips}</div>` : ''}
            <div class="modal-btn-row">
                <button class="btn-primary" id="recap-again">⚡ PLAY AGAIN</button>
                <button class="btn-ghost" id="recap-menu">⌂ TITLE</button>
            </div>
        `);
        box.querySelector('#recap-again').addEventListener('click', () => startRun(isDailyRun));
        box.querySelector('#recap-menu').addEventListener('click', returnToTitle);
    }
}

function openPauseModal() {
    appMode = 'paused';
    const box = showModal(`
        <div class="modal-kicker">PAUSED</div>
        <div class="modal-title">ROOM ${sim.roomIndex} / ${TOTAL_ROOMS}</div>
        <div class="modal-sub">${sim.roomName} · Combo ×${sim.combo}</div>
        <div class="setting-row">
            <span>SFX Volume</span>
            <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${audio.volume}">
        </div>
        <div class="setting-row">
            <span>Screen Shake</span>
            <input type="range" id="set-shake" min="0" max="1" step="0.1" value="${shakeScale}">
        </div>
        <div class="setting-row">
            <span>Swap Touch Sides (Default: Right=Move, Left=Aim)</span>
            <input type="checkbox" id="set-swap" ${swapSticks ? 'checked' : ''}>
        </div>
        <div class="modal-btn-row">
            <button class="btn-primary" id="pause-resume">▶ RESUME</button>
            <button class="btn-ghost" id="pause-restart">↻ RESTART</button>
            <button class="btn-ghost" id="pause-menu">⌂ TITLE</button>
        </div>
    `);
    box.querySelector('#set-vol').addEventListener('input', (e) => {
        const v = Number(e.target.value);
        audio.setVolume(v);
        localStorage.setItem(LS_VOL, String(v));
    });
    box.querySelector('#set-shake').addEventListener('input', (e) => {
        shakeScale = Number(e.target.value);
        sim.shakeScale = shakeScale;
        localStorage.setItem(LS_SHAKE, String(shakeScale));
    });
    box.querySelector('#set-swap').addEventListener('change', (e) => {
        swapSticks = e.target.checked;
        localStorage.setItem(LS_SWAP_STICKS, swapSticks ? '1' : '0');
        syncZoneLabels();
    });
    box.querySelector('#pause-resume').addEventListener('click', closePauseModal);
    box.querySelector('#pause-restart').addEventListener('click', () => startRun(isDailyRun));
    box.querySelector('#pause-menu').addEventListener('click', returnToTitle);
}

function closePauseModal() {
    closeModal();
    appMode = 'playing';
}

function openHowToModal() {
    const box = showModal(`
        <div class="modal-kicker">TWIN-STICK CONTROLS</div>
        <div class="modal-title">HOW TO PLAY</div>
        <div class="howto-list">
            <div class="howto-item"><strong>Touch (Dual Stick):</strong> Drag the <strong>RIGHT half</strong> of the screen to MOVE &amp; dodge. Drag the <strong>LEFT half</strong> of the screen to AIM 360° &amp; SHOOT!</div>
            <div class="howto-item"><strong>Desktop:</strong> Move with <code>WASD</code>. Aim &amp; shoot with <strong>Mouse + Left-Click</strong> (press <code>F</code> to toggle Auto-Fire) OR classic twin-stick <strong>Arrow Keys</strong>!</div>
            <div class="howto-item"><strong>12 Enemy Types:</strong> Green <em>Weavers</em> dodge your aim; <em>Shield Phalanx</em> blocks frontal shots (flank or bounce behind!); <em>Gravity Wells</em> pull you in &amp; detonate on kill; <em>Mitosis Cores</em> split into fast shards; <em>Neon Wyrms</em> slither across lanes!</div>
            <div class="howto-item"><strong>Start Raw, Scale Wild:</strong> You begin with zero powers. Chain kills for Combo bonus XP, clear all foes, and walk through the glowing green Top Exit Door!</div>
        </div>
        <div class="modal-btn-row">
            <button class="btn-primary" id="how-close">GOT IT</button>
        </div>
    `);
    box.querySelector('#how-close').addEventListener('click', closeModal);
}

function openTitleSettingsModal() {
    const box = showModal(`
        <div class="modal-kicker">SETTINGS</div>
        <div class="modal-title">AUDIO &amp; CONTROLS</div>
        <div class="setting-row">
            <span>SFX Volume</span>
            <input type="range" id="t-vol" min="0" max="1" step="0.05" value="${audio.volume}">
        </div>
        <div class="setting-row">
            <span>Screen Shake</span>
            <input type="range" id="t-shake" min="0" max="1" step="0.1" value="${shakeScale}">
        </div>
        <div class="setting-row">
            <span>Swap Touch Sides (Default: Right=Move, Left=Aim)</span>
            <input type="checkbox" id="t-swap" ${swapSticks ? 'checked' : ''}>
        </div>
        <div class="modal-btn-row">
            <button class="btn-primary" id="t-close">DONE</button>
        </div>
    `);
    box.querySelector('#t-vol').addEventListener('input', (e) => {
        const v = Number(e.target.value);
        audio.setVolume(v);
        localStorage.setItem(LS_VOL, String(v));
    });
    box.querySelector('#t-shake').addEventListener('input', (e) => {
        shakeScale = Number(e.target.value);
        sim.shakeScale = shakeScale;
        localStorage.setItem(LS_SHAKE, String(shakeScale));
    });
    box.querySelector('#t-swap').addEventListener('change', (e) => {
        swapSticks = e.target.checked;
        localStorage.setItem(LS_SWAP_STICKS, swapSticks ? '1' : '0');
        syncZoneLabels();
    });
    box.querySelector('#t-close').addEventListener('click', closeModal);
}

// --- HUD SYNC ----------------------------------------------------------------
function updateHud(forceSkills = false) {
    const p = sim.player;
    $('hud-room-num').textContent = sim.isBossRoom
        ? `BOSS ${sim.roomIndex}/${TOTAL_ROOMS}`
        : `ROOM ${sim.roomIndex}/${TOTAL_ROOMS}`;
    $('hud-room-name').textContent = sim.roomName;

    const comboEl = $('hud-combo');
    if (sim.combo > 1) {
        comboEl.textContent = `×${sim.combo}`;
        comboEl.classList.remove('hidden');
    } else {
        comboEl.classList.add('hidden');
    }

    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
    const hpFill = $('hud-hp-fill');
    hpFill.style.width = `${(hpRatio * 100).toFixed(1)}%`;
    hpFill.classList.toggle('low', hpRatio <= 0.25);
    hpFill.classList.toggle('mid', hpRatio > 0.25 && hpRatio <= 0.5);
    $('hud-hp-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('hud-shield-pip').classList.toggle('hidden', p.shield <= 0);

    $('hud-lv').textContent = `LV ${p.level}`;
    const xpPct = Math.max(0, Math.min(100, (p.xp / Math.max(1, p.xpNeeded)) * 100));
    $('hud-xp-fill').style.width = `${xpPct.toFixed(1)}%`;

    const bossBar = $('boss-bar');
    if (sim.boss && sim.boss.hp > 0) {
        bossBar.classList.remove('hidden');
        $('boss-name').textContent = sim.boss.name;
        $('boss-phase').textContent = `PHASE ${sim.boss.phase}`;
        $('boss-fill').style.width = `${Math.max(0, (sim.boss.hp / sim.boss.maxHp) * 100).toFixed(1)}%`;
    } else {
        bossBar.classList.add('hidden');
    }

    const hint = $('stance-hint');
    const guides = $('touch-guides');
    if (sim.doorOpen && !sim.pendingEvent && !sim.over) {
        hint.textContent = '▲ FLY THROUGH TOP EXIT DOOR ▲';
        hint.classList.remove('hidden');
        guides.classList.add('hidden');
    } else if (sim.roomIndex === 1 && sim.time < 6.0 && !sim.pendingEvent && !sim.roomCleared) {
        hint.classList.add('hidden');
        guides.classList.remove('hidden');
    } else {
        hint.classList.add('hidden');
        guides.classList.add('hidden');
    }

    const skKey = sim.skillOrder.map(id => `${id}:${sim.skills[id]}`).join(',');
    if (forceSkills || skKey !== lastSkillKey) {
        lastSkillKey = skKey;
        const strip = $('skill-strip');
        if (!sim.skillOrder.length) {
            strip.innerHTML = `<span class="skill-strip-empty">RAW MK-I SHIP · Slay enemies &amp; level up to unlock upgrades</span>`;
        } else {
            strip.innerHTML = sim.skillOrder.map(id => {
                const sk = getSkillDef(id);
                if (!sk) return '';
                const rar = RARITIES[sk.rarity] || RARITIES.fine;
                const cnt = sim.skills[id];
                return `<span class="sk-pip" style="--pip-color:${rar.color}" title="${sk.name}: ${sk.desc}">${sk.icon}${cnt > 1 ? `<span class="sk-pip-cnt">×${cnt}</span>` : ''}</span>`;
            }).join('');
        }
    }
}

// --- BUTTON WIRING -----------------------------------------------------------
$('btn-daily').textContent = `★ DAILY #${dailyNumber()}`;
syncZoneLabels();

$('btn-play').addEventListener('click', () => startRun(false));
$('btn-daily').addEventListener('click', () => startRun(true));
$('btn-how').addEventListener('click', openHowToModal);
$('btn-title-settings').addEventListener('click', openTitleSettingsModal);
$('btn-pause').addEventListener('click', () => {
    if (appMode === 'playing' && !sim.pendingEvent && !sim.over) openPauseModal();
});
$('btn-mute').addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    $('btn-mute').textContent = muted ? '🔇' : '🔊';
});

if (isDev) {
    $('dev-clear').addEventListener('click', () => {
        if (appMode === 'playing' && !sim.pendingEvent) sim.devClearRoom();
    });
    $('dev-lvl').addEventListener('click', () => {
        if (appMode === 'playing' && !sim.pendingEvent) {
            sim.player.level += 1;
            sim.pendingEvent = { type: 'levelup', title: `DEV LEVEL ${sim.player.level}`, roomIndex: sim.roomIndex };
        }
    });
    $('dev-boss').addEventListener('click', () => {
        if (appMode === 'playing') {
            sim.pendingEvent = null;
            activeEventRef = null;
            closeModal();
            sim.enterRoom(5);
            updateHud(true);
        }
    });
    window.__SBG__ = { sim, renderer, sticks };
}

// --- MAIN 60HZ LOOP ----------------------------------------------------------
let lastT = performance.now();
function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (appMode === 'playing') {
        if (sim.pendingEvent && sim.pendingEvent !== activeEventRef) {
            handlePendingEvent(sim.pendingEvent);
        }
        sim.step(dt, readTwinStickInput());
        updateHud(false);
    }

    renderer.render(sim, appMode === 'playing' && !sim.pendingEvent ? sticks : null);
    requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
