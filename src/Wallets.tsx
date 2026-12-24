import { DAppKitProvider, createDAppKit, useCurrentAccount, useDAppKit, useWallets } from '@mysten/dapp-kit-react';
import { enokiWalletsInitializer, isEnokiWallet } from '@mysten/enoki';
import { useMemo, useState } from 'react';
import { NETWORK, makeClient } from '../chain/config.js';
import type { Setup } from './lib/api.js';

interface Props {
  setup: Setup;
  busy: boolean;
  onPick: (address: string) => void;
}

/** Google sign-in and Sui wallets. Loaded only when a friend wants to keep the cards. */
export default function Wallets({ setup, busy, onPick }: Props) {
  const kit = useMemo(
    () =>
      createDAppKit({
        networks: [NETWORK],
        createClient: makeClient,
        autoConnect: false,
        slushWalletConfig: { appName: 'Yeti Packs' },
        walletInitializers: setup.google
          ? [enokiWalletsInitializer({ apiKey: setup.google.enokiKey, providers: { google: { clientId: setup.google.clientId, redirectUrl: `${window.location.origin}/signed-in` } } })]
          : [],
      }),
    [setup],
  );
  return (
    <DAppKitProvider dAppKit={kit}>
      <Choices busy={busy} onPick={onPick} />
    </DAppKitProvider>
  );
}

function Choices({ busy, onPick }: Omit<Props, 'setup'>) {
  const kit = useDAppKit();
  const account = useCurrentAccount();
  const wallets = [...useWallets()].sort((a, b) => Number(isEnokiWallet(b)) - Number(isEnokiWallet(a)));
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState('');

  if (account) {
    return (
      <button type="button" className="button" disabled={busy} onClick={() => onPick(account.address)}>
        Keep them in {account.label ?? `${account.address.slice(0, 6)}…${account.address.slice(-4)}`}
      </button>
    );
  }
  return (
    <>
      {wallets.map((wallet) => {
        const google = isEnokiWallet(wallet);
        return (
          <button
            key={wallet.name}
            type="button"
            className={google ? 'button' : 'button quiet'}
            disabled={busy || waiting !== ''}
            onClick={async () => {
              setProblem('');
              setWaiting(wallet.name);
              try {
                const { accounts } = await kit.connectWallet({ wallet });
                if (accounts[0]) onPick(accounts[0].address);
              } catch {
                setProblem(google ? "Google sign-in didn't finish. The pack is still yours to open." : `${wallet.name} didn't connect. Nothing has changed.`);
              } finally {
                setWaiting('');
              }
            }}
          >
            {wallet.icon ? <img src={wallet.icon} alt="" width="20" height="20" /> : null}
            {waiting === wallet.name ? 'Waiting for you…' : google ? 'Continue with Google' : `Use ${wallet.name}`}
          </button>
        );
      })}
      {problem ? <p className="problem" role="alert">{problem}</p> : null}
    </>
  );
}
