// Анализатор микрофона для визуальной деформации фрактала БЕЗ вывода звука в динамики (соло-режим)
class MicAnalyzer {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.stream = null;
    this.dataArray = null;
    this.isActive = false;
    this.smooth = { volume: 0, bass: 0, mid: 0, treble: 0 };
  }

  async start() {
    if (this.isActive) return true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) return false;
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      const source = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;

      // ВАЖНО: Подключаем ТОЛЬКО к analyser, НЕ подключаем к ctx.destination (никакого звука в динамиках)
      source.connect(this.analyser);

      this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      this.isActive = true;
      return true;
    } catch (_) {
      this.stop();
      return false;
    }
  }

  getMetrics() {
    if (!this.isActive || !this.analyser || !this.dataArray) {
      this.smooth.volume *= 0.88;
      this.smooth.bass *= 0.88;
      this.smooth.mid *= 0.88;
      this.smooth.treble *= 0.88;
      return this.smooth;
    }

    this.analyser.getByteFrequencyData(this.dataArray);
    const len = this.dataArray.length;

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;

    const bassEnd = Math.floor(len * 0.15);
    const midEnd = Math.floor(len * 0.5);

    for (let i = 0; i < len; i++) {
      const val = this.dataArray[i] / 255;
      if (i < bassEnd) bassSum += val;
      else if (i < midEnd) midSum += val;
      else trebleSum += val;
    }

    const bass = bassSum / Math.max(1, bassEnd);
    const mid = midSum / Math.max(1, midEnd - bassEnd);
    const treble = trebleSum / Math.max(1, len - midEnd);
    const volume = bass * 0.5 + mid * 0.35 + treble * 0.15;

    this.smooth.bass += (bass - this.smooth.bass) * 0.28;
    this.smooth.mid += (mid - this.smooth.mid) * 0.28;
    this.smooth.treble += (treble - this.smooth.treble) * 0.28;
    this.smooth.volume += (volume - this.smooth.volume) * 0.3;

    return this.smooth;
  }

  stop() {
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
      this.ctx?.close();
    } catch (_) {}
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.isActive = false;
    this.smooth = { volume: 0, bass: 0, mid: 0, treble: 0 };
  }
}

export const micAnalyzer = new MicAnalyzer();
