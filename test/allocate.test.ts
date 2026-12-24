import { describe, expect, it } from 'vitest';
import { PackError, allocate, checkLines, clampBudget } from '../shared/allocate.js';
import { CARD_IDS, CATALOG, LIMITS, formatAmount, formatCents } from '../shared/catalog.js';

/** Small seeded generator, so a failure can be repeated. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

describe('allocate', () => {
  it('never goes over budget or outside a card limit, whatever the sizes', () => {
    const rand = seeded(7);
    for (let i = 0; i < 20_000; i++) {
      const ids = CARD_IDS.filter(() => rand() < 0.6);
      if (ids.length === 0) continue;
      const picks = ids.map((id) => ({ id, weight: 1 + Math.floor(rand() * 100) }));
      const budget = LIMITS.minCents + Math.floor(rand() * (LIMITS.maxCents - LIMITS.minCents + 1));
      const pack = allocate(picks, budget);
      expect(pack.totalCents).toBeLessThanOrEqual(budget);
      expect(pack.totalCents + pack.unspentCents).toBe(budget);
      for (const { id, steps, amount, cents } of pack.lines) {
        expect(steps).toBeGreaterThanOrEqual(CATALOG[id].minSteps);
        expect(steps).toBeLessThanOrEqual(CATALOG[id].maxSteps);
        expect(amount).toBe(CATALOG[id].step * BigInt(steps));
        expect(cents).toBe(CATALOG[id].centsPerStep * steps);
      }
      // what the builder makes always passes the last check
      expect(checkLines(pack.lines)).toHaveLength(ids.length);
    }
  });

  it('gives bigger sizes to bigger weights', () => {
    const pack = allocate([{ id: 'dollar', weight: 80 }, { id: 'lofi', weight: 20 }], 1000);
    const [dollar, lofi] = pack.lines;
    expect(dollar!.cents).toBeGreaterThan(lofi!.cents * 3);
  });

  it('says what is left when one card hits its limit', () => {
    const pack = allocate([{ id: 'stake', weight: 50 }], 1000);
    expect(pack.lines[0]!.amount).toBe(2_000_000_000n);
    expect(pack.unspentCents).toBe(600);
  });

  it.each([
    [[]],
    [[{ id: 'bitcoin', weight: 10 }]],
    [[{ id: 'stake', weight: 10 }, { id: 'stake', weight: 10 }]],
    [[{ id: 'stake', weight: 0 }]],
    [[{ id: 'stake', weight: 101 }]],
    [[{ id: 'stake', weight: 1.5 }]],
    [[{ id: 'stake', weight: Number.NaN }]],
    [[{ id: '__proto__', weight: 5 }]],
  ])('refuses a bad pick: %j', (picks) => {
    expect(() => allocate(picks, 500)).toThrow(PackError);
  });

  it('keeps budgets inside the limits', () => {
    expect(clampBudget(null)).toBe(LIMITS.defaultCents);
    expect(clampBudget(-5)).toBe(LIMITS.defaultCents);
    expect(clampBudget(Number.POSITIVE_INFINITY)).toBe(LIMITS.defaultCents);
    expect(clampBudget(1)).toBe(LIMITS.minCents);
    expect(clampBudget(1_000_000)).toBe(LIMITS.maxCents);
  });
});

describe('checkLines', () => {
  it.each([
    [[]],
    [[{ id: 'stake', steps: 9 }]],
    [[{ id: 'stake', steps: 21 }]],
    [[{ id: 'stake', steps: 10.5 }]],
    [[{ id: 'stake', steps: '10' }]],
    [[{ id: 'dollar', steps: 900 }, { id: 'lofi', steps: 100 }]],
    [[{ id: 'stake', steps: 10 }, { id: 'stake', steps: 10 }]],
    [[{ id: 'usdc', steps: 10 }]],
  ])('refuses %j', (lines) => {
    expect(() => checkLines(lines)).toThrow(PackError);
  });
});

describe('formatting', () => {
  it('shows amounts the way people write them', () => {
    expect(formatAmount(1_500_000_000n, 9)).toBe('1.5');
    expect(formatAmount(2_000_000_000n, 9)).toBe('2');
    expect(formatAmount(10_000n, 6)).toBe('0.01');
    expect(formatCents(500)).toBe('$5');
    expect(formatCents(1250)).toBe('$12.50');
  });
});
