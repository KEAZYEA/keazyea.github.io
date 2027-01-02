/* 🛡️ Equipment & 📈 My bonuses (gear.html, 2026-12-31). The user: "the absorption series is edelina, steel revenant,
   spider boss … u should know based on the game files what benefit" + a bonus calculator. Checks data/gear.json (the 4
   pieces, every level; who each set helps; what it counters — the three that reflect damage, exactly the user's list;
   every hero's ownership bonus) and gear-core.js (the sums — exact — and a stat with the bonus on it).
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const G = require("../gear-core.js");

const ROOT = path.join(__dirname, "..");
const RAW = fs.readFileSync(path.join(ROOT, "data", "gear.json"), "utf8");
const D = JSON.parse(RAW);
const PAGE = fs.readFileSync(path.join(ROOT, "gear.html"), "utf8");
const gear = (id) => D.gear.find(g => g.id === id);
const hero = (name) => D.heroes.find(h => h.name === name);

describe("🛡️ data/gear.json: the equipment", () => {
    test("4 pieces, two sets, 45 levels each", () => {
        assert.deepEqual(D.gear.map(g => [g.name, g.slot, g.set, g.role, g.levels.length]), [
            ["Armor of Devourment", "Armor", "absorb", "Tank", 45], ["Hammer of Devourment", "Weapon", "absorb", "Tank", 45],
            ["Mirage Garment", "Armor", "mirage", "Trickster", 45], ["Mirage Glaive", "Weapon", "mirage", "Trickster", 45]]);
        for (const g of D.gear) assert.deepEqual(g.levels.map(l => l.lv), Array.from({ length: 45 }, (_, i) => i + 1), g.id);
    });
    test("each piece's number at level 1 and 45, as the game's captions say", () => {
        const ends = (id) => [gear(id).levels[0].v, gear(id).levels[44].v, gear(id).caption];
        assert.deepEqual(ends("reflectArmor"), [4, 90, "Reflected Damage Decrease (%)"], "its multiplier 0.96 → 0.1: 4% → 90% less");
        assert.deepEqual(ends("reflectWeapon"), [1.6, 35, "Damage Increase (%)"]);
        assert.deepEqual(ends("aoeArmor"), [2, 40, "Evasion Chance (%)"]);
        assert.deepEqual(ends("aoeWeapon"), [6.3, 140, "Damage Increase (%)"]);
        for (const g of D.gear) for (let i = 1; i < 45; i++) assert.ok(g.levels[i].v > g.levels[i - 1].v, g.id + " climbs at " + (i + 1));
    });
    test("shards: 1, 2, 3 … 2,560 at level 45 — 21,813 for all 45", () => {
        for (const g of D.gear) {
            assert.deepEqual(g.levels.slice(0, 6).map(l => l.shards), [1, 2, 3, 4, 5, 7], g.id);
            assert.equal(g.levels[44].shards, 2560);
            assert.equal(G.pieceAt(g, 45).total, 21813);
        }
    });
    test("the Absorption set works for the Tanks and the units right behind them; the Mirage set for the Tricksters", () => {
        assert.deepEqual(D.gear.map(g => g.behind), [true, true, false, false]);
        assert.deepEqual(D.roles.Tank, ["A.D.E.P.T.", "Bonebreaker", "Butcher", "Headless", "Immortal", "Iron Guards", "Lava Golem", "Monk", "Phoenix", "Steel Revenant", "Stone Golem"]);
        assert.deepEqual(D.roles.Trickster, ["Air Elemental", "Assassins", "Axe Throwers", "Bonebreaker", "Giant Toad", "Gravedigger", "Lancer", "Night Hunter", "Royal Guard", "Storm Mistresses"]);
        assert.match(gear("reflectArmor").text, /^Tanks grants defence in amount of \{0\}% reflected damage/);
        assert.match(gear("aoeArmor").text, /^Tricksters have \{0\}% chance to evade basic AOE attacks\.$/);
        assert.doesNotMatch(RAW, /<color|<sprite|<\/?b>/, "the game's colour tags are gone");
    });
    test("🎯 what reflects damage — exactly the user's list: Edelina, the Steel Revenant, the spider boss", () => {
        assert.deepEqual(D.reflect.map(r => [r.name, r.kind, r.what, r.values[0], r.values[r.values.length - 1]]), [
            ["Steel Revenant", "troop", "Spiked Armor", 5, 37], ["Edelina, Queen of the Forest", "hero", "Thorns (her talent)", 3, 35], ["Ashira, the Spider Queen", "boss", "Chitin Carapace", 20, 20]]);
    });
    test("🎯 basic attacks that hit an area: troops and heroes, from the level they start", () => {
        const names = D.aoe.map(a => a.name);
        for (const n of ["Bombers", "Catapult", "Pyrotechnician", "Undead Mage", "Bone Dragon", "Dragon Rider"]) assert.ok(names.includes(n), n);
        assert.ok(!names.includes("Archer") && !names.includes("Assassins"));
        assert.equal(D.aoe.length, 29);
        assert.ok(D.aoe.every(a => a.from >= 1 && a.from <= 10));
    });
    test("every name has its page in the 📖 guide, and that page is there", () => {
        const names = new Set([...D.roles.Tank, ...D.roles.Trickster, ...D.aoe.map(a => a.name), ...D.reflect.map(r => r.name)]);
        for (const n of names) {
            assert.ok(D.pages[n], "no page: " + n);
            assert.ok(fs.existsSync(path.join(ROOT, D.pages[n])), D.pages[n]);
        }
        assert.equal(D.pages["Ashira, the Spider Queen"], "units/boss-ashira.html");
    });
    test("nothing in it but the guide's numbers (no links, keys or long codes)", () => {
        assert.doesNotMatch(RAW, /https?:|serverKey|httpKey|password|[0-9a-f]{32,}/i);
    });
});

describe("📈 data/gear.json: the ownership bonus", () => {
    test("each hero: 0.2% a level (Rare), 0.5% (Epic), 1% (Legendary), 2% (Mythic) — 36 heroes", () => {
        assert.equal(D.heroes.length, 36);
        const step = { Rare: 0.2, Epic: 0.5, Legendary: 1, Mythic: 2 };
        for (const h of D.heroes) {
            assert.equal(h.own.length, 10, h.name);
            h.own.forEach((v, i) => assert.equal(G.H(v), G.H(step[h.rarity] * (i + 1)), `${h.name} Lv ${i + 1}`));
            assert.equal(h.hp.length, 10); assert.equal(h.atk.length, 10);
        }
        assert.deepEqual(["Rare", "Epic", "Legendary", "Mythic"].map(r => D.heroes.filter(h => h.rarity === r).length), [5, 11, 14, 6]);
    });
    test("equipment: 0.2% a level; the hint says so", () => {
        for (const g of D.gear) assert.equal(g.own, 0.2);
        assert.equal(D.ownText, "Ownership bonus boosts your army in the battlefield. The boost affects HP, Basic attack power and abilities of your units. Each new item level increases this bonus by 0.20%");
    });
});

describe("📈 gear-core.js: the sums", () => {
    test("a percent from hundredths, every digit", () => {
        assert.deepEqual([0, 20, 60, 100, 1240, 1245, 12345].map(G.pctText), ["0%", "0.2%", "0.6%", "1%", "12.4%", "12.45%", "123.45%"]);
        assert.equal(G.num(21286.125), "21,286.125");
    });
    test("your heroes and equipment added up — exactly (0.2% × 3 is 0.6%, not 0.6000000000000001%)", () => {
        const picks = { heroes: { baronBenua: 3, accurateMerida: 10, demonTank: 1 }, gear: { reflectArmor: 3, aoeWeapon: 45 } };
        const t = G.ownTotal(D, picks);
        // Baron Benua (Rare) Lv 3 0.6% + Merida (Epic) Lv 10 5% + a Mythic Lv 1 2% = 7.6%; equipment 0.6% + 9% = 9.6%
        assert.deepEqual(t, { heroes: 760, gear: 960, total: 1720, count: 3 });
        assert.equal(G.pctText(t.total), "17.2%");
    });
    test("everything at its top: 36 heroes at 10 and four pieces at 45", () => {
        const all = { heroes: Object.fromEntries(D.heroes.map(h => [h.id, 10])), gear: Object.fromEntries(D.gear.map(g => [g.id, 45])) };
        const t = G.ownTotal(D, all);
        // 5 × 2% + 11 × 5% + 14 × 10% + 6 × 20% = 10 + 55 + 140 + 120 = 325%; equipment 4 × 9% = 36%
        assert.deepEqual([G.pctText(t.heroes), G.pctText(t.gear), G.pctText(t.total), t.count], ["325%", "36%", "361%", 36]);
    });
    test("what can't be is left out: an unknown hero, level 0, 11, −1, 46, text", () => {
        const p = G.cleanPicks(D, { heroes: { nobody: 5, baronBenua: 11, general: 0, accurateMerida: "4", darkKnight: -1 }, gear: { reflectArmor: 46, aoeArmor: "x", aoeWeapon: 2.9, reflectWeapon: 45 } });
        assert.deepEqual(p, { heroes: { accurateMerida: 4 }, gear: { aoeWeapon: 2, reflectWeapon: 45 } });
        assert.deepEqual(G.cleanPicks(D, null), { heroes: {}, gear: {} });
        assert.deepEqual(G.cleanPicks(D, "junk"), { heroes: {}, gear: {} });
    });
    test("a stat with the bonus: base × (1 + bonus), exact", () => {
        assert.equal(G.boosted(20000, 1240), 22480);
        assert.equal(G.boosted(21250, 17), 21286.125);
        assert.equal(G.boosted(330, 0), 330);
        assert.equal(G.boosted(330, 36100), 1521.3);
    });
    test("a piece at a level: its number, shards, shards in all, its own bonus, the text filled in", () => {
        const p = G.pieceAt(gear("aoeArmor"), 10);
        assert.deepEqual([p.lv, p.v, p.shards, p.total, p.own], [10, 7.2, 17, 73, 200]);
        assert.equal(p.text, "Tricksters have 7.2% chance to evade basic AOE attacks.");
        assert.equal(G.pieceAt(gear("aoeArmor"), 99).lv, 45);
        assert.equal(G.pieceAt(gear("aoeArmor"), 0).lv, 1);
    });
});

describe("🛡️ gear.html and where it's linked", () => {
    test("📖 the Kingdom Clash Guide's 🛡️ tile (a real link, opened in the app), the 🧭 guide, the sitemap and its build", () => {
        const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
        assert.match(home, /<a class="kc-tile" href="gear\.html" data-kc="gear"[^>]*><span class="kc-ic">🛡️<\/span><b>Equipment<\/b>/);
        assert.match(home, /<div class="home-page-content" id="page-gear">\s*<iframe data-src="gear\.html\?only=gear"/);
        // 📈 My bonuses: a tile and a page of its own (2027-01-01, the user: "equipments and bonus should be 2 seperate things")
        assert.match(home, /<a class="kc-tile" href="gear\.html#bonus" data-kc="bonus"[^>]*><span class="kc-ic">📈<\/span><b>My bonuses<\/b>/);
        assert.match(home, /<div class="home-page-content" id="page-bonus">\s*<iframe data-src="gear\.html\?only=bonus"/);
        assert.match(fs.readFileSync(path.join(ROOT, "help-guide.js"), "utf8"), /go: \{ page: "gear" \}, show: "\.home-menu-btn\[onclick=\\"goToPage\('guide'\)\\"\]"/);
        // 🧭 "ownership bonus" → 📈 My bonuses' own page (it's the guide's topic "bonus", with the same "Arena and Boss modes")
        const H = require("../help-guide.js"), bt = H.byId("bonus");
        assert.deepEqual(bt.go, { page: "bonus" });
        assert.match(bt.a, /📖 Kingdom Clash Guide → 📈 My bonuses[\s\S]*The bonus only works in Arena and Boss modes\.$/);
        assert.ok(H.PAGES.includes("bonus"));
        assert.equal(H.ask("ownership bonus calculator").topic.id, "bonus");
        assert.match(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /keazyea\.github\.io\/gear\.html</);
        assert.match(fs.readFileSync(path.join(ROOT, "tools", "build-unit-pages.js"), "utf8"), /"odds\.html", "gear\.html"/);
        // not from the Troops & Heroes page any more: it's a tile beside it in the 📖 Guide
        assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "troopsandheroes.html"), "utf8"), /th-more|thGearLink/);
    });
    test("the page's words: no Singapore time, nothing about files; your picks kept on this device", () => {
        assert.doesNotMatch(PAGE, /Singapore|SGT|game's own files|game files/i);
        assert.match(PAGE, /<script src="gear-core\.js"><\/script>/);
        assert.match(PAGE, /const KEY = "kih_my_bonuses";/);
    });
});
