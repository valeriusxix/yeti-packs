import { fromBase64 } from '@mysten/sui/utils';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { decodeSuiPrivateKey } from '@mysten/sui/cryptography';
import { makeClient } from '../../chain/config.js';
import { readPack, type Pack } from '../../chain/read.js';
import { api, getSetup } from './api.js';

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

/** Opens the pack into `to`, or back into the play wallet for a trial. The site pays the fee, the key from the link signs. */
export async function claim(secret: Uint8Array, to: string | null): Promise<string> {
  const key = Ed25519Keypair.fromSecretKey(secret);
  const { bytes, signature } = await api.open(key.toSuiAddress(), to);
  const transaction = fromBase64(bytes);
  const mine = await key.signTransaction(transaction);
  const result = await client.executeTransaction({ transaction, signatures: [mine.signature, signature] });
  if (result.$kind === 'FailedTransaction') throw new Error("The network didn't accept that. The pack is still sealed, so you can try again.");
  return result.Transaction.digest;
}
