import { DAppKitProvider, createDAppKit, useCurrentAccount, useDAppKit, useWallets } from '@mysten/dapp-kit-react';
import { enokiWalletsInitializer, isEnokiWallet } from '@mysten/enoki';
import { Transaction } from '@mysten/sui/transactions';
import { fromBase64 } from '@mysten/sui/utils';
import { useEffect, useMemo } from 'react';
import { NETWORK, makeClient } from '../chain/config.js';
import type { Setup } from './lib/api.js';
import { practiceWallet, wantsPractice } from './lib/practice.js';
import type { Wallet } from './lib/wallet.js';

const client = makeClient();

interface Props {
  setup: Setup;
  onChange: (wallet: Wallet) => void;
}

/** Google sign-in and Sui wallets, reported to the rest of the app through `onChange`. */
export default function WalletKit({ setup, onChange }: Props) {
  const kit = useMemo(
    () =>
      createDAppKit({
        networks: [NETWORK],
        createClient: makeClient,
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
  const address = useCurrentAccount()?.address ?? null;
  const wallets = useWallets();
  useEffect(() => {
    onChange({
      ready: true,
      address,
      choices: wallets
        .map((wallet) => ({
          name: wallet.name,
          icon: wallet.icon,
          google: isEnokiWallet(wallet),
          connect: async () => (await kit.connectWallet({ wallet })).accounts[0]?.address ?? null,
        }))
        .sort((a, b) => Number(b.google) - Number(a.google)),
      run: async (make) => {
        const transaction = new Transaction();
        transaction.toJSON = async (options) => (await make()).toJSON(options);
        // Every wallet can sign, but not every wallet can send, so the sending is ours.
        const { bytes, signature } = await kit.signTransaction({ transaction });
        const result = await client.executeTransaction({ transaction: fromBase64(bytes), signatures: [signature] });
        if (result.$kind === 'FailedTransaction') throw new Error("The network didn't accept that, so nothing has moved. Please try again.");
        return result.Transaction.digest;
      },
      disconnect: () => kit.disconnectWallet(),
    });
  }, [kit, address, wallets, onChange]);
  return null;
}
