#[test_only]
module yeti_packs::position_card_tests;

use std::unit_test::{assert_eq, destroy};
use sui::coin::{Self, Coin, TreasuryCap};
use sui::test_scenario;
use yeti_packs::play_usd::{Self, PLAY_USD};
use yeti_packs::position_card::{Self, Card};

const SENDER: address = @0xA;
const FRIEND: address = @0xB;

#[test]
fun a_card_carries_its_position_to_a_friend() {
    let mut world = test_scenario::begin(SENDER);
    play_usd::init_for_testing(world.ctx());

    world.next_tx(SENDER);
    let mut mint = world.take_from_sender<TreasuryCap<PLAY_USD>>();
    let coin = mint.mint(2_500_000, world.ctx());
    let card = position_card::wrap(b"dollar".to_string(), b"Play Dollar".to_string(), coin, world.ctx());
    assert_eq!(card.position().value(), 2_500_000);
    transfer::public_transfer(card, FRIEND);
    world.return_to_sender(mint);

    world.next_tx(FRIEND);
    let card = world.take_from_sender<Card<Coin<PLAY_USD>>>();
    assert_eq!(card.kind(), b"dollar".to_string());
    assert_eq!(card.name(), b"Play Dollar".to_string());
    let coin = card.unwrap();
    assert_eq!(coin.value(), 2_500_000);
    destroy(coin);
    world.end();
}

#[test]
fun an_empty_coin_survives_the_round_trip() {
    let mut ctx = tx_context::dummy();
    let card = position_card::wrap(b"dollar".to_string(), b"".to_string(), coin::zero<PLAY_USD>(&mut ctx), &mut ctx);
    card.unwrap().destroy_zero();
}

#[test]
fun the_publisher_keeps_the_right_to_set_the_pictures() {
    let mut world = test_scenario::begin(SENDER);
    position_card::init_for_testing(world.ctx());
    world.next_tx(SENDER);
    let publisher = world.take_from_sender<sui::package::Publisher>();
    assert!(publisher.from_package<Card<Coin<PLAY_USD>>>());
    world.return_to_sender(publisher);
    world.end();
}
