import { bcs } from '@mysten/sui/bcs';
import { ObjectError } from '@mysten/sui/client';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeStructTag, normalizeSuiAddress } from '@mysten/sui/utils';
import { CARD_IDS, type CardId } from '../shared/catalog.js';
import { GIFT_BAG, STAKED_SUI, SUI, cardType, coinOf, type CardPackage } from './config.js';
import type { BagItem } from './transactions.js';

const Bag = bcs.struct('ZkBag', { id: bcs.Address, owner: bcs.Address, item_ids: bcs.vector(bcs.Address) });
const Coin = bcs.struct('Coin', { id: bcs.Address, balance: bcs.u64() });
const Staked = bcs.struct('StakedSui', { id: bcs.Address, pool_id: bcs.Address, stake_activation_epoch: bcs.u64(), principal: bcs.u64() });
const CoinCard = bcs.struct('Card', { id: bcs.Address, kind: bcs.string(), name: bcs.string(), position: Coin });
const StakedCard = bcs.struct('Card', { id: bcs.Address, kind: bcs.string(), name: bcs.string(), position: Staked });

export interface PackItem extends BagItem {
  /** null when the object isn't one of our cards. */
  card: CardId | null;
  amount: bigint;
  /** Staked cards start earning at this epoch. */
  activeFrom: bigint | null;
}

export type Pack = { state: 'sealed'; owner: string; items: PackItem[] } | { state: 'gone' };

/** Works out what an object is from its type on the chain, not from its name. */
export function describe(object: { type: string; content: Uint8Array }, pkg: CardPackage | null): Pick<PackItem, 'card' | 'amount' | 'activeFrom'> {
  const type = normalizeStructTag(object.type);
  if (pkg) {
    for (const id of CARD_IDS) {
      if (type !== normalizeStructTag(cardType(pkg, id))) continue;
      if (id === 'stake') {
        const { position } = StakedCard.parse(object.content);
        return { card: id, amount: BigInt(position.principal), activeFrom: BigInt(position.stake_activation_epoch) };
      }
      return { card: id, amount: BigInt(CoinCard.parse(object.content).position.balance), activeFrom: null };
    }
  }
  if (type === normalizeStructTag(STAKED_SUI)) {
    const staked = Staked.parse(object.content);
    return { card: null, amount: BigInt(staked.principal), activeFrom: BigInt(staked.stake_activation_epoch) };
  }
  if (type === normalizeStructTag(coinOf(SUI))) return { card: null, amount: BigInt(Coin.parse(object.content).balance), activeFrom: null };
  return { card: null, amount: 0n, activeFrom: null };
}

/** Reads a pack straight from the chain. "gone" means opened, taken back or never made. */
export async function readPack(client: SuiGrpcClient, link: string, pkg: CardPackage | null): Promise<Pack> {
  let field;
  try {
    ({ dynamicField: field } = await client.core.getDynamicField({
      parentId: GIFT_BAG.storeTableId,
      name: { type: 'address', bcs: bcs.Address.serialize(link).toBytes() },
    }));
  } catch (error) {
    if (error instanceof ObjectError && error.reason !== 'unknown') return { state: 'gone' };
    throw error; // a network problem is not the same as an empty pack
  }
  const { owner, item_ids } = Bag.parse(field.value.bcs);
  const { objects } = await client.core.getObjects({ objectIds: item_ids, include: { content: true } });
  const items = objects.map((object) => {
    if (object instanceof Error) throw object;
    return {
      objectId: object.objectId,
      version: object.version,
      digest: object.digest,
      type: object.type,
      ...describe({ type: object.type, content: object.content }, pkg),
    };
  });
  return { state: 'sealed', owner: normalizeSuiAddress(owner), items };
}
