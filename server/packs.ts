import { decodeSuiPrivateKey } from '@mysten/sui/cryptography';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import type { CardPackage } from '../chain/config.js';
import { readPack } from '../chain/read.js';
import { buildClaim, buildSend, buildTakeBack, buildTrial, type CardItem } from '../chain/transactions.js';
import { checkLines, type Line } from '../shared/allocate.js';
import { cleanWords, type PackWords } from '../shared/words.js';
import { Refusal } from './http.js';
import { Treasury, type Settings } from './treasury.js';

const GONE = 'This pack has already been opened or taken back.';

const address = (value: unknown, what: string): string => {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value) || /^0x0+$/.test(value)) {
    throw new Refusal(400, `That ${what} doesn't look right.`);
  }
  return normalizeSuiAddress(value);
};

const stakedIn = (lines: readonly Line[]) => lines.reduce((sum, { id, amount }) => (id === 'stake' ? sum + amount : sum), 0n);

/** Everything the site can do with packs. */
export class PackDesk {
  readonly treasury: Treasury;
  readonly pkg: CardPackage;

  constructor(
    private readonly client: SuiGrpcClient,
    settings: Settings,
  ) {
    this.treasury = new Treasury(settings.treasuryKey, client, settings.validator, settings.reserve);
    this.pkg = settings.pkg;
  }

  /**
   * Fills a pack. The gift key is made in the sender's browser and stays
   * there: the server only learns its public address.
   */
  async send(body: { link?: unknown; cards?: unknown }): Promise<{ digest: string; receipt: string }> {
    const link = address(body.link, 'gift key');
    if (link === this.treasury.address) throw new Refusal(400, "That gift key can't be used.");
    if (!Array.isArray(body.cards)) throw new Refusal(400, 'The pack is empty.');
    const lines = checkLines(body.cards.map((card) => (typeof card === 'object' && card !== null ? card : {}) as Line));
    return this.#fill(link, lines);
  }

  async #fill(link: string, lines: Line[]): Promise<{ digest: string; receipt: string }> {
    const staked = stakedIn(lines);
    const digest = await this.treasury.spend(staked, async () => {
      const validator = staked > 0n ? await this.treasury.validator() : this.treasury.address;
      return this.treasury.run(buildSend({ from: this.treasury.address, link, validator, lines, pkg: this.pkg }));
    });
    return { digest, receipt: this.treasury.receipt(link) };
  }

  /**
   * Agrees to pay for opening a pack. It still needs the signature of the key
   * in the link. A trial has no wallet to keep the cards in, so they come back here.
   */
  async open(body: { link?: unknown; to?: unknown; trial?: unknown }): Promise<{ bytes: string; signature: string }> {
    const link = address(body.link, 'gift key');
    if (body.trial === true) {
      return this.treasury.cosign(buildTrial({ link, payer: this.treasury.address, items: await this.#sealed(link), pkg: this.pkg }));
    }
    const to = address(body.to, 'wallet address');
    if (link === to) throw new Refusal(400, 'Choose a wallet to keep the cards in.');
    const items = await this.#sealed(link);
    return this.treasury.cosign(buildClaim({ link, to, payer: this.treasury.address, items }));
  }

  async takeBack(body: { link?: unknown; receipt?: unknown }): Promise<{ digest: string }> {
    const link = address(body.link, 'gift key');
    if (!this.treasury.checkReceipt(link, body.receipt)) throw new Refusal(403, 'Only the person who made this pack can take it back.');
    const items = await this.#sealed(link);
    return { digest: await this.treasury.run(buildTakeBack({ from: this.treasury.address, link, items, pkg: this.pkg })) };
  }

  /** Only packs this app made, and only while they are still sealed. */
  async #sealed(link: string): Promise<CardItem[]> {
    const pack = await readPack(this.client, link, this.pkg);
    if (pack.state === 'gone') throw new Refusal(410, GONE);
    const items = pack.items.filter((item): item is typeof item & CardItem => item.card !== null);
    if (pack.owner !== this.treasury.address || items.length !== pack.items.length) throw new Refusal(400, "That pack wasn't made here.");
    return items;
  }

  /** Makes a real pack for a visitor to open. Without spare test SUI it leaves out the staked card. */
  async sample(): Promise<{ secret: string; words: PackWords; digest: string }> {
    const gift = Ed25519Keypair.generate();
    const link = gift.toSuiAddress();
    const { digest } = await this.#fill(link, SAMPLE).catch((error) => {
      if (error instanceof Refusal) return this.#fill(link, SAMPLE.filter(({ id }) => id !== 'stake'));
      throw error;
    });
    return { secret: Buffer.from(decodeSuiPrivateKey(gift.getSecretKey()).secretKey).toString('base64'), words: SAMPLE_WORDS, digest };
  }
}

const SAMPLE = checkLines([
  { id: 'stake', steps: 10 },
  { id: 'dollar', steps: 150 },
  { id: 'lofi', steps: 50 },
]);

const SAMPLE_WORDS = cleanWords({
  title: 'First snowfall',
  to: 'you',
  note: "A sample pack to try. It's play money, so crack it open and see what each card does.",
  why: {
    stake: 'This one keeps earning a little SUI while it sits in your wallet.',
    dollar: 'The steady card, for when the weather turns.',
    lofi: 'The silly one. Every pack needs a bit of nonsense.',
  },
});
