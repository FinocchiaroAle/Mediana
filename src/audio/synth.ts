// Pure Web Audio API synthesized game-feel SFX (zero external audio files).

class SoundSynth {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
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
      osc.frequency.setValueAtTime(freqStart, start);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, start + durationSec);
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
    this.tone(440, 520, 0.035, 'triangle', 0.045);
  }

  public playSelect(): void {
    this.tone(540, 720, 0.05, 'triangle', 0.055);
  }

  public playCardLift(): void {
    this.tone(360, 490, 0.06, 'sine', 0.045);
  }

  public playCardSlam(): void {
    this.tone(175, 78, 0.09, 'triangle', 0.09);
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
      filter.frequency.setValueAtTime(1450, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now);
    } catch {
      // Ignore audio errors
    }
  }

  public playFlip(): void {
    this.tone(380, 760, 0.08, 'sine', 0.055);
  }

  public playChip(): void {
    this.tone(1320, 1780, 0.08, 'sine', 0.065);
    this.tone(1980, 2240, 0.06, 'triangle', 0.04, 0.025);
  }

  public playCombo(step = 0): void {
    const notes = [440, 554.37, 659.25, 880, 1046.5];
    const f = notes[Math.min(step, notes.length - 1)] ?? 659.25;
    this.tone(f, f * 1.04, 0.16, 'triangle', 0.075);
  }

  public playSigillo(): void {
    this.tone(587.33, 880, 0.16, 'sine', 0.07);
    this.tone(880, 1174.66, 0.18, 'triangle', 0.06, 0.07);
  }

  public playWin(): void {
    const chord = [523.25, 659.25, 783.99];
    chord.forEach((f, idx) => this.tone(f, f, 0.22, 'sine', 0.055, idx * 0.05));
  }

  public playFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => this.tone(f, f, 0.26, 'triangle', 0.06, idx * 0.065));
  }

  public playFold(): void {
    this.tone(240, 135, 0.095, 'sine', 0.05);
  }

  public playError(): void {
    this.tone(210, 155, 0.11, 'sawtooth', 0.035);
  }
}

export const soundSynth = new SoundSynth();
