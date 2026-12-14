/* 📜 The Keep's story (keep-quests.js, 2026-12): each class's own home region and quests, side and hidden quests,
   the weekly contract, the codex — the data's sound, the rewards stay small, and the rules for how quests go. */
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const D = require("../dungeon-core.js");
const Q = require("../keep-quests.js");

const CLASSES = ["mage", "knight", "assassin"];
const npcOk = (npc) => (/^(scout|guard):/.test(npc) ? D.ROADS.includes(npc.split(":")[1]) : ["elder", "peddler", "collector", "tinker"].includes(npc) || Object.values(D.HOMES).some(h => h.npcs[npc]));

describe("📜 the story's quests: everything they name is real", () => {
    test("each step's monsters, items, bosses, people and places exist", () => {
        Q.QUESTS.forEach(q => {
            assert.ok(q.title && q.ask.length && q.done.length && q.steps.length, q.id);
            q.steps.forEach(s => {
                if (s.do === "kill") [].concat(s.foe).forEach(f => assert.ok(D.ENEMIES[f], `${q.id}: ${f}`));
                if (s.do === "bring") assert.ok(D.ITEMS[s.item] && s.n >= 1, `${q.id}: ${s.item}`);
                if (s.do === "boss") assert.ok(D.BOSSES[s.boss], `${q.id}: ${s.boss}`);
                if (s.do === "talk") assert.ok(npcOk(s.npc) && s.who, `${q.id}: ${s.npc}`);
                if (s.do === "free" || s.do === "defend") { [].concat(s.guards || s.foes).forEach(f => assert.ok(D.ENEMIES[f], `${q.id}: ${f}`)); assert.ok(s.at && s.who, q.id); }
                if (s.do === "spots") assert.ok(s.at.length === s.n && s.icon && s.label && s.at.length <= 16, q.id);
                (s.at ? [].concat(s.at) : []).forEach(at => { assert.ok(Q.placeOf(at), `${q.id}: a place`); if (at.land) assert.ok(D.ROADS.includes(at.land)); if (at.meadow) assert.ok(D.ROADS.includes(at.meadow)); ["fx", "fy"].forEach(k => assert.ok(at[k] >= (at.meadow && k === "fx" ? -1 : 0) && at[k] <= 1, `${q.id}: ${k}`)); });
            });
        });
        assert.equal(new Set(Q.QUESTS.map(q => q.id)).size, Q.QUESTS.length, "no two quests share an id");
    });
    test("each class: its own home region (not Hearthmoor) — 10 quests there, 12 out in the lands (3 a land, as Story 1 opens them), The Hollow Crown's 10, then ⛵ Story 2's 12 and 🏝️ Story 3's 12", () => {
        CLASSES.forEach(c => {
            const home = D.homeOf(c), H = D.HOMES[home], line = Q.storyOf(c);
            assert.ok(H && H.cls === c, c);
            assert.equal(line.length, 56, c);
            assert.deepEqual(line.slice(32, 44).map(q => q.id), Q.STORY2.map(q => q.id), `${c}: ⛵ Story 2`);
            assert.deepEqual(line.slice(44).map(q => q.id), Q.STORY3.map(q => q.id), `${c}: 🏝️ Story 3 last`);
            assert.equal(line.filter(q => q.act === 1).length, 10, c);
            const act2 = line.filter(q => q.act === 2);
            assert.deepEqual(D.ROADS.map(r => act2.filter(q => q.needs.road === r).length), [3, 3, 3, 3], `${c}: 3 in each land`);
            assert.deepEqual(act2.map(q => q.needs.road), D.ROADS.flatMap(r => [r, r, r]), `${c}: in the story's order`);
            assert.equal(line.filter(q => q.act === 3).length, 10, c);
            assert.ok(line.filter(q => q.act === 3).every(q => q.needs.cleared === "north"), "Act 3: once Elda's home");
            const last = Q.act1Last(c); assert.equal(last.steps.at(-1).do, "go", `${c}: Act 1 ends on the road to Hearthmoor`); assert.equal(last.steps.at(-1).to, "hearthmoor");
            H.zones.forEach(z => z.pool.forEach(f => assert.ok(D.ENEMIES[f], `${home}: ${f}`)));
            H.lairs.forEach(l => assert.ok(D.BOSSES[l.boss] && D.BOSSES[l.boss].quest, `${home}: ${l.boss} wakes only for the story`));
            Object.values(H.npcs).forEach(n => assert.ok(!n.after || Q.BY_ID[n.after], `${home}: ${n.name}`));
        });
        assert.deepEqual(Object.keys(D.HOMES).filter(h => !D.HOMES[h].place).sort(), ["ashford", "aurelspire", "murkwater"]);
        assert.deepEqual(Object.keys(D.HOMES).filter(h => D.HOMES[h].place), ["saltmere", "paleIsles"], "⛵ Saltmere and 🏝️ the Pale Isles: places of their own, no class's home");
        assert.deepEqual(Object.keys(D.HOMES).filter(h => D.HOMES[h].back), ["paleIsles"], "…the Pale Isles' ship goes back to Saltmere");
        assert.equal(D.HOMES.paleIsles.back, "saltmere"); assert.equal(D.HOMES.saltmere.pier.to, "paleIsles");
        assert.ok(Object.values(D.HOMES).every(h => h.name !== "Hearthmoor"));
    });
    test("the riddles' answers are made in the furnace — from what the riddle hints at", () => {
        const riddles = Q.QUESTS.flatMap(q => q.steps.filter(s => s.riddle));
        assert.equal(riddles.length, 4);
        assert.deepEqual(D.recipeFor("crystalShard", "wispSpark").slice(2), ["truthglassLens", 0.7], "clear as the garden grows it, quick as the storm");
        assert.equal(D.recipeFor("ironSword", "greatTusk")[2], "oathboundBlade", "the steel you earned, the Boar King's pride");
        assert.equal(D.recipeFor("ratTail", "shroom")[2], "nightshade", "a rat's tail and a toadstool's dream");
        assert.deepEqual(D.recipeFor("seaPearl", "wraithVeil").slice(2), ["dawnLantern", 0.7], "a tear the drowned sea keeps, a veil from one that never sleeps");
    });
});

describe("🎁 every quest pays — but not much (a few Epics at most, never a Legendary)", () => {
    test("each quest pays something", () => {
        Q.QUESTS.forEach(q => { const R = q.reward || {}; assert.ok(R.gold || R.xp || R.items || R.gear || R.pts || R.rank || R.pet || R.title || R.classGear, q.id); });
    });
    test("your whole story: one Epic (the very end), no Legendary; side and hidden quests: nothing past Rare", () => {
        CLASSES.forEach(c => {
            const gear = Q.storyOf(c).map(q => Q.rewardOf(q, c).gear).filter(Boolean), rar = gear.map(g => g[1]);
            assert.ok(rar.filter(r => r === "epic").length <= 2 && !rar.includes("legendary"), `${c}: ${rar}`);
            gear.forEach(([id, r]) => assert.ok(D.isGear(id) && D.RARITY_ORDER.includes(r), id));
            const gold = Q.storyOf(c).reduce((t, q) => t + (q.reward.gold || 0), 0);
            assert.ok(gold < 3000, `${c}: 🔶 ${gold} in all (three stories)`);
            const pts = Q.storyOf(c).reduce((t, q) => t + (q.reward.pts || 0), 0), ranks = Q.storyOf(c).filter(q => q.reward.rank).length;
            assert.deepEqual([pts, ranks], [4, 2], `${c}: a few skill points; the ability to rank III`);
        });
        [...Q.SIDES, ...Q.HIDDEN].forEach(q => { const g = q.reward.gear; if (g) assert.ok(["common", "uncommon", "rare"].includes(g[1]), q.id); Object.keys(q.reward.items || {}).forEach(id => assert.ok(D.ITEMS[id] && D.ITEMS[id].rarity !== "legendary", q.id)); });
        assert.ok(Q.QUESTS.every(q => (q.reward.gold || 0) <= 150), "never more than 🔶 150 a quest");
        assert.equal(Q.WEEKLY_PAY.gearFrom, "uncommon", "the weekly's gear: a kind that's usually Uncommon (its own roll)");
    });
    test("pets and titles: each class's own two pets, a title for each act's end", () => {
        CLASSES.forEach(c => {
            const pets = Q.storyOf(c).map(q => q.reward.pet).filter(Boolean);
            assert.equal(pets.length, 4, c); pets.forEach(p => assert.ok(Q.PETS[p].cls === c || Q.PETS[p].cls === null, p)); // (two of your class's, ⛵ Story 2's sea otter and 🏝️ Story 3's lantern moth for anyone)
            assert.ok(Q.storyOf(c).filter(q => q.reward.title).length >= 3, c);
        });
        Object.values(Q.PETS).forEach(p => assert.ok(p.dmg >= 5 && p.dmg <= 8, p.name));
    });
});

describe("⚙️ how quests go", () => {
    const fresh = () => Q.clean({});
    test("kills count up (only the right monsters); a quest that's done is marked as a story one", () => {
        const S = fresh(), q = Q.BY_ID.m2; Q.start(S, q);
        Q.event(S, { kind: "kill", foe: "wisp" }); assert.equal(S.on.m2.n, 0, "not a tome");
        for (let i = 0; i < 9; i++) Q.event(S, { kind: "kill", foe: "tome" });
        assert.equal(S.on.m2.n, 9); assert.equal(Q.stepText(q, S.on.m2), "⚔️ Beat 10 Animated Tomes (9/10)");
        const r = Q.event(S, { kind: "kill", foe: "tome" });
        assert.deepEqual(r.finished.map(x => x.id), ["m2"]); assert.equal(S.done.m2, "story"); assert.ok(!S.on.m2);
    });
    test("spots: each once, in any order; a timed one starts over when the time's up", () => {
        const S = fresh(), q = Q.BY_ID.a1; Q.start(S, q);
        Q.event(S, { kind: "spot", q: "a1", i: 2, now: 1000 }); Q.event(S, { kind: "spot", q: "a1", i: 2, now: 1100 });
        assert.deepEqual([S.on.a1.n, S.on.a1.t], [1, 1000], "the same spot twice: once");
        assert.deepEqual(Q.tick(S, 1000 + 89000), [], "in time");
        assert.deepEqual(Q.tick(S, 1000 + 91000).map(x => x.id), ["a1"], "the bell rang"); assert.deepEqual([S.on.a1.n, S.on.a1.bits, S.on.a1.t], [0, 0, null]);
        [0, 1, 2].forEach(i => Q.event(S, { kind: "spot", q: "a1", i, now: 5000 + i }));
        assert.equal(S.done.a1, "story");
        Q.event(S, { kind: "spot", q: "zzz", i: 0 }); // (nothing breaks)
    });
    test("bring: done the moment you have them, handed over (a riddle's answer you may keep); talk, go, boss, free, defend, deals, cast", () => {
        const S = fresh(); Q.start(S, Q.BY_ID.m3);
        let r = Q.event(S, { kind: "bag", count: (id) => (id === "moss" ? 4 : 0) }); assert.ok(S.on.m3 && !r.take.length);
        r = Q.event(S, { kind: "bag", count: (id) => (id === "moss" ? 7 : 0) }); assert.deepEqual(r.take, [["moss", 5]]); assert.equal(S.done.m3, "story");
        Q.start(S, Q.BY_ID.m6); r = Q.event(S, { kind: "bag", count: () => 1 }); assert.deepEqual(r.take, [], "the Truthglass: yours to keep"); assert.ok(S.done.m6);
        Q.start(S, Q.BY_ID.m10);
        Q.event(S, { kind: "talk", npc: "orren" }); assert.equal(S.on.m10.s, 0, "the boss first");
        Q.event(S, { kind: "boss", boss: "archivist" }); assert.equal(S.on.m10.s, 1);
        assert.ok(!Q.roadHomeOpen(S, "mage"));
        Q.event(S, { kind: "talk", npc: "orren" }); assert.ok(Q.roadHomeOpen(S, "mage"), "told Orren: the road out's open");
        Q.event(S, { kind: "go", to: "hearthmoor" }); assert.equal(S.done.m10, "story");
        Q.start(S, Q.BY_ID.a8);
        Q.event(S, { kind: "free", q: "other" }); assert.equal(S.on.a8.s, 0, "another quest's cage: no");
        Q.event(S, { kind: "free", q: "a8" }); Q.event(S, { kind: "defend", q: "a8" }); assert.equal(S.on.a8.s, 2);
        Q.start(S, Q.BY_ID.k1); [1, 2, 3].forEach(() => Q.event(S, { kind: "cast" })); assert.ok(S.done.k1);
    });
    test("the story goes in order — Act 2's lands as Story 1 opens them, Act 3 once Elda's home", () => {
        const S = fresh();
        assert.equal(Q.nextStory(S, "knight", {}).q.id, "k1");
        Q.LINES.knight.filter(q => q.act === 1).forEach(q => { S.done[q.id] = "story"; });
        assert.deepEqual([Q.nextStory(S, "knight", {}).q.id, Q.nextStory(S, "knight", {}).blocked], ["k11", null], "the farmlands: open from the start");
        ["k11", "k12", "k13"].forEach(id => { S.done[id] = "story"; });
        assert.match(Q.nextStory(S, "knight", {}).blocked, /Captain Rattlebones/, "the woods: once Rattlebones is beaten");
        assert.equal(Q.nextStory(S, "knight", { south: true }).blocked, null);
        Q.LINES.knight.forEach(q => { S.done[q.id] = "story"; });
        assert.match(Q.nextStory(S, "knight", { south: true, west: true, east: true }).blocked, /Story 1/);
        assert.equal(Q.nextStory(S, "knight", { north: true }).q.id, "h1");
        Q.CROWN.forEach(q => { S.done[q.id] = "story"; }); assert.equal(Q.nextStory(S, "knight", {}).q.id, "s1", "⛵ then Story 2");
        Q.STORY2.forEach(q => { S.done[q.id] = "story"; }); assert.equal(Q.nextStory(S, "knight", {}).q.id, "p1", "🏝️ then Story 3");
        Q.STORY3.forEach(q => { S.done[q.id] = "story"; }); assert.equal(Q.nextStory(S, "knight", {}), null, "all done");
        assert.deepEqual(Q.rewardOf(Q.BY_ID.h10, "assassin").gear, ["nightveil", "epic"], "the end: your class's own armour");
    });
    test("side quests: one giver's, one after another; hidden ones are found, then go like any other", () => {
        const S = fresh(), a = Q.sideOf(S, "tomas");
        assert.deepEqual([a.list.length, a.next.id, a.going, a.done], [3, "as3", null, 0]);
        Q.start(S, a.next); assert.equal(Q.sideOf(S, "tomas").going.id, "as3"); assert.equal(Q.sideOf(S, "tomas").next, null, "one at a time");
        Q.event(S, { kind: "bag", count: () => 4 }); assert.equal(S.done.as3, "side");
        assert.equal(Q.sideOf(S, "tomas").next.id, "as4");
        assert.equal(Object.keys(Q.SIDE_GIVERS).filter(g => Q.SIDE_GIVERS[g].land).length, 4, "a giver at each land's camp");
        D.ROADS.forEach(r => assert.equal(Q.SIDES.filter(q => Q.SIDE_GIVERS[q.by].land === r).length, 5, r));
        Object.keys(D.HOMES).forEach(h => assert.equal(Q.SIDES.filter(q => Q.SIDE_GIVERS[q.by].home === h).length, D.HOMES[h].place ? 3 : 5, h));
        const H = Q.BY_ID.hd2; S.found.hd2 = true; Q.start(S, H); Q.event(S, { kind: "spot", q: "hd2", i: 0 }); assert.equal(S.done.hd2, "hidden");
    });
    test("a saved story is made sure of: unknown quests, junk, silly numbers dropped", () => {
        const S = Q.clean({ done: { m1: 1, zzz: 1, __proto__: 1 }, on: { m2: { s: 99, n: -5, bits: "x" }, m1: { s: 0 }, nope: {} }, found: { hd1: 1, m1: 1 }, pets: ["sparkWisp", "dragon", "sparkWisp"], pet: "dragon", titles: ["Tower-Sworn", "King"], title: "King", ranks: { fireball: 9, nope: 2 }, pts: 99, week: { wk: 2900.5, n: -1 }, codex: { kills: { tome: "12", nope: 3 }, paid: { tome: 9 } } });
        assert.deepEqual(S.done, { m1: "story" }); assert.deepEqual(S.on, { m2: { s: 0, n: 0, bits: 0, t: null } }, "a done quest isn't going on; its step within range");
        assert.deepEqual(S.found, { hd1: true }); assert.deepEqual(S.pets, ["sparkWisp"]); assert.equal(S.pet, null); assert.deepEqual(S.titles, ["Tower-Sworn"]); assert.equal(S.title, null);
        assert.deepEqual(S.ranks, { fireball: 3 }); assert.equal(S.pts, 10); assert.deepEqual(S.week, { wk: 2900, n: 0, paid: false });
        assert.deepEqual(S.codex, { kills: { tome: 12 }, paid: { tome: 3 } });
        assert.deepEqual(Q.clean(null).done, {}); assert.deepEqual(Q.clean("x").on, {});
    });
    test("☁️ two devices: a quest done on either stays done; reaching Hearthmoor on either counts", () => {
        const m = D.mergeSaves({ t: 1, quests: { done: { m1: "story" } }, home: { arrived: true } }, { t: 2, quests: { done: { m2: "story" }, on: { m3: { s: 0 } } }, home: { arrived: false } });
        assert.deepEqual(m.quests.done, { m1: "story", m2: "story" }); assert.deepEqual(m.quests.on, { m3: { s: 0 } }); assert.equal(m.home.arrived, true);
    });
});

describe("⛵ Story 2 — Saltmere · 🏠 houses", () => {
    test("12 quests, ending with Maren caught; buying a house counts for Bertie's request; small rewards (no Epic)", () => {
        assert.equal(Q.STORY2.length, 12); assert.equal(Q.STORY2[0].steps[0].to, "saltmere"); assert.ok(Q.STORY2.every(q => q.act === 4 && q.line === "all"));
        assert.match(Q.STORY2.at(-1).done.map(l => l[2]).join(" "), /chains/, "Maren's caught");
        assert.ok(Q.STORY2.every(q => !q.reward.gear || ["uncommon", "rare"].includes(q.reward.gear[1])));
        const S = Q.clean({}); Q.start(S, Q.BY_ID.ts1); Q.event(S, { kind: "kill", foe: "crab" }); assert.ok(S.on.ts1);
        Q.event(S, { kind: "house" }); assert.equal(S.done.ts1, "side");
        assert.equal(Q.stepText(Q.BY_ID.s1, { s: 0, n: 0, bits: 0 }), "⛵ Sail to Saltmere — the ship's at 🐴 the coach yard in Hearthmoor");
    });
    test("🏠 houses: bought with 🔶 (the cheapest 400), rent for each day you play — only the ones you own count", () => {
        assert.deepEqual(D.HOUSES.map(h => [h.id, h.price, h.rent]), [["hut", 400, 12], ["townhouse", 1500, 35], ["manor", 4000, 80]]);
        assert.equal(D.rentOf({}), 0); assert.equal(D.rentOf({ houses: { hut: true, manor: true } }), 92);
        assert.deepEqual(D.ownedHouses({ houses: { hut: true, zzz: true, townhouse: "yes" } }).map(h => h.id), ["hut"], "only real ones, really owned");
        const m = D.homeMap("saltmere"); assert.equal(m.houses.length, 3); m.houses.forEach(h => assert.ok(!D.homeBlocked(m, h.x, h.y, 14), h.id));
        Object.values(D.BOSSES).filter(b => ["tidecaller", "morrow", "maw"].includes(b.art) || ["The Tidecaller", "Captain Morrow", "The Maw of the Deep"].includes(b.name)).forEach(b => assert.ok(b.quest && D.ENEMIES[b.summon], b.name));
    });
});

describe("🏝️ Story 3 — the Pale Isles", () => {
    test("12 quests, from Saltmere's pier to the Pale King beaten; small rewards (no Epic); the isles' own people, monsters and bosses", () => {
        assert.equal(Q.STORY3.length, 12); assert.equal(Q.STORY3[0].steps[0].to, "paleIsles"); assert.ok(Q.STORY3.every(q => q.act === 5 && q.line === "all"));
        assert.deepEqual(Q.STORY3.at(-1).steps.map(s => s.boss), ["paleKing"], "it ends with the Pale King");
        assert.match(Q.STORY3.at(-1).done.map(l => l[2]).join(" "), /Hollow Crown is broken/, "…and the Hollow Crown with him");
        assert.ok(Q.STORY3.every(q => !q.reward.gear || ["uncommon", "rare"].includes(q.reward.gear[1])));
        assert.equal(Q.stepText(Q.BY_ID.p1, { s: 0, n: 0, bits: 0 }), "⛵ Sail to the Pale Isles — Captain Rook's ship, at the end of Saltmere's pier");
        const H = D.HOMES.paleIsles, m = D.homeMap("paleIsles");
        assert.deepEqual(m.lairs.map(l => l.boss), ["ferryman", "mistmother", "marbleColossus", "paleKing"]);
        m.lairs.forEach(l => assert.ok(D.BOSSES[l.boss].quest && D.ENEMIES[D.BOSSES[l.boss].summon], l.boss));
        assert.deepEqual([...new Set(H.zones.flatMap(z => z.pool))].sort(), ["boneHound", "marbleSentinel", "mistWraith", "paleArcher", "paleThrall"]);
        assert.equal(m.houses.length, 0, "no houses for sale on the isles"); assert.equal(m.pier, null);
        const sm = D.homeMap("saltmere"); assert.ok(sm.pier && !D.homeBlocked(sm, sm.pier.x, sm.pier.y, 14), "⚓ Saltmere's pier: somewhere you can stand");
        sm.packs.forEach(pk => assert.ok(Math.hypot(pk.x - sm.pier.x, pk.y - sm.pier.y) >= 150, "…and no monsters waiting where you step off the ship"));
        Q.STORY3.flatMap(q => q.steps).filter(s => s.npc).forEach(s => assert.ok(H.npcs[s.npc], s.npc));
        assert.ok(D.recipeFor("dawnLantern", "paleMarble") && D.recipeFor("boneDust", "leather"), "the isles' gear can be made too");
    });
});

describe("☀️ daily quests", () => {
    test("five a day (2026-12-12: it was three) — the same for everyone, never two of a kind, a new five tomorrow; a little pay each; a saved day made sure of", () => {
        assert.equal(Q.DAILY_N, 5);
        const a = Q.dailies("2026-12-07"), b = Q.dailies("2026-12-07");
        assert.deepEqual(a, b); assert.equal(a.length, Q.DAILY_N); assert.equal(new Set(a.map(q => q.ev)).size, a.length, "never two of a kind");
        const days = Array.from({ length: 14 }, (_, i) => Q.dailies(`2026-12-${String(i + 1).padStart(2, "0")}`).map(q => q.id).join());
        assert.ok(new Set(days).size > 5, "they change day to day");
        Q.DAILY.forEach(q => { assert.ok(["kill", "gather", "made", "boss", "deal", "crate", "quest", "elite", "pray", "potion"].includes(q.ev) && q.n > 0, q.id); assert.ok(q.pay.gold >= 25 && q.pay.gold <= 60 && q.pay.xp <= 90, q.id + ": a little — the big reward is for all of them (Q.BONUS)"); });
        assert.ok(new Set(Q.DAILY.map(q => q.ev)).size >= Q.DAILY_N, "enough kinds for five never alike");
        assert.deepEqual(Q.clean({ daily: { day: "2026-12-07", n: { "d-kill": 5, zz: 3, "d-boss": -2 }, paid: { "d-kill": true, "d-made": "yes" } } }).daily, { day: "2026-12-07", n: { "d-kill": 5, "d-boss": 0 }, paid: { "d-kill": true } });
        assert.equal(Q.clean({ daily: { day: "yesterday" } }).daily, null);
    });
});

describe("📅 the weekly contract · 🐾 the codex · ✨ ranks · ⭐ the story's points · 🏆 Storyteller", () => {
    test("the same contract for everyone all week, a new one the next", () => {
        const mon = Date.UTC(2026, 11, 7), sun = Date.UTC(2026, 11, 13, 23), next = Date.UTC(2026, 11, 14, 1);
        assert.deepEqual(Q.weekly(mon), Q.weekly(sun)); assert.notDeepEqual(Q.weekly(sun).c, Q.weekly(next).c);
        Q.WEEKLY.forEach(w => assert.ok(["boss", "kill", "made", "deal", "gather", "board"].includes(w.ev) && w.n > 0, w.id));
    });
    test("the codex: 10 / 50 / 100 of a kind — 🔶 10, 25, 50, and its material at the last", () => {
        assert.deepEqual([0, 9, 10, 49, 50, 100, 500].map(Q.codexTiers), [0, 0, 1, 1, 2, 3, 3]);
        assert.deepEqual(Q.codexPay("tome", 1), { gold: 10, items: {} }); assert.deepEqual(Q.codexPay("tome", 3), { gold: 50, items: { inkPage: 3 } });
        assert.ok(Q.codexKinds().includes("tome") && Q.codexKinds().includes("wolf") && !Q.codexKinds().includes("rattlebones"));
    });
    test("an ability's ranks: stronger and back sooner; the story's points add to your levels'", () => {
        const a = D.abilityAt("fireball", 1), c = D.abilityAt("fireball", 3);
        assert.deepEqual([a.dmg, a.cd, c.dmg, c.cd, c.rank], [36, 6, 61, 4.2, 3]);
        assert.equal(D.abilityAt("shieldWall", 2).dur, 4); assert.deepEqual(D.abilityAt("fireball", 9), c); assert.equal(D.abilityAt("nope", 2), null);
        assert.equal(D.pointsLeft({}, 1, 3), 3, "Lv 1 with 3 from the story"); assert.equal(D.pointsLeft({}, 5, 0), 12);
        assert.deepEqual(D.cleanAlloc({ hp: 50 }, 1, 2), { hp: 2 }, "spent: no more than you have");
        assert.equal(D.heroStats({ hp: 10 }, 1, { hp: 2 }, 2).hp, 10 + 2 * D.SKILL.per.hp);
    });
    test("🏆 Storyteller counts story quests done; Boss Slayer counts the lands' twelve only", () => {
        const st = D.keepAchStats({ quests: { done: { m1: "story", m2: "story", as1: "side", hd1: "hidden" } }, stats: { bosses: { crystalGolem: 1, impLord: 1 } } });
        assert.deepEqual([st.story, st.bosses], [2, 1]);
        assert.deepEqual(D.KEEP_ACH_BY_ID.story.targets, [3, 10, 20, 32]);
        assert.ok(D.KEEP_ACH_BY_ID.story.rewards.every(r => !r.gear), "no gear from it");
    });
});

describe("🏠 the home regions' maps", () => {
    test("the same map every time; things to fight, grow, break; nothing on the hub or the road out", () => {
        Object.keys(D.HOMES).forEach(id => {
            const m = D.homeMap(id);
            assert.deepEqual(m, D.homeMap(id), id);
            assert.ok(m.packs.length >= 12 && m.nodes.length >= 20 && m.props.length >= 8 && m.decor.length >= 20, id);
            assert.ok(!D.homeBlocked(m, m.hub.x, m.hub.y, 8) && !D.homeBlocked(m, m.exit.x, m.exit.y - 20, 8), `${id}: the hub and the road out are clear`);
            m.npcs.forEach(n => assert.ok(!D.homeBlocked(m, n.x, n.y, 6), `${id}: ${n.name} stands somewhere you can reach`));
            m.packs.forEach(p => assert.ok(Math.hypot(p.x - m.hub.x, p.y - m.hub.y) > 230, `${id}: no monsters on the hub`));
        });
        assert.equal(D.homeZoneAt("aurelspire", 10, D.HOME.ph - 10).zone.name, "🏛️ The terraces"); assert.equal(D.homeZoneAt("aurelspire", 10, 10).zone.name, "🌫️ The mist caves");
    });
    test("every quest place in a home region (and out in the lands) has a free spot to stand on near it", () => {
        const world = D.worldMap();
        Q.QUESTS.forEach(q => {
            const homes = q.line === "mage" ? ["aurelspire"] : q.line === "knight" ? ["ashford"] : q.line === "assassin" ? ["murkwater"] : q.home ? [q.home] : Object.keys(D.HOMES);
            const places = [...q.steps.flatMap(s => (s.at ? [].concat(s.at) : [])), ...(q.hidden ? [q.hidden] : [])];
            places.forEach(at => {
                if (at.h || at.home) homes.forEach(h => { const m = D.homeMap(at.home || h), p = D.freeSpot((x, y, pad) => D.homeBlocked(m, x, y, pad), at.fx * D.HOME.pw, at.fy * D.HOME.ph, 12); assert.ok(!D.homeBlocked(m, p.x, p.y, 12), `${q.id} in ${h}`); });
                if (at.land) { const [x, y] = D.LANDS[at.land].to(at.fx * D.WILDS.pw, at.fy * D.WILDS.ph), p = D.freeSpot((a, b, pad) => D.worldBlocked(world, a, b, pad), x, y, 12); assert.ok(!D.worldBlocked(world, p.x, p.y, 12) && D.landAt(p.x, p.y) === at.land, `${q.id}: in ${at.land}`); }
            });
        });
    });
});
