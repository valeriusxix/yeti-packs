/**
 * Fills the play wallet with free test SUI. The faucet pays a throwaway wallet,
 * which passes it on, so only the play wallet's address is needed.
 *
 *   PLAY_WALLET=0x... npm run top-up
 */
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { isValidSuiAddress } from '@mysten/sui/utils';
import { makeClient } from '../chain/config.js';
import { balances, pool, say, sui, topUp } from './lib.js';

const owner = process.env.PLAY_WALLET?.trim() ?? '';
if (!isValidSuiAddress(owner)) throw new Error("Set PLAY_WALLET to the play wallet's address.");

const client = makeClient();
const key = Ed25519Keypair.generate();
await topUp(client, key.toSuiAddress(), 5_000_000_000n);
await pool(client, key, 10_000_000n, owner);
say(`The play wallet can now spend ${sui((await balances(client, owner)).shared)}.`);
