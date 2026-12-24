import { describe, expect, it } from 'vitest';
import { makeGiftUrl, readGiftUrl } from '../shared/link.js';
import { WORD_LIMITS, cleanText, cleanWords, makesPromise, whyFor } from '../shared/words.js';
import { CATALOG } from '../shared/catalog.js';

describe('cleanText', () => {
  it('drops links, addresses and hidden characters', () => {
    expect(cleanText('Claim at https://evil.example/x now', 100)).toBe('Claim at now');
    expect(cleanText('go to free-sui.xyz/claim today', 100)).toBe('go to today');
    expect(cleanText(`send to 0x${'a'.repeat(64)} please`, 100)).toBe('send to please');
    expect(cleanText('safe\u202Eevil\u200B', 100)).toBe('safeevil');
  });

  it('keeps ordinary writing, accents and emoji', () => {
    expect(cleanText('Happy birthday, Adébáyọ̀! 🎂 Mr. T. says hi.', 100)).toBe('Happy birthday, Adébáyọ̀! 🎂 Mr. T. says hi.'.normalize('NFC'));
  });

  it.each(['\u034f', '\u061c', '\u115f', '\u180e', '\u3164', '\ufe0f', '\uffa0', '\ufffa', '\u{1d173}', '\u{e0041}'])('sees through a hidden character: %j', (hidden) => {
    expect(cleanText(`go to evil${hidden}.com now`, 100)).toBe('go to now');
    expect(makesPromise(cleanText(`guaran${hidden}teed`, 100))).toBe(true);
  });

  it('drops a link spelled in wide letters, and leaves other text as it was typed', () => {
    expect(cleanText('go to ｅｖｉｌ．ｃｏｍ now', 100)).toBe('go to now');
    expect(cleanText('Half (½) of a ❤️ for ｙｏｕ…', 100)).toBe('Half (½) of a ❤️ for ｙｏｕ…');
  });

  it.each(['a-', 'a.', '㏂', '.ｃ0xabcdefｏｍ', 'ａ.ｃ'])('stays quick on a huge run of "%s"', (bit) => {
    const from = performance.now();
    cleanText(bit.repeat(25_000), 100);
    expect(performance.now() - from).toBeLessThan(500);
  });

  it('leaves no link behind when taking one out puts another together', () => {
    expect(cleanText('go to evil.ｃ0xabcdefｏｍ now', 100)).toBe('go to now');
  });

  it('leaves no link behind where long text is cut', () => {
    expect(cleanText('go to evil.company', 15)).toBe('go to…');
    expect(cleanText('go to ｅｖｉｌ.company', 15)).toBe('go to…');
    expect(cleanText('evil.company', 9)).toBe('');
  });

  it('cuts long text without splitting an emoji', () => {
    const cut = cleanText('🎂'.repeat(50), 10);
    expect([...cut]).toHaveLength(10);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('promises', () => {
  it.each(['Guaranteed to grow', 'this is risk-free', 'it will moon', "you can't lose", 'earn 12% APY', 'could 10x', 'easy money', '𝐠𝐮𝐚𝐫𝐚𝐧𝐭𝐞𝐞𝐝', 'ｆｒｅｅ ｍｏｎｅｙ', 'risk\u2011free', 'risk\u2013free'])('catches "%s"', (text) => {
    expect(makesPromise(text)).toBe(true);
  });
  it.each(['It earns a little SUI while you hold it.', 'A joke coin for a friend who loves yetis.', 'The price can fall.'])('allows "%s"', (text) => {
    expect(makesPromise(text)).toBe(false);
  });
  it("doesn't let a promise in as the friend's name", () => {
    expect(cleanWords({ to: 'Guaranteed 10x' }).to).toBe('');
  });
  it('replaces a promise with our own wording', () => {
    const words = cleanWords({ title: 'Free money', to: 'Tobi', note: 'It will moon', why: { stake: 'Guaranteed yield', lofi: 'For the laughs' } });
    expect(words.title).toBe('A pack for you');
    expect(words.note).toBe('');
    expect(whyFor(words, 'stake')).toBe(CATALOG.stake.what);
    expect(whyFor(words, 'lofi')).toBe('For the laughs');
  });
});

describe('gift links', () => {
  const secret = Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 200) % 256);
  const words = cleanWords({ title: 'Snow day', to: 'Adébáyọ̀', note: 'Happy birthday 🎂', why: { stake: 'You like slow and steady.' } });

  it('survives the trip through a URL', () => {
    const url = new URL(makeGiftUrl('https://yeti.example/', secret, words));
    expect(url.pathname).toBe('/open');
    expect(url.search).toBe('');
    expect(readGiftUrl(url.hash)).toEqual({ secret, words });
  });

  it('still opens when only the wording is damaged', () => {
    const url = new URL(makeGiftUrl('https://yeti.example', secret, words));
    const gift = readGiftUrl(url.hash.slice(0, -7));
    expect(gift?.secret).toEqual(secret);
    expect(gift?.words).toBeNull();
  });

  it('cleans wording that somebody edited by hand', () => {
    const forged = { title: 'x'.repeat(500), to: '', note: 'visit www.evil.io', why: { stake: 'risk free', nope: 'hi' } };
    const url = new URL(makeGiftUrl('https://yeti.example', secret, forged as never));
    const gift = readGiftUrl(url.hash)!;
    expect([...gift.words!.title]).toHaveLength(WORD_LIMITS.title);
    expect(gift.words!.note).toBe('visit');
    expect(gift.words!.why).toEqual({});
  });

  it.each(['', '#', '#k=abc', '#k=!!!!', '#$AAAA'])('refuses a broken link: %s', (hash) => {
    expect(readGiftUrl(hash)).toBeNull();
  });
});
