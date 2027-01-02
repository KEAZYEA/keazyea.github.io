/* 🎡 Spin odds (odds.html, 2026-12-31): the user — "yes u can add in both spinners and the wheel". Checks
   data/odds.json (every wheel adds up, each event wheel has one guaranteed prize and its pity) and odds-core.js
   (the exact chances — never rounded — the "at least one in N spins" chance, picking by weight and the pity).
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const O = require("../odds-core.js");

const ROOT = path.join(__dirname, "..");
const RAW = fs.readFileSync(path.join(ROOT, "data", "odds.json"), "utf8");
const DATA = JSON.parse(RAW);
const PAGE = fs.readFileSync(path.join(ROOT, "odds.html"), "utf8");
const ev = (id) => { const e = DATA.events.find(x => x.id === id); return { id: e.id, total: e.total, pity: e.pity, prizes: e.prizes }; };

describe("🎡 data/odds.json", () => {
    test("7 Wheel of Fortune heroes and 5 event wheels, each prize named", () => {
        assert.deepEqual(DATA.wheels.map(w => w.heroName), ["Merida", "Dark Knight", "General", "Tiberius the Indefatigable", "Mortimer the Damned", "Charon the Blazing", "Zeirath the Lord of Lightning"]);
        assert.deepEqual(DATA.events.map(e => e.name), ["Awakening the Heavens", "Awakening the Abyss", "Weapon Forge", "Armor Workshop", "ICE PATH"]);
        for (const w of [...DATA.wheels, ...DATA.events]) for (const p of w.prizes) {
            assert.ok(typeof p.name === "string" && p.name.length > 2 && !/_|undefined|null/.test(p.name), w.id + ": " + p.id + " → " + p.name);
            assert.ok(Number.isInteger(p.w) && p.w > 0, p.id);
        }
    });
    test("every wheel's total is its weights added up (so each chance is weight ÷ total)", () => {
        for (const w of [...DATA.wheels, ...DATA.events]) assert.equal(O.totalOf(w), w.total, w.id);
        for (const w of DATA.wheels) assert.equal(w.total, 200, w.id);
        for (const e of DATA.events) assert.equal(e.total, 10000, e.id);
    });
    test("the Wheel of Fortune: no pity, the same odds on every hero's wheel, rewards at 10/25/50/100/150/200 spins", () => {
        const shape = (w) => w.prizes.map(p => p.w);
        for (const w of DATA.wheels) {
            assert.ok(!w.prizes.some(p => p.g), w.id);
            assert.deepEqual(shape(w), shape(DATA.wheels[0]), w.id);
            assert.deepEqual(w.steps.map(s => s.at), [10, 25, 50, 100, 150, 200], w.id);
            assert.equal(w.prizes[0].name, w.heroName + " x1", "the hero is on its own wheel: " + w.id);
            assert.deepEqual(w.steps.filter(s => s.name.startsWith(w.heroName)).map(s => s.at), [25, 100, 200], w.id);
        }
        assert.ok(DATA.wofRules.some(r => /120 gems/.test(r)), "the 💎 120 a spin the page shows");
        assert.deepEqual(O.WOF_PRICE, { one: 120, ten: 1000 }); // (1,000 💎 for 10 — the user, 2026-12-31)
        assert.match(PAGE, /const PRICE = O\.WOF_PRICE;/);
    });
    test("each event wheel: one guaranteed prize, and its pity", () => {
        const want = { casinoRoulette_1: ["Elevate x1", 100], casinoRoulette_2: ["Dread x1", 100], casinoRouletteReflectWeapon_new: ["Weapon x30 (your pick: Absorption Hammer or Mirage Glaive)", 25], casinoRouletteReflectArmor_new: ["Armor x30 (your pick: Absorption Armor or Mirage Robe)", 25], casinoEventRoulette_iceMage: ["Sigurd the Ice Mage x1", 50] };
        for (const e of DATA.events) {
            const g = e.prizes.filter(p => p.g);
            assert.equal(g.length, 1, e.id);
            assert.deepEqual([g[0].name, e.pity], want[e.id], e.id);
            assert.ok(e.rules.some(r => r.includes(String(e.pity))), "its rules say every " + e.pity + ": " + e.id);
        }
    });
    test("nothing in it but the odds (no links, keys or long codes)", () => {
        assert.doesNotMatch(RAW, /https?:|serverKey|httpKey|token|password|[0-9a-f]{32,}/i);
    });
});

describe("🎡 odds-core.js: the exact chance", () => {
    test("weight ÷ total as a percent, every digit, never rounded", () => {
        assert.equal(O.pctText(3, 200), "1.5%");
        assert.equal(O.pctText(55, 200), "27.5%");
        assert.equal(O.pctText(60, 200), "30%");
        assert.equal(O.pctText(1, 10000), "0.01%");
        assert.equal(O.pctText(2, 10000), "0.02%");
        assert.equal(O.pctText(2145, 10000), "21.45%");
        assert.equal(O.pctText(10000, 10000), "100%");
        assert.equal(O.pctText(1, 3), "33.333333…%", "a total that doesn't divide says it goes on");
        assert.equal(O.pctText(1, 0), "—");
    });
    test("Merida's wheel, the user's way to read it: hero 1.5%, Gems x100 6%, Gold x15,000 30%…", () => {
        const w = DATA.wheels[0], at = (n) => O.pctText(w.prizes.find(p => p.name === n).w, w.total);
        assert.deepEqual(["Merida x1", "Gems x100", "Hunter x1", "Gold x15,000", "Double Gold x5", "Horseshoe x2", "Merida x2", "Gems x400", "Hunter x4", "Gold x40,000", "Double Gold x10", "Horseshoe x3"].map(at),
            ["1.5%", "6%", "5%", "30%", "27.5%", "10%", "0.5%", "1%", "1.5%", "10%", "3%", "4%"]);
    });
    test("at least one in N spins: 1 − (1 − p)ⁿ, certain at the pity", () => {
        const el = ev("casinoRoulette_1");
        assert.equal(O.chanceText(O.chanceAtLeastOne(el, 1)), "1.00%");
        assert.equal(O.chanceText(O.chanceAtLeastOne(el, 50)), "39.50%");
        assert.equal(O.chanceText(O.chanceAtLeastOne(el, 99)), "63.03%");
        assert.equal(O.chanceAtLeastOne(el, 100), 1);
        assert.equal(O.chanceText(O.chanceAtLeastOne(el, 100)), "100%");
        assert.equal(O.chanceAtLeastOne(el, 0), 0);
        const ice = ev("casinoEventRoulette_iceMage");
        assert.equal(O.chanceText(O.chanceAtLeastOne(ice, 10)), "18.29%");
        assert.equal(O.chanceAtLeastOne(ice, 49) < 1, true);
        assert.equal(O.chanceAtLeastOne(ice, 50), 1);
        // no guaranteed prize, no pity: nothing to have a chance of
        assert.equal(O.chanceAtLeastOne({ total: 200, pity: 0, prizes: DATA.wheels[0].prizes }, 10), 0);
    });
    test("a chance that rounds to 0 or 100 never says it's none or certain", () => {
        assert.equal(O.chanceText(0.00001), "0.01%");
        assert.equal(O.chanceText(0.99999), "99.99%");
        assert.equal(O.chanceText(0), "0%");
        assert.equal(O.chanceText(1), "100%");
    });
});

describe("🎡 odds-core.js: the spinner", () => {
    const w = { total: 10, pity: 0, prizes: [{ id: "a", w: 1 }, { id: "b", w: 6 }, { id: "c", w: 3 }] };
    test("picks by weight: each prize gets exactly its share of the wheel", () => {
        const got = [0, 0, 0];
        for (let k = 0; k < 10; k++) got[O.pick(w, k / 10)]++;
        assert.deepEqual(got, [1, 6, 3]);
        assert.equal(O.pick(w, 0), 0);
        assert.equal(O.pick(w, 0.0999), 0);
        assert.equal(O.pick(w, 0.1), 1);
        assert.equal(O.pick(w, 0.6999), 1);
        assert.equal(O.pick(w, 0.7), 2);
        assert.equal(O.pick(w, 0.99999), 2);
    });
    test("the pity: the 100th spin without an Elevate is an Elevate, then it counts again", () => {
        const el = ev("casinoRoulette_1"), gi = el.prizes.findIndex(p => p.g);
        const s = O.spinner(el, () => 0);   // always the first slice: Gold x1,000,000, never the Elevate by luck
        assert.equal(s.left(), 100);
        for (let k = 1; k <= 99; k++) { const r = s.spin(); assert.notEqual(r.i, gi, "spin " + k); assert.equal(r.pity, false); }
        assert.equal(s.left(), 1);
        const r = s.spin();
        assert.deepEqual([r.i, r.pity, r.prize.name], [gi, true, "Elevate x1"]);
        assert.equal(s.left(), 100);
        assert.equal(s.spins, 100);
        for (let k = 1; k <= 99; k++) assert.notEqual(s.spin().i, gi);
        assert.equal(s.spin().pity, true, "the 200th too");
    });
    test("getting it by luck starts the count again", () => {
        const el = ev("casinoEventRoulette_iceMage"), gi = el.prizes.findIndex(p => p.g);
        // where the guaranteed slice starts on the wheel, as a 0–1 number
        const at = el.prizes.slice(0, gi).reduce((t, p) => t + p.w, 0) / el.total;
        const seq = [...Array(30).fill(0), at, ...Array(60).fill(0)];
        let k = 0;
        const s = O.spinner(el, () => seq[k++]);
        for (let n = 0; n < 30; n++) s.spin();
        assert.equal(s.left(), 20);
        const r = s.spin();
        assert.deepEqual([r.i, r.pity], [gi, false]);
        assert.equal(s.left(), 50);
        for (let n = 0; n < 49; n++) assert.notEqual(s.spin().i, gi);
        assert.equal(s.spin().pity, true, "50 after the lucky one, not 50 from the start");
    });
    test("a wheel with no pity never forces anything", () => {
        const s = O.spinner({ ...DATA.wheels[0], pity: 0 }, () => 0.5);
        for (let k = 0; k < 300; k++) assert.equal(s.spin().pity, false);
        assert.equal(s.left(), 0);
    });
    test("🎡 the Wheel of Fortune's ×10 (the user, 2027-01-01: \"the x10 spin gives x10 of the same item\"): spin(10) = ONE roll, ×10, counted as 10 spins", () => {
        let rolls = 0; const s = O.spinner({ ...DATA.wheels[0], pity: 0 }, () => { rolls++; return 0.3; });
        const r = s.spin(10);
        assert.equal(rolls, 1, "one roll"); assert.equal(r.times, 10); assert.equal(s.spins, 10);
        assert.equal(s.spin().times, 1); assert.equal(s.spins, 11);
        // and the pity counts the 10: a wheel guaranteeing every 10 spins gives it on a ×10 from the start
        const el = DATA.events.find(e => e.pity), gi = el.prizes.findIndex(p => p.g);
        const p = O.spinner({ ...el, pity: 10 }, () => 0);
        assert.equal(p.spin(10).i, gi);
    });
});

describe("🎡 odds-core.js: a slice's picture and short count", () => {
    test("short counts", () => {
        assert.deepEqual(["Gold x1,000,000", "Gold x500,000", "Gold x15,000", "Gold x2,500", "Gold x1,000", "Gems x300", "Gems x20,000", "Merida x1", "Elevate"].map(O.shortCount),
            ["1M", "500K", "15K", "2.5K", "1K", "300", "20K", "1", ""]);
    });
    test("pictures by kind", () => {
        const kinds = {};
        for (const w of [...DATA.wheels, ...DATA.events]) for (const p of w.prizes) kinds[p.id] = O.iconOf(p);
        assert.equal(kinds.hero_accurateMerida_1, "🦸");
        assert.equal(kinds.mythHeroElevateChest, "🦸");
        assert.equal(kinds.currency_Gold_15000, "🪙");
        assert.equal(kinds.currencyCasino_Gem_300, "💎");
        assert.equal(kinds.squad_hunter_1_1, "🪖");
        assert.equal(kinds.BadgesX2_5, "✖️2");
        assert.equal(kinds.currency_roulette_spin_2, "🧲");
        assert.equal(kinds.selection_reflectWeapon_0, "🗡️");
        assert.equal(kinds.selection_reflectArmor_0, "🛡️");
        assert.ok(!Object.values(kinds).includes("🎁"), "every prize has its own kind's picture");
    });
});

describe("🎡 odds.html and where it's linked", () => {
    test("📖 the Kingdom Clash Guide's 🎡 tile (a real link, opened in the app), the 🧭 guide, the sitemap and its build", () => {
        const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
        assert.match(home, /<a class="kc-tile" href="odds\.html" data-kc="odds"[^>]*><span class="kc-ic">🎡<\/span><b>Spin odds<\/b>/);
        assert.match(home, /<div class="home-page-content" id="page-odds">\s*<iframe data-src="odds\.html"/);
        assert.match(fs.readFileSync(path.join(ROOT, "help-guide.js"), "utf8"), /go: \{ page: "odds" \}, show: "\.home-menu-btn\[onclick=\\"goToPage\('guide'\)\\"\]"/);
        assert.match(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /keazyea\.github\.io\/odds\.html</);
        // the unit pages' build writes the sitemap: it keeps both guides
        assert.match(fs.readFileSync(path.join(ROOT, "tools", "build-unit-pages.js"), "utf8"), /"lostbanners\.html", "odds\.html"/);
    });
    test("the page's words: just for fun, no Singapore time, nothing about files", () => {
        assert.match(PAGE, /Just for fun: nothing is won, nothing is spent\./);
        assert.doesNotMatch(PAGE, /Singapore|SGT|game's own files|game files/i);
        assert.match(PAGE, /<script src="odds-core\.js"><\/script>/);
    });
});

describe("🖼️ the game's look (2027-01-01, the user: \"show the heroes/troops respectively on the spinner … format it like how the game does it\")", () => {
    test("imgOf: a hero's or troop's portrait, the armor/weapon you pick; gold, gems, chests none", () => {
        assert.equal(O.imgOf({ id: "hero_accurateMerida_2" }), "images/thumbs/ACCURATEMERIDA.jpg");
        assert.equal(O.imgOf({ id: "squad_hunter_4_1" }), "images/thumbs/HUNTER.jpg");
        assert.equal(O.imgOf({ id: "selection_reflectArmor_30" }), "images/gear/armor-of-devourment.jpg");
        assert.equal(O.imgOf({ id: "selection_reflectWeapon_30" }), "images/gear/hammer-of-devourment.jpg");
        for (const id of ["currency_Gold_15000", "currency_Gem_100", "BadgesX2_5", "currency_roulette_spin_2", "mythHeroElevateChest_1", "mythHeroDemonChest_1", ""]) assert.equal(O.imgOf({ id }), null, id);
        // every picture a prize points at is there
        for (const w of [...DATA.wheels, ...DATA.events]) for (const p of w.prizes) { const src = O.imgOf(p); if (src) assert.ok(fs.existsSync(path.join(ROOT, src)), w.id + ": " + p.id + " → " + src); }
        const withImg = DATA.wheels.map(w => w.prizes.filter(p => O.imgOf(p)).length);
        assert.deepEqual(withImg, [4, 4, 4, 4, 4, 4, 4], "each hero's wheel: its 2 hero slices and 2 troop slices have a portrait");
    });
    test("the event board: 16 squares round a 5×5 edge (5 top, a left and a right for 3 rows, 5 bottom), each once", () => {
        const cells = Array.from({ length: 16 }, (_, i) => O.cellOf(i));
        assert.deepEqual(cells, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 0], [1, 4], [2, 0], [2, 4], [3, 0], [3, 4], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]);
        for (const e of DATA.events) assert.equal(e.prizes.length, 16, e.id + " fits the board");
    });
    test("RING: the light's way round, clockwise from the top left — each square once, each step to the next square along the edge", () => {
        assert.deepEqual([...O.RING].sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i));
        for (let k = 0; k < 16; k++) {
            const [r1, c1] = O.cellOf(O.RING[k]), [r2, c2] = O.cellOf(O.RING[(k + 1) % 16]);
            assert.equal(Math.abs(r1 - r2) + Math.abs(c1 - c2), 1, `step ${k}: ${O.RING[k]} → ${O.RING[(k + 1) % 16]}`);
        }
        // clockwise: along the top to the right first, then down the right side
        assert.deepEqual(O.RING.slice(0, 7).map(O.cellOf), [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 4], [2, 4]]);
    });
    test("the page: picture buttons (no scrolling row), the wheel's portraits and the board", () => {
        assert.match(PAGE, /\.od-chips \{ display: grid;/);
        assert.doesNotMatch(PAGE, /\.od-chips \{[^}]*overflow-x/);
        assert.match(PAGE, /<image href="\$\{esc\(src\)\}"/);
        assert.match(PAGE, /function boardHtml\(w\)[\s\S]{0,400}O\.cellOf\(i\)/);
        assert.match(PAGE, /if \(tab !== "wof"\) return runBoard\(end\.i, how === 1, mine, finish\);/);
    });
});

describe("🎡 the Wheel of Fortune page (2026-12-31, the user: \"put the extra rewards for spinning somewhere visible, and have a total calculation for all of them together with what draw number we are on, also 10 spins cost 1000 gems. make the number of spins bigger and a scale for when they hit /200 spins\")", () => {
    test("gems: 120 a spin, 1,000 for 10 — 1 + 10 + 1 spins is 1,240; event wheels (tickets) none", () => {
        assert.deepEqual([O.gemsFor(1), O.gemsFor(10), O.gemsFor("g"), O.gemsFor(1) + O.gemsFor(10) + O.gemsFor(1)], [120, 1000, 0, 1240]);
        assert.match(PAGE, /if \(tab === "wof"\) gems \+= O\.gemsFor\(how\);/);
        assert.match(PAGE, /tab === "wof" \? `💎 <b>\$\{num\(gems\)\}<\/b> gems spent` : `🎟️ <b>\$\{num\(n\)\}<\/b> ticket/);
    });
    test("🧮 the total: the same thing added up (Merida x1 + Merida x4 = Merida 5, Gold x15,000 ×2 = 30,000), the most first", () => {
        const t = O.sumPrizes([{ name: "Gold x15,000" }, { name: "Merida x1" }, { name: "Gold x15,000" }, { name: "Merida x4" }, { name: "Gold x40,000" }, { name: "Wooden chest" }]);
        assert.deepEqual(t.map(e => [e.base, e.amount, e.times]), [["Gold", 70000, 3], ["Merida", 5, 2], ["Wooden chest", 1, 1]]);
        assert.deepEqual(O.sumPrizes([]), []);
    });
    test("the spin rewards count in the total (🎁): every reward reached, added to what the spins won", () => {
        assert.match(PAGE, /function gotSteps\(\) \{ const n = sp \? sp\.spins : 0; return \(cur\.steps \|\| \[\]\)\.filter\(s => n >= s\.at\); \}/);
        assert.match(PAGE, /all = O\.sumPrizes\(\[\.\.\.spun, \.\.\.steps\]\)/);
        const w = DATA.wheels[0];
        assert.deepEqual([O.stepPrize(w, w.steps[1]).id, O.stepPrize(w, w.steps[0]).id], ["hero_" + w.hero + "_step", "chest_step"]); // (Merida x1 at 25: her picture; a chest at 10: its icon)
    });
    test("the spin count: big, out of the last reward (200), with the next one and how many to go — not a list of the 10 spins", () => {
        assert.match(PAGE, /<b id="spinN">\$\{num\(n\)\}<\/b><span>\/ \$\{num\(top\)\} spins<\/span>/);
        assert.match(PAGE, /🎁 next at \$\{num\(nx\.at\)\} \(\$\{num\(nx\.at - n\)\} to go\)/);
        assert.equal(Math.max(...DATA.wheels.flatMap(w => w.steps.map(s => s.at))), 200);
        assert.match(PAGE, /🎉 \$\{num\(got\.length\)\} spins done — everything you got is in 🧮 Your total\./);
        assert.equal((PAGE.match(/last = \{ many: got\.length, text: /g) || []).length, 2); // (Spin ×10, and Spin till ⭐ — one line each)
    });
    test("🗓️ the hero on the wheel now (the admin's monthly calendar) first; the player can pick another", () => {
        const W = DATA.wheels, plans = [{ month: "2027-01", plan: { items: [{ kind: "wheel", title: "Merida", from: "2027-01-03", to: "2027-01-06" }, { kind: "wheel", title: "dark knight", from: "2027-01-07", to: "2027-01-10" }, { kind: "event", title: "Merida", from: "2027-01-11" }] } }];
        const id = (name) => W.find(w => w.heroName === name).id;
        assert.equal(O.wheelOnNow(W, plans, "2027-01-03"), id("Merida"));
        assert.equal(O.wheelOnNow(W, plans, "2027-01-06"), id("Merida"));
        assert.equal(O.wheelOnNow(W, plans, "2027-01-08"), id("Dark Knight"));
        assert.equal(O.wheelOnNow(W, plans, "2027-01-11"), null); // (not a 🎡 line)
        assert.equal(O.wheelOnNow(W, plans, "2027-01-02"), null);
        assert.equal(O.wheelOnNow(W, [], "2027-01-03"), null);
        assert.equal(O.wheelOnNow(W, [{ plan: { items: [{ kind: "wheel", title: "Tiberius", from: "2027-01-03" }] } }], "2027-01-03"), id("Tiberius the Indefatigable")); // (a short name, one day)
        assert.match(PAGE, /function defaultWheel\(\) \{ if \(onNow\) return onNow;/);
        assert.match(PAGE, /if \(tab === "wof" && !userPicked && !location\.hash && !\(sp && sp\.spins\)\)/);
    });
    test("⏳ how long till a wheel ends or starts: the game's day starts at 00:00 UTC; days, hours, minutes", () => {
        // the user, 2027-01-02: "in spin odds, mention when they end how many days,hours etc..."
        assert.equal(O.dayStart("2027-01-05"), Date.UTC(2027, 0, 5));
        assert.equal(O.dayEnd("2027-01-04"), Date.UTC(2027, 0, 5)); // ("1–4 Jan" ends at 00:00 UTC on the 5th)
        assert.equal(O.dayEnd("2027-01-31"), Date.UTC(2027, 1, 1));
        assert.equal(O.gameDay(Date.UTC(2027, 0, 2, 23, 59)), "2027-01-02");
        assert.equal(O.gameDay(Date.UTC(2027, 0, 3, 0, 0)), "2027-01-03");
        const H = 3600e3, M = 60e3;
        assert.equal(O.timeLeft(2 * 24 * H + 5 * H), "2 days 5 h");
        assert.equal(O.timeLeft(24 * H), "1 day");
        assert.equal(O.timeLeft(24 * H + 30 * M), "1 day"); // (days and hours; minutes only under a day)
        assert.equal(O.timeLeft(5 * H + 12 * M), "5 h 12 min");
        assert.equal(O.timeLeft(3 * H), "3 h");
        assert.equal(O.timeLeft(12 * M), "12 min");
        assert.equal(O.timeLeft(20e3), "1 min"); // (a part minute counts up: never "0 min")
        assert.equal(O.timeLeft(0), "");
        assert.equal(O.timeLeft(-5), "");
        // the page: "On now — till 4 Jan · ⏳ ends in …", "Next: … · ⏳ starts in …", fresh every 30 s; on now by the game's day
        assert.match(PAGE, /left\(O\.dayEnd\(now\.to\), "ends"\)/);
        assert.match(PAGE, /left\(O\.dayStart\(w\.next\.from\), "starts"\)/);
        assert.match(PAGE, /setInterval\(\(\) => document\.querySelectorAll\("\.od-left"\)/);
        assert.match(PAGE, /applyPlans\(plans, O\.gameDay\(Date\.now\(\)\)\)/);
    });
    test("🎡 the wheel on now by the Wheel of Fortune's turn (data/guide-tiles.json); a 🎡 line in the admin's calendar still wins", () => {
        assert.match(PAGE, /<script src="month-plan-core\.js"><\/script>\s*<script src="odds-core\.js">/);
        assert.match(PAGE, /fetch\("data\/guide-tiles\.json"\)[^\n]*ROT = t && t\.wheel/);
        assert.match(PAGE, /Promise\.all\(\[plansP, tilesLoad\]\)/);
        assert.match(PAGE, /onNow = planNow \|\| R\.now;/);
        assert.match(PAGE, /if \(planNow\) for \(const k in R\.when\) R\.when\[k\] = \{ now: null, next: R\.when\[k\]\.next \};/);
        assert.match(PAGE, /now: w && w\.from >= ROT\.from && byHero\(w\.hero\)/, "only from the turn's first day on");
        assert.match(PAGE, /when = Object\.assign\(O\.mergeWhen\(R\.when, O\.whenOn\(DATA\.wheels/);
        assert.match(PAGE, /if \(t\.now && t\.now\.from < ROT\.from\) t\.now = null;/, "no ● now from before the turn's first day");
        // merging: the calendar's on-now wins; the sooner next wins (a far-off calendar line doesn't hide the turn's 22 Jan)
        const S = (f, t) => ({ from: f, to: t });
        assert.deepEqual(O.mergeWhen({ a: { now: null, next: S("2027-01-22", "2027-01-25") } }, { a: { now: null, next: S("2099-03-05", "2099-03-08") } }), { a: { now: null, next: S("2027-01-22", "2027-01-25") } });
        assert.deepEqual(O.mergeWhen({ a: { now: null, next: S("2027-01-22", "2027-01-25") } }, { a: { now: S("2027-01-03", "2027-01-03"), next: S("2027-01-10", "2027-01-11") } }), { a: { now: S("2027-01-03", "2027-01-03"), next: S("2027-01-10", "2027-01-11") } });
        assert.deepEqual(O.mergeWhen({ a: { now: S("2027-01-02", "2027-01-05"), next: null } }, {}), { a: { now: S("2027-01-02", "2027-01-05"), next: null } });
        assert.deepEqual(O.mergeWhen({}, { b: { now: null, next: S("2027-02-01", "2027-02-01") } }), { b: { now: null, next: S("2027-02-01", "2027-02-01") } });
        assert.deepEqual(O.mergeWhen(null, null), {});
        assert.deepEqual(O.mergeWhen({ a: { now: S("2027-01-02", "2027-01-05"), next: null } }, { a: { now: S("2027-01-03", "2027-01-04"), next: null } }).a.now, S("2027-01-03", "2027-01-04"), "both on now: the calendar's days");
    });
});

describe("👼😈 the event wheels' grand prizes (the user, 2027-01-02: \"show the 3 heroes that they can get as a background, the elevate they get is a random elevate, do show some animation\")", () => {
    const UNITS = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guide-units.json"), "utf8"));
    const U = new Map((Array.isArray(UNITS) ? UNITS : UNITS.units || Object.values(UNITS)).filter(u => u && u.k).map(u => [u.k, u]));
    test("Awakening the Heavens: ⭐ Elevate = Remus, Atreya or Calyra; the Abyss: ⭐ Dread = Brutallus, Harkon or Xana (the game's chests: 1 in 3 each)", () => {
        const H = DATA.events.find(e => e.id === "casinoRoulette_1"), A = DATA.events.find(e => e.id === "casinoRoulette_2");
        assert.deepEqual(H.heroes.map(h => h.id), ["elevateTank", "elevateArcher", "elevateSupport"]);
        assert.deepEqual(A.heroes.map(h => h.id), ["demonTank", "demonFat", "demonMage"]);
        for (const h of [...H.heroes, ...A.heroes]) {
            assert.equal(h.name, U.get(h.id).n, "the site's own name for " + h.id);
            assert.equal(U.get(h.id).r, "mythic");
            assert.ok(fs.existsSync(path.join(ROOT, "images", h.id.toUpperCase() + ".jpg")), "its picture");
        }
        assert.equal(H.prizes.find(p => p.g).id, "mythHeroElevateChest"); assert.equal(A.prizes.find(p => p.g).id, "mythHeroDemonChest");
        assert.ok(DATA.events.filter(e => e.heroes).length === 2, "only these two give a random hero");
    });
    test("the page: the 3 behind the card; the show picks ONE of them at random (each equally); 🗡️🛡️ the two picks' pictures exist", () => {
        assert.match(PAGE, /heroes: e\.heroes \|\| null,/);
        assert.match(PAGE, /picks = Array\.from\(\{ length: n \}, \(\) => cur\.heroes\[Math\.floor\(Math\.random\(\) \* cur\.heroes\.length\)\]\);/);
        assert.match(PAGE, /const stars = tab === "wof" \? 0 : got\.filter\(r => r\.i === gi\)\.length;/);
        for (const f of ["hammer-of-devourment", "mirage-glaive", "armor-of-devourment", "mirage-garment"]) { assert.match(PAGE, new RegExp(`"images/gear/${f}\\.jpg"`)); assert.ok(fs.existsSync(path.join(ROOT, "images", "gear", f + ".jpg")), f); }
    });
});
