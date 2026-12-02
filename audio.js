/**
 * Procedural Web Audio Engine for Deadman's Circuit
 * Zero external audio files required; unlocks cleanly on first pointer/key gesture.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this._boundUnlock = this.unlock.bind(this);
    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", this._boundUnlock, { passive: true });
      window.addEventListener("keydown", this._boundUnlock, { passive: true });
      window.addEventListener("touchstart", this._boundUnlock, { passive: true });
    }
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.45;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    if (ctx.state === "running") {
      window.removeEventListener("pointerdown", this._boundUnlock);
      window.removeEventListener("keydown", this._boundUnlock);
      window.removeEventListener("touchstart", this._boundUnlock);
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
  }

  _tone(freq, dur, type = "sine", vol = 0.25, delay = 0, slideTo = null) {
    const ctx = this._ensureCtx();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, filterFreq = 1800, filterType = "bandpass", vol = 0.25, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t);
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  click() {
    this._tone(920, 0.035, "triangle", 0.16, 0, 320);
  }

  wireSnip() {
    this._noise(0.09, 3200, "highpass", 0.32);
    this._tone(1600, 0.06, "sawtooth", 0.14, 0.01, 240);
    this._noise(0.14, 1400, "bandpass", 0.18, 0.04); // spark crackle
  }

  buttonDown() {
    this._tone(190, 0.06, "triangle", 0.26, 0, 110);
    this._noise(0.03, 900, "lowpass", 0.14);
  }

  buttonUp() {
    this._tone(260, 0.05, "triangle", 0.2, 0, 420);
  }

  keypadPress(step = 0) {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    this._tone(notes[step % notes.length], 0.11, "sine", 0.22);
    this._tone(notes[step % notes.length] * 2, 0.05, "triangle", 0.08);
  }

  simonTone(colorIdx) {
    // 0: red, 1: blue, 2: green, 3: yellow
    const freqs = [329.63, 440.0, 554.37, 659.25];
    const f = freqs[colorIdx % 4];
    this._tone(f, 0.26, "sine", 0.28);
    this._tone(f * 1.5, 0.22, "triangle", 0.08);
  }

  dialTick() {
    this._tone(1100, 0.025, "square", 0.08, 0, 750);
    this._noise(0.02, 2600, "bandpass", 0.06);
  }

  radioTransmit() {
    this._noise(0.12, 2100, "bandpass", 0.16);
    this._tone(880, 0.08, "sine", 0.2, 0.02);
    this._tone(1320, 0.11, "sine", 0.2, 0.1);
  }

  ventSteam() {
    this._noise(0.45, 2400, "highpass", 0.26);
    this._tone(210, 0.35, "sawtooth", 0.1, 0, 90);
  }

  ventAlarm() {
    this._tone(740, 0.12, "sawtooth", 0.16);
    this._tone(580, 0.14, "sawtooth", 0.14, 0.14);
  }

  moduleSolved() {
    this._tone(523.25, 0.12, "triangle", 0.22, 0);
    this._tone(659.25, 0.12, "triangle", 0.22, 0.09);
    this._tone(783.99, 0.18, "triangle", 0.26, 0.18);
  }

  strike() {
    this._tone(135, 0.32, "sawtooth", 0.34, 0, 75);
    this._tone(128, 0.34, "square", 0.22, 0.02, 68);
    this._noise(0.22, 700, "lowpass", 0.25);
  }

  tick(urgent = false) {
    if (urgent) {
      this._tone(1480, 0.045, "square", 0.13);
      this._tone(980, 0.04, "sine", 0.09, 0.055);
    } else {
      this._tone(840, 0.025, "triangle", 0.06);
    }
  }

  pageFlip() {
    this._noise(0.14, 2900, "bandpass", 0.16);
    this._noise(0.1, 1600, "highpass", 0.11, 0.06);
  }

  stampThud() {
    this._tone(110, 0.12, "sine", 0.32, 0, 42);
    this._noise(0.08, 450, "lowpass", 0.24);
  }

  powerDown() {
    this._tone(420, 0.45, "sawtooth", 0.18, 0, 45);
    this._noise(0.25, 900, "lowpass", 0.14);
  }

  powerUp() {
    this._tone(90, 0.3, "triangle", 0.16, 0, 520);
  }

  explode() {
    this._tone(95, 1.1, "sawtooth", 0.45, 0, 22);
    this._tone(62, 1.35, "sine", 0.5, 0, 18);
    this._noise(1.3, 420, "lowpass", 0.55);
    this._noise(0.75, 1900, "bandpass", 0.32, 0.06);
  }

  defused() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => this._tone(n, 0.26, "triangle", 0.24, i * 0.09));
  }
}

export const SFX = new SoundEngine();
