/* 🏰 The Keep (dungeon-core.js): an open world — 🏘️ Hearthmoor (the city),
   four roads out of it, Story 1 (The Missing Warden) across them; your gear's
   stats, what drops, the bag, the furnace's fusions, selling. Run: npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const D = require("../dungeon-core.js");
const C = require("../character-core.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// a road's map, walked from its gate: which 8px cells you can reach
function walkFrom(m) {
    const step = 8, W = Math.ceil(D.WILDS.pw / step), H = Math.ceil(D.WILDS.ph / step);
    const free = (gx, gy) => gx >= 0 && gy >= 0 && gx < W && gy < H && !D.blockedAt(m, gx * step + 4, gy * step + 4, 6);
    const seen = new Uint8Array(W * H), q = [[Math.floor(m.gate.x / step), Math.floor((m.gate.y - 30) / step)]];
    seen[q[0][1] * W + q[0][0]] = 1;
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (free(nx, ny) && !seen[ny * W + nx]) { seen[ny * W + nx] = 1; q.push([nx, ny]); } } }
    return (p) => { const gx = Math.floor(p.x / step), gy = Math.floor(p.y / step); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen[(gy + dy) * W + gx + dx]) return true; return false; };
}

describe("🗺️ the four roads out of Hearthmoor", () => {
    test("south, west, east, north — each its land, its foes, three zones and its boss (tougher each time)", () => {
        assert.deepEqual(D.ROADS, ["south", "west", "east", "north"]);
        assert.deepEqual(Object.keys(D.REGIONS), D.ROADS);
        assert.deepEqual(D.ROADS.map(r => D.REGIONS[r].boss), D.BOSS_ORDER, "a boss a road, in the story's order");
        D.ROADS.forEach((r, i) => {
            const R = D.REGIONS[r];
            assert.ok(R.name && R.icon && R.dir && R.foes, r);
            assert.equal(R.zones.length, 3, `${r}: three zones`);
            R.zones.forEach(z => { assert.ok(z.name && z.colors.length === 2, r); z.pool.forEach(t => assert.ok(D.ENEMIES[t], `${r}: ${t}`)); assert.equal(D.ITEMS[z.node].kind, "mat", `${r}: ${z.node} grows`); });
            if (i) assert.ok(R.mult > D.REGIONS[D.ROADS[i - 1]].mult, `${r} is tougher than the road before`);
        });
        assert.equal(D.REGIONS.south.mult, 1, "the first road: as the monsters are");
    });
    test("the bosses: Captain Rattlebones, Ashira, Kalidor, Shai-Khold — each with its attacks and its look", () => {
        assert.deepEqual(Object.keys(D.BOSSES).sort(), [...D.BOSS_ORDER].sort());
        assert.ok(["boneVolley", "summonBones", "charge"].every(a => D.BOSSES.rattlebones.attacks.includes(a)));
        assert.ok(["summonSpiders", "poisonPuddles", "reflectAura"].every(a => D.BOSSES.ashira.attacks.includes(a)));
        assert.ok(["iceNeedles", "summonGuardians"].every(a => D.BOSSES.shaiKhold.attacks.includes(a)));
        assert.ok(["sandTraps", "hammerThrow", "spearLines"].every(a => D.BOSSES.kalidor.attacks.includes(a)));
        Object.values(D.BOSSES).forEach(b => { assert.ok(D.THEMES[b.theme], b.name); assert.ok(b.hp > 0 && b.r > 0 && b.speed > 0, b.name); });
    });
    test("which zone you're in: by the gate at the bottom, the far end at the top", () => {
        D.ROADS.forEach(r => {
            const Z = D.REGIONS[r].zones;
            assert.equal(D.zoneAt(r, D.WILDS.ph - 10), Z[0]);
            assert.equal(D.zoneAt(r, D.WILDS.ph * 0.45), Z[1]);
            assert.equal(D.zoneAt(r, 10), Z[2]);
            assert.equal(D.zoneAt(r, -50), Z[0], "off the map: the gate's");
        });
    });
    test("the same land every time; it fits the map; no road that isn't one", () => {
        D.ROADS.forEach(r => assert.deepEqual(D.regionMap(r), D.regionMap(r), r));
        assert.notDeepEqual(D.regionMap("south").obstacles, D.regionMap("west").obstacles);
        assert.equal(D.regionMap("nowhere"), null);
        assert.ok(D.WILDS.w * 16 <= 96 * 16 && D.WILDS.h <= 72);
        assert.ok(D.WILDS.pw <= (D.WILDS.w - 2) * 16 && D.WILDS.ph <= (D.WILDS.h - 2) * 16, "inside its walls");
    });
    test("every herb, ore, crate, pack — and the boss's lair — can be walked to from the gate; nothing in a rock; the lair's clear; no pack at the gate", () => {
        D.ROADS.forEach(r => {
            const m = D.regionMap(r), reach = walkFrom(m), R = D.REGIONS[r];
            m.nodes.forEach(n => { assert.ok(!D.blockedAt(m, n.x, n.y, 4), `${r}: ${n.kind} not in a rock`); assert.ok(reach(n), `${r}: ${n.kind} at ${Math.round(n.x)},${Math.round(n.y)} reachable`); });
            m.props.forEach(o => { assert.ok(D.PROPS[o.kind], o.kind); assert.ok(!D.blockedAt(m, o.x, o.y, 4) && reach(o), `${r}: a ${o.kind} you can get to`); });
            assert.ok(m.props.length >= 6 && m.props.some(o => o.kind === "crate") && m.props.some(o => o.kind === "barrel"), `${r}: crates and barrels to break`);
            m.packs.forEach(p => { assert.ok(reach(p), `${r}: pack reachable`); assert.ok(Math.hypot(p.x - m.gate.x, p.y - m.gate.y) >= 200, `${r}: no pack at the gate`); p.types.forEach(t => assert.ok(R.zones[p.zone].pool.includes(t), `${r}: ${t} belongs in its zone`)); });
            assert.ok(reach(m.lair) && reach({ x: m.lair.x, y: m.lair.y + m.lair.r * 0.6 }), `${r}: the lair can be reached`);
            [...m.obstacles, ...m.nodes, ...m.props, ...m.packs].forEach(o => assert.ok(Math.hypot(o.x - m.lair.x, o.y - m.lair.y) > m.lair.r, `${r}: nothing inside the lair`));
            assert.ok(m.nodes.length >= 15 && m.packs.length >= 10 && m.packs.filter(p => p.elite).length === 1, `${r}: plenty to do, and one elite`);
            assert.ok(m.packs.find(p => p.elite).zone === 2 && m.lair.y < D.WILDS.ph * 0.3, `${r}: the elite and the lair at the far end`);
            R.zones.forEach(z => assert.ok(m.nodes.some(n => n.kind === z.node), `${r}: some ${z.node}`));
            assert.ok(m.packs.every(p => p.mult >= R.mult), `${r}: as tough as the road at least`);
        });
    });
});

describe("📜 Story 1: The Missing Warden", () => {
    const S = D.STORY[0];
    const line = (l, where) => { assert.ok(Array.isArray(l) && l.length === 3 && l.every(x => typeof x === "string"), where); assert.ok(l[0] && l[2].length > 10, where); };
    test("set in Hearthmoor, across the four roads: the Elder's intro, a goal and a clue for each road, then the end", () => {
        assert.equal(S.title, "The Missing Warden"); assert.equal(S.city, "Hearthmoor");
        assert.deepEqual(S.roads, D.ROADS);
        assert.ok(S.intro.length >= 2); S.intro.forEach((l, i) => line(l, `intro ${i}`));
        D.ROADS.forEach(r => { const b = S.beats[r]; assert.ok(b.goal.length > 10, r); assert.ok(b.after.length >= 1, r); b.after.forEach((l, i) => line(l, `${r} after ${i}`)); });
        assert.ok(S.end.length >= 1); S.end.forEach((l, i) => line(l, `end ${i}`));
        assert.match(S.intro[0][2], /Elda/, "it starts with who's missing");
        assert.ok(S.beats.north.after.some(l => /Elda/.test(l[1])), "and ends with her found");
        assert.match(S.beats.south.goal, /Rattlebones/); assert.match(S.beats.north.goal, /Elda/);
    });
    test("each clue points to the next road", () => {
        assert.match(S.beats.south.after.map(l => l[2]).join(" "), /west/i);
        assert.match(S.beats.west.after.map(l => l[2]).join(" "), /east/i);
        assert.match(S.beats.east.after.map(l => l[2]).join(" "), /north/i);
    });
    test("the roads open one after another: south first; each once the one before is cleared", () => {
        assert.deepEqual(D.ROADS.map(r => D.roadOpen({}, r)), [true, false, false, false]);
        assert.deepEqual(D.ROADS.map(r => D.roadOpen({ south: true }, r)), [true, true, false, false]);
        assert.deepEqual(D.ROADS.map(r => D.roadOpen({ south: true, west: true, east: true }, r)), [true, true, true, true]);
        assert.deepEqual(D.ROADS.map(r => D.roadOpen({ west: true }, r)), [true, false, true, false], "only the one just before counts");
        assert.equal(D.roadOpen(null, "south"), true); assert.equal(D.roadOpen(null, "west"), false);
        assert.equal(D.roadOpen({ south: true }, "nowhere"), false);
        assert.equal(D.nextRoad({}), "south"); assert.equal(D.nextRoad(undefined), "south");
        assert.equal(D.nextRoad({ south: true, west: true }), "east");
        assert.equal(D.nextRoad({ south: true, west: true, east: true, north: true }), null, "the story's done");
    });
});

describe("👕 your gear is your loadout", () => {
    test("the starter look: the base stats and a sling", () => {
        const s = D.statsOf(C.cleanOutfit({}, []));
        assert.deepEqual([s.hp, s.mana, s.def, s.speed, s.crit, s.luck, s.dmg, s.weapon, s.pet], [D.BASE.hp, D.BASE.mana, 0, D.BASE.speed, D.BASE.crit, 0, 0, "sling", null]);
    });
    test("boots = speed, top = HP, bottom = defense, hat = crit, necklace = luck, hair = mana — the rarer, the more", () => {
        const one = (slot, id) => D.statsOf({ wear: { [slot]: id } });
        assert.equal(one("shoes", "boots").speed, D.BASE.speed + 5 * D.TIER.uncommon);
        assert.equal(one("shoes", "sw_wings").speed, D.BASE.speed + 5 * D.TIER.legendary);
        assert.equal(one("top", "sh_dragon").hp, D.BASE.hp + 10 * D.TIER.legendary);
        assert.equal(one("bottom", "pa_shadow").def, 4 * D.TIER.epic);
        assert.equal(one("hat", "crown").crit, D.BASE.crit + 3 * D.TIER.epic);
        assert.equal(one("neck", "amulet").luck, 6 * D.TIER.epic);
    });
    test("never past the caps, however much you stack", () => {
        const all = { shoes: "sw_wings", top: "sh_dragon", bottom: "pa_shadow", hat: "ht_halo", glasses: "a_joystick", neck: "jackpot", eyes: "ey_dragon", mouth: "mo_stache", held: "blade" };
        const saved = JSON.parse(JSON.stringify(D.STATS_BY_SLOT));
        try {
            Object.values(D.STATS_BY_SLOT).forEach(o => Object.keys(o).forEach(k => { o[k] *= 100; })); // gear far past every cap
            ["def", "speed", "crit", "luck", "dmg", "mana"].forEach(k => { D.STATS_BY_SLOT.hat[k] = 1000; });
            const s = D.statsOf({ wear: all });
            Object.entries(D.CAPS).forEach(([k, cap]) => assert.equal(s[k], cap, `${k} stops at ${cap}`));
        } finally { Object.keys(saved).forEach(k => { D.STATS_BY_SLOT[k] = saved[k]; }); }
        const s = D.statsOf({ wear: all });
        Object.entries(D.CAPS).forEach(([k, cap]) => assert.ok(s[k] <= cap, `${k} ${s[k]} ≤ ${cap}`));
    });
    test("what you hold is your weapon (a sword swings, a staff casts, a bow shoots); a pet fights beside you", () => {
        assert.equal(D.statsOf({ wear: { held: "blade" } }).weapon, "sword");
        assert.equal(D.statsOf({ wear: { held: "hd_staff" } }).weapon, "staff");
        assert.equal(D.statsOf({ wear: { held: "hd_bow" } }).weapon, "bow");
        assert.equal(D.statsOf({ wear: { held: "torch" } }).weapon, "torch");
        assert.equal(D.statsOf({ wear: { held: "compass" } }).weapon, "sling", "anything else: the sling");
        const pet = D.statsOf({ wear: { pet: "dragon" } });
        assert.equal(pet.pet, "dragon"); assert.ok(pet.petDmg > 0);
        Object.values(D.HELD_WEAPON).forEach(w => assert.ok(D.WEAPONS[w], w));
    });
    test("🔷 mana runs out: only the sling is free; holding ⚔️ empties a bar in seconds, and it refills slowly", () => {
        assert.equal(D.WEAPONS.sling.mana, 0, "the sling: what you fall back on");
        Object.entries(D.WEAPONS).forEach(([k, w]) => {
            assert.ok(Number.isInteger(w.mana) && w.mana >= 0 && w.mana < 20, k);
            if (k === "sling") return;
            const perSec = w.rate * w.mana, lasts = D.BASE.mana / perSec;
            assert.ok(lasts >= 6 && lasts <= 25, `${k}: a full bar lasts ${lasts.toFixed(1)} s of holding ⚔️`);
            assert.ok(perSec > D.LOOT.manaRegen * 2.5, `${k}: spends far faster than it refills`);
        });
        assert.ok(D.LOOT.manaRegen <= 1 && D.LOOT.manaRegenDelay >= 1, "a slow refill, only after you stop attacking");
    });
    test("the weapons you can find are the game's troops' — the Lancer's lance, the Axe-Thrower's axes, the Bomber's bombs…", () => {
        assert.deepEqual(D.FIND_WEAPONS.map(k => D.WEAPONS[k].name), ["Lancer's Lance", "Axe-Thrower's Axes", "Bomber's Bombs", "Archer's Longbow", "Necromancer's Skull Staff", "Pyrotechnician's Rockets"]);
    });
});

describe("💰 loot", () => {
    test("what one leaves makes sense: a beast only 🔷 mana (its parts come from rollMats); someone who carries things has coins, potions, a weapon, a 📜 — nothing drops ✨ 💗 🪙", () => {
        assert.deepEqual(Object.keys(D.ENEMIES).filter(k => D.ENEMIES[k].carries).sort(), ["axeThrower", "boneWarrior", "ironGuard", "spearthrower"], "the raiders and guards carry things");
        const r = D.rng("t"), kinds = new Set(), beast = new Set();
        let gold = 0;
        for (let i = 0; i < 4000; i++) D.rollDrop("boneWarrior", r, 0).forEach(d => { kinds.add(d.kind); if (d.kind === "gold") gold++; });
        assert.ok(gold >= 4000, "at least a coin each");
        ["gold", "mana", "potion", "manaPotion", "weapon", "recipe"].forEach(k => assert.ok(kinds.has(k), k));
        Object.keys(D.ENEMIES).filter(k => !D.ENEMIES[k].carries).forEach(k => { for (let i = 0; i < 800; i++) D.rollDrop(k, r, 200).forEach(d => beast.add(d.kind)); });
        assert.deepEqual([...beast], ["mana"], "a beast: only the magic in it");
        ["stardust", "heart", "token", "gear"].forEach(k => assert.ok(!kinds.has(k) && !beast.has(k), `no ${k} from a monster`));
        ["stardust", "heart", "token"].forEach(k => assert.ok(!(k in D.LOOT.enemy), k));
    });
    test("crates and barrels: a little gold, often mana or a potion", () => {
        const r = D.rng("crate"), kinds = new Set();
        for (let i = 0; i < 500; i++) { const d = D.rollProp(r, 0); assert.ok(d.filter(x => x.kind === "gold").length >= 1); d.forEach(x => kinds.add(x.kind)); }
        ["gold", "potion", "manaPotion", "mana"].forEach(k => assert.ok(kinds.has(k), k));
    });
    test("luck (your necklace) brings more", () => {
        const count = (luck) => { const r = D.rng("luck"); let n = 0; for (let i = 0; i < 4000; i++) n += D.rollDrop("boneWarrior", r, luck).filter(d => d.kind !== "gold" && d.kind !== "mana").length; return n; };
        assert.ok(count(60) > count(0) * 1.3);
    });
    test("a boss: its hoard of 🔶 gold and a 📜 recipe (its own part comes from rollMats) — no ✨ 🪙 💗 or gear", () => {
        const r = D.rng("boss");
        for (let i = 0; i < 300; i++) {
            const drop = D.rollBoss(r, 0);
            assert.deepEqual(drop.map(d => d.kind).sort(), ["gold", "recipe"]);
            const g = drop.find(d => d.kind === "gold").amount; assert.ok(g >= D.LOOT.boss.gold[0] && g <= D.LOOT.boss.gold[1], g);
        }
        assert.deepEqual(Object.keys(D.LOOT.boss), ["gold"]);
    });
});

describe("🎒 the Keep's things · 🔥 the furnace's fusions", () => {
    const I = D.ITEMS;
    test("every recipe uses real things, and makes one; chances between 0 and 1; no two recipes from the same pair; nothing makes slag on purpose", () => {
        const pairs = new Set();
        D.RECIPES.forEach(([a, b, out, p]) => {
            [a, b, out].forEach(id => assert.ok(I[id], id));
            assert.ok(p > 0 && p <= 1, `${out}: ${p}`);
            assert.ok(!I[out].junk && !I[a].junk && !I[b].junk, `${out}: slag's in no recipe`);
            const k = [a, b].sort().join("+");
            assert.ok(!pairs.has(k), "one recipe a pair: " + k); pairs.add(k);
        });
    });
    test("everything can be had: from what drops, grows and the shop sells, every recipe can be made in turn (slag: from a fusion that doesn't go)", () => {
        const drops = new Set(Object.values(D.MAT_DROPS).flat().map(x => x[0])), grows = new Set(D.ROADS.flatMap(r => D.REGIONS[r].zones.flatMap(z => [z.node, z.node2].filter(Boolean)))), made = new Set(D.RECIPES.map(r => r[2]));
        const have = new Set([...drops, ...grows, "hpPot", "mpPot"]);
        for (let more = true; more;) { more = false; D.RECIPES.forEach(([a, b, out]) => { if (have.has(a) && have.has(b) && !have.has(out)) { have.add(out); more = true; } }); }
        Object.entries(I).forEach(([id, it]) => {
            if (it.junk) assert.equal(D.fuse("bone", "frostHeart", () => 0).out, id, `${id}: what a bad pair makes`);
            else if (it.kind === "bag") assert.ok(!made.has(id) && /no limit/.test(it.desc), `${id}: retired (the bag has no limit) — only sold`);
            else assert.ok(have.has(id), `${id} can be had`);
            if (it.kind === "mat" && !it.junk && !made.has(id)) assert.ok(drops.has(id) || grows.has(id), `${id} drops or grows`);
            if (it.kind !== "mat" && it.kind !== "bag") assert.ok(made.has(id), `${id} is made in the furnace`);
            assert.ok(["common", "uncommon", "rare", "epic", "legendary"].includes(it.rarity), id);
            assert.ok(["mat", "potion", "gear", "bag"].includes(it.kind), id);
        });
        assert.equal(Object.values(I).filter(it => it.junk).length, 1, "one kind of junk");
        Object.keys(D.MAT_DROPS).forEach(k => assert.ok(D.ENEMIES[k] || D.BOSSES[k] || D.PROPS[k], k)); // (🪵 crates and barrels leave wood)
        D.BOSS_ORDER.forEach(b => assert.equal(D.MAT_DROPS[b][0][1], 1, `${b} always leaves its own`));
    });
    test("the better gear needs the lesser — up to legendaries, each from a boss's material", () => {
        const tier = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
        D.RECIPES.forEach(([a, b, out]) => assert.ok(tier[I[out].rarity] >= Math.max(tier[I[a].rarity], tier[I[b].rarity]) - 1, out));
        const bossMats = D.BOSS_ORDER.map(b => D.MAT_DROPS[b][0][0]);
        assert.deepEqual(bossMats, ["captainJaw", "queenSilk", "sandCore", "frostHeart"]);
        Object.entries(I).filter(([, it]) => it.rarity === "legendary").forEach(([id]) => { const r = D.RECIPES.find(x => x[2] === id); assert.ok(bossMats.some(m => r.includes(m)), id + " needs a boss's"); });
    });
    test("🧪 two potions go together too: health + mana = a twin potion; two of a kind = a greater one", () => {
        assert.deepEqual(D.recipeFor("mpPot", "hpPot").slice(2), ["twinPot", 0.85]);
        assert.equal(D.recipeFor("hpPot", "hpPot")[2], "bigHp");
        assert.equal(D.recipeFor("mpPot", "mpPot")[2], "bigMp");
        assert.ok(I.twinPot.heal > 0 && I.twinPot.mana > 0, "the twin does both");
        assert.ok(I.bigMp.mana > I.mpPot.mana);
    });
    test("fuse: works under its chance, fails above it; a pair with no recipe always makes 🪨 slag (either way round)", () => {
        assert.deepEqual(D.fuse("bone", "iron", () => 0.79), { ok: true, out: "bonePlate", chance: 0.8 });
        assert.deepEqual(D.fuse("iron", "bone", () => 0.79), { ok: true, out: "bonePlate", chance: 0.8 });
        assert.deepEqual(D.fuse("bone", "iron", () => 0.8), { ok: false, chance: 0.8 });
        assert.deepEqual(D.fuse("mpPot", "fang", () => 0), { ok: true, out: "slag", junk: true });
        assert.deepEqual(D.fuse("fang", "mpPot", () => 0.99), { ok: true, out: "slag", junk: true });
        let n = 0; const r = D.rng("fuse"); for (let i = 0; i < 4000; i++) if (D.fuse("silkBow", "frost", r).ok) n++;
        assert.ok(Math.abs(n / 4000 - 0.45) < 0.03, `about 45% (${n / 40}%)`);
    });
    test("gear: on top of your outfit, a gear weapon is your weapon, never past the caps", () => {
        const base = D.statsOf({ wear: {} });
        const s = D.gearStats(base, { weapon: "ironMace", armour: "chainShirt", charm: "fangCharm" });
        assert.deepEqual([s.weapon, s.dmg, s.def, s.hp, s.luck], ["sword", base.dmg + 20, base.def + 8, base.hp + 15, base.luck + 10]);
        assert.equal(D.gearStats(base, { weapon: "chainShirt" }).weapon, base.weapon, "armour in the weapon slot does nothing");
        assert.equal(D.gearStats(base, { charm: "nope" }).luck, base.luck);
        const max = D.gearStats({ ...base, dmg: 55 }, { weapon: "queenBow", charm: "phoenixCharm" });
        assert.equal(max.dmg, D.CAPS.dmg);
    });
    test("a material drops as often as its chance (luck brings more); a boss's own, every time", () => {
        const r = D.rng("mats"); let n = 0; for (let i = 0; i < 4000; i++) n += D.rollMats("ironGuard", r, 0).length;
        const each = D.MAT_DROPS.ironGuard.reduce((a, [, p]) => a + p, 0); // (iron and a cog)
        assert.ok(Math.abs(n / 4000 - each) < 0.04, `${n / 40}% (${each * 100}%)`);
        const r2 = D.rng("mats"); let m = 0; for (let i = 0; i < 4000; i++) m += D.rollMats("ironGuard", r2, 50).length;
        assert.ok(m > n * 1.3);
        assert.deepEqual(D.rollMats("kalidor", () => 0.999, 0), ["sandCore"]);
        assert.deepEqual(D.rollMats("rattlebones", () => 0.999, 0), ["captainJaw"]);
        assert.deepEqual(D.rollMats("nobody", () => 0, 0), []);
    });
});

describe("⬆️ gear levels · 📜 recipes you find", () => {
    test("rarer gear goes higher: Lv 5 common … Lv 20 legendary; only gear has levels", () => {
        assert.deepEqual(["boneClub", "fangDagger", "ironMace", "frostBow", "queenBow"].map(D.levelCap), [5, 8, 12, 16, 20]);
        assert.equal(D.levelCap("bone"), 1); assert.equal(D.levelCap("nope"), 1);
        Object.entries(D.ITEMS).filter(([, it]) => it.kind === "gear").forEach(([id, it]) => assert.equal(D.levelCap(id), D.LEVELS.cap[it.rarity], id));
    });
    test("XP from what you beat while wearing it: levels up, stops at the cap", () => {
        const e = D.gearEntry("boneClub");
        assert.deepEqual(e, { id: "boneClub", lv: 1, xp: 0 }, "a plain id (an old save) → Lv 1");
        assert.equal(D.addXp(e, D.xpToNext(1) - 1), 0); assert.equal(e.lv, 1);
        assert.equal(D.addXp(e, 1), 1); assert.deepEqual([e.lv, e.xp], [2, 0]);
        assert.equal(D.addXp(e, 1e6), 3, "Lv 2 → 5, the cap"); assert.deepEqual([e.lv, e.xp], [5, 0]);
        assert.equal(D.addXp(e, 100), 0, "no more past the cap");
        assert.ok(D.LEVELS.xp.boss > D.LEVELS.xp.elite && D.LEVELS.xp.elite > D.LEVELS.xp.enemy && D.LEVELS.xp.enemy > 0);
        assert.ok(D.xpToNext(5) > D.xpToNext(1), "each level takes more");
    });
    test("a level adds 6% to a piece's stats — your stats with it on follow", () => {
        assert.deepEqual(D.gearAdd("ironMace", 1), { dmg: 20 });
        assert.deepEqual(D.gearAdd("ironMace", 11), { dmg: 32 });
        assert.deepEqual(D.gearAdd("ironMace", 99), D.gearAdd("ironMace", 12), "never past its cap");
        const base = D.statsOf({ wear: {} });
        assert.equal(D.gearStats(base, { weapon: { id: "ironMace", lv: 11 } }).dmg, base.dmg + 32);
        assert.equal(D.gearStats(base, { weapon: "ironMace" }).dmg, base.dmg + 20, "an old save's plain id still works");
        assert.equal(D.gearStats(base, { weapon: { id: "chainShirt", lv: 5 } }).dmg, base.dmg, "in the wrong slot: nothing");
    });
    test("🔥 levelled gear fuses with a better chance (+2% a level past 1), never past 95%, never below the recipe's", () => {
        assert.ok(Math.abs(D.levelBonus(1, 1)) < 1e-12); assert.ok(Math.abs(D.levelBonus(4, 3) - 0.1) < 1e-12); assert.ok(Math.abs(D.levelBonus() - 0) < 1e-12);
        const rec = D.recipeFor("ironMace", "ironIngot");
        assert.equal(D.fuseChance(rec, 0), rec[3]); assert.ok(Math.abs(D.fuseChance(rec, 0.1) - (rec[3] + 0.1)) < 1e-12);
        assert.equal(D.fuseChance(rec, 5), 0.95); assert.equal(D.fuseChance(rec, -1), rec[3]);
        assert.deepEqual(D.fuse("ironMace", "ironIngot", () => rec[3] + 0.05, 0.1), { ok: true, out: "steelMace", chance: rec[3] + 0.1 });
        assert.equal(D.fuse("ironMace", "ironIngot", () => rec[3] + 0.05).ok, false, "without the levels: it fails");
    });
    test("a failure: gear drops a level (Lv 1 breaks); anything else is lost — and what's made starts at half the best level in", () => {
        assert.deepEqual(D.afterFail({ id: "ironMace", lv: 4, xp: 30 }), { id: "ironMace", lv: 3, xp: 0 });
        assert.equal(D.afterFail({ id: "ironMace", lv: 1 }), null);
        assert.equal(D.afterFail({ id: "bone" }), null); assert.equal(D.afterFail(null), null);
        assert.equal(D.startLevel("steelMace", []), 1); assert.equal(D.startLevel("steelMace", [1, 1]), 1);
        assert.equal(D.startLevel("steelMace", [7]), 4); assert.equal(D.startLevel("boneClub", [12]), 5, "never past the new piece's cap");
    });
    test("🎒 gear in the bag keeps its level (and moving it between bags too)", () => {
        const b = D.cleanBag({}), c = D.cleanBag({ slots: 40 });
        D.bagAdd(b, "ironMace", 1, { lv: 6, xp: 10 }); D.bagAdd(b, "ironMace"); D.bagAdd(b, "bone", 12);
        assert.deepEqual(b.items.filter(x => x.id === "ironMace").map(x => x.lv), [6, 1]);
        assert.equal(D.bagMoveAll(b, c, "ironMace"), 2); assert.equal(D.bagMoveAll(b, c, "bone"), 12);
        assert.deepEqual(c.items, [{ n: 1, id: "ironMace", lv: 6, xp: 10 }, { n: 1, id: "ironMace", lv: 1, xp: 0 }, { id: "bone", n: 12 }]);
        assert.deepEqual(b.items, []);
        assert.equal(D.sellPrice("ironMace", 5), Math.round(D.SELL.gear.rare * 2), "a levelled piece sells for more");
    });
    test("📜 a recipe drops now and then (a boss always has one) — one you don't know, the commoner more often", () => {
        const kinds = (f, n) => { const r = D.rng("rec"); let k = 0; for (let i = 0; i < n; i++) k += f(r).filter(d => d.kind === "recipe").length; return k / n; };
        const e = kinds(r => D.rollDrop("boneWarrior", r, 0), 8000), p = kinds(r => D.rollProp(r, 0), 8000);
        assert.equal(D.LOOT.enemy.recipe, 0.03, "a raider: 3 in 100 (a beast: never)"); assert.equal(D.LOOT.prop.recipe, 0.05, "a crate: 1 in 20");
        assert.equal(kinds(r => D.rollDrop("imp", r, 0), 2000), 0, "an imp has no notes on it");
        assert.ok(Math.abs(e - 0.03) < 0.01, `a raider: ${e}`); assert.ok(Math.abs(p - 0.05) < 0.012, `a crate: ${p}`);
        assert.ok([1, 2, 3].every(i => D.rollBoss(D.rng("b" + i), 0).some(d => d.kind === "recipe")), "a boss: always");
        const outs = [...new Set(D.RECIPES.map(r => r[2]))], allBut = Object.fromEntries(outs.filter(x => x !== "ironMace").map(x => [x, true]));
        assert.equal(D.recipeToLearn(allBut, Math.random), "ironMace", "only the one you don't know");
        assert.equal(D.recipeToLearn(Object.fromEntries(outs.map(x => [x, true])), Math.random), null, "you know them all");
        const r = D.rng("learn"), by = {}; for (let i = 0; i < 6000; i++) { const id = D.recipeToLearn({}, r); by[D.ITEMS[id].rarity] = (by[D.ITEMS[id].rarity] || 0) + 1; }
        const per = (k) => by[k] / outs.filter(x => D.ITEMS[x].rarity === k).length;
        assert.ok(per("common") > per("rare") && per("rare") > per("legendary"), JSON.stringify(by));
    });
    test("lots to make: 60+ recipes, every kind of weapon among them", () => {
        assert.ok(D.RECIPES.length >= 60, D.RECIPES.length);
        const kinds = new Set(Object.values(D.ITEMS).filter(it => it.weapon).map(it => it.weapon));
        ["sword", "bow", "staff", "torch", "lance", "axes", "bombs", "longbow", "skulls", "rocket"].forEach(k => assert.ok(kinds.has(k), k));
        Object.values(D.ITEMS).filter(it => it.weapon).forEach(it => assert.ok(D.WEAPONS[it.weapon], it.name));
    });
});

describe("⭐ your level", () => {
    test("30 × your level to the next; up to Lv 30; an odd save is cleaned", () => {
        assert.equal(D.HERO.cap, 30); assert.equal(D.heroNext(1), 30); assert.equal(D.heroNext(10), 300);
        assert.deepEqual(D.heroEntry(undefined), { lv: 1, xp: 0 });
        assert.deepEqual(D.heroEntry({ lv: 99, xp: 50 }), { lv: 30, xp: 0 }, "past the top: Lv 30");
        assert.deepEqual(D.heroEntry({ lv: 2.7, xp: 1e9 }), { lv: 2, xp: 59 }, "XP below the next level");
        assert.deepEqual(D.heroEntry({ lv: -3, xp: -5 }), { lv: 1, xp: 0 });
        assert.deepEqual(D.heroEntry({ lv: "x", xp: "y" }), { lv: 1, xp: 0 });
    });
    test("XP: levels up (more than one at once), keeps what's over, stops at Lv 30", () => {
        const e = { lv: 1, xp: 0 };
        assert.equal(D.heroXp(e, 29), 0); assert.deepEqual(e, { lv: 1, xp: 29 });
        assert.equal(D.heroXp(e, 1), 1); assert.deepEqual(e, { lv: 2, xp: 0 });
        assert.equal(D.heroXp(e, 60 + 90 + 5), 2); assert.deepEqual(e, { lv: 4, xp: 5 }, "60 to Lv 3, 90 to Lv 4, 5 over");
        const top = { lv: 29, xp: 0 }; assert.equal(D.heroXp(top, 1e6), 1); assert.deepEqual(top, { lv: 30, xp: 0 });
        assert.equal(D.heroXp(top, 500), 0); assert.deepEqual(top, { lv: 30, xp: 0 });
        assert.equal(D.heroXp({ lv: 1, xp: 0 }, -50), 0, "no XP taken away");
        // a monster is 4, an elite 25, a boss 120: Lv 2 after 8 monsters
        const k = { lv: 1, xp: 0 }; for (let i = 0; i < 8; i++) D.heroXp(k, D.LEVELS.xp.enemy); assert.equal(k.lv, 2);
    });
    test("each level: +3 ❤️, +2 🔷, +1% ⚔️; +1% 🛡️ every 2, +1% 🎯 every 3 — on top of your gear, the caps still hold", () => {
        assert.deepEqual(D.heroAdd(1), { hp: 0, mana: 0, dmg: 0, def: 0, crit: 0 });
        assert.deepEqual(D.heroAdd(2), { hp: 3, mana: 2, dmg: 1, def: 0, crit: 0 });
        assert.deepEqual(D.heroAdd(7), { hp: 18, mana: 12, dmg: 6, def: 3, crit: 2 });
        assert.deepEqual(D.heroAdd(30), { hp: 87, mana: 58, dmg: 29, def: 14, crit: 9 });
        assert.deepEqual(D.heroAdd(99), D.heroAdd(30)); assert.deepEqual(D.heroAdd(0), D.heroAdd(1));
        const base = D.statsOf({ wear: {} }), s = D.heroStats(base, 7);
        assert.equal(s.hp, base.hp + 18); assert.equal(s.mana, base.mana + 12); assert.equal(s.dmg, base.dmg + 6); assert.equal(s.def, base.def + 3); assert.equal(s.crit, base.crit + 2);
        assert.equal(s.speed, base.speed); assert.equal(s.luck, base.luck); assert.equal(s.weapon, base.weapon, "your weapon's your gear's");
        assert.deepEqual(D.heroStats(base, 1), base, "Lv 1 adds nothing");
        const capped = D.heroStats({ ...base, dmg: 55, def: 44, mana: 210 }, 30);
        assert.equal(capped.dmg, D.CAPS.dmg); assert.equal(capped.def, D.CAPS.def); assert.equal(capped.mana, D.CAPS.mana);
        assert.equal(D.heroStats(D.gearStats(base, { weapon: "ironMace" }), 5).dmg, base.dmg + 20 + 4, "gear, then your level");
    });
});

describe("💰 selling to the shop", () => {
    test("rarer pays more; gear more than materials; slag is worth 1 🔶; anything else, nothing", () => {
        const kinds = ["mat", "potion", "gear", "bag"], rar = ["common", "uncommon", "rare", "epic", "legendary"];
        kinds.forEach(k => rar.forEach((r, i) => { if (i) assert.ok(D.SELL[k][r] > D.SELL[k][rar[i - 1]], `${k} ${r}`); }));
        rar.forEach(r => assert.ok(D.SELL.gear[r] > D.SELL.mat[r], r));
        Object.keys(D.ITEMS).forEach(id => { const p = D.sellPrice(id); assert.ok(Number.isInteger(p) && p >= 1, id); });
        assert.equal(D.sellPrice("slag"), 1);
        assert.equal(D.sellPrice("bone"), D.SELL.mat[D.ITEMS.bone.rarity]);
        assert.equal(D.sellPrice("boneReaver"), D.SELL.gear.legendary);
        ["nope", "__proto__", "constructor", "toString", ""].forEach(id => assert.equal(D.sellPrice(id), 0, `"${id}"`));
    });

});

describe("🎒 the bag", () => {
    test("🎒 the bag has no limit: a material or potion is one stack however many; gear one a slot", () => {
        const b = D.cleanBag({});
        assert.ok(b.slots >= 100000);
        assert.equal(D.bagAdd(b, "bone", 2500), 2500);
        assert.deepEqual(b.items, [{ id: "bone", n: 2500 }]);
        assert.equal(D.bagAdd(b, "bone", 3), 3); assert.equal(b.items.length, 1);
        assert.equal(D.bagAdd(b, "ironMace", 2), 2);
        assert.equal(b.items.length, 3, "gear doesn't stack");
    });
    test("🎒 never full: 300 pieces of gear and every material still go in", () => {
        const b = D.cleanBag({});
        for (let i = 0; i < 300; i++) D.bagAdd(b, "boneClub");
        Object.keys(D.ITEMS).filter(id => D.ITEMS[id].kind === "mat").forEach(id => assert.equal(D.bagAdd(b, id, 50), 50, id));
        assert.ok(!D.bagFull(b, "silk"));
    });
    test("taking out is all or nothing, and empties slots", () => {
        const b = D.cleanBag({}); D.bagAdd(b, "silk", 12);
        assert.equal(D.bagTake(b, "silk", 13), false);
        assert.equal(D.bagCount(b, "silk"), 12);
        assert.equal(D.bagTake(b, "silk", 12), true);
        assert.deepEqual(b.items, []);
    });
    test("a saved bag is cleaned: unknown things dropped, gear one a slot (an old save's 20 slots: no limit now)", () => {
        const b = D.cleanBag({ slots: 999, items: [{ id: "bone", n: 99 }, { id: "zzz", n: 1 }, { id: "__proto__", n: 1 }, { id: "ironMace", n: 5 }, null] });
        assert.equal(b.slots, D.BAG.max);
        assert.deepEqual(b.items, [{ id: "bone", n: 99 }, { n: 1, id: "ironMace", lv: 1, xp: 0 }]);
        assert.equal(D.cleanBag({ slots: 20 }).slots, D.BAG.max, "an old 20-slot bag: no limit");
        assert.deepEqual(D.cleanBag({ items: [{ id: "boneClub", n: 3, lv: 99, xp: 9999 }, { id: "ironMace", n: 1, lv: 3, xp: 9999 }, { id: "ironMace", n: 1, lv: "x" }] }).items,
            [{ n: 1, id: "boneClub", lv: 5, xp: 0 }, { n: 1, id: "ironMace", lv: 3, xp: 59 }, { n: 1, id: "ironMace", lv: 1, xp: 0 }], "levels kept, but never past the cap");
    });
});

describe("📍 where things are found · 🧺 Hearthmoor's traders", () => {
    test("every material says where it's found — the monster that leaves it, the road and the place; what grows where; a boss in its lair", () => {
        const made = new Set(D.RECIPES.map(r => r[2]));
        Object.keys(D.ITEMS).filter(id => D.ITEMS[id].kind === "mat" && !D.ITEMS[id].junk && !made.has(id)).forEach(id => { // (made ones — an iron ingot — come from the furnace)
            const w = D.whereFound(id);
            assert.ok(w.length, `${id}: somewhere`);
            w.forEach(x => { assert.ok(["monster", "boss", "prop", "grows"].includes(x.how), id); if (x.how !== "prop") assert.ok(D.ROADS.includes(x.road), `${id}: a road`); });
        });
        assert.deepEqual(D.whereFound("snowbloom").map(x => [x.how, x.road]), [["grows", "north"]], "snowbloom: only the frost peaks");
        assert.deepEqual(D.whereFound("captainJaw"), [{ how: "boss", who: "Captain Rattlebones", road: "south", zones: [] }]);
        assert.ok(D.whereFound("toadSkin").every(x => x.who === "Giant Toad"), "toad skin: from toads");
        assert.ok(D.whereFound("bone").some(x => x.road === "south" && x.zones.includes("🌾 The wheat fields")));
        assert.deepEqual(D.whereFound("ironSword"), [], "made, not found");
        D.ROADS.forEach(r => D.REGIONS[r].zones.forEach(z => assert.ok(D.ITEMS[z.node2], `${z.name}: a second thing grows there`)));
        assert.ok(Object.keys(D.ITEMS).length >= 150, "plenty to find and make");
    });
    test("🧺 Pip sells today's stock (the same for everyone, new each day), 🧐 Mara pays double, 🔧 Tom's bundle — and you can't buy from one to sell to the other", () => {
        const a = D.peddlerStock("2026-12-02"), b = D.peddlerStock("2026-12-02"), c = D.peddlerStock("2026-12-03");
        assert.deepEqual(a, b); assert.notDeepEqual(a, c);
        assert.equal(a.length, 6); assert.ok(a.every(x => D.ITEMS[x.id] && x.price === D.tradeBuy(x.id) && !D.BOSS_MATS.includes(x.id)), "no boss's own for sale");
        const w = D.collectorWants("2026-12-02"); assert.equal(w.length, 3); assert.ok(w.every(x => x.pays === D.sellPrice(x.id) * 2));
        Object.keys(D.ITEMS).filter(id => !D.ITEMS[id].junk).forEach(id => assert.ok(D.tradePays(id) < D.tradeBuy(id), `${id}: no money machine`));
        const got = D.rollBundle(D.rng("t")); assert.equal(got.length, D.TRADE.bundle.n); assert.ok(got.every(id => D.ITEMS[id].kind === "mat" && !D.BOSS_MATS.includes(id)));
    });
});

describe("☁️ one game on every device: two saves merged", () => {
    test("the newer save's bag and shards — and every road, story scene, find and recipe from both, and the higher level", () => {
        const phone = { t: 200, story: { cleared: { south: true }, seen: { intro: true, south: true } }, gold: 50, hero: { lv: 4, xp: 10 }, seen: { bone: true }, coined: { frostHeart: 1 } };
        const pc = { t: 300, story: { cleared: {}, seen: { intro: true } }, gold: 400, hero: { lv: 2, xp: 5 }, seen: { fang: true }, recipes: { bonePlate: true }, inv: { slots: 20, items: [{ id: "fang", n: 2 }] } };
        const m = D.mergeSaves(pc, phone);
        assert.deepEqual(m.story.cleared, { south: true }, "the south road you cleared on your phone");
        assert.deepEqual(m.story.seen, { intro: true, south: true });
        assert.equal(m.gold, 400, "the newer one's pouch"); assert.deepEqual(m.inv, pc.inv, "and its bag");
        assert.deepEqual(m.hero, { lv: 4, xp: 10 }, "the higher level");
        assert.deepEqual(m.seen, { fang: true, bone: true }); assert.deepEqual(m.recipes, { bonePlate: true }); assert.deepEqual(m.coined, { frostHeart: 1 });
        assert.equal(m.t, 300);
        assert.deepEqual(D.mergeSaves(phone, pc), m, "either way round");
        assert.equal(D.mergeSaves(null, phone).gold, 50); assert.deepEqual(D.mergeSaves(phone, []).story.cleared, { south: true });
        pc.story.cleared.west = true; assert.equal(m.story.cleared.west, undefined, "a copy — not tied to either");
    });
});

describe("🔥 a fairer furnace · 💀 keeping half · 📦 a chest with no end", () => {
    test("every miss on a recipe adds +10% to its next try — up to 100%, so it can't fail forever", () => {
        const rec = D.RECIPES.find(r => r[3] <= 0.5);
        assert.equal(D.FUSE_PITY, 0.1);
        assert.equal(D.fuseChance(rec, 0, 0), rec[3]);
        assert.ok(Math.abs(D.fuseChance(rec, 0, 2) - (rec[3] + 0.2)) < 1e-9);
        assert.equal(D.fuseChance(rec, 0, 99), 1, "never past 100%");
        assert.equal(D.fuseChance(rec, 5, 0), 0.95, "levels alone still stop at 95%");
        assert.equal(D.fuseChance(rec, 0, -3), rec[3]); assert.equal(D.fuseChance(rec, 0, "x"), rec[3]);
        const [a, b] = rec;
        assert.equal(D.fuse(a, b, () => rec[3] + 0.05, 0, 0).ok, false);
        assert.equal(D.fuse(a, b, () => rec[3] + 0.05, 0, 1).ok, true, "one miss later, the same roll works");
        assert.equal(D.fuse(a, b, () => 0.999, 0, 99).ok, true, "enough misses: it always works");
    });
    test("a failure costs only the one worth less (rarity, then gear over a material, then level) — a tie loses the second", () => {
        assert.equal(D.failLoses({ id: "bone" }, { id: "frostHeart" }), 0, "the common material goes, not the epic one");
        assert.equal(D.failLoses({ id: "frostHeart" }, { id: "bone" }), 1);
        assert.equal(D.failLoses({ id: "ironMace", lv: 5 }, { id: "ironMace", lv: 2 }), 1, "the lower level goes");
        assert.equal(D.failLoses({ id: "bone" }, { id: "bone" }), 1, "a tie: the second");
        const gear = Object.keys(D.ITEMS).find(id => D.isGear(id) && D.ITEMS[id].rarity === "common"), mat = Object.keys(D.ITEMS).find(id => D.ITEMS[id].kind === "mat" && D.ITEMS[id].rarity === "common");
        assert.equal(D.failLoses({ id: gear }, { id: mat }), 1, "same rarity: the material goes, the gear stays");
    });
    test("💀 you keep half of a trip's finds — rounded your way", () => {
        assert.equal(D.DEATH_KEEP, 0.5);
        assert.deepEqual([0, 1, 2, 3, 7, 10].map(D.deathLoss), [0, 0, 1, 1, 3, 5]);
        assert.equal(D.deathLoss(-4), 0); assert.equal(D.deathLoss(undefined), 0);
    });
    test("📦 the chest has no limit — a bag still stops at 50", () => {
        const c = D.cleanBag({ slots: D.CHEST.slots }, D.CHEST.slots);
        assert.equal(c.slots, D.CHEST.slots);
        for (let i = 0; i < 300; i++) assert.equal(D.bagAdd(c, "ironMace"), 1);
        assert.equal(c.items.length, 300);
        assert.equal(D.cleanBag({ slots: 9999 }).slots, D.BAG.max, "a bag's still capped");
    });
});

describe("🏰 the page", () => {
    const page = read("dungeon.html");
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("every script on the page parses", () => {
        const vm = require("vm"), scripts = page.split("<script>").slice(1).map(x => x.split("</script>")[0]); // (the inline ones)
        assert.ok(scripts.length >= 1 && scripts.some(x => x.includes("window.KeepDebug")));
        scripts.forEach((src, i) => assert.doesNotThrow(() => new vm.Script(src, { filename: `dungeon.html <script> ${i + 1}` })));
    });
    test("drawn from the rules: your outfit and gear, each road's map, the loot rolls, mana", () => {
        assert.match(page, /<script src="dungeon-core\.js"><\/script>/);
        assert.match(page, /stats = withBuffs\(baseStats\(outfit, gear\(\)\), runBuffs\);/, "your outfit, then your Keep gear on top, your level, then the shop's tonics");
        assert.match(page, /const baseStats = \(o, g\) => D\.heroStats\(D\.gearStats\(D\.statsOf\(o, cls\(\)\), g\), hero\(\)\.lv, alloc\(\)\);/, "your class, your outfit, your gear, then your skill points");
        assert.ok(!/D\.gearStats\(D\.statsOf\(/.test(page.replace("const baseStats = (o, g) => D.heroStats(D.gearStats(D.statsOf(o, cls()), g), hero().lv, alloc());", "")), "every stat sum goes through baseStats (so your class and points count everywhere)");
        assert.match(page, /M = D\.regionMap\(road\);/);
        assert.match(page, /M\.props\.forEach\(o => \{ const p = W2\(o\.x, o\.y\), P = D\.PROPS\[o\.kind\]; G\.enemies\.push\(\{ prop: true, kind: o\.kind,/, "📦 the road's crates and barrels");
        assert.match(page, /G\.things\.push\(\{ kind: "fire", x: camp\.x, y: camp\.y, benches: true \}, \{ kind: "merchant", x: camp\.x \+ 40, y: camp\.y - 4 \}\);/, "🔥 a camp fire by the gate, 🧙 a merchant beside it");
        assert.match(page, /z = D\.zoneAt\(G\.wild\.road, G\.player\.y - G\.wild\.oy\)/);
        assert.match(page, /D\.rollDrop\(e\.type, rnd, stats\.luck\)/);
        assert.match(page, /D\.rollProp\(rnd, stats\.luck\)/);
        assert.match(page, /D\.rollBoss\(rnd, stats\.luck\)/);
        assert.match(page, /if \(G\.time - \(p\.lastAtk \|\| -99\) > D\.LOOT\.manaRegenDelay\) p\.mana = Math\.min\(p\.maxMana, p\.mana \+ D\.LOOT\.manaRegen \* dt\);/, "mana refills only once you stop attacking");
        ["D.chapterStage", "D.dailyStage", "D.endlessFloor", "D.starsFor", "D.wildsMap"].forEach(f => assert.ok(!page.includes(f), `no ${f} — the dungeon's gone`));
    });
    test("progress is per player; names in a conversation are escaped; it says plainly it's an early version", () => {
        assert.match(page, /const SAVE_KEY = \(\) => "kih_keep_v2:" \+ uid;/, "v2: the class game — a fresh start");
        assert.match(page, /box\.innerHTML = `<b>\$\{esc\(who\)\}<\/b><p>\$\{esc\(text\)\}<\/p>/);
        assert.match(page, /<div class="tag demo" id="demoTag">🧪 Demo — still being built<\/div>/, "🧪 always on screen: it's a demo");
        assert.match(page, /<p class="demo-note">🧪 <b>This is a demo<\/b> — The Keep is still being built/, "…and the ☰ menu says so");
        assert.match(page, /🧪 This is a demo — The Keep is still being built\. What you find stays in The Keep; 🏆 achievements will bring rewards to your account\./);
    });
    test("🏘️ it opens in Hearthmoor: four gates, the shop, the wardrobe, your house, the Elder — each asks ✅ Yes / No", () => {
        assert.match(page, /makeHeroImg\(\); startLobby\(\); loadMe\(\);/);
        const st = between("const STATIONS = [", "];");
        assert.deepEqual([...st.matchAll(/\{ id: "(\w+)", (?:road: "(\w+)"|icon)/g)].map(m => m[1]), ["north", "south", "west", "east", "shop", "wardrobe", "house", "elder"]);
        [...st.matchAll(/\{ id: "(\w+)", road: "(\w+)"/g)].forEach(m => assert.equal(m[1], m[2], "a gate leads to its own road"));
        assert.match(page, /<button type="button" class="sel" id="promptYes" data-v="yes">✅ Yes<\/button><button type="button" id="promptNo" data-v="no">✖ No<\/button><\/div><small><kbd>←<\/kbd> <kbd>→<\/kbd> choose · <kbd>Space<\/kbd> picks · or tap ⚔️<\/small>/);
        assert.match(page, /if \(\["ArrowLeft", "ArrowRight", "KeyA", "KeyD"\]\.includes\(code\)\) \{ if \(!e\.repeat\) setSel\(G\.promptSel === "no" \? "yes" : "no"\);/, "← → switch Yes / No");
        assert.match(page, /if \(code === "Enter" \|\| \(\(code === "Space" \|\| code === "KeyE"\) && promptSafe\(\)\)\) \{ if \(!e\.repeat\) confirmPrompt\(\);/, "Enter picks; Space too — unless something's attacking you");
        assert.match(page, /const promptSafe = \(\) => \(near && near\.kind === "exit"\) \|\|/, "the gate home always works");
        assert.match(page, /\$\("promptText"\)\.textContent = promptFor\(t\)/, "the question is text, never markup");
    });
    test("📜 the story: the Elder tells it the first time; a road's barred till the one before is cleared", () => {
        assert.match(page, /if \(!story\(\)\.seen\.intro && cls\(\)\) \{[^\n]*\n\s*const intro = \(\) => \{ if \(!me\.loaded \|\| !cls\(\)\) return setTimeout\(intro, 200\); if \(!story\(\)\.seen\.intro && G && plan\.mode === "lobby" && \$\("sheet"\)\.hidden\) \{ story\(\)\.seen\.intro = true; writeSave\(save\); storyTalk\(STORY1\.intro\); \} \};\s*setTimeout\(intro, 700\);/);
        assert.match(page, /const roadOpen = \(road\) => D\.roadOpen\(story\(\)\.cleared, road\);/);
        assert.match(between("function joinRoad(road) {", "function playRoad"), /if \(!roadOpen\(road\)\) \{ [^\n]*return openSheet\(/, "barred: it says so, and you can't set out");
        assert.match(page, /if \(st && st\.road\) return joinRoad\(st\.road\);/);
    });
    test("👑 each road's boss waits in its lair: walk in and the fight's on, run off and it falls back; beat it and the story moves on (once)", () => {
        assert.match(page, /if \(!G\.boss && !G\.lairDone && d < lair\.r \* 0\.7\) startBoss\(lair\);/);
        assert.match(page, /const BOSS_LEASH = 190;/);
        assert.match(page, /if \(G\.boss && d > lair\.r \+ BOSS_LEASH\) \{ \/\/ ran off: it falls back to its lair, healed/);
        // 🚧 its range is drawn on the ground while it's awake (and you're warned near the edge)
        const lairDraw = between('if (t.kind === "lair") {', "return;\n        }");
        assert.match(lairDraw, /if \(G\.boss\) \{ \/\/ 🚧 its range[^\n]*\n\s*const R2 = t\.r \+ BOSS_LEASH,/);
        assert.match(lairDraw, /\[pa, pa \+ Math\.PI\]\.forEach\(a => drawLabel\("🚧 Boss range — past here it falls back"/, "labelled where you'd cross it (always on screen)");
        assert.match(page, /if \(vis\(t, t\.kind === "lair" && G\.boss \? t\.r \+ BOSS_LEASH \+ 20 : 90\)\) drawThing\(t\);/, "the ring's drawn even when the lair's off screen");
        assert.match(page, /else if \(G\.boss && d > lair\.r \+ BOSS_LEASH - 70 && G\.time - \(G\.leashT \|\| -9\) > 3\) \{ G\.leashT = G\.time; toast\(`🚧 Leaving the boss's ring/);
        const down = between("function bossDown(b) {", "function bossThink");
        assert.match(down, /const road = G\.wild\.road, first = !story\(\)\.cleared\[road\];\s*story\(\)\.cleared\[road\] = true; writeSave\(save\);/);
        assert.match(down, /if \(first\) setTimeout\(\(\) => \{ if \(G && !G\.over\) storyTalk\(STORY1\.beats\[road\]\.after, road === "north" \? \(\) => \{ storyTalk\(STORY1\.end\); setTimeout\(claimStory1, 2500\); \} : null\); \}, 1300\);/, "the clue — and after the north road, the end (and 🛡️ its reward)");
    });
    test("🏠 your house: the furnace fuses, the bed heals, the door goes back out — no chest (what was in it is in your bag)", () => {
        const os = between("function openStation(id) {", "\n    }\n");
        assert.match(os, /if \(id === "house"\) return startRun\(\{ mode: "house"/);
        assert.match(os, /if \(id === "furnace"\) return openPanel\("fusion"\);/);
        assert.doesNotMatch(page, /"storage"|function chest\(|renderStorage/, "the chest's gone");
        assert.match(page, /if \(save\.chest && Array\.isArray\(save\.chest\.items\)\) D\.cleanBag\(save\.chest, D\.CHEST\.slots\)\.items\.forEach\(x => D\.bagAdd\(save\.inv, x\.id, x\.n, D\.isGear\(x\.id\) \? x : undefined\)\);\s*delete save\.chest;/, "what was in it: into your bag");
        assert.match(os, /if \(id === "bed"\) \{ const p = G\.player; p\.hp = p\.maxHp; p\.mana = p\.maxMana;/);
        assert.match(os, /if \(id === "door"\) return startLobby\("house"\);/);
        assert.match(page, /const cells = Array\.from\(\{ length: Math\.max\(15, Math\.ceil\(\(b\.items\.length \+ 1\) \/ 5\) \* 5\) \}/, "🎒 the bag draws what's in it and a row to spare (not 100,000 boxes)");
    });
    test("🛒 the shop and 🪞 the wardrobe are your account's: the Store's prices, bought and worn through the server", () => {
        assert.match(page, /const r = await window\.AppState\.buyItem\(id, deal\);/);
        assert.match(page, /const r = await window\.AppState\.saveOutfit\(next\);/);
        assert.match(page, /const t = thing\(id\), day = sgtDay\(\), deal = P\.dealPrice\(id, day\), price = deal \|\| P\.buyPrice\(id\);/);
        assert.match(page, /const wearing = \(slot, id\) => C\.cleanOutfit\(\{ base: outfit\.base, wear: \{ \.\.\.outfit\.wear, \[slot\]: id \|\| undefined \} \}, me\.items\);/, "only what you own");
    });
    test("💰 the Sell tab: only what's in your Keep bag, for 🔶 — never the Store's things, never ✨", () => {
        assert.match(page, /if \(shopTab === "sell"\) \{ \/\/ what's in your bag, and what the shop pays for one\s*const b = inv\(\), ids = \[\.\.\.new Set\(b\.items\.filter\(x => !D\.isGear\(x\.id\)\)\.map\(x => x\.id\)\)\];/);
        assert.match(page, /if \(x && D\.isGear\(x\.id\)\) \{ bag\.items\.splice\(\+b\.dataset\.sellbi, 1\); save\.gold = gold\(\) \+ D\.sellPrice\(x\.id, x\.lv\);/, "a piece of gear: sold at its level");
        assert.match(page, /if \(shopTab !== "sell"\) shopTab = "supplies";\s*const tabs = \[\["supplies", "🧪 Supplies"\], \["sell", "💰 Sell"\]\];/, "the shop: supplies and selling (the Store's things are in the wardrobe)");
        assert.match(page, /if \(D\.bagTake\(inv\(\), id, n\)\) \{ save\.gold = gold\(\) \+ D\.sellPrice\(id\) \* n; writeSave\(save\);/, "paid only for what came out of the bag");
    });
    test("🧪 supplies cost 🔶 shards, never ✨, and sell back for less; the fountain gives back fewer shards than it takes", () => {
        assert.match(page, /save\.gold = gold\(\) \+ Math\.max\(0, G\.loot\.gold\); writeSave\(save\);/, "the shards you find are kept");
        const sup = [...page.matchAll(/\{ id: "(\w+)", icon: "[^"]+", name: "[^"]+", desc: "[^"]+", price: (\d+)/g)].map(m => [m[1], +m[2]]);
        assert.deepEqual(sup.map(x => x[0]), ["hpPot", "mpPot", "might", "iron", "swift", "lucky"]);
        sup.forEach(([id, p]) => { assert.ok(p >= 20 && p <= 100, id); if (D.ITEMS[id]) assert.ok(D.sellPrice(id) < p, `${id}: buy ${p}, sell ${D.sellPrice(id)} — no money machine`); });
        const wishes = [...page.matchAll(/\{ p: ([\d.]+)(?:, gold: (\d+))?/g)].map(m => [+m[1], +(m[2] || 0)]);
        assert.ok(Math.abs(wishes.reduce((a, w) => a + w[0], 0) - 1) < 1e-9, "the chances add up to 1");
        assert.ok(wishes.reduce((a, w) => a + w[0] * w[1], 0) < 10, "a 10 🔶 toss gives back less than 10 🔶 on average");
        assert.doesNotMatch(between("function tossCoin", "// 🧭 the guide"), /stardust|AppState/, "the fountain never touches ✨ or your account");
    });
    test("🔶 the Keep's money is shards — never a coin that looks like the app's 🪙", () => {
        assert.ok(!page.includes("🟡"), "no 🟡 coins anywhere");
        assert.match(page, /if \(k\.kind === "gold"\) return shard\(k\.x, k\.y \+ bob, 3\.4\);/, "a shard on the floor is drawn as one");
        assert.match(page, /🔶 Shards are the Keep's own money \(not the app's 🪙 tokens\)/);
    });
    test("a weapon is shown side by side with yours before you equip it (bought, or off the floor)", () => {
        assert.match(page, /if \(t\.kind === "weapon"\) return offerWeapon\(t, "floor"\);/);
        assert.match(page, /offerWeapon\(pk, "bought"\);/);
        assert.match(page, /\$\{weaponCard\(G\.weapon, "Yours now", null, false\)\}\$\{weaponCard\(pickup\.weapon, "New", G\.weapon, true\)\}/);
    });
    test("🎒 the bag's on B and the 🎒 button; what you find goes in it (a potion on the ground is drunk, if you need it — else it stays)", () => {
        assert.match(page, /if \(e\.code === "KeyB" && running && !paused && !e\.repeat\) openPanel\("bag"\);/);
        assert.match(page, /<button type="button" class="hud-btn" id="bagBtn"/);
        assert.match(page, /D\.rollMats\(e\.type, rnd, stats\.luck\)\.forEach\(id => dropAt\(e\.x, e\.y, \{ kind: "mat", id \}\)\)/);
        assert.match(page, /it\.kind === "potion" \? potionSvg\(it\.color, sz\)/, "potions are drawn as bottles");
        assert.match(page, /if \(\(k\.kind === "potion" \|\| k\.kind === "manaPotion"\) && !needsPotion\(k\.kind\)\) continue; \/\/ \(full: it stays on the ground for later\)/, "full HP (or mana): it stays there");
        assert.match(page, /else if \(\(k\.kind === "potion" \|\| k\.kind === "manaPotion"\) && needsPotion\(k\.kind\)\) \{ if \(k\.kind === "potion"\) heal\(D\.LOOT\.potionHeal\); else refill\(D\.LOOT\.manaPotion\);/, "drunk at once");
        assert.match(page, /D\.rollMats\(e\.kind, rnd, stats\.luck\)\.forEach\(id => dropAt\(e\.x, e\.y, \{ kind: "mat", id \}\)\); return; \}/, "🪵 a broken crate or barrel leaves wood");
    });
    test("🔥 the furnace (fairer): the chance always shows, a failure costs only ONE thing, and every miss adds +10% to that recipe", () => {
        assert.match(page, /if \(b\.id === "fuseGo"\) return askFuse\(\);/, "🔥 Fuse asks first");
        assert.match(page, /\[\{ label: "🔥 Fuse", main: true, id: "fuseSure", go: \(\) => \{ closeSheet\(\); doFuse\(\); \} \}, NOT_NOW\]/);
        assert.match(page, /<div class="warn-box">⚠️ <b>Fusing can fail<\/b> — the chance always shows first\. A failure costs only <b>one<\/b> of the two/, "always said up front");
        const rf = between("function renderFusion() {", "function recipeRow");
        assert.match(rf, /chance = rec \? Math\.round\(D\.fuseChance\(rec, D\.levelBonus\(\.\.\.fLvs\(\)\), fails\) \* 100\) : 0;/, "the chance for any real mix — known or not");
        assert.match(rf, /\$\{shown \? `📜 \$\{esc\(out\.name\)\}` : "❔ Something new"\} · ✨ <b>\$\{chance\}%<\/b> chance/);
        assert.match(rf, /\(!rec \? `<p class="chance">🪨 These two don't go together — nothing would come out/, "a pair that makes nothing says so — and has no 🔥 Fuse");
        assert.match(between("function askFuse() {", "function doFuse"), /if \(!rec\) return;/);
        const df = between("function doFuse() {", "// 📖 the collection");
        assert.match(df, /const ea = take\(a\), ec = take\(c\);\s*fuseA = fuseB = null;/, "both taken, the furnace emptied");
        assert.match(df, /const res = D\.fuse\(ea\.id, ec\.id, fuseRoll, D\.levelBonus\(\.\.\.lvs\), failsOf\(rec\)\);/);
        assert.match(df, /const li = D\.failLoses\(ea, ec\);\s*const after = !res\.ok \|\| res\.junk \? \[ea, ec\]\.map\(\(e, i\) => \{\s*if \(i !== li\) \{ D\.bagAdd\(b, e\.id, 1, D\.isGear\(e\.id\) \? e : undefined\); return \[e, "kept"\]; \}\s*const back = D\.afterFail\(e\); if \(back\) D\.bagAdd\(b, back\.id, 1, back\);/, "a failure: the one worth less goes, the other comes back");
        assert.match(df, /if \(rec\) \{ if \(res\.ok && !res\.junk\) delete fuseFails\(\)\[rec\[2\]\]; else fuseFails\(\)\[rec\[2\]\] = failsOf\(rec\) \+ 1; \}/, "a miss counts; a success starts it over");
        assert.match(df, /const newLv = res\.ok && !res\.junk && D\.isGear\(res\.out\) \? D\.startLevel\(res\.out, lvs\) : 1;/, "made gear starts at half the best level in");
        assert.match(df, /if \(res\.ok\) gainItem\(res\.out, 1, \{ lv: newLv \}\); else writeSave\(save\);/);
    });
    test("⬆️ what you beat grows the gear you wear; 📜 a recipe on the ground teaches one; every potion drinks itself", () => {
        assert.match(between("function killEnemy(e) {", "function dropAt"), /const xp = e\.boss \? D\.LEVELS\.xp\.boss : e\.elite \? D\.LEVELS\.xp\.elite : D\.LEVELS\.xp\.enemy;\s*gearXp\(xp\); heroGain\(xp\);[^\n]*\n\s*if \(e\.boss\) return bossDown\(e\);/);
        assert.match(page, /worn\.forEach\(e => \{ if \(D\.addXp\(e, n\)\) up = e; \}\);\s*writeSave\(save\);/);
        assert.match(page, /else if \(k\.kind === "recipe"\) \{ [^}]*learnRecipe\(\); \}/);
        assert.match(page, /const id = D\.recipeToLearn\(Object\.fromEntries\(D\.RECIPES\.map\(r => \[r\[2\], known\(r\[2\]\)\]\)\), rnd\);/);
        assert.match(page, /function potFor\(k\) \{ const b = inv\(\); return Object\.keys\(D\.ITEMS\)\.filter\(id => D\.ITEMS\[id\]\.kind === "potion" && D\.ITEMS\[id\]\[k\] && D\.bagCount\(b, id\)\)/);
        assert.match(page, /stats = withBuffs\(baseStats\(outfit, gear\(\)\), \(G && G\.buffs\) \|\| \[\]\);\s*if \(!G \|\| !plan\) return;\s*const p = G\.player, home = plan\.mode === "lobby" \|\| plan\.mode === "house";/, "a level-up mid-run keeps your elixirs (and your HP as it is)");
        assert.match(page, /const intro = \(\) => \{ if \(!me\.loaded \|\| !cls\(\)\) return setTimeout\(intro, 200\); if \(!story\(\)\.seen\.intro && /, "the intro waits for your account and your class (or it's remembered in the guest's save)");
        // 🪙 for a new find is gone (2026-12): rewards for your account come from achievements only
        assert.ok(!/payFinds|keepFinds|FIND_TOKENS|coined\(\)/.test(page), "nothing in The Keep pays out per find");
        assert.match(page, /emoji\(t\.open \? "📭" : "🧰"/, "an opened crate is an empty box, not a 🪙");
        assert.ok(!/emoji\(t\.open \? "🪙"/.test(page));
        assert.match(page, /me\.signedIn = true;\s*await cloudMerge\(A\);/);
        assert.match(page, /const hero = \(\) => \(save\.hero = D\.heroEntry\(save\.hero\)\);/, "⭐ your level, kept in your save");
        assert.match(page, /const h = hero\(\), was = h\.lv, ups = D\.heroXp\(h, n\);\s*writeSave\(save\);\s*if \(!ups\) return;\s*sfx\("level", 0\);\s*refreshStats\(\);\s*if \(G && G\.player\) \{ const p = G\.player; p\.hp = p\.maxHp; p\.mana = p\.maxMana;/, "a level up: your stats again, fully healed");
        assert.match(page, /<i id="xpFill"><\/i><\/div><span id="lvText"><\/span>/);
        assert.match(page, /hudSet\("lvText", "t", `⭐ Lv \$\{h\.lv\}\$\{D\.pointsLeft\(alloc\(\), h\.lv\) \? " · " \+ D\.pointsLeft\(alloc\(\), h\.lv\) \+ " pts" : ""\}`\);/, "⭐ Lv 5 · 12 pts — points waiting");
        assert.match(page, /<div class="hero-lv" id="heroLv" data-p="skills">⭐ Lv \$\{hero\(\)\.lv\}/);
        assert.match(page, /if \(weaponToo \|\| home\) G\.weapon = heldWeapon\(\);/, "gear put on (or taken off) in the city or house is in your hand at once (or the weapon you found)");
    });
    test("🪞 the wardrobe sells the Store's things too: sorted by any stat, filtered, ✨ your best overall or for one stat", () => {
        assert.match(page, /const buy = C\.WEARABLE\.filter\(id => \{ const w = C\.wearOf\(id\); return w && w\.slot === sl && !ownsIt\(id\) && P\.buyPrice\(id\) && C\.thingOf\(id\); \}\);/);
        assert.match(page, /return `<button type="button" class="opt buyable" data-buy="\$\{o\}">/, "what you don't own: tap to buy");
        assert.deepEqual([...between("const WARD_SORTS = [", "];").matchAll(/\["(\w+)", "/g)].map(m => m[1]), ["overall", "attack", "def", "hp", "speed", "luck", "mana", "crit"]);
        assert.match(page, /const sc = scoreBy\(wardSort\), val = new Map\(list\.map\(id => \[id, sc\(statsWith\(tryOn\(sl, id\)\)\)\]\)\);/);
        assert.match(page, /if \(b\.dataset\.best\) return askBest\(b\.dataset\.best\);/);
        assert.match(page, /const tryOn = \(sl, id\) => C\.cleanOutfit\(\{ base: outfit\.base, wear: \{ \.\.\.outfit\.wear, \[sl\]: id \|\| undefined \} \}, id \? \[\.\.\.me\.items, id\] : me\.items\);/);
        assert.match(between("function bestOutfit(mode) {", "function askBest"), /C\.forSlot\(sl, me\.items\)/, "your best: only from what you own");
        assert.match(page, /\.chips \{ display: flex; flex-wrap: wrap;/, "chips wrap (a row that scrolls sideways can't be scrolled with a mouse)");
    });
    test("❔ what you don't know stays a secret: the furnace won't say what comes out, the collection shows ???", () => {
        assert.match(page, /const known = \(id\) => !!seen\(\)\[id\] \|\| !!recipesKnown\(\)\[id\];/, "known: had it, or found its 📜 recipe");
        assert.match(page, /shown = rec && known\(rec\[2\]\);/, "the furnace names it only once you know it");
        assert.match(page, /"❔ Something new"/, "an unknown mix: its chance, never its name");
        assert.match(page, /const mine = D\.RECIPES\.filter\(r => known\(r\[2\]\)\)/, "📜 your recipes: only the ones you know");
        assert.match(page, /if \(!known\(id\)\) return `<div class="recipe unseen"><span class="pic2" style="font-size:1\.4rem">❔<\/span><span class="eq"><b>\?\?\?<\/b><br>📍 \?\?\?<\/span><\/div>`;/);
    });
    test("💀 fall on a road and you keep half of this trip's finds — only what this trip found can go", () => {
        assert.match(page, /if \(plan\.mode === "wilds" && !won\) Object\.entries\(G\.trip \|\| \{\}\)\.forEach\(\(\[id, n\]\) => \{\s*const k = Math\.min\(D\.deathLoss\(n\), D\.bagCount\(inv\(\), id\)\);\s*if \(k && D\.bagTake\(inv\(\), id, k\)\) lost\.push\(\[id, k\]\);\s*if \(n - k > 0\) kept\.push\(\[id, n - k\]\);/);
        assert.match(page, /you keep half of what you found<\/p>/);
        assert.match(page, /"🚪 Give up \(lose half of what you found\)"/);
        assert.match(page, /if \(got && G && G\.trip && it\.kind === "mat"\) G\.trip\[id\] = \(G\.trip\[id\] \|\| 0\) \+ got;/);
    });
    test("🕷️ a shot starts from you and counts all along its step: a spider right on top of you gets hit", () => {
        assert.match(page, /G\.shots\.push\(\{ from: "p", x: p\.x, y: p\.y, vx: Math\.cos\(a\) \* sp, vy: Math\.sin\(a\) \* sp,/, "from you — not 8 px ahead (past a spider that's on you)");
        assert.match(page, /const ox = s\.x, oy = s\.y;[^\n]*\n\s*s\.x \+= s\.vx \* dt; s\.y \+= s\.vy \* dt;/);
        assert.match(page, /if \(segDist\(e\.x, e\.y, ox, oy, s\.x, s\.y\) < e\.r \+ s\.r\) \{ s\.hits\.add\(e\);/, "anything it passed through this step");
    });
    test("🌊 a pond: you walk round it, but shots fly over it (both ways)", () => {
        assert.match(page, /const solidAt = \(px, py, shot\) => \{/);
        assert.match(page, /if \(G\.solids\) for \(const b of G\.solids\) if \(!\(shot && b\.low\) && px >= b\.x0/);
        assert.match(page, /solid\(p\.x - o\.w \/ 2, p\.y - o\.h \/ 2, p\.x \+ o\.w \/ 2, p\.y \+ o\.h \/ 2, o\.kind === "pond"\);/, "only ponds are low — walls still stop shots");
        assert.match(page, /if \(s\.kind !== "hammer" && solidAt\(s\.x, s\.y, true\)\)/);
    });
    test("🧱 a road's walls are drawn as stone (never like a 📦 crate); a picked herb leaves nothing behind", () => {
        assert.match(page, /if \(t\.kind === "ruin"\) return drawRuin\(t\);/);
        assert.match(page, /const RUIN_STONE = \{ south: /);
        assert.doesNotMatch(between("function drawRuin(t) {", "function drawPickup"), /#7a5a3a|#9a6a34/, "none of a crate's wood browns");
        assert.match(page, /if \(!t\.grown\) return; \/\/ picked: nothing left behind/);
    });
    test("⚔️ a weapon you find (or buy from the merchant) is yours: kept at home and out again, until you put it away", () => {
        assert.match(page, /const foundWeapon = \(\) => \(save\.found && Object\.prototype\.hasOwnProperty\.call\(D\.WEAPONS, save\.found\) && save\.found !== stats\.weapon \? save\.found : null\);/);
        assert.match(page, /const heldWeapon = \(\) => foundWeapon\(\) \|\| stats\.weapon;/);
        assert.match(page, /weapon: heldWeapon\(\), buffs: runBuffs,/, "every trip starts with it in your hands");
        assert.match(page, /save\.found = G\.weapon === stats\.weapon \? null : G\.weapon; writeSave\(save\);/, "equipping one saves it");
        assert.match(page, /\+ foundRow\(\)\s*\+ `<button type="button" class="ghost-btn" data-p="skills"[^\n]*\n\s*\+ `<div class="gear-row">/, "your bag shows it (and ⭐ Skills under it)");
        assert.match(page, /if \(b\.dataset\.p === "putaway"\) return askPutAway\(\);/);
        assert.match(between("function askPutAway() {", "const statLines"), /go: \(\) => \{ save\.found = null; writeSave\(save\); if \(G\) G\.weapon = stats\.weapon;/);
    });
    test("🔷 out of mana: back to your own weapon (if you can still pay for it), the sling only after that", () => {
        const f = between("function fire() {", "function explode");
        assert.match(f, /const own = D\.WEAPONS\[stats\.weapon\] \|\| D\.WEAPONS\.sling;\s*w = own !== w && \(own\.mana \|\| 0\) <= p\.mana \? own : D\.WEAPONS\.sling;/);
        assert.match(f, /\}\s*p\.mana -= w\.mana \|\| 0;/, "whatever it fires with, it pays for");
    });
    test("🧙 the merchant takes all your 🔶 — this trip's first, then your pouch", () => {
        assert.match(page, /const shardsAll = \(\) => Math\.max\(0, G\.loot\.gold\) \+ gold\(\);/);
        assert.match(between("function spendShards(n) {", "function openMerchant"), /G\.loot\.gold -= trip;\s*if \(n > trip\) \{ save\.gold = gold\(\) - \(n - trip\); writeSave\(save\);/);
        assert.match(page, /if \(!price \|\| shardsAll\(\) < price\) return;\s*spendShards\(price\);/);
    });
    test("❤️ a hit that would finish you: a health potion goes down first", () => {
        const h = between("function hurtPlayer(dmg, ignoreInv) {", "function fire");
        assert.match(h, /if \(plan\.mode === "wilds"\) for \(let i = 0; i < 4 && p\.hp - d <= 0; i\+\+\) \{ const k = potFor\("heal"\); if \(!k\) break; drink\(k\); \}\s*p\.hp -= d;/);
    });
    test("🏘️ Head home: a button once the road's boss is down, and ☰ whenever nothing's after you — you keep everything", () => {
        assert.match(page, /const homeOk = \(\) => !!G && !!plan && plan\.mode === "wilds" && !G\.over && !G\.boss && !G\.enemies\.some\(e => !e\.dead && !e\.prop && \(!e\.wild \|\| e\.angry\)\);/);
        assert.match(page, /\$\("homeBtn"\)\.addEventListener\("click", \(\) => \{ if \(running && !paused && homeOk\(\)\) endRun\(true\); \}\);/);
        assert.match(page, /const showHome = !!G\.lairDone && homeOk\(\);/);
        assert.match(page, /if \(plan\.mode === "wilds" && homeOk\(\)\) btns\.push\(\["ghost", "🏘️ Head home \(keep everything you found\)"/);
    });
    test("🎵🔔 its own music (town, road, boss) and fight sounds — through the app's music.js and its settings", () => {
        assert.match(page, /tune\(home \? "keepTown" : "keepRoad"\);/);
        assert.match(page, /tune\("keepBoss"\); sfx\("roar", 0\);/);
        ["swing", "shoot", "throw", "hit", "kill", "boom", "hurt", "coin", "pickup", "potion", "level"].forEach(n => assert.ok(page.includes(`"${n}"`) && Object.prototype.hasOwnProperty.call(require("../music.js").SFX, n), n));
        assert.match(page, /if \(t - \(sfxLast\[name\] \|\| 0\) < \(gap == null \? 60 : gap\)\) return;/, "a fast weapon doesn't drown everything out");
        assert.match(read("index.html"), /if \(window\.KihMusic && KihMusic\.gameSong\) KihMusic\.gameSong\(null\);/, "its tune stops when it closes");
    });
    test("🧊 no stall the first time you open the bag, wardrobe or shop: they're drawn once early, out of sight", () => {
        const w = between("function warmPanels() {", "function closePanel");
        assert.match(w, /scr\.style\.visibility = "hidden"; scr\.hidden = false;\s*try \{ panel = k; renderPanel\(\); void scr\.offsetHeight; \} catch \(e\) \{ \}\s*scr\.hidden = true; scr\.style\.visibility = ""; panel = was;/);
        assert.match(w, /if \(!scr\.hidden \|\| !G\) return setTimeout\(\(\) => one\(list\), 1500\);/, "never while a panel's open");
        assert.match(w, /one\(\["bag", "wardrobe", "shop"\]\);/);
        assert.match(page, /me\.loaded = true;\s*setTimeout\(warmPanels, 1200\);/);
    });
    test("⚔️ your weapon is in your hand — drawn (not an emoji floating beside you), resting, swinging, thrusting, aiming", () => {
        assert.match(page, /const bare = \{ \.\.\.outfit, wear: \{ \.\.\.\(outfit\.wear \|\| \{\}\), held: undefined, pet: undefined \} \};/, "the character's own held thing isn't drawn twice");
        assert.match(page, /if \(heroImg && heroImg\.complete\) ctx\.drawImage\(heroImg, -13, -16, 26, 31\.2\);\s*ctx\.restore\(\);\s*drawHeld\(p, bob\);/);
        assert.doesNotMatch(between("function drawPlayer() {", "function drawHeld"), /emoji\(w\.icon/, "no floating emoji weapon");
        const h = between("function drawHeld(p, bob) {", "const HELD_REST");
        assert.match(h, /const hx = p\.x \+ 5 \* f, hy = p\.y - 3 - bob;/, "the grip: the right fist");
        assert.match(h, /if \(w\.kind === "slash" && since < 0\.2\)/);
        assert.match(h, /else if \(w\.kind === "thrust" && since < 0\.22\)/);
        Object.keys(D.WEAPONS).forEach(id => assert.ok(new RegExp(`case "${id}"`).test(between("function weaponArt(w) {", "function drawProp")) || id === "sling", `${id} is drawn`));
        assert.match(page, /p\.lastAtk = G\.time; p\.lastW = w;/, "what it fired with (out of mana: your own)");
    });
    test("☁️ signed in, your progress is on your account: merged in when you arrive, sent up after a change and when you leave", () => {
        assert.match(page, /function writeSave\(s\) \{ try \{ s\.v = 2; s\.t = Date\.now\(\); localStorage\.setItem\(SAVE_KEY\(\), JSON\.stringify\(s\)\); \} catch \(e\) \{ \} cloudSoon\(\); \}/);
        assert.match(page, /function cloudSoon\(ms\) \{ if \(!me\.signedIn \|\| !cloudReady\) return;/, "a guest's stays on the device; nothing goes up before your account's has come in");
        const m = between("async function cloudMerge(A) {", "\n    }\n");
        assert.match(m, /save = D\.mergeSaves\(save, r\.save\);/);
        assert.match(m, /if \(r && r\.save && r\.save\.v === 2\) \{/, "an old game's save on the account isn't brought back in");
        assert.match(m, /if \(JSON\.stringify\(story\(\)\.cleared\) !== roadsWere && G && plan && plan\.mode === "lobby" && !G\.over\) startLobby\(\);/, "a road cleared elsewhere opens here at once");
        assert.match(m, /cloudReady = true; cloudSoon\(1500\);/);
        assert.match(page, /addEventListener\("visibilitychange", \(\) => \{ if \(document\.hidden\) cloudNow\(\); \}\);/);
        assert.match(read("appState.js"), /async function keepSave\(save\) \{ return callProgressApi\("keepSave", \{ save \}\); \}/);
    });
    test("❤️ a potion on the ground: picked up only if you're missing some HP (or mana) — and drunk at once; full, it stays there", () => {
        assert.match(page, /const needsPotion = \(kind\) => \{ const p = G\.player; return kind === "potion" \? p\.hp < p\.maxHp : p\.mana < p\.maxMana; \};/);
        assert.doesNotMatch(page, /if \(gainItem\(id\)\) fxText\(p\.x, p\.y - 20, `\+1 🧪/, "never into the bag from the ground");
        assert.match(page, /else if \(\(k\.kind === "potion" \|\| k\.kind === "manaPotion"\) && needsPotion\(k\.kind\)\) \{ if \(k\.kind === "potion"\) heal\(D\.LOOT\.potionHeal\); else refill\(D\.LOOT\.manaPotion\);/);
    });
    test("🔥 the furnace's empty slots say tap me; a recipe you can't make yet says what it needs", () => {
        assert.match(page, /button\.fslot:not\(\.full\) \{ border-color: #ffd24a;[^}]*animation: slotPulse/);
        assert.match(page, /<span class="ic">➕<\/span><small>Tap to pick<\/small>/);
        assert.match(page, /<p class="fuse-how">👇 Tap a ➕ to put something in — or tap one of your 📜 recipes below<\/p>/);
        assert.match(page, /if \(need\.length\) return toast\(`📜 \$\{esc\(D\.ITEMS\[r\[2\]\]\.name\)\} needs /);
        assert.match(page, /\.toast \{ position: absolute; z-index: 40;/, "a message shows over a panel");
        assert.match(page, /if \(!paused\) update\(dt\);\s*if \(toastT > 0\)/, "…and fades while it's open");
    });
    test("🧊 a frame never goes back in time, and one going wrong never stops the game (it froze after equipping)", () => {
        const l = between("function loop(ts) {", "const CONTROLS");
        assert.match(l, /if \(!running\) return;\s*raf = requestAnimationFrame\(loop\);/, "the next frame's asked for first");
        assert.match(l, /const dt = Math\.max\(0, Math\.min\(0\.033, \(ts - last\) \/ 1000 \|\| 0\)\); last = ts;/, "never a step back");
        assert.match(l, /try \{\s*if \(!paused\) update\(dt\);[\s\S]*draw\(\);\s*\} catch \(e\)/);
        assert.match(page, /cancelAnimationFrame\(raf\); raf = requestAnimationFrame\(loop\); \/\/ \(one loop/, "one loop at a time");
    });
    test("🎨 the Keep's own pictures: every material, the drops, chests, the camp — and its people dressed like you", () => {
        const art = between("const ART = {", "    // emoji drawn as a picture");
        const drawn = (n) => art.includes(`\n        ${n}(g) {`) || art.includes(`\r\n        ${n}(g) {`);
        Object.keys(D.ITEMS).filter(id => D.ITEMS[id].kind === "mat").forEach(id => assert.ok(drawn(id), `${id} has its own picture`));
        ["stardust", "heart", "token", "gift", "scroll", "chest", "chestOpen", "moneybag", "flame", "tent"].forEach(n => assert.ok(drawn(n), n));
        assert.match(page, /const who = NPC_FOR\[ch\]; if \(who && drawNpc\(who, x, y, size\)\) return;/, "a person: dressed");
        assert.match(page, /const art = ART_FOR\[ch\]; if \(art\) return drawArt\(art, x, y, size, rot\);/, "a thing: drawn");
        assert.match(page, /return itemArt\(k\.id, k\.x, k\.y \+ bob, 9\);/, "on the ground");
        assert.match(page, /itemArt\(t\.res, t\.x, t\.y - Math\.abs/, "growing on the roads");
        const npc = between("const NPC_LOOKS = {", "const NPC_FOR");
        for (const m of npc.matchAll(/wear: \{([^}]*)\}/g)) for (const [, id] of m[1].matchAll(/: "(\w+)"/g)) assert.ok(C.thingOf(id) && C.wearOf(id), `${id} is a real thing to wear`);
        assert.doesNotMatch(between("function artSprite(name, px) {", "function drawArt"), /fillText/, "drawn — not a letter from a font");
    });
    test("👹 every monster and boss is drawn (its own picture, facing you, walking, white when hit); ❤️ the camp's healing is marked", () => {
        const foes = between("const FOE_ART = {", "    // how tall each is drawn");
        const drawn = (n) => foes.includes(`\n        ${n}(g, f) {`) || foes.includes(`\r\n        ${n}(g, f) {`);
        [...Object.keys(D.ENEMIES), ...Object.keys(D.BOSSES)].forEach(n => { assert.ok(drawn(n), `${n} has its own picture`); assert.ok(new RegExp("const FOE_H = \\{[^}]*\\b" + n + ": \\d+").test(page), `${n}: how tall`); });
        assert.match(page, /if \(FOE_ART\[e\.type\]\) \{ \/\/ 👹 its picture/);
        assert.match(page, /drawFoe\(e\.type, e\.x, feet, h, Math\.cos\(e\.facing \|\| 0\) < 0 \? -1 : 1, frame, e\.flash > 0\);/);
        assert.match(page, /drawFoe\(b\.id, b\.x, b\.y \+ b\.r \* 0\.85, FOE_H\[b\.id\] \|\| 50, G\.player\.x < b\.x \? -1 : 1,/);
        assert.match(page, /if \(flash\) \{ g\.globalCompositeOperation = "source-atop";/, "the flash: a white copy");
        assert.match(page, /const HEAL_R = 36;/);
        assert.match(page, /if \(t\.kind === "fire" && d < HEAL_R\) \{/);
        assert.match(page, /drawLabel\(inside \? "❤️ Healing…" : "❤️ Rest here — heals you"/);
    });
    test("🧺 three traders walk Hearthmoor — what you trade with them stays in The Keep (your bag)", () => {
        ["peddler", "collector", "tinker"].forEach(t => assert.match(page, new RegExp(`trade: "${t}"`), t));
        assert.match(page, /if \(w\.trade && Math\.hypot\(p\.x - w\.x, p\.y - w\.y\) < 30\) w\.wait = Math\.max\(w\.wait, 0\.6\);/, "they stop for you");
        assert.match(page, /if \(t\.kind === "trader"\) return openTrader\(t\.trade\);/);
        const ta = between("function tradeAct(el) {", "\n    }\n");
        assert.match(ta, /if \(!gainItem\(x\.id, 1, D\.isGear\(x\.id\) \? \{ lv: 1 \} : undefined\)\) return; save\.gold = gold\(\) - x\.price; trades\(\)\.bought\[x\.id\] = true;/, "into the bag, paid in shards, once a day");
        assert.doesNotMatch(ta, /AppState/, "never your account");
    });
    test("🛡️ Story 1 done: the Warden's Crest on your account — the one thing from The Keep that leaves it", () => {
        assert.match(page, /storyTalk\(STORY1\.end\); setTimeout\(claimStory1, 2500\);/);
        const c = between("async function claimStory1() {", "async function cloudMerge");
        assert.match(c, /if \(!me\.signedIn \|\| claiming \|\| !story\(\)\.cleared\.north \|\| story\(\)\.rewarded/);
        assert.match(c, /await window\.AppState\.keepSave\(save\);[^\n]*\n\s*const r = await window\.AppState\.keepStoryReward\(1\);/, "its progress first, so the server can see it's done");
        assert.match(page, /setTimeout\(claimStory1, 2500\); \/\/ \(Story 1 done before/);
    });
    test("⏸ shows the controls", () => {
        ["<b>Move</b>", "<b>Attack</b>", "<b>Dash</b>", "<b>Use</b>", "<b>Bag</b>", "<b>Pause</b>", "WASD", "Space or J", "Shift or K", "← → to choose, Space or Enter to pick", "Esc"].forEach(t => assert.ok(page.includes(t), t));
        assert.match(page, /🎮 Controls<\/h2>\$\{CONTROLS\}/);
    });
    test("phones: a joystick, ⚔️ that aims for you, 💨 dash, ✋ use; keyboard too", () => {
        ["id=\"pad\"", "id=\"atkBtn\"", "id=\"dashBtn\"", "id=\"useBtn\"", "KeyW", "ArrowUp", "Space", "ShiftLeft", "KeyE"].forEach(s => assert.ok(page.includes(s), s));
    });
});

describe("🧙 who you are: a class, skill points, an ability (2026-12)", () => {
    const page = read("dungeon.html");
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("three classes, each its own stats, weapon, ability and home — a mage hits hard and breaks easily, a knight takes the hits, an assassin is quick and lucky", () => {
        assert.deepEqual(D.CLASS_IDS, ["mage", "knight", "assassin"]);
        D.CLASS_IDS.forEach(id => { const c = D.CLASSES[id];
            assert.ok(D.WEAPONS[c.weapon] && D.ABILITIES[c.ability] && c.home && c.blurb && c.tag, id);
            assert.deepEqual(Object.keys(c.base).sort(), Object.keys(D.BASE).sort(), `${id}: every stat`); });
        const s = Object.fromEntries(D.CLASS_IDS.map(id => [id, D.statsOf({}, id)]));
        assert.ok(s.mage.mana > s.knight.mana && s.mage.mana > s.assassin.mana && s.mage.dmg > s.knight.dmg, "the mage: mana and damage");
        assert.ok(s.knight.hp > 1.5 * s.mage.hp && s.knight.def > s.mage.def && s.knight.speed < s.assassin.speed, "the knight: HP and defense, slow");
        assert.ok(s.assassin.crit > s.knight.crit && s.assassin.speed > s.mage.speed && s.assassin.luck > s.mage.luck, "the assassin: crits, speed, luck");
        assert.deepEqual(D.CLASS_IDS.map(id => s[id].weapon), ["staff", "sword", "daggers"], "each starts with its own weapon");
        assert.equal(D.statsOf({ wear: { held: "blade" } }, "mage").weapon, "sword", "a weapon in your hand wins over your class's"); assert.equal(D.statsOf({ wear: { held: "compass" } }, "mage").weapon, "staff", "(a compass isn't one)");
        assert.deepEqual(D.statsOf({}, "nope"), D.statsOf({}), "no class (or a made-up one): the old base");
        assert.equal(D.statsOf({}, "__proto__").hp, D.BASE.hp);
    });
    test("⭐ every level gives 3 points; some stats take only so many; a saved spread is checked (never more than you have, never past a max)", () => {
        assert.equal(D.skillPoints(1), 0); assert.equal(D.skillPoints(5), 12); assert.equal(D.skillPoints(999), (D.HERO.cap - 1) * 3);
        assert.deepEqual(D.cleanAlloc({ hp: 2, luck: 3 }, 5), { hp: 2, luck: 3 });
        assert.deepEqual(D.cleanAlloc({ hp: 50 }, 5), { hp: 12 }, "no more than you have");
        assert.deepEqual(D.cleanAlloc({ luck: 99 }, 30), { luck: D.SKILL.max.luck }, "luck: only so many");
        assert.deepEqual(D.cleanAlloc({ hp: -3, mana: "x", dmg: 1.7, nope: 5, __proto__: { hp: 9 } }, 5), { dmg: 1 });
        assert.equal(D.pointsLeft({ hp: 2 }, 5), 10);
        const base = D.statsOf({}, "knight"), up = D.heroStats(base, 5, { hp: 2, def: 1 });
        assert.equal(up.hp, base.hp + 2 * D.SKILL.per.hp); assert.equal(up.def, base.def + D.SKILL.per.def);
        assert.equal(D.heroStats(base, 5, {}).hp, base.hp, "levels add nothing by themselves any more — you spend the points");
        assert.ok(D.SKILL.max.luck <= 10 && D.SKILL.max.crit && D.SKILL.max.def && D.SKILL.max.speed, "the stats that break the game when stacked are limited");
    });
    test("✨ each class's ability: a cost, a wait, what it does", () => {
        assert.deepEqual(D.CLASS_IDS.map(id => D.CLASSES[id].ability), ["fireball", "shieldWall", "shadowStep"]);
        Object.values(D.ABILITIES).forEach(A => assert.ok(A.mana > 0 && A.mana <= 25 && A.cd >= 4 && A.desc, A.name));
        assert.ok(D.ABILITIES.shieldWall.cut > 0 && D.ABILITIES.shieldWall.cut < 1);
    });
    test("the page: a prologue first (pick your class), points to spend, the ability button, 📱 turn your phone", () => {
        assert.match(page, /makeHeroImg\(\); startLobby\(\); loadMe\(\); prologueWhenReady\(\);/);
        assert.match(page, /const prologueWhenReady = \(\) => \{ if \(!me\.loaded\) return setTimeout\(prologueWhenReady, 200\); showPrologue\(\); \};/, "after your account's save is in (a class picked on another device counts)");
        assert.match(between("function showPrologue() {", "const prologueWhenReady"), /if \(cls\(\) \|\| !\$\("prologue"\)\.hidden\) return;/, "once: not when you've a class");
        assert.match(between("function showPrologue() {", "const prologueWhenReady"), /save\.cls = b\.dataset\.cls; save\.alloc = \{\}; writeSave\(save\);/);
        assert.match(page, /body\.in-prologue \.toast \{ display: none; \}/, "nothing pops up over the class cards");
        assert.match(page, /Begin as \$\{\/\^\[AEIOU\]\/\.test\(c\.name\) \? "an" : "a"\}/, "an Assassin");
        assert.match(page, /const cls = \(\) => \(save\.cls && Object\.prototype\.hasOwnProperty\.call\(D\.CLASSES, save\.cls\) \? save\.cls : null\);/);
        const sp = between("function spendPoint(k) {", "function respec()");
        assert.match(sp, /if \(D\.pointsLeft\(a, hero\(\)\.lv\) < 1\) return;/); assert.match(sp, /clean = D\.cleanAlloc\(next, hero\(\)\.lv\);/);
        assert.match(between("function respec() {", "function paintSkillHint"), /save\.gold = gold\(\) - RESPEC; save\.alloc = \{\};/, "a respec costs shards and gives every point back");
        assert.match(page, /if \(G\.skillCd > 0\) return;\s*if \(p\.mana < A\.mana\)/, "it waits, and needs the mana");
        assert.match(page, /\(G\.shieldT > 0 \? 1 - D\.ABILITIES\.shieldWall\.cut : 1\)/, "behind the Shield Wall: a quarter of the damage");
        assert.match(page, /@media \(orientation: portrait\) and \(pointer: coarse\) and \(max-width: 900px\) \{ \.rotate \{ display: flex; \} \}/);
        assert.match(page, /<b>Turn your phone sideways<\/b>/);
        assert.match(page, /#skillBtn \{ right: 178px;/, "left of the dash — clear of the weapon tag");
    });
    test("🕹️ the Games page's Keep card reads the same save as The Keep (and shows your class)", () => {
        const games = read("games.html"), key = page.match(/const SAVE_KEY = \(\) => "(kih_keep_v\d+:)" \+ uid;/)[1];
        assert.ok(games.includes(`localStorage.getItem("${key}" + keepUid)`), `games.html reads ${key}`);
        assert.ok(!/kih_keep_v1:/.test(games));
        assert.match(games, /cls: KEEP_CLASS\[s\.cls\] \|\| "" \};/);
        assert.match(games, /const KEEP_CLASS = Object\.assign\(Object\.create\(null\), \{ mage: "🔮 Mage", knight: "🛡️ Knight", assassin: "🗡️ Assassin" \}\);/);
    });
});
