/**
 * api/_admin-games.js — 🎮 the admin's tools for the three games (called from api/games.js, which checks the caller
 * is the admin before anything here runs). Not itself an API route (the leading underscore).
 *
 *   adminGameView   { uid }                         -> what they have in each game, the lists to give from, and
 *                                                      the last things given
 *   adminGameGive   { uid, game, notify, reason, … } -> gives it, and logs it (adminGameGrants):
 *     game "gk"   (🏯 Gatekeepers)  { crowns, stones, units: [unit keys], chests: [chest kinds] } — into the account
 *                                   at once (gkPlayers), the same as a reward
 *     game "wb"   (⚔️ Warband)      { medals, cmd, shards: { k, n }, chest } — into the collection (warbandPlayers):
 *                                   a commander they have already turns into its shards, as in the game; a chest is
 *                                   opened at once (what was in it is said back)
 *     game "keep" (🏰 The Keep)     { gold, xp, items: [{ id, n, r }] } — The Keep saves on the player's device, so
 *                                   it waits (keepGifts/{uid}.pending) until they next open The Keep, which adds it
 *                                   to their save and says so (api/progress.js keepGifts / keepGiftsAck)
 *   adminKeepCancel { uid, gid }                    -> a Keep gift that hasn't arrived yet, taken back
 *
 * Firestore (server-only — the rules give the browser no access):
 *   adminGameGrants/{id}  { uid, game, give, text, reason, at, by }
 *   keepGifts/{uid}       { pending: [{ gid, at, gold, xp, items: [{ id, n, r? }], note }], delivered, updatedAt }
 */
const crypto = require("crypto");
const W = require("../warband-core.js");
const GK = require("../gatekeepers-core.js");
const D = require("../dungeon-core.js");
const { catalog: gkCatalog, rankFields: gkRankFields } = require("./_gatekeepers");

const LIMITS = { crowns: 1000000, stones: 10000, medals: 1000000, shards: 100000, gold: 1000000, xp: 10000000, units: 10, chests: 10, keepItems: 20, keepN: 999, keepPending: 20 };
const isUid = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const has = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const fmt = (n) => n.toLocaleString("en-US");
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many || one + "s"}`;
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function makeAdminGames(HttpError) {
  // a whole number from 0 to max (missing: 0)
  function whole(v, max, what) {
    if (v == null || v === "") return 0;
    if (!Number.isInteger(v) || v < 0 || v > max) throw new HttpError(400, `${what}: a whole number from 0 to ${fmt(max)}.`);
    return v;
  }
  const uidOf = (body) => { if (!isUid(body.uid)) throw new HttpError(400, "Whose?"); return body.uid; };

  /* ---------------- the lists to give from ---------------- */
  let lists = null;
  function catalogs() {
    if (lists) return lists;
    const R = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
    const gkUnits = Object.values(gkCatalog()).map(u => ({ k: u.key, name: u.name, rarity: u.rarity, type: u.type }))
      .sort((a, b) => (a.type === b.type ? 0 : a.type === "hero" ? -1 : 1) || (R[b.rarity] || 0) - (R[a.rarity] || 0) || (a.name < b.name ? -1 : 1));
    const keepItems = Object.entries(D.ITEMS).map(([id, it]) => ({ id, name: it.name, icon: it.icon || "", kind: it.kind, rarity: it.rarity || "common", gear: D.isGear(id) }))
      .sort((a, b) => (a.gear === b.gear ? 0 : a.gear ? -1 : 1) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || (a.name < b.name ? -1 : 1));
    lists = {
      gkUnits,
      gkChests: GK.CHEST_ORDER.map(t => ({ t, icon: GK.CHESTS[t].icon, name: GK.CHESTS[t].name })),
      wbCmds: W.CMD_KEYS.map(k => ({ k, name: W.COMMANDERS[k].name, icon: W.COMMANDERS[k].icon })),
      wbChests: Object.keys(W.CHESTS).map(k => ({ k, icon: W.CHESTS[k].icon, name: W.CHESTS[k].name })),
      wbCmdMax: W.CMD_MAX,
      keepItems,
      gearRarities: D.RARITY_ORDER.filter(r => has(D.GEAR_RARITY, r))
    };
    return lists;
  }

  /* ---------------- what they have ---------------- */
  async function view(db, body) {
    const uid = uidOf(body);
    const [gkSnap, wbSnap, keepSnap, giftSnap, logSnap] = await Promise.all([
      db.collection("gkPlayers").doc(uid).get(), db.collection("warbandPlayers").doc(uid).get(), db.collection("keepSaves").doc(uid).get(),
      db.collection("keepGifts").doc(uid).get(), db.collection("adminGameGrants").where("uid", "==", uid).get()
    ]);
    const cat = gkCatalog();
    let gk = null;
    if (gkSnap.exists) {
      let raw = null; try { raw = JSON.parse(gkSnap.data().data); } catch (e) { raw = null; }
      const p = GK.cleanAccount(raw), chests = {};
      p.chests.forEach(c => { chests[c.t] = (chests[c.t] || 0) + 1; });
      gk = { started: !!p.starter, crowns: p.crowns, stones: p.stones, stars: GK.totalStars(p), chests, chestRoom: GK.MAX_CHESTS - p.chests.length,
        units: p.units.map(u => ({ k: u.k, name: cat[u.k] ? cat[u.k].name : u.k, rarity: cat[u.k] ? cat[u.k].rarity : "", type: cat[u.k] ? cat[u.k].type : "", lv: u.lv, asc: u.asc })) };
    }
    let wb = null;
    if (wbSnap.exists) {
      const x = wbSnap.data(), meta = W.metaOf(x);
      wb = { medals: meta.medals, pick: meta.pick, cmds: Object.keys(meta.cmds).map(k => ({ k, name: W.COMMANDERS[k].name, icon: W.COMMANDERS[k].icon, lv: meta.cmds[k].lv, sh: meta.cmds[k].sh })),
        rank: x.rank ? { season: x.rank.season || "", rp: Math.max(0, Math.floor(Number(x.rank.rp) || 0)) } : null };
    }
    let keep = null;
    const pending = giftSnap.exists && Array.isArray(giftSnap.data().pending) ? giftSnap.data().pending : [];
    if (keepSnap.exists || pending.length) {
      let save = null;
      if (keepSnap.exists) { try { save = JSON.parse(keepSnap.data().json); } catch (e) { save = null; } }
      const k = keepSnap.exists ? keepSnap.data() : {};
      keep = { saved: !!save, lv: Math.max(1, k.lv | 0), kills: Math.max(0, k.kills | 0), gold: save ? Math.max(0, Math.floor(Number(save.gold) || 0)) : 0,
        cls: save && typeof save.cls === "string" && D.CLASSES[save.cls] ? D.CLASSES[save.cls].name : "", savedAt: Number(k.updatedAt) || 0,
        pending: pending.map(g => ({ gid: g.gid, at: g.at, text: g.text || keepText(g) })) };
    }
    const log = logSnap.docs.map(d => d.data()).sort((a, b) => b.at - a.at).slice(0, 15).map(l => ({ at: l.at, game: l.game, text: l.text, reason: l.reason || "" }));
    return { ok: true, uid, gk, wb, keep, log, catalog: catalogs() };
  }

  /* ---------------- giving ---------------- */
  function keepText(g) {
    return [g.gold ? `🔶 ${plural(g.gold, "shard")}` : "", g.xp ? `⭐ ${fmt(g.xp)} XP` : "",
      ...(g.items || []).map(x => { const it = D.ITEMS[x.id]; return it ? `${it.icon || ""} ${x.r ? x.r + " " : ""}${it.name}${x.n > 1 ? " ×" + x.n : ""}`.trim() : x.id; })].filter(Boolean).join(" · ");
  }
  async function giveGk(db, uid, body, now) {
    const crowns = whole(body.crowns, LIMITS.crowns, "👑 Crowns"), stones = whole(body.stones, LIMITS.stones, "✴️ Gatestones");
    const units = Array.isArray(body.units) ? body.units : [], chests = Array.isArray(body.chests) ? body.chests : [];
    const cat = gkCatalog();
    if (units.length > LIMITS.units || !units.every(k => has(cat, k))) throw new HttpError(400, `Pick up to ${LIMITS.units} troops or heroes from the list.`);
    if (chests.length > LIMITS.chests || !chests.every(t => has(GK.CHESTS, t))) throw new HttpError(400, `Pick up to ${LIMITS.chests} chests from the list.`);
    if (!crowns && !stones && !units.length && !chests.length) throw new HttpError(400, "Pick something to give.");
    const ref = db.collection("gkPlayers").doc(uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      let raw = null;
      if (snap.exists) { try { raw = JSON.parse(snap.data().data); } catch (e) { raw = null; } }
      const p = GK.cleanAccount(raw);
      if (p.chests.length + chests.length > GK.MAX_CHESTS) throw new HttpError(400, `They have room for ${GK.MAX_CHESTS - p.chests.length} more chest${GK.MAX_CHESTS - p.chests.length === 1 ? "" : "s"} (${GK.MAX_CHESTS} at most).`);
      p.crowns += crowns; p.stones += stones;
      units.forEach(k => GK.addUnit(p, k));
      chests.forEach(t => GK.addChest(p, t));
      tx.set(ref, { data: JSON.stringify(p), updatedAt: now, ...gkRankFields(p) });
      const text = [crowns ? `👑 ${plural(crowns, "crown")}` : "", stones ? `✴️ ${plural(stones, "gatestone")}` : "",
        ...units.map(k => `${cat[k].type === "hero" ? "🧙" : "🛡️"} ${cat[k].name} (${cat[k].rarity} ${cat[k].type})`),
        ...chests.map(t => `${GK.CHESTS[t].icon} ${GK.CHESTS[t].name}`)].filter(Boolean).join(" · ");
      return { give: { crowns, stones, units, chests }, text, started: !!p.starter };
    });
  }
  async function giveWb(db, uid, body, now) {
    const medals = whole(body.medals, LIMITS.medals, "🎖️ Medals");
    const cmd = body.cmd == null || body.cmd === "" ? null : body.cmd;
    if (cmd !== null && !has(W.COMMANDERS, cmd)) throw new HttpError(400, "Pick a commander from the list.");
    const sh = body.shards && typeof body.shards === "object" ? body.shards : null;
    const shardN = sh ? whole(sh.n, LIMITS.shards, "Shards") : 0, shardK = shardN ? sh.k : null;
    if (shardN && !has(W.COMMANDERS, shardK)) throw new HttpError(400, "Whose shards? Pick a commander.");
    const chest = body.chest == null || body.chest === "" ? null : body.chest;
    if (chest !== null && !has(W.CHESTS, chest)) throw new HttpError(400, "Pick a chest from the list.");
    if (!medals && !cmd && !shardN && !chest) throw new HttpError(400, "Pick something to give.");
    const ref = db.collection("warbandPlayers").doc(uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const meta = W.metaOf(snap.exists ? snap.data() : {}), got = W.newGot();
      const r = W.rng(crypto.randomBytes(8).toString("hex"));
      if (medals || cmd) W.grant(meta, { medals, cmd }, r, got);
      if (shardN) {
        const c = meta.cmds[shardK];
        if (!c) throw new HttpError(400, `They don't have ${W.COMMANDERS[shardK].name} — give the commander too (it's given first).`);
        if (c.lv >= W.CMD_MAX) throw new HttpError(400, `${W.COMMANDERS[shardK].name} is at the top level — shards would do nothing.`);
        c.sh = Math.min(999999, c.sh + shardN); got.shards[shardK] = (got.shards[shardK] || 0) + shardN;
      }
      if (chest) W.openChest(meta, chest, r, got, true); // (no 🍀 luck: the site's things would need paying here too)
      tx.set(ref, { medals: meta.medals, cmds: meta.cmds, updatedAt: now }, { merge: true });
      return { give: { medals, cmd, shards: shardN ? { k: shardK, n: shardN } : null, chest }, text: W.gotText(got) };
    });
  }
  async function giveKeep(db, uid, body, now) {
    const gold = whole(body.gold, LIMITS.gold, "🔶 Shards"), xp = whole(body.xp, LIMITS.xp, "⭐ XP");
    const list = Array.isArray(body.items) ? body.items : [];
    if (list.length > LIMITS.keepItems) throw new HttpError(400, `Up to ${LIMITS.keepItems} things at a time.`);
    const items = list.map(x => {
      if (!x || typeof x !== "object" || !has(D.ITEMS, x.id)) throw new HttpError(400, "Pick things from The Keep's list.");
      const n = x.n == null ? 1 : x.n;
      if (!Number.isInteger(n) || n < 1 || n > LIMITS.keepN) throw new HttpError(400, `How many: 1 to ${LIMITS.keepN}.`);
      if (!D.isGear(x.id)) return { id: x.id, n };
      const r = x.r == null || x.r === "" ? D.ITEMS[x.id].rarity : x.r;
      if (!has(D.GEAR_RARITY, r)) throw new HttpError(400, "Pick the gear's rarity from the list.");
      return { id: x.id, n, r };
    });
    if (!gold && !xp && !items.length) throw new HttpError(400, "Pick something to give.");
    const note = clean(body.reason, 200);
    const ref = db.collection("keepGifts").doc(uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const pending = snap.exists && Array.isArray(snap.data().pending) ? snap.data().pending : [];
      if (pending.length >= LIMITS.keepPending) throw new HttpError(400, `${LIMITS.keepPending} Keep gifts are already waiting for them — wait till they open The Keep.`);
      const gift = { gid: now.toString(36) + crypto.randomBytes(4).toString("hex"), at: now, gold, xp, items, note };
      gift.text = keepText(gift);
      tx.set(ref, { pending: [...pending, gift], updatedAt: now }, { merge: true });
      return { give: { gold, xp, items, gid: gift.gid }, text: gift.text, waiting: true };
    });
  }
  const GAMES = { gk: { name: "🏯 Gatekeepers", give: giveGk }, wb: { name: "⚔️ Warband", give: giveWb }, keep: { name: "🏰 The Keep", give: giveKeep } };

  async function give(db, adminUid, body, now) {
    const uid = uidOf(body);
    const G = has(GAMES, body.game) ? GAMES[body.game] : null;
    if (!G) throw new HttpError(400, "Which game?");
    const reason = clean(body.reason, 200);
    const r = await G.give(db, uid, body, now);
    await db.collection("adminGameGrants").doc(now.toString(36) + crypto.randomBytes(5).toString("hex"))
      .set({ uid, game: body.game, give: r.give, text: r.text, reason, at: now, by: adminUid });
    if (body.notify === true && r.text) {
      try {
        await db.collection("users").doc(uid).collection("personalNotifications").add({
          type: "gameGift", title: `🎁 A gift in ${G.name}!`,
          body: `An admin sent you: ${r.text}.${reason ? " " + reason : ""} ${body.game === "keep" ? "It's added the next time you open The Keep." : "It's in your account in the game now."}`,
          createdAt: now, read: false
        });
      } catch (e) { console.warn(`Couldn't notify ${uid} about a game gift:`, e.message); }
    }
    return { ok: true, game: body.game, text: r.text, ...(r.waiting ? { waiting: true } : {}), ...(r.started === false ? { notStarted: true } : {}) };
  }

  async function cancelKeep(db, body, now) {
    const uid = uidOf(body);
    if (typeof body.gid !== "string" || !body.gid) throw new HttpError(400, "Which gift?");
    const ref = db.collection("keepGifts").doc(uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const pending = snap.exists && Array.isArray(snap.data().pending) ? snap.data().pending : [];
      const left = pending.filter(g => g.gid !== body.gid);
      if (left.length === pending.length) throw new HttpError(409, "That gift isn't waiting any more — they may have opened The Keep already.");
      tx.set(ref, { pending: left, updatedAt: now }, { merge: true });
      return { ok: true, cancelled: body.gid };
    });
  }

  return { view, give, cancelKeep, keepText, LIMITS };
}

const ADMIN_GAME_ACTIONS = ["adminGameView", "adminGameGive", "adminKeepCancel"];
module.exports = { makeAdminGames, ADMIN_GAME_ACTIONS };
