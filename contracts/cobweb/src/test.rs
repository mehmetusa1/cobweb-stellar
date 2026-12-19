#![cfg(test)]

use super::*;
use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};
use soroban_sdk::{
    symbol_short,
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env,
};

const BASE: i128 = 10; // 1 donum icin taban teminat
const CAP: i128 = 12_000; // talebin %120'si

struct Ctx<'a> {
    env: Env,
    client: CobwebContractClient<'a>,
    oracle: Address,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
}

fn crop() -> Symbol {
    symbol_short!("patates")
}
fn region() -> Symbol {
    symbol_short!("konya")
}

fn setup<'a>() -> Ctx<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let oracle = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let token = TokenClient::new(&env, &sac.address());
    let token_admin = StellarAssetClient::new(&env, &sac.address());
    let id = env.register(CobwebContract, ());
    let client = CobwebContractClient::new(&env, &id);
    client.init(&admin, &oracle, &sac.address(), &BASE, &CAP);
    // talep: 1000 donum patates, 1000 donum nohut / Konya
    client.set_demand(&crop(), &region(), &1000);
    client.set_demand(&symbol_short!("nohut"), &region(), &1000);
    Ctx {
        env,
        client,
        oracle,
        token,
        token_admin,
    }
}

fn funded(c: &Ctx, amount: i128) -> Address {
    let f = Address::generate(&c.env);
    c.token_admin.mint(&f, &amount);
    f
}

/// Test icin parsel bilgisi ve taahhut: reveal = tuz || parsel.
fn secret(c: &Ctx, tag: u8) -> (Bytes, BytesN<32>) {
    let mut raw = [0u8; 20];
    raw[0] = tag;
    raw[16..].copy_from_slice(b"P-42");
    let reveal = Bytes::from_slice(&c.env, &raw);
    let commit = c.env.crypto().sha256(&reveal).to_bytes();
    (reveal, commit)
}

fn declare(c: &Ctx, f: &Address, crop: &Symbol, area: i128, tag: u8) -> Bytes {
    let (reveal, commit) = secret(c, tag);
    c.client.declare_intent(f, crop, &region(), &area, &commit);
    reveal
}

#[test]
fn deposit_rises_as_fill_ratio_climbs() {
    let c = setup();
    // Bos piyasada: 100 donum -> %10 doluluk -> 1x -> 100 * 10 = 1000
    let q_low = c.client.quote_deposit(&crop(), &region(), &100);
    assert_eq!(q_low, 1_000);

    let f = funded(&c, 1_000_000);
    declare(&c, &f, &crop(), 800, 1);
    assert_eq!(c.client.fill_ratio_bps(&crop(), &region()), 8_000);

    // sonrasi %90 -> carpan 10000 + (9000-7500)*4 = 16000 -> 100*10*1.6 = 1600
    let q_high = c.client.quote_deposit(&crop(), &region(), &100);
    assert_eq!(q_high, 1_600);
    assert!(q_high > q_low);
}

#[test]
fn declaration_past_cap_is_refused() {
    let c = setup();
    let f1 = funded(&c, 10_000_000);
    let f2 = funded(&c, 10_000_000);
    declare(&c, &f1, &crop(), 1_150, 1);
    let (_, commit) = secret(&c, 2);
    let res = c
        .client
        .try_declare_intent(&f2, &crop(), &region(), &51, &commit);
    assert_eq!(res, Err(Ok(Error::CapReached)));
    assert!(c
        .client
        .try_declare_intent(&f2, &crop(), &region(), &50, &commit)
        .is_ok());
    assert_eq!(c.client.supply(&crop(), &region()), 1_200);
}

#[test]
fn harvest_refunds_base_part_and_keeps_crowding_premium_in_pool() {
    let c = setup();
    let f = funded(&c, 5_000_000);
    // 1100 donum: doluluk %110 -> carpan 1 + 0.35*4 = 2.4x
    let reveal = declare(&c, &f, &crop(), 1_100, 1);
    let it = c.client.get_intent(&f, &crop(), &region()).unwrap();
    assert_eq!(it.deposit, 1_100 * BASE * 24 / 10);
    assert_eq!(it.premium, it.deposit - 1_100 * BASE);

    // Bos urunu tek hamlede %110'a sisirdi: prim hakki 0, kalabalik payi havuzda kalir.
    assert_eq!(it.bonus_bps, 0);
    let paid = c.client.attest_harvest(&f, &crop(), &region(), &reveal);
    assert_eq!(paid, 1_100 * BASE);
    assert_eq!(c.token.balance(&f), 5_000_000 - it.premium);
    assert_eq!(c.client.pool(), it.premium);

    let again = c.client.try_attest_harvest(&f, &crop(), &region(), &reveal);
    assert_eq!(again, Err(Ok(Error::AlreadySettled)));
}

#[test]
fn bonus_right_is_zero_when_a_single_entry_pushes_fill_past_full() {
    let c = setup();
    // Ayni bos urun: kucuk giris prim hakki alir, tasiran giris almaz.
    let small = funded(&c, 1_000_000);
    declare(&c, &small, &crop(), 100, 1);
    assert_eq!(
        c.client.get_intent(&small, &crop(), &region()).unwrap().bonus_bps,
        5_000
    );
    let big = funded(&c, 50_000_000);
    declare(&c, &big, &crop(), 1_100, 2); // 100 + 1100 = %120 (kapasite sinirinda)
    let it = c.client.get_intent(&big, &crop(), &region()).unwrap();
    assert!(it.premium > 0);
    assert_eq!(it.bonus_bps, 0);
}

#[test]
fn wrong_reveal_is_refused() {
    let c = setup();
    let f = funded(&c, 100_000);
    declare(&c, &f, &crop(), 10, 1);
    let (other, _) = secret(&c, 9);
    let res = c.client.try_attest_harvest(&f, &crop(), &region(), &other);
    assert_eq!(res, Err(Ok(Error::BadReveal)));
}

#[test]
fn balance_bonus_goes_to_gap_fillers_and_never_exceeds_pool() {
    let c = setup();
    // A: patatesi %110'a doldurur -> buyuk kalabalik payi (kendisi prim alamaz)
    let a = funded(&c, 50_000_000);
    let ra = declare(&c, &a, &crop(), 1_100, 1);
    c.client.attest_harvest(&a, &crop(), &region(), &ra);
    let pool_before = c.client.pool();
    assert!(pool_before > 0);

    // B: bos nohuta girer -> tam prim hakki (%50 taban)
    assert_eq!(
        c.client.bonus_bps_now(&symbol_short!("nohut"), &region()),
        5_000
    );
    let b = funded(&c, 1_000_000);
    let (reveal, commit) = secret(&c, 7);
    c.client
        .declare_intent(&b, &symbol_short!("nohut"), &region(), &100, &commit);
    let paid = c
        .client
        .attest_harvest(&b, &symbol_short!("nohut"), &region(), &reveal);
    let base_part = 100 * BASE;
    let bonus = 100 * BASE * 5_000 / 10_000;
    assert_eq!(paid, base_part + bonus);
    assert_eq!(c.client.pool(), pool_before - bonus);
}

#[test]
fn bonus_is_capped_by_pool_and_fades_near_full() {
    let c = setup();
    // Havuz bos: prim hakki olsa da yalnizca iade odenir, havuz eksiye dusmez.
    let b = funded(&c, 1_000_000);
    let (reveal, commit) = secret(&c, 7);
    c.client
        .declare_intent(&b, &symbol_short!("nohut"), &region(), &100, &commit);
    let paid = c
        .client
        .attest_harvest(&b, &symbol_short!("nohut"), &region(), &reveal);
    assert_eq!(paid, 100 * BASE);
    assert_eq!(c.client.pool(), 0);

    // Doluluk %92.5 civari: hak, %85'te tam -> %100'de sifir dogrusal azalir.
    let f = funded(&c, 10_000_000);
    declare(&c, &f, &crop(), 925, 3);
    assert_eq!(c.client.bonus_bps_now(&crop(), &region()), 2_500);
    let g = funded(&c, 10_000_000);
    declare(&c, &g, &crop(), 75, 4); // %100
    assert_eq!(c.client.bonus_bps_now(&crop(), &region()), 0);
}

#[test]
fn slash_sends_deposit_to_pool() {
    let c = setup();
    let f = funded(&c, 5_000);
    declare(&c, &f, &crop(), 100, 1);
    let dep = c.client.get_intent(&f, &crop(), &region()).unwrap().deposit;
    let paid = c.client.slash(&f, &crop(), &region());
    assert_eq!(paid, dep);
    assert_eq!(c.client.pool(), dep);
    assert_eq!(c.token.balance(&f), 5_000 - dep);
    let again = c.client.try_slash(&f, &crop(), &region());
    assert_eq!(again, Err(Ok(Error::AlreadySettled)));
}

#[test]
fn set_demand_requires_oracle_auth() {
    let c = setup();
    c.client.set_demand(&symbol_short!("sogan"), &region(), &500);
    let auths = c.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, c.oracle);
}

#[test]
fn duplicate_intent_and_missing_demand_are_refused() {
    let c = setup();
    let f = funded(&c, 100_000);
    declare(&c, &f, &crop(), 10, 1);
    let (_, commit) = secret(&c, 1);
    let dup = c
        .client
        .try_declare_intent(&f, &crop(), &region(), &10, &commit);
    assert_eq!(dup, Err(Ok(Error::AlreadyDeclared)));
    let none = c
        .client
        .try_declare_intent(&f, &symbol_short!("mercimek"), &region(), &10, &commit);
    assert_eq!(none, Err(Ok(Error::NoDemand)));
}

// --- Escrow -----------------------------------------------------------------

const PRICE: i128 = 50; // donum basi

fn open_offer(c: &Ctx, buyer: &Address, area: i128) -> u32 {
    c.client
        .create_offer(buyer, &symbol_short!("nohut"), &region(), &PRICE, &area)
}

#[test]
fn escrow_pays_twenty_twenty_sixty() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    let nohut = symbol_short!("nohut");
    declare(&c, &farmer, &nohut, 200, 1);
    let id = open_offer(&c, &buyer, 200);
    assert_eq!(c.token.balance(&buyer), 100_000 - PRICE * 200);

    let before = c.token.balance(&farmer);
    let first = c.client.accept_offer(&farmer, &id, &200);
    let total = PRICE * 200; // 10_000
    assert_eq!(first, total * 20 / 100);
    assert_eq!(c.token.balance(&farmer), before + first);

    // erken teslim onayi: ekim dogrulanmadan olmaz
    let early = c.client.try_confirm_delivery(&id, &farmer, &buyer);
    assert_eq!(early, Err(Ok(Error::BadStage)));

    let plant = c.client.confirm_planting(&id, &farmer);
    assert_eq!(plant, total * 20 / 100);
    // cift odeme olmaz
    assert_eq!(
        c.client.try_confirm_planting(&id, &farmer),
        Err(Ok(Error::BadStage))
    );

    let last = c.client.confirm_delivery(&id, &farmer, &buyer);
    assert_eq!(last, total * 60 / 100);
    assert_eq!(
        c.client.try_confirm_delivery(&id, &farmer, &buyer),
        Err(Ok(Error::BadStage))
    );
    let deal = c.client.get_deal(&id, &farmer).unwrap();
    assert_eq!(deal.released, deal.locked);
    assert_eq!(deal.stage, 2);
    assert_eq!(c.token.balance(&farmer), before + total);
}

#[test]
fn only_buyer_or_oracle_confirm_delivery() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    declare(&c, &farmer, &symbol_short!("nohut"), 100, 1);
    let id = open_offer(&c, &buyer, 100);
    c.client.accept_offer(&farmer, &id, &100);
    c.client.confirm_planting(&id, &farmer);
    // ciftcinin kendi kendine onaylamasi reddedilir
    assert_eq!(
        c.client.try_confirm_delivery(&id, &farmer, &farmer),
        Err(Ok(Error::Unauthorized))
    );
    // oracle onaylayabilir
    c.client.confirm_delivery(&id, &farmer, &c.oracle);
    // son yetkilendirme oracle'dan geldi
    let auths = c.env.auths();
    assert_eq!(auths[0].0, c.oracle);
}

#[test]
fn oracle_calls_require_oracle_auth() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    declare(&c, &farmer, &symbol_short!("nohut"), 100, 1);
    let id = open_offer(&c, &buyer, 100);
    c.client.accept_offer(&farmer, &id, &100);
    c.client.confirm_planting(&id, &farmer);
    assert_eq!(c.env.auths()[0].0, c.oracle);
    c.client.fail_deal(&id, &farmer);
    assert_eq!(c.env.auths()[0].0, c.oracle);
}

#[test]
fn accept_checks_intent_role_and_room() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    let nohut = symbol_short!("nohut");
    let id = open_offer(&c, &buyer, 100);

    // niyeti yok
    assert_eq!(
        c.client.try_accept_offer(&farmer, &id, &10),
        Err(Ok(Error::NoIntent))
    );
    declare(&c, &farmer, &nohut, 60, 1);
    // niyetinden fazla
    assert_eq!(
        c.client.try_accept_offer(&farmer, &id, &61),
        Err(Ok(Error::NotEnoughIntent))
    );
    // tekliften fazla
    assert_eq!(
        c.client.try_accept_offer(&farmer, &id, &101),
        Err(Ok(Error::NoRoom))
    );
    c.client.accept_offer(&farmer, &id, &40);
    // ayni teklif ikinci kez
    assert_eq!(
        c.client.try_accept_offer(&farmer, &id, &10),
        Err(Ok(Error::AlreadyDeal))
    );
    // alici kendi teklifini kabul edemez
    declare(&c, &buyer, &nohut, 10, 2);
    assert_eq!(
        c.client.try_accept_offer(&buyer, &id, &10),
        Err(Ok(Error::SelfDeal))
    );
}

#[test]
fn deals_per_intent_are_capped_so_slash_stays_cheap() {
    let c = setup();
    let nohut = symbol_short!("nohut");
    let buyer = funded(&c, 10_000_000);
    let farmer = funded(&c, 10_000_000);
    declare(&c, &farmer, &nohut, 300, 1);
    for _ in 0..MAX_DEALS {
        let id = open_offer(&c, &buyer, 10);
        c.client.accept_offer(&farmer, &id, &10);
    }
    let id = open_offer(&c, &buyer, 10);
    assert_eq!(
        c.client.try_accept_offer(&farmer, &id, &10),
        Err(Ok(Error::TooManyDeals))
    );
    // sinira ragmen slash tum sozlesmeleri kapatir
    c.client.slash(&farmer, &nohut, &region());
    assert_eq!(c.client.get_deal(&0, &farmer).unwrap().stage, 3);
}

#[test]
fn slash_returns_unreleased_escrow_to_buyer() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    declare(&c, &farmer, &symbol_short!("nohut"), 100, 1);
    let id = open_offer(&c, &buyer, 100);
    c.client.accept_offer(&farmer, &id, &100);
    c.client.confirm_planting(&id, &farmer);

    let total = PRICE * 100;
    let buyer_before = c.token.balance(&buyer);
    c.client.slash(&farmer, &symbol_short!("nohut"), &region());
    // %40 odendi, %60 aliciya doner
    assert_eq!(c.token.balance(&buyer), buyer_before + total * 60 / 100);
    let deal = c.client.get_deal(&id, &farmer).unwrap();
    assert_eq!(deal.stage, 3);
    assert!(deal.released <= deal.locked);
    // basarisiz sozlesme tekrar ilerletilemez
    assert_eq!(
        c.client.try_confirm_delivery(&id, &farmer, &buyer),
        Err(Ok(Error::BadStage))
    );
}

#[test]
fn cancel_offer_refunds_only_unlinked_part() {
    let c = setup();
    let buyer = funded(&c, 100_000);
    let farmer = funded(&c, 100_000);
    declare(&c, &farmer, &symbol_short!("nohut"), 30, 1);
    let id = open_offer(&c, &buyer, 100);
    c.client.accept_offer(&farmer, &id, &30);
    let before = c.token.balance(&buyer);
    let refund = c.client.cancel_offer(&id);
    assert_eq!(refund, PRICE * 70);
    assert_eq!(c.token.balance(&buyer), before + PRICE * 70);
    assert_eq!(
        c.client.try_cancel_offer(&id),
        Err(Ok(Error::OfferClosed))
    );
}

#[test]
fn contract_balance_matches_obligations_after_mixed_sequence() {
    let c = setup();
    let nohut = symbol_short!("nohut");
    let buyer = funded(&c, 1_000_000);
    let f1 = funded(&c, 10_000_000);
    let f2 = funded(&c, 10_000_000);
    let f3 = funded(&c, 10_000_000);

    let r1 = declare(&c, &f1, &crop(), 1_100, 1); // kalabalik payi uretir
    declare(&c, &f2, &nohut, 200, 2);
    declare(&c, &f3, &nohut, 100, 3);
    let o1 = open_offer(&c, &buyer, 300);
    c.client.accept_offer(&f2, &o1, &150);
    c.client.accept_offer(&f3, &o1, &100);
    c.client.confirm_planting(&o1, &f2);
    c.client.attest_harvest(&f1, &crop(), &region(), &r1);
    c.client.confirm_delivery(&o1, &f2, &buyer);
    c.client.slash(&f3, &nohut, &region());
    c.client.cancel_offer(&o1);

    // yukumlulukler: acik teminatlar + havuz + odenmemis escrow
    let mut owed = c.client.pool();
    for (f, cr) in [(&f1, crop()), (&f2, nohut.clone()), (&f3, nohut.clone())] {
        let it = c.client.get_intent(f, &cr, &region()).unwrap();
        if !it.settled {
            owed += it.deposit;
        }
    }
    let offer = c.client.get_offer(&o1).unwrap();
    owed += offer.price * offer.remaining;
    for f in [&f2, &f3] {
        let d = c.client.get_deal(&o1, f).unwrap();
        assert!(d.released <= d.locked);
        if d.stage < 2 {
            owed += d.locked - d.released;
        }
    }
    assert_eq!(c.token.balance(&c.client.address), owed);
    assert!(c.client.pool() >= 0);
}

#[test]
fn ttl_is_extended_for_config_and_entries() {
    let c = setup();
    let nohut = symbol_short!("nohut");
    let buyer = funded(&c, 100_000);
    let f = funded(&c, 100_000);
    let r = declare(&c, &f, &nohut, 10, 1);
    let id = open_offer(&c, &buyer, 10);
    c.client.accept_offer(&f, &id, &10);
    c.client.attest_harvest(&f, &nohut, &region(), &r);

    let max = c.env.storage().max_ttl();
    c.env.as_contract(&c.client.address, || {
        let st = c.env.storage();
        assert!(st.instance().get_ttl() >= max / 2, "instance TTL uzatilmadi");
        for key in [
            DataKey::Demand(nohut.clone(), region()),
            DataKey::Supply(nohut.clone(), region()),
            DataKey::Intent(f.clone(), nohut.clone(), region()),
            DataKey::Pool,
            DataKey::Offer(id),
            DataKey::Deal(id, f.clone()),
        ] {
            assert!(st.persistent().get_ttl(&key) >= max / 2, "kayit TTL uzatilmadi");
        }
    });
}
