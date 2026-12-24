/**
 * The approved card list. The AI may only choose from these ids; everything
 * that touches value (type, price, limits, risk wording) is fixed here.
 */
export const CARD_IDS = ['stake', 'dollar', 'lofi'] as const;
export type CardId = (typeof CARD_IDS)[number];

export type RiskLevel = 'low' | 'medium' | 'high';

export interface CardSpec {
  id: CardId;
  name: string;
  /** Short symbol shown next to the amount. */
  unit: string;
  decimals: number;
  /** Smallest amount we deal in, in base units. */
  step: bigint;
  /** What one step is worth in play cents. */
  centsPerStep: number;
  minSteps: number;
  maxSteps: number;
  risk: RiskLevel;
  /** What the card is, for someone who has never used crypto. */
  what: string;
  /** What can go wrong. Always shown, never written by the AI. */
  riskNote: string;
}

export const CATALOG: Record<CardId, CardSpec> = {
  stake: {
    id: 'stake',
    name: 'Staked SUI',
    unit: 'SUI',
    decimals: 9,
    step: 100_000_000n, // 0.1 SUI
    centsPerStep: 20, // play price: 1 SUI = $2
    minSteps: 10, // the network refuses stakes under 1 SUI
    maxSteps: 20, // keeps one pack from emptying the play wallet
    risk: 'medium',
    what: 'SUI that is helping run the network and earns a little more SUI while you hold it.',
    riskNote: 'You keep earning SUI, but the price of SUI itself can fall.',
  },
  dollar: {
    id: 'dollar',
    name: 'Play Dollar',
    unit: 'pUSD',
    decimals: 6,
    step: 10_000n, // 1 cent
    centsPerStep: 1,
    minSteps: 50,
    maxSteps: 1_000,
    risk: 'low',
    what: 'A stand-in for a digital dollar. It is meant to stay worth one dollar.',
    riskNote: 'The calmest card here. Real digital dollars have still slipped below $1 before.',
  },
  lofi: {
    id: 'lofi',
    name: 'Play LOFI',
    unit: 'pLOFI',
    decimals: 9,
    step: 1_000_000_000n, // 1 pLOFI
    centsPerStep: 2, // play price: 50 pLOFI = $1
    minSteps: 5,
    maxSteps: 500,
    risk: 'high',
    what: "A stand-in for Lofi's memecoin. It is fun to hold and it does nothing else.",
    riskNote: 'A memecoin can lose nearly all its value in a day. Treat it like a sticker.',
  },
};

/** Play money limits for one pack, in cents. */
export const LIMITS = {
  minCents: 300,
  defaultCents: 500,
  maxCents: 1_000,
} as const;

export const isCardId = (value: unknown): value is CardId =>
  typeof value === 'string' && (CARD_IDS as readonly string[]).includes(value);

/** 1_500_000_000n with 9 decimals becomes "1.5". */
export function formatAmount(amount: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = amount / base;
  const rest = (amount % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return rest ? `${whole}.${rest}` : whole.toString();
}

export const formatCents = (cents: number): string =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
