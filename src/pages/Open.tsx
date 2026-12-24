import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { explorer } from '../../chain/config.js';
import type { Pack, PackItem } from '../../chain/read.js';
import { readGiftUrl } from '../../shared/link.js';
import { Card } from '../Card.js';
import { FrozenPack, HITS } from '../FrozenPack.js';
import { getSetup, type Setup } from '../lib/api.js';
import { claim, linkOf, lookInside } from '../lib/gift.js';

const Wallets = lazy(() => import('../Wallets.js'));

type Contents = { at: 'looking' } | { at: 'trouble' } | Pack;

export function Open() {
  const gift = useMemo(() => readGiftUrl(window.location.hash), []);
  const link = useMemo(() => (gift ? linkOf(gift.secret) : ''), [gift]);
  const [contents, setContents] = useState<Contents>({ at: 'looking' });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [hits, setHits] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState<{ digest: string; to: string | null } | null>(null);

  const look = () => {
    setContents({ at: 'looking' });
    Promise.all([lookInside(link), getSetup()]).then(
      ([pack, settings]) => {
        setSetup(settings);
        setContents(pack);
      },
      () => setContents({ at: 'trouble' }),
    );
  };
  useEffect(() => {
    if (gift) look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gift]);

  if (!gift) return <Notice title="This link is cut short" text="Ask your friend to send the whole link again. The pack is still safe inside." />;
  if ('at' in contents) {
    return contents.at === 'looking' ? (
      <main className="opening">
        <FrozenPack title={gift.words?.title ?? 'A pack for you'} to={gift.words?.to} hits={0} />
        <p role="status">Checking what's inside…</p>
      </main>
    ) : (
      <Notice title="The network didn't answer" text="Your pack is fine. This page just couldn't reach Sui's test network.">
        <button type="button" className="button" onClick={look}>
          Try again
        </button>
      </Notice>
    );
  }
  if (contents.state === 'gone') {
    return <Notice title="This pack is empty" text="It was already opened, or your friend took it back." />;
  }

  const cards = contents.items.filter((item): item is PackItem & { card: NonNullable<PackItem['card']> } => item.card !== null);
  const words = gift.words;
  /** With no address the visitor is only trying it, and the cards go back to the play wallet. */
  const keep = async (to: string | null) => {
    setBusy(true);
    setProblem('');
    try {
      setDone({ digest: await claim(gift.secret, to), to });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Something went wrong. The pack is still sealed, so you can try again.');
    } finally {
      setBusy(false);
    }
  };

  if (hits < HITS) {
    return (
      <main className="opening">
        <FrozenPack title={words?.title ?? 'A pack for you'} to={words?.to} hits={hits} onHit={() => setHits(hits + 1)} />
        <p role="status">{['Tap the ice to crack it', 'It moved. Hit it again', 'One more'][hits]}</p>
      </main>
    );
  }

  return (
    <main className="opened">
      <div className="burst" aria-hidden="true">
        <FrozenPack title={words?.title ?? 'A pack for you'} to={words?.to} hits={HITS} />
      </div>
      <header>
        <h1>{words?.title ?? 'A pack for you'}</h1>
        {words?.note ? <blockquote>{words.note}</blockquote> : null}
      </header>
      <div className="cards">
        {cards.map(({ card, amount, objectId }, i) => (
          <Card key={objectId} id={card} amount={amount} words={words} index={i} />
        ))}
      </div>
      <section className="keep">
        {done ? (
          <>
            <h2>{done.to ? "They're yours" : 'That was a real pack'}</h2>
            <p>
              {done.to === null
                ? 'You opened it on Sui\'s test network. You were only trying it, so the cards went back in the freezer for the next visitor.'
                : 'The cards are in your wallet on Sui\'s test network, and you paid no fee.'}
            </p>
            <div className="row">
              <a className="button" href={done.to ? explorer.account(done.to) : explorer.tx(done.digest)} target="_blank" rel="noreferrer">
                {done.to ? 'See the cards on Sui' : 'See it on Sui'}
              </a>
              <a className="button quiet" href="/">
                Make a pack for someone
              </a>
            </div>
          </>
        ) : (
          <>
            <h2>Keep the cards</h2>
            <p>They're play money on Sui's test network. There's no fee to pay.</p>
            <div className="ways">
              {setup ? (
                <Suspense fallback={<p role="status">Loading sign-in…</p>}>
                  <Wallets setup={setup} busy={busy} onPick={(to) => void keep(to)} />
                </Suspense>
              ) : null}
              <button type="button" className="button quiet" disabled={busy} onClick={() => void keep(null)}>
                Just try it, no sign-in
              </button>
            </div>
            {busy ? <p role="status">Handing over your cards…</p> : null}
            {problem ? <p className="problem" role="alert">{problem}</p> : null}
          </>
        )}
      </section>
    </main>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <main className="notice">
      <h1>{title}</h1>
      <p className="lede">{text}</p>
      {children ?? (
        <a className="button" href="/">
          Make your own pack
        </a>
      )}
    </main>
  );
}
