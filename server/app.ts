import { NETWORK, makeClient } from '../chain/config.js';
import { askClaude, buildPack } from './builder.js';
import { PackDesk } from './packs.js';
import { json, post } from './http.js';
import { limits } from './limits.js';
import { readSettings } from './treasury.js';

let desk: PackDesk | null = null;
const packs = (): PackDesk => (desk ??= new PackDesk(makeClient(), readSettings(process.env)));

const askAi = () => {
  const { ANTHROPIC_API_KEY, CLAUDE_MODEL } = process.env;
  return ANTHROPIC_API_KEY && CLAUDE_MODEL ? askClaude(CLAUDE_MODEL) : null;
};

export const routes: Record<string, { method: 'GET' | 'POST'; handle: (request: Request) => Promise<Response> }> = {
  /** Public settings. Nothing here is secret. */
  setup: {
    method: 'GET',
    handle: async () => {
      const { CARD_PACKAGE, TREASURY_KEY, ENOKI_PUBLIC_KEY, GOOGLE_CLIENT_ID } = process.env;
      return json({
        network: NETWORK,
        cardPackage: CARD_PACKAGE ?? null,
        open: Boolean(CARD_PACKAGE && TREASURY_KEY),
        ai: Boolean(askAi()),
        google: ENOKI_PUBLIC_KEY && GOOGLE_CLIENT_ID ? { enokiKey: ENOKI_PUBLIC_KEY, clientId: GOOGLE_CLIENT_ID } : null,
      });
    },
  },
  build: {
    method: 'POST',
    handle: post(async ({ ask }, who) => {
      limits.build.take(who);
      return buildPack(ask, askAi());
    }),
  },
  send: {
    method: 'POST',
    handle: post(async (body, who) => {
      limits.send.take(who);
      return packs().send(body);
    }),
  },
  open: {
    method: 'POST',
    handle: post(async (body, who) => {
      limits.open.take(who);
      return packs().open(body);
    }),
  },
  'take-back': {
    method: 'POST',
    handle: post(async (body, who) => {
      limits.open.take(who);
      return packs().takeBack(body);
    }),
  },
  sample: {
    method: 'POST',
    handle: post(async (_body, who) => {
      limits.send.take(who);
      return packs().sample();
    }),
  },
};
