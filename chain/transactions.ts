import { Transaction, type TransactionObjectArgument } from '@mysten/sui/transactions';
import type { Line } from '../shared/allocate.js';
import { CATALOG, type CardId } from '../shared/catalog.js';
import { GIFT_BAG, STAKED_SUI, SUI, cardType, playCoin, positionType, type CardPackage } from './config.js';

const bag = (name: string) => `${GIFT_BAG.packageId}::zk_bag::${name}` as const;

/** Every transaction is paid for by the play wallet, from its balance rather
 * than from a coin, so many people can use the app at the same moment. */
function paidBy(payer: string, sender = payer): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  tx.setGasOwner(payer);
  tx.setGasPayment([]);
  return tx;
}

/** Takes an amount out of the sender's balance as a coin. */
const take = (tx: Transaction, type: string, amount: bigint): TransactionObjectArgument =>
  tx.moveCall({
    target: '0x2::coin::redeem_funds',
    typeArguments: [type],
    arguments: [tx.withdrawal({ amount, type })],
  });

const stake = (tx: Transaction, coin: TransactionObjectArgument, validator: string): TransactionObjectArgument =>
  tx.moveCall({
    target: '0x3::sui_system::request_add_stake_non_entry',
    arguments: [tx.object('0x5'), coin, tx.pure.address(validator)],
  });

/** Passes test SUI from one wallet's balance to another's. */
export function buildPass({ from, to, amount }: { from: string; to: string; amount: bigint }): Transaction {
  const tx = paidBy(from);
  tx.moveCall({ target: '0x2::coin::send_funds', typeArguments: [SUI], arguments: [take(tx, SUI, amount), tx.pure.address(to)] });
  return tx;
}

export interface SendOptions {
  /** The play wallet. It fills the pack, pays the fee and can take the pack back. */
  from: string;
  /** The address whose key travels in the link. */
  link: string;
  validator: string;
  lines: readonly Line[];
  pkg: CardPackage;
}

/** Fills a gift bag with cards. */
export function buildSend({ from, link, validator, lines, pkg }: SendOptions): Transaction {
  const tx = paidBy(from);
  const store = tx.object(GIFT_BAG.storeId);
  tx.moveCall({ target: bag('new'), arguments: [store, tx.pure.address(link)] });
  for (const { id, amount } of lines) {
    const position = id === 'stake' ? stake(tx, take(tx, SUI, amount), validator) : take(tx, playCoin(pkg, id), amount);
    const card = tx.moveCall({
      target: `${pkg.packageId}::position_card::wrap`,
      typeArguments: [positionType(pkg, id)],
      arguments: [tx.pure.string(id), tx.pure.string(CATALOG[id].name), position],
    });
    tx.moveCall({ target: bag('add'), typeArguments: [cardType(pkg, id)], arguments: [store, tx.pure.address(link), card] });
  }
  return tx;
}

/** The same trip with bare staked SUI and a coin, for testing before our own package exists. */
export function buildPlainSend(o: Omit<SendOptions, 'lines' | 'pkg'> & { stakeAmount: bigint; coinAmount: bigint }): Transaction {
  const tx = paidBy(o.from);
  const store = tx.object(GIFT_BAG.storeId);
  const link = tx.pure.address(o.link);
  tx.moveCall({ target: bag('new'), arguments: [store, link] });
  const staked = stake(tx, take(tx, SUI, o.stakeAmount), o.validator);
  tx.moveCall({ target: bag('add'), typeArguments: [STAKED_SUI], arguments: [store, link, staked] });
  tx.moveCall({ target: bag('add'), typeArguments: [`0x2::coin::Coin<${SUI}>`], arguments: [store, link, take(tx, SUI, o.coinAmount)] });
  return tx;
}

export interface BagItem {
  objectId: string;
  version: string;
  digest: string;
  type: string;
}

/** Takes everything out of an opened bag and hands it to `settle`. */
function emptyBag(tx: Transaction, items: readonly BagItem[], opened: TransactionObjectArgument[], settle: (objects: TransactionObjectArgument[]) => void): Transaction {
  const [contents, proof] = opened as [TransactionObjectArgument, TransactionObjectArgument];
  const objects = items.map(({ type, objectId, version, digest }) =>
    tx.moveCall({
      target: bag('claim'),
      typeArguments: [type],
      arguments: [contents, proof, tx.object(tx.receivingRef({ objectId, version, digest }))],
    }),
  );
  settle(objects);
  tx.moveCall({ target: bag('finalize'), arguments: [contents, proof] });
  return tx;
}

/** Takes a card apart, ends any staking and puts what was inside back into the play wallet's balance. */
function refill(tx: Transaction, card: TransactionObjectArgument, id: CardId, pkg: CardPackage, wallet: string): void {
  const position = tx.moveCall({ target: `${pkg.packageId}::position_card::unwrap`, typeArguments: [positionType(pkg, id)], arguments: [card] });
  const type = id === 'stake' ? SUI : playCoin(pkg, id);
  const coin =
    id === 'stake'
      ? tx.moveCall({
          target: '0x2::coin::from_balance',
          typeArguments: [SUI],
          arguments: [tx.moveCall({ target: '0x3::sui_system::request_withdraw_stake_non_entry', arguments: [tx.object('0x5'), position] })],
        })
      : position;
  tx.moveCall({ target: '0x2::coin::send_funds', typeArguments: [type], arguments: [coin, tx.pure.address(wallet)] });
}

export interface CardItem extends BagItem {
  card: CardId;
}

/** Opens a pack: signed with the key in the link, delivered to the friend. */
export function buildClaim(o: { link: string; payer: string; to: string; items: readonly BagItem[] }): Transaction {
  const tx = paidBy(o.payer, o.link);
  const opened = tx.moveCall({ target: bag('init_claim'), arguments: [tx.object(GIFT_BAG.storeId)] });
  return emptyBag(tx, o.items, [opened[0]!, opened[1]!], (objects) => tx.transferObjects(objects, o.to));
}

/** Opens a pack for a visitor who is only trying it: the contents go back to the play wallet for the next one. */
export function buildTrial(o: { link: string; payer: string; items: readonly CardItem[]; pkg: CardPackage }): Transaction {
  const tx = paidBy(o.payer, o.link);
  const opened = tx.moveCall({ target: bag('init_claim'), arguments: [tx.object(GIFT_BAG.storeId)] });
  return emptyBag(tx, o.items, [opened[0]!, opened[1]!], (objects) => objects.forEach((object, i) => refill(tx, object, o.items[i]!.card, o.pkg, o.payer)));
}

/** Takes an unopened pack back into the wallet that sent it. With `pkg`, the cards are taken apart so the play wallet can use the money again. */
export function buildTakeBack(o: { from: string; payer?: string; link: string } & ({ items: readonly CardItem[]; pkg: CardPackage } | { items: readonly BagItem[]; pkg?: undefined })): Transaction {
  const tx = paidBy(o.payer ?? o.from, o.from);
  const opened = tx.moveCall({ target: bag('reclaim'), arguments: [tx.object(GIFT_BAG.storeId), tx.pure.address(o.link)] });
  return emptyBag(tx, o.items, [opened[0]!, opened[1]!], (objects) => {
    if (o.pkg) objects.forEach((object, i) => refill(tx, object, o.items[i]!.card, o.pkg, o.from));
    else tx.transferObjects(objects, o.from);
  });
}
