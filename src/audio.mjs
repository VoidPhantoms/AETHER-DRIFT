export class AetherAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.engineOscA = null;
    this.engineOscB = null;
    this.ambienceGain = null;
    this.enabled = true;
    this.platformMuted = false;
    this.running = false;
    this.lastBoost = 0;
  }

  async unlock() {
    if (!this.context) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.context = new AudioCtx();
      this.master = this.context.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.context.destination);

      this.engineFilter = this.context.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 360;
      this.engineGain = this.context.createGain();
      this.engineGain.gain.value = 0;
      this.engineOscA = this.context.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscA.frequency.value = 48;
      this.engineOscB = this.context.createOscillator();
      this.engineOscB.type = 'triangle';
      this.engineOscB.frequency.value = 24;
      const secondGain = this.context.createGain();
      secondGain.gain.value = 0.24;
      this.engineOscA.connect(this.engineFilter);
      this.engineOscB.connect(secondGain);
      secondGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOscA.start();
      this.engineOscB.start();

      // A restrained low-frequency wind bed; no downloaded audio or copyrighted music.
      const buffer = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i += 1) {
        last = last * 0.985 + (Math.random() * 2 - 1) * 0.015;
        data[i] = last * 2.4;
      }
      const noise = this.context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const low = this.context.createBiquadFilter();
      low.type = 'lowpass'; low.frequency.value = 560;
      this.ambienceGain = this.context.createGain(); this.ambienceGain.gain.value = 0.035;
      noise.connect(low); low.connect(this.ambienceGain); this.ambienceGain.connect(this.master); noise.start();
    }
    if (this.context.state === 'suspended') await this.context.resume();
    this.applyMute();
    return true;
  }

  applyMute() {
    if (!this.context || !this.master) return;
    const audible = this.enabled && !this.platformMuted;
    this.master.gain.setTargetAtTime(audible ? 0.72 : 0.0001, this.context.currentTime, 0.055);
  }

  setEnabled(value) { this.enabled = Boolean(value); this.applyMute(); }
  setPlatformMuted(value) { this.platformMuted = Boolean(value); this.applyMute(); }
  setRunning(value) { this.running = Boolean(value); }

  update(speedMps, throttle = 0, boost = 0, drift = false) {
    if (!this.context || !this.engineOscA) return;
    const t = this.context.currentTime;
    const speed = Math.max(0, speedMps);
    const rpm = 42 + speed * 2.5 + throttle * 30 + boost * 28;
    this.engineOscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOscB.frequency.setTargetAtTime(rpm * 0.49, t, 0.12);
    this.engineFilter.frequency.setTargetAtTime(240 + speed * 18 + boost * 420, t, 0.12);
    this.engineGain.gain.setTargetAtTime(this.running ? 0.055 + throttle * 0.035 + (drift ? 0.018 : 0) : 0.006, t, 0.09);
    this.ambienceGain.gain.setTargetAtTime(this.running ? 0.025 + Math.min(0.04, speed / 1800) : 0.012, t, 0.18);
  }

  tone({ frequency = 440, endFrequency = 220, duration = 0.16, type = 'sine', gain = 0.08 } = {}) {
    if (!this.context || this.platformMuted || !this.enabled) return;
    const t = this.context.currentTime;
    const osc = this.context.createOscillator();
    const amp = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, endFrequency), t + duration);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp); amp.connect(this.master);
    osc.start(t); osc.stop(t + duration + 0.02);
  }

  boost() { this.tone({ frequency: 120, endFrequency: 720, duration: 0.34, type: 'sawtooth', gain: 0.105 }); }
  collision() { this.tone({ frequency: 115, endFrequency: 42, duration: 0.22, type: 'triangle', gain: 0.13 }); }
  finish() { this.tone({ frequency: 440, endFrequency: 880, duration: 0.42, type: 'sine', gain: 0.10 }); }
  click() { this.tone({ frequency: 700, endFrequency: 520, duration: 0.045, type: 'sine', gain: 0.035 }); }
}
