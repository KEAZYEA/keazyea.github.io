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
        assert.match(PAGE, /const GEMS_PER_SPIN = 120;/);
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
    test("Home's guide links, the 🧭 guide, the sitemap and its build", () => {
        const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
        assert.match(home, /<a href="odds\.html" class="home-guide-btn" id="oddsHomeBtn">🎡 Spin odds/);
        assert.match(fs.readFileSync(path.join(ROOT, "help-guide.js"), "utf8"), /go: \{ href: "odds\.html" \}, show: "#oddsHomeBtn"/);
        assert.match(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /keazyea\.github\.io\/odds\.html</);
        // the unit pages' build writes the sitemap: it keeps both guides
        assert.match(fs.readFileSync(path.join(ROOT, "tools", "build-unit-pages.js"), "utf8"), /"lostbanners\.html", "odds\.html"/);
    });
    test("the page's words: just for fun, no Singapore time, nothing about files", () => {
        assert.match(PAGE, /just for fun: nothing is won and no gems are spent/);
        assert.doesNotMatch(PAGE, /Singapore|SGT|game's own files|game files/i);
        assert.match(PAGE, /<script src="odds-core\.js"><\/script>/);
    });
});
