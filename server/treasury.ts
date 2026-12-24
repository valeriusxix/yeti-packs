import { createHmac, timingSafeEqual } from 'node:crypto';
import { SimulationError } from '@mysten/sui/client';
import { decodeSuiPrivateKey } from '@mysten/sui/cryptography';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { Transaction } from '@mysten/sui/transactions';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { SUI, type CardPackage } from '../chain/config.js';
import { Refusal, Unworkable } from './http.js';

export async function submit(client: SuiGrpcClient, bytes: string, signatures: string[]): Promise<string> {
  const result = await client.executeTransaction({ transaction: Uint8Array.from(Buffer.from(bytes, 'base64')), signatures });
  if (result.$kind === 'FailedTransaction') throw new Error(`Transaction failed: ${result.FailedTransaction.status.error?.message}`);
  await client.waitForTransaction({ result });
  return result.Transaction.digest;
}

/** Test SUI that is always kept back so packs already sent can still be opened. */
export const RESERVE = 1_000_000_000n;
/** No single transaction may cost more than this in network fees. */
const MAX_FEE = 100_000_000;

/** Reads a wallet's private key or its recovery phrase. Some wallets, Slush among them, only show the phrase. */
export function readWallet(secret: string): Ed25519Keypair {
  const text = secret.trim();
  try {
    if (!/\s/.test(text)) return Ed25519Keypair.fromSecretKey(text);
    const phrase = text.toLowerCase().split(/\s+/).join(' ');
    // A mistyped word would otherwise quietly open somebody else's empty wallet.
    if (!validateMnemonic(phrase, wordlist)) throw new Error('mistyped');
    return Ed25519Keypair.deriveKeypair(phrase);
  } catch {
    // The original error can repeat the key, and errors end up in logs.
    throw new Error("The play wallet's key is not a Sui private key or recovery phrase.");
  }
}

export class Treasury {
  readonly address: string;
  #key: Ed25519Keypair;
  #promised = 0n;
  #validator: { address: string; until: number } | null = null;

  constructor(
    secret: string,
    private readonly client: SuiGrpcClient,
    private readonly wantedValidator?: string,
    private readonly reserve = RESERVE,
  ) {
    this.#key = readWallet(secret);
    this.address = this.#key.toSuiAddress();
  }

  async balance(type = SUI): Promise<bigint> {
    const { balance } = await this.client.getBalance({ owner: this.address, coinType: type });
    // Only the address balance can be shared between many people at once.
    return BigInt(balance.addressBalance);
  }

  /**
   * Does a job that spends `amount`, but only if the reserve is still whole
   * afterwards. Packs being filled at the same moment count as spent already,
   * so a crowd can't slip past the check together.
   */
  async spend<T>(amount: bigint, job: () => Promise<T>): Promise<T> {
    this.#promised += amount;
    const promised = this.#promised; // ours and everyone's before us
    try {
      if ((await this.balance()) < promised + this.reserve) {
        throw new Refusal(503, 'The play wallet is running low on test SUI, so new packs are paused. Packs already sent still open.');
      }
      return await job();
    } finally {
      this.#promised -= amount;
    }
  }

  /** The wanted validator if it is still active, otherwise the first one that is. */
  async validator(): Promise<string> {
    if (this.#validator && this.#validator.until > Date.now()) return this.#validator.address;
    const { response } = await this.client.ledgerService.getEpoch({
      readMask: { paths: ['system_state.validators.active_validators'] },
    });
    const active = (response.epoch?.systemState?.validators?.activeValidators ?? []).flatMap(({ address }) => (address ? [address] : []));
    const address = active.find((one) => one === this.wantedValidator) ?? active[0];
    if (!address) throw new Error('No active validators returned');
    this.#validator = { address, until: Date.now() + 10 * 60_000 };
    return address;
  }

  /** Agrees to pay for a transaction somebody else still has to sign. Only ever called on transactions this server built. */
  async cosign(tx: Transaction): Promise<{ bytes: string; signature: string }> {
    let built: Uint8Array;
    try {
      built = await tx.build({ client: this.client });
    } catch (error) {
      // The network rehearses every transaction first, so a doomed one never costs anything.
      if (error instanceof SimulationError) throw new Unworkable(error.message);
      throw error;
    }
    const { budget, owner } = tx.getData().gasData;
    if (owner !== this.address) throw new Error('Refusing to pay for a transaction that names another payer');
    if (budget != null && Number(budget) > MAX_FEE) throw new Refusal(503, 'The test network is charging too much right now. Please try again later.');
    return this.#key.signTransaction(built);
  }

  /** Sends a transaction from the play wallet itself. */
  async run(tx: Transaction): Promise<string> {
    const { bytes, signature } = await this.cosign(tx);
    return submit(this.client, bytes, [signature]);
  }

  /** A code only this server can make. Whoever holds it made the pack. */
  receipt(link: string): string {
    const { secretKey } = decodeSuiPrivateKey(this.#key.getSecretKey());
    return createHmac('sha256', secretKey).update(`yeti-packs/take-back/${link}`).digest('base64url');
  }

  checkReceipt(link: string, code: unknown): boolean {
    if (typeof code !== 'string') return false;
    const [mine, theirs] = [Buffer.from(this.receipt(link)), Buffer.from(code)];
    return mine.length === theirs.length && timingSafeEqual(mine, theirs);
  }
}

export interface Settings {
  treasuryKey: string;
  pkg: CardPackage;
  validator?: string;
  /** Only tests change this. */
  reserve?: bigint;
}

export function readSettings(env: Record<string, string | undefined>): Settings {
  const { TREASURY_KEY, CARD_PACKAGE, STAKE_VALIDATOR } = env;
  if (!TREASURY_KEY || !CARD_PACKAGE) throw new Refusal(503, "Yeti Packs isn't switched on yet.");
  return { treasuryKey: TREASURY_KEY, pkg: { packageId: CARD_PACKAGE }, validator: STAKE_VALIDATOR || undefined };
}
