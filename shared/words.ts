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

function dropLinks(text: string): string {
  // Taking one link out can put another together, so look again. Text that keeps doing that goes entirely.
  for (let look = 0; look < 5; look++) {
    // Wide or styled letters can spell a link too. Only then is the plain spelling used.
    const plain = text.normalize('NFKC');
    const left = (plain.search(LINKISH) >= 0 ? plain : text).replace(LINKISH, '');
    if (left === text) return text.replace(/\s{2,}/g, ' ').trim();
    text = left;
  }
  return '';
}

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  let text = dropLinks(value.slice(0, MAX_RAW).replace(/[\ud800-\udbff]$/, '').normalize('NFC').replace(/\s+/g, ' ').replace(INVISIBLE, ''));
  let end = '';
  while ([...text].length > max - end.length) {
    // Cutting can leave a link behind ("evil.company" becomes "evil.com"), so look again.
    text = dropLinks([...text].slice(0, max - 1).join(''));
    end = '…';
  }
  return text && text + end;
}

const PROMISES =
  /\b(?:guarantee[ds]?|risk[-\u2010-\u2015 ]?free|no risk|zero risk|can(?:'|’)?t lose|cannot lose|never lose|sure thing|(?:will|going to|gonna) (?:moon|pump|rise|grow|go up|double|triple|10x|100x)|get rich|easy money|free money|passive income|\d+ ?x\b|\d+(?:\.\d+)? ?% (?:apy|apr|returns?|profit|gains?))/i;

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
