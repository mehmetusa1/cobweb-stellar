//! Cobweb x Stellar v2: Testnet MVP (hackathon prototipi, yalnizca testnet).
//!
//! Dongu:
//! 1. Ciftci ekim niyetini (urun, bolge, donum) yazar ve teminat kilitler.
//!    Doluluk arttikca teminat carpani artar; kapasite ustune cikilamaz.
//! 2. Carpanin 1x ustundeki kismi ("kalabalik payi") hasatta iade EDILMEZ, ortak
//!    havuza (Denge Primi havuzu) gider. Arz acigi olan urune gecen ciftci,
//!    hasat dogrulaninca bu havuzdan prim alir. Doluluk %100'e yaklastikca prim
//!    hakki azalir, %100'de sifirdir.
//! 3. Alicilar sozlesmeli alim teklifi acar ve parayi kontrata kilitler (escrow).
//!    Ciftci teklifi kabul edince %20 hemen, ekim dogrulaninca %20, teslimde
//!    kalan %60 odenir. Ciftci cezalandirilirsa kalan tutar aliciya doner.
//! 4. Dogrulama oracle rolundedir (ayri adres). Demoda oracle bir betiktir;
//!    gercekte uydu (NDVI), ÇKS veya kooperatif verisi olmalidir.
//!
//! Gizlilik (durust anlatim): urun, bolge ve donum zincirde herkese aciktir, cunku
//! toplam doluluk bunlardan hesaplanir. Gizlenen sey parsel/ÇKS kimligidir: ciftci
//! `sha256(tuz || parsel)` taahhudunu yazar, ayrintiyi hasat dogrulamasinda acar.
//! Bu sifir-bilgi ispati DEGILDIR; yalnizca "sonradan degistiremezsin" garantisi verir.
//!
//! Sadece tamsayi (basis point, i128) matematigi kullanilir.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, Bytes, BytesN, Env,
    Symbol, Vec,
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
    BadReveal = 9,
    NoOffer = 10,
    OfferClosed = 11,
    NoRoom = 12,
    NotEnoughIntent = 13,
    BadStage = 14,
    SelfDeal = 15,
    Unauthorized = 16,
    NoDeal = 17,
    AlreadyDeal = 18,
    TooManyDeals = 19,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    // instance depolama (yapilandirma)
    Admin,
    Oracle,
    Token,
    BaseDeposit,
    CapBps,
    OfferCount,
    // kalici depolama (omru her erisimde uzatilir)
    Demand(Symbol, Symbol),
    Supply(Symbol, Symbol),
    Intent(Address, Symbol, Symbol),
    Pool,
    Offer(u32),
    Deal(u32, Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Intent {
    pub area: i128,
    /// Kilitlenen toplam teminat (taban + kalabalik payi).
    pub deposit: i128,
    /// `deposit` icindeki kalabalik payi; hasatta iade edilmez, havuza gider.
    pub premium: i128,
    /// Kayit anindaki dolulugun belirledigi prim hakki (taban teminatin bps'i).
    pub bonus_bps: i128,
    /// sha256(tuz || parsel kimligi). Aciklama hasat dogrulamasinda yapilir.
    pub commit: BytesN<32>,
    /// Sozlesmeli alima ayrilmis donum.
    pub contracted: i128,
    /// Bu niyete bagli alim sozlesmeleri (teklif no).
    pub deals: Vec<u32>,
    pub settled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub buyer: Address,
    pub crop: Symbol,
    pub region: Symbol,
    /// 1 donum icin odenecek tutar (token'in en kucuk biriminde).
    pub price: i128,
    pub max_area: i128,
    /// Henuz bir ciftciye baglanmamis, kontratta kilitli donum.
    pub remaining: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deal {
    pub area: i128,
    pub locked: i128,
    pub released: i128,
    /// 0 kabul (%20 odendi), 1 ekim dogrulandi (%40), 2 teslim (%100), 3 basarisiz.
    pub stage: u32,
}

const BPS: i128 = 10_000;
/// Doluluk bu esigin altindaysa depozito carpani 1x.
const FREE_UNTIL_BPS: i128 = 7_500;
/// Esigin ustundeki her 1 bps doluluk icin carpana eklenen bps (4x egim).
const SLOPE: i128 = 4;
/// Denge primi: kayit aninda doluluk bu esigin altindaysa tam hak.
const BONUS_FULL_UNTIL_BPS: i128 = 8_500;
/// Tam hak = taban teminatin %50'si (havuzda para varsa).
const BONUS_MAX_BPS: i128 = 5_000;
/// Alim sozlesmesi: kabulde %20, ekim dogrulamasinda toplam %40, teslimde %100.
const STAGE0_BPS: i128 = 2_000;
const STAGE1_BPS: i128 = 4_000;
/// Bir niyete bagli en fazla sozlesme (slash dongusunun gaz sinirini asmamasi icin).
const MAX_DEALS: u32 = 8;

/// Doluluk (bps) -> depozito carpani (bps). %75'e kadar 1x, %100'de 2x, %130'da 3.2x.
fn multiplier_bps(ratio_bps: i128) -> i128 {
    let over = if ratio_bps > FREE_UNTIL_BPS {
        ratio_bps - FREE_UNTIL_BPS
    } else {
        0
    };
    BPS + over * SLOPE
}

/// Kayit oncesi doluluk (bps) -> prim hakki (bps). %85 alti tam, %100 ve ustu sifir.
/// (declare_intent ayrica: kayit sonrasi doluluk %100'u asarsa hak sifirdir.)
fn bonus_bps_for(fill_before_bps: i128) -> i128 {
    if fill_before_bps <= BONUS_FULL_UNTIL_BPS {
        BONUS_MAX_BPS
    } else if fill_before_bps >= BPS {
        0
    } else {
        BONUS_MAX_BPS * (BPS - fill_before_bps) / (BPS - BONUS_FULL_UNTIL_BPS)
    }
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

/// Yapilandirma (instance depolama).
fn cfg<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> Option<T> {
    env.storage().instance().get(key)
}

fn admin_of(env: &Env) -> Result<Address, Error> {
    cfg::<Address>(env, &DataKey::Admin).ok_or(Error::NotInit)
}

fn oracle_of(env: &Env) -> Result<Address, Error> {
    cfg::<Address>(env, &DataKey::Oracle).ok_or(Error::NotInit)
}

fn token_of(env: &Env) -> Result<token::Client<'_>, Error> {
    let t: Address = cfg(env, &DataKey::Token).ok_or(Error::NotInit)?;
    Ok(token::Client::new(env, &t))
}

fn base_of(env: &Env) -> Result<i128, Error> {
    cfg(env, &DataKey::BaseDeposit).ok_or(Error::NotInit)
}

fn demand_of(env: &Env, crop: &Symbol, region: &Symbol) -> Result<i128, Error> {
    get::<i128>(env, &DataKey::Demand(crop.clone(), region.clone()))
        .filter(|d| *d > 0)
        .ok_or(Error::NoDemand)
}

fn supply_of(env: &Env, crop: &Symbol, region: &Symbol) -> i128 {
    get::<i128>(env, &DataKey::Supply(crop.clone(), region.clone())).unwrap_or(0)
}

fn pool_of(env: &Env) -> i128 {
    get::<i128>(env, &DataKey::Pool).unwrap_or(0)
}

/// Alicidan kalan (kilitli ama odenmemis) tutari geri ver ve sozlesmeyi basarisiz say.
fn fail_deal_inner(env: &Env, offer_id: u32, farmer: &Address) -> Result<i128, Error> {
    let dkey = DataKey::Deal(offer_id, farmer.clone());
    let mut deal: Deal = get(env, &dkey).ok_or(Error::NoDeal)?;
    if deal.stage >= 2 {
        return Err(Error::BadStage);
    }
    let offer: Offer = get(env, &DataKey::Offer(offer_id)).ok_or(Error::NoOffer)?;
    let refund = deal.locked - deal.released;
    deal.stage = 3;
    put(env, &dkey, &deal);
    if refund > 0 {
        token_of(env)?.transfer(&env.current_contract_address(), &offer.buyer, &refund);
    }
    Ok(refund)
}

#[contractimpl]
impl CobwebContract {
    /// `oracle`: talep ve dogrulama verisini giren adres (demoda betik).
    /// `base_deposit`: 1 donum icin taban teminat (token'in en kucuk biriminde).
    /// `cap_bps`: kapasite ustu, talebin yuzdesi (ornek 12000 = %120).
    pub fn init(
        env: Env,
        admin: Address,
        oracle: Address,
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
        s.set(&DataKey::Oracle, &oracle);
        s.set(&DataKey::Token, &token);
        s.set(&DataKey::BaseDeposit, &base_deposit);
        s.set(&DataKey::CapBps, &cap_bps);
        s.set(&DataKey::OfferCount, &0u32);
        bump_instance(&env);
        Ok(())
    }

    /// Admin: oracle adresini degistirir (anahtar donusumu).
    pub fn set_oracle(env: Env, oracle: Address) -> Result<(), Error> {
        bump_instance(&env);
        admin_of(&env)?.require_auth();
        env.storage().instance().set(&DataKey::Oracle, &oracle);
        Ok(())
    }

    /// Oracle: urun/bolge icin tahmini talebi (donum) ayarlar.
    pub fn set_demand(
        env: Env,
        crop: Symbol,
        region: Symbol,
        demand: i128,
    ) -> Result<(), Error> {
        bump_instance(&env);
        oracle_of(&env)?.require_auth();
        if demand <= 0 {
            return Err(Error::BadAmount);
        }
        put(&env, &DataKey::Demand(crop, region), &demand);
        Ok(())
    }

    // --- Okuma ----------------------------------------------------------------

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

    pub fn pool(env: Env) -> i128 {
        bump_instance(&env);
        pool_of(&env)
    }

    pub fn base_deposit(env: Env) -> Result<i128, Error> {
        bump_instance(&env);
        base_of(&env)
    }

    pub fn oracle(env: Env) -> Result<Address, Error> {
        bump_instance(&env);
        oracle_of(&env)
    }

    /// Simdi kayit olsam hangi prim hakkini alirim (taban teminatin bps'i)?
    pub fn bonus_bps_now(env: Env, crop: Symbol, region: Symbol) -> Result<i128, Error> {
        bump_instance(&env);
        let demand = demand_of(&env, &crop, &region)?;
        Ok(bonus_bps_for(supply_of(&env, &crop, &region) * BPS / demand))
    }

    /// Bu niyeti simdi kaydetsem ne kadar teminat yatirmam gerekir?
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
        let base = base_of(&env)?;
        let new_supply = supply_of(&env, &crop, &region) + area;
        let ratio_after = new_supply * BPS / demand;
        Ok(area * base * multiplier_bps(ratio_after) / BPS)
    }

    // --- Niyet, teminat ve Denge Primi -----------------------------------------

    /// Ciftci ekim niyetini kaydeder; teminat kontrata cekilir.
    /// `commit` = sha256(tuz || parsel kimligi). Kapasite asilirsa reddedilir.
    /// Ayni ciftci/urun/bolge icin tek kayit.
    pub fn declare_intent(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
        area: i128,
        commit: BytesN<32>,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        farmer.require_auth();
        let key = DataKey::Intent(farmer.clone(), crop.clone(), region.clone());
        if get::<Intent>(&env, &key).is_some() {
            return Err(Error::AlreadyDeclared);
        }
        let demand = demand_of(&env, &crop, &region)?;
        let cap_bps: i128 = cfg(&env, &DataKey::CapBps).ok_or(Error::NotInit)?;
        if area <= 0 {
            return Err(Error::BadAmount);
        }
        let supply = supply_of(&env, &crop, &region);
        let new_supply = supply + area;
        if new_supply * BPS > demand * cap_bps {
            return Err(Error::CapReached);
        }
        let deposit = Self::quote_deposit(env.clone(), crop.clone(), region.clone(), area)?;
        let premium = deposit - area * base_of(&env)?;
        // Prim hakki kayit oncesi dolulukla olculur; ancak kayit dolulugu %100'un
        // ustune tasiriyorsa hak YOKTUR. Aksi halde bos urunu tek hamlede sisiren
        // uretici, odedigi kalabalik payinin bir kismini prim diye geri cekerdi.
        let bonus_bps = if new_supply * BPS / demand > BPS {
            0
        } else {
            bonus_bps_for(supply * BPS / demand)
        };

        token_of(&env)?.transfer(&farmer, &env.current_contract_address(), &deposit);

        put(&env, &DataKey::Supply(crop, region), &new_supply);
        put(
            &env,
            &key,
            &Intent {
                area,
                deposit,
                premium,
                bonus_bps,
                commit,
                contracted: 0,
                deals: Vec::new(&env),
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

    /// Oracle: hasat gerceklestiyse teminatin taban kismini iade eder, kalabalik
    /// payini havuza ekler ve varsa Denge Primi'ni havuzdan oder.
    /// `reveal` taahhutle ayni olmalidir: sha256(reveal) == commit.
    /// Donus: ciftciye odenen toplam (iade + prim).
    pub fn attest_harvest(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
        reveal: Bytes,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        oracle_of(&env)?.require_auth();
        let (key, mut intent) = Self::open_intent(&env, &farmer, &crop, &region)?;
        if env.crypto().sha256(&reveal).to_bytes() != intent.commit {
            return Err(Error::BadReveal);
        }
        intent.settled = true;
        put(&env, &key, &intent);

        let refund = intent.deposit - intent.premium;
        let mut pool = pool_of(&env) + intent.premium;
        let wanted = intent.area * base_of(&env)? * intent.bonus_bps / BPS;
        let bonus = if wanted < pool { wanted } else { pool };
        pool -= bonus;
        put(&env, &DataKey::Pool, &pool);

        let pay = refund + bonus;
        if pay > 0 {
            token_of(&env)?.transfer(&env.current_contract_address(), &farmer, &pay);
        }
        Ok(pay)
    }

    /// Oracle: ekim/hasat gerceklesmediyse teminatin tamami havuza gider ve bu
    /// niyete bagli alim sozlesmelerinin odenmemis kismi alicilara doner.
    pub fn slash(
        env: Env,
        farmer: Address,
        crop: Symbol,
        region: Symbol,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        oracle_of(&env)?.require_auth();
        let (key, mut intent) = Self::open_intent(&env, &farmer, &crop, &region)?;
        intent.settled = true;
        put(&env, &key, &intent);
        put(&env, &DataKey::Pool, &(pool_of(&env) + intent.deposit));
        for id in intent.deals.iter() {
            let dkey = DataKey::Deal(id, farmer.clone());
            if let Some(d) = get::<Deal>(&env, &dkey) {
                if d.stage < 2 {
                    fail_deal_inner(&env, id, &farmer)?;
                }
            }
        }
        Ok(intent.deposit)
    }

    // --- Sozlesmeli uretim (ForwardEscrow) --------------------------------------

    /// Alici: urun/bolge icin alim teklifi acar ve `price * max_area` tutarini kilitler.
    pub fn create_offer(
        env: Env,
        buyer: Address,
        crop: Symbol,
        region: Symbol,
        price: i128,
        max_area: i128,
    ) -> Result<u32, Error> {
        bump_instance(&env);
        buyer.require_auth();
        if price <= 0 || max_area <= 0 {
            return Err(Error::BadAmount);
        }
        demand_of(&env, &crop, &region)?;
        token_of(&env)?.transfer(&buyer, &env.current_contract_address(), &(price * max_area));
        let id: u32 = cfg(&env, &DataKey::OfferCount).unwrap_or(0);
        env.storage().instance().set(&DataKey::OfferCount, &(id + 1));
        put(
            &env,
            &DataKey::Offer(id),
            &Offer {
                buyer,
                crop,
                region,
                price,
                max_area,
                remaining: max_area,
            },
        );
        Ok(id)
    }

    /// Alici: baglanmamis kisimi geri ceker.
    pub fn cancel_offer(env: Env, offer_id: u32) -> Result<i128, Error> {
        bump_instance(&env);
        let key = DataKey::Offer(offer_id);
        let mut offer: Offer = get(&env, &key).ok_or(Error::NoOffer)?;
        offer.buyer.require_auth();
        if offer.remaining <= 0 {
            return Err(Error::OfferClosed);
        }
        let refund = offer.price * offer.remaining;
        offer.remaining = 0;
        put(&env, &key, &offer);
        token_of(&env)?.transfer(&env.current_contract_address(), &offer.buyer, &refund);
        Ok(refund)
    }

    pub fn offer_count(env: Env) -> u32 {
        bump_instance(&env);
        cfg(&env, &DataKey::OfferCount).unwrap_or(0)
    }

    pub fn get_offer(env: Env, offer_id: u32) -> Option<Offer> {
        bump_instance(&env);
        get(&env, &DataKey::Offer(offer_id))
    }

    pub fn get_deal(env: Env, offer_id: u32, farmer: Address) -> Option<Deal> {
        bump_instance(&env);
        get(&env, &DataKey::Deal(offer_id, farmer))
    }

    /// Ciftci: teklifi kabul eder. Kendi acik niyetinde sozlesmeye ayrilmamis yeterli
    /// donum olmali. Toplam tutarin %20'si hemen ciftciye odenir.
    pub fn accept_offer(
        env: Env,
        farmer: Address,
        offer_id: u32,
        area: i128,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        farmer.require_auth();
        let okey = DataKey::Offer(offer_id);
        let mut offer: Offer = get(&env, &okey).ok_or(Error::NoOffer)?;
        if offer.remaining <= 0 {
            return Err(Error::OfferClosed);
        }
        if farmer == offer.buyer {
            return Err(Error::SelfDeal);
        }
        if area <= 0 {
            return Err(Error::BadAmount);
        }
        if area > offer.remaining {
            return Err(Error::NoRoom);
        }
        let dkey = DataKey::Deal(offer_id, farmer.clone());
        if get::<Deal>(&env, &dkey).is_some() {
            return Err(Error::AlreadyDeal);
        }
        let (ikey, mut intent) =
            Self::open_intent(&env, &farmer, &offer.crop, &offer.region)?;
        if intent.area - intent.contracted < area {
            return Err(Error::NotEnoughIntent);
        }
        if intent.deals.len() >= MAX_DEALS {
            return Err(Error::TooManyDeals);
        }
        let locked = offer.price * area;
        let first = locked * STAGE0_BPS / BPS;
        offer.remaining -= area;
        intent.contracted += area;
        intent.deals.push_back(offer_id);
        put(&env, &okey, &offer);
        put(&env, &ikey, &intent);
        put(
            &env,
            &dkey,
            &Deal {
                area,
                locked,
                released: first,
                stage: 0,
            },
        );
        token_of(&env)?.transfer(&env.current_contract_address(), &farmer, &first);
        Ok(first)
    }

    /// Oracle: ekim dogrulandi; toplam odemeyi %40'a tamamlar.
    pub fn confirm_planting(env: Env, offer_id: u32, farmer: Address) -> Result<i128, Error> {
        bump_instance(&env);
        oracle_of(&env)?.require_auth();
        let dkey = DataKey::Deal(offer_id, farmer.clone());
        let mut deal: Deal = get(&env, &dkey).ok_or(Error::NoDeal)?;
        if deal.stage != 0 {
            return Err(Error::BadStage);
        }
        let pay = deal.locked * STAGE1_BPS / BPS - deal.released;
        deal.released += pay;
        deal.stage = 1;
        put(&env, &dkey, &deal);
        if pay > 0 {
            token_of(&env)?.transfer(&env.current_contract_address(), &farmer, &pay);
        }
        Ok(pay)
    }

    /// Alici veya oracle: teslim onaylandi; kalan %60 ciftciye odenir.
    pub fn confirm_delivery(
        env: Env,
        offer_id: u32,
        farmer: Address,
        by: Address,
    ) -> Result<i128, Error> {
        bump_instance(&env);
        let offer: Offer = get(&env, &DataKey::Offer(offer_id)).ok_or(Error::NoOffer)?;
        if by != offer.buyer && by != oracle_of(&env)? {
            return Err(Error::Unauthorized);
        }
        by.require_auth();
        let dkey = DataKey::Deal(offer_id, farmer.clone());
        let mut deal: Deal = get(&env, &dkey).ok_or(Error::NoDeal)?;
        if deal.stage != 1 {
            return Err(Error::BadStage);
        }
        let pay = deal.locked - deal.released;
        deal.released = deal.locked;
        deal.stage = 2;
        put(&env, &dkey, &deal);
        if pay > 0 {
            token_of(&env)?.transfer(&env.current_contract_address(), &farmer, &pay);
        }
        Ok(pay)
    }

    /// Oracle: sozlesme gerceklesmedi; odenmemis kisim aliciya doner.
    pub fn fail_deal(env: Env, offer_id: u32, farmer: Address) -> Result<i128, Error> {
        bump_instance(&env);
        oracle_of(&env)?.require_auth();
        fail_deal_inner(&env, offer_id, &farmer)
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
