import { DEFAULT_SETTINGS } from '../storage/saveManager';
import { GameSettings } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private machineryGain: GainNode | null = null;
  private uiGain: GainNode | null = null;

  private musicTimer: number | null = null;
  private ambientNode: AudioBufferSourceNode | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.ambientGain = this.ctx.createGain();
    this.machineryGain = this.ctx.createGain();
    this.uiGain = this.ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.ambientGain.connect(this.masterGain);
    this.machineryGain.connect(this.masterGain);
    this.uiGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.applyVolumes();
    this.startAmbientBed();
    this.startMusicLoop();
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.ambientGain || !this.machineryGain || !this.uiGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.4, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume * 0.25, now, 0.05);
    this.machineryGain.gain.setTargetAtTime(this.settings.machineryVolume * 0.45, now, 0.05);
    this.uiGain.gain.setTargetAtTime(this.settings.uiVolume * 0.5, now, 0.05);
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.ambientGain || this.ambientNode) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      // Soft brown/pink noise for gentle river & forest wind texture
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    src.connect(filter);
    filter.connect(this.ambientGain);
    src.start();
    this.ambientNode = src;
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33]; // C major pentatonic
    let step = 0;

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.settings.muted) return;
      if (this.settings.musicVolume <= 0.01) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = step % 4 === 0 ? 'triangle' : 'sine';
      const freq = scale[(step * 3 + (step % 2)) % scale.length] * (step % 8 === 0 ? 0.5 : 1);
      osc.frequency.setValueAtTime(freq, now);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);

      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.9);
      step++;
    }, 1600);
  }

  public playClick(): void {
    this.init();
    if (!this.ctx || !this.uiGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.05);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playBuild(): void {
    this.init();
    if (!this.ctx || !this.machineryGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.machineryGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playDemolish(): void {
    this.init();
    if (!this.ctx || !this.machineryGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(this.machineryGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playError(): void {
    this.init();
    if (!this.ctx || !this.uiGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.setValueAtTime(145, now + 0.08);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playResearchComplete(): void {
    this.init();
    if (!this.ctx || !this.uiGain || this.settings.muted) return;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.uiGain) return;
      const now = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(g);
      g.connect(this.uiGain);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  public playShipHorn(): void {
    this.init();
    if (!this.ctx || !this.machineryGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    for (const frequency of [110, 147, 220]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(gain).connect(this.machineryGain);
      osc.start(now);
      osc.stop(now + 1.5);
    }
  }

  public playTrainWhistle(): void {
    this.init();
    if (!this.ctx || !this.machineryGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      if (!this.ctx || !this.machineryGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(this.machineryGain);
      osc.start(now);
      osc.stop(now + 0.46);
    });
  }

  public playSell(): void {
    this.init();
    if (!this.ctx || !this.uiGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}

export const soundEngine = new SoundEngine();
