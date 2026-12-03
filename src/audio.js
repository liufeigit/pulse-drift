// Procedural Web Audio API synthesizer for Pulse Drift
// Zero external asset dependencies; pentatonic combo chimes + rhythmic pulse

const PENTATONIC_HZ = [
  261.63, 293.66, 329.63, 392.0, 440.0,
  523.25, 587.33, 659.25, 783.99, 880.0,
  1046.5, 1174.66
];

export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    this.beatTimer = 0;
    this.beatStep = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.28;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tickMusic(dt, intensity = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const stepDuration = Math.max(0.145, 0.215 - intensity * 0.012);
    this.beatTimer += dt;
    if (this.beatTimer >= stepDuration) {
      this.beatTimer -= stepDuration;
      this.playBassStep(this.beatStep, intensity);
      this.beatStep = (this.beatStep + 1) % 16;
    }
  }

  playBassStep(step, intensity) {
    const now = this.ctx.currentTime;
    const bassNotes = [55, 55, 65.41, 55, 73.42, 55, 82.41, 65.41];
    const freq = bassNotes[Math.floor(step / 2) % bassNotes.length];

    // Subtle kick on quarters
    if (step % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // Synth bass pulse
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(260 + intensity * 70, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + 0.12);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }

  playShard(comboLevel = 1) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.floor(comboLevel * 1.4));
    const freq = PENTATONIC_HZ[idx];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + 0.09);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playDash() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.14);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playKill(comboLevel = 1) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.floor(comboLevel) + 2);
    const freq = PENTATONIC_HZ[idx];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(freq * 0.5, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playNova() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    [110, 220, 329.63, 440].forEach((base, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 2.2, now + 0.35);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  playHit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playWave() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [329.63, 440, 659.25].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.23);
    });
  }
}
