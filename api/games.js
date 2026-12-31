/**
 * api/games.js
 * Games' endless runs for signed-in players, and the weekly leaderboard.
 *
 * The leaderboard pays tokens, so ranked runs are played HERE: the browser
 * is sent each question without its answer, sends back one move at a time,
 * and this decides what's right — a score can't simply be posted. The rules
 * are games-core.js, the same file the page uses for guests' (unranked)
 * runs, so both behave identically. Blur's picture is sent as a cropped,
 * blurred image made here, since the real picture's file name is the answer.
 *
 * POST JSON { action, ... } — as plain text (Content-Type text/plain) with
 * the sign-in token as body.idToken, so the browser sends it straight away
 * instead of first asking permission (a CORS preflight: a whole extra trip,
 * which for a player far from the server is the slowest part of a move).
 * An "Authorization: Bearer" header works too.
 *   ping                          -> nothing; wakes the server up (and checks the
 *                                    token) while the page loads, so the first
 *                                    real move doesn't wait for it
 *   runStart    { game, daily }   -> a new run (sign-in needed): its first question.
 *                                    daily: 🎲 Today's Puzzle — one run a day of the
 *                                    day's game (G.dailyGameFor), the same for
 *                                    everyone (its seed comes from a secret here,
 *                                    so it can't be worked out in the browser);
 *                                    asked again: the run if it's still going,
 *                                    or { done, score, points } once it's over
 *   runAnswer   { runId, input }  -> one move: what happened, then the next
 *                                    question or the end of the run
 *   runPeek     { runId, deal, pairs, deadline, sig, card }
 *                                 -> 🃏 Memory: what one card is. The cards of a
 *                                    ranked Memory level never reach the browser
 *                                    all at once — it asks for each card as it's
 *                                    flipped. No database: `sig` (sent with the
 *                                    level) proves the run, level and clock are
 *                                    this server's, and the deck comes from a
 *                                    secret only this server has (memDeckFor).
 *                                    A level scores once its whole deck is handed
 *                                    in by runAnswer, before the clock runs out.
 *   wbStart     { fresh }         -> ⚔️ Warband: your match (the one you're in, or —
 *                                    fresh, or none — a new one against 3 bots;
 *                                    one left unfinished is given up, 4th)
 *   wbRound     { runId, round, actions }
 *                                 -> your planning moves for this round, replayed
 *                                    here with warband-core.js (one that isn't
 *                                    allowed refuses them all), then the round
 *                                    played: the bots, every fight, the ❤️ lost
 *   wbForfeit   { runId }         -> 🏳️ give up the match you're in: 4th, paying
 *                                    nothing (one of today's matches all the same;
 *                                    🏆 a ranked one costs 4th's trophies)
 *   wbGet                         -> the match you're in (or none)
 *   gk…  (gkGet, gkPick, gkStart, gkFinish, gkQuit, gkLevel, gkAscend, gkMerge)
 *                                 -> 🏯 Gatekeepers on your account: see api/_gatekeepers.js
 *   wbBoard { which? }            -> 🥇 Warband's leaders, the top 50 and your place: "season" (default) 🏆 this season's
 *                                    trophies, "last" ⏮ last season's as it ended, "ach" 🏅 achievement tiers claimed
 *   wbQuest { kind, i }           -> 📜 claim a Warband daily ("d") / weekly ("w") quest (i 0–4, or "all": its chest)
 *   wbShop { deal } | { shards: k } | { cmd: k } | { skin: k, s }
 *                                 -> 🏪 a buy in Warband's shop (today's deal; ⚜️ Crests for a commander's shards,
 *                                    the commander, a 🎨 skin)
 *   wbWear { k, s }               -> 🎨 a skin you have on a commander (s: null — its own look)
 *   wbAch { id }                  -> 🏅 a Warband achievement's next tier ("all": every one that's ready) — pays
 *                                    🪙, 🎟️ weekly giveaway tickets, ✨ 💗 🧰, the site's items, ⚜️
 *                                    (name, trophies, trophy matches) and your place
 *   wbCmd { k }                   -> 👑 the commander you play Warband with (one of yours)
 *   wbUpgrade { k }               -> 👑 a commander a level up (its shards + 🎖️ medals)
 *   wbRoad { at } | { all: true } -> 🛣️ a Glory Road reward claimed (or all you've reached) —
 *                                    🎖️/👑/chests to your collection, ✨💗🪙 to your wallet
 *   gameBoard   { game }          -> 🏆 the top 50 of 🏯 Gatekeepers (game "gk": ★ earned, then stages cleared) or
 *                                    🏰 The Keep ("keep": hero level, then monsters beaten), and your place — equal
 *                                    scores share a place (gkPlayers.gkScore / keepSaves.keepScore, kept as they're saved)
 *   gamesClaims {}                -> 🔴 how many things wait to be claimed in ⚔️ Warband, 🏯 Gatekeepers and 🏰 The Keep
 *                                    ({ wb, gk, keep }: each { n, …what } or null — a game never opened)
 *   gamesProfile { uid? }         -> 🎮 a player's ranks in the games (yours, or uid's; wbAch: their 🏅 Warband achievements): ⚔️ Warband's 🏆 this
 *                                    season (rp, top) and their most ever (best), 🏯 Gatekeepers' ★ and place, 🏰 The Keep's level and place — and, for your
 *                                    own, The Keep's and Gatekeepers' achievements as they stand (paid in the games)
 *   gameNews    {}                -> 📰 Game news for the games' 📰 News (anyone, signed in or not): balance changes,
 *                                    changes, what's coming, next season — api/_game-news.js
 *   monthPlan   {}                -> 🗓️ { month, plan|null, months }: this month's and next month's plans once saved (anyone) — api/_month-plan.js
 *   adminGameNewsPost / adminGameNewsDelete -> the admin writes / edits / deletes them (api/_game-news.js)
 *   adminMonthPlanGet / adminMonthPlanSave / adminMonthPlanSend / adminMonthPlanDelete
 *                                 -> 🗓️ the month's plan (battle pass, boss battles, clan hunts…) that goes to everyone's
 *                                    Inbox on the 1st — api/_month-plan.js; the admin only
 *   adminGameView / adminGameGive / adminKeepCancel
 *                                 -> 🎮 the admin's tools: what a player has in each game, and giving them 🏯 Gatekeepers
 *                                    👑 ✴️ units and chests, ⚔️ Warband 🎖️ commanders, shards and chests, 🏰 The Keep's
 *                                    🔶 ⭐ and things (waiting till they next open it) — see api/_admin-games.js; the
 *                                    admin only (anyone else: 403, before the database is touched)
 *   leaderboard                   -> this week's top players, your place, the
 *                                    prizes, last week's winners and each game's
 *                                    all-time high score — names (and uids, to
 *                                    open profiles) only for a
 *                                    signed-in caller; anyone else gets just the
 *                                    week's end, the prizes and the record scores
 *
 * Weekly score = 🎲 each day's puzzle run (G.dailyRunPoints: its score, at
 * most G.LB_CAP, doubled — kept in the row's `daily`, a day each) plus your
 * best run this week in each of the six games — a
 * run's score is its points, of which the board counts at most G.LB_CAP (a
 * run goes on past it, for the all-time high score); a run started on the day its
 * game is Today's Puzzle (G.bonusGameFor) counts double — added up, so at
 * most G.LB_MAX. Weeks run Monday–Sunday,
 * Singapore time. The first leaderboard or run request after a week ends
 * pays its top 5 (WEEKLY_PRIZES), once — the week's summary doc records it
 * inside the same transaction.
 *
 * Data (server-only; the Firestore rules give clients no access):
 *   gameRuns/{runId}                          one run: owner, name, week, state (daily: its day, for 🎲 Today's Puzzle)
 *   gameDailies/{uid}_{day}                   { runId, game, day } — that day's puzzle run (one a day)
 *   gameLeaderboards/{week}                   { finalizedAt, winners } once paid
 *   gameLeaderboards/{week}/players/{uid}     { name, best: {game: score}, pts: {game: board points},
 *                                             dbl: {game: true if those points were a doubled run},
 *                                             daily: {day: 🎲 puzzle points}, total, updatedAt }
 *   tokenWallets/{uid}/claims/{day}_dailyPuzzle  the day's +1 🪙 for finishing the puzzle run (as api/tokens.js
 *                                             dailyPuzzle wrote it for the old fixed puzzle — one a day either way)
 *   warbandRuns/{runId}                       a Warband match: { uid, state (JSON: the whole
 *                                             match — its seed never leaves here), round, over, place, ranked }
 *   warbandPlayers/{uid}                      { active: runId, last: { runId, place, at, ranked, rp, got },
 *                                             rank: { season "YYYY-MM", rp (🏆 trophies), best (W.TIERS step), top
 *                                             (the most trophies this season), played } — moved only by trophy
 *                                             matches; a new month (Singapore time) starts everyone at 0,
 *                                             lastSeason: { season, best, top, rp, played, road } — the season that
 *                                             ended, and the 🛣️ Glory Road rewards reached but not claimed, given then,
 *                                             bestEver: the best tier of any season you played ranked in (0–5),
 *                                             medals (🎖️), cmds { k: { lv, sh } } (👑 commanders: level, shards),
 *                                             pick (the commander you play with), road { season, got: [trophies…] } }
 *   warbandDays/{uid}_{day}                   { count, chests } — matches finished (or given up) that day (and 📦 chests won: W.CHESTS_A_DAY a day): each one
 *                                             pays W.rewardFor(place, count before it, your tier) — less after
 *                                             the first W.FULL_PAY, never nothing (🪙 to the wallet, as earned;
 *                                             ✨, 💗 and 🧰 chest draws to the inventory)
 *   gameRecords/{game}                        the all-time high score: { game, score, uid, name, runId, at }
 *                                             (the first to reach a score keeps it)
 */

const crypto = require("crypto");
const { getFirebaseAdmin, DAY_MS, dayKeyFor, dayStartMs, weekDayKeys, gwTicketsPlus, isBannedNow, ADMIN_UID } = require("./_lib");
const { FieldValue } = require("firebase-admin/firestore");
const G = require("../games-core.js");
const W = require("../warband-core.js");
const { gkAction, GK_ACTIONS } = require("./_gatekeepers");
const { makeAdminGames, ADMIN_GAME_ACTIONS } = require("./_admin-games");
const { makeGameNews, GAME_NEWS_ADMIN } = require("./_game-news");
const { makeMonthPlan, MONTH_PLAN_ADMIN } = require("./_month-plan");
const GK = require("../gatekeepers-core.js");
const D = require("../dungeon-core.js");
const KQ = require("../keep-quests.js");
const P = require("../progress-core.js");
const C = require("../character-core.js");
const { loadUnits } = require("./_units");
const jpeg = require("../vendor/jpeg-js");

const WEEKLY_PRIZES = [30, 20, 15, 10, 10]; // 🪙 for 1st to 5th
const LEADERBOARD_SIZE = 20;
const SITE = "https://keazyea.github.io";

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function verifyCaller(admin, req, required, body) {
  const header = req.headers.authorization || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : (body && typeof body.idToken === "string" ? body.idToken : null);
  if (!idToken) {
    if (required) throw new HttpError(401, "Sign in first.");
    return null;
  }
  try {
    return (await admin.auth().verifyIdToken(idToken)).uid;
  } catch (e) {
    if (!required) return null;
    throw new HttpError(401, "Your session expired — refresh the page and try again.");
  }
}

/* ---------------- weeks ---------------- */
const weekOf = (ms) => weekDayKeys(dayKeyFor(ms))[0]; // that week's Monday
function weekEndsAt(ms) {
  const day = dayKeyFor(ms);
  return dayStartMs(ms) + (7 - weekDayKeys(day).indexOf(day)) * DAY_MS;
}
const weeksBefore = (week, n) => new Date(Date.parse(week + "T00:00:00Z") - 7 * n * DAY_MS).toISOString().slice(0, 10);
const blankBest = () => Object.fromEntries(G.GAMES.map(g => [g, 0]));
const blankPts = () => Object.fromEntries(G.GAMES.map(g => [g, 0]));

/* ---------------- Blur pictures ----------------
   The page shows the picture zoomed in and blurred with CSS, which would
   hand the whole picture (and its name) to anyone who inspects it. For a
   ranked run the server makes the zoomed, blurred view itself — the same
   region and blur the CSS would show (G.blurCrop) — and sends only that. */
const CROP_OUT = 300; // px square
const pictureCache = new Map();
async function loadPicture(imgPath) {
  if (pictureCache.has(imgPath)) return pictureCache.get(imgPath);
  let bytes;
  if (process.env.GAMES_IMAGE_DIR) {
    bytes = require("fs").readFileSync(require("path").join(process.env.GAMES_IMAGE_DIR, imgPath.replace(/^images\//, "")));
  } else {
    const res = await fetch(`${SITE}/${imgPath.split("/").map(encodeURIComponent).join("/")}`);
    if (!res.ok) throw new Error(`picture ${imgPath}: ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  const pic = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
  if (pictureCache.size > 80) pictureCache.delete(pictureCache.keys().next().value);
  pictureCache.set(imgPath, pic);
  return pic;
}

// Three box blurs ≈ a Gaussian blur of the given radius (sigma), in place.
function blurRGBA(data, w, h, sigma) {
  const r = Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2);
  if (r < 1) return;
  const tmp = new Float32Array(w * h * 4);
  const pass = (src, dst, horizontal) => {
    const len = horizontal ? w : h, lines = horizontal ? h : w;
    for (let line = 0; line < lines; line++) {
      const at = (i) => (horizontal ? (line * w + i) : (i * w + line)) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += src[at(Math.min(len - 1, Math.max(0, i))) + c];
        for (let i = 0; i < len; i++) {
          dst[at(i) + c] = sum / (2 * r + 1);
          sum += src[at(Math.min(len - 1, i + r + 1)) + c] - src[at(Math.max(0, i - r)) + c];
        }
      }
    }
  };
  for (let n = 0; n < 3; n++) { pass(data, tmp, true); pass(tmp, data, false); }
}

async function croppedPicture(imgPath, picture) {
  const pic = await loadPicture(imgPath);
  const c = G.blurCrop(pic.width, pic.height, picture.focus, picture.zoom);
  const out = new Float32Array(CROP_OUT * CROP_OUT * 4);
  const px = (x, y, ch) => pic.data[(Math.min(pic.height - 1, Math.max(0, y)) * pic.width + Math.min(pic.width - 1, Math.max(0, x))) * 4 + ch];
  for (let y = 0; y < CROP_OUT; y++) {
    const sy = c.y + (y + 0.5) * c.h / CROP_OUT - 0.5, y0 = Math.floor(sy), fy = sy - y0;
    for (let x = 0; x < CROP_OUT; x++) {
      const sx = c.x + (x + 0.5) * c.w / CROP_OUT - 0.5, x0 = Math.floor(sx), fx = sx - x0;
      for (let ch = 0; ch < 3; ch++) {
        out[(y * CROP_OUT + x) * 4 + ch] =
          (px(x0, y0, ch) * (1 - fx) + px(x0 + 1, y0, ch) * fx) * (1 - fy) +
          (px(x0, y0 + 1, ch) * (1 - fx) + px(x0 + 1, y0 + 1, ch) * fx) * fy;
      }
    }
  }
  // CSS blurs the picture before scaling it, so its blur is in the
  // picture's displayed pixels: convert to this crop's pixels.
  blurRGBA(out, CROP_OUT, CROP_OUT, (picture.blur / c.scale) * CROP_OUT / c.w);
  const rgba = Buffer.alloc(CROP_OUT * CROP_OUT * 4);
  for (let i = 0; i < rgba.length; i++) rgba[i] = (i & 3) === 3 ? 255 : Math.max(0, Math.min(255, Math.round(out[i])));
  const { data } = jpeg.encode({ width: CROP_OUT, height: CROP_OUT, data: rgba }, 75);
  return "data:image/jpeg;base64," + Buffer.from(data).toString("base64");
}

// What the browser gets for a run's current question (never its answer).
// Memory: the level, and once it's started, what lets it ask for its cards.
async function publicView(run, runId, uid, daily) {
  const view = G.runView(loadUnits(), run);
  if (run.game === "memory" && !run.waiting) {
    view.peek = { deal: view.deal, pairs: view.pairs, deadline: run.deadline, sig: memPeekSig(uid, runId, view.deal, view.pairs, run.deadline, daily), ...(daily ? { daily } : {}) };
  }
  if (run.game === "blur") {
    view.image = await croppedPicture(view.img, view.picture);
    delete view.img;
    delete view.picture;
  }
  return view;
}

/* ---------------- 🃏 Memory: the server's own decks ----------------
   A ranked Memory deck is made from a secret (never the run's seed, which
   is sent to the player when the run ends and is only 31 bits), so it can't
   be worked out from the cards already seen. */
let memKey = null;
const memHmac = (text) => {
  if (!memKey) memKey = crypto.createHash("sha256").update("kih-memory:" + (process.env.GAMES_SECRET || process.env.FIREBASE_PRIVATE_KEY || "")).digest();
  return crypto.createHmac("sha256", memKey).update(text).digest();
};
// (deckKey: the run's id — or, for 🎲 Today's Puzzle, its day, so everyone gets the same decks)
const memDeckFor = (deckKey, deal, pairs) => G.memDeck(loadUnits(), G.seededRandom(memHmac(`deck:${deckKey}:${deal}`).readUInt32BE(0)), pairs);
const memDeckKey = (runId, daily) => (daily ? `daily:${daily}` : runId);
const memRunDeckFor = (deckKey) => (run) => memDeckFor(deckKey, run.deal || 0, G.memLevelInfo(run.step + 1).pairs);
const memPeekSig = (uid, runId, deal, pairs, deadline, daily) => memHmac(`peek:${uid}:${runId}:${deal}:${pairs}:${deadline}${daily ? `:${daily}` : ""}`).toString("base64url");
// 🎲 Today's Puzzle: the day's run seed — the same for everyone, from a secret only this server has
const isDayKey = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const dailySeed = (day) => memHmac(`daily-seed:${day}`).readUInt32BE(0) % (2 ** 31);

// One card of a ranked Memory level (no database: everything is in the signed level).
function runPeek(uid, body, now) {
  const { runId, deal, pairs, deadline, sig, card } = body;
  const daily = isDayKey(body.daily) ? body.daily : undefined;
  const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
  if (typeof runId !== "string" || !/^[0-9a-f]{24}$/.test(runId) || !int(deal, 0, 1e6) || !int(pairs, 1, G.MEM_MAX_PAIRS)
    || !int(deadline, 0, 1e15) || typeof sig !== "string" || !int(card, 0, pairs * 2 - 1)) throw new HttpError(400, "Missing card.");
  const want = Buffer.from(memPeekSig(uid, runId, deal, pairs, deadline, daily));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new HttpError(403, "That card isn't from your game.");
  if (now > deadline + G.RUN_GRACE_MS) throw new HttpError(409, "Time's up for this level.");
  const key = memDeckFor(memDeckKey(runId, daily), deal, pairs)[card];
  return { ok: true, card, key, img: G.unitByKey(loadUnits(), key).img };
}

/* ---------------- runs ---------------- */
async function playerName(db, uid) {
  const pub = await db.collection("publicProfiles").doc(uid).get();
  const name = pub.exists && typeof pub.data().name === "string" ? pub.data().name.trim() : "";
  return (name || "Commander").slice(0, 40);
}

async function assertNotBanned(db, uid) {
  const snap = await db.collection("users").doc(uid).get();
  if (snap.exists && isBannedNow(snap.data())) throw new HttpError(403, "Your account is currently restricted.");
}

async function runStart(db, uid, body, now) {
  const game = body.game;
  if (!G.GAMES.includes(game)) throw new HttpError(400, "Unknown game.");
  // 🎲 Today's Puzzle: the day's game, one run a day
  const daily = body.daily === true ? dayKeyFor(now) : null;
  if (daily && game !== G.dailyGameFor(daily)) throw new HttpError(400, "That isn't today's puzzle — reload Games.");
  const week = weekOf(now);
  // All at once rather than one after another: each is a trip to the database.
  // (Rescoring only changes totals, never the per-game bests read here.)
  const [, , name, lb, inv, records] = await Promise.all([
    assertNotBanned(db, uid),
    rescoreWeek(db, week),
    playerName(db, uid),
    db.collection("gameLeaderboards").doc(week).collection("players").doc(uid).get(),
    db.collection("inventories").doc(uid).get(),
    allRecords(db, now).catch(() => ({}))
  ]);
  // Items: more time per question, extra lives, more Blur hints.
  const rp = P.runPerks(inv.exists ? inv.data().perks : null);
  // ⭐ Today's Puzzle game counts double for runs started today (even one
  // that finishes after midnight).
  const bonusGame = G.bonusGameFor(dayKeyFor(now));
  const bonus = bonusGame === game || !!daily;
  const best = lb.exists ? (lb.data().best || {})[game] || 0 : 0;
  const rec = records[game];
  const record = rec ? { score: rec.score, name: rec.name, me: rec.uid === uid } : null;
  const reply = async (runId, doc) => ({ ok: true, runId, game, week: doc.week, bonus, bonusGame, ...(daily ? { daily } : {}), score: doc.run.score, over: false, best,
    pts: daily ? Math.max(0, Math.floor(Number(((lb.exists && lb.data().daily) || {})[daily]) || 0)) : (lb.exists ? G.lbPts(lb.data())[game] : 0),
    record, deadline: doc.run.deadline, now, extraMs: doc.run.extraMs || 0, lives: doc.run.lives || 0, view: await publicView(doc.run, runId, uid, daily || undefined) });
  if (daily) {
    // One a day: made with the day's record in one go, so two taps (or two devices) can't start two.
    const dayRef = db.collection("gameDailies").doc(`${uid}_${daily}`);
    const made = await db.runTransaction(async (tx) => {
      const had = await tx.get(dayRef);
      if (had.exists) return { had: had.data() };
      const runId = crypto.randomBytes(12).toString("hex");
      const doc = { uid, name, game, week, bonus: true, daily, run: G.runNew(game, dailySeed(daily), now, rp), createdAt: now, updatedAt: now };
      tx.set(db.collection("gameRuns").doc(runId), doc);
      tx.set(dayRef, { uid, runId, game, day: daily, createdAt: now });
      return { runId, doc };
    });
    if (made.had) {
      const prev = await db.collection("gameRuns").doc(made.had.runId).get();
      const doc = prev.exists && prev.data().uid === uid ? prev.data() : null;
      if (doc && !doc.run.over) return reply(made.had.runId, doc); // still going: carry on
      const score = doc ? doc.run.score : 0;
      return { ok: true, daily, game, done: true, score, points: G.dailyRunPoints(game, score) };
    }
    return reply(made.runId, made.doc);
  }
  const runId = crypto.randomBytes(12).toString("hex");
  const doc = { uid, name, game, week, bonus, run: G.runNew(game, crypto.randomInt(2 ** 31), now, rp), createdAt: now, updatedAt: now };
  await db.collection("gameRuns").doc(runId).set(doc);
  return reply(runId, doc);
}

// Only the fields a move can have, with the right types.
function cleanInput(input) {
  if (!input || typeof input !== "object") return null;
  if (input.end === true) return { end: true }; // left part-way: over now (extra lives or not)
  if (input.start === true) return { start: true }; // Memory: start the level's clock
  if (Array.isArray(input.cards)) return { cards: input.cards.slice(0, G.MEM_MAX_PAIRS * 2).map(k => (typeof k === "string" ? k.slice(0, 80) : "")) }; // Memory: the level's deck
  if (input.hint === true) return { hint: true }; // Blur
  if (Number.isInteger(input.answer)) return { answer: input.answer };
  if (typeof input.pick === "string") return { pick: input.pick.slice(0, 80) };
  if (typeof input.guess === "string") return { guess: input.guess.slice(0, 80) };
  if (typeof input.letter === "string") return { letter: input.letter.slice(0, 2) }; // Hangman
  return null;
}

async function runAnswer(db, uid, body, now) {
  const { runId } = body;
  if (typeof runId !== "string" || !/^[0-9a-f]{24}$/.test(runId)) throw new HttpError(400, "Missing run.");
  const input = cleanInput(body.input);
  const runRef = db.collection("gameRuns").doc(runId);
  const result = await db.runTransaction(async (tx) => {
    // The run and your leaderboard row in one round trip. The row belongs to
    // the run's week, which is almost always this week; a run started just
    // before the weekly reset reads its own week's row separately.
    const thisWeek = weekOf(now);
    const guessRef = db.collection("gameLeaderboards").doc(thisWeek).collection("players").doc(uid);
    const invRef = db.collection("inventories").doc(uid); // item perks add to the total
    const [runSnap, guessSnap, invSnap] = await tx.getAll(runRef, guessRef, invRef);
    if (!runSnap.exists || runSnap.data().uid !== uid) throw new HttpError(404, "That run doesn't exist.");
    const doc = runSnap.data();
    if (doc.run.over) throw new HttpError(409, "This run has already ended.");
    const lbRef = doc.week === thisWeek ? guessRef : db.collection("gameLeaderboards").doc(doc.week).collection("players").doc(uid);
    const lbSnap = doc.week === thisWeek ? guessSnap : await tx.get(lbRef);
    let step;
    try {
      step = G.runStep(loadUnits(), doc.run, input, now, G.RUN_GRACE_MS, doc.game === "memory" ? { deck: memRunDeckFor(memDeckKey(runId, doc.daily)) } : undefined);
    } catch (e) {
      throw new HttpError(400, e.message);
    }
    const perks = invSnap.exists ? invSnap.data().perks || {} : {};
    // Muddy Boots: a token the first time each day a ranked run reaches 10.
    const day = dayKeyFor(now);
    const tenRef = db.collection("tokenWallets").doc(uid).collection("claims").doc(`${day}_gameTen`);
    const walletRef = db.collection("tokenWallets").doc(uid);
    const hitTen = perks.gameTen > 0 && doc.run.score < 10 && step.run.score >= 10;
    // 🎲 Today's Puzzle run just ended: the day's +1 🪙 (Candle Lantern: more), once a day
    const isDaily = isDayKey(doc.daily);
    const dailyEnded = isDaily && step.run.over;
    const claimRef = walletRef.collection("claims").doc(`${isDaily ? doc.daily : day}_dailyPuzzle`);
    const wants = [...(hitTen ? [tenRef] : []), ...(dailyEnded ? [claimRef] : []), ...(hitTen || dailyEnded ? [walletRef] : [])];
    const got = wants.length ? await tx.getAll(...wants) : [];
    const snapOf = (ref) => got[wants.indexOf(ref)];
    tx.update(runRef, { run: step.run, updatedAt: now });
    let tenPaid = 0, dailyPaid = 0;
    if (hitTen && !snapOf(tenRef).exists) {
      tenPaid = Math.min(5, Math.floor(perks.gameTen));
      tx.set(tenRef, { questId: "gameTen", dayKey: day, status: "claimed", reward: tenPaid, completedAt: now, claimedAt: now });
    }
    if (dailyEnded && !snapOf(claimRef).exists) {
      dailyPaid = 1 + Math.max(0, Math.floor(perks.puzzleBonus || 0));
      tx.set(claimRef, { questId: "dailyPuzzle", dayKey: doc.daily, game: doc.game, score: step.run.score, status: "claimed", reward: dailyPaid, completedAt: now, claimedAt: now });
    }
    if (tenPaid || dailyPaid) {
      const ws = snapOf(walletRef);
      tx.set(walletRef, { balance: (ws.exists ? ws.data().balance || 0 : 0) + tenPaid + dailyPaid, lifetimeEarned: FieldValue.increment(tenPaid + dailyPaid), updatedAt: now }, { merge: true });
    }
    const row = lbSnap.exists ? lbSnap.data() : {};
    const best = { ...blankBest(), ...(row.best || {}) };
    const pts = { ...blankPts(), ...G.lbPts(row) };
    const dbl = { ...(row.dbl || {}) }; // which games' points came from a doubled run
    // A better score, or more points on the board (a doubled run can beat a
    // higher plain one) — either is saved.
    const runPts = G.lbRunPoints(doc.game, step.run.score, doc.bonus);
    // 🎲 the day's puzzle run: its points are the day's (kept apart from the games' best runs)
    const daily = { ...(row.daily && typeof row.daily === "object" ? row.daily : {}) };
    const dailyHad = isDaily ? Math.max(0, Math.floor(Number(daily[doc.daily]) || 0)) : 0;
    if (isDaily && runPts > dailyHad) {
      daily[doc.daily] = runPts;
      tx.set(lbRef, { uid, name: doc.name, week: doc.week, daily, total: G.lbTotal({ ...row, daily }) + (row.perk || 0), updatedAt: now }, { merge: true });
    }
    const betterScore = !isDaily && step.run.score > (best[doc.game] || 0);
    const morePts = !isDaily && runPts > pts[doc.game];
    if (betterScore) best[doc.game] = step.run.score;
    if (morePts) { pts[doc.game] = runPts; dbl[doc.game] = !!doc.bonus; }
    if (betterScore || morePts) {
      const perk = P.gamePerkBonus(perks, pts, dbl);
      tx.set(lbRef, { uid, name: doc.name, week: doc.week, best, pts, dbl, perk, total: G.lbTotal({ pts, daily: row.daily }) + perk, updatedAt: now }, { merge: true });
    }
    // Every point a run scores counts towards the Gamer achievement (as it's
    // scored, so a run left unfinished still counts what it got).
    const gained = runPts - G.lbRunPoints(doc.game, doc.run.score, doc.bonus);
    if (gained > 0) tx.set(db.collection("achievementStats").doc(uid), { gamePoints: FieldValue.increment(gained) }, { merge: true });
    return { step, best: best[doc.game] || 0, pts: isDaily ? Math.max(runPts, dailyHad) : pts[doc.game], newBest: betterScore || morePts, game: doc.game, name: doc.name, scoreBefore: doc.run.score, tenPaid, dailyPaid, isDaily, dailyKey: isDaily ? doc.daily : undefined };
  });
  const { run } = result.step;
  // A new all-time high score? (Its own small transaction, and only when the
  // score beats the last record this server saw — most moves skip it.)
  let newRecord = false;
  if (run.score > result.scoreBefore) {
    try {
      newRecord = await saveRecord(db, result.game, run.score, uid, result.name, runId, now);
      if (newRecord && recordsCache) recordsCache.records[result.game] = { score: run.score, uid, name: result.name, at: now };
    } catch (e) { console.warn("record", e.message); }
  }
  return {
    ok: true,
    score: run.score,
    ...(newRecord ? { newRecord: true } : {}),
    over: run.over,
    feedback: result.step.feedback,
    best: result.best,
    pts: result.pts,
    newBest: result.newBest,
    lives: run.lives || 0,
    ...(result.tenPaid ? { tenPaid: result.tenPaid } : {}),
    ...(result.isDaily ? { daily: true } : {}),
    ...(result.dailyPaid ? { dailyPaid: result.dailyPaid } : {}),
    deadline: run.deadline,
    now,
    view: run.over ? null : await publicView(run, runId, uid, result.dailyKey),
    // Once it's over the seed gives nothing away, and lets a friend replay
    // the same run as a challenge. (Not the day's puzzle: it's everyone's for the rest of the day.)
    seed: run.over && !result.isDaily ? run.seed : undefined
  };
}

/* ---------------- all-time high scores ----------------
   Each game's best run ever, and who played it. Saved as a run scores (a
   run left unfinished keeps what it got). Records only go up, so a score
   at or under the last one this server saw can't be one — no read needed. */
const recordSeen = {}; // game -> the highest record score this instance has read
const recordRef = (db, game) => db.collection("gameRecords").doc(game);
async function saveRecord(db, game, score, uid, name, runId, now) {
  if (!(score > 0) || score <= (recordSeen[game] || 0)) return false;
  const ref = recordRef(db, game);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? snap.data().score || 0 : 0;
    recordSeen[game] = Math.max(recordSeen[game] || 0, cur);
    if (score <= cur) return false;
    tx.set(ref, { game, score, uid, name, runId, at: now });
    recordSeen[game] = score;
    return true;
  });
}
// { game: { score, uid, name, at } | null }, read at most every 30 s.
let recordsCache = null;
async function allRecords(db, now) {
  if (recordsCache && now - recordsCache.at < 30000) return recordsCache.records;
  const snaps = await db.getAll(...G.GAMES.map(g => recordRef(db, g)));
  const records = Object.fromEntries(G.GAMES.map((g, i) => {
    const d = snaps[i].exists ? snaps[i].data() : null;
    if (d) recordSeen[g] = Math.max(recordSeen[g] || 0, d.score || 0);
    return [g, d && d.score > 0 ? { score: d.score, uid: d.uid, name: d.name, at: d.at } : null];
  }));
  recordsCache = { at: now, records };
  return records;
}

/* ---------------- weekly prizes ---------------- */
const finalizedWeeks = new Set(); // per server instance, saves a read

async function finalizeWeek(db, week, now) {
  if (finalizedWeeks.has(week)) return;
  const metaRef = db.collection("gameLeaderboards").doc(week);
  const meta = await metaRef.get();
  if (meta.exists && meta.data().finalizedAt) { finalizedWeeks.add(week); return; }
  // The top players. Ties share a place (two on the same points are both
  // 3rd, and the next is 5th) and each gets that place's prize, so more than
  // five can be paid in a week with a tie.
  const top = (await metaRef.collection("players").orderBy("total", "desc").limit(25).get()).docs
    .map(d => d.data())
    .filter(p => p.total > 0)
    .sort((a, b) => b.total - a.total || a.updatedAt - b.updatedAt);
  const eligible = [];
  for (const p of top) {
    const user = await db.collection("users").doc(p.uid).get();
    if (user.exists && isBannedNow(user.data())) continue;
    const rank = 1 + eligible.filter(e => e.total > p.total).length;
    if (rank > WEEKLY_PRIZES.length) break;
    eligible.push({ ...p, rank });
  }
  // Victor's Trophy and the like: a bigger prize (rounded up).
  const invs = await Promise.all(eligible.map(p => db.collection("inventories").doc(p.uid).get()));
  const winners = eligible.map((p, i) => {
    const mult = invs[i].exists ? Math.max(0, Number((invs[i].data().perks || {}).prizeMult) || 0) : 0;
    return { uid: p.uid, name: p.name, total: p.total, rank: p.rank, prize: Math.ceil(WEEKLY_PRIZES[p.rank - 1] * (1 + mult / 100)) };
  });
  const paid = await db.runTransaction(async (tx) => {
    const walletRefs = winners.map(w => db.collection("tokenWallets").doc(w.uid));
    const [again, ...wallets] = await tx.getAll(metaRef, ...walletRefs);
    if (again.exists && again.data().finalizedAt) return false;
    winners.forEach((w, i) => {
      const balance = wallets[i].exists ? (wallets[i].data().balance || 0) : 0;
      tx.set(walletRefs[i], { balance: balance + w.prize, lifetimeEarned: FieldValue.increment(w.prize), updatedAt: now }, { merge: true });
    });
    tx.set(metaRef, { week, finalizedAt: now, winners }, { merge: true });
    return true;
  });
  finalizedWeeks.add(week);
  if (!paid) return;
  const place = ["1st 🥇", "2nd 🥈", "3rd 🥉", "4th 🏅", "5th 🏅"];
  await Promise.all(winners.map(w => db.collection("users").doc(w.uid).collection("personalNotifications").add({
    type: "tokensGranted",
    title: `🏆 You came ${place[w.rank - 1]} in Games this week! +${w.prize} tokens`,
    body: `Your ${w.total} points put you ${place[w.rank - 1].split(" ")[0]} on the weekly Games leaderboard (week of ${week}), and ${w.prize} tokens are in your wallet. A new week has started — go defend your spot!`,
    createdAt: now,
    read: false
  }).catch(e => console.warn(`Couldn't send leaderboard notification to ${w.uid}:`, e.message))));
}

// The last two weeks, in case nobody looked in for a whole week.
async function finalizePastWeeks(db, now) {
  const week = weekOf(now);
  for (const w of [weeksBefore(week, 2), weeksBefore(week, 1)]) {
    try { await finalizeWeek(db, w, now); } catch (e) { console.error("finalize", w, e); }
  }
}

/* ---------------- leaderboard ---------------- */
const SCORING = 3; // 3: a run's score is its points (the board counts at most G.LB_CAP), Today's Puzzle game ×2, kept as pts
const rescored = new Set();
async function rescoreWeek(db, week) {
  if (rescored.has(week)) return;
  const metaRef = db.collection("gameLeaderboards").doc(week);
  const meta = await metaRef.get();
  if (!(meta.exists && meta.data().scoring === SCORING)) {
    const snap = await metaRef.collection("players").get();
    let batch = db.batch(), n = 0;
    for (const d of snap.docs) {
      const pts = G.lbPts(d.data()), total = G.lbTotal({ pts, daily: d.data().daily }) + (d.data().perk || 0); // keeps item perks and 🎲 puzzle points
      if (total !== d.data().total || !d.data().pts) { batch.update(d.ref, { pts, total }); if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); } }
    }
    if (n % 400) await batch.commit();
    await metaRef.set({ week, scoring: SCORING }, { merge: true });
  }
  rescored.add(week);
}

// How players look on the board ({ uid: { fx, avatar, border } }): their name
// effect, profile picture and border — so two players with the same name
// can be told apart. Cached a minute.
const looksCache = new Map();
async function playerLooks(db, uids, now) {
  const out = {};
  await Promise.all([...new Set(uids)].map(async (u) => {
    const hit = looksCache.get(u);
    if (hit && now - hit.at < 60000) { out[u] = hit.looks; return; }
    const looks = { fx: "", avatar: "", border: null, outfit: null };
    try {
      const [card, prof] = await Promise.all([db.collection("playerCards").doc(u).get(), db.collection("publicProfiles").doc(u).get()]);
      const style = card.exists ? card.data().style || {} : {};
      looks.fx = P.styleClass(style, "name");
      looks.border = style.border || null;
      // their 🧍 character — the look they wear (its ✓, outfits[equipped]), as their profile draws it (2026-12-30: was the
      // copy, outfit, which could be out of step); saved cleaned
      const cd = card.exists ? card.data() : null;
      looks.outfit = cd && (cd.outfit || (Array.isArray(cd.outfits) && cd.outfits.length)) ? C.wornOf(cd) : null;
      looks.avatar = prof.exists && typeof prof.data().avatar === "string" ? prof.data().avatar.slice(0, 500) : "";
    } catch (e) { /* shown plain */ }
    looksCache.set(u, { at: now, looks });
    out[u] = looks;
  }));
  return out;
}

async function leaderboard(db, uid, now) {
  await finalizePastWeeks(db, now);
  const week = weekOf(now);
  // Names are only for signed-in players.
  const bonus = G.bonusGameFor(dayKeyFor(now)); // today's ⭐ double-points game
  const base = { ok: true, week, bonus, endsAt: weekEndsAt(now), now, prizes: WEEKLY_PRIZES, cap: G.LB_CAP, gameMax: G.LB_GAME_MAX, max: G.LB_WEEK_MAX, dailyMax: G.DAILY_LB_MAX };
  const recs = await allRecords(db, now).catch(() => ({}));
  if (!uid) {
    // the scores only — names are for signed-in players
    const records = Object.fromEntries(G.GAMES.map(g => [g, recs[g] ? { score: recs[g].score } : null]));
    return { ...base, top: [], me: null, lastWeek: [], records, signedOut: true };
  }
  await rescoreWeek(db, week);
  const players = db.collection("gameLeaderboards").doc(week).collection("players");
  const [topSnap, meSnap, lastMeta] = await Promise.all([
    players.orderBy("total", "desc").limit(LEADERBOARD_SIZE + 10).get(),
    uid ? players.doc(uid).get() : Promise.resolve(null),
    db.collection("gameLeaderboards").doc(weeksBefore(week, 1)).get()
  ]);
  const top = topSnap.docs.map(d => d.data()).filter(p => p.total > 0)
    .sort((a, b) => b.total - a.total || a.updatedAt - b.updatedAt)
    .slice(0, LEADERBOARD_SIZE);
  const lastWinners = lastMeta.exists && lastMeta.data().winners ? lastMeta.data().winners : [];
  const recUids = G.GAMES.map(g => recs[g] && recs[g].uid).filter(Boolean);
  const looks = await playerLooks(db, [...top.map(p => p.uid), ...lastWinners.map(w => w.uid), ...recUids], now);
  // ties share a place: 1 + how many have more points
  // (uid: so a tap on a player opens their profile — signed-in callers only, like the names)
  const rows = top.map(p => ({ rank: 1 + top.filter(o => o.total > p.total).length, uid: p.uid, name: p.name, total: p.total, best: { ...blankBest(), ...p.best }, pts: G.lbPts(p), daily: G.lbDaily(p), dbl: p.dbl || {}, perk: p.perk || 0,
    nameFx: (looks[p.uid] || {}).fx || "", avatar: (looks[p.uid] || {}).avatar || "", border: (looks[p.uid] || {}).border || null, outfit: (looks[p.uid] || {}).outfit || null, me: p.uid === uid }));
  let me = null;
  if (meSnap && meSnap.exists && meSnap.data().total > 0) {
    const mine = meSnap.data();
    const listed = rows.find(r => r.me);
    const rank = listed ? listed.rank : 1 + (await players.where("total", ">", mine.total).count().get()).data().count;
    me = { rank, total: mine.total, best: { ...blankBest(), ...mine.best }, pts: G.lbPts(mine), daily: G.lbDaily(mine), dbl: mine.dbl || {}, perk: mine.perk || 0 };
  } else if (uid) {
    me = { rank: null, total: 0, best: blankBest(), pts: blankPts(), daily: 0, dbl: {}, perk: 0 };
  }
  const lastWeek = lastWinners.map(w => ({ rank: w.rank, uid: w.uid, name: w.name, total: w.total, prize: w.prize, avatar: (looks[w.uid] || {}).avatar || "", border: (looks[w.uid] || {}).border || null, outfit: (looks[w.uid] || {}).outfit || null }));
  // Each game's all-time high score: its holder's picture, border and name effect as they are now.
  const records = Object.fromEntries(G.GAMES.map(g => {
    const r = recs[g];
    if (!r) return [g, null];
    const lk = looks[r.uid] || {};
    return [g, { score: r.score, uid: r.uid, name: r.name, at: r.at, avatar: lk.avatar || "", border: lk.border || null, outfit: lk.outfit || null, nameFx: lk.fx || "", me: r.uid === uid }];
  }));
  return { ...base, top: rows, me, lastWeek, records };
}

/* ---------------- ⚔️ Warband (warband-core.js) ----------------
   The whole match lives here (warbandRuns): the page plans a round with
   the same rules, sends its moves, and this replays them and plays the
   round — the bots, the pairs and every fight — so a result can't be made
   up. Each round's shop comes from a key made from a secret (wbRoundKey):
   the page gets this round's (for its refreshes), never the next one's. */
let wbCat = null;
const wbCatalog = () => (wbCat || (wbCat = W.catalog(loadUnits())));
const wbRoundKey = (runId) => (round) => memHmac(`wb:${runId}:${round}`).toString("base64url").slice(0, 22);
const WB_MAX_ACTIONS = 400;
const WB_SKILL = 0.3; // the bots' skill in a Casual match (🏆 a ranked one's comes from your tier: W.rankSkill)
const isRunId = (id) => typeof id === "string" && /^[0-9a-f]{24}$/.test(id);
// only the fields a move can have, with the right types
function wbCleanActions(list) {
  if (!Array.isArray(list)) throw new HttpError(400, "Missing moves.");
  if (list.length > WB_MAX_ACTIONS) throw new HttpError(400, "Too many moves in one round.");
  const int = (v) => (Number.isInteger(v) && v >= 0 && v < 100 ? v : undefined);
  return list.map(a => {
    if (!a || typeof a !== "object" || !["buy", "sell", "reroll", "xp", "lock", "move", "pick", "equip", "unequip", "shift"].includes(a.t)) throw new HttpError(400, "Unknown move.");
    const out = { t: a.t };
    if (a.i !== undefined) out.i = int(a.i);
    if (a.n !== undefined) out.n = int(a.n); // (🎒 which piece of equipment in your bag)
    if (a.slot !== undefined) out.slot = int(a.slot);
    if (a.x !== undefined) out.x = int(a.x);
    if (a.y !== undefined) out.y = int(a.y);
    if (a.from === "board" || a.from === "bench") out.from = a.from;
    if (a.to === "board" || a.to === "bench") out.to = a.to;
    return out;
  });
}
const wbView = (runId, st, extra) => ({ ok: true, runId, match: W.forPlayer(st), ...(extra || {}) });
const wbDayRef = (db, uid, now) => db.collection("warbandDays").doc(`${uid}_${dayKeyFor(now)}`);
/* 🏆 your trophies, made current in a transaction: a new month → a new season at 0 trophies, and the 🛣️ Glory Road
   rewards you'd reached in the one that ended but not claimed, given now — once (the season moves on in the same
   write, so it can't give them twice). `place`: a trophy match just ended there — its trophies. Adds what goes to
   the site's wallet to `pay`; returns what to save (rank, and meta: 🎖️ medals, 👑 commanders, the road). */
const wbRandom = () => W.rng(crypto.randomBytes(8).toString("hex")); // (chests: from a secret the page never sees)
function wbRankStep(pData, now, place, pay) {
  const { rank, ended } = W.rankFor(pData && pData.rank, W.seasonOf(dayKeyFor(now)));
  const meta = W.metaOf(pData), got = W.newGot();
  if (ended) {
    const was = { season: ended.season, rp: ended.rp, top: ended.top };
    W.claimRoad(meta, was, W.roadReady(meta, was), wbRandom(), got);
    meta.road = { season: rank.season, got: [] };
    ended.road = W.gotText(got) || null;
    pay.push(got);
  }
  const next = place ? W.rankAfter(rank, place) : rank;
  meta.st.top = Math.max(meta.st.top, W.rpOf(next.top), W.rpOf(next.rp), ended ? W.rpOf(ended.top) : 0); // (🏅 🏔️ Summit: your most trophies ever)
  return { rank: next, ended, meta, got, changed: !!ended || !!place || !(pData && pData.rank) };
}
// 🎖️👑 what to save of your collection
const wbMetaFields = (meta) => ({ medals: meta.medals, crests: meta.crests, cmds: meta.cmds, pick: meta.pick, road: meta.road, skins: meta.skins, wear: meta.wear, st: meta.st, ach: meta.ach, achN: W.achScore(meta), shop: meta.shop }); // (achN: 🏅 tiers claimed — the 🥇 Leaders' 🏅 board)
/* what to add to the wallet and the inventory, for these rewards (🪙 as earned; ✨, 💗, 🧰 draws; 🎟️ weekly giveaway
   tickets — kept, inventories gwTickets.have, till used on a week's entry (api/progress.js useTicket); 🎒 the site's items — one you
   have already: its ✨ Stardust instead, like a chest's duplicate: the reward is told (dups, dupStardust)) */
function wbPayWrites(tx, now, refs, snaps, rewards) {
  if (!rewards.some(r => r && (r.tokens || r.stardust || r.hearts || r.draws || r.tickets || (r.items && r.items.length)))) return;
  const sum = (k) => rewards.reduce((t, r) => t + (r && r[k] ? r[k] : 0), 0);
  const tokens = sum("tokens"), hearts = sum("hearts"), draws = sum("draws"), tickets = sum("tickets");
  let stardust = sum("stardust");
  if (tokens) tx.set(refs.wallet, { balance: (snaps.wallet.exists ? snaps.wallet.data().balance || 0 : 0) + tokens, lifetimeEarned: FieldValue.increment(tokens), updatedAt: now }, { merge: true });
  const inv = snaps.inv.exists ? snaps.inv.data() : {}, add = {};
  const items = { ...(inv.items || {}) }; let newItems = 0;
  rewards.forEach(r => (r && r.items ? r.items : []).forEach(id => {
    if (!P.BY_ID[id]) return;
    if (id in items) { const back = P.refundFor(id, P.perksOf(Object.keys(items))); stardust += back; (r.dups = r.dups || []).push(id); r.dupStardust = (r.dupStardust || 0) + back; }
    else { items[id] = { at: now, from: "warband" }; newItems++; }
  }));
  if (newItems) { const ids = Object.keys(items); Object.assign(add, { items, perks: P.perksOf(ids), count: ids.length }); if (refs.card) tx.set(refs.card, { itemCount: ids.length, updatedAt: now }, { merge: true }); }
  if (stardust) add.stardust = Math.max(0, inv.stardust || 0) + stardust;
  if (hearts) add.hearts = Math.max(0, inv.hearts || 0) + hearts;
  if (draws) add.freeDraws = Math.max(0, inv.freeDraws || 0) + draws;
  if (tickets) add.gwTickets = gwTicketsPlus(inv, tickets);
  if (Object.keys(add).length) tx.set(refs.inv, { ...add, updatedAt: now }, { merge: true });
}
const wbRefs = (db, uid) => ({ wallet: db.collection("tokenWallets").doc(uid), inv: db.collection("inventories").doc(uid), card: db.collection("playerCards").doc(uid) });
// 🏆 the best tier you've ever reached (0 Bronze … 5 Champion), kept as seasons move on — for the ⚔️ Climber
// achievement (api/progress.js wbBestTier); a season only counts once you've played a ranked match in it
function wbBestEver(pData, step) {
  const b = Math.max(Number.isInteger(pData.bestEver) ? pData.bestEver : -1, step.ended && step.ended.played > 0 ? step.ended.best : -1, step.rank.played > 0 ? step.rank.best : -1);
  return b >= 0 ? { bestEver: b } : {};
}
// 🏆 the rank made current (wbGet / wbStart) — and, given a place, a ranked match given up there
async function wbRankNow(db, uid, now, place) {
  const pRef = db.collection("warbandPlayers").doc(uid), refs = wbRefs(db, uid);
  return db.runTransaction(async (tx) => {
    const [pSnap, wallet, inv] = await tx.getAll(pRef, refs.wallet, refs.inv);
    const pData = pSnap.exists ? pSnap.data() : {}, pay = [];
    const step = wbRankStep(pData, now, place, pay);
    if (pay.length) wbPayWrites(tx, now, refs, { wallet, inv }, pay);
    if (step.changed) tx.set(pRef, { rank: step.rank, ...(step.ended ? { lastSeason: { ...step.ended, at: now }, ...wbMetaFields(step.meta) } : {}), ...wbBestEver(pData, step), updatedAt: now }, { merge: true });
    return { rank: step.rank, lastSeason: step.ended ? { ...step.ended, at: now } : pData.lastSeason || null, ended: step.ended, meta: step.meta };
  });
}
// 🎁 how many matches you've played today (the next pays W.payPct of that)
const wbToday = async (db, uid, now) => { const d = await wbDayRef(db, uid, now).get(); return Math.max(0, d.exists ? d.data().count || 0 : 0); };
// …and 📦 chests won today (W.CHESTS_A_DAY a day)
const wbChestsToday = async (db, uid, now) => { const d = await wbDayRef(db, uid, now).get(); return Math.max(0, d.exists ? d.data().chests || 0 : 0); };

async function wbStart(db, uid, body, now) {
  const pRef = db.collection("warbandPlayers").doc(uid);
  const [, pSnap, name] = await Promise.all([assertNotBanned(db, uid), pRef.get(), playerName(db, uid)]);
  const active = pSnap.exists ? pSnap.data().active : null;
  if (isRunId(active)) {
    const old = await db.collection("warbandRuns").doc(active).get();
    if (old.exists && old.data().uid === uid && !old.data().over) {
      const was = JSON.parse(old.data().state);
      if (was.v !== W.VERSION) {
        // one from an older version of the rules isn't carried on: it ends, unplaced, and a new one starts
        await old.ref.set({ over: true, place: null, outdated: true, updatedAt: now }, { merge: true });
      } else if (body.fresh !== true) {
        const r = await wbRankNow(db, uid, now);
        return wbView(active, was, { resumed: true, ranked: old.data().ranked === true, rank: r.rank, lastSeason: r.lastSeason, meta: r.meta, cat: wbCatalog(), today: await wbToday(db, uid, now) });
      } else {
        // starting again gives the one you're in up: 4th (last) — it counts as one of today's matches, paying nothing
        // (so starting again can't be used to hunt for an easy match); 🏆 a ranked one costs 4th's trophies too
        await old.ref.set({ over: true, place: W.PLAYERS, abandoned: true, updatedAt: now }, { merge: true });
        await wbDayRef(db, uid, now).set({ uid, count: FieldValue.increment(1), updatedAt: now }, { merge: true });
        if (old.data().ranked === true) await wbRankNow(db, uid, now, W.PLAYERS);
      }
    }
  }
  // 🏆 a trophy match: the bots as sharp as your trophies (made current first — a new season starts at 0)
  const ranked = body.ranked === true, r = await wbRankNow(db, uid, now);
  // 👑 your commander: the one you picked (body.cmd — one of yours), at its level; the bots' as strong as your
  // trophies (a practice match: as yours)
  const meta = r.meta, pick = typeof body.cmd === "string" && meta.cmds[body.cmd] ? body.cmd : meta.pick, cmd = W.myCmdFor(meta, pick); // (🎨 in the skin it wears)
  const runId = crypto.randomBytes(12).toString("hex");
  // 🎲 the mode: 🏆 one of those your best this season has (2 more every W.MODE_STEP — 🎲 the season's own draw); ⚔️ practice: the one you picked (body.mode), or any
  const modeOpts = ranked ? { modes: W.modesFor(Math.max(Number(r.rank.rp) || 0, Number(r.rank.top) || 0), W.seasonOf(dayKeyFor(now))) } : (typeof body.mode === "string" && W.MODES[body.mode] ? { mode: body.mode } : {});
  const st = W.newMatch(wbCatalog(), crypto.randomBytes(8).toString("hex"), { ...modeOpts, name, skill: ranked ? W.rankSkill(r.rank.rp) : WB_SKILL, roundKey: wbRoundKey(runId), season: W.seasonOf(dayKeyFor(now)), cmd, botLv: ranked ? W.botCmdLevel(r.rank.rp) : cmd.lv });
  const batch = db.batch();
  batch.set(db.collection("warbandRuns").doc(runId), { uid, state: JSON.stringify(st), round: st.round, over: false, ranked, createdAt: now, updatedAt: now });
  batch.set(pRef, { active: runId, name, pick, updatedAt: now }, { merge: true }); // (your name: for 🏆 the season's board)
  await batch.commit();
  return wbView(runId, st, { resumed: false, ranked, rank: r.rank, lastSeason: r.lastSeason, meta: { ...meta, pick }, cat: wbCatalog(), today: await wbToday(db, uid, now) }); // (the units, so the page's rules are exactly these)
}

/* 🏳️ giving up the match you're in: you finish 4th (last), as when starting again — it counts as one of today's
   matches and pays nothing (so giving up can't collect rewards fast); 🏆 a ranked one costs 4th's trophies. One
   transaction, so a second tap can't give it up twice. */
async function wbForfeit(db, uid, body, now) {
  const { runId } = body;
  if (!isRunId(runId)) throw new HttpError(400, "Missing match.");
  const runRef = db.collection("warbandRuns").doc(runId), pRef = db.collection("warbandPlayers").doc(uid);
  const dayRef = wbDayRef(db, uid, now), refs = wbRefs(db, uid);
  return db.runTransaction(async (tx) => {
    const [snap, daySnap, wallet, inv, pSnap] = await tx.getAll(runRef, dayRef, refs.wallet, refs.inv, pRef);
    if (!snap.exists || snap.data().uid !== uid) throw new HttpError(404, "That match doesn't exist.");
    if (snap.data().over) throw new HttpError(409, "This match is over.");
    const st = JSON.parse(snap.data().state), me = st.players[0], ranked = snap.data().ranked === true;
    me.alive = false; me.place = W.PLAYERS; st.over = true;
    const used = Math.max(0, daySnap.exists ? daySnap.data().count || 0 : 0), pays = [];
    const pData = pSnap.exists ? pSnap.data() : {}, before = W.rankFor(pData.rank, W.seasonOf(dayKeyFor(now))).rank;
    // 🏆 ranked: 4th's trophies (and if a new season began meanwhile, the old one's prize is paid first — the only pay here)
    const step = ranked ? wbRankStep(pData, now, W.PLAYERS, pays) : null;
    if (pays.length) wbPayWrites(tx, now, refs, { wallet, inv }, pays);
    tx.set(dayRef, { uid, count: used + 1, updatedAt: now }, { merge: true });
    const rankOut = step ? { before: before.rp, rank: step.rank, change: step.rank.rp - before.rp, ...(step.ended ? { ended: step.ended } : {}) } : null;
    tx.set(pRef, { active: null, last: { runId, place: W.PLAYERS, at: now, reward: null, ranked, forfeit: true, ...(step ? { rp: step.rank.rp } : {}) },
      ...(step ? { rank: step.rank, ...(step.ended ? { lastSeason: { ...step.ended, at: now }, ...wbMetaFields(step.meta) } : {}), ...wbBestEver(pData, step) } : {}), updatedAt: now }, { merge: true });
    tx.update(runRef, { state: JSON.stringify(st), over: true, place: W.PLAYERS, reward: null, forfeit: true, updatedAt: now });
    return wbView(runId, st, { over: true, forfeit: true, ranked, place: W.PLAYERS, reward: null, today: used + 1, ...(rankOut ? { rankResult: rankOut } : {}), ...(step ? { meta: step.meta } : {}) });
  });
}

async function wbRound(db, uid, body, now) {
  const { runId } = body;
  if (!isRunId(runId)) throw new HttpError(400, "Missing match.");
  if (!Number.isInteger(body.round)) throw new HttpError(400, "Which round?");
  const actions = wbCleanActions(body.actions);
  const runRef = db.collection("warbandRuns").doc(runId), pRef = db.collection("warbandPlayers").doc(uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(runRef);
    if (!snap.exists || snap.data().uid !== uid) throw new HttpError(404, "That match doesn't exist.");
    if (snap.data().over) throw new HttpError(409, "This match is over.");
    const st = JSON.parse(snap.data().state), cat = wbCatalog();
    if (st.v !== W.VERSION) throw new HttpError(409, "Warband's been updated — start a new match.");
    if (st.round !== body.round) throw new HttpError(409, "That round's been played already.");
    actions.forEach((a, i) => {
      try { W.planAction(cat, st, 0, a); } catch (e) { throw new HttpError(400, `Move ${i + 1}: ${e.message}`); }
    });
    const res = W.endRound(cat, st, wbRoundKey(runId));
    const me = st.players[0];
    // 🎁 the match is over: its reward — less after today's first W.FULL_PAY, times your trophies' (read first: a transaction
    // reads before it writes); 🎖️ medals by your place, and a chest (🗃️ 1st, 📦 the rest — the day's first W.CHESTS_A_DAY), opened now
    let reward = null, today = null, pay = null, rankOut = null, got = null, meta = null, chestsNow = null, quests = null, questsDone = null;
    const ranked = snap.data().ranked === true;
    if (st.over) {
      const dayRef = wbDayRef(db, uid, now), refs = wbRefs(db, uid);
      const [daySnap, wallet, inv, pSnap] = await tx.getAll(dayRef, refs.wallet, refs.inv, pRef);
      const used = Math.max(0, daySnap.exists ? daySnap.data().count || 0 : 0), pays = [];
      // 🏆 your tier as the match ended (before a ranked one moves it) sets the multiplier
      const pData = pSnap.exists ? pSnap.data() : {}, before = W.rankFor(pData.rank, W.seasonOf(dayKeyFor(now))).rank, tier = W.tierOf(before.rp);
      reward = W.rewardFor(me.place, used, tier); pays.push(reward);
      pay = { pct: W.payPct(used), tier, tierPct: W.tierPay(tier) };
      // 🏆 a trophy match: your trophies move by your place (and if a new season began meanwhile, the old one's road is given first)
      const step = ranked ? wbRankStep(pData, now, me.place, pays) : null;
      meta = step ? step.meta : W.metaOf(pData);
      const chests = Math.max(0, daySnap.exists ? daySnap.data().chests || 0 : 0), chest = W.chestFor(me.place, chests);
      got = W.grant(meta, { medals: W.medalsFor(me.place, used), chest }, wbRandom());
      pays.push(got); // (🍀 the chest's luck — 🎟️ 🪙 💗 🧰 — paid with the rest)
      W.statsAfter(meta, st, step ? step.rank.rp : null); // 🏅 (the chest's counted as it opens)
      quests = W.questsOf(pData.q, dayKeyFor(now)); questsDone = W.bumpQuests(quests, W.questCounts(st, { ranked, chest })); // 📜 (a match played to its end)
      wbPayWrites(tx, now, refs, { wallet, inv }, pays);
      tx.set(dayRef, { uid, count: used + 1, ...(chest ? { chests: chests + 1 } : {}), updatedAt: now }, { merge: true });
      chestsNow = chests + (chest ? 1 : 0);
      today = used + 1;
      if (step) rankOut = { before: before.rp, rank: step.rank, change: step.rank.rp - before.rp, ...(step.ended ? { ended: step.ended } : {}) };
      tx.set(pRef, { active: null, last: { runId, place: me.place, at: now, reward, ranked, got: W.gotText(got), ...(step ? { rp: step.rank.rp } : {}) },
        ...(step ? { rank: step.rank, ...(step.ended ? { lastSeason: { ...step.ended, at: now } } : {}), ...wbBestEver(pData, step) } : {}), ...wbMetaFields(meta), q: quests, updatedAt: now }, { merge: true });
    }
    tx.update(runRef, { state: JSON.stringify(st), round: st.round, over: st.over, ...(st.over ? { place: me.place, reward } : {}), updatedAt: now });
    return wbView(runId, st, { results: res.results, over: st.over, ranked, place: st.over ? me.place : null, ...(st.over ? { reward, today, pay, got, meta, chests: chestsNow, quests, questsDone, ...(rankOut ? { rankResult: rankOut } : {}) } : {}) });
  });
}

async function wbGet(db, uid, now) {
  const rk = await wbRankNow(db, uid, now); // 🏆 (a new month: a new season — and the old one's prize, paid once)
  const [pSnap, today, chests] = await Promise.all([db.collection("warbandPlayers").doc(uid).get(), wbToday(db, uid, now), wbChestsToday(db, uid, now)]);
  const ranks = { rank: rk.rank, lastSeason: rk.lastSeason, meta: rk.meta, chests, quests: W.questsOf(pSnap.exists ? pSnap.data().q : null, dayKeyFor(now)), ...(rk.ended ? { seasonEnded: rk.ended } : {}) };
  const active = pSnap.exists ? pSnap.data().active : null;
  // (the units, even with no match: for 📖 the troop book)
  if (!isRunId(active)) return { ok: true, runId: null, match: null, today, ...ranks, cat: wbCatalog(), last: pSnap.exists ? pSnap.data().last || null : null };
  const r = await db.collection("warbandRuns").doc(active).get();
  if (!r.exists || r.data().uid !== uid || r.data().over) return { ok: true, runId: null, match: null, today, ...ranks, cat: wbCatalog() };
  const st = JSON.parse(r.data().state);
  if (st.v !== W.VERSION) return { ok: true, runId: null, match: null, today, ...ranks, cat: wbCatalog(), outdated: true }; // (from before an update: a new one starts)
  return wbView(active, st, { cat: wbCatalog(), today, ranked: r.data().ranked === true, ...ranks });
}

/* 👑 your commanders (wbCmd: the one you play with · wbUpgrade: one a level up, for its shards and 🎖️ medals) and
   🛣️ the Glory Road (wbRoad: claim one reward, by its trophy count — or all you can). Each in one transaction with
   your trophies made current (a new season first gives the old road's leftovers), so nothing pays twice. 📜 Your quests
   come too (change(meta, rank, quests)) — 👑 a level up counts; wbQuest claims one. */
const isCmdKey = (k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(W.COMMANDERS, k);
async function wbMetaAction(db, uid, body, now, change) {
  const pRef = db.collection("warbandPlayers").doc(uid), refs = wbRefs(db, uid);
  return db.runTransaction(async (tx) => {
    const [pSnap, wallet, inv] = await tx.getAll(pRef, refs.wallet, refs.inv);
    const pData = pSnap.exists ? pSnap.data() : {}, pay = [];
    const step = wbRankStep(pData, now, null, pay), quests = W.questsOf(pData.q, dayKeyFor(now));
    const out = change(step.meta, step.rank, quests) || {};
    if (out.got) pay.push(out.got);
    wbPayWrites(tx, now, refs, { wallet, inv }, pay);
    const achN = W.achScore(step.meta); // (achAt: when your 🏅 count last went up — the board's "who got there first")
    tx.set(pRef, { rank: step.rank, ...(step.ended ? { lastSeason: { ...step.ended, at: now } } : {}), ...wbBestEver(pData, step), ...wbMetaFields(step.meta), ...(achN !== pData.achN ? { achAt: now } : {}), q: quests, updatedAt: now }, { merge: true });
    return { ok: true, rank: step.rank, meta: step.meta, quests, ...(step.ended ? { seasonEnded: step.ended } : {}), ...out };
  });
}
function wbCmd(db, uid, body, now) {
  if (!isCmdKey(body.k)) throw new HttpError(400, "Which commander?");
  return wbMetaAction(db, uid, body, now, (meta) => {
    if (!meta.cmds[body.k]) throw new HttpError(400, "You don't have that commander yet.");
    meta.pick = body.k;
  });
}
function wbUpgrade(db, uid, body, now) {
  if (!isCmdKey(body.k)) throw new HttpError(400, "Which commander?");
  return wbMetaAction(db, uid, body, now, (meta, rank, quests) => {
    try { W.upgradeCmd(meta, body.k); } catch (e) { throw new HttpError(400, e.message); }
    return { level: meta.cmds[body.k].lv, questsDone: W.bumpQuests(quests, { cmdup: 1 }) };
  });
}
function wbRoad(db, uid, body, now) {
  const all = body.all === true, at = Number.isInteger(body.at) ? body.at : null;
  if (!all && !W.roadFor(W.seasonOf(dayKeyFor(now))).some(x => x.at === at)) throw new HttpError(400, "Which reward?"); // (📅 this season's road)
  return wbMetaAction(db, uid, body, now, (meta, rank) => {
    const ready = W.roadReady(meta, rank), ats = all ? ready : ready.filter(a => a === at);
    if (!ats.length) throw new HttpError(409, all ? "Nothing to claim yet." : "That one isn't yours to claim (not reached yet, or claimed already).");
    const got = W.claimRoad(meta, rank, ats, wbRandom());
    return { got, claimed: ats };
  });
}

// 📜 a quest's reward (kind "d" daily / "w" weekly; i 0–4, or "all": the chest for all 5)
function wbQuest(db, uid, body, now) {
  const kind = body.kind === "d" || body.kind === "w" ? body.kind : null, i = body.i === "all" ? "all" : Number.isInteger(body.i) ? body.i : null;
  if (!kind || i === null) throw new HttpError(400, "Which quest?");
  return wbMetaAction(db, uid, body, now, (meta, rank, quests) => {
    let got;
    try { got = W.claimQuest(meta, quests, kind, i, wbRandom()); } catch (e) { throw new HttpError(409, e.message); }
    return { got };
  });
}

/* 🏪 a buy in the shop (W.shopBuy: today's deal, or ⚜️ Crests for a commander's shards, the commander, a 🎨 skin) ·
   🎨 a skin on (or off) · 🏅 an achievement's next tier (or "all") — each in the transaction the rest of your collection
   is in, so nothing's bought or paid twice */
function wbShop(db, uid, body, now) {
  const req = {};
  if (typeof body.deal === "string") req.deal = body.deal;
  else if (isCmdKey(body.shards)) req.shards = body.shards;
  else if (isCmdKey(body.cmd)) req.cmd = body.cmd;
  else if (isCmdKey(body.skin) && typeof body.s === "string") { req.skin = body.skin; req.s = body.s; }
  else throw new HttpError(400, "What would you like?");
  return wbMetaAction(db, uid, body, now, (meta) => {
    let got;
    try { got = W.shopBuy(meta, req, dayKeyFor(now), wbRandom()); } catch (e) { throw new HttpError(409, e.message); }
    return { got };
  });
}
function wbWear(db, uid, body, now) {
  if (!isCmdKey(body.k)) throw new HttpError(400, "Which commander?");
  const s = body.s == null || body.s === "" ? null : body.s;
  if (s !== null && (typeof s !== "string" || !Object.prototype.hasOwnProperty.call(W.SKINS, s))) throw new HttpError(400, "Which skin?");
  return wbMetaAction(db, uid, body, now, (meta) => {
    try { return { wearing: W.wearSkin(meta, body.k, s) }; } catch (e) { throw new HttpError(409, e.message); }
  });
}
function wbAch(db, uid, body, now) {
  const id = body.id === "all" ? "all" : W.achDef(body.id) ? body.id : null;
  if (!id) throw new HttpError(400, "Which achievement?");
  return wbMetaAction(db, uid, body, now, (meta) => {
    let got;
    try { got = W.claimAch(meta, id, wbRandom()); } catch (e) { throw new HttpError(409, e.message); }
    return { got };
  });
}

/* 🥇 Warband's leaders (wbBoard { which }) — signed-in callers only, so each row has its uid (a tap opens their profile, like
   the other boards), how they look (their 🧍 character, name effect, border, picture — playerLooks) and the 👑 commander they
   play with:
   - "season" (the default): 🏆 this season — everyone who's played a trophy match this month, by trophies (then fewer matches
     played, then who got there first). Read from the top WB_BOARD_SCAN by trophies (those from an older season are left out:
     their trophies are from then).
   - "last": ⏮ last season, as it ended (2026-12-30, the user: "show the previous seasons one also") — from what each player
     keeps: their rank still in it (not played since), or lastSeason (it rolled over when they came back); the top
     WB_BOARD_SCAN of each, by trophies. No older seasons (nothing keeps them).
   - "ach": 🏅 achievements — the most tiers claimed (achN, then who got there first: achAt); equal counts share a place.
   Names saved with each match, or their profile's. */
const WB_BOARD_SIZE = 50, WB_BOARD_SCAN = 400, WB_BOARDS = ["season", "last", "ach"];
const prevSeason = (season) => { const [y, m] = season.split("-").map(Number), t = y * 12 + m - 2; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`; };
const wbCmdOfDoc = (x) => {
  const pick = isCmdKey(x.pick) ? x.pick : null, lv = pick && x.cmds && x.cmds[pick] ? Math.max(1, Math.floor(Number(x.cmds[pick].lv) || 1)) : 1;
  return pick ? { k: pick, lv, ...(x.wear && typeof x.wear[pick] === "string" && Object.prototype.hasOwnProperty.call(W.SKINS, x.wear[pick]) ? { sk: x.wear[pick] } : {}) } : null; // (🎨 the skin it wears)
};
async function wbBoard(db, uid, body, now) {
  const which = body && WB_BOARDS.includes(body.which) ? body.which : "season";
  const current = W.seasonOf(dayKeyFor(now)), season = which === "last" ? prevSeason(current) : current;
  const col = db.collection("warbandPlayers"), rows = [];
  const row = (d, extra) => { const x = d.data(); return { uid: d.id, name: typeof x.name === "string" ? x.name : "", at: Number(x.updatedAt) || 0, cmd: wbCmdOfDoc(x), ...extra }; };
  const ofRank = (r) => { const rp = Math.max(0, Math.floor(Number(r.rp) || 0)); return { rp, tier: W.tierOf(rp), played: Math.floor(Number(r.played) || 0) }; };
  if (which === "ach") {
    const snap = await col.orderBy("achN", "desc").limit(WB_BOARD_SCAN).get();
    snap.docs.forEach(d => { const n = Math.floor(Number(d.data().achN) || 0); if (n > 0) rows.push(row(d, { ach: n, at: Number(d.data().achAt) || Number(d.data().updatedAt) || 0 })); });
    rows.sort((a, b) => b.ach - a.ach || a.at - b.at || (a.uid < b.uid ? -1 : 1));
    rows.forEach((r, i) => { r.place = i && rows[i - 1].ach === r.ach ? rows[i - 1].place : i + 1; });
  } else {
    const [byRank, byLast] = await Promise.all([
      col.orderBy("rank.rp", "desc").limit(WB_BOARD_SCAN).get(),
      which === "last" ? col.orderBy("lastSeason.rp", "desc").limit(WB_BOARD_SCAN).get() : null
    ]);
    const seen = new Set();
    byRank.docs.forEach(d => { const r = d.data().rank; if (!r || r.season !== season || !(r.played > 0)) return; seen.add(d.id); rows.push(row(d, ofRank(r))); });
    if (byLast) byLast.docs.forEach(d => { const r = d.data().lastSeason; if (seen.has(d.id) || !r || r.season !== season || !(r.played > 0)) return; seen.add(d.id); rows.push(row(d, { ...ofRank(r), at: Number(r.at) || 0 })); });
    rows.sort((a, b) => b.rp - a.rp || a.played - b.played || a.at - b.at || (a.uid < b.uid ? -1 : 1));
    rows.forEach((r, i) => { r.place = i + 1; });
  }
  const top = rows.slice(0, WB_BOARD_SIZE);
  await Promise.all(top.filter(r => !r.name).map(async r => { r.name = await playerName(db, r.uid); }));
  const mine = rows.find(r => r.uid === uid);
  const [rk, looks] = await Promise.all([wbRankNow(db, uid, now), playerLooks(db, top.map(r => r.uid), now)]);
  const you = { place: mine ? mine.place : null, rank: rk.rank };
  if (which === "last") { const L = rk.lastSeason && rk.lastSeason.season === season ? rk.lastSeason : null; you.last = L ? { rp: Math.max(0, Math.floor(Number(L.rp) || 0)), top: Math.max(0, Math.floor(Number(L.top) || 0)), played: Math.floor(Number(L.played) || 0) } : null; }
  if (which === "ach") { you.ach = W.achScore(rk.meta); if (!you.place && you.ach > 0) you.place = (await col.where("achN", ">", you.ach).count().get()).data().count + 1; }
  return {
    ok: true, which, season, size: rows.length, ...(which === "ach" ? { of: W.ACH_MAX } : {}),
    top: top.map(r => {
      const L = looks[r.uid] || {};
      return { place: r.place, uid: r.uid, name: r.name.slice(0, 40), ...(which === "ach" ? { ach: r.ach } : { rp: r.rp, tier: r.tier, played: r.played }), cmd: r.cmd, nameFx: L.fx || "", avatar: L.avatar || "", border: L.border || null, outfit: L.outfit || null, ...(r.uid === uid ? { me: true } : {}) };
    }),
    you
  };
}

/* 🏆 the other games' boards (2026-12-18): one number each, kept beside the player's game as it's saved —
   the board is the top of it, your place is how many have more (+1), so equal scores share a place. */
const GAME_BOARD_SIZE = 50;
const GAME_BOARDS = {
  gk: { col: "gkPlayers", field: "gkScore", row: (x) => ({ stars: Math.max(0, x.stars | 0), cleared: Math.max(0, x.cleared | 0) }), counts: (r) => r.stars > 0 },
  keep: { col: "keepSaves", field: "keepScore", row: (x) => ({ lv: Math.max(1, x.lv | 0), kills: Math.max(0, x.kills | 0) }), counts: (r) => r.lv > 1 || r.kills > 0 }
};
const boardScore = (x, B) => { const v = Number(x && x[B.field]); return Number.isFinite(v) && v > 0 ? v : 0; };
async function boardPlace(db, B, data) {
  const score = boardScore(data, B);
  if (!data || !score || !B.counts(B.row(data))) return null;
  const higher = await db.collection(B.col).where(B.field, ">", score).count().get();
  return higher.data().count + 1;
}
async function gameBoard(db, uid, body) {
  const B = Object.prototype.hasOwnProperty.call(GAME_BOARDS, body.game) ? GAME_BOARDS[body.game] : null;
  if (!B) throw new HttpError(400, "Which game?");
  const [snap, mine] = await Promise.all([db.collection(B.col).orderBy(B.field, "desc").limit(GAME_BOARD_SIZE).get(), db.collection(B.col).doc(uid).get()]);
  const rows = snap.docs.map(d => ({ uid: d.id, score: boardScore(d.data(), B), ...B.row(d.data()) })).filter(r => r.score > 0 && B.counts(r));
  rows.forEach((r, i) => { r.place = i && rows[i - 1].score === r.score ? rows[i - 1].place : i + 1; });
  const [names, looks] = await Promise.all([Promise.all(rows.map(r => playerName(db, r.uid))), playerLooks(db, rows.map(r => r.uid), Date.now())]);
  const me = mine.exists ? mine.data() : null;
  return {
    ok: true, game: body.game,
    // (each one's look — character, border, name style — for Games' 🏆 Ranks; no uids)
    top: rows.map((r, i) => { const L = looks[r.uid] || {}; const o = { place: r.place, name: names[i], ...B.row(r), nameFx: L.fx || "", avatar: L.avatar || "", border: L.border || null, outfit: L.outfit || null }; if (r.uid === uid) o.me = true; return o; }),
    you: me && B.counts(B.row(me)) ? { place: await boardPlace(db, B, me), ...B.row(me) } : null
  };
}
/* 🔴 what's waiting to be claimed in the big games (2026-12-30, the user: "for those things that have a daily thing to
   claim can u add a sign 1,2 etc... to tell them that they have something to claim") — counted from what each keeps on
   your account, the way the game's own dots count it (nothing's written here):
   ⚔️ Warband: 🛣️ Glory Road rewards reached, 📜 quests done (and the all-5 chests), 🏪 today's free gift, 🏅 achievements;
   🏯 Gatekeepers: 📜 missions done (and the all-done chests), 🧰 chests, 🛒 today's free gift, 🏆 achievements;
   🏰 The Keep: ☀️ daily quests done, 📅 the week's contract, 🐾 codex steps, 🌟 the big rewards, 🏆 achievement tiers.
   A game you've never opened: null. */
function wbClaims(d, now) {
  const day = dayKeyFor(now), step = wbRankStep(d, now, null, []), q = W.questsOf(d.q, day);
  const road = W.roadOf(step.meta, step.rank).filter(x => x.reached && !x.got).length, quests = W.questsReady(q);
  const gift = W.shopGiftReady(step.meta, day) ? 1 : 0, ach = W.achReady(step.meta);
  return { n: road + quests + gift + ach, road, quests, gift, ach };
}
function gkClaims(raw, now) {
  const me = GK.view(GK.rollQuests(GK.cleanAccount(raw), now));
  const missions = ["d", "w"].reduce((t, kind) => { const Q = me.q && me.q[kind]; if (!Q) return t; return t + GK.missionsFor(kind, Q.key).filter((m, i) => !Q.c[i] && Q.p[i] >= m.n).length + (Q.c.every(Boolean) && !Q.all ? 1 : 0); }, 0);
  const chests = (me.chests || []).length, gift = GK.giftReady(me, now) ? 1 : 0, ach = GK.achView(me).filter(a => a.ready).length;
  return { n: missions + chests + gift + ach, missions, chests, gift, ach };
}
function keepClaims(save, claimed, paid, now) {
  const Qs = KQ.clean(save.quests), day = KQ.bonusKey("day", now), S0 = Qs.daily && Qs.daily.day === day ? Qs.daily : { n: {}, paid: {} }, w = KQ.weekly(now);
  const daily = KQ.dailies(day).filter(q => !S0.paid[q.id] && (S0.n[q.id] || 0) >= q.n).length;
  const week = Qs.week && Qs.week.wk === w.wk && !Qs.week.paid && Qs.week.n >= w.c.n ? 1 : 0;
  const kills = (Qs.codex && Qs.codex.kills) || {}, cpaid = (Qs.codex && Qs.codex.paid) || {};
  const codex = Object.keys(kills).filter(k => KQ.codexKinds().includes(k)).reduce((n, k) => n + Math.max(0, KQ.codexTiers(kills[k] || 0) - (cpaid[k] || 0)), 0);
  const bonus = ["day", "week"].filter(which => KQ.bonusReady(save, which, now) && paid[which] !== KQ.bonusKey(which, now)).length;
  const prog = D.keepAchProgress(save), ach = D.KEEP_ACH.reduce((n, a) => n + Math.max(0, prog[a.id].tiers - D.keepAchClaimedOf(claimed, a)), 0);
  return { n: daily + week + codex + bonus + ach, daily, week, codex, bonus, ach };
}
async function gamesClaims(db, uid, now) {
  const [wb, gk, keep, keepAch, keepBonus] = await Promise.all(["warbandPlayers", "gkPlayers", "keepSaves", "keepAch", "keepBonus"].map(c => db.collection(c).doc(uid).get()));
  const tryIt = (f) => { try { return f(); } catch (e) { console.warn("gamesClaims:", e.message); return null; } };
  let gkRaw = null, save = null;
  if (gk.exists) { try { gkRaw = JSON.parse(gk.data().data); } catch (e) { gkRaw = null; } }
  if (keep.exists && typeof keep.data().json === "string") { try { save = JSON.parse(keep.data().json); } catch (e) { save = null; } }
  const kb = keepBonus.exists ? keepBonus.data() : {};
  return {
    ok: true,
    wb: wb.exists ? tryIt(() => wbClaims(wb.data(), now)) : null,
    gk: gkRaw ? tryIt(() => gkClaims(gkRaw, now)) : null,
    keep: save && typeof save === "object" && save.cls ? tryIt(() => keepClaims(save, (keepAch.exists && keepAch.data().claimed) || {}, { day: typeof kb.day === "string" ? kb.day : null, week: typeof kb.week === "string" ? kb.week : null }, now)) : null
  };
}
async function gamesProfile(db, uid, body, now) {
  const who = body.uid == null ? uid : body.uid;
  if (typeof who !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(who)) throw new HttpError(400, "Whose?");
  const own = who === uid;
  const [wb, gk, keep, keepAch] = await Promise.all([
    db.collection("warbandPlayers").doc(who).get(), db.collection("gkPlayers").doc(who).get(), db.collection("keepSaves").doc(who).get(),
    own ? db.collection("keepAch").doc(who).get() : null
  ]);
  const ranks = { wb: null, gk: null, keep: null };
  // ⚔️ (2026-12-31, the user: "for warband players profile will show the max rating of warband and the current one"):
  // 🏆 trophies this season (rp; top: this season's most) and `best`, the most they've ever had — 🏔️ Summit's count (st.top),
  // last season's and this one's. Shown from their first trophy match on — still there when a new season puts them at 0.
  if (wb.exists) {
    const d = wb.data(), { rank: r, ended } = W.rankFor(d.rank, W.seasonOf(dayKeyFor(now))), st = W.metaOf(d).st || {};
    const best = Math.max(W.rpOf(st.top), r.top, ended ? ended.top : 0, d.lastSeason ? W.rpOf(d.lastSeason.top) : 0);
    if (r.played > 0 || r.rp > 0 || best > 0) ranks.wb = { rp: r.rp, top: r.top, played: r.played, season: r.season, best };
  }
  // 🏅 their Warband achievements (2026-12-30, the user: "add an achievement tab … in the home page" — anyone's profile, yours
  // too): the 7 and each 👑 mastery they've begun, as they stand (claimed in Warband — shown here, never paid here)
  let wbAch = null;
  if (wb.exists) {
    const m = W.metaOf(wb.data()), list = W.achList(m).filter(x => !x.A.k || x.n > 0 || x.got > 0);
    if (list.some(x => x.n > 0 || x.got > 0)) {
      wbAch = list.map(x => { const T = x.A.tiers, top = T[T.length - 1][0];
        return { id: x.id, icon: x.A.icon, name: x.A.name, desc: x.A.text(x.next ? x.next[0] : top), have: x.n, claimed: x.got, of: T.length, next: x.next ? x.next[0] : null, ready: x.ready }; });
      ranks.wbAch = { got: W.achScore(m), of: W.ACH_MAX };
    }
  }
  if (gk.exists) { const row = GAME_BOARDS.gk.row(gk.data()); if (GAME_BOARDS.gk.counts(row)) ranks.gk = { ...row, of: GK.STAGES.length * 3, stages: GK.STAGES.length, place: await boardPlace(db, GAME_BOARDS.gk, gk.data()) }; }
  if (keep.exists) { const row = GAME_BOARDS.keep.row(keep.data()); if (GAME_BOARDS.keep.counts(row)) ranks.keep = { ...row, cap: D.HERO.cap, place: await boardPlace(db, GAME_BOARDS.keep, keep.data()) }; }
  const out = { ok: true, ranks, wbAch };
  if (own) {
    // 🏆 the games' own achievements, as they stand (claimed in the games — shown here, never paid here)
    let gkAcct = null, save = null;
    if (gk.exists) { try { gkAcct = GK.cleanAccount(JSON.parse(gk.data().data)); } catch (e) { gkAcct = null; } }
    if (keep.exists) { try { save = JSON.parse(keep.data().json); } catch (e) { save = null; } }
    const claimedKeep = keepAch && keepAch.exists ? keepAch.data().claimed : {};
    out.ach = {
      gk: gkAcct && gkAcct.starter ? GK.achView(gkAcct).map(a => { const X = GK.ACHIEVEMENTS.find(x => x.k === a.k); const top = X.goals[X.goals.length - 1];
        return { id: a.k, icon: X.icon, name: X.name, desc: X.text(a.tier >= X.goals.length ? top : a.goal), have: a.have, claimed: a.tier, of: X.goals.length, next: a.tier >= X.goals.length ? null : a.goal, ready: a.ready }; }) : null,
      keep: save ? (() => { const prog = D.keepAchProgress(save); return D.KEEP_ACH.map(a => { const p = prog[a.id], c = D.keepAchClaimedOf(claimedKeep, a);
        return { id: a.id, icon: a.icon, name: a.name, desc: a.desc, have: p.have, claimed: c, of: p.of, next: c >= p.of ? null : a.targets[c], ready: p.tiers > c }; }); })() : null
    };
  }
  return out;
}

let adminGames = null; // (🎮 made on first use)
let gameNews = null; // (📰 Game news, made on first use)
const news = () => gameNews || (gameNews = makeGameNews(HttpError));
let monthPlan = null; // (🗓️ the month's plan, made on first use)
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  // Lets the browser skip the permission check before every move (2 h).
  res.setHeader("Access-Control-Max-Age", "7200");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Method not allowed" }); return; }

  // Plain-text bodies (see the top) arrive as a string.
  let body = req.body || {};
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const now = Date.now();
  try {
    const admin = getFirebaseAdmin();
    const db = admin.firestore();
    let result;
    switch (body.action) {
      case "ping": loadUnits(); await verifyCaller(admin, req, false, body); result = { ok: true }; break;
      case "runStart": result = await runStart(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "runAnswer": result = await runAnswer(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "runPeek": result = runPeek(await verifyCaller(admin, req, true, body), body, now); break;
      case "leaderboard": result = await leaderboard(db, await verifyCaller(admin, req, false, body), now); break;
      case "wbStart": result = await wbStart(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbRound": result = await wbRound(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbForfeit": result = await wbForfeit(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbGet": result = await wbGet(db, await verifyCaller(admin, req, true, body), now); break;
      case "wbBoard": result = await wbBoard(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbCmd": result = await wbCmd(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbUpgrade": result = await wbUpgrade(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbRoad": result = await wbRoad(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbQuest": result = await wbQuest(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbShop": result = await wbShop(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbWear": result = await wbWear(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "wbAch": result = await wbAch(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "gameBoard": result = await gameBoard(db, await verifyCaller(admin, req, true, body), body); break;
      case "gamesProfile": result = await gamesProfile(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "gamesClaims": result = await gamesClaims(db, await verifyCaller(admin, req, true, body), now); break;
      case "gameNews": result = await news().list(db, now); break; // 📰 for everyone, signed in or not
      case "monthPlan": result = await (monthPlan || (monthPlan = makeMonthPlan(HttpError))).current(db, now); break; // 🗓️ for everyone too (📖 Guide)
      default:
        if (GAME_NEWS_ADMIN.includes(body.action)) {
          const caller = await verifyCaller(admin, req, true, body);
          if (caller !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
          result = body.action === "adminGameNewsPost" ? await news().post(db, caller, body, now) : await news().del(db, body);
          break;
        }
        if (MONTH_PLAN_ADMIN.includes(body.action)) {
          const caller = await verifyCaller(admin, req, true, body);
          if (caller !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
          const M = monthPlan || (monthPlan = makeMonthPlan(HttpError));
          result = body.action === "adminMonthPlanGet" ? await M.get(db, body, now) : body.action === "adminMonthPlanSave" ? await M.save(db, caller, body, now)
            : body.action === "adminMonthPlanSend" ? await M.sendNow(db, body, now) : await M.del(db, body, now);
          break;
        }
        if (ADMIN_GAME_ACTIONS.includes(body.action)) {
          const caller = await verifyCaller(admin, req, true, body);
          if (caller !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
          const A = adminGames || (adminGames = makeAdminGames(HttpError));
          result = body.action === "adminGameView" ? await A.view(db, body) : body.action === "adminGameGive" ? await A.give(db, caller, body, now) : await A.cancelKeep(db, body, now);
          break;
        }
        if (GK_ACTIONS.includes(body.action)) { result = await gkAction(body.action, db, await verifyCaller(admin, req, true, body), body, now, { HttpError, assertNotBanned }); break; }
        throw new HttpError(400, "Unknown action.");
    }
    res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("games failed:", e);
    res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong — try again." : e.message });
  }
};

// For tests.
module.exports._internals = { weekOf, weekEndsAt, weeksBefore, finalizeWeek, rescoreWeek, WEEKLY_PRIZES, saveRecord, allRecords, memDeckFor,
  resetMemKey: () => { memKey = null; }, resetGameNews: () => { if (gameNews) gameNews.resetCache(); }, resetMonthPlan: () => { monthPlan = null; },
  resetRecordCache: () => { recordsCache = null; for (const k in recordSeen) delete recordSeen[k]; } };
