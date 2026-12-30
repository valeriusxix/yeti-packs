import { useRef, useState } from 'react';
import { shortAddress, useWallet } from './lib/wallet.js';

export const MENU = 'wallet-menu';

/** The ways to connect, as buttons. */
export function WalletChoices({ busy = false, onPick }: { busy?: boolean; onPick: (address: string) => void }) {
  const { ready, choices } = useWallet();
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState('');
  if (!ready) return <p role="status">Looking for wallets…</p>;
  if (choices.length === 0) return <p className="hint">We couldn't find a Sui wallet in this browser. Slush is a free one. Install it, then refresh this page.</p>;
  return (
    <>
      {choices.map(({ name, icon, google, connect }) => (
        <button
          key={name}
          type="button"
          className={google ? 'button' : 'button quiet'}
          disabled={busy || waiting !== ''}
          onClick={async () => {
            setProblem('');
            setWaiting(name);
            try {
              const address = await connect();
              if (address) onPick(address);
            } catch {
              setProblem(google ? "Google sign-in didn't finish. Nothing has changed." : `${name} didn't connect. Nothing has changed.`);
            } finally {
              setWaiting('');
            }
          }}
        >
          {icon ? <img src={icon} alt="" width="20" height="20" /> : null}
          {waiting === name ? 'Waiting for you…' : google ? 'Continue with Google' : `Use ${name}`}
        </button>
      ))}
      {problem ? <p className="problem" role="alert">{problem}</p> : null}
    </>
  );
}

/** The wallet button at the top of every page, and the menu it opens. */
export function WalletMenu() {
  const { address, disconnect } = useWallet();
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover?.();
  return (
    <>
      <button type="button" className={address ? 'button quiet slim' : 'button slim'} popoverTarget={MENU}>
        {address ? shortAddress(address) : 'Connect wallet'}
      </button>
      <div id={MENU} className="wallet-menu" popover="auto" ref={menu}>
        {address ? (
          <>
            <h2>Your wallet</h2>
            <p className="hint">Packs you send from it are yours to take back until they're opened.</p>
            <code>{address}</code>
            <button type="button" className="button quiet" onClick={() => void disconnect().then(close)}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <h2>Connect a wallet</h2>
            <p className="hint">Send packs from your own wallet on Sui's test network. Set your wallet to testnet first.</p>
            <WalletChoices onPick={close} />
          </>
        )}
      </div>
    </>
  );
}
