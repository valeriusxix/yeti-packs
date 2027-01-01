// @vitest-environment jsdom
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { ReadonlyWalletAccount, SUI_CHAINS, getWallets, type StandardEventsOnMethod, type SuiSignTransactionMethod, type Wallet } from '@mysten/wallet-standard';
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
const slush = () => now.choices.find(({ name }) => name === 'Slush');

/** Stands in for the Slush app or extension, whose accounts only name the network it is set to. */
const install = (network: 'testnet' | 'mainnet') => {
  const key = Ed25519Keypair.generate();
  const account = new ReadonlyWalletAccount({ address: key.toSuiAddress(), publicKey: key.getPublicKey().toRawBytes(), chains: [`sui:${network}`], features: ['sui:signTransaction'] });
  const signTransaction = vi.fn<SuiSignTransactionMethod>(async ({ transaction }) => key.signTransaction(await Transaction.from(await transaction.toJSON()).build()));
  let shared: ReadonlyWalletAccount[] = [];
  let changed = () => {};
  const wallet: Wallet = {
    id: 'com.mystenlabs.suiwallet',
    version: '1.0.0',
    name: 'Slush',
    icon: 'data:image/svg+xml;base64,',
    chains: SUI_CHAINS,
    get accounts() {
      return shared;
    },
    features: {
      'standard:connect': {
        version: '1.0.0',
        connect: async () => {
          shared = [account];
          changed();
          return { accounts: shared };
        },
      },
      'standard:events': {
        version: '1.0.0',
        on: ((_, listener) => {
          changed = () => listener({ accounts: shared });
          return () => {};
        }) as StandardEventsOnMethod,
      },
      'sui:signTransaction': { version: '2.0.0', signTransaction },
    },
  };
  remove = getWallets().register(wallet);
  return { address: account.address, signTransaction };
};
let remove = () => {};

const payment = (from: string) => {
  const tx = new Transaction();
  tx.setSender(from);
  tx.setGasOwner(from);
  tx.setGasPayment([{ objectId: `0x${'7'.repeat(64)}`, version: '1', digest: '11111111111111111111111111111111' }]);
  tx.setGasPrice(1000);
  tx.setGasBudget(1_000_000);
  tx.transferObjects([tx.gas], `0x${'8'.repeat(64)}`);
  return tx;
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  chain.executeTransaction.mockResolvedValue({ $kind: 'Transaction', Transaction: { digest: 'sent' } });
});
afterEach(() => {
  remove();
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each(['testnet', 'mainnet'] as const)('connects and signs with an installed Slush that is set to %s', async (network) => {
  const { address, signTransaction } = install(network);
  show();
  await waitFor(() => expect(slush()).toBeTruthy());
  expect(await slush()!.connect()).toBe(address);
  expect(await screen.findByText(address)).toBeTruthy();
  expect(slush()).toMatchObject({ website: false });
  expect(now.elsewhere).toBe(network === 'mainnet');

  expect(await now.run(async () => payment(address))).toBe('sent');
  expect(signTransaction.mock.calls[0]![0].chain).toBe('sui:testnet');
  expect(chain.executeTransaction.mock.calls[0]![0].signatures).toHaveLength(1);
});

it("falls back to Slush's website, and says so, when Slush isn't installed", async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  show();
  await waitFor(() => expect(slush()).toMatchObject({ website: true }));
  await expect(slush()!.connect()).rejects.toThrow('Failed to open new window');
  expect(open).toHaveBeenCalledOnce();
});
