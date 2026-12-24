/**
 * Publishes the card package to Sui's test network from the play wallet, then
 * mints the play dollars and play LOFI that packs are filled with.
 *
 *   sui move build --path move/yeti_packs --dump-bytecode-as-base64 > build.json
 *   npm run publish-cards -- build.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Transaction } from '@mysten/sui/transactions';
import { makeClient, playCoin, positionType } from '../chain/config.js';
import { CATALOG, type CardId } from '../shared/catalog.js';
import { balances, loadWallet, pool, run, say, topUp } from './lib.js';

const PACKS_WORTH = 10_000n; // enough play coins for ten thousand of the biggest packs

const file = process.argv[2];
if (!file) throw new Error('Give the path of the build output.');
const text = readFileSync(file, 'utf8');
const build = JSON.parse(text.slice(text.indexOf('{"modules"'))) as { modules: string[]; dependencies: string[] };

const client = makeClient();
const { key, throwaway } = loadWallet();
if (throwaway && !process.env.PRACTICE) throw new Error('Set TREASURY_KEY first: whoever publishes keeps the right to mint play coins.');
const owner = key.toSuiAddress();
await topUp(client, owner, throwaway ? 4_000_000_000n : 1_000_000_000n);
await pool(client, key);

const publish = new Transaction();
const upgradeCap = publish.publish(build);
publish.transferObjects([upgradeCap], owner);
const published = await run(client, key, publish, 'Published the card package');
const packageId = published.effects.changedObjects.find(({ outputState }) => outputState === 'PackageWrite')?.objectId;
if (!packageId) throw new Error('No package came out of that transaction');
const pkg = { packageId };
say(`Card package: \`${packageId}\``);

const mint = new Transaction();
for (const id of ['dollar', 'lofi'] as const) {
  const type = playCoin(pkg, id);
  const cap = Object.entries(published.objectTypes).find(([, name]) => name.includes('::coin::TreasuryCap<') && name.includes(type.slice(-20)))?.[0];
  if (!cap) throw new Error(`No mint right found for ${CATALOG[id].name}`);
  const { step, maxSteps } = CATALOG[id];
  const coin = mint.moveCall({ target: '0x2::coin::mint', typeArguments: [type], arguments: [mint.object(cap), mint.pure.u64(step * BigInt(maxSteps) * PACKS_WORTH)] });
  mint.moveCall({ target: '0x2::coin::send_funds', typeArguments: [type], arguments: [coin, mint.pure.address(owner)] });
}
await run(client, key, mint, 'Minted the play coins');
for (const id of ['dollar', 'lofi'] as const) {
  const { shared } = await balances(client, owner, playCoin(pkg, id));
  if (shared === 0n) throw new Error(`${CATALOG[id].name} never reached the play wallet`);
}

const LOOKS: Record<CardId, string> = {
  stake: 'SUI that earns while you hold it. On the test network, with no value.',
  dollar: 'A stand-in for a digital dollar. Test money with no value.',
  lofi: 'A stand-in for a memecoin. Test money with no value.',
};
const publisher = Object.entries(published.objectTypes).find(([, name]) => name.endsWith('::package::Publisher'))?.[0];
if (!publisher) throw new Error('No publisher object came out of that transaction');
const looks = new Transaction();
for (const [id, text] of Object.entries(LOOKS) as [CardId, string][]) {
  looks.moveCall({
    target: `${packageId}::position_card::show`,
    typeArguments: [positionType(pkg, id)],
    arguments: [looks.object('0xd'), looks.object(publisher), looks.pure.string(id), looks.pure.string(CATALOG[id].name), looks.pure.string(text)],
  });
}
await run(client, key, looks, 'Set how the cards look in wallets');

writeFileSync('deployment.json', `${JSON.stringify({ network: 'testnet', packageId, playWallet: owner }, null, 2)}\n`);
if (process.env.GITHUB_ENV) {
  writeFileSync(process.env.GITHUB_ENV, `CARD_PACKAGE=${packageId}\n`, { flag: 'a' });
  if (throwaway) {
    // The next step of a practice run needs the same throwaway wallet.
    console.log(`::add-mask::${key.getSecretKey()}`);
    writeFileSync(process.env.GITHUB_ENV, `TREASURY_KEY=${key.getSecretKey()}\n`, { flag: 'a' });
  }
}
