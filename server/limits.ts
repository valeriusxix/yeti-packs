import { Refusal } from './http.js';

/**
 * Simple per-visitor and per-server limits. Each server instance counts on its
 * own, so this slows people down rather than stopping a determined attacker.
 * The hard stops are the play wallet's reserve and the balance on the Orbio
 * account, because an Orbio key has no spending cap of its own.
 */
export class Limiter {
  #seen = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly total: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(who: string): void {
    const from = this.now() - this.windowMs;
    let all = 0;
    for (const [key, times] of this.#seen) {
      const recent = times.filter((time) => time > from);
      if (recent.length) this.#seen.set(key, recent);
      else this.#seen.delete(key);
      all += recent.length;
    }
    const mine = this.#seen.get(who) ?? [];
    if (mine.length >= this.max) throw new Refusal(429, 'That was a lot of packs in a short time. Please wait a few minutes.');
    if (all >= this.total) throw new Refusal(429, 'Yeti Packs is very busy right now. Please try again in a few minutes.');
    this.#seen.set(who, [...mine, this.now()]);
  }

  /** The same count, for limits that change what a visitor gets instead of turning them away. */
  allows(who: string): boolean {
    try {
      this.take(who);
      return true;
    } catch {
      return false;
    }
  }
}

const MINUTE = 60_000;
export const limits = {
  build: new Limiter(12, 10 * MINUTE, 300),
  /** Packs the AI builds in a day. It keeps a busy day from emptying the Orbio balance. */
  ai: new Limiter(30, 24 * 60 * MINUTE, 150),
  send: new Limiter(5, 10 * MINUTE, 60),
  open: new Limiter(20, 10 * MINUTE, 300),
};
