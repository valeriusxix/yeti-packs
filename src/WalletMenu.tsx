import { useRef, useState } from 'react';
import { shortAddress, useWallet, type WalletChoice } from './lib/wallet.js';

export const MENU = 'wallet-menu';

/** Why a wallet didn't connect, and what to do about it. Wallets word their own errors for developers. */
function explain({ name, google }: WalletChoice, error: unknown): string {
  if (google) return "Google sign-in didn't finish. Nothing has changed.";
  const said = error instanceof Error ? error.message : '';
  const why = /closed/i.test(said)
    ? 'Its window closed before you approved it.'
    : /open new window/i.test(said)
      ? 'This browser blocked its window. Open this page in Safari or Chrome, or allow pop-ups, then try again.'
      : /no accounts/i.test(said)
        ? "It didn't share an address. Unlock it, choose Testnet in its settings, then try again."
        : said
          ? `It said: ${said.slice(0, 140)}`
          : 'Nothing has changed.';
  return `${name} didn't connect. ${why}`;
}

/**
 * Opens this page in the Slush app's own browser, where the wallet is already there.
 * Never on a gift link: the key is in it, and without the app it would go to Slush's website.
 */
function slushApp(): string | null {
  const phone = window.matchMedia?.('(pointer: coarse)').matches;
  if (!phone || window.location.hash) return null;
  return `https://my.slush.app/browse/${encodeURIComponent(window.location.origin + window.location.pathname)}`;
}

/** The ways to connect, as buttons. */
export function WalletChoices({ busy = false, onPick }: { busy?: boolean; onPick: (address: string) => void }) {
  const { ready, choices } = useWallet();
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState('');
  const latest = useRef(0);
  const app = slushApp();
  if (!ready) return <p role="status">Looking for wallets…</p>;
  if (choices.length === 0) return <p className="hint">We couldn't find a Sui wallet in this browser. Slush is a free one. Install it, then refresh this page.</p>;

  const pick = async (choice: WalletChoice) => {
    const mine = ++latest.current;
    setProblem('');
    setWaiting(choice.name);
    try {
      const address = await choice.connect();
      if (address && mine === latest.current) onPick(address);
    } catch (error) {
      console.warn(error);
      if (mine === latest.current) setProblem(explain(choice, error));
    } finally {
      if (mine === latest.current) setWaiting('');
    }
  };

  return (
    <>
      {choices.map((choice) => {
        const { name, icon, google, website } = choice;
        return (
          <div className="way" key={name}>
            {website && app ? (
              <a className="button" href={app}>
                Open in the Slush app
              </a>
            ) : null}
            <button type="button" className={google ? 'button' : 'button quiet'} disabled={busy} onClick={() => void pick(choice)}>
              {icon ? <img src={icon} alt="" width="20" height="20" /> : null}
              {google ? 'Continue with Google' : website && app ? `Use ${name} in this browser` : `Use ${name}`}
            </button>
            {waiting === name ? (
              <p className="hint" role="status">
                Waiting for you. {website ? `Approve it in the ${name} tab, then come back here. If no tab opened, tap again.` : 'Approve it in the window that opened, or tap again.'}
              </p>
            ) : null}
          </div>
        );
      })}
      {problem ? <p className="problem" role="alert">{problem}</p> : null}
    </>
  );
}

/** The wallet button at the top of every page, and the menu it opens. */
export function WalletMenu() {
  const { address, elsewhere, disconnect } = useWallet();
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
            {elsewhere ? <p className="hint">It's set to another network. That's fine here, but if it won't sign, choose Testnet in its settings.</p> : null}
            <button type="button" className="button quiet" onClick={() => void disconnect().then(close)}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <h2>Connect a wallet</h2>
            <p className="hint">Send packs from your own wallet. It's all play money on Sui's test network.</p>
            <WalletChoices onPick={close} />
          </>
        )}
      </div>
    </>
  );
}
