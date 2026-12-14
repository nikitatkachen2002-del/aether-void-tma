class SoundEngine {
  constructor() {
    this.ctx = null;
    this.osc1 = null;
    this.osc2 = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.baseFreq = 432;
    this.layerMultipliers = [0.25, 0.3, 0.375, 0.44, 0.5, 0.5625];
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (this.isPlaying) {
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
      }
      this.isPlaying = false;
      return false;
    }

    if (!this.osc1) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;

      this.osc1 = ctx.createOscillator();
      this.osc2 = ctx.createOscillator();
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';

      const freq = this.baseFreq * 0.25;
      this.osc1.frequency.value = freq;
      this.osc2.frequency.value = freq * 1.5;

      const g2 = ctx.createGain();
      g2.gain.value = 0.25;

      this.osc1.connect(filter);
      this.osc2.connect(g2);
      g2.connect(filter);
      filter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.osc1.start();
      this.osc2.start();
    }

    this.masterGain.gain.setTargetAtTime(0.08, ctx.currentTime, 0.35);
    this.isPlaying = true;
    return true;
  }

  setSolfeggio(hz) {
    this.baseFreq = hz;
    if (!this.ctx || !this.osc1 || !this.osc2) return;
    const f = hz * 0.25;
    this.osc1.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.3);
    this.osc2.frequency.setTargetAtTime(f * 1.5, this.ctx.currentTime, 0.3);
  }

  setLayerFrequency(layerIdx) {
    if (!this.ctx || !this.osc1 || !this.osc2) return;
    const mult = this.layerMultipliers[Math.min(layerIdx, this.layerMultipliers.length - 1)];
    const f = this.baseFreq * mult;
    this.osc1.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.4);
    this.osc2.frequency.setTargetAtTime(f * 1.5, this.ctx.currentTime, 0.4);
  }

  pulse(freq = 528, dur = 0.22) {
    if (!this.isPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, ctx.currentTime + dur);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.02);
    } catch (_) {}
  }

  sfx(type = 'hit') {
    if (!this.isPlaying) return;
    if (type === 'hit') this.pulse(440, 0.08);
    else if (type === 'goal') this.pulse(660, 0.35);
    else if (type === 'win') {
      this.pulse(523.25, 0.15);
      setTimeout(() => this.pulse(659.25, 0.25), 110);
    }
  }
}

export const soundEngine = new SoundEngine();
