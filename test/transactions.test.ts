import { bcs } from '@mysten/sui/bcs';
import { describe, expect, it } from 'vitest';
import { GIFT_BAG, STAKED_SUI, cardType } from '../chain/config.js';
import { describe as describeObject } from '../chain/read.js';
import { buildClaim, buildPlayMoney, buildSend, buildTakeBack, buildTrial, type CardItem } from '../chain/transactions.js';
import { checkLines } from '../shared/allocate.js';

const at = (digit: string) => `0x${digit.repeat(64)}`;
const [link, treasury, validator, friend] = ['2', '3', '4', '5'].map(at) as [string, string, string, string];
const pkg = { packageId: at('9') };
const lines = checkLines([
  { id: 'stake', steps: 12 },
  { id: 'dollar', steps: 150 },
  { id: 'lofi', steps: 50 },
]);
const calls = (tx: ReturnType<typeof buildSend>) =>
  tx.getData().commands.map(({ MoveCall, TransferObjects }) => (MoveCall ? `${MoveCall.module}::${MoveCall.function}` : TransferObjects ? 'transfer' : 'other'));

describe('buildSend', () => {
  const tx = buildSend({ from: treasury, link, validator, lines, pkg });
  const data = tx.getData();

  it('is sent and paid for by the play wallet, from its balance', () => {
    expect(data.sender).toBe(treasury);
    expect(data.gasData.owner).toBe(treasury);
    expect(data.gasData.payment).toEqual([]);
  });

  it('takes out exactly the checked amounts', () => {
    const taken = data.inputs.flatMap(({ FundsWithdrawal: input }) => (input ? [input] : []));
    expect(taken.map(({ reservation }) => reservation.MaxAmountU64)).toEqual(['1200000000', '1500000', '50000000000']);
    expect(taken.every(({ withdrawFrom }) => withdrawFrom.$kind === 'Sender')).toBe(true);
  });

  it('makes one bag and one card for each line', () => {
    expect(calls(tx)).toEqual([
      'zk_bag::new',
      'coin::redeem_funds',
      'sui_system::request_add_stake_non_entry',
      'position_card::wrap',
      'zk_bag::add',
      'coin::redeem_funds',
      'position_card::wrap',
      'zk_bag::add',
      'coin::redeem_funds',
      'position_card::wrap',
      'zk_bag::add',
    ]);
  });
});

describe("a pack from the visitor's own wallet", () => {
  const wallet = at('6');

  it('spends that wallet and leaves the fee to it', () => {
    const data = buildSend({ from: wallet, ownWallet: true, link, validator, lines, pkg }).getData();
    expect(data.sender).toBe(wallet);
    expect(data.gasData).toMatchObject({ owner: null, payment: null });
    const drawn = data.commands.flatMap(({ $Intent }) => ($Intent ? [$Intent.data] : []));
    expect(drawn.map(({ balance }) => balance)).toEqual([1_200_000_000n, 1_500_000n, 50_000_000_000n]);
    expect(drawn.map(({ type }) => type)).toEqual(['gas', `${pkg.packageId}::play_usd::PLAY_USD`, `${pkg.packageId}::play_lofi::PLAY_LOFI`]);
    expect(JSON.stringify(data.inputs)).not.toContain(treasury);
  });

  it('gets play coins from the play wallet, and never its SUI', () => {
    const tx = buildPlayMoney({ from: treasury, to: wallet, lines, pkg });
    expect(tx.getData().sender).toBe(treasury);
    const taken = tx.getData().inputs.flatMap(({ FundsWithdrawal: input }) => (input ? [input] : []));
    expect(taken.map(({ reservation }) => reservation.MaxAmountU64)).toEqual(['1500000', '50000000000']);
    expect(JSON.stringify(taken)).not.toContain('sui::SUI');
    expect(calls(tx)).toEqual(['coin::redeem_funds', 'coin::redeem_funds', 'transfer']);
  });
});

describe('opening and taking back', () => {
  const items = [{ objectId: at('7'), version: '5', digest: '11111111111111111111111111111111', type: cardType(pkg, 'stake') }];

  it('opens with the gift key and delivers to the friend', () => {
    const tx = buildClaim({ link, payer: treasury, to: friend, items });
    expect(tx.getData().sender).toBe(link);
    expect(tx.getData().gasData.owner).toBe(treasury);
    // the friend's transaction can't reach the play wallet's money
    expect(tx.getData().inputs.some(({ FundsWithdrawal }) => FundsWithdrawal)).toBe(false);
    expect(calls(tx)).toEqual(['zk_bag::init_claim', 'zk_bag::claim', 'transfer', 'zk_bag::finalize']);
    expect(tx.getData().commands[1]!.MoveCall!.package).toBe(GIFT_BAG.packageId);
  });

  it('takes back into the wallet that sent it', () => {
    const tx = buildTakeBack({ from: treasury, link, items });
    expect(tx.getData().sender).toBe(treasury);
    expect(calls(tx)).toEqual(['zk_bag::reclaim', 'zk_bag::claim', 'transfer', 'zk_bag::finalize']);
  });

  const cards: CardItem[] = (['stake', 'dollar'] as const).map((card) => ({ ...items[0]!, objectId: card === 'stake' ? at('7') : at('8'), type: cardType(pkg, card), card }));
  const refilled = ['position_card::unwrap', 'sui_system::request_withdraw_stake_non_entry', 'coin::from_balance', 'position_card::unwrap', 'coin::send_funds', 'coin::send_funds', 'zk_bag::finalize'];

  it('sends the contents of a trial back to the play wallet, and nowhere else', () => {
    const tx = buildTrial({ link, payer: treasury, owner: treasury, items: cards, pkg });
    expect(tx.getData().sender).toBe(link);
    expect(calls(tx)).toEqual(['zk_bag::init_claim', 'zk_bag::claim', 'zk_bag::claim', ...refilled]);
    const addresses = tx.getData().inputs.flatMap(({ Pure }) => (Pure ? [bcs.Address.fromBase64(Pure.bytes)] : []));
    expect(new Set(addresses)).toEqual(new Set([treasury]));
  });

  it("gives a trial of a wallet's pack back to that wallet, never to the play wallet", () => {
    const wallet = at('6');
    const tx = buildTrial({ link, payer: treasury, owner: wallet, items: cards, pkg });
    expect(calls(tx).slice(-2)).toEqual(['transfer', 'zk_bag::finalize']);
    expect(calls(tx)).not.toContain('coin::send_funds');
    const addresses = tx.getData().inputs.flatMap(({ Pure }) => (Pure ? [bcs.Address.fromBase64(Pure.bytes)] : []));
    expect(addresses).toEqual([wallet]);
  });

  it('lets a wallet take its own pack back and pay for that itself', () => {
    const wallet = at('6');
    const tx = buildTakeBack({ from: wallet, ownWallet: true, link, items: cards, pkg });
    expect(tx.getData()).toMatchObject({ sender: wallet, gasData: { owner: null, payment: null } });
    expect(calls(tx).at(0)).toBe('zk_bag::reclaim');
    expect(calls(tx).slice(-2)).toEqual(['transfer', 'zk_bag::finalize']);
  });

  it('puts the money from a taken-back pack to work again', () => {
    const tx = buildTakeBack({ from: treasury, link, items: cards, pkg });
    expect(calls(tx)).toEqual(['zk_bag::reclaim', 'zk_bag::claim', 'zk_bag::claim', ...refilled]);
  });
});

describe('reading a card', () => {
  const staked = bcs.struct('S', { id: bcs.Address, pool: bcs.Address, epoch: bcs.u64(), principal: bcs.u64() });
  const card = (position: typeof staked, value: Parameters<typeof staked.serialize>[0]) =>
    bcs.struct('C', { id: bcs.Address, kind: bcs.string(), name: bcs.string(), position }).serialize({ id: at('7'), kind: 'dollar', name: 'Play Dollar', position: value }).toBytes();

  it('trusts the type, not the label printed on the card', () => {
    const content = card(staked, { id: at('8'), pool: at('6'), epoch: 900n, principal: 1_200_000_000n });
    expect(describeObject({ type: cardType(pkg, 'stake'), content }, pkg)).toEqual({ card: 'stake', amount: 1_200_000_000n, activeFrom: 900n });
  });

  it("doesn't recognise a copy from another package", () => {
    const content = card(staked, { id: at('8'), pool: at('6'), epoch: 900n, principal: 1n });
    const fake = cardType({ packageId: at('a') }, 'stake');
    expect(describeObject({ type: fake, content }, pkg).card).toBeNull();
  });

  it('reads bare staked SUI', () => {
    const content = staked.serialize({ id: at('8'), pool: at('6'), epoch: 3n, principal: 5n }).toBytes();
    expect(describeObject({ type: STAKED_SUI, content }, null)).toEqual({ card: null, amount: 5n, activeFrom: 3n });
  });
});
