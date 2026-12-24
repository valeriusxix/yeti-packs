import { SuiGrpcClient } from '@mysten/sui/grpc';
import type { CardId } from '../shared/catalog.js';

/** This app only knows the test network. There is no mainnet setting to flip. */
export const NETWORK = 'testnet' as const;
export const RPC_URL = 'https://fullnode.testnet.sui.io:443';

/** Sui's own gift bag contract on testnet, the one behind Slush gift links. */
export const GIFT_BAG = {
  packageId: '0x036fee67274d0d85c3532f58296abe0dee86b93864f1b2b9074be6adb388f138',
  storeId: '0x5c63e71734c82c48a3cb9124c54001d1a09736cfb1668b3b30cd92a96dd4d0ce',
  storeTableId: '0x4e1bc4085d64005e03eb4eab2510d527aeba9548cda431cb8f149ff37451f870',
} as const;

export const SUI = '0x2::sui::SUI';
export const STAKED_SUI = '0x3::staking_pool::StakedSui';
export const coinOf = (type: string) => `0x2::coin::Coin<${type}>`;

/** Our own package: the two play coins and the card that wraps a position. */
export interface CardPackage {
  packageId: string;
}

export const playCoin = (pkg: CardPackage, id: Exclude<CardId, 'stake'>): string =>
  id === 'dollar' ? `${pkg.packageId}::play_usd::PLAY_USD` : `${pkg.packageId}::play_lofi::PLAY_LOFI`;

/** What sits inside each card. */
export const positionType = (pkg: CardPackage, id: CardId): string => (id === 'stake' ? STAKED_SUI : coinOf(playCoin(pkg, id)));

export const cardType = (pkg: CardPackage, id: CardId): string => `${pkg.packageId}::position_card::Card<${positionType(pkg, id)}>`;

export const makeClient = (): SuiGrpcClient => new SuiGrpcClient({ network: NETWORK, baseUrl: RPC_URL });

export const explorer = {
  tx: (digest: string) => `https://suiscan.xyz/testnet/tx/${digest}`,
  object: (id: string) => `https://suiscan.xyz/testnet/object/${id}`,
  account: (address: string) => `https://suiscan.xyz/testnet/account/${address}`,
};
