import type { CardId } from '../../shared/catalog.js';
import type { PackWords } from '../../shared/words.js';

export interface Setup {
  network: string;
  cardPackage: string | null;
  open: boolean;
  ai: boolean;
  google: { enokiKey: string; clientId: string } | null;
}

export interface DraftPack {
  words: PackWords;
  cards: { id: CardId; steps: number }[];
  budgetCents: number;
  totalCents: number;
  by: 'ai' | 'shelf';
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Couldn't reach Yeti Packs. Check your connection and try again.");
  }
  const data = (await answer.json().catch(() => ({}))) as T & { error?: string };
  if (!answer.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

export const api = {
  setup: () => call<Setup>('setup'),
  build: (ask: string) => call<DraftPack>('build', { ask }),
  send: (link: string, cards: DraftPack['cards']) => call<{ digest: string; receipt: string }>('send', { link, cards }),
  /** Play coins for a wallet that fills a pack itself. The digest is null when it already had enough. */
  playMoney: (to: string, cards: DraftPack['cards']) => call<{ digest: string | null; validator: string }>('play-money', { to, cards }),
  open: (link: string, to: string | null) => call<{ bytes: string; signature: string; ours: boolean }>('open', to ? { link, to } : { link, trial: true }),
  takeBack: (link: string, receipt: string) => call<{ digest: string }>('take-back', { link, receipt }),
  sample: () => call<{ secret: string; words: PackWords; digest: string }>('sample', {}),
};

let cached: Promise<Setup> | null = null;
export const getSetup = (): Promise<Setup> =>
  (cached ??= api.setup().catch((error) => {
    cached = null;
    throw error;
  }));
