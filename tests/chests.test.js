/* 📦 Chests on Spin odds (odds.html's 📦 Chests tab, chest-core.js, data/chests.json — 2026-12-31).
   The user: "can u do like a chest opening trial and 350 chest and 3000 chest and all that, 120k draw etc... so people
   can get confidence/test it out before it comes."
   - data/chests.json holds the game's chests at their real prices (Epic Chest 350 💎, the
     Legendary Bundle 3,000 💎 = 10 Epic Chests, the Arena's Gold Chest 150 👑, the clan shop's 4 chests) and the troops
     for gold draws (300 gold, +420 a draw, to 15,000; then a 1★–4★ card up to 120,000)
   - each chest's chances add up to exactly 1, as fractions; by the unit's own rarity (not the game's row label)
   - opening many follows the weights; the gold plan adds up the prices
   - odds.html has the tab, loads the files, opens on #chests or a chest's id */
const test = require("node:test"), assert = require("node:assert");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const C = require(path.join(ROOT, "chest-core.js"));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "chests.json"), "utf8"));
const byId = (id) => D.chests.find(c => c.id === id);
const pct = (f) => f.num / f.den * 100;
const group = (chest, kind, rar, lv) => C.byRarity(chest, lv != null).find(x => x.kind === kind && x.rar === rar && (lv == null || x.lv === lv));
// a fixed "random" (the same every run): a small LCG
const lcg = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test.describe("📦 the chests: real prices", () => {
    test.it("the 9 chests at the game's prices (the Arena Shop's 3: the user's screenshot, 150 / 500 / 6,000 👑, 1 a day each); no free \"Wooden Chest\" (the shop's free gift is iron)", () => {
        const want = {
            bankChestOffer_2: ["Epic Chest", "Gem", 350, 1, false], bankChestOffer_3: ["Legendary Bundle", "Gem", 3000, 10, false],
            pvpOffer_Chest: ["Gold Chest", "HuntMedal", 150, 1, true], pvpOffer_LegTroop: ["Legendary Troop", "HuntMedal", 500, 1, true], pvpOffer_LegHero: ["Legendary Hero", "HuntMedal", 6000, 1, true],
            clan_chestOffer_EpicTroop: ["Epic Troop", "ClanCoinGrade1", 1000, 1, true],
            clan_chestOffer_LegTroop: ["Legendary Troop", "ClanCoinGrade2", 2100, 1, true], clan_chestOffer_EpicHero: ["Epic Hero", "ClanCoinGrade1", 11500, 1, true],
            clan_chestOffer_LegHero: ["Legendary Hero", "ClanCoinGrade2", 15500, 1, true]
        };
        assert.deepStrictEqual(D.chests.map(c => c.id), Object.keys(want));
        for (const c of D.chests) assert.deepStrictEqual([c.name, c.cur, c.price, c.count, c.perDay], want[c.id], c.id);
    });
    test.it("🖼️ every chest has its picture (cut from the user's screenshots): red = Epic Chest, Bundle and the Legendary Hero chests; the Gold Chest look = the Gold Chest and the clan's Epic Hero; the troop packs", () => {
        const img = Object.fromEntries(D.chests.map(c => [c.id, c.img || ""]));
        assert.deepStrictEqual(img, {
            bankChestOffer_2: "images/chests/epic-chest.webp", bankChestOffer_3: "images/chests/epic-chest.webp",
            pvpOffer_Chest: "images/chests/gold-chest.webp", pvpOffer_LegTroop: "images/chests/legendary-troop.webp", pvpOffer_LegHero: "images/chests/epic-chest.webp",
            clan_chestOffer_EpicTroop: "images/chests/epic-troop.webp", clan_chestOffer_LegTroop: "images/chests/legendary-troop.webp", clan_chestOffer_EpicHero: "images/chests/gold-chest.webp", clan_chestOffer_LegHero: "images/chests/epic-chest.webp"
        });
        for (const f of new Set(Object.values(img).filter(Boolean))) assert.ok(fs.existsSync(path.join(__dirname, "..", f)), f);
        const src = fs.readFileSync(path.join(__dirname, "..", "odds.html"), "utf8");
        assert.match(src, /img: c\.img \|\| null/, "the chip shows it");
        assert.match(src, /cur\.chest\.img \? `<img src=/, "the box before opening shows it");
    });
    test.it("the Arena's Legendary Troop = the clan's (the same 8 legendary troops) and its Legendary Hero = the clan's (the same 14 heroes)", () => {
        const ids = (c, t) => c[t].rows.flatMap(r => r.u.map(u => u.id)).sort();
        assert.deepStrictEqual(ids(byId("pvpOffer_LegTroop"), "troop"), ids(byId("clan_chestOffer_LegTroop"), "troop"));
        assert.strictEqual(ids(byId("pvpOffer_LegTroop"), "troop").length, 8);
        assert.deepStrictEqual(ids(byId("pvpOffer_LegHero"), "hero"), ids(byId("clan_chestOffer_LegHero"), "hero"));
        assert.strictEqual(ids(byId("pvpOffer_LegHero"), "hero").length, 14);
    });
    test.it("the Legendary Bundle is 10 Epic Chests (the same tables) — 300 💎 each", () => {
        const e = byId("bankChestOffer_2"), b = byId("bankChestOffer_3");
        assert.deepStrictEqual([b.troop, b.hero, b.troopW, b.heroW], [e.troop, e.hero, e.troopW, e.heroW]);
        assert.strictEqual(b.price / b.count, 300);
    });
    test.it("troops for gold: 300, +420 a draw, to 15,000 at the 36th; then 1★ 15,000 · 2★ 30,000 · 3★ 60,000 · 4★ 120,000", () => {
        const S = D.gold.steps, base = S.filter(s => s.n < 36), cards = S.filter(s => s.n === 36);
        assert.deepStrictEqual(base.map(s => s.price), Array.from({ length: 36 }, (_, i) => 300 + 420 * i));
        assert.deepStrictEqual(base.map(s => s.chest), [...Array(4).fill("firstTwoChestReward"), ...Array(32).fill("oneStarKardReward")]);
        assert.deepStrictEqual(cards.map(s => [s.stars, s.price, s.chest]), [[1, 15000, "oneStarKardReward"], [2, 30000, "twoStarKardReward"], [3, 60000, "threeStarKardReward"], [4, 120000, "fourStarKardReward"]]);
        // a card's ★ = the level of the troop it gives
        for (const s of S) for (const r of D.gold.chests[s.chest].rows) for (const u of r.u) assert.strictEqual(u.lv, s.stars, s.chest + " " + u.id);
    });
    test.it("every troop and hero has a picture", () => {
        const all = [...D.chests, ...Object.values(D.gold.chests).map(t => ({ troop: t }))];
        for (const c of all) for (const k of ["troop", "hero"]) for (const r of (c[k] || { rows: [] }).rows) for (const u of r.u) {
            assert.ok(u.p && fs.existsSync(path.join(ROOT, "images", "thumbs", u.id.toUpperCase() + ".jpg")), u.id);
            assert.ok(["common", "rare", "epic", "legendary", "mythic"].includes(u.r), u.id + " " + u.r);
        }
    });
});

test.describe("🎯 the exact chances", () => {
    test.it("every chest's chances add up to exactly 1 (as fractions, nothing rounded)", () => {
        for (const c of [...D.chests, ...Object.keys(D.gold.chests).map(id => C.goldChest(D.gold, id))]) {
            const t = C.outcomes(c).reduce((s, o) => C.add(s, o), { num: 0, den: 1 });
            assert.deepStrictEqual(t, { num: 1, den: 1 });
            const r = C.byRarity(c, true).reduce((s, o) => C.add(s, o), { num: 0, den: 1 });
            assert.deepStrictEqual(r, { num: 1, den: 1 });
        }
    });
    test.it("the Epic Chest: troop 70% / hero 30%; legendary hero 5%; 5 rare heroes in the hero part (5/108); epic troop level 1 31.4%", () => {
        const e = byId("bankChestOffer_2");
        assert.deepStrictEqual(group(e, "hero", "legendary"), { kind: "hero", rar: "legendary", lv: 0, num: 1, den: 20 });
        assert.deepStrictEqual([group(e, "hero", "rare").num, group(e, "hero", "rare").den], [5, 108]);
        assert.deepStrictEqual([group(e, "troop", "epic", 1).num, group(e, "troop", "epic", 1).den], [157, 500]);
        assert.deepStrictEqual([group(e, "troop", "legendary", 3).num, group(e, "troop", "legendary", 3).den], [7, 1000]);
        const heroes = C.outcomes(e).filter(o => o.kind === "hero").reduce((s, o) => C.add(s, o), { num: 0, den: 1 });
        assert.deepStrictEqual(heroes, { num: 3, den: 10 });
        // General is a rare hero, even in the game's "epic" row
        assert.strictEqual(C.outcomes(e).find(o => o.id === "general").rar, "rare");
    });
    test.it("the Gold Chest: a hero in both of its hero rows is one result, at its own rarity", () => {
        const g = byId("pvpOffer_Chest"), o = C.outcomes(g).filter(x => x.id === "darkKnight");
        assert.strictEqual(o.length, 1);
        assert.strictEqual(o[0].rar, "epic");
        // Dark Knight: hero ½ × (150/250 × 2/72 + 100/250 × 10/135) = 5/216 (row totals 72 and 135)
        const want = C.add({ num: 1 * 150 * 2, den: 2 * 250 * 72 }, { num: 1 * 100 * 10, den: 2 * 250 * 135 });
        assert.deepStrictEqual([o[0].num, o[0].den], [want.num, want.den]);
        assert.deepStrictEqual(want, { num: 5, den: 216 });
        assert.strictEqual(pct(group(g, "troop", "common")), 20);
    });
    test.it("the 4★ card: common 1% · rare 93% · epic 6%, all level 4", () => {
        const c = C.goldChest(D.gold, "fourStarKardReward");
        assert.deepStrictEqual(C.byRarity(c).map(x => [x.rar, pct(x)]), [["common", 1], ["rare", 93], ["epic", 6]]);
        assert.ok(C.outcomes(c).every(o => o.lv === 4));
    });
    test.it("at least one: 1 − (1 − p)^n", () => {
        assert.strictEqual(C.atLeastOne({ num: 1, den: 2 }, 2), 0.75);
        assert.strictEqual(C.atLeastOne({ num: 1, den: 1 }, 1), 1);
        assert.ok(Math.abs(C.atLeastOne({ num: 1, den: 20 }, 10) - (1 - Math.pow(0.95, 10))) < 1e-12);
    });
});

test.describe("📦 opening them", () => {
    test.it("the game's way: troop or hero, then a row, then a unit — by weight", () => {
        const e = byId("bankChestOffer_2");
        // 0 each time → a troop, the first row, its first unit
        assert.strictEqual(C.openOne(e, () => 0), "troop:" + e.troop.rows[0].u[0].id + ":1");
        // just under 1 → a hero, the last row, its last unit
        const lr = e.hero.rows[e.hero.rows.length - 1];
        assert.strictEqual(C.openOne(e, () => 0.999999), "hero:" + lr.u[lr.u.length - 1].id + ":0");
    });
    test.it("n buys open n × count chests; the shares come close to the chances", () => {
        const b = byId("bankChestOffer_3"), got = C.openMany(b, 10000, lcg(7));
        const all = Object.values(got).reduce((s, n) => s + n, 0);
        assert.strictEqual(all, 100000);
        const share = (pre) => Object.entries(got).filter(([k]) => k.startsWith(pre)).reduce((s, [, n]) => s + n, 0) / all;
        assert.ok(Math.abs(share("hero:") - 0.3) < 0.01, share("hero:"));
        // legendary heroes ≈ 5%
        const leg = new Set(C.outcomes(b).filter(o => o.kind === "hero" && o.rar === "legendary").map(o => o.key));
        const l = Object.entries(got).filter(([k]) => leg.has(k)).reduce((s, [, n]) => s + n, 0) / all;
        assert.ok(Math.abs(l - 0.05) < 0.005, l);
        // nothing that can't come out of it
        const can = new Set(C.outcomes(b).map(o => o.key));
        assert.ok(Object.keys(got).every(k => can.has(k)));
    });
    test.it("troops for gold: the first 36 draws cost 275,400; the 37th with the 4★ card 120,000 more", () => {
        assert.strictEqual(C.goldPlan(D.gold, 0, 36, 1).gold, 275400);
        const p = C.goldPlan(D.gold, 0, 37, 4);
        assert.strictEqual(p.gold, 395400);
        assert.deepStrictEqual(Object.fromEntries(Object.entries(p.plan).map(([k, v]) => [k, v.draws])), { firstTwoChestReward: 4, oneStarKardReward: 32, fourStarKardReward: 1 });
        // having made 10 already: the 11th costs 4,500; from the 37th on, the card's price each time
        assert.strictEqual(C.goldPlan(D.gold, 10, 1, 1).gold, 4500);
        assert.strictEqual(C.goldPlan(D.gold, 36, 3, 2).gold, 90000);
        assert.strictEqual(C.goldPlan(D.gold, 100, 2, 3).gold, 120000);
    });
});

test.describe("🎡 odds.html: the 📦 Chests tab", () => {
    const html = fs.readFileSync(path.join(ROOT, "odds.html"), "utf8");
    test.it("the tab, chest-core.js and data/chests.json", () => {
        assert.match(html, /data-tab="chests">📦 Chests</);
        assert.match(html, /<script src="chest-core\.js"><\/script>/);
        assert.match(html, /fetch\("data\/chests\.json"\)/);
        assert.match(html, /tab = t === "events" \|\| t === "chests" \? t : "wof"/);
        assert.match(html, /h === "chests" \|\| chestItems\(\)\.some\(c => c\.id === h\)/);
    });
    test.it("says the game only gives unlocked troops, and that nothing is spent", () => {
        assert.match(html, /The game only gives troops you've unlocked — this trial can give any of them/);
        assert.match(html, /nothing is won, nothing is spent/);
    });
});
