import { fromBase64 } from '@mysten/sui/utils';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { decodeSuiPrivateKey } from '@mysten/sui/cryptography';
import { SUI, makeClient } from '../../chain/config.js';
import { readPack, type Pack } from '../../chain/read.js';
import { buildSend, buildTakeBack, type CardItem } from '../../chain/transactions.js';
import { checkLines } from '../../shared/allocate.js';
import { api, getSetup, type DraftPack } from './api.js';
import type { Wallet } from './wallet.js';

const client = makeClient();

export const newGiftKey = (): { secret: Uint8Array; link: string } => {
  const key = Ed25519Keypair.generate();
  return { secret: decodeSuiPrivateKey(key.getSecretKey()).secretKey, link: key.toSuiAddress() };
};

export const linkOf = (secret: Uint8Array): string => Ed25519Keypair.fromSecretKey(secret).toSuiAddress();

/** Reads the pack from the chain, not from the link or from our server. */
export async function lookInside(link: string): Promise<Pack> {
  const { cardPackage } = await getSetup();
  return readPack(client, link, cardPackage ? { packageId: cardPackage } : null);
}

/** Opens the pack into `to`, or back to whoever filled it for a trial. The site pays the fee, the key from the link signs. */
export async function claim(secret: Uint8Array, to: string | null): Promise<{ digest: string; ours: boolean }> {
  const key = Ed25519Keypair.fromSecretKey(secret);
  const { bytes, signature, ours } = await api.open(key.toSuiAddress(), to);
  const transaction = fromBase64(bytes);
  const mine = await key.signTransaction(transaction);
  const result = await client.executeTransaction({ transaction, signatures: [mine.signature, signature] });
  if (result.$kind === 'FailedTransaction') throw new Error("The network didn't accept that. The pack is still sealed, so you can try again.");
  return { digest: result.Transaction.digest, ours };
}

/** Test SUI that `address` can spend. */
export async function testSui(address: string): Promise<bigint> {
  return BigInt((await client.getBalance({ owner: address, coinType: SUI })).balance.balance);
}

const packageOrStop = async () => {
  const { cardPackage } = await getSetup();
  if (!cardPackage) throw new Error("Yeti Packs isn't switched on yet.");
  return { packageId: cardPackage };
};

/** Wallets word their errors for developers, and closing the window counts as one too. Ours are kept as they are. */
async function ask(wallet: Wallet, make: Parameters<Wallet['run']>[0]): Promise<void> {
  let ours: unknown;
  const digest = await wallet
    .run(() =>
      make().catch((error) => {
        ours = error;
        throw error;
      }),
    )
    .catch((error) => {
      console.warn(error);
      throw ours ?? new Error(`Your wallet didn't send it, so nothing has moved. ${wallet.elsewhere ? "It's set to another network. Choose Testnet in its settings, then try again." : 'You can try again.'}`);
    });
  await client.waitForTransaction({ digest });
}

/** Fills a pack from the visitor's own wallet, which signs, pays and stays its owner. */
export function sendFrom(wallet: Wallet, from: string, link: string, cards: DraftPack['cards']): Promise<void> {
  return ask(wallet, async () => {
    const [pkg, { digest, validator }] = await Promise.all([packageOrStop(), api.playMoney(from, cards)]);
    if (digest) await client.waitForTransaction({ digest });
    return buildSend({ from, ownWallet: true, link, validator, lines: checkLines(cards), pkg });
  });
}

/** Takes back a pack that the visitor's own wallet filled. */
export function takeBackTo(wallet: Wallet, from: string, link: string): Promise<void> {
  return ask(wallet, async () => {
    const [pkg, pack] = await Promise.all([packageOrStop(), lookInside(link)]);
    if (pack.state === 'gone') throw new Error('This pack has already been opened or taken back.');
    const items = pack.items.filter((item): item is typeof item & CardItem => item.card !== null);
    return buildTakeBack({ from, ownWallet: true, link, items, pkg });
  });
}
