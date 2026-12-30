/**
 * The whole gift trip on Sui's test network, for real:
 *   1. send a pack and open it as a friend who owns nothing
 *   2. send a pack and take it back
 *   3. check that nobody else can do either, and that nothing opens twice
 *   4. with cards, do it again from a visitor's own wallet
 * With CARD_PACKAGE set it also sends real cards through the same code the site uses.
 */
import { decodeSuiPrivateKey } from '@mysten/sui/cryptography';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { STAKED_SUI, explorer, makeClient } from '../chain/config.js';
import { readPack, type Pack } from '../chain/read.js';
import { Transaction } from '@mysten/sui/transactions';
import { buildClaim, buildPass, buildPlainSend, buildSend, buildTakeBack, type CardItem } from '../chain/transactions.js';
import { allocate } from '../shared/allocate.js';
import { makeGiftUrl, readGiftUrl } from '../shared/link.js';
import { PackDesk } from '../server/packs.js';
import { Treasury, submit } from '../server/treasury.js';
import { balances, loadWallet, pool, run, say, sui, topUp } from './lib.js';

const client = makeClient();
const { key, throwaway } = loadWallet();
const treasury = new Treasury(key.getSecretKey(), client, process.env.STAKE_VALIDATOR);
const from = treasury.address;
/** A practice run uses a throwaway wallet with just enough test SUI for the cards. */
const practice = Boolean(process.env.PRACTICE);
let checks = 0;

function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`FAILED: ${what}`);
  checks++;
  say(`✓ ${what}`);
}

const note = (label: string, digest: string) => say(`${label}: ${explorer.tx(digest)}`);

/** Adds the last signature, the way the friend's browser does. */
async function sign(cosigned: { bytes: string; signature: string }, signer: Ed25519Keypair): Promise<string> {
  const { signature } = await signer.signTransaction(Uint8Array.from(Buffer.from(cosigned.bytes, 'base64')));
  return submit(client, cosigned.bytes, [signature, cosigned.signature]);
}

const refused = (job: Promise<unknown>) =>
  job.then(
    () => false,
    (error) => {
      console.log('  refused with:', error instanceof Error ? error.message.slice(0, 200) : error);
      return true;
    },
  );

const sealed = (pack: Pack) => {
  if (pack.state !== 'sealed') throw new Error('Expected a sealed pack');
  return pack;
};

async function plainTrip(): Promise<void> {
  say('## Bare staked SUI in a gift link');
  const friend = Ed25519Keypair.generate().toSuiAddress();
  const stranger = Ed25519Keypair.generate();
  const validator = await treasury.validator();
  const send = (link: string) => treasury.run(buildPlainSend({ from, link, validator, stakeAmount: 1_000_000_000n, coinAmount: 10_000_000n }));

  const gift = Ed25519Keypair.generate();
  const link = gift.toSuiAddress();
  note('Sent a pack', await send(link));
  const { items, owner } = sealed(await readPack(client, link, null));
  check(items.length === 2 && owner === from, 'the pack is on the chain with two things inside');
  check(items.some(({ type, amount }) => type.includes('StakedSui') && amount === 1_000_000_000n), 'one of them is exactly 1 staked SUI');

  const theft = buildTakeBack({ from: stranger.toSuiAddress(), payer: from, link, items });
  check(await refused(treasury.cosign(theft).then((tx) => sign(tx, stranger))), "a stranger can't take the pack back");

  const open = (to: string) => treasury.cosign(buildClaim({ link, payer: from, to, items })).then((tx) => sign(tx, gift));
  note('Opened by a friend who owned nothing', await open(friend));
  const owned = await client.listOwnedObjects({ owner: friend, type: STAKED_SUI });
  check(owned.objects.length === 1, 'the friend now holds the staked SUI');
  check((await readPack(client, link, null)).state === 'gone', 'the pack is empty afterwards');
  check(await refused(open(stranger.toSuiAddress())), "it can't be opened twice");

  const second = Ed25519Keypair.generate();
  note('Sent a second pack', await send(second.toSuiAddress()));
  const again = sealed(await readPack(client, second.toSuiAddress(), null)).items;
  note('Taken back by its sender', await treasury.run(buildTakeBack({ from, link: second.toSuiAddress(), items: again })));
  check((await readPack(client, second.toSuiAddress(), null)).state === 'gone', 'a pack that was taken back is gone from its link');
  const late = treasury.cosign(buildClaim({ link: second.toSuiAddress(), payer: from, to: friend, items: again })).then((tx) => sign(tx, second));
  check(await refused(late), "it can't be opened after that");
}

async function cardTrip(packageId: string): Promise<void> {
  say('## Real cards, through the same code the site uses');
  const desk = new PackDesk(client, { treasuryKey: key.getSecretKey(), pkg: { packageId }, validator: process.env.STAKE_VALIDATOR, reserve: practice ? 200_000_000n : undefined });
  const friend = Ed25519Keypair.generate().toSuiAddress();
  const { lines } = allocate([{ id: 'stake', weight: 40 }, { id: 'dollar', weight: 40 }, { id: 'lofi', weight: 20 }], practice ? 300 : 500);
  const cards = lines.map(({ id, steps }) => ({ id, steps }));

  const gift = Ed25519Keypair.generate();
  const link = gift.toSuiAddress();
  const sent = await desk.send({ link, cards });
  note('Sent a pack of three cards', sent.digest);
  const pack = sealed(await readPack(client, link, desk.pkg));
  check(
    lines.every(({ id, amount }) => pack.items.some((item) => item.card === id && item.amount === amount)),
    'the chain shows the same cards and amounts that were asked for',
  );
  check(await refused(desk.send({ link, cards })), "the same gift key can't be filled twice");
  check(await refused(desk.takeBack({ link, receipt: 'A'.repeat(43) })), "nobody can take it back without the sender's receipt");

  // Through a real link, the way a friend gets it.
  const url = makeGiftUrl('https://yeti.example', decodeSuiPrivateKey(gift.getSecretKey()).secretKey, { title: 'Test', to: '', note: '', why: {} });
  const fromLink = Ed25519Keypair.fromSecretKey(readGiftUrl(new URL(url).hash)!.secret);
  note('Opened by a friend', await sign(await desk.open({ link, to: friend }), fromLink));
  const { objects } = await client.listOwnedObjects({ owner: friend });
  check(objects.filter(({ type }) => type.includes('::position_card::Card<')).length === 3, 'the friend holds all three cards');
  check(await refused(desk.open({ link, to: friend })), "the site won't open it twice");

  const second = Ed25519Keypair.generate().toSuiAddress();
  const { digest, receipt } = await desk.send({ link: second, cards });
  note('Sent a second pack', digest);
  note('Taken back with its receipt', (await desk.takeBack({ link: second, receipt })).digest);
  check((await readPack(client, second, desk.pkg)).state === 'gone', 'the taken-back pack is gone from its link');

  const sample = await desk.sample();
  const sampleGift = Ed25519Keypair.fromSecretKey(Uint8Array.from(Buffer.from(sample.secret, 'base64')));
  check(sealed(await readPack(client, sampleGift.toSuiAddress(), desk.pkg)).items.length === 3, 'a sample pack with three cards is ready for a visitor');
  const before = await balances(client, from);
  note('Sample pack tried, cards back in the play wallet', await sign(await desk.open({ link: sampleGift.toSuiAddress(), trial: true }), sampleGift));
  const after = await balances(client, from);
  check(after.shared - before.shared > 900_000_000n, 'a trial gives the play wallet its staked SUI back');

  const crowd = await Promise.allSettled(
    Array.from({ length: 5 }, (_, i) => desk.send({ link: Ed25519Keypair.generate().toSuiAddress(), cards: [{ id: 'dollar', steps: 100 + i }] })),
  );
  for (const one of crowd) if (one.status === 'rejected') console.log('  ', one.reason);
  check(crowd.every(({ status }) => status === 'fulfilled'), 'five people can send at the same moment');
}

/** A wallet gets the transaction as text and rebuilds it, so this does too. */
const asWallet = async (tx: Transaction) => Transaction.from(await tx.toJSON({ client, supportedIntents: [] }));

async function walletTrip(packageId: string): Promise<void> {
  say("## From a visitor's own wallet");
  const pkg = { packageId };
  const desk = new PackDesk(client, { treasuryKey: key.getSecretKey(), pkg, validator: process.env.STAKE_VALIDATOR, reserve: practice ? 100_000_000n : undefined });
  const visitor = Ed25519Keypair.generate();
  const wallet = visitor.toSuiAddress();
  await treasury.run(buildPass({ from, to: wallet, amount: 1_100_000_000n }));

  const { lines } = allocate([{ id: 'stake', weight: 40 }, { id: 'dollar', weight: 40 }, { id: 'lofi', weight: 20 }], 300);
  const cards = lines.map(({ id, steps }) => ({ id, steps }));
  const send = async (link: string) => {
    const { digest, validator } = await desk.playMoney({ to: wallet, cards });
    if (digest) note('The app handed over the play coins', digest);
    await run(client, visitor, await asWallet(buildSend({ from: wallet, ownWallet: true, link, validator, lines, pkg })), 'The wallet sent a pack');
    return digest;
  };

  const gift = Ed25519Keypair.generate();
  const link = gift.toSuiAddress();
  check((await send(link)) !== null, 'a wallet without play coins gets them from the app');
  const pack = sealed(await readPack(client, link, pkg));
  check(pack.owner === wallet && pack.items.length === 3, 'the pack belongs to the wallet that sent it');
  check(await refused(desk.takeBack({ link, receipt: treasury.receipt(link) })), "the app can't take a wallet's pack back");
  const spent = await balances(client, wallet);
  note('A visitor tried the pack', await sign(await desk.open({ link, trial: true }), gift));
  check((await balances(client, wallet)).total - spent.total === 1_000_000_000n, 'a trial gives the wallet its SUI back');

  const second = Ed25519Keypair.generate().toSuiAddress();
  check((await send(second)) === null, 'a wallet that still has play coins gets no more');
  const items = sealed(await readPack(client, second, pkg)).items as CardItem[];
  const before = await balances(client, wallet);
  await run(client, visitor, await asWallet(buildTakeBack({ from: wallet, ownWallet: true, link: second, items, pkg })), 'The wallet took its pack back');
  check((await balances(client, wallet)).total - before.total > 900_000_000n, 'taking a pack back returns the staked SUI');

  const third = Ed25519Keypair.generate();
  await send(third.toSuiAddress());
  const friend = Ed25519Keypair.generate().toSuiAddress();
  note('A friend opened one for keeps', await sign(await desk.open({ link: third.toSuiAddress(), to: friend }), third));
  const { objects } = await client.listOwnedObjects({ owner: friend });
  check(objects.filter(({ type }) => type.includes('::position_card::Card<')).length === 3, "a friend can keep a wallet's cards and pays no fee");
}

say(`# Gift trip\n\nPlay wallet: ${from}${throwaway ? ' (throwaway, made for this run)' : ''}`);
const packageId = process.env.CARD_PACKAGE?.trim();
const wanted = practice && packageId ? 4_900_000_000n : packageId ? 10_200_000_000n : 2_300_000_000n;
const total = await topUp(client, from, wanted);
say(`Play wallet holds ${sui(total)}.`);
if (total < wanted) throw new Error(`Not enough test SUI for the trip. Needs ${sui(wanted)}.`);
await pool(client, key);
if (!practice) await plainTrip();
if (packageId) {
  await cardTrip(packageId);
  await walletTrip(packageId);
}
say(`**All ${checks} checks passed.**`);
