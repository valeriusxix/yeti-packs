/// Play Dollar: play money for gift packs on Sui's test network. It has no value
/// and is not connected to any real token.
module yeti_packs::play_usd;

use sui::coin;

public struct PLAY_USD has drop {}

#[allow(deprecated_usage)]
fun init(otw: PLAY_USD, ctx: &mut TxContext) {
    let (mint, details) = coin::create_currency(
        otw,
        6,
        b"pUSD",
        b"Play Dollar",
        b"Test money for Yeti Packs. It has no value.",
        option::none(),
        ctx,
    );
    transfer::public_freeze_object(details);
    transfer::public_transfer(mint, ctx.sender());
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(PLAY_USD {}, ctx) }
