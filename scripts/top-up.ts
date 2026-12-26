/**
 * Fills the play wallet with free test SUI. Only its address is needed, because
 * the faucet pays straight into the balance that packs are sent from.
 *
 *   PLAY_WALLET=0x... npm run top-up
 */
import { isValidSuiAddress } from '@mysten/sui/utils';
import { makeClient } from '../chain/config.js';
import { balances, say, sui, topUp } from './lib.js';

const owner = process.env.PLAY_WALLET?.trim() ?? '';
if (!isValidSuiAddress(owner)) throw new Error("Set PLAY_WALLET to the play wallet's address.");

const client = makeClient();
const before = await balances(client, owner);
await topUp(client, owner, before.total + 5_000_000_000n);
const { shared, coins } = await balances(client, owner);
say(`The play wallet can now spend ${sui(shared)}.${coins > 0n ? ` Another ${sui(coins)} sits in loose coins.` : ''}`);
