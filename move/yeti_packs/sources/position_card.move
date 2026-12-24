/// A collectible card that holds a real position inside it.
///
/// The card owns the position: whoever holds the card holds what is in it, and
/// only the holder can take it out. There is no admin, no fee and no way for
/// anyone else to reach the contents.
module yeti_packs::position_card;

use std::string::String;
use sui::coin::Coin;
use sui::display;
use sui::package;
use sui_system::staking_pool::StakedSui;
use yeti_packs::play_lofi::PLAY_LOFI;
use yeti_packs::play_usd::PLAY_USD;

/// Proves that the card pictures were set by the publisher.
public struct POSITION_CARD has drop {}

public struct Card<T: key + store> has key, store {
    id: UID,
    /// "stake", "dollar" or "lofi". For display only: the type `T` is the truth.
    kind: String,
    name: String,
    position: T,
}

fun init(otw: POSITION_CARD, ctx: &mut TxContext) {
    let publisher = package::claim(otw, ctx);
    show<StakedSui>(&publisher, b"SUI that earns while you hold it.", ctx);
    show<Coin<PLAY_USD>>(&publisher, b"A stand-in for a digital dollar. Test money with no value.", ctx);
    show<Coin<PLAY_LOFI>>(&publisher, b"A stand-in for a memecoin. Test money with no value.", ctx);
    transfer::public_transfer(publisher, ctx.sender());
}

/// Puts a position into a new card.
public fun wrap<T: key + store>(kind: String, name: String, position: T, ctx: &mut TxContext): Card<T> {
    Card { id: object::new(ctx), kind, name, position }
}

/// Destroys the card and hands back what was inside.
public fun unwrap<T: key + store>(card: Card<T>): T {
    let Card { id, kind: _, name: _, position } = card;
    id.delete();
    position
}

public fun position<T: key + store>(card: &Card<T>): &T { &card.position }

public fun kind<T: key + store>(card: &Card<T>): String { card.kind }

public fun name<T: key + store>(card: &Card<T>): String { card.name }

#[allow(deprecated_usage, lint(self_transfer))]
fun show<T: key + store>(publisher: &package::Publisher, description: vector<u8>, ctx: &mut TxContext) {
    let mut picture = display::new<Card<T>>(publisher, ctx);
    picture.add(b"name".to_string(), b"{name}".to_string());
    picture.add(b"description".to_string(), description.to_string());
    picture.add(b"image_url".to_string(), b"https://yeti-packs.vercel.app/cards/{kind}.svg".to_string());
    picture.add(b"project_url".to_string(), b"https://yeti-packs.vercel.app".to_string());
    picture.update_version();
    transfer::public_transfer(picture, ctx.sender());
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(POSITION_CARD {}, ctx) }
