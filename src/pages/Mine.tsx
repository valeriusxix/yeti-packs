import { useEffect, useState } from 'react';
import { CATALOG, formatAmount } from '../../shared/catalog.js';
import { api } from '../lib/api.js';
import { MENU } from '../WalletMenu.js';
import { lookInside, takeBackTo } from '../lib/gift.js';
import { markTakenBack, sentPacks, type SentPack } from '../lib/shelf.js';
import { shortAddress, useWallet } from '../lib/wallet.js';

type State = 'checking' | 'sealed' | 'opened' | 'back' | 'unsent' | 'unknown';
const LABEL: Record<State, string> = {
  checking: 'Checking…',
  sealed: 'Still frozen',
  opened: 'Opened',
  back: 'Taken back',
  unsent: 'Never sent',
  unknown: "Couldn't check",
};

export function Mine() {
  const [packs] = useState(sentPacks);
  return (
    <main className="mine">
      <h1>My packs</h1>
      {packs.length === 0 ? (
        <>
          <p className="lede">Packs you send from this browser show up here, so you can take one back before it's opened.</p>
          <a className="button" href="/">
            Make a pack
          </a>
        </>
      ) : (
        <ul>
          {packs.map((pack) => (
            <Row key={pack.link} pack={pack} />
          ))}
        </ul>
      )}
    </main>
  );
}

function Row({ pack }: { pack: SentPack }) {
  const [state, setState] = useState<State>(pack.takenBack ? 'back' : 'checking');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const wallet = useWallet();
  const mine = pack.from ? pack.from === wallet.address : pack.receipt !== '';

  useEffect(() => {
    if (pack.takenBack) return;
    lookInside(pack.link).then(
      ({ state: found }) => setState(found === 'sealed' ? 'sealed' : pack.unsure ? 'unsent' : 'opened'),
      () => setState('unknown'),
    );
  }, [pack]);

  const takeBack = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (pack.from) await takeBackTo(wallet, pack.from, pack.link);
      else await api.takeBack(pack.link, pack.receipt);
      markTakenBack(pack.link);
      setState('back');
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`sent-pack is-${state}`}>
      <div>
        <h2>{pack.words.title}</h2>
        <p>
          {pack.words.to ? `For ${pack.words.to}. ` : ''}
          {pack.cards.map(({ id, steps }) => `${formatAmount(CATALOG[id].step * BigInt(steps), CATALOG[id].decimals)} ${CATALOG[id].unit}`).join(', ')}
        </p>
        <p className="hint">{new Date(pack.sentAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      <strong>{LABEL[state]}</strong>
      {state === 'sealed' ? (
        <div className="row">
          <button type="button" className="button quiet" onClick={() => void navigator.clipboard.writeText(pack.url)}>
            Copy link
          </button>
          {mine ? (
            <button type="button" className="button quiet" disabled={busy} onClick={() => void takeBack()}>
              {busy ? 'Taking it back…' : 'Take it back'}
            </button>
          ) : pack.from ? (
            <button type="button" className="button quiet" popoverTarget={MENU}>
              Connect {shortAddress(pack.from)} to take it back
            </button>
          ) : null}
        </div>
      ) : null}
      {problem ? <p className="problem" role="alert">{problem}</p> : null}
    </li>
  );
}
