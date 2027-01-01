/* 🗓️ This month in Kingdom Clash (2026-12-31) — the user: at the start of each month players get a message with what's
   coming (battle pass hero and dates, boss battle dates, clan hunts), like a calendar; the admin puts it in.
   Checks month-plan-core.js (what a plan may hold, the Inbox message — nothing in it can become HTML — and the calendar),
   api/_month-plan.js through api/games.js (the admin's get/save/send/delete) and the 1st-of-the-month cron
   (api/weekly-notify.js), on an in-memory database; the push services are faked.
   Run:  npm test */
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { state, memoryFirestore, call, ADMIN_UID } = require("./api-harness");
const MP = require("../month-plan-core.js");
const P = require("../api/_push");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const JAN = { month: "2027-01", items: [
    { kind: "boss", title: "Shai-Khold", from: "2027-01-14", to: "2027-01-16", note: "" },
    { kind: "bp", title: "Merida", from: "2027-01-05", to: "2027-01-11", note: "Her skin is in the premium track" },
    { kind: "hunt", title: "Clan hunt", from: "2027-01-28", to: "2027-02-03", note: "" },
    { kind: "event", title: "Weapon Forge", from: "2027-01-05", to: "2027-01-05", note: "" }
] };

describe("🗓️ month-plan-core.js: what a plan may hold", () => {
    test("a good plan: tidied, sorted by day (then battle pass before events)", () => {
        const c = MP.clean({ ...JAN, items: JAN.items.map(it => ({ ...it, title: "  " + it.title + "  " })) });
        assert.equal(c.error, undefined);
        assert.deepEqual(c.plan.items.map(it => [it.kind, it.title, it.from, it.to]), [
            ["bp", "Merida", "2027-01-05", "2027-01-11"], ["event", "Weapon Forge", "2027-01-05", "2027-01-05"],
            ["boss", "Shai-Khold", "2027-01-14", "2027-01-16"], ["hunt", "Clan hunt", "2027-01-28", "2027-02-03"]]);
    });
    test("🏟️ an Arena pass line (Game modes shows the one on now and the next): it saves, between 🎡 and 📌", () => {
        assert.deepEqual(MP.KINDS.map(k => k.id), ["bp", "boss", "hunt", "event", "wheel", "arena", "other"]);
        assert.deepEqual(MP.kindOf("arena"), { id: "arena", icon: "🏟️", name: "Arena pass", color: "#ff8a65" });
        const c = MP.clean({ month: "2027-01", items: [{ kind: "arena", title: "Stone Golem", from: "2027-01-02", to: "2027-01-15" }] });
        assert.equal(c.error, undefined);
        assert.deepEqual(c.plan.items.map(it => [it.kind, it.title, it.from, it.to]), [["arena", "Stone Golem", "2027-01-02", "2027-01-15"]]);
    });
    test("🎟️ the game's passes for December and January (data/guide-tiles.json): each battle pass with its hero, each Library season — the day before the next starts", () => {
        const T = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "data", "guide-tiles.json"), "utf8"));
        const show = (m) => MP.gameItems(T, m).map(it => [it.kind, it.title, it.from, it.to, it.note]);
        assert.deepEqual(show("2026-12"), [
            ["bp", "Death's Breath", "2026-11-14", "2026-12-04", "🦸 The hero: Bone Dragon"],
            ["bp", "Fiery Passion", "2026-12-05", "2026-12-25", "🦸 The hero: Firetamer Anavin"],
            ["bp", "Sound of the Forest", "2026-12-26", "2027-01-15", "🦸 The hero: Lirael, Aria of Triumph"],
            ["event", "📚 Library season", "2026-11-21", "2026-12-20", "A new season: new floors to climb and new rewards"],
            ["event", "📚 Library season", "2026-12-21", "2027-01-20", "A new season: new floors to climb and new rewards"],
            ["arena", "Furious Berserkers", "2026-12-28", "2027-01-10", "🏟️ Season 95 · the troop: Bonebreaker"]]);
        assert.deepEqual(show("2027-01"), [
            ["bp", "Sound of the Forest", "2026-12-26", "2027-01-15", "🦸 The hero: Lirael, Aria of Triumph"],
            ["bp", "Storm of the Seas", "2027-01-16", "2027-02-05", "🦸 The hero: Drake Terror of the Seas"],
            ["event", "📚 Library season", "2026-12-21", "2027-01-20", "A new season: new floors to climb and new rewards"],
            ["event", "📚 Library season", "2027-01-21", "2027-02-20", "A new season: new floors to climb and new rewards"],
            // 🏟️ (2027-01-01: the user's screenshot — Season 95 "Furious Berserkers", "New season in: 9d 16h" — then every 14 days)
            ["arena", "Furious Berserkers", "2026-12-28", "2027-01-10", "🏟️ Season 95 · the troop: Bonebreaker"],
            ["arena", "🏟️ Arena season 96", "2027-01-11", "2027-01-24", "🏟️ Season 96 — its Arena pass is out when the season starts"],
            ["arena", "🏟️ Arena season 97", "2027-01-25", "2027-02-07", "🏟️ Season 97 — its Arena pass is out when the season starts"]]);
        assert.deepEqual(show("2027-02").filter(x => x[0] === "arena").map(x => [x[1], x[2], x[3]]), [
            ["🏟️ Arena season 97", "2027-01-25", "2027-02-07"], ["🏟️ Arena season 98", "2027-02-08", "2027-02-21"], ["🏟️ Arena season 99", "2027-02-22", "2027-03-07"]]);
        assert.deepEqual(show("2027-02").filter(x => x[0] === "bp").map(x => [x[1], x[2], x[3]]), [
            ["Storm of the Seas", "2027-01-16", "2027-02-05"], ["Spectral Fury", "2027-02-06", "2027-02-26"], ["Rat Plague", "2027-02-27", "2027-03-19"]]);
        // they save as they are
        for (const m of ["2026-12", "2027-01", "2027-02"]) { const c = MP.clean({ month: m, items: MP.gameItems(T, m) }); assert.equal(c.error, undefined, m); }
        // one after another, no gap and no day twice
        for (const k of ["season", "library"]) for (let i = 1; i < T[k].length; i++) assert.equal(T[k][i].from, T[k][i - 1].to, k + " " + i);
        assert.deepEqual(MP.gameItems(T, "2027-13"), []); assert.deepEqual(MP.gameItems(null, "2027-01"), []);
    });
    test("🎟️ added to what's there: not twice (same kind, name — any case — and first day), never past 30 lines", () => {
        const g = [{ kind: "bp", title: "Storm of the Seas", from: "2027-01-16", to: "2027-02-05", note: "" }, { kind: "event", title: "📚 Library season", from: "2027-01-21", to: "2027-02-20", note: "" }];
        const r = MP.addGameItems([{ kind: "bp", title: "storm of the seas", from: "2027-01-16", to: "2027-02-05", note: "mine" }, { kind: "boss", title: "", from: "", to: "", note: "" }], g);
        assert.deepEqual([r.added, r.skipped, r.full, r.items.map(it => it.title)], [1, 1, 0, ["storm of the seas", "📚 Library season"]]);
        const full = Array.from({ length: 29 }, (_, i) => ({ kind: "other", title: "x" + i, from: "2027-01-02", to: "2027-01-02", note: "" }));
        const r2 = MP.addGameItems(full, g);
        assert.deepEqual([r2.added, r2.full, r2.items.length], [1, 1, 30]);
    });
    test("one day: no 'to' is the same day", () => {
        const c = MP.clean({ month: "2027-01", items: [{ kind: "boss", title: "Kalidor", from: "2027-01-20" }] });
        assert.deepEqual([c.plan.items[0].from, c.plan.items[0].to], ["2027-01-20", "2027-01-20"]);
    });
    test("each thing wrong says what, and which line", () => {
        const one = (it, m) => MP.clean({ month: m || "2027-01", items: [{ kind: "bp", title: "Merida", from: "2027-01-05", to: "2027-01-11", ...it }] }).error;
        assert.equal(MP.clean({ month: "2027-13", items: JAN.items }).error, "Which month?");
        assert.equal(MP.clean({ month: "2027-01", items: [] }).error, "Add at least one thing for the month.");
        assert.equal(MP.clean({ month: "2027-01", items: Array(31).fill(JAN.items[0]) }).error, "At most 30 things a month.");
        assert.equal(one({ kind: "raid" }), "Line 1: pick what it is (battle pass, boss battle…).");
        assert.equal(one({ title: "   " }), "Line 1: it needs a name (the hero, the boss…).");
        assert.equal(one({ title: "x".repeat(81) }), "Line 1: the name is too long (at most 80 letters).");
        assert.equal(one({ note: "x".repeat(201) }), "Line 1: the note is too long (at most 200 letters).");
        assert.equal(one({ from: "2027-02-30", to: "" }, "2027-02"), "Line 1: when does it start?");
        assert.equal(one({ to: "5 Jan" }), "Line 1: when does it end?");
        assert.equal(one({ from: "2027-01-12" }), "Line 1: it ends before it starts.");
        assert.equal(one({ from: "2027-02-01", to: "2027-02-02" }), "Line 1: it isn't in January 2027.");
        assert.equal(one({ from: "2026-12-01", to: "2026-12-31" }), "Line 1: it isn't in January 2027.");
        assert.equal(one({ from: "2026-12-01", to: "2027-02-05" }), "Line 1: at most 62 days long.");
        assert.equal(MP.clean({ month: "2027-01", items: [JAN.items[0], { ...JAN.items[1], kind: "" }] }).error, "Line 2: pick what it is (battle pass, boss battle…).");
    });
    test("something that started last month or runs into the next one is in this month too", () => {
        assert.equal(MP.clean({ month: "2027-01", items: [{ kind: "hunt", title: "Hunt", from: "2026-12-29", to: "2027-01-02" }] }).error, undefined);
        assert.equal(MP.clean({ month: "2027-01", items: [{ kind: "hunt", title: "Hunt", from: "2027-01-31", to: "2027-02-04" }] }).error, undefined);
    });
    test("a name is one line of plain text", () => {
        const c = MP.clean({ month: "2027-01", items: [{ kind: "bp", title: "Mer\nida\t\u0007 II", from: "2027-01-05" }] });
        assert.equal(c.plan.items[0].title, "Mer ida II");
    });
});

describe("🗓️ month-plan-core.js: the words and the calendar", () => {
    test("days, never times: 5 Jan, 5–11 Jan, 28 Jan – 3 Feb, another year only when it isn't the plan's", () => {
        assert.equal(MP.rangeText("2027-01-05", "2027-01-05", "2027-01"), "5 Jan");
        assert.equal(MP.rangeText("2027-01-05", "2027-01-11", "2027-01"), "5–11 Jan");
        assert.equal(MP.rangeText("2027-01-28", "2027-02-03", "2027-01"), "28 Jan – 3 Feb");
        assert.equal(MP.rangeText("2026-12-29", "2027-01-02", "2027-01"), "29 Dec 2026 – 2 Jan");
        assert.equal(MP.monthName("2027-01"), "January 2027");
        assert.equal(MP.nextMonth("2027-12"), "2028-01");
    });
    test("the Inbox message: a line each, as the admin wrote it, no time and no time zone", () => {
        const m = MP.message(MP.clean(JAN).plan);
        assert.equal(m.title, "🗓️ January in Kingdom Clash");
        assert.equal(m.body, "Here&#39;s what&#39;s on in January:\n\n🎟️ Battle pass: Merida — 5–11 Jan\n      Her skin is in the premium track\n🎉 Event: Weapon Forge — 5 Jan\n👹 Boss battle: Shai-Khold — 14–16 Jan\n🏹 Clan hunt: Clan hunt — 28 Jan – 3 Feb\n\nTap 🗓️ See the calendar to see the month at a glance.");
        assert.doesNotMatch(m.title + m.body, /SGT|Singapore|UTC|GMT|\d:\d\d/);
    });
    test("nothing in a plan can become HTML (the Inbox shows a message's words as HTML)", () => {
        const bad = '<img src=x onerror=alert(1)>"&';
        const plan = MP.clean({ month: "2027-01", items: [{ kind: "bp", title: bad, from: "2027-01-05", note: bad }] }).plan;
        const m = MP.message(plan), g = MP.gridHtml(plan);
        for (const s of [m.body, g]) { assert.ok(!s.includes("<img"), s.slice(0, 80)); assert.ok(s.includes("&lt;img src=x onerror=alert(1)&gt;&quot;&amp;")); }
    });
    test("the calendar: Monday first (1 January 2027 is a Friday), each day with what's on it", () => {
        const plan = MP.clean(JAN).plan, html = MP.gridHtml(plan, { today: "2027-01-14" });
        assert.equal((html.match(/class="mp-day off"/g) || []).length, 4, "Mon–Thu before the 1st");
        assert.equal((html.match(/data-day="2027-01-\d\d"/g) || []).length, 31);
        const cell = (d) => (html.match(new RegExp(`<div class="mp-day[^"]*" data-day="2027-01-${d}"[^>]*>.*?</span></div>`)) || [""])[0];
        assert.match(cell("05"), /class="mp-day has"/);
        assert.match(cell("05"), /<span class="mp-ics">🎟️🎉<\/span>/, "what starts that day");
        assert.match(cell("06"), /<span class="mp-ics"><\/span>/, "carried on: just its bar");
        assert.equal((cell("06").match(/<i style/g) || []).length, 1);
        assert.match(cell("12"), /class="mp-day"/, "nothing on the 12th");
        assert.match(cell("14"), /class="mp-day has today"/);
        assert.match(cell("31"), /🏹 Clan hunt|Clan hunt Clan hunt/);
        assert.deepEqual(MP.onDay(plan, "2027-01-05").map(it => it.title), ["Merida", "Weapon Forge"]);
        assert.match(html, /<li class="mp-it" style="--k:#ffd75e"><b>🎟️ Battle pass: Merida<\/b><span class="mp-when">5–11 Jan<\/span><small>Her skin is in the premium track<\/small><\/li>/);
    });
});

describe("🗓️ api/games.js: the admin's month plan", () => {
    let db, realNow;
    const games = (body, token) => call("games.js", { token: token === undefined ? "admin-token" : token, body });
    const at = (y, m, d, h) => { Date.now = () => Date.UTC(y, m - 1, d, h || 4); };
    beforeEach(() => { db = memoryFirestore(); state.db = db; realNow = Date.now; at(2026, 12, 31); });
    afterEach(() => { Date.now = realNow; });

    test("only the admin — a player gets 403 and nothing's read or written", async () => {
        for (const action of ["adminMonthPlanGet", "adminMonthPlanSave", "adminMonthPlanSend", "adminMonthPlanDelete"]) {
            const r = await games({ action, ...JAN }, "player-token");
            assert.equal(r.status, 403, action);
        }
        assert.equal((await games({ action: "adminMonthPlanGet" }, null)).status, 401);
        assert.equal(db._docs("monthPlans").length + db._docs("notifications").length, 0);
    });
    test("save next month's, read it back: it goes out on the 1st by itself (Send now says so)", async () => {
        let r = await games({ action: "adminMonthPlanSave", ...JAN });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body, { ok: true, month: "2027-01", updatedSent: false });
        const saved = db._data.get("monthPlans/2027-01");
        assert.equal(saved.by, ADMIN_UID);
        assert.deepEqual(saved.items.map(it => it.title), ["Merida", "Weapon Forge", "Shai-Khold", "Clan hunt"]);
        r = await games({ action: "adminMonthPlanGet", month: "2027-01" });
        assert.deepEqual([r.body.month, r.body.thisMonth, r.body.sent, r.body.plan.items.length], ["2027-01", "2026-12", null, 4]);
        r = await games({ action: "adminMonthPlanGet" });
        assert.deepEqual([r.body.month, r.body.plan, r.body.nextMonth], ["2026-12", null, "2027-01"], "no month: this month");
        // 🗓️ this month and 📅 next at a glance (the admin plans two months at a time)
        assert.deepEqual(r.body.both, [{ month: "2026-12", lines: 0, sent: false }, { month: "2027-01", lines: 4, sent: false }]);
        r = await games({ action: "adminMonthPlanSend", month: "2027-01" });
        assert.deepEqual([r.status, r.body.error], [400, "It goes out by itself on 1 January."]);
        assert.equal(db._docs("notifications").length, 0);
    });
    test("a month that's over can't be saved or sent; a bad plan says what's wrong", async () => {
        let r = await games({ action: "adminMonthPlanSave", month: "2026-11", items: [{ kind: "bp", title: "X", from: "2026-11-02" }] });
        assert.deepEqual([r.status, r.body.error], [400, "That month is over."]);
        r = await games({ action: "adminMonthPlanSave", month: "2027-01", items: [{ kind: "bp", title: "", from: "2027-01-02" }] });
        assert.deepEqual([r.status, r.body.error], [400, "Line 1: it needs a name (the hero, the boss…)."]);
        r = await games({ action: "adminMonthPlanGet", month: "x" });
        assert.deepEqual([r.status, r.body.error], [400, "Which month?"]);
        assert.equal(db._docs("monthPlans").length, 0);
    });
    test("saved after the 1st: 📣 Send now posts it once; changes after that change the Inbox message; delete takes both away", async () => {
        at(2027, 1, 3);
        let r = await games({ action: "adminMonthPlanSend", month: "2027-01" });
        assert.deepEqual([r.status, r.body.error], [400, "Save the plan first."]);
        await games({ action: "adminMonthPlanSave", ...JAN });
        r = await games({ action: "adminMonthPlanSend", month: "2027-01" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.posted, true);
        const n = db._data.get("notifications/month-2027-01");
        assert.deepEqual([n.type, n.title, n.sourceId, n.createdAt, n.plan.items.length], ["monthPlan", "🗓️ January in Kingdom Clash", "2027-01", Date.UTC(2027, 0, 3, 4), 4]);
        assert.ok(!("target" in n) && !("uid" in n), "for everyone");
        r = await games({ action: "adminMonthPlanSend", month: "2027-01" });
        assert.deepEqual([r.body.posted, r.body.already], [false, true], "once");
        r = await games({ action: "adminMonthPlanGet", month: "2027-01" });
        assert.equal(r.body.sent.at, Date.UTC(2027, 0, 3, 4));
        at(2027, 1, 4);
        r = await games({ action: "adminMonthPlanSave", month: "2027-01", items: [{ kind: "boss", title: "Kalidor", from: "2027-01-20" }] });
        assert.equal(r.body.updatedSent, true);
        const n2 = db._data.get("notifications/month-2027-01");
        assert.match(n2.body, /👹 Boss battle: Kalidor — 20 Jan/);
        assert.doesNotMatch(n2.body, /Merida/);
        assert.deepEqual([n2.createdAt, n2.edited, n2.plan.items[0].title], [Date.UTC(2027, 0, 3, 4), Date.UTC(2027, 0, 4, 4), "Kalidor"], "still from the 3rd (not new again)");
        r = await games({ action: "adminMonthPlanDelete", month: "2027-01" });
        assert.equal(r.status, 200);
        assert.equal(db._data.get("monthPlans/2027-01"), undefined);
        assert.equal(db._data.get("notifications/month-2027-01"), undefined);
    });
    test("📖 monthPlan (the Guide's 🗓️ + 📅 tiles): anyone, signed in or not — this month's and next month's as soon as they're saved (to plan ahead); edits and deletes show at once", async () => {
        require("../api/games.js")._internals.resetMonthPlan();
        const pub = async (token) => { const r = await games({ action: "monthPlan" }, token); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
        const titles = (b) => b.months.map(x => [x.month, x.plan && x.plan.items.map(it => it.title)]);
        assert.deepEqual(await pub(null), { ok: true, month: "2026-12", plan: null, months: [{ month: "2026-12", plan: null }, { month: "2027-01", plan: null }] }, "nothing saved: nothing");
        await games({ action: "adminMonthPlanSave", ...JAN });
        let b = await pub(null);
        assert.deepEqual(titles(b), [["2026-12", null], ["2027-01", ["Merida", "Weapon Forge", "Shai-Khold", "Clan hunt"]]], "next month's, saved (not out in the Inbox yet): there to plan ahead");
        assert.deepEqual([b.month, b.plan], ["2026-12", null], "…month/plan: still this month's (as before)");
        assert.deepEqual(await pub("player-token"), b, "signed in: the same");
        await games({ action: "adminMonthPlanSave", month: "2026-12", items: [{ kind: "hunt", title: "Clan hunt", from: "2026-12-31" }] });
        b = await pub(null);
        assert.deepEqual(titles(b), [["2026-12", ["Clan hunt"]], ["2027-01", ["Merida", "Weapon Forge", "Shai-Khold", "Clan hunt"]]], "this month's saved: at once (not a minute later)");
        assert.deepEqual(b.plan.items.map(it => it.title), ["Clan hunt"]);
        // a month after next: not yet
        await games({ action: "adminMonthPlanSave", month: "2027-02", items: [{ kind: "boss", title: "Arachnid", from: "2027-02-10" }] });
        assert.equal((await pub(null)).months.length, 2, "only this month and next");
        // the new month: January's this month, February's next
        at(2027, 1, 1, 1);
        b = await pub(null);
        assert.deepEqual(titles(b), [["2027-01", ["Merida", "Weapon Forge", "Shai-Khold", "Clan hunt"]], ["2027-02", ["Arachnid"]]], "1 January: January's and February's");
        await games({ action: "adminMonthPlanSend", month: "2027-01" });
        await games({ action: "adminMonthPlanSave", month: "2027-01", items: [{ kind: "boss", title: "Kalidor", from: "2027-01-20" }] });
        assert.deepEqual((await pub(null)).plan.items.map(it => it.title), ["Kalidor"], "an edit after it's sent: at once");
        await games({ action: "adminMonthPlanDelete", month: "2027-02" });
        assert.equal((await pub(null)).months[1].plan, null, "next month's deleted: gone at once");
        await games({ action: "adminMonthPlanDelete", month: "2027-01" });
        assert.equal((await pub(null)).plan, null, "deleted: gone");
        // a new month: not last month's answer from 40 seconds ago (the minute's cache is that month's only)
        require("../api/games.js")._internals.resetMonthPlan();
        Date.now = () => Date.UTC(2027, 0, 31, 15, 59, 30); // (23:59:30 on 31 January, the site's day)
        assert.equal((await pub(null)).month, "2027-01");
        await db.collection("monthPlans").doc("2027-02").set({ month: "2027-02", items: [{ kind: "boss", title: "Arachnid", from: "2027-02-10", to: "2027-02-10", note: "" }], at: Date.now() });
        await db.collection("monthPlans").doc("2027-03").set({ month: "2027-03", items: [{ kind: "bp", title: "Merida", from: "2027-03-05", to: "2027-03-11", note: "" }, { kind: "boss", title: "Kalidor", from: "2027-03-20", to: "2027-03-20", note: "" }], at: Date.now() });
        Date.now = () => Date.UTC(2027, 0, 31, 16, 0, 10); // (00:00:10 on 1 February)
        b = await pub(null);
        assert.deepEqual([b.month, b.months.map(x => x.month), b.months.map(x => x.plan && x.plan.items.length)], ["2027-02", ["2027-02", "2027-03"], [1, 2]], "midnight: February's and March's");
        // December → January: next month's in the new year
        require("../api/games.js")._internals.resetMonthPlan();
        at(2027, 12, 15);
        assert.deepEqual((await pub(null)).months.map(x => x.month), ["2027-12", "2028-01"]);
        // a saved plan that's broken (put in by hand): not shown, the rest still is
        require("../api/games.js")._internals.resetMonthPlan();
        await db.collection("monthPlans").doc("2027-12").set({ month: "2027-12", items: [{ kind: "nope", title: "", from: "x" }] });
        assert.deepEqual((await pub(null)).months, [{ month: "2027-12", plan: null }, { month: "2028-01", plan: null }]);
    });
});

describe("🗓️ the 1st of the month (the daily cron)", () => {
    const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
    const FCM = "https://fcm.googleapis.com/fcm/send/abc123";
    let db, pushed, realNow;
    const realFetch = global.fetch;
    const cron = () => call("weekly-notify.js", { method: "GET", auth: "Bearer ci-cron-secret" });
    beforeEach(() => {
        db = memoryFirestore(); state.db = db; realNow = Date.now; pushed = [];
        process.env.VAPID_PUBLIC_KEY = P.b64u(ecdh.getPublicKey()); process.env.VAPID_PRIVATE_KEY = P.b64u(ecdh.getPrivateKey());
        global.fetch = async (url) => { if (!P.okEndpoint(String(url))) throw new Error("TEST: not a push service: " + url); pushed.push(String(url)); return { ok: true, status: 201, json: async () => ({}), text: async () => "" }; };
        db._data.set("pushSubs/a", { endpoint: FCM, uid: null, createdAt: 1 });
    });
    afterEach(() => { Date.now = realNow; global.fetch = realFetch; delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY; });

    test("1 February: February's plan to everyone's Inbox and one push; not again that day; not on the 2nd", async () => {
        db._data.set("monthPlans/2027-02", { month: "2027-02", items: [{ kind: "bp", title: "Dark Knight", from: "2027-02-02", to: "2027-02-08", note: "" }, { kind: "boss", title: "Arachnid", from: "2027-02-10", to: "2027-02-10", note: "" }] });
        Date.now = () => Date.UTC(2027, 0, 31, 15, 50); // 31 January, still (the site's day)
        assert.equal((await cron()).body.month, null);
        Date.now = () => Date.UTC(2027, 0, 31, 16, 5); // just after the site's midnight: 1 February
        const before = pushed.length;
        const r = await cron();
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.month.posted, r.body.month.month, r.body.month.push.sent], [true, "2027-02", 1]);
        const n = db._data.get("notifications/month-2027-02");
        assert.deepEqual([n.type, n.title], ["monthPlan", "🗓️ February in Kingdom Clash"]);
        assert.match(n.body, /🎟️ Battle pass: Dark Knight — 2–8 Feb\n👹 Boss battle: Arachnid — 10 Feb/);
        const latest = db._data.get("pushNotices/latest");
        assert.deepEqual([latest.title, latest.body, latest.url, latest.tag], ["🗓️ February in Kingdom Clash", "What's on this month: battle pass and boss battle — tap to see the calendar.", "?open=inbox", "month"]);
        const sent = pushed.length - before;
        assert.equal(sent, 1, "one push: 1 February 2027 is a Monday — the weekly giveaway's post goes in without one");
        assert.equal(r.body.posted, true, "the weekly post went in");
        assert.deepEqual(r.body.push, { skipped: "another notice went this run" });
        Date.now = () => Date.UTC(2027, 1, 1, 9);
        const r2 = await cron();
        assert.deepEqual([r2.body.month.posted, r2.body.month.already], [false, true]);
        assert.equal(pushed.length - before, sent, "pushed once");
        Date.now = () => Date.UTC(2027, 1, 2, 4);
        assert.equal((await cron()).body.month, null, "the 2nd: nothing");
    });
    test("no plan put in: nothing goes out (the admin can 📣 send it later)", async () => {
        Date.now = () => Date.UTC(2027, 1, 28, 16, 5); // 1 March
        const r = await cron();
        assert.deepEqual(r.body.month, { ok: true, posted: false, reason: "no plan" });
        assert.equal(db._docs("notifications").filter(x => x.type === "monthPlan").length, 0);
    });
    test("1 January: the 📅 New Year Calendar's push goes, the month's goes in the Inbox without one (one notice at a time)", async () => {
        db._data.set("monthPlans/2027-01", { month: "2027-01", items: JAN.items });
        Date.now = () => Date.UTC(2026, 11, 31, 16, 5);
        const r = await cron();
        assert.equal(r.body.calendar.posted, true);
        assert.deepEqual([r.body.month.posted, r.body.month.push], [true, null]);
        assert.ok(db._data.get("notifications/month-2027-01"));
        assert.equal(db._data.get("pushNotices/latest").title, "🎆 The New Year Calendar is here!");
    });
});

describe("🗓️ where players see it", () => {
    test("the Inbox: a 🗓️ message whose button opens the month as a calendar", () => {
        const home = read("index.html");
        assert.match(home, /<script src="month-plan-core\.js"><\/script>/);
        assert.match(home, /calendarNew: "📅", monthPlan: "🗓️"/);
        assert.match(home, /if \(n\.type === "monthPlan" && n\.plan && window\.MonthPlanCore\) return `<button class="btn-primary" style="\$\{style\}" onclick="openInboxMonth\(\$\{jsArgHome\(n\.id\)\}\)">🗓️ See the calendar<\/button>`;/);
        assert.match(home, /window\.MonthPlanCore\.openSheet\(document, n\.plan\)/);
    });
    test("admin.html: the form, with the message and calendar previewed", () => {
        const a = read("admin.html");
        assert.match(a, /<script src="month-plan-core\.js"><\/script>/);
        for (const id of ["monthPlanSection", "mpaMonth", "mpaItems", "mpaMsg", "mpaCal", "mpaSave", "mpaSend", "mpaDelete"]) assert.ok(a.includes(`id="${id}"`), id);
        for (const act of ["adminMonthPlanGet", "adminMonthPlanSave", "adminMonthPlanSend", "adminMonthPlanDelete"]) assert.ok(a.includes(`"${act}"`), act);
    });
});
