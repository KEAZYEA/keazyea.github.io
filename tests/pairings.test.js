/* 🤝 Good pairings (pairings.js): who a hero's talent reaches is the game's own row (its "units" set), the troops
   each hero suits, the heroes each troop gets — and the box under the card in Troops & Heroes and on the guide pages.
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const P = require("../pairings.js");
const G = require("../games-core.js");

const ROOT = path.join(__dirname, "..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
// every game table (as the page's bundle has them all), so a file the code shouldn't read would show
const FILES = {};
fs.readdirSync(ROOT).filter(f => f.endsWith(".json") && !/^(package|package-lock|vercel)\.json$/.test(f)).forEach(f => { FILES[f] = J(f); });
const UNITS = G.unitsFromFiles(f => J(f)).map(u => ({ key: u.key, type: u.type, name: u.name, levels: u.levels.map(l => ({ count: l.count, attack: l.atk })) }));
const X = P.build(FILES, UNITS);
const name = (k) => UNITS.find(u => u.key === k).name;
const names = (g) => g.items.map(i => name(i.key));
const group = (groups, title) => groups.find(g => g.title === title || g.title.startsWith(title));

describe("🤝 who each talent reaches — the game's rows", () => {
    test("every talent's units set and side, as the game has them", () => {
        const got = Object.fromEntries(Object.values(X.talents).map(t => [t.hero, `${t.group}:${t.units}`]));
        assert.deepEqual(got, {
            dragonRider: "ally:Human", charmer: "ally:Mage", boneDragon: "ally:Undead", forestQueen: "ally:Mage", darknessMage: "ally:Skeleton",
            iceMage: "ally:Mage", airMage: "ally:Mage", fireMage: "ally:Mage", waterMage: "ally:Mage", undeadPirate: "ally:Undead",
            sandMage: "enemy:Range", undeadPestilence: "enemy:null", lordInquisitor: "ally:Tank", bardHero: "ally:null", elevateTank: "enemy:Tank",
            elevateArcher: "enemy:null", elevateSupport: "ally:null", demonFat: "ally:null", demonTank: "enemy:null", demonMage: "ally:null"
        });
        assert.equal(X.talents.dragonRider.name, "Aerial Support");
        assert.equal(X.talents.dragonRider.row.key, "aerialSupport_10", "its level-10 row");
        assert.match(X.talents.lordInquisitor.desc, /Tank role take reduced damage/);
    });
    test("skeleton summoners, fear and debuffs: read from the troops' own abilities", () => {
        assert.deepEqual([...X.skeletonMakers].map(name).sort(), ["Charon the Blazing", "Cursed Catapult", "Morgana the Dark Mage", "Necromancer"]);
        assert.deepEqual([...X.fearMakers].map(name).sort(), ["Inquisitor Durand", "Night Hunter"], "fear on enemies — not Brutallus's own Primal Fear (on his allies)");
        assert.ok(X.debuffers.has("shaman"));
    });
    test("hero abilities that buff allies: each is that hero's own, in the game's rows", () => {
        const rows = {};
        fs.readdirSync(ROOT).filter(f => /^ability.*\.json$/.test(f)).forEach(f => Object.keys(J(f)).forEach(k => { rows[k] = f; }));
        for (const [hero, a] of Object.entries(P.ALLY_ABILITIES)) {
            assert.ok(rows[`${a.ability}_10`], `${hero}: ${a.ability}_10`);
            const u = G.unitsFromFiles(f => J(f)).find(x => x.key === hero);
            assert.ok((u.abilityList || []).some(x => x.key === a.ability), `${hero}'s ability`);
        }
        assert.equal(rows.clericHero_blessing_10, "abilityAuraBlessing.json");
        assert.equal(rows.elevateSupport_healingVeil_10, "abilityHealOverTime.json");
    });
});

describe("🛡️ a troop: the heroes that buff it", () => {
    test("Monk (🧑 Human, Tank, 9 units): Dragon Rider, Durand and Lirael are made for it", () => {
        const g = X.forTroop("monk");
        assert.deepEqual(names(group(g, "Heroes made for it")).sort(), ["Dragon Rider", "Inquisitor Durand", "Lirael, Aria of Triumph"]);
        assert.match(group(g, "Heroes made for it").items.find(i => i.key === "bardHero").why, /This troop has 9 units — the most a squad has\./);
        const all = group(g, "Heroes that buff every unit");
        assert.ok(["Cleric Tristan", "Calyra, Celestial Healer", "Herald of Flame Harkon"].every(n => names(all).includes(n)));
        assert.ok(!names(all).includes("Dragon Rider"), "not twice");
        assert.equal(new Set(all.items.map(i => i.key)).size, all.items.length, "a hero once (talent and ability on one line)");
    });
    test("Necromancer (💀, 1 unit, summons skeletons): Bone Dragon, Drake, Morgana; Lirael only with every unit, saying 1 unit", () => {
        const g = X.forTroop("necromancer");
        assert.deepEqual(names(group(g, "Heroes made for it")).sort(), ["Bone Dragon", "Drake Terror of the Seas", "Morgana the Dark Mage"]);
        assert.match(group(g, "Heroes that buff every unit").items.find(i => i.key === "bardHero").why, /This troop has 1 unit \(the biggest squads have 9\)/);
    });
    test("a 🧙 Mage troop gets all six Mage talents; the 💀 Night Hunter (fear) gets Brutallus", () => {
        assert.deepEqual(names(group(X.forTroop("shaman"), "Heroes made for it")).sort(),
            ["Edelina, Queen of the Forest", "Firetamer Anavin", "Keyra the Water Mage", "Ophelia the Spellcaster", "Plague Lord Morgrane", "Sigurd the Ice Mage", "Zaheer the Airlord"].sort());
        assert.ok(names(group(X.forTroop("flyingMonster"), "Heroes made for it")).includes("Brutallus the Terrorbringer"));
    });
    test("a hero's own page: no troop list in it; a key that isn't a unit: nothing", () => {
        assert.deepEqual(X.forTroop("lordInquisitor"), []);
        assert.deepEqual(X.forHero("monk"), []);
        assert.deepEqual(X.forTroop("nobody"), []);
    });
});

describe("⭐ a hero: the troops that make the most of it", () => {
    test("Durand: the 11 Tank troops; Dragon Rider: the Human troops, biggest squads first", () => {
        assert.equal(group(X.forHero("lordInquisitor"), "For its talent").items.length, 11);
        assert.ok(names(group(X.forHero("lordInquisitor"), "For its talent")).includes("Monk"));
        const dr = group(X.forHero("dragonRider"), "For its talent").items;
        assert.ok(dr.length > 10 && dr.every(i => FILES["unitSetNested.json"] && Object.values(FILES["unitSetNested.json"]).some(r => r.unitSetId === "Human" && r.unit === i.key)));
        const c = (k) => UNITS.find(u => u.key === k).levels.slice(-1)[0].count;
        assert.ok(dr.every((x, i) => !i || c(dr[i - 1].key) >= c(x.key)), "biggest squads first");
    });
    test("Lirael: the 9-unit squads (talent) and her Courage Song (ability)", () => {
        const g = X.forHero("bardHero"), t = group(g, "For its talent");
        assert.equal(t.items.length, 16);
        assert.ok(t.items.every(i => UNITS.find(u => u.key === i.key).levels.slice(-1)[0].count === 9));
        assert.match(group(g, "For its ability").note, /Courage Song/);
    });
    test("Morgana: Necromancer and Cursed Catapult; Brutallus: Night Hunter; Bumi: every troop, none listed", () => {
        assert.deepEqual(names(group(X.forHero("darknessMage"), "For its talent")), ["Necromancer", "Cursed Catapult"]);
        assert.deepEqual(names(group(X.forHero("demonTank"), "For its talent")), ["Night Hunter"]);
        const bumi = X.forHero("sandMage");
        assert.equal(bumi.length, 1);
        assert.equal(bumi[0].items.length, 0);
        assert.match(bumi[0].note, /It works for every troop, so no troop in particular\./);
    });
    test("Calyra and Harkon: the Tank troops; Atreya and Remus: the hardest-hitting squads (attack × units)", () => {
        assert.equal(group(X.forHero("elevateSupport"), "For its talent").items.length, 11);
        assert.equal(group(X.forHero("demonFat"), "For its talent").items.length, 11);
        const at = group(X.forHero("elevateArcher"), "For its talent").items;
        const dmg = (k) => { const l = UNITS.find(u => u.key === k).levels.slice(-1)[0]; return l.attack * l.count; };
        assert.equal(at.length, 8);
        assert.ok(at.every((x, i) => !i || dmg(at[i - 1].key) >= dmg(x.key)));
        assert.match(at[0].why, /^[\d,]+ attack × \d units$/);
    });
    test("Tristan: the 9-unit squads (a flat bonus each); Bjorn: the 9-unit melee squads", () => {
        assert.equal(group(X.forHero("clericHero"), "For its ability").items.length, 16);
        const bj = group(X.forHero("druid"), "For its ability").items;
        assert.ok(bj.length > 5 && bj.every(i => Object.values(FILES["unitSetNested.json"]).some(r => r.unitSetId === "Melee" && r.unit === i.key)));
    });
});

describe("🤝 the box", () => {
    const html = P.html(X.forTroop("monk"), { name, img: (k) => `images/${k}.jpg`, open: (it) => `href="${it.key}.html"` });
    test("made for it first, open; every unit folded under ▸; each a tile with its picture, name and why", () => {
        assert.match(html, /^<div class="pair-box"><h4 class="pair-head">🤝 Good pairings<\/h4><div class="pair-group"><div class="pair-title">Heroes made for it<\/div>/);
        assert.match(html, /<details class="pair-group"><summary class="pair-title">Heroes that buff every unit \(\d+\)<\/summary>/);
        assert.match(html, /<a class="pair-item" href="dragonRider\.html"><img src="images\/dragonRider\.jpg" alt=""[^>]*><span><b>Dragon Rider<\/b><small>⭐ Aerial Support \(talent\): /);
        assert.equal(P.html([], {}), "");
    });
    test("text is escaped", () => {
        const h = P.html([{ title: "T", note: "<b>&", items: [{ key: "k", why: "<script>" }] }], { name: () => "A'B", img: () => "x\"y", open: () => "" });
        assert.ok(!h.toLowerCase().includes("<script") && !h.includes("<b>&") && h.includes("&lt;script&gt;") && h.includes("A&#39;B") && h.includes('x&quot;y'));
    });
});

describe("🤝 on the pages", () => {
    const page = fs.readFileSync(path.join(ROOT, "troopsandheroes.html"), "utf8");
    test("Troops & Heroes: its own box under the card (not inside it), built from the same bundle; a tile opens that unit", () => {
        assert.match(page, /<script src="talents\.js"><\/script>\s*<script src="pairings\.js"><\/script>/);
        assert.match(page, /<div id="troopsCard"><\/div>\s*<div id="troopsPairs"><\/div>/);
        assert.match(page, /loadJSON\("troopsSetNested\.json"\),[^\n]*\n\s*loadPairingFiles\(\)\s*\]\)\.then\(function \(\[[\s\S]*?troopsSetJson, pairFiles\]\)/);
        assert.match(page, /pairings = Pairings\.build\(pairFiles,/);
        assert.match(page, /cardDiv\.innerHTML = html;\s*renderPairs\(\);/);
        assert.match(page, /open: \(it\) => `href="#" onclick="selectUnitFromAppliesTo\('\$\{it\.key\}', '\$\{it\.type\}'\); return false;"`/);
        assert.equal((page.match(/document\.getElementById\("troopsCard"\)\.innerHTML = ""; document\.getElementById\("troopsPairs"\)\.innerHTML = "";/g) || []).length, 3, "cleared with the card");
    });
    test("every unit's guide page: the box once, outside its saved cards, with links to unit pages", () => {
        const pages = fs.readdirSync(path.join(ROOT, "units")).filter(f => f.endsWith(".html") && f !== "index.html" && !f.startsWith("boss-"));
        let withBox = 0;
        pages.forEach(f => { const n = (fs.readFileSync(path.join(ROOT, "units", f), "utf8").match(/class="pair-box"/g) || []).length; assert.ok(n <= 1, f); withBox += n; });
        // every troop has one (every troop gets the heroes that buff every unit); a hero only when its talent or ability suits troops
        const troops = UNITS.filter(u => u.type === "troop").length, heroesWith = UNITS.filter(u => u.type === "hero" && X.forHero(u.key).length).length;
        assert.equal(withBox, troops + heroesWith);
        const monk = fs.readFileSync(path.join(ROOT, "units", "monk.html"), "utf8");
        assert.equal((monk.match(/class="pair-box"/g) || []).length, 1);
        assert.match(monk, /<section class="guide-section" id="pairings"><div class="pair-box">[\s\S]*?<a class="pair-item" href="dragon-rider\.html">/);
        assert.match(monk, /<a class="pair-item" href="inquisitor-durand\.html">[\s\S]*?<a class="pair-item" href="lirael-aria-of-triumph\.html">/);
        const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
        assert.match(css, /\.pair-item \{ display: flex;/);
    });
});
