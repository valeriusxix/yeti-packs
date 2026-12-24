import { CATALOG, LIMITS, isCardId, type CardId } from './catalog.js';

export interface Pick {
  id: CardId;
  /** Relative size, 1 to 100. The only thing the AI says about money. */
  weight: number;
}

export interface Line {
  id: CardId;
  steps: number;
  amount: bigint;
  cents: number;
}

export interface Allocation {
  lines: Line[];
  budgetCents: number;
  totalCents: number;
  unspentCents: number;
}

export class PackError extends Error {}

export function clampBudget(cents: number | null | undefined): number {
  if (cents == null || !Number.isFinite(cents) || cents <= 0) return LIMITS.defaultCents;
  return Math.min(LIMITS.maxCents, Math.max(LIMITS.minCents, Math.floor(cents)));
}

export function checkPicks(picks: readonly { id: unknown; weight: unknown }[]): Pick[] {
  if (picks.length === 0) throw new PackError('A pack needs at least one card.');
  const seen = new Set<CardId>();
  return picks.map(({ id, weight }) => {
    if (!isCardId(id)) throw new PackError('That card is not on the approved list.');
    if (seen.has(id)) throw new PackError('Each card can only appear once.');
    seen.add(id);
    if (typeof weight !== 'number' || !Number.isInteger(weight) || weight < 1 || weight > 100) {
      throw new PackError('Card sizes must be whole numbers from 1 to 100.');
    }
    return { id, weight };
  });
}

const line = (id: CardId, steps: number): Line => ({
  id,
  steps,
  amount: CATALOG[id].step * BigInt(steps),
  cents: CATALOG[id].centsPerStep * steps,
});

const minCents = (id: CardId) => CATALOG[id].minSteps * CATALOG[id].centsPerStep;

/**
 * Turns relative sizes into exact amounts. The total can never pass the
 * budget: every card first gets its minimum, then the rest is shared out by
 * weight and always rounded down.
 */
export function allocate(rawPicks: readonly { id: unknown; weight: unknown }[], rawBudget?: number | null): Allocation {
  const picks = checkPicks(rawPicks);
  const budgetCents = clampBudget(rawBudget);

  const floor = picks.reduce((sum, { id }) => sum + minCents(id), 0);
  if (floor > budgetCents) throw new PackError('That budget is too small for these cards.');

  const steps = new Map<CardId, number>(picks.map(({ id }) => [id, CATALOG[id].minSteps]));
  let left = budgetCents - floor;

  // Share what is left by weight. Cards that hit their limit drop out and the
  // others share the remainder, so this ends within one pass per card.
  let open = [...picks];
  while (open.length > 0 && left > 0) {
    const weights = open.reduce((sum, { weight }) => sum + weight, 0);
    const pot = left;
    const stillOpen: Pick[] = [];
    let spent = 0;
    for (const pick of open) {
      const { centsPerStep, maxSteps } = CATALOG[pick.id];
      const have = steps.get(pick.id)!;
      const want = Math.floor((pot * pick.weight) / weights / centsPerStep);
      const add = Math.min(want, maxSteps - have);
      steps.set(pick.id, have + add);
      spent += add * centsPerStep;
      if (have + add < maxSteps) stillOpen.push(pick);
    }
    left -= spent;
    if (spent === 0 || stillOpen.length === open.length) break;
    open = stillOpen;
  }

  const lines = picks.map(({ id }) => line(id, steps.get(id)!));
  const totalCents = lines.reduce((sum, { cents }) => sum + cents, 0);
  if (totalCents > budgetCents) throw new PackError('The pack went over its budget.'); // cannot happen, checked anyway
  return { lines, budgetCents, totalCents, unspentCents: budgetCents - totalCents };
}

/**
 * The last check before money moves. Whatever the browser sends, only whole
 * steps of approved cards inside every limit get through.
 */
export function checkLines(raw: readonly { id: unknown; steps: unknown }[]): Line[] {
  if (raw.length === 0 || raw.length > Object.keys(CATALOG).length) throw new PackError('That pack has the wrong number of cards.');
  const seen = new Set<CardId>();
  const lines = raw.map(({ id, steps }) => {
    if (!isCardId(id)) throw new PackError('That card is not on the approved list.');
    if (seen.has(id)) throw new PackError('Each card can only appear once.');
    seen.add(id);
    const spec = CATALOG[id];
    if (typeof steps !== 'number' || !Number.isInteger(steps) || steps < spec.minSteps || steps > spec.maxSteps) {
      throw new PackError(`The amount for ${spec.name} is outside its limits.`);
    }
    return line(id, steps);
  });
  if (lines.reduce((sum, { cents }) => sum + cents, 0) > LIMITS.maxCents) throw new PackError('That pack is over the limit.');
  return lines;
}
