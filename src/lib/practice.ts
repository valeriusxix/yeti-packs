import type { WalletInitializer } from '@mysten/dapp-kit-react';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { ReadonlyWalletAccount, SUI_TESTNET_CHAIN, getWallets, type SuiSignTransactionMethod, type Wallet } from '@mysten/wallet-standard';
import { makeClient } from '../../chain/config.js';

const KEY = 'yeti-packs/practice';

/**
 * A made-up wallet for trying the wallet buttons without installing one. It is
 * only offered at /?practice, signs without asking, lives until the tab closes
 * and only knows the test network, so never send it anything you want to keep.
 */
export function wantsPractice(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has('practice') && !sessionStorage.getItem(KEY)) {
      sessionStorage.setItem(KEY, Ed25519Keypair.generate().getSecretKey());
    }
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false; // private windows can refuse storage
  }
}

export function practiceWallet(client = makeClient()): WalletInitializer {
  const key = Ed25519Keypair.fromSecretKey(sessionStorage.getItem(KEY)!);
  const account = new ReadonlyWalletAccount({
    address: key.toSuiAddress(),
    publicKey: key.getPublicKey().toRawBytes(),
    chains: [SUI_TESTNET_CHAIN],
    features: ['sui:signTransaction'],
  });
  const signTransaction: SuiSignTransactionMethod = async ({ transaction }) =>
    key.signTransaction(await Transaction.from(await transaction.toJSON()).build({ client }));
  const wallet: Wallet = {
    version: '1.0.0',
    name: 'Practice wallet',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyMCAyMCI+PHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiByeD0iNSIgZmlsbD0iIzEwMzAzZCIvPjxwYXRoIGQ9Ik01IDdoMTB2N0g1ek0xMiAxMC41aDMiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2JmZTZlZSIgc3Ryb2tlLXdpZHRoPSIxLjYiLz48L3N2Zz4=',
    chains: [SUI_TESTNET_CHAIN],
    accounts: [account],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'standard:events': { version: '1.0.0', on: () => () => {} },
      'sui:signTransaction': { version: '2.0.0', signTransaction },
    },
  };
  return { id: 'practice', initialize: () => ({ unregister: getWallets().register(wallet) }) };
}
