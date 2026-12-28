import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLines } from '../shared/allocate.js';
import { CATALOG, LIMITS } from '../shared/catalog.js';
import { MAX_ASK, askOrbio, askerFrom, buildPack, packFromPlan, packFromShelf, type Plan } from '../server/builder.js';
import { Refusal } from '../server/http.js';

const plan = (over: Partial<Plan> = {}): Plan => ({
  can_make: true,
  problem: '',
  to: 'Tobi',
  title: 'Birthday blizzard',
  note: 'Happy birthday! Something small to play with.',
  budget_dollars: 5,
  cards: [
    { id: 'stake', weight: 60, why: 'It earns a little while you hold it.' },
    { id: 'lofi', weight: 40, why: 'Because you never say no to a yeti.' },
  ],
  ...over,
});

describe('packFromPlan', () => {
  it('turns a plan into cards inside the budget', () => {
    const pack = packFromPlan(plan());
    expect(pack.by).toBe('ai');
    expect(pack.words.to).toBe('Tobi');
    expect(pack.totalCents).toBeLessThanOrEqual(500);
    expect(checkLines(pack.cards)).toHaveLength(2);
  });

  it.each([1, 7, 10, 11, 5_000, 1e12, -20, 0])('holds a budget of $%s inside the limits', (budget_dollars) => {
    expect(packFromPlan(plan({ budget_dollars })).totalCents).toBeLessThanOrEqual(LIMITS.maxCents);
  });

  it('tidies repeated cards and sizes that drift out of range', () => {
    const pack = packFromPlan(plan({ cards: [{ id: 'dollar', weight: 900, why: 'a' }, { id: 'dollar', weight: 5, why: 'b' }, { id: 'lofi', weight: -3, why: 'c' }] }));
    expect(pack.cards.map(({ id }) => id)).toEqual(['dollar', 'lofi']);
    expect(pack.words.why.dollar).toBe('a');
  });

  it('refuses a card that is not on the list, even if the AI returns one', () => {
    expect(() => packFromPlan(plan({ cards: [{ id: 'btc' as never, weight: 50, why: '' }] }))).toThrow('approved list');
  });

  it('never repeats a promise the AI makes', () => {
    const pack = packFromPlan(plan({ note: 'This will moon, guaranteed!', cards: [{ id: 'stake', weight: 50, why: 'Risk-free yield' }] }));
    expect(pack.words.note).toBe('');
    expect(pack.words.why.stake).toBeUndefined();
  });

  it('passes on why it cannot help', () => {
    expect(() => packFromPlan(plan({ can_make: false, problem: 'I only build gift packs.' }))).toThrow('I only build gift packs.');
  });
});

describe('packFromShelf', () => {
  it.each([
    ['my mum, she is nervous about crypto, $4', ['stake', 'dollar']],
    ['Kola is a degen who loves memes', ['lofi', 'stake']],
    ['a colleague', ['stake', 'dollar', 'lofi']],
  ])('reads "%s"', (ask, ids) => {
    const pack = packFromShelf(ask);
    expect(pack.cards.map(({ id }) => id)).toEqual(ids);
    expect(pack.by).toBe('shelf');
    checkLines(pack.cards);
  });

  it('works for every budget', () => {
    for (let dollars = 0; dollars <= 50; dollars++) {
      for (const mood of ['calm', 'degen', 'someone']) expect(packFromShelf(`${mood} $${dollars}`).totalCents).toBeLessThanOrEqual(LIMITS.maxCents);
    }
  });
});

describe('buildPack', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it('asks the AI once and uses its plan', async () => {
    const ask = vi.fn(async () => plan());
    expect((await buildPack('  a gift   for Tobi ', ask)).by).toBe('ai');
    expect(ask).toHaveBeenCalledExactlyOnceWith('a gift for Tobi');
  });

  it('falls back to a ready-made pack when the AI fails', async () => {
    expect((await buildPack('a gift for Tobi', async () => Promise.reject(new Error('out of credit')))).by).toBe('shelf');
    expect((await buildPack('a gift for Tobi', async () => plan({ cards: [] }))).by).toBe('shelf');
    expect((await buildPack('a gift for Tobi', null)).by).toBe('shelf');
  });

  it("doesn't hide the AI's no behind a ready-made pack", async () => {
    await expect(buildPack('write my essay', async () => plan({ can_make: false, problem: 'Gifts only.' }))).rejects.toThrow(Refusal);
  });

  it.each([undefined, null, 42, '', '  ', 'a'.repeat(MAX_ASK + 1), {}])('refuses %j before asking the AI', async (ask) => {
    const askAi = vi.fn();
    await expect(buildPack(ask, askAi)).rejects.toThrow(Refusal);
    expect(askAi).not.toHaveBeenCalled();
  });
});

describe('asking a model on Orbio', () => {
  const reply = (over: object = {}) => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'some/model',
    content: [{ type: 'text', text: JSON.stringify(plan()) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1, cost: 0.001 },
    ...over,
  });
  const orbio = (body: object, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } }));

  afterEach(() => void vi.unstubAllEnvs());

  it('sends the sentence, the model and the format to Orbio with only the Orbio key', async () => {
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'someone-elses-token');
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://elsewhere.example');
    const fetch = orbio(reply());
    expect(await askOrbio('sk-orbio-test', 'some/model', { fetch })('a gift for Tobi')).toEqual(plan());
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe('https://api.orbio.so/api/v1/messages');
    const headers = new Headers(init!.headers);
    expect(headers.get('authorization')).toBe('Bearer sk-orbio-test');
    expect([...headers.values()].join()).not.toContain('someone-elses-token');
    const body = JSON.parse(String(init!.body));
    expect(body.model).toBe('some/model');
    expect(body.messages[0].content).toContain('a gift for Tobi');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body).not.toHaveProperty('fallbacks');
  });

  it('gives a ready-made pack when Orbio is out of credit or answers badly', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = [
      orbio({ error: { code: 'insufficient_quota', message: 'Balance is empty' } }, 402),
      orbio(reply({ content: [{ type: 'text', text: 'Sure! Here is a pack' }] })),
      orbio(reply({ stop_reason: 'max_tokens' })),
    ];
    for (const fetch of bad) {
      expect((await buildPack('a gift for Tobi', askOrbio('sk-orbio-test', 'some/model', { fetch }))).by).toBe('shelf');
      expect(fetch).toHaveBeenCalledOnce();
    }
    vi.restoreAllMocks();
  });

  it('says no when the model declines', async () => {
    const ask = askOrbio('sk-orbio-test', 'some/model', { fetch: orbio(reply({ content: [], stop_reason: 'refusal' })) });
    await expect(buildPack('a gift for Tobi', ask)).rejects.toThrow(Refusal);
  });

  it('needs both settings', () => {
    expect(askerFrom({ ORBIO_API_KEY: 'k' })).toBeNull();
    expect(askerFrom({ ORBIO_MODEL: 'm' })).toBeNull();
    expect(askerFrom({ ORBIO_API_KEY: ' ', ORBIO_MODEL: 'm' })).toBeNull();
    expect(askerFrom({ ORBIO_API_KEY: 'k', ORBIO_MODEL: 'm' })).toBeTypeOf('function');
  });
});

it('every card explains its own risk', () => {
  for (const { what, riskNote } of Object.values(CATALOG)) {
    expect(what.length).toBeGreaterThan(20);
    expect(riskNote.length).toBeGreaterThan(20);
  }
});
