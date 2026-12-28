// Optional haptic feedback via navigator.vibrate (safe when unsupported).

class HapticsController {
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public pulse(pattern: number | readonly number[]): void {
    if (!this.enabled || typeof navigator === 'undefined') {
      return;
    }
    if (typeof navigator.vibrate !== 'function') {
      return;
    }
    try {
      navigator.vibrate(Array.isArray(pattern) ? [...pattern] : (pattern as number));
    } catch {
      // Ignore unsupported vibrate errors
    }
  }

  public tap(): void {
    this.pulse(12);
  }

  public confirm(): void {
    this.pulse([16, 24, 16]);
  }

  public win(): void {
    this.pulse([20, 30, 35]);
  }
}

export const haptics = new HapticsController();
