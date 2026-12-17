#![cfg(test)]

use super::*;
use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};
use soroban_sdk::{
    symbol_short,
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

const BASE: i128 = 10; // 1 donum icin taban depozito
const CAP: i128 = 12_000; // talebin %120'si

struct Ctx<'a> {
    env: Env,
    client: CobwebContractClient<'a>,
    admin: Address,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
}

fn setup<'a>() -> Ctx<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let token = TokenClient::new(&env, &sac.address());
    let token_admin = StellarAssetClient::new(&env, &sac.address());
    let id = env.register(CobwebContract, ());
    let client = CobwebContractClient::new(&env, &id);
    client.init(&admin, &sac.address(), &BASE, &CAP);
    // talep: 1000 donum patates / Konya
    client.set_demand(&symbol_short!("patates"), &symbol_short!("konya"), &1000);
    Ctx {
        env,
        client,
        admin,
        token,
        token_admin,
    }
}

fn farmer_with_funds(c: &Ctx, amount: i128) -> Address {
    let f = Address::generate(&c.env);
    c.token_admin.mint(&f, &amount);
    f
}

#[test]
fn deposit_rises_as_fill_ratio_climbs() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");

    // Bos piyasada: 100 donum -> %10 doluluk -> 1x -> 100 * 10 = 1000
    let q_low = c.client.quote_deposit(&crop, &region, &100);
    assert_eq!(q_low, 1_000);

    // 800 donum kaydet (doluluk %80), sonraki 100 donum daha pahali olmali
    let f = farmer_with_funds(&c, 1_000_000);
    c.client.declare_intent(&f, &crop, &region, &800);
    assert_eq!(c.client.fill_ratio_bps(&crop, &region), 8_000);

    let q_high = c.client.quote_deposit(&crop, &region, &100);
    // sonrasi %90 -> carpan 10000 + (9000-7500)*4 = 16000 -> 100*10*1.6 = 1600
    assert_eq!(q_high, 1_600);
    assert!(q_high > q_low);
}

#[test]
fn declaration_past_cap_is_refused() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");
    let f1 = farmer_with_funds(&c, 10_000_000);
    let f2 = farmer_with_funds(&c, 10_000_000);

    // Kapasite = 1000 * %120 = 1200 donum
    c.client.declare_intent(&f1, &crop, &region, &1_150);
    // 50 donum daha sigar (1200), 51 sigmaz
    let res = c.client.try_declare_intent(&f2, &crop, &region, &51);
    assert_eq!(res, Err(Ok(Error::CapReached)));
    assert!(c.client.try_declare_intent(&f2, &crop, &region, &50).is_ok());
    assert_eq!(c.client.supply(&crop, &region), 1_200);
}

#[test]
fn harvest_attestation_refunds_deposit() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");
    let f = farmer_with_funds(&c, 5_000);

    let deposit = c.client.declare_intent(&f, &crop, &region, &100);
    assert_eq!(c.token.balance(&f), 5_000 - deposit);

    let refunded = c.client.attest_harvest(&f, &crop, &region);
    assert_eq!(refunded, deposit);
    assert_eq!(c.token.balance(&f), 5_000);

    // ikinci kez iade edilemez
    let again = c.client.try_attest_harvest(&f, &crop, &region);
    assert_eq!(again, Err(Ok(Error::AlreadySettled)));
}

#[test]
fn slash_sends_deposit_to_admin() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");
    let f = farmer_with_funds(&c, 5_000);

    let deposit = c.client.declare_intent(&f, &crop, &region, &100);
    let before = c.token.balance(&c.admin);
    c.client.slash(&f, &crop, &region);
    assert_eq!(c.token.balance(&c.admin), before + deposit);
    assert_eq!(c.token.balance(&f), 5_000 - deposit);
}

#[test]
fn set_demand_requires_admin_auth() {
    let c = setup();
    c.client
        .set_demand(&symbol_short!("sogan"), &symbol_short!("konya"), &500);
    let auths = c.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, c.admin);
}

#[test]
fn duplicate_intent_and_missing_demand_are_refused() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");
    let f = farmer_with_funds(&c, 100_000);

    c.client.declare_intent(&f, &crop, &region, &10);
    let dup = c.client.try_declare_intent(&f, &crop, &region, &10);
    assert_eq!(dup, Err(Ok(Error::AlreadyDeclared)));

    // talebi tanimlanmamis urun
    let none = c
        .client
        .try_declare_intent(&f, &symbol_short!("nohut"), &region, &10);
    assert_eq!(none, Err(Ok(Error::NoDemand)));
}

#[test]
fn ttl_is_extended_for_config_and_entries() {
    let c = setup();
    let crop = symbol_short!("patates");
    let region = symbol_short!("konya");
    let f = farmer_with_funds(&c, 100_000);
    c.client.declare_intent(&f, &crop, &region, &10);

    let max = c.env.storage().max_ttl();
    c.env.as_contract(&c.client.address, || {
        let st = c.env.storage();
        assert!(st.instance().get_ttl() >= max / 2, "instance TTL uzatilmadi");
        for key in [
            DataKey::Demand(crop.clone(), region.clone()),
            DataKey::Supply(crop.clone(), region.clone()),
            DataKey::Intent(f.clone(), crop.clone(), region.clone()),
        ] {
            assert!(st.persistent().get_ttl(&key) >= max / 2, "kayit TTL uzatilmadi");
        }
    });
}
