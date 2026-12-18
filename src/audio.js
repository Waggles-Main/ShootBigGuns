// Procedural WebAudio Synthesizer — zero external audio downloads.
// Pentatonic combo chimes, distinct weapon acoustics, boss roars, shop chimes.

const PENTATONIC = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00, 1046.5];

export class SynthAudio {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.muted = false;
        this.volume = 0.55;
        this.lastShotAt = 0;
        this.lastKillAt = 0;
        this.lastGeomAt = 0;
        this.noiseBuf = null;
    }

    unlock() {
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this.ctx = new AC();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : this.volume;
            this.master.connect(this.ctx.destination);
            this._buildNoise();
        }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    setVolume(v) {
        this.volume = Math.max(0, Math.min(1, v));
        if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
        return this.muted;
    }

    _buildNoise() {
        if (!this.ctx) return;
        const len = Math.floor(this.ctx.sampleRate * 0.25);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
    }

    _tone(freq, endFreq, dur, type = 'triangle', gainPeak = 0.16, delay = 0) {
        if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
        const t = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(30, freq), t);
        if (endFreq && endFreq !== freq) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
        }
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + dur + 0.01);
    }

    _noise(dur, filterFreq = 1800, gainPeak = 0.12) {
        if (!this.ctx || !this.noiseBuf || this.muted || this.ctx.state !== 'running') return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = filterFreq;
        flt.Q.value = 1.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(gainPeak, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + dur);
    }

    playShoot(pattern, caliberTier = 1) {
        const now = performance.now();
        if (now - this.lastShotAt < 42) return; // prevent audio clipping on 20 ROF builds
        this.lastShotAt = now;
        const bassShift = 1 - Math.min(0.28, (caliberTier - 1) * 0.05);
        if (pattern === 'rail' || pattern === 'rail_arc') {
            this._tone(160 * bassShift, 42, 0.24, 'sawtooth', 0.24);
            this._tone(980, 260, 0.12, 'triangle', 0.14);
            this._noise(0.14, 1400, 0.14);
        } else if (pattern === 'mortar' || pattern === 'horizon') {
            this._tone(135 * bassShift, 48, 0.22, 'sine', 0.24);
            this._noise(0.11, 700, 0.12);
        } else if (pattern === 'arc') {
            this._tone(860, 340, 0.08, 'square', 0.09);
            this._noise(0.06, 3600, 0.08);
        } else if (pattern === 'saw') {
            this._tone(420 * bassShift, 680, 0.11, 'sawtooth', 0.11);
        } else if (pattern === 'beam') {
            this._tone(540 + Math.random() * 80, 480, 0.055, 'sine', 0.06);
        } else if (pattern === 'missile') {
            this._tone(320, 740, 0.10, 'triangle', 0.09);
            this._noise(0.07, 2200, 0.07);
        } else {
            this._tone((460 + Math.random() * 90) * bassShift, 140, 0.075, 'triangle', 0.11);
            this._noise(0.04, 2400, 0.05);
        }
    }

    playKill(multiplier = 1, isElite = false) {
        const now = performance.now();
        if (!isElite && now - this.lastKillAt < 38) return;
        this.lastKillAt = now;
        const idx = Math.min(PENTATONIC.length - 1, Math.floor((multiplier - 1) * 1.1));
        const base = PENTATONIC[idx] || 440;
        this._tone(base, base * 1.25, isElite ? 0.22 : 0.11, 'triangle', isElite ? 0.2 : 0.11);
        this._noise(isElite ? 0.18 : 0.07, isElite ? 900 : 1800, isElite ? 0.16 : 0.07);
        if (isElite) this._tone(base * 1.5, base * 2, 0.24, 'sine', 0.15, 0.04);
    }

    playGeom(multiplier = 1) {
        const now = performance.now();
        if (now - this.lastGeomAt < 32) return;
        this.lastGeomAt = now;
        const idx = Math.min(PENTATONIC.length - 1, Math.floor((multiplier - 1) * 1.2));
        const f = PENTATONIC[idx] * 1.5;
        this._tone(f, f * 1.12, 0.065, 'sine', 0.065);
    }

    playDash() {
        this._tone(240, 680, 0.14, 'sine', 0.14);
        this._noise(0.10, 2600, 0.09);
    }

    playOverdrive() {
        this._tone(110, 36, 0.55, 'sawtooth', 0.28);
        this._tone(440, 880, 0.35, 'triangle', 0.18, 0.04);
        this._noise(0.24, 1100, 0.18);
    }

    playShieldBreak() {
        this._tone(920, 180, 0.28, 'sawtooth', 0.22);
        this._noise(0.20, 3200, 0.18);
    }

    playHullHit() {
        this._tone(140, 40, 0.36, 'sawtooth', 0.28);
        this._noise(0.22, 600, 0.20);
    }

    playFever() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            this._tone(f, f * 1.02, 0.18, 'triangle', 0.14, i * 0.055);
        });
    }

    playShopBuy(special = false) {
        this._tone(523.25, 659.25, 0.09, 'triangle', 0.12);
        this._tone(783.99, 1046.5, 0.14, 'sine', 0.13, 0.06);
        if (special) this._tone(1046.5, 1318.5, 0.22, 'triangle', 0.16, 0.12);
    }

    playBossRoar() {
        this._tone(95, 38, 0.65, 'sawtooth', 0.26);
        this._tone(142, 64, 0.55, 'square', 0.14, 0.05);
    }

    playError() {
        this._tone(180, 120, 0.14, 'square', 0.11);
    }
}
