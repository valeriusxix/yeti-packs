import type { CardId } from '../../shared/catalog.js';
import type { PackWords } from '../../shared/words.js';

/** Packs this browser has sent. Nothing about them is stored on our side. */
export interface SentPack {
  link: string;
  url: string;
  words: PackWords;
  cards: { id: CardId; steps: number }[];
  /** Lets this browser take back a pack the app paid for. */
  receipt: string;
  /** The wallet that filled the pack, when it wasn't the app's. Only that wallet can take it back. */
  from?: string;
  /** Written down before the wallet signs, so a closed tab never loses a link. */
  unsure?: boolean;
  sentAt: number;
  takenBack?: boolean;
}

const KEY = 'yeti-packs/sent';

export function sentPacks(): SentPack[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as SentPack[]) : [];
  } catch {
    return [];
  }
}

const save = (packs: SentPack[]): boolean => {
  try {
    localStorage.setItem(KEY, JSON.stringify(packs));
    return true;
  } catch {
    return false; // private windows can refuse storage
  }
};

export const keepPack = (pack: SentPack): boolean => save([pack, ...sentPacks().filter(({ link }) => link !== pack.link)]);

export const dropPack = (link: string): boolean => save(sentPacks().filter((pack) => pack.link !== link));

export const markTakenBack = (link: string): boolean => save(sentPacks().map((pack) => (pack.link === link ? { ...pack, takenBack: true } : pack)));
