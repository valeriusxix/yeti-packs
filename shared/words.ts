import { CARD_IDS, CATALOG, isCardId, type CardId } from './catalog.js';

/** The gift wording. It never carries amounts: those are read from the chain. */
export interface PackWords {
  title: string;
  to: string;
  note: string;
  why: Partial<Record<CardId, string>>;
}

export const WORD_LIMITS = { title: 48, to: 32, note: 240, why: 160 } as const;

/** The most we ever look at. Matching links gets slow on very long text, and a link can carry any amount of it. */
const MAX_RAW = 2_000;

/** Everything that doesn't show on screen, except the mark that gives an emoji its colour. */
const INVISIBLE = /(?!(?<=\p{Extended_Pictographic})\ufe0f)[\u0000-\u001f\u007f-\u009f\u2028-\u202e\ufff9-\ufffb\p{Default_Ignorable_Code_Point}]/gu;
const LINKISH = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|xyz|app|fun|gg|me|co|finance|link|site|top|info|sui)\b(?:\/\S*)?|\b0x[0-9a-f]{6,}\b/gi;

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const seen = value.slice(0, MAX_RAW).replace(/[\ud800-\udbff]$/, '').normalize('NFC').replace(/\s+/g, ' ').replace(INVISIBLE, '');
  // Wide or styled letters can spell a link too. Only then is the plain spelling used.
  const plain = seen.normalize('NFKC');
  const text = (plain.search(LINKISH) >= 0 ? plain : seen).replace(LINKISH, '').replace(/\s{2,}/g, ' ').trim();
  const letters = [...text];
  return letters.length <= max ? text : `${letters.slice(0, max - 1).join('').trimEnd()}…`;
}

const PROMISES =
  /\b(?:guarantee[ds]?|risk[-\u2010 ]?free|no risk|zero risk|can(?:'|’)?t lose|cannot lose|never lose|sure thing|(?:will|going to|gonna) (?:moon|pump|rise|grow|go up|double|triple|10x|100x)|get rich|easy money|free money|passive income|\d+ ?x\b|\d+(?:\.\d+)? ?% (?:apy|apr|returns?|profit|gains?))/i;

/** A sentence that promises a result is thrown away and our own wording is used. */
export const makesPromise = (text: string): boolean => PROMISES.test(text.normalize('NFKC'));

export function cleanWords(raw: { title?: unknown; to?: unknown; note?: unknown; why?: unknown }): PackWords {
  const why: PackWords['why'] = {};
  if (raw.why && typeof raw.why === 'object') {
    for (const id of CARD_IDS) {
      const text = cleanText((raw.why as Record<string, unknown>)[id], WORD_LIMITS.why);
      if (text && !makesPromise(text)) why[id] = text;
    }
  }
  const safe = (value: unknown, max: number) => {
    const text = cleanText(value, max);
    return makesPromise(text) ? '' : text;
  };
  return {
    title: safe(raw.title, WORD_LIMITS.title) || 'A pack for you',
    to: safe(raw.to, WORD_LIMITS.to),
    note: safe(raw.note, WORD_LIMITS.note),
    why,
  };
}

export const whyFor = (words: PackWords | null, id: string): string =>
  isCardId(id) ? (words?.why[id] ?? CATALOG[id].what) : '';
