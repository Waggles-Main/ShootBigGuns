// Shoot Big Guns v4.0 — Main Entry, Input Controller (WASD + Floating One-Thumb Joystick),
// Live HUD Updates, and In-Arena Popups (Level-Up, Valkyrie, Angel, Devil, Pause, Recap).

import { dailySeed, dailyNumber, newFreeSeed } from './prng.js';
import { TOTAL_ROOMS, RARITIES, WEAPONS, getSkillDef, rollSkillDraft } from './skills.js';
import { ArcheroSim } from './sim.js';
import { ArcheroRenderer } from './renderer.js';
import { SynthAudio } from './audio.js';

const $ = (id) => document.getElementById(id);

const LS_WEAPON = 'sbg_v4_weapon';
const LS_SHAKE = 'sbg_v4_shake';
const LS_VOL = 'sbg_v4_vol';

const isDev = new URLSearchParams(window.location.search).get('dev') === '1';

const audio = new SynthAudio();
const savedVol = Number(localStorage.getItem(LS_VOL));
if (!Number.isNaN(savedVol) && localStorage.getItem(LS_VOL) !== null) audio.setVolume(savedVol);

let shakeScale = localStorage.getItem(LS_SHAKE) !== null ? Number(localStorage.getItem(LS_SHAKE)) : 1.0;
if (Number.isNaN(shakeScale)) shakeScale = 1.0;

let selectedWeaponId = localStorage.getItem(LS_WEAPON) || 'beam_staff';
if (!WEAPONS.some(w => w.id === selectedWeaponId)) selectedWeaponId = 'beam_staff';

const canvas = $('game-canvas');
const renderer = new ArcheroRenderer(canvas);
const sim = new ArcheroSim({ audio, shakeScale });

let appMode = 'title'; // 'title' | 'playing' | 'paused'
let isDailyRun = false;
let draftSerial = 0;
let activeEventRef = null;
let currentDraftCards = [];
let lastSkillKey = '';

// --- INPUT STATE (Instant Zero-Drift Stop-to-Shoot!) -------------------------
const keys = new Set();
const touch = {
    active: false,
    pointerId: null,
    ox: 0, oy: 0,
    kx: 0, ky: 0,
    mx: 0, my: 0,
    maxR: 56,
};

function clearInputs() {
    keys.clear();
    touch.active = false;
    touch.pointerId = null;
    touch.mx = 0;
    touch.my = 0;
}

function readMoveInput() {
    if (touch.active) return { moveX: touch.mx, moveY: touch.my };
    let mx = 0, my = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    return { moveX: mx, moveY: my };
}

window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
        if (appMode === 'playing' && !sim.pendingEvent && !sim.over) {
            openPauseModal();
        } else if (appMode === 'paused') {
            closePauseModal();
        }
        return;
    }
    // 1 / 2 / 3 quick-pick for 3-card skill drafts!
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

// Floating One-Thumb Joystick anywhere on Canvas (Mobile Touch & Mouse Drag)
canvas.addEventListener('pointerdown', (e) => {
    if (appMode !== 'playing' || sim.pendingEvent || sim.over) return;
    audio.unlock();
    canvas.setPointerCapture(e.pointerId);
    touch.active = true;
    touch.pointerId = e.pointerId;
    touch.ox = e.clientX;
    touch.oy = e.clientY;
    touch.kx = e.clientX;
    touch.ky = e.clientY;
    touch.mx = 0;
    touch.my = 0;
});

canvas.addEventListener('pointermove', (e) => {
    if (!touch.active || e.pointerId !== touch.pointerId) return;
    const dx = e.clientX - touch.ox;
    const dy = e.clientY - touch.oy;
    const dist = Math.hypot(dx, dy);
    const dead = 7;
    if (dist <= dead) {
        touch.kx = touch.ox;
        touch.ky = touch.oy;
        touch.mx = 0;
        touch.my = 0;
    } else {
        const clamped = Math.min(dist, touch.maxR);
        const ang = Math.atan2(dy, dx);
        touch.kx = touch.ox + Math.cos(ang) * clamped;
        touch.ky = touch.oy + Math.sin(ang) * clamped;
        const mag = Math.min(1, (dist - dead) / (touch.maxR - dead));
        touch.mx = Math.cos(ang) * mag;
        touch.my = Math.sin(ang) * mag;
    }
});

function releaseTouch(e) {
    if (!touch.active || (e && e.pointerId !== touch.pointerId)) return;
    touch.active = false;
    touch.pointerId = null;
    touch.mx = 0;
    touch.my = 0;
}

canvas.addEventListener('pointerup', releaseTouch);
canvas.addEventListener('pointercancel', releaseTouch);

// --- TITLE SCREEN & WEAPON PICKER --------------------------------------------
function renderWeaponPicker() {
    const grid = $('weapon-grid');
    grid.innerHTML = '';
    for (const w of WEAPONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `weapon-card${w.id === selectedWeaponId ? ' selected' : ''}`;
        btn.style.setProperty('--w-color', w.color);
        btn.innerHTML = `
            <div class="w-icon">${w.icon}</div>
            <div class="weapon-card-text">
                <div class="w-name">${w.name}</div>
                <div class="w-tag">${w.tagline}</div>
            </div>
        `;
        btn.addEventListener('click', () => {
            audio.unlock();
            selectedWeaponId = w.id;
            localStorage.setItem(LS_WEAPON, w.id);
            renderWeaponPicker();
        });
        grid.appendChild(btn);
    }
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
    sim.resetRun({ seed, weaponId: selectedWeaponId });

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
        const kicker = isValk ? '⚔ VALKYRIE BLESSING — HIGH-TIER SKILL' : '⚡ LEVEL UP';
        const title = ev.title || (isValk ? 'CHOOSE VALKYRIE POWER' : 'PICK 1 SKILL');
        const sub = isValk
            ? 'Valkyrie grants an elevated Rare/Epic/Legendary skill to power your build!'
            : 'Tap a skill (or press 1 / 2 / 3) to equip immediately.';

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
            <div class="modal-sub">A Boss guards the next room. Restore your hull or sharpen your weapon!</div>
            <div class="draft-grid" id="angel-grid"></div>
        `);
        const grid = box.querySelector('#angel-grid');
        const opts = [
            { id: 'heal', color: '#52ffb8', badge: 'RECOVERY', icon: '💚', name: 'Restore Vitality', arrows: `+${healAmt} HP (45%)`, desc: `Heal ${healAmt} HP before entering the Boss Chamber.` },
            { id: 'atk',  color: '#ff9d3b', badge: 'OFFENSE',  icon: '⚔', name: "Warrior's Power",  arrows: 'ATK PWR +22%',      desc: 'Boost global Attack Power for Weapon, Elements & Aux.' },
            { id: 'aspd', color: '#57f2ff', badge: 'TEMPO',    icon: '⏩', name: 'Swift Hands',      arrows: 'ATK SPD +22%',      desc: 'Faster stutter-step shots and quicker bursts.' },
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
            <div class="modal-sub">Claim a rare high-tier skill early — in exchange for <strong>-20% Max HP (-${hpCost} HP)</strong>.</div>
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
            <div class="modal-sub">${sim.stats.weapon.name} · ${isDailyRun ? `Daily #${dailyNumber()}` : 'Free Run'}</div>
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
        <div class="modal-sub">${sim.roomName} · ${sim.stats.weapon.name}</div>
        <div class="setting-row">
            <span>SFX Volume</span>
            <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${audio.volume}">
        </div>
        <div class="setting-row">
            <span>Screen Shake</span>
            <input type="range" id="set-shake" min="0" max="1" step="0.1" value="${shakeScale}">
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
        <div class="modal-kicker">HOW TO PLAY</div>
        <div class="modal-title">STOP-TO-SHOOT TACTICS</div>
        <div class="howto-list">
            <div class="howto-item"><strong>1. Move to Dodge · Stop to Fire:</strong> Use <code>WASD</code> / Arrow keys (or drag anywhere with one thumb). While moving you focus on dodging. Release movement to snap-aim the nearest visible enemy and fire!</div>
            <div class="howto-item"><strong>2. Solid Cover vs. Neon Pits:</strong> Solid raised pillars block enemy lasers &amp; bullets (and reflect <em>Bounce Wall</em>!). Recessed striped pits block walking, but shots fly right over them.</div>
            <div class="howto-item"><strong>3. Read Telegraphs:</strong> Red dash lines = Charger lunge. Flashing red laser sights = duck behind cover! Filling red floor circles = step out before impact.</div>
            <div class="howto-item"><strong>4. Clear &amp; Advance:</strong> Defeat all foes to vacuum XP shards &amp; open the glowing green top Exit Door. Conquer 15 rooms &amp; 3 Bosses!</div>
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
        <div class="modal-title">AUDIO &amp; DISPLAY</div>
        <div class="setting-row">
            <span>SFX Volume</span>
            <input type="range" id="t-vol" min="0" max="1" step="0.05" value="${audio.volume}">
        </div>
        <div class="setting-row">
            <span>Screen Shake</span>
            <input type="range" id="t-shake" min="0" max="1" step="0.1" value="${shakeScale}">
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
    box.querySelector('#t-close').addEventListener('click', closeModal);
}

// --- HUD SYNC ----------------------------------------------------------------
function updateHud(forceSkills = false) {
    const p = sim.player;
    $('hud-room-num').textContent = sim.isBossRoom
        ? `BOSS ${sim.roomIndex}/${TOTAL_ROOMS}`
        : `ROOM ${sim.roomIndex}/${TOTAL_ROOMS}`;
    $('hud-room-name').textContent = sim.roomName;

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

    // Boss bar
    const bossBar = $('boss-bar');
    if (sim.boss && sim.boss.hp > 0) {
        bossBar.classList.remove('hidden');
        $('boss-name').textContent = sim.boss.name;
        $('boss-phase').textContent = `PHASE ${sim.boss.phase}`;
        $('boss-fill').style.width = `${Math.max(0, (sim.boss.hp / sim.boss.maxHp) * 100).toFixed(1)}%`;
    } else {
        bossBar.classList.add('hidden');
    }

    // Subtle contextual hint (Room 1 intro or Door Open!)
    const hint = $('stance-hint');
    if (sim.doorOpen && !sim.pendingEvent && !sim.over) {
        hint.textContent = '▲ WALK THROUGH TOP EXIT DOOR ▲';
        hint.classList.remove('hidden');
    } else if (sim.roomIndex === 1 && sim.time < 6.5 && !sim.pendingEvent && !sim.roomCleared) {
        hint.textContent = 'MOVE = DODGE · STOP MOVING = AUTO-SHOOT';
        hint.classList.remove('hidden');
    } else {
        hint.classList.add('hidden');
    }

    // Compact bottom skill strip (rebuild only on change)
    const skKey = sim.skillOrder.map(id => `${id}:${sim.skills[id]}`).join(',');
    if (forceSkills || skKey !== lastSkillKey) {
        lastSkillKey = skKey;
        const strip = $('skill-strip');
        if (!sim.skillOrder.length) {
            strip.innerHTML = `<span class="skill-strip-empty">${sim.stats.weapon.icon} ${sim.stats.weapon.name} · Clear rooms &amp; level up to stack skills</span>`;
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
renderWeaponPicker();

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
    window.__SBG__ = { sim, renderer };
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
        sim.step(dt, readMoveInput());
        updateHud(false);
    }

    renderer.render(sim, appMode === 'playing' && !sim.pendingEvent ? touch : null);
    requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
