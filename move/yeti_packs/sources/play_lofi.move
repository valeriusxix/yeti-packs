/// Play LOFI: play money for gift packs on Sui's test network. It has no value
/// and is not connected to any real token.
module yeti_packs::play_lofi;

use sui::coin;

public struct PLAY_LOFI has drop {}

#[allow(deprecated_usage)]
fun init(otw: PLAY_LOFI, ctx: &mut TxContext) {
    let (mint, details) = coin::create_currency(
        otw,
        9,
        b"pLOFI",
        b"Play LOFI",
        b"Test money for Yeti Packs. It has no value.",
        option::none(),
        ctx,
    );
    transfer::public_freeze_object(details);
    transfer::public_transfer(mint, ctx.sender());
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(PLAY_LOFI {}, ctx) }
