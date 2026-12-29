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
    test("the bosses: Captain Rattlebones, Ashira, Kalidor, Shai-Khold — and each land's lesser and greater ones — each with its attacks and its look", () => {
        assert.deepEqual(Object.keys(D.BOSSES).filter(k => !D.BOSSES[k].quest).sort(), [...D.BOSS_ORDER, ...D.ROADS.flatMap(r => D.REGIONS[r].lesser)].sort());
        // 📜 (2026-12) the story's own bosses: tier 2, each calls its own kind (`summon`) and has its look
        Object.entries(D.BOSSES).filter(([, b]) => b.quest).forEach(([id, b]) => { assert.equal(b.tier, 2, id); assert.ok(D.ENEMIES[b.summon] && b.attacks.includes("summon"), id + " summons"); });
        D.ROADS.forEach(r => { const [a, b] = D.REGIONS[r].lesser; assert.deepEqual([D.bossTier(a), D.bossTier(b), D.bossTier(D.REGIONS[r].boss)], [1, 2, 3], r); });
        Object.entries(D.BOSSES).forEach(([id, b]) => { if (b.tier) assert.ok((D.ENEMIES[b.art] || (b.quest && b.art)) && b.size >= 36, `${id}: a giant ${b.art}`); }); // (the story's Wraith and Maren: drawings of their own)
        assert.ok(["boneVolley", "summonBones", "charge"].every(a => D.BOSSES.rattlebones.attacks.includes(a)));
        assert.ok(["summonSpiders", "poisonPuddles", "reflectAura"].every(a => D.BOSSES.ashira.attacks.includes(a)));
        assert.ok(["iceNeedles", "summonGuardians"].every(a => D.BOSSES.shaiKhold.attacks.includes(a)));
        assert.ok(["sandTraps", "hammerThrow", "spearLines"].every(a => D.BOSSES.kalidor.attacks.includes(a)));
        Object.values(D.BOSSES).forEach(b => { assert.ok(b.tier || D.THEMES[b.theme], b.name); assert.ok(b.hp > 0 && b.r > 0 && b.speed > 0 && b.attacks.length >= 3, b.name); });
        // 👑 stronger and stronger: each tier more than the last, in every land — and the story bosses much stronger than they were
        assert.ok(D.BOSS_POWER[1].hp < D.BOSS_POWER[2].hp && D.BOSS_POWER[2].hp < D.BOSS_POWER[3].hp && D.BOSS_POWER[1].dm < D.BOSS_POWER[2].dm && D.BOSS_POWER[2].dm < D.BOSS_POWER[3].dm);
        assert.ok(D.BOSS_POWER[3].hp >= 2 && D.BOSS_POWER[3].dm >= 1.8, "the story bosses: twice the HP they had, and much harder hits");
        D.ROADS.forEach(r => { const R = D.REGIONS[r], hp = (id) => D.BOSSES[id].hp * R.mult * D.BOSS_POWER[D.bossTier(id)].hp; assert.ok(hp(R.lesser[0]) < hp(R.lesser[1]) && hp(R.lesser[1]) < hp(R.boss), `${r}: lesser < greater < its own`); });
        D.ROADS.slice(1).forEach((r, i) => { const prev = D.REGIONS[D.ROADS[i]], R = D.REGIONS[r]; assert.ok(D.BOSSES[R.boss].hp * R.mult > D.BOSSES[prev.boss].hp * prev.mult, `${r}'s boss tougher than the one before`); });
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
        assert.ok(D.WILDS.pw >= 1500 && D.WILDS.ph >= 1400, "🗺️ bigger lands (room for three bosses each)");
        assert.ok(D.WILDS.pw <= (D.WILDS.w - 2) * 16 && D.WILDS.ph <= (D.WILDS.h - 2) * 16, "inside its walls");
    });
    test("every herb, ore, crate, pack — and the boss's lair — can be walked to from the gate; nothing in a rock; the lair's clear; no pack at the gate", () => {
        D.ROADS.forEach(r => {
            const m = D.regionMap(r), reach = walkFrom(m), R = D.REGIONS[r];
            m.nodes.forEach(n => { assert.ok(!D.blockedAt(m, n.x, n.y, 4), `${r}: ${n.kind} not in a rock`); assert.ok(reach(n), `${r}: ${n.kind} at ${Math.round(n.x)},${Math.round(n.y)} reachable`); });
            m.props.forEach(o => { assert.ok(D.PROPS[o.kind], o.kind); assert.ok(!D.blockedAt(m, o.x, o.y, 4) && reach(o), `${r}: a ${o.kind} you can get to`); });
            assert.ok(m.props.length >= 6 && m.props.some(o => o.kind === "crate") && m.props.some(o => o.kind === "barrel"), `${r}: crates and barrels to break`);
            m.packs.forEach(p => { assert.ok(reach(p), `${r}: pack reachable`); assert.ok(Math.hypot(p.x - m.gate.x, p.y - m.gate.y) >= 200, `${r}: no pack at the gate`); p.types.forEach(t => assert.ok(R.zones[p.zone].pool.includes(t), `${r}: ${t} belongs in its zone`)); });
            assert.equal(m.lairs.length, 3, `${r}: three lairs`);
            m.lairs.forEach(l => {
                assert.ok(reach(l) && reach({ x: l.x, y: l.y + l.r * 0.6 }), `${r}: ${l.boss}'s lair can be reached`);
                [...m.obstacles, ...m.nodes, ...m.props, ...m.packs].forEach(o => assert.ok(Math.hypot(o.x - l.x, o.y - l.y) > l.r, `${r}: nothing inside ${l.boss}'s lair`));
                assert.equal(D.zoneAt(r, l.y), R.zones[l.tier - 1], `${r}: ${l.boss} (tier ${l.tier}) in its zone`);
            });
            assert.deepEqual(m.lairs.map(l => l.boss).sort(), [R.boss, ...R.lesser].sort());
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
        assert.deepEqual(Object.keys(D.ENEMIES).filter(k => D.ENEMIES[k].carries).sort(), ["axeThrower", "bandit", "banditBow", "boneWarrior", "ironGuard", "lanternBow", "paleArcher", "spearthrower", "thug", "wrecker"], "the raiders, guards, bandits, the Red Lanterns, Saltmere's wreckers and the Pale King's archers carry things");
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

describe("🎲 gear rarity · 📜 recipes you find", () => {
    // (a sequence of rolls, for gearRoll: rarity first, then quality, then the bonus stat)
    const seq = (...xs) => { let i = 0; return () => xs[Math.min(i++, xs.length - 1)]; };
    test("every piece rolls its own rarity, centred on its kind's usual one — the same most often, rarer less and less", () => {
        assert.deepEqual(D.RARITY_ORDER, ["common", "uncommon", "rare", "epic", "legendary"]);
        const count = (id, luck, boost) => { const r = D.rng("rar:" + id + luck + boost), c = {}; for (let i = 0; i < 20000; i++) { const e = D.gearRoll(id, r, luck, boost); c[e.r] = (c[e.r] || 0) + 1; } return c; };
        const rare = count("ironMace", 0, 0); // (an iron mace is usually Rare)
        assert.ok(Math.abs(rare.rare / 20000 - 0.45 / 0.99) < 0.02, JSON.stringify(rare));
        assert.ok(rare.uncommon > rare.epic && rare.epic > rare.legendary && rare.common > rare.legendary, JSON.stringify(rare));
        assert.ok(rare.legendary / 20000 < 0.04, "Legendary from a Rare kind: rare (" + rare.legendary / 200 + "%)");
        const com = count("boneClub", 0, 0); // (Common: it can't go lower — the rest share it)
        assert.ok(Math.abs(com.common / 20000 - 0.45 / 0.6) < 0.02 && !com.legendary, "a shift past Common can't happen — it isn't piled onto Common: " + JSON.stringify(com));
        const leg = count("queenBow", 0, 0); // (Legendary: it can't go higher)
        assert.ok(leg.legendary > leg.epic && leg.epic > leg.rare && !leg.common && !leg.uncommon, JSON.stringify(leg));
        const lucky = count("ironMace", 60, 0), boosted = count("ironMace", 0, 1.2);
        assert.ok(lucky.epic + lucky.legendary > (rare.epic + rare.legendary) * 1.5, "🍀 luck: rarer more often");
        assert.ok(boosted.epic + boosted.legendary > (rare.epic + rare.legendary) * 1.8, "🔥 rarer things in the furnace: rarer out");
        assert.equal(D.gearRoll("bone", Math.random), null, "only gear rolls");
    });
    test("a roll: its rarity, a quality 0–100 and (from Rare up) a bonus stat for its slot", () => {
        assert.deepEqual(D.gearRoll("ironMace", seq(0.5, 0.999, 0)), { id: "ironMace", r: "rare", q: 100, b: "crit" });
        assert.deepEqual(D.gearRoll("ironMace", seq(0.05, 0)), { id: "ironMace", r: "common", q: 0 }, "a plain one: no bonus");
        assert.deepEqual(D.gearRoll("chainShirt", seq(0.999, 0.5, 0.999)), { id: "chainShirt", r: "legendary", q: 50, b: "mana" });
        Object.entries(D.BONUS_STATS).forEach(([slot, st]) => { assert.ok(D.GEAR_SLOTS.some(x => x.id === slot), slot); st.forEach(k => assert.ok(D.STAT_INFO[k], k)); });
        Object.entries(D.ITEMS).filter(([, it]) => it.kind === "gear").forEach(([id, it]) => assert.ok(D.RARITY_ORDER.includes(it.rarity), id));
    });
    test("its stats: the kind's own × its rarity × its quality — two of the same kind can be very different", () => {
        assert.deepEqual(D.gearAdd("ironMace"), { dmg: 20 }, "a plain id: its usual rarity at quality 50 — exactly its kind's own");
        assert.deepEqual(D.gearAdd({ id: "ironMace", r: "rare", q: 50 }), { dmg: 20 });
        Object.entries(D.ITEMS).filter(([, it]) => it.kind === "gear").forEach(([id, it]) => assert.deepEqual(D.gearAdd(id), { ...(it.add || {}) }, id + ": a usual one is just as it was made"));
        assert.deepEqual(D.gearAdd({ id: "boneClub", r: "uncommon", q: 50 }), Object.fromEntries(Object.entries(D.ITEMS.boneClub.add).map(([k, v]) => [k, v > 0 ? Math.max(1, Math.round(v * 0.8 / 0.6)) : v])), "rarer than its kind: stronger than usual");
        assert.deepEqual(D.gearAdd({ id: "ironMace", r: "common", q: 0 }), { dmg: 10 }, "0.6 × 0.85");
        assert.deepEqual(D.gearAdd({ id: "ironMace", r: "legendary", q: 100 }), { dmg: 39 }, "1.7 × 1.15");
        assert.deepEqual(D.gearAdd({ id: "ironMace", r: "epic", q: 100, b: "crit" }), { dmg: 30, crit: 2 }, "+ its bonus stat");
        assert.deepEqual(D.gearAdd({ id: "ironMace", r: "legendary", q: 100, b: "speed" }), { dmg: 39, speed: 7 }, "a bonus in its own units");
        const st = (e) => D.gearAdd(e).dmg, all = D.RARITY_ORDER.map(r => st({ id: "ironMace", r, q: 50 }));
        all.forEach((v, i) => { if (i) assert.ok(v > all[i - 1], "rarer: stronger"); });
        assert.ok(st({ id: "ironMace", r: "rare", q: 100 }) > st({ id: "ironMace", r: "rare", q: 0 }), "the same rarity: quality still counts");
        const minus = Object.entries(D.ITEMS).find(([, it]) => it.kind === "gear" && Object.values(it.add || {}).some(v => v < 0));
        if (minus) { const [id, it] = minus, k = Object.keys(it.add).find(k => it.add[k] < 0); assert.equal(D.gearAdd({ id, r: "legendary", q: 100 })[k], it.add[k], "a drawback isn't made bigger"); }
        assert.deepEqual(D.gearAdd({ id: "nope", r: "epic" }), {}); assert.deepEqual(D.gearAdd(null), {});
        const base = D.statsOf({ wear: {} });
        assert.equal(D.gearStats(base, { weapon: { id: "ironMace", r: "epic", q: 100 } }).dmg, base.dmg + 30);
        assert.equal(D.gearStats(base, { weapon: "ironMace" }).dmg, base.dmg + 20, "an old save's plain id still works");
        assert.equal(D.gearStats(base, { weapon: { id: "chainShirt", r: "epic" } }).dmg, base.dmg, "in the wrong slot: nothing");
    });
    test("an old save's levelled gear → its usual rarity, the higher it was the better its quality; odd values cleaned", () => {
        assert.deepEqual(D.gearEntry({ id: "ironMace", lv: 8, xp: 30 }), { id: "ironMace", r: "rare", q: 70 });
        assert.deepEqual(D.gearEntry({ id: "ironMace", lv: 99 }), { id: "ironMace", r: "rare", q: 100 });
        assert.deepEqual(D.gearEntry("boneClub"), { id: "boneClub", r: "common", q: 50 });
        assert.deepEqual(D.gearEntry({ id: "ironMace", r: "mythic", q: 500, b: "crit" }), { id: "ironMace", r: "rare", q: 100, b: "crit" });
        assert.deepEqual(D.gearEntry({ id: "ironMace", r: "epic", q: -4, b: "hp" }), { id: "ironMace", r: "epic", q: 0 }, "armour's bonus on a weapon: dropped");
        assert.deepEqual(D.gearEntry({ id: "ironMace", r: "common", q: 40, b: "crit" }), { id: "ironMace", r: "common", q: 40 }, "no bonus below Rare");
        assert.equal(D.gearEntry({ id: "bone" }), null); assert.equal(D.gearEntry("__proto__"), null);
        assert.equal(D.KILL_XP.boss > D.KILL_XP.elite && D.KILL_XP.elite > D.KILL_XP.enemy && D.KILL_XP.enemy > 0, true, "what you beat still levels you up");
        ["LEVELS", "levelCap", "xpToNext", "addXp", "levelBonus", "startLevel"].forEach(k => assert.equal(D[k], undefined, k + " is gone"));
    });
    test("🔥 rarer gear fuses with a better chance (+3% a step of rarity), never past 95%, never below the recipe's", () => {
        assert.equal(D.rarityBonus(), 0); assert.equal(D.rarityBonus({ id: "bone" }, { id: "ironMace", r: "common" }), 0);
        assert.ok(Math.abs(D.rarityBonus({ id: "ironMace", r: "rare" }, { id: "ironMace", r: "epic" }) - 0.15) < 1e-12, "2 + 3 steps");
        assert.ok(D.rarityBoost({ id: "ironMace", r: "legendary" }) > D.rarityBoost({ id: "ironMace", r: "uncommon" }));
        const rec = D.recipeFor("ironMace", "ironIngot");
        assert.equal(D.fuseChance(rec, 0), rec[3]); assert.ok(Math.abs(D.fuseChance(rec, 0.1) - (rec[3] + 0.1)) < 1e-12);
        assert.equal(D.fuseChance(rec, 5), 0.95); assert.equal(D.fuseChance(rec, -1), rec[3]);
        assert.deepEqual(D.fuse("ironMace", "ironIngot", () => rec[3] + 0.05, 0.1), { ok: true, out: "steelMace", chance: rec[3] + 0.1 });
        assert.equal(D.fuse("ironMace", "ironIngot", () => rec[3] + 0.05).ok, false, "without the bonus: it fails");
    });
    test("a failure: gear drops a rarity (Common breaks), keeping its quality; anything else is lost", () => {
        assert.deepEqual(D.afterFail({ id: "ironMace", r: "epic", q: 70, b: "luck" }), { id: "ironMace", r: "rare", q: 70, b: "luck" });
        assert.deepEqual(D.afterFail({ id: "ironMace", r: "rare", q: 70, b: "luck" }), { id: "ironMace", r: "uncommon", q: 70 }, "below Rare: no bonus");
        assert.equal(D.afterFail({ id: "ironMace", r: "common", q: 99 }), null);
        assert.equal(D.afterFail({ id: "bone" }), null); assert.equal(D.afterFail(null), null);
        assert.equal(D.failLoses({ id: "boneClub", r: "epic", q: 0 }, { id: "ironMace", r: "rare", q: 100 }), 1, "the one worth less goes: the piece's own rarity first");
        assert.equal(D.failLoses({ id: "ironMace", r: "rare", q: 10 }, { id: "ironMace", r: "rare", q: 90 }), 0, "then its quality");
        assert.equal(D.failLoses({ id: "ironMace", r: "common", q: 0 }, { id: "bone" }), 1, "gear over a material of its rarity");
    });
    test("🎒 gear in the bag keeps its roll (and moving it between bags too); a rarer, better piece sells for more", () => {
        const b = D.cleanBag({}), c = D.cleanBag({ slots: 40 });
        D.bagAdd(b, "ironMace", 1, { r: "epic", q: 80, b: "crit" }); D.bagAdd(b, "ironMace"); D.bagAdd(b, "bone", 12);
        assert.deepEqual(b.items.filter(x => x.id === "ironMace").map(x => x.r), ["epic", "rare"]);
        assert.equal(D.bagMoveAll(b, c, "ironMace"), 2); assert.equal(D.bagMoveAll(b, c, "bone"), 12);
        assert.deepEqual(c.items, [{ n: 1, id: "ironMace", r: "epic", q: 80, b: "crit" }, { n: 1, id: "ironMace", r: "rare", q: 50 }, { id: "bone", n: 12 }]);
        assert.deepEqual(b.items, []);
        assert.equal(D.sellPrice("ironMace"), D.SELL.gear.rare, "a usual one: its kind's price");
        assert.equal(D.sellPrice("ironMace", { r: "epic", q: 100 }), Math.round(D.SELL.gear.epic * 1.1));
        assert.equal(D.sellPrice("ironMace", { r: "common", q: 0 }), Math.round(D.SELL.gear.common * 0.9));
        assert.ok(D.marketRate("ironMace", { r: "legendary", q: 50 }) > D.marketRate("ironMace", { r: "rare", q: 50 }));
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
        const k = { lv: 1, xp: 0 }; for (let i = 0; i < 8; i++) D.heroXp(k, D.KILL_XP.enemy); assert.equal(k.lv, 2);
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
        assert.deepEqual(b.items, [{ id: "bone", n: 99 }, { n: 1, id: "ironMace", r: "rare", q: 50 }]);
        assert.equal(D.cleanBag({ slots: 20 }).slots, D.BAG.max, "an old 20-slot bag: no limit");
        assert.deepEqual(D.cleanBag({ items: [{ id: "boneClub", n: 3, lv: 99, xp: 9999 }, { id: "ironMace", n: 1, lv: 3, xp: 9999 }, { id: "ironMace", n: 1, lv: "x" }, { id: "ironMace", n: 1, r: "epic", q: 12, b: "luck" }] }).items,
            [{ n: 1, id: "boneClub", r: "common", q: 100 }, { n: 1, id: "ironMace", r: "rare", q: 45 }, { n: 1, id: "ironMace", r: "rare", q: 50 }, { n: 1, id: "ironMace", r: "epic", q: 12, b: "luck" }], "an old save's levels → quality; a roll kept");
    });
});

describe("📍 where things are found · 🧺 Hearthmoor's traders", () => {
    test("every material says where it's found — the monster that leaves it, the road and the place; what grows where; a boss in its lair", () => {
        const made = new Set(D.RECIPES.map(r => r[2]));
        Object.keys(D.ITEMS).filter(id => D.ITEMS[id].kind === "mat" && !D.ITEMS[id].junk && !made.has(id)).forEach(id => { // (made ones — an iron ingot — come from the furnace)
            const w = D.whereFound(id);
            assert.ok(w.length, `${id}: somewhere`);
            w.forEach(x => { assert.ok(["monster", "boss", "prop", "grows"].includes(x.how), id); if (x.how !== "prop") assert.ok(D.ROADS.includes(x.road) || D.HOMES[x.home], `${id}: a road (or a home region)`); });
        });
        assert.deepEqual(D.whereFound("snowbloom").map(x => [x.how, x.road]), [["boss", "north"], ["grows", "north"]], "snowbloom: only the frost peaks (and its Frozen Champion)");
        assert.deepEqual(D.whereFound("captainJaw"), [{ how: "boss", who: "Captain Rattlebones", road: "south", zones: [] }, { how: "boss", who: "Sergeant Clatter", road: "south", zones: [] }]);
        assert.ok(D.whereFound("toadSkin").every(x => x.who === "Giant Toad" || x.who === "Old Wartjaw, the Toad King"), "toad skin: from toads (and their king)");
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
        assert.equal(D.failLoses({ id: "ironMace", r: "epic", q: 10 }, { id: "ironMace", r: "rare", q: 90 }), 1, "the plainer one goes");
        assert.equal(D.failLoses({ id: "ironMace", lv: 5 }, { id: "ironMace", lv: 2 }), 1, "(an old save's levels: as quality)");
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
    test("drawn from the rules: your outfit and gear, the world's map, the loot rolls, mana", () => {
        assert.match(page, /<script src="dungeon-core\.js"><\/script>/);
        assert.match(page, /stats = withBuffs\(baseStats\(outfit, gear\(\)\), runBuffs\);/, "your outfit, then your Keep gear on top, your level, then the shop's tonics");
        assert.match(page, /const baseStats = \(o, g\) => withKeepPet\(D\.heroStats\(D\.gearStats\(D\.statsOf\(o, cls\(\)\), g\), hero\(\)\.lv, alloc\(\), bonusPts\(\)\)\);/, "your class, your outfit, your gear, then your skill points (the story's too) — and a pet the story gave you");
        assert.ok(!/D\.gearStats\(D\.statsOf\(/.test(page.replace("const baseStats = (o, g) => withKeepPet(D.heroStats(D.gearStats(D.statsOf(o, cls()), g), hero().lv, alloc(), bonusPts()));", "")), "every stat sum goes through baseStats (so your class and points count everywhere)");
        assert.match(page, /M = D\.worldMap\(\)/, "🌍 one map: the world");
        assert.match(page, /M\.props\.forEach\(o => \{ const p = W2\(o\.x, o\.y\), P = D\.PROPS\[o\.kind\]; G\.enemies\.push\(\{ prop: true, kind: o\.kind,/, "📦 the road's crates and barrels");
        assert.match(page, /M\.camps\.forEach\(c => \{ const p = W2\(c\.x, c\.y\); G\.things\.push\(\{ kind: "fire", x: p\.x, y: p\.y, benches: true, camp: c\.road \}, \{ kind: "merchant", x: p\.x \+ 40, y: p\.y - 4 \}\); \}\);/, "🔥 a camp fire by each land's edge, 🧙 a merchant beside it");
        assert.match(page, /const wz = D\.worldZoneAt\(G\.player\.x - G\.wild\.ox, G\.player\.y - G\.wild\.oy\)/, "where you are: the land and zone under you");
        assert.match(page, /D\.rollDrop\(e\.type, rnd, stats\.luck\)/);
        assert.match(page, /D\.rollProp\(rnd, stats\.luck\)/);
        assert.match(page, /D\.rollBoss\(rnd, stats\.luck, b\.tier\)/);
        assert.match(page, /if \(G\.time - \(p\.lastAtk \|\| -99\) > D\.LOOT\.manaRegenDelay\) p\.mana = Math\.min\(p\.maxMana, p\.mana \+ D\.LOOT\.manaRegen \* dt\);/, "mana refills only once you stop attacking");
        ["D.chapterStage", "D.dailyStage", "D.endlessFloor", "D.starsFor", "D.wildsMap"].forEach(f => assert.ok(!page.includes(f), `no ${f} — the dungeon's gone`));
    });
    test("progress is per player; names in a conversation are escaped; no 🧪 demo clutter", () => {
        assert.match(page, /const SAVE_KEY = \(\) => "kih_keep_v2:" \+ uid;/, "v2: the class game — a fresh start");
        assert.match(page, /box\.innerHTML = `<b>\$\{esc\(who\)\}<\/b><p>\$\{esc\(text\)\}<\/p>/);
        // (2026-12-15, the user: "remove clutter, e.g. remove the demo": no 🧪 Demo tag, note or title any more)
        assert.doesNotMatch(page, /demoTag|demo-note|<title>The Keep \(Demo\)|This is a demo|The Keep is a demo/, "no 🧪 demo on the screen, in ☰ or in the title");
        assert.match(page, /<p class="note">What you find stays in The Keep; 🏆 achievements bring rewards to your account\.<\/p>/);
    });
    test("🏘️ it opens in Hearthmoor: four gates, the shop, the wardrobe, 🔥 the furnace, the Elder, 🏛️ the Hall of Heroes, the market, the smithy, the quest board — each asks ✅ Yes / No", () => {
        assert.match(page, /makeHeroImg\(\); startLobby\(\); loadMe\(\);/);
        const st = between("const STATIONS = [", "];");
        assert.deepEqual([...st.matchAll(/\{ id: "(\w+)", (?:road: "(\w+)"|icon)/g)].map(m => m[1]), ["north", "south", "west", "east", "shop", "wardrobe", "furnace", "elder", "hall", "market", "smith", "board", "coach"]);
        [...st.matchAll(/\{ id: "(\w+)", road: "(\w+)"/g)].forEach(m => assert.equal(m[1], m[2], "a gate leads to its own road"));
        assert.match(page, /<button type="button" class="sel" id="promptYes" data-v="yes">✅ Yes<\/button><button type="button" id="promptNo" data-v="no">✖ No<\/button><\/div><small><kbd>←<\/kbd> <kbd>→<\/kbd> choose · <kbd>Space<\/kbd> picks · or tap ⚔️<\/small>/);
        assert.match(page, /if \(\["ArrowLeft", "ArrowRight", "KeyA", "KeyD"\]\.includes\(code\)\) \{ if \(!e\.repeat\) setSel\(G\.promptSel === "no" \? "yes" : "no"\);/, "← → switch Yes / No");
        assert.match(page, /if \(code === "Enter" \|\| \(\(code === "Space" \|\| code === "KeyE"\) && promptSafe\(\)\)\) \{ if \(!e\.repeat\) confirmPrompt\(\);/, "Enter picks; Space too — unless something's attacking you");
        assert.match(page, /const promptSafe = \(\) => \(near && near\.kind === "exit"\) \|\|/, "the gate home always works");
        assert.match(page, /\$\("promptText"\)\.textContent = promptFor\(t\)/, "the question is text, never markup");
    });
    test("📜 the story: the Elder tells it the first time; every gate opens (open, but dangerous) — a boss sleeps till the one before is beaten", () => {
        assert.match(page, /if \(!story\(\)\.seen\.intro && cls\(\)\) \{[^\n]*\n\s*const intro = \(\) => \{ if \(!me\.loaded \|\| !cls\(\)\) return setTimeout\(intro, 200\); if \(!story\(\)\.seen\.intro && G && plan\.mode === "lobby" && \$\("sheet"\)\.hidden\) \{ story\(\)\.seen\.intro = true; writeSave\(save\); storyTalk\(STORY1\.intro\); \} \};\s*setTimeout\(intro, 700\);/);
        assert.match(page, /const roadOpen = \(road\) => D\.roadOpen\(story\(\)\.cleared, road\);/);
        const jr = between("function joinRoad(road) {", "function playRoad");
        assert.doesNotMatch(jr, /Barred|🔒/, "no gate is barred");
        assert.match(jr, /⚠️ Dangerous for now: its monsters are much tougher, and \$\{esc\(boss\.name\)\} sleeps till you've beaten/, "a land the story hasn't reached says so");
        assert.match(jr, /\[\{ label: "⚔️ Set out", main: true, id: "joinGo", go: \(\) => playRoad\(road\) \}, NOT_NOW\]/);
        assert.match(page, /if \(D\.bossTier\(lair\.boss\) !== 3 \|\| roadOpen\(lair\.road\)\) startBoss\(lair\);\s*else if \(G\.time - \(lair\.sealT \|\| -9\) > 5\) \{ lair\.sealT = G\.time;/, "💤 a land's own boss the story hasn't reached sleeps (its lesser and greater ones never do)");
        assert.match(page, /if \(st && st\.road\) return joinRoad\(st\.road\);/);
    });
    test("👑 each land's boss waits in its lair: walk in and the fight's on, run off and it falls back; beat it and the story moves on (once)", () => {
        assert.match(page, /for \(const lair of G\.lairs\) \{\s*const d = Math\.hypot\(p\.x - lair\.x, p\.y - lair\.y\);\s*if \(!G\.boss && !lair\.done && d < lair\.r \* 0\.7\) \{/);
        assert.match(page, /const BOSS_LEASH = 190;/);
        assert.match(page, /if \(d > lair\.r \+ BOSS_LEASH\) \{ \/\/ ran off: it falls back to its lair, healed/);
        assert.match(page, /const id = lair\.boss, b = D\.BOSSES\[id\], m = lair\.mult \|\| D\.REGIONS\[lair\.road\]\.mult, tier = D\.bossTier\(id\), P = D\.BOSS_POWER\[tier\];/, "as tough as its land and its tier");
        assert.match(page, /hp: b\.hp \* m \* P\.hp, maxHp: b\.hp \* m \* P\.hp,/);
        assert.match(page, /dm: \(1 \+ \(m - 1\) \* 0\.5\) \* P\.dm \};/);
        assert.match(page, /if \(b\.tier !== 3\) return banner\(/, "a lesser or greater boss doesn't move the story on");
        // 🚧 its range is drawn on the ground while it's awake (and you're warned near the edge)
        const lairDraw = between('if (t.kind === "lair") {', 'if (t.kind === "tree"');
        assert.match(lairDraw, /if \(G\.boss && G\.boss\.lair === t\) \{ \/\/ 🚧 its range[^\n]*\n\s*const R2 = t\.r \+ BOSS_LEASH,/);
        assert.match(lairDraw, /\[pa, pa \+ Math\.PI\]\.forEach\(a => drawLabel\("🚧 Boss range — past here it falls back"/, "labelled where you'd cross it (always on screen)");
        assert.match(page, /if \(vis\(t, t\.kind === "lair" && G\.boss \? t\.r \+ BOSS_LEASH \+ 20 : t\.kind === "town" \? t\.half \+ 40 : 90\)\) drawThing\(t\);/, "the ring's drawn even when the lair's off screen (and the town's walls when its middle is)");
        assert.match(page, /if \(d > lair\.r \+ BOSS_LEASH - 70 && G\.time - \(G\.leashT \|\| -9\) > 3\) \{ G\.leashT = G\.time; toast\(`🚧 Leaving the boss's ring/);
        const down = between("function bossDown(b) {", "function bossThink");
        assert.match(down, /const road = b\.road, first = !story\(\)\.cleared\[road\];\s*story\(\)\.cleared\[road\] = true; writeSave\(save\);/);
        assert.match(down, /if \(first\) setTimeout\(\(\) => \{ if \(G && !G\.over\) storyTalk\(STORY1\.beats\[road\]\.after, road === "north" \? \(\) => storyTalk\(STORY1\.end, storyNext\) : storyNext\); \}, 1300\);/, "the clue — and after the north road, the end (🛡️ its reward: an achievement)");
    });
    test("🔥 the furnace is the town's now (2026-12: no house, no bed — 2026-12-11: no tavern either, coming back to town fills you up) — no chest (what was in it is in your bag)", () => {
        const os = between("function openStation(id) {", "\n    }\n");
        assert.match(os, /if \(id === "furnace"\) return openPanel\("fusion"\);/);
        assert.doesNotMatch(page, /setupHouse|HOUSE_THEME|const NAP|id === "bed"|id === "door"|mode: "house"/, "the house, its bed and its door are gone");
        // (2026-12-06, Story 2: houses you BUY — in Saltmere only, never Hearthmoor; the user asked for one to sleep in)
        assert.ok(D.HOUSES.length && D.HOUSES.every(h => h.price >= 400 && h.rent > 0), "bought with 🔶, paying rent");
        const st = page.slice(page.indexOf("const STATIONS = ["), page.indexOf("];", page.indexOf("const STATIONS = [")));
        assert.ok(st.length > 100 && !/house/i.test(st), "no house in Hearthmoor's square");
        assert.match(page, /\{ id: "furnace", icon: "🔥", fx: 0\.13, fy: 0\.8, door: 22, top: 66 \},/, "where the house stood");
        assert.match(page, /furnace: \[-34, -48, 34, 8\]/, "a building you walk round");
        assert.match(page, /if \(t\.st === "furnace"\) \{ \/\/ 🔥 the town furnace: a squat stone forge-hall[\s\S]*?sign\("FURNACE", x, y - 52\); return;/, "drawn: a forge-hall with its sign");
        assert.match(page, /if \(G && plan\.mode === "lobby"\) \{ const al = G\.things\.find\(t => t\.st === "furnace"\);/, "a fusion flares the furnace in town");
        assert.doesNotMatch(page + read("help-guide.js") + read("dungeon-core.js"), /furnace at your house|nap in your|your bed at home|The house by the square is yours/, "nothing still sends you home");
        assert.doesNotMatch(page, /"storage"|function chest\(|renderStorage/, "the chest's gone");
        assert.match(page, /if \(save\.chest && Array\.isArray\(save\.chest\.items\)\) D\.cleanBag\(save\.chest, D\.CHEST\.slots\)\.items\.forEach\(x => D\.bagAdd\(save\.inv, x\.id, x\.n, D\.isGear\(x\.id\) \? x : undefined\)\);\s*delete save\.chest;/, "what was in it: into your bag");
        // (2026-12-14: ⚔️ gear and 🧪 the rest apart — the empty boxes after the rest: a row or so, never more than the bag has room for)
        assert.match(page, /const empties = Math\.max\(0, Math\.min\(b\.slots - b\.items\.length, Math\.max\(10, Math\.ceil\(\(rest\.length \+ 1\) \/ 5\) \* 5\) - rest\.length\)\);/, "🎒 the bag draws what's in it and a row to spare (not 100,000 boxes)");
        assert.match(page, /\$\{rest\.map\(cell\)\.join\(""\)\}\$\{`<span class="cell empty"><\/span>`\.repeat\(empties\)\}/, "…after what's in it");
    });
    test("🛒 the shop and 🪞 the wardrobe are your account's: the Store's prices, bought and worn through the server", () => {
        assert.match(page, /const r = await window\.AppState\.buyItem\(id, deal\);/);
        assert.match(page, /const r = await window\.AppState\.saveOutfit\(next\);/);
        assert.match(page, /const t = thing\(id\), day = sgtDay\(\), deal = P\.dealPrice\(id, day\), price = deal \|\| P\.buyPrice\(id\);/);
        assert.match(page, /const wearing = \(slot, id\) => C\.cleanOutfit\(\{ base: outfit\.base, wear: \{ \.\.\.outfit\.wear, \[slot\]: id \|\| undefined \} \}, me\.items\);/, "only what you own");
    });
    test("💰 selling is at 🏪 the market (the shop's Sell tab is gone): only what's in your Keep bag, for 🔶 — never the Store's things, never ✨", () => {
        assert.doesNotMatch(page, /\["sell", "💰 Sell"\]|data-sellbi|data-sellall/, "the shop sells supplies only");
        const fin = between("function finishSale() {", "function renderSmith");
        assert.match(fin, /const ok = d\.entry \? \(\(\) => \{ const i = b\.items\.indexOf\(d\.entry\); if \(i < 0\) return false; b\.items\.splice\(i, 1\); return true; \}\)\(\) : D\.bagTake\(b, d\.id, d\.n\);\s*if \(!ok\) \{ closeSheet\(\); return renderPanel\(\); \}\s*save\.gold = gold\(\) \+ d\.h\.deal;/, "paid only for what came out of the bag (gear: that very piece)");
        assert.match(page, /const gearList = b\.items\.map\(\(x, i\) => \[x, i\]\)\.filter\(\(\[x\]\) => D\.isGear\(x\.id\)\)/, "only the Keep bag's things are listed");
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
        assert.match(rf, /chance = rec \? Math\.round\(D\.fuseChance\(rec, D\.rarityBonus\(\.\.\.fGear\(\)\), fails\) \* 100\) : 0;/, "the chance for any real mix — known or not");
        assert.match(rf, /\$\{shown \? `📜 \$\{esc\(out\.name\)\}` : "❔ Something new"\} · ✨ <b>\$\{chance\}%<\/b> chance/);
        assert.match(rf, /\(!rec \? `<p class="chance">🪨 These two don't go together — nothing would come out/, "a pair that makes nothing says so — and has no 🔥 Fuse");
        assert.match(between("function askFuse() {", "function doFuse"), /if \(!rec\) return;/);
        const df = between("function doFuse() {", "// 📖 the collection");
        assert.match(df, /const ea = take\(a\), ec = take\(c\);\s*fuseA = fuseB = null;/, "both taken, the furnace emptied");
        assert.match(df, /const res = D\.fuse\(ea\.id, ec\.id, fuseRoll, D\.rarityBonus\(ea, ec\), failsOf\(rec\)\);/, "🎲 rarer gear in: a better chance");
        assert.match(df, /const li = D\.failLoses\(ea, ec\);\s*const after = !res\.ok \|\| res\.junk \? \[ea, ec\]\.map\(\(e, i\) => \{\s*if \(i !== li\) \{ D\.bagAdd\(b, e\.id, 1, D\.isGear\(e\.id\) \? e : undefined\); return \[e, "kept"\]; \}\s*const back = D\.afterFail\(e\); if \(back\) D\.bagAdd\(b, back\.id, 1, back\);/, "a failure: the one worth less goes, the other comes back");
        assert.match(df, /if \(rec\) \{ if \(res\.ok && !res\.junk\) delete fuseFails\(\)\[rec\[2\]\]; else fuseFails\(\)\[rec\[2\]\] = failsOf\(rec\) \+ 1; \}/, "a miss counts; a success starts it over");
        assert.match(df, /const made = res\.ok && !res\.junk && D\.isGear\(res\.out\) \? rollGear\(res\.out, D\.rarityBoost\(ea, ec\)\) : null;/, "made gear rolls its own rarity — rarer gear in, likelier rarer out");
        assert.match(df, /if \(res\.ok\) gainItem\(res\.out, 1, made\); else writeSave\(save\);/);
    });
    test("⬆️ what you beat grows the gear you wear; 📜 a recipe on the ground teaches one; every potion drinks itself", () => {
        assert.match(between("function killEnemy(e) {", "function dropAt"), /const xp = e\.boss \? D\.KILL_XP\.boss : e\.elite \? D\.KILL_XP\.elite : D\.KILL_XP\.enemy;\s*heroGain\(xp\);[^\n]*\n\s*if \(e\.boss\) return bossDown\(e\);/, "what you beat levels you up");
        assert.ok(!/gearXp|D\.addXp|D\.LEVELS|levelCap|startLevel|levelBonus/.test(page), "🎲 gear doesn't level any more");
        // a new piece rolls its own rarity (🍀 your luck nudges it) — unless it comes with its own (the market's, an achievement's, one made)
        assert.match(page, /const rollGear = \(id, boost\) => D\.gearRoll\(id, rnd, stats\.luck, boost\);/);
        assert.match(page, /if \(D\.isGear\(id\)\) \{ for \(let k = 0; k < \(n == null \? 1 : n\); k\+\+\) got \+= D\.bagAdd\(b, id, 1, e && e\.r \? e : rollGear\(id\)\); \}/, "each piece its own roll");
        assert.match(page, /else if \(k\.kind === "recipe"\) \{ [^}]*learnRecipe\(\); \}/);
        assert.match(page, /const id = D\.recipeToLearn\(Object\.fromEntries\(D\.RECIPES\.map\(r => \[r\[2\], known\(r\[2\]\)\]\)\), rnd\);/);
        assert.match(page, /function potFor\(k\) \{ const b = inv\(\); return Object\.keys\(D\.ITEMS\)\.filter\(id => D\.ITEMS\[id\]\.kind === "potion" && D\.ITEMS\[id\]\[k\] && D\.bagCount\(b, id\)\)/);
        assert.match(page, /stats = withBuffs\(baseStats\(outfit, gear\(\)\), \(G && G\.buffs\) \|\| \[\]\);\s*if \(!G \|\| !plan\) return;\s*const p = G\.player, home = plan\.mode === "lobby";/, "a level-up mid-run keeps your elixirs (and your HP as it is)");
        assert.match(page, /const intro = \(\) => \{ if \(!me\.loaded \|\| !cls\(\)\) return setTimeout\(intro, 200\); if \(!story\(\)\.seen\.intro && /, "the intro waits for your account and your class (or it's remembered in the guest's save)");
        // 🪙 for a new find is gone (2026-12): rewards for your account come from achievements only
        assert.ok(!/payFinds|keepFinds|FIND_TOKENS|coined\(\)/.test(page), "nothing in The Keep pays out per find");
        assert.match(page, /emoji\(t\.open \? "📭" : "🧰"/, "an opened crate is an empty box, not a 🪙");
        assert.ok(!/emoji\(t\.open \? "🪙"/.test(page));
        assert.match(page, /me\.signedIn = true;\s*await cloudMerge\(A\);/);
        assert.match(page, /const hero = \(\) => \(save\.hero = D\.heroEntry\(save\.hero\)\);/, "⭐ your level, kept in your save");
        assert.match(page, /const h = hero\(\), was = h\.lv, ups = D\.heroXp\(h, n\);\s*writeSave\(save\);\s*if \(!ups\) return;\s*sfx\("level", 0\);\s*refreshStats\(\);\s*if \(G && G\.player\) \{ const p = G\.player; p\.hp = p\.maxHp; p\.mana = p\.maxMana;/, "a level up: your stats again, fully healed");
        assert.match(page, /<i id="xpFill"><\/i><\/div><span id="lvText"><\/span>/);
        assert.match(page, /hudSet\("lvText", "t", `⭐ Lv \$\{h\.lv\}\$\{ptsLeft\(\) \? " · " \+ ptsLeft\(\) \+ " pts" : ""\} ✏️`\);/, "⭐ Lv 5 · 12 pts ✏️ — points waiting (and you can change them)");
        assert.match(page, /const ptsLeft = \(\) => D\.pointsLeft\(alloc\(\), hero\(\)\.lv, bonusPts\(\)\);/, "(the story's points count too)");
        assert.match(page, /<div class="hero-lv" id="heroLv" data-p="skills">⭐ Lv \$\{hero\(\)\.lv\}/);
        assert.match(page, /if \(weaponToo \|\| home\) G\.weapon = heldWeapon\(\);/, "gear put on (or taken off) in the city is in your hand at once (or the weapon you found)");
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
    test("❔ what goes into a thing you don't know stays a secret — but tap anything (found or not) and it says what it does", () => {
        assert.match(page, /const known = \(id\) => !!seen\(\)\[id\] \|\| !!recipesKnown\(\)\[id\];/, "known: had it, or found its 📜 recipe");
        assert.match(page, /shown = rec && known\(rec\[2\]\);/, "the furnace names it only once you know it");
        assert.match(page, /"❔ Something new"/, "an unknown mix: its chance, never its name");
        assert.match(page, /const mine = D\.RECIPES\.filter\(r => known\(r\[2\]\)\)/, "📜 your recipes: only the ones you know");
        assert.match(page, /if \(!known\(id\)\) return `<button type="button" class="recipe tile unseen" data-iinfo="\$\{id\}"/, "a thing not found yet: tap it");
        assert.match(page, /if \(!k\) return `<button type="button" class="recipe tile unseen" data-iinfo="\$\{r\[2\]\}"[^`]*❔ \+ ❔/, "a recipe you don't know: tap it — what goes in stays ❔");
        assert.match(page, /if \(rec\) lines\.push\(known\(id\) \? `<li>⚗️ Made from:[^\n]*\n\s*: `<li>⚗️ Made in the furnace from ❔ \+ ❔ — find its 📜 recipe/, "the item's sheet keeps the recipe secret");
        assert.match(page, /const desc = D\.itemDesc\(id\);\s*if \(desc\) lines\.push\(`<li class="idesc">📖 \$\{esc\(desc\)\}<\/li>`\);/, "📖 what it is, first");
    });
    test("💀 fall on a road and you keep half of this trip's finds — only what this trip found can go", () => {
        assert.match(page, /if \(plan\.mode === "wilds" && !won\) Object\.entries\(G\.trip \|\| \{\}\)\.forEach\(\(\[id, n\]\) => \{\s*const k = Math\.min\(D\.deathLoss\(n\), D\.bagCount\(inv\(\), id\)\);\s*if \(k && D\.bagTake\(inv\(\), id, k\)\) lost\.push\(\[id, k\]\);\s*if \(n - k > 0\) kept\.push\(\[id, n - k\]\);/);
        assert.match(page, /you keep half of what you found<\/p>/);
        assert.doesNotMatch(page, /Give up|lose half of what you found\)"/, "no giving up: leaving keeps everything (only falling costs half)");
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
        assert.match(page, /\+ foundRow\(\)\s*\+ `<button type="button" class="ghost-btn" data-p="ach"[^\n]*\n\s*\+ `<button type="button" class="ghost-btn" data-p="skills"[^\n]*\n\s*\+ `<div class="gear-row">/, "your bag shows it (and 🏆 Achievements, ⭐ Skills under it)");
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
    test("❤️ a hit that would knock you out: a health potion saves you — the hit doesn't land, you're back up, a moment safe", () => {
        const h = between("function hurtPlayer(dmg, ignoreInv) {", "function fire");
        assert.match(h, /if \(p\.hp - d <= 0\) \{ const k = potFor\("heal"\); if \(k\) \{ savedByPotion\(k\); return; \} \}\s*p\.hp -= d;/, "before the hit lands, anywhere");
        const s = between("function savedByPotion(k) {", "function hurtPlayer");
        assert.match(s, /const p = G\.player; drink\(k\);\s*p\.inv = Math\.max\(p\.inv \|\| 0, D\.POTION_SAVE_SAFE\);/, "one potion, then safe for a moment");
        assert.ok(D.POTION_SAVE_SAFE >= 0.8 && D.POTION_SAVE_SAFE <= 2);
        assert.match(s, /"that was your last one"/);
    });
    test("🏘️ Head home: a button once the road's boss is down, and ☰ whenever nothing's after you — you keep everything", () => {
        assert.match(page, /const homeOk = \(\) => !!G && !!plan && plan\.mode === "wilds" && !plan\.home && !G\.over && !G\.boss && !G\.enemies\.some\(e => !e\.dead && !e\.prop && \(!e\.wild \|\| e\.angry\)\);/);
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
        assert.match(page, /function writeSave\(s\) \{ try \{ s\.v = 2; s\.t = Date\.now\(\); localStorage\.setItem\(SAVE_KEY\(\), JSON\.stringify\(s\)\); \} catch \(e\) \{ \} cloudSoon\(\); achSoon\(\); \}/);
        assert.match(page, /function cloudSoon\(ms\) \{ if \(!me\.signedIn \|\| !cloudReady\) return;/, "a guest's stays on the device; nothing goes up before your account's has come in");
        const m = between("async function cloudMerge(A) {", "\n    }\n");
        assert.match(m, /save = D\.mergeSaves\(save, r\.save\);/);
        assert.match(m, /if \(r && r\.save && r\.save\.v === 2\) \{/, "an old game's save on the account isn't brought back in");
        assert.match(m, /if \(JSON\.stringify\(story\(\)\.cleared\) !== roadsWere && G && plan && plan\.mode === "lobby" && !G\.over\) startLobby\(\);/, "a road cleared elsewhere opens here at once");
        assert.match(m, /cloudReady = true; cloudSoon\(1500\);/);
        assert.match(page, /addEventListener\("visibilitychange", \(\) => \{ if \(document\.hidden\) \{ if \(typeof keepVit === "function" && G && !G\.over\) \{ bankTrip\(\); keepVit\(\); \} cloudNow\(\); \} \}\);/);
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
        // 👹 every monster, and every boss's look (its own, or the kin it's drawn as), has its own drawing
        const foes = between("const FOE_ART = {", "    // how tall each is drawn");
        [...Object.keys(D.ENEMIES), ...Object.values(D.BOSSES).map(b => b.art).filter(Boolean)].forEach(k => assert.ok(foes.includes(`
        ${k}(g, f) {`) || foes.includes(`
        ${k}(g, f) {`), `${k} is drawn`));
        ["stardust", "heart", "token", "gift", "scroll", "chest", "chestOpen", "moneybag", "flame", "tent"].forEach(n => assert.ok(drawn(n), n));
        assert.match(page, /const who = NPC_FOR\[ch\]; if \(who && drawNpc\(who, x, y, size\)\) return;/, "a person: dressed");
        assert.match(page, /const art = ART_FOR\[ch\]; if \(art\) return drawArt\(art, x, y, size, rot\);/, "a thing: drawn");
        assert.match(page, /return itemArt\(k\.id, k\.x, k\.y \+ bob, 9\);/, "on the ground");
        assert.match(page, /itemArt\(t\.res, t\.x, t\.y - Math\.abs/, "growing on the roads");
        const npc = between("const NPC_LOOKS = {", "const NPC_FOR");
        for (const m of npc.matchAll(/wear: \{([^}]*)\}/g)) for (const [, id] of m[1].matchAll(/: "(\w+)"/g)) assert.ok(C.thingOf(id) && C.wearOf(id), `${id} is a real thing to wear`);
        assert.doesNotMatch(between("function artSprite(name, px) {", "function drawArt"), /fillText/, "drawn — not a letter from a font");
    });
    test("👑 every attack a boss uses is one the page plays", () => {
        const think = page.slice(page.indexOf("function bossThink(b, dt) {"), page.indexOf("/* ---------------- things you touch"));
        [...new Set(Object.values(D.BOSSES).flatMap(b => b.attacks))].forEach(a => assert.ok(think.includes(`case "${a}":`), `${a}: played`));
    });
    test("👹 every monster and boss is drawn (its own picture — a lesser or greater boss its kin's, giant and crowned — facing you, walking, white when hit); no healing at the camps", () => {
        const foes = between("const FOE_ART = {", "    // how tall each is drawn");
        const drawn = (n) => foes.includes(`\n        ${n}(g, f) {`) || foes.includes(`\r\n        ${n}(g, f) {`);
        [...Object.keys(D.ENEMIES), ...Object.keys(D.BOSSES).filter(n => !D.BOSSES[n].art)].forEach(n => { assert.ok(drawn(n), `${n} has its own picture`); assert.ok(new RegExp("const FOE_H = \\{[^}]*\\b" + n + ": \\d+").test(page), `${n}: how tall`); });
        Object.keys(D.BOSSES).filter(n => D.BOSSES[n].art).forEach(n => assert.ok(drawn(D.BOSSES[n].art), `${n}: drawn as a giant ${D.BOSSES[n].art}`));
        assert.match(page, /if \(FOE_ART\[e\.type\]\) \{ \/\/ 👹 its picture/);
        assert.match(page, /drawFoe\(e\.type, e\.x, feet, h, Math\.cos\(e\.facing \|\| 0\) < 0 \? -1 : 1, frame, e\.flash > 0\);/);
        assert.match(page, /drawFoe\(b\.art \|\| b\.id, b\.x, b\.y \+ b\.r \* 0\.85, b\.size \|\| FOE_H\[b\.id\] \|\| 50, G\.player\.x < b\.x \? -1 : 1,/);
        assert.match(page, /if \(b\.art\) emoji\("👑",/, "crowned");
        assert.match(page, /if \(flash\) \{ g\.globalCompositeOperation = "source-atop";/, "the flash: a white copy");
        assert.doesNotMatch(page, /HEAL_R|Rest here — heals you|its water heals/, "❤️ no free healing: not at the camps, not at the fountain");
    });
    test("🧺 three traders walk Hearthmoor — what you trade with them stays in The Keep (your bag)", () => {
        assert.deepEqual(D.TOWNSFOLK.filter(w => w.trade).map(w => w.trade), ["peddler", "collector", "tinker"]);
        assert.match(page, /const WALKERS = D\.TOWNSFOLK;/);
        assert.match(page, /if \(w\.trade && Math\.hypot\(p\.x - w\.x, p\.y - w\.y\) < 30\) w\.wait = Math\.max\(w\.wait, 0\.6\);/, "they stop for you");
        assert.match(page, /if \(t\.kind === "trader"\) return openTrader\(t\.trade\);/);
        const ta = between("function tradeAct(el) {", "\n    }\n");
        assert.match(ta, /if \(!gainItem\(x\.id, 1\)\) return; save\.gold = gold\(\) - x\.price; trades\(\)\.bought\[x\.id\] = true;/, "into the bag, paid in shards, once a day");
        assert.doesNotMatch(ta, /AppState/, "never your account");
    });
    test("🛡️ Story 1 done: the Warden's Crest is an 🏆 achievement now (claimed like the rest — not given on its own)", () => {
        assert.doesNotMatch(page, /claimStory1|keepStoryReward/, "no separate claim");
        assert.deepEqual(D.KEEP_ACH_BY_ID.story1.targets, [1]);
        assert.deepEqual(D.KEEP_ACH_BY_ID.story1.rewards, [{ item: "kp_warden", tokens: 30 }]);
    });
    test("☰ shows the controls (as they are now: 💨 Sprint, ✨ your ability, 🏆 the cup, ☰ the menu)", () => {
        ["<b>Move</b>", "<b>Attack</b>", "<b>Sprint</b>", "<b>Ability</b>", "<b>Use</b>", "<b>Bag</b>", "<b>Achievements</b>", "<b>Menu / pause</b>", "WASD", "Space or J", "Shift or K", "← → to choose, Space or Enter to pick", "Esc"].forEach(t => assert.ok(page.includes(t), t));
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
        assert.match(page, /const prologueWhenReady = \(\) => \{ if \(!me\.loaded\) return setTimeout\(prologueWhenReady, 200\); showPrologue\(\); if \(cls\(\) && save\.home && !save\.home\.arrived && plan && !plan\.home\) playHome\(\); \};/, "after your account's save is in (a class picked on another device counts) — 🏠 a story begun at home wakes you there");
        assert.match(between("function showPrologue() {", "const prologueWhenReady"), /if \(cls\(\) \|\| !\$\("prologue"\)\.hidden\) return;/, "once: not when you've a class");
        assert.match(between("function showPrologue() {", "const prologueWhenReady"), /save\.cls = b\.dataset\.cls; save\.alloc = \{\}; writeSave\(save\);/);
        assert.match(page, /body\.in-prologue \.toast \{ display: none; \}/, "nothing pops up over the class cards");
        assert.match(page, /Begin as \$\{\/\^\[AEIOU\]\/\.test\(c\.name\) \? "an" : "a"\}/, "an Assassin");
        assert.match(page, /const cls = \(\) => \(save\.cls && Object\.prototype\.hasOwnProperty\.call\(D\.CLASSES, save\.cls\) \? save\.cls : null\);/);
        const sp = between("function spendPoint(k) {", "function setAlloc(");
        assert.match(sp, /if \(ptsLeft\(\) < 1\) return;/); assert.match(sp, /clean = D\.cleanAlloc\(next, hero\(\)\.lv, bonusPts\(\)\);/);
        // ⭐ (2026-12-11, the user: "edit their skill points with ease and no need to pay… anywhere") − and ＋, free; ↺ all back, free
        const rs = between("function respec() {", "function paintSkillHint");
        assert.doesNotMatch(page, /RESPEC|gold\(\) - RESPEC/, "no 🔶 to change your points");
        assert.match(rs, /go: \(\) => \{ closeSheet\(\); setAlloc\(\{\}\);/, "↺ every point back, free");
        assert.match(between("function takePoint(k) {", "\n    }\n"), /if \(!\(a\[k\] > 0\)\) return;\s*setAlloc\(\{ \.\.\.a, \[k\]: a\[k\] - 1 \}\);/, "− one back");
        assert.match(between("function setAlloc(next) {", "\n    }\n"), /p\.hp = Math\.max\(1, Math\.min\(p\.maxHp, p\.hp - Math\.max\(0, was\.hp - p\.maxHp\)\)\);/, "a ❤️ point out takes off what it gave — out and back in never heals");
        assert.match(page, /data-skm="\$\{k\}"/); assert.match(page, /if \(b\.dataset\.skm\) return takePoint\(b\.dataset\.skm\);/);
        assert.match(page, /if \(e\.code === "KeyK" && running && !paused && !e\.repeat && G && !G\.over\) openPanel\("profile"\);/, "K, anywhere");
        assert.match(page, /document\.querySelector\("\.hud-top \.bars"\)\.addEventListener\("click", \(\) => \{ if \(running && !G\.over && \$\("pauseScreen"\)\.hidden\) openPanel\("profile"\); \}\);/, "tap your HP, mana or ⭐ Lv at the top, anywhere: your hero (skills and gear)");
        assert.match(page, /if \(G\.skillCd > 0\) return;\s*if \(p\.mana < A\.mana\)/, "it waits, and needs the mana");
        assert.match(page, /\(G\.shieldT > 0 \? 1 - D\.ABILITIES\.shieldWall\.cut : 1\)/, "behind the Shield Wall: a quarter of the damage");
        assert.match(page, /@media \(orientation: portrait\) and \(pointer: coarse\) and \(max-width: 900px\) \{ \.rotate \{ display: flex; \} \}/);
        assert.match(page, /<b>Rotate your phone<\/b><small>The Keep is played in landscape<\/small>/); // (2026-12-15: not "sideways")
        assert.match(page, /#skillBtn \{ right: 104px; bottom: calc\(116px/, "up-left of ⚔️, in the arc (2026-12-12: tidier controls)");
    });
    test("🕹️ the Games page's Keep card reads the same save as The Keep (and shows your class)", () => {
        const games = read("games.html"), key = page.match(/const SAVE_KEY = \(\) => "(kih_keep_v\d+:)" \+ uid;/)[1];
        assert.ok(games.includes(`localStorage.getItem("${key}" + keepUid)`), `games.html reads ${key}`);
        assert.ok(!/kih_keep_v1:/.test(games));
        assert.match(games, /cls: KEEP_CLASS\[s\.cls\] \|\| "" \};/);
        assert.match(games, /const KEEP_CLASS = Object\.assign\(Object\.create\(null\), \{ mage: "🔮 Mage", knight: "🛡️ Knight", assassin: "🗡️ Assassin" \}\);/);
    });
});

describe("🏘️ the town (stage 2): 🏛️ the Hall of Heroes, ⚒️ the smithy, 🏪 the market's haggling, 📋 the quest board", () => {
    const page = read("dungeon.html");
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    const fixed = (v) => () => v; // (a "random" that always says v)
    test("🤝 a haggle: he opens below what it's worth and would go up to a hidden top; asking at or under his offer is a deal at once", () => {
        for (const r of [0, 0.5, 0.999]) {
            const h = D.haggleStart(200, fixed(r));
            assert.ok(h.offer >= Math.floor(200 * D.HAGGLE.open[0]) && h.offer <= Math.floor(200 * D.HAGGLE.open[1]), "opens at " + h.offer);
            assert.ok(h.top >= Math.floor(200 * D.HAGGLE.top[0]) && h.top <= Math.floor(200 * D.HAGGLE.top[1]) && h.top > h.offer, "top " + h.top);
            assert.equal(h.gauge, 0);
            assert.deepEqual([D.haggleAsk(h, h.offer).deal, D.haggleAsk(h, h.offer - 5).deal], [h.offer, h.offer - 5]);
            assert.equal(D.haggleTake(h).deal, h.offer, "🤝 take his offer");
        }
        assert.equal(D.haggleStart(0, fixed(0.5)).value, 1, "worth at least 1");
    });
    test("💬 ask within reach: he meets you part-way (his offer goes up), his patience drops; a patient seller gets more than it's worth", () => {
        let h = D.haggleStart(100, fixed(0.5)), was = h.offer, rounds = 0;
        while (h.deal == null && !h.walked && rounds < 20) { h = D.haggleAsk(h, 120); rounds++; if (h.deal == null && !h.walked) { assert.ok(h.offer > was, "he comes up: " + was + " → " + h.offer); was = h.offer; assert.equal(h.said, "counter"); } }
        assert.equal(h.deal, 120, "asking the same fair price again and again: he gives in");
        assert.ok(!h.walked && h.gauge > 0 && h.gauge < 1, "…before he runs out of patience (" + h.gauge.toFixed(2) + ")");
        assert.ok(h.deal > h.value, "…more than it's worth");
    });
    test("😠 ask far too much: he scoffs (his offer stays); keep at it and he walks — no deal, and a deal's never above his top", () => {
        let h = D.haggleStart(100, fixed(0.5));
        const h1 = D.haggleAsk(h, 300);
        assert.equal(h1.said, "scoff"); assert.equal(h1.offer, h.offer); assert.ok(h1.gauge >= 0.5 && !h1.walked);
        const h2 = D.haggleAsk(h1, 300);
        assert.ok(h2.walked && h2.deal == null && h2.said === "walk" && h2.gauge === 1, "the second time: he walks");
        assert.equal(D.haggleAsk(h2, 50), h2, "…and won't talk again"); assert.equal(D.haggleTake(h2), h2);
        // whatever you ask, never more than his top
        for (let seed = 0; seed < 40; seed++) {
            const r = D.rng("hag" + seed); let g = D.haggleStart(10 + seed * 17, r);
            for (let i = 0; i < 30 && g.deal == null && !g.walked; i++) g = D.haggleAsk(g, g.offer + Math.floor(r() * g.value * 0.8) + 1);
            if (g.deal != null) assert.ok(g.deal <= g.top, `seed ${seed}: ${g.deal} ≤ ${g.top}`);
        }
    });
    test("🏪 his mood for a thing is the same all day (no reopening for a better one) — and no money machine: never more than Pip sells it for", () => {
        assert.deepEqual(D.haggleFor("bone", 10, 1, "2026-12-03"), D.haggleFor("bone", 10, 1, "2026-12-03"));
        const moods = (day) => Object.keys(D.ITEMS).filter(D.isGear).map(id => D.haggleFor(id, 1, { id, r: "epic", q: 70 }, day));
        assert.deepEqual(moods("2026-12-03"), moods("2026-12-03"), "every thing's mood: the same each time you ask, all day");
        assert.notDeepEqual(moods("2026-12-03"), moods("2026-12-04"), "…and a new mood the next day");
        assert.equal(D.haggleFor("bone", 10, 1, "2026-12-03").value, D.sellPrice("bone") * 10);
        assert.equal(D.haggleFor("ironMace", 1, { r: "epic", q: 70 }, "2026-12-03").value, D.sellPrice("ironMace", { r: "epic", q: 70 }), "gear: that piece's rarity and quality");
        assert.notDeepEqual(D.haggleFor("ironMace", 1, { r: "epic", q: 70 }, "2026-12-03"), D.haggleFor("ironMace", 1, { r: "rare", q: 70 }, "2026-12-03"));
        Object.keys(D.ITEMS).forEach(id => assert.ok(D.sellPrice(id) * D.HAGGLE.top[1] < D.tradeBuy(id) + 1e-9, `${id}: haggled ${D.sellPrice(id) * D.HAGGLE.top[1]} < Pip's ${D.tradeBuy(id)}`));
    });
    test("📋 the board: a new batch every few hours — a hunt and a fetch at least — only from the lands open to you, the same for everyone; more as you level up", () => {
        assert.equal(D.boardSlot(Date.UTC(2026, 11, 3, 1)), "2026-12-03#2", "9am in Singapore: the third batch of the day");
        assert.notEqual(D.boardSlot(Date.UTC(2026, 11, 3, 1)), D.boardSlot(Date.UTC(2026, 11, 3, 1) + D.BOARD.hours * 3600e3), "a few hours on: a new batch");
        assert.equal(D.boardSlot(Date.UTC(2026, 11, 3, 1)), D.boardSlot(Date.UTC(2026, 11, 3, 2)), "…the same batch within its hours");
        const t = Date.UTC(2026, 11, 3, 1, 30), nx = D.boardNext(t); assert.ok(nx > t && nx - t <= D.BOARD.hours * 3600e3 && D.boardSlot(nx) !== D.boardSlot(t) && D.boardSlot(nx - 1) === D.boardSlot(t), "the next batch: when it says");
        assert.deepEqual([1, 6, 11, 16, 30].map(D.boardShows), [3, 4, 5, 6, 6], "more on offer as you level (6 at most)");
        assert.deepEqual([1, 10, 11, 21, 30].map(D.boardTakes), [2, 2, 3, 4, 4], "more at once as you level (4 at most)");
        for (const day of ["2026-12-03#0", "2026-12-03#1", "2027-01-01#5"]) for (const open of [["south"], ["south", "west"], D.ROADS]) for (const n of [3, 6]) {
            const q = D.boardQuests(day, open, n);
            assert.equal(q.length, n);
            assert.deepEqual(q, D.boardQuests(day, open, n), "the same for everyone");
            assert.ok(q.some(x => x.kind === "hunt") && q.some(x => x.kind === "bring"));
            assert.equal(new Set(q.map(x => x.id)).size, q.length);
            q.forEach(x => {
                assert.ok(open.includes(x.road), `${x.target} is on an open road`);
                assert.ok(Number.isInteger(x.n) && x.n >= 2 && x.n <= 10 && Number.isInteger(x.pay) && x.pay > 0);
                if (x.kind === "hunt") assert.ok(D.REGIONS[x.road].zones.some(z => z.pool.includes(x.target)), `${x.target} roams the ${x.road} road`);
                else assert.ok(D.whereFound(x.target).some(w => w.road === x.road), `${x.target} is found on the ${x.road} road`);
            });
        }
        assert.deepEqual(D.boardQuests("2026-12-03#0", [], 3).map(x => x.road), ["south", "south", "south"], "nothing open: the first land");
    });
    test("⚒️ the smithy: anything with a recipe but potions, for a fee (at least the minimum)", () => {
        assert.ok(D.smithMakes("ironSword") && D.smithMakes("ironIngot") && !D.smithMakes("hpPot") && !D.smithMakes("bone") && !D.smithMakes("nope") && !D.smithMakes("__proto__"));
        D.RECIPES.forEach(r => { if (D.smithMakes(r[2])) { const f = D.smithFee(r[2]); assert.ok(Number.isInteger(f) && f >= D.SMITH.min && f >= Math.round(D.sellPrice(r[2]) * D.SMITH.fee) - 0, r[2]); } });
    });
    test("🍺 the tavern's gone (2026-12-11, the user: \"scrap the tavern sleeping thing… allow us to be max when we get back\") — 🏛️ the Hall of Heroes stands there, showing your hero", () => {
        assert.equal(D.TAVERN, undefined);
        assert.doesNotMatch(page, /openTavern|sleepTavern|RUMOURS|sleepGo|D\.TAVERN|rested: \{/, "no bed, no rumours, no 🌙 rested");
        assert.match(page, /\{ id: "hall", icon: "🏛️", fx: 0\.33, fy: 0\.17, door: 22, top: 66 \}/, "where the tavern stood");
        const os = between("function openStation(id) {", "\n    }\n");
        assert.match(os, /if \(id === "hall"\) return openPanel\("profile"\);/);
        assert.match(page, /function renderPanel\(\) \{ if \(panel === "profile"\) return renderProfile\(\);/);
        const prof = between("function renderProfile() {", "\n    }\n");
        ["C.svg(outfit", "hv.lv", "D.heroNext(hv.lv)", "STAT_KEYS.map", "skillRows()", "data-p=\"respec\"", "data-p=\"ach\"", "D.GEAR_SLOTS.map", "D.keepAchStats(save)", "G.buffs"].forEach(k => assert.ok(prof.includes(k), "the profile shows " + k));
        assert.match(page, /\["ghost", "👤 Your hero — skill points, gear, stats", \(\) => \{ resume\(\); openPanel\("profile"\); \}\]/, "☰ → 👤 your hero, anywhere");
    });
    test("🛣️ walk home (2026-12-11, the user: \"no don't just press take the coach… make them walk… red dots on the ground to follow\"): each home's road at a corner of the meadow; no button that takes you there", () => {
        const m = D.worldMap(), T = m.town;
        assert.deepEqual(m.homeRoads.map(h => h.id).sort(), Object.keys(D.HOMES).filter(id => !D.HOMES[id].place).sort(), "a road for each class's home (Saltmere and the isles: the ship)");
        m.homeRoads.forEach(h => { assert.ok(Math.abs(h.x - T.x) === D.HOME_ROADS.at && Math.abs(h.y - T.y) === D.HOME_ROADS.at, h.id + ": a corner of the meadow"); assert.ok(!D.worldBlocked(m, h.x, h.y, 14) && !D.inCorner(h.x, h.y), h.id + ": you can walk to it"); assert.ok(m.packs.every(pk => Math.hypot(pk.x - h.x, pk.y - h.y) > 200), h.id + ": no pack on it"); assert.ok(Math.hypot(h.x - m.chapel.x, h.y - m.chapel.y) > 200); });
        assert.equal(new Set(m.homeRoads.map(h => h.corner.join())).size, 3, "each its own corner");
        assert.doesNotMatch(page, /id="questGo"|paintQuestGo|playHome\("road"\)\)\);|coachGo/, "no gold button, no coach ride");
        assert.match(page, /if \(t\.kind === "homeRoad"\) \{ const Hm = D\.HOMES\[t\.home\]; if \(t\.home === myHome\(\)\) \{ bankTrip\(\); writeSave\(save\); return playHome\("road"\); \}/, "walk through your home's arch: home (what you found on the way, kept)");
        const er = between("function endRun(won, quit) {", "\n    }\n");
        assert.match(er, /if \(HR\) \{[^\n]*\n\s*const hid = plan\.home; startRun\(\{ mode: "wilds", road: HR\.gate, fromHome: hid,/, "out of your home: onto its road in the world (you walk into town)");
        assert.match(page, /if \(plan\.fromHome === hr\.id\) Object\.assign\(G\.player,/, "…stepping out of its arch");
        assert.match(page, /if \(cls\(\) && plan\.from\) setTimeout\(\(\) => \{ if \(G && !G\.over && plan\.mode === "lobby"\) questEv\(\{ kind: "go", to: "hearthmoor" \}\); \}, 500\);/, "walking into Hearthmoor (through a gate) counts as getting there");
        assert.match(page, /if \(cls\(\) && plan\.from && save\.home && !save\.home\.arrived\) \{ save\.home = \{ \.\.\.save\.home, arrived: true \}/, "…and marks you arrived");
        assert.match(page, /makeHeroImg\(\); startLobby\(\); loadMe\(\);/, "the page opens on the town with no gate — so a new hero isn't marked arrived before their home loads");
        assert.doesNotMatch(page, /if \(cls\(\) && save\.home && !save\.home\.arrived\) \{ save\.home = \{ \.\.\.save\.home, arrived: true \}/, "never marked arrived just by the town loading");
        assert.match(page, /function wayTo\(place\) \{ const w = wayTo0\(place\); return w && !w\.msg \? \{ \.\.\.w, way: true \} : w; \}/, "a way-point");
        assert.match(page, /if \(guideCarry\) \{ const gc = guideCarry; setTimeout\(\(\) => \{ if \(G && !G\.over && plan === p && !G\.guide && guideCarry === gc\) guideFollowOn\(\); \}, 1300\); \}/, "🧭 the trail picks up again on the next map");
        assert.match(page, /ctx\.fillStyle = "#ff3b4a"; ctx\.beginPath\(\); ctx\.arc\(x, y, 2\.8,/, "🔴 red dots");
        assert.match(page, /hudSet\("walletGold", "t", \(gold\(\) \+ \(plan\.mode === "wilds" \? Math\.max\(0, G\.loot\.gold\) : 0\)\)\.toLocaleString\("en-US"\)\);/, "🔶 your shards on screen out of town too — never 0 at a gate");
        assert.match(page, /\.wallet \{ display: flex; \}/);
    });
    test("🕊️ safe ground (2026-12-12, the user: \"i keep pressing yes but it does shoot instead… im getting attacked in the background\"): round the people you talk to no monster comes in and its shots fizzle; ⚔️ says Yes there", () => {
        assert.match(page, /const SAFE_R = 100;/);
        assert.match(page, /const safeSpots = \(\) => \(G && plan && plan\.mode !== "lobby" \? G\.things\.filter\(t => t\.kind === "qnpc" \|\| t\.kind === "folk" \|\| isHoly\(t\)\) : \[\]\);/, "quest folk, guards and scouts, the holy places");
        assert.match(page, /const promptSafe = \(\) => \(near && near\.kind === "exit"\) \|\| onSafeGround\(\) \|\| \(!G\.boss && !G\.enemies\.some\(e => [^\n]*< 220\)\);/, "⚔️ / Space say Yes beside someone; elsewhere only a monster close by makes it a fight");
        assert.match(page, /const ring = ringAt\(SAFE, e\.x, e\.y, e\.r\);\n\s*if \(ring\) \{/, "monsters pushed out of it");
        assert.match(page, /if \(pSafe && !e\.wild\) \{ e\.aiming = false; continue; \}/, "…hold off while you're on it");
        assert.match(page, /if \(pSafe\) e\.angry = false;/, "…the wild ones lose interest");
        assert.match(page, /if \(s\.from !== "p" && ringAt\(SAFE, s\.x, s\.y\)\) \{ s\.dead = true;/, "their shots fizzle at the edge");
        assert.doesNotMatch(page, /onSafeGround\(\)\) return;/, "no blanket shield in hurtPlayer: nothing gets to you, but a fall still counts");
    });
    test("📜 your quest looks like a button (2026-12-12, the user: \"make the quest at the left look clickable so people know to press it to guide them\")", () => {
        assert.match(page, /\.tag\.quest::after \{ content: "🧭";/, "a 🧭 on it");
        assert.match(page, /\.tag\.quest:active \{ transform: translateY\(2px\);/, "it presses in");
        assert.match(page, /\.tag\.quest\.guiding::after \{ content: "🧭"; background: #7ddc92;/, "🧭 green while the dots are out");
        assert.match(page, /\$\("questTag"\)\.classList\.toggle\("guiding", questBtnWas\)/);
        assert.match(page, /@media \(prefers-reduced-motion: reduce\) \{ \.tag\.quest\.nudge \{ animation: none; \} \}/, "the pulse stops for reduced motion");
        assert.match(page, /if \(!localStorage\.getItem\(QUEST_TAPPED\)\) \$\("questTag"\)\.classList\.add\("nudge"\)/, "it pulses till you've tapped it once");
        // (2026-12-16, the user: "it should only take a small portion. and when u click on the quest then the full quest pops up")
        assert.match(page, /max-width: min\(100%, 230px, 36vw\)/, "a small part of the screen");
        assert.match(page, /display: block; white-space: nowrap; text-overflow: ellipsis; overflow: hidden;/, "one line, cut off with …");
        assert.match(page, /\$\("questTag"\)\.addEventListener\("click", \(e\) => \{ e\.stopPropagation\(\); if \(running && !G\.over && !paused\) \{ questTapped\(\); questSheet\(\); \} \}\);/, "tapped: the whole quest");
        assert.match(page, /<h2>📜 Your quest<\/h2><p class="sub quest-full">\$\{esc\(\$\("questTag"\)\.textContent\)\}<\/p>/);
        assert.match(page, /id: "questGuide", go: \(\) => \{ closeSheet\(\); guideQuest\(\); \} \}/, "…with 🧭 Guide me");
        assert.match(page, /id: "questAll", go: \(\) => \{ closeSheet\(\); openPanel\("quests"\); \} \}/, "…and all your quests");
    });
    test("🗺️ the big map: the important places only (2026-12-16, the user: \"if u add all the humans in there it gets very cluttered\")", () => {
        const mf = between("function mapFeatures() {", "function openBigMap() {");
        assert.match(mf, /if \(t\.kind === "folk" && questWantsTalk\(`\$\{t\.role\}:\$\{t\.road\}`\)\) add\(/, "a guard or scout only when your quest wants a word");
        assert.match(mf, /if \(t\.kind === "qnpc" && questWantsTalk\(t\.npc\)\) add\(/, "townsfolk the same");
        assert.match(mf, /if \(t\.kind === "house" && ownsHouse\(t\.house\)\)/, "only the house you own");
        assert.match(mf, /if \(isHoly\(t\) && t\.kind !== "shrine"\)/, "no wayside shrines");
        assert.match(mf, /if \(t\.kind === "town"\) add\(/, "the town");
        assert.match(page, /feats\.filter\(f => f\.icon === "🏘️"\)\.forEach\(f => \{[^}]*g\.fillText\(f\.label, mx\(f\.x\), my\(f\.y\) \+ 17\); \}\);/, "…with its name under it");
    });
    test("❤️ back in Hearthmoor (or your own home) — HP and mana full; somewhere else (2026-12-12: Saltmere, the Pale Isles) you come in as you are; out there it's potions, levels or 🙏 a holy place", () => {
        const sr = between("function startRun(p) {", "\n    }\n");
        assert.match(sr, /keepVit\(\);[^\n]*\n(?:\s*\/\/[^\n]*\n)+\s*const backFull = p\.mode === "lobby" \|\| \(!!p\.home && p\.home === myHome\(\)\), healed = backFull && \(vit\(\)\.hp < 1 \|\| vit\(\)\.mana < 1\);\s*if \(backFull\) \{ save\.vit = \{ hp: 1, mana: 1 \}; writeSave\(save\); \}\s*plan = p;/, "filled before the place is built (the player's HP comes from save.vit)");
        assert.ok(sr.indexOf("save.vit = { hp: 1, mana: 1 }") < sr.indexOf("G.player = {"));
        assert.match(sr, /runBuffs = \[\.\.\.new Set\(\[\.\.\.elixirs, \.\.\.holyNow\(\)\.on\]\)\]/, "today's blessings go everywhere with you");
        // ❤️ in town you're full whatever changes (2026-12-12, the user: "each time i login my hp is at 60/90 and mana half")
        assert.match(page, /if \(home\) \{ p\.hp = p\.maxHp; p\.mana = p\.maxMana; \}/, "refreshStats in town: full to the new max");
        assert.match(page, /Object\.assign\(p, \{ maxHp: stats\.hp, hp: stats\.hp, maxMana: stats\.mana, mana: stats\.mana \}\);/, "your account's save loading in town (applyOutfit): full");
        assert.match(page, /if \(p && was && plan\.mode !== "lobby"\) \{ p\.hp = Math\.max\(1,/, "a point out and back in never heals — out there (in town you're full anyway)");
    });
    test("🙏 ⛪ the chapel by Hearthmoor, 🛕 the Temple of the Tides in Saltmere, ⛩️ shrines by each camp and in each home — clear of monsters and walls", () => {
        const m = D.worldMap(), T = m.town;
        assert.ok(m.chapel && m.chapel.kind === "chapel" && m.chapel.x < T.x - T.half - 100 && m.chapel.y < T.y - T.half - 100, "north-west of the town, in the meadow");
        assert.ok(!D.worldBlocked(m, m.chapel.x, m.chapel.y - 16, 30), "nothing in its way");
        assert.ok(m.packs.every(pk => Math.hypot(pk.x - m.chapel.x, pk.y - m.chapel.y) > 200), "no pack on its doorstep");
        assert.deepEqual(m.shrines.map(x => x.road).sort(), [...D.ROADS].sort(), "one shrine by each land's camp");
        m.shrines.forEach(sh => { const c = m.camps.find(c0 => c0.road === sh.road); assert.ok(Math.hypot(sh.x - c.x, sh.y - c.y) < 90, sh.id + " by its camp"); assert.ok(!D.worldBlocked(m, sh.x, sh.y, 10), sh.id + " clear"); assert.ok(m.packs.every(pk => Math.hypot(pk.x - sh.x, pk.y - sh.y) > 120), sh.id + " not in a pack"); });
        Object.keys(D.HOMES).forEach(id => { const h = D.homeMap(id); assert.equal(h.holy.kind, id === "saltmere" ? "temple" : "shrine", id); assert.ok(!D.homeBlocked(h, h.holy.x, h.holy.y, 22) && Math.hypot(h.holy.x - h.hub.x, h.holy.y - h.hub.y) < 150, id + ": in the courtyard's clear ring"); });
        assert.equal(new Set([m.chapel.id, ...m.shrines.map(x => x.id), ...Object.keys(D.HOMES).map(id => D.homeMap(id).holy.id)]).size, 1 + 4 + Object.keys(D.HOMES).length, "each prays on its own");
        Object.values(D.HOLY).forEach(H => assert.ok(D.BLESSINGS[H.bless], H.name));
        assert.equal(D.blessText("grace"), "+20 ❤️ HP · +20 🔷 Mana");
        // a day's prayers: the places you've prayed at and the blessings, kept the day — gone the next
        assert.deepEqual(D.cleanHoly({ day: "2026-12-11", used: ["chapel"], on: ["grace", "nope", "__proto__"] }, "2026-12-11"), { day: "2026-12-11", used: ["chapel"], on: ["grace"] });
        assert.deepEqual(D.cleanHoly({ day: "2026-12-11", used: ["chapel"], on: ["grace"] }, "2026-12-12"), { day: "2026-12-12", used: [], on: [] });
        assert.deepEqual(D.cleanHoly(null, "d"), { day: "d", used: [], on: [] });
        const pray = between("function prayAt(t) {", "\n    }\n");
        assert.match(pray, /if \(!G \|\| G\.over \|\| h\.used\.includes\(t\.id\)\) return;/, "once a day each");
        assert.match(pray, /refreshStats\(\);\s*const p = G\.player; p\.hp = p\.maxHp; p\.mana = p\.maxMana;/, "full — with the blessing in");
    });
    test("the page: each place opens what it says; selling and the smith take from your bag first, then pay or make", () => {
        const os = between("function openStation(id) {", "\n    }\n");
        assert.match(os, /if \(id === "hall"\) return openPanel\("profile"\);\s*if \(id === "smith"\) return openPanel\("smith"\);\s*if \(id === "market"\) return openPanel\("market"\);\s*if \(id === "board"\) return openBoard\(\);/);
        const make = between("function smithMake(i) {", "\n    }\n");
        assert.match(make, /if \(!canMake\(r\) \|\| gold\(\) < fee\) return closeSheet\(\);/);
        assert.ok(make.indexOf("save.gold = gold() - fee;") > make.indexOf("D.bagTake(b,") && make.indexOf("gainItem(r[2]") > make.indexOf("save.gold = gold() - fee;"), "what goes in comes out of the bag, then the fee, then what he made");
        assert.match(page, /if \(h\.walked\) \{\s*marketDay\(\)\.no\[d\.buy \? "buy:" \+ d\.id : marketKey\(d\.id, d\.e\)\] = true; writeSave\(save\);/, "he walked: not that thing again today (selling or buying)");
        assert.match(page, /function startHaggle\(x\) \{\s*if \(marketDay\(\)\.no\[marketKey\(x\.id, x\.e\)\]\) return;/);
        assert.match(page, /deal = \{ \.\.\.x, buy: false, h: D\.haggleFor\(x\.id, x\.n, x\.e, sgtDay\(\), stats\.luck\), ask: null \};/, "his mood: the day's (and 🍀 your luck)");
        assert.match(page, /deal = \{ buy: true, id, n: x\.n, e: x\.e \|\| null, h: D\.haggleBuyFor\(id, x\.n, sgtDay\(\), stats\.luck, x\.e\), ask: null \};/, "…buying too");
    });
    test("📋 the page: a hunt counts what you beat once you've taken it (not a boss), up to what's asked; a claim pays once; a fetch takes from your bag", () => {
        assert.match(page, /if \(!e\.boss\) questKill\(e\.type\);/);
        const qk = between("function questKill(type) {", "\n    }\n");
        assert.match(qk, /B\.active\.forEach\(q => \{\s*if \(q\.kind !== "hunt" \|\| q\.target !== type \|\| \(q\.have \|\| 0\) >= q\.n\) return;\s*q\.have = \(q\.have \|\| 0\) \+ 1;/, "only the hunts you've taken count");
        const act = between("function boardAct(el) {", "\n    }\n");
        assert.match(act, /if \(B\.active\.length >= D\.boardTakes\(hero\(\)\.lv\)\) return openBoard\(/, "only so many at once");
        assert.match(act, /if \(!q \|\| questHave\(q\) < q\.n\) return openBoard\(\);\s*if \(q\.kind === "bring" && !D\.bagTake\(inv\(\), q\.target, q\.n\)\) return openBoard\(\);\s*B\.active\.splice\(i, 1\);[^\n]*save\.gold = gold\(\) \+ q\.pay;/, "a claim pays once (it's gone from your quests)");
        assert.match(page, /if \(B\.slot !== slot\) \{ B\.slot = slot; B\.done = \[\]; \}/, "a new batch: what you'd taken stays (B.active)");
        assert.match(page, /return boardMemo\.list\.filter\(q => !B\.active\.some\(a => a\.id === q\.id\) && !B\.done\.includes\(q\.id\)\);/, "the board: what you haven't taken or handed in");
    });
    test("a sheet or panel opening clears the place's name banner (it sat over it) — other messages stay", () => {
        assert.match(page, /function dropBanner\(\) \{ const t = \$\("toast"\); if \(t\.dataset\.banner\) \{/);
        assert.match(page, /sheetBtns = btns \|\| \[\];\s*sheetLast = \{ html, btns: sheetBtns \};[^\n]*\n\s*dropBanner\(\);/);
        assert.match(page, /panel = kind;\s*dropBanner\(\);/);
    });
});

describe("🌍 the open world (stage 2): one map — the town in the middle, the four lands round it", () => {
    const page = read("dungeon.html");
    const M = D.worldMap();
    test("each land is its own map turned to face the town: every point lands in it and comes back at the same depth", () => {
        for (const road of D.ROADS) {
            const L = D.LANDS[road], r = D.rng("land:" + road);
            for (let i = 0; i < 300; i++) {
                const x = 1 + r() * (D.WILDS.pw - 2), y = 1 + r() * (D.WILDS.ph - 2), [X, Y] = L.to(x, y);
                assert.equal(D.landAt(X, Y), road);
                assert.ok(Math.abs(D.landDepth(road, X, Y) - y) < 1e-6);
                assert.equal(D.worldZoneAt(X, Y).zone, D.zoneAt(road, y), "the same zone as on its own map");
            }
            // its gate side faces the town, its lair is at the far edge
            const entry = M.lands[road].entry, lair = M.lairs.find(l => l.road === road), c = M.town;
            assert.ok(Math.hypot(entry.x - c.x, entry.y - c.y) < Math.hypot(lair.x - c.x, lair.y - c.y) - 600, `${road}: the lair's far out`);
        }
        assert.equal(D.landAt(M.town.x, M.town.y), null, "the middle is the meadow and the town");
        assert.equal(D.worldZoneAt(M.town.x, M.town.y + 300), null);
        assert.deepEqual([D.WORLD.pw, D.WORLD.ph], [D.WORLD.side * 2 + D.WORLD.mid, D.WORLD.side * 2 + D.WORLD.mid]);
    });
    test("everything's there — every land's packs, things to gather, crates, camp and lair, the town's four gates — and you can walk to all of it from a gate", () => {
        const one = (road) => D.regionMap(road);
        for (const road of D.ROADS) {
            const m = one(road);
            assert.equal(M.packs.filter(p => p.road === road && !p.meadow).length, m.packs.length);
            assert.equal(M.nodes.filter(p => p.road === road).length, m.nodes.length);
            assert.equal(M.obstacles.filter(p => p.road === road).length, m.obstacles.length);
            assert.equal(M.props.filter(p => p.road === road).length, m.props.length, `${road}: its crates and barrels`);
            assert.ok(m.props.length > 0);
            assert.deepEqual(M.lairs.filter(p => p.road === road).map(l => [l.tier, l.boss]), [[3, D.REGIONS[road].boss], [2, D.REGIONS[road].lesser[1]], [1, D.REGIONS[road].lesser[0]]]);
        }
        assert.deepEqual(Object.keys(M.town.gates).sort(), [...D.ROADS].sort());
        const step = 8, W = Math.ceil(D.WORLD.pw / step), H = Math.ceil(D.WORLD.ph / step);
        const free = (gx, gy) => gx >= 0 && gy >= 0 && gx < W && gy < H && !D.worldBlocked(M, gx * step + 4, gy * step + 4, 6);
        const seen = new Uint8Array(W * H), g = M.town.gates.south, q = [[Math.floor(g.x / step), Math.floor(g.y / step)]];
        assert.ok(free(...q[0]), "you can stand at the gate");
        seen[q[0][1] * W + q[0][0]] = 1;
        while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (free(nx, ny) && !seen[ny * W + nx]) { seen[ny * W + nx] = 1; q.push([nx, ny]); } } }
        const reach = (p) => { const gx = Math.floor(p.x / step), gy = Math.floor(p.y / step); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (seen[(gy + dy) * W + gx + dx]) return true; return false; };
        [...M.packs, ...M.nodes, ...M.props, ...M.lairs, ...M.camps, ...Object.values(M.town.gates)].forEach(p => assert.ok(reach(p), `${p.road || "a gate"} at ${Math.round(p.x)},${Math.round(p.y)} can be reached`));
        // the corners are cliffs, the town's walls solid
        [[100, 100], [D.WORLD.pw - 100, 100], [100, D.WORLD.ph - 100], [D.WORLD.pw - 100, D.WORLD.ph - 100]].forEach(([x, y]) => assert.ok(D.inCorner(x, y) && D.worldBlocked(M, x, y)));
        assert.ok(D.worldBlocked(M, M.town.x, M.town.y) && !D.worldBlocked(M, M.town.x, M.town.y + M.town.half + 60));
    });
    test("the page: one map as big as the world; cliffs in the corners; the town's walls solid, its gates take you in; far-off monsters sleep", () => {
        assert.match(page, /const WILDS_LAYOUT = \{ rooms: \[\{ id: 0, x0: 1, y0: 1, type: "wilds", w: D\.WORLD\.pw \/ TILE \+ 3, h: D\.WORLD\.ph \/ TILE \+ 3 \}\], links: \[\], theme: "wilds", mult: 1, mw: D\.WORLD\.pw \/ TILE \+ 6, mh: D\.WORLD\.ph \/ TILE \+ 6 \};/);
        assert.match(page, /MW = f\.mw \|\| GRID \* CELL_W; MH = f\.mh \|\| GRID \* CELL_H;/, "the map's size: the layout's");
        assert.match(page, /if \(D\.inCorner\(\(tx \+ 0\.5\) \* TILE - ox, \(ty \+ 0\.5\) \* TILE - oy\)\) tiles\[ty \* MW \+ tx\] = WALL;/);
        assert.match(page, /solid\(T\.x - half, T\.y - half, T\.x \+ half, T\.y \+ half\);/);
        assert.match(page, /G\.things\.push\(\{ kind: "exit", gate: road, x: a\.x, y: a\.y \}\);/);
        assert.match(page, /if \(t\.kind === "exit"\) \{ G\.homeGate = t\.gate \|\| null; return endRun\(true\); \}/);
        assert.match(page, /if \(won && plan\.mode === "wilds"\) \{[\s\S]{0,300}save\.gold = gold\(\) \+ shards; writeSave\(save\);[\s\S]{0,900}startLobby\(gate\);/, "🏘️ back in: straight into town at that gate, the shards kept");
        assert.match(page, /if \(e\.wild && !e\.angry && d > 900\) continue;/, "far across the world: asleep");
        assert.match(page, /const alive = new Set\(\); for \(const e of G\.enemies\) if \(!e\.dead && e\.pack != null\) alive\.add\(e\.pack\);/, "a pack's back once it's gone (counted once a frame)");
    });
});

describe("📖 every thing says what it does · ❤️ no free healing · ⌨️ Space presses any button", () => {
    const page = read("dungeon.html");
    test("📖 every material, potion, bag and piece of gear has a description (gear: what it is and how it fights)", () => {
        Object.keys(D.ITEMS).forEach(id => { const d = D.itemDesc(id); assert.ok(typeof d === "string" && d.length >= 20, `${id}: "${d}"`); });
        Object.keys(D.ITEMS).filter(id => D.ITEMS[id].kind === "mat").forEach(id => assert.ok(D.MAT_DESC[id], `${id}: its own words`));
        assert.match(D.itemDesc("moss"), /glows/i, "glow moss: what it is");
        const W = D.ITEMS.ironSword.weapon && D.WEAPONS[D.ITEMS.ironSword.weapon];
        if (W) assert.ok(D.itemDesc("ironSword").includes(W.name), "a weapon: what it fights as");
        assert.equal(D.itemDesc("nope"), ""); assert.equal(D.itemDesc("__proto__"), "");
    });
    test("❤️ your HP and mana go with you — town and the world; fallen, you wake half; nothing tops you up but the tavern, potions or a level up", () => {
        assert.match(page, /const VIT_AFTER_FALL = 0\.5;/);
        assert.match(page, /function keepVit\(\) \{[^\n]*save\.vit = G\.over && p\.hp <= 0 \? \{ hp: VIT_AFTER_FALL, mana: VIT_AFTER_FALL \} : \{ hp: p\.hp \/ p\.maxHp, mana: p\.mana \/ Math\.max\(1, p\.maxMana\) \};/);
        assert.match(page, /function startRun\(p\) \{\s*keepVit\(\);/);
        assert.match(page, /hp: Math\.max\(1, Math\.round\(stats\.hp \* vit\(\)\.hp\)\), maxHp: stats\.hp, mana: Math\.round\(stats\.mana \* vit\(\)\.mana\),/);
        assert.doesNotMatch(page, /hp: G\.player\.maxHp, mana: G\.player\.maxMana/, "a new place doesn't fill you up");
        const rs = page.slice(page.indexOf("function refreshStats(weaponToo) {"), page.indexOf("function gainItem"));
        assert.doesNotMatch(rs, /hp: stats\.hp,/, "a change of gear doesn't either");
    });
    test("⌨️ a sheet's buttons: ← → ↑ ↓ choose (lit up), Space or Enter presses — a trader's 👋 Bye too", () => {
        assert.match(page, /if \(step && !e\.repeat\) \{ moveSheetSel\(step\); e\.preventDefault\(\); return; \}\s*if \(pick && !e\.repeat\) \{ const b = sheetSelBtn\(\); if \(b\) b\.click\(\); \}/);
        assert.match(page, /const main = \$\("sheetCard"\)\.querySelector\("\.big-btn:not\(\[disabled\]\)"\) \|\| \$\("sheetCard"\)\.querySelector\("\[data-sb\]:not\(\[disabled\]\)"\) \|\| all\[0\];/, "the main button — or the first along the bottom");
        assert.match(page, /body\.kbd \.sheet \.ksel \{ outline: 3px solid #ffd24a;/);
        assert.match(page, /addEventListener\("pointerdown", \(\) => document\.body\.classList\.remove\("kbd"\), true\);/, "lit up only while you use the keyboard");
    });
});

describe("🏪 the market both ways · 📋 the board through the day · 📜 recipe tiles · 💨 sprint · 🎁 bundles · 🌟 level-ups", () => {
    const page = read("dungeon.html");
    test("📊 the market rate sits between what Gideon pays and what he asks — and you can't buy from him to sell on (to him, or to Mara)", () => {
        Object.keys(D.ITEMS).forEach(id => {
            const v = D.sellPrice(id), rate = D.marketRate(id);
            assert.ok(v * D.HAGGLE.top[1] <= rate * 1.0001 || v * D.HAGGLE.top[1] < v * D.MARKET.buyLow[0], id);
            assert.ok(Math.ceil(v * D.MARKET.buyLow[0]) > v * D.HAGGLE.top[1], `${id}: his lowest beats his best offer`);
            assert.ok(D.MARKET.buyLow[0] > D.TRADE.collectorPays, `${id}: and Mara's double`);
        });
        assert.equal(D.marketRate("bone", 1, 5), D.marketRate("bone") * 5);
    });
    test("🛒 buying: he asks above the rate; offer less and he comes down — never below his lowest; far too low insults him; push on and he walks", () => {
        let h = D.haggleBuyStart(100, () => 0.5), was = h.offer;
        assert.ok(h.offer > 100 * D.MARKET.rate && h.top < h.offer && h.top >= Math.ceil(100 * D.MARKET.buyLow[0]));
        for (let i = 0; i < 12 && h.deal == null && !h.walked; i++) { h = D.haggleOffer(h, Math.round(h.top * 0.95)); if (h.deal == null && !h.walked) { assert.ok(h.offer <= was && h.offer >= h.top, `${was} → ${h.offer}`); was = h.offer; } }
        assert.ok(h.walked || h.offer === h.top, "he comes down to his lowest, then holds");
        const g = D.haggleBuyStart(100, () => 0.5), t = D.haggleTake(g); assert.equal(t.deal, g.offer, "🤝 pay his price");
        assert.equal(D.haggleOffer(g, g.offer + 50).deal, g.offer, "offer more than he asks: you pay what he asks");
        const ins = D.haggleOffer(g, Math.floor(g.top * 0.5)); assert.equal(ins.said, "scoff"); assert.equal(ins.offer, g.offer);
        assert.ok(D.haggleOffer(ins, Math.floor(g.top * 0.5)).walked, "insult him twice: he walks");
        for (let seed = 0; seed < 40; seed++) { const r = D.rng("buy" + seed); let x = D.haggleBuyStart(5 + seed * 13, r); for (let i = 0; i < 30 && x.deal == null && !x.walked; i++) x = D.haggleOffer(x, Math.max(1, x.offer - 1 - Math.floor(r() * x.value))); if (x.deal != null) assert.ok(x.deal >= x.top, `seed ${seed}: paid ${x.deal} ≥ his lowest ${x.top}`); }
    });
    test("🛒 today's wares: the same for everyone, materials in lots, no boss's treasures — each once a day; his mood for each the same all day", () => {
        const a = D.marketStock("2026-12-03");
        assert.deepEqual(a, D.marketStock("2026-12-03")); assert.notDeepEqual(a, D.marketStock("2026-12-04"));
        assert.equal(a.length, D.MARKET.stock.mat + D.MARKET.stock.potion + D.MARKET.stock.gear);
        a.forEach(x => { assert.ok(D.ITEMS[x.id] && !D.BOSS_MATS.includes(x.id) && !D.ITEMS[x.id].junk, x.id); assert.equal(x.n, D.ITEMS[x.id].kind === "mat" ? D.MARKET.lot : 1); assert.equal(x.rate, D.marketRate(x.id, x.e, x.n)); assert.equal(!!x.e, D.isGear(x.id), "his gear: a piece as it rolled"); if (x.e) assert.deepEqual(D.gearEntry(x.e), x.e); });
        assert.deepEqual(D.haggleBuyFor("bone", 5, "2026-12-03"), D.haggleBuyFor("bone", 5, "2026-12-03"));
        assert.match(page, /if \(gold\(\) < d\.h\.deal \|\| marketDay\(\)\.bought\[d\.id\]\) \{ closeSheet\(\); return renderPanel\(\); \}/, "paid only if you can, once a day");
        assert.match(page, /save\.gold = gold\(\) - d\.h\.deal; marketDay\(\)\.bought\[d\.id\] = true; bump\("deals"\); writeSave\(save\);/);
        assert.match(page, /<div class="hag-rate" id="hagRate">📊 Market rate: <b>🔶 \$\{rate\}<\/b>/, "📊 the haggle shows the market rate");
        assert.match(page, /data-mtab="sell">💰 Sell to him<\/button><button type="button" class="chip\$\{marketTab === "buy" \? " on" : ""\}" data-mtab="buy">🛒 Buy from him<\/button>/);
    });
    test("📜 recipes as small tiles, several to a row; tap one: what it makes — and 🔥 into the furnace", () => {
        assert.match(page, /\.recipe-list \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(112px, 1fr\)\);/);
        assert.match(page, /return itemSheet\(r\[2\], false, null, \{ label: canMake\(r\) \? "🔥 Put them in the furnace" : "🔥 Into the furnace…", id: "useRecipeGo", go: \(\) => \{ closeSheet\(\); useRecipe\(r\); \} \}\);/);
        assert.match(page, /if \(extra\) btns\.unshift\(\{ \.\.\.extra, main: true \}\);/);
    });
    test("💨 Sprint and your ability: labelled buttons; holding Sprint (or Shift) runs faster", () => {
        assert.match(page, /id="dashBtn" aria-label="Sprint \(Shift\) — tap to dash, hold to run" data-label="Sprint · Shift"/);
        assert.match(page, /if \(\$\("skillBtn"\)\.dataset\.label !== `\$\{ab\.name\}\$\{ROMAN\[ab\.rank\]\} · Q`\) \{ \$\("skillBtn"\)\.dataset\.label = `\$\{ab\.name\}\$\{ROMAN\[ab\.rank\]\} · Q`; \$\("skillBtn"\)\.dataset\.short = `\$\{ab\.name\}\$\{ROMAN\[ab\.rank\]\}`; \}/, "the ability's own name (and its rank: Fireball II); on a touch screen just the name");
        assert.match(page, /@media \(hover: none\) and \(pointer: coarse\) \{ \.act\[data-short\]::after \{ content: attr\(data-short\);/, "📱 no keyboard hints on a touch screen (2026-12-12: tidier controls)");
        assert.match(page, /data-label="Sprint · Shift" data-short="Sprint"/);
        assert.match(page, /\.weapon-chip \{ position: absolute; right: 64px; transform: translateX\(50%\); bottom: calc\(10px/, "what you hold: a badge under ⚔️, not floating");
        assert.match(page, /if \(localStorage\.getItem\("kih_keep_moved"\)\) \$\("stickHint"\)\.style\.display = "none";/, "\"drag to move\" only till you've moved once");
        assert.match(page, /\.act\[data-label\]::after \{ content: attr\(data-label\);/);
        assert.match(page, /if \(input\.sprint && moving && !talking\) \{ sp \*= SPRINT;/);
        assert.match(page, /holdBtn\(\$\("dashBtn"\), "sprint"\);/);
    });
    test("🎁 a bundle opens with what's inside popping out — scroll along, tap one; 📖 tap a thing in any sheet (← Back to it)", () => {
        assert.match(page, /return showBundle\(got\);/);
        assert.match(page, /<b>You received \$\{got\.length\} things!<\/b>/);
        assert.match(page, /\.reveal \{ display: flex; gap: 10px; overflow-x: auto;/);
        assert.match(page, /const ii = e\.target\.closest\("\[data-iinfo\]"\);\s*if \(ii && D\.ITEMS\[ii\.dataset\.iinfo\] && !e\.target\.closest\("\[data-sb\]"\)\) \{ const prev = sheetLast; return itemSheet\(ii\.dataset\.iinfo, false, instOf\(ii\), prev && \{ label: "← Back",/);
    });
    test("⚡ the town draws fast: people are drawn once into a picture (not their SVG every frame); the ground keeps a screenful of chunks", () => {
        assert.match(page, /ctx\.drawImage\(npcSprite\(who, w, h\), x - w \/ 2, feet - h, w, h\);/, "a person: stamped from a cached picture");
        assert.doesNotMatch(page, /ctx\.drawImage\(im, x - w \/ 2, feet - h, w, h\);/);
        assert.match(page, /if \(chunks\.size > chunkKeep\(\)\) chunks\.delete/, "the ground: as many chunks as a screen shows, and more");
        assert.match(page, /const chunkKeep = \(\) => \{ const span = CHUNK \* TILE; return Math\.max\(20, \(Math\.ceil\(innerWidth \/ scale \/ span\) \+ 2\) \* \(Math\.ceil\(innerHeight \/ scale \/ span\) \+ 2\) \+ 6\); \};/);
    });
    test("🌟 a level up stops the game and your points come up to spend (after a sheet you're in)", () => {
        assert.match(page, /askSpend\(\); \/\/ \(the game stops: your points come up to spend\)/);
        assert.match(page, /if \(!\$\("sheet"\)\.hidden \|\| !\$\("prologue"\)\.hidden\) \{ spendAfter = true; return; \}\s*levelPop = true; openPanel\("skills"\);/);
        assert.match(page, /if \(spendAfter\) \{ spendAfter = false; setTimeout\(askSpend, 60\); \}/);
    });
});

describe("📱 a phone held sideways · ⬅ leaving keeps everything · 🛠️ under maintenance", () => {
    const page = read("dungeon.html"), app = read("appState.js"), games = read("games.html");
    test("📱 sideways, not tall: nothing over ⚔️ — the ⬅ button's gone (☰ has it), 🎒 beside the map; the ✅ Yes / ✖ No box at the bottom, its question in sight", () => {
        assert.doesNotMatch(page, /id="backBtn"|#backBtn/, "no big ⬅ button over the fight buttons");
        const m = page.slice(page.indexOf("@media (orientation: landscape) and (max-height: 430px) {"), page.indexOf("        }", page.indexOf("@media (orientation: landscape) and (max-height: 430px) {")) + 9);
        // (2026-12-15: 🎒 up in the top row with 📜 🏆 ⏸ — on a short screen the fight buttons had climbed onto it and the map)
        assert.match(m, /#bagBtn, body\.in-lobby #bagBtn \{ position: static; width: 38px; height: 38px;[^}]*margin-left: auto; \}/);
        assert.match(page, /<button type="button" class="hud-btn" id="bagBtn" aria-label="Your bag \(B\)" title="Your bag \(B\)">🎒<\/button>\s*<button type="button" class="hud-btn" id="questBtn"/, "🎒 in the top row's markup");
        assert.match(m, /#mini \{ top: calc\(54px \+ env\(safe-area-inset-top, 0px\)\); width: clamp\(76px, 28vh, 108px\); height: clamp\(76px, 28vh, 108px\); \}/, "the map: smaller on a short screen");
        assert.match(m, /body #skillBtn \{ right: 100px; bottom: calc\(72px/, "the ability button lower (\"body\": the button's own rule comes later in the page)");
        assert.match(m, /\.prompt \{ bottom: calc\(8px \+ env\(safe-area-inset-bottom, 0px\)\); left: 140px; right: 220px; width: auto; max-width: 340px; margin: 0 auto; transform: none;/, "the question box: at the bottom, in the gap between the stick and the buttons");
    });
    test("🚪 leaving (☰ → Exit, red — 2026-12-12: \"back to games… makes me think im going to games… change that to exit\") keeps everything — the trip's shards into your pouch, how full you are; the page put away keeps them too", () => {
        assert.match(page, /btns\.push\(\["exit", "🚪 Exit", \(\) => leaveKeep\(\)\]\);/, "in every place, the city and the world");
        assert.match(page, /\.exit-btn \{ display: block;[^}]*background: linear-gradient\(180deg, #e3474f, #a81f2b\)/, "a red button");
        assert.doesNotMatch(page, /Back to Games/, "no \"Back to Games\" anywhere");
        assert.match(page, /function bankTrip\(\) \{ if \(G && plan && plan\.mode === "wilds" && !G\.over && G\.loot && G\.loot\.gold > 0\) \{ save\.gold = gold\(\) \+ G\.loot\.gold; G\.loot\.gold = 0; \} \}/);
        assert.match(page, /function leaveKeep\(\) \{ bankTrip\(\); keepVit\(\); writeSave\(save\); cloudNow\(\); goBack\(\); \}/);
        assert.match(page, /if \(document\.hidden\) \{ if \(typeof keepVit === "function" && G && !G\.over\) \{ bankTrip\(\); keepVit\(\); \} cloudNow\(\); \}/);
    });
    test("🛠️ the maintenance switch (KEEP_OPEN): open — everyone; closed — only the owner's account (ADMIN_UID), everyone else gets the notice, on Games and from the link", () => {
        assert.match(app, /const KEEP_OPEN = true;/, "open to everyone again (2026-12-17) — false closes it for maintenance");
        // the check: in AppState, where the signed-in user is known (outside it, it couldn't see them — it threw, and kept even the owner out)
        const fnAt = app.indexOf("function canPlayKeep()"), scopeAt = app.indexOf("const AppState = (function () {"), userAt = app.indexOf("let currentUser = null;", scopeAt);
        assert.ok(scopeAt >= 0 && userAt > scopeAt && fnAt > userAt, "canPlayKeep sits inside AppState, after currentUser");
        const src = app.slice(fnAt, app.indexOf("\n", fnAt));
        assert.equal(src.trim(), "function canPlayKeep() { const u = currentUser; return KEEP_OPEN || (!!u && u.uid === ADMIN_UID); }");
        const run = (open, user) => new Function("KEEP_OPEN", "ADMIN_UID", "currentUser", src + "; return canPlayKeep();")(open, "OWNER", user);
        assert.deepEqual([run(false, { uid: "OWNER" }), run(false, { uid: "someone" }), run(false, null), run(true, null), run(true, { uid: "someone" })], [true, false, false, true, true], "closed: only the owner; open: everyone");
        assert.match(app, /getIdToken, canPlayKeep,/, "AppState.canPlayKeep");
        const gate = app.slice(app.indexOf("const KEEP_OPEN"), app.indexOf("function canPlayKeep")) + app.slice(app.indexOf("function canPlayKeep"), app.indexOf("\n", app.indexOf("function canPlayKeep")));
        assert.ok(!/@|mail/i.test(gate), "no email in it — the account's id");
        assert.match(page, /let ok = false; try \{ ok = !!A && \(!A\.canPlayKeep \|\| A\.canPlayKeep\(\) === true\); \} catch \(e\) \{ ok = false; \}/, "anything wrong: kept out");
        assert.match(page, /async function keepGate\(\) \{\s*\$\("maint"\)\.hidden = false; freeze\(true\);/, "the notice first, the game frozen behind it");
        assert.match(page, /makeHeroImg\(\); startLobby\(\); loadMe\(\); prologueWhenReady\(\); keepGate\(\);/);
        assert.match(page, /\.maint \{ position: fixed; inset: 0; z-index: 9000;/, "over everything");
        assert.match(games, /async function openKeep\(\) \{\s*if \(!\(await keepAllowed\(\)\)\) \{/, "Games: tapping it says sorry");
        assert.match(games, /return !A\.canPlayKeep \|\| A\.canPlayKeep\(\) === true; \} catch \(e\) \{ return false; \}/);
    });
});

describe("🏆 The Keep's achievements (stage 4): the only way anything real leaves it — checked by the server, once each", () => {
    const page = read("dungeon.html");
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("the list: tiered like the site's — one row for each thing counted (no repeats), targets going up, every tier a reward, a small fixed cap", () => {
        assert.equal(new Set(D.KEEP_ACH.map(a => a.id)).size, D.KEEP_ACH.length);
        assert.equal(new Set(D.KEEP_ACH.map(a => a.stat)).size, D.KEEP_ACH.length, "one row for each thing counted — no repeats (kills100 + kills1000 was two)");
        assert.equal(new Set(D.KEEP_ACH.map(a => a.name)).size, D.KEEP_ACH.length, "no two with the same name");
        const gearOut = D.KEEP_ACH.flatMap(a => a.rewards.filter(R => R.gear).map(R => R.gear.r));
        assert.ok(gearOut.filter(r => r === "epic").length <= 3 && !gearOut.includes("legendary"), "not much: a few Epics at most, never Legendary (" + gearOut + ")");
        const stats = D.keepAchStats({});
        D.KEEP_ACH.forEach(a => {
            assert.ok(a.stat in stats, `${a.id}: counts ${a.stat}`);
            assert.equal(a.rewards.length, a.targets.length, `${a.id}: a reward for every tier`);
            a.targets.forEach((t, i) => assert.ok(Number.isInteger(t) && t >= 1 && (i === 0 || t > a.targets[i - 1]), `${a.id}: targets go up`));
            a.rewards.forEach((R, i) => {
                assert.ok(R.tokens > 0, `${a.id} tier ${i + 1}: 🪙`);
                Object.keys(R).forEach(k => assert.ok(["tokens", "stardust", "hearts", "item", "gear"].includes(k), `${a.id}: ${k}`));
                if (R.gear) { assert.ok(D.ITEMS[R.gear.id] && D.isGear(R.gear.id), `${a.id}: real gear (${R.gear.id})`); assert.deepEqual(D.gearEntry(R.gear), { id: R.gear.id, r: R.gear.r, q: R.gear.q }, `${a.id}: a set rarity`); assert.notEqual(R.gear.r, "legendary", `${a.id}: never Legendary`); }
                if (i) assert.ok(R.tokens >= a.rewards[i - 1].tokens, `${a.id}: more as you go`);
            });
        });
        assert.deepEqual(D.KEEP_ACH_BY_ID.kills.targets.slice(0, 3), [10, 50, 100], "e.g. beat 10 monsters, then 50, then 100…");
        assert.deepEqual(D.KEEP_ACH_BY_ID.kills.rewards.slice(0, 3).map(r => r.tokens), [1, 2, 3], "…🪙 1, 2, 3 — like the site's");
        const cap = D.keepAchTotal();
        assert.deepEqual([cap.tokens, cap.stardust, cap.hearts, cap.items], [297, 1800, 18, ["kp_warden"]], "the most anyone can ever earn from The Keep (📜 Storyteller added: 🪙 22, ✨ 250, 💗 3)");
        assert.ok(cap.gear.length >= 8, "⚔️ gear in a good few tiers");
        assert.equal(D.KEEP_ACH_BY_ID.bosses.targets.at(-1), Object.keys(D.BOSSES).filter(k => !D.BOSSES[k].quest).length, "the last boss tier: every boss of the four lands (the story's own don't count)");
        assert.ok(D.KEEP_ACH_BY_ID.found.targets.at(-1) <= Object.keys(D.ITEMS).length, "every 'found' tier can be done");
        assert.ok(D.KEEP_ACH_BY_ID.lv.targets.at(-1) <= D.HERO.cap); assert.ok(D.KEEP_ACH_BY_ID.lands.targets.at(-1) === D.ROADS.length);
    });
    test("progress: tiers reached from what the save shows — junk ignored; rewards between tiers add up; claimed tiers read safely", () => {
        const s = { stats: { kills: 150, bosses: { impLord: 2, rattlebones: 1, nope: 5, __proto__: 1 }, lands: { south: 1, west: 1, moon: 1 }, made: "12", quests: -3, deals: 1e99 }, story: { cleared: { north: true } }, hero: { lv: 99 }, seen: { bone: 1, nope: 1 } };
        const st = D.keepAchStats(s);
        assert.deepEqual([st.kills, st.bosses, st.lands, st.made, st.quests, st.story1, st.lv, st.found], [150, 2, 2, 12, 0, 1, D.HERO.cap, 1]);
        assert.ok(st.deals <= 1e7, "a silly number is cut down");
        const P = D.keepAchProgress(s);
        assert.deepEqual(P.kills, { have: 150, tiers: 3, of: 6, next: 250 });
        assert.deepEqual([P.bosses.tiers, P.story1.tiers, P.lv.tiers, P.lv.next], [1, 1, 6, null], "the top: no next");
        assert.deepEqual(D.keepAchProgress(null).kills, { have: 0, tiers: 0, of: 6, next: 10 }, "nothing kept: nothing reached");
        const k = D.KEEP_ACH_BY_ID.kills;
        assert.deepEqual(D.keepAchRewards(k, 0, 3), { tokens: 6, stardust: 0, hearts: 0, items: [], gear: [{ id: "ironSword", r: "uncommon", q: 60 }] });
        assert.deepEqual(D.keepAchRewards(k, 3, 3), { tokens: 0, stardust: 0, hearts: 0, items: [], gear: [] }, "nothing new: nothing");
        assert.deepEqual([D.keepAchClaimedOf({ kills: 2 }, k), D.keepAchClaimedOf({ kills: 99 }, k), D.keepAchClaimedOf({ kills: "3" }, k), D.keepAchClaimedOf(null, k), D.keepAchClaimedOf({ kills: 1.7e12 }, k)], [2, 6, 0, 0, 6]);
    });
    test("two devices: what achievements count only grows — the higher of each, every boss and land from both", () => {
        const m = D.mergeSaves({ t: 1, stats: { kills: 50, made: 9, bosses: { impLord: 1 }, lands: { south: 1 } } }, { t: 2, stats: { kills: 20, quests: 3, bosses: { clatter: 1 }, lands: { west: 1 } } });
        assert.deepEqual([m.stats.kills, m.stats.made, m.stats.quests], [50, 9, 3]);
        assert.deepEqual(Object.keys(m.stats.bosses).sort(), ["clatter", "impLord"]); assert.deepEqual(Object.keys(m.stats.lands).sort(), ["south", "west"]);
    });
    test("the page: counts as it happens, ☰ and the bag open 🏆, claiming sends your progress first, a note when one's ready", () => {
        assert.match(page, /if \(!e\.boss\) questKill\(e\.type\);[^\n]*\n\s*bump\("kills"\);/);
        assert.match(page, /achStats\(\)\.bosses\[b\.id\] = \(achStats\(\)\.bosses\[b\.id\] \|\| 0\) \+ 1; writeSave\(save\);/);
        assert.match(page, /if \(wz && !achStats\(\)\.lands\[wz\.road\]\) \{ achStats\(\)\.lands\[wz\.road\] = 1; writeSave\(save\); \}/);
        assert.match(page, /if \(res\.ok && !res\.junk\) \{ bump\("made"\); weeklyEv\("made"\); \}/); assert.match(page, /save\.gold = gold\(\) - fee; bump\("made"\); weeklyEv\("made"\);/);
        assert.match(page, /save\.gold = gold\(\) \+ q\.pay; bump\("quests"\);/); assert.match(page, /save\.gold = gold\(\) \+ d\.h\.deal; bump\("deals"\);/);
        const c = page.slice(page.indexOf("async function claimAch(which) {"), page.indexOf("function renderPanel()"));
        assert.match(c, /await window\.AppState\.keepSave\(save\);[^\n]*\n\s*const r = await window\.AppState\.keepAch\(ids\);/, "your progress first, so the server sees it's done");
        assert.match(c, /if \(!me\.signedIn\) return openSheet\(`<h2>🔑 Sign in to claim<\/h2>/);
        assert.match(page, /<button type="button" class="hud-btn" id="achBtn" aria-label="Achievements" title="🏆 Achievements">🏆<i id="achN" hidden><\/i><\/button>\s*<button type="button" class="hud-btn" id="pauseBtn"/, "🏆 a cup on the screen, beside ☰ (2026-12: not in the ☰ menu)");
        assert.match(page, /\$\("achBtn"\)\.addEventListener\("click", \(\) => \{ if \(running && !G\.over\) \{ if \(!\$\("pauseScreen"\)\.hidden\) resume\(\); openPanel\("ach"\); \} \}\);/);
        assert.match(page, /function paintAchDot\(\) \{ const b = \$\("achBtn"\), n = me\.signedIn \? achReadyTiers\(\) : 0;/, "it glows, with how many tiers are ready");
        assert.match(page, /const achReady = \(\) => \{ const P = D\.keepAchProgress\(save\); return D\.KEEP_ACH\.map\(a => \(\{ a, from: D\.keepAchClaimedOf\(achClaimed, a\), to: P\[a\.id\]\.tiers \}\)\)\.filter\(x => x\.to > x\.from\); \};/);
        assert.match(page, /const fresh = D\.KEEP_ACH\.filter\(a => P\[a\.id\]\.tiers > seenOf\(a\)\);/, "a note for each tier newly reached (once)");
        const ra = between("function renderAch() {", "async function claimAch(which) {");
        assert.match(ra, /const pips = a\.targets\.map\(\(t, i\) => `<i class="\$\{i < paid \? "paid" : i < g\.tiers \? "ready" : ""\}"/, "a pip for every tier");
        assert.match(ra, /data-achclaim="\$\{a\.id\}">🎁 Claim\$\{g\.tiers - paid > 1 \? ` ×\$\{g\.tiers - paid\}` : ""\}<\/button>/);
        const cl = between("async function claimAch(which) {", "function renderPanel()");
        assert.match(cl, /const old = !!\(e && \(e\.unknownAction \|\| \/unknown action\/i\.test\(String\(e\.message\)\)\)\);/, "a server from before achievements: said plainly, not 'Unknown action'");
        assert.match(cl, /Claiming achievements opens with the next update of the site — your progress is kept/);
        assert.match(cl, /gearGot\.forEach\(x => gainItem\(x\.id, 1, D\.gearEntry\(x\)\)\);/, "⚔️ the gear into your bag");
        assert.doesNotMatch(page.slice(page.indexOf("function pause() {"), page.indexOf("function pause() {") + 1500), /🏆 Achievements/, "not in the ☰ menu");
        assert.match(page, /toast\(`🏆 \$\{fresh\.length === 1 \? esc\(fresh\[0\]\.name\) : fresh\.length \+ " achievements"\} — done!/);
        assert.match(page, /if \(panel === "ach" && !\$\("panelScreen"\)\.hidden\) \{ renderPanel\(\); paintAchDot\(\); return; \}/, "the list open: it shows there, no note over it");
        assert.match(page, /tap the 🏆 cup at the top<\/small>`, 2600\); \$\("toast"\)\.dataset\.banner = "1"; \}/, "it says where (the 🏆 cup) — and a window opening clears the note");
        assert.match(page, /body\.frozen #homeBtn, body\.menu-open #homeBtn \{ display: none; \}/, "🏘️ Head home doesn't sit on top of a window or the menu");
        assert.match(page, /document\.body\.classList\.toggle\("frozen", frozenBy > 0\);/);
        assert.match(page, /frozenBy = 0; document\.body\.classList\.remove\("frozen", "menu-open"\);/, "a new place: nothing left marked open");
    });
});

describe("🌼 the meadow has monsters · 🍀 luck makes Gideon easier · 🏪 the sell list as tiles, filtered · 🗺️ the map around you", () => {
    const page = read("dungeon.html"), M = D.worldMap();
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("🌼 a few gentle packs in the meadow on every side — off the way out, none by a town gate, nothing in a wall", () => {
        const md = M.packs.filter(p => p.meadow);
        for (const road of D.ROADS) {
            const mine = md.filter(p => p.road === road), g = M.town.gates[road];
            assert.equal(mine.length, D.MEADOW.at.length, road);
            mine.forEach(p => {
                assert.equal(D.landAt(p.x, p.y), null, `${road}: in the meadow, not the land`);
                assert.ok(!D.worldBlocked(M, p.x, p.y, 20), `${road}: somewhere you can get to`);
                assert.ok(Math.hypot(p.x - g.x, p.y - g.y) >= D.MEADOW.gap, `${road}: not on top of the town's gate`);
                assert.ok(p.types.length >= 1 && p.types.every(t => D.REGIONS[road].zones[0].pool.includes(t)), `${road}: that land's nearest monsters`);
                assert.ok(p.mult < D.REGIONS[road].mult || D.REGIONS[road].mult <= 1, `${road}: gentler than the land itself`);
                assert.ok(p.mult <= 1.2, `${road}: gentle enough by the town (even the north): ${p.mult}`);
            });
            const out = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[road];
            assert.ok(mine.every(p => (p.x - g.x) * out[0] + (p.y - g.y) * out[1] > 0), `${road}: out past its own gate`);
        }
        assert.match(page, /M\.packs\.forEach\(\(pk, i\) => \{ const p = W2\(pk\.x, pk\.y\); G\.wild\.packs\.push/, "the page spawns every pack the world has (the meadow's too)");
    });
    test("🍀 luck: he opens higher, would pay more and tires slower when you sell — sells cheaper when you buy — never past Mara's", () => {
        const day = "2026-12-10", ids = ["bone", "herb", "ironSword", "hpPot"].filter(id => D.ITEMS[id]);
        assert.ok(ids.length >= 3);
        ids.forEach(id => {
            const n = D.ITEMS[id].kind === "mat" ? 5 : 1, lv = 3;
            const a = D.haggleFor(id, n, lv, day, 0), b = D.haggleFor(id, n, lv, day, 60);
            assert.ok(b.top >= a.top && b.offer >= a.offer, `${id}: more for you`);
            assert.ok(b.offer < b.top, `${id}: still a haggle (he opens below his best)`);
            assert.deepEqual(D.haggleFor(id, n, lv, day, 30), D.haggleFor(id, n, lv, day, 30), "the same each day for the same luck");
            const ask = a.offer + Math.round(a.value * 0.2), tiredA = D.haggleAsk(a, ask).gauge, tiredB = D.haggleAsk({ ...b, offer: a.offer, top: a.top }, ask).gauge;
            assert.ok(tiredB < tiredA, `${id}: he tires slower`);
            const x = D.haggleBuyFor(id, n, day, 0), y = D.haggleBuyFor(id, n, day, 999);
            assert.ok(y.offer <= x.offer && y.top <= x.top, `${id}: cheaper to buy`);
            if (x.value >= 50) assert.ok(y.offer < x.offer && y.top < x.top, `${id}: cheaper to buy — really (${x.offer}/${x.top} → ${y.offer}/${y.top})`);
            assert.ok(y.top > D.sellPrice(id) * n * 2, `${id}: even at the most luck, never as low as Mara pays (nothing to buy and sell on)`);
        });
        assert.deepEqual(D.haggleFor("bone", 5, 1, day), D.haggleFor("bone", 5, 1, day, 0), "no luck: as before");
        assert.ok(ids.some(id => D.haggleBuyFor(id, 1, day, 0).value >= 50), "(one worth enough to see it)");
        assert.equal(D.luckShare(1e9), 1); assert.equal(D.luckShare(-5), 0);
        assert.match(page, /function luckLine\(\) \{/); assert.match(page, /\$\{luckLine\(\)\}`,/, "the haggle says what your luck does");
    });
    test("🏪 the sell list: tiles, several to a row, worth most first, with a filter by kind (only kinds you have); tap to sell, ℹ️ for what it is", () => {
        const mk = between("function renderMarket() {", "\n    let deal = null;");
        assert.match(mk, /<div class="recipe-list mlist">\$\{shown\.map\(tile\)\.join\(""\)/, "tiles, several to a row");
        assert.match(mk, /\.sort\(\(p, q\) => D\.marketRate\(q\.id, q\.e\) - D\.marketRate\(p\.id, p\.e\)\)/, "worth most first");
        assert.match(mk, /MARKET_KINDS\.filter\(\(\[k\]\) => k === "all" \|\| counts\[k\]\)/, "a chip for each kind you have");
        assert.match(mk, /const shown = all\.filter\(x => marketKind === "all" \|\| kindOf\(x\) === marketKind\);/);
        assert.match(page, /if \(b\.dataset\.mkind\) \{ marketKind = b\.dataset\.mkind; return renderMarket\(\); \}/);
        assert.match(page, /<span class="mtile-i" data-iinfo="\$\{id\}" title="What it is">ℹ️<\/span>/);
        assert.match(page, /const info = e\.target\.closest\("\[data-iinfo\]:not\(button\)"\);/, "ℹ️ (not a button) opens what it is, before the tile's sell");
    });
    test("🗺️ the minimap: the world around you (MINI_SPAN), you in the middle, kept inside the world — tap it for all of it", () => {
        assert.match(page, /const MINI_SPAN = 900;/, "(2026-12-06: closer in)");
        assert.match(page, /const span = miniWhole \? D\.WORLD\.pw : MINI_SPAN, k = 160 \/ span/);
        assert.match(page, /const vx = Math\.max\(0, Math\.min\(D\.WORLD\.pw - span, px - span \/ 2\)\)/);
        assert.match(page, /\$\("mini"\)\.addEventListener\("click", \(e\) => \{ e\.stopPropagation\(\); openBigMap\(\); \}\);/, "tap it: the big map");
        assert.match(page, /#mini \{ position: absolute; top: calc\(62px \+ env\(safe-area-inset-top, 0px\)\); right: 8px; width: 108px; height: 108px;/, "bigger (2026-12-06)");
        assert.match(page, /m\.save\(\); m\.beginPath\(\); m\.rect\(4, 4, 160, 160\); m\.clip\(\);/);
        assert.doesNotMatch(page, /#mini \{[^}]*pointer-events: none/, "it can be tapped");
    });
});

describe("🏆 the cup on the screen · ⚖️ new gear against what you wear · the place's name never covers a menu", () => {
    const page = read("dungeon.html");
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("⚖️ forged gear: how it compares (what you'd gain and lose, better or not, all in) — the better choice is the main button", () => {
        const cmp = between("function gearVs(e) {", "function equipItem(x) {");
        assert.match(cmp, /const d = gearScore\(then\) - gearScore\(now\), rel = d \/ Math\.max\(1, gearScore\(now\)\);/, "all in: the same sum ✨ Wear my best uses");
        assert.match(cmp, /better: Math\.abs\(rel\) < 0\.02 \? 0 : d > 0 \? 1 : -1/);
        assert.match(cmp, /<div class="wcmp">\$\{card\(cur, wa, "Yours now", true, false\)\}\$\{card\(e, wb, "New", false, true\)\}<\/div>\$\{verdict\}/, "side by side, like a weapon you pick up");
        assert.match(cmp, /cl = isNew && va !== vb \? \(vb > va \? "up" : "down"\) : ""/, "the new one's numbers: green better, red worse");
        assert.match(cmp, /const keys = STAT_KEYS\.filter\(k => a\[k\] \|\| b\[k\]\);/, "the same rows in each");
        assert.match(page, /const vs = made \? gearVs\(made\)\.better : 0;/);
        assert.match(page, /\$\{made \? gearCompare\(made\) : ""\}`,/, "on the forge's result");
        assert.match(page, /\{ label: "Equip it", main: vs >= 0, id: "equipNewGo"/); assert.match(page, /\{ label: made \? "Keep it in my bag" : "Nice!", main: !made \|\| vs < 0, id: "fuseOk"/);
        assert.match(page, /if \(!worn\) lines\.push\(`<li>\$\{gearCompare\(e\)\}<\/li>`\);/, "and on gear in your bag");
    });
    test("the place's name (a banner) never sits over the ☰ menu, a panel or a window", () => {
        assert.match(page, /body\.frozen \.toast\[data-banner="1"\], body\.menu-open \.toast\[data-banner="1"\] \{ display: none; \}/);
        assert.match(page, /dropBanner\(\);\s*\$\("pauseScreen"\)\.hidden = false;/);
    });
});

describe("🧑 townsfolk keep to their own patch · 🐾 each land's own monsters · 🛡️ a guard at every gate, a scout at every camp · 🪨 things about", () => {
    const page = read("dungeon.html"), M = D.worldMap();
    const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return page.slice(i, j); };
    test("🧑 every townsperson (Elda too) strolls in a patch of their own — no two patches touch, so they never stand on each other", () => {
        const all = [...D.TOWNSFOLK, D.ELDA_AT].map(D.townRoam);
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
            const a = all[i], b = all[j], gap = Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);
            assert.ok(gap >= D.TOWN_GAP, `patches ${i} and ${j} apart (${gap.toFixed(3)})`);
        }
        all.forEach(b => assert.ok(b.x0 > 0.05 && b.x1 < 0.95 && b.y0 > 0.05 && b.y1 < 0.95, "inside the square"));
        assert.match(page, /box: D\.townRoam\(w\)/); assert.match(page, /box: D\.townRoam\(D\.ELDA_AT\)/);
        assert.match(page, /const B = w\.box \|\| \{ x0: 0\.15, x1: 0\.85, y0: 0\.2, y1: 0\.9 \}, t = roomSpot\(r, B\.x0 \+ rnd\(\) \* \(B\.x1 - B\.x0\), B\.y0 \+ rnd\(\) \* \(B\.y1 - B\.y0\)\);/, "they only walk to somewhere in their own patch");
    });
    test("🐾 each land has monsters of its own (not seen anywhere else), each drawn, with things to drop and a place on the map", () => {
        const NEW = { south: ["fieldRat", "scarecrow"], west: ["wolf", "shroom"], east: ["scorpion", "sandWraith"], north: ["yeti", "frostBat"] };
        Object.entries(NEW).forEach(([road, types]) => types.forEach(k => {
            assert.ok(D.ENEMIES[k], k);
            const lands = D.ROADS.filter(r => D.REGIONS[r].zones.some(z => z.pool.includes(k)));
            assert.deepEqual(lands, [road], `${k}: only in ${road}`);
            assert.ok(D.MAT_DROPS[k] && D.MAT_DROPS[k].every(([m]) => D.ITEMS[m] && D.ITEMS[m].kind === "mat"), `${k}: drops materials`);
            assert.ok(page.includes(`\n        ${k}(g, f) {`), `${k}: its own picture`);
            assert.match(page, new RegExp(`const FOE_H = \\{[^}]*\\b${k}: \\d+`), `${k}: a height`);
            assert.ok(D.whereFound(D.MAT_DROPS[k][0][0]).some(w => w.who === D.ENEMIES[k].name), `${k}: its drop's card says where`);
        }));
        D.ROADS.forEach(r => assert.ok(D.REGIONS[r].zones[0].pool.some(k => NEW[r].includes(k)), `${r}: one of its own by the gate (and in the meadow)`));
        assert.ok(M.packs.some(pk => pk.types.some(t => NEW.south.includes(t))) && M.packs.some(pk => pk.types.some(t => NEW.north.includes(t))), "they're out there");
    });
    test("🛡️ a guard just outside every town gate and a scout at every land's camp — where you can stand, and talking to them tells you the land", () => {
        D.ROADS.forEach(road => {
            const g = M.folk.filter(f => f.road === road), guard = g.find(f => f.role === "guard"), scout = g.find(f => f.role === "scout");
            assert.ok(guard && scout, road);
            const gate = M.town.gates[road]; assert.ok(Math.hypot(guard.x - gate.x, guard.y - gate.y) < 70, `${road}: the guard by the gate`);
            assert.ok(!D.worldBlocked(M, guard.x, guard.y, 6) && !D.worldBlocked(M, scout.x, scout.y, 6), `${road}: you can walk up to them`);
            assert.ok(D.GATE_FOLK[road].tip.length > 20 && guard.says.length >= 2 && scout.says.length >= 2);
        });
        assert.match(page, /M\.folk\.forEach\(f => \{ const p = W2\(f\.x, f\.y\); G\.things\.push\(\{ \.\.\.f, kind: "folk"/);
        assert.match(page, /if \(t\.kind === "folk"\) \{ if \(d < 26\) near = t;/);
        assert.match(page, /if \(t\.kind === "folk"\) return talkFolk\(t\);/);
        const tf = between("function talkFolk(t) {", "\n    }\n");
        assert.match(tf, /R\.zones\.map\(z =>/, "each place's monsters"); assert.match(tf, /l\.done \? "✅ beaten" : D\.bossTier\(l\.boss\) !== 3 \|\| roadOpen\(l\.road\) \? "👑 awake" : "💤 asleep"/, "its bosses");
        assert.match(tf, /💡 \$\{esc\(F\.tip\)\}/);
    });
    test("🪨 each land has its own things about (just for the look — none in your way)", () => {
        D.ROADS.forEach(road => {
            const mine = M.decor.filter(o => o.road === road);
            assert.ok(mine.length >= 20, `${road}: ${mine.length}`);
            assert.ok(mine.every(o => D.LAND_DECOR[road].kinds.includes(o.kind)), `${road}: its own kinds`);
            assert.ok(new Set(mine.map(o => o.kind)).size === 3, `${road}: all three kinds`);
        });
        D.ROADS.forEach(road => D.LAND_DECOR[road].kinds.forEach(k => assert.match(page, new RegExp(`case "${k}": `), `${k} is drawn`)));
        assert.ok(page.slice(page.indexOf("function drawThing(t) {"), page.indexOf("function drawThing(t) {") + 400).includes('if (t.kind === "decor") return drawDecor(t);'), "the world draws them");
        assert.doesNotMatch(page.slice(page.indexOf("function worldBlocked"), page.indexOf("function worldBlocked") + 400), /decor/, "not solid");
    });
});

/* 🔍 lost things (2026-12-12, the user: "make some parts where u need to create equipments in order to use… like those detective
   games, e.g. find this to help u with the next lvl"): a tool's three parts about the lands → ⚒️ Brann makes it → it opens a sealed
   place, once, and what's inside leads on to the next tool */
describe("🔍 lost things: parts, tools, sealed places", () => {
    const page = read("dungeon.html");
    const m = D.worldMap();
    test("three tools of three parts each; each part's in one tool; each tool opens one place; the chain leads on", () => {
        assert.deepEqual(Object.keys(D.TOOLS), ["lantern", "grapple", "runeKey"]);
        const all = Object.values(D.TOOLS).flatMap(t => t.parts);
        assert.equal(all.length, 9); assert.equal(new Set(all).size, 9, "no part in two tools");
        assert.deepEqual([...all].sort(), Object.keys(D.PARTS).sort(), "every part belongs to a tool");
        Object.entries(D.TOOLS).forEach(([id, T]) => { T.parts.forEach(p => assert.equal(D.PARTS[p].tool, id)); assert.equal(D.SEALED[T.opens].tool, id, id + " opens its place"); assert.ok(T.fee > 0); });
        // the lantern's place holds a grappling hook part; the hook's place holds a rune key part — the key's place: a treasure
        assert.equal(D.PARTS[D.SEALED.darkCave.holds].tool, "grapple");
        assert.equal(D.PARTS[D.SEALED.highLedge.holds].tool, "runeKey");
        assert.ok(!D.SEALED.runeDoor.holds && D.SEALED.runeDoor.pay.gearFrom === "rare");
        Object.entries(D.PARTS).filter(([, p]) => p.in).forEach(([id, p]) => assert.equal(D.SEALED[p.in].holds, id, id + " is what's inside " + p.in));
        // each tool's other parts lie about before its place (none of a tool's parts is inside the place it opens)
        Object.values(D.TOOLS).forEach(T => assert.ok(T.parts.every(p => D.PARTS[p].in !== T.opens)));
    });
    test("every part not inside somewhere, and every sealed place, is on the world's map: reachable, in its own land, out of every lair", () => {
        assert.deepEqual(m.clues.map(c => c.id).sort(), Object.keys(D.PARTS).filter(id => !D.PARTS[id].in).sort());
        assert.deepEqual(m.sealed.map(c => c.id).sort(), Object.keys(D.SEALED).sort());
        [...m.clues, ...m.sealed].forEach(s => {
            const w = D.PARTS[s.id] || D.SEALED[s.id];
            assert.ok(!D.worldBlocked(m, s.x, s.y, 14), s.id + " isn't in anything solid");
            assert.equal(D.landAt(s.x, s.y), w.land, s.id + " is in " + w.land);
            m.lairs.forEach(l => assert.ok(Math.hypot(s.x - l.x, s.y - l.y) >= l.r + 40, s.id + " is out of " + l.boss + "'s lair"));
            const lm = w.by === "camp" ? m.camps.find(c => c.road === w.land) : m.lairs.find(l => l.boss === w.by);
            assert.ok(Math.hypot(s.x - lm.x, s.y - lm.y) < (lm.r || 0) + 260, s.id + " is near what its clue names");
        });
        const pts = [...m.clues, ...m.sealed];
        pts.forEach((a, i) => pts.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 60, a.id + " and " + b.id + " apart")));
        assert.deepEqual(D.worldMap().clues, m.clues, "the same spots every time");
    });
    test("🧭 the notebook's clue: the right compass word, from the very spot", () => {
        assert.deepEqual([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([x, y]) => D.compassOf(x, y)), ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"]);
        [...m.clues, ...m.sealed].forEach(s => {
            const w = D.PARTS[s.id] || D.SEALED[s.id], lm = w.by === "camp" ? m.camps.find(c => c.road === w.land) : m.lairs.find(l => l.boss === w.by);
            assert.equal(s.dir, D.compassOf(s.x - lm.x, s.y - lm.y), s.id);
            assert.equal(D.clueText(s), `${D.REGIONS[w.land].icon} ${D.REGIONS[w.land].name}: ${s.dir} of ${w.by === "camp" ? "the camp fire" : D.BOSSES[w.by].name + "'s lair"}`);
        });
        assert.equal(D.clueText(m.clues.find(c => c.id === "lampGlass")), "🌾 The Farmlands: south-west of the camp fire");
    });
    test("💾 save.lost: only known things, only true; a tool's ready once all its parts are found", () => {
        assert.deepEqual(D.cleanLost(null), { found: {}, made: {}, open: {} });
        assert.deepEqual(D.cleanLost({ found: { lampGlass: true, nope: true, lampWick: 1, __proto__: { x: true } }, made: { lantern: "yes", grapple: true }, open: [true] }), { found: { lampGlass: true }, made: { grapple: true }, open: {} });
        const L = D.cleanLost({ found: { lampGlass: true, lampWick: true } });
        assert.equal(D.toolReady(L, "lantern"), false);
        L.found.lampOil = true; assert.equal(D.toolReady(L, "lantern"), true);
        L.made.lantern = true; assert.equal(D.toolReady(L, "lantern"), false, "not twice");
        assert.equal(D.toolReady(L, "nope"), false);
    });
    test("☁️ two devices: a part found, a tool made, a place opened (and paid) on either stays so", () => {
        const a = { t: 1, lost: { found: { lampGlass: true }, open: { darkCave: true } } }, b = { t: 2, lost: { found: { lampWick: true }, made: { lantern: true } } };
        assert.deepEqual(D.mergeSaves(a, b).lost, { found: { lampGlass: true, lampWick: true }, made: { lantern: true }, open: { darkCave: true } });
        assert.equal(D.mergeSaves({ t: 1 }, { t: 2 }).lost, undefined, "nothing to merge: left out");
    });
    test("🖥️ the game: buried parts and sealed places in the lands, the 🔍 Clues notebook, ⚒️ the smithy's tools, each place pays once", () => {
        assert.match(page, /\(M\.clues \|\| \[\]\)\.forEach\(c => \{ if \(!lostNow\(\)\.found\[c\.id\]\)/, "a part's only buried till it's found");
        assert.match(page, /\["clues", "🔍 Clues"\]/, "the notebook tab");
        assert.match(page, /data-smithtool="\$\{id\}"/, "the smithy makes tools");
        assert.match(page, /b\.dataset\.qclaimall \|\| b\.dataset\.qlost \|\| b\.dataset\.qbonus\) return questPanelAct\(b\);/, "🎁 Claim all and 🧭 Guide me reach the quest panel");
        const ts = page.slice(page.indexOf("function trySealed(t) {"), page.indexOf("function makeTool(id) {"));
        assert.ok(ts.indexOf("if (L.open[id]) return") < ts.indexOf("save.gold = gold() + S.pay.gold"), "an opened place doesn't pay again");
        assert.ok(ts.indexOf("if (!L.made[S.tool]) return") < ts.indexOf("save.gold = gold() + S.pay.gold"), "nor does one you can't open");
        assert.match(page, /if \(t\.kind === "clue" && d < 24\) near = t;/);
        assert.match(page, /if \(t\.kind === "sealed" && d < 34\) near = t;/);
    });
});
