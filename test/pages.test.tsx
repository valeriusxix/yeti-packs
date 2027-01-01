// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGiftUrl, readGiftUrl } from '../shared/link.js';
import { cleanWords } from '../shared/words.js';

const api = vi.hoisted(() => ({ setup: vi.fn(), build: vi.fn(), send: vi.fn(), open: vi.fn(), takeBack: vi.fn(), sample: vi.fn() }));
const gift = vi.hoisted(() => ({ lookInside: vi.fn(), claim: vi.fn(), testSui: vi.fn(), sendFrom: vi.fn(), takeBackTo: vi.fn() }));
vi.mock('../src/lib/api.js', () => ({ api, getSetup: () => api.setup() }));
vi.mock('../src/lib/gift.js', async (original) => ({ ...(await original<typeof import('../src/lib/gift.js')>()), ...gift }));

const { Make } = await import('../src/pages/Make.js');
const { Mine } = await import('../src/pages/Mine.js');
const { Open } = await import('../src/pages/Open.js');
const { linkOf } = await import('../src/lib/gift.js');
const { WalletContext } = await import('../src/lib/wallet.js');
const { WalletMenu } = await import('../src/WalletMenu.js');

const MINE = `0x${'a1'.repeat(32)}`;
const wallet = { ready: true, address: MINE, elsewhere: false, choices: [], run: vi.fn(), disconnect: vi.fn(async () => {}) };
const slush = { name: 'Slush', google: false, website: false, connect: vi.fn() };

const words = cleanWords({ title: 'Birthday blizzard', to: 'Tobi', note: 'Happy birthday!', why: { stake: 'Slow and steady, like you.' } });
const cards = [{ id: 'stake', steps: 12 }, { id: 'lofi', steps: 50 }] as const;
const item = (card: string | null, amount: bigint, n: number) => ({ objectId: `0x${n}`, version: '1', digest: 'd', type: 't', card, amount, activeFrom: null });

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  api.setup.mockResolvedValue({ network: 'testnet', cardPackage: '0x9', open: true, ai: true, google: null });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('making a pack', () => {
  it('goes from a sentence to a link that opens, and remembers the pack', async () => {
    api.build.mockResolvedValue({ words, cards, budgetCents: 500, totalCents: 340, by: 'ai' });
    api.send.mockResolvedValue({ digest: 'abc', receipt: 'only-mine' });
    const user = userEvent.setup();
    render(<Make />);

    await user.type(screen.getByLabelText(/who is it for/i), 'Tobi turns 22');
    await user.click(screen.getByRole('button', { name: 'Build the pack' }));
    expect(await screen.findByText('1.2')).toBeTruthy();
    expect(screen.getByText('Slow and steady, like you.')).toBeTruthy();
    expect(screen.getByText(/can lose nearly all its value/)).toBeTruthy();

    const note = screen.getByLabelText('Your note to Tobi');
    await user.clear(note);
    await user.type(note, 'From me');
    await user.click(screen.getByRole('button', { name: /freeze it/i }));

    const url = new URL((await screen.findByLabelText<HTMLInputElement>('Gift link')).value);
    const opened = readGiftUrl(url.hash)!;
    expect(opened.words!.note).toBe('From me');
    // the server was told the address of the key, never the key
    expect(api.send).toHaveBeenCalledWith(linkOf(opened.secret), cards);
    expect(JSON.parse(localStorage.getItem('yeti-packs/sent')!)[0]).toMatchObject({ link: linkOf(opened.secret), receipt: 'only-mine' });
  });

  it('says when a pack is ready-made, and shows what went wrong', async () => {
    api.build.mockResolvedValueOnce({ words, cards, budgetCents: 500, totalCents: 340, by: 'shelf' }).mockRejectedValueOnce(new Error('Please wait a few minutes.'));
    const user = userEvent.setup();
    render(<Make />);
    await user.type(screen.getByLabelText(/who is it for/i), 'Tobi');
    await user.click(screen.getByRole('button', { name: 'Build the pack' }));
    expect(await screen.findByText(/ready-made packs/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Build it again' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Please wait a few minutes.');
  });
});

describe('a lost answer while sending', () => {
  const send = async () => {
    api.build.mockResolvedValue({ words, cards, budgetCents: 500, totalCents: 340, by: 'ai' });
    api.send.mockRejectedValue(new Error("Couldn't reach Yeti Packs."));
    const user = userEvent.setup();
    render(<Make />);
    await user.type(screen.getByLabelText(/who is it for/i), 'Tobi');
    await user.click(screen.getByRole('button', { name: 'Build the pack' }));
    await user.click(await screen.findByRole('button', { name: /freeze it/i }));
  };

  it('still gives the link when the pack is on the chain', async () => {
    gift.lookInside.mockResolvedValue({ state: 'sealed', owner: '0x1', items: [] });
    await send();
    expect(await screen.findByLabelText('Gift link')).toBeTruthy();
    expect(screen.getByText(/can't be taken back/)).toBeTruthy();
  });

  it('shows the problem when it is not', async () => {
    gift.lookInside.mockResolvedValue({ state: 'gone' });
    await send();
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't reach Yeti Packs.");
  });
});

describe('opening a pack', () => {
  const secret = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
  const visit = () => window.history.replaceState(null, '', new URL(makeGiftUrl('http://localhost', secret, words)).href.replace(/^https?:\/\/[^/]+/, ''));

  it('cracks in three hits, shows what the chain says and hands it over', async () => {
    visit();
    gift.lookInside.mockResolvedValue({ state: 'sealed', owner: '0x1', items: [item('stake', 1_000_000_000n, 1), item('dollar', 2_500_000n, 2)] });
    gift.claim.mockResolvedValue({ digest: 'digest', ours: true });
    const user = userEvent.setup();
    render(
      <WalletContext value={{ ...wallet, address: null, choices: [slush] }}>
        <Open />
      </WalletContext>,
    );

    const ice = await screen.findByRole('button', { name: /crack the ice/i });
    await user.click(ice);
    await user.click(ice);
    expect(screen.queryByText('Staked SUI')).toBeNull();
    await user.click(ice);
    expect(await screen.findByText('Staked SUI')).toBeTruthy();
    expect(screen.getByText('2.5')).toBeTruthy();
    expect(screen.getByText('Happy birthday!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use Slush' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /just try it/i }));
    expect(await screen.findByText('That was a real pack')).toBeTruthy();
    expect(screen.getByText(/for the next visitor/)).toBeTruthy();
    expect(gift.claim).toHaveBeenCalledWith(secret, null);
    expect(screen.getByRole('link', { name: 'See it on Sui' }).getAttribute('href')).toContain('/tx/digest');
  });

  it('keeps the cards on screen when handing over fails', async () => {
    visit();
    gift.lookInside.mockResolvedValue({ state: 'sealed', owner: '0x1', items: [item('dollar', 1_000_000n, 1)] });
    gift.claim.mockRejectedValue(new Error('This pack has already been opened or taken back.'));
    const user = userEvent.setup();
    render(<Open />);
    const ice = await screen.findByRole('button', { name: /crack the ice/i });
    for (let i = 0; i < 3; i++) await user.click(ice);
    await user.click(await screen.findByRole('button', { name: /just try it/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('already been opened');
    expect(screen.getByText('Play Dollar')).toBeTruthy();
  });

  it.each([
    ['an empty pack', { state: 'gone' }, 'This pack is empty'],
    ['a network problem', new Error('offline'), "The network didn't answer"],
  ])('explains %s', async (_, answer, title) => {
    visit();
    if (answer instanceof Error) gift.lookInside.mockRejectedValue(answer);
    else gift.lookInside.mockResolvedValue(answer);
    render(<Open />);
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
  });

  it('explains a damaged link without asking the network', () => {
    window.history.replaceState(null, '', '/open#k=abc');
    render(<Open />);
    expect(screen.getByRole('heading', { name: 'This link is cut short' })).toBeTruthy();
    expect(gift.lookInside).not.toHaveBeenCalled();
  });
});

describe('my packs', () => {
  it('takes a sealed pack back with its receipt', async () => {
    localStorage.setItem('yeti-packs/sent', JSON.stringify([{ link: '0xabc', url: 'u', words, cards, receipt: 'only-mine', sentAt: 0 }]));
    gift.lookInside.mockResolvedValue({ state: 'sealed', owner: '0x1', items: [] });
    api.takeBack.mockResolvedValue({ digest: 'x' });
    const user = userEvent.setup();
    render(<Mine />);
    await user.click(await screen.findByRole('button', { name: 'Take it back' }));
    await waitFor(() => expect(screen.getByText('Taken back')).toBeTruthy());
    expect(api.takeBack).toHaveBeenCalledWith('0xabc', 'only-mine');
    expect(JSON.parse(localStorage.getItem('yeti-packs/sent')!)[0].takenBack).toBe(true);
  });

  it('shows an opened pack with nothing to take back', async () => {
    localStorage.setItem('yeti-packs/sent', JSON.stringify([{ link: '0xabc', url: 'u', words, cards, receipt: 'r', sentAt: 0 }]));
    gift.lookInside.mockResolvedValue({ state: 'gone' });
    render(<Mine />);
    expect(await screen.findByText('Opened')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take it back' })).toBeNull();
  });

  it('survives damaged storage', () => {
    localStorage.setItem('yeti-packs/sent', '{oops');
    render(<Mine />);
    expect(screen.getByRole('link', { name: 'Make a pack' })).toBeTruthy();
  });
});

describe('the pack on the front page', () => {
  it('cracks open into an example without sending anything', async () => {
    const user = userEvent.setup();
    render(<Make />);
    const ice = screen.getByRole('button', { name: /crack the ice/i });
    for (let i = 0; i < 3; i++) await user.click(ice);
    expect(screen.getByRole('heading', { name: 'Staked SUI' })).toBeTruthy();
    expect(screen.getByText(/only an example/)).toBeTruthy();
    expect(api.send).not.toHaveBeenCalled();
    expect(api.sample).not.toHaveBeenCalled();
  });
});

describe('with a wallet connected', () => {
  const shelf = () => JSON.parse(localStorage.getItem('yeti-packs/sent') ?? '[]');
  const draftOne = async () => {
    api.build.mockResolvedValue({ words, cards, budgetCents: 500, totalCents: 340, by: 'ai' });
    const user = userEvent.setup();
    render(
      <WalletContext value={wallet}>
        <Make />
      </WalletContext>,
    );
    await user.type(screen.getByLabelText(/who is it for/i), 'Tobi');
    await user.click(screen.getByRole('button', { name: 'Build the pack' }));
    return user;
  };

  it("sends the pack from it, and writes the link down before the wallet signs", async () => {
    gift.testSui.mockResolvedValue(3_000_000_000n);
    gift.sendFrom.mockImplementation(async () => expect(shelf()[0]).toMatchObject({ unsure: true, from: MINE }));
    const user = await draftOne();
    expect(await screen.findByText(/1.2 test SUI and a small network fee come out of 0xa1a1…a1a1/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Freeze it from my wallet' }));

    const { link, secret } = await screen.findByLabelText<HTMLInputElement>('Gift link').then(({ value }) => {
      const { secret } = readGiftUrl(new URL(value).hash)!;
      return { secret, link: linkOf(secret) };
    });
    expect(secret).toHaveLength(32);
    expect(gift.sendFrom).toHaveBeenCalledWith(wallet, MINE, link, cards);
    expect(api.send).not.toHaveBeenCalled();
    expect(shelf()).toHaveLength(1);
    expect(shelf()[0]).toMatchObject({ link, from: MINE, receipt: '' });
    expect(shelf()[0].unsure).toBeUndefined();
  });

  it('forgets the pack when the wallet says no', async () => {
    gift.testSui.mockResolvedValue(3_000_000_000n);
    gift.sendFrom.mockRejectedValue(new Error("Your wallet didn't send it."));
    gift.lookInside.mockResolvedValue({ state: 'gone' });
    const user = await draftOne();
    await user.click(await screen.findByRole('button', { name: 'Freeze it from my wallet' }));
    expect((await screen.findByRole('alert')).textContent).toBe("Your wallet didn't send it.");
    expect(shelf()).toEqual([]);
  });

  it('says so when the wallet is short, and the app can still pay', async () => {
    gift.testSui.mockResolvedValue(300_000_000n);
    api.send.mockResolvedValue({ digest: 'abc', receipt: 'only-mine' });
    const user = await draftOne();
    expect(await screen.findByText(/has 0.3 test SUI, and this pack needs about 1.25/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Freeze it from my wallet' }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Let the app pay' }));
    expect(await screen.findByLabelText('Gift link')).toBeTruthy();
    expect(gift.sendFrom).not.toHaveBeenCalled();
  });

  it('takes its own pack back, and not one from another wallet', async () => {
    const pack = (link: string, from: string) => ({ link, url: 'u', words, cards, receipt: '', from, sentAt: 0 });
    localStorage.setItem('yeti-packs/sent', JSON.stringify([pack('0xabc', MINE), pack('0xdef', `0x${'b2'.repeat(32)}`)]));
    gift.lookInside.mockResolvedValue({ state: 'sealed', owner: MINE, items: [] });
    const user = userEvent.setup();
    render(
      <WalletContext value={wallet}>
        <Mine />
      </WalletContext>,
    );
    expect(await screen.findByRole('button', { name: 'Connect 0xb2b2…b2b2 to take it back' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Take it back' }));
    expect(await screen.findByText('Taken back')).toBeTruthy();
    expect(gift.takeBackTo).toHaveBeenCalledWith(wallet, MINE, '0xabc');
    expect(api.takeBack).not.toHaveBeenCalled();
  });

  it("calls a pack that never reached the chain unsent, not opened", async () => {
    localStorage.setItem('yeti-packs/sent', JSON.stringify([{ link: '0xabc', url: 'u', words, cards, receipt: '', from: MINE, unsure: true, sentAt: 0 }]));
    gift.lookInside.mockResolvedValue({ state: 'gone' });
    render(<Mine />);
    expect(await screen.findByText('Never sent')).toBeTruthy();
  });
});

describe('the wallet button', () => {
  it('connects, and explains a wallet that says no', async () => {
    slush.connect.mockRejectedValueOnce(new Error('closed'));
    const user = userEvent.setup();
    render(
      <WalletContext value={{ ...wallet, address: null, choices: [slush] }}>
        <WalletMenu />
      </WalletContext>,
    );
    expect(screen.getByRole('button', { name: 'Connect wallet' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Use Slush', hidden: true }));
    expect((await screen.findByRole('alert', { hidden: true })).textContent).toContain("Slush didn't connect");
  });

  const menu = (value: Partial<typeof wallet> | object) =>
    render(
      <WalletContext value={{ ...wallet, address: null, ...value }}>
        <WalletMenu />
      </WalletContext>,
    );

  it.each([
    ['No accounts were authorized.', 'choose Testnet'],
    ['Failed to open new window', 'Open this page in Safari or Chrome'],
    ['User closed the wallet window', 'Its window closed'],
    ['Session expired', 'It said: Session expired'],
  ])('says what to do about "%s"', async (said, advice) => {
    slush.connect.mockRejectedValueOnce(new Error(said));
    const user = userEvent.setup();
    menu({ choices: [slush] });
    await user.click(screen.getByRole('button', { name: 'Use Slush', hidden: true }));
    expect((await screen.findByRole('alert', { hidden: true })).textContent).toContain(advice);
  });

  it('can be tapped again while it waits, and only the last tap counts', async () => {
    let fail = (_: Error) => {};
    slush.connect.mockReturnValueOnce(new Promise((_, reject) => (fail = reject))).mockReturnValueOnce(new Promise(() => {}));
    const user = userEvent.setup();
    menu({ choices: [{ ...slush, website: true }] });
    const button = screen.getByRole('button', { name: 'Use Slush', hidden: true });
    await user.click(button);
    expect((await screen.findByRole('status', { hidden: true })).textContent).toContain('come back here');
    await user.click(button);
    fail(new Error('User closed the wallet window'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(slush.connect).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert', { hidden: true })).toBeNull();
    expect(screen.getByRole('status', { hidden: true })).toBeTruthy();
  });

  describe('on a phone', () => {
    beforeEach(() => void vi.stubGlobal('matchMedia', () => ({ matches: true })));
    afterEach(() => void vi.unstubAllGlobals());
    const appLink = () => screen.queryByRole('link', { name: 'Open in the Slush app', hidden: true });

    it("offers the Slush app when Slush isn't in this browser", () => {
      window.history.replaceState(null, '', '/packs?practice');
      menu({ choices: [{ ...slush, website: true }] });
      expect(appLink()?.getAttribute('href')).toBe(`https://my.slush.app/browse/${encodeURIComponent(`${window.location.origin}/packs`)}`);
      expect(screen.getByRole('button', { name: 'Use Slush in this browser', hidden: true })).toBeTruthy();
    });

    it('does not send a gift link, or its key, to Slush', () => {
      window.history.replaceState(null, '', '/open#secret');
      menu({ choices: [{ ...slush, website: true }] });
      expect(appLink()).toBeNull();
    });

    it('needs no link inside the Slush app', () => {
      menu({ choices: [slush] });
      expect(appLink()).toBeNull();
    });
  });

  it('tells someone on another network what to change if the wallet will not sign', () => {
    menu({ address: MINE, elsewhere: true });
    expect(screen.getByText(/choose Testnet/)).toBeTruthy();
  });

  it('shows the connected address and lets go of it', async () => {
    wallet.disconnect.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <WalletContext value={wallet}>
        <WalletMenu />
      </WalletContext>,
    );
    expect(screen.getByRole('button', { name: '0xa1a1…a1a1' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Disconnect', hidden: true }));
    expect(wallet.disconnect).toHaveBeenCalled();
  });
});
