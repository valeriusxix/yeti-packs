import { afterEach, describe, expect, it, vi } from 'vitest';
import { PackError } from '../shared/allocate.js';
import { Refusal, post } from '../server/http.js';
import { Limiter } from '../server/limits.js';

const ask = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://yeti.example/api/x', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });

afterEach(() => void vi.restoreAllMocks());

describe('post', () => {
  const echo = post(async (body, who) => ({ body, who }));

  it('hands over the body and the visitor', async () => {
    const answer = await echo(ask('{"a":1}', { 'x-real-ip': '1.2.3.4' }));
    expect(await answer.json()).toEqual({ body: { a: 1 }, who: '1.2.3.4' });
  });

  it.each([
    [ask('{"a":1}', { 'content-type': 'text/plain' }), 415],
    [ask('{"a":1}', { 'sec-fetch-site': 'cross-site' }), 403],
    [ask('nope'), 400],
    [ask('[1]'), 400],
    [ask('null'), 400],
    [ask(`"${'a'.repeat(9_000)}"`), 413],
  ])('turns away a bad request (%#)', async (request, status) => {
    expect((await echo(request)).status).toBe(status);
  });

  it('shows our own messages and hides everything else', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fail = (error: Error) => post(async () => Promise.reject(error))(ask('{}'));
    expect(await (await fail(new Refusal(410, 'Already opened.'))).json()).toEqual({ error: 'Already opened.' });
    expect((await fail(new PackError('Too big.'))).status).toBe(400);
    const hidden = await fail(new Error('suiprivkey1secret'));
    expect(hidden.status).toBe(500);
    expect(await hidden.text()).not.toContain('suiprivkey');
  });
});

describe('Limiter', () => {
  it('limits one visitor, then forgets', () => {
    let now = 0;
    const limiter = new Limiter(2, 1_000, 100, () => now);
    limiter.take('a');
    limiter.take('a');
    expect(() => limiter.take('a')).toThrow(Refusal);
    limiter.take('b');
    now = 1_001;
    limiter.take('a');
  });

  it('limits everyone together', () => {
    const limiter = new Limiter(5, 1_000, 3, () => 0);
    for (const who of ['a', 'b', 'c']) limiter.take(who);
    expect(() => limiter.take('d')).toThrow('very busy');
  });
});
