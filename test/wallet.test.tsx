// @vitest-environment jsdom
import { Transaction } from '@mysten/sui/transactions';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const chain = vi.hoisted(() => ({ executeTransaction: vi.fn() }));
vi.mock('../chain/config.js', async (original) => {
  const real = await original<typeof import('../chain/config.js')>();
  return { ...real, makeClient: () => Object.assign(real.makeClient(), chain) };
});
vi.mock('../src/lib/api.js', () => ({ getSetup: async () => ({ network: 'testnet', cardPackage: '0x9', open: true, ai: true, google: null }) }));

const { WalletProvider, useWallet } = await import('../src/lib/wallet.js');
let now: ReturnType<typeof useWallet>;
const Peek = () => {
  now = useWallet();
  return <p>{now.address ?? 'nobody'}</p>;
};
const show = () =>
  render(
    <WalletProvider>
      <Peek />
    </WalletProvider>,
  );
const names = () => now.choices.map(({ name }) => name);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('does not offer the practice wallet unless the address asks for it', async () => {
  show();
  await waitFor(() => expect(now.ready).toBe(true));
  expect(names()).not.toContain('Practice wallet');
});

it.each(['?practice', '?practice=mainnet'])('connects a wallet through the real kit at /%s and has it sign what is still being made', async (search) => {
  window.history.replaceState(null, '', `/${search}`);
  show();
  await waitFor(() => expect(names()).toContain('Practice wallet'));
  const address = await now.choices.find(({ name }) => name === 'Practice wallet')!.connect();
  expect(await screen.findByText(address!)).toBeTruthy();
  expect(now.elsewhere).toBe(search.endsWith('mainnet'));

  chain.executeTransaction.mockResolvedValue({ $kind: 'Transaction', Transaction: { digest: 'sent' } });
  const make = vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const tx = new Transaction();
    tx.setSender(address!);
    tx.setGasOwner(address!);
    tx.setGasPayment([{ objectId: `0x${'7'.repeat(64)}`, version: '1', digest: '11111111111111111111111111111111' }]);
    tx.setGasPrice(1000);
    tx.setGasBudget(1_000_000);
    tx.transferObjects([tx.gas], `0x${'8'.repeat(64)}`);
    return tx;
  });
  const digest = await now.run(make);
  expect(make).toHaveBeenCalledOnce();
  const { transaction, signatures } = chain.executeTransaction.mock.calls[0]![0];
  expect(Transaction.from(transaction as Uint8Array).getData()).toMatchObject({ sender: address, gasData: { budget: '1000000' } });
  expect(signatures).toHaveLength(1);
  expect(digest).toBe('sent');
});
