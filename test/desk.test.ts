import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { describe, expect, it, vi } from 'vitest';
import { PackDesk } from '../server/packs.js';
import { readSettings, readWallet } from '../server/treasury.js';
import { Refusal } from '../server/http.js';

const sealed = vi.hoisted(() => ({ readPack: vi.fn() }));
vi.mock('../chain/read.js', async (original) => {
  const real = await original<typeof import('../chain/read.js')>();
  return { ...real, readPack: (...args: Parameters<typeof real.readPack>) => sealed.readPack(...args) ?? real.readPack(...args) };
});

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

describe("the play wallet's reserve", () => {
  const SUI = 1_000_000_000n;
  /** A play wallet with 4.5 SUI, 1 of it kept back, that takes a moment to answer and to send. */
  const wallet = () => {
    let left = (SUI * 9n) / 2n;
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
    const client = { getBalance: async () => (await pause(), { balance: { addressBalance: String(left) } }) } as never;
    const rich = new PackDesk(client, { treasuryKey, pkg });
    vi.spyOn(rich.treasury, 'validator').mockResolvedValue(other);
    const run = vi.spyOn(rich.treasury, 'run').mockImplementation(async () => {
      await pause();
      left -= 2n * SUI;
      return 'digest';
    });
    const send = () => rich.send({ link: Ed25519Keypair.generate().toSuiAddress(), cards: [{ id: 'stake', steps: 20 }] });
    return { send, run, left: () => left };
  };

  it('holds when many people send at the same moment', async () => {
    const { send, left } = wallet();
    const crowd = await Promise.allSettled([send(), send(), send()]);
    expect(left()).toBeGreaterThanOrEqual(SUI);
    expect(crowd.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'rejected']);
    expect((crowd[1] as PromiseRejectedResult).reason).toBeInstanceOf(Refusal);
  });

  it('frees the money again when a send fails', async () => {
    const { send, run } = wallet();
    run.mockRejectedValueOnce(new Error('network trouble'));
    await expect(send()).rejects.toThrow('network trouble');
    await expect(send()).resolves.toMatchObject({ digest: 'digest' });
  });
});

describe("the play wallet's key", () => {
  // Published test words from the Sui SDK. They hold nothing.
  const phrase = 'film crazy soon outside stand loop subway crumble thrive popular green nuclear struggle pistol arm wife phrase warfare march wheat nephew ask sunny firm';
  const address = '0xa2d14fad60c56049ecf75246a481934691214ce413e6a8ae2fe6834c173a6133';

  it('can be a recovery phrase, however it was pasted', () => {
    expect(readWallet(phrase).toSuiAddress()).toBe(address);
    expect(readWallet(`  ${phrase.replaceAll(' ', '\n').replace('film', 'Film')} `).toSuiAddress()).toBe(address);
  });

  it('can be a private key', () => {
    expect(readWallet(` ${readWallet(phrase).getSecretKey()}\n`).toSuiAddress()).toBe(address);
  });

  it('never shows up in an error', () => {
    const key = readWallet(phrase).getSecretKey();
    for (const wrong of [`${key.slice(0, -1)}${key.endsWith('q') ? 'p' : 'q'}`, phrase.replace('film', 'firm'), 'film crazy']) {
      expect(() => readWallet(wrong)).toThrow("The play wallet's key is not a Sui private key or recovery phrase.");
    }
  });
});

describe("packs from a visitor's own wallet", () => {
  const wallet = Ed25519Keypair.generate().toSuiAddress();
  const cards = [{ id: 'stake', steps: 10 }, { id: 'dollar', steps: 100 }, { id: 'lofi', steps: 50 }];
  /** A wallet that holds these play coins already. */
  const ready = (held: { usd?: bigint; lofi?: bigint } = {}) => {
    const getBalance = vi.fn(async ({ owner, coinType }: { owner: string; coinType: string }) => {
      const balance = owner === wallet ? (coinType.endsWith('PLAY_USD') ? held.usd : held.lofi) ?? 0n : 5_000_000_000n;
      return { balance: { balance: String(balance), addressBalance: String(balance), coinBalance: '0' } };
    });
    const lively = new PackDesk({ getBalance } as never, { treasuryKey, pkg });
    vi.spyOn(lively.treasury, 'validator').mockResolvedValue(other);
    const run = vi.spyOn(lively.treasury, 'run').mockResolvedValue('digest');
    return { lively, run };
  };
  const handed = (run: { mock: { calls: unknown[][] } }) =>
    (run.mock.calls[0]![0] as { getData(): { inputs: { FundsWithdrawal?: { reservation: { MaxAmountU64?: string } } }[] } })
      .getData()
      .inputs.flatMap(({ FundsWithdrawal: input }) => (input ? [input.reservation.MaxAmountU64] : []));

  it('get only the play coins the wallet is short of', async () => {
    const { lively, run } = ready({ usd: 400_000n });
    await expect(lively.playMoney({ to: wallet, cards })).resolves.toEqual({ digest: 'digest', validator: other });
    expect(handed(run)).toEqual(['600000', '50000000000']);
  });

  it('get nothing when the wallet has enough', async () => {
    const { lively, run } = ready({ usd: 1_000_000n, lofi: 60_000_000_000n });
    await expect(lively.playMoney({ to: wallet, cards })).resolves.toEqual({ digest: null, validator: other });
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    [{ to: 'me', cards }],
    [{ to: desk.treasury.address, cards }],
    [{ to: wallet, cards: [] }],
    [{ to: wallet, cards: [{ id: 'lofi', steps: 1e9 }] }],
  ])('are refused before touching the network: %j', async (body) => {
    await expect(desk.playMoney(body)).rejects.not.toThrow('reached for the network');
  });

  const card = (n: number, id: string | null = 'dollar') => ({ objectId: `0x${String(n).repeat(64)}`, version: '1', digest: '11111111111111111111111111111111', type: 't', card: id, amount: 1n, activeFrom: null });

  it("can be opened here, but never taken back by the app", async () => {
    const cosign = vi.spyOn(desk.treasury, 'cosign').mockResolvedValue({ bytes: 'b', signature: 's' });
    sealed.readPack.mockResolvedValue({ state: 'sealed', owner: wallet, items: [card(1)] });
    await expect(desk.open({ link, to: other })).resolves.toEqual({ bytes: 'b', signature: 's', ours: false });
    await expect(desk.takeBack({ link, receipt: desk.treasury.receipt(link) })).rejects.toThrow('only that wallet');
    sealed.readPack.mockResolvedValue({ state: 'sealed', owner: desk.treasury.address, items: [card(1)] });
    await expect(desk.open({ link, to: other })).resolves.toMatchObject({ ours: true });
    cosign.mockRestore();
    sealed.readPack.mockReset();
  });

  it.each([
    ['nothing in them', []],
    ['something that is not a card', [card(1), card(2, null)]],
    ['more cards than the app ever puts in', [card(1), card(2), card(3), card(4)]],
  ])('are not paid for with %s', async (_, items) => {
    sealed.readPack.mockResolvedValue({ state: 'sealed', owner: wallet, items });
    await expect(desk.open({ link, trial: true })).rejects.toThrow("wasn't made here");
    sealed.readPack.mockReset();
  });
});
