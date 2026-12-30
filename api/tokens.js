/**
 * api/tokens.js
 * Earns, stakes and refunds tokens. Tokens decide who wins special
 * giveaways, so the browser is never trusted with them: wallets and claims
 * are unwritable by clients in the Firestore rules, and every change happens
 * on the server through the Admin SDK — here, or for PAID tokens in
 * paypal-webhook.js (subscriptions) and token-packs.js (one-off packs).
 *
 * POST JSON { action, ... }:
 *   today           -> today's quests, what each pays, this week's days (Mon..Sun)
 *                      and when they reset (no sign-in needed)
 *   complete        { questId, proofId } -> marks today's quest done, ready to
 *                                           claim (no token yet), once per quest per day
 *   claim           { claimIds }           -> pays each ready reward (1 or 2; Sunday's
 *                                              login chest 3–5 after a Mon–Sat streak), once;
 *                                              a login's gift (P.loginGift: 🪙, ✨ Stardust, or
 *                                              Sunday's chest of Uncommon or better) with it
 *   stake           { giveawayId, amount } -> wallet -> your entry
 *   setStake        { giveawayId, amount } -> sets your stake to exactly `amount`
 *                                              (lower refunds the difference, 0 removes it)
 *                                              (🎅 tokenBack items pay some of a stake back
 *                                              at once; taking tokens out returns it)
 *   unstake         { giveawayId }         -> refunds your whole stake (before leaving)
 *   useFrost        { giveawayId }         -> ✖️2 a ×2 Doubler: your tokens there count
 *                                              P.XMAS.doubler× in the draw (one use)
 *   removeFrost     { giveawayId }         -> ↩️ takes it back off (back in your bag),
 *                                              while entries are open
 *   reconcile       { giveawayId }         -> after a device switch, moves your
 *                                              stake to the new platform's total
 *   refundGiveaway  { giveawayId }         -> admin only, before deleting: refunds
 *                                              stakes on any platform not yet drawn
 *   maxStake        { giveawayId }         -> fills in the top-bid figures (tokens, and
 *                                              tokens + items) on a giveaway staked on
 *                                              before they were kept (every stake change
 *                                              above refreshes them)
 *   claimGift       { giftId }             -> collects an admin gift from the inbox
 *   dailyPuzzle     { day, play }          -> pays 1 for finishing the day's puzzle in
 *                                              Games (checked against the puzzle), once a day
 *   adminFindUsers  { q }  (admin only)    -> 🔎 players by uid, email (profile, sign-in or PayPal) or name
 *                                              (or how it starts, any case) — found even with no profile saved
 *   adminItemOwners { id }  (admin only)   -> 🎒 who owns an item or style (inventories), newest first
 *   adminBuyers / adminTopWallets / adminFillPayerEmails (admin only)
 *                                          -> 💳 everyone who's bought something · 🏦 the most 🪙 ·
 *                                              📧 the PayPal email of older payments, from PayPal
 *   admin*          (admin only)           -> look up / give / remove / set tokens,
 *                                              send and end gifts, refund alerts, pay a
 *                                              secret giveaway winner the tokens in its prize
 *
 * Why double-counting can't happen: each claim is a document with a fixed id
 * (`<day>_<quest>`) created inside a transaction. A second device, or the
 * same device tapping twice at the same instant, finds it already exists.
 */

const { getFirebaseAdmin, paypalJson, DAY_MS, dayKeyFor, dayStartMs, questsForDay, isBannedNow, toMillis,
  questReward, questRewardsFor, questExtra, questExtrasFor, weekDayKeys, isSundayKey, sundayLoginReward, gwTicketsOf, gwTicketsPlus } = require("./_lib");
const { FieldValue } = require("firebase-admin/firestore");
const GamesCore = require("../games-core.js");
const crypto = require("crypto");
const P = require("../progress-core.js");

// Your items' perks (all zero without any).
async function perksFor(db, uid) {
  const inv = await db.collection("inventories").doc(uid).get();
  return { ...P.perksOf([]), ...((inv.exists && inv.data().perks) || {}) };
}

// Same admin uid used in appState.js and cancel-subscription.js.
const ADMIN_UID = "Ts92RY0ipMYDRJa2s5toQfDYxtp1";

// How far past "now" a createdAt may be and still count as today — absorbs
// small clock differences between the writer's device and this server.
const CLOCK_SLACK_MS = 5 * 60 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Firestore ids can't contain "/", and an unchecked one would let a caller
// point a lookup at a different path entirely.
function isDocId(s) {
  return typeof s === "string" && s.length > 0 && s.length <= 200 && !s.includes("/");
}

function counterField(platform) {
  return platform === "ios" ? "iosTokensStaked" : "androidTokensStaked";
}

// An "everyone" giveaway (allWinnerCount > 0) draws iOS and Android players
// from one pool, so its stakes are spent once anybody has been drawn. A split
// giveaway draws each platform separately.
function isEveryone(gd) {
  return (gd.allWinnerCount || 0) > 0;
}
function poolDrawn(gd, platform) {
  const winners = gd.winners || [];
  return isEveryone(gd) ? winners.length > 0 : winners.some(x => x.platform === platform);
}

// The highest bid on each platform, kept on the giveaway doc so every player
// can see what they're up against (entries themselves are private). Two
// figures: maxStake* is the most tokens anyone put in; maxScore* is the
// highest bid counting items — what an entry adds to the draw on top of its
// free ball, P.secretWeight(tokens, perks) - 1 (tokens, worth more with Lucky
// Beads, plus Four-Leaf Clover chances). The page compares bids by maxScore,
// and nextScore* is the second-highest (the same as the highest on a tie):
// the top bidder beats everyone else by beating that, so "Beat the top" can
// tell them how few tokens keep them on top. Only the numbers, never whose.
// Worked out from the entries rather than adjusted step by step, because
// lowering the top bid means finding the next-highest.
const bidOf = (tokens, perks, frost) => Math.round((P.secretWeight(tokens, perks, frost) - 1) * 100) / 100;
// ✖️2 Is a ×2 Doubler on this giveaway for this inventory (inventories/{uid}.frostOn)?
const frostOn = (invData, giveawayId) => !!(invData && invData.frostOn && Object.prototype.hasOwnProperty.call(invData.frostOn, giveawayId) && invData.frostOn[giveawayId]);
// 🎅 tokenBack: what's been paid back on each giveaway (inventories/{uid}.tokenBackGot — server-only)
const backGotOf = (invData, giveawayId) => Math.max(0, Math.floor(Number(((invData && invData.tokenBackGot) || {})[giveawayId]) || 0));
// [{ platform, bid }] -> the highest and second-highest bid per platform.
function scoreFigures(rows) {
  const top = { ios: [0, 0], android: [0, 0] };
  rows.forEach(({ platform, bid }) => {
    const t = top[platform];
    if (!t) return;
    if (bid > t[0]) { t[1] = t[0]; t[0] = bid; } else if (bid > t[1]) t[1] = bid;
  });
  return { maxScoreIos: top.ios[0], nextScoreIos: top.ios[1], maxScoreAndroid: top.android[0], nextScoreAndroid: top.android[1] };
}

// The figures for these entries, with `uid`'s tokens on `platform` swapped
// for `tokens` when given (a stake change that's about to be saved). Items
// are read outside any transaction: only the shown figure depends on them,
// and locking everyone's inventory for a stake change isn't worth it.
async function topBids(db, entryDocs, change, giveawayId) {
  const invs = entryDocs.length ? await db.getAll(...entryDocs.map(d => db.collection("inventories").doc(d.id))) : [];
  const stake = { ios: 0, android: 0 };
  const rows = [];
  entryDocs.forEach((d, i) => {
    const e = d.data();
    const mine = change && d.id === change.uid;
    const platform = mine ? change.platform : e.platform;
    if (platform !== "ios" && platform !== "android") return;
    const t = Math.max(0, Math.floor(Number(mine ? change.tokens : e.tokens) || 0));
    const invData = invs[i] && invs[i].exists ? invs[i].data() : {};
    const perks = invData.perks || {};
    const frost = mine && change.frost != null ? change.frost === true : frostOn(invData, giveawayId);
    stake[platform] = Math.max(stake[platform], t);
    rows.push({ platform, bid: bidOf(t, perks, frost) });
  });
  return { maxStakeIos: stake.ios, maxStakeAndroid: stake.android, ...scoreFigures(rows) };
}

// Runs in a transaction that also reads the giveaway: every stake change
// writes the giveaway's totals, so two of these can't interleave and leave a
// stale max.
async function refreshMaxStakes(db, gRef) {
  try {
    return await db.runTransaction(async (tx) => {
      const g = await tx.get(gRef);
      if (!g.exists) return null;
      const entries = await tx.get(gRef.collection("entries"));
      const max = await topBids(db, entries.docs, null, gRef.id);
      tx.update(gRef, max);
      return max;
    });
  } catch (e) {
    // Only the shown figure depends on this; the next stake change retries.
    console.warn(`Couldn't refresh the highest stake for ${gRef.id}:`, e.message);
    return null;
  }
}

// Same figures, worked out INSIDE a stake change's own transaction (reads
// before writes) as they'll be once `uid`'s entry holds `tokens` on
// `platform` — so the stake and the new highest are saved in one write,
// one round trip, instead of a second transaction afterwards.
async function maxStakesWith(db, tx, gRef, uid, platform, tokens, frost) {
  const entries = await tx.get(gRef.collection("entries"));
  return topBids(db, entries.docs, { uid, platform, tokens, ...(frost == null ? {} : { frost }) }, gRef.id);
}

function incrementsFrom(deltas) {
  const out = {};
  for (const [field, value] of Object.entries(deltas)) {
    if (value) out[field] = FieldValue.increment(value);
  }
  return out;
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
  if (snap.exists && isBannedNow(snap.data())) {
    throw new HttpError(403, "Your account is currently restricted.");
  }
}

/* ---------------- Quest proofs ----------------
   Each quest is checked against the thing it claims happened, by id, with a
   direct lookup. A search ("did they post anything today?") would need extra
   Firestore indexes; the page already knows the id of what it just made. */
// A comment quest needs real text, not "a".
const MIN_COMMENT_CHARS = 8;
// …and a World Chat message needs a few real characters (or a photo / video).
const MIN_CHAT_CHARS = 5;

async function verifyQuestProof(db, uid, questId, proofId, now, dayKey) {
  const dayStart = dayStartMs(now);
  const madeToday = (v) => {
    const ms = toMillis(v);
    return ms >= dayStart && ms <= now + CLOCK_SLACK_MS;
  };

  switch (questId) {
    case "login":
      return true; // a verified ID token already proves they're signed in

    case "postClan": {
      // A user's clan post id IS their uid, so no proof is needed.
      const snap = await db.collection("clanPosts").doc(uid).get();
      return snap.exists && snap.data().uid === uid && madeToday(snap.data().createdAt);
    }

    case "shareFormation":
    case "shareTierList": {
      if (!isDocId(proofId)) return false;
      const coll = questId === "shareFormation" ? "formationPosts" : "tierLists";
      const snap = await db.collection(coll).doc(proofId).get();
      return snap.exists && snap.data().uid === uid && madeToday(snap.data().createdAt);
    }

    case "sendMessage": {
      const [threadId, msgId, extra] = typeof proofId === "string" ? proofId.split("/") : [];
      if (!isDocId(threadId) || !isDocId(msgId) || extra !== undefined) return false;
      const snap = await db.collection("dmThreads").doc(threadId).collection("messages").doc(msgId).get();
      return snap.exists && snap.data().senderUid === uid && madeToday(snap.data().createdAt);
    }

    case "worldChat": {
      // your own World Chat message, sent today: a few real characters, or a photo / video
      if (!isDocId(proofId)) return false;
      const snap = await db.collection("worldChat").doc(proofId).get();
      if (!snap.exists) return false;
      const m = snap.data();
      return m.uid === uid && madeToday(m.createdAt)
        && ((typeof m.text === "string" && m.text.trim().length >= MIN_CHAT_CHARS) || !!m.image || !!m.video);
    }

    case "enterWeekly": {
      // The proof is the weekId they entered under: the upcoming Sunday in
      // THEIR local time, which can be a day off from ours. Accept any
      // Sunday from yesterday to a week ahead, i.e. the current draw.
      if (typeof proofId !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(proofId)) return false;
      const daysAhead = Math.round((Date.parse(proofId + "T00:00:00Z") - Date.parse(dayKey + "T00:00:00Z")) / DAY_MS);
      if (daysAhead < -1 || daysAhead > 7) return false;
      const snap = await db.collection("giveawayEntries").doc(`${uid}_${proofId}`).get();
      return snap.exists && snap.data().uid === uid && snap.data().weekId === proofId;
    }

    case "readTip": {
      // Nobody can prove a tip was READ. This only checks the tip is real;
      // the once-per-day claim caps what pretending can earn at 1 token.
      if (!isDocId(proofId)) return false;
      return (await db.collection("tips").doc(proofId).get()).exists;
    }

    // The other "check out" quests work the same way as readTip: viewing
    // can't be proven, so each checks only that the thing viewed is real.
    // They pay 1 and once a day, so pretending earns little.
    case "readNews":
      return isDocId(proofId) && (await db.collection("news").doc(proofId).get()).exists;
    case "viewFormation":
      return isDocId(proofId) && (await db.collection("formationPosts").doc(proofId).get()).exists;
    case "viewTierList":
      return isDocId(proofId) && (await db.collection("tierLists").doc(proofId).get()).exists;
    case "viewProfile":
      // Someone else's profile.
      return isDocId(proofId) && proofId !== uid && (await db.collection("publicProfiles").doc(proofId).get()).exists;
    case "viewUnit":
    case "compareUnits":
      // Troop/hero data isn't in the database; a sensible unit key is enough.
      return typeof proofId === "string" && /^[A-Za-z0-9_]{1,80}$/.test(proofId);
    case "checkPromo":
      return true;

    case "likeOrVote": {
      // "f/<postId>" (liked a formation) or "t/<tierListId>" (voted on a tier
      // list), done today: the like/vote doc is keyed by the voter's uid.
      const [kind, id, extra] = typeof proofId === "string" ? proofId.split("/") : [];
      if (!["f", "t"].includes(kind) || !isDocId(id) || extra !== undefined) return false;
      const ref = kind === "f"
        ? db.collection("formationPosts").doc(id).collection("likes").doc(uid)
        : db.collection("tierLists").doc(id).collection("votes").doc(uid);
      const snap = await ref.get();
      return snap.exists && madeToday(snap.data().createdAt);
    }

    case "comment": {
      // "f/<postId>/<commentId>" or "t/<tierListId>/<commentId>": your own
      // comment, written today, on SOMEONE ELSE's post, with real text — so
      // "a" under your own post doesn't earn 2 tokens.
      const [kind, postId, commentId, extra] = typeof proofId === "string" ? proofId.split("/") : [];
      if (!["f", "t"].includes(kind) || !isDocId(postId) || !isDocId(commentId) || extra !== undefined) return false;
      const postRef = db.collection(kind === "f" ? "formationPosts" : "tierLists").doc(postId);
      const [post, comment] = await Promise.all([postRef.get(), postRef.collection("comments").doc(commentId).get()]);
      if (!post.exists || !comment.exists) return false;
      const c = comment.data();
      return c.uid === uid && post.data().uid !== uid && madeToday(c.createdAt)
        && typeof c.text === "string" && c.text.trim().length >= MIN_COMMENT_CHARS;
    }

    default:
      return false;
  }
}

/* ---------------- Quests: complete, then claim ----------------
   Doing a quest only marks it READY (status "ready"); the token arrives when
   the player taps Claim, which flips it to "claimed". A ready reward never
   expires, so missing the reset doesn't cost anyone a token they earned.
   Claim docs written before this two-step flow have no status and were
   already paid, so they count as claimed. */
async function completeQuest(db, uid, body, now, dayKey, resetAt) {
  const { questId, proofId } = body;
  const base = { ok: true, dayKey, resetAt };
  if (!questsForDay(dayKey).includes(questId)) return { ...base, completed: false, reason: "not-active-today" };
  await assertNotBanned(db, uid);
  if (!(await verifyQuestProof(db, uid, questId, proofId, now, dayKey))) {
    return { ...base, completed: false, reason: "not-verified" };
  }

  const perks = questId === "login" ? await perksFor(db, uid) : null;
  const claims = db.collection("tokenWallets").doc(uid).collection("claims");
  const claimRef = claims.doc(`${dayKey}_${questId}`);
  // Sunday's login is the weekly chest: it needs this week's Mon–Sat logins.
  const sundayChest = questId === "login" && isSundayKey(dayKey);
  // the login's gift for the day: 🪙 (Mon/Wed/Fri), ✨ (Tue/Thu/Sat), or Sunday's chest on top of its coins
  const gift = questId === "login" ? P.loginGift(dayKey) : null;
  const drop = questId === "login" ? null : questExtra(questId);
  const weekLoginRefs = sundayChest ? weekDayKeys(dayKey).slice(0, 6).map(k => claims.doc(`${k}_login`)) : [];
  return db.runTransaction(async (tx) => {
    const [claimSnap, ...weekSnaps] = await tx.getAll(claimRef, ...weekLoginRefs);
    if (claimSnap.exists) return { ...base, completed: false, alreadyCompleted: true };
    // The reward is fixed when the quest is done, so what the page shows is
    // exactly what Claim pays.
    let reward = gift ? (gift.tokens || 0) : questReward(questId);
    let fullStreak;
    if (sundayChest) {
      const loggedIn = new Set(weekSnaps.filter(s => s.exists).map(s => s.data().dayKey));
      ({ reward, fullStreak } = sundayLoginReward(dayKey, loggedIn));
      if (fullStreak) reward += Math.max(0, Math.floor(perks.sundayBonus || 0)); // Juice Box, Torch
    }
    if (questId === "login") reward += Math.max(0, Math.floor(perks.loginBonus || 0)); // Ration Pack
    tx.set(claimRef, {
      questId,
      dayKey,
      proofId: proofId == null ? null : String(proofId).slice(0, 200),
      status: "ready",
      reward,
      ...(sundayChest ? { chest: true, fullStreak } : {}),
      // ✨ the day's Stardust + your items' loginStardust (Stardust Pouch, Celestial Set)
      ...(questId === "login" && (((gift && gift.stardust) || 0) + P.perkStardust(perks, "loginStardust")) > 0
        ? { stardust: ((gift && gift.stardust) || 0) + P.perkStardust(perks, "loginStardust") } : {}),
      ...(gift && gift.chest ? { itemChest: gift.chest } : {}),
      // ✨ / 💗 this quest drops (QUEST_EXTRAS in _lib.js) — paid with its tokens
      ...(drop && drop.stardust ? { stardust: drop.stardust } : {}),
      ...(drop && drop.hearts ? { hearts: drop.hearts } : {}),
      completedAt: now
    });
    return { ...base, completed: true, reward };
  });
}

const MAX_CLAIMS_PER_CALL = 20;

// What one ready reward pays in 🪙. Never more than 12 (a Sunday chest with
// every login item), whatever a doc says. A ✨ day's login can pay no 🪙 at all.
function rewardOf(claim) {
  const r = Math.floor(Number(claim.reward));
  if (claim.stardust > 0 && Number.isFinite(r) && r >= 0) return Math.min(r, 12);
  return Number.isFinite(r) && r >= 1 ? Math.min(r, 12) : 1;
}
// …and in ✨ (never more than 1,000) / its chest's rarity (Uncommon or better only)
const stardustOf = (claim) => Math.min(1000, Math.max(0, Math.floor(Number(claim.stardust) || 0)));
const heartsOf = (claim) => Math.min(50, Math.max(0, Math.floor(Number(claim.hearts) || 0)));
const itemChestOf = (claim) => (["uncommon", "rare", "epic", "legendary"].includes(claim.itemChest) ? claim.itemChest : null);

// Pays each listed reward that's still "ready" — its `reward` (1 or 2, 3–5
// for the Sunday chest; rewards from before amounts varied have none and
// pay 1). Anything already claimed (another device, a double tap) or never
// completed is skipped, so sending the same ids twice can't pay twice.
async function claimRewards(db, uid, body, now) {
  const ids = body.claimIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_CLAIMS_PER_CALL) {
    throw new HttpError(400, "Nothing to claim.");
  }
  const unique = [...new Set(ids)];
  if (!unique.every(id => typeof id === "string" && /^\d{4}-\d{2}-\d{2}_[A-Za-z]+$/.test(id))) {
    throw new HttpError(400, "Nothing to claim.");
  }
  await assertNotBanned(db, uid);

  const walletRef = db.collection("tokenWallets").doc(uid);
  const claimsColl = walletRef.collection("claims");
  const claimRefs = unique.map(id => claimsColl.doc(id));
  // Quest-token items (Quill, Coin Pouch…): once every quest of a day is
  // claimed, that day's quest tokens × the items' bonus, rounded up, once.
  const perks = await perksFor(db, uid);
  const days = perks.questMult > 0 || perks.questFlat > 0 ? [...new Set(unique.map(id => id.slice(0, 10)))] : [];
  const dayInfo = days.map(d => ({ d, ids: questsForDay(d).map(q => `${d}_${q}`), bonusRef: claimsColl.doc(`${d}_itemBonus`) }));
  // Each document read once, even when it's both being claimed and checked.
  const extraIds = [...new Set(dayInfo.flatMap(x => [...x.ids, `${x.d}_itemBonus`]))].filter(id => !unique.includes(id));
  const extraRefs = extraIds.map(id => claimsColl.doc(id));
  // ✨ / 💗 (a login's, a quest's drop) and Sunday's chest go to your inventory —
  // any claim can carry some, so it's always read
  const invRef = db.collection("inventories").doc(uid);
  const withInv = true;
  const rolls = unique.map(() => crypto.randomInt(1000000000) / 1000000000);
  return db.runTransaction(async (tx) => {
    const [walletSnap, ...rest] = await tx.getAll(walletRef, ...(withInv ? [invRef] : []), ...claimRefs, ...extraRefs);
    const invSnap = withInv ? rest[0] : null;
    const snaps = withInv ? rest.slice(1) : rest;
    const claimSnaps = snaps.slice(0, claimRefs.length);
    const byId = new Map([...unique, ...extraIds].map((id, i) => [id, snaps[i]]));
    const balance = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    let paid = 0;
    let count = 0;
    let stardust = 0, hearts = 0;
    const chestsToOpen = [];
    const claimedNow = new Set();
    claimSnaps.forEach((snap, i) => {
      if (!snap.exists || snap.data().status !== "ready") return;
      tx.update(claimRefs[i], { status: "claimed", claimedAt: now });
      paid += rewardOf(snap.data());
      stardust += stardustOf(snap.data());
      hearts += heartsOf(snap.data());
      const rarity = itemChestOf(snap.data());
      if (rarity) chestsToOpen.push({ day: snap.data().dayKey || unique[i].slice(0, 10), rarity, roll: rolls[i] });
      count++;
      claimedNow.add(unique[i]);
    });
    // Sunday's chest (a duplicate pays its ✨ back) and the day's ✨, into your inventory
    const chests = [];
    let stardustBalance = null, heartsBalance = null;
    if (invSnap && (stardust || hearts || chestsToOpen.length)) {
      const inv = invSnap.exists ? invSnap.data() : {};
      const items = { ...(inv.items || {}) };
      let added = false;
      for (const c of chestsToOpen) {
        const id = P.rollChest(c.roll, c.day, c.rarity);
        if (id in items) { const refund = P.refundFor(id, P.perksOf(Object.keys(items))); stardust += refund; chests.push({ id, duplicate: true, refund }); }
        else { items[id] = { at: now, from: "loginChest" }; added = true; chests.push({ id, duplicate: false, refund: 0 }); }
      }
      stardustBalance = Math.max(0, inv.stardust || 0) + stardust;
      heartsBalance = Math.max(0, inv.hearts || 0) + hearts;
      const ids = Object.keys(items);
      tx.set(invRef, { stardust: stardustBalance, ...(hearts ? { hearts: heartsBalance } : {}), ...(added ? { items, perks: P.perksOf(ids), count: ids.length } : {}), updatedAt: now }, { merge: true });
      // (a Games perk from it counts on the weekly board from your next run)
      if (added) tx.set(db.collection("playerCards").doc(uid), { itemCount: ids.length, updatedAt: now }, { merge: true });
    }
    let itemBonus = 0;
    for (const { d, ids, bonusRef } of dayInfo) {
      const bonusSnap = byId.get(`${d}_itemBonus`);
      if (bonusSnap && bonusSnap.exists) continue;
      // Claimed: claimed just now, or before (old claim docs have no status).
      const done = ids.every(id => { const sn = byId.get(id); return claimedNow.has(id) || (sn && sn.exists && sn.data().status !== "ready"); });
      if (!done) continue;
      const earned = ids.reduce((sum, id) => sum + rewardOf(byId.get(id).data()), 0);
      const bonus = P.questBonus(perks, earned) + Math.max(0, Math.floor(perks.questFlat || 0)); // + Quest Ledger
      if (!bonus) continue;
      tx.set(bonusRef, { questId: "itemBonus", dayKey: d, status: "claimed", reward: bonus, earned, questMult: perks.questMult, completedAt: now, claimedAt: now });
      itemBonus += bonus;
    }
    paid += itemBonus;
    if (paid) {
      tx.set(walletRef, {
        balance: balance + paid,
        lifetimeEarned: FieldValue.increment(paid),
        updatedAt: now
      }, { merge: true });
    }
    return { ok: true, claimed: paid, count, itemBonus, balance: balance + paid, stardust, stardustBalance, hearts, heartsBalance, chests };
  });
}

/* ---------------- Staking ----------------
   An entry's `tokens` is its stake; its draw weight is 1 + tokens, so
   someone with none still has a chance. `stakePlatform` records which
   platform's running total the stake is currently counted in — after a
   device switch, `platform` changes first and reconcile catches the total up. */
// A secret giveaway admin made without tokens (tokensAllowed: false):
// everyone in it has the same one chance.
const NO_TOKENS_HERE = "Tokens can't be used in this giveaway — everyone has the same chance.";

// One line per token movement on a Secret Giveaway, so admin can see where a
// player's tokens went: amount > 0 went onto the giveaway, < 0 came back.
// tokenSpends is server-only (no rule matches it, so clients can't read it).
function logSpend(writer, db, uid, now, { amount, giveawayId, title, kind, balanceAfter }) {
  writer.set(db.collection("tokenSpends").doc(newId(now)), {
    uid, kind, amount, giveawayId, title: String(title || "").slice(0, 100),
    ...(balanceAfter == null ? {} : { balanceAfter }), at: now
  });
}

/* 🎅 tokenBack (P.tokenBackOf: the Santa Set, the Little Elf…): N% of the
   tokens on a giveaway, paid back to your wallet as you add them. What's
   been paid on each giveaway is kept on your inventory (server-only), so
   with `tokens` now on it you're owed P.tokenBackOf(tokens) in all: adding
   pays the difference; taking tokens out gives back what was paid on them.
   Call inside the transaction, after its reads. Returns { change }: + paid
   to you, − taken back. */
function tokenBack(tx, iRef, inv, giveawayId, tokens, now) {
  const d = inv && inv.exists ? inv.data() : {};
  const got = backGotOf(d, giveawayId);
  const owed = P.tokenBackOf(tokens, d.perks || {});
  const change = owed - got;
  if (change) tx.set(iRef, { tokenBackGot: { ...(d.tokenBackGot || {}), [giveawayId]: owed }, updatedAt: now }, { merge: true });
  return { change };
}

async function stake(db, uid, body, now) {
  const { giveawayId } = body;
  const amount = Number(body.amount);
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  if (!Number.isInteger(amount) || amount < 1) throw new HttpError(400, "Enter a whole number of tokens, 1 or more.");
  await assertNotBanned(db, uid);

  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  const wRef = db.collection("tokenWallets").doc(uid);
  const iRef = db.collection("inventories").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e, w, inv] = await tx.getAll(gRef, eRef, wRef, iRef);
    if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
    if (!e.exists) throw new HttpError(400, "Enter the giveaway before adding tokens.");
    const gd = g.data();
    const ed = e.data();
    if ((gd.expiresAt || 0) <= now) throw new HttpError(400, "Entries have closed, so tokens can't be added now.");
    if (gd.tokensAllowed === false) throw new HttpError(400, NO_TOKENS_HERE);
    const platform = ed.platform;
    if (poolDrawn(gd, platform)) {
      throw new HttpError(400, isEveryone(gd) ? "The draw has already happened." : "The draw for your platform has already happened.");
    }
    const balance = w.exists ? (w.data().balance || 0) : 0;
    if (balance < amount) throw new HttpError(400, `You only have ${balance} token${balance === 1 ? "" : "s"}.`);

    const prev = ed.tokens || 0;
    const countedOn = ed.stakePlatform || platform;
    const deltas = {};
    const add = (p, v) => { const f = counterField(p); deltas[f] = (deltas[f] || 0) + v; };
    if (prev > 0 && countedOn !== platform) { add(countedOn, -prev); add(platform, prev); }
    add(platform, amount);
    const max = await maxStakesWith(db, tx, gRef, uid, platform, prev + amount);
    // 🎅 tokenBack (Santa Set…): some of what you add comes straight back
    const back = tokenBack(tx, iRef, inv, giveawayId, prev + amount, now);

    tx.set(wRef, { balance: balance - amount + back.change, ...(back.change ? { lifetimeGifted: FieldValue.increment(back.change) } : {}), updatedAt: now }, { merge: true });
    tx.update(eRef, { tokens: prev + amount, stakePlatform: platform });
    tx.update(gRef, { ...incrementsFrom(deltas), ...max });
    logSpend(tx, db, uid, now, { amount, giveawayId, title: gd.title, kind: "stake", balanceAfter: balance - amount + back.change });
    return { ok: true, balance: balance - amount + back.change, tokens: prev + amount, tokenBack: back.change, ...max };
  });
}

// Sets the stake on your entry to exactly `amount`: lower refunds the
// difference to your wallet, higher takes the difference from it, 0 removes
// it all. Only while entries are open and your side hasn't been drawn, so
// nobody can rearrange chances once the field is final.
async function setStake(db, uid, body, now) {
  const { giveawayId } = body;
  // Must be an actual number: Number(null) and Number("") are 0, which would
  // quietly mean "remove my whole stake".
  const amount = body.amount;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 1000000) {
    throw new HttpError(400, "Enter a whole number of tokens, 0 or more.");
  }
  await assertNotBanned(db, uid);

  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  const wRef = db.collection("tokenWallets").doc(uid);
  const iRef = db.collection("inventories").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e, w, inv] = await tx.getAll(gRef, eRef, wRef, iRef);
    if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
    if (!e.exists) throw new HttpError(400, "Enter the giveaway first.");
    const gd = g.data();
    const ed = e.data();
    if ((gd.expiresAt || 0) <= now) throw new HttpError(400, "Entries have closed, so your stake can't be changed now.");
    // Tokens off for this one: they can only come back out, never go in.
    if (gd.tokensAllowed === false && amount > (e.data().tokens || 0)) throw new HttpError(400, NO_TOKENS_HERE);
    const platform = ed.platform;
    if (poolDrawn(gd, platform)) {
      throw new HttpError(400, isEveryone(gd) ? "The draw has already happened." : "The draw for your platform has already happened.");
    }
    const balance = w.exists ? (w.data().balance || 0) : 0;
    const prev = ed.tokens || 0;
    const change = amount - prev;
    if (change === 0) return { ok: true, balance, tokens: prev, refunded: 0 };
    if (change > balance) throw new HttpError(400, `You only have ${balance} more token${balance === 1 ? "" : "s"} to add.`);

    // Take the old stake off whichever platform total it was counted in
    // (it may differ after a device switch) and put the new one on yours.
    const deltas = {};
    const add = (p, v) => { const f = counterField(p); deltas[f] = (deltas[f] || 0) + v; };
    add(ed.stakePlatform || platform, -prev);
    add(platform, amount);
    const max = await maxStakesWith(db, tx, gRef, uid, platform, amount);
    // 🎅 tokenBack: adding pays it; taking tokens out gives back what it paid on them
    const back = tokenBack(tx, iRef, inv, giveawayId, amount, now);
    const after = balance - change + back.change;

    tx.set(wRef, { balance: after, ...(back.change ? { lifetimeGifted: FieldValue.increment(back.change) } : {}), updatedAt: now }, { merge: true });
    tx.update(eRef, { tokens: amount, stakePlatform: platform });
    tx.update(gRef, { ...incrementsFrom(deltas), ...max });
    logSpend(tx, db, uid, now, { amount: change, giveawayId, title: gd.title, kind: change > 0 ? "stake" : "back", balanceAfter: after });
    return { ok: true, balance: after, tokens: amount, refunded: Math.max(0, -change + back.change), tokenBack: back.change, ...max };
  });
}

/* ✖️2 A ×2 Doubler (a calendar's ⭐ Premium; December's were called ❄️ Frost
   Doublers — the same thing, still kept as frostDoublers) on a Secret Giveaway
   you've put tokens on: they count P.XMAS.doubler× in its draw. One use, on
   one giveaway, while entries are open and your side hasn't been drawn. Kept
   on your inventory (frostOn: { giveawayId: at }, server-only — the draw and
   the odds read it there); the giveaway counts them (frostCount) so its odds
   are worked out again. Comes back if the giveaway's cancelled and refunded,
   or if you take it back off (removeFrost) before entries close. */
async function useFrost(db, uid, body, now) {
  const { giveawayId } = body;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  await assertNotBanned(db, uid);
  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  const iRef = db.collection("inventories").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e, inv] = await tx.getAll(gRef, eRef, iRef);
    if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
    if (!e.exists) throw new HttpError(400, "Enter the giveaway first.");
    const gd = g.data(), ed = e.data(), d = inv.exists ? inv.data() : {};
    if ((gd.expiresAt || 0) <= now) throw new HttpError(400, "Entries have closed.");
    if (gd.tokensAllowed === false) throw new HttpError(400, NO_TOKENS_HERE);
    if (poolDrawn(gd, ed.platform)) throw new HttpError(400, "The draw has already happened.");
    if (frostOn(d, giveawayId)) throw new HttpError(400, "A ×2 Doubler is already on this giveaway.");
    const have = Math.max(0, Math.floor(d.frostDoublers || 0));
    if (have < 1) throw new HttpError(400, "You don't have a ×2 Doubler — they come with a calendar's ⭐ Premium (🛒 Store).");
    if (!((ed.tokens || 0) > 0)) throw new HttpError(400, "Add some tokens first — a ×2 Doubler doubles the tokens you have on it.");
    const max = await maxStakesWith(db, tx, gRef, uid, ed.platform, ed.tokens || 0, true);
    tx.set(iRef, { frostDoublers: have - 1, frostOn: { ...(d.frostOn || {}), [giveawayId]: now }, updatedAt: now }, { merge: true });
    tx.update(gRef, { frostCount: FieldValue.increment(1), ...max });
    return { ok: true, frost: true, frostDoublers: have - 1, ...max };
  });
}

/* ↩️ Changed your mind? Take a ×2 Doubler back off a giveaway: it goes
   back in your bag to use anywhere, and your tokens there count ×1 again.
   Only while entries are open and your side hasn't been drawn — the same
   window as putting one on. */
async function removeFrost(db, uid, body, now) {
  const { giveawayId } = body;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  await assertNotBanned(db, uid);
  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  const iRef = db.collection("inventories").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e, inv] = await tx.getAll(gRef, eRef, iRef);
    if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
    const d = inv.exists ? inv.data() : {};
    if (!frostOn(d, giveawayId)) throw new HttpError(400, "There's no ×2 Doubler of yours on this giveaway.");
    const gd = g.data(), ed = e.exists ? e.data() : {};
    if ((gd.expiresAt || 0) <= now) throw new HttpError(400, "Entries have closed, so the ×2 Doubler stays on.");
    if (e.exists && poolDrawn(gd, ed.platform)) throw new HttpError(400, "The draw has already happened, so the ×2 Doubler is used.");
    const have = Math.max(0, Math.floor(d.frostDoublers || 0));
    const max = e.exists ? await maxStakesWith(db, tx, gRef, uid, ed.platform, ed.tokens || 0, false) : {};
    tx.set(iRef, { frostDoublers: have + 1, frostOn: { ...(d.frostOn || {}), [giveawayId]: false }, updatedAt: now }, { merge: true });
    tx.update(gRef, { frostCount: FieldValue.increment(-1), ...max });
    return { ok: true, frost: false, frostDoublers: have + 1, ...max };
  });
}

async function unstake(db, uid, body, now) {
  const { giveawayId } = body;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  const wRef = db.collection("tokenWallets").doc(uid);
  const iRef = db.collection("inventories").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e, inv] = await tx.getAll(gRef, eRef, iRef);
    if (!e.exists) return { ok: true, refunded: 0 };
    const ed = e.data();
    const prev = ed.tokens || 0;
    if (prev <= 0) return { ok: true, refunded: 0 };
    if (g.exists && poolDrawn(g.data(), ed.platform)) {
      throw new HttpError(400, "The draw has already happened, so these tokens are spent.");
    }
    const max = g.exists ? await maxStakesWith(db, tx, gRef, uid, ed.platform, 0) : {};
    // 🎅 the tokenBack paid on them goes back too
    const back = tokenBack(tx, iRef, inv, giveawayId, 0, now);
    tx.set(wRef, { balance: FieldValue.increment(prev + back.change), ...(back.change ? { lifetimeGifted: FieldValue.increment(back.change) } : {}), updatedAt: now }, { merge: true });
    tx.update(eRef, { tokens: 0 });
    if (g.exists) tx.update(gRef, { [counterField(ed.stakePlatform || ed.platform)]: FieldValue.increment(-prev), ...max });
    logSpend(tx, db, uid, now, { amount: -prev, giveawayId, title: g.exists ? g.data().title : "", kind: "back" });
    return { ok: true, refunded: prev + back.change, tokenBack: back.change, ...max };
  });
}

async function reconcile(db, uid, body) {
  const { giveawayId } = body;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");
  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const eRef = gRef.collection("entries").doc(uid);
  return db.runTransaction(async (tx) => {
    const [g, e] = await tx.getAll(gRef, eRef);
    if (!e.exists) return { ok: true, moved: 0 };
    const ed = e.data();
    const prev = ed.tokens || 0;
    const countedOn = ed.stakePlatform || ed.platform;
    if (prev <= 0 || countedOn === ed.platform) return { ok: true, moved: 0 };
    tx.update(eRef, { stakePlatform: ed.platform });
    if (g.exists) {
      tx.update(gRef, {
        [counterField(countedOn)]: FieldValue.increment(-prev),
        [counterField(ed.platform)]: FieldValue.increment(prev)
      });
    }
    return { ok: true, moved: prev };
  });
}

// Admin-only, run before a giveaway is deleted: entries are the only record
// of who staked what, so this has to finish before they're removed. Stakes
// on a platform that's already been drawn are spent and stay that way.
async function refundGiveaway(db, uid, body, now) {
  if (uid !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
  const { giveawayId } = body;
  if (!isDocId(giveawayId)) throw new HttpError(400, "Missing giveaway.");

  const gRef = db.collection("secretGiveaways").doc(giveawayId);
  const g = await gRef.get();
  const staked = await gRef.collection("entries").where("tokens", ">", 0).get();

  let refundedEntries = 0;
  let refundedTokens = 0;
  let batch = db.batch();
  let ops = 0;
  let deltas = {};
  // Each batch carries its own share of the counter change, so even a run
  // that dies partway leaves balances and totals consistent — and a rerun
  // only touches entries that still have tokens on them.
  const flush = async () => {
    if (!ops) return;
    const inc = incrementsFrom(deltas);
    if (g.exists && Object.keys(inc).length) batch.update(gRef, inc);
    await batch.commit();
    batch = db.batch();
    ops = 0;
    deltas = {};
  };

  for (const doc of staked.docs) {
    const ed = doc.data();
    if (g.exists && poolDrawn(g.data(), ed.platform)) continue;
    const prev = ed.tokens || 0;
    // 🎅 the tokenBack paid on this stake comes off the refund; a ×2 Doubler used here comes back
    const invRef = db.collection("inventories").doc(doc.id);
    const invSnap = await invRef.get();
    const invData = invSnap.exists ? invSnap.data() : {};
    const back = Math.min(prev, backGotOf(invData, giveawayId)), frost = frostOn(invData, giveawayId);
    if (back || frost) {
      batch.set(invRef, { tokenBackGot: { ...(invData.tokenBackGot || {}), [giveawayId]: 0 },
        ...(frost ? { frostDoublers: FieldValue.increment(1), frostOn: { ...(invData.frostOn || {}), [giveawayId]: false } } : {}), updatedAt: now }, { merge: true });
      ops++;
    }
    batch.set(db.collection("tokenWallets").doc(doc.id), { balance: FieldValue.increment(prev - back), ...(back ? { lifetimeGifted: FieldValue.increment(-back) } : {}), updatedAt: now }, { merge: true });
    batch.update(doc.ref, { tokens: 0 });
    logSpend(batch, db, doc.id, now, { amount: -prev, giveawayId, title: g.exists ? g.data().title : "", kind: "refund" });
    const field = counterField(ed.stakePlatform || ed.platform);
    deltas[field] = (deltas[field] || 0) - prev;
    ops += 3;
    refundedEntries++;
    refundedTokens += prev;
    if (ops >= 400) await flush();
  }
  await flush();
  return { ok: true, refundedEntries, refundedTokens };
}

/* ---------------- Token gifts ----------------
   A gift is admin-made free tokens with an expiry, sent to everyone or to one
   person (e.g. as a giveaway prize). It shows up in the inbox with a Claim
   button; claiming is what credits it, once per person, before it expires.
   tokenGifts/{giftId} is server-only. Who has claimed what is recorded as
   tokenWallets/{uid}/claims/gift_<giftId> (kind "gift"), which the owner
   can already read — the quest queries never match these docs (no dayKey,
   never "ready"), and the quest claim action only accepts dated ids. */
const MAX_GIFT_TOKENS = 100000;
const MAX_ADJUST_TOKENS = 1000000;

function cleanText(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function newId(now) {
  return now.toString(36) + Math.random().toString(36).slice(2, 10);
}

async function claimGift(admin, db, uid, body, now) {
  const { giftId } = body;
  if (!isDocId(giftId)) throw new HttpError(400, "Missing gift.");
  await assertNotBanned(db, uid);

  const giftRef = db.collection("tokenGifts").doc(giftId);
  const first = await giftRef.get();
  if (!first.exists) throw new HttpError(404, "This gift no longer exists.");
  const gift = first.data();
  if (gift.target !== "all" && gift.target !== uid) throw new HttpError(403, "This gift isn't for your account.");
  if ((gift.expiresAt || 0) <= now) throw new HttpError(400, "This gift has expired.");
  if (gift.target === "all") {
    // Only accounts that existed when it was sent. Otherwise every new
    // account could claim it again, turning one gift into unlimited tokens.
    let createdAt = 0;
    try {
      createdAt = Date.parse((await admin.auth().getUser(uid)).metadata.creationTime) || 0;
    } catch (e) { /* unknown → treated as too new */ }
    if (!createdAt || createdAt > gift.createdAt) {
      throw new HttpError(403, "This gift was for accounts that already existed when it was sent.");
    }
  }

  const walletRef = db.collection("tokenWallets").doc(uid);
  const invRef = db.collection("inventories").doc(uid);
  const claimRef = walletRef.collection("claims").doc(`gift_${giftId}`);
  return db.runTransaction(async (tx) => {
    const [giftSnap, claimSnap, walletSnap, invSnap] = await tx.getAll(giftRef, claimRef, walletRef, invRef);
    const balance = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    if (claimSnap.exists) return { ok: true, claimed: 0, alreadyClaimed: true, balance };
    // Re-checked inside: the admin may have ended it a moment ago.
    if (!giftSnap.exists || (giftSnap.data().expiresAt || 0) <= now) throw new HttpError(400, "This gift has expired.");
    const gd = giftSnap.data();
    const amount = gd.amount || 0;
    const draws = gd.draws || 0;
    const itemIds = Array.isArray(gd.itemIds) ? gd.itemIds : [];
    const stardust = Math.min(MAX_GIFT_STARDUST, Math.max(0, Math.floor(Number(gd.stardust) || 0))), hearts = Math.min(MAX_GIFT_HEARTS, Math.max(0, Math.floor(Number(gd.hearts) || 0)));
    // ✨, 💗, chest draws and items go to the inventory (something already owned → its duplicate ✨)
    const got = draws || itemIds.length || stardust || hearts ? grantToInventory(tx, db, uid, invSnap, { draws, itemIds, stardust, hearts }, now) : { added: [], dups: [], dupTokens: 0 };
    const total = amount + got.dupTokens;
    tx.set(claimRef, { kind: "gift", giftId, amount, draws, items: got.added, claimedAt: now });
    if (total) {
      tx.set(walletRef, {
        balance: balance + total,
        lifetimeGifted: FieldValue.increment(total),
        updatedAt: now
      }, { merge: true });
    }
    tx.update(giftRef, { claimCount: FieldValue.increment(1), claimedTokens: FieldValue.increment(amount) });
    return { ok: true, claimed: amount, draws, stardust, hearts, items: got.added, duplicates: got.dups, dupTokens: got.dupTokens, dupStardust: got.dupStardust, balance: balance + total };
  });
}

/* ---------------- Admin tools ----------------
   Everything below is refused unless the caller is ADMIN_UID. Every manual
   balance change is logged in tokenAdjustments (server-only), so there's a
   record of who changed what and why. */
function assertAdmin(uid) {
  if (uid !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
}

async function requireUser(db, uid) {
  if (!isDocId(uid)) throw new HttpError(400, "Missing user.");
  const snap = await db.collection("users").doc(uid).get();
  if (snap.exists) return snap.data();
  // (no profile record — someone who signed in and bought before ever saving a profile, 2026-12-24: their sign-in
  // account says who they are, or their wallet that they're real — before, they couldn't be looked up or given anything)
  const a = await authGet(getFirebaseAdmin(), uid);
  if (a) return { name: a.displayName || "", email: a.email ? a.email.toLowerCase() : "", noProfile: true };
  if ((await db.collection("tokenWallets").doc(uid).get()).exists) return { name: "", email: "", noProfile: true };
  throw new HttpError(404, "No account with that user id.");
}

/* ---------------- 🔎 finding a player, 💳 buyers, 🏦 the most tokens (2026-12-24) ----------------
   A buyer who never saved a profile had no users/{uid} record (no name, no email on it), so the admin's lookups —
   which read only that record — said "no account" for their email and even their uid; and the email on a PayPal
   receipt can be another than the one they sign in with. So these look everywhere: the sign-in accounts (Firebase
   Auth: every account is there), the profile records, the public profiles (a name, or how it starts, any case), the
   reserved names, and the PayPal email kept with each payment (payerEmail — from 2026-12-24, and filled in for
   older payments by adminFillPayerEmails). */
const FIND_MAX = 20;
const emailOf = (s) => (typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim()) ? s.trim().toLowerCase() : "");
async function authGet(admin, uid) { try { return await admin.auth().getUser(uid); } catch (e) { return null; } }
async function authByEmail(admin, email) { try { return await admin.auth().getUserByEmail(email); } catch (e) { return null; } }
const msOf = (t) => (t ? Date.parse(t) || 0 : 0);
// one player, as the admin's lists show them: who (name, emails), their 🪙 and what they've bought
async function playerSummary(admin, db, uid) {
  const [u, w, pub, a, caps, sales] = await Promise.all([
    db.collection("users").doc(uid).get(), db.collection("tokenWallets").doc(uid).get(), db.collection("publicProfiles").doc(uid).get(), authGet(admin, uid),
    db.collection("processedPaypalCaptures").where("uid", "==", uid).get(), db.collection("processedPaypalSales").where("uid", "==", uid).get()]);
  const ud = u.exists ? u.data() : {}, wd = w.exists ? w.data() : {}, pd = pub.exists ? pub.data() : {};
  const payerEmails = [...new Set([...caps.docs, ...sales.docs].map(d => d.data().payerEmail).filter(x => typeof x === "string" && x))];
  return {
    uid, name: ud.name || pd.name || (a && a.displayName) || "", email: ud.email || "", signInEmail: a && a.email ? a.email.toLowerCase() : "",
    hasProfile: u.exists, balance: wd.balance || 0, lifetimePurchased: wd.lifetimePurchased || 0, purchases: caps.size + sales.size, payerEmails,
    createdAt: a ? msOf(a.metadata && a.metadata.creationTime) : 0, lastSignIn: a ? msOf(a.metadata && a.metadata.lastSignInTime) : 0
  };
}
async function adminFindUsers(admin, db, body) {
  const q = cleanText(body.q, 200);
  if (!q) throw new HttpError(400, "Type a name, an email or a uid.");
  const found = new Map(); // uid → how it matched
  const add = (uid, why) => { if (!isDocId(uid)) return; if (!found.has(uid)) found.set(uid, new Set()); found.get(uid).add(why); };
  const email = emailOf(q), key = q.toLowerCase(), tasks = [];
  if (email) {
    tasks.push((async () => {
      const [u1, u2, a, caps, sales] = await Promise.all([
        db.collection("users").where("email", "==", email).limit(FIND_MAX).get(),
        q !== email ? db.collection("users").where("email", "==", q).limit(FIND_MAX).get() : null, // (one saved before emails were lower-cased)
        authByEmail(admin, email),
        db.collection("processedPaypalCaptures").where("payerEmail", "==", email).limit(FIND_MAX).get(),
        db.collection("processedPaypalSales").where("payerEmail", "==", email).limit(FIND_MAX).get()]);
      [u1, u2].forEach(s => { if (s) s.docs.forEach(d => add(d.id, "email")); });
      if (a) add(a.uid, "sign-in email");
      [caps, sales].forEach(s => s.docs.forEach(d => add(d.data().uid, "PayPal email")));
    })());
  } else {
    if (/^[A-Za-z0-9_-]{6,128}$/.test(q)) tasks.push((async () => {
      const [u, w, a] = await Promise.all([db.collection("users").doc(q).get(), db.collection("tokenWallets").doc(q).get(), authGet(admin, q)]);
      if (u.exists || w.exists || a) add(q, "uid");
    })());
    tasks.push((async () => {
      const [res, exact, pub] = await Promise.all([
        isDocId(key) ? db.collection("usernames").doc(key).get() : null,
        db.collection("users").where("name", "==", q).limit(FIND_MAX).get(),
        db.collection("publicProfiles").where("nameLower", ">=", key).where("nameLower", "<", key + "\uf8ff").limit(FIND_MAX).get()]);
      if (res && res.exists) add(res.data().uid, "name");
      exact.docs.forEach(d => add(d.id, "name"));
      pub.docs.forEach(d => add(d.id, d.data().nameLower === key ? "name" : "name starts so"));
    })());
  }
  await Promise.all(tasks);
  const uids = [...found.keys()].slice(0, FIND_MAX);
  const results = await Promise.all(uids.map(async uid => ({ ...(await playerSummary(admin, db, uid)), why: [...found.get(uid)] })));
  return { ok: true, results };
}
// names and emails for many players at once (profile records, then the sign-in accounts for the rest)
async function whoAre(admin, db, uids) {
  const out = {};
  for (let i = 0; i < uids.length; i += 100) {
    const part = uids.slice(i, i + 100);
    const [snaps, pubs] = await Promise.all([db.getAll(...part.map(u => db.collection("users").doc(u))), db.getAll(...part.map(u => db.collection("publicProfiles").doc(u)))]);
    let auth = [];
    try { auth = (await admin.auth().getUsers(part.map(uid => ({ uid })))).users || []; } catch (e) { auth = []; }
    part.forEach((uid, j) => {
      const ud = snaps[j].exists ? snaps[j].data() : {}, pd = pubs[j].exists ? pubs[j].data() : {}, a = auth.find(x => x.uid === uid);
      out[uid] = { name: ud.name || pd.name || (a && a.displayName) || "", email: ud.email || "", signInEmail: a && a.email ? a.email.toLowerCase() : "", hasProfile: snaps[j].exists };
    });
  }
  return out;
}
// 💳 everyone who's paid for something: token packs (processedPaypalCaptures) and plan months (processedPaypalSales)
async function adminBuyers(admin, db) {
  const [caps, sales] = await Promise.all([db.collection("processedPaypalCaptures").get(), db.collection("processedPaypalSales").get()]);
  const by = new Map();
  const row = (uid) => { if (!by.has(uid)) by.set(uid, { uid, packs: 0, plans: 0, tokens: 0, spent: {}, first: 0, last: 0, payerEmails: new Set(), list: [] }); return by.get(uid); };
  const seen = (r, at) => { r.last = Math.max(r.last, at); r.first = r.first ? Math.min(r.first, at) : at; };
  const totals = { buyers: 0, purchases: 0, tokens: 0, spent: {} };
  caps.docs.forEach(d => {
    const x = d.data(); if (!isDocId(x.uid)) return;
    const r = row(x.uid), at = Number(x.processedAt) || 0, cur = x.currency || "", amt = Number(x.amount) || 0;
    r.packs++; r.tokens += x.tokensGranted || 0; seen(r, at);
    if (cur) { r.spent[cur] = round2((r.spent[cur] || 0) + amt); totals.spent[cur] = round2((totals.spent[cur] || 0) + amt); }
    if (x.payerEmail) r.payerEmails.add(x.payerEmail);
    r.list.push({ kind: "pack", at, pack: x.packId || "", tokens: x.tokensGranted || 0, amount: x.amount || "", currency: cur });
  });
  sales.docs.forEach(d => {
    const x = d.data(); if (!isDocId(x.uid)) return;
    const r = row(x.uid), at = Number(x.processedAt) || 0;
    r.plans++; r.tokens += x.tokensGranted || 0; seen(r, at);
    if (x.payerEmail) r.payerEmails.add(x.payerEmail);
    r.list.push({ kind: "plan", at, plan: x.planKey || "", tokens: x.tokensGranted || 0 });
  });
  const uids = [...by.keys()], who = await whoAre(admin, db, uids);
  const buyers = uids.map(uid => {
    const r = by.get(uid);
    totals.purchases += r.packs + r.plans; totals.tokens += r.tokens;
    return { ...r, ...who[uid], payerEmails: [...r.payerEmails], list: r.list.sort((a, b) => b.at - a.at).slice(0, 20) };
  }).sort((a, b) => b.last - a.last);
  totals.buyers = buyers.length;
  return { ok: true, buyers, totals };
}
/* 🎒 who owns an item or a style (2026-12-30, the user: "in admin allow me to search based on items, e.g. i search items and
   then the people who own the items pop up"): every inventories/{uid} with items[id] (ordering by that field leaves out
   the ones without it — every id is a plain field name, tests/admin-players.test.js checks), newest first — when they got it and how (its `from`), with their name and emails. */
const OWNERS_MAX = 500;
async function adminItemOwners(admin, db, body) {
  const id = typeof body.id === "string" ? body.id : "";
  if (!Object.prototype.hasOwnProperty.call(P.BY_ID, id)) throw new HttpError(400, "Pick an item or style from the list.");
  const snap = await db.collection("inventories").orderBy(`items.${id}`).limit(OWNERS_MAX + 1).get();
  const rows = snap.docs.slice(0, OWNERS_MAX).filter(d => isDocId(d.id)).map(d => {
    const it = ((d.data() || {}).items || {})[id];
    const x = it && typeof it === "object" ? it : {};
    return { uid: d.id, at: Number(x.at) || 0, from: typeof x.from === "string" ? x.from.slice(0, 40) : "" };
  });
  const who = rows.length ? await whoAre(admin, db, rows.map(r => r.uid)) : {};
  const owners = rows.map(r => ({ ...r, ...who[r.uid] })).sort((a, b) => b.at - a.at);
  return { ok: true, id, owners, more: snap.docs.length > OWNERS_MAX };
}
// 🏦 the most 🪙 right now
async function adminTopWallets(admin, db) {
  const snap = await db.collection("tokenWallets").orderBy("balance", "desc").limit(25).get();
  const rows = snap.docs.map(d => ({ uid: d.id, balance: d.data().balance || 0, lifetimePurchased: d.data().lifetimePurchased || 0, lifetimeEarned: d.data().lifetimeEarned || 0, lifetimeGifted: d.data().lifetimeGifted || 0 }));
  const who = await whoAre(admin, db, rows.map(r => r.uid));
  return { ok: true, top: rows.map(r => ({ ...r, ...who[r.uid] })) };
}
/* 📧 the PayPal email of payments made before it was kept (2026-12-24): a pack's from its PayPal order, a plan
   month's from its subscription — at most FILL_MAX asks to PayPal a press (press again for more). One PayPal says
   doesn't exist is marked checked, so it isn't asked about again. */
const FILL_MAX = 15;
async function adminFillPayerEmails(db) {
  const [caps, sales] = await Promise.all([db.collection("processedPaypalCaptures").get(), db.collection("processedPaypalSales").get()]);
  const packs = caps.docs.filter(d => !d.data().payerEmail && !d.data().payerChecked && typeof d.data().orderId === "string" && /^[A-Za-z0-9-]{5,64}$/.test(d.data().orderId));
  const plans = sales.docs.filter(d => !d.data().payerEmail && !d.data().payerChecked && isDocId(d.data().uid));
  let asked = 0, filled = 0, failed = 0;
  const mark = async (refs, email) => { for (const ref of refs) await ref.set({ payerEmail: email, payerChecked: true }, { merge: true }); };
  for (const d of packs) {
    if (asked >= FILL_MAX) break;
    asked++;
    const { status, data } = await paypalJson(`/v2/checkout/orders/${d.data().orderId}`);
    if (status < 300) { const e = emailOf(data && data.payer && data.payer.email_address); await mark([d.ref], e); if (e) filled++; }
    else if (status === 404) await mark([d.ref], "");
    else failed++;
  }
  // a plan's payments: one ask per subscription (the one on their profile for that plan)
  const groups = new Map();
  plans.forEach(d => { const k = d.data().uid + "|" + (d.data().planKey || ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); });
  for (const [k, docs] of groups) {
    if (asked >= FILL_MAX) break;
    const [uid, planKey] = k.split("|");
    const u = await db.collection("users").doc(uid).get();
    const subId = u.exists ? u.data()[planKey === "vip" ? "vipSubscriptionId" : "noAdsSubscriptionId"] : null;
    if (typeof subId !== "string" || !/^[A-Za-z0-9-]{5,64}$/.test(subId)) { await mark(docs.map(d => d.ref), ""); continue; }
    asked++;
    const { status, data } = await paypalJson(`/v1/billing/subscriptions/${subId}`);
    if (status < 300) { const e = emailOf(data && data.subscriber && data.subscriber.email_address); await mark(docs.map(d => d.ref), e); if (e) filled += docs.length; }
    else if (status === 404) await mark(docs.map(d => d.ref), "");
    else failed++;
  }
  const left = Math.max(0, packs.length + plans.length - asked);
  return { ok: true, asked, filled, failed, more: asked >= FILL_MAX && left > 0 };
}

async function adminUserTokens(admin, db, body) {
  const profile = await requireUser(db, body.uid);
  const [walletSnap, adjSnap, invSnap, cardSnap, statsSnap, opensSnap, packsSnap, salesSnap] = await Promise.all([
    db.collection("tokenWallets").doc(body.uid).get(),
    db.collection("tokenAdjustments").where("uid", "==", body.uid).get(),
    db.collection("inventories").doc(body.uid).get(),
    db.collection("playerCards").doc(body.uid).get(),
    db.collection("achievementStats").doc(body.uid).get(),
    db.collection("chestOpens").where("uid", "==", body.uid).get(),
    db.collection("processedPaypalCaptures").where("uid", "==", body.uid).get(),
    db.collection("processedPaypalSales").where("uid", "==", body.uid).get()
  ]);
  const w = walletSnap.exists ? walletSnap.data() : {};
  const adjustments = adjSnap.docs.map(d => d.data()).sort((a, b) => b.at - a.at).slice(0, 15);
  // What they own and have bought (items, styles, chest draws, payments).
  const inv = invSnap.exists ? invSnap.data() : {};
  const card = cardSnap.exists ? cardSnap.data() : {};
  const chestOpens = opensSnap.docs.map(d => d.data()).sort((a, b) => b.at - a.at).slice(0, 30)
    .map(o => ({ at: o.at, count: o.count || 1, free: !!o.free, price: o.price || 0, refund: o.refund || 0, event: o.event || null, currency: o.currency || "tokens", kind: o.kind || null, stardustGot: o.stardustGot || 0, tokens: o.tokens || 0,
      results: o.results || (o.item ? [{ id: o.item, duplicate: !!o.duplicate, refund: o.refund || 0 }] : []) }));
  const purchases = [
    ...packsSnap.docs.map(d => ({ kind: "pack", at: d.data().processedAt || 0, pack: d.data().packId || "", tokens: d.data().tokensGranted || 0, amount: d.data().amount || "", currency: d.data().currency || "" })),
    ...salesSnap.docs.map(d => ({ kind: "plan", at: d.data().processedAt || 0, plan: d.data().planKey || "", tokens: d.data().tokensGranted || 0 }))
  ].sort((a, b) => b.at - a.at).slice(0, 40);
  const spending = await spendingOf(db, body.uid, w, adjSnap.docs.map(d => d.data()), opensSnap.docs.map(d => d.data()));
  const who = await playerSummary(admin, db, body.uid); // (🔎 their emails: the profile's, the sign-in one, PayPal's)
  return {
    spending,
    ok: true,
    uid: body.uid,
    name: profile.name || "",
    email: who.email || profile.email || "", signInEmail: who.signInEmail, payerEmails: who.payerEmails, hasProfile: who.hasProfile,
    createdAt: who.createdAt, lastSignIn: who.lastSignIn,
    balance: w.balance || 0,
    lifetimeEarned: w.lifetimeEarned || 0,
    lifetimePurchased: w.lifetimePurchased || 0,
    lifetimeGifted: w.lifetimeGifted || 0,
    adjustments,
    items: Object.keys(inv.items || {}),
    freeDraws: Math.max(0, inv.freeDraws || 0),
    gwTickets: gwTicketsOf(inv), // 🎟️ { have, used: { week: n } }
    pity: inv.pity || { epic: 0, legendary: 0 },
    style: card.style || {},
    badges: card.badges || [],
    likeCount: card.likeCount || 0,
    claimed: (statsSnap.exists && statsSnap.data().claimed) || {},
    chestOpens,
    purchases
  };
}

// Where a player's tokens went: everything in (earned, bought, gifts,
// duplicate refunds, admin) against everything out (chests, Secret Giveaway
// tokens, admin removals). A giveaway's tokens are read from their entry
// while the giveaway still exists (that's exact, even from before the
// tokenSpends log), otherwise from the log. Whatever is left over after
// that is "untraced": tokens on giveaways deleted before the log existed.
async function spendingOf(db, uid, w, adjustments, opens) {
  const [gSnap, logSnap] = await Promise.all([
    db.collection("secretGiveaways").get(),
    db.collection("tokenSpends").where("uid", "==", uid).get()
  ]);
  const log = logSnap.docs.map(d => d.data()).sort((a, b) => b.at - a.at);
  const logNet = {};
  for (const s of log) {
    const n = logNet[s.giveawayId] || (logNet[s.giveawayId] = { net: 0, title: s.title || "", at: 0 });
    n.net += s.amount || 0;
    n.at = Math.max(n.at, s.at || 0);
  }
  const entries = await Promise.all(gSnap.docs.map(g => g.ref.collection("entries").doc(uid).get()));
  const giveaways = [];
  gSnap.docs.forEach((g, i) => {
    const gd = g.data();
    const e = entries[i];
    const tokens = e.exists ? (e.data().tokens || 0) : 0;
    if (tokens > 0) {
      giveaways.push({ giveawayId: g.id, title: gd.title || "", tokens, used: poolDrawn(gd, e.data().platform), expiresAt: gd.expiresAt || 0 });
    }
  });
  const live = new Set(gSnap.docs.map(g => g.id));
  for (const [id, n] of Object.entries(logNet)) {
    // Deleted since: anything not refunded before deletion was used in its draw.
    if (!live.has(id) && n.net > 0) giveaways.push({ giveawayId: id, title: n.title, tokens: n.net, used: true, deleted: true, expiresAt: n.at });
  }
  giveaways.sort((a, b) => b.expiresAt - a.expiresAt);

  const sum = (xs, f) => xs.reduce((s, x) => s + (f(x) || 0), 0);
  // (✨ Stardust draws and buys don't touch tokens; 🪙 → ✨ conversions do)
  const tokenOpens = opens.filter(o => (o.currency || "tokens") === "tokens");
  const chestPaid = sum(tokenOpens, o => o.price);
  const chestBack = sum(tokenOpens, o => o.refund);
  const chestDraws = sum(opens.filter(o => !["convert", "xmasPass", "xmas"].includes(o.kind)), o => o.count || 1);
  // Manual changes only (prize payments and grants already count as gifts).
  const manual = adjustments.filter(a => ["add", "remove", "set"].includes(a.mode) && !a.giveawayId);
  const adminIn = sum(manual, a => Math.max(0, (a.after || 0) - (a.before || 0)));
  const adminOut = sum(manual, a => Math.max(0, (a.before || 0) - (a.after || 0)));
  const onGiveaways = sum(giveaways.filter(g => !g.used), g => g.tokens);
  const usedInDraws = sum(giveaways.filter(g => g.used), g => g.tokens);
  const totalIn = (w.lifetimeEarned || 0) + (w.lifetimePurchased || 0) + (w.lifetimeGifted || 0) + chestBack + adminIn;
  const totalOut = chestPaid + onGiveaways + usedInDraws + adminOut;
  return {
    chestDraws, chestPaid, chestBack, adminIn, adminOut, onGiveaways, usedInDraws, totalIn, totalOut,
    untraced: totalIn - totalOut - (w.balance || 0),
    giveaways: giveaways.slice(0, 40),
    log: log.slice(0, 40).map(s => ({ at: s.at, kind: s.kind, amount: s.amount, title: s.title || "", balanceAfter: s.balanceAfter }))
  };
}

async function adminAdjust(db, adminUid, body, now) {
  const { uid: target, mode } = body;
  // A real number only — Number(null) is 0, and "set to 0" would wipe a balance.
  const amount = body.amount;
  const reason = cleanText(body.reason, 200);
  if (!["add", "remove", "set"].includes(mode)) throw new HttpError(400, "Choose add, remove or set.");
  const min = mode === "set" ? 0 : 1;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < min || amount > MAX_ADJUST_TOKENS) {
    throw new HttpError(400, `Enter a whole number${mode === "set" ? " (0 or more)" : " (1 or more)"}.`);
  }
  await requireUser(db, target);

  const walletRef = db.collection("tokenWallets").doc(target);
  const logRef = db.collection("tokenAdjustments").doc(newId(now));
  const result = await db.runTransaction(async (tx) => {
    const [walletSnap] = await tx.getAll(walletRef);
    const before = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    // Never below 0: removing more than they have empties the wallet.
    const after = mode === "add" ? before + amount : mode === "remove" ? Math.max(0, before - amount) : amount;
    tx.set(walletRef, { balance: after, updatedAt: now }, { merge: true });
    tx.set(logRef, { uid: target, mode, amount, before, after, reason, by: adminUid, at: now });
    return { before, after };
  });

  const change = result.after - result.before;
  if (body.notify === true && change !== 0) {
    try {
      await db.collection("users").doc(target).collection("personalNotifications").add({
        type: "tokenAdjust",
        title: change > 0 ? `🪙 +${change} tokens added` : "🪙 Your token balance was adjusted",
        body: (change > 0
          ? `An admin added ${change} tokens to your wallet.`
          : `An admin removed ${-change} tokens from your wallet.`) +
          (reason ? ` Reason: ${reason}` : "") + ` You now have ${result.after}.`,
        createdAt: now,
        read: false
      });
    } catch (e) {
      console.warn(`Couldn't notify ${target} about an adjustment:`, e.message);
    }
  }
  return { ok: true, ...result, change };
}

// "50 tokens + 2 chest draws + 👑 Royal Crown"
// The most ✨ / 💗 one gift, prize or grant holds.
const MAX_GIFT_STARDUST = 100000, MAX_GIFT_HEARTS = 100000, MAX_GIFT_TICKETS = 100;
const wholeOf = (v) => (v == null || v === "" ? 0 : Number(v));
function checkSdHearts(stardust, hearts) {
  if (!Number.isInteger(stardust) || stardust < 0 || stardust > MAX_GIFT_STARDUST) throw new HttpError(400, `Stardust: a whole number from 0 to ${MAX_GIFT_STARDUST.toLocaleString("en-US")}.`);
  if (!Number.isInteger(hearts) || hearts < 0 || hearts > MAX_GIFT_HEARTS) throw new HttpError(400, `Hearts: a whole number from 0 to ${MAX_GIFT_HEARTS.toLocaleString("en-US")}.`);
}
function giftWhat(amount, draws, itemIds, stardust, hearts) {
  return [amount ? `${amount} token${amount === 1 ? "" : "s"}` : "", stardust ? `${stardust.toLocaleString("en-US")} ✨ Stardust` : "", hearts ? `${hearts} 💗 heart${hearts === 1 ? "" : "s"}` : "",
    draws ? `${draws} free chest draw${draws === 1 ? "" : "s"}` : "",
    ...(itemIds || []).map(id => P.BY_ID[id] ? `${P.BY_ID[id].icon} ${P.BY_ID[id].name}` : "")].filter(Boolean).join(" + ");
}

async function adminSendGift(db, adminUid, body, now) {
  const amount = body.amount == null || body.amount === "" ? 0 : Number(body.amount);
  const draws = body.draws == null || body.draws === "" ? 0 : Number(body.draws);
  const itemIds = Array.isArray(body.itemIds) ? [...new Set(body.itemIds)] : [];
  const stardust = wholeOf(body.stardust), hearts = wholeOf(body.hearts);
  const hours = Number(body.expiresInHours);
  if (!Number.isInteger(amount) || amount < 0 || amount > MAX_GIFT_TOKENS) throw new HttpError(400, "Tokens: a whole number, 0 or more.");
  checkSdHearts(stardust, hearts);
  if (!Number.isInteger(draws) || draws < 0 || draws > 100) throw new HttpError(400, "Chest draws: a whole number from 0 to 100.");
  if (itemIds.length > 4 || !itemIds.every(id => P.BY_ID[id])) throw new HttpError(400, "Pick up to 4 items or styles from the list.");
  if (!amount && !draws && !itemIds.length && !stardust && !hearts) throw new HttpError(400, "Put something in the gift: tokens, ✨ Stardust, 💗 hearts, chest draws or an item.");
  if (!(hours > 0) || hours > 24 * 366) throw new HttpError(400, "Set how long it lasts (up to a year).");
  const target = body.target === "all" ? "all" : body.target;
  let targetName = "";
  if (target !== "all") targetName = (await requireUser(db, target)).name || "";

  const giftId = newId(now);
  const expiresAt = now + Math.round(hours * 3600 * 1000);
  const what = giftWhat(amount, draws, itemIds, stardust, hearts);
  const title = cleanText(body.title, 100) || `🎁 A gift: ${what}!`;
  const message = cleanText(body.message, 500) ||
    `Here's ${what} — tap Claim to get it before this expires.`;
  const notifId = `gift-${giftId}`;
  const notifRef = target === "all"
    ? db.collection("notifications").doc(notifId)
    : db.collection("users").doc(target).collection("personalNotifications").doc(notifId);

  await db.collection("tokenGifts").doc(giftId).set({
    target, targetName, amount, draws, itemIds, stardust, hearts, title, message, createdAt: now, expiresAt,
    createdBy: adminUid, claimCount: 0, claimedTokens: 0, notificationPath: notifRef.path
  });
  await notifRef.set({
    type: "tokenGift", giftId, amount, draws, itemIds, stardust, hearts, expiresAt, title, body: message, createdAt: now,
    ...(target === "all" ? {} : { read: false })
  });
  return { ok: true, giftId, expiresAt };
}

/* A secret giveaway whose prize includes tokens: once a winner is recorded,
   admin calls this and their tokens go straight into their wallet. The
   amount comes from the giveaway's own prize (its private config), never
   from the request. Paying is logged under a fixed id per giveaway and
   winner, so a double tap or a resend never pays twice. */
async function adminPaySecretPrize(db, adminUid, body, now) {
  const { giveawayId, winnerUid } = body;
  if (!isDocId(giveawayId) || !isDocId(winnerUid)) throw new HttpError(400, "Missing giveaway or winner.");
  const giveawayRef = db.collection("secretGiveaways").doc(giveawayId);
  const [gSnap, cfgSnap] = await Promise.all([giveawayRef.get(), giveawayRef.collection("private").doc("config").get()]);
  if (!gSnap.exists) throw new HttpError(404, "No such giveaway.");
  const g = gSnap.data();
  const record = (g.winners || []).find(w => w.uid === winnerUid);
  if (!record) throw new HttpError(400, "Record them as a winner first.");
  // A ranked giveaway (1st, 2nd, 3rd… prizes): what their place wins.
  const cfg = cfgSnap.exists ? cfgSnap.data() : {};
  const tiers = Array.isArray(cfg.tiers) && cfg.tiers.length ? cfg.tiers : null;
  const prize = tiers ? ((tiers[(record.place || 0) - 1] || {}).prize || null) : (cfg.prize || null);
  const items = prize && Array.isArray(prize.items) ? prize.items : [];
  const amount = items.filter(i => i && i.kind === "tokens" && Number.isInteger(i.amount) && i.amount > 0).reduce((s, i) => s + i.amount, 0);
  // Chest draws and items/styles are delivered the same way.
  const draws = Math.min(100, items.filter(i => i && i.kind === "draws" && Number.isInteger(i.amount) && i.amount > 0).reduce((s, i) => s + i.amount, 0));
  const itemIds = items.filter(i => i && i.kind === "item" && P.BY_ID[i.itemId]).map(i => i.itemId);
  const sumOf = (kind, max) => Math.min(max, items.filter(i => i && i.kind === kind && Number.isInteger(i.amount) && i.amount > 0).reduce((s, i) => s + i.amount, 0));
  const stardust = sumOf("stardust", MAX_GIFT_STARDUST), hearts = sumOf("hearts", MAX_GIFT_HEARTS);
  const tickets = sumOf("tickets", MAX_GIFT_TICKETS); // 🎟️ weekly giveaway tickets, kept till they use them
  if (!(amount > 0) && !draws && !itemIds.length && !stardust && !hearts && !tickets) throw new HttpError(400, "This giveaway's prize has nothing that's sent automatically (tokens, ✨ Stardust, 💗 hearts, 🎟️ tickets, chest draws or items).");
  if (amount > MAX_GIFT_TOKENS) throw new HttpError(400, "That prize is more tokens than one payment allows.");

  const walletRef = db.collection("tokenWallets").doc(winnerUid);
  const invRef = db.collection("inventories").doc(winnerUid);
  const logRef = db.collection("tokenAdjustments").doc(`secretPrize_${giveawayId}_${winnerUid}`);
  return db.runTransaction(async (tx) => {
    const [logSnap, walletSnap, invSnap] = await tx.getAll(logRef, walletRef, invRef);
    const before = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    if (logSnap.exists) return { ok: true, paid: 0, alreadyPaid: true, amount, balance: before };
    const got = draws || itemIds.length || stardust || hearts || tickets ? grantToInventory(tx, db, winnerUid, invSnap, { draws, itemIds, stardust, hearts, tickets }, now) : { added: [], dups: [], dupTokens: 0 };
    const total = amount + got.dupTokens;
    if (total) tx.set(walletRef, { balance: before + total, lifetimeGifted: FieldValue.increment(total), updatedAt: now }, { merge: true });
    tx.set(logRef, {
      uid: winnerUid, mode: "add", amount: total, before, after: before + total, draws, ...(tickets ? { tickets } : {}), items: got.added, duplicates: got.dups,
      reason: cleanText(`Secret giveaway prize: ${g.title || giveawayId}`, 200), by: adminUid, at: now, giveawayId
    });
    return { ok: true, paid: amount, amount, draws, stardust, hearts, tickets, items: got.added, duplicates: got.dups, dupTokens: got.dupTokens, dupStardust: got.dupStardust, balance: before + total };
  });
}

// Free chest draws and items/styles into someone's inventory, inside a
// transaction after its reads (pass the inventory snapshot). Something they
// already own is paid out as its duplicate tokens instead, like the chest.
// Something they already have pays back like a chest duplicate: in ✨
// Stardust (P.refundFor), never 🪙 — tokens are for giveaways. (dupTokens
// stays 0, for the callers that add it to a token total.)
// stardust / hearts: ✨ / 💗 into the inventory too (gifts, prizes, polls, admin).
function grantToInventory(tx, db, uid, invSnap, { draws = 0, itemIds = [], stardust = 0, hearts = 0, tickets = 0 }, now) {
  const inv = invSnap.exists ? invSnap.data() : {};
  const items = { ...(inv.items || {}) };
  const added = [], dups = [];
  let dupStardust = 0;
  for (const id of itemIds) {
    if (!P.BY_ID[id]) continue;
    if (id in items) { dupStardust += P.refundFor(id, P.perksOf(Object.keys(items))); dups.push(id); }
    else { items[id] = { at: now, from: "admin" }; added.push(id); }
  }
  const ids = Object.keys(items);
  const update = { items, perks: P.perksOf(ids), count: ids.length, updatedAt: now };
  if (draws > 0) update.freeDraws = Math.max(0, inv.freeDraws || 0) + draws;
  const addSd = dupStardust + Math.max(0, Math.floor(Number(stardust) || 0)), addH = Math.max(0, Math.floor(Number(hearts) || 0));
  if (addSd > 0) update.stardust = Math.max(0, inv.stardust || 0) + addSd;
  if (addH > 0) update.hearts = Math.max(0, inv.hearts || 0) + addH;
  if (tickets > 0) update.gwTickets = gwTicketsPlus(inv, tickets); // 🎟️ weekly giveaway tickets, kept till used
  tx.set(db.collection("inventories").doc(uid), update, { merge: true });
  tx.set(db.collection("playerCards").doc(uid), { itemCount: ids.length, updatedAt: now }, { merge: true });
  return { added, dups, dupTokens: 0, dupStardust };
}

// Admin: give someone free chest draws and/or items (logged like any change).
async function adminGrantItems(db, adminUid, body, now) {
  const draws = body.draws == null ? 0 : body.draws;
  const itemIds = Array.isArray(body.itemIds) ? [...new Set(body.itemIds)] : [];
  if (!Number.isInteger(draws) || draws < 0 || draws > 100) throw new HttpError(400, "Free draws: a whole number from 0 to 100.");
  if (itemIds.length > 8 || !itemIds.every(id => P.BY_ID[id])) throw new HttpError(400, "Pick up to 8 items or styles from the list.");
  const stardust = wholeOf(body.stardust), hearts = wholeOf(body.hearts);
  checkSdHearts(stardust, hearts);
  const tickets = body.tickets == null ? 0 : body.tickets;
  if (!Number.isInteger(tickets) || tickets < 0 || tickets > MAX_GIFT_TICKETS) throw new HttpError(400, "🎟️ Tickets: a whole number from 0 to 100.");
  if (!draws && !itemIds.length && !stardust && !hearts && !tickets) throw new HttpError(400, "Pick some ✨ Stardust, 💗 hearts, 🎟️ tickets, free draws or an item to give.");
  const profile = await requireUser(db, body.uid);
  const reason = cleanText(body.reason, 200);
  const walletRef = db.collection("tokenWallets").doc(body.uid);
  const invRef = db.collection("inventories").doc(body.uid);
  const logRef = db.collection("tokenAdjustments").doc(newId(now));
  const r = await db.runTransaction(async (tx) => {
    const [walletSnap, invSnap] = await tx.getAll(walletRef, invRef);
    const before = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    const got = grantToInventory(tx, db, body.uid, invSnap, { draws, itemIds, stardust, hearts, tickets }, now);
    if (got.dupTokens) tx.set(walletRef, { balance: before + got.dupTokens, lifetimeGifted: FieldValue.increment(got.dupTokens), updatedAt: now }, { merge: true });
    tx.set(logRef, { uid: body.uid, mode: "grant", amount: got.dupTokens, before, after: before + got.dupTokens, draws, items: got.added, duplicates: got.dups, dupStardust: got.dupStardust, stardust, hearts, tickets, reason, by: adminUid, at: now });
    return { ...got, balance: before + got.dupTokens };
  });
  const names = r.added.map(id => `${P.BY_ID[id].icon} ${P.BY_ID[id].name}`);
  const what = [stardust ? `✨ ${stardust.toLocaleString("en-US")} Stardust` : "", hearts ? `💗 ${hearts} heart${hearts === 1 ? "" : "s"}` : "", tickets ? `🎟️ ${tickets} weekly giveaway ticket${tickets === 1 ? "" : "s"}` : "", draws ? `🧰 ${draws} free chest draw${draws === 1 ? "" : "s"}` : "", ...names, r.dupStardust ? `✨ ${r.dupStardust} Stardust (for what you already had)` : ""].filter(Boolean).join(", ");
  if (body.notify === true && what) {
    try {
      await db.collection("users").doc(body.uid).collection("personalNotifications").add({
        type: "itemsGranted", title: "🎁 You got a gift!", body: `An admin sent you: ${what}.${reason ? " " + reason : ""} Open Profile → 🎒 Items to see them${draws ? ", and the Store's chest for your free draws" : ""}${tickets ? `${draws ? "," : ""} and Promo → 🎡 Weekly Giveaway → 🎟️ Add extra tickets for your ticket${tickets === 1 ? "" : "s"}` : ""}.`,
        createdAt: now, read: false
      });
    } catch (e) { console.warn(`Couldn't notify ${body.uid} about a grant:`, e.message); }
  }
  return { ok: true, name: profile.name || "", draws, stardust, hearts, tickets, ...r };
}

async function adminListGifts(db, now) {
  const since = now - 180 * 24 * 3600 * 1000;
  const snap = await db.collection("tokenGifts").where("createdAt", ">", since).get();
  const gifts = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  return { ok: true, gifts };
}

async function adminEndGift(db, body, now) {
  if (!isDocId(body.giftId)) throw new HttpError(400, "Missing gift.");
  const giftRef = db.collection("tokenGifts").doc(body.giftId);
  const snap = await giftRef.get();
  if (!snap.exists) throw new HttpError(404, "No such gift.");
  if ((snap.data().expiresAt || 0) <= now) return { ok: true, alreadyEnded: true };
  await giftRef.update({ expiresAt: now, endedEarly: true });
  // So the inbox shows it as expired instead of offering a Claim that fails.
  const path = snap.data().notificationPath;
  if (path) {
    try {
      const parts = path.split("/");
      let ref = db.collection(parts[0]).doc(parts[1]);
      for (let i = 2; i < parts.length; i += 2) ref = ref.collection(parts[i]).doc(parts[i + 1]);
      await ref.update({ expiresAt: now });
    } catch (e) {
      console.warn(`Couldn't expire the notification for gift ${body.giftId}:`, e.message);
    }
  }
  return { ok: true };
}

async function adminListAlerts(db) {
  const snap = await db.collection("adminAlerts").where("resolved", "==", false).get();
  const alerts = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
  return { ok: true, alerts };
}

async function adminResolveAlert(db, adminUid, body, now) {
  if (!isDocId(body.alertId)) throw new HttpError(400, "Missing alert.");
  const ref = db.collection("adminAlerts").doc(body.alertId);
  if (!(await ref.get()).exists) throw new HttpError(404, "No such alert.");
  await ref.update({ resolved: true, resolvedAt: now, resolvedBy: adminUid });
  return { ok: true };
}

// Stake changes that don't already save the new highest stake themselves
// (stake, setStake and unstake do, in their own transaction).
const STAKE_ACTIONS = new Set(["reconcile", "refundGiveaway"]);

// For giveaways staked on before the highest stake was tracked: works it out
// once. Anyone signed in may ask, but it only recomputes when the figures are
// missing, so repeated calls cost a single read.
async function maxStake(db, body) {
  if (!isDocId(body.giveawayId)) throw new HttpError(400, "Missing giveaway.");
  const gRef = db.collection("secretGiveaways").doc(body.giveawayId);
  const g = await gRef.get();
  if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
  const gd = g.data();
  if (["maxScoreIos", "maxScoreAndroid", "nextScoreIos", "nextScoreAndroid"].every(k => typeof gd[k] === "number")) {
    const { maxStakeIos, maxStakeAndroid, maxScoreIos, maxScoreAndroid, nextScoreIos, nextScoreAndroid } = gd;
    return { ok: true, maxStakeIos, maxStakeAndroid, maxScoreIos, maxScoreAndroid, nextScoreIos, nextScoreAndroid };
  }
  const max = await refreshMaxStakes(db, gRef);
  if (!max) throw new HttpError(503, "Couldn't work out the highest stake — try again.");
  return { ok: true, ...max };
}

/* ---------------- Secret Giveaway odds with items ----------------
   In a draw each entry has P.secretWeight(tokens, its owner's perks) balls:
   1 + tokens, plus what items add (Four-Leaf Clover's extra chances, Lucky
   Beads making each token count more…). Everyone can see the 1 + tokens
   part (entryCount and the token totals); this adds up the item part per
   draw — ios / android, or "all" for an everyone giveaway — and keeps only
   those sums on the giveaway doc (itemExtra), never whose items they are.
   The cards add them in, so the balls and the % match the real draw.
   Worked out again once entries or stakes have changed (itemExtraKey), at
   most every few seconds, and every 10 minutes anyway (items change). Also
   returns your own item part (mine), so the page can swap in its live figure.
   🎯 And everyone else's balls in your draw (others: numbers only, biggest
   first — no names, no uids), so the page works out your real chance of one
   of its places (ProgressCore.secretWinChance), the same as the draw: each
   entry's balls (1 + tokens × items × Doubler + item chances) are kept by uid
   in private/odds (server-only; the rules let no one read it). */
const oddsKey = (gd) => `${gd.entryCount || 0}|${gd.iosTokensStaked || 0}|${gd.androidTokensStaked || 0}|${gd.frostCount || 0}`;
const round2 = (n) => Math.round(n * 100) / 100;
async function secretOdds(db, uid, body, now) {
  if (!isDocId(body.giveawayId)) throw new HttpError(400, "Missing giveaway.");
  const gRef = db.collection("secretGiveaways").doc(body.giveawayId);
  const g = await gRef.get();
  if (!g.exists) throw new HttpError(404, "This giveaway no longer exists.");
  const gd = g.data();
  const key = oddsKey(gd);
  const none = { ios: 0, android: 0, all: 0 };
  const oddsRef = gRef.collection("private").doc("odds");
  // your draw: your entry's device, or the one you'd enter on (body.platform)
  const groupFor = (platform) => isEveryone(gd) ? "all" : platform === "android" ? "android" : "ios";
  const othersIn = (balls, group) => Object.entries((balls || {})[group] || {}).filter(([u]) => u !== uid).map(([, b]) => b).sort((a, b) => b - a);
  if (gd.tokensAllowed === false) {
    // one equal chance each: everyone else is 1 ball
    const entries = await gRef.collection("entries").get();
    const mineE = entries.docs.find(d => d.id === uid);
    const group = groupFor(mineE ? mineE.data().platform : body.platform);
    const others = entries.docs.filter(d => d.id !== uid && groupFor(d.data().platform) === group).map(() => 1);
    return { ok: true, itemExtra: none, key, mine: 0, others, group };
  }
  // ✖️2 a ×2 Doubler's extra tokens count here too (they're on top of 1 + tokens)
  const extraOf = (e, perks, frost) => {
    const t = Math.max(0, Math.floor(Number(e.tokens) || 0));
    return P.secretWeight(t, perks, frost) - 1 - t;
  };
  const at = gd.itemExtraAt || 0;
  const stale = !gd.itemExtra || (gd.itemExtraKey !== key && now - at > 4000) || now - at > 600000;
  if (!stale) {
    const [e, inv, odds] = await Promise.all([gRef.collection("entries").doc(uid).get(), db.collection("inventories").doc(uid).get(), oddsRef.get()]);
    if (odds.exists && odds.data().key === gd.itemExtraKey) {
      const mine = e.exists ? round2(extraOf(e.data(), inv.exists ? inv.data().perks || {} : {}, frostOn(inv.exists ? inv.data() : {}, body.giveawayId))) : 0;
      const group = groupFor(e.exists ? e.data().platform : body.platform);
      return { ok: true, itemExtra: gd.itemExtra, key: gd.itemExtraKey, mine, others: othersIn(odds.data().balls, group), group };
    }
    // (no balls kept for this yet: worked out below)
  }
  const entries = await gRef.collection("entries").get();
  const invs = await Promise.all(entries.docs.map(d => db.collection("inventories").doc(d.id).get()));
  const sum = { ...none };
  const rows = [];
  let mine = 0, myPlatform = body.platform;
  const balls = { ios: {}, android: {}, all: {} };
  entries.docs.forEach((d, i) => {
    const e = d.data();
    const invData = invs[i].exists ? invs[i].data() : {};
    const perks = invData.perks || {};
    const frost = frostOn(invData, body.giveawayId);
    const extra = extraOf(e, perks, frost);
    const group = isEveryone(gd) ? "all" : e.platform === "android" ? "android" : "ios";
    sum[group] += extra;
    rows.push({ platform: e.platform, bid: bidOf(e.tokens, perks, frost) });
    balls[group][d.id] = round2(P.secretWeight(Math.max(0, Math.floor(Number(e.tokens) || 0)), perks, frost));
    if (d.id === uid) { mine = extra; myPlatform = e.platform; }
  });
  const itemExtra = { ios: round2(sum.ios), android: round2(sum.android), all: round2(sum.all) };
  // Items change without any stake changing, so the top bid (which counts
  // them) is brought up to date here too.
  const scores = scoreFigures(rows);
  await Promise.all([gRef.update({ itemExtra, itemExtraKey: key, itemExtraAt: now, ...scores }), oddsRef.set({ key, at: now, balls })]);
  const group = groupFor(myPlatform);
  return { ok: true, itemExtra, key, mine: round2(mine), ...scores, others: othersIn(balls, group), group };
}

/* ---------------- Today's puzzle (Games) ----------------
   Finishing the day's puzzle pays 1 token, once per account per day, whatever
   the score. The play is replayed against the very puzzle the page built
   (games-core.js, from the same game data files), so only a possible,
   finished play of that day's puzzle counts. The claim doc has a fixed id
   like a quest's, so a second device or a double tap can't pay twice. */
const DAILY_PUZZLE_REWARD = 1;
// A puzzle started just before the reset can still be handed in a little after.
const DAILY_PUZZLE_GRACE_MS = 30 * 60 * 1000;
const { loadUnits: loadGameUnits } = require("./_units"); // the same units the page builds

async function dailyPuzzle(db, uid, body, now, dayKey) {
  const { day, play } = body;
  const lateForYesterday = day === dayKeyFor(now - DAY_MS) && now - dayStartMs(now) < DAILY_PUZZLE_GRACE_MS;
  if (day !== dayKey && !lateForYesterday) return { ok: true, paid: 0, expired: true };
  const result = GamesCore.dailyResult(loadGameUnits(), day, play);
  if (!result) throw new HttpError(400, "Couldn't check that puzzle — reload Games and try again.");
  if (!result.finished) throw new HttpError(400, "Finish the puzzle first.");
  await assertNotBanned(db, uid);
  const reward = DAILY_PUZZLE_REWARD + Math.max(0, Math.floor((await perksFor(db, uid)).puzzleBonus || 0)); // Candle

  const walletRef = db.collection("tokenWallets").doc(uid);
  const claimRef = walletRef.collection("claims").doc(`${day}_dailyPuzzle`);
  return db.runTransaction(async (tx) => {
    const [walletSnap, claimSnap] = await tx.getAll(walletRef, claimRef);
    const balance = walletSnap.exists ? (walletSnap.data().balance || 0) : 0;
    if (claimSnap.exists) return { ok: true, paid: 0, already: true, balance };
    tx.set(claimRef, {
      questId: "dailyPuzzle",
      dayKey: day,
      game: result.game,
      score: result.score,
      status: "claimed",
      reward,
      completedAt: now,
      claimedAt: now
    });
    tx.set(walletRef, {
      balance: balance + reward,
      lifetimeEarned: FieldValue.increment(reward),
      updatedAt: now
    }, { merge: true });
    return { ok: true, paid: reward, balance: balance + reward };
  });
}

module.exports = async (req, res) => {
  // The site is served from GitHub Pages and this API from Vercel, so the
  // browser sends a CORS preflight first; without these headers it's blocked
  // before reaching any of the code below.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Method not allowed" }); return; }

  const body = req.body || {};
  const now = Date.now();
  const dayKey = dayKeyFor(now);
  const resetAt = dayStartMs(now) + DAY_MS;

  try {
    if (body.action === "today") {
      const quests = questsForDay(dayKey);
      res.status(200).json({ ok: true, dayKey, resetAt, quests, rewards: questRewardsFor(quests), extras: questExtrasFor(quests), week: weekDayKeys(dayKey) });
      return;
    }

    const admin = getFirebaseAdmin();
    const uid = await verifyCaller(admin, req);
    const db = admin.firestore();

    let result;
    switch (body.action) {
      case "complete": result = await completeQuest(db, uid, body, now, dayKey, resetAt); break;
      case "claim": result = await claimRewards(db, uid, body, now); break;
      case "stake": result = await stake(db, uid, body, now); break;
      case "unstake": result = await unstake(db, uid, body, now); break;
      case "useFrost": result = await useFrost(db, uid, body, now); break;
      case "removeFrost": result = await removeFrost(db, uid, body, now); break;
      case "setStake": result = await setStake(db, uid, body, now); break;
      case "reconcile": result = await reconcile(db, uid, body); break;
      case "refundGiveaway": result = await refundGiveaway(db, uid, body, now); break;
      case "claimGift": result = await claimGift(admin, db, uid, body, now); break;
      case "adminUserTokens": assertAdmin(uid); result = await adminUserTokens(admin, db, body); break;
      case "adminFindUsers": assertAdmin(uid); result = await adminFindUsers(admin, db, body); break;
      case "adminBuyers": assertAdmin(uid); result = await adminBuyers(admin, db); break;
      case "adminItemOwners": assertAdmin(uid); result = await adminItemOwners(admin, db, body); break;
      case "adminTopWallets": assertAdmin(uid); result = await adminTopWallets(admin, db); break;
      case "adminFillPayerEmails": assertAdmin(uid); result = await adminFillPayerEmails(db); break;
      case "adminAdjust": assertAdmin(uid); result = await adminAdjust(db, uid, body, now); break;
      case "adminSendGift": assertAdmin(uid); result = await adminSendGift(db, uid, body, now); break;
      case "adminPaySecretPrize": assertAdmin(uid); result = await adminPaySecretPrize(db, uid, body, now); break;
      case "adminGrantItems": assertAdmin(uid); result = await adminGrantItems(db, uid, body, now); break;
      case "adminListGifts": assertAdmin(uid); result = await adminListGifts(db, now); break;
      case "adminEndGift": assertAdmin(uid); result = await adminEndGift(db, body, now); break;
      case "adminListAlerts": assertAdmin(uid); result = await adminListAlerts(db); break;
      case "adminResolveAlert": assertAdmin(uid); result = await adminResolveAlert(db, uid, body, now); break;
      case "maxStake": result = await maxStake(db, body); break;
      case "secretOdds": result = await secretOdds(db, uid, body, now); break;
      case "dailyPuzzle": result = await dailyPuzzle(db, uid, body, now, dayKey); break;
      default: throw new HttpError(400, "Unknown action.");
    }
    // Device switches and pre-delete refunds change the highest stake too.
    if (STAKE_ACTIONS.has(body.action)) {
      const max = await refreshMaxStakes(db, db.collection("secretGiveaways").doc(body.giveawayId));
      if (max) result = { ...result, ...max };
    }
    res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("tokens failed:", e);
    res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong — try again." : e.message });
  }
};

// For api/polls.js: a poll's gift goes into the inventory the same way.
module.exports.grantToInventory = grantToInventory;
