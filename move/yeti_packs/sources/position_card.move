/// A collectible card that holds a real position inside it.
///
/// The card owns the position: whoever holds the card holds what is in it, and
/// only the holder can take it out. There is no admin, no fee and no way for
/// anyone else to reach the contents.
module yeti_packs::position_card;

use std::string::String;
use sui::display_registry::{Self, DisplayRegistry};
use sui::package::{Self, Publisher};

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
    package::claim_and_keep(otw, ctx);
}

/// Sets how one kind of card looks in wallets. Only the publisher can, and only once per kind.
///
/// Anyone can `wrap` a card with any words on it, so nothing here may come from
/// the card itself: wallets show these fields under the publisher's name.
#[allow(lint(self_transfer))]
public fun show<T: key + store>(
    registry: &mut DisplayRegistry,
    publisher: &mut Publisher,
    kind: String,
    name: String,
    description: String,
    ctx: &mut TxContext,
) {
    let (mut picture, cap) = display_registry::new_with_publisher<Card<T>>(registry, publisher, ctx);
    let mut image = b"https://yeti-packs.vercel.app/cards/".to_string();
    image.append(kind);
    image.append(b".svg".to_string());
    picture.set(&cap, b"name".to_string(), name);
    picture.set(&cap, b"description".to_string(), description);
    picture.set(&cap, b"image_url".to_string(), image);
    picture.set(&cap, b"project_url".to_string(), b"https://yeti-packs.vercel.app".to_string());
    picture.share();
    transfer::public_transfer(cap, ctx.sender());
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

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(POSITION_CARD {}, ctx) }
