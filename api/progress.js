/**
 * api/progress.js
 * Achievements (claimed for tokens), profile badges, profile likes and item
 * chests. Tokens and items are only ever changed here, on the server; the
 * rules (progress-core.js) are shared with the pages so both show the same.
 *
 * POST JSON { action, ... } with "Authorization: Bearer <Firebase ID token>":
 *   status                     -> what you've counted for each achievement, what's
 *                                 claimed, your badges, items, perks, likes, balance
 *   track   { kind, proofId }  -> counts one thing you did, checked against the
 *                                 database by id (kind: post, comment, visit, secret)
 *   claim   { achievementId }  -> pays every tier of it you've reached and not
 *   claim   { all: true }         claimed yet (or of every achievement)
 *   badges  { badges: [ids] }  -> the achievements shown on your profile (3, or 4
 *                                 with the Badge Pin)
 *   like / unlike { targetUid } -> 👍 someone's profile (or take it back)
 *   convertTokens { tokens }   -> 🪙 → ✨ (P.STARDUST.perToken each) — never the other way
 *   openChest { count, free }  -> 1 or 10 draws from the chest, for ✨ (a 10-draw has at
 *                                 least one Rare); free: true spends a free draw
 *                                 (from a Gold achievement tier) instead of tokens
 *   equipStyle { type, id }    -> shows one of your borders / name effects / chat
 *                                 bubbles (id null takes it off)
 *   saveOutfit { outfit, look, equip } -> one of your 🧍 looks (C.cleanOutfit: its
 *                                 body, and only items you own, one per slot);
 *                                 equip: true also wears it
 *   equipLook { look }         -> wear another of your looks (the one everyone sees)
 *   buyLookSlot                -> one more look, for C.lookPrice tokens
 *   renameLook { look, name }  -> ✏️ a look's name (C.cleanLookName; "" = "Look N")
 *   sendHeart { toUid }        -> 💗 a heart to a friend: once a day each, up to
 *                                 P.heartsPerDay(vip) a day; it waits for them to collect;
 *                                 the day's 5th (P.HEARTS.perDay) gives you P.HEARTS.dayBonus 💗
 *   collectHearts { fromUid }  -> collect the hearts friends sent you (one, or all)
 *   heartStatus { uid }        -> your 💗, who you've sent one to today, hearts waiting
 *                                 for you, and (uid) whether that player's your friend
 *   heartSpin                  -> 🎡 one Heart Shop spin (P.HEARTS.spinCost 💗; + spinStardust ✨)
 *   buyHeartItem { id }        -> a Heart Shop thing, for its P.heartPrice 💗
 *   buySet { id }              -> 👘 every piece of an outfit set (P.SETS), for its ✨ price
 *   buyItem { id, deal }       -> one chest item or style outright, for P.buyPrice ✨
 *                                 (well above a draw; deal: today's Daily Deal price);
 *                                 logged with the chest opens
 *   xmasBuy { cal }            -> ⭐ Premium for a calendar (P.CALS — cal: its id, December's if left out;
 *                                 C.price 🪙, sold in its month only)
 *   xmasOpen { cal, track, day } -> 🚪 open a calendar door ("free": that day only; "prem":
 *   xmasOpen { cal, all: true }    any day up to today, until C.claimUntil) — or every one you can
 *                                 (after that, status opens the Premium ones left, once)
 *   trickOrTreat { count }     -> 1 or 10 knocks at an event's door (P.EVENTS),
 *                                 only while it's on; each a treat or a trick
 *   keepLoad {}                -> 🏰 The Keep's progress kept on your account ({ save, t }, or save: null)
 *   keepSave { save }          -> keeps it there (the page merges it with the device's own first —
 *                                  dungeon-core.js mergeSaves), so a phone and a computer share one
 *   keepAch { ids }            -> 🏆 The Keep's achievements (D.KEEP_ACH, tiered like the site's): each
 *                                  tier reached and not yet paid — 🪙 ✨ 💗 or something to wear on your
 *                                  account (and ⚔️ The Keep's gear, which the page puts in your bag) —
 *                                  when your kept progress (keepSaves) reaches it (D.keepAchProgress), once
 *   keepAchStatus {}           -> 🏆 how many tiers of each you've had paid ({ claimed: { id: tiers } })
 *   keepBonus { which }        -> 🌟 The Keep's big rewards (Q.BONUS): "day" — every one of today's daily quests done;
 *                                  "week" — the week's contract done (Q.bonusReady, on your kept progress) — ✨ 💗 🪙 on
 *                                  your account, once a day / once a week (keepBonus/{uid})
 *   keepBonusStatus {}         -> 🌟 which day / week each was last paid for ({ day, week })
 *   keepStoryReward { story }  -> 🏰 a story's reward on your account (Story 1: 🛡️ the Warden's Crest), once —
 *                                  when your kept progress (keepSaves) shows the story done
 *   keepGifts {}               -> 🎁 what the admin's given you in The Keep that hasn't reached your save yet
 *                                 (keepGifts/{uid}.pending: [{ gid, gold, xp, items: [{ id, n, r? }], text }]) — the
 *                                 page adds each to the save (once: the save keeps the gids it's had), then:
 *   keepGiftsAck { ids }       -> those have arrived: off the list (so nothing's lost if the page closes in between —
 *                                 it comes again, and the save's gids keep it from being added twice)
 *   keepFinds { ids }          -> 🏰 The Keep: D.FIND_TOKENS 🪙 for each of its rare-or-better
 *                                 things (D.findPays) you've found — once per thing per account, ever
 *
 * Claiming an achievement's Gold tier also adds a free chest draw, and
 * its Mythic tier the exclusive items in P.ACHIEVEMENT_REWARDS.
 *
 * What's counted, and where from:
 *   posts, comments, visits, likesGiven, secret — one event doc each, with a
 *     fixed id (e.g. "comment_f_<postId>"), so nothing counts twice:
 *     achievementEvents/{uid}/events/{eventId}  { kind, at }
 *   logins, puzzles   — your claim docs (tokenWallets/{uid}/claims)
 *   weekly            — your weekly giveaway entries (giveawayEntries)
 *   purchases         — token pack captures + subscription payments
 *   lbTop5            — weekly Games winners lists (gameLeaderboards/{week})
 *   likesReceived     — playerCards/{uid}.likeCount + heartsGot (💗 replaced 👍)
 *   likesGiven        — like events + inventories/{uid}.heartsSent
 *   heartSpins        — inventories/{uid}.heartSpins
 *   gamePoints        — achievementStats/{uid}.gamePoints, added to by api/games.js
 *   items             — inventories/{uid}.items
 *   wbWins, wbTop4    — your Warband matches finished 1st / in the top 2 (warbandRuns, by uid and place; 4 players since
 *                       2026-12-19 — the id stays wbTop4 so claims already made keep counting)
 *   wbRank            — your best Warband ranked tier + 1 (warbandPlayers/{uid}: rank, lastSeason, bestEver)
 *
 * Data (written only here and in api/games.js; the Firestore rules let
 * clients read their own, and anyone signed in read playerCards):
 *   achievementStats/{uid}   { claimed: {achievementId: tiers}, gamePoints, backfilledAt }
 *   playerCards/{uid}        { badges: [{a, t}], likeCount, itemCount,
 *                              style: {border, name, bubble},
 *                              outfit: {base, wear} (the look you wear),
 *                              outfits: [looks], equipped: index }   (public)
 *   profileLikes/{target}/likers/{uid}  { active, at }
 *   inventories/{uid}        { items: {id: {at}} (items and styles), perks, count, freeDraws,
 *                              hearts (💗 to spend), heartsSent, heartSpins,
 *                              stardust (✨ — from logins (api/tokens.js), the Heart Spin, tiers, duplicates),
 *                              gwTickets { have, used: {week: n} } (🎟️ weekly giveaway tickets — won in ⚔️ Warband,
 *                              used with useTicket, taken back out with unuseTicket; giveawayBox — every ticket in this week's box, no sign-in) }
 *   chestOpens/{id}          … currency: "stardust" (from ✨ on; older ones were 🪙),
 *                              kind "convert": 🪙 spent on ✨ (the admin's token check counts it)
 *   playerCards/{uid}        … heartsGot (💗 received, public), lookNames: [names]
 *   heartDays/{uid}_{day}    { to: [uids] } — who you've sent a heart to that day
 *   heartGifts/{to}_{day}_{from}  { to, from, fromName, day, at, collected } — a heart
 *                              waiting to be collected (then collected: true)
 *   chestOpens/{id}          a log of every chest opened
 *   keepSaves/{uid}          { json, t, size, updatedAt, lv, kills, keepScore } — The Keep's progress (a JSON string: it pays nothing —
 *                            the 🪙 for finds are keepFinds); lv / kills / keepScore: 🏆 for The Keep's board (keepRankFields)
 *   keepFinds/{uid}          { ids: {itemId: at}, count, tokens } — The Keep's things already paid for
 *   keepAch/{uid}            { claimed: {achId: tiers paid}, tiers } — The Keep's achievements already paid
 *   keepGifts/{uid}          { pending: [gifts], delivered, updatedAt } — the admin's gifts for The Keep (api/_admin-games.js)
 *   keepBonus/{uid}          { day: "YYYY-MM-DD", week: "w<n>" } — the day / week The Keep's big rewards were last paid for
 */

const crypto = require("crypto");
const { getFirebaseAdmin, dayKeyFor, weekDayKeys, isSundayKey, giveawayWeekFor, gwTicketsOf, gwTicketsPlus, isBannedNow, toMillis, ADMIN_UID } = require("./_lib");
const { FieldValue } = require("firebase-admin/firestore");
const P = require("../progress-core.js");
const C = require("../character-core.js");
const G = require("../games-core.js");
const D = require("../dungeon-core.js");
const KQ = require("../keep-quests.js");

const MIN_COMMENT_CHARS = 8; // same as the comment quest

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function isDocId(s) {
  return typeof s === "string" && s.length > 0 && s.length <= 200 && !s.includes("/");
}

async function verifyCaller(admin, req) {
  const header = req.headers.authorization || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!idToken) throw new HttpError(401, "Sign in first.");
  try {
    return (await admin.auth().verifyIdToken(idToken)).uid;
  } catch (e) {
    throw new HttpError(401, "Your session expired — refresh the page and try again.");
  }
}

async function assertNotBanned(db, uid) {
  const snap = await db.collection("users").doc(uid).get();
  if (snap.exists && isBannedNow(snap.data())) throw new HttpError(403, "Your account is currently restricted.");
}

const statsRef = (db, uid) => db.collection("achievementStats").doc(uid);
const cardRef = (db, uid) => db.collection("playerCards").doc(uid);
const invRef = (db, uid) => db.collection("inventories").doc(uid);
const eventsOf = (db, uid) => db.collection("achievementEvents").doc(uid).collection("events");
const weekOf = (ms) => weekDayKeys(dayKeyFor(ms))[0]; // that week's Monday, as api/games.js

/* ---------------- counting ---------------- */
const countOf = async (q) => (await q.count().get()).data().count;

// The first time someone opens their achievements, what they did before
// achievements existed is counted too: their posts still on the site, the
// secret giveaways they're in, and their Games weekly points. Event ids are
// the same ones `track` uses, so nothing is counted twice afterwards.
async function backfill(db, uid, now) {
  const events = eventsOf(db, uid);
  const [formations, tierLists, clan, secrets, weeks] = await Promise.all([
    db.collection("formationPosts").where("uid", "==", uid).get(),
    db.collection("tierLists").where("uid", "==", uid).get(),
    db.collection("clanPosts").doc(uid).get(),
    db.collection("secretGiveaways").get(),
    db.collection("gameLeaderboards").get()
  ]);
  const ids = [];
  formations.docs.forEach(d => ids.push([`post_f_${d.id}`, "post", toMillis(d.data().createdAt)]));
  tierLists.docs.forEach(d => ids.push([`post_t_${d.id}`, "post", toMillis(d.data().createdAt)]));
  if (clan.exists && clan.data().uid === uid) ids.push([`post_clan_${dayKeyFor(toMillis(clan.data().createdAt) || now)}`, "post", toMillis(clan.data().createdAt)]);
  const entries = await Promise.all(secrets.docs.map(g => g.ref.collection("entries").doc(uid).get()));
  entries.forEach((e, i) => { if (e.exists) ids.push([`secret_${secrets.docs[i].id}`, "secret", toMillis(e.data().enteredAt)]); });
  const rows = await Promise.all(weeks.docs.map(w => w.ref.collection("players").doc(uid).get()));
  const pastPoints = rows.reduce((s, r) => s + (r.exists ? G.lbTotal(r.data()) : 0), 0);

  let batch = db.batch(), n = 0;
  for (const [id, kind, at] of ids) {
    batch.set(events.doc(id), { kind, at: at || now }, { merge: true });
    if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
  }
  if (n % 400) await batch.commit();
  await db.runTransaction(async (tx) => {
    const [s] = await tx.getAll(statsRef(db, uid));
    const d = s.exists ? s.data() : {};
    if (d.backfilledAt) return;
    // Games points counted since then are already in gamePoints; the weekly
    // rows can't be split by run, so take whichever is bigger.
    tx.set(statsRef(db, uid), { backfilledAt: now, gamePoints: Math.max(d.gamePoints || 0, pastPoints) }, { merge: true });
  });
}

async function computeStats(db, uid, now) {
  let statsSnap = await statsRef(db, uid).get();
  if (!(statsSnap.exists && statsSnap.data().backfilledAt)) {
    await backfill(db, uid, now);
    statsSnap = await statsRef(db, uid).get();
  }
  const events = eventsOf(db, uid);
  const claims = db.collection("tokenWallets").doc(uid).collection("claims");
  const runs = db.collection("warbandRuns").where("uid", "==", uid);
  const [posts, comments, visits, likesGiven, secret, logins, puzzles, weekly, packs, subs, weeks, card, inv, wbPlayer, ...wbPlaces] = await Promise.all([
    countOf(events.where("kind", "==", "post")),
    countOf(events.where("kind", "==", "comment")),
    countOf(events.where("kind", "==", "visit")),
    countOf(events.where("kind", "==", "like")),
    countOf(events.where("kind", "==", "secret")),
    countOf(claims.where("questId", "==", "login")),
    countOf(claims.where("questId", "==", "dailyPuzzle")),
    countOf(db.collection("giveawayEntries").where("uid", "==", uid)),
    countOf(db.collection("processedPaypalCaptures").where("uid", "==", uid)),
    countOf(db.collection("processedPaypalSales").where("uid", "==", uid)),
    db.collection("gameLeaderboards").get(),
    cardRef(db, uid).get(),
    invRef(db, uid).get(),
    db.collection("warbandPlayers").doc(uid).get(),
    // ⚔️ matches finished 1st and 2nd (a count that fails leaves Warband's at 0 — never the whole page)
    ...[1, 2].map(place => countOf(runs.where("place", "==", place)).catch(e => { console.warn("warband count failed:", e.message); return 0; }))
  ]);
  const lbTop5 = weeks.docs.filter(w => (w.data().winners || []).some(x => x.uid === uid)).length;
  const sd = statsSnap.exists ? statsSnap.data() : {};
  return {
    stats: {
      posts, comments, visits, secret, logins, puzzles, weekly, lbTop5,
      likesGiven: likesGiven + (inv.exists ? Math.max(0, inv.data().heartsSent || 0) : 0), // 👍 likes, then 💗 hearts
      purchases: packs + subs,
      likesReceived: card.exists ? Math.max(0, card.data().likeCount || 0) + Math.max(0, card.data().heartsGot || 0) : 0,
      heartSpins: inv.exists ? Math.max(0, inv.data().heartSpins || 0) : 0,
      gamePoints: Math.max(0, Math.floor(sd.gamePoints || 0)),
      // Collector: different things from chests (items and styles)
      items: inv.exists ? Object.keys(inv.data().items || {}).filter(id => P.BY_ID[id] && P.BY_ID[id].chest).length : 0,
      // ⚔️ Warband: wins, top-2 finishes, and the best ranked tier you've reached (1 Bronze … 6 Champion; 0: never ranked)
      wbWins: wbPlaces[0], wbTop4: wbPlaces.reduce((a, b) => a + b, 0),
      wbRank: wbBestTier(wbPlayer.exists ? wbPlayer.data() : null) + 1
    },
    claimed: sd.claimed || {},
    card: card.exists ? card.data() : {},
    inv: inv.exists ? inv.data() : {}
  };
}

// ⚔️ the best Warband ranked tier reached (0 Bronze … 5 Champion; -1: never played ranked): this season's,
// the season that just ended, and any before (bestEver — api/games.js keeps it as seasons move on)
function wbBestTier(d) {
  if (!d) return -1;
  const tierOf = (x) => (Number.isInteger(x) ? Math.max(-1, Math.min(5, x)) : -1);
  const r = d.rank && typeof d.rank === "object" ? d.rank : null, last = d.lastSeason && typeof d.lastSeason === "object" ? d.lastSeason : null;
  return Math.max(tierOf(d.bestEver), r && r.played > 0 ? tierOf(r.best) : -1, last && last.played > 0 ? tierOf(last.best) : -1);
}

// Weekly Scroll and the like: their free draws arrive once a week (the
// week starting Monday, Singapore time), the first time you look that week.
function weeklyTopUp(invData, now) {
  const d = invData || {};
  const per = P.perksOf(Object.keys(d.items || {})).weeklyFreeDraw;
  const free = Math.max(0, d.freeDraws || 0);
  const week = weekOf(now);
  if (!(per > 0) || d.weeklyFreeWeek === week) return { freeDraws: free, changed: false };
  return { freeDraws: free + per, weeklyFreeWeek: week, changed: true };
}

// Super Supporter (VIP) right now: it comes with the Supporter Gold border.
async function isVip(db, uid, now) {
  const u = await db.collection("users").doc(uid).get();
  return u.exists && (u.data().vipExpiresAt || 0) > now;
}

async function status(db, uid, now, sweptNow) {
  const [{ stats, claimed, card, inv }, wallet, vip, heartDay] = await Promise.all([
    computeStats(db, uid, now),
    db.collection("tokenWallets").doc(uid).get(),
    isVip(db, uid, now),
    heartDayRef(db, uid, dayKeyFor(now)).get()
  ]);
  const heartsToday = heartDay.exists && Array.isArray(heartDay.data().to) ? heartDay.data().to : [];
  // 📅 a calendar's over: its Premium doors still shut are opened for you, once
  const due = sweptNow ? null : P.CALS.find(C => { const xs = calStateOf(inv, C); return dayKeyFor(now) > C.claimUntil && xs.premium && !xs.swept; });
  if (due) {
    try {
      const r = await xmasSweep(db, uid, now, due);
      const again = await status(db, uid, now, true);
      return r ? { ...again, xmasSwept: r.prize, sweptCal: due.id } : again;
    } catch (e) { console.warn("calendar sweep failed:", e.message); }
  }
  const items = Object.keys(inv.items || {});
  const perks = P.perksOf(items);
  const style = { border: null, name: null, bubble: null, background: null, ...(card.style || {}) };
  let freeDraws = Math.max(0, inv.freeDraws || 0);
  if (weeklyTopUp(inv, now).changed) {
    freeDraws = await db.runTransaction(async (tx) => {
      const [fresh] = await tx.getAll(invRef(db, uid));
      const top = weeklyTopUp(fresh.exists ? fresh.data() : {}, now);
      if (top.changed) tx.set(invRef(db, uid), { freeDraws: top.freeDraws, weeklyFreeWeek: top.weeklyFreeWeek }, { merge: true });
      return top.freeDraws;
    });
  }
  // The VIP border goes when VIP does.
  if (style.border === "b_supporter" && !vip) {
    style.border = null;
    await cardRef(db, uid).set({ style: { border: null }, updatedAt: now }, { merge: true });
  }
  return {
    ok: true, stats, claimed,
    badges: card.badges || [],
    badgeLimit: P.badgeLimit(perks),
    likeCount: Math.max(0, card.likeCount || 0),
    // 💗 to spend; got (received, with your old 👍 likes); who you've sent one to today
    hearts: Math.max(0, inv.hearts || 0),
    stardust: Math.max(0, inv.stardust || 0), // ✨
    heartsGot: Math.max(0, card.heartsGot || 0) + Math.max(0, card.likeCount || 0),
    heartsToday, heartsPerDay: P.heartsPerDay(vip, perks), heartsLeft: Math.max(0, P.heartsPerDay(vip, perks) - heartsToday.length),
    items, perks, style, vip,
    freeDraws,
    pity: inv.pity || { epic: 0, legendary: 0 },
    events: inv.events || {}, // your Trick or Treat counts: { [eventId]: { pity, freeUsed, knocks } }
    xmas: xmasPublic(inv), // 🎄 your calendar: premium, doors opened, frostDoublers (your ×2 Doublers)
    cals: calsPublic(inv), // 📅 every calendar's, by id (December's too)
    ...looksOf(card, items, inv.lookSlots), // your 🧍 looks: outfit (worn), looks, equipped, lookSlots
    balance: wallet.exists ? (wallet.data().balance || 0) : 0
  };
}

// After what you own changes: the inventory, your public item count, and
// this week's Games total (a new Games perk counts on the board at once).
// Call inside a transaction, after all its reads.
function writeInventory(tx, db, uid, items, extra, lbRef, lbSnap, now) {
  const ids = Object.keys(items);
  const perks = P.perksOf(ids);
  tx.set(invRef(db, uid), { items, perks, count: ids.length, updatedAt: now, ...extra }, { merge: true });
  tx.set(cardRef(db, uid), { itemCount: ids.length, updatedAt: now }, { merge: true });
  if (lbSnap && lbSnap.exists && (lbSnap.data().total || 0) > 0) {
    const pts = G.lbPts(lbSnap.data());
    const perk = P.gamePerkBonus(perks, pts, lbSnap.data().dbl);
    tx.update(lbRef, { perk, total: G.lbTotal({ pts, daily: lbSnap.data().daily }) + perk });
  }
  return perks;
}

/* ---------------- track ----------------
   One thing you just did, checked by id. Each makes one event doc with a
   fixed id, so reporting it again (another device, a retry) counts nothing. */
async function eventFor(db, uid, kind, proofId) {
  switch (kind) {
    case "post": {
      if (proofId === "clan") {
        const snap = await db.collection("clanPosts").doc(uid).get();
        if (!snap.exists || snap.data().uid !== uid) return null;
        // One clan post a day is all anyone can make, so a day counts once.
        return { id: `post_clan_${dayKeyFor(toMillis(snap.data().createdAt))}`, kind: "post" };
      }
      const [k, id, extra] = typeof proofId === "string" ? proofId.split("/") : [];
      if (!["f", "t"].includes(k) || !isDocId(id) || extra !== undefined) return null;
      const snap = await db.collection(k === "f" ? "formationPosts" : "tierLists").doc(id).get();
      return snap.exists && snap.data().uid === uid ? { id: `post_${k}_${id}`, kind: "post" } : null;
    }
    case "comment": {
      // Your own comment, with real text, on someone else's post. One per
      // post counts, so ten comments under one post are one.
      const [k, postId, commentId, extra] = typeof proofId === "string" ? proofId.split("/") : [];
      if (!["f", "t"].includes(k) || !isDocId(postId) || !isDocId(commentId) || extra !== undefined) return null;
      const postRef = db.collection(k === "f" ? "formationPosts" : "tierLists").doc(postId);
      const [post, comment] = await Promise.all([postRef.get(), postRef.collection("comments").doc(commentId).get()]);
      if (!post.exists || !comment.exists) return null;
      const c = comment.data();
      const ok = c.uid === uid && post.data().uid !== uid && typeof c.text === "string" && c.text.trim().length >= MIN_COMMENT_CHARS;
      return ok ? { id: `comment_${k}_${postId}`, kind: "comment" } : null;
    }
    case "visit": {
      if (!isDocId(proofId) || proofId === uid) return null;
      const snap = await db.collection("publicProfiles").doc(proofId).get();
      return snap.exists ? { id: `visit_${proofId}`, kind: "visit" } : null;
    }
    case "secret": {
      if (!isDocId(proofId)) return null;
      const snap = await db.collection("secretGiveaways").doc(proofId).collection("entries").doc(uid).get();
      return snap.exists ? { id: `secret_${proofId}`, kind: "secret" } : null;
    }
    default:
      return null;
  }
}

async function track(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ev = await eventFor(db, uid, body.kind, body.proofId);
  if (!ev) return { ok: true, counted: false, reason: "not-verified" };
  const ref = eventsOf(db, uid).doc(ev.id);
  return db.runTransaction(async (tx) => {
    const [snap] = await tx.getAll(ref);
    if (snap.exists) return { ok: true, counted: false, already: true };
    tx.set(ref, { kind: ev.kind, at: now });
    return { ok: true, counted: true };
  });
}

/* ---------------- claim ---------------- */
async function claim(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ids = body.all === true ? P.ACHIEVEMENTS.map(a => a.id) : [body.achievementId];
  if (!ids.every(id => P.ACHIEVEMENT_BY_ID[id])) throw new HttpError(400, "Unknown achievement.");
  const { stats } = await computeStats(db, uid, now);
  const walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [s, w, c, inv, row] = await tx.getAll(statsRef(db, uid), walletRef, cardRef(db, uid), invRef(db, uid), lbRef);
    const claimed = { ...((s.exists && s.data().claimed) || {}) };
    let paid = 0, freeDraws = 0;
    const newly = [], gifts = [];
    const items = { ...((inv.exists && inv.data().items) || {}) };
    const perTier = Math.max(0, Math.floor(P.perksOf(Object.keys(items)).tierBonus || 0)); // Medal Polish
    let tiers = 0;
    for (const id of ids) {
      const a = P.ACHIEVEMENT_BY_ID[id];
      const have = Math.max(0, Math.floor(claimed[id] || 0));
      const reached = P.tiersReached(a, stats[a.stat]);
      if (reached <= have) continue;
      paid += P.rewardBetween(have, reached);
      tiers += reached - have;
      claimed[id] = reached;
      newly.push({ id, from: have, to: reached });
      // Gold: a free chest draw. Mythic: its exclusive rewards.
      if (have < P.FREE_DRAW_TIER && reached >= P.FREE_DRAW_TIER) freeDraws++;
      if (have < P.TIERS.length && reached >= P.TIERS.length) {
        (P.ACHIEVEMENT_REWARDS[id] || []).forEach(rid => { if (!(rid in items)) { items[rid] = { at: now, from: id }; gifts.push(rid); } });
      }
    }
    const balance = w.exists ? (w.data().balance || 0) : 0;
    if (!newly.length) return { ok: true, paid: 0, claimed: [], balance, claimedTiers: claimed };
    const tierBonus = tiers * perTier;
    paid += tierBonus;
    const stardustGot = tiers * P.STARDUST.tierBonus; // ✨ for every tier, too
    const stardust = Math.max(0, (inv.exists && inv.data().stardust) || 0) + stardustGot;
    tx.set(statsRef(db, uid), { claimed }, { merge: true });
    tx.set(walletRef, { balance: balance + paid, lifetimeEarned: FieldValue.increment(paid), updatedAt: now }, { merge: true });
    const totalFree = Math.max(0, (inv.exists && inv.data().freeDraws) || 0) + freeDraws;
    let perks = P.perksOf(Object.keys(items));
    if (gifts.length || freeDraws) perks = writeInventory(tx, db, uid, items, { freeDraws: totalFree, stardust }, lbRef, row, now);
    else tx.set(invRef(db, uid), { stardust, updatedAt: now }, { merge: true });
    // Shown badges move up with their tier; someone with none shown yet gets
    // their first ones shown without having to pick.
    let badges = ((c.exists && c.data().badges) || []).filter(b => P.ACHIEVEMENT_BY_ID[b.a]).map(b => ({ a: b.a, t: claimed[b.a] || b.t }));
    if (!badges.length) badges = newly.slice(0, P.badgeLimit(perks)).map(x => ({ a: x.id, t: x.to }));
    tx.set(cardRef(db, uid), { badges, updatedAt: now }, { merge: true });
    return { ok: true, paid, tierBonus, stardustGot, stardust, claimed: newly, balance: balance + paid, claimedTiers: claimed, badges, freeDraws: totalFree, newFreeDraws: freeDraws, gifts };
  });
}

/* ---------------- badges ---------------- */
async function setBadges(db, uid, body, now) {
  const list = body.badges;
  const [s, inv] = await Promise.all([statsRef(db, uid).get(), invRef(db, uid).get()]);
  const limit = P.badgeLimit(P.perksOf(Object.keys((inv.exists && inv.data().items) || {})));
  if (!Array.isArray(list) || list.length > limit || new Set(list).size !== list.length || !list.every(id => P.ACHIEVEMENT_BY_ID[id])) {
    throw new HttpError(400, `Pick up to ${limit} different badges.`);
  }
  const claimed = (s.exists && s.data().claimed) || {};
  if (!list.every(id => (claimed[id] || 0) >= 1)) throw new HttpError(400, "Claim an achievement before showing its badge.");
  const badges = list.map(id => ({ a: id, t: claimed[id] }));
  await cardRef(db, uid).set({ badges, updatedAt: now }, { merge: true });
  return { ok: true, badges };
}

/* ---------------- 💗 hearts ----------------
   (They took over from 👍 profile likes: the like actions still answer,
   but the pages send hearts now.) */
const heartDayRef = (db, uid, day) => db.collection("heartDays").doc(`${uid}_${day}`);
async function areFriends(db, a, b) {
  const f = await db.collection("friendRequests").doc(a < b ? `${a}_${b}` : `${b}_${a}`).get();
  return f.exists && f.data().status === "accepted";
}
const giftRef = (db, to, day, from) => db.collection("heartGifts").doc(`${to}_${day}_${from}`);
const rnd = () => crypto.randomInt(1000000000) / 1000000000;
// A heart to a friend: once a (Singapore) day each, up to P.heartsPerDay a
// day (more with Super Supporter). It's theirs — it waits for them to
// collect (Social → Friends → 💗 Hearts). You get nothing for it, unless an
// item of yours gives a chance (heartSendChance).
async function sendHeart(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const to = body.toUid;
  if (!isDocId(to)) throw new HttpError(400, "Missing player.");
  if (to === uid) throw new HttpError(400, "Send your hearts to your friends! 💗");
  const [friends, meProf, vip] = await Promise.all([areFriends(db, uid, to), db.collection("publicProfiles").doc(uid).get(), isVip(db, uid, now)]);
  if (!friends) throw new HttpError(400, "Hearts are for friends — add them as a friend first.");
  const fromName = String((meProf.exists && meProf.data().name) || "A friend").slice(0, 40);
  const day = dayKeyFor(now);
  const dayRef = heartDayRef(db, uid, day);
  const roll = rnd();
  return db.runTransaction(async (tx) => {
    const [d, myInv, theirCard] = await tx.getAll(dayRef, invRef(db, uid), cardRef(db, to));
    const perDay = P.heartsPerDay(vip, myInv.exists ? myInv.data().perks : null); // + Heart Beanie, Stargazer Coat
    const sent = d.exists && Array.isArray(d.data().to) ? d.data().to : [];
    if (sent.includes(to)) throw new HttpError(400, "You've sent them a heart today already — again tomorrow! 💗");
    if (sent.length >= perDay) throw new HttpError(400, `That's all ${perDay} of today's hearts sent — more tomorrow!${vip ? "" : " (Super Supporters send " + P.HEARTS.vipPerDay + ".)"}`);
    const mine = myInv.exists ? myInv.data() : {};
    const bonus = roll < P.heartChance(mine.perks, "heartSendChance") ? 1 : 0;
    const today = [...sent, to];
    // the day's 5th heart sent: a little thank-you (the 5th for everyone — more
    // hearts to send, from Super Supporter or items, don't make you wait longer)
    const dayBonus = today.length === P.HEARTS.perDay ? P.HEARTS.dayBonus : 0;
    const hearts = Math.max(0, mine.hearts || 0) + bonus + dayBonus;
    tx.set(dayRef, { uid, day, to: today, updatedAt: now });
    tx.set(invRef(db, uid), { hearts, heartsSent: Math.max(0, mine.heartsSent || 0) + 1, updatedAt: now }, { merge: true });
    tx.set(cardRef(db, to), { heartsGot: Math.max(0, (theirCard.exists && theirCard.data().heartsGot) || 0) + 1, updatedAt: now }, { merge: true });
    tx.set(giftRef(db, to, day, uid), { to, from: uid, fromName, day, at: now, collected: false });
    return { ok: true, toUid: to, bonus, dayBonus, hearts, heartsToday: today, heartsPerDay: perDay, heartsLeft: Math.max(0, perDay - today.length) };
  });
}
// Hearts waiting for you (the newest first).
async function heartsWaiting(db, uid) {
  const q = await db.collection("heartGifts").where("to", "==", uid).where("collected", "==", false).get();
  return q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 100);
}
// Collect them: one friend's (fromUid), or all. Each is 1 💗 — and maybe one
// more (heartGetChance).
async function collectHearts(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const from = body.fromUid == null ? null : body.fromUid;
  if (from !== null && !isDocId(from)) throw new HttpError(400, "Missing player.");
  const waiting = (await heartsWaiting(db, uid)).filter(g => !from || g.from === from);
  if (!waiting.length) throw new HttpError(400, "No hearts waiting for you right now.");
  const rolls = waiting.map(() => rnd());
  return db.runTransaction(async (tx) => {
    const [inv, ...gifts] = await tx.getAll(invRef(db, uid), ...waiting.map(g => db.collection("heartGifts").doc(g.id)));
    const d = inv.exists ? inv.data() : {};
    const chance = P.heartChance(d.perks, "heartGetChance");
    let got = 0, bonus = 0;
    const collected = [];
    gifts.forEach((g, k) => {
      if (!g.exists || g.data().collected !== false || g.data().to !== uid) return;
      const extra = rolls[k] < chance ? 1 : 0;
      got += 1 + extra; bonus += extra;
      collected.push(g.data().from);
      tx.update(g.ref, { collected: true, collectedAt: now });
    });
    if (!got) throw new HttpError(400, "No hearts waiting for you right now.");
    const hearts = Math.max(0, d.hearts || 0) + got;
    tx.set(invRef(db, uid), { hearts, updatedAt: now }, { merge: true });
    return { ok: true, got, bonus, hearts, collected };
  });
}
// Your hearts now (light: for Social, the Store and profile popups).
async function heartStatus(db, uid, body, now) {
  const other = isDocId(body.uid) && body.uid !== uid ? body.uid : null;
  const [inv, day, vip, waiting, friend] = await Promise.all([invRef(db, uid).get(), heartDayRef(db, uid, dayKeyFor(now)).get(), isVip(db, uid, now),
    heartsWaiting(db, uid), other ? areFriends(db, uid, other) : false]);
  const heartsToday = day.exists && Array.isArray(day.data().to) ? day.data().to : [];
  const perDay = P.heartsPerDay(vip, inv.exists ? inv.data().perks : null);
  return {
    ok: true, hearts: Math.max(0, (inv.exists && inv.data().hearts) || 0), heartsToday, heartsPerDay: perDay, heartsLeft: Math.max(0, perDay - heartsToday.length), vip,
    waiting: waiting.map(g => ({ from: g.from, fromName: g.fromName || "A friend", at: g.at || 0, day: g.day })),
    ...(other ? { uid: other, friend } : {})
  };
}
// 🎡 One Heart Shop spin. Tokens it gives are logged like a gift's
// (lifetimeGifted), so the admin's token check adds up.
async function heartSpin(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  const rolls = [0, 1, 2].map(() => crypto.randomInt(1000000000) / 1000000000);
  return db.runTransaction(async (tx) => {
    const [inv, w, row] = await tx.getAll(invRef(db, uid), walletRef, lbRef);
    const d = inv.exists ? inv.data() : {};
    const have = Math.max(0, d.hearts || 0);
    if (have < P.HEARTS.spinCost) throw new HttpError(400, `A spin costs ${P.HEARTS.spinCost} 💗 — you have ${have}. Send your friends hearts to get more!`);
    const items = { ...(d.items || {}) };
    let k = 0;
    const prize = P.rollHeartSpin(Object.keys(items), () => rolls[k++ % rolls.length]);
    const spinBonus = P.perkStardust(P.perksOf(Object.keys(items)), "spinStardust"); // ✨ Starlit Eyes, Nebula Trousers
    const extra = {
      stardust: Math.max(0, d.stardust || 0) + prize.stardust + spinBonus,
      hearts: have - P.HEARTS.spinCost + prize.hearts,
      heartSpins: Math.max(0, d.heartSpins || 0) + 1,
      freeDraws: Math.max(0, d.freeDraws || 0) + prize.draws
    };
    let balance = w.exists ? (w.data().balance || 0) : 0;
    if (prize.tokens) {
      balance += prize.tokens;
      tx.set(walletRef, { balance, lifetimeGifted: FieldValue.increment(prize.tokens), updatedAt: now }, { merge: true });
    }
    let perks = P.perksOf(Object.keys(items));
    if (prize.id) {
      items[prize.id] = { at: now, from: "heartSpin" };
      perks = writeInventory(tx, db, uid, items, extra, lbRef, row, now);
    } else tx.set(invRef(db, uid), { ...extra, updatedAt: now }, { merge: true });
    tx.set(logRef, { uid, kind: "heartSpin", count: 1, free: false, price: 0, hearts: P.HEARTS.spinCost, refund: 0, tokens: prize.tokens, results: prize.id ? [{ id: prize.id }] : [], at: now });
    return { ok: true, prize, spinBonus, hearts: extra.hearts, stardust: extra.stardust, heartSpins: extra.heartSpins, freeDraws: extra.freeDraws, balance, items: Object.keys(items), perks };
  });
}
// A Heart Shop thing, for hearts.
async function buyHeartItem(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const id = typeof body.id === "string" ? body.id : "";
  const price = P.heartPrice(id);
  if (!price) throw new HttpError(400, "That isn't in the Heart Shop.");
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [inv, row] = await tx.getAll(invRef(db, uid), lbRef);
    const d = inv.exists ? inv.data() : {};
    const items = { ...(d.items || {}) };
    if (id in items) throw new HttpError(400, "You already have it.");
    const have = Math.max(0, d.hearts || 0);
    if (have < price) throw new HttpError(400, `That's ${price} 💗 — you have ${have}.`);
    items[id] = { at: now, from: "hearts" };
    const perks = writeInventory(tx, db, uid, items, { hearts: have - price }, lbRef, row, now);
    return { ok: true, id, price, hearts: have - price, items: Object.keys(items), perks };
  });
}

/* ---------------- 🎟️ giveaway tickets ----------------
   Tickets you've won (⚔️ Warband's 🏅 achievements) are kept — inventories/{uid}.gwTickets { have, used: { week: n } } —
   till you use them: on the 🎡 Weekly Giveaway you've entered this week, while it takes entries (not Sunday,
   Singapore time), any number; each is one more chance in that week's draw (the admin's draw counts used[week]).
   They stay on that week's entry (leave and come back — they're still there) — till you take them back out
   (unuseTicket, 2027-01-01, the user: "users should be able to remove their extra tickets once they put it in"). */
async function useTicket(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const n = body.n === undefined ? 1 : body.n;
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new HttpError(400, "How many tickets?");
  if (isSundayKey(dayKeyFor(now))) throw new HttpError(400, "Entries are closed today — it's the draw. Use your tickets from Monday, on next week's giveaway.");
  const week = giveawayWeekFor(now);
  if (body.weekId !== undefined && body.weekId !== week) throw new HttpError(409, "The week has just changed — reload the page and try again.");
  const entryRef = db.collection("giveawayEntries").doc(`${uid}_${week}`);
  return db.runTransaction(async (tx) => {
    const [inv, entry] = await tx.getAll(invRef(db, uid), entryRef);
    if (!entry.exists) throw new HttpError(400, "Enter this week's giveaway first — then your tickets go in with you.");
    const t = gwTicketsOf(inv.exists ? inv.data() : {});
    if (t.have < n) throw new HttpError(400, t.have ? `You have ${t.have} ticket${t.have === 1 ? "" : "s"}.` : "You have no tickets to use.");
    const used = { ...t.used, [week]: (t.used[week] || 0) + n };
    Object.keys(used).sort().reverse().slice(12).forEach(w => { delete used[w]; }); // the last 12 weeks are plenty
    tx.update(invRef(db, uid), { gwTickets: { have: t.have - n, used }, updatedAt: now }); // (update: the whole map replaced — so weeks dropped are gone; you have tickets, so the doc is there)
    boxSeen.delete(week);
    return { ok: true, week, have: t.have - n, used: used[week] };
  });
}
// ↩️ take n of the tickets you put in this week's giveaway back out: back to your tickets to use (any day but Sunday —
// the draw's day; entered or not — you may have left it)
async function unuseTicket(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const n = body.n === undefined ? 1 : body.n;
  if (!Number.isInteger(n) || n < 1 || n > 1000) throw new HttpError(400, "How many tickets?");
  if (isSundayKey(dayKeyFor(now))) throw new HttpError(400, "It's the draw today — the tickets in it stay in till it's done.");
  const week = giveawayWeekFor(now);
  if (body.weekId !== undefined && body.weekId !== week) throw new HttpError(409, "The week has just changed — reload the page and try again.");
  return db.runTransaction(async (tx) => {
    const [inv] = await tx.getAll(invRef(db, uid));
    const t = gwTicketsOf(inv.exists ? inv.data() : {}), inNow = t.used[week] || 0;
    if (inNow < n) throw new HttpError(400, inNow ? `You have ${inNow} ticket${inNow === 1 ? "" : "s"} in this week.` : "You have no tickets in this week.");
    const used = { ...t.used };
    if (inNow === n) delete used[week]; else used[week] = inNow - n;
    tx.update(invRef(db, uid), { gwTickets: { have: t.have + n, used }, updatedAt: now }); // (you had tickets in, so the doc is there)
    boxSeen.delete(week);
    return { ok: true, week, have: t.have + n, used: used[week] || 0 };
  });
}
/* 🗳️ every ticket in this week's box (2027-01-01, the user: "this should be the total number of tickets. not people"):
   each entry's 1 free ticket + its items' (perks.weeklyTickets) + the tickets its player put in this week (gwTickets.used)
   — the count the admin's 🎟️ breakdown and Pick the winner use (appState.js getWeeklyTicketBreakdown). Anyone may ask,
   signed in or not: only the numbers come back. Kept 30 seconds (a busy page shouldn't read every inventory each time). */
const boxSeen = new Map();
async function giveawayBox(db, now) {
  const week = giveawayWeekFor(now), seen = boxSeen.get(week);
  if (seen && now - seen.at < 30000) return seen.r;
  const entries = (await db.collection("giveawayEntries").where("weekId", "==", week).get()).docs.map(d => d.data());
  const uids = [...new Set(entries.map(e => e.uid).filter(isDocId))], invs = {};
  if (uids.length) (await db.getAll(...uids.map(u => invRef(db, u)))).forEach((d, i) => { invs[uids[i]] = d.exists ? d.data() : {}; });
  const tickets = entries.reduce((sum, e) => {
    const inv = invs[e.uid] || {}, items = Math.max(0, Math.floor(Number((inv.perks || {}).weeklyTickets) || 0));
    return sum + 1 + items + (gwTicketsOf(inv).used[week] || 0);
  }, 0);
  const r = { ok: true, week, entries: entries.length, tickets };
  boxSeen.set(week, { at: now, r });
  return r;
}

/* ---------------- profile likes ---------------- */
async function setLike(db, uid, body, now, on) {
  const target = body.targetUid;
  if (!isDocId(target)) throw new HttpError(400, "Missing player.");
  if (target === uid) throw new HttpError(400, "You can't like your own profile.");
  await assertNotBanned(db, uid);
  if (!(await db.collection("publicProfiles").doc(target).get()).exists) throw new HttpError(404, "That player doesn't exist.");
  const likerRef = db.collection("profileLikes").doc(target).collection("likers").doc(uid);
  const eventRef = eventsOf(db, uid).doc(`like_${target}`);
  return db.runTransaction(async (tx) => {
    const [l, c, e] = await tx.getAll(likerRef, cardRef(db, target), eventRef);
    const count = c.exists ? Math.max(0, c.data().likeCount || 0) : 0;
    const active = l.exists && l.data().active === true;
    if (active === on) return { ok: true, liked: on, likeCount: count };
    const likeCount = Math.max(0, count + (on ? 1 : -1));
    tx.set(likerRef, { active: on, at: now }, { merge: true });
    tx.set(cardRef(db, target), { likeCount, updatedAt: now }, { merge: true });
    // Liking someone counts once for the Friendly achievement, ever, so
    // liking and unliking the same person over and over earns nothing.
    if (on && !e.exists) tx.set(eventRef, { kind: "like", at: now });
    return { ok: true, liked: on, likeCount };
  });
}

/* ---------------- the chest ----------------
   1 or 10 draws, with the guarantees in P.drawChest. Anything you already
   own — or get twice in one 10-draw — is a duplicate, paid back in ✨
   Stardust by its rarity. Draws cost ✨. A free draw (from a Gold
   achievement tier) costs nothing. */
async function openChest(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const count = body.count === 10 ? 10 : 1;
  const free = body.free === true;
  if (free && count !== 1) throw new HttpError(400, "A free draw is one draw.");
  const dayKey = dayKeyFor(now);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  const rolls = Array.from({ length: count }, () => crypto.randomInt(1000000000) / 1000000000);
  const rescue = crypto.randomInt(1000000000) / 1000000000;
  return db.runTransaction(async (tx) => {
    const [inv, row] = await tx.getAll(invRef(db, uid), lbRef);
    const balance = Math.max(0, (inv.exists && inv.data().stardust) || 0); // ✨
    const items = { ...((inv.exists && inv.data().items) || {}) };
    const perksBefore = P.perksOf(Object.keys(items));
    const top = weeklyTopUp(inv.exists ? inv.data() : {}, now);
    const freeLeft = top.freeDraws;
    if (free && freeLeft < 1) throw new HttpError(400, "You don't have a free draw.");
    const price = free ? 0 : P.chestPrice(count, perksBefore);
    if (balance < price) throw new HttpError(400, `That costs ${price.toLocaleString("en-US")} ✨ — you have ${balance.toLocaleString("en-US")}.`);

    // The draws, with the guarantees (Epic every P.PITY.epic, Legendary every
    // P.PITY.legendary, a Rare in every 10-draw).
    const drawn = P.drawChest(count, rolls, rescue, (inv.exists && inv.data().pity) || {}, dayKey);
    const ids = drawn.ids;
    let refund = 0;
    const results = ids.map(id => {
      if (id in items) {
        const r = P.refundFor(id, perksBefore);
        refund += r;
        return { id, duplicate: true, refund: r };
      }
      items[id] = { at: now };
      return { id, duplicate: false, refund: 0 };
    });
    const after = balance - price + refund;
    const extra = { stardust: after, pity: drawn.pity, ...(free || top.changed ? { freeDraws: freeLeft - (free ? 1 : 0) } : {}), ...(top.changed ? { weeklyFreeWeek: top.weeklyFreeWeek } : {}) };
    const perks = writeInventory(tx, db, uid, items, extra, lbRef, row, now);
    tx.set(logRef, { uid, count, free, price, refund, currency: "stardust", results, pity: drawn.pity, at: now });
    return { ok: true, count, free, price, refund, results, stardust: after, items: Object.keys(items), perks, pity: drawn.pity, freeDraws: free ? freeLeft - 1 : freeLeft };
  });
}

/* ---------------- events: Trick or Treat ----------------
   1 or 10 knocks at the event's door, each a treat (something of the
   event's you don't have yet) or a trick (nothing) — see P.knock. Only while
   the event is on; the admin can knock any time, to try it out. Your first
   knock of an event is free. Once you own all of the event's things you
   can't knock any more (a ×10 that finishes the set pays candy for the
   treats after the last one). Your count of tricks in a row (for the
   guarantee) is kept on your inventory: events.{id}.pity. */
async function trickOrTreat(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ev = P.activeEvent(dayKeyFor(now)) || (uid === ADMIN_UID && P.EVENTS[body.eventId]) || null;
  if (!ev) throw new HttpError(400, "Trick or Treat isn't on right now.");
  const count = body.count === 10 ? 10 : 1;
  const walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  const rolls = Array.from({ length: count }, () => [crypto.randomInt(1000000000) / 1000000000, crypto.randomInt(1000000000) / 1000000000]);
  return db.runTransaction(async (tx) => {
    const [w, inv, row] = await tx.getAll(walletRef, invRef(db, uid), lbRef);
    const balance = w.exists ? (w.data().balance || 0) : 0;
    const data = inv.exists ? inv.data() : {};
    const items = { ...(data.items || {}) };
    const mine = (data.events || {})[ev.id] || {};
    // Got everything: no more knocking (a treat would only be candy now).
    if (P.eventThings(ev.id).every(x => x.id in items)) throw new HttpError(400, "You've collected every treat — nothing left to knock for!");
    // free: your first knock, or one from a Spooky Gift (bonusKnocks)
    const bonus = Math.max(0, mine.bonusKnocks || 0);
    const free = count === 1 && (!mine.freeUsed || bonus > 0);
    const usesBonus = free && !!mine.freeUsed;
    const price = free ? 0 : P.eventPrice(ev, count);
    if (balance < price) throw new HttpError(400, `That costs ${price} 🪙 — you have ${balance}.`);
    const out = P.knock(ev, count, rolls, Object.keys(items), mine.pity);
    let candy = 0;
    out.results.forEach(r => {
      if (r.id) items[r.id] = { at: now, from: ev.id };
      if (r.candy) candy += r.candy;
    });
    const after = balance - price + candy;
    tx.set(walletRef, { balance: after, updatedAt: now }, { merge: true });
    const state = { pity: out.pity, freeUsed: true, knocks: (mine.knocks || 0) + count, bonusKnocks: usesBonus ? bonus - 1 : bonus };
    const perks = writeInventory(tx, db, uid, items, { events: { [ev.id]: state } }, lbRef, row, now);
    tx.set(logRef, { uid, kind: "event", event: ev.id, count, free, price, refund: candy, results: out.results, at: now });
    return { ok: true, event: ev.id, count, free, price, candy, results: out.results, balance: after, items: Object.keys(items), perks, state };
  });
}

/* ---------------- events: the login gift and the shop ----------------
   eventGift: logging in while an event is on gives you one of its profile
   pictures, picked at random from the ones you don't have — once per event
   (events.{id}.giftId). buyEventItem: the others, for their price in tokens,
   only while the event is on. Both logged in chestOpens like a draw. */
function liveEvent(uid, body, now) {
  return P.activeEvent(dayKeyFor(now)) || (uid === ADMIN_UID && P.EVENTS[body.eventId]) || null;
}
async function eventGift(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ev = liveEvent(uid, body, now);
  if (!ev) throw new HttpError(400, "There's no event on right now.");
  const pics = P.eventAvatars(ev.id);
  // pictures switched off: nothing given (and nothing recorded, so it comes once they're on)
  if (!pics.length) return { ok: true, already: false, id: null };
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  const roll = crypto.randomInt(1000000000) / 1000000000;
  return db.runTransaction(async (tx) => {
    const [inv] = await tx.getAll(invRef(db, uid));
    const data = inv.exists ? inv.data() : {};
    const mine = (data.events || {})[ev.id] || {};
    if (mine.giftId) return { ok: true, already: true, id: mine.giftId };
    const items = { ...(data.items || {}) };
    const missing = pics.filter(p => !(p.id in items));
    const pick = missing.length ? missing[Math.min(missing.length - 1, Math.floor(roll * missing.length))] : null;
    if (pick) items[pick.id] = { at: now, from: ev.id + "_gift" };
    writeInventory(tx, db, uid, items, { events: { [ev.id]: { giftId: pick ? pick.id : "none" } } }, null, null, now);
    tx.set(logRef, { uid, kind: "event", event: ev.id, count: 1, free: true, price: 0, refund: 0, results: pick ? [{ id: pick.id }] : [], gift: true, at: now });
    return { ok: true, already: false, id: pick ? pick.id : null, items: Object.keys(items) };
  });
}
async function buyEventItem(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ev = liveEvent(uid, body, now);
  if (!ev) throw new HttpError(400, "There's no event on right now.");
  const x = P.eventAvatars(ev.id).find(p => p.id === body.id);
  if (!x || !(x.price > 0)) throw new HttpError(400, "That isn't for sale.");
  const walletRef = db.collection("tokenWallets").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  return db.runTransaction(async (tx) => {
    const [w, inv] = await tx.getAll(walletRef, invRef(db, uid));
    const balance = w.exists ? (w.data().balance || 0) : 0;
    const items = { ...((inv.exists && inv.data().items) || {}) };
    if (x.id in items) throw new HttpError(400, "You already have it.");
    if (balance < x.price) throw new HttpError(400, `That costs ${x.price} 🪙 — you have ${balance}.`);
    items[x.id] = { at: now, from: ev.id + "_shop" };
    tx.set(walletRef, { balance: balance - x.price, updatedAt: now }, { merge: true });
    writeInventory(tx, db, uid, items, {}, null, null, now);
    tx.set(logRef, { uid, kind: "event", event: ev.id, count: 1, free: false, price: x.price, refund: 0, results: [{ id: x.id }], bought: true, at: now });
    return { ok: true, id: x.id, price: x.price, balance: balance - x.price, items: Object.keys(items) };
  });
}

/* ---------------- 🎃 Spooky Gifts ----------------
   While an event with spookyGifts is on, everyone has one gift to send to
   another player (events.{id}.spookyTo once sent). It lands in their inbox
   (users/{to}/personalNotifications/spooky-{giftId}); opening it rolls the
   reward on the server (P.rollSpooky) — tokens, a free chest draw, a free
   knock at the door, or a treat they don't have — once, by them only.
   spookyGifts/{giftId} is server-only. */
async function sendSpookyGift(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const ev = liveEvent(uid, body, now);
  if (!ev || !ev.spookyGifts) throw new HttpError(400, "There are no Spooky Gifts to send right now.");
  const to = body.toUid;
  if (!isDocId(to)) throw new HttpError(400, "Missing player.");
  if (to === uid) throw new HttpError(400, "Send it to someone else — not yourself! 🎃");
  const [toProf, meProf] = await Promise.all([db.collection("publicProfiles").doc(to).get(), db.collection("publicProfiles").doc(uid).get()]);
  if (!toProf.exists) throw new HttpError(404, "That player doesn't exist.");
  const fromName = String((meProf.exists && meProf.data().name) || "Someone").slice(0, 40);
  const fromAvatar = String((meProf.exists && meProf.data().avatar) || "").slice(0, 500);
  const toName = String(toProf.data().name || "them").slice(0, 40);
  const giftId = now.toString(36) + crypto.randomBytes(6).toString("hex");
  const giftRef = db.collection("spookyGifts").doc(giftId);
  const noteRef = db.collection("users").doc(to).collection("personalNotifications").doc("spooky-" + giftId);
  return db.runTransaction(async (tx) => {
    const [inv] = await tx.getAll(invRef(db, uid));
    const mine = ((inv.exists && inv.data().events) || {})[ev.id] || {};
    if (mine.spookyTo) throw new HttpError(400, `You've already sent your Spooky Gift (to ${mine.spookyToName || "someone"}).`);
    tx.set(invRef(db, uid), { events: { [ev.id]: { spookyTo: to, spookyToName: toName } }, updatedAt: now }, { merge: true });
    tx.set(giftRef, { event: ev.id, from: uid, fromName, to, toName, at: now, opened: false });
    tx.set(noteRef, {
      type: "spookyGift", giftId, fromUid: uid, fromName, fromAvatar,
      title: `🎃 ${fromName} sent you a Spooky Gift!`,
      body: "Open it for a random treat — tokens, a free chest draw, a free knock at Trick or Treat, or even a limited Halloween treat.",
      createdAt: now, read: false, opened: false
    });
    return { ok: true, giftId, toName };
  });
}
async function openSpookyGift(db, uid, body, now) {
  if (!isDocId(body.giftId)) throw new HttpError(400, "Missing gift.");
  const giftRef = db.collection("spookyGifts").doc(body.giftId);
  const noteRef = db.collection("users").doc(uid).collection("personalNotifications").doc("spooky-" + body.giftId);
  const walletRef = db.collection("tokenWallets").doc(uid);
  const r1 = crypto.randomInt(1000000000) / 1000000000, r2 = crypto.randomInt(1000000000) / 1000000000;
  return db.runTransaction(async (tx) => {
    const [g, inv, w] = await tx.getAll(giftRef, invRef(db, uid), walletRef);
    if (!g.exists || g.data().to !== uid) throw new HttpError(404, "That gift isn't yours to open.");
    const gd = g.data();
    if (gd.opened) return { ok: true, already: true, reward: gd.reward, text: gd.rewardText };
    const data = inv.exists ? inv.data() : {};
    const items = { ...(data.items || {}) };
    const evLive = P.activeEvent(dayKeyFor(now));
    let roll = P.rollSpooky(r1), reward, text;
    const tokens = (n) => { reward = { kind: "tokens", amount: n }; text = `+${n} 🪙`; };
    if (roll.kind === "tokens") tokens(roll.amount);
    else if (roll.kind === "draw") { reward = { kind: "draw" }; text = "🧰 a free chest draw"; }
    else if (roll.kind === "knock") {
      if (evLive && evLive.id === gd.event) { reward = { kind: "knock" }; text = "🚪 a free knock at Trick or Treat"; } else tokens(10);
    } else {
      const id = P.pickMissingTreat(gd.event, Object.keys(items), r2);
      if (id) { reward = { kind: "treat", id }; text = `${P.BY_ID[id].icon} ${P.BY_ID[id].name}`; } else tokens(10);
    }
    const balance = w.exists ? (w.data().balance || 0) : 0;
    if (reward.kind === "tokens") {
      tx.set(walletRef, { balance: balance + reward.amount, lifetimeGifted: FieldValue.increment(reward.amount), updatedAt: now }, { merge: true });
    } else if (reward.kind === "draw") {
      tx.set(invRef(db, uid), { freeDraws: Math.max(0, data.freeDraws || 0) + 1, updatedAt: now }, { merge: true });
    } else if (reward.kind === "knock") {
      const mine = (data.events || {})[gd.event] || {};
      tx.set(invRef(db, uid), { events: { [gd.event]: { bonusKnocks: Math.max(0, mine.bonusKnocks || 0) + 1 } }, updatedAt: now }, { merge: true });
    } else {
      items[reward.id] = { at: now, from: gd.event + "_spooky" };
      writeInventory(tx, db, uid, items, {}, null, null, now);
    }
    tx.update(giftRef, { opened: true, openedAt: now, reward, rewardText: text });
    tx.set(noteRef, { opened: true, rewardText: text, read: true }, { merge: true });
    return { ok: true, already: false, reward, text, balance: reward.kind === "tokens" ? balance + reward.amount : balance };
  });
}

/* ---------------- styles ----------------
   One border, one name effect and one chat bubble show at a time, on your
   public card. The Supporter Gold border needs Super Supporter (VIP). */
const STYLE_SLOTS = ["border", "name", "bubble", "background"];
async function equipStyle(db, uid, body, now) {
  const type = body.type;
  if (!STYLE_SLOTS.includes(type)) throw new HttpError(400, "Pick a border, name effect, chat bubble or background.");
  const id = body.id == null ? null : body.id;
  if (id !== null) {
    const st = P.STYLE_BY_ID[id];
    if (!st || st.type !== type) throw new HttpError(400, "That isn't one of those.");
    if (st.vip) {
      if (!(await isVip(db, uid, now))) throw new HttpError(400, "The Supporter Gold border comes with Super Supporter.");
    } else {
      const inv = await invRef(db, uid).get();
      if (!(inv.exists && id in (inv.data().items || {}))) throw new HttpError(400, "You don't have that one yet.");
    }
  }
  await cardRef(db, uid).set({ style: { [type]: id }, updatedAt: now }, { merge: true });
  return { ok: true, type, id };
}

// Your looks as saved (an old single outfit becomes your first look).
function looksOf(card, items, slots) {
  const n = C.looksOf(slots);
  const looks = C.cleanLooks(Array.isArray(card.outfits) ? card.outfits : [card.outfit], items, n);
  const equipped = Number.isInteger(card.equipped) && card.equipped >= 0 && card.equipped < n ? card.equipped : 0;
  const lookNames = Array.from({ length: n }, (_, i) => C.cleanLookName((Array.isArray(card.lookNames) ? card.lookNames : [])[i]));
  return { outfit: looks[equipped], looks, equipped, lookSlots: n, lookNames };
}
/* ---------------- 🧍 your character ----------------
   What it wears is public (playerCards.outfit) and only ever saved cleaned:
   its body, and items you own, one in each slot. Wearing is looks only —
   perks count either way. */
// One chest thing outright, for its (steep) price. Logged like a bought event
// picture, so the admin's token check counts it.
async function buyItem(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const id = typeof body.id === "string" ? body.id : "";
  if (!P.buyPrice(id)) throw new HttpError(400, "That can't be bought — it comes from achievements or events.");
  const deal = body.deal === true ? P.dealPrice(id, dayKeyFor(now)) : null;
  if (body.deal === true && !deal) throw new HttpError(400, "That isn't one of today's Daily Deals any more.");
  const price = deal || P.buyPrice(id);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  return db.runTransaction(async (tx) => {
    const [inv, row] = await tx.getAll(invRef(db, uid), lbRef);
    const balance = Math.max(0, (inv.exists && inv.data().stardust) || 0);
    const items = { ...((inv.exists && inv.data().items) || {}) };
    if (id in items) throw new HttpError(400, "You already have it.");
    if (balance < price) throw new HttpError(400, `That costs ${price.toLocaleString("en-US")} ✨ — you have ${balance.toLocaleString("en-US")}.`);
    items[id] = { at: now, from: deal ? "deal" : "buy" };
    const perks = writeInventory(tx, db, uid, items, { stardust: balance - price }, lbRef, row, now);
    tx.set(logRef, { uid, kind: "buy", count: 1, free: false, price, refund: 0, currency: "stardust", deal: !!deal, results: [{ id }], bought: true, at: now });
    return { ok: true, id, price, deal: !!deal, stardust: balance - price, items: Object.keys(items), perks };
  });
}
// 👘 A whole outfit set (P.SETS), every piece at once, for its ✨ price.
// A seasonal one (from / until) only on those days — the admin any day, to try it.
async function buySet(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const id = typeof body.id === "string" ? body.id : "";
  const set = Object.prototype.hasOwnProperty.call(P.SET_BY_ID, id) ? P.SET_BY_ID[id] : null;
  if (!set) throw new HttpError(400, "That set isn't in the Store.");
  if (!P.setOnSale(set, dayKeyFor(now)) && uid !== ADMIN_UID) {
    throw new HttpError(400, dayKeyFor(now) < set.from ? `The ${set.name} is in the Store from ${set.from}.` : `The ${set.name} has gone for this year.`);
  }
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  return db.runTransaction(async (tx) => {
    const [inv, row] = await tx.getAll(invRef(db, uid), lbRef);
    const balance = Math.max(0, (inv.exists && inv.data().stardust) || 0);
    const items = { ...((inv.exists && inv.data().items) || {}) };
    const missing = set.pieces.filter(p => !(p in items));
    if (!missing.length) throw new HttpError(400, "You already have the whole set.");
    if (balance < set.price) throw new HttpError(400, `The ${set.name} costs ${set.price.toLocaleString("en-US")} ✨ — you have ${balance.toLocaleString("en-US")}.`);
    missing.forEach(p => { items[p] = { at: now, from: "set" }; });
    const perks = writeInventory(tx, db, uid, items, { stardust: balance - set.price }, lbRef, row, now);
    tx.set(logRef, { uid, kind: "set", set: id, count: missing.length, free: false, price: set.price, refund: 0, currency: "stardust", results: missing.map(p => ({ id: p })), bought: true, at: now });
    return { ok: true, id, price: set.price, pieces: set.pieces, stardust: balance - set.price, items: Object.keys(items), perks };
  });
}
async function saveOutfit(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const [inv, card] = await Promise.all([invRef(db, uid).get(), cardRef(db, uid).get()]);
  const items = Object.keys((inv.exists && inv.data().items) || {});
  const cur = looksOf(card.exists ? card.data() : {}, items, inv.exists ? inv.data().lookSlots : 0);
  const look = body.look == null ? cur.equipped : body.look;
  if (!Number.isInteger(look) || look < 0 || look >= cur.lookSlots) throw new HttpError(400, "That look isn't one of yours.");
  const looks = cur.looks.slice();
  looks[look] = C.cleanOutfit(body.outfit, items);
  const equipped = body.equip === true ? look : cur.equipped;
  const out = { outfits: looks, equipped, outfit: looks[equipped] };
  await cardRef(db, uid).set({ ...out, updatedAt: now }, { merge: true });
  return { ok: true, ...out, looks, lookSlots: cur.lookSlots };
}
// Wear another of your looks.
async function equipLook(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const [inv, card] = await Promise.all([invRef(db, uid).get(), cardRef(db, uid).get()]);
  const items = Object.keys((inv.exists && inv.data().items) || {});
  const cur = looksOf(card.exists ? card.data() : {}, items, inv.exists ? inv.data().lookSlots : 0);
  const look = body.look;
  if (!Number.isInteger(look) || look < 0 || look >= cur.lookSlots) throw new HttpError(400, "That look isn't one of yours.");
  const out = { outfits: cur.looks, equipped: look, outfit: cur.looks[look] };
  await cardRef(db, uid).set({ ...out, updatedAt: now }, { merge: true });
  return { ok: true, ...out, looks: cur.looks, lookSlots: cur.lookSlots };
}
// ✏️ Name one of your looks (shown on your profile). "" puts back "Look N".
async function renameLook(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const [inv, card] = await Promise.all([invRef(db, uid).get(), cardRef(db, uid).get()]);
  const cur = looksOf(card.exists ? card.data() : {}, [], inv.exists ? inv.data().lookSlots : 0);
  const look = body.look;
  if (!Number.isInteger(look) || look < 0 || look >= cur.lookSlots) throw new HttpError(400, "That look isn't one of yours.");
  if (body.name != null && typeof body.name !== "string") throw new HttpError(400, "A name is words.");
  const lookNames = cur.lookNames.slice();
  lookNames[look] = C.cleanLookName(body.name);
  await cardRef(db, uid).set({ lookNames, updatedAt: now }, { merge: true });
  return { ok: true, look, name: lookNames[look], lookNames };
}
// One more look, for tokens (logged with the chest opens for the admin's check).
async function buyLookSlot(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  return db.runTransaction(async (tx) => {
    const [inv] = await tx.getAll(invRef(db, uid));
    const balance = Math.max(0, (inv.exists && inv.data().stardust) || 0);
    const have = C.looksOf(inv.exists ? inv.data().lookSlots : 0);
    const price = C.lookPrice(have);
    if (price == null) throw new HttpError(400, `You have all ${C.LOOKS_MAX} looks.`);
    if (balance < price) throw new HttpError(400, `That costs ${price.toLocaleString("en-US")} ✨ — you have ${balance.toLocaleString("en-US")}.`);
    tx.set(invRef(db, uid), { lookSlots: have + 1, stardust: balance - price, updatedAt: now }, { merge: true });
    tx.set(logRef, { uid, kind: "look", count: 1, free: false, price, refund: 0, currency: "stardust", results: [], bought: true, at: now });
    return { ok: true, lookSlots: have + 1, price, stardust: balance - price };
  });
}

/* ---------------- 📅 the calendars (P.CALS: 🎄 December's, 🎆 January's) ----------------
   inventories/{uid}[C.key] = { premium, boughtAt, free: { day: at }, prem: { day: at }, swept }
   (December's at .xmas) and frostDoublers: your ×2 Doublers, from any of them (P.DOUBLER — to use on
   Secret Giveaways: api/tokens.js useFrost). */
const calStateOf = (d, C) => {
  const raw = d && C && Object.prototype.hasOwnProperty.call(d, C.key) ? d[C.key] : null;
  const x = (raw && typeof raw === "object" && raw) || {};
  return { premium: x.premium === true, boughtAt: x.boughtAt || 0, free: x.free || {}, prem: x.prem || {}, swept: x.swept === true };
};
const doublersOf = (d) => Math.max(0, Math.floor((d && d.frostDoublers) || 0));
const calPublic = (d, C) => ({ ...calStateOf(d, C), frostDoublers: doublersOf(d) });
const xmasPublic = (d) => calPublic(d, P.XMAS);
const calsPublic = (d) => Object.fromEntries(P.CALS.map(C => [C.id, calPublic(d, C)]));
// the calendar a request means: body.cal (an id), or December's
function calFrom(body) {
  if (body.cal == null) return P.XMAS;
  const C = typeof body.cal === "string" ? P.calOf(body.cal) : null;
  if (!C) throw new HttpError(400, "No such calendar.");
  return C;
}
// Inside a transaction, after its reads: open `doors` ([{ track, day }]) —
// their prizes paid, the doors marked open. d: the inventory; w: the wallet.
// 🪙 from a door count as gifted (lifetimeGifted), so the admin's token check adds up.
function openDoors(tx, db, uid, d, w, walletRef, lbRef, row, doors, now, extraState, C) {
  const t = { tokens: 0, stardust: 0, hearts: 0, draws: 0, doubler: 0 };
  const state = calStateOf(d, C);
  const items = { ...(d.items || {}) };
  const got = [];
  const marks = { free: {}, prem: {} };
  doors.forEach(({ track, day }) => {
    const p = P.calPrize(C, track, day);
    Object.keys(t).forEach(k => { t[k] += Math.max(0, Math.floor(p[k] || 0)); });
    if (p.item && !(p.item in items)) { items[p.item] = { at: now, from: C.id }; got.push(p.item); }
    marks[track][day] = now;
  });
  const extra = {
    stardust: Math.max(0, d.stardust || 0) + t.stardust,
    hearts: Math.max(0, d.hearts || 0) + t.hearts,
    freeDraws: Math.max(0, d.freeDraws || 0) + t.draws,
    frostDoublers: Math.max(0, Math.floor(d.frostDoublers || 0)) + t.doubler,
    // the whole calendar state, written in full (not merged field by field)
    [C.key]: { ...state, free: { ...state.free, ...marks.free }, prem: { ...state.prem, ...marks.prem }, ...(extraState || {}) }
  };
  let balance = w.exists ? (w.data().balance || 0) : 0;
  if (t.tokens) {
    balance += t.tokens;
    tx.set(walletRef, { balance, lifetimeGifted: FieldValue.increment(t.tokens), updatedAt: now }, { merge: true });
  }
  const perks = got.length ? writeInventory(tx, db, uid, items, extra, lbRef, row, now) : P.perksOf(Object.keys(items));
  if (!got.length) tx.set(invRef(db, uid), { ...extra, updatedAt: now }, { merge: true });
  tx.set(db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex")), {
    uid, kind: "xmas", cal: C.id, count: doors.length, free: true, price: 0, refund: 0, currency: "stardust", tokens: t.tokens,
    doors: doors.map(x => `${x.track}${x.day}`), results: got.map(id => ({ id })), at: now
  });
  return {
    ok: true, opened: doors, prize: { ...t, items: got }, balance, items: Object.keys(items), perks,
    stardust: extra.stardust, hearts: extra.hearts, freeDraws: extra.freeDraws,
    cal: C.id, xmas: { ...extra[C.key], frostDoublers: extra.frostDoublers }
  };
}
// Every Premium door still shut that can be opened today (catch-up), or — once
// the calendar's over — every Premium door still shut.
const premLeft = (C, state, dayKey, all) => Array.from({ length: C.days }, (_, i) => i + 1)
  .filter(day => all ? !state.prem[day] : P.calCanOpen(C, state, "prem", day, dayKey));
// ⭐ Premium, for C.price 🪙 (in the calendar's month only). Logged with the chest opens
// (🪙, like 🪙 → ✨) for the admin's token check.
async function xmasBuy(db, uid, body, now) {
  const C = calFrom(body);
  await assertNotBanned(db, uid);
  const day = dayKeyFor(now);
  if (!P.calDay(C, day)) throw new HttpError(400, day < C.from ? `⭐ Premium goes on sale on ${C.from}.` : `⭐ Premium was only sold in ${C.month}.`);
  const walletRef = db.collection("tokenWallets").doc(uid);
  return db.runTransaction(async (tx) => {
    const [inv, w] = await tx.getAll(invRef(db, uid), walletRef);
    const state = calStateOf(inv.exists ? inv.data() : {}, C);
    if (state.premium) throw new HttpError(400, "You already have ⭐ Premium.");
    const balance = w.exists ? (w.data().balance || 0) : 0;
    if (balance < C.price) throw new HttpError(400, `⭐ Premium costs ${C.price} 🪙 — you have ${balance}.`);
    tx.set(walletRef, { balance: balance - C.price, updatedAt: now }, { merge: true });
    tx.set(invRef(db, uid), { [C.key]: { ...state, premium: true, boughtAt: now }, updatedAt: now }, { merge: true });
    tx.set(db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex")),
      { uid, kind: "xmasPass", cal: C.id, count: 0, free: false, price: C.price, refund: 0, currency: "tokens", results: [], at: now });
    const d = inv.exists ? inv.data() : {};
    return { ok: true, balance: balance - C.price, cal: C.id, xmas: { ...calPublic(d, C), premium: true, boughtAt: now } };
  });
}
// 🚪 Open a door: { track: "free" | "prem", day } — or { all: true }: every
// door you can open today (today's free one and every Premium one waiting).
async function xmasOpen(db, uid, body, now) {
  const C = calFrom(body);
  await assertNotBanned(db, uid);
  const dayKey = dayKeyFor(now);
  const walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [inv, w, row] = await tx.getAll(invRef(db, uid), walletRef, lbRef);
    const d = inv.exists ? inv.data() : {};
    const state = calStateOf(d, C);
    let doors;
    if (body.all === true) {
      doors = [];
      const today = P.calDay(C, dayKey);
      if (today && P.calCanOpen(C, state, "free", today, dayKey)) doors.push({ track: "free", day: today });
      premLeft(C, state, dayKey, false).forEach(day => doors.push({ track: "prem", day }));
      if (!doors.length) throw new HttpError(400, "Nothing to open right now — come back tomorrow!");
    } else {
      const track = body.track === "prem" ? "prem" : body.track === "free" ? "free" : null;
      const day = body.day;
      if (!track || !Number.isInteger(day) || day < 1 || day > C.days) throw new HttpError(400, "Pick a door.");
      if (!P.calCanOpen(C, state, track, day, dayKey)) {
        const opened = (track === "free" ? state.free : state.prem)[day];
        throw new HttpError(400, opened ? "You've opened that one." : track === "prem" && !state.premium ? "That's a ⭐ Premium door."
          : track === "free" && (P.calDay(C, dayKey) > day || dayKey > C.to) ? "That door's gone — free doors open on their day only." : "That door isn't open yet.");
      }
      doors = [{ track, day }];
    }
    return openDoors(tx, db, uid, d, w, walletRef, lbRef, row, doors, now, null, C);
  });
}
// After the catch-up days: Premium doors still shut are opened for you (once).
async function xmasSweep(db, uid, now, C) {
  const walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [inv, w, row] = await tx.getAll(invRef(db, uid), walletRef, lbRef);
    const d = inv.exists ? inv.data() : {};
    const state = calStateOf(d, C);
    if (!state.premium || state.swept) return null;
    const doors = premLeft(C, state, dayKeyFor(now), true).map(day => ({ track: "prem", day }));
    if (!doors.length) { tx.set(invRef(db, uid), { [C.key]: { ...state, swept: true }, updatedAt: now }, { merge: true }); return null; }
    return openDoors(tx, db, uid, d, w, walletRef, lbRef, row, doors, now, { swept: true }, C);
  });
}

/* ---------------- ✨ Stardust: 🪙 → ✨ ---------------- */
// 🪙 tokens → ✨ Stardust (never back). Logged for the admin's token check.
async function convertTokens(db, uid, body, now) {
  await assertNotBanned(db, uid);
  const tokens = body.tokens;
  if (!Number.isInteger(tokens) || tokens < 1 || tokens > 100000) throw new HttpError(400, "Pick how many tokens to turn into Stardust.");
  const walletRef = db.collection("tokenWallets").doc(uid);
  const logRef = db.collection("chestOpens").doc(now.toString(36) + crypto.randomBytes(6).toString("hex"));
  return db.runTransaction(async (tx) => {
    const [w, inv] = await tx.getAll(walletRef, invRef(db, uid));
    const balance = w.exists ? (w.data().balance || 0) : 0;
    if (balance < tokens) throw new HttpError(400, `You have ${balance} 🪙.`);
    const got = tokens * P.STARDUST.perToken;
    const stardust = Math.max(0, (inv.exists && inv.data().stardust) || 0) + got;
    tx.set(walletRef, { balance: balance - tokens, updatedAt: now }, { merge: true });
    tx.set(invRef(db, uid), { stardust, updatedAt: now }, { merge: true });
    tx.set(logRef, { uid, kind: "convert", count: 0, free: false, price: tokens, refund: 0, currency: "tokens", stardustGot: got, results: [], at: now });
    return { ok: true, tokens, stardustGot: got, balance: balance - tokens, stardust };
  });
}

/* 🏰 The Keep: D.FIND_TOKENS 🪙 for each of its rare-or-better things
   (D.findPays) the first time you have it. The Keep saves in the browser, so
   this takes your word for what you've found — but each thing pays once per
   account, ever (keepFinds/{uid}), and only The Keep's own rare, epic and
   legendary things count (common and uncommon ones never pay): one 🪙 each
   at the very most. Counted as earned (lifetimeEarned, like Games). */
async function keepFinds(db, uid, body, now) {
  const asked = Array.isArray(body.ids) ? body.ids : [];
  if (asked.length > 200) throw new HttpError(400, "Too many at once.");
  const ids = [...new Set(asked.filter(id => typeof id === "string" && D.findPays(id)))];
  if (!ids.length) throw new HttpError(400, "Which of The Keep's rare finds?");
  await assertNotBanned(db, uid);
  const walletRef = db.collection("tokenWallets").doc(uid);
  const findsRef = db.collection("keepFinds").doc(uid);
  return db.runTransaction(async (tx) => {
    const [f, w] = await tx.getAll(findsRef, walletRef);
    const old = f.exists ? f.data() : {};
    const had = old.ids && typeof old.ids === "object" ? old.ids : {};
    const fresh = ids.filter(id => !had[id]);
    const paid = fresh.length * D.FIND_TOKENS;
    let balance = w.exists ? (w.data().balance || 0) : 0;
    if (paid) {
      balance += paid;
      const all = { ...had, ...Object.fromEntries(fresh.map(id => [id, now])) };
      tx.set(walletRef, { balance, lifetimeEarned: FieldValue.increment(paid), updatedAt: now }, { merge: true });
      tx.set(findsRef, { ids: all, count: Object.keys(all).length, tokens: Math.max(0, old.tokens || 0) + paid, updatedAt: now }, { merge: true });
    }
    return { ok: true, paid, fresh, balance, found: [...new Set([...Object.keys(had), ...fresh])] };
  });
}
/* ☁️ The Keep's progress on your account, so every device you sign in on
   plays the same game. It's your own game's state and pays nothing (the 🪙
   for finds are keepFinds, checked above), so it's kept as you send it — a
   JSON string, one per account, no bigger than D.SAVE_MAX. */
async function keepLoad(db, uid) {
  const s = await db.collection("keepSaves").doc(uid).get();
  if (!s.exists || typeof s.data().json !== "string") return { ok: true, save: null, t: 0 };
  let save = null;
  try { save = JSON.parse(s.data().json); } catch (e) { save = null; }
  return { ok: true, save: save && typeof save === "object" && !Array.isArray(save) ? save : null, t: Number(s.data().t) || 0 };
}
// 🏆 what The Keep's board ranks you by (api/games.js gameBoard): your hero's level, then monsters beaten
// (equal: the same place) — from the save as keepAchStats reads it (the level capped at D.HERO.cap)
function keepRankFields(save) {
  const st = D.keepAchStats(save), lv = Math.max(1, st.lv | 0), kills = Math.max(0, Math.min(KEEP_KILLS_MAX, st.kills | 0));
  return { lv, kills, keepScore: lv * (KEEP_KILLS_MAX + 1) + kills };
}
const KEEP_KILLS_MAX = 9999999;
async function keepSave(db, uid, body, now) {
  const save = body.save;
  if (!save || typeof save !== "object" || Array.isArray(save)) throw new HttpError(400, "Nothing to save.");
  const json = JSON.stringify(save);
  if (json.length > D.SAVE_MAX) throw new HttpError(400, "That save is too big to keep.");
  await assertNotBanned(db, uid);
  const t = Math.min(now, Math.max(0, Math.floor(Number(save.t) || now))); // (never from the future)
  await db.collection("keepSaves").doc(uid).set({ json, t, size: json.length, updatedAt: now, ...keepRankFields(save) });
  return { ok: true, t };
}
/* 🎁 the admin's gifts for The Keep (api/_admin-games.js puts them here): sent as they are — only things The Keep
   has (an id it doesn't know is left out) — and taken off the list once the page says they're in the save */
async function keepGifts(db, uid) {
  const s = await db.collection("keepGifts").doc(uid).get();
  const pending = s.exists && Array.isArray(s.data().pending) ? s.data().pending : [];
  const whole = (v) => Math.max(0, Math.floor(Number(v) || 0));
  return { ok: true, gifts: pending.filter(g => g && typeof g.gid === "string").map(g => ({
    gid: g.gid, at: whole(g.at), gold: whole(g.gold), xp: whole(g.xp), text: typeof g.text === "string" ? g.text : "",
    note: typeof g.note === "string" ? g.note.slice(0, 200) : "",
    items: (Array.isArray(g.items) ? g.items : []).filter(x => x && Object.prototype.hasOwnProperty.call(D.ITEMS, x.id))
      .map(x => ({ id: x.id, n: Math.max(1, Math.min(999, whole(x.n) || 1)), ...(D.isGear(x.id) && Object.prototype.hasOwnProperty.call(D.GEAR_RARITY, x.r) ? { r: x.r } : {}) }))
  })) };
}
async function keepGiftsAck(db, uid, body, now) {
  const ids = Array.isArray(body.ids) ? body.ids.filter(x => typeof x === "string").slice(0, 50) : [];
  if (!ids.length) throw new HttpError(400, "Which gifts?");
  const ref = db.collection("keepGifts").doc(uid);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const pending = s.exists && Array.isArray(s.data().pending) ? s.data().pending : [];
    const left = pending.filter(g => !ids.includes(g.gid)), done = pending.length - left.length;
    if (done) tx.set(ref, { pending: left, delivered: Math.max(0, Math.floor(Number(s.data().delivered) || 0)) + done, updatedAt: now }, { merge: true });
    return { ok: true, done };
  });
}
/* 🏰 a story finished in The Keep: its reward is yours — on your account (the one thing from The Keep that
   leaves it: everything else you find or buy there stays there). Once per account. The Keep saves on
   your device, so this checks the progress you've kept on your account (keepSaves) shows it done. */
const KEEP_STORY_REWARDS = { 1: { item: "kp_warden", cleared: "north" } };
async function keepStoryReward(db, uid, body, now) {
  const n = Math.floor(Number(body.story) || 0);
  const R = Object.prototype.hasOwnProperty.call(KEEP_STORY_REWARDS, n) ? KEEP_STORY_REWARDS[n] : null;
  if (!R) throw new HttpError(400, "Which story?");
  await assertNotBanned(db, uid);
  const kept = await db.collection("keepSaves").doc(uid).get();
  let save = null;
  try { save = kept.exists ? JSON.parse(kept.data().json) : null; } catch (e) { save = null; }
  const cleared = save && save.story && save.story.cleared && typeof save.story.cleared === "object" ? save.story.cleared : {};
  if (cleared[R.cleared] !== true) throw new HttpError(400, "Finish the story first.");
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [inv, row] = await tx.getAll(invRef(db, uid), lbRef);
    const items = { ...((inv.exists && inv.data().items) || {}) };
    if (R.item in items) return { ok: true, already: true, item: R.item, items: Object.keys(items) };
    items[R.item] = { at: now, from: "keep:story" + n };
    const perks = writeInventory(tx, db, uid, items, {}, lbRef, row, now);
    return { ok: true, already: false, item: R.item, items: Object.keys(items), perks };
  });
}
/* 🏆 The Keep's achievements (D.KEEP_ACH) — with the 🌟 big rewards (keepBonus), how anything real leaves The Keep. Each pays its reward
   (🪙 tokens, ✨ stardust, 💗 hearts, something to wear) once per account, ever (keepAch/{uid}.claimed), and
   only when the progress kept on your account (keepSaves) shows it done (D.keepAchProgress) — so the most
   anyone can earn is the list's rewards, once (D.keepAchTotal). 🪙 count as gifted, like the calendar's. */
async function keepAch(db, uid, body, now) {
  const asked = Array.isArray(body.ids) ? body.ids : [body.id];
  if (asked.length > D.KEEP_ACH.length) throw new HttpError(400, "Too many at once.");
  const ids = [...new Set(asked.filter(id => typeof id === "string" && D.KEEP_ACH_BY_ID[id]))];
  if (!ids.length) throw new HttpError(400, "Which achievement?");
  await assertNotBanned(db, uid);
  const kept = await db.collection("keepSaves").doc(uid).get();
  let save = null;
  try { save = kept.exists ? JSON.parse(kept.data().json) : null; } catch (e) { save = null; }
  const prog = D.keepAchProgress(save); // (tiers reached, from the progress kept on your account)
  if (!ids.some(id => prog[id].tiers > 0)) throw new HttpError(400, "Not done yet — keep going.");
  const achRef = db.collection("keepAch").doc(uid), walletRef = db.collection("tokenWallets").doc(uid);
  const lbRef = db.collection("gameLeaderboards").doc(weekOf(now)).collection("players").doc(uid);
  return db.runTransaction(async (tx) => {
    const [a, inv, w, row] = await tx.getAll(achRef, invRef(db, uid), walletRef, lbRef);
    const was = (a.exists && a.data().claimed) || {}, claimed = {};
    D.KEEP_ACH.forEach(x => { const n = D.keepAchClaimedOf(was, x); if (n) claimed[x.id] = n; });
    // each one: the tiers reached and not yet paid
    const paid = ids.map(id => ({ id, from: claimed[id] || 0, to: prog[id].tiers })).filter(x => x.to > x.from);
    if (!paid.length) return { ok: true, already: true, paid: [], claimed };
    const t = { tokens: 0, stardust: 0, hearts: 0 }, got = [], gear = [];
    const d = inv.exists ? inv.data() : {}, items = { ...(d.items || {}) };
    paid.forEach(x => {
      const R = D.keepAchRewards(D.KEEP_ACH_BY_ID[x.id], x.from, x.to);
      Object.keys(t).forEach(k => { t[k] += R[k]; });
      R.items.forEach(it => { if (!(it in items)) { items[it] = { at: now, from: "keep:" + x.id }; got.push(it); } });
      gear.push(...R.gear); // (⚔️ The Keep's own gear: the page puts it in your bag — it stays in The Keep)
      claimed[x.id] = x.to;
    });
    const extra = { stardust: Math.max(0, d.stardust || 0) + t.stardust, hearts: Math.max(0, d.hearts || 0) + t.hearts };
    let balance = w.exists ? (w.data().balance || 0) : 0;
    if (t.tokens) { balance += t.tokens; tx.set(walletRef, { balance, lifetimeGifted: FieldValue.increment(t.tokens), updatedAt: now }, { merge: true }); }
    const perks = got.length ? writeInventory(tx, db, uid, items, extra, lbRef, row, now) : P.perksOf(Object.keys(items));
    if (!got.length) tx.set(invRef(db, uid), { ...extra, updatedAt: now }, { merge: true });
    tx.set(achRef, { claimed, tiers: Object.values(claimed).reduce((n, v) => n + v, 0), updatedAt: now });
    return { ok: true, paid, prize: { ...t, items: got, gear }, balance, stardust: extra.stardust, hearts: extra.hearts, items: Object.keys(items), perks, claimed };
  });
}
// how many tiers of each of The Keep's achievements you've had paid (your account's): { claimed: { id: tiers } }
async function keepAchStatus(db, uid) {
  const a = await db.collection("keepAch").doc(uid).get(), was = (a.exists && a.data().claimed) || {}, claimed = {};
  D.KEEP_ACH.forEach(x => { const n = D.keepAchClaimedOf(was, x); if (n) claimed[x.id] = n; });
  return { ok: true, claimed };
}
/* 🌟 The Keep's big rewards (2026-12-12, the user: "they must complete all to get the main reward"): every one of the
   day's dailies done → KQ.BONUS.day, the week's contract done → KQ.BONUS.week — on your account, once a day (Singapore
   time) / once a week (keepBonus/{uid}), only when the progress kept on your account shows it all done (KQ.bonusReady).
   The most anyone gets: BONUS.day a day and BONUS.week a week. 🪙 count as gifted, like the achievements'. */
async function keepBonus(db, uid, body, now) {
  const which = body.which === "day" || body.which === "week" ? body.which : null;
  if (!which) throw new HttpError(400, "Which reward?");
  await assertNotBanned(db, uid);
  const kept = await db.collection("keepSaves").doc(uid).get();
  let save = null;
  try { save = kept.exists ? JSON.parse(kept.data().json) : null; } catch (e) { save = null; }
  if (!KQ.bonusReady(save, which, now)) throw new HttpError(400, which === "day" ? "Not all of today's daily quests are done yet — keep going." : "This week's contract isn't done yet — keep going.");
  const key = KQ.bonusKey(which, now), R = KQ.BONUS[which];
  const ref = db.collection("keepBonus").doc(uid), walletRef = db.collection("tokenWallets").doc(uid);
  return db.runTransaction(async (tx) => {
    const [b, inv, w] = await tx.getAll(ref, invRef(db, uid), walletRef);
    const was = b.exists ? b.data() : {};
    if (was[which] === key) return { ok: true, already: true, which, key };
    const d = inv.exists ? inv.data() : {};
    const extra = { stardust: Math.max(0, d.stardust || 0) + R.stardust, hearts: Math.max(0, d.hearts || 0) + R.hearts };
    // 🍀 and maybe a 🎟️ weekly giveaway ticket (KQ.BONUS_LUCK — kept till used)
    const luck = (KQ.BONUS_LUCK[which] || []).filter(([, , pct]) => rnd() * 100 < pct).map(([k, n]) => ({ k, n }));
    const tickets = luck.filter(x => x.k === "tickets").reduce((t, x) => t + x.n, 0);
    if (tickets) extra.gwTickets = gwTicketsPlus(d, tickets);
    tx.set(invRef(db, uid), { ...extra, updatedAt: now }, { merge: true });
    let balance = w.exists ? (w.data().balance || 0) : 0;
    if (R.tokens) { balance += R.tokens; tx.set(walletRef, { balance, lifetimeGifted: FieldValue.increment(R.tokens), updatedAt: now }, { merge: true }); }
    tx.set(ref, { [which]: key, updatedAt: now }, { merge: true });
    return { ok: true, which, key, prize: { ...R }, balance, stardust: extra.stardust, hearts: extra.hearts, ...(luck.length ? { luck } : {}) };
  });
}
// which day / week The Keep's big rewards were last paid for (your account's)
async function keepBonusStatus(db, uid) {
  const b = await db.collection("keepBonus").doc(uid).get(), d = b.exists ? b.data() : {};
  return { ok: true, day: typeof d.day === "string" ? d.day : null, week: typeof d.week === "string" ? d.week : null };
}
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Method not allowed" }); return; }

  const body = req.body || {};
  const now = Date.now();
  try {
    const admin = getFirebaseAdmin();
    const db = admin.firestore();
    if (body.action === "giveawayBox") { res.status(200).json(await giveawayBox(db, now)); return; } // (no sign-in needed)
    const uid = await verifyCaller(admin, req);
    let result;
    switch (body.action) {
      case "status": result = await status(db, uid, now); break;
      case "track": result = await track(db, uid, body, now); break;
      case "claim": result = await claim(db, uid, body, now); break;
      case "badges": result = await setBadges(db, uid, body, now); break;
      case "like": result = await setLike(db, uid, body, now, true); break;
      case "unlike": result = await setLike(db, uid, body, now, false); break;
      case "openChest": result = await openChest(db, uid, body, now); break;
      case "convertTokens": result = await convertTokens(db, uid, body, now); break;
      case "equipStyle": result = await equipStyle(db, uid, body, now); break;
      case "saveOutfit": result = await saveOutfit(db, uid, body, now); break;
      case "equipLook": result = await equipLook(db, uid, body, now); break;
      case "buyLookSlot": result = await buyLookSlot(db, uid, body, now); break;
      case "renameLook": result = await renameLook(db, uid, body, now); break;
      case "sendHeart": result = await sendHeart(db, uid, body, now); break;
      case "heartStatus": result = await heartStatus(db, uid, body, now); break;
      case "collectHearts": result = await collectHearts(db, uid, body, now); break;
      case "heartSpin": result = await heartSpin(db, uid, body, now); break;
      case "buyHeartItem": result = await buyHeartItem(db, uid, body, now); break;
      case "useTicket": result = await useTicket(db, uid, body, now); break;
      case "unuseTicket": result = await unuseTicket(db, uid, body, now); break;
      case "buyItem": result = await buyItem(db, uid, body, now); break;
      case "buySet": result = await buySet(db, uid, body, now); break;
      case "xmasBuy": result = await xmasBuy(db, uid, body, now); break;
      case "xmasOpen": result = await xmasOpen(db, uid, body, now); break;
      case "trickOrTreat": result = await trickOrTreat(db, uid, body, now); break;
      case "eventGift": result = await eventGift(db, uid, body, now); break;
      case "buyEventItem": result = await buyEventItem(db, uid, body, now); break;
      case "sendSpookyGift": result = await sendSpookyGift(db, uid, body, now); break;
      case "openSpookyGift": result = await openSpookyGift(db, uid, body, now); break;
      case "keepFinds": result = await keepFinds(db, uid, body, now); break;
      case "keepLoad": result = await keepLoad(db, uid); break;
      case "keepGifts": result = await keepGifts(db, uid); break;
      case "keepGiftsAck": result = await keepGiftsAck(db, uid, body, now); break;
      case "keepSave": result = await keepSave(db, uid, body, now); break;
      case "keepStoryReward": result = await keepStoryReward(db, uid, body, now); break;
      case "keepAch": result = await keepAch(db, uid, body, now); break;
      case "keepAchStatus": result = await keepAchStatus(db, uid); break;
      case "keepBonus": result = await keepBonus(db, uid, body, now); break;
      case "keepBonusStatus": result = await keepBonusStatus(db, uid); break;
      default: throw new HttpError(400, "Unknown action.");
    }
    res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("progress failed:", e);
    res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong — try again." : e.message });
  }
};
