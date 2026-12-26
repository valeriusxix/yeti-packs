/**
 * Says in the deploy log whether the site is ready to send packs: which play
 * wallet the saved key opens and what it holds. It never prints the key and
 * never stops a deploy.
 */
import { makeClient, playCoin } from '../chain/config.js';
import { CATALOG } from '../shared/catalog.js';
import { RESERVE, readWallet } from '../server/treasury.js';
import { balances, sui } from './lib.js';

async function check(): Promise<string> {
  const { TREASURY_KEY, CARD_PACKAGE } = process.env;
  if (!TREASURY_KEY) return 'sending is off, because TREASURY_KEY is not set.';
  const owner = readWallet(TREASURY_KEY).toSuiAddress();
  console.log(`Setup check: the saved key opens ${owner}.`);
  const client = makeClient();
  const { shared } = await balances(client, owner);
  const wallet = `the play wallet can spend ${sui(shared)}`;
  if (!CARD_PACKAGE) return `sending is off, because CARD_PACKAGE is not set; ${wallet}.`;
  const missing: string[] = shared > RESERVE ? [] : ['test SUI'];
  for (const id of ['dollar', 'lofi'] as const) {
    if ((await balances(client, owner, playCoin({ packageId: CARD_PACKAGE }, id))).shared === 0n) missing.push(CATALOG[id].name);
  }
  return missing.length ? `not ready, because the play wallet is short of ${missing.join(' and ')}.` : `ready to send; ${wallet}.`;
}

const late = new Promise<string>((resolve) => setTimeout(resolve, 20_000, 'could not reach the test network in time.').unref());
await Promise.race([check(), late]).then(
  (answer) => console.log(`Setup check: ${answer}`),
  (error) => console.log(`Setup check: ${error instanceof Error ? error.message : 'something went wrong.'}`),
);
process.exit(0);
