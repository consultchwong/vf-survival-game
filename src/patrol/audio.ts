// Retro arcade Web Audio synthesizer for Patrol Macross Survival (off by default)

export class PatrolAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private jetGain: GainNode | null = null;
  private jetFilter: BiquadFilterNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private abGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private adPaused = false;
  private lastLowAltBeep = 0;

  isEnabled(): boolean {
    return this.enabled;
  }

  setAdPaused(paused: boolean): void {
    this.adPaused = paused;
    if (this.ctx && this.masterGain) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(t);
      const active = this.enabled && !this.adPaused;
      this.masterGain.gain.setTargetAtTime(active ? 0.34 : 0.0, t, 0.04);
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    const jetNoise = ctx.createBufferSource();
    jetNoise.buffer = buf;
    jetNoise.loop = true;
    const jetFilter = ctx.createBiquadFilter();
    jetFilter.type = 'bandpass';
    jetFilter.frequency.value = 320;
    jetFilter.Q.value = 0.8;
    const jetGain = ctx.createGain();
    jetGain.gain.value = 0.08;
    jetNoise.connect(jetFilter);
    jetFilter.connect(jetGain);
    jetGain.connect(master);
    jetNoise.start();
    this.jetFilter = jetFilter;
    this.jetGain = jetGain;

    const turbineOsc = ctx.createOscillator();
    turbineOsc.type = 'triangle';
    turbineOsc.frequency.value = 210;
    const turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.015;
    turbineOsc.connect(turbineGain);
    turbineGain.connect(master);
    turbineOsc.start();
    this.turbineOsc = turbineOsc;
    this.turbineGain = turbineGain;

    const abNoise = ctx.createBufferSource();
    abNoise.buffer = buf;
    abNoise.loop = true;
    const abFilter = ctx.createBiquadFilter();
    abFilter.type = 'lowpass';
    abFilter.frequency.value = 240;
    const abGain = ctx.createGain();
    abGain.gain.value = 0;
    abNoise.connect(abFilter);
    abFilter.connect(abGain);
    abGain.connect(master);
    abNoise.start();
    this.abGain = abGain;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    }
    if (this.ctx && this.masterGain) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(t);
      const active = on && !this.adPaused;
      this.masterGain.gain.setTargetAtTime(active ? 0.34 : 0.0, t, 0.06);
    }
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  updateFlight(speed: number, afterburner: boolean, cockpitAmount: number, lowAlt: boolean, nowSec: number): void {
    if (!this.enabled || !this.ctx || !this.jetFilter || !this.jetGain || !this.turbineOsc || !this.turbineGain || !this.abGain) {
      return;
    }
    const t = this.ctx.currentTime;
    const spdNorm = Math.min(1, Math.max(0, speed / 170));
    const muffle = 1 - cockpitAmount * 0.4;

    this.jetFilter.frequency.setTargetAtTime((240 + spdNorm * 440) * muffle, t, 0.08);
    this.jetGain.gain.setTargetAtTime((0.05 + spdNorm * 0.10) * muffle, t, 0.08);
    this.turbineOsc.frequency.setTargetAtTime(175 + spdNorm * 110 + (afterburner ? 35 : 0), t, 0.08);
    this.turbineGain.gain.setTargetAtTime(0.012 + spdNorm * 0.014, t, 0.08);
    this.abGain.gain.setTargetAtTime(afterburner ? 0.22 : 0.0, t, 0.06);

    if (lowAlt && cockpitAmount > 0.5 && nowSec - this.lastLowAltBeep > 0.8) {
      this.lastLowAltBeep = nowSec;
      this.beep(720, 0.07, 0.04, 'square');
    }
  }

  private beep(freq: number, dur: number, vol: number, type: OscillatorType = 'square'): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  playWeapon(weapon: 'gu11' | 'laser' | 'plasma'): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    if (weapon === 'gu11') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240 + Math.random() * 40, t);
      osc.frequency.exponentialRampToValueAtTime(85, t + 0.06);
      g.gain.setValueAtTime(0.10, t);
      g.gain.exponentialRampToValueAtTime(0.002, t + 0.065);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.07);
    } else if (weapon === 'laser') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1180, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.16);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.002, t + 0.17);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    } else {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.18);
      g.gain.setValueAtTime(0.20, t);
      g.gain.exponentialRampToValueAtTime(0.002, t + 0.19);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  playItanoSalvo(count: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = Math.min(count, 6);
    for (let i = 0; i < n; i++) {
      const start = t + i * 0.032;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1600, start);
      f.frequency.exponentialRampToValueAtTime(420, start + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, start);
      g.gain.exponentialRampToValueAtTime(0.002, start + 0.25);
      src.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      src.start(start);
      src.stop(start + 0.26);
    }
  }

  playTransform(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.linearRampToValueAtTime(440, t + 0.12);
    osc.frequency.linearRampToValueAtTime(280, t + 0.22);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.002, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  playTelegraphWarning(): void {
    this.beep(980, 0.09, 0.09, 'square');
  }

  playLockOn(engaged: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (engaged) {
      this.beep(1320, 0.06, 0.08, 'triangle');
      const t = this.ctx.currentTime + 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1760, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } else {
      this.beep(660, 0.06, 0.06, 'triangle');
    }
  }

  playBarrelRoll(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(720, t + 0.18);
    f.frequency.exponentialRampToValueAtTime(220, t + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.002, t + 0.48);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.5);
  }

  playPlayerHit(): void {
    this.beep(130, 0.18, 0.22, 'sawtooth');
  }

  playExplosion(isWater: boolean, big = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const dur = big ? 1.2 : 0.7;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(big ? 80 : 110, t);
    osc.frequency.exponentialRampToValueAtTime(22, t + dur * 0.6);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(big ? 0.5 : 0.34, t);
    og.gain.exponentialRampToValueAtTime(0.002, t + dur * 0.65);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur * 0.7);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = isWater ? 'bandpass' : 'lowpass';
    f.frequency.setValueAtTime(isWater ? 1100 : 650, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(big ? 0.42 : 0.28, t);
    ng.gain.exponentialRampToValueAtTime(0.002, t + dur);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
