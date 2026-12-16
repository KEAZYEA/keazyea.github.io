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
 *   gkStart    { level, squad }        -> ⚔️ a match on an open stage (1–30) or today's map ("d:YYYY-MM-DD"),
 *                                         with 1–6 of your units (ids): { match }
 *   gkFinish   { matchId, log }        -> the match played again from its moves: { result, rewards }
 *   gkQuit     { matchId }             -> 🏳️ left: nothing paid
 *   gkLevel    { unit, n }             -> ⬆ up to n levels (XP + 👑)
 *   gkAscend   { unit }                -> ✴️ a breakthrough (a ★ and a perk)
 *   gkMerge    { unit, fodder: [ids] } -> 🔥 others merged into it (their XP)
 * Each answers with `me`: the account as the page shows it.
 *
 * 🔒 Not open yet (GK_OPEN, below): only the owner's account (ADMIN_UID) gets in — anyone else is refused
 * here, whatever their page says. To open it to everyone: GK_OPEN = true (and GATEKEEPERS_OPEN in appState.js).
 *
 * Firestore: gkPlayers/{uid} { data: JSON (the account), updatedAt } — read and written only here
 * (the Firebase rules give the browser no access to it).
 */
const crypto = require("crypto");
const GK = require("../gatekeepers-core.js");
const W = require("../warband-core.js");
const { loadUnits } = require("./_units");
const { ADMIN_UID } = require("./_lib");

const GK_OPEN = false;

let gkCat = null;
const catalog = () => (gkCat || (gkCat = W.catalog(loadUnits())));
const ref = (db, uid) => db.collection("gkPlayers").doc(uid);
const isId = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(s);
const isLevel = (x) => (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= GK.STAGES.length) || (typeof x === "string" && GK.isDaily(x));

// the account in a transaction: fn changes it (or throws a sentence for the player); it's saved after
async function withAccount(db, uid, now, HttpError, fn) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref(db, uid));
    let raw = null;
    if (snap.exists) { try { raw = JSON.parse(snap.data().data); } catch (e) { raw = null; } }
    const p = GK.cleanAccount(raw);
    let out;
    try { out = fn(p) || {}; }
    catch (e) {
      if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) throw e; // (a bug, not a refusal)
      throw new HttpError(e.status || 400, e.message);
    }
    tx.set(ref(db, uid), { data: JSON.stringify(p), updatedAt: now });
    return { ok: true, ...out, me: GK.view(p) };
  });
}

async function gkAction(action, db, uid, body, now, deps) {
  const { HttpError, assertNotBanned } = deps;
  if (!GK_OPEN && uid !== ADMIN_UID) throw new HttpError(403, "Gatekeepers isn't open yet.");
  const cat = catalog();
  switch (action) {
    case "gkGet": {
      const snap = await ref(db, uid).get();
      let raw = null;
      if (snap.exists) { try { raw = JSON.parse(snap.data().data); } catch (e) { raw = null; } }
      return { ok: true, me: GK.view(GK.cleanAccount(raw)), day: GK.sgDay(now) };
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
      const rnd = () => crypto.randomInt(0, 1e9) / 1e9;
      return withAccount(db, uid, now, HttpError, (p) => {
        return GK.resultView(GK.finishMatch(cat, p, body.matchId, body.log || [], now, rnd));
      });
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
    default:
      throw new HttpError(400, "Unknown action.");
  }
}

const GK_ACTIONS = ["gkGet", "gkPick", "gkStart", "gkFinish", "gkQuit", "gkLevel", "gkAscend", "gkMerge"];
module.exports = { gkAction, GK_ACTIONS, GK_OPEN };
