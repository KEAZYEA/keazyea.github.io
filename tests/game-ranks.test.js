/* 🏆 The other games' ranks and achievements (2026-12-18):
   - 🏯 Gatekeepers ranked by ★ earned, then stages cleared; 🏰 The Keep by your hero's level, then monsters beaten —
     one score each, kept beside the game as it's saved (gkPlayers.gkScore / keepSaves.keepScore), a 🏆 top 50
     (api/games.js gameBoard) where equal scores share a place, and your place
   - 🎮 gamesProfile: a player's ranks (Warband's tier too), and for your own, The Keep's and Gatekeepers' achievements
     as they stand (shown, never paid there)
   - ⚔️ Warband in the site's achievements: wins, top-2 finishes and the best ranked tier (api/progress.js), with their
     Mythic exclusives
   On an in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const GK = require("../gatekeepers-core.js");
const D = require("../dungeon-core.js");
const P = require("../progress-core.js");
const W = require("../warband-core.js");
const { ADMIN_UID } = require("../api/_lib.js");

const games = (body, token = "player-token") => call("games.js", { token, body });
const progress = (body, token = "player-token") => call("progress.js", { token, body });
// a Gatekeepers account with these stages' ★ (an older save: no score beside it yet)
function gkAccount(stars) { const p = GK.newAccount(); p.starter = GK.STARTERS[0]; p.stars = { ...stars }; return { data: JSON.stringify(p), updatedAt: 1 }; }
const keepSaveOf = (lv, kills) => ({ t: 1, hero: { lv, xp: 0 }, stats: { kills } });

describe("🏆 🏯 Gatekeepers and 🏰 The Keep: a board each, and your place", () => {
    let db;
    beforeEach(() => {
        db = memoryFirestore(); state.db = db;
        ["player1", "player2", ADMIN_UID].forEach(u => db._data.set("users/" + u, { name: u }));
        db._data.set("publicProfiles/player1", { name: "Mo" }); db._data.set("publicProfiles/player2", { name: "Ana" }); db._data.set("publicProfiles/" + ADMIN_UID, { name: "Ezra" });
    });

    test("🏯 the score's kept beside the account as it's saved — and an account from before it gets one when it's opened", async () => {
        db._data.set("gkPlayers/player1", gkAccount({ 1: 3, 2: 2, 3: 1 }));
        const g = await games({ action: "gkGet" });
        assert.equal(g.status, 200, JSON.stringify(g.body));
        const d = db._data.get("gkPlayers/player1");
        assert.deepEqual([d.stars, d.cleared, d.gkScore], [6, 3, 603], "★ 6, 3 stages: 6 × 100 + 3");
        // saved through a move (any of them): the score goes with it
        const fresh = await games({ action: "gkPick", k: GK.STARTERS[1] }, "player2-token");
        assert.equal(fresh.status, 200);
        assert.deepEqual([db._data.get("gkPlayers/player2").stars, db._data.get("gkPlayers/player2").gkScore], [0, 0]);
    });

    test("🏯 the board: most ★ first, stages cleared breaking ties, equal scores share a place; no ★ — not on it; your place", async () => {
        db._data.set("gkPlayers/player1", { ...gkAccount({ 1: 3, 2: 3 }), stars: 6, cleared: 2, gkScore: 602 });
        db._data.set("gkPlayers/player2", { ...gkAccount({ 1: 2, 2: 2, 3: 2 }), stars: 6, cleared: 3, gkScore: 603 });
        db._data.set("gkPlayers/" + ADMIN_UID, { ...gkAccount({ 1: 3, 2: 3 }), stars: 6, cleared: 2, gkScore: 602 });
        db._data.set("gkPlayers/nobody", { ...gkAccount({}), stars: 0, cleared: 0, gkScore: 0 });
        const r = await games({ action: "gameBoard", game: "gk" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.top.map(x => [x.place, x.stars, x.cleared]), [[1, 6, 3], [2, 6, 2], [2, 6, 2]], "6★ in 3 stages beats 6★ in 2; equal scores: the same place");
        assert.deepEqual(r.body.top.slice(1).map(x => x.name).sort(), ["Ezra", "Mo"]);
        assert.equal(r.body.top[0].name, "Ana");
        assert.deepEqual(r.body.top.filter(x => x.me).map(x => x.name), ["Mo"], "you're marked");
        assert.deepEqual(r.body.you, { place: 2, stars: 6, cleared: 2 });
        assert.ok(!JSON.stringify(r.body).includes("player2"), "no uids sent");
        // not on it yet
        const none = await games({ action: "gameBoard", game: "gk" }, "admin-token");
        assert.equal(none.body.you.place, 2);
        db._data.delete("gkPlayers/player1");
        assert.equal((await games({ action: "gameBoard", game: "gk" })).body.you, null, "no account: no place");
    });

    test("🏰 the score's kept with each save: level, then monsters beaten (the level capped at the hero's cap)", async () => {
        let r = await progress({ action: "keepSave", save: keepSaveOf(12, 340) });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        let d = db._data.get("keepSaves/player1");
        assert.deepEqual([d.lv, d.kills, d.keepScore], [12, 340, 12 * 10000000 + 340]);
        r = await progress({ action: "keepSave", save: keepSaveOf(99, 5) }, "player2-token");
        d = db._data.get("keepSaves/player2");
        assert.equal(d.lv, D.HERO.cap, "a level past the cap counts as the cap");
        assert.ok(d.keepScore > db._data.get("keepSaves/player1").keepScore);
    });

    test("🏰 the board: highest level first, monsters beaten breaking ties; a hero that's done nothing yet isn't on it", async () => {
        await progress({ action: "keepSave", save: keepSaveOf(12, 340) });
        await progress({ action: "keepSave", save: keepSaveOf(12, 900) }, "player2-token");
        await progress({ action: "keepSave", save: keepSaveOf(1, 0) }, "admin-token");
        const r = await games({ action: "gameBoard", game: "keep" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.top.map(x => [x.place, x.name, x.lv, x.kills]), [[1, "Ana", 12, 900], [2, "Mo", 12, 340]]);
        assert.deepEqual(r.body.you, { place: 2, lv: 12, kills: 340 });
        assert.equal((await games({ action: "gameBoard", game: "keep" }, "admin-token")).body.you, null, "Lv 1, nothing beaten: not ranked yet");
        assert.equal((await games({ action: "gameBoard", game: "nope" })).status, 400);
        assert.equal((await call("games.js", { body: { action: "gameBoard", game: "gk" } })).status, 401, "signed in only");
    });
});

describe("🎮 gamesProfile: a player's ranks, and your games' achievements", () => {
    let db;
    beforeEach(() => {
        db = memoryFirestore(); state.db = db;
        ["player1", "player2"].forEach(u => db._data.set("users/" + u, { name: u }));
    });
    test("ranks: ⚔️ Warband's 🏆 trophies this season, 🏯 ★ and place, 🏰 level and place — yours or anyone's", async () => {
        const season = W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10));
        db._data.set("warbandPlayers/player2", { rank: { season, rp: 480, best: 2, played: 7 } });
        db._data.set("gkPlayers/player2", { ...gkAccount({ 1: 3 }), stars: 3, cleared: 1, gkScore: 301 });
        db._data.set("gkPlayers/player1", { ...gkAccount({ 1: 3, 2: 3 }), stars: 6, cleared: 2, gkScore: 602 });
        await progress({ action: "keepSave", save: keepSaveOf(7, 50) }, "player2-token");
        const r = await games({ action: "gamesProfile", uid: "player2" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.ranks.wb, { rp: 480, top: 480, played: 7, season, best: 480 });
        assert.deepEqual(r.body.ranks.gk, { stars: 3, cleared: 1, of: 180, stages: 60, place: 2 });
        assert.deepEqual(r.body.ranks.keep, { lv: 7, kills: 50, cap: D.HERO.cap, place: 1 });
        assert.equal(r.body.ach, undefined, "someone else's: no achievements");
        const none = await games({ action: "gamesProfile", uid: "nobody" });
        assert.deepEqual(none.body.ranks, { wb: null, gk: null, keep: null });
        assert.equal((await games({ action: "gamesProfile", uid: "../x" })).status, 400);
    });
    test("⚔️ Warband: 🏆 now and 🏆 best ever — the best from 🏔️ Summit's count, last season or this one; still shown at 0 in a new season", async () => {
        const season = W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10));
        const [y, m] = season.split("-").map(Number), before = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
        const wb = async (doc) => { db._data.set("warbandPlayers/player2", doc); return (await games({ action: "gamesProfile", uid: "player2" })).body.ranks.wb; };
        // this season: 300 now, 650 at its top; Summit remembers 1,840 from before
        assert.deepEqual(await wb({ rank: { season, rp: 300, best: 1, top: 650, played: 9 }, st: { top: 1840 } }), { rp: 300, top: 650, played: 9, season, best: 1840 });
        // this season beats everything before
        assert.deepEqual(await wb({ rank: { season, rp: 2100, best: 4, top: 2100, played: 40 }, st: { top: 1840 } }), { rp: 2100, top: 2100, played: 40, season, best: 2100 });
        // a new season, not played yet (their rank still last month's): 0 now, last season's top as the best
        assert.deepEqual(await wb({ rank: { season: before, rp: 900, best: 3, top: 1200, played: 30 } }), { rp: 0, top: 0, played: 0, season, best: 1200 });
        // the season already moved on (lastSeason kept): still there
        assert.deepEqual(await wb({ rank: { season, rp: 0, best: 0, top: 0, played: 0 }, lastSeason: { season: before, top: 1500, rp: 1400, best: 4, played: 50 } }), { rp: 0, top: 0, played: 0, season, best: 1500 });
        // never played a trophy match: nothing to show
        assert.equal(await wb({ medals: 20 }), null);
        assert.equal(await wb({ rank: { season, rp: 0, best: 0, top: 0, played: 0 } }), null);
    });
    test("your own: The Keep's and Gatekeepers' achievements as they stand — claimed tiers, progress, ready — and nothing paid", async () => {
        const p = GK.newAccount(); p.starter = GK.STARTERS[0]; p.stars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 1 }; p.ach = { stages: 1 };
        db._data.set("gkPlayers/player1", { data: JSON.stringify(p), stars: 16, cleared: 6, gkScore: 1606 });
        await progress({ action: "keepSave", save: keepSaveOf(11, 60) });
        db._data.set("keepAch/player1", { claimed: { kills: 2 } });
        db._data.set("tokenWallets/player1", { balance: 5 });
        const r = await games({ action: "gamesProfile" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const gs = r.body.ach.gk.find(a => a.id === "stages"), gstar = r.body.ach.gk.find(a => a.id === "stars");
        assert.deepEqual([gs.claimed, gs.have, gs.next, gs.ready, gs.of], [1, 6, 15, false, 5]);
        assert.deepEqual([gstar.claimed, gstar.have, gstar.next, gstar.ready], [0, 16, 15, true], "★ 16 of 15: ready to claim (in the game)");
        assert.equal(r.body.ach.gk.length, GK.ACHIEVEMENTS.length);
        const kk = r.body.ach.keep.find(a => a.id === "kills"), klv = r.body.ach.keep.find(a => a.id === "lv");
        assert.deepEqual([kk.claimed, kk.have, kk.next, kk.ready], [2, 60, 100, false]);
        assert.deepEqual([klv.claimed, klv.have, klv.ready, klv.next], [0, 11, true, 5]);
        assert.equal(r.body.ach.keep.length, D.KEEP_ACH.length);
        assert.ok(r.body.ach.keep.every(a => a.icon && a.name && a.desc) && r.body.ach.gk.every(a => a.icon && a.name && a.desc));
        assert.equal(db._data.get("tokenWallets/player1").balance, 5, "shown, never paid here");
        assert.deepEqual(db._data.get("keepAch/player1").claimed, { kills: 2 });
        // nothing played: nothing to show
        const fresh = await games({ action: "gamesProfile" }, "player2-token");
        assert.deepEqual(fresh.body.ach, { gk: null, keep: null });
    });
});

describe("⚔️ Warband in the site's achievements (api/progress.js)", () => {
    let db;
    const runs = (places, uid = "player1") => places.forEach((place, i) => db._data.set(`warbandRuns/${uid}_${i}`, { uid, over: true, place, ranked: false, state: "{}" }));
    beforeEach(() => { db = memoryFirestore(); state.db = db; db._data.set("users/player1", { name: "Mo" }); db._data.set("achievementStats/player1", { backfilledAt: 1 }); });

    test("three more achievements, each with its Mythic exclusive (a border or a name no chest has)", () => {
        ["wbWins", "wbTop4", "wbRank"].forEach(id => {
            const a = P.ACHIEVEMENT_BY_ID[id];
            assert.ok(a && a.targets.length === P.TIERS.length, id);
            const ex = P.ACHIEVEMENT_REWARDS[id];
            assert.ok(ex && ex.length && ex.every(x => P.BY_ID[x] && !P.BY_ID[x].chest), id + "'s exclusive");
        });
        assert.deepEqual(P.ACHIEVEMENT_BY_ID.wbRank.targets, [1, 2, 3, 4, 5, 6], "Bronze … Champion");
        const css = require("fs").readFileSync(require("path").join(__dirname, "..", "fx-styles.css"), "utf8");
        ["fx-border-warlord", "fx-border-summit", "fx-name-survivor"].forEach(c => assert.ok(css.includes("." + c + " "), c));
    });

    test("counted from your matches: wins (1st), top 2s (1st–2nd — 4 players since 2026-12-19) — someone else's don't count", async () => {
        runs([1, 1, 2, 4, 5, 8, 3]); runs([1, 1, 1], "player2");
        const r = await progress({ action: "status" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.stats.wbWins, 2);
        assert.equal(r.body.stats.wbTop4, 3, "1st, 1st, 2nd (the id stays wbTop4: claims already made keep counting)");
        assert.equal(r.body.stats.wbRank, 0, "never played ranked");
    });

    test("🏔️ the best tier you've reached: this season's (if you've played it), the last one's, or any before (bestEver)", async () => {
        const status = async () => (await progress({ action: "status" })).body.stats.wbRank;
        db._data.set("warbandPlayers/player1", { rank: { season: "2099-01", rp: 500, best: 2, played: 3 } });
        assert.equal(await status(), 3, "Gold this season (tier 2 → 3)");
        db._data.set("warbandPlayers/player1", { rank: { season: "2099-01", rp: 0, best: 0, played: 0 }, lastSeason: { season: "2098-12", best: 4, played: 9 } });
        assert.equal(await status(), 5, "Diamond last season");
        db._data.set("warbandPlayers/player1", { rank: { season: "2099-01", rp: 0, best: 0, played: 0 }, lastSeason: { best: 1, played: 2 }, bestEver: 5 });
        assert.equal(await status(), 6, "Champion some season before");
        db._data.set("warbandPlayers/player1", { rank: { season: "2099-01", rp: 900, best: 3, played: 0 } });
        assert.equal(await status(), 0, "a season you haven't played: not counted");
    });

    test("a new season keeps the best you reached (bestEver), so the Climber tier stays reachable", async () => {
        db._data.set("warbandPlayers/player1", { rank: { season: "2020-01", rp: 1200, best: 4, played: 6 } });
        const g = await games({ action: "wbGet" });
        assert.equal(g.status, 200, JSON.stringify(g.body));
        const d = db._data.get("warbandPlayers/player1");
        assert.equal(d.bestEver, 4, "Diamond, kept");
        assert.equal(d.rank.played, 0, "(a new season)");
        assert.equal((await progress({ action: "status" })).body.stats.wbRank, 5);
    });

    test("claimed like the others: 🪙 per tier, and at Mythic the Warlord border", async () => {
        runs(Array(50).fill(1));
        db._data.set("tokenWallets/player1", { balance: 0 });
        const r = await progress({ action: "claim", achievementId: "wbWins" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.paid, P.TIER_REWARDS.reduce((a, b) => a + b, 0));
        assert.ok(r.body.gifts.includes("b_warlord"));
        assert.ok(db._data.get("inventories/player1").items.b_warlord);
    });
});
