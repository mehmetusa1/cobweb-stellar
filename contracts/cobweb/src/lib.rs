//! Cobweb x Stellar: THROWAWAY SPIKE (atilabilir prototip).
//!
//! Fikir: ciftciler ekimden once niyetlerini (urun, bolge, donum) kontrata yazar.
//! Kontrat urun/bolge basina doluluk oranini tutar. Doluluk arttikca depozito
//! artar, kapasite ustune cikilamaz. Boylece herkes ayni urune yigilmaz
//! (orumcek agi dongusunu besleyen "kor karar" azalir).
//!
//! Bilinen sinirlar (jüriye acik soylenecek):
//! - Talep (`set_demand`) ve hasat dogrulamasi (`attest_harvest`) admin girdisidir;
//!   gercekte oracle / kooperatif / ziraat odasi gibi bir kaynak olmali.
//! - Zincirde `declare_intent` argumanlari islem gecmisinde herkese gorunur.
//!   Bireysel gizlilik YOK; ancak taahhut (commitment), zk veya zincir disi
//!   toplayici ile saglanabilir.
//! - Sadece tamsayi (basis point, i128) matematigi kullanilir.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, Env, Symbol,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInit = 1,
    NotInit = 2,
    NoDemand = 3,
    CapReached = 4,
    BadAmount = 5,
    NoIntent = 6,
    AlreadySettled = 7,
    AlreadyDeclared = 8,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    Token,
    BaseDeposit,
    CapBps,
    Demand(Symbol, Symbol),
    Supply(Symbol, Symbol),
    Intent(Address, Symbol, Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Intent {
    pub area: i128,
    pub deposit: i128,
    pub settled: bool,
}

const BPS: i128 = 10_000;
/// Doluluk bu esigin altindaysa depozito carpani 1x.
const FREE_UNTIL_BPS: i128 = 7_500;
/// Esigin ustundeki her 1 bps doluluk icin carpana eklenen bps (4x egim).
const SLOPE: i128 = 4;

/// Doluluk (bps) -> depozito carpani (bps). %75'e kadar 1x, %100'de 2x, %130'da 3.2x.
fn multiplier_bps(ratio_bps: i128) -> i128 {
    let over = if ratio_bps > FREE_UNTIL_BPS {
        ratio_bps - FREE_UNTIL_BPS
    } else {
        0
    };
    BPS + over * SLOPE
}

#[contract]
pub struct CobwebContract;

// --- Depolama ve TTL (kayit omru) -----------------------------------------
// Testnet'te yeni kayitlar ~7 gun yasar. Her cagrida omru uzatiyoruz; yoksa demo
// kayitlari arsivlenir ve okuma/yazma bozulur.
fn bump_instance(env: &Env) {
    let max = env.storage().max_ttl();
    env.storage().instance().extend_ttl(max / 2, max);
}

/// Kalici kayit oku; varsa omru uzat.
fn get<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> Option<T> {
    let v: Option<T> = env.storage().persistent().get(key);
    if v.is_some() {
        let max = env.storage().max_ttl();
        env.storage().persistent().extend_ttl(key, max / 2, max);
    }
    v
}

/// Kalici kayit yaz; omru uzat.
fn put<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, val: &T) {
    env.storage().persistent().set(key, val);
    let max = env.storage().max_ttl();
    env.storage().persistent().extend_ttl(key, max / 2, max);
}

/// Yapilandirma (instance depolama): Admin, Token, BaseDeposit, CapBps.
fn cfg<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> Option<T> {
    env.storage().instance().get(key)
}

fn admin_of(env: &Env) -> Result<Address, Error> {
    cfg::<Address>(env, &DataKey::Admin).ok_or(Error::NotInit)
}

fn demand_of(env: &Env, crop: &Symbol, region: &Symbol) -> Result<i128, Error> {
    get::<i128>(env, &DataKey::Demand(crop.clone(), region.clone()))
        .filter(|d| *d > 0)
        .ok_or(Error::NoDemand)
}

fn supply_of(env: &Env, crop: &Symbol, region: &Symbol) -> i128 {
    get::<i128>(env, &DataKey::Supply(crop.clone(), region.clone())).unwrap_or(0)
}

#[contractimpl]
impl CobwebContract {
    /// `base_deposit`: 1 donum icin taban depozito (token'in en kucuk biriminde).
    /// `cap_bps`: kapasite ustu, talebin yuzdesi (ornek 12000 = %120).
    pub fn init(
        env: Env,
        admin: Address,
        token: Address,
        base_deposit: i128,
        cap_bps: i128,
    ) -> Result<(), Error> {
        if cfg::<Address>(&env, &DataKey::Admin).is_some() {
            return Err(Error::AlreadyInit);
        }
        if base_deposit <= 0 || cap_bps < BPS {
            return Err(Error::BadAmount);
        }
        admin.require_auth();
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Token, &token);
        s.set(&DataKey::BaseDeposit, &base_deposit);
        s.set(&DataKey::CapBps, &cap_bps);
        bump_instance(&env);
        Ok(())
    }

    /// Admin: urun/bolge icin tahmini talebi (donum cinsinden) ayarlar.
    /// VARSAYIM: gercekte oracle/kurum verisi.
    pub fn set_demand(
        env: Env,
        crop: Symbol,
        region: Symbol,
        demand: i128,
    ) -> Result<(), Error> {
        bump_instance(&env);
        admin_of(&env)?.require_auth();
        if demand <= 0 {
            return Err(Error::BadAmount);
        }
        put(&env, &DataKey::Demand(crop, region), &demand);
        Ok(())
    }

    /// Doluluk orani (bps): toplam niyet / talep.
    pub fn fill_ratio_bps(env: Env, crop: Symbol, region: Symbol) -> Result<i128, Error> {
        bump_instance(&env);
        let demand = demand_of(&env, &crop, &region)?;
        Ok(supply_of(&env, &crop, &region) * BPS / demand)
    }

    pub fn demand(env: Env, crop: Symbol, region: Symbol) -> i128 {
        bump_instance(&env);
        get::<i128>(&env, &DataKey::Demand(crop, region)).unwrap_or(0)
    }

    pub fn supply(env: Env, crop: Symbol, region: Symbol) -> i128 {
        bump_instance(&env);
        supply_of(&env, &crop, &region)
    }

    /// Bu niyeti simdi kaydetsem ne kadar depozito yatirmam gerekir?
    /// Hesap, niyet eklendikten SONRAKI doluluga gore yapilir.
    pub fn quote_deposit(
        env: Env,
        crop: Symbol,
        region: Symbol,
        area: i128,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        if area <= 0 {
            return Err(Error::BadAmount);
        }
        let demand = demand_of(&env, &crop, &region)?;
        let base: i128 = cfg(&env, &DataKey::BaseDeposit).ok_or(Error::NotInit)?;
        let new_supply = supply_of(&env, &crop, &region) + area;
        let ratio_after = new_supply * BPS / demand;
        Ok(area * base * multiplier_bps(ratio_after) / BPS)
    }

    /// Ciftci ekim niyetini kaydeder; depozito kontrata cekilir.
    /// Kapasite asilirsa reddedilir. Ayni ciftci/urun/bolge icin tek kayit.
    pub fn declare_intent(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
        area: i128,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        farmer.require_auth();
        let key = DataKey::Intent(farmer.clone(), crop.clone(), region.clone());
        if get::<Intent>(&env, &key).is_some() {
            return Err(Error::AlreadyDeclared);
        }
        let demand = demand_of(&env, &crop, &region)?;
        let cap_bps: i128 = cfg(&env, &DataKey::CapBps).ok_or(Error::NotInit)?;
        let new_supply = supply_of(&env, &crop, &region) + area;
        if area <= 0 {
            return Err(Error::BadAmount);
        }
        if new_supply * BPS > demand * cap_bps {
            return Err(Error::CapReached);
        }
        let deposit = Self::quote_deposit(env.clone(), crop.clone(), region.clone(), area)?;

        let token: Address = cfg(&env, &DataKey::Token).ok_or(Error::NotInit)?;
        token::Client::new(&env, &token).transfer(
            &farmer,
            &env.current_contract_address(),
            &deposit,
        );

        put(&env, &DataKey::Supply(crop, region), &new_supply);
        put(
            &env,
            &key,
            &Intent {
                area,
                deposit,
                settled: false,
            },
        );
        Ok(deposit)
    }

    pub fn get_intent(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
    ) -> Option<Intent> {
        bump_instance(&env);
        get(&env, &DataKey::Intent(farmer, crop, region))
    }

    /// Admin: hasat gerceklestiyse depozitoyu iade eder.
    /// VARSAYIM: gercekte kooperatif / ziraat odasi / uydu dogrulamasi.
    pub fn attest_harvest(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        admin_of(&env)?.require_auth();
        let (key, mut intent) = Self::open_intent(&env, &farmer, &crop, &region)?;
        intent.settled = true;
        put(&env, &key, &intent);
        let token: Address = cfg(&env, &DataKey::Token).ok_or(Error::NotInit)?;
        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &farmer,
            &intent.deposit,
        );
        Ok(intent.deposit)
    }

    /// Admin: ekim/hasat gerceklesmediyse depozito admin'e (hazine) gider.
    pub fn slash(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        let admin = admin_of(&env)?;
        admin.require_auth();
        let (key, mut intent) = Self::open_intent(&env, &farmer, &crop, &region)?;
        intent.settled = true;
        put(&env, &key, &intent);
        let token: Address = cfg(&env, &DataKey::Token).ok_or(Error::NotInit)?;
        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &admin,
            &intent.deposit,
        );
        Ok(intent.deposit)
    }

    fn open_intent(
        env: &Env,
        farmer: &Address,
        crop: &Symbol,
        region: &Symbol,
    ) -> Result<(DataKey, Intent), Error> {
        let key = DataKey::Intent(farmer.clone(), crop.clone(), region.clone());
        let intent: Intent = get(env, &key).ok_or(Error::NoIntent)?;
        if intent.settled {
            return Err(Error::AlreadySettled);
        }
        Ok((key, intent))
    }
}

#[cfg(test)]
mod test;
