import type { Transaction } from '@mysten/sui/transactions';
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { getSetup, type Setup } from './api.js';

export interface WalletChoice {
  name: string;
  icon?: string;
  /** Google sign-in, which works for someone who has never had a wallet. */
  google: boolean;
  /** Opens the wallet's website in a new tab, because the wallet isn't installed here. */
  website: boolean;
  /** Resolves to the address that was picked. */
  connect: () => Promise<string | null>;
}

export interface Wallet {
  /** False until we know which wallets this browser has. */
  ready: boolean;
  address: string | null;
  /** The wallet is set to another network. It can still sign for ours, if it agrees to. */
  elsewhere: boolean;
  choices: WalletChoice[];
  /**
   * Asks the connected wallet to sign and send. `make` may take its time: wallets
   * open their window first, which browsers only allow right after a tap.
   */
  run: (make: () => Promise<Transaction>) => Promise<string>;
  disconnect: () => Promise<void>;
}

const none: Wallet = {
  ready: false,
  address: null,
  elsewhere: false,
  choices: [],
  run: () => Promise.reject(new Error('Connect a wallet first.')),
  disconnect: () => Promise.resolve(),
};

export const WalletContext = createContext<Wallet>(none);
export const useWallet = (): Wallet => useContext(WalletContext);

export const shortAddress = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

type Kit = ComponentType<{ setup: Setup; onChange: (wallet: Wallet) => void }>;

/** The wallet code is big, so the page shows first and the wallets follow. Everything but the wallet buttons works without it. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState(none);
  const [loaded, setLoaded] = useState<{ Kit: Kit; setup: Setup } | null>(null);
  useEffect(() => {
    Promise.all([import('../WalletKit.js'), getSetup()]).then(
      ([{ default: Kit }, setup]) => setLoaded({ Kit, setup }),
      () => {},
    );
  }, []);
  return (
    <WalletContext value={wallet}>
      {children}
      {loaded ? <loaded.Kit setup={loaded.setup} onChange={setWallet} /> : null}
    </WalletContext>
  );
}
