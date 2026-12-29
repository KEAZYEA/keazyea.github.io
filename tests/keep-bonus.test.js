/* 🌟 The Keep's big rewards (api/progress.js keepBonus — 2026-12-12, the user: "add more daily quest, but also increase the
   rewards. but they must complete all to get the main reward and smaller rewards for each tasks"): every one of the day's
   daily quests done → Q.BONUS.day on your account; the week's contract done → Q.BONUS.week. Only when the progress kept on
   your account shows it all done, and once a day / once a week — never twice, never for a day that isn't today.
   Runs on an in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const Q = require("../keep-quests.js");

describe("🌟 The Keep: the big daily and weekly rewards (api/progress.js keepBonus)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body });
    const inv = () => db._data.get("inventories/player1") || {};
    const wallet = () => db._data.get("tokenWallets/player1") || {};
    const now = Date.now(), today = Q.sgtDayOf(now), wk = Q.weekly(now);
    const allDone = (day) => Object.fromEntries(Q.dailies(day).map(q => [q.id, q.n]));
    const keep = (quests) => db._data.set("keepSaves/player1", { json: JSON.stringify({ v: 2, cls: "mage", quests }), t: now, size: 10 });
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 10 });
        db._data.set("inventories/player1", { stardust: 40, hearts: 1, items: {} });
        state.db = db;
    });

    test("five dailies a day now, each paying more; the big rewards' sizes", () => {
        assert.equal(Q.DAILY_N, 5);
        assert.equal(Q.dailies(today).length, 5);
        assert.equal(new Set(Q.dailies(today).map(q => q.ev)).size, 5, "never two of a kind");
        assert.ok(Q.DAILY.every(q => q.pay.gold >= 25 && q.pay.xp >= 30), "each pays a little more than before (it was 🔶 20–40)");
        assert.deepEqual(Q.BONUS, { day: { tokens: 0, stardust: 150, hearts: 2 }, week: { tokens: 2, stardust: 500, hearts: 5 } });
    });

    test("🌟 every one of today's dailies done: ✨ 150 and 💗 2 on your account — once today", async () => {
        keep({ daily: { day: today, n: allDone(today), paid: {} } });
        const r = await act({ action: "keepBonus", which: "day" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.prize, Q.BONUS.day);
        assert.equal(inv().stardust, 190); assert.equal(inv().hearts, 3);
        assert.equal(wallet().balance, 10, "no 🪙 for the day's");
        assert.equal(db._data.get("keepBonus/player1").day, today);
        const again = await act({ action: "keepBonus", which: "day" });
        assert.equal(again.status, 200); assert.equal(again.body.already, true);
        assert.equal(inv().stardust, 190, "not twice"); assert.equal(inv().hearts, 3);
        const st = await act({ action: "keepBonusStatus" });
        assert.deepEqual([st.body.day, st.body.week], [today, null]);
    });

    test("🍀 and maybe a 🎟️ weekly giveaway ticket (1% a day, 2% a week — 2026-12-30, the user: \"drop the rates, to similar to the rest\"; were 5% / 25%) — kept on your account; said in luck", async () => {
        assert.deepEqual(Q.BONUS_LUCK, { day: [["tickets", 1, 1]], week: [["tickets", 1, 2]] });
        const keepL = Q.BONUS_LUCK.day;
        try {
            Q.BONUS_LUCK.day = [["tickets", 1, 100]];
            db._data.set("inventories/player1", { stardust: 40, hearts: 1, items: {}, gwTickets: { have: 2, used: { "2026-12-27": 1 } } });
            keep({ daily: { day: today, n: allDone(today), paid: {} } });
            const r = await act({ action: "keepBonus", which: "day" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual([r.body.luck, inv().gwTickets, r.body.prize], [[{ k: "tickets", n: 1 }], { have: 3, used: { "2026-12-27": 1 } }, Q.BONUS.day]);
            db._data.delete("keepBonus/player1");
            Q.BONUS_LUCK.day = [["tickets", 1, 0]];
            const r2 = await act({ action: "keepBonus", which: "day" });
            assert.deepEqual([r2.status, r2.body.luck, inv().gwTickets.have], [200, undefined, 3], "no luck: no ticket");
        } finally { Q.BONUS_LUCK.day = keepL; }
    });

    test("not all of them done — even one short — pays nothing", async () => {
        const n = allDone(today), q0 = Q.dailies(today)[0]; n[q0.id] = q0.n - 1;
        keep({ daily: { day: today, n, paid: {} } });
        const r = await act({ action: "keepBonus", which: "day" });
        assert.equal(r.status, 400); assert.match(r.body.error, /Not all of today's daily quests are done/);
        assert.equal(inv().stardust, 40); assert.equal(db._data.get("keepBonus/player1"), undefined);
    });

    test("yesterday's all done doesn't count today; nothing kept, or nonsense, pays nothing", async () => {
        const y = Q.sgtDayOf(now - 86400000);
        keep({ daily: { day: y, n: allDone(y), paid: {} } });
        assert.equal((await act({ action: "keepBonus", which: "day" })).status, 400);
        db._data.delete("keepSaves/player1");
        assert.equal((await act({ action: "keepBonus", which: "day" })).status, 400);
        db._data.set("keepSaves/player1", { json: "{not json", t: now });
        assert.equal((await act({ action: "keepBonus", which: "day" })).status, 400);
        keep({ daily: { day: today, n: "lots" } });
        assert.equal((await act({ action: "keepBonus", which: "day" })).status, 400);
        assert.equal((await act({ action: "keepBonus", which: "month" })).status, 400);
        assert.equal(inv().stardust, 40);
    });

    test("📅 the week's contract done: 🪙 2, ✨ 500 and 💗 5 — once this week; last week's doesn't count", async () => {
        keep({ week: { wk: wk.wk - 1, n: 999, paid: true } });
        assert.equal((await act({ action: "keepBonus", which: "week" })).status, 400);
        keep({ week: { wk: wk.wk, n: wk.c.n - 1, paid: false } });
        const short = await act({ action: "keepBonus", which: "week" });
        assert.equal(short.status, 400); assert.match(short.body.error, /contract isn't done/);
        keep({ week: { wk: wk.wk, n: wk.c.n, paid: true } });
        const r = await act({ action: "keepBonus", which: "week" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(wallet().balance, 12); assert.equal(wallet().lifetimeGifted, 2);
        assert.equal(inv().stardust, 540); assert.equal(inv().hearts, 6);
        assert.equal((await act({ action: "keepBonus", which: "week" })).body.already, true);
        assert.equal(wallet().balance, 12, "not twice");
        // and the day's is its own
        keep({ week: { wk: wk.wk, n: wk.c.n }, daily: { day: today, n: allDone(today) } });
        assert.equal((await act({ action: "keepBonus", which: "day" })).status, 200);
        assert.deepEqual(db._data.get("keepBonus/player1").week, Q.bonusKey("week", now));
        assert.equal(inv().stardust, 690);
    });

    test("signed out: nothing", async () => {
        keep({ daily: { day: today, n: allDone(today) } });
        const r = await act({ action: "keepBonus", which: "day" }, "bad-token");
        assert.ok(r.status === 401 || r.status === 403, String(r.status));
        assert.equal(inv().stardust, 40);
    });
});
