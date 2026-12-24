import { cleanWords, type PackWords } from './words.js';

/**
 * A gift link: https://site/open#k=<secret>&w=<words>
 * Both parts sit after the #, so browsers never send them to any server.
 * Whoever holds the link can open the pack.
 */
const toUrl = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromUrl = (text: string): Uint8Array => {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('bad encoding');
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

export function makeGiftUrl(origin: string, secret: Uint8Array, words: PackWords): string {
  if (secret.length !== 32) throw new Error('A gift key is 32 bytes.');
  const packed = toUrl(new TextEncoder().encode(JSON.stringify(words)));
  return `${origin.replace(/\/$/, '')}/open#k=${toUrl(secret)}&w=${packed}`;
}

export interface GiftLink {
  secret: Uint8Array;
  words: PackWords | null;
}

/** Returns null when the link is cut short or damaged. */
export function readGiftUrl(hash: string): GiftLink | null {
  const parts = new URLSearchParams(hash.replace(/^#/, ''));
  try {
    const secret = fromUrl(parts.get('k') ?? '');
    if (secret.length !== 32) return null;
    let words: PackWords | null = null;
    try {
      const packed = parts.get('w');
      if (packed) words = cleanWords(JSON.parse(new TextDecoder().decode(fromUrl(packed))) as object);
    } catch {
      words = null; // the gift still opens without its wording
    }
    return { secret, words };
  } catch {
    return null;
  }
}
