import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CATALOG, LIMITS, formatCents } from '../../shared/catalog.js';
import { makeGiftUrl } from '../../shared/link.js';
import { WORD_LIMITS, cleanWords } from '../../shared/words.js';
import { Card } from '../Card.js';
import { FrozenPack, HITS } from '../FrozenPack.js';
import { api, getSetup, type DraftPack, type Setup } from '../lib/api.js';
import { lookInside, newGiftKey } from '../lib/gift.js';
import { keepPack, type SentPack } from '../lib/shelf.js';

const EXAMPLES = [
  'Tobi turns 22 today. Loves memes, has never touched crypto. $5',
  'A calm starter pack for my mum, she asks what staking is',
  'My gym buddy Ada, she likes a bit of risk',
];

type Stage = { at: 'asking' } | { at: 'draft'; draft: DraftPack; note: string } | { at: 'sent'; pack: SentPack; kept: boolean };

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.');

export function Make() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [ask, setAsk] = useState('');
  const [stage, setStage] = useState<Stage>({ at: 'asking' });
  const [busy, setBusy] = useState<'' | 'build' | 'send' | 'sample'>('');
  const [problem, setProblem] = useState('');
  const [toy, setToy] = useState(0);
  const cards = useRef<HTMLElement>(null);
  const draft = stage.at === 'draft' ? stage.draft : null;

  useEffect(() => {
    if (!draft) return;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    cards.current?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [draft]);

  useEffect(() => {
    getSetup().then(setSetup, () => {});
  }, []);

  const run = async (what: typeof busy, job: () => Promise<void>) => {
    setProblem('');
    setBusy(what);
    try {
      await job();
    } catch (error) {
      setProblem(message(error));
    } finally {
      setBusy('');
    }
  };

  const build = (event?: FormEvent) => {
    event?.preventDefault();
    void run('build', async () => {
      const draft = await api.build(ask);
      setStage({ at: 'draft', draft, note: draft.words.note });
    });
  };

  const send = (draft: DraftPack, note: string) =>
    run('send', async () => {
      const { secret, link } = newGiftKey();
      const words = cleanWords({ ...draft.words, note });
      const { receipt } = await api.send(link, draft.cards).catch(async (error) => {
        // The answer can get lost after the pack was made. The chain knows.
        const pack = await lookInside(link).catch(() => null);
        if (pack?.state === 'sealed') return { receipt: '' };
        throw error;
      });
      const pack: SentPack = { link, url: makeGiftUrl(window.location.origin, secret, words), words, cards: draft.cards, receipt, sentAt: Date.now() };
      setStage({ at: 'sent', pack, kept: keepPack(pack) });
    });

  const sample = () =>
    run('sample', async () => {
      const { secret, words } = await api.sample();
      window.location.assign(makeGiftUrl(window.location.origin, Uint8Array.from(atob(secret), (char) => char.charCodeAt(0)), words));
    });

  if (stage.at === 'sent') return <Sent pack={stage.pack} kept={stage.kept} onAgain={() => (setAsk(''), setStage({ at: 'asking' }))} />;

  return (
    <main className="make">
      <section className="ask">
        <h1>Freeze a friend a pack of crypto cards</h1>
        <p className="lede">Say who it's for. The AI picks the cards and explains each one, and your friend cracks the ice to open them.</p>
        <form onSubmit={build}>
          <label htmlFor="ask">Who is it for, and what are they like?</label>
          <textarea id="ask" rows={3} maxLength={280} value={ask} onChange={(event) => setAsk(event.target.value)} placeholder={EXAMPLES[0]} required minLength={3} />
          <div className="row">
            <button className="button" disabled={busy !== '' || ask.trim().length < 3}>
              {busy === 'build' ? 'Picking cards…' : stage.at === 'draft' ? 'Build it again' : 'Build the pack'}
            </button>
            <span className="hint">Up to {formatCents(LIMITS.maxCents)} of play money</span>
          </div>
        </form>
        {stage.at === 'asking' ? (
          <ul className="examples" aria-label="Examples">
            {EXAMPLES.map((text) => (
              <li key={text}>
                <button type="button" onClick={() => setAsk(text)}>
                  {text}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {problem ? <p className="problem" role="alert">{problem}</p> : null}
      </section>

      {draft ? (
        <aside className="show filling">
          <FrozenPack title={draft.words.title} to={draft.words.to} hits={0} />
        </aside>
      ) : (
        <aside className="show">
          {toy < HITS ? (
            <FrozenPack title="First snowfall" hits={toy} onHit={() => setToy(toy + 1)} />
          ) : (
            <div className="peek">
              <div className="burst" aria-hidden="true">
                <FrozenPack title="First snowfall" hits={HITS} />
              </div>
              <Card id="stake" amount={1_000_000_000n} words={null} />
            </div>
          )}
          <p className="hint" role="status">
            {['Tap the ice to crack it.', 'It moved. Hit it again.', 'One more.'][toy] ?? 'That card is only an example. A sample pack puts real test cards in your hands.'}
          </p>
          <button type="button" className="button quiet" onClick={sample} disabled={busy !== '' || setup?.open === false}>
            {busy === 'sample' ? 'Freezing one for you…' : 'Open a sample pack'}
          </button>
        </aside>
      )}

      {stage.at === 'draft' ? (
        <section className="draft" aria-live="polite" ref={cards}>
          <header>
            <h2>{stage.draft.words.title}</h2>
            {stage.draft.by === 'shelf' ? <p className="hint">The AI is resting, so this is one of our ready-made packs.</p> : null}
          </header>
          <div className="cards">
            {stage.draft.cards.map(({ id, steps }, i) => (
              <Card key={id} id={id} amount={CATALOG[id].step * BigInt(steps)} words={stage.draft.words} index={i} />
            ))}
          </div>
          <div className="wrap-up">
            <label htmlFor="note">Your note{stage.draft.words.to ? ` to ${stage.draft.words.to}` : ''}</label>
            <textarea id="note" rows={3} maxLength={WORD_LIMITS.note} value={stage.note} onChange={(event) => setStage({ ...stage, note: event.target.value })} />
            <button type="button" className="button" disabled={busy !== '' || setup?.open === false} onClick={() => send(stage.draft, stage.note)}>
              {busy === 'send' ? 'Freezing…' : 'Freeze it and get the link'}
            </button>
            <p className="hint">
              {setup?.open === false
                ? "Sending isn't switched on yet."
                : `Worth ${formatCents(stage.draft.totalCents)} at our pretend prices. The app's test wallet pays, so it costs you nothing.`}
            </p>
          </div>
        </section>
      ) : null}
    </main>
  );
}

function Sent({ pack, kept, onAgain }: { pack: SentPack; kept: boolean; onAgain: () => void }) {
  const [copied, setCopied] = useState(false);
  const share = typeof navigator !== 'undefined' && 'share' in navigator;
  const text = `${pack.words.to ? `${pack.words.to}, I` : 'I'} froze you a pack. Crack the ice to open it.`;
  return (
    <main className="sent">
      <FrozenPack title={pack.words.title} to={pack.words.to} hits={0} />
      <section>
        <h1>It's frozen and ready to send</h1>
        <p className="lede">Send this link to one person. Whoever opens it first keeps the cards.</p>
        <div className="link-box">
          <input readOnly value={pack.url} aria-label="Gift link" onFocus={(event) => event.target.select()} />
          <button
            type="button"
            className="button"
            onClick={() =>
              navigator.clipboard.writeText(pack.url).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <div className="row">
          {share ? (
            <button type="button" className="button quiet" onClick={() => void navigator.share({ title: 'A Yeti Pack for you', text, url: pack.url }).catch(() => {})}>
              Share
            </button>
          ) : null}
          <button type="button" className="button quiet" onClick={onAgain}>
            Make another
          </button>
        </div>
        <p className="hint">
          {kept && pack.receipt
            ? 'Changed your mind? You can take it back from My packs until it is opened. That only works in this browser.'
            : kept
              ? "The connection dropped while we made it, so the pack is ready but can't be taken back. Copy the link now."
            : "This browser won't let us save the pack, so copy the link now. You won't be able to take it back later."}
        </p>
      </section>
    </main>
  );
}
