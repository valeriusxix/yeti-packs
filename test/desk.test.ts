import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { describe, expect, it } from 'vitest';
import { PackDesk } from '../server/packs.js';
import { readSettings } from '../server/treasury.js';
import { Refusal } from '../server/http.js';

/** Any use of the network in these tests is a mistake. */
const offline = new Proxy({}, {
  get(_, name) {
    throw new Error(`reached for the network: ${String(name)}`);
  },
}) as never;

const treasuryKey = Ed25519Keypair.generate().getSecretKey();
const pkg = { packageId: `0x${'9'.repeat(64)}` };
const desk = new PackDesk(offline, { treasuryKey, pkg });
const link = Ed25519Keypair.generate().toSuiAddress();
const other = Ed25519Keypair.generate().toSuiAddress();

describe('PackDesk refuses before touching the network', () => {
  it.each([
    [{ link: 'nope', cards: [{ id: 'dollar', steps: 100 }] }],
    [{ link: `0x${'0'.repeat(64)}`, cards: [{ id: 'dollar', steps: 100 }] }],
    [{ link: desk.treasury.address, cards: [{ id: 'dollar', steps: 100 }] }],
    [{ link, cards: 'all of them' }],
    [{ link, cards: [] }],
    [{ link, cards: [null] }],
    [{ link, cards: [{ id: 'dollar', steps: 1e9 }] }],
    [{ link, cards: [{ id: 'dollar', steps: 100, amount: 999 }, { id: 'dollar', steps: 100 }] }],
  ])('a bad pack: %j', async (body) => {
    await expect(desk.send(body)).rejects.not.toThrow('reached for the network');
  });

  it('a friend with no real address', async () => {
    await expect(desk.open({ link, to: '0x1' })).rejects.toThrow('wallet address');
    await expect(desk.open({ link, to: link })).rejects.toThrow('Choose a wallet');
    await expect(desk.open({ link, trial: 'yes' })).rejects.toThrow('wallet address');
  });

  it.each([undefined, '', 'x', 42, desk.treasury.receipt(other), desk.treasury.receipt(link).slice(0, -1)])('a wrong receipt: %j', async (receipt) => {
    await expect(desk.takeBack({ link, receipt })).rejects.toThrow('Only the person who made this pack');
  });
});

describe('receipts', () => {
  it('are different for each pack and each play wallet', () => {
    const rival = new PackDesk(offline, { treasuryKey: Ed25519Keypair.generate().getSecretKey(), pkg });
    expect(desk.treasury.receipt(link)).toBe(desk.treasury.receipt(link));
    expect(new Set([desk.treasury.receipt(link), desk.treasury.receipt(other), rival.treasury.receipt(link)]).size).toBe(3);
    expect(desk.treasury.checkReceipt(link, desk.treasury.receipt(link))).toBe(true);
  });
  it('let the right person past the first check', async () => {
    await expect(desk.takeBack({ link, receipt: desk.treasury.receipt(link) })).rejects.toThrow('reached for the network');
  });
});

it('says the app is off when its settings are missing', () => {
  expect(() => readSettings({})).toThrow(Refusal);
  expect(() => readSettings({ TREASURY_KEY: 'x' })).toThrow("isn't switched on");
});
