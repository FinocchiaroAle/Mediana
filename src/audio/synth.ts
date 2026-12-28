// Pure Web Audio API synthesized game-feel SFX with natural pitch micro-variations.

class SoundSynth {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private musicEnabled = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopMusicLoop();
    else if (this.musicEnabled) this.startMusicLoop();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled && this.enabled) this.startMusicLoop();
    else this.stopMusicLoop();
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  /** Starts a quiet warm sundial harmonic pad loop (Web Audio only, zero MP3 assets). */
  public unlockAmbientFromGesture(): void {
    if (this.enabled && this.musicEnabled && this.musicTimerId === null) {
      this.startMusicLoop();
    }
  }

  private startMusicLoop(): void {
    if (typeof window === 'undefined' || this.musicTimerId !== null) return;
    const progression = [
      [220, 277.18, 329.63], // A minor-ish / warm
      [196, 246.94, 293.66],
      [174.61, 220, 261.63],
      [196, 246.94, 329.63],
    ];
    const playChord = () => {
      if (!this.enabled || !this.musicEnabled) return;
      const ctx = this.getContext();
      if (ctx === null || ctx.state !== 'running') return;
      const notes = progression[this.musicStep % progression.length]!;
      this.musicStep += 1;
      notes.forEach((f, idx) => {
        try {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(f, ctx.currentTime);
          gain.gain.setValueAtTime(0.0005, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.011, ctx.currentTime + 0.65);
          gain.gain.exponentialRampToValueAtTime(0.0005, ctx.currentTime + 2.8);
          osc.connect(gain).connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.08);
          osc.stop(ctx.currentTime + 2.9);
        } catch {
          // Ignore blocked audio context
        }
      });
    };
    this.musicTimerId = window.setInterval(playChord, 3000);
    window.setTimeout(playChord, 60);
  }

  private stopMusicLoop(): void {
    if (this.musicTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  private jitter(spread = 0.04): number {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') {
      return null;
    }
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { readonly webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx === undefined) return null;
    try {
      if (this.ctx === null) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainVal: number,
    delaySec = 0,
  ): void {
    const ctx = this.getContext();
    if (ctx === null) return;
    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freqStart), start);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);
      }
      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.015);
    } catch {
      // Ignore blocked audio context
    }
  }

  public playTap(): void {
    const j = this.jitter(0.04);
    this.tone(430 * j, 510 * j, 0.032, 'triangle', 0.04);
  }

  public playSelect(): void {
    const j = this.jitter(0.035);
    this.tone(520 * j, 710 * j, 0.055, 'triangle', 0.05);
  }

  public playCardLift(): void {
    const j = this.jitter(0.04);
    this.tone(350 * j, 490 * j, 0.055, 'sine', 0.045);
  }

  public playCardSlam(): void {
    const j = this.jitter(0.05);
    this.tone(175 * j, 76 * j, 0.095, 'triangle', 0.085);
    this.playDeploy();
  }

  public playDeploy(): void {
    const ctx = this.getContext();
    if (ctx === null) return;
    try {
      const now = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.085);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450 * this.jitter(0.08), now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now);
    } catch {
      // Ignore audio errors
    }
  }

  public playFlip(): void {
    const j = this.jitter(0.05);
    this.tone(380 * j, 780 * j, 0.08, 'sine', 0.055);
  }

  public playChip(index = 0): void {
    const stepShift = 1 + Math.min(4, index) * 0.055;
    const j = this.jitter(0.03) * stepShift;
    this.tone(1280 * j, 1740 * j, 0.075, 'sine', 0.06);
    this.tone(1940 * j, 2260 * j, 0.055, 'triangle', 0.038, 0.022);
  }

  public playCombo(step = 0): void {
    const notes = [440, 554.37, 659.25, 880, 1046.5];
    const f = (notes[Math.min(step, notes.length - 1)] ?? 659.25) * this.jitter(0.015);
    this.tone(f, f * 1.03, 0.16, 'triangle', 0.07);
    this.tone(f * 1.5, f * 1.5, 0.14, 'sine', 0.04, 0.04);
  }

  public playSigillo(): void {
    this.tone(587.33, 880, 0.16, 'sine', 0.07);
    this.tone(880, 1174.66, 0.18, 'triangle', 0.06, 0.07);
  }

  public playWin(): void {
    const chord = [523.25, 659.25, 783.99];
    chord.forEach((f, idx) => this.tone(f, f, 0.22, 'sine', 0.055, idx * 0.05));
  }

  public playDefeat(): void {
    this.tone(330, 247, 0.18, 'sine', 0.05, 0);
    this.tone(247, 196, 0.22, 'triangle', 0.045, 0.08);
  }

  public playFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => this.tone(f, f, 0.26, 'triangle', 0.06, idx * 0.065));
  }

  public playFold(): void {
    this.tone(240, 135, 0.095, 'sine', 0.05);
  }

  public playError(): void {
    this.tone(210, 155, 0.11, 'sawtooth', 0.032);
  }
}

export const soundSynth = new SoundSynth();
