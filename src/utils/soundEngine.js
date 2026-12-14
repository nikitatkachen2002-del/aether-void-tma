class SoundEngine {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.osc1 = null;
    this.osc2 = null;
    this.oscSub = null;
    this.gain = null;
    this.filter = null;
    this.currentBaseHz = 432;
  }

  toggle() {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    this.start();
    return this.isPlaying;
  }

  // Генерация импульса космической реверберации без внешних MP3-файлов
  createSpaceImpulse(ctx, duration = 2.8, decay = 2.4) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return impulse;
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
      this.gain.gain.exponentialRampToValueAtTime(0.11, now + 2.2);

      // Пространственный ревербератор
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createSpaceImpulse(this.ctx);

      const wetGain = this.ctx.createGain();
      wetGain.gain.setValueAtTime(0.38, now);

      const dryGain = this.ctx.createGain();
      dryGain.gain.setValueAtTime(0.72, now);

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.setValueAtTime(320, now);

      // Бинауральное панорамирование (левое / правое ухо)
      const panL = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      const panR = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (panL && panR) {
        panL.pan.setValueAtTime(-0.45, now);
        panR.pan.setValueAtTime(0.45, now);
      }

      const carrier = this.currentBaseHz / 4; // Субоктава для мягкого дрона
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.oscSub = this.ctx.createOscillator();

      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      this.oscSub.type = 'sine';

      this.osc1.frequency.setValueAtTime(carrier, now);
      this.osc2.frequency.setValueAtTime(carrier + 4, now); // 4 Гц Тета-ритм
      this.oscSub.frequency.setValueAtTime(carrier / 2, now);

      if (panL && panR) {
        this.osc1.connect(panL);
        this.osc2.connect(panR);
        panL.connect(this.filter);
        panR.connect(this.filter);
      } else {
        this.osc1.connect(this.filter);
        this.osc2.connect(this.filter);
      }
      this.oscSub.connect(this.filter);

      this.filter.connect(dryGain);
      this.filter.connect(convolver);
      convolver.connect(wetGain);

      dryGain.connect(this.gain);
      wetGain.connect(this.gain);
      this.gain.connect(this.ctx.destination);

      this.osc1.start();
      this.osc2.start();
      this.oscSub.start();
      this.isPlaying = true;
    } catch (_) {
      this.isPlaying = false;
    }
  }

  setSolfeggioFrequency(hz) {
    this.currentBaseHz = hz;
    if (!this.isPlaying || !this.ctx || !this.osc1 || !this.osc2 || !this.oscSub) return;

    const carrier = hz / 4;
    const now = this.ctx.currentTime;

    [this.osc1, this.osc2, this.oscSub].forEach((osc) => {
      osc.frequency.cancelScheduledValues(now);
      osc.frequency.setValueAtTime(osc.frequency.value, now);
    });

    this.osc1.frequency.exponentialRampToValueAtTime(carrier, now + 1.2);
    this.osc2.frequency.exponentialRampToValueAtTime(carrier + 4, now + 1.2);
    this.oscSub.frequency.exponentialRampToValueAtTime(carrier / 2, now + 1.2);
  }

  setLayerFrequency(layerIndex) {
    const layerHz = [396, 432, 528, 639, 963, 528];
    this.setSolfeggioFrequency(layerHz[layerIndex] || 432);
  }

  pulse(customHz = null) {
    if (!this.isPlaying || !this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const startFreq = customHz || this.currentBaseHz;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(startFreq / 2, now + 0.75);

      g.gain.setValueAtTime(0.075, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
    } catch (_) {}
  }

  stop() {
    if (!this.isPlaying) return;
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      this.oscSub?.stop();
      this.ctx?.close();
    } catch (_) {}
    this.osc1 = null;
    this.osc2 = null;
    this.oscSub = null;
    this.ctx = null;
    this.isPlaying = false;
  }
}

export const soundEngine = new SoundEngine();
