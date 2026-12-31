/* 🐉 The Bosses tab (boss-calc.js + data/bosses.json): every boss and
   ability has its text, every number on a boss's page is the game's own
   (data/bosses.json, kept by tools/build-boss-data.js), at levels 1–300,
   Ashira's spiders from the troop table, and the tab itself.
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const B = require("../boss-calc.js");
const T = require("../tools/build-boss-data.js");

const ROOT = path.join(__dirname, "..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const DATA = { bosses: J("data/bosses.json"), localization: J("localization.json"), en: J("en.json"), troopsLevel: J("troopsLevel.json"),
    abilityAoeDamageSuicide: J("abilityAoeDamageSuicide.json"), modifiers: J("unitParameterModifierNested.json") };
const rows = (d) => (Array.isArray(d) ? d : Object.values(d));
const row = (r, label) => (r.rows.find(x => x.label === label) || {}).value;
const ability = (bossId, level, name) => B.bossAt(DATA, bossId, level).abilities.find(a => a.name === name);

describe("the bosses", () => {
    test("6 bosses, as the game names them (one Shai-Khold since 2026-12-30), each ability with English text", () => {
        assert.deepEqual(B.BOSSES.map(b => `${B.text(DATA, b.name)} — ${B.text(DATA, b.title)}`),
            ["Balthazar — Fire Dragon", "Ashira — Spider Queen", "Dagon — Ancient Kraken", "Kalidor — Lord of the Dunes", "Goltharax — Gold Keeper", "Shai-Khold — Ice Snake"]);
        for (const b of B.BOSSES) for (const a of b.abilities) {
            assert.ok(B.text(DATA, a.name), `${b.id}: ${JSON.stringify(a.name)}`);
            assert.ok(B.text(DATA, a.desc).length > 15, `${b.id}: ${JSON.stringify(a.desc)}`);
        }
    });
    test("every ability a boss's page reads is in data/bosses.json, with all 300 levels where it changes", () => {
        for (const b of B.BOSSES) {
            assert.ok(DATA.bosses.levelUp[b.levelUp] && DATA.bosses.levelUp[b.levelUp].length === 300, `${b.id} health bar`);
            for (const a of b.abilities) {
                for (const id of [a.data, a.cannon, a.unitAttack].filter(Boolean)) {
                    const d = DATA.bosses.abilities[id];
                    assert.ok(d, `${b.id}: ${id}`);
                    Object.entries(d.perLevel).forEach(([f, arr]) => assert.ok(arr.length === 300 && arr.every(v => typeof v === "number"), `${id}.${f}`));
                }
                if (a.unit) assert.ok(DATA.bosses.units[a.unit], a.unit);
            }
        }
    });
    test("every ability shows numbers", () => {
        for (const b of B.BOSSES) {
            const r = B.bossAt(DATA, b.id, 1);
            r.abilities.forEach(a => assert.ok(a.rows.length, `${b.id}: ${a.name}`));
        }
    });
    test("Shai-Khold: only his own two abilities — no other boss's passive (Wind Mantle is Kalidor's)", () => {
        const r = B.bossAt(DATA, "iceSnake", 300);
        assert.deepEqual(r.abilities.map(a => a.name), ["Frost Needles", "Summon Ice Guardians"]);
        // nobody shows another boss's text
        const own = { dragon: /^boss_dragon_/, gold: /^boss_dragon_gold_|^boss_dragon_/, spiderQueen: /^boss_spiderQueen_/, kraken: /^boss_kraken_/, sand: /^bossSand_/, iceSnake: /^boss_IceSnake_/ };
        for (const b of B.BOSSES) for (const a of b.abilities) {
            if (typeof a.desc === "string") assert.match(a.desc, own[b.id], `${b.id}: ${a.desc}`);
        }
    });
    test("text is always plain (the game's colour tags removed, however nested)", () => {
        for (const b of B.BOSSES) for (const a of b.abilities) assert.ok(!/[<>]/.test(B.text(DATA, a.desc)));
        const fake = { localization: { k: { key: "k", value: "1" } }, en: { 1: "a <<color=#fff>b>script> <color=#323549>2%</color> <img" } };
        assert.equal(B.text(fake, "k"), "a script 2% img");
    });
});

describe("the game's numbers", () => {
    test("Balthazar's Fire Breath: 6,000 at level 1, 117,555 at 300, every 30s", () => {
        assert.equal(row(ability("dragon", 1, "Fire Breath"), "Damage"), 6000);
        assert.equal(row(ability("dragon", 300, "Fire Breath"), "Damage"), 117555);
        assert.equal(row(ability("dragon", 1, "Fire Breath"), "Cooldown"), "30s");
    });
    test("multi-hit attacks: damage per hit × hits", () => {
        const s = ability("dragon", 1, "Shattering Strikes");
        assert.deepEqual([row(s, "Damage per hit"), row(s, "Hits"), row(s, "Total damage")], [3600, 2, 7200]);
        const t = ability("kraken", 300, "Tentacle Smash");
        assert.deepEqual([row(t, "Damage per hit"), row(t, "Hits"), row(t, "Total damage")], [117555, 3, 352665]);
    });
    test("one damage figure per level — the table's own, level by level", () => {
        assert.deepEqual([1, 2, 3].map(l => row(ability("dragon", l, "Basic attack"), "Damage per hit")), [3600, 3636, 3672]);
        const fire = (lv) => row(ability("dragon", lv, "Fire Breath"), "Damage");
        assert.ok(fire(50) > fire(49) && fire(300) > fire(299));
    });
    test("Ashira: spiders summoned and their stats at the boss's level", () => {
        const bang = ability("spiderQueen", 1, "Explosive Spiders Summon"), melee = ability("spiderQueen", 300, "Battle Spiders Summon");
        assert.equal(row(bang, "Spiders summoned"), 40);
        assert.equal(row(melee, "Spiders summoned"), 75);
        assert.equal(bang.spider.blast, 550);
        const raw = rows(DATA.troopsLevel).find(r => r.troopId === "spiderMelee" && r.level === 300);
        assert.deepEqual([melee.spider.hp, melee.spider.attack, melee.spider.defense], [raw.health, raw.attack, raw.defense]);
        const acid = ability("spiderQueen", 1, "Acid Barrage");
        assert.deepEqual([row(acid, "Acid balls"), row(acid, "Acid pool lasts")], [7, "8s"]);
        // her passives, as in the game: Thick Shell and Speed and Agility — no "Chitin Carapace" (2026-12-06)
        const passives = (lv) => B.bossAt(DATA, "spiderQueen", lv).abilities.filter(a => a.kind === "passive").map(a => a.name);
        assert.deepEqual(passives(1), ["Thick Shell", "Speed and Agility"]);
    });
    test("Dagon swallows 15 → 60 units; your cannon does 20,000", () => {
        assert.equal(row(ability("kraken", 1, "Hungry Jaws"), "Units swallowed (at most)"), 15);
        assert.equal(row(ability("kraken", 300, "Hungry Jaws"), "Units swallowed (at most)"), 60);
        assert.equal(row(ability("kraken", 1, "Hungry Jaws"), "Your ship's cannon: damage"), 20000);
    });
    test("Kalidor's Quicksand: 5 areas, always miss, slowed", () => {
        const q = ability("sand", 1, "Quicksand");
        assert.deepEqual([row(q, "Quicksand areas"), row(q, "Attacks that miss"), row(q, "Reduced Movement Speed")], [5, "100%", "30%"]);
    });
    test("Shai-Khold: 7 needles (bigger first and last), a shard burst A.D.E.P.T. is immune to; Ice Guardians with their own stats", () => {
        const n = ability("iceSnake", 1, "Frost Needles"), top = ability("iceSnake", 300, "Frost Needles");
        assert.deepEqual([row(n, "Needles"), row(n, "Damage per needle"), row(top, "Damage per needle"), row(n, "Shard burst when blocked")], [7, 10000, 600000, 5000]);
        assert.equal(row(n, "Needle area radius"), "2.25 first & last · 1.5 the rest");
        assert.deepEqual([row(n, "Shard burst area (wide × deep)"), row(n, "Shard burst offset"), row(n, "Immune to the shard burst")], ["7 × 3", 2.5, "A.D.E.P.T."]);
        assert.deepEqual(DATA.bosses.abilities.bossIceSnake2_defaultAoe.fixed.hitRadii, [2.25, 1.5, 1.5, 1.5, 1.5, 1.5, 2.25]);
        const g = ability("iceSnake", 300, "Summon Ice Guardians");
        assert.deepEqual([row(g, "Guardian health"), row(g, "Guardian damage (per strike)"), row(g, "Hits up to (enemies)")], [17634, 16224, 9]);
        assert.deepEqual([row(g, "Guardians summoned"), row(g, "Cooldown")], [14, "4s"]);
        const fight = B.bossAt(DATA, "iceSnake", 1).fight;
        assert.equal(fight.length, 3);
        assert.match(fight.join(" "), /fixed layout[\s\S]*zig-zag[\s\S]*set zone/);
    });
    // 2026-12-30, the user: "i dont think shakhold the first one is used right, so can we delete the previous one and rename the new one"
    test("one Shai-Khold: the second version's rows, named plain Shai-Khold; old links and saved picks (iceSnake2) open it", () => {
        const snakes = B.BOSSES.filter(b => b.img === "BOSSICESNAKE");
        assert.deepEqual(snakes.map(b => b.id), ["iceSnake"]);
        const r = B.bossAt(DATA, "iceSnake", 300);
        assert.deepEqual([r.name, r.title], ["Shai-Khold", "Ice Snake"]);
        assert.ok(!/\bII\b|second/i.test(r.name + " " + r.title + " " + r.fight.join(" ")), "no \"II\" / second version any more");
        assert.ok(r.abilities.every(a => !/bossIceSnake_/.test(JSON.stringify(a))), "not the first version's rows");
        assert.equal(B.BOSSES.find(b => b.id === "iceSnake").abilities[0].data, "bossIceSnake2_defaultAoe");
        assert.equal(B.BOSSES.find(b => b.id === "iceSnake").levelUp, "bossIceSnake2_DmgLvlUp");
        assert.deepEqual(B.bossAt(DATA, "iceSnake2", 300), r, "an old link to the second one");
        assert.equal(B.idOf("iceSnake2"), "iceSnake"); assert.equal(B.idOf("dragon"), "dragon"); assert.equal(B.idOf("constructor"), "constructor");
        assert.equal(B.bossAt(DATA, "constructor", 1), null);
    });
    test("resistance passives: 30% less damage", () => {
        assert.equal(row(ability("dragon", 1, "Sharp Growths"), "Damage taken from melee"), "−30%");
        assert.equal(row(ability("dragon", 1, "Smooth Scales"), "Damage taken from ranged"), "−30%");
    });
    test("health bar: total damage to reach the level, and to the next", () => {
        assert.deepEqual(B.bossAt(DATA, "dragon", 1).levelUp, { total: 0, next: 20000 });
        assert.deepEqual(B.bossAt(DATA, "dragon", 2).levelUp, { total: 20000, next: 20402 });
        assert.equal(B.bossAt(DATA, "dragon", 300).levelUp.next, null);
    });
    test("levels are 1–300, whole numbers", () => {
        assert.equal(B.bossAt(DATA, "dragon", 0).level, 1);
        assert.equal(B.bossAt(DATA, "dragon", 999).level, 300);
        assert.equal(B.bossAt(DATA, "dragon", "x").level, 1);
        assert.equal(B.bossAt(DATA, "dragon", 10.9).level, 10);
    });
    test("Goltharax: Balthazar's abilities (named as his, and says so), his own numbers", () => {
        const g = B.bossAt(DATA, "gold", 1);
        assert.equal(g.abilities[1].sameAs, "Balthazar");
        assert.equal(row(g.abilities[1], "Damage"), 6000);
    });
});

describe("tools/build-boss-data.js", () => {
    test("keeps a value that never changes once, and one that does as a list from level 1", () => {
        const s = T.squash({ 1: { a: 5, b: 10 }, 2: { a: 5, b: 11 }, 3: { a: 5, b: 12 } });
        assert.deepEqual(s, { levels: 3, fixed: { a: 5 }, perLevel: { b: [10, 11, 12] } });
    });
    test("boss rows only, by key or by what they belong to", () => {
        assert.ok(T.isBossRow("bossDragon_pull_1", {}));
        assert.ok(T.isBossRow("x", { abilityInfoId: "bossKraken_tentacle" }));
        assert.ok(T.isBossRow("x", { troopId: "bossIceSnakeSummon" }));
        assert.ok(!T.isBossRow("archer_1", { troopId: "archer" }));
    });
    test("an ability with an old and a new set of rows: the one with all the levels", () => {
        const file = { "bossX_hit_1": { key: "bossX_hit_1", abilityInfoId: "bossX_hit", attack: 1 } };
        for (let l = 1; l <= 3; l++) file[`bossXNew_hit_${l}`] = { key: `bossXNew_hit_${l}`, abilityInfoId: "bossX_hit", attack: 100 * l };
        const out = T.build((f) => (f === "abilityTest.json" ? JSON.stringify(file) : "{}"), ["abilityTest.json"], "test");
        assert.deepEqual(out.abilities.bossX_hit.perLevel.attack, [100, 200, 300]);
    });
    test("a boss's second version (bossIceSnake2: the first one's abilityInfoId, its own rows) is kept under its own name too", () => {
        const file = {};
        for (let l = 1; l <= 2; l++) {
            file[`bossY_aoe_${l}`] = { key: `bossY_aoe_${l}`, abilityInfoId: "bossY_aoe", attack: l };
            file[`bossY2_aoe_${l}`] = { key: `bossY2_aoe_${l}`, abilityInfoId: "bossY_aoe", attack: 10 * l };
            file[`bossYNew1_aoe_${l}`] = { key: `bossYNew1_aoe_${l}`, abilityInfoId: "bossY_aoe", attack: 5 };
            file[`bossY1_aoe_${l}`] = { key: `bossY1_aoe_${l}`, abilityInfoId: "bossY_aoe", attack: 6 }; // (like bossDragon1_pull: a set of rows, not a 2nd boss)
        }
        const out = T.build((f) => (f === "abilityTest.json" ? JSON.stringify(file) : "{}"), ["abilityTest.json"], "test");
        assert.deepEqual(out.abilities.bossY2_aoe.perLevel.attack, [10, 20]);
        assert.ok(out.abilities.bossY_aoe, "the first version's stays");
        assert.equal(out.abilities.bossYNew1_aoe, undefined, "not every other set of rows — only a numbered second version");
        assert.equal(out.abilities.bossY1_aoe, undefined, "…numbered 2 or more (bossDragon1 is the first)");
    });
    test("hits of different sizes: each hit's radius, in order (only when they differ)", () => {
        const multi = {}, hits = {};
        for (let l = 1; l <= 2; l++) {
            multi[`bossZ_multi_${l}`] = { key: `bossZ_multi_${l}`, abilityInfoId: "bossZ_multi", cooldown: 3 };
            [2, 1, 1, 2].forEach((r, i) => { hits[`bossZ_multi_${l}_hit_${i + 1}`] = { key: `bossZ_multi_${l}_hit_${i + 1}`, multiAoeDamageAbilityId: `bossZ_multi_${l}`, attackNumber: i, aoeRadius: r, attack: 100 * l }; });
            multi[`bossW_multi_${l}`] = { key: `bossW_multi_${l}`, abilityInfoId: "bossW_multi", cooldown: 3 };
            hits[`bossW_multi_${l}_hit_1`] = { key: `bossW_multi_${l}_hit_1`, multiAoeDamageAbilityId: `bossW_multi_${l}`, attackNumber: 0, aoeRadius: 1, attack: 5 };
            hits[`bossW_multi_${l}_hit_2`] = { key: `bossW_multi_${l}_hit_2`, multiAoeDamageAbilityId: `bossW_multi_${l}`, attackNumber: 1, aoeRadius: 1, attack: 5 };
        }
        // hits listed out of order: put in order by attackNumber
        for (let l = 1; l <= 2; l++) {
            multi[`bossV_multi_${l}`] = { key: `bossV_multi_${l}`, abilityInfoId: "bossV_multi", cooldown: 3 };
            [[2, 2], [0, 3], [1, 1]].forEach(([a, r]) => { hits[`bossV_multi_${l}_hit_${a + 1}`] = { key: `bossV_multi_${l}_hit_${a + 1}`, multiAoeDamageAbilityId: `bossV_multi_${l}`, attackNumber: a, aoeRadius: r, attack: 5 }; });
        }
        const files = { "abilityMultiAoeDamage.json": multi, "abilityMultiAoeDamageHit.json": hits };
        const out = T.build((f) => JSON.stringify(files[f] || {}), Object.keys(files), "test");
        assert.deepEqual(out.abilities.bossZ_multi.fixed.hitRadii, [2, 1, 1, 2]);
        assert.equal(out.abilities.bossZ_multi.fixed.hits, 4);
        assert.equal(out.abilities.bossW_multi.fixed.hitRadii, undefined);
        assert.deepEqual(out.abilities.bossV_multi.fixed.hitRadii, [3, 1, 2], "in the hits' order");
        assert.equal(B.rowsFor({ bosses: out }, { show: "needles", data: "bossZ_multi" }, 1).find(r => r.label === "Needle area radius").value, "2 first & last · 1 the rest");
    });
    test("tools/strip-boss-data.js saves the boss numbers before taking the rows out", () => {
        const strip = fs.readFileSync(path.join(ROOT, "tools/strip-boss-data.js"), "utf8");
        const save = strip.indexOf('require("./build-boss-data.js").run([])');
        assert.ok(save > 0 && save < strip.indexOf("for (const file of TARGETS)"));
    });
});

describe("on the Troops, Heroes & Bosses page", () => {
    const page = fs.readFileSync(path.join(ROOT, "troopsandheroes.html"), "utf8");
    const index = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    test("a Bosses tab laid out like the troops: sticky bar (search, slider + a box to type), gallery, card", () => {
        assert.match(page, /onclick="switchTab\('bosses'\)">Bosses</);
        assert.match(page, /<script src="boss-calc\.js"><\/script>/);
        assert.match(page, /id="bossesPage"[\s\S]*class="sticky-controls"[\s\S]*id="bossSearch"[\s\S]*class="slider-row"[\s\S]*type="range"[^>]*id="bossSlider"[\s\S]*id="bcLevel"[\s\S]*id="bossBackBtnSlot"[\s\S]*id="bossResults"[\s\S]*id="bossCard"/);
        assert.match(page, /BossCalc\.mount\(\{ loadJSON, record: recordTroopsView \}\)/);
        assert.match(page, /q\.get\("tab"\) === "bosses"\) \{[\s\S]{0,200}history\.replaceState\(\{ thView: "bosses", key: null \}, ""\);\s*if \(q\.get\("boss"\)\) openBoss\(q\.get\("boss"\)\); else switchTab\("bosses"\);/, "?tab=bosses (its first step), and &boss= opens one");
        assert.match(page, /function openBoss\(id\) \{\s*if \([^\n]*\) window\.BossCalc\.show\(null\);\s*switchTab\("bosses"\);[\s\S]{0,300}BossCalc\.show\(id\)/, "Back from it: the gallery");
        assert.match(page, /thView: "bosses", key:/, "Back knows which boss");
    });
    test("named Troops, Heroes & Bosses; the three tabs are plain words, the same style", () => {
        assert.match(page, /<title>Troops, Heroes &amp; Bosses — /);
        assert.match(page, /<h1>Troops, Heroes &amp; Bosses<\/h1>/);
        // on Home it sits inside 📖 Kingdom Clash Guide (2026-12-31), as its ⚔️ / 👹 tiles — no 🆚 tile: the page has Compare (2027-01-01)
        assert.match(index, /home-menu-text">Kingdom Clash Guide<small>Everything you need to know<\/small>/);
        assert.match(index, /data-kc="troops"[^>]*><span class="kc-ic">⚔️<\/span><b>Troops &amp; Heroes<\/b>[\s\S]*data-kc="bosses"[^>]*><span class="kc-ic">👹<\/span><b>Bosses<\/b>/);
        assert.doesNotMatch(index, /data-kc="compare"/);
        const tabs = [...page.match(/<div class="tabs">([\s\S]*?)<\/div>/)[1].matchAll(/<button class="tab-btn[^"]*" onclick="switchTab\('(\w+)'\)">([^<]*)<\/button>/g)].map(m => [m[1], m[2]]);
        assert.deepEqual(tabs, [["troops", "Troops & Heroes"], ["compare", "Compare"], ["bosses", "Bosses"]]);
    });
    test("Compare: one place, each side any troop, hero or boss — type to find it; a boss's level goes to 300 (2026-12-30)", () => {
        assert.doesNotMatch(page, /Cannot compare a Troop with a Hero/);
        assert.doesNotMatch(page, /cmp-mode|bossPickers|vsPickers|bccSel/, "no buttons to choose what to compare");
        assert.equal((page.match(/placeholder="Search Troop\/Hero\/Boss"/g) || []).length, 2);
        assert.match(page, /id="leftSlider"[^>]*>\s*<span class="bc-level-label" id="leftLevel">Lvl <input type="number" id="leftLevelBox"/);
        assert.match(page, /id="rightSlider"[^>]*>\s*<span class="bc-level-label" id="rightLevel">Lvl <input type="number" id="rightLevelBox"/);
        assert.match(page, /function searchCompare\(side\)[\s\S]{0,1600}\[\["troop", troopList\], \["hero", heroList\]\][\s\S]{0,600}BossCalc\.names\(\)[\s\S]{0,400}isBoss: true, bossId: b\.id/);
        assert.match(page, /const max = sel\.isBoss \? window\.BossCalc\.MAX_LEVEL : Math\.max\(1, sel\.levels\.length\);/);
        assert.match(page, /function updateCards\(\) \{\s*if \(\(selectleft && selectleft\.isBoss\) \|\| \(selectright && selectright\.isBoss\)\) \{ drawBossCompare\(\); return; \}/);
        assert.match(page, /BossCalc\.drawSides\(card, side\(selectleft, leftLevel\), side\(selectright, rightLevel\)\)/);
        assert.match(page, /Object\.keys\(rightData \|\| \{\}\)\.forEach/, "two units: every stat either side has");
        assert.match(index, /setCompareMode\("units"\)/, "the compare quest opens on units");
        assert.match(page, /function setCompareMode\(mode\) \{\s*if \(mode !== "units"\) return;[\s\S]{0,200}sel\.isBoss\) clearSearch\(side \+ "Search"\)/, "…a boss on a side is taken off for it");
    });
    test("the boss gallery and card share the troop gallery's and card's styles", () => {
        const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
        const troopRules = (css.match(/#troops(Card|Results)[^{,]*[,{]/g) || []).length;
        const bossRules = (css.match(/#boss(Card|Results)[^{,]*[,{]/g) || []).length;
        assert.ok(troopRules > 10);
        assert.equal(bossRules, troopRules);
    });
    test("each skill's picture is named after the game's own icon for it; Dagon's and the dragons' are in images/", () => {
        ["BOSSDRAGON_PIERCINGFIRE", "BOSSDRAGON_PULL", "BOSSDRAGON_EARTHQUAKE", "BOSSDRAGON_PASSIVE_MELEE", "BOSSDRAGON_PASSIVE_RANGE"].forEach(i => assert.ok(fs.existsSync(path.join(ROOT, `images/${i}.jpg`)), i));
        const gameIcons = new Set(rows(J("resource.json")).map(r => String(r.prefabPath || "")).filter(p => /BossAbilitiesIcons\//.test(p)).map(p => p.split("/").pop().toUpperCase()));
        for (const b of B.BOSSES) for (const a of b.abilities) {
            if (a.name && a.name.text === "Basic attack") { assert.equal(a.icon, undefined, `${b.id} basic attack has no icon in the game`); continue; }
            assert.ok(gameIcons.has(a.icon), `${b.id}: ${a.icon} is one of the game's boss icons`);
        }
        ["BOSSKRAKEN_TENTACLESTRIKESAOE", "BOSSKRAKEN_TENTACLE", "BOSSKRAKEN_TENTACLETHROW"].forEach(i => assert.ok(fs.existsSync(path.join(ROOT, `images/${i}.jpg`)), i));
        const kraken = B.bossAt(DATA, "kraken", 1).abilities;
        assert.deepEqual(["Tentacle Smash", "Hungry Jaws", "Gift From the Depths"].map(n => kraken.find(a => a.name === n).icon),
            ["BOSSKRAKEN_TENTACLESTRIKESAOE", "BOSSKRAKEN_TENTACLE", "BOSSKRAKEN_TENTACLETHROW"]);
        // Dagon's two passives each have their own picture (Slimy Scales' from the game, 2026-12-08)
        assert.deepEqual(["Thick Skin", "Slimy Scales"].map(n => kraken.find(a => a.name === n).icon), ["BOSSKRAKEN_PASSIVE_MELEE", "BOSSKRAKEN_PASSIVE_RANGE"]);
        ["BOSSKRAKEN_PASSIVE_MELEE", "BOSSKRAKEN_PASSIVE_RANGE"].forEach(i => {
            assert.ok(fs.existsSync(path.join(ROOT, `images/${i}.jpg`)), i);
            assert.ok(fs.existsSync(path.join(ROOT, `images/thumbs/${i}.jpg`)), "thumb " + i);
        });
        ["BOSSICESNAKE_ICEARROWS", "BOSSICESNAKE_SUMMON"].forEach(i => assert.ok(fs.existsSync(path.join(ROOT, `images/${i}.jpg`)), i));
        const snake = B.bossAt(DATA, "iceSnake", 1).abilities;
        assert.deepEqual(["Frost Needles", "Summon Ice Guardians"].map(n => snake.find(a => a.name === n).icon),
            ["BOSSICESNAKE_ICEARROWS", "BOSSICESNAKE_SUMMON"]);
    });
    test("every boss has a picture (+ a small gallery copy); Goltharax shares Balthazar's", () => {
        for (const b of B.BOSSES) {
            assert.ok(fs.existsSync(path.join(ROOT, `images/${b.img}.jpg`)), b.img);
            assert.ok(fs.existsSync(path.join(ROOT, `images/thumbs/${b.img}.jpg`)), "thumb " + b.img);
        }
        assert.equal(B.BOSSES.find(b => b.id === "gold").img, B.BOSSES.find(b => b.id === "dragon").img);
        assert.equal(new Set(B.BOSSES.map(b => b.img)).size, 5);
    });
});

describe("the Troops, Heroes & Bosses guide (units/)", () => {
    const page = (f) => fs.readFileSync(path.join(ROOT, "units", f), "utf8");
    const slug = (name) => "boss-" + name.toLowerCase().normalize("NFKD").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".html";
    test("every boss has a guide page with all its abilities and the game's numbers", () => {
        for (const b of B.BOSSES) {
            const r = B.bossAt(DATA, b.id, 300), html = page(slug(r.name));
            assert.match(html, new RegExp(`<h1>${r.name}</h1>`), b.id);
            r.abilities.forEach(a => assert.ok(html.includes(`<h3>${a.name.replace(/&/g, "&amp;").replace(/'/g, "&#39;")}</h3>`), `${b.id}: ${a.name}`));
            const first = r.abilities.find(a => a.rows.some(x => typeof x.value === "number"));
            const v = first.rows.find(x => typeof x.value === "number").value;
            assert.ok(html.includes(Math.round(v * 100) / 100 >= 1000 ? (Math.round(v * 100) / 100).toLocaleString("en-US") : String(Math.round(v * 100) / 100)), `${b.id}: its level-300 numbers are there`);
            assert.ok(html.includes(`../?goto=troops&amp;boss=${b.id}`), `${b.id}: Open in the app`);
            // 🗺️ The fight: only a boss that has notes about it
            if (r.fight) r.fight.forEach(t => assert.ok(html.includes(`<li>${t.replace(/'/g, "&#39;")}</li>`), `${b.id}: ${t}`));
            else assert.doesNotMatch(html, /🗺️ The fight/, b.id);
        }
        const snake = page("boss-shai-khold.html");
        assert.match(snake, /<h2>🗺️ The fight<\/h2>/);
        assert.match(snake, /<td>Needle area radius<\/td>(<td>2\.25 first &amp; last · 1\.5 the rest<\/td>){7}/);
        assert.match(snake, /<td>Immune to the shard burst<\/td>(<td>A\.D\.E\.P\.T\.<\/td>){7}/);
        assert.match(snake, /<td>Shard burst area \(wide × deep\)<\/td>(<td>7 × 3<\/td>){7}/);
        // no second Shai-Khold page — an old link to it goes on to Shai-Khold's (kept out of search: noindex, canonical)
        const old = page("boss-shai-khold-ii.html");
        assert.match(old, /<meta http-equiv="refresh" content="0; url=boss-shai-khold\.html">/);
        assert.match(old, /<meta name="robots" content="noindex">/); assert.match(old, /rel="canonical" href="https:\/\/keazyea\.github\.io\/units\/boss-shai-khold\.html"/);
        assert.doesNotMatch(old, /<h1>/);
        assert.ok(!fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8").includes("shai-khold-ii"), "not in the sitemap");
    });
    test("the guide's index lists the bosses (with a Bosses filter); the sitemap has their pages", () => {
        const index = page("index.html");
        assert.match(index, /<h1>Troops, Heroes &amp; Bosses<\/h1>/);
        assert.match(index, /data-value="boss">Bosses<\/button>/);
        for (const b of B.BOSSES) assert.ok(index.includes(`href="${slug(B.bossAt(DATA, b.id, 1).name)}"`), b.id);
        const map = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
        for (const b of B.BOSSES) assert.ok(map.includes("units/" + slug(B.bossAt(DATA, b.id, 1).name)), "sitemap: " + b.id);
    });
    test("the app: ?goto=troops&boss=<id> opens that boss; Home's guide link is a real button", () => {
        const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
        assert.match(home, /"troopsandheroes\.html\?tab=bosses&boss=" \+ encodeURIComponent\(linkBoss\)/);
        assert.match(home, /<a href="units\/" class="home-guide-btn" id="unitsHomeBtn">📖 Troops, Heroes &amp; Bosses pages/);
        assert.match(home, /\.home-guide-links \.home-guide-btn \{ display: inline-flex;[^}]*padding: 9px 16px;[^}]*background: linear-gradient/);
        // About the Creator + About & contact: one page (about.html), one button the same kind as the guide's
        assert.match(home, /<a href="about\.html" class="home-guide-btn" id="aboutHomeBtn">👋 About &amp; contact/);
        assert.doesNotMatch(home, /id="page-about"|>About the Creator</, "no second, in-app About page");
        assert.match(home, /if \(page === "about"\) \{ location\.href = "about\.html"; return; \}/, "anything opening About (the 🧭 guide) gets about.html");
        assert.match(home, /if \(gotoPage === "bug"\) \{[\s\S]{0,300}AppState\.waitForAuthReady\(\)\.then\(\(\) => window\.openBugReport\(\)\)/, "?goto=bug opens the bug report, once sign-in is known");
        const about = fs.readFileSync(path.join(ROOT, "about.html"), "utf8");
        for (const s of ['href="./?goto=bug">🐞 Report a bug', 'href="mailto:keazyea@gmail.com"', 'discord.gg', 'youtube.com/@keazyea', 'Join my clan', 'Troops, heroes &amp; bosses', 'href="./?goto=character"', 'href="./?goto=achievements"'])
            assert.ok(about.includes(s), "about.html: " + s);
    });
});
