// 🚩 data/lostbanners.json (the 🚩 Lost Banners guide's units):
// every unit and boss lostbanners.html shows has what the page needs, and nothing else gets in.
const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const RAW = fs.readFileSync(path.join(ROOT, "data", "lostbanners.json"), "utf8");
const DATA = JSON.parse(RAW);
const PAGE = fs.readFileSync(path.join(ROOT, "lostbanners.html"), "utf8");
const units = DATA.units;
const heroes = units.filter(u => u.type === "hero"), troops = units.filter(u => u.type === "troop");
const pos = (n) => typeof n === "number" && isFinite(n) && n > 0;

describe("🚩 Lost Banners units", () => {
    it("has the game's 27 heroes and 35 troops, each once", () => {
        assert.strictEqual(heroes.length, 27);
        assert.strictEqual(troops.length, 35);
        assert.strictEqual(new Set(units.map(u => u.id)).size, units.length);
        units.forEach(u => assert.match(u.id, u.type === "hero" ? /^hero[A-Z]\w+$/ : /^troop[A-Z]\w+$/, u.id));
    });
    it("each has an English name, a rarity, faction and attack kind the page knows", () => {
        for (const u of units) {
            assert.ok(u.name && u.name !== u.id && !/[а-яё]/i.test(u.name), `${u.id}: English name`);
            assert.ok(["Common", "Special", "Epic", "Legendary", "Mythic"].includes(u.rarity), `${u.id}: rarity ${u.rarity}`);
            assert.ok(["Human", "Undead", "Mage"].includes(u.faction), `${u.id}: faction ${u.faction}`);
            assert.ok(["Melee", "Ranged", "Siege"].includes(u.kind), `${u.id}: kind ${u.kind}`);
        }
    });
    it("stats: base and max health/damage/defence, seconds per attack; troops also range and speed", () => {
        for (const u of units) {
            assert.ok(pos(u.base.hp) && u.base.def > 0 && pos(u.base.atk) && u.base.atk < 5, `${u.id}: base ${JSON.stringify(u.base)}`);
            assert.ok(u.max.hp >= u.base.hp && u.max.dmg >= u.base.dmg && u.max.def >= u.base.def, `${u.id}: max ≥ base`);
            if (u.type === "troop") assert.ok(pos(u.range) && pos(u.speed) && u.speed < 20, `${u.id}: range ${u.range}, speed ${u.speed}`);
            else assert.ok(u.range === undefined && u.speed === undefined, `${u.id}: heroes have no range/speed here`);
        }
        // a few checked by hand against the game's records
        const k = units.find(u => u.id === "troopKnight");
        assert.deepStrictEqual([k.base.hp, k.base.dmg, k.base.def, k.base.atk, k.range, k.speed, k.max.hp], [3300, 242, 50, 1, 1.75, 4.5, 83875]);
        const d = units.find(u => u.id === "heroDarius");
        assert.deepStrictEqual([d.base.hp, d.base.dmg, d.max.hp, d.faction, d.name], [45600, 1758, 80750, "Human", "Paladin Darius"]);
        assert.strictEqual(units.find(u => u.id === "troopArchers").range, 999); // shown as "Whole field"
    });
    it("troops: a description or an ability each; abilities have a name and text", () => {
        for (const u of troops) assert.ok(u.desc || (u.abilities || []).length, `${u.id}: something to say`);
        for (const u of troops) for (const a of u.abilities || []) assert.ok(a.name && a.desc && !a.kind, `${u.id}: ${JSON.stringify(a)}`);
        assert.deepStrictEqual(units.find(u => u.id === "troopKnight").abilities.map(a => a.name), ["Battering Charge", "Evasion"]);
    });
    it("abilities: only known fields, English, the game's number slots as {?}", () => {
        const allowed = new Set(["name", "desc", "kind", "img", "level", "values", "stats"]);
        for (const u of units) for (const a of u.abilities || []) {
            Object.keys(a).forEach(k => assert.ok(allowed.has(k), `${u.id}: unexpected ability field ${k}`));
            for (const t of [a.name, a.desc, a.level].filter(t => t != null)) assert.doesNotMatch(t, /[а-яё]|\{\d|\{[^?]|\s{2}|^\s|\s$|^$/i, `${u.id}: ${t}`);
            if (a.img) {
                assert.match(a.img, /^skills\/\w+\.webp$/);
                const f = path.join(ROOT, "images", "lb", a.img);
                assert.ok(fs.existsSync(f) && fs.readFileSync(f).subarray(8, 12).toString() === "WEBP", `${u.id}: ${a.img}`);
            }
        }
    });
    it("heroes: each has one active ability, then its passives (a second one only after a first)", () => {
        for (const h of heroes) {
            const kinds = (h.abilities || []).map(a => a.kind);
            assert.ok(["active", "active,passive", "active,passive,passive2"].includes(kinds.join(",")), `${h.id}: ${kinds}`);
            for (const a of h.abilities) if (a.kind !== "active") assert.ok(a.desc && (!a.name || a.stats), `${h.id}: a talent has text, and a name only from the game's own window`);
            if (!["heroWaterMage", "heroWindSage"].includes(h.id)) assert.ok(h.abilities[0].desc, `${h.id}: what its active does`);
        }
        const ab = (id) => units.find(u => u.id === id).abilities;
        assert.deepStrictEqual(ab("heroRon").map(a => [a.kind, a.name, a.desc, a.img]), [["active", "Cleave", "A mighty swing cleaves enemies in front of Ron.", "skills/cleave.webp"]]);
        // a hero whose windows aren't sent yet keeps its first lines, with ? for the numbers
        assert.deepStrictEqual(ab("heroThrone").map(a => a.name || a.kind), ["Resurrect", "passive", "passive2"]);
        assert.match(ab("heroThrone")[2].desc, /^The Lich's power sustains allied Undead\. Undead health \+\{\?\}% while the Lich is alive/);
        // Georg's windows (2026-12-11): their names and lines; the pictures stay the game's
        assert.deepStrictEqual(ab("heroGeorg").map(a => [a.kind, a.name, a.desc, a.img]), [
            ["active", "Emberwing Host", "Fiery dragons descend on enemies, striking an area.", "skills/fireDragons.webp"],
            ["passive", "Banner of Men", "Georg's banner empowers human troops.", "skills/humanBanner.webp"],
            ["passive2", "Colossus Bane", "Allied troops hit heroes and bosses harder.", "skills/giantSlayer.webp"]]);
        // the game's own window (from the screenshots) replaces its first line with its ? slots
        assert.strictEqual(ab("heroGuardCaptain")[0].desc, "Leap into battle, then unleash a deadly steel whirlwind for 3 seconds.");
        assert.match(ab("heroGard")[0].desc || "", /\S/, "a hero with no screenshot keeps its first line");
        assert.deepStrictEqual(ab("heroWaterMage"), [{ kind: "active", name: "Geysers", img: "skills/heroWaterMage_Active.webp" }]);
        // every legendary with passive text has two; the 9 skill names the game pairs with "<HERO> FALLEN",
        // where the game's own ability window (the user's screenshots) names it, that name
        const names = Object.fromEntries(heroes.map(h => [h.id, h.abilities[0].name]));
        // (Gard: his first line said "Living Vines"; his window, 2026-12-12, says Verdant Snare — the window's name is shown)
        assert.deepStrictEqual([names.heroCadrus, names.heroGuardCaptain, names.heroTaren, names.heroDreadKnight, names.heroGard, names.heroEndorian, names.heroApatch, names.heroThrone, names.heroVlaston], ["Gilded Mark", "Steel Tempest", "Radiant Covenant", "Dread Reckoning", "Verdant Snare", "Rootspike Uprising", "Judgment Pyre", "Resurrect", "Worldbreaker"]);
    });
    it("troop ability numbers per level: only from the game's screen, the rest stay {?}", () => {
        const withValues = troops.filter(u => (u.abilities || []).some(a => a.values)).map(u => u.id);
        assert.deepStrictEqual(withValues, ["troopCrownblade", "troopGridni", "troopHealers", "troopNecromancer", "troopSkeletonWarriors"]);
        const [hunt, dodge] = units.find(u => u.id === "troopCrownblade").abilities;
        assert.deepStrictEqual([hunt.level, hunt.values.flat()], ["Landing damage: {?}", [150, 187.5, 225, 262.5, 300, 337.5, 375, 412.5, 450, 525]]);
        assert.deepStrictEqual([dodge.level, dodge.values.flat()], ["Chance: {?}%", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]);
        for (const u of troops) for (const a of u.abilities || []) if (a.values) {
            assert.strictEqual(a.values.length, 10, u.id);
            a.values.forEach(v => assert.strictEqual(v.length, a.level.split("{?}").length - 1, `${u.id}: a number for each slot`));
        }
        assert.strictEqual(units.find(u => u.id === "troopHealers").abilities[0].level, "Every 4 attacks: +{?} health to everyone within {?} m");
    });
    it("heroes' ability/talent windows: every level's numbers, copied from the game (Ron, Vargrim, the Tyrant)", () => {
        const ab = (id) => units.find(u => u.id === id).abilities;
        const st = (a) => Object.fromEntries(a.stats.map(x => [x.label, x.values]));
        const cleave = st(ab("heroRon")[0]);
        assert.deepStrictEqual(cleave["Damage per hit"], [1881, 1995, 2109, 2223, 2375, 2489, 2603, 2755, 2869, 3021]);
        // the game's Cleave hits for 3× Ron's damage at every level, before rounding (the level rule)
        const r = units.find(u => u.id === "heroRon"), K = [0, 3, 6, 9, 13, 16, 19, 23, 26, 30];
        assert.deepStrictEqual(cleave["Damage per hit"], K.map(k => Math.round(3 * (r.base.dmg + (r.max.dmg - r.base.dmg) * k / 30))));
        assert.deepStrictEqual(cleave["Cooldown, sec"], [16, 16, 16, 16, 15, 15, 15, 14, 14, 14]);
        assert.deepStrictEqual(cleave["Sector angle, °"], [60, 62, 64, 66, 68, 70, 72, 74, 76, 78]);
        assert.deepStrictEqual(ab("heroVargrim").map(a => a.name || a.kind), ["Leader's Roar", "Rending Wounds"]);
        assert.deepStrictEqual(st(ab("heroVargrim")[0])["Troop damage, +%"], [15, 16.67, 18.33, 20, 21.67, 23.33, 25, 26.67, 28.33, 30]);
        assert.deepStrictEqual(ab("heroDeadFleetAdmiral").map(a => a.name), ["Dead Tide", "Boarder's Luck", "Dreadwake"]);
        assert.deepStrictEqual(st(ab("heroDeadFleetAdmiral")[0])["Ram damage"], [797.5, 880, 962.5, 1045, 1127.5, 1210, 1292.5, 1375, 1457.5, 1540]);
        assert.deepStrictEqual(st(ab("heroDeadFleetAdmiral")[1])["Double damage chance, %"], [2, 4, 6, 8, 10, 12, 15, 18, 21, 25]);
        assert.deepStrictEqual(st(ab("heroDeadFleetAdmiral")[2])["Damage reduction, %"], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        for (const u of units) for (const a of u.abilities || []) if (a.stats) {
            assert.ok(u.type === "hero" && !/\{\?\}/.test(a.desc), `${u.id}: the window's own line, no ? in it`);
            a.stats.forEach(x => assert.ok(x.label && x.values.length === 10 && x.values.every(v => typeof v === "number"), `${u.id}: ${x.label}`));
        }
    });
    it("every ability picture is used, none stray (images/lb/skills/)", () => {
        const used = new Set(units.flatMap(u => (u.abilities || []).filter(a => a.img).map(a => a.img)));
        assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, "images", "lb", "skills")).map(n => "skills/" + n).sort(), [...used].sort());
    });
    it("troop abilities show the game card's own picture (Nightmare = fear, Evasion = the dodge picture)", () => {
        const pics = id => Object.fromEntries(units.find(u => u.id === id).abilities.map(a => [a.name, a.img]));
        assert.deepStrictEqual(pics("troopHorrorSpawn"), { "Nightmare": "skills/fear.webp", "Evasion": "skills/Icon_Dodge.webp" });
        const evasion = units.filter(u => (u.abilities || []).some(a => a.name === "Evasion")).map(u => u.id).sort();
        assert.deepStrictEqual(evasion, ["troopAssassins", "troopBerserkers", "troopCrownblade", "troopFuries", "troopGhoul", "troopHorrorSpawn", "troopKnight", "troopWindElementals"]);
        // the Crownblade's Evasion has its own picture in the game; every other troop's is the dodge one
        for (const id of evasion) assert.strictEqual(pics(id).Evasion, id === "troopCrownblade" ? "skills/crownbladeEvasion.webp" : "skills/Icon_Dodge.webp", id);
    });
    it("heroes: 24 have their story, each a different one", () => {
        const lore = heroes.filter(h => h.lore).map(h => h.lore);
        assert.strictEqual(lore.length, 24);
        assert.strictEqual(new Set(lore).size, 24);
        assert.match(units.find(u => u.id === "heroDarius").lore, /Darius/);
    });
    it("only what the page needs — nothing the page doesn't use", () => {
        assert.doesNotMatch(RAW, /httpKey|serverKey|api\.lostbanners|gameUrl|[0-9a-f]{40,}/i);
        assert.deepStrictEqual(Object.keys(DATA).sort(), ["bossLevels", "bosses", "game", "units"]);
        const allowed = new Set(["id", "type", "name", "rarity", "kind", "faction", "role", "roles", "base", "max", "range", "aoe", "speed", "units", "dodge", "desc", "lore", "abilities", "img", "levels"]);
        for (const u of units) Object.keys(u).forEach(k => assert.ok(allowed.has(k), `${u.id}: unexpected field ${k}`));
    });
    it("every unit has its in-game picture (images/lb/<id>.webp), and no stray ones", () => {
        for (const u of units) {
            assert.strictEqual(u.img, u.id + ".webp", u.id);
            const f = path.join(ROOT, "images", "lb", u.img);
            assert.ok(fs.existsSync(f) && fs.statSync(f).size > 1000, `${u.id}: ${u.img}`);
            assert.strictEqual(fs.readFileSync(f).subarray(8, 12).toString(), "WEBP", `${u.img} is a WebP`);
        }
        const files = fs.readdirSync(path.join(ROOT, "images", "lb"), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name);
        assert.deepStrictEqual(files.sort(), units.map(u => u.img).sort());
    });
    it("the page's starting pairs exist", () => {
        const m = PAGE.match(/ COMPARE_START = \["(\w+)", "(\w+)"\]/), b = PAGE.match(/BOSS_COMPARE_START = \["(\w+)", "(\w+)"\]/);
        assert.ok(m && b, "COMPARE_START and BOSS_COMPARE_START in lostbanners.html");
        m.slice(1).forEach(id => assert.ok(units.some(u => u.id === id), id));
        b.slice(1).forEach(id => assert.ok(DATA.bosses.some(x => x.id === id), id));
    });
    it("levels 2–9: the page's rule gives the game's own numbers (its STATS screen: 3 heroes and the Catapult)", () => {
        const k = PAGE.match(/const K = \[([\d, ]+)\];/), max = PAGE.match(/const MAX_LEVEL = (\d+);/);
        assert.ok(k && max, "K and MAX_LEVEL in lostbanners.html");
        const K = k[1].split(",").map(Number);
        assert.strictEqual(K.length, +max[1]);
        const at = (u, L, s) => Math.round(u.base[s] + (u.max[s] - u.base[s]) * K[L - 1] / 30);
        const SHOT = { // from the game's STATS screen, levels 1–10
            troopCatapult: { hp: [1100, 1980, 2860, 3740, 4913, 5793, 6673, 7847, 8727, 9900], dmg: [173, 315, 458, 600, 790, 932, 1075, 1265, 1407, 1597], def: [16, 21, 26, 31, 38, 43, 48, 54, 59, 66] },
            heroRon: { hp: [38000, 40138, 42275, 44413, 47263, 49400, 51538, 54388, 56525, 59375], def: [190, 266, 342, 418, 519, 595, 671, 773, 849, 950], dmg: [627, 665, 703, 741, 792, 830, 868, 918, 956, 1007] },
            heroVargrim: { hp: [48000, 51700, 55400, 59100, 64033, 67733, 71433, 76367, 80067, 85000], def: [200, 275, 350, 425, 525, 600, 675, 775, 850, 950], dmg: [1300, 1345, 1390, 1435, 1495, 1540, 1585, 1645, 1690, 1750] },
            heroDeadFleetAdmiral: { hp: [51300, 57760, 64220, 70680, 79293, 85753, 92213, 100827, 107287, 115900], def: [190, 266, 342, 418, 519, 595, 671, 773, 849, 950], dmg: [950, 993, 1036, 1078, 1135, 1178, 1221, 1278, 1321, 1378] },
        };
        for (const [id, t] of Object.entries(SHOT)) {
            const u = units.find(x => x.id === id);
            for (const s of ["hp", "def", "dmg"]) assert.deepStrictEqual(t[s].map((_, i) => at(u, i + 1, s)), t[s], `${id} ${s}`);
        }
        // units that don't follow it carry the game's own 10 levels, which start and end on its Level 1 and 10 numbers
        // (Elvar grows in a straight line; the Furies' Level 4 health is 7958.5 by the rule, the game shows 7958)
        const own = units.filter(u => u.levels);
        assert.deepStrictEqual(own.map(u => u.id), ["heroWindSage", "troopCrownblade", "troopFuries"]);
        for (const u of own) {
            for (const s of ["hp", "dmg", "def"]) {
                assert.strictEqual(u.levels[s].length, 10, `${u.id} ${s}`);
                assert.ok(Math.abs(u.levels[s][0] - u.base[s]) <= 0.5 && Math.abs(u.levels[s][9] - u.max[s]) <= 0.5, `${u.id} ${s}: Level 1/10 match`);
            }
            assert.ok(["hp", "dmg", "def"].some(s => u.levels[s].some((v, i) => v !== at(u, i + 1, s))), `${u.id}: really doesn't follow the rule`);
        }
        // the rule is the game's own (the user checked more troops in the game): no ≈ on the page
        assert.doesNotMatch(PAGE, /≈|TROOPS_CHECKED|not checked in the game yet/);
    });
    it("troops: role, AoE radius, range like the T&H page (-1 = one target, 999 = the whole field)", () => {
        for (const u of troops) {
            assert.ok(["Tank", "Skirmisher", "Support", "Ranged"].includes(u.role), `${u.id}: role ${u.role}`);
            assert.ok(u.aoe === -1 || pos(u.aoe), `${u.id}: aoe ${u.aoe}`);
        }
        const t = (id) => units.find(u => u.id === id);
        // the game's STATS screen: Catapult Support · AoE 4 m · range 999 m; Crownblade Skirmisher · AoE — · 1.2 m
        assert.deepStrictEqual([t("troopCatapult").role, t("troopCatapult").aoe, t("troopCatapult").range], ["Support", 4, 999]);
        assert.deepStrictEqual([t("troopCrownblade").role, t("troopCrownblade").aoe, t("troopCrownblade").range], ["Skirmisher", -1, 1.2]);
        assert.strictEqual(t("troopAcolytes").role, "Support");
        assert.ok(heroes.every(h => h.role === undefined && h.aoe === undefined), "heroes have no role/AoE here");
        for (const r of ["Tank", "Skirmisher", "Support", "Ranged"]) {
            const f = path.join(ROOT, "images", "lb", "roles", r + ".webp");
            assert.ok(fs.existsSync(f) && fs.readFileSync(f).subarray(8, 12).toString() === "WEBP", f);
        }
        assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, "images", "lb", "roles")).sort(), ["Ranged.webp", "Skirmisher.webp", "Support.webp", "Tank.webp"]);
    });
    it("troops: units and dodge only from the game's STATS screen; troops that dodge without numbers yet are null", () => {
        const t = (id) => units.find(u => u.id === id);
        // every troop in the screenshots has its units; the rest (not unlocked by the user yet) show ?
        assert.deepStrictEqual(troops.filter(u => !u.units).map(u => u.id), ["troopHunger", "troopWyvern"]);
        assert.deepStrictEqual(t("troopCatapult").units, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
        assert.deepStrictEqual(t("troopCrownblade").units, [1, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
        assert.deepStrictEqual(t("troopArchers").units, [3, 4, 5, 7, 9, 9, 9, 9, 9, 9]);
        assert.deepStrictEqual(t("troopCrownblade").dodge, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        assert.ok(!("dodge" in t("troopCatapult")), "the Catapult doesn't dodge (—)");
        assert.deepStrictEqual(troops.filter(u => "dodge" in u).map(u => u.id),
            ["troopAssassins", "troopBerserkers", "troopCrownblade", "troopFuries", "troopGhoul", "troopHorrorSpawn", "troopKnight", "troopWindElementals"]);
        assert.deepStrictEqual(troops.filter(u => u.dodge === null).map(u => u.id), [], "every troop that dodges has its numbers");
        for (const u of troops) if ("dodge" in u) assert.ok((u.abilities || []).some(a => /Evasion/.test(a.name)), `${u.id}: dodges because of its Evasion`);
        for (const u of troops) for (const k of ["units", "dodge"]) if (u[k]) assert.ok(u[k].length === 10 && u[k].every(pos), `${u.id} ${k}`);
    });
    it("troops: a second role badge where the game shows two (the Berserkers: Tank and Skirmisher)", () => {
        assert.deepStrictEqual(units.filter(u => u.roles).map(u => [u.id, u.roles]), [["troopBerserkers", ["Tank", "Skirmisher"]]]);
        for (const u of units) if (u.roles) assert.strictEqual(u.roles[0], u.role, `${u.id}: the first badge is its role`);
        assert.match(PAGE, /\(u\.roles \|\| \(u\.role \? \[u\.role\] : \[\]\)\)\.map\(/, "the page shows every role badge");
    });
});

/* The user's screenshots of the game's own screens (tests/fixtures/lostbanners-screens.json, read off
   407 STATS cards and hero windows): every number the page shows must be the game's. */
describe("🚩 Lost Banners = the game's own screens", () => {
    const SCREENS = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "lostbanners-screens.json"), "utf8"));
    const K = PAGE.match(/const K = \[([\d, ]+)\];/)[1].split(",").map(Number);
    // the page's own rule (at() in lostbanners.html): a unit's own levels if it has them, else K
    const lv = (u, s, L) => (u.levels ? u.levels[s][L - 1] : Math.round(u.base[s] + (u.max[s] - u.base[s]) * K[L - 1] / 30));
    const byId = (id) => units.find(u => u.id === id);
    it("covers what the user has unlocked: 33 troops and 25 heroes, all on the page", () => {
        assert.strictEqual(Object.keys(SCREENS.troops).length, 33);
        assert.strictEqual(Object.keys(SCREENS.heroes).length, 25);
        for (const id of [...Object.keys(SCREENS.troops), ...Object.keys(SCREENS.heroes)]) assert.ok(byId(id), id);
    });
    it("health, damage and defence at every level, for every troop and hero in the screenshots", () => {
        for (const [id, s] of [...Object.entries(SCREENS.troops), ...Object.entries(SCREENS.heroes)]) {
            const u = byId(id);
            for (const k of ["hp", "dmg", "def"]) assert.deepStrictEqual(s[k].map((_, i) => lv(u, k, i + 1)), s[k], `${s.name} ${k}`);
        }
    });
    it("troops: units, dodge, speed, attack speed, range (the card rounds to 0.1 m), AoE, faction and roles", () => {
        for (const [id, s] of Object.entries(SCREENS.troops)) {
            const u = byId(id);
            assert.deepStrictEqual(u.units, s.units, `${s.name} units`);
            if (s.dodge.every(d => d === null)) assert.ok(!("dodge" in u), `${s.name}: doesn't dodge`);
            else assert.deepStrictEqual(u.dodge, s.dodge, `${s.name} dodge`);
            assert.deepStrictEqual([u.speed, u.base.atk, Math.round(u.range * 10) / 10, u.aoe === -1 ? null : u.aoe], [s.speed, s.atk, s.range, s.aoe], s.name);
            if (s.faction) assert.strictEqual(u.faction, s.faction, s.name);
            if (s.roles) assert.deepStrictEqual(u.roles || [u.role], s.roles, s.name);
        }
    });
    it("troop ability lines with the game's numbers (Gridni, Skeleton Warriors, Healers, Necromancer)", () => {
        const line = (id, i, L) => { const a = byId(id).abilities[i]; let k = 0; return a.level.replace(/\{\?\}/g, () => String(a.values[L - 1][k++])); };
        for (let L = 1; L <= 10; L++) {
            assert.strictEqual(line("troopGridni", 0, L), `Damage from arrows and missiles: −${6 * L}%`);
            assert.strictEqual(line("troopSkeletonWarriors", 0, L), `Damage from arrows and missiles: −${2 * L}%`);
            assert.strictEqual(line("troopHealers", 0, L), `Every 4 attacks: +${50 * L} health to everyone within 6 m`);
            assert.strictEqual(line("troopNecromancer", 0, L), `Skeletons per summon: ${SCREENS.troops.troopNecromancer.abilityLines["Skeletons per summon"][L - 1]}`);
        }
        assert.strictEqual(byId("troopMageBallista").abilities[1].level, "Defense ignored: 100%");
    });
    it("hero ability and talent windows: name, line and every row, on the right ability", () => {
        let n = 0;
        for (const [id, s] of Object.entries(SCREENS.heroes)) for (const w of s.windows || []) {
            const a = byId(id).abilities.find(x => x.name === w.name);
            assert.ok(a, `${s.name}: ${w.name}`);
            assert.strictEqual(a.desc, w.short, `${s.name}: ${w.name}`);
            const rows = Object.fromEntries(a.stats.map(x => [x.label, x.values]));
            for (const [label, vals] of Object.entries(w.stats)) {
                if (vals === null) { assert.ok(!(label in rows), `${w.name} ${label}: cut off in the screenshot, so not shown`); continue; }
                assert.deepStrictEqual(rows[label], vals, `${s.name}: ${w.name} ${label}`); n++;
            }
            assert.strictEqual(a.stats.length, Object.values(w.stats).filter(v => v !== null).length, `${w.name}: no other rows`);
            if (w.name === "Carrion Herald" || /Strike|Pyre|Barrage|Muster|Tempest|Arrowstorm|Spit|Benediction|Covenant|Snare|Ashen/.test(w.name)) assert.strictEqual(a.kind, "active", w.name);
        }
        assert.ok(n > 60, `${n} rows checked`);
        // each talent sits on the ability the game's own text describes (some heroes list them the other way round)
        const kind = (id, name) => byId(id).abilities.find(a => a.name === name).kind;
        assert.strictEqual(kind("heroDwarfArtillery", "Siege Masters"), "passive");
        assert.strictEqual(kind("heroDuneLord", "Scouring Mirage"), "passive");
        assert.strictEqual(kind("heroEndorian", "Thornmirror"), "passive");
        assert.strictEqual(kind("heroApatch", "Unyielding Order"), "passive");
        assert.strictEqual(kind("heroPlagueLord", "Pestilent Tempo"), "passive");
        assert.strictEqual(kind("heroVeira", "Trickster's Grace"), "passive");
        assert.deepStrictEqual(byId("heroOrion").abilities.map(a => a.name), ["Carrion Herald", "Black Plague", "Venomous Pursuit"]);
        // Elvar: the game's TALENTS box shows Wind Tamer (a hooded figure dodging an arrow) before Against the Wind (a boot in the wind)
        assert.deepStrictEqual(byId("heroWindSage").abilities.map(a => [a.name, a.img]), [["Tornado", "skills/heroWindSage_Active.webp"],
            ["Wind Tamer", "skills/heroWindSage_Passive.webp"], ["Against the Wind", "skills/heroWindSage_Passive2.webp"]]);
    });
});

describe("🚩 Lost Banners ability rows: the game's stat pictures", () => {
    const RULES = eval(PAGE.match(/const STAT_ICON_RULES = (\[[\s\S]*?\n {12}\]);/)[1]);
    const pick = (t) => { const h = RULES.find(([re]) => re.test(String(t).toLowerCase())); return h ? h[1] : "📈"; };
    const PICS = ["atkspeed", "attack", "defence", "dodge", "health", "movespeed", "radius", "range", "units"];
    it("the 9 pictures from the game's STATS card are there (images/lb/stats/), none stray", () => {
        assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, "images", "lb", "stats")).sort(), PICS.map(p => p + ".webp"));
        for (const p of PICS) {
            const f = path.join(ROOT, "images", "lb", "stats", p + ".webp");
            assert.strictEqual(fs.readFileSync(f).subarray(8, 12).toString(), "WEBP", f);
        }
    });
    it("every ability / talent row gets a picture that fits (none left on the plain 📈)", () => {
        const rows = [];
        for (const u of units) for (const a of u.abilities || []) {
            for (const s of a.stats || []) rows.push(s.label);
            if (a.level) rows.push((a.name || "") + " " + a.level);
        }
        for (const r of rows) {
            const k = pick(r);
            assert.notStrictEqual(k, "📈", r);
            if (/^[a-z]+$/.test(k)) assert.ok(PICS.includes(k), `${r}: ${k}`);
        }
        const want = { "Cooldown, sec": "⏱️", "Cooldown reduction, sec": "⏱️", "AOE radius, m": "radius", "AOE evasion chance, %": "dodge",
            "Landing damage": "attack", "Damage reduction, %": "defence", "Reflected damage, %": "defence", "Healing per second, % HP": "health",
            "Slow, %": "movespeed", "Attack frequency, +%": "atkspeed", "Target limit": "units", "Duration, sec": "⏳", "Sector angle, °": "📐",
            "Ranged Protection Damage from arrows and missiles: −{?}%": "defence", "Evasion Chance: {?}%": "dodge",
            "Healing Flask Every 4 attacks: +{?} health to everyone within {?} m": "health", "Raise Skeletons Skeletons per summon: {?}": "units", "Dragons": "units", "Damage per dragon": "attack" };
        for (const [t, k] of Object.entries(want)) assert.strictEqual(pick(t), k, t);
        assert.match(PAGE, /ico: statIco\(st\.label\), label: st\.label/, "the window rows use it");
        assert.match(PAGE, /ico = statIco\(\(a\.name \|\| ""\) \+ " " \+ a\.level\)/, "a troop ability's line uses it");
    });
});

describe("🚩 Lost Banners stat rows + 🕸️ hexagon (like the Troops & Heroes page)", () => {
    const ROWS = eval(PAGE.match(/const ROWS = (\[[\s\S]*?\n {12}\]);/)[1]);
    it("each stat row has the game's own picture (DPS: the game has none, so its emoji)", () => {
        const pics = Object.fromEntries(ROWS.map(r => [r.k, r.pic || r.icon]));
        assert.deepStrictEqual(pics, { hp: "health", dmg: "attack", def: "defence", atk: "atkspeed", dps: "💥", range: "range", aoe: "radius", speed: "movespeed", units: "units", dodge: "dodge" });
        for (const r of ROWS.filter(r => r.pic)) assert.ok(fs.existsSync(path.join(ROOT, "images", "lb", "stats", r.pic + ".webp")), r.pic);
        assert.match(PAGE, /const rowIco = \(r\) => \(r\.pic \? `<span class="stat-icon lb-ico" aria-hidden="true"><img src="images\/lb\/stats\/\$\{r\.pic\}\.webp" alt=""><\/span>` : ico\(r\.icon\)\);/);
        assert.strictEqual((PAGE.match(/\$\{rowIco\(r\)\}/g) || []).length, 2, "the card's rows and Compare's rows");
        assert.doesNotMatch(PAGE, /\$\{ico\(r\.icon\)\}/, "no row left on its emoji");
    });

    // the page's chart code, run here with our own level numbers (not the page's)
    const K = PAGE.match(/const K = \[([\d, ]+)\];/)[1].split(",").map(Number);
    const QV = "?";
    const at = (u, L) => {
        const lv = (s) => (u.levels ? u.levels[s][L - 1] : Math.round(u.base[s] + (u.max[s] - u.base[s]) * K[L - 1] / 30));
        const s = { hp: lv("hp"), dmg: lv("dmg"), def: lv("def"), atk: u.base.atk };
        s.dps = s.atk > 0 ? s.dmg / s.atk : 0;
        if (u.type === "troop") { s.range = u.range; s.aoe = u.aoe; s.speed = u.speed; s.units = u.units ? u.units[L - 1] : QV; }
        return s;
    };
    const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const fmt = (v) => (v == null ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 2 : v < 100 ? 1 : 0 }));
    const block = PAGE.match(/( {12}const RADAR_TROOP = [\s\S]*?)\n {12}\/\/ tap \/ hover/)[1];
    const R = new Function("at", "units", "QV", "esc", "fmt", block + "\nreturn { RADAR_TROOP, RADAR_HERO, RADAR_COLORS, renderStatRadar };")(at, units, QV, esc, fmt);
    const unesc = (x) => x.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    // each corner's tap line, kept as [bold, plain] text pairs (shown as text, never as HTML): read back as "<b>bold</b>plain<br>…"
    const tips = (html) => [...html.matchAll(/<g class="rax" data-tip="([^"]*)"/g)].map(m => JSON.parse(unesc(m[1])).map(([b, t]) => `<b>${b}</b>${t}`).join("<br>"));
    // rounded like the stat rows: 2 decimals under 10, 1 under 100, whole numbers above
    const n = (v) => v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 2 : v < 100 ? 1 : 0 });
    const byId = Object.fromEntries(units.map(u => [u.id, u]));
    // one stat, worked out here: the whole squad's for Health and Damage (DPS too), one unit when the squad size is "?"
    const val = (u, L, k) => { const s = at(u, L), c = typeof s.units === "number" && s.units > 1 ? s.units : 1; return ["hp", "dmg", "dps"].includes(k) ? s[k] * c : s[k]; };

    it("troops: 6 corners (Health, Damage, Defense, Move Speed, Range, Attack Speed — lower is better); heroes 5, with DPS", () => {
        assert.deepStrictEqual(R.RADAR_TROOP.map(a => a.k), ["hp", "dmg", "def", "speed", "range", "atk"]);
        assert.deepStrictEqual(R.RADAR_HERO.map(a => a.k), ["hp", "dmg", "def", "dps", "atk"]);
        assert.deepStrictEqual([...R.RADAR_TROOP, ...R.RADAR_HERO].filter(a => a.lower).map(a => a.k), ["atk", "atk"]);
        assert.deepStrictEqual(R.RADAR_TROOP.filter(a => a.squad).map(a => a.k), ["hp", "dmg"]);
        assert.deepStrictEqual(R.RADAR_COLORS, [{ c: "#338ced", dash: "" }, { c: "#e76624", dash: "6 4" }], "Troops & Heroes' colours");
    });
    it("every unit, at level 1 and 10: each corner's number and rank against the others, worked out here", () => {
        for (const L of [1, 10]) for (const u of units) {
            const pool = units.filter(o => o.type === u.type), axes = u.type === "troop" ? R.RADAR_TROOP : R.RADAR_HERO;
            const h = R.renderStatRadar([{ u, L }]), t = tips(h);
            assert.strictEqual(t.length, axes.length, u.id);
            // each dot sits at its rank: the middle (0.1) for the lowest, the outer edge for the best, ties share their places
            const dots = h.match(/<polygon class="rshape" points="([^"]*)"/)[1].split(" ").map(p => p.split(",").map(Number));
            axes.forEach((a, i) => {
                const v = val(u, L, a.k), others = pool.filter(o => o.id !== u.id).map(o => val(o, L, a.k));
                const beats = others.filter(p => (a.lower ? p > v : p < v)).length, ties = others.filter(p => p === v).length;
                const word = u.type === "troop" ? "troops" : "heroes";
                assert.ok(t[i].startsWith(`<b>${a.label}</b>`), `${u.id} ${a.k}`);
                const f = 0.1 + 0.9 * (beats + ties / 2) / others.length, [x, y] = dots[i];
                assert.ok(Math.abs(Math.hypot(x - 190, y - 140) / 92 - f) < 0.002, `${u.id} L${L} ${a.k}: dot at ${Math.hypot(x - 190, y - 140) / 92}, rank ${f}`);
                assert.ok(t[i].includes(` ${n(v)}`) && t[i].includes(`: better than ${beats} of the other ${others.length} ${word}` + (ties ? `, level with ${ties}` : "")), `${u.id} L${L} ${a.k}: ${t[i]}`);
            });
        }
    });
    it("Archers at level 3: Health and Damage are the squad's (5 × one archer), shown on the corners", () => {
        const h = R.renderStatRadar([{ u: byId.troopArchers, L: 3 }]), s = at(byId.troopArchers, 3);
        assert.strictEqual(s.units, 5);
        assert.ok(tips(h)[0].includes(`${n(5 * s.hp)} (5 × ${n(s.hp)})`), tips(h)[0]);
        assert.match(h, new RegExp(`Health and Damage are all 5 units together \\(5 × ${n(s.hp)} health, 5 × ${n(s.dmg)} damage\\)`));
        assert.match(h, /among all 35 troops at level 3/);
        assert.deepStrictEqual([...h.matchAll(/<text class="rval"[^>]*>([^<]*)</g)].map(m => m[1]), [n(5 * s.hp), n(5 * s.dmg), n(s.def), n(s.speed), n(s.range), n(s.atk)]);
    });
    it("a troop whose squad size isn't known yet (Hunger) counts one unit, and says so", () => {
        const h = R.renderStatRadar([{ u: byId.troopHunger, L: 1 }]);
        assert.ok(tips(h)[0].includes(` ${n(at(byId.troopHunger, 1).hp)}: better than`), tips(h)[0]);
        assert.match(h, /Hunger's squad size isn't known, so one unit is counted\./);
    });
    it("Compare: both sides in their colours with a legend; a troop with a hero is ranked among all 62 on 5 corners", () => {
        const two = R.renderStatRadar([{ u: byId.troopArchers, L: 3 }, { u: byId.troopKnight, L: 3 }]);
        assert.match(two, /th-radar-legend/); assert.doesNotMatch(two, /class="rval"/, "no numbers on the corners with two");
        assert.match(two, /stroke="#338ced"\/>/); assert.match(two, /stroke="#e76624" stroke-dasharray="6 4"/);
        assert.match(two, /Each side against all 35 troops at its own level/);
        const mixed = R.renderStatRadar([{ u: byId.troopKnight, L: 1 }, { u: byId.heroRon, L: 1 }]);
        assert.strictEqual(tips(mixed).length, 5); assert.match(mixed, /all 62 troops and heroes/);
        assert.ok(tips(mixed)[3].startsWith("<b>DPS</b>"));
        // one side alone keeps that side's colour (right = orange, dashed), like Troops & Heroes
        assert.match(R.renderStatRadar([{ u: byId.troopKnight, L: 1, slot: 1 }]), /stroke="#e76624" stroke-dasharray="6 4"/);
        assert.match(R.renderStatRadar([{ u: byId.troopKnight, L: 1, slot: 0 }]), /stroke="#338ced"\/>/);
        assert.match(R.renderStatRadar([{ u: byId.heroRon, L: 1 }]), /all 27 heroes at level 1/);
    });
    it("the corners' numbers are rounded like the rows (Melianna's DPS at Lvl 10: 542 on both, not 541.5)", () => {
        const h = R.renderStatRadar([{ u: byId.heroMelianna, L: 10 }]);
        assert.deepStrictEqual([...h.matchAll(/<text class="rval"[^>]*>([^<]*)</g)].map(m => m[1]), ["66,690", "1,083", "950", "542", "2"]);
    });
    it("a corner's line goes in as text, not HTML (a name with <tags> stays words)", () => {
        const odd = { ...byId.troopKnight, id: "x", name: '<img src=x onerror=alert(1)>"Knight"' };
        const h = R.renderStatRadar([{ u: odd, L: 1 }]);
        const tip = JSON.parse(unesc(h.match(/<g class="rax" data-tip="([^"]*)"/)[1]));
        assert.deepStrictEqual(tip[1][0], odd.name, "the name, kept as plain text");
        assert.doesNotMatch(h.match(/data-tip="([^"]*)"/)[1], /[<>"]/, "escaped inside the attribute");
        assert.match(PAGE, /b\.textContent = String\(bold\);/);
        assert.doesNotMatch(PAGE, /\.th-radar-cap"\)\.innerHTML =/, "the line is never set as HTML");
    });
    it("the page shows it on the card, in Compare (both sides) and with one side picked", () => {
        assert.match(PAGE, /\$\{pills\(u\)\}\$\{renderStatRadar\(\[\{ u, L, slot \}\]\)\}<table>/);
        assert.match(PAGE, /renderStatRadar\(\[\{ u: A, L: state\.la \}, \{ u: B, L: state\.lb \}\]\)/);
        assert.match(PAGE, /unitCard\(A \|\| B, state\[SIDES\[one\]\.lv\], one === "a" \? 0 : 1\)/);
    });
});

describe("🐉 Lost Banners bosses", () => {
    const bosses = DATA.bosses || [];
    it("the 3 bosses, in English, with the game's level rule (1–250, ×1.01 a level)", () => {
        assert.deepStrictEqual(bosses.map(b => b.id), ["cyclops", "viserion", "arachnid"]);
        assert.deepStrictEqual(bosses.map(b => b.name), ["Cyclops", "Viserion", "Arachnid"]);
        assert.deepStrictEqual(DATA.bossLevels, { max: 250, growth: 1.01 });
        for (const b of bosses) for (const a of b.abilities) {
            assert.ok(a.id && a.name && !/[а-яё]/i.test(a.name + (a.desc || "")), `${b.id}: ${JSON.stringify(a)}`);
            assert.ok(a.basic || a.desc, `${b.id} ${a.id}: says what it does`);
            if (a.dmg !== undefined) assert.ok(pos(a.dmg), `${b.id} ${a.id}: damage`);
            const keys = Object.keys(a).filter(k => !["id", "name", "desc", "dmg", "every", "passive", "basic", "img"].includes(k));
            assert.deepStrictEqual(keys, [], `${b.id} ${a.id}: only what the page shows`);
        }
    });
    it("damage: Cyclops and Viserion have it, the Arachnid doesn't (not known)", () => {
        const dm = (id) => Object.fromEntries(bosses.find(b => b.id === id).abilities.filter(a => a.dmg).map(a => [a.id, a.dmg]));
        assert.deepStrictEqual(dm("cyclops"), { slash: 6000, boulder: 8000, slam: 5000, basic: 3000 });
        assert.deepStrictEqual(dm("viserion"), { breath: 5000, paws: 6000, tail: 8000, air: 5000 });
        assert.deepStrictEqual(dm("arachnid"), {});
        assert.deepStrictEqual(bosses.find(b => b.id === "cyclops").abilities.filter(a => a.every).map(a => [a.id, a.every]), [["slash", 7], ["boulder", 39], ["slam", 17], ["basic", 1.33]]);
        assert.strictEqual(bosses.find(b => b.id === "cyclops").abilities.find(a => a.id === "armor").passive, true);
    });
    it("every boss and attack picture is there (images/lb/bosses/), and no stray ones", () => {
        const want = [];
        for (const b of bosses) {
            assert.strictEqual(b.img, `bosses/${b.id}.webp`, b.id); want.push(b.img);
            for (const a of b.abilities) if (a.img) { assert.strictEqual(a.img, `bosses/${b.id}-${a.id}.webp`); want.push(a.img); }
            assert.ok(b.abilities.filter(a => !a.basic).every(a => a.img), `${b.id}: each ability has its picture`);
        }
        for (const p of want) {
            const f = path.join(ROOT, "images", "lb", p);
            assert.ok(fs.existsSync(f) && fs.statSync(f).size > 1000, p);
            assert.strictEqual(fs.readFileSync(f).subarray(8, 12).toString(), "WEBP", `${p} is a WebP`);
        }
        assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, "images", "lb", "bosses")).map(n => "bosses/" + n).sort(), want.sort());
    });
});
