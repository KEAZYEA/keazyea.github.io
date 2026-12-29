/**
 * api/_gatekeepers.js — 🏯 Gatekeepers on your account (called from api/games.js; the rules are
 * gatekeepers-core.js, the same file the page plays with).
 *
 * Your units, 👑 crowns, ✴️ gatestones and stage ★ are kept here, so a match is paid only for what
 * really happened: the page plays it, then sends what you did (each tap and the tick it was on); this
 * plays the match again from those moves and pays for that result.
 *
 *   gkGet                              -> your account (new: no hero yet)
 *   gkPick     { k }                   -> 🧙 your first hero (1 of GK.STARTERS), and the starting troops
 *   gkStart    { level, squad }        -> ⚔️ a match on an open stage (1–60) or today's map ("d:YYYY-MM-DD"),
 *                                         with 1–6 of your units (ids): { match }
 *   gkFinish   { matchId, log }        -> the match played again from its moves: { result, rewards }
 *   gkQuit     { matchId }             -> 🏳️ left: nothing paid
 *   gkLevel    { unit, n }             -> ⬆ up to n levels (XP + 👑)
 *   gkAscend   { unit }                -> ✴️ a breakthrough (a ★ and a perk)
 *   gkMerge    { unit, fodder: [ids] } -> 🔥 others merged into it (their XP)
 *   gkClaim    { kind: "d"|"w", i }    -> 📜 a finished daily / weekly mission's reward (i: 0–4), or the chest for
 *                                         all five (i: "all")
 *   gkOpen     { chest }               -> 🧰 a chest opened here (what's in it is rolled here): { opened }
 *   gkAch      { a }                   -> 🏆 an achievement's next tier (a: its key), or every one ready (a: "all")
 *   gkShop     { i }                   -> 🛒 one of today's offers, for 👑 (i: 0–3 the chests and ✴️, 4–5 the troop and the
 *                                         hero), or { i: "gift" }: 🎁 today's free gift
 *   (gkGet also says your 🪙 balance: the 🛒 shop's converter shows it)
 *   gkConvert  { tokens }              -> 🪙 → 👑 (GK.TOKEN_CROWNS each), taken from your wallet — never the other way
 * Each answers with `me`: the account as the page shows it.
 *
 * 🪙 ✨ 💗 🧰 The site's own currencies (the missions' and achievements' rewards, ✨ in the first chests each day,
 * 💎 the ones you picked up in a match — at most GK.DROP_CAPS a day) are paid into tokenWallets/{uid} and
 * inventories/{uid} in the same transaction as the account — like Warband's prizes. 🪙 turned into 👑 come out of
 * the wallet in the same way, logged in chestOpens (currency "tokens") for the admin's token check.
 *
 * 🔓 Open to everyone (GK_OPEN, below — 2026-12-17). Set to false to close it again: then only the owner's account
 * (ADMIN_UID) gets in, anyone else is refused here, whatever their page says (and GATEKEEPERS_OPEN in appState.js).
 *
 * Firestore: gkPlayers/{uid} { data: JSON (the account), updatedAt, stars, cleared, gkScore } — read and written only
 * here (the Firebase rules give the browser no access to it). 🏆 stars (★ earned), cleared (stages with a ★) and
 * gkScore (stars × 100 + cleared: what the board's ordered by — api/games.js gameBoard) are kept beside the account
 * each time it's saved, and filled in by gkGet for an account saved before they were (2026-12-18).
 */
const crypto = require("crypto");
const { FieldValue } = require("firebase-admin/firestore");
const GK = require("../gatekeepers-core.js");
const W = require("../warband-core.js");
const { loadUnits } = require("./_units");
const { ADMIN_UID, gwTicketsPlus } = require("./_lib");

const GK_OPEN = true;

let gkCat = null;
const catalog = () => (gkCat || (gkCat = W.catalog(loadUnits(), { dummies: false }))); // (no 🎯 Warband dummies: never in a chest)
const ref = (db, uid) => db.collection("gkPlayers").doc(uid);
const isId = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(s);
const isLevel = (x) => (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= GK.STAGES.length) || (typeof x === "string" && GK.isDaily(x));
const rnd = () => crypto.randomInt(0, 1e9) / 1e9;
// 🏆 what the board ranks you by: ★ earned, then stages cleared (equal: the same place)
function rankFields(p) {
  const stars = Math.max(0, GK.totalStars(p) | 0), cleared = Object.values(p.stars || {}).filter(x => (x | 0) > 0).length;
  return { stars, cleared, gkScore: stars * 100 + cleared };
}

// 🪙 ✨ 💗 🧰 🎟️ the site's currencies, added to the wallet and the inventory (site: { tokens, stardust, hearts, draws,
// tickets — 🎟️ weekly giveaway tickets, kept till used })
function payWrites(tx, now, refs, snaps, site) {
  const tokens = site.tokens | 0, inv = snaps.inv.exists ? snaps.inv.data() : {}, add = {};
  if (tokens > 0) tx.set(refs.wallet, { balance: (snaps.wallet.exists ? snaps.wallet.data().balance || 0 : 0) + tokens, lifetimeEarned: FieldValue.increment(tokens), updatedAt: now }, { merge: true });
  if (site.stardust > 0) add.stardust = Math.max(0, inv.stardust || 0) + site.stardust;
  if (site.hearts > 0) add.hearts = Math.max(0, inv.hearts || 0) + site.hearts;
  if (site.draws > 0) add.freeDraws = Math.max(0, inv.freeDraws || 0) + site.draws;
  if (site.tickets > 0) add.gwTickets = gwTicketsPlus(inv, site.tickets);
  if (Object.keys(add).length) tx.set(refs.inv, { ...add, updatedAt: now }, { merge: true });
}
const siteSum = (list) => { const t = {}; list.forEach(s => GK.SITE.forEach(k => { if (s && s[k] > 0) t[k] = (t[k] || 0) + s[k]; })); return t; };

// the account in a transaction (its missions made current for today): fn changes it (or throws a sentence for the
// player); it's saved after. `pays`: fn is told the wallet's 🪙 (fn(p, balance)) and may return `site` — the site's
// currencies, paid in the same transaction — and `spend`: 🪙 taken from the wallet (logged)
async function withAccount(db, uid, now, HttpError, fn, pays) {
  return db.runTransaction(async (tx) => {
    const refs = { wallet: db.collection("tokenWallets").doc(uid), inv: db.collection("inventories").doc(uid) };
    const [snap, wallet, inv] = pays ? await tx.getAll(ref(db, uid), refs.wallet, refs.inv) : [await tx.get(ref(db, uid))];
    let raw = null;
    if (snap.exists) { try { raw = JSON.parse(snap.data().data); } catch (e) { raw = null; } }
    const p = GK.rollQuests(GK.cleanAccount(raw), now);
    const balance = pays && wallet.exists ? Math.max(0, wallet.data().balance || 0) : 0;
    let out;
    try { out = fn(p, balance) || {}; }
    catch (e) {
      if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) throw e; // (a bug, not a refusal)
      throw new HttpError(e.status || 400, e.message);
    }
    tx.set(ref(db, uid), { data: JSON.stringify(p), updatedAt: now, ...rankFields(p) });
    const spend = pays ? Math.max(0, out.spend | 0) : 0;
    if (spend > 0) {
      if (spend > balance) throw new HttpError(400, `You have ${balance} 🪙.`);
      tx.set(refs.wallet, { balance: balance - spend, updatedAt: now }, { merge: true });
      tx.set(db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex")),
        { uid, kind: "gkConvert", count: 0, free: false, price: spend, refund: 0, currency: "tokens", crownsGot: out.crownsGot | 0, results: [], at: now });
    }
    if (pays && out.site) payWrites(tx, now, refs, { wallet: spend > 0 ? { exists: true, data: () => ({ balance: balance - spend }) } : wallet, inv }, out.site);
    const res = { ok: true, ...out, me: GK.view(p) };
    delete res.spend;
    if (pays) res.balance = balance - spend + (out.site && out.site.tokens > 0 ? out.site.tokens | 0 : 0);
    return res;
  });
}

async function gkAction(action, db, uid, body, now, deps) {
  const { HttpError, assertNotBanned } = deps;
  if (!GK_OPEN && uid !== ADMIN_UID) throw new HttpError(403, "Gatekeepers isn't open yet.");
  const cat = catalog();
  switch (action) {
    case "gkGet": {
      const [snap, wallet] = await Promise.all([ref(db, uid).get(), db.collection("tokenWallets").doc(uid).get()]);
      let raw = null;
      if (snap.exists) { try { raw = JSON.parse(snap.data().data); } catch (e) { raw = null; } }
      const acct = GK.cleanAccount(raw);
      if (snap.exists && typeof snap.data().gkScore !== "number") await ref(db, uid).set(rankFields(acct), { merge: true }); // (🏆 saved before the board)
      return { ok: true, me: GK.view(GK.rollQuests(acct, now)), day: GK.sgDay(now), week: GK.sgWeek(now), balance: wallet.exists ? Math.max(0, wallet.data().balance || 0) : 0 };
    }
    case "gkPick":
      if (typeof body.k !== "string") throw new HttpError(400, "Pick a hero.");
      return withAccount(db, uid, now, HttpError, (p) => { GK.pickStarter(cat, p, body.k); });
    case "gkStart": {
      if (!isLevel(body.level)) throw new HttpError(400, "No such stage.");
      if (!Array.isArray(body.squad) || !body.squad.length || body.squad.length > GK.SQUAD || !body.squad.every(isId)) throw new HttpError(400, `Pick 1–${GK.SQUAD} units for your squad.`);
      await assertNotBanned(db, uid);
      const matchId = crypto.randomBytes(12).toString("hex");
      return withAccount(db, uid, now, HttpError, (p) => ({ match: GK.startMatch(cat, p, body.level, body.squad, now, matchId) }));
    }
    case "gkFinish": {
      if (!isId(body.matchId)) throw new HttpError(400, "Missing match.");
      if (body.log != null && !Array.isArray(body.log)) throw new HttpError(400, "Bad moves.");
      return withAccount(db, uid, now, HttpError, (p) => {
        const r = GK.finishMatch(cat, p, body.matchId, body.log || [], now, rnd);
        return { ...GK.resultView(r), site: r.site };
      }, true);
    }
    case "gkQuit":
      if (!isId(body.matchId)) throw new HttpError(400, "Missing match.");
      return withAccount(db, uid, now, HttpError, (p) => { GK.quitMatch(p, body.matchId); });
    case "gkLevel":
      if (!isId(body.unit)) throw new HttpError(400, "Pick a unit.");
      return withAccount(db, uid, now, HttpError, (p) => { const r = GK.levelUp(p, body.unit, Number(body.n) || 1); return { levels: r.levels, spent: r.crowns }; });
    case "gkAscend":
      if (!isId(body.unit)) throw new HttpError(400, "Pick a unit.");
      return withAccount(db, uid, now, HttpError, (p) => { GK.ascend(p, body.unit); });
    case "gkMerge":
      if (!isId(body.unit) || !Array.isArray(body.fodder) || !body.fodder.length || body.fodder.length > 50 || !body.fodder.every(isId)) throw new HttpError(400, "Pick the units to merge.");
      return withAccount(db, uid, now, HttpError, (p) => { const r = GK.merge(cat, p, body.unit, body.fodder); return { xp: r.xp }; });
    case "gkClaim":
      if ((body.kind !== "d" && body.kind !== "w") || !(body.i === "all" || (Number.isInteger(body.i) && body.i >= 0 && body.i < GK.MISSION_COUNT))) throw new HttpError(400, "No such mission.");
      return withAccount(db, uid, now, HttpError, (p) => {
        const r = GK.claimMission(p, body.kind, body.i, now);
        return { claimed: { crowns: r.crowns, stones: r.stones, xp: r.xp, chest: r.chest, site: r.site }, site: r.site };
      }, true);
    case "gkOpen":
      if (!(isId(body.chest) || body.chest === "all")) throw new HttpError(400, "Pick a chest.");
      return withAccount(db, uid, now, HttpError, (p) => {
        const ids = body.chest === "all" ? p.chests.map(c => c.id) : [body.chest];
        if (!ids.length) throw new Error("You haven't any chests.");
        const opened = ids.map(id => GK.openChest(cat, p, id, rnd, now));
        return { opened: opened.map(GK.chestView), site: siteSum(opened.map(o => o.site)) };
      }, true);
    case "gkAch":
      if (typeof body.a !== "string" || !(body.a === "all" || GK.ACHIEVEMENTS.some(x => x.k === body.a))) throw new HttpError(400, "No such achievement.");
      return withAccount(db, uid, now, HttpError, (p) => {
        const r = GK.claimAch(p, body.a);
        return { claimed: r, site: r.site };
      }, true);
    case "gkShop":
      if (body.i === "gift") return withAccount(db, uid, now, HttpError, (p) => ({ gift: GK.claimGift(p, now) }));
      if (!(Number.isInteger(body.i) && body.i >= 0 && body.i < GK.SHOP_SIZE)) throw new HttpError(400, "No such offer.");
      return withAccount(db, uid, now, HttpError, (p) => { const r = GK.buyShop(p, body.i, now, cat); return { bought: { offer: r.offer, stones: r.stones || 0, chest: r.chest || null, unit: r.unit || null } }; });
    case "gkConvert":
      if (!(Number.isInteger(body.tokens) && body.tokens >= 1 && body.tokens <= 10000)) throw new HttpError(400, "Pick how many 🪙 to turn into 👑.");
      await assertNotBanned(db, uid);
      return withAccount(db, uid, now, HttpError, (p, balance) => {
        const r = GK.convertTokens(p, body.tokens, balance);
        return { converted: r, spend: r.tokens, crownsGot: r.crowns };
      }, true);
    default:
      throw new HttpError(400, "Unknown action.");
  }
}

const GK_ACTIONS = ["gkGet", "gkPick", "gkStart", "gkFinish", "gkQuit", "gkLevel", "gkAscend", "gkMerge", "gkClaim", "gkOpen", "gkAch", "gkShop", "gkConvert"];
module.exports = { gkAction, GK_ACTIONS, GK_OPEN, rankFields, catalog };
