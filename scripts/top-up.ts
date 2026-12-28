/**
 * Fills the play wallet with free test SUI. Only its address is needed, because
 * the faucet pays straight into the balance that packs are sent from.
 *
 *   PLAY_WALLET=0x... npm run top-up            adds 5 test SUI
 *   PLAY_WALLET=0x... KEEP=20 npm run top-up    fills it up to 20, or does nothing
 */
import { isValidSuiAddress } from '@mysten/sui/utils';
import { makeClient } from '../chain/config.js';
import { balances, say, sui, topUp } from './lib.js';

const owner = process.env.PLAY_WALLET?.trim() ?? '';
if (!isValidSuiAddress(owner)) throw new Error("Set PLAY_WALLET to the play wallet's address.");

const SUI_UNIT = 1_000_000_000n;
const keep = process.env.KEEP?.trim() || null;
if (keep !== null && !/^[1-9]\d?$/.test(keep)) throw new Error('KEEP is a whole number of SUI from 1 to 99.');

const client = makeClient();
const before = await balances(client, owner);
await topUp(client, owner, keep ? BigInt(keep) * SUI_UNIT : before.total + 5n * SUI_UNIT);
const { shared, coins } = await balances(client, owner);
say(`The play wallet can now spend ${sui(shared)}.${coins > 0n ? ` Another ${sui(coins)} sits in loose coins.` : ''}`);
// The faucet sometimes says no for a while. That only matters once packs are about to pause,
// and then a failed run is what makes GitHub send an email.
if (shared < 4n * SUI_UNIT) throw new Error('The play wallet is nearly empty and the faucet did not refill it.');
