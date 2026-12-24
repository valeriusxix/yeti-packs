import { PackError } from '../shared/allocate.js';

/** A problem we can explain to the person in plain words. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const MAX_BODY = 8_000;

/** The network's rehearsal says this transaction would fail, so it was never sent. */
export class Unworkable extends Error {}

/** Wraps a handler: only same-site JSON posts get in, and only safe messages get out. */
export function post(handle: (body: Record<string, unknown>, who: string) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    try {
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Refusal(415, 'Send JSON.');
      const site = request.headers.get('sec-fetch-site');
      if (site && site !== 'same-origin' && site !== 'none') throw new Refusal(403, 'Open the site to do that.');
      const text = await request.text();
      if (text.length > MAX_BODY) throw new Refusal(413, 'That is too long.');
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Refusal(400, 'That request was damaged. Please try again.');
      }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refusal(400, 'That request was damaged. Please try again.');
      return json(await handle(body as Record<string, unknown>, visitor(request)));
    } catch (error) {
      if (error instanceof Refusal) return json({ error: error.message }, error.status);
      if (error instanceof Unworkable) return json({ error: 'That pack changed a moment ago. Refresh the page and try again.' }, 409);
      if (error instanceof PackError) return json({ error: error.message }, 400);
      console.error(error);
      return json({ error: 'Something went wrong on our side. Please try again in a moment.' }, 500);
    }
  };
}

/** Vercel sets x-real-ip itself, so a visitor can't choose it. */
const visitor = (request: Request): string => request.headers.get('x-real-ip') ?? 'local';
