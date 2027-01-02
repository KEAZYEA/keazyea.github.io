/* 🎟️ the weekly giveaway, ticket by ticket (appState.js getWeeklyTicketBreakdown — admin's 🎟️ Tickets table, and what
   Pick the winner draws by): every entry 1 free ticket, + its items' (the weeklyTickets perk: Golden Ticket +2…), + the
   🎟️ tickets its player used on THAT week (inventories gwTickets.used[week] — won in ⚔️ Warband, used on the Weekly
   Giveaway tab). The function is taken out of appState.js and run on a
   pretend database. Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const P = require("../progress-core.js");

const SRC = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");
// a function's whole text, from "async function name(" to its closing brace
function fnText(name) {
    const at = SRC.indexOf(`async function ${name}(`); assert.ok(at >= 0, name);
    let i = SRC.indexOf("{", at), depth = 0;
    for (; i < SRC.length; i++) { if (SRC[i] === "{") depth++; else if (SRC[i] === "}" && --depth === 0) break; }
    return SRC.slice(at, i + 1);
}
function breakdownWith(invs, entries, opts) {
    const o = opts || {};
    const make = new Function("waitForAuthReady", "currentUser", "ADMIN_UID", "getGiveawayEntries", "getDoc", "doc", "db", "window", `${fnText("getWeeklyTicketBreakdown")}; ${SRC.slice(SRC.indexOf("function gwTicketsUsed("), SRC.indexOf("/* 🎟️ your giveaway tickets"))}; return getWeeklyTicketBreakdown;`);
    const getDoc = async (ref) => { if (o.fail === ref.id) throw new Error("offline"); const d = invs[ref.id]; return { exists: () => !!d, data: () => d }; };
    return make(async () => { }, o.user === undefined ? { uid: "ADMIN" } : o.user, "ADMIN", async () => entries, getDoc, (db, col, id) => ({ col, id }), {}, { ProgressCore: P });
}

describe("🎟️ the weekly giveaway's tickets (admin's breakdown, the draw)", () => {
    const entries = [{ uid: "a", name: "Ana", device: "phone" }, { uid: "b", name: "Bo" }, { uid: "c", name: "Cy" }, { uid: "d", name: "Di" }];
    test("1 free each, + items' (which ones), + the 🎟️ tickets used on that week only — most tickets first; the total", async () => {
        const invs = {
            a: { items: { ticket: {}, raffle: {}, hat_x: {} }, perks: { weeklyTickets: 3 } },
            b: { gwTickets: { have: 7, used: { "2027-01-03": 2, "2026-12-27": 1 } } }, // (7 kept, not used: not in)
            c: { gwTickets: { have: 0, used: { "2026-12-27": 5, "2027-01-03": "lots" } }, perks: { weeklyTickets: "x" } } // (last week's: not this one)
        };
        const b = await breakdownWith(invs, entries)("2027-01-03");
        assert.deepEqual(b.rows.map(r => [r.uid, r.itemTickets, r.used, r.total]), [["a", 3, 0, 4], ["b", 0, 2, 3], ["c", 0, 0, 1], ["d", 0, 0, 1]]);
        assert.equal(b.total, 9);
        assert.deepEqual(b.rows[0].items.map(x => [x.id, x.n]).sort(), [["raffle", 1], ["ticket", 2]], "which items: the 🎩 Top Hat +1, the 🎟️ Golden Ticket +2");
        assert.deepEqual([b.rows[0].name, b.rows[0].device, b.weekId], ["Ana", "phone", "2027-01-03"]);
    });
    test("an inventory that can't be read counts as none (1 ticket); admin only", async () => {
        const b = await breakdownWith({ a: { perks: { weeklyTickets: 2 } } }, entries.slice(0, 1), { fail: "a" })("2027-01-03");
        assert.deepEqual(b.rows.map(r => r.total), [1]);
        await assert.rejects(breakdownWith({}, entries, { user: { uid: "someone" } })("2027-01-03"), /Not authorized/);
    });
    test("Pick the winner draws by the same count", () => {
        assert.match(fnText("pickWeeklyWinner"), /const bd = await getWeeklyTicketBreakdown\(weekId, entries\)[\s\S]*?byUid\[r\.uid\] = r\.total[\s\S]*?const ticketsOf = \(e\) => byUid\[e\.uid\] \|\| 1;[\s\S]*?ticket -= ticketsOf\(e\);/);
        assert.ok(!/perkValues/.test(SRC), "the old count (items only) is gone");
    });
});

/* 🎟️ Using them (api/progress.js useTicket — 2026-12-29, the user: "they can use the ticket as an extra one for the
   giveaway. e.g. on the giveaway tab, there will be a use ticket tab"): tickets you have (inventories gwTickets.have)
   go onto THIS week's giveaway (used[week]) — only once you've entered it (giveawayEntries/{uid}_{week}), never on
   Sunday (Singapore time: the draw — entries closed), never more than you have; used is used. On an in-memory database. */
const { beforeEach } = require("node:test");
const { state, memoryFirestore, call } = require("./api-harness");
describe("🎟️ use your tickets on this week's giveaway (api/progress.js useTicket)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body: { action: "useTicket", ...body } });
    const inv = () => db._data.get("inventories/player1") || {};
    const at = (y, m, d, h = 4) => Date.UTC(y, m - 1, d, h); // (04:00 UTC = noon in Singapore)
    async function withClock(ms, fn) { const realNow = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = realNow; } }
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("inventories/player1", { stardust: 5, gwTickets: { have: 3, used: { "2026-12-27": 1 } } });
        db._data.set("giveawayEntries/player1_2027-01-03", { uid: "player1", name: "Ezra", device: "android" });
        state.db = db;
    });
    test("entered this week (ends Sunday 3 January): 2 of your 3 go in — 1 left; then the last one; last week's left alone", async () => {
        await withClock(at(2026, 12, 29), async () => {
            const r = await act({ n: 2, weekId: "2027-01-03" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual([r.body.week, r.body.have, r.body.used], ["2027-01-03", 1, 2]);
            assert.deepEqual(inv().gwTickets, { have: 1, used: { "2026-12-27": 1, "2027-01-03": 2 } });
            assert.equal(inv().stardust, 5, "nothing else touched");
            const r2 = await act({});
            assert.deepEqual([r2.status, r2.body.have, r2.body.used], [200, 0, 3], "no n: 1");
            const r3 = await act({ n: 1 });
            assert.deepEqual([r3.status, r3.body.error], [400, "You have no tickets to use."]);
            assert.deepEqual(inv().gwTickets, { have: 0, used: { "2026-12-27": 1, "2027-01-03": 3 } });
        });
    });
    test("more than you have, or a silly number: nothing used", async () => {
        await withClock(at(2026, 12, 30), async () => {
            const r = await act({ n: 4 });
            assert.deepEqual([r.status, r.body.error], [400, "You have 3 tickets."]);
            for (const n of [0, -1, 1.5, "2", null, 101]) assert.equal((await act({ n })).status, 400, String(n));
            assert.deepEqual(inv().gwTickets, { have: 3, used: { "2026-12-27": 1 } });
        });
    });
    test("not entered this week: enter first — nothing used; signed out: no", async () => {
        db._data.delete("giveawayEntries/player1_2027-01-03");
        db._data.set("giveawayEntries/player1_2026-12-27", { uid: "player1" }); // (last week's entry doesn't count)
        await withClock(at(2026, 12, 29), async () => {
            const r = await act({ n: 1 });
            assert.deepEqual([r.status, r.body.error], [400, "Enter this week's giveaway first — then your tickets go in with you."]);
            assert.equal(inv().gwTickets.have, 3);
            assert.equal((await act({ n: 1 }, null)).status, 401);
        });
    });
    test("Sunday in Singapore (the draw): closed — even late Saturday night UTC; Monday 00:30 there: next week's", async () => {
        await withClock(Date.UTC(2027, 0, 2, 17), async () => { // Sunday 01:00 in Singapore (still Saturday in UTC)
            const r = await act({ n: 1 });
            assert.equal(r.status, 400); assert.match(r.body.error, /closed today/);
            assert.equal(inv().gwTickets.have, 3);
        });
        db._data.set("giveawayEntries/player1_2027-01-10", { uid: "player1" });
        await withClock(Date.UTC(2027, 0, 3, 16, 30), async () => { // Monday 4 January 00:30 in Singapore
            const r = await act({ n: 1, weekId: "2027-01-10" });
            assert.deepEqual([r.status, r.body.week], [200, "2027-01-10"], JSON.stringify(r.body));
            assert.deepEqual(inv().gwTickets.used, { "2026-12-27": 1, "2027-01-10": 1 });
        });
    });
    test("the page thinks it's another week (just past midnight): try again — nothing used", async () => {
        await withClock(at(2026, 12, 29), async () => {
            const r = await act({ n: 1, weekId: "2026-12-27" });
            assert.equal(r.status, 409);
            assert.equal(inv().gwTickets.have, 3);
        });
    });
    test("only the last 12 weeks are kept in used", async () => {
        const used = {}; for (let i = 0; i < 14; i++) used[new Date(Date.UTC(2026, 9, 4 + 7 * i)).toISOString().slice(0, 10)] = 1;
        db._data.set("inventories/player1", { gwTickets: { have: 1, used } });
        await withClock(at(2026, 12, 29), async () => {
            assert.equal((await act({ n: 1 })).status, 200);
            const keys = Object.keys(inv().gwTickets.used).sort();
            assert.equal(keys.length, 12); assert.equal(keys[11], "2027-01-03"); assert.ok(!keys.includes("2026-10-04"));
        });
    });
    test("🛠️ the admin gives tickets (adminGrantItems tickets: 0–100): added to what they have — used ones left; logged; told; the account shows them", async () => {
        const admin = (body) => call("tokens.js", { token: "admin-token", body });
        const r = await admin({ action: "adminGrantItems", uid: "player1", tickets: 4, reason: "thanks", notify: true });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.tickets, inv().gwTickets, inv().stardust], [4, { have: 7, used: { "2026-12-27": 1 } }, 5]);
        assert.equal(db._docs("tokenAdjustments").find(x => x.mode === "grant").tickets, 4);
        const note = db._docs("users/player1/personalNotifications")[0];
        assert.match(note.body, /🎟️ 4 weekly giveaway tickets/); assert.match(note.body, /🎟️ Add extra tickets for your tickets/);
        for (const tickets of [-1, 1.5, 101, "3"]) assert.equal((await admin({ action: "adminGrantItems", uid: "player1", tickets })).status, 400, String(tickets));
        assert.equal((await call("tokens.js", { token: "player-token", body: { action: "adminGrantItems", uid: "player1", tickets: 5 } })).status, 403, "only the admin");
        assert.equal(inv().gwTickets.have, 7);
        const acct = await admin({ action: "adminUserTokens", uid: "player1" });
        assert.deepEqual(acct.body.gwTickets, { have: 7, used: { "2026-12-27": 1 } });
    });
    test("the week's id (api/_lib giveawayWeekFor): the Sunday it's drawn, Singapore time — a Sunday: that day (as appState getWeekId)", () => {
        const { giveawayWeekFor } = require("../api/_lib.js");
        assert.deepEqual([at(2026, 12, 28), at(2027, 1, 2), at(2027, 1, 3), Date.UTC(2027, 0, 2, 17), Date.UTC(2027, 0, 3, 16, 30)].map(giveawayWeekFor),
            ["2027-01-03", "2027-01-03", "2027-01-03", "2027-01-03", "2027-01-10"]);
    });
    test("appState: your tickets read from your inventory; using them goes to the server (useTicket, this week)", () => {
        assert.match(fnText("useGiveawayTickets"), /callProgressApi\("useTicket", \{ n, weekId: getWeekId\(\) \}\)/);
        assert.match(fnText("getMyGiveawayTickets"), /used: gwTicketsUsed\(inv, week\)/);
    });
});

// 2026-12-30, the user: "we leave the number of weekly giveaway so from now on, no more of such equipment" — the items that
// give weekly giveaway tickets are these 8 and no more (+11 at most, all of them worn); a new item gets another perk.
test("🎟️ no new weekly-ticket items: the same 8 (+11 in all), nothing else gives the weeklyTickets perk", () => {
    const withIt = P.ITEMS.filter(it => (it.perks || []).some(p => p.kind === "weeklyTickets"));
    const want = { raffle: 1, ticket: 2, jackpot: 3, ht_halo: 1, sh_royal: 1, hs_bunny: 1, a_pass: 1, h_king: 1 };
    assert.deepEqual(Object.fromEntries(withIt.map(it => [it.id, it.perks.find(p => p.kind === "weeklyTickets").value])), want,
        "a new item with weeklyTickets (or a bigger value): the user said no more of these — give it another perk");
    assert.equal(Object.values(want).reduce((a, b) => a + b, 0), 11);
});

// 2026-12-30: the Weekly Giveaway's 🎟️ Add extra tickets says where to win them (PC.TICKET_WAYS) — exactly the games' own numbers
test("🎟️ where to win tickets (PC.TICKET_WAYS) = the games' own: Warband's achievements + masteries, each game's chest luck, The Keep's", () => {
    const W = require("../warband-core.js"), GK = require("../gatekeepers-core.js"), KQ = require("../keep-quests.js");
    assert.deepEqual(P.TICKET_WAYS.map(w => [w.game, w.parts.length]), [["Warband", 2], ["Gatekeepers", 1], ["The Keep", 1]], "one card a game (Warband's two ways in one)");
    const [ach, wbLuck] = P.TICKET_WAYS[0].parts, [gkLuck] = P.TICKET_WAYS[1].parts, [keepLuck] = P.TICKET_WAYS[2].parts;
    const fmt = (n) => n.toLocaleString("en-US");
    const want = [];
    W.ACHS.forEach(a => a.tiers.forEach(([n, r]) => { if (r.tickets) want.push([`${a.icon} ${a.name}: ${a.text(n).replace(/^\w/, c => c.toLowerCase()).replace(/\d{4,}/g, d => fmt(+d))}`, r.tickets]); }));
    const m = W.MASTERY.find(([, r]) => r.tickets);
    want.push([`👑 Every commander's mastery: ${m[0]} matches with it`, m[1].tickets]);
    assert.equal(W.MASTERY.filter(([, r]) => r.tickets).length, 1);
    assert.deepEqual(ach.list, want, "⚔️ Warband: every achievement tier that gives 🎟️, how many");
    const pct = (luck) => luck.find(([k]) => k === "tickets");
    assert.deepEqual(wbLuck.list, Object.keys(W.CHESTS).map(k => { const t = pct(W.CHEST_LUCK[k]); assert.equal(t[1], 1); return [`${W.CHESTS[k].icon} ${W.CHESTS[k].name}`, t[2] + "%"]; }), "🍀 Warband's chests");
    assert.deepEqual(gkLuck.list, Object.keys(GK.CHEST_LUCK).map(k => { const t = pct(GK.CHEST_LUCK[k]); assert.equal(t[1], 1); return [`${GK.CHESTS[k].icon} ${GK.CHESTS[k].name}`, t[2] + "%"]; }), "🍀 Gatekeepers' chests");
    assert.deepEqual(keepLuck.list.map(x => x[1]), [pct(KQ.BONUS_LUCK.day)[2] + "%", pct(KQ.BONUS_LUCK.week)[2] + "%"], "🍀 The Keep: the day's and the week's big reward");
    assert.deepEqual(P.TICKET_WAYS.map(w => w.go), ["warband", "gatekeepers", "keep"]);
});

/* ↩️ Taking them back out (api/progress.js unuseTicket — 2027-01-01, the user: "users should be able to remove their extra
   tickets once they put it in"): tickets put in THIS week (used[week]) go back to the ones you have — any day but Sunday
   (the draw), never more than you put in, other weeks left alone. */
describe("↩️ take tickets you put in back out (api/progress.js unuseTicket)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body: { action: "unuseTicket", ...body } });
    const inv = () => db._data.get("inventories/player1") || {};
    const at = (y, m, d, h = 4) => Date.UTC(y, m - 1, d, h);
    async function withClock(ms, fn) { const realNow = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = realNow; } }
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("inventories/player1", { stardust: 5, gwTickets: { have: 1, used: { "2026-12-27": 4, "2027-01-03": 10 } } });
        db._data.set("giveawayEntries/player1_2027-01-03", { uid: "player1", weekId: "2027-01-03" });
        state.db = db;
    });
    test("10 in this week: take 3 out → 7 in, 4 to use; then all 7 → none in (the week's gone from used); last week's left alone", async () => {
        await withClock(at(2026, 12, 30), async () => {
            const r = await act({ n: 3, weekId: "2027-01-03" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual([r.body.week, r.body.have, r.body.used], ["2027-01-03", 4, 7]);
            assert.deepEqual(inv().gwTickets, { have: 4, used: { "2026-12-27": 4, "2027-01-03": 7 } });
            const r2 = await act({ n: 7 });
            assert.deepEqual([r2.status, r2.body.have, r2.body.used], [200, 11, 0]);
            assert.deepEqual(inv().gwTickets, { have: 11, used: { "2026-12-27": 4 } });
            assert.equal(inv().stardust, 5, "nothing else touched");
            const r3 = await act({});
            assert.deepEqual([r3.status, r3.body.error], [400, "You have no tickets in this week."]);
        });
    });
    test("more than you put in, or a silly number: nothing taken out; no n = 1", async () => {
        await withClock(at(2026, 12, 30), async () => {
            assert.deepEqual([(await act({ n: 11 })).body.error], ["You have 10 tickets in this week."]);
            for (const n of [0, -1, 1.5, "2", null, 1001]) assert.equal((await act({ n })).status, 400, String(n));
            assert.deepEqual(inv().gwTickets, { have: 1, used: { "2026-12-27": 4, "2027-01-03": 10 } });
            const r = await act({});
            assert.deepEqual([r.status, r.body.used, inv().gwTickets.have], [200, 9, 2]);
        });
    });
    test("left the giveaway: still yours to take back; signed out: no", async () => {
        db._data.delete("giveawayEntries/player1_2027-01-03");
        await withClock(at(2026, 12, 31), async () => {
            const r = await act({ n: 10 });
            assert.deepEqual([r.status, r.body.have], [200, 11], JSON.stringify(r.body));
            assert.equal((await act({ n: 1 }, null)).status, 401);
        });
    });
    test("Sunday in Singapore (the draw): they stay in; the page on another week: try again", async () => {
        await withClock(Date.UTC(2027, 0, 2, 17), async () => { // Sunday 01:00 in Singapore
            const r = await act({ n: 1 });
            assert.equal(r.status, 400); assert.match(r.body.error, /draw today/);
        });
        await withClock(at(2026, 12, 30), async () => {
            assert.equal((await act({ n: 1, weekId: "2026-12-27" })).status, 409);
        });
        assert.deepEqual(inv().gwTickets, { have: 1, used: { "2026-12-27": 4, "2027-01-03": 10 } });
    });
    test("in, out, in again: the same tickets", async () => {
        await withClock(at(2026, 12, 30), async () => {
            assert.equal((await act({ n: 10 })).status, 200);
            const r = await call("progress.js", { token: "player-token", body: { action: "useTicket", n: 11 } });
            assert.deepEqual([r.status, r.body.have, r.body.used], [200, 0, 11]);
        });
    });
});

/* 🗳️ The box (api/progress.js giveawayBox — 2027-01-01, the user: "this should be the total number of tickets. not people"):
   every ticket in this week's box — each entry's 1 free + its items' (perks.weeklyTickets) + the ones its player put in this
   week — the admin's count (the user's table: 31 entries, 49 tickets). No sign-in needed; only numbers come back. */
describe("🗳️ every ticket in this week's box (api/progress.js giveawayBox)", () => {
    let db;
    const box = (token) => call("progress.js", { token, body: { action: "giveawayBox" } });
    const at = (y, m, d, h = 4) => Date.UTC(y, m - 1, d, h);
    async function withClock(ms, fn) { const realNow = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = realNow; } }
    beforeEach(() => {
        db = memoryFirestore();
        // like the user's table: 1 free each; +5 from items; +4 items and 10 put in; a broken inventory; no inventory; last week's entry
        db._data.set("giveawayEntries/a_2027-01-03", { uid: "a", weekId: "2027-01-03", name: "A" });
        db._data.set("giveawayEntries/b_2027-01-03", { uid: "b", weekId: "2027-01-03", name: "B" });
        db._data.set("giveawayEntries/c_2027-01-03", { uid: "c", weekId: "2027-01-03", name: "C" });
        db._data.set("giveawayEntries/d_2027-01-03", { uid: "d", weekId: "2027-01-03", name: "D" });
        db._data.set("giveawayEntries/a_2026-12-27", { uid: "a", weekId: "2026-12-27", name: "A" });
        db._data.set("inventories/a", { perks: { weeklyTickets: 5 }, gwTickets: { have: 3, used: { "2026-12-27": 2 } } });
        db._data.set("inventories/b", { perks: { weeklyTickets: 4 }, gwTickets: { have: 0, used: { "2027-01-03": 10 } } });
        db._data.set("inventories/c", { perks: { weeklyTickets: "x" }, gwTickets: { have: 9, used: { "2027-01-03": "lots" } } });
        state.db = db;
    });
    test("4 entries: 6 + 15 + 1 + 1 = 23 tickets (have-to-use and last week's don't count) — signed out too", async () => {
        await withClock(at(2026, 12, 30, 1), async () => {
            const r = await box(null);
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual(r.body, { ok: true, week: "2027-01-03", entries: 4, tickets: 6 + 15 + 1 + 1 });
            assert.deepEqual(Object.keys(r.body).sort(), ["entries", "ok", "tickets", "week"], "only numbers — no names, no uids");
        });
    });
    test("someone puts tickets in / takes them out: the box says so at once (not the 30 s kept count)", async () => {
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("giveawayEntries/player1_2027-01-03", { uid: "player1", weekId: "2027-01-03" });
        db._data.set("inventories/player1", { gwTickets: { have: 2, used: { "2027-01-03": 10 } } });
        await withClock(at(2026, 12, 30, 2), async () => {
            assert.equal((await box(null)).body.tickets, 23 + 11);
            assert.equal((await call("progress.js", { token: "player-token", body: { action: "unuseTicket", n: 4 } })).status, 200);
            assert.equal((await box(null)).body.tickets, 23 + 7, "4 out");
            assert.equal((await call("progress.js", { token: "player-token", body: { action: "useTicket", n: 6 } })).status, 200);
            assert.equal((await box("player-token")).body.tickets, 23 + 13, "6 in");
        });
    });
});
