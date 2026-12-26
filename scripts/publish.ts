/**
 * Publishes the card package to Sui's test network and mints the play dollars
 * and play LOFI that packs are filled with. A throwaway wallet does the work and
 * hands everything to the play wallet, so only that wallet's address is needed.
 *
 *   sui move build --path move/yeti_packs --dump-bytecode-as-base64 > build.json
 *   PLAY_WALLET=0x... npm run publish-cards -- build.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress } from '@mysten/sui/utils';
import { makeClient, playCoin, positionType } from '../chain/config.js';
import { buildPass } from '../chain/transactions.js';
import { CATALOG, type CardId } from '../shared/catalog.js';
import { balances, pool, run, say, sui, topUp } from './lib.js';

const PACKS_WORTH = 10_000n; // enough play coins for ten thousand of the biggest packs

const file = process.argv[2];
if (!file) throw new Error('Give the path of the build output.');
const text = readFileSync(file, 'utf8');
const build = JSON.parse(text.slice(text.indexOf('{"modules"'))) as { modules: string[]; dependencies: string[] };

const client = makeClient();
const key = Ed25519Keypair.generate();
/** A practice run makes up its own play wallet too. */
const practice = process.env.PRACTICE ? Ed25519Keypair.generate() : null;
const owner = practice?.toSuiAddress() ?? process.env.PLAY_WALLET?.trim() ?? '';
if (!isValidSuiAddress(owner)) throw new Error("Set PLAY_WALLET to the play wallet's address.");
await topUp(client, key.toSuiAddress(), 2_000_000_000n); // publishing costs a little over 1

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
  mint.transferObjects([cap], owner);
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
looks.transferObjects([publisher], owner);
const looked = await run(client, key, looks, 'Set how the cards look in wallets');

const caps = Object.entries(looked.objectTypes).flatMap(([id, name]) => (name.includes('::display_registry::DisplayCap<') ? [id] : []));
const handOver = new Transaction();
handOver.transferObjects(caps.map((id) => handOver.object(id)), owner);
await run(client, key, handOver, 'Gave the play wallet the right to change them');
await pool(client, key);
const left = (await balances(client, key.toSuiAddress())).shared - 50_000_000n;
if (left > 0n) await run(client, key, buildPass({ from: key.toSuiAddress(), to: owner, amount: left }), `Passed the remaining ${sui(left)} to the play wallet`);

writeFileSync('deployment.json', `${JSON.stringify({ network: 'testnet', packageId, playWallet: owner }, null, 2)}\n`);
if (process.env.GITHUB_ENV) {
  writeFileSync(process.env.GITHUB_ENV, `CARD_PACKAGE=${packageId}\n`, { flag: 'a' });
  if (practice) {
    // The next step of a practice run opens and sends packs with the same play wallet.
    console.log(`::add-mask::${practice.getSecretKey()}`);
    writeFileSync(process.env.GITHUB_ENV, `TREASURY_KEY=${practice.getSecretKey()}\n`, { flag: 'a' });
  }
}
