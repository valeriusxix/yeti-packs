import { DAppKitProvider, createDAppKit, useCurrentAccount, useCurrentWallet, useDAppKit, useWallets } from '@mysten/dapp-kit-react';
import { enokiWalletsInitializer, isEnokiWallet } from '@mysten/enoki';
import { Transaction } from '@mysten/sui/transactions';
import { fromBase64 } from '@mysten/sui/utils';
import { SUI_TESTNET_CHAIN, getWallets, signTransaction, type WalletWithRequiredFeatures } from '@mysten/wallet-standard';
import { useEffect, useMemo } from 'react';
import { NETWORK, makeClient } from '../chain/config.js';
import type { Setup } from './lib/api.js';
import { practiceWallet, wantsPractice } from './lib/practice.js';
import type { Wallet } from './lib/wallet.js';

const client = makeClient();

/**
 * The networks a wallet may be set to. Some wallets only share an address for the
 * network they're on, which is mostly mainnet, so asking for testnet alone turns
 * people away. It's safe to take any: we build and send every transaction
 * ourselves, on the test network, and the wallet only signs.
 */
const SET_TO = [NETWORK, 'mainnet', 'devnet'];

/** Slush registers its website as a wallet when neither its app nor its extension is there. */
const SLUSH_INSTALLED = 'com.mystenlabs.suiwallet';
const isWebsite = (name: string) => name === 'Slush' && getWallets().get().some((wallet) => wallet.name === name && wallet.id !== SLUSH_INSTALLED);

interface Props {
  setup: Setup;
  onChange: (wallet: Wallet) => void;
}

/** Google sign-in and Sui wallets, reported to the rest of the app through `onChange`. */
export default function WalletKit({ setup, onChange }: Props) {
  const kit = useMemo(
    () =>
      createDAppKit({
        networks: SET_TO,
        defaultNetwork: NETWORK,
        createClient: () => client,
        slushWalletConfig: { appName: 'Yeti Packs' },
        walletInitializers: [
          ...(setup.google
            ? [enokiWalletsInitializer({ apiKey: setup.google.enokiKey, providers: { google: { clientId: setup.google.clientId, redirectUrl: `${window.location.origin}/signed-in` } } })]
            : []),
          ...(wantsPractice() ? [practiceWallet()] : []),
        ],
      }),
    [setup],
  );
  return (
    <DAppKitProvider dAppKit={kit}>
      <Report onChange={onChange} />
    </DAppKitProvider>
  );
}

function Report({ onChange }: Pick<Props, 'onChange'>) {
  const kit = useDAppKit();
  const account = useCurrentAccount();
  const current = useCurrentWallet()?.name;
  const wallets = useWallets();
  const address = account?.address ?? null;
  const elsewhere = account !== null && !account.chains.includes(SUI_TESTNET_CHAIN);
  useEffect(() => {
    onChange({
      ready: true,
      address,
      elsewhere,
      choices: wallets
        .map((wallet) => ({
          name: wallet.name,
          icon: wallet.icon,
          google: isEnokiWallet(wallet),
          website: isWebsite(wallet.name),
          connect: async () => (await kit.connectWallet({ wallet })).accounts[0]?.address ?? null,
        }))
        .sort((a, b) => Number(b.google) - Number(a.google)),
      run: async (make) => {
        const transaction = new Transaction();
        // The wallet gets a finished transaction, so it never has to look anything up on the network it's set to.
        transaction.toJSON = async () => Transaction.from(await (await make()).build({ client })).toJSON();
        // Every wallet can sign, but not every wallet can send, so the sending is ours.
        const { bytes, signature } = elsewhere ? await signAnyway(current, address, transaction) : await kit.signTransaction({ transaction });
        const result = await client.executeTransaction({ transaction: fromBase64(bytes), signatures: [signature] });
        if (result.$kind === 'FailedTransaction') throw new Error("The network didn't accept that, so nothing has moved. Please try again.");
        return result.Transaction.digest;
      },
      disconnect: () => kit.disconnectWallet(),
    });
  }, [kit, address, elsewhere, current, wallets, onChange]);
  return null;
}

/** The kit won't ask a wallet that is set to another network to sign, so this asks the wallet itself. */
function signAnyway(name: string | undefined, address: string | null, transaction: Transaction) {
  for (const wallet of getWallets().get()) {
    const account = wallet.name === name && wallet.accounts.find((one) => one.address === address);
    if (account) return signTransaction(wallet as WalletWithRequiredFeatures, { transaction, account, chain: SUI_TESTNET_CHAIN });
  }
  throw new Error('That wallet is gone.');
}
