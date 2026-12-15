const IDLE_SUSPEND_DELAY_MS = 12_000;

export class AudioContextManager {
  private audioCtx: AudioContext | null = null;
  private resumePromise: Promise<void> | null = null;
  private primed = false;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private canAutoSuspendFn: () => boolean = () => true;
  private onSuspendFn: (() => void) | null = null;

  public setCanAutoSuspend(guard: () => boolean): void {
    this.canAutoSuspendFn = guard;
  }

  public setOnSuspend(callback: (() => void) | null): void {
    this.onSuspendFn = callback;
  }

  private clearIdleSuspendTimer(): void {
    if (this.idleSuspendTimer !== null) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  private scheduleIdleSuspend(): void {
    this.clearIdleSuspendTimer();

    if (typeof window === "undefined") return;

    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;

      if (this.audioCtx?.state === "running" && this.canAutoSuspendFn()) {
        this.suspend();
      }
    }, IDLE_SUSPEND_DELAY_MS);
  }

  private ensureContext(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state === "closed") {
      this.audioCtx = null;
      this.primed = false;
      this.clearIdleSuspendTimer();
    }

    if (!this.audioCtx && typeof window !== "undefined") {
      // SAFETY: webkitAudioContext is a legacy WebKit property on the window object
      const AudioContextClass =
        window.AudioContext ||
        ("webkitAudioContext" in window
          ? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined);

      if (AudioContextClass) {
        try {
          this.audioCtx = new AudioContextClass({ latencyHint: "interactive" });
        } catch {
          this.audioCtx = new AudioContextClass();
        }
      }
    }

    return this.audioCtx;
  }

  private primeHardwareOutput(ctx: AudioContext): void {
    if (this.primed) return;

    try {
      const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
      source.onended = () => {
        source.disconnect();
      };

      this.primed = true;
    } catch {
      // Ignore hardware priming failures before user gesture unlock
    }
  }

  private resumeContext(ctx: AudioContext): Promise<void> {
    if (ctx.state === "running") {
      this.primeHardwareOutput(ctx);
      this.scheduleIdleSuspend();

      return Promise.resolve();
    }

    if (!this.resumePromise) {
      this.resumePromise = ctx
        .resume()
        .then(() => {
          if (ctx.state === "running") {
            this.primeHardwareOutput(ctx);
            this.scheduleIdleSuspend();
          }
        })
        .catch(() => {
          // Browsers may reject resume outside a user gesture
        })
        .finally(() => {
          this.resumePromise = null;
        });
    }

    return this.resumePromise;
  }

  /**
   * Synchronously unlocks and warms up the Web Audio hardware stream on touch/pointer gestures
   * so subsequent click/toggle tones play immediately without MIUI/Android wake-up clipping.
   */
  public unlock(): void {
    const ctx = this.ensureContext();

    if (!ctx) return;

    if (ctx.state === "running") {
      this.primeHardwareOutput(ctx);
      this.scheduleIdleSuspend();

      return;
    }

    void this.resumeContext(ctx);
  }

  public isUnlockedAndPrimed(): boolean {
    return this.primed && this.audioCtx !== null && this.audioCtx.state === "running";
  }

  /**
   * Marks the hardware output for re-priming after the page returns from background sleep.
   */
  public markNeedsReprime(): void {
    this.primed = false;
  }

  /**
   * Suspends an active Web Audio context when backgrounded or idle without ambient playback
   * to free audio thread & DSP buffers until the next user interaction.
   */
  public suspend(): void {
    this.clearIdleSuspendTimer();
    const ctx = this.audioCtx;

    if (ctx?.state !== "running") return;
    this.primed = false;
    this.onSuspendFn?.();
    void ctx.suspend().catch(() => {
      // Ignore transient suspension failures
    });
  }

  /**
   * Executes a synth scheduling callback only once the AudioContext is actively running,
   * preventing short tones from being scheduled at stale timestamps while suspended.
   */
  public runWithContext(callback: (ctx: AudioContext) => void): void {
    const ctx = this.ensureContext();

    if (!ctx) return;

    if (ctx.state === "running") {
      callback(ctx);
      this.scheduleIdleSuspend();

      return;
    }

    void this.resumeContext(ctx).then(() => {
      if (this.audioCtx === ctx && ctx.state === "running") {
        callback(ctx);
        this.scheduleIdleSuspend();
      }
    });
  }

  public getContext(): AudioContext | null {
    const ctx = this.ensureContext();

    if (ctx && ctx.state !== "running") {
      void this.resumeContext(ctx);
    } else if (ctx) {
      this.scheduleIdleSuspend();
    }

    return ctx;
  }
}

export const audioContextManager = new AudioContextManager();
