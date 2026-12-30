import { NETWORK, makeClient } from '../chain/config.js';
import { askerFrom, buildPack } from './builder.js';
import { PackDesk } from './packs.js';
import { json, post } from './http.js';
import { limits } from './limits.js';
import { readSettings } from './treasury.js';

let desk: PackDesk | null = null;
const packs = (): PackDesk => (desk ??= new PackDesk(makeClient(), readSettings(process.env)));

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
        ai: Boolean(askerFrom(process.env)),
        google: ENOKI_PUBLIC_KEY && GOOGLE_CLIENT_ID ? { enokiKey: ENOKI_PUBLIC_KEY, clientId: GOOGLE_CLIENT_ID } : null,
      });
    },
  },
  build: {
    method: 'POST',
    handle: post(async ({ ask }, who) => {
      limits.build.take(who);
      // Past the day's share of AI packs, senders get ready-made ones instead of an error.
      const askAi = askerFrom(process.env);
      return buildPack(ask, askAi && limits.ai.allows(who) ? askAi : null);
    }),
  },
  send: {
    method: 'POST',
    handle: post(async (body, who) => {
      limits.send.take(who);
      return packs().send(body);
    }),
  },
  'play-money': {
    method: 'POST',
    handle: post(async (body, who) => {
      limits.send.take(who);
      return packs().playMoney(body);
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
