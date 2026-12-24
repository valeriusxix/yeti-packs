import { appendFileSync } from 'node:fs';
import { FaucetRateLimitError, getFaucetHost, requestSuiFromFaucetV2, requestSuiFromFaucetV3 } from '@mysten/sui/faucet';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { Signer } from '@mysten/sui/cryptography';
import { Transaction } from '@mysten/sui/transactions';
import { NETWORK, SUI, explorer } from '../chain/config.js';
import { readWallet } from '../server/treasury.js';
import { formatAmount } from '../shared/catalog.js';

export const sui = (amount: bigint) => `${formatAmount(amount, 9)} SUI`;

/** Prints a line and, on GitHub, adds it to the run's summary page. */
export function say(text: string): void {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`);
}

/** Uses TREASURY_KEY when it is set, otherwise a throwaway wallet for this run. */
export function loadWallet(): { key: Ed25519Keypair; throwaway: boolean } {
  const secret = process.env.TREASURY_KEY?.trim();
  return secret ? { key: readWallet(secret), throwaway: false } : { key: Ed25519Keypair.generate(), throwaway: true };
}

export async function balances(client: SuiGrpcClient, owner: string, coinType = SUI): Promise<{ total: bigint; shared: bigint; coins: bigint }> {
  const { balance } = await client.getBalance({ owner, coinType });
  return { total: BigInt(balance.balance), shared: BigInt(balance.addressBalance), coins: BigInt(balance.coinBalance) };
}

/** Asks Sui's own test faucet, which has the caller solve a small puzzle first. */
export async function topUp(client: SuiGrpcClient, owner: string, wanted: bigint): Promise<bigint> {
  const host = getFaucetHost(NETWORK);
  for (let attempt = 1; attempt <= 12; attempt++) {
    const { total } = await balances(client, owner);
    if (total >= wanted) return total;
    try {
      const { amountMist, digest } = await requestSuiFromFaucetV3({ host, recipient: owner });
      say(`Faucet sent ${sui(BigInt(amountMist))}.`);
      await client.waitForTransaction({ digest });
    } catch (error) {
      if (error instanceof FaucetRateLimitError) {
        console.log('Faucet asked us to slow down.');
      } else {
        console.log('Faucet v3:', error instanceof Error ? error.message : error);
        await requestSuiFromFaucetV2({ host, recipient: owner }).then(
          ({ status }) => console.log('Faucet v2:', JSON.stringify(status)),
          (other) => console.log('Faucet v2:', other instanceof Error ? other.message : other),
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 20_000));
    }
  }
  return (await balances(client, owner)).total;
}

export async function run(client: SuiGrpcClient, signer: Signer, transaction: Transaction, label: string) {
  const result = await client.signAndExecuteTransaction({ transaction, signer, include: { effects: true, objectTypes: true } });
  if (result.$kind === 'FailedTransaction') throw new Error(`${label} failed: ${result.FailedTransaction.status.error?.message}`);
  await client.waitForTransaction({ result });
  say(`${label}: ${explorer.tx(result.Transaction.digest)}`);
  return result.Transaction;
}

/** Moves loose SUI coins into a shared balance, the wallet's own or another's. Many transactions can spend that at once. */
export async function pool(client: SuiGrpcClient, key: Ed25519Keypair, keep = 50_000_000n, to = key.toSuiAddress()): Promise<void> {
  const owner = key.toSuiAddress();
  const { coins } = await balances(client, owner);
  if (coins <= keep * 2n) return;
  const tx = new Transaction();
  const { objects } = await client.listCoins({ owner, coinType: SUI });
  tx.setGasPayment(objects.map(({ objectId, version, digest }) => ({ objectId, version, digest })));
  const [coin] = tx.splitCoins(tx.gas, [coins - keep]);
  tx.moveCall({ target: '0x2::coin::send_funds', typeArguments: [SUI], arguments: [coin!, tx.pure.address(to)] });
  await run(client, key, tx, `Moved ${sui(coins - keep)} into the play wallet's shared balance`);
}
