/**
 * Says in the deploy log whether the site is ready to send packs: which play
 * wallet the saved key opens and what it holds, and whether the AI answers. It
 * never prints a key and never stops a deploy.
 */
import { makeClient, playCoin } from '../chain/config.js';
import { CATALOG } from '../shared/catalog.js';
import { askerFrom, packFromPlan } from '../server/builder.js';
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

/** Builds one small pack, because only a real answer shows that the key, the model and the format all work. */
async function checkAi(): Promise<string> {
  const { ORBIO_API_KEY, ORBIO_MODEL } = process.env;
  const ask = askerFrom(process.env);
  if (!ask) return `the AI is off. It still needs ${ORBIO_API_KEY ? 'ORBIO_MODEL' : ORBIO_MODEL ? 'ORBIO_API_KEY' : 'ORBIO_API_KEY and ORBIO_MODEL'}.`;
  try {
    const { cards } = packFromPlan(await ask('Tobi turns 22 today, loves memes and has never touched crypto. $5'));
    return `the AI answered through Orbio and picked ${cards.map(({ id }) => id).join(', ')}.`;
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return `the AI did not answer, so senders get ready-made packs: ${why.replaceAll(ORBIO_API_KEY!.trim(), '[key]').slice(0, 300)}`;
  }
}

const within = (work: Promise<string>, ms: number, late: string) =>
  Promise.race([work, new Promise<string>((resolve) => setTimeout(resolve, ms, late).unref())]).then(
    (answer) => console.log(`Setup check: ${answer}`),
    (error) => console.log(`Setup check: ${error instanceof Error ? error.message : 'something went wrong.'}`),
  );
await Promise.all([
  within(check(), 20_000, 'could not reach the test network in time.'),
  within(checkAi(), 45_000, 'the AI took too long to answer.'),
]);
process.exit(0);
