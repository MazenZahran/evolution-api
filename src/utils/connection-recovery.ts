type RecoveryTimers = {
  set: (callback: () => Promise<void>, delay: number) => unknown;
  clear: (handle: unknown) => void;
};

/** Retry saved-session restoration without blocking the socket event queue. */
export class ConnectionRecovery {
  private timer: unknown;
  private running = false;
  private attempt = 0;
  private generation = 0;

  constructor(
    private readonly eligible: () => boolean,
    private readonly restore: () => Promise<unknown>,
    private readonly timers: RecoveryTimers = {
      set: (callback, delay) => {
        const handle = setTimeout(() => {
          void callback();
        }, delay);
        handle.unref();
        return handle;
      },
      clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
    private readonly observer: (
      kind: 'recovery_scheduled' | 'recovery_attempt' | 'recovery_failed',
      facts: { attempt: number; delay_ms: number },
    ) => void = () => {},
  ) {}

  private notify(
    kind: 'recovery_scheduled' | 'recovery_attempt' | 'recovery_failed',
    attempt: number,
    delay: number,
  ): void {
    try {
      this.observer(kind, { attempt, delay_ms: delay });
    } catch {
      /* Diagnostics cannot stop recovery. */
    }
  }

  schedule(): void {
    if (this.timer !== undefined || this.running || !this.eligible()) return;
    const generation = this.generation;
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.attempt++, 5));
    const attempt = this.attempt;
    this.notify('recovery_scheduled', attempt, delay);
    this.timer = this.timers.set(async () => {
      if (generation !== this.generation) return;
      this.timer = undefined;
      if (!this.eligible()) return;
      this.running = true;
      this.notify('recovery_attempt', attempt, delay);
      let failed = false;
      try {
        await this.restore();
        this.attempt = 0;
      } catch {
        failed = true;
        this.notify('recovery_failed', attempt, delay);
      } finally {
        this.running = false;
        if (failed && generation === this.generation) this.schedule();
      }
    }, delay);
  }

  cancel(): void {
    this.generation++;
    this.attempt = 0;
    if (this.timer !== undefined) this.timers.clear(this.timer);
    this.timer = undefined;
  }
}
