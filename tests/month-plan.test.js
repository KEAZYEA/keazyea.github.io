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
        assert.deepEqual(MP.KINDS.map(k => k.id), ["bp", "boss", "hunt", "clash", "event", "wheel", "arena", "other"]); // (⚔️ clash: 2027-01-01, the Guide's calendar)
        assert.deepEqual(MP.kindOf("arena"), { id: "arena", icon: "🏟️", name: "Arena pass", color: "#ff8a65" });
        const c = MP.clean({ month: "2027-01", items: [{ kind: "arena", title: "Stone Golem", from: "2027-01-02", to: "2027-01-15" }] });
        assert.equal(c.error, undefined);
        assert.deepEqual(c.plan.items.map(it => [it.kind, it.title, it.from, it.to]), [["arena", "Stone Golem", "2027-01-02", "2027-01-15"]]);
    });
    test("🎡 the Wheel of Fortune's turn (the user, 2027-01-02: \"today is the first day of general … it should follow this order\", 4 days each)", () => {
        const T = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "data", "guide-tiles.json"), "utf8")), W = T.wheel;
        // the user's order: Charon | Immortals, Zeirath | Storm Mistress, Merida | Huntress, Dark Knight | Headless, General | Huntress, Tiberius | Paladins, Mortimer | Monks
        assert.deepEqual(W.order.map(x => x.name), ["Charon the Blazing", "Zeirath the Lord of Lightning", "Merida", "Dark Knight", "General", "Tiberius the Indefatigable", "Mortimer the Damned"]);
        assert.deepEqual([W.days, W.from, W.first], [4, "2027-01-02", "general"]);
        // each hero and troop as the game's own Wheel of Fortune has them (Merida AND General: Hunter — the user's "Huntress repeats" is right)
        const odds = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "data", "odds.json"), "utf8"));
        for (const x of W.order) {
            const w = odds.wheels.find(v => v.hero === x.hero);
            assert.ok(w, x.name + ": a Wheel of Fortune");
            assert.equal(w.heroName, x.name);
            assert.ok(w.prizes.some(it => it.id.startsWith("squad_") && it.name === x.troop + " x1"), x.name + ": the troop " + x.troop);
            assert.ok(w.steps.some(st => st.at === 25 && st.name === x.name + " x1"), x.name + " x1 for sure at 25 spins");
        }
        const at = (d) => { const x = MP.wheelAt(W, d); return [x.name, x.from, x.to]; };
        assert.deepEqual(at("2027-01-02"), ["General", "2027-01-02", "2027-01-05"], "2 January: General's first day");
        assert.deepEqual(at("2027-01-05"), ["General", "2027-01-02", "2027-01-05"]);
        assert.deepEqual(at("2027-01-06"), ["Tiberius the Indefatigable", "2027-01-06", "2027-01-09"]);
        assert.deepEqual(at("2027-01-14"), ["Charon the Blazing", "2027-01-14", "2027-01-17"], "after Mortimer: back to the top");
        assert.deepEqual(at("2027-01-30"), ["General", "2027-01-30", "2027-02-02"], "28 days on: General again");
        assert.deepEqual(at("2027-01-01"), ["Dark Knight", "2026-12-29", "2027-01-01"], "before: the turn counted back");
        // the user's own dates (2027-01-02: "06/04/2026 was the immortal 11/26/2025 was zeirath 03/01/2024 was dark knight") — the same turn, unbroken since 2024
        assert.deepEqual(at("2026-06-04"), ["Charon the Blazing", "2026-06-04", "2026-06-07"]);
        assert.deepEqual(at("2025-11-26"), ["Zeirath the Lord of Lightning", "2025-11-24", "2025-11-27"]);
        assert.deepEqual(at("2024-03-01"), ["Dark Knight", "2024-02-27", "2024-03-01"]);
        assert.deepEqual(MP.wheelWhen(W, "general", "2027-01-03"), { now: { from: "2027-01-02", to: "2027-01-05" }, next: { from: "2027-01-30", to: "2027-02-02" } });
        assert.deepEqual(MP.wheelWhen(W, "cursedGiant", "2027-01-03"), { now: null, next: { from: "2027-01-10", to: "2027-01-13" } });
        assert.equal(MP.wheelAt(null, "2027-01-02"), null);
        // the calendar: a line a turn, from 2 January on (none in December), with its troop and the 25-spin hero
        const lines = MP.gameItems(T, "2027-01").filter(x => x.kind === "wheel");
        assert.deepEqual(lines.map(it => [it.title, it.from, it.to]), [["General", "2027-01-02", "2027-01-05"], ["Tiberius the Indefatigable", "2027-01-06", "2027-01-09"], ["Mortimer the Damned", "2027-01-10", "2027-01-13"], ["Charon the Blazing", "2027-01-14", "2027-01-17"], ["Zeirath the Lord of Lightning", "2027-01-18", "2027-01-21"], ["Merida", "2027-01-22", "2027-01-25"], ["Dark Knight", "2027-01-26", "2027-01-29"], ["General", "2027-01-30", "2027-02-02"]]);
        assert.equal(lines[0].note, "🎡 Wheel of Fortune · the troop: Hunter · General x1 for sure at 25 spins");
        assert.equal(MP.gameItems(T, "2026-12").filter(x => x.kind === "wheel").length, 0);
        assert.deepEqual(MP.onNow(MP.monthItems("2027-01", null, T), "2027-01-03").map(i => i.title).slice(0, 2), ["Clan Clash", "General"]);
        // each with its hero's picture (and the pictures are there)
        const mi = MP.monthItems("2027-01", null, T).filter(x => x.kind === "wheel");
        assert.deepEqual(mi.map(x => x.feat), ["general", "doubleShield", "cursedGiant", "undeadWarrior", "lightningElemental", "accurateMerida", "darkKnight", "general"]);
        for (const x of W.order) assert.ok(require("fs").existsSync(require("path").join(__dirname, "..", "images", "thumbs", x.hero.toUpperCase() + ".jpg")), x.hero);
        assert.match(MP.lineHtml(mi[0], { left: "2027-01-03" }), /<img src="images\/thumbs\/GENERAL\.jpg"/);
    });
    test("🕗 the game's day: it resets at 00:00 UTC (the user, 2027-01-02) — the Guide's calendar and tiles go by it, not the phone's date", () => {
        assert.equal(MP.gameDay(new Date(Date.UTC(2027, 0, 2, 23, 59))), "2027-01-02", "just before the reset: still the 2nd (in Asia the phone says the 3rd)");
        assert.equal(MP.gameDay(new Date(Date.UTC(2027, 0, 3, 0, 0))), "2027-01-03", "the reset: the 3rd");
        assert.match(MP.gameDay(), /^\d{4}-\d\d-\d\d$/);
        const IDX = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
        assert.equal((IDX.match(/today = MP\.gameDay\(\)/g) || []).length, 3, "the calendar tile, the month, a tapped day");
        assert.doesNotMatch(IDX, /MP\.localDay\(\)/);
        assert.match(IDX, /const tileDay = \(\) => new Date\(\)\.toISOString\(\)\.slice\(0, 10\);/);
        assert.match(IDX, /MP\.wheelAt\(R, day\)/);
        const MODES = fs.readFileSync(path.join(__dirname, "..", "modes.html"), "utf8");
        assert.match(MODES, /const today = \(\) => new Date\(\)\.toISOString\(\)\.slice\(0, 10\);[^\n]*\n\s*const nowPass/);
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
        assert.deepEqual(show("2027-01").filter(x => x[0] !== "wheel"), [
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
        assert.deepEqual(await pub(null), { ok: true, month: "2026-12", plan: null, months: [{ month: "2026-12", plan: null }, { month: "2027-01", plan: null }], past: [] }, "nothing saved: nothing");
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
        assert.deepEqual(b.past.map(x => [x.month, x.plan.items.map(it => it.title)]), [["2026-12", ["Clan hunt"]]], "…and December's, gone by (the 📍 calendar's ‹)");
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

// (2027-01-01, the user: "this shows all previous months + the current month and the next month")
describe("📍 the Guide's calendar: every month gone by, with its plan", () => {
    test("past = the months before this one that have a plan, oldest first, the last 24 at most — a broken one, or one filed under another month, left out", async () => {
        const { state, memoryFirestore, call } = require("./api-harness");
        const db = memoryFirestore(); state.db = db;
        require("../api/games.js")._internals.resetMonthPlan();
        const real = Date.now; Date.now = () => Date.UTC(2027, 0, 10, 4);
        try {
            const put = (m, title) => db._data.set("monthPlans/" + m, { month: m, items: [{ kind: "boss", title, from: m + "-05", to: m + "-05", note: "" }] });
            for (let i = 0; i < 27; i++) { const d = new Date(Date.UTC(2024, 9 + i, 1)); put(d.toISOString().slice(0, 7), "B" + i); } // Oct 2024 … Dec 2026: 25 good ones
            put("2027-01", "Now"); put("2027-02", "Next"); put("2027-03", "Later");
            db._data.set("monthPlans/2026-12", { month: "2026-12", items: [{ kind: "nope", title: "", from: "x" }] }); // broken
            db._data.set("monthPlans/2026-05", { month: "2026-12", items: [{ kind: "boss", title: "Wrong", from: "2026-12-05" }] }); // filed under another month (December's is broken: this mustn't stand in for it)
            const r = await call("games.js", { body: { action: "monthPlan" } });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            const past = r.body.past.map(x => x.month);
            assert.equal(past.length, 24);
            assert.deepEqual([past[0], past[23]], ["2024-11", "2026-11"], "oldest first (October 2024 is the 25th back: left off), up to last month");
            assert.ok(!past.includes("2026-12") && !past.includes("2026-05") && !past.includes("2027-01"), "no broken one, no wrong one, not this month");
            assert.deepEqual(r.body.months.map(x => x.plan.items[0].title), ["Now", "Next"]);
            assert.ok(!JSON.stringify(r.body).includes("Later"), "a month after next: not yet");
        } finally { Date.now = real; }
    });
});

/* 📍 The Guide's calendar (2027-01-01, the user: "make the jan and feb the calendar as a proper calendar … u are here … all
   previous months + the current month and the next month … what is going on today e.g. clan clash, new tower mode, new pass
   etc, and how long it last for") — month-plan-core.js's part of it (the page: index.html paintCalendar). */
describe("📍 the Guide's calendar (month-plan-core.js)", () => {
    const T = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "data", "guide-tiles.json"), "utf8"));
    test("⚔️ a clan's week, the game's: 🏹 Clan Hunt Monday to Wednesday, ⚔️ Clan Clash Thursday to Sunday", () => {
        assert.deepEqual(MP.kindOf("clash"), { id: "clash", icon: "⚔️", name: "Clan clash", color: "#ffb74d" });
        const w = (d) => { const x = MP.clanWeek(d); return [x.kind, x.from, x.to]; };
        assert.deepEqual(w("2027-01-01"), ["clash", "2026-12-31", "2027-01-03"], "Friday 1 January: the Clash from Thursday 31 December");
        assert.deepEqual(w("2027-01-03"), ["clash", "2026-12-31", "2027-01-03"], "Sunday: its last day");
        assert.deepEqual(w("2027-01-04"), ["hunt", "2027-01-04", "2027-01-06"], "Monday: a Hunt to Wednesday");
        assert.deepEqual(w("2027-01-06"), ["hunt", "2027-01-04", "2027-01-06"]);
        assert.deepEqual(w("2027-01-07"), ["clash", "2027-01-07", "2027-01-10"], "Thursday: the Clash");
        assert.equal(MP.clanWeek("2027-02-30"), null);
    });
    test("a month: the admin's plan + the game's own dates not in it already (each once); the pass's hero / the Arena troop's picture", () => {
        const plan = { month: "2027-01", items: [{ kind: "event", title: "🗼 Tower mode", from: "2027-01-01", to: "2027-01-07", note: "" }, { kind: "bp", title: "Sound of the Forest", from: "2026-12-26", to: "2027-01-15", note: "mine" }] };
        const its = MP.monthItems("2027-01", plan, T);
        assert.deepEqual(its.map(it => it.title), ["📚 Library season", "Sound of the Forest", "Furious Berserkers", "🗼 Tower mode", "General", "Tiberius the Indefatigable", "Mortimer the Damned", "🏟️ Arena season 96", "Charon the Blazing", "Storm of the Seas", "Zeirath the Lord of Lightning", "📚 Library season", "Merida", "🏟️ Arena season 97", "Dark Knight", "General"]);
        assert.equal(its.find(it => it.title === "Sound of the Forest").note, "mine", "the admin's own line kept (not the game's twice)");
        assert.deepEqual([its.find(it => it.title === "Sound of the Forest").feat, its.find(it => it.title === "Furious Berserkers").feat, its.find(it => it.title === "Storm of the Seas").feat], ["bardHero", "mountainsChampion", "undeadPirate"]);
        assert.equal(its.find(it => it.title === "🗼 Tower mode").feat, undefined);
        assert.deepEqual(MP.monthItems("2027-01", null, null), [], "nothing known: nothing");
    });
    test("📍 what's on a day: the clan's week first, then what started that day, then what ends soonest — each with how long it's on for", () => {
        const plan = { month: "2027-01", items: [{ kind: "event", title: "🗼 Tower mode", from: "2027-01-01", to: "2027-01-07", note: "" }] };
        const its = MP.monthItems("2027-01", plan, T), on = MP.onNow(its, "2027-01-01");
        assert.deepEqual(on.map(it => [it.title, MP.leftText(it, "2027-01-01")]), [["Clan Clash", "3 days left — till Sun 3 Jan"], ["🗼 Tower mode", "7 days left — till Thu 7 Jan"], ["Furious Berserkers", "10 days left — till Sun 10 Jan"], ["Sound of the Forest", "15 days left — till Fri 15 Jan"], ["📚 Library season", "20 days left — till Wed 20 Jan"]]);
        assert.deepEqual([MP.leftText({ to: "2027-01-03" }, "2027-01-03"), MP.leftText({ to: "2027-01-03" }, "2027-01-02"), MP.leftText({ to: "2027-01-03" }, "2027-01-01")], ["Last day today", "Ends tomorrow", "3 days left — till Sun 3 Jan"]);
        assert.deepEqual(MP.onNow(its.concat(its), "2027-01-01").length, 5, "the same thing from two months: once");
        assert.match(MP.lineHtml(on[1], { left: "2027-01-01" }), /🆕 New today · 7 days left/);
        assert.doesNotMatch(MP.lineHtml(on[2], { left: "2027-01-01" }), /New today/);
        assert.doesNotMatch(MP.lineHtml(on[0], { left: "2026-12-31" }), /New today/, "the clan's week isn't new each week");
        // new today comes first even when it goes on longest
        const long = MP.onNow(its.concat([{ kind: "bp", title: "A long new pass", from: "2027-01-01", to: "2027-01-30", note: "" }]), "2027-01-01");
        assert.deepEqual(long.map(it => it.title).slice(0, 4), ["Clan Clash", "🗼 Tower mode", "A long new pass", "Furious Berserkers"]);
    });
    test("⏭️ what starts in the next 2 weeks (not today's, not later)", () => {
        const its = MP.monthItems("2027-01", null, T).concat(MP.monthItems("2027-02", null, T));
        assert.deepEqual(MP.soon(its, "2027-01-01", 14).map(it => [it.title, MP.startText(it, "2027-01-01")]), [["General", "Starts tomorrow — Sat 2 Jan"], ["Tiberius the Indefatigable", "Starts in 5 days — Wed 6 Jan"], ["Mortimer the Damned", "Starts in 9 days — Sun 10 Jan"], ["🏟️ Arena season 96", "Starts in 10 days — Mon 11 Jan"], ["Charon the Blazing", "Starts in 13 days — Thu 14 Jan"]]);
        assert.deepEqual(MP.soon(its, "2027-01-10", 14).map(it => [it.title, MP.startText(it, "2027-01-10")]), [["🏟️ Arena season 96", "Starts tomorrow — Mon 11 Jan"], ["Charon the Blazing", "Starts in 4 days — Thu 14 Jan"], ["Storm of the Seas", "Starts in 6 days — Sat 16 Jan"], ["Zeirath the Lord of Lightning", "Starts in 8 days — Mon 18 Jan"], ["📚 Library season", "Starts in 11 days — Thu 21 Jan"], ["Merida", "Starts in 12 days — Fri 22 Jan"]]);
    });
    test("the month, a phone calendar: a box a day (today, tapped, gone by), each listing what's on in short coloured lines; names escaped", () => {
        const its = [{ kind: "event", title: "<b>x</b>", from: "2027-01-01", to: "2027-01-02", note: "" }];
        const h = MP.calendarHtml("2027-01", its, { today: "2027-01-06", sel: "2027-01-02" });
        assert.equal((h.match(/class="kcal-day off"/g) || []).length, 4, "1 January 2027 is a Friday (and the 31st a Sunday)");
        assert.equal((h.match(/data-day="2027-01-\d\d"/g) || []).length, 31);
        assert.match(h, /^<div class="kcal-grid" role="group" aria-label="January 2027"><span class="kcal-wd">Mon<\/span><span class="kcal-wd">Tue<\/span>/);
        assert.match(h, /<button type="button" class="kcal-day today" data-day="2027-01-06" aria-label="Wed 6 Jan — you are here: Clan hunt Clan Hunt" aria-current="date"><span class="kcal-n">6<\/span><span class="kcal-evs" aria-hidden="true"><span class="kcal-ev" style="--kb:#2563eb"><i>🏹<\/i>Hunt<\/span><\/span><\/button>/);
        assert.match(h, /class="kcal-day past sel" data-day="2027-01-02" aria-label="Sat 2 Jan: Clan clash Clan Clash, Event &lt;b&gt;x&lt;\/b&gt;">/);
        // its first day: a white edge (start); its last: outlined, 🏁 (end) — a different look for a start and an end (the user)
        assert.match(h, /data-day="2027-01-01"[^>]*><span class="kcal-n">1<\/span><span class="kcal-evs" aria-hidden="true"><span class="kcal-ev" style="--kb:#ea580c"><i>⚔️<\/i>Clash<\/span><span class="kcal-ev start" style="--kb:#7c3aed"><i>🎉<\/i>&lt;b&gt;x&lt;\/b&gt;<\/span><\/span>/);
        assert.match(h, /data-day="2027-01-02"[^>]*>.*?<span class="kcal-ev end" style="--kb:#7c3aed"><i>🏁<\/i>&lt;b&gt;x&lt;\/b&gt;<\/span><\/span><\/button>/);
        assert.match(h, /class="kcal-day" data-day="2027-01-07"/, "a day to come: plain");
        assert.equal((h.match(/aria-current/g) || []).length, 1);
        assert.doesNotMatch(h, /<b>x<\/b>/);
        assert.doesNotMatch(h, /kcal-key|📍|kcal-more/, "no colour key, no pin (🧑 the commander stands on today), nothing held back");
    });
    test("what each thing is, said: Battle pass, Arena, Boss… (not when its name says it); on the lines too", () => {
        const t = (kind, title) => MP.tagOf({ kind, title });
        assert.deepEqual([t("bp", "Sound of the Forest"), t("arena", "Furious Berserkers"), t("arena", "🏟️ Arena season 96"), t("boss", "Kalidor"), t("event", "🗼 Tower mode"), t("wheel", "Merida"), t("clash", "Clan Clash"), t("hunt", "Dragon hunt"), t("other", "x"), t("bp", "Pass of kings")],
            ["Battle pass", "Arena", "", "Boss", "Event", "Wheel of Fortune", "", "", "", ""]);
        assert.match(MP.lineHtml({ kind: "bp", title: "Sound of the Forest", from: "2027-01-01", to: "2027-01-15", note: "" }), /<span class="kcal-tx"><small class="kcal-kind">Battle pass<\/small><b>Sound of the Forest<\/b>/);
        assert.match(MP.lineHtml({ kind: "clash", title: "Clan Clash", from: "2027-01-01", to: "2027-01-03", note: "" }), /<span class="kcal-tx"><b>Clan Clash<\/b>/);
    });
    test("📦 EVERYTHING on a day in its box (the user: \"not just a clash, where there is still arena, battle pass, an event\"): the clan's week first, then by kind; a colour each", () => {
        const its = [
            { kind: "bp", title: "Sound of the Forest", from: "2026-12-20", to: "2027-01-15", note: "" },
            { kind: "bp", title: "Storm of the Seas", from: "2027-01-16", to: "2027-02-05", note: "" },
            { kind: "arena", title: "Furious Berserkers", from: "2027-01-01", to: "2027-01-10", note: "" },
            { kind: "arena", title: "🏟️ Arena season 96", from: "2027-01-11", to: "2027-01-24", note: "" },
            { kind: "event", title: "📚 Library season", from: "2027-01-01", to: "2027-01-20", note: "" },
            { kind: "event", title: "🗼 Tower mode", from: "2027-01-01", to: "2027-01-07", note: "" },
            { kind: "boss", title: "Kalidor", from: "2027-01-20", to: "2027-01-20", note: "" },
            { kind: "hunt", title: "Clan hunt", from: "2027-01-05", to: "2027-01-07", note: "" },      // the week's own (the admin's dates a day off): not twice
            { kind: "hunt", title: "Dragon hunt", from: "2027-01-05", to: "2027-01-05", note: "" },    // another hunt: shown
            { kind: "wheel", title: "Merida", from: "2027-01-09", to: "2027-01-09", note: "" }];
        const L = (d) => MP.dayLines(d, its).map(x => x.text + (x.start ? " ▌" : "") + (x.end ? " end" : ""));
        assert.deepEqual(L("2027-01-05"), ["🏹 Hunt", "🎟️ Sound of the Forest", "🏹 Dragon hunt ▌", "📚 Library season", "🗼 Tower mode", "🏟️ Furious Berserkers"],
            "a season's middle day too (Sound of the Forest began in December); the plan's own Clan hunt not twice; a one-day thing: its start");
        assert.deepEqual(L("2027-01-07"), ["⚔️ Clash", "🎟️ Sound of the Forest", "📚 Library season", "🏁 Tower mode end", "🏟️ Furious Berserkers"], "the clan's week: no start / end marks");
        assert.deepEqual(L("2027-01-10"), ["⚔️ Clash", "🎟️ Sound of the Forest", "📚 Library season", "🏁 Furious Berserkers end"]);
        assert.deepEqual(L("2027-01-11"), ["🏹 Hunt", "🎟️ Sound of the Forest", "📚 Library season", "🏟️ Arena season 96 ▌"], "the next Arena season on the same line as the last");
        assert.deepEqual(L("2027-01-15").slice(1, 2), ["🏁 Sound of the Forest end"]); assert.deepEqual(L("2027-01-16").slice(1, 2), ["🎟️ Storm of the Seas ▌"]);
        assert.deepEqual(L("2027-01-20"), ["🏹 Hunt", "🎟️ Storm of the Seas", "👹 Kalidor ▌", "🏁 Library season end", "🏟️ Arena season 96"]);
        assert.deepEqual(L("2027-01-09"), ["⚔️ Clash", "🎟️ Sound of the Forest", "📚 Library season", "🎡 Merida ▌", "🏟️ Furious Berserkers"]);
        const h = MP.calendarHtml("2027-01", its, {}), cell = (d) => h.match(new RegExp(`data-day="${d}"[^>]*>(.*?)</button>`))[1];
        assert.equal((cell("2027-01-05").match(/class="kcal-ev[ "]/g) || []).length, 6, "all 6 in the box, nothing held back");
        assert.match(cell("2027-01-20"), /<span class="kcal-ev" style="--kb:#2563eb"><i>🏹<\/i>Hunt<\/span><span class="kcal-ev" style="--kb:#a16207"><i>🎟️<\/i>Storm of the Seas<\/span><span class="kcal-ev start" style="--kb:#991b1b"><i>👹<\/i>Kalidor<\/span><span class="kcal-ev end" style="--kb:#7c3aed"><i>🏁<\/i>Library season<\/span><span class="kcal-ev" style="--kb:#db2777"><i>🏟️<\/i>Arena season 96<\/span>/,
            "a colour each: 🏹 blue, 🎟️ gold, 👹 red, 🎉 purple, 🏟️ pink (a name's own sign kept: 📚)");
        assert.match(cell("2027-01-09"), /--kb:#15803d"><i>🎡<\/i>Merida/); assert.match(MP.calendarHtml("2027-01", [], {}), /--kb:#ea580c"><i>⚔️<\/i>Clash/);
        assert.equal(new Set(["#2563eb", "#a16207", "#991b1b", "#7c3aed", "#db2777", "#15803d", "#ea580c"]).size, 7);
        // a box held to fewer lines (lines: n): n − 1 shown + "+the rest"
        assert.match(MP.calendarHtml("2027-01", its, { lines: 3 }), /data-day="2027-01-05"[^>]*>.*?<span class="kcal-more">\+4<\/span><\/span><\/button>/);
        // a month that starts on a Wednesday and ends on a Thursday (September 2027); the 31st alone on the last row (May 2027)
        assert.match(MP.calendarHtml("2027-09", []), /data-day="2027-09-01"[^>]*>.*?<i>🏹<\/i>Hunt<\/span><\/span><\/button>/);
        assert.match(MP.calendarHtml("2027-09", []), /data-day="2027-09-30"[^>]*>.*?<i>⚔️<\/i>Clash<\/span><\/span><\/button>/);
        assert.equal((MP.calendarHtml("2027-05", []).match(/class="kcal-day off"/g) || []).length, 5 + 6, "May 2027: from a Saturday, the 31st a Monday");
        // what a season is (10 days or more) — for the seasons list
        assert.deepEqual(its.map(MP.isLong), [true, true, true, true, true, false, false, false, false, false]);
        assert.equal(MP.isLong(MP.clanWeek("2027-01-01")), false);
    });
    test("🗓️ a page of its own, opened by the Guide's first button; the 🗓️ / 📅 tiles gone", () => {
        const home = require("fs").readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8");
        const guide = home.slice(home.indexOf('<div class="home-page-content" id="page-guide">'), home.indexOf('<div class="home-page-content" id="page-calendar">'));
        const page = home.slice(home.indexOf('<div class="home-page-content" id="page-calendar">'), home.indexOf('<div class="home-page-content" id="page-gear">'));
        assert.ok(guide.length > 100 && page.length > 100);
        assert.doesNotMatch(guide, /id="kcCal"|id="kcCalToday"/, "not on the Guide any more");
        assert.ok(page.indexOf('<section class="kcal" id="kcCal"') > 0 && page.indexOf('id="kcCalGrid"') < page.indexOf('<section class="kcal-now" id="kcCalToday"'), "its page: the month, then 📍 what's on today");
        assert.doesNotMatch(home, /kcCalSeasons|timelineHtml|weekBars/, "no seasons strip, no bars (the user: \"sloppy\") — a phone calendar");
        assert.doesNotMatch(home, /data-kc="month"|data-kc="nextMonth"/);
        assert.match(home, /if \(part === "calendar"\) \{ cameFromGuide = "calendar"; goToPage\("calendar"\); return; \}/);
        assert.match(home, /if \(page === "guide" \|\| page === "calendar"\) loadGuideMonth\(\);/);
        assert.match(home, /box\.innerHTML = MP\.calendarHtml\(m, items, \{ today, sel: cal\.sel \}\);/);
        assert.match(home, /const today = MP\.gameDay\(\), R = calRange\(\);/); // (the game's day, 00:00 UTC)
    });
});
