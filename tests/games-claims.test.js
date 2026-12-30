/* 🔴 gamesClaims (api/games.js — 2026-12-30, the user: "for those things that have a daily thing to claim can u add a sign
   1,2 etc... to tell them that they have something to claim"): how many things wait to be claimed in ⚔️ Warband,
   🏯 Gatekeepers and 🏰 The Keep, counted from what each keeps on your account — and gone once they're claimed.
   Runs on an in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const W = require("../warband-core.js");
const GK = require("../gatekeepers-core.js");
const Q = require("../keep-quests.js");

const games = (body, token = "player-token") => call("games.js", { token, body });
const progress = (body, token = "player-token") => call("progress.js", { token, body });
const claims = async () => { const r = await games({ action: "gamesClaims" }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const dayKey = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);

describe("🔴 what's waiting to be claimed in the big games", () => {
    let db;
    beforeEach(() => {
        db = memoryFirestore(); state.db = db;
        db._data.set("users/player1", { name: "Ana" });
        db._data.set("tokenWallets/player1", { balance: 0, lifetimeEarned: 0 });
        db._data.set("inventories/player1", { stardust: 0, hearts: 0, items: {} });
    });

    test("signed out: refused; never opened any: nothing (null for each)", async () => {
        assert.equal((await call("games.js", { body: { action: "gamesClaims" } })).status, 401);
        const c = await claims();
        assert.deepEqual([c.wb, c.gk, c.keep], [null, null, null]);
    });

    test("⚔️ Warband: 🛣️ road rewards reached + 🏪 today's free gift — each gone once claimed", async () => {
        const season = W.seasonOf(dayKey(Date.now()));
        db._data.set("warbandPlayers/player1", { rank: { season, rp: 230, best: 0, top: 230, played: 9 } });
        let c = await claims();
        const reached = W.roadOf(W.metaOf({}), { season, rp: 230, top: 230, played: 9 }).filter(x => x.reached).length;
        assert.ok(reached >= 2, "some of the road reached at 🏆 230");
        assert.deepEqual([c.wb.road, c.wb.gift, c.wb.quests, c.wb.ach], [reached, 1, 0, 0]);
        assert.equal(c.wb.n, reached + 1);
        const r = await games({ action: "wbRoad", all: true });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.claimed.length, reached, "the road's count is what 'claim all' pays");
        c = await claims();
        assert.deepEqual([c.wb.road, c.wb.gift], [0, 1]);
        assert.equal((await games({ action: "wbShop", deal: "gift" })).status, 200);
        c = await claims();
        assert.deepEqual([c.wb.gift, c.wb.n], [0, c.wb.quests + c.wb.ach]);
    });

    test("🏯 Gatekeepers: 🛒 today's free gift, 🧰 chests, 📜 missions — the count the game's own dots show", async () => {
        assert.equal((await games({ action: "gkPick", k: GK.STARTERS[0] })).status, 200);
        let c = await claims();
        const me = (await games({ action: "gkGet" })).body.me;
        const missions = ["d", "w"].reduce((t, kind) => { const M = me.q[kind]; return t + GK.missionsFor(kind, M.key).filter((m, i) => !M.c[i] && M.p[i] >= m.n).length + (M.c.every(Boolean) && !M.all ? 1 : 0); }, 0);
        assert.deepEqual([c.gk.gift, c.gk.chests, c.gk.missions, c.gk.ach], [1, me.chests.length, missions, GK.achView(me).filter(a => a.ready).length]);
        assert.equal((await games({ action: "gkShop", i: "gift" })).status, 200);
        c = await claims();
        assert.equal(c.gk.gift, 0, "the gift claimed: gone");
        // a chest waiting: counted
        const doc = db._data.get("gkPlayers/player1"), acct = JSON.parse(doc.data);
        const t = Object.keys(GK.CHESTS)[0];
        acct.chests = [{ id: "c90", t }, { id: "c91", t }];
        db._data.set("gkPlayers/player1", { ...doc, data: JSON.stringify(acct) });
        const viewN = GK.view(GK.rollQuests(GK.cleanAccount(acct), Date.now())).chests.length;
        c = await claims();
        assert.ok(viewN >= 2); assert.equal(c.gk.chests, viewN, "2 more chests: counted");
        // a save that can't be read: nothing (no error)
        db._data.set("gkPlayers/player1", { data: "{not json" });
        assert.equal((await claims()).gk, null);
    });

    test("🏰 The Keep: ☀️ dailies done and not claimed, 🌟 the day's big reward — gone once paid", async () => {
        const now = Date.now(), today = Q.sgtDayOf(now);
        const done = Object.fromEntries(Q.dailies(today).map(q => [q.id, q.n]));
        const keep = (quests, cls = "mage") => db._data.set("keepSaves/player1", { json: JSON.stringify({ v: 2, cls, quests }), t: now, size: 10 });
        keep({ daily: { day: today, n: done, paid: {} } });
        let c = await claims();
        assert.deepEqual([c.keep.daily, c.keep.bonus, c.keep.week], [Q.DAILY_N, 1, 0]);
        assert.equal(c.keep.n, Q.DAILY_N + 1 + c.keep.codex + c.keep.ach);
        assert.equal((await progress({ action: "keepBonus", which: "day" })).status, 200);
        c = await claims();
        assert.equal(c.keep.bonus, 0, "the big reward paid: gone");
        const first = Q.dailies(today)[0].id;
        keep({ daily: { day: today, n: done, paid: { [first]: true } } });
        assert.equal((await claims()).keep.daily, Q.DAILY_N - 1, "one claimed in the game: one fewer");
        keep({ daily: { day: "2000-01-01", n: done, paid: {} } });
        assert.equal((await claims()).keep.daily, 0, "yesterday's: not today's");
        keep({}, null);
        assert.equal((await claims()).keep, null, "no class picked yet: not started");
    });
});
