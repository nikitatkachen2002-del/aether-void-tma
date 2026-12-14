class SoundEngine {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.osc1 = null;
    this.osc2 = null;
    this.gain = null;
  }

  toggle() {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    this.start();
    return this.isPlaying;
  }

  start() {
    if (this.isPlaying) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      const now = this.ctx.currentTime;
      this.gain = this.ctx.createGain();
      this.gain.gain.setValueAtTime(0.001, now);
      this.gain.gain.exponentialRampToValueAtTime(0.12, now + 2.5);
      this.gain.connect(this.ctx.destination);

      // Глубокий космический дрон + бинауральное биение (4 Гц - тета-ритм)
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';

      this.osc1.frequency.setValueAtTime(110, now);
      this.osc2.frequency.setValueAtTime(114, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);

      this.osc1.connect(filter);
      this.osc2.connect(filter);
      filter.connect(this.gain);

      this.osc1.start();
      this.osc2.start();
      this.isPlaying = true;
    } catch (_) {
      this.isPlaying = false;
    }
  }

  setLayerFrequency(layerIndex) {
    if (!this.isPlaying || !this.ctx || !this.osc1 || !this.osc2) return;
    const baseFreqs = [110, 123.47, 136.1, 146.83, 174.61, 220];
    const freq = baseFreqs[layerIndex] || 110;
    const now = this.ctx.currentTime;

    this.osc1.frequency.cancelScheduledValues(now);
    this.osc2.frequency.cancelScheduledValues(now);
    this.osc1.frequency.setValueAtTime(this.osc1.frequency.value, now);
    this.osc2.frequency.setValueAtTime(this.osc2.frequency.value, now);
    this.osc1.frequency.exponentialRampToValueAtTime(freq, now + 1.5);
    this.osc2.frequency.exponentialRampToValueAtTime(freq + 4, now + 1.5);
  }

  pulse() {
    if (!this.isPlaying || !this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(432, now);
      osc.frequency.exponentialRampToValueAtTime(216, now + 0.6);

      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    } catch (_) {}
  }

  stop() {
    if (!this.isPlaying) return;
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      this.ctx?.close();
    } catch (_) {}
    this.osc1 = null;
    this.osc2 = null;
    this.ctx = null;
    this.isPlaying = false;
  }
}

export const soundEngine = new SoundEngine();
