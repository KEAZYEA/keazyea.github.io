/* ⚔️ Warband (warband-core.js + api/games.js wbStart / wbRound / wbGet): buy
   units each round, merge three of a kind, outlast 3 bots. The rules, the
   fights (the same in the browser and on the server), the bots, and the
   server playing every round itself so a result can't be made up — on an
   in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const W = require("../warband-core.js");
const { loadUnits } = require("../api/_units.js");

const cat = W.catalog(loadUnits());
const keyOf = (cost, n = 0) => Object.values(cat).filter(u => u.cost === cost && !u.dummy).map(u => u.key).sort()[n];
const units75 = () => Object.values(cat).filter(u => !u.dummy); // (the 75: never a 🎯 training dummy)
// a match — the plain rules (no 🎲 mode) unless one's asked for
function match(seed = "t", opts) {
    const st = W.newMatch(cat, seed, { mode: "none", ...(opts || {}) });
    return st;
}
const me = (st) => st.players[0];
// every copy in the pool or with a player (👯 a Twins player's ★2 is 2 copies, not 3)
function poolAdds(st) {
    const held = {}; st.players.forEach(p => W.units(p).forEach(u => { held[u.k] = (held[u.k] || 0) + W.copiesOf(u.s, W.mergeNeed(p.cmd)); }));
    Object.values(cat).forEach(u => assert.equal(st.pool[u.key] + (held[u.key] || 0), u.dummy ? 0 : W.POOL[u.cost], u.key));
    return true;
}

describe("⚔️ the units", () => {
    test("all 75 troops and heroes; cost = rarity; every faction and class is a team bonus", () => {
        const all = units75();
        assert.equal(all.length, 75);
        const counts = {}; all.forEach(u => { counts[u.cost] = (counts[u.cost] || 0) + 1; });
        assert.deepEqual(counts, { 1: 7, 2: 14, 3: 23, 4: 25, 5: 6 });
        all.forEach(u => {
            assert.ok(W.TRAITS[u.faction] && W.TRAITS[u.faction].of === "faction" && W.TRAITS[u.role] && W.TRAITS[u.role].of === "class", u.key);
            assert.equal(u.cost, W.COST[u.rarity]);
            assert.ok(u.hp > 0 && u.atk > 0 && u.def >= 15 && u.def <= 45, u.key);
            assert.equal(u.range, u.attack === "Ranged" ? 3 : 1);
            assert.ok(W.ABILITIES[u.ability.kind] && u.ability.name && u.ability.cd >= 3 && u.ability.cd <= 7, u.key);
            assert.ok(u.name && u.img, u.key);
        });
    });
    test("dearer units are stronger (on average)", () => {
        const avg = (cost, f) => { const l = Object.values(cat).filter(u => u.cost === cost); return l.reduce((t, u) => t + f(u), 0) / l.length; };
        for (let c = 1; c < 5; c++) assert.ok(avg(c + 1, u => u.hp * u.atk) > avg(c, u => u.hp * u.atk), "cost " + c);
    });
    test("each uses its own ability, by name, doing what it says — on a countdown from its real cooldown", () => {
        const ab = (k) => cat[k].ability;
        assert.deepEqual([ab("dragonRider").name, ab("dragonRider").kind], ["Meteor Strike", "blast"]);
        assert.deepEqual([ab("iceMage").name, ab("iceMage").kind], ["Snowball", "stun"]);
        assert.deepEqual([ab("elevateSupport").name, ab("elevateSupport").kind], ["Healing Veil", "heal"]);
        assert.deepEqual([ab("undeadWarrior").name, ab("undeadWarrior").kind], ["Cursed Army", "summon"]);
        assert.deepEqual([ab("assasin").name, ab("assasin").kind], ["Teleport", "leap"]);
        assert.deepEqual([ab("paladin").name, ab("paladin").kind], ["Divine Guards", "shield"]);
        assert.deepEqual([ab("bardHero").name, ab("bardHero").kind], ["Song of Courage", "rally"]);
        assert.deepEqual([ab("flyingMonster").name, ab("flyingMonster").kind], ["Nightmare", "fear"]);
        // its countdown comes from the game's own cooldown: 40% of it, 3–7 s (Meteor Strike: 17 s → 7)
        assert.equal(ab("dragonRider").cd, 7);
        loadUnits().forEach(u => {
            const a = (u.abilityList || []).find(x => W.abilityKind(x));
            if (!a || !a.nums.cd) return;
            assert.equal(cat[u.key].ability.cd, Math.max(3, Math.min(7, Math.round(a.nums.cd[0][1] * 0.4))), u.key);
        });
        assert.equal(ab("baronBenua").own, false, "Gold Mark isn't a fighting ability: one that fits him instead");
        const own = Object.values(cat).filter(u => u.ability.own);
        assert.ok(own.length >= 50, "most use their own: " + own.length);
        // the rest get one that fits them
        Object.values(cat).filter(u => !u.ability.own).forEach(u => assert.ok(["guard", "volley", "strike", "blast"].includes(u.ability.kind), u.key));
    });
    test("a hero's talent is a bonus it always has", () => {
        assert.deepEqual(cat.dragonRider.talent, { name: "Aerial Support", kind: "atk", val: 15 });
        assert.deepEqual([cat.iceMage.talent.kind, cat.forestQueen.talent.kind, cat.airMage.talent.kind], ["hp", "thorns", "dodge"]);
        assert.equal(Object.values(cat).filter(u => u.talent).length, 20);
        assert.equal(cat.archer.talent, null, "troops have none");
        const f = W.fightStart(cat, [{ k: "dragonRider", s: 1, x: 0, y: 0 }, { k: "iceMage", s: 1, x: 1, y: 0 }], []);
        assert.equal(f[0].atk, Math.round(cat.dragonRider.atk * 1.15)); assert.equal(f[1].max, Math.round(cat.iceMage.hp * 1.15));
        assert.equal(f[0].talent, "Aerial Support");
    });
    test("team bonuses count different units: two Archers are one Human", () => {
        const humans = Object.values(cat).filter(u => u.faction === "Human").slice(0, 4);
        let t = W.traitsOf([humans[0], humans[0]]);
        assert.deepEqual([t.Human.n, t.Human.tier], [1, 0]);
        t = W.traitsOf([humans[0], humans[1]]);
        assert.deepEqual([t.Human.n, t.Human.tier, t.Human.val, t.Human.next], [2, 1, 20, 4]);
        t = W.traitsOf(humans);
        assert.deepEqual([t.Human.tier, t.Human.val], [2, 45]);
    });
});

describe("⚔️ a match: gold, the shop, buying, merging", () => {
    test("you and 3 bots, ❤️ by your 👑 commander (20 without one — BUILD 10, was 12); you start at level 3 with 💰 10 and a shop of 5 — the same seed, the same match", () => {
        const st = match("a");
        assert.equal(st.players.length, 4);
        st.players.forEach((p, i) => { assert.equal(p.hp, W.hpOf(p.cmd)); assert.equal(p.maxHp, p.hp); assert.equal(p.level, 3); assert.equal(p.shop.length, 5); assert.equal(!!p.bot, i > 0); });
        assert.deepEqual([me(st).hp, W.START_HP], [20, 20], "no commander: 20");
        st.players.slice(1).forEach(p => assert.equal(p.hp, W.cmdHp(p.cmd.k, p.cmd.lv), "a bot: its commander's ❤️"));
        assert.equal(me(st).gold, 10);
        st.players.filter(p => p.bot).forEach(p => assert.ok(p.board.length >= 1, "the bots have planned already"));
        assert.equal(st.round, 1);
        assert.deepEqual(match("a").players.map(p => p.shop), st.players.map(p => p.shop));
        assert.notDeepEqual(match("b").players.map(p => p.shop), st.players.map(p => p.shop));
        assert.ok(poolAdds(st), "every copy: in the pool or with someone");
    });
    test("the shop shows what your level allows (level 1: only 1-gold units), and only what's left in the pool", () => {
        const st = match("s"), p = me(st);
        p.level = 1;
        for (let i = 0; i < 50; i++) W.rollShop(cat, st, 0, i).forEach(k => assert.equal(cat[k].cost, 1));
        p.level = 9;
        const costs = {};
        for (let i = 0; i < 300; i++) W.rollShop(cat, st, 0, i).forEach(k => { costs[cat[k].cost] = (costs[cat[k].cost] || 0) + 1; });
        assert.ok(costs[5] > 60 && costs[4] > costs[1], JSON.stringify(costs));
        Object.values(W.ODDS).forEach(o => assert.equal(o.reduce((a, b) => a + b, 0), 100));
        assert.deepEqual([W.ODDS[3], W.ODDS[5], W.ODDS[9]], [[45, 35, 20, 0, 0], [25, 28, 27, 15, 5], [10, 12, 23, 32, 23]], "BUILD 10: flatter — 3 💰 at level 3, mythics from level 5");
        // nothing left of a unit: never shown
        const gone = keyOf(1, 0);
        st.pool[gone] = 0; p.level = 1;
        for (let i = 0; i < 100; i++) assert.ok(!W.rollShop(cat, st, 0, i).includes(gone));
        // every 1-gold unit gone: a level-1 shop is empty
        Object.values(cat).filter(u => u.cost === 1).forEach(u => { st.pool[u.key] = 0; });
        assert.deepEqual(W.rollShop(cat, st, 0, 7), Array(W.shopSize(1)).fill(null));
    });
    test("🔁 the shop leans to units you have (BUILD 10): OWN_LEAN in 100 cards are another copy of one of yours, of the tier the card rolled", () => {
        assert.equal(W.OWN_LEAN, 40);
        const st = match("lean"), p = me(st);
        p.level = 5; p.board = []; p.bench = Array(W.BENCH).fill(null);
        const ep = keyOf(3, 5), lg = keyOf(4, 7);
        const count = (salt0) => { let hit = 0, t3 = 0, t4 = 0, h4 = 0; for (let i = 0; i < 2000; i++) W.rollShop(cat, st, 0, salt0 + i).forEach(k => { if (!k) return; if (cat[k].cost === 3) { t3++; if (k === ep) hit++; } if (cat[k].cost === 4) { t4++; if (k === lg) h4++; } }); return { r3: hit / t3, r4: h4 / t4 }; };
        const none = count(0);
        assert.ok(none.r3 < 0.1, "not yours: 1 of the 23 epics " + JSON.stringify(none));
        p.bench[0] = { k: ep, s: 1 }; p.board = [{ k: lg, s: 2, x: 0, y: 0 }];
        const mine = count(0);
        assert.ok(mine.r3 > 0.38 && mine.r3 < 0.5 && mine.r4 > 0.38 && mine.r4 < 0.5, "yours (bench or board): about 40% + its share " + JSON.stringify(mine));
        const d = Object.values(cat).find(u => u.dummy); p.bench[1] = { k: d.key, s: 1 };
        for (let i = 0; i < 300; i++) assert.ok(W.rollShop(cat, st, 0, i).every(k => !k || !cat[k].dummy), "a dummy of yours: never in the shop");
    });
    test("a shop comes from the round's key — the page can redo a buy's new shop, but not see next round's", () => {
        const key = (r) => "secret-" + r;
        const st = W.newMatch(cat, "k", { roundKey: key });
        assert.equal(st.rk, "secret-1");
        const page = W.forPlayer(st);
        assert.equal(page.seed, undefined, "the match's seed never goes to the page");
        // the page buys with the same rules and gets the same new shop as the server
        W.planAction(cat, page, 0, { t: "buy", i: 0 });
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.deepEqual(page.players[0].shop, st.players[0].shop);
        // a different key, a different shop
        const other = W.newMatch(cat, "k", { roundKey: (r) => "other-" + r });
        assert.notDeepEqual(other.players.map(p => p.shop), W.newMatch(cat, "k", { roundKey: key }).players.map(p => p.shop));
        W.endRound(cat, st, key);
        assert.equal(st.rk, "secret-2");
    });
    test("buy: costs its gold, leaves the pool, goes on the bench — and the whole shop changes; not enough gold — refused", () => {
        const st = match("b"), p = me(st);
        const k = p.shop[0], left = st.pool[k], was = p.shop.slice();
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(p.gold, 10 - W.priceOf(cat[k]));
        assert.equal(W.MIN_PRICE, 2); assert.deepEqual([1, 2, 3, 4, 5].map(c => W.priceOf({ cost: c })), [2, 2, 3, 4, 5], "nothing under 2 💰 (a 1-tier unit costs 2)");
        assert.equal(st.pool[k], left - 1);
        assert.deepEqual(p.bench[0], { k, s: 1 });
        assert.equal(p.shop.length, W.shopSize(p.level)); assert.ok(p.shop.every(Boolean), "a full new shop");
        assert.notDeepEqual(p.shop, was, "a new shop after a buy");
        assert.deepEqual(p.shop, W.rollShop(cat, st, 0, p.rolls), "(the page works it out the same)");
        p.shop[1] = null;
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 1 }), /Nothing to buy/);
        p.gold = 0;
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 2 }), /Not enough gold/);
    });
    test("three of a kind merge into a ★2 (on the board, where the first one stood); nine into a ★3", () => {
        const st = match("m"), p = me(st), k = keyOf(1, 2);
        p.gold = 100; p.level = 3;
        p.board = [{ k, s: 1, x: 3, y: 0 }];
        p.bench[0] = { k, s: 1 };
        p.shop = [k, k, k, k, k];
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.deepEqual(p.board, [{ k, s: 2, x: 3, y: 0 }]);
        assert.ok(p.bench.every(x => !x), "the other two are gone");
        p.bench[0] = { k, s: 2 }; p.bench[1] = { k, s: 1 }; p.bench[2] = { k, s: 1 };
        p.shop = [k, k, k, k, k]; // (the shop changed with the buy)
        W.planAction(cat, st, 0, { t: "buy", i: 1 }); // three ★1 → ★2, three ★2 → ★3
        assert.deepEqual(p.board, [{ k, s: 3, x: 3, y: 0 }]);
        assert.ok(p.bench.every(x => !x));
    });
    test("a full bench takes one more only if it makes three", () => {
        const st = match("f"), p = me(st), k = keyOf(1, 0), other = keyOf(1, 1);
        p.gold = 50; p.level = 9; // (all 8 bench slots open)
        assert.equal(W.benchSize(9), W.BENCH);
        p.bench = Array(W.BENCH).fill(null).map(() => ({ k: other, s: 1 }));
        p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 1 };
        p.bench[2] = { k: keyOf(1, 3), s: 1 }; p.bench[3] = { k: keyOf(1, 4), s: 1 }; p.bench[4] = { k: keyOf(1, 5), s: 1 }; p.bench[5] = { k: keyOf(1, 6), s: 1 };
        p.bench[6] = { k: keyOf(2, 0), s: 1 }; p.bench[7] = { k: keyOf(2, 1), s: 1 };
        assert.equal(p.bench.length, W.BENCH);
        p.shop = [keyOf(2, 5), k, null, null, null];
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 0 }), /bench is full/);
        W.planAction(cat, st, 0, { t: "buy", i: 1 });
        assert.equal(p.bench.filter(x => x && x.k === k && x.s === 2).length, 1);
        assert.equal(p.bench.filter(x => x && x.k === k).length, 1);
    });
    test("sell: 1 less than you paid (a ★1 of 3 → 2, its ★2 → 3 × 3 − 1) — a buy and a sell always lose 1 (nothing costs under 2) — and its copies back in the pool", () => {
        const st = match("v"), p = me(st), k = keyOf(3, 0);
        p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 2 };
        st.pool[k] = 10;
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 0 });
        assert.equal(p.gold, 10 + 2);
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 1 });
        assert.equal(p.gold, 12 + 3 * 3 - 1);
        assert.equal(st.pool[k], 10 + 1 + 3);
        assert.deepEqual([W.sellValue(cat, { k: keyOf(1, 0), s: 1 }), W.sellValue(cat, { k: keyOf(1, 0), s: 2 }), W.sellValue(cat, { k: keyOf(5, 0), s: 3 })], [1, 5, 44], "a 1-tier ★1: paid 2, sells for 1; its ★2: 3 × 2 − 1");
        assert.throws(() => W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 0 }), /Nothing to sell/);
    });
    test("no 🔄 refresh (BUILD 8: buy and sell for a new shop); ⬆️ Level up (BUILD 10): straight to the next level, 1 gold for each XP still needed — cheaper every round", () => {
        const st = match("r"), p = me(st);
        p.gold = 20;
        const before = p.shop.slice();
        assert.throws(() => W.planAction(cat, st, 0, { t: "reroll" }), /changes with every buy now/);
        assert.deepEqual([p.gold, p.shop], [20, before], "nothing paid, the same shop");
        assert.equal(W.ECON.reroll, undefined);
        assert.deepEqual([p.level, p.xp, W.levelCost(p)], [3, 0, 4], "level 3 → 4 needs 4 XP: 4 gold");
        W.planAction(cat, st, 0, { t: "xp" });
        assert.deepEqual([p.gold, p.level, p.xp], [16, 4, 0], "one tap: level 3 → 4");
        assert.equal(W.levelCost(p), 8, "level 4 → 5: 8 XP, 8 gold");
        p.gold = 7;
        assert.throws(() => W.planAction(cat, st, 0, { t: "xp" }), /Not enough gold/);
        assert.deepEqual([p.gold, p.level, p.xp], [7, 4, 0], "nothing paid");
        const costs = [];
        for (let r = 0; r < 3; r++) { costs.push(W.levelCost(p)); W.endRound(cat, st); p.hp = 999; }
        assert.deepEqual(costs.slice(0, 2), [8, 4], "+4 XP a round: 4 gold cheaper");
        assert.ok(p.level >= 5, "…and at 8 of 8 XP it levels up by itself");
        p.level = 6; p.xp = 21; assert.equal(W.levelCost(p), 1, "1 XP short: 1 gold");
        p.level = 6; p.xp = 0; p.gold = 100; W.planAction(cat, st, 0, { t: "xp" });
        assert.deepEqual([p.gold, p.level, p.xp], [100 - 22, 7, 0], "level 6 → 7: 22 gold, one tap");
        p.level = W.MAX_LEVEL; p.xp = 0; assert.equal(W.levelCost(p), 0, "top level: nothing to buy");
        assert.throws(() => W.planAction(cat, st, 0, { t: "xp" }));
    });
    test("no 🔒 lock, and no new shop between rounds (BUILD 9): the same cards next round — only a sold-out card and a new level's slot get one; an old match's lock is let go", () => {
        const st = match("lock"), p = me(st);
        p.hp = 999; p.locked = true; // (a match from before: its shop was locked)
        const was = p.shop.slice();
        W.endRound(cat, st);
        assert.equal(p.locked, undefined, "the lock's gone");
        assert.deepEqual(p.shop.slice(0, was.length), was, "round 2: the same shop");
        assert.equal(p.shop.length, W.shopSize(p.level));
        // a card the rivals bought out: a new one in its place, the rest kept
        const gone = p.shop[1]; st.pool[gone] = 0; const before = p.shop.slice();
        p.level = 3; W.endRound(cat, st);
        assert.equal(p.shop.length, W.shopSize(p.level), "a new level's extra slot: a card in it");
        p.shop.forEach((k, i) => { if (i < before.length && i !== 1 && st.pool[before[i]] > 0) assert.equal(k, before[i], "kept: " + i); });
        assert.ok(p.shop[1] !== gone && st.pool[p.shop[1]] > 0, "the sold-out card: replaced");
        // a buy still changes the whole shop
        p.gold = 50; const b4 = p.shop.slice(); W.planAction(cat, st, 0, { t: "buy", i: p.shop.findIndex(Boolean) });
        assert.notDeepEqual(p.shop, b4, "a buy: a new shop");
        assert.throws(() => W.planAction(cat, st, 0, { t: "lock" }), /changes with every buy now — buy and sell to see new units/);
    });
    test("placing: only on your half, only as many as your level, swapping places and with the bench", () => {
        const st = match("p"), p = me(st), a = keyOf(1, 0), b = keyOf(1, 1);
        p.level = 1;
        p.bench[0] = { k: a, s: 1 }; p.bench[1] = { k: b, s: 1 };
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 });
        assert.deepEqual(p.board, [{ k: a, s: 1, x: 3, y: 0 }]);
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "bench", i: 1, to: "board", x: 2, y: 0 }), /field 1 unit/);
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 1, to: "board", x: 3, y: 0 }); // onto it: a swap
        assert.deepEqual([p.board[0].k, p.bench[1].k], [b, a]);
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "board", x: 3, y: 4 }), /your side/);
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "board", x: 7, y: 0 }), /your side/);
        W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "board", x: 6, y: 3 });
        assert.deepEqual([p.board[0].x, p.board[0].y], [6, 3]);
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "bench", slot: 5 }), /opens at a higher level/, "level 1: 4 bench slots");
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "bench", slot: 8 }), /No such bench slot/);
        W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "bench", slot: 3 });
        assert.equal(p.board.length, 0);
        assert.equal(p.bench[3].k, b);
        assert.throws(() => W.planAction(cat, st, 0, { t: "fly" }), /Unknown move/);
    });
    test("pay each round: 5, +1 for every 10 saved (5 at most), + a streak", () => {
        assert.deepEqual([0, 9, 10, 35, 50, 99].map(W.interest), [0, 0, 1, 3, 5, 5]);
        assert.deepEqual([0, 1, 2, 3, 4, 5, 9, -2, -5].map(W.streakGold), [0, 0, 1, 1, 2, 3, 3, 1, 3]);
        const st = match("g"), p = me(st);
        p.gold = 23; p.streak = 3;
        W.endRound(cat, st);
        if (p.alive) assert.ok(p.gold >= 23 + 5 + 2, "5 + 2 interest (+ any streak) -> " + p.gold);
    });
});

describe("🏕️ rest stages, 🎁 rewards, 🎒 equipment", () => {
    // play rounds (you doing nothing but placing what you have) until round n starts
    const upTo = (st, n) => { while (st.round < n && !st.over) W.endRound(cat, st); return st; };
    test("rounds 3, 7, 11…: no rival — everyone against the same camp, stronger each time (not from the shop's pool)", () => {
        assert.deepEqual([1, 2, 3, 4, 6, 7, 8, 11, 15, 19].map(W.isRest), [false, false, true, false, false, true, false, true, true, true]);
        const st = upTo(match("rest"), 3);
        assert.equal(st.rest, true);
        assert.deepEqual(st.pairs, [], "no pairs");
        assert.equal(W.opponentOf(st, 0), null);
        assert.ok(W.CAMP_NAMES.includes(st.camp.name));
        const C = W.CAMPS[0];
        assert.equal(st.camp.board.length, C.n);
        st.camp.board.forEach(u => { assert.ok(cat[u.k].cost >= C.lo && cat[u.k].cost <= C.hi && u.s === 1 && u.x >= 0 && u.x < W.COLS && u.y >= 0 && u.y < W.ROWS); });
        assert.equal(new Set(st.camp.board.map(u => u.x + "," + u.y)).size, C.n, "one to a square");
        const pool = { ...st.pool };
        // later camps: more, and stronger
        const later = W.makeCamp(cat, { ...st, round: 15 });
        assert.ok(later.board.length >= C.n && later.board.filter(u => u.s >= 2).length >= 4);
        assert.deepEqual(W.makeCamp(cat, st), st.camp, "the same for everyone");
        W.CAMPS.forEach((c, i) => { if (i) assert.ok(c.n >= W.CAMPS[i - 1].n && c.hi >= W.CAMPS[i - 1].hi, "stronger and stronger"); });
        assert.deepEqual(st.pool, pool);
    });
    test("its fight: nobody loses ❤️ or their streak; then a reward to pick — won: 1 of 3, lost: 1 of 2 — always equipment first", () => {
        const st = upTo(match("rest2", { skill: 0.5 }), 3);
        const hp = st.players.map(p => p.hp), streak = st.players.map(p => p.streak);
        const r = W.endRound(cat, st);
        assert.equal(st.round, 4);
        assert.deepEqual(st.players.map(p => p.hp), hp, "no ❤️ lost");
        assert.deepEqual(st.players.map(p => p.streak), streak, "streaks as they were");
        assert.equal(r.results.length, st.players.filter(p => p.alive).length);
        r.results.forEach(x => {
            assert.ok(x.camp && x.b === -1 && new RegExp(`:c${x.a}$`).test(x.seed), "against the camp, its own seed");
            assert.deepEqual(x.dmg, [0, 0]);
            const P = st.players[x.a], f = W.fight(cat, x.boards[0], x.boards[1], x.seed);
            assert.equal(f.winner, x.winner, "the page can play it again");
            if (P.bot) return; // (the bots picked already, as the round began)
            assert.equal(P.offer.won, x.winner === 0);
            assert.equal(P.offer.list.length, x.winner === 0 ? 3 : 2);
            assert.equal(P.offer.list[0].t, "item");
            assert.ok(W.ITEMS[P.offer.list[0].it]);
        });
        assert.ok(st.players.every(p => !p.bot || !p.offer), "the bots have picked theirs");
        assert.ok(st.players.some(p => p.bot && ((p.items || []).length || p.board.some(u => u.it) || p.extra)), "…and some are wearing it / using it");
    });
    test("🎁 picking: equipment to your bag, a unit to your bench (from the pool), room for one more, 💰, ⬆️ XP — one pick only; a full bench can't take a unit", () => {
        const st = match("pick"), p = me(st);
        p.offer = { won: true, list: [{ t: "item", it: "blade" }, { t: "unit", k: keyOf(1, 0) }, { t: "gold", n: 5 }] };
        W.planAction(cat, st, 0, { t: "pick", i: 0 });
        assert.deepEqual(p.items, ["blade"]); assert.equal(p.offer, null);
        assert.throws(() => W.planAction(cat, st, 0, { t: "pick", i: 1 }), /No reward/);
        const k = keyOf(1, 0), left = st.pool[k];
        p.offer = { won: true, list: [{ t: "item", it: "orb" }, { t: "unit", k }, { t: "slot" }] };
        p.bench = p.bench.map(() => ({ k: keyOf(2, 3), s: 1 }));
        assert.throws(() => W.planAction(cat, st, 0, { t: "pick", i: 1 }), /bench is full/);
        p.bench[4] = null;
        W.planAction(cat, st, 0, { t: "pick", i: 1 });
        assert.deepEqual(p.bench[4], { k, s: 1 }); assert.equal(st.pool[k], left - 1);
        const lv = fieldOf(p);
        p.offer = { won: true, list: [{ t: "item", it: "orb" }, { t: "slot" }, { t: "xp", n: 6 }] };
        W.planAction(cat, st, 0, { t: "pick", i: 1 });
        assert.equal(W.fieldMax(p), lv + 1, "👥 one more on the board than your level");
        p.extra = W.EXTRA_MAX; p.offer = { won: true, list: [{ t: "slot" }] };
        assert.throws(() => W.planAction(cat, st, 0, { t: "pick", i: 0 }), /all the room/);
        p.offer = { won: false, list: [{ t: "item", it: "cloak" }, { t: "gold", n: 7 }] }; const g = p.gold;
        W.planAction(cat, st, 0, { t: "pick", i: 1 }); assert.equal(p.gold, g + 7);
        p.offer = { won: false, list: [{ t: "item", it: "cloak" }, { t: "xp", n: 6 }] }; const xp = p.level * 100 + p.xp;
        W.planAction(cat, st, 0, { t: "pick", i: 1 }); assert.ok(p.level * 100 + p.xp > xp, "XP");
        // one left unpicked by the end of the round: the first
        p.offer = { won: false, list: [{ t: "item", it: "fang" }, { t: "gold", n: 7 }] };
        W.endRound(cat, st);
        assert.ok(p.items.includes("fang") && !p.offer);
    });
    const fieldOf = (p) => W.fieldMax(p);
    test("👥 room for more: you can field your level + what you've won", () => {
        const st = match("room"), p = me(st);
        p.level = 1; p.extra = 1;
        p.bench[0] = { k: keyOf(1, 0), s: 1 }; p.bench[1] = { k: keyOf(1, 1), s: 1 }; p.bench[2] = { k: keyOf(1, 2), s: 1 };
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 0, to: "board", x: 0, y: 0 });
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 1, to: "board", x: 1, y: 0 });
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "bench", i: 2, to: "board", x: 2, y: 0 }), /field 2 units/);
    });
    test("🎒 equipment: on a unit (one each — another swaps it), off again, kept when it moves, back to the bag when it's sold; a merge keeps one", () => {
        const st = match("eq"), p = me(st), k = keyOf(1, 0);
        p.items = ["blade", "plate"];
        p.bench[0] = { k, s: 1 };
        W.planAction(cat, st, 0, { t: "equip", n: 0, from: "bench", i: 0 });
        assert.equal(p.bench[0].it, "blade"); assert.deepEqual(p.items, ["plate"]);
        W.planAction(cat, st, 0, { t: "equip", n: 0, from: "bench", i: 0 });
        assert.equal(p.bench[0].it, "plate"); assert.deepEqual(p.items, ["blade"], "swapped: the blade back in the bag");
        assert.throws(() => W.planAction(cat, st, 0, { t: "equip", n: 5, from: "bench", i: 0 }), /No such item/);
        assert.throws(() => W.planAction(cat, st, 0, { t: "equip", n: 0, from: "bench", i: 3 }), /No unit/);
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 });
        assert.equal(p.board[0].it, "plate", "onto the board: still wearing it");
        W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "bench", slot: 2 });
        assert.equal(p.bench[2].it, "plate", "back to the bench: still");
        W.planAction(cat, st, 0, { t: "unequip", from: "bench", i: 2 });
        assert.ok(!p.bench[2].it); assert.deepEqual(p.items.sort(), ["blade", "plate"]);
        assert.throws(() => W.planAction(cat, st, 0, { t: "unequip", from: "bench", i: 2 }), /isn't wearing/);
        W.planAction(cat, st, 0, { t: "equip", n: 0, from: "bench", i: 2 });
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 2 });
        assert.equal(p.items.length, 2, "sold: its equipment back in the bag");
        // three of a kind, two wearing something: the merged one wears one, the other back to the bag
        p.items = []; p.bench = p.bench.map(() => null);
        p.bench[0] = { k, s: 1, it: "fang" }; p.bench[1] = { k, s: 1, it: "cloak" }; p.bench[2] = { k, s: 1 };
        W.mergeAll(p);
        const up = p.bench.filter(Boolean);
        assert.equal(up.length, 1); assert.equal(up[0].s, 2); assert.equal(up[0].it, "fang");
        assert.deepEqual(p.items, ["cloak"]);
    });
    test("🎒 what each piece does in a fight", () => {
        const k = keyOf(3, 4), c = cat[k], base = W.fightStart(cat, [{ k, s: 1, x: 3, y: 0 }], [])[0];
        const w = (it) => W.fightStart(cat, [{ k, s: 1, x: 3, y: 0, it }], [])[0];
        assert.equal(w("blade").atk, Math.round(base.atk * 1.25));
        assert.equal(w("heart").max, Math.round(base.max * 1.3));
        assert.equal(w("plate").def, base.def + 35);
        assert.ok(w("gloves").cd < base.cd);
        assert.equal(w("fang").steal, base.steal + 20);
        assert.ok(w("orb").spell > base.spell && w("orb").cdLeft <= base.cdLeft);
        assert.equal(w("thorns").thorns, base.thorns + 25);
        assert.equal(w("cloak").dodge, Math.min(60, base.dodge + 20));
        assert.equal(Object.keys(W.ITEMS).length, 16); Object.values(W.ITEMS).forEach(I => assert.ok(I.icon && I.name && I.desc));
        assert.equal(new Set(Object.values(W.ITEMS).map(I => I.icon)).size, 16, "each its own icon");
        // (2026-12-19) the faction and role icons say what they are — none looks like a stat (🛡️ defense read as "a tank")
        const TI = Object.fromEntries(Object.entries(W.TRAITS).map(([k, T]) => [k, T.icon]));
        // (and the classes: 🛡️ is the Guardian — the real tank)
        assert.deepEqual(TI, { Human: "🧑", Undead: "💀", Mage: "🧙", Demon: "😈", Elevate: "🌟", Guardian: "🛡️", Brawler: "🗡️", Assassin: "🥷", Marksman: "🏹", Caster: "✨", Support: "💚" });
        assert.equal(new Set(Object.values(TI)).size, 11, "each its own icon");
        // the page checks it has a new enough warband-core.js (an old copy the browser kept → fresh ones)
        const page = require("fs").readFileSync(require("path").join(__dirname, "..", "warband.html"), "utf8");
        assert.equal(Number((page.match(/const BUILD = (\d+);/) || [])[1]), W.BUILD, "warband.html's BUILD = warband-core.js's");
        assert.ok(W.BUILD >= 2, "(2: the classes)");
        // (2026-12-18) the eight more
        assert.equal(w("scope").range, base.range + 1); assert.equal(w("scope").atk, Math.round(base.atk * 1.15));
        assert.equal(w("hourglass").cdMax, Math.round(base.cdMax * 0.75));
        assert.equal(w("bulwark").shield, Math.round(base.max * 0.3)); assert.ok(w("bulwark").shieldT > 0 && base.shield === 0);
        assert.ok(w("phoenix").rise && !base.rise); assert.equal(w("axe").crit, 25); assert.equal(w("mace").stunEvery, 4);
        assert.equal(w("moss").regen, 3); assert.equal(w("reaper").exec, 60);
        // and it shows: equipped beats bare, the same unit
        const bare = W.fight(cat, [{ k, s: 2, x: 3, y: 0 }], [{ k, s: 2, x: 3, y: 0, it: "blade" }], "eq");
        assert.equal(bare.winner, 1);
    });
    test("🎒 the eight new pieces do what they say, in a fight", () => {
        const k = keyOf(3, 4), one = (it, s = 2) => [{ k, s, x: 3, y: 0, ...(it ? { it } : {}) }];
        const ev = (it, seed = "n") => W.fight(cat, one(it), one(), seed, true);
        // 🪶 falls once (a ★1 against a ★2), gets up with 30% (a heal right after the blow)
        const ph = W.fight(cat, one("phoenix", 1), one(null, 2), "n", true), hp0 = ph.start[0].hp, up = ph.events.findIndex(e => e[1] === "heal" && e[2] === 0);
        assert.ok(up > 0 && ph.events[up - 1][1] === "hit" && ph.events[up - 1][3] === 0 && ph.events[up][4] === Math.round(hp0 * 0.3), "got back up with 30% HP");
        assert.equal(ph.events.filter(e => e[1] === "heal" && e[2] === 0).length, 1, "…once only");
        assert.ok(ph.events.some(e => e[1] === "hit" && e[3] === 0 && e[0] > ph.events[up][0]), "…and fights on after");
        // 🧱 shielded at the very start
        const bw = ev("bulwark");
        assert.deepEqual(bw.events.find(e => e[1] === "shield"), [0, "shield", 0, Math.round(bw.start[0].hp * 0.3)]);
        // 🌿 heals every second once hurt (3% each)
        const ms = ev("moss"), heals = ms.events.filter(e => e[1] === "heal" && e[2] === 0);
        assert.ok(heals.length >= 3 && heals.every(e => e[0] % 10 === 0 && e[3] <= Math.round(ms.start[0].hp * 0.03)), "+3% a second");
        // 🔨 every 4th attack stuns
        const mc = ev("mace"), atks = mc.events.filter(e => e[1] === "hit" && e[2] === 0 && e[6] === "a").length, stuns = mc.events.filter((e, i) => { if (e[1] !== "stun" || e[2] !== 1) return false; const h = mc.events.slice(0, i).reverse().find(x => x[1] === "hit" && x[2] === 0); return h && h[6] === "a" && h[0] === e[0]; }).length; // (the 🔨's: right after a plain attack — not its ability's)
        assert.ok(stuns >= 1 && stuns >= Math.floor(atks / 4) - 1 && stuns <= Math.floor(atks / 4), `stuns ${stuns} from ${atks} attacks (every 4th — no more)`);
        // 🪓 some attacks twice as hard: the biggest blow is about double the usual
        const ax = ev("axe"), blows = ax.events.filter(e => e[1] === "hit" && e[2] === 0 && e[6] === "a" && e[0] < W.MAX_TICKS).map(e => e[4]);
        assert.ok(Math.max(...blows) >= 1.8 * Math.min(...blows), "a crit: " + Math.min(...blows) + " → " + Math.max(...blows));
        // ☠️ harder once the foe is under 35%
        const rp = ev("reaper"), rb = rp.events.filter(e => e[1] === "hit" && e[2] === 0 && e[6] === "a" && e[0] < W.MAX_TICKS);
        const maxHp = rp.start[1].hp, lowHits = rb.filter((e, i) => (e[5] + e[4]) < maxHp * 0.35).map(e => e[4]), hiHits = rb.filter(e => (e[5] + e[4]) >= maxHp * 0.35).map(e => e[4]);
        assert.ok(lowHits.length && Math.min(...lowHits) > Math.max(...hiHits), "the low-HP blows are the big ones");
        // each beats the same unit bare, more often than not (300 fights of mixed boards — tools/scratch item-sim: 51–64% each)
        ["phoenix", "scope", "axe", "mace", "bulwark", "moss", "hourglass", "reaper"].forEach(it => assert.equal(W.fight(cat, one(it, 2), one(null, 2), "eq" + it).winner, 0, it + " wins the mirror match"));
    });
});

describe("🎯 challenges: each 👑 commander its own, 3 steps — every step, 1 of 3 rewards", () => {
    const fs = require("fs"), path = require("path");
    const pick3 = (tr, not) => units75().filter(u => W.chFits({ tr }, u) && !not.some(n => W.chFits({ tr: n }, u))).map(u => u.key).sort()[0];
    const withCmd = (seed, k) => { const st = match(seed, { cmd: { k, lv: 1 } }); const p = me(st); p.offer = null; p.later = []; return st; };
    const D = (kills, won, s) => ({ kills: kills || [], won: !!won, s: s || {} });
    test("every commander has its own, fixed: 🚩 a banner's units' kills (or its perk's), ⚔️ what its power does, 💰 📜 what it's about — 3 steps, each further", () => {
        assert.deepEqual(Object.keys(W.CMD_CH).sort(), W.CMD_KEYS.slice().sort(), "all 29");
        W.CMD_KEYS.forEach(k => {
            const c = W.chOf(k);
            assert.ok(c && c.icon && c.text && c.short, k);
            assert.equal(c.steps.length, 3, k);
            assert.ok(c.steps[0] >= 1 && c.steps[0] < c.steps[1] && c.steps[1] < c.steps[2], `${k}: ${c.steps}`);
            assert.ok(c.steps.every(Number.isInteger), k);
            assert.equal(c.short.length <= 18, true, `${k}: "${c.short}" fits the tile`);
            assert.deepEqual(W.chOf(k), c, "the same every time");
        });
        const kills = W.CMD_KEYS.filter(k => W.chOf(k).m === "kill");
        assert.deepEqual(kills, ["rowan", "elowen", "veyla", "brannoc", "abbess", "brakka", "nyx", "sefa"]);
        kills.forEach(k => assert.equal(W.chOf(k).tr, W.COMMANDERS[k].trait, "its own faction or class"));
        assert.equal(W.chText(W.chOf("rowan")), "🧑 Humans defeat enemy units");
        assert.equal(W.chText(W.chOf("elowen")), "🏹 Marksmen defeat enemy units");
        assert.equal(W.chText(W.chOf("abbess")), "💀 Undead defeat enemy units");
        assert.equal(W.chOf("rowan").short, "Human kills");
        assert.deepEqual(["pyra", "hild", "maelis", "morth", "orin", "zeph", "isra", "pell", "cass"].map(k => W.chOf(k).m), ["fire", "block", "heal", "raise", "wolfD", "storm", "frozeK", "pullK", "cryK"]);
        assert.deepEqual(["tobb", "wick", "oswin", "bess", "durra", "amsel", "twins", "gerrit", "vane", "kazrek", "ilun", "thessaly"].map(k => W.chOf(k).m), ["mg", "sd", "ig", "wins", "eq", "level", "m3", "all", "mark", "all", "stand", "mend"]);
        assert.ok(W.chOf("amsel").steps[2] <= W.MAX_LEVEL, "a level there is");
        assert.equal(W.chOf("nobody"), null); assert.equal(W.chOf("toString"), null); assert.equal(W.chOf(undefined), null);
        // a new match: on, nothing counted yet; and the rivals' commanders bring theirs
        const st = withCmd("chal", "rowan");
        assert.equal(st.ch, 1); assert.equal(W.forPlayer(st).ch, 1, "the page sees it");
        st.players.forEach(p => { assert.deepEqual([p.cq, p.cs, p.next, p.sd, p.m3], [0, 0, 0, 0, 0]); assert.ok(W.chOf(p.cmd.k), "everyone's commander has one"); });
        assert.equal(me(st).mg, 0); assert.equal(me(st).ig, 0);
    });
    test("⚔️ a fight says who took each enemy down: only units — never a 👑 power, a summon or poison", () => {
        const A = [keyOf(4, 0), keyOf(4, 1), keyOf(4, 2)].map((k, i) => ({ k, s: 3, x: 2 + i, y: 0 })), B = [keyOf(1, 0), keyOf(1, 1)].map((k, i) => ({ k, s: 1, x: 2 + i, y: 0 }));
        const res = W.fight(cat, A, B, "kills", true, [null, null], null);
        assert.equal(res.winner, 0);
        assert.equal(res.kills[0].length, B.length, "both of theirs, by yours");
        assert.ok(res.kills[0].every(k => A.some(u => u.k === k)));
        let fewer = 0;
        for (let i = 0; i < 120; i++) {
            const r = W.rng("kf" + i), board = (n) => Array.from({ length: n }, (_, j) => ({ k: units75()[Math.floor(r() * 75)].key, s: 1 + Math.floor(r() * 2), x: j, y: Math.floor(r() * 4) }));
            const a = board(3 + Math.floor(r() * 4)), b = board(3 + Math.floor(r() * 4));
            const cm = [{ k: W.CMD_KEYS[i % W.CMD_KEYS.length], lv: 10 }, { k: W.CMD_KEYS[(i * 7) % W.CMD_KEYS.length], lv: 10 }];
            const x = W.fight(cat, a, b, "kf" + i, true, cm, i % 3 ? null : "mist");
            const died = [0, 1].map(s => x.events.filter(e => e[1] === "die" && (x.start.find(f => f.id === e[2]) || { side: -9 }).side === s).length);
            [0, 1].forEach(s => {
                const own = s ? b : a;
                assert.ok(x.kills[s].every(k => own.some(u => u.k === k)), `only its own units: ${x.kills[s]}`);
                assert.ok(x.kills[s].length <= died[1 - s] + x.events.filter(e => e[1] === "die" && !x.start.find(f => f.id === e[2])).length, "never more than fell");
            });
            if (x.kills[0].length + x.kills[1].length < died[0] + died[1]) fewer++;
        }
        assert.ok(fewer > 0, "a 👑 power or ☠️ poison took some down — not counted");
    });
    test("⚔️ a fight counts what each side's commander and units did: 🔥 fireball hits, ⚡ lightning, 🛡️ blocked, 💖 healed, 💀 raised, 🐺 wolf damage, ❄️ 🧲 taken down after, 🎒 🤺 kills, 🌟 standing", () => {
        const got = {}, rb = (r, n) => Array.from({ length: n }, (_, j) => ({ k: units75()[Math.floor(r() * 75)].key, s: 1 + Math.floor(r() * 2), x: j, y: Math.floor(r() * 4), ...(r() < 0.4 ? { it: W.ITEM_KEYS[Math.floor(r() * W.ITEM_KEYS.length)] } : {}) }));
        for (let i = 0; i < 260; i++) {
            const r = W.rng("st" + i), a = rb(r, 3 + Math.floor(r() * 4)), b = rb(r, 3 + Math.floor(r() * 4));
            const ka = W.CMD_KEYS[i % W.CMD_KEYS.length], kb = W.CMD_KEYS[(i * 11 + 3) % W.CMD_KEYS.length], cm = [{ k: ka, lv: 1 + (i % 10) }, { k: kb, lv: 5 }];
            const x = W.fight(cat, a, b, "st" + i, true, cm, null), E = x.events, startOf = (id) => x.start.find(f => f.id === id);
            const F = W.fightStart(cat, a, b, cm);
            assert.equal(W.fight(cat, a, b, "st" + i, false, cm, null).stats[0].fire, x.stats[0].fire, "recorded or not, the same");
            [0, 1].forEach(side => {
                const S = x.stats[side], perk = W.COMMANDERS[cm[side].k].perk, cmdIds = (p) => E.filter(e => e[1] === "cmd" && e[2] === side && e[3] === p).flatMap(e => e[4]);
                const killedAfter = (ids) => E.filter((e, j) => e[1] === "die" && ids.includes(e[2]) && j && E[j - 1][1] === "hit").length;
                const killsBy = (ok) => E.filter((e, j) => e[1] === "die" && j && E[j - 1][1] === "hit" && E[j - 1][3] === e[2] && (() => { const f = startOf(E[j - 1][2]); return f && f.side === side && ok(f); })()).length;
                assert.equal(S.fire, perk === "fireball" ? cmdIds("fireball").length : 0);
                assert.equal(S.storm, perk === "storm" ? cmdIds("storm").length : 0);
                assert.equal(S.raise, perk === "raise" ? E.filter(e => e[1] === "cmd" && e[2] === side && e[3] === "raise").length : 0);
                assert.equal(S.heal, perk === "mercy" ? E.filter((e, j) => e[1] === "heal" && j && E[j - 1][1] === "cmd" && E[j - 1][3] === "mercy" && E[j - 1][2] === side).reduce((t, e) => t + e[3], 0) : 0);
                assert.equal(S.frozeK, perk === "frost" ? killedAfter(cmdIds("frost")) : 0);
                assert.equal(S.pullK, perk === "pull" ? killedAfter(cmdIds("pull")) : 0);
                assert.equal(S.stand, x.standing[side]);
                // 💚 every heal its units give (abilities and mending) — not 💖 Mercy's, not a 🪶 feather's getting up (its heal = all its HP)
                const sideOf = (id) => { const f = startOf(id); if (f) return f.side; const sm = E.find(e => e[1] === "summon" && e[2] === id); return sm ? sm[7] : -1; };
                assert.equal(S.mend, E.filter((e, j) => e[1] === "heal" && sideOf(e[2]) === side && e[3] !== e[4] && !(j && E[j - 1][1] === "cmd" && E[j - 1][3] === "mercy")).reduce((t, e) => t + e[3], 0), "💚 healed");
                assert.equal(S.eq, killsBy(f => !!f.it), "🎒 kills by units wearing something");
                assert.equal(S.mark, killsBy(f => F[f.id].mark), "🤺 kills by the marked one");
                const wolves = E.filter(e => e[1] === "summon" && e[3] === "wolf" && e[7] === side).map(e => e[2]);
                // 🐺 what their blows took off (a killing blow: only the HP that was left) — every unit's HP followed through the fight
                const hp = {}; x.start.forEach(f => { hp[f.id] = f.hp; });
                let wolfD = 0;
                E.forEach(e => {
                    if (e[1] === "summon") hp[e[2]] = e[6];
                    else if (e[1] === "hit") { if (wolves.includes(e[2]) && (x.start.find(f => f.id === e[3]) || { side: -1 }).side !== side) wolfD += Math.min(e[4], hp[e[3]]); hp[e[3]] = e[5]; }
                    else if (e[1] === "heal" || e[1] === "poison") hp[e[2]] = e[4];
                });
                assert.equal(S.wolfD, wolfD, "🐺 what the wolves' blows took off");
                assert.ok(perk === "wolves" || S.wolfD === 0);
                if (perk !== "aegis") assert.equal(S.block, 0);
                if (perk !== "warcry") assert.equal(S.cryK, 0);
                assert.ok(S.cryK <= x.kills[side].length + 20);
                ["fire", "storm", "raise", "heal", "frozeK", "pullK", "block", "wolfD", "cryK", "eq", "mark", "mend"].forEach(m => { if (S[m] > 0) got[m] = (got[m] || 0) + 1; });
            });
        }
        assert.deepEqual(Object.keys(got).sort(), ["block", "cryK", "eq", "fire", "frozeK", "heal", "mark", "mend", "pullK", "raise", "storm", "wolfD"], "each seen at work");
        // 🛡️ what Aegis's shields block: never more than they gave
        for (let i = 0; i < 40; i++) {
            const r = W.rng("ae" + i), a = rb(r, 4), b = rb(r, 5), x = W.fight(cat, a, b, "ae" + i, true, [{ k: "hild", lv: 10 }, null], null);
            const given = x.events.filter((e, j) => e[1] === "shield" && j && x.events[j - 1][1] === "cmd" && x.events[j - 1][3] === "aegis").reduce((t, e) => t + e[3], 0);
            assert.ok(x.stats[0].block <= given, `${x.stats[0].block} ≤ ${given}`);
        }
        // 🐺 a killing blow counts only the HP that was left (strong wolves against weak units: blows with damage to spare)
        const big = units75().filter(u => u.cost >= 4), small = units75().filter(u => u.cost === 1);
        let spare = 0;
        for (let i = 0; i < 40; i++) {
            const r = W.rng("wo" + i), a = [0, 1, 2, 3].map(j => ({ k: big[Math.floor(r() * big.length)].key, s: 3, x: j + 1, y: 0 })), b = [0, 1, 2, 3, 4].map(j => ({ k: small[Math.floor(r() * small.length)].key, s: 1, x: j + 1, y: 0 }));
            const x = W.fight(cat, a, b, "wo" + i, true, [{ k: "orin", lv: 10 }, null], null), E = x.events, wolves = E.filter(e => e[1] === "summon" && e[3] === "wolf").map(e => e[2]);
            const hp = {}; x.start.forEach(f => { hp[f.id] = f.hp; });
            let full = 0, took = 0;
            E.forEach(e => {
                if (e[1] === "summon") hp[e[2]] = e[6];
                else if (e[1] === "hit") { if (wolves.includes(e[2])) { full += e[4]; took += Math.min(e[4], hp[e[3]]); } hp[e[3]] = e[5]; }
                else if (e[1] === "heal" || e[1] === "poison") hp[e[2]] = e[4];
            });
            assert.equal(x.stats[0].wolfD, took);
            if (full > took) spare++;
        }
        assert.ok(spare > 0, "some blows had damage to spare — not counted");
    });
    test("counting: your commander's, after each round's fights — every step reached gives 1 of 3, waiting behind any other; to the 3rd and no further", () => {
        const st = withCmd("chal3", "rowan"), p = me(st), S = W.chOf("rowan").steps;
        const human = pick3("Human", []), other = units75().find(u => !W.chFits({ tr: "Human" }, u)).key;
        W.chAdvance(cat, st, p, D([other, other], true));
        assert.deepEqual([p.cq, p.cs, p.offer], [0, 0, null], "someone else's kills — and a win — nothing");
        W.chAdvance(cat, st, p, D(Array(S[1]).fill(human)));
        assert.deepEqual([p.cq, p.cs], [S[1], 2]);
        assert.deepEqual([p.offer.ch, p.offer.step, p.later.map(o => o.step)], [1, 1, [2]], "two steps: the first now, the next after it");
        const items = p.items.length; W.takeOffer(st, p, 0);
        assert.equal(p.items.length, items + 1);
        assert.deepEqual([p.offer.step, p.later.length], [2, 0]);
        W.planAction(cat, st, 0, { t: "pick", i: 2 });
        assert.equal(p.offer, null);
        W.chAdvance(cat, st, p, D(Array(S[2]).fill(human)));
        assert.deepEqual([p.cs, p.offer.step], [3, 3]);
        W.chAdvance(cat, st, p, D(Array(99).fill(human)));
        assert.equal(p.later.length, 0, "no fourth step");
        // a fight's stats: only your commander's own
        const py = withCmd("py", "pyra"), q = me(py);
        W.chAdvance(cat, py, q, D([human], true, { fire: 1, storm: 9, heal: 50 }));
        assert.equal(q.cq, 1);
        const il = withCmd("il", "ilun"); W.chAdvance(cat, il, me(il), D([], false, { stand: 3 })); W.chAdvance(cat, il, me(il), D([], true, { stand: 2 })); assert.equal(me(il).cq, 5);
        const be = withCmd("be", "bess"); W.chAdvance(cat, be, me(be), D([human], true)); W.chAdvance(cat, be, me(be), D([human], false)); assert.equal(me(be).cq, 1);
        const ge = withCmd("ge", "gerrit"); W.chAdvance(cat, ge, me(ge), D([human, other, other])); assert.equal(me(ge).cq, 3);
        // kept on you: ⭐ merges, ★3s, 💰 units sold, 🏦 interest, ⬆️ level — what you have, not added up
        [["tobb", "mg"], ["twins", "m3"], ["wick", "sd"], ["oswin", "ig"]].forEach(([k, f]) => { const s2 = withCmd("kp" + k, k), r = me(s2); r[f] = 2; W.chAdvance(cat, s2, r, D()); W.chAdvance(cat, s2, r, D()); assert.equal(r.cq, 2, k); });
        const am = withCmd("am", "amsel"), A = me(am); A.level = 6; W.chAdvance(cat, am, A, D()); assert.equal(A.cq, 6);
        assert.equal(A.cs, W.chOf("amsel").steps.filter(x => x <= 6).length);
        // no commander: nothing
        const none = match("none"); none.players[0].offer = null; W.chAdvance(cat, none, me(none), D([human, human], true)); assert.deepEqual([me(none).cq, me(none).offer], [0, null]);
        // the round that ends the match: nothing counted, no reward (there's no next round to pick it in)
        const end = withCmd("chEnd", "bess"); // (🏆 wins: the last round's would count)
        const big = units75().filter(u => u.cost >= 4).map(u => u.key).sort().slice(0, 5);
        me(end).board = big.map((k, i) => ({ k, s: 3, x: i, y: 0 })); me(end).level = 6;
        end.players.forEach(x => { if (x.id) { x.hp = 1; x.board = []; } });
        W.endRound(cat, end);
        assert.equal(end.over, true);
        assert.deepEqual([me(end).cq, me(end).cs, me(end).offer], [0, 0, null], "the last round's win: not counted");
        // a match from before challenges: none
        const old = match("old", { cmd: { k: "bess", lv: 1 } }); delete old.ch; old.players.forEach(x => { delete x.cq; delete x.cs; delete x.later; delete x.mg; delete x.next; });
        for (let i = 0; i < 2; i++) W.endRound(cat, old);
        assert.equal(old.round, 3); assert.equal(me(old).offer, null); assert.equal(me(old).cq, undefined);
        // a match from the three-challenge update (st.ch a list, chp/chs on each player): goes on with your commander's
        const mid = match("mid", { cmd: { k: "rowan", lv: 1 } }); mid.ch = [{ id: "kill", tr: "Human" }, { id: "kill", tr: "Guardian" }, { id: "wins" }];
        mid.players.forEach(x => { delete x.cq; delete x.cs; x.chp = [1, 0, 1]; x.chs = [1, 0, 1]; x.offer = null; x.later = []; });
        W.chAdvance(cat, mid, me(mid), D(Array(W.chOf("rowan").steps[0]).fill(human)));
        assert.deepEqual([me(mid).cq, me(mid).cs, me(mid).offer.step], [W.chOf("rowan").steps[0], 1, 1]);
        for (let i = 0; i < 2; i++) W.endRound(cat, mid);
        assert.equal(mid.round, 3);
    });
    test("🎁 a step's three: 🎒 equipment, a troop or hero (a banner's: of its faction or class — 💰1–2, then 3, then 4–5), and 💰 next round / ⬆️ XP / 👥 room", () => {
        const costs = { 1: [1, 2], 2: [3], 3: [4, 5] }, thirds = { 1: new Set(), 2: new Set(), 3: new Set() };
        ["veyla", "nyx", "pyra"].forEach(k => {
            const st = withCmd("chal4" + k, k), p = me(st), c = W.chOf(k);
            for (let n = 0; n < 40; n++) {
                st.rk = "rk" + n;
                [1, 2, 3].forEach(step => {
                    const o = W.chOffer(cat, st, p, step);
                    assert.deepEqual([o.ch, o.step, o.list.length], [1, step, 3]);
                    assert.ok(o.list[0].t === "item" && W.ITEMS[o.list[0].it]);
                    const u = cat[o.list[1].k];
                    assert.ok(o.list[1].t === "unit" && costs[step].includes(u.cost) && !u.dummy, JSON.stringify(o.list[1]));
                    if (c.m === "kill") assert.ok(W.chFits(c, u), `${u.key} is a ${c.tr}`);
                    const t = o.list[2]; thirds[step].add(t.t + (t.n || ""));
                    assert.deepEqual(W.chOffer(cat, st, p, step), o, "the same every time");
                });
            }
            p.extra = W.EXTRA_MAX;
            for (let n = 0; n < 30; n++) { st.rk = "x" + n; assert.equal(W.chOffer(cat, st, p, 3).list[2].t, "next", "👥 never past the most room"); }
        });
        assert.deepEqual([...thirds[1]], ["next4"]);
        assert.deepEqual([...thirds[2]].sort(), ["next7", "xp8"]);
        assert.deepEqual([...thirds[3]].sort(), ["next12", "slot"]);
    });
    test("💰 next round: paid as it starts, once; ⭐ merges and 🌟 ★3s counted as they're made (not a 🎯 dummy's); 💰 units sold (not a dummy); 🏦 interest as it's paid", () => {
        const a = match("nx"), b = match("nx");
        me(b).next = 5;
        W.endRound(cat, a); W.endRound(cat, b);
        assert.equal(me(b).gold - me(a).gold, 5);
        assert.equal(me(b).next, 0);
        const st = match("mg"), p = me(st), k = keyOf(1, 0);
        p.gold = 50; p.bench = p.bench.map(() => null); p.board = [];
        [0, 1, 2].forEach(i => { p.shop = [k, k, k]; W.planAction(cat, st, 0, { t: "buy", i }); }); // (the shop changes with every buy: set again)
        assert.deepEqual([p.mg, p.m3], [1, 0], "★2: one merge");
        p.bench[1] = { k, s: 2 }; p.bench[2] = { k, s: 2 }; W.mergeAll(p);
        assert.deepEqual([p.mg, p.m3], [2, 1], "★3: a merge and a ★3");
        const st2 = match("mg2"), q = me(st2), k2 = keyOf(1, 1);
        q.gold = 50; q.bench = q.bench.map((x, i) => ({ k: keyOf(2, i % 3), s: 1 })); q.bench[0] = { k: k2, s: 1 }; q.bench[1] = { k: k2, s: 1 };
        q.bench = q.bench.slice(0, W.benchSize(q.level)).concat(q.bench.slice(W.benchSize(q.level)).map(() => null));
        q.shop = [k2]; W.planAction(cat, st2, 0, { t: "buy", i: 0 });
        assert.equal(q.mg, 1);
        const dum = Object.values(cat).find(u => u.dummy).key;
        p.bench = p.bench.map(() => null); p.bench[0] = { k: dum, s: 1 }; p.bench[1] = { k: dum, s: 1 }; p.bench[2] = { k: dum, s: 1 };
        W.mergeAll(p);
        assert.deepEqual([p.mg, p.m3], [2, 1], "a dummy merge doesn't count");
        p.bench = p.bench.map(() => null); p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 1 }; p.bench[2] = { k: dum, s: 1 }; const sd = p.sd || 0;
        [0, 1, 2].forEach(i => W.planAction(cat, st, 0, { t: "sell", from: "bench", i }));
        assert.equal(p.sd - sd, 2, "2 units sold — the dummy doesn't count");
        const ig = match("ig", { cmd: { k: "oswin", lv: 1 } }), o = me(ig); o.gold = 23; const was = o.ig;
        W.endRound(cat, ig);
        assert.equal(o.ig - was, W.interestFor(23, o.cmd));
        assert.ok(o.ig >= 4);
    });
    test("a whole match: every player's commander's challenge counted every round (a copy of someone fights for nobody); 🤖 bots take every reward waiting", () => {
        for (let m = 0; m < 8; m++) {
            const k = ["rowan", "gerrit", "pyra", "hild", "isra", "bess", "durra", "maelis"][m];
            const st = match("whole" + m, { skill: 0.6, cmd: { k, lv: 3 } });
            st.players[0].bot = { skill: 0.6, style: "Human" }; W.botPlan(cat, st, 0); // (you play like a bot here)
            const want = st.players.map(() => 0);
            for (let g = 0; g < 40 && !st.over; g++) {
                const kept = st.players.map(p => ({ mg: p.mg, m3: p.m3, sd: p.sd, ig: p.ig, level: p.level })); // (as the fights end — before the next round's pay and the bots' planning)
                const res = W.endRound(cat, st);
                if (st.over) break;
                const did = st.players.map(() => ({ kills: [], won: false, s: {} }));
                const add = (pid, f, side) => { const d = did[pid]; d.kills.push(...f.kills[side]); d.won = f.winner === side; Object.keys(f.stats[side]).forEach(x => { d.s[x] = (d.s[x] || 0) + f.stats[side][x]; }); };
                res.results.forEach(x => {
                    const f = W.fight(cat, x.boards[0], x.boards[1], x.seed, false, x.cmds, st.mode);
                    add(x.a, f, 0);
                    if (!x.camp && !x.ghost) add(x.b, f, 1);
                });
                st.players.filter(p => p.alive).forEach(p => {
                    const c = W.chOf(p.cmd.k);
                    want[p.id] = W.CH_KEPT[c.m] ? kept[p.id][c.m] : want[p.id] + W.chGain(cat, c, did[p.id]);
                    assert.equal(p.cq, want[p.id], `round ${st.round - 1}, player ${p.id} (${p.cmd.k})`);
                    assert.equal(p.cs, c.steps.filter(x => x <= p.cq).length);
                });
                st.players.filter(p => p.alive && p.id).forEach(p => assert.ok(!p.offer && !p.later.length, "🤖 every reward taken"));
                W.botPlan(cat, st, 0);
            }
        }
    });
    test("📄 the page: 👑 🎲 🎯 in a panel at the bottom — your commander's challenge, a sheet with its steps and the rivals'; the step's reward sheet; ✕ red in the corner; 👑 anyone's commander; swipes on units scroll", () => {
        const html = fs.readFileSync(path.join(__dirname, "..", "warband.html"), "utf8");
        assert.match(html, /const PLAN_PARTS = \["top", "players", "vs", "board", "traits", "bench", "items", "info", "shop", "mbar"\]/, "the panel last: under ⚔️ Fight!");
        assert.match(html, /function mbarHtml\(\)[\s\S]*?data-do="mycmd" id="cmdChip"[\s\S]*?data-do="modeinfo" id="modeChip"[\s\S]*?data-do="chal" id="chal"/);
        assert.match(html, /const chOfP = \(p\) => \(match && match\.ch && p && p\.cmd \? W\.chOf\(p\.cmd\.k\) : null\);/);
        assert.match(html, /const acts = document\.querySelectorAll\("#app \.acts, #app \.mbar"\)/, "the board fits everything down to the panel");
        assert.match(html, /function chalSheet\(\)[\s\S]*?Your rivals' commanders bring their own/);
        assert.ok(Object.keys(W.CMD_CH).every(k => new RegExp(`\\b${W.chOf(k).m}: \\(`).test(html)), "every kind of challenge says how it's counted");
        assert.match(html, /if \(d === "chal"\) return chalSheet\(\);/);
        assert.match(html, /🎯 Step \$\{p\.offer\.step\} of 3 — pick 1 of 3/);
        assert.match(html, /if \(o\.t === "next"\) return \{[^\n]*gold next round/);
        assert.match(html, /<button class="nx" data-pl="\$\{P\.id\}" id="vsNext"/, "the next rival: tap for their commander");
        assert.doesNotMatch(html, /Their team's on top/, "no half-cut line under it");
        assert.match(html, /<div class="sheet-box"><button class="x-btn" data-do="close" id="sheetX"/);
        assert.match(html, /id="pageX"/); assert.match(html, /id="startX"/);
        assert.match(html, /\.x-btn \{[^}]*background: #e5394d/);
        assert.match(html, /\.u \{[^}]*touch-action: manipulation;/);
        assert.match(html, /#board \.u, #bench \.u \{ touch-action: none; \}/);
        assert.match(html, /\.cmd-model \.w3-canvas, \.cx-model \.w3-canvas \{ touch-action: pan-y; \}/);
        assert.match(html, /function playerSheet\(id\)[\s\S]*?cmdModelBox\(p\.cmd\.k\)[\s\S]*?id="plCh"[\s\S]*?if \(K\) cmdModelStart\(p\.cmd\.k\);/);
        assert.match(html, /const BUILD = 11;/);
        assert.equal(W.BUILD, 11);
        assert.ok(/⬆️ Level up/.test(html) && !/⬆️ XP<small>/.test(html), "⬆️ Level up (BUILD 10), not ⬆️ XP");
        assert.ok(!/data-do="reroll"|data-do="lock"|🔄 Refresh/.test(html), "no 🔄 Refresh or 🔒 lock button (BUILD 8)");
    });
});

describe("🔄 the season's troops (BUILD 11): only some in the game each month; each big faction's 6th 🔒 only from 🎯 challenges", () => {
    const BIG = ["Human", "Undead", "Mage"];
    const seasons = []; for (let y = 2026; y <= 2030; y++) for (let m = 1; m <= 12; m++) seasons.push(`${y}-${String(m).padStart(2, "0")}`);
    test("every season: 5 of each big faction in the shop and a 6th locked (3 💰 or more); every 😈 and 🌟; at least 2 of each cost 1–4 and 3 of each class — the same for everyone", () => {
        const seen = new Set();
        seasons.forEach(s => {
            const x = W.seasonPool(cat, s), lk = Object.values(x.locked);
            assert.deepEqual(Object.keys(x.locked).sort(), BIG.slice().sort(), s + ": a locked one for each big faction");
            BIG.forEach(F => {
                assert.equal(x.open.filter(k => cat[k].faction === F).length, W.SEASON_OPEN, `${s}: ${W.SEASON_OPEN} ${F} in the shop`);
                assert.equal(cat[x.locked[F]].faction, F); assert.ok(cat[x.locked[F]].cost >= 3, `${s}: ${F}'s locked one costs 3+`);
                assert.ok(x.open.some(k => cat[k].faction === F && cat[k].cost <= 2), `${s}: a cheap ${F} to start with`);
                assert.equal(W.TRAITS[F].steps[W.TRAITS[F].steps.length - 1], W.SEASON_OPEN + 1, "the 6th makes 6/6");
            });
            ["Demon", "Elevate"].forEach(F => assert.deepEqual(x.open.filter(k => cat[k].faction === F), units75().filter(u => u.faction === F).map(u => u.key).sort(), `${s}: every ${F}`));
            assert.equal(x.open.length, 21); assert.ok(lk.every(k => !x.open.includes(k)), "a locked one is never in the shop's list");
            [1, 2, 3, 4].forEach(c => assert.ok(x.open.filter(k => cat[k].cost === c).length >= W.SEASON_COST_MIN, `${s}: cost ${c}`));
            W.CLASS_KEYS.forEach(C => assert.ok(x.open.filter(k => cat[k].role === C).length >= W.SEASON_CLASS_MIN, `${s}: ${C}`));
            assert.deepEqual(W.seasonPool(W.catalog(loadUnits()), s), x, s + ": the same, worked out again");
            seen.add(x.open.join());
        });
        assert.ok(seen.size >= 55, `different every season (${seen.size} of ${seasons.length})`);
        const every = new Set(); seasons.forEach(s => { const x = W.seasonPool(cat, s); [...x.open, ...Object.values(x.locked)].forEach(k => every.add(k)); });
        assert.equal(every.size, units75().length, "every unit comes round in time");
    });
    test("a match keeps its season's: the rest are in no shop, camp or reward; a locked one isn't either — without a season (an old match, the tests): all of them", () => {
        const st = match("rot", { season: "2026-12", cmd: { k: "rowan", lv: 1 } }), x = W.seasonPool(cat, "2026-12");
        assert.deepEqual([st.season, st.open, st.locked], ["2026-12", x.open, x.locked]);
        units75().forEach(u => assert.equal(st.pool[u.key] > 0, x.open.includes(u.key), u.name));
        const shown = new Set();
        for (let i = 0; i < 400; i++) { st.players[0].level = 1 + (i % 9); W.rollShop(cat, st, i % 4, "r" + i).forEach(k => k && shown.add(k)); }
        for (let round = 3; round <= 27; round += 4) { st.round = round; W.makeCamp(cat, st).board.forEach(u => shown.add(u.k)); }
        for (let i = 0; i < 300; i++) { st.rk = "o" + i; st.round = 3 + 4 * (i % 7); W.makeOffer(cat, st, me(st), true).list.forEach(o => o.t === "unit" && shown.add(o.k)); }
        assert.ok([...shown].every(k => x.open.includes(k)), "only the season's open ones: " + [...shown].filter(k => !x.open.includes(k)).map(k => cat[k].name));
        assert.ok(shown.size >= 18, "and most of them come up: " + shown.size);
        const old = match("rot", { cmd: { k: "rowan", lv: 1 } });
        assert.ok(!old.open && !old.locked && units75().every(u => old.pool[u.key] > 0), "no season: every unit");
        assert.equal(W.lockOffer(cat, old, me(old), 1), null, "and nothing locked");
    });
    test("🔓 a challenge step's troop place is a random locked troop LOCK_PCT% of the time, each step on its own: any locked one (1 in 3 each), ★ by the step; taken, it's yours only", () => {
        const st = match("lk", { season: "2026-12", cmd: { k: "rowan", lv: 1 } }), p = me(st), locked = Object.values(st.locked);
        let lock = 0, n = 0;
        const seen = {}, byStep = { 1: 0, 2: 0, 3: 0 };
        for (let i = 0; i < 900; i++) {
            st.rk = "c" + i; const step = 1 + (i % 3), o = W.chOffer(cat, st, p, step); n++; const u = o.list[1];
            if (u.lock) { lock++; byStep[step]++; assert.ok(locked.includes(u.k), "one of the season's locked ones"); assert.equal(u.s, step, "★ = the step"); seen[u.k] = (seen[u.k] || 0) + 1; }
            else assert.ok(st.open.includes(u.k) || u.t !== "unit");
            assert.equal(o.list.length, 3, "still 3 to pick from: 🎒, the troop place, the third");
        }
        assert.ok(Math.abs(lock / n * 100 - W.LOCK_PCT) < 7, `about ${W.LOCK_PCT}% (${lock} of ${n})`);
        [1, 2, 3].forEach(s => assert.ok(Math.abs(byStep[s] / (n / 3) * 100 - W.LOCK_PCT) < 10, `at every step on its own: step ${s} ${byStep[s]}`));
        assert.deepEqual(Object.keys(seen).sort(), locked.slice().sort(), "every locked one comes");
        locked.forEach(k => assert.ok(Math.abs(seen[k] / lock - 1 / locked.length) < 0.08, `each as likely (1 in ${locked.length}): ${cat[k].name} ${seen[k]} of ${lock}`));
        // not your banner's faction's on purpose — 🧑 Rowan gets 💀 and 🧙 ones as often as 🧑
        assert.ok(seen[st.locked.Undead] > lock / 5 && seen[st.locked.Mage] > lock / 5);
        // all 3 steps of one match can offer it
        let all3 = false;
        for (let i = 0; i < 200 && !all3; i++) { st.rk = "a" + i; all3 = [1, 2, 3].every(s => W.lockOffer(cat, st, p, s)); }
        assert.ok(all3, "all 3 steps, sometimes");
        // ★ by the step: taken at step 2 → a ★2 on your bench; not from the pool; nobody else's shop has it; sold, it goes nowhere
        const und = st.open.filter(k => cat[k].faction === "Undead").slice(0, 2), mag = st.open.filter(k => cat[k].faction === "Mage")[0];
        p.board = [{ k: und[0], s: 1, x: 0, y: 0 }, { k: und[1], s: 1, x: 1, y: 0 }]; p.bench = [{ k: mag, s: 1 }, ...Array(W.BENCH - 1).fill(null)];
        let got = null;
        for (let i = 0; i < 200 && !got; i++) { st.rk = "p" + i; const o = W.lockOffer(cat, st, p, 2); if (o && o.k === st.locked.Undead) got = o; }
        assert.ok(got && got.s === 2, "a ★2 💀 came");
        p.offer = { ch: 1, step: 2, list: [{ t: "item", it: W.ITEM_KEYS[0] }, got, { t: "next", n: 7 }] };
        const before = JSON.stringify(st.pool);
        W.takeOffer(st, p, 1);
        assert.ok(p.bench.some(u => u && u.k === st.locked.Undead && u.s === 2), "a ★2 on your bench");
        assert.equal(JSON.stringify(st.pool), before, "the pool's the same");
        assert.equal(W.traitsOf([...und, mag, st.locked.Undead].map(k => cat[k])).Undead.n, 3, "it counts for 💀");
        for (let s = 1; s <= 3; s++) { const q = { ...p, bench: Array(W.BENCH).fill(null), board: [], offer: { ch: 1, step: s, list: [{ t: "unit", k: st.locked.Mage, s, lock: 1 }] } }; W.takeOffer(st, q, 0); assert.equal(q.bench[0].s, s, `step ${s}: ★${s}`); }
        for (let i = 0; i < 300; i++) { st.rk = "z" + i; assert.ok(!W.rollShop(cat, st, i % 4, "s" + i).includes(st.locked.Undead), "never in a shop"); }
        W.toPool(cat, st, { k: st.locked.Undead, s: 2 }); assert.equal(st.pool[st.locked.Undead], 0, "sold: it goes nowhere");
        // a forged one isn't taken
        p.offer = { ch: 1, step: 1, list: [{ t: "unit", k: st.open[0], lock: 1 }] };
        assert.throws(() => W.takeOffer(st, p, 0), /No such reward/);
    });
    test("🤖 the bots never take a locked one (a reward left: the first that can be had — 🎒 equipment)", () => {
        const st = match("bot", { season: "2027-03", cmd: { k: "rowan", lv: 1 } }), b = st.players[1];
        for (let i = 0; i < 60; i++) { st.rk = "b" + i; b.offer = W.chOffer(cat, st, b, 1); W.takeOffer(st, b, 0); }
        assert.ok(W.units(b).every(u => !W.isLocked(st, u.k)));
    });
});

describe("⚔️ the fight", () => {
    const strong = () => [{ k: keyOf(5, 0), s: 3, x: 3, y: 0 }, { k: keyOf(5, 1), s: 3, x: 2, y: 0 }];
    const weak = () => [{ k: keyOf(1, 0), s: 1, x: 3, y: 0 }];
    test("the same fight always ends the same way (and recording it changes nothing)", () => {
        const a = [{ k: keyOf(3, 0), s: 2, x: 3, y: 0 }, { k: keyOf(2, 4), s: 1, x: 1, y: 3 }], b = [{ k: keyOf(3, 5), s: 2, x: 4, y: 1 }, { k: keyOf(2, 7), s: 2, x: 0, y: 0 }];
        const r1 = W.fight(cat, a, b, "x"), r2 = W.fight(cat, a, b, "x"), r3 = W.fight(cat, a, b, "x", true);
        assert.deepEqual(r1, r2);
        assert.deepEqual([r3.winner, r3.ticks, r3.survivors], [r1.winner, r1.ticks, r1.survivors]);
        assert.ok(r3.events.length > 10 && r3.start.length === 4);
        assert.ok(r3.events.some(e => e[1] === "hit") && r3.events.some(e => e[1] === "die"));
    });
    test("much stronger wins, either side; nobody vs someone: someone wins", () => {
        assert.equal(W.fight(cat, strong(), weak(), "1").winner, 0);
        assert.equal(W.fight(cat, weak(), strong(), "1").winner, 1);
        assert.equal(W.fight(cat, [], weak(), "1").winner, 1);
        assert.equal(W.fight(cat, weak(), [], "1").winner, 0);
        const r = W.fight(cat, strong(), weak(), "1");
        assert.deepEqual(r.survivors, [6, 0], "★3 + ★3 left standing");
    });
    test("units walk to each other and fight; skills go off", () => {
        const r = W.fight(cat, [{ k: keyOf(4, 0), s: 2, x: 0, y: 3 }], [{ k: keyOf(4, 1), s: 2, x: 0, y: 3 }], "w", true);
        assert.ok(r.events.some(e => e[1] === "move"));
        assert.ok(r.events.some(e => e[1] === "skill"));
        assert.ok(r.winner === 0 || r.winner === 1);
    });
    test("⏩ no time limit: a fight still going at 40 s goes into overtime — every blow harder — until one side wins", () => {
        // two ★3 Baron Benuas, shields up again and again: past 40 s
        const k = keyOf(2, 1), one = () => [{ k, s: 3, x: 3, y: 0 }];
        const f = W.fight(cat, one(), one(), "ot", true);
        assert.ok(f.ticks > W.MAX_TICKS && f.overtime, `it went on past ${W.MAX_TICKS} ticks (${f.ticks})`);
        assert.ok(f.winner === 0 || f.winner === 1, "…and someone won — no \"time's up\"");
        assert.deepEqual(f.events.filter(e => e[1] === "overtime"), [[W.MAX_TICKS, "overtime"]], "⏩ marked where it starts (the page speeds up there)");
        const hits = f.events.filter(e => e[1] === "hit" && e[6] === "a" && e[2] === 0);
        const early = hits.filter(e => e[0] < W.MAX_TICKS).map(e => e[4]), late = hits.filter(e => e[0] > W.MAX_TICKS + 50).map(e => e[4]);
        assert.ok(late.length && Math.max(...late) > 1.5 * Math.max(...early), `blows harder in overtime (the biggest: ${Math.max(...early)} → ${Math.max(...late)})`);
        assert.ok(!W.fight(cat, weak(), strong(), "1").overtime, "(a quick one: no overtime)");
        // all-bot matches: every fight ends with a winner
        for (let m = 0; m < 6; m++) {
            const st = match("otm" + m, { skill: m / 5 });
            for (let g = 0; g < 30 && !st.over; g++) { const r = W.endRound(cat, st); r.results.forEach(x => assert.notEqual(x.winner, null, "a winner, every fight")); }
        }
    });
    test("team bonuses work in a fight: Humans' defense makes them last longer", () => {
        const humans = Object.values(cat).filter(u => u.faction === "Human" && u.cost === 2).slice(0, 6).map((u, i) => ({ k: u.key, s: 1, x: i, y: 0 }));
        const t = W.traitsOf(humans.map(u => cat[u.k]));
        assert.equal(t.Human.tier, 3);
        const f = W.fightStart(cat, humans, []);
        assert.ok(f.every(x => x.def === cat[x.k].def + 80));
    });
    // (2026-12-19) each unit's second role: its class
    test("🛡️🗡️🥷🏹✨💚 every unit has one of 6 classes, from what it is — each class has 8 or more", () => {
        const all = units75(), by = {};
        all.forEach(u => { (by[u.role] = by[u.role] || []).push(u.key); assert.equal(u.role, W.classOf(u), u.key); });
        assert.deepEqual(Object.keys(by).sort(), W.CLASS_KEYS.slice().sort());
        W.CLASS_KEYS.forEach(k => assert.ok(by[k].length >= 8, k + ": " + by[k].length));
        assert.deepEqual(W.CLASS_KEYS, ["Guardian", "Brawler", "Assassin", "Marksman", "Caster", "Support"]);
        assert.equal(cat.assasin.role, "Assassin"); assert.equal(cat.paladin.role, "Support"); assert.equal(cat.elevateSupport.role, "Support");
        assert.equal(cat.archer.role, "Marksman"); assert.equal(cat.dragonRider.role, "Caster"); assert.equal(cat.iceMage.role, "Caster");
        assert.equal(cat.baronBenua.role, "Guardian"); assert.equal(cat.stoneGolem.role, "Guardian");
        all.forEach(u => { if (u.role === "Guardian" || u.role === "Brawler") assert.equal(u.attack, "Melee", u.key); if (u.role === "Marksman" || u.role === "Caster") assert.equal(u.attack, "Ranged", u.key); });
        all.filter(u => u.role === "Guardian").forEach(u => assert.ok(u.def >= 30 || u.ability.kind === "guard", u.key + " is tough"));
        W.CLASS_KEYS.forEach(k => assert.ok(W.CLASS_HOW[k], k));
        // and two of a class on the board is its bonus; a unit counts once
        const two = by.Brawler.slice(0, 2).map(k => cat[k]);
        assert.equal(W.traitsOf(two).Brawler.tier, 1); assert.equal(W.traitsOf([two[0], two[0]]).Brawler.tier, 0);
    });
    test("each class bonus in a fight: Guardian shield, Brawler HP, Assassin attack, Marksman speed, Caster sooner, Support healing", () => {
        const of = (role, n) => Object.values(cat).filter(u => u.role === role).map(u => u.key).sort().slice(0, n);
        const board = (keys) => keys.map((k, i) => ({ k, s: 1, x: i, y: 0 }));
        const one = (role) => W.fightStart(cat, board(of(role, 1)), [])[0], with2 = (role) => W.fightStart(cat, board(of(role, 2)), [])[0], with4 = (role) => W.fightStart(cat, board(of(role, 4)), [])[0];
        const g1 = one("Guardian"), g2 = with2("Guardian"), g4 = with4("Guardian");
        const V = (k) => W.TRAITS[k].vals;
        assert.deepEqual([V("Guardian"), V("Brawler"), V("Assassin"), V("Marksman"), V("Caster"), V("Support")], [[20, 50], [40, 70], [30, 45], [35, 65], [25, 30], [2.5, 6]], "(tuned with scratchpad cls-sim.js)");
        assert.equal(g1.shield, 0); assert.equal(g2.shield, Math.round(g2.max * 0.2)); assert.equal(g4.shield, Math.round(g4.max * 0.5));
        assert.equal(with2("Brawler").max, Math.round(one("Brawler").max * 1.4)); assert.equal(with4("Brawler").max, Math.round(one("Brawler").max * 1.7));
        assert.equal(with2("Assassin").atk, Math.round(one("Assassin").atk * 1.3)); assert.equal(with4("Assassin").atk, Math.round(one("Assassin").atk * 1.45));
        assert.equal(with2("Marksman").cd, Math.max(3, Math.round(10 / (cat[of("Marksman", 1)[0]].aspd * 1.35)))); assert.ok(with4("Marksman").cd < with2("Marksman").cd);
        assert.equal(with2("Caster").cdMax, Math.round(one("Caster").cdMax * 0.75)); assert.equal(with4("Caster").cdMax, Math.round(one("Caster").cdMax * 0.7));
        // 💚 Support: the WHOLE team heals each second (not only the Supports)
        const sup = W.fightStart(cat, board([...of("Support", 2), of("Brawler", 1)[0]]), []);
        assert.ok(sup.every(f => f.regen === 2.5), JSON.stringify(sup.map(f => f.regen)));
        assert.ok(W.fightStart(cat, board([...of("Support", 4)]), []).every(f => f.regen === 6));
        assert.ok(W.fightStart(cat, board(of("Support", 1)), []).every(f => f.regen === 0));
        // 🛡️ the shield's there from the first tick (recorded), and it soaks blows
        const r = W.fight(cat, board(of("Guardian", 2)), board(of("Brawler", 2)), "g", true);
        assert.equal(r.events.filter(e => e[0] === 0 && e[1] === "shield").length, 2);
    });
    test("🥷 Assassins leap onto the enemy's back row as the fight starts (beside the one farthest from them)", () => {
        const a = Object.values(cat).filter(u => u.role === "Assassin").map(u => u.key).sort()[0];
        const foes = [{ k: "stoneGolem", s: 1, x: 3, y: 0 }, { k: "archer", s: 1, x: 3, y: 3 }];
        const r = W.fight(cat, [{ k: a, s: 1, x: 0, y: 0 }], foes, "as", true);
        const mv = r.events.find(e => e[1] === "move" && e[2] === 0);
        assert.ok(mv && mv[0] === 0 && mv[5] === 1, "a leap at the very start: " + JSON.stringify(mv));
        const archer = r.start.find(s => s.k === "archer");
        assert.ok(Math.max(Math.abs(mv[3] - archer.x), Math.abs(mv[4] - archer.y)) === 1, "next to the archer at the back → " + JSON.stringify([mv, archer.x, archer.y]));
        // a Brawler doesn't
        const b = Object.values(cat).filter(u => u.role === "Brawler").map(u => u.key).sort()[0];
        const r2 = W.fight(cat, [{ k: b, s: 1, x: 0, y: 0 }], foes, "as", true);
        assert.ok(!r2.events.some(e => e[1] === "move" && e[5] === 1), "no leap");
    });
    test("losing costs ❤️: 1 for every enemy unit still standing (a summon too) — at least 1", () => {
        assert.deepEqual([0, 1, 3, 7, -2, "x"].map(W.lossDamage), [1, 1, 3, 7, 1, 1]);
        const r = W.fight(cat, [{ k: keyOf(5, 0), s: 3, x: 3, y: 0 }, { k: keyOf(5, 1), s: 3, x: 2, y: 0 }, { k: keyOf(1, 0), s: 1, x: 0, y: 3 }], [{ k: keyOf(1, 1), s: 1, x: 3, y: 0 }], "lose");
        assert.deepEqual([r.winner, r.standing[1], r.standing[0]], [0, 0, 3], "how many are up on each side");
        // 👻 a summon still up counts as one
        const sm = W.fight(cat, [{ k: "undeadWarrior", s: 3, x: 3, y: 0 }], [{ k: keyOf(1, 0), s: 1, x: 3, y: 0 }], "sum", true);
        const summons = sm.events.filter(e => e[1] === "summon").map(e => e[2]), dead = new Set(sm.events.filter(e => e[1] === "die").map(e => e[2]));
        assert.equal(sm.standing[0], 1 + summons.filter(id => !dead.has(id)).length, "the summoner and its helpers still up");
    });
    test("a round's ❤️ loss is the fight's: lossFor(the winner's units still standing) for whoever lost", () => {
        let checked = 0, big = 0;
        for (let i = 0; i < 6; i++) {
            const st = match("loss" + i);
            for (let r = 0; r < 8 && !st.over; r++) {
                const out = W.endRound(cat, st);
                out.results.filter(x => !x.camp).forEach(x => {
                    const res = W.fight(cat, x.boards[0], x.boards[1], x.seed, false, x.cmds, st.mode);
                    assert.equal(x.winner, res.winner, "the same fight");
                    assert.equal(x.dmg[0], res.winner !== 0 ? W.lossFor(res.standing[1], x.cmds[0]) : 0, "A's loss " + x.seed);
                    if (!x.ghost) assert.equal(x.dmg[1], res.winner !== 1 ? W.lossFor(res.standing[0], x.cmds[1]) : 0, "B's loss " + x.seed);
                    checked++; if (x.dmg[0] > 1 || x.dmg[1] > 1) big++;
                });
            }
        }
        assert.ok(checked > 20 && big > 5, `${checked} fights, ${big} lost more than 1 ❤️`);
    });
});

describe("👑 commanders, 🛣️ the Glory Road, 📦 chests, 🎖️ medals (the rules)", () => {
    const humanKeys = Object.values(cat).filter(u => u.faction === "Human").map(u => u.key).sort();
    const pair = () => [{ k: keyOf(3, 0), s: 2, x: 3, y: 0 }, { k: keyOf(2, 3), s: 1, x: 2, y: 3 }];
    test("⬆️ every commander level-up gives something (BUILD 10): its power grows — or ❤️ +1 where it stays; a match's ❤️ is its level's", () => {
        W.CMD_KEYS.forEach(k => {
            const C = W.COMMANDERS[k];
            for (let lv = 1; lv < W.CMD_MAX; lv++) {
                const g = W.cmdGain(k, lv), grows = C.vals[lv] !== C.vals[lv - 1];
                assert.deepEqual(g, grows ? { v: [C.vals[lv - 1], C.vals[lv]] } : { hp: 1 }, `${k} ${lv} → ${lv + 1}`);
                assert.equal(W.cmdHp(k, lv + 1) - W.cmdHp(k, lv), grows ? 0 : 1, `${k}: ❤️ at ${lv + 1}`);
            }
            assert.equal(W.cmdGain(k, W.CMD_MAX), null, "the top level: nothing more");
            assert.equal(W.cmdHp(k, 1), C.hp, "level 1: its own ❤️");
        });
        assert.deepEqual(["sefa", "elowen", "abbess", "gerrit"].map(k => W.cmdHp(k, 10)), [18 + 8, 18, 17 + 8, 10 + 4]);
        assert.deepEqual([W.hpOf({ k: "sefa", lv: 5 }), W.hpOf({ k: "sefa", lv: 99 }), W.hpOf(null)], [18 + 4, 26, W.START_HP]);
        const st = match("lvhp", { cmd: { k: "bess", lv: 7 } });
        assert.deepEqual([me(st).hp, me(st).maxHp], [W.cmdHp("bess", 7), W.cmdHp("bess", 7)]);
        assert.ok(me(st).hp > W.COMMANDERS.bess.hp);
        st.players.slice(1).forEach(p => assert.equal(p.hp, W.cmdHp(p.cmd.k, p.cmd.lv), "a bot: its commander's ❤️ at its level"));
    });
    test("29 commanders — 11 🚩 banners (one for each faction and class), 9 ⚔️ fight powers, 6 💰 shop-and-gold, 3 📜 rule-benders — each over 10 levels that never get weaker; you start with two", () => {
        assert.equal(W.CMD_KEYS.length, 29);
        const banners = W.CMD_KEYS.filter(k => W.cmdType(k) === "banner");
        assert.deepEqual(banners.map(k => W.COMMANDERS[k].trait).sort(), Object.keys(W.TRAITS).sort(), "a banner for each faction and class");
        assert.deepEqual(["fight", "shop", "rule"].map(t => W.CMD_KEYS.filter(k => W.cmdType(k) === t).length), [9, 6, 3]);
        W.CMD_KEYS.filter(k => W.cmdType(k) !== "banner").forEach(k => assert.equal(W.COMMANDERS[k].trait, null, k + ": no +1 — its power's the thing"));
        assert.equal(new Set(W.CMD_KEYS.map(k => W.COMMANDERS[k].perk)).size, 29, "every one its own");
        W.CMD_KEYS.forEach(k => assert.ok(W.COMMANDERS[k].hp >= 10 && W.COMMANDERS[k].hp <= 23 && W.CMD_TYPES[W.cmdType(k)], k));
        W.CMD_KEYS.forEach(k => {
            const C = W.COMMANDERS[k];
            assert.equal(C.vals.length, W.CMD_MAX, k);
            for (let i = 1; i < C.vals.length; i++) assert.ok(C.vals[i] >= C.vals[i - 1], `${k}: level ${i + 1} never weaker`);
            assert.ok(C.vals[W.CMD_MAX - 1] > C.vals[0], `${k}: level 10 stronger than 1`);
            assert.ok(W.cmdText(k, 1).length > 10 && W.cmdText(k, 99) === W.cmdText(k, 10) && W.cmdText(k, -4) === W.cmdText(k, 1), k);
        });
        assert.deepEqual(W.CMD_START, ["rowan", "elowen"]);
        assert.equal(W.CMD_COST.length, W.CMD_MAX - 1);
        for (let i = 1; i < W.CMD_COST.length; i++) assert.ok(W.CMD_COST[i].sh > W.CMD_COST[i - 1].sh && W.CMD_COST[i].md > W.CMD_COST[i - 1].md, "each level dearer");
        assert.deepEqual([W.cmdOf({ k: "rowan", lv: 99 }), W.cmdOf({ k: "nope", lv: 1 }), W.cmdOf(null), W.cmdOf({ k: "toString" })], [{ k: "rowan", lv: 10 }, null, null, null]);
    });
    test("+1 to its faction or class for your team bonuses — once you have one of it on the board (and marked 👑)", () => {
        const one = [cat[humanKeys[0]]];
        assert.deepEqual([W.traitsOf(one).Human.n, W.traitsOf(one).Human.tier], [1, 0]);
        const t = W.traitsOf(one, "Human").Human;
        assert.deepEqual([t.n, t.tier, t.val, t.cmd], [2, 1, 20, true], "1 Human + 👑 = 2: the bonus");
        assert.equal(W.traitsOf([cat[keyOf(1, 0)]].filter(c => c.faction !== "Human"), "Human").Human, undefined, "no Humans on the board: nothing to add to");
        const f = W.fightStart(cat, [{ k: humanKeys[0], s: 1, x: 3, y: 0 }], [], [{ k: "rowan", lv: 1 }, null]);
        assert.equal(f[0].def, cat[humanKeys[0]].def + W.TRAITS.Human.vals[0], "in a fight too");
    });
    test("in a fight: 😈 attack, 🌟 HP, 🏹 speed, 🛡️ a shield, 💚 healing, 🥷 harder in the first 3 s — at the commander's level", () => {
        const base = W.fightStart(cat, pair(), [])[0], v = (k, lv) => W.COMMANDERS[k].vals[lv - 1];
        const at = (k, lv) => W.fightStart(cat, pair(), [], [{ k, lv }, null])[0];
        const near = (a, b, m) => assert.ok(Math.abs(a - b) <= 1, `${m}: ${a} ≈ ${b}`); // (worked out before rounding)
        near(at("kazrek", 1).atk, base.atk * (1 + v("kazrek", 1) / 100), "😈 level 1");
        near(at("kazrek", 10).atk, base.atk * (1 + v("kazrek", 10) / 100), "😈 level 10");
        near(at("ilun", 4).max, base.max * (1 + v("ilun", 4) / 100), "🌟 level 4");
        assert.ok(at("kazrek", 10).atk > at("kazrek", 1).atk, "stronger at level 10");
        assert.ok(at("elowen", 10).cd < base.cd || at("elowen", 10).next < base.next, "🏹 attacks sooner");
        assert.equal(at("brannoc", 1).shield, Math.round(base.max * v("brannoc", 1) / 100));
        assert.equal(at("thessaly", 10).regen, v("thessaly", 10));
        assert.equal(at("nyx", 3).ambush, v("nyx", 3));
        assert.equal(W.fightStart(cat, pair(), [], [null, { k: "kazrek", lv: 10 }])[0].atk, base.atk, "theirs helps them, not you");
        // 🥷: the first blow, harder; the same fight later on, not
        const A = [{ k: keyOf(3, 0), s: 1, x: 3, y: 0 }], B = [{ k: keyOf(3, 1), s: 3, x: 3, y: 0 }];
        const hits = (cmds) => W.fight(cat, A, B, "amb", true, cmds).events.filter(e => e[1] === "hit" && e[2] === 0 && e[6] === "a");
        const plain = hits(null), amb = hits([{ k: "nyx", lv: 10 }, null]);
        assert.ok(plain[0][0] < 30 && amb[0][4] === Math.max(1, Math.round(plain[0][4] * 1.2)) || Math.abs(amb[0][4] - plain[0][4] * 1.2) <= 1, `first blow ${plain[0][4]} → ${amb[0][4]}`);
        const lateP = plain.find(e => e[0] >= 30), lateA = amb.find(e => e[0] >= 30);
        if (lateP && lateA) assert.ok(lateA[4] <= lateP[4] + 1, "after 3 s: no more");
    });
    test("the match's money: 🧑 💰 at the start, 🧙 XP every 3rd round, ✨ a sale at the full price every round, 🗡️ on a win streak, 💀 less ❤️ lost", () => {
        const plain = match("eco"), rowan = match("eco", { cmd: { k: "rowan", lv: 5 } });
        assert.equal(me(rowan).gold, me(plain).gold + W.COMMANDERS.rowan.vals[4]);
        assert.deepEqual(me(rowan).cmd, { k: "rowan", lv: 5 });
        const next = (opts, set) => { const st = match("eco2", opts); st.round = 2; Object.assign(me(st), { level: 8, xp: 0, gold: 0, streak: 0 }, set || {}); W.startRound(cat, st); return me(st); };
        assert.deepEqual([next().xp, next({ cmd: { k: "veyla", lv: 1 } }).xp, next({ cmd: { k: "veyla", lv: 10 } }).xp], [4, 5, 7], "round 3: +1 (level 1), +3 (level 10)");
        const r4 = (() => { const st = match("eco2", { cmd: { k: "veyla", lv: 10 } }); st.round = 3; Object.assign(me(st), { level: 8, xp: 0 }); W.startRound(cat, st); return me(st).xp; })();
        assert.equal(r4, 4, "round 4: nothing extra");
        const sefaAt = (lv, round) => { const s2 = match("eco3", { cmd: { k: "sefa", lv } }); s2.round = round; W.startRound(cat, s2); return me(s2).free; };
        assert.deepEqual([sefaAt(1, 1), sefaAt(1, 2), sefaAt(1, 3), sefaAt(10, 4), sefaAt(10, 5)], [1, 1, 1, 2, 2], "✨ every round the same: 1 (2 at level 9+)");
        const st = match("eco3", { cmd: { k: "sefa", lv: 10 } }), sp = me(st), k3 = keyOf(3, 0);
        sp.bench = Array(W.BENCH).fill(null); [0, 1, 2].forEach(i => { sp.bench[i] = { k: k3, s: 1 }; }); sp.gold = 0;
        [0, 1, 2].forEach(i => W.planAction(cat, st, 0, { t: "sell", from: "bench", i }));
        assert.deepEqual([sp.gold, sp.free], [3 + 3 + 2, 0], "2 sales at the full price (3 💰 each), then 1 less");
        const pay = (opts, streak) => next(opts, { streak }).gold;
        assert.equal(pay({ cmd: { k: "brakka", lv: 1 } }, 2) - pay(null, 2), 1, "🗡️ +1 on a win streak");
        assert.equal(pay({ cmd: { k: "brakka", lv: 10 } }, 2) - pay(null, 2), 2);
        assert.equal(pay({ cmd: { k: "brakka", lv: 10 } }, -3) - pay(null, -3), 0, "…not on a losing one");
        assert.deepEqual([W.lossFor(5, null), W.lossFor(5, { k: "abbess", lv: 1 }), W.lossFor(5, { k: "abbess", lv: 10 }), W.lossFor(5, { k: "rowan", lv: 10 })], [5, 4, 3, 5]);
        assert.deepEqual([W.lossFor(1, { k: "abbess", lv: 10 }), W.lossFor(0, { k: "abbess", lv: 10 })], [1, 1], "never under 1");
    });
    test("💀 in a match: a lost fight costs the Abbess's side less ❤️ (2 less at level 10); the round's results carry both commanders (the page replays them)", () => {
        const st = match("ward", { cmd: { k: "abbess", lv: 10 }, botLv: 3 });
        assert.deepEqual([me(st).hp, me(st).maxHp], [25, 25], "💀 her ❤️ at level 10: 17, and +1 for each of the 8 levels her power stays the same");
        st.players.forEach(p => { p.board = []; });
        const foe = W.opponentOf(st, 0).vs;
        st.players[foe].board = [0, 1, 2].map(x => ({ k: keyOf(1, x), s: 1, x: x + 2, y: 0 }));
        st.players.forEach(p => { if (p.bot) p.bot.skill = 0; });
        const before = me(st).hp, res = W.endRound(cat, st).results.find(x => x.a === 0 || x.b === 0);
        const mine = res.a === 0 ? 0 : 1;
        assert.deepEqual(res.cmds[mine], { k: "abbess", lv: 10 });
        assert.deepEqual(res.cmds[1 - mine], st.players[foe].cmd);
        assert.equal(before - me(st).hp, W.lossFor(3, { k: "abbess", lv: 10 }), "3 of theirs up: 3 − 2");
        assert.deepEqual([before - me(st).hp, W.lossDamage(3)], [1, 3]);
        const again = W.fight(cat, res.boards[0], res.boards[1], res.seed, false, res.cmds);
        assert.equal(again.winner, res.winner, "replayed with its commanders: the same fight");
    });
    test("🤖 the bots lead with the commander of their style or one with a power (about half and half), at the level asked (1 + one for every 150 trophies, up to 10)", () => {
        const st = match("bots", { botLv: 4 });
        st.players.slice(1).forEach(p => { assert.ok(W.COMMANDERS[p.cmd.k].trait === p.bot.style || W.BOT_POWERS.includes(p.cmd.k)); assert.equal(p.cmd.lv, 4); });
        let banner = 0, power = 0; const seen = new Set();
        for (let i = 0; i < 100; i++) match("bots" + i).players.slice(1).forEach(p => { if (W.COMMANDERS[p.cmd.k].trait) { assert.equal(W.COMMANDERS[p.cmd.k].trait, p.bot.style); banner++; } else { power++; seen.add(p.cmd.k); } });
        assert.ok(banner > 110 && power > 110, `${banner} banners, ${power} powers`);
        assert.equal(seen.size, W.BOT_POWERS.length, "every power commander turns up");
        assert.deepEqual(match("same").players.map(p => p.cmd), match("same").players.map(p => p.cmd), "the same match, the same commanders");
        assert.equal(me(st).cmd, null, "no commander asked for: none");
        assert.deepEqual([0, 149, 150, 600, 1349, 1350, 99999, -5, "x"].map(W.botCmdLevel), [1, 1, 2, 5, 9, 10, 10, 1, 1]);
    });
    test("your collection (metaOf): the two you start with; anything that makes no sense, cleaned", () => {
        assert.deepEqual(W.metaOf(null), { medals: 0, cmds: { rowan: { lv: 1, sh: 0 }, elowen: { lv: 1, sh: 0 } }, pick: "rowan", road: { season: "", got: [] } });
        const m = W.metaOf({ medals: -5, cmds: { rowan: { lv: 99, sh: -3 }, nope: { lv: 2 }, veyla: { lv: "3", sh: 7.9 } }, pick: "kazrek", road: { season: "2026-12", got: [25, 26, 200] } });
        assert.deepEqual(m, { medals: 0, cmds: { rowan: { lv: 10, sh: 0 }, elowen: { lv: 1, sh: 0 }, veyla: { lv: 3, sh: 7 } }, pick: "rowan", road: { season: "2026-12", got: [25, 200] } }, "a pick you don't have: the first you do");
        assert.equal(W.metaOf({ pick: "elowen" }).pick, "elowen");
    });
    test("🛣️ the road: rising trophy counts, 🪙 6 a season at most, ten commanders (not the two you start with); reached by your best this season", () => {
        for (let i = 1; i < W.ROAD.length; i++) assert.ok(W.ROAD[i].at > W.ROAD[i - 1].at);
        assert.equal(W.ROAD.reduce((t, x) => t + (x.r.tokens || 0), 0), 6);
        const cmds = W.ROAD.filter(x => x.r.cmd).map(x => x.r.cmd);
        assert.deepEqual(cmds, ["tobb", "veyla", "brannoc", "hild", "kazrek", "pyra", "abbess", "orin", "ilun", "twins"]);
        W.ROAD.forEach(x => assert.ok(W.roadText(x.r).length > 2, x.at));
        const meta = W.metaOf(null), rank = { season: "2026-12", rp: 90, top: 260 };
        assert.deepEqual(W.roadReady(meta, rank), [25, 50, 100, 125, 150, 200, 250], "your best (260), not where you are now (90)");
        const got = W.claimRoad(meta, rank, [200, 250, 300], W.rng("c"));
        assert.deepEqual([got.cmds, got.chests, meta.road], [["veyla"], ["crate"], { season: "2026-12", got: [200, 250] }], "🏆 300: not reached");
        assert.deepEqual(W.claimRoad(meta, rank, [200], W.rng("c")).cmds, [], "claimed already: nothing");
        assert.deepEqual(W.roadReady(meta, { season: "2027-01", rp: 30, top: 30 }), [25], "a new season: the road's back");
        const m2 = W.metaOf({ cmds: { veyla: { lv: 10, sh: 0 } } }), g2 = W.grant(m2, { cmd: "veyla" }, W.rng("d"));
        assert.deepEqual([g2.cmds, g2.medals, m2.medals], [[], W.CMD_DUPE * W.SHARD_MEDALS, W.CMD_DUPE * W.SHARD_MEDALS], "yours already, at the top level: its shards as 🎖️");
        const m3 = W.metaOf(null), g3 = W.grant(m3, { cmd: "rowan" }, W.rng("d"));
        assert.deepEqual([g3.shards, m3.cmds.rowan.sh], [{ rowan: W.CMD_DUPE }, W.CMD_DUPE], "yours already: its shards");
    });
    test("📦 a chest: 🎖️ in its range, its shards split between your commanders, sometimes a new one — and the same secret, the same chest", () => {
        for (let i = 0; i < 300; i++) {
            const kind = ["crate", "war", "royal"][i % 3], C = W.CHESTS[kind], meta = W.metaOf({ cmds: { rowan: { lv: 2, sh: 0 }, elowen: { lv: 1, sh: 0 }, veyla: { lv: 4, sh: 0 } } });
            const got = W.newGot(); W.openChest(meta, kind, W.rng("chest" + i), got);
            assert.ok(got.medals >= C.lo && got.medals <= C.hi, `${kind}: 🎖️ ${got.medals}`);
            assert.equal(Object.values(got.shards).reduce((t, n) => t + n, 0), C.shards, "all its shards");
            assert.ok(Object.keys(got.shards).length <= C.picks && Object.keys(got.shards).every(k => meta.cmds[k]));
            assert.ok(got.cmds.length <= 1 && got.cmds.every(k => !["rowan", "elowen", "veyla"].includes(k)), "a new one is one you didn't have");
            assert.deepEqual(got.chests, [kind]);
        }
        const one = () => { const m = W.metaOf(null), g = W.newGot(); W.openChest(m, "royal", W.rng("same"), g); return g; };
        assert.deepEqual(one(), one());
        let news = 0; for (let i = 0; i < 1000; i++) { const g = W.newGot(); W.openChest(W.metaOf(null), "royal", W.rng("n" + i), g); news += g.cmds.length; }
        assert.ok(news > 240 && news < 360, `💎 about 30% a new commander (${news / 10}%)`);
        const all = {}; W.CMD_KEYS.forEach(k => { all[k] = { lv: 10, sh: 0 }; });
        const full = W.metaOf({ cmds: all }), g = W.newGot(); W.openChest(full, "war", W.rng("f"), g);
        assert.deepEqual([g.cmds, g.shards], [[], {}], "every one at the top: no shards, no new one");
        assert.ok(g.medals >= W.CHESTS.war.lo + W.CHESTS.war.shards * W.SHARD_MEDALS, "…🎖️ for its shards instead");
    });
    test("⬆️ a level up: its shards and 🎖️ medals; not without them, not past 10, not one you haven't got", () => {
        const meta = W.metaOf({ medals: 60, cmds: { rowan: { lv: 1, sh: 5 } } });
        assert.deepEqual(W.upgradeCmd(meta, "rowan"), { lv: 2, sh: 1 });
        assert.equal(meta.medals, 10);
        assert.throws(() => W.upgradeCmd(meta, "rowan"), /needs 8 shards/);
        assert.throws(() => W.upgradeCmd(meta, "veyla"), /don't have/);
        const top = W.metaOf({ medals: 1e6, cmds: { rowan: { lv: 10, sh: 1e5 } } });
        assert.throws(() => W.upgradeCmd(top, "rowan"), /top level/);
        let m = W.metaOf({ medals: 1e6, cmds: { rowan: { lv: 1, sh: 1e5 } } });
        for (let i = 0; i < 9; i++) W.upgradeCmd(m, "rowan");
        assert.deepEqual([m.cmds.rowan.lv, 1e5 - m.cmds.rowan.sh, 1e6 - m.medals], [10, W.CMD_COST.reduce((t, c) => t + c.sh, 0), W.CMD_COST.reduce((t, c) => t + c.md, 0)]);
    });
    test("🎖️ medals by place (less after the day's first 3, like the rest); a chest for 1st (🗃️) or 2nd (📦) — 4 a day", () => {
        assert.deepEqual([1, 2, 3, 4].map(pl => W.medalsFor(pl, 0)), [60, 40, 20, 10]);
        assert.deepEqual([W.medalsFor(1, 3), W.medalsFor(1, 99), W.medalsFor(9, 0)], [54, 12, 0]);
        assert.deepEqual([1, 2, 3, 4].map(pl => W.chestFor(pl, 0)), ["war", "crate", null, null]);
        assert.deepEqual([W.chestFor(1, 3), W.chestFor(1, 4), W.chestFor(2, 9)], ["war", null, null]);
        assert.equal(W.gotText({ ...W.newGot(), medals: 60, chests: ["war"], cmds: ["veyla"], shards: { rowan: 6 }, stardust: 150 }), "🎖️ 60 · 🗃️ War Chest · 👑 Archmage Veyla · 6 Captain Rowan shards · ✨ 150");
    });
});

describe("👑 the commanders with powers (⚔️ in the fight, 💰 shop and gold, 📜 rule-benders)", () => {
    const four = (n0) => [0, 1, 2, 3].map(i => ({ k: keyOf(2, n0 + i), s: 1, x: i + 1, y: 0 }));
    const A = four(0), B = four(4);
    const run = (k, lv, b, a) => W.fight(cat, a || A, b || B, "pow", true, [{ k, lv }, null]);
    const cmdEv = (f, perk) => f.events.filter(e => e[1] === "cmd" && e[3] === perk);
    const startOf = (f, id) => f.start.find(x => x.id === id) || (() => { const e = f.events.find(x => x[1] === "summon" && x[2] === id); return e && { id, hp: e[6], x: e[4], y: e[5] }; })(); // (a summoned one: from its summon)
    // everyone as they are just before event n (HP, where, alive) — from the start and the events
    const track = (f, n) => {
        const u = {}; f.start.forEach(x => { u[x.id] = { hp: x.hp, max: x.hp, x: x.x, y: x.y, side: x.side, up: true }; });
        f.events.slice(0, n).forEach(e => {
            if (e[1] === "summon") u[e[2]] = { hp: e[6], max: e[6], x: e[4], y: e[5], side: e[7], up: true, summon: true };
            else if (e[1] === "hit" && u[e[3]]) u[e[3]].hp = e[5];
            else if (e[1] === "heal" && u[e[2]]) u[e[2]].hp = e[4];
            else if (e[1] === "move" && u[e[2]]) { u[e[2]].x = e[3]; u[e[2]].y = e[4]; }
            else if (e[1] === "die" && u[e[2]]) u[e[2]].up = false;
        });
        return u;
    };
    test("a power's the same fight recorded or not, and a banner commander never makes a 'cmd' event", () => {
        W.BOT_POWERS.forEach(k => [1, 10].forEach(lv => {
            const a = W.fight(cat, A, B, "rep" + k, true, [{ k, lv }, { k: "pyra", lv }]), b = W.fight(cat, A, B, "rep" + k, false, [{ k, lv }, { k: "pyra", lv }]);
            assert.deepEqual([a.winner, a.ticks, a.standing], [b.winner, b.ticks, b.standing], k + " " + lv);
        }));
        W.CMD_KEYS.filter(k => W.cmdType(k) === "banner").forEach(k => assert.equal(run(k, 10).events.filter(e => e[1] === "cmd").length, 0, k));
        const bannerPerks = new Set(W.CMD_KEYS.filter(k => W.cmdType(k) === "banner").map(k => W.COMMANDERS[k].perk));
        W.BOT_POWERS.forEach(k => assert.ok(!bannerPerks.has(W.COMMANDERS[k].perk), "a power's name never a banner's: " + k));
    });
    test("🔥 Pyra: every 6 s from 3 s, a fireball on the 2×2 with the most enemies — its % of each one's HP (from -1: you)", () => {
        const f = run("pyra", 10), fb = cmdEv(f, "fireball"), v = W.COMMANDERS.pyra.vals[9];
        assert.ok(fb.length >= 2 && fb[0][0] === 30 && fb[1][0] === 90 && fb[0][2] === 0, JSON.stringify(fb.map(e => e[0])));
        const ids = fb[0][4], hits = f.events.filter(e => e[0] === 30 && e[1] === "hit" && e[2] === -1);
        assert.deepEqual(hits.map(e => e[3]).sort(), ids.slice().sort(), "it hits the ones it says");
        ids.forEach(id => { const h = hits.find(e => e[3] === id); assert.equal(h[4], Math.max(1, Math.round(startOf(f, id).hp * v / 100)), "its share of the HP"); });
        const xs = ids.map(id => startOf(f, id).x), ys = ids.map(id => startOf(f, id).y);
        assert.ok(Math.max(...xs) - Math.min(...xs) <= 1 && ids.length >= 2, "a 2×2 (at the start they're in a row)");
        assert.ok(cmdEv(run("pyra", 1), "fireball").length && W.COMMANDERS.pyra.vals[0] < v);
        assert.equal(W.fight(cat, A, B, "pow", true, [null, { k: "pyra", lv: 10 }]).events.find(e => e[1] === "cmd")[2], 1, "theirs: side 1");
    });
    test("⚡ Zeph: every 7 s from 4 s, lightning on 3 (the healthiest first); ❄️ Isra: at 3 s the 3 nearest your units freeze", () => {
        const f = run("zeph", 10), z = cmdEv(f, "storm"), v = W.COMMANDERS.zeph.vals[9];
        assert.ok(z.length >= 1 && z[0][0] === 40 && z[0][4].length === 3 && new Set(z[0][4]).size === 3);
        z[0][4].forEach(id => assert.ok(f.events.some(e => e[0] === 40 && e[1] === "hit" && e[2] === -1 && e[3] === id)));
        const isra = run("isra", 10), fr = cmdEv(isra, "frost"), d = W.COMMANDERS.isra.vals[9];
        assert.equal(fr.length, 1); assert.equal(fr[0][0], 30); assert.equal(fr[0][4].length, 3);
        fr[0][4].forEach(id => assert.ok(isra.events.some(e => e[0] === 30 && e[1] === "stun" && e[2] === id && e[3] === 30 + d), "frozen till 3 s + " + d / 10));
        assert.ok(d > W.COMMANDERS.isra.vals[0] && v > W.COMMANDERS.zeph.vals[0]);
    });
    test("🛡️ Hild shields and 💖 Maelis heals the most-hurt; 🧲 Pell pulls one in (stunned); 🎺 Cass's war cry hits harder", () => {
        const h = run("hild", 10), sh = cmdEv(h, "aegis");
        assert.ok(sh.length >= 2 && sh[0][0] === 20 && sh[1][0] === 70);
        assert.ok(h.events.some(e => e[0] === 20 && e[1] === "shield" && e[2] === sh[0][4][0] && e[3] >= Math.round(startOf(h, sh[0][4][0]).hp * 0.3)));
        const m = run("maelis", 10), me2 = cmdEv(m, "mercy");
        assert.ok(me2.length >= 1 && me2.every(e => (e[0] - 40) % 40 === 0));
        me2.forEach(e => assert.ok(m.events.some(x => x[0] === e[0] && x[1] === "heal" && x[2] === e[4][0] && x[3] > 0)));
        const p = run("pell", 10), pl = cmdEv(p, "pull");
        assert.ok(pl.length >= 1 && pl[0][0] === 50);
        const id = pl[0][4][0];
        assert.ok(p.events.some(e => e[0] === 50 && e[1] === "move" && e[2] === id && e[5] === 1) && p.events.some(e => e[0] === 50 && e[1] === "stun" && e[2] === id && e[3] === 50 + W.COMMANDERS.pell.vals[9]));
        assert.ok(p.events.some(e => e[0] === 50 && e[1] === "hit" && e[2] === -1 && e[3] === id && e[4] === Math.max(1, Math.round(startOf(p, id).hp * W.COMMANDERS.pell.vals[9] / 100))), "…and hurt: his % of its HP");
        const c = run("cass", 10), cr = cmdEv(c, "warcry");
        assert.ok(cr.length >= 1 && cr[0][0] === 20 && cr[0][4].length === 4);
        const firstHit = (f) => f.events.find(e => e[1] === "hit" && e[2] === 0 && e[6] === "a" && e[0] >= 20 && e[0] < 50);
        const plain = firstHit(W.fight(cat, A, B, "pow", true, null)), cry = firstHit(c);
        if (plain && cry && plain[0] === cry[0] && plain[3] === cry[3]) assert.ok(Math.abs(cry[4] - plain[4] * 1.4) <= 1, `${plain[4]} → ${cry[4]}`);
        assert.ok(c.events.some(e => e[0] === 20 && e[1] === "rally"), "it shows (as a rally)");
        assert.ok(c.events.filter(e => e[1] === "rally").every(e => e[3] === e[0] + 30), "for 3 s, not longer");
        // the right one, every time: 🛡️ the lowest share of its HP; 💖 healed by his % (never past full); 🧲 put beside one of yours
        const mine = (u) => Object.entries(u).filter(([, x]) => x.side === 0 && x.up && x.hp > 0);
        h.events.forEach((e, n) => { if (e[1] !== "cmd" || e[3] !== "aegis") return; const u = track(h, n), low = Math.min(...mine(u).map(([, x]) => x.hp / x.max)); assert.equal(u[e[4][0]].hp / u[e[4][0]].max, low, "🛡️ the most hurt at " + e[0]); });
        const mv = W.COMMANDERS.maelis.vals[9]; let healed = 0;
        m.events.forEach((e, n) => {
            if (e[1] !== "cmd" || e[3] !== "mercy") return;
            const u = track(m, n), g = u[e[4][0]], low = Math.min(...mine(u).map(([, x]) => x.hp / x.max)), hl = m.events[n + 1];
            assert.equal(g.hp / g.max, low, "💖 the most hurt at " + e[0]);
            assert.deepEqual([hl[1], hl[2], hl[3], hl[4]], ["heal", e[4][0], Math.min(g.max - g.hp, Math.round(g.max * mv / 100)), Math.min(g.max, g.hp + Math.round(g.max * mv / 100))], "💖 healed, never past full");
            healed++;
        });
        assert.ok(healed >= 1);
        pl.forEach(e => { const n = p.events.indexOf(e), mvE = p.events[n + 1], u = track(p, n + 1);
            assert.ok(mvE[1] === "move" && mvE[2] === e[4][0] && mine(u).some(([id, x]) => +id !== e[4][0] && Math.max(Math.abs(x.x - mvE[3]), Math.abs(x.y - mvE[4])) === 1), "🧲 beside one of yours " + JSON.stringify(mvE)); });
    });
    test("🐺 Orin: 2 wolves in front of your line as it starts (his % of your strongest); 💀 Morth: your 1st and 3rd to fall come back as skeletons", () => {
        const f = run("orin", 10), v = W.COMMANDERS.orin.vals[9], top = A.map((u, i) => startOf(f, i)).sort((a, b) => b.hp - a.hp)[0];
        const w = f.events.filter(e => e[1] === "summon" && e[3] === "wolf");
        assert.equal(w.length, 2);
        w.forEach(e => { assert.equal(e[0], 0); assert.equal(e[7], 0); assert.equal(e[6], Math.round(top.hp * v / 100)); assert.ok(e[5] === 4, "on the front row: " + e[5]); });
        const ci = f.events.findIndex(e => e[1] === "cmd" && e[3] === "wolves"), wi = f.events.findIndex(e => e[1] === "summon");
        assert.ok(ci >= 0 && ci < wi, "said first");
        assert.equal(f.standing[0] + f.standing[1] > 0, true);
        // 💀: a losing side — two of yours against a ★3 wall: count the skeletons
        const weak = [{ k: keyOf(1, 0), s: 1, x: 2, y: 0 }, { k: keyOf(1, 1), s: 1, x: 3, y: 0 }, { k: keyOf(1, 2), s: 1, x: 4, y: 0 }];
        const wall = [0, 1, 2, 3].map(i => ({ k: keyOf(4, i), s: 3, x: i + 1, y: 0 }));
        const g = W.fight(cat, weak, wall, "morth", true, [{ k: "morth", lv: 10 }, null]);
        const deaths = g.events.filter(e => e[1] === "die" && e[2] < 3).map(e => e[2]);
        const sk = g.events.filter(e => e[1] === "summon" && e[3] === "undeadInfantry" && e[7] === 0);
        assert.ok(deaths.length >= 3 && sk.length === 2, `${deaths.length} fell, ${sk.length} rose`);
        const first = startOf(g, deaths[0]);
        assert.equal(sk[0][6], Math.round(first.hp * W.COMMANDERS.morth.vals[9] / 100), "with his % of its HP");
        assert.equal(g.events.filter(e => e[1] === "cmd" && e[3] === "raise").length, 2);
        assert.equal(W.fight(cat, weak, wall, "morth", true, null).events.filter(e => e[1] === "summon" && e[3] === "undeadInfantry").length, 0, "without him: none");
        // a summon that falls doesn't count, and never rises: a summoner of yours (its helpers fall first) — only real units come back
        const withSummons = [{ k: "undeadWarrior", s: 3, x: 3, y: 0 }, ...weak.slice(0, 2).map((u, i) => ({ ...u, x: i + 1 }))];
        const gs = W.fight(cat, withSummons, wall, "morth2", true, [{ k: "morth", lv: 10 }, null]), u0 = track(gs, gs.events.length);
        const fellSummons = gs.events.filter(e => e[1] === "die" && u0[e[2]] && u0[e[2]].summon && u0[e[2]].side === 0);
        const raised = gs.events.map((e, n) => (e[1] === "cmd" && e[3] === "raise" ? gs.events[n - 1] : null)).filter(Boolean);
        assert.ok(fellSummons.length >= 1 && raised.length >= 1, `${fellSummons.length} summons fell, ${raised.length} rose`);
        raised.forEach(d => assert.ok(d[1] === "die" && !u0[d[2]].summon, "only a real unit rises " + JSON.stringify(d)));
        const realFell = gs.events.filter(e => e[1] === "die" && u0[e[2]] && !u0[e[2]].summon && u0[e[2]].side === 0).map(e => e[2]);
        assert.deepEqual(raised.map(d => d[2]), [realFell[0], realFell[2]].filter(id => id !== undefined), "the 1st and 3rd real ones (a fallen summon isn't counted) " + JSON.stringify(realFell));
    });
    test("🪙 Tobb: merges pay; 🎲 Wick: sales at the full price every round; 🏦 Oswin: +1 and interest on every 5; 📚 Amsel: cheaper XP and +2 a round", () => {
        const st = match("tobb", { cmd: { k: "tobb", lv: 10 } }), p = me(st), k = keyOf(1, 0);
        p.bench = Array(W.BENCH).fill(null); p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 1 }; p.gold = 50; p.shop[0] = k;
        const r = W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(r.bounty, 1, "a ★2: +1"); assert.equal(p.gold, 50 - W.priceOf(cat[k]) + 1);
        p.bench = Array(W.BENCH).fill(null); p.board = [];
        [0, 1].forEach(i => { p.bench[i] = { k, s: 2 }; }); p.bench[2] = { k, s: 1 }; p.bench[3] = { k, s: 1 }; p.shop[0] = k; st.pool[k] = 9;
        const r3 = W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(r3.bounty, 1 + W.COMMANDERS.tobb.vals[9], "★2 then ★3: +1 and +5");
        const plain = match("tobb2"); me(plain).bench = Array(W.BENCH).fill(null); me(plain).bench[0] = { k, s: 1 }; me(plain).bench[1] = { k, s: 1 }; me(plain).shop[0] = k; me(plain).gold = 9;
        assert.equal(W.planAction(cat, plain, 0, { t: "buy", i: 0 }).bounty, 0, "no Tobb: nothing");
        const next = (cmd, set) => { const s2 = match("eco5", { cmd }); s2.round = 4; Object.assign(me(s2), { gold: 0 }, set || {}); W.startRound(cat, s2); return me(s2); };
        assert.deepEqual([next({ k: "wick", lv: 1 }).free, next({ k: "wick", lv: 5 }).free, next({ k: "wick", lv: 10 }).free, next(null).free], [1, 2, 3, 0], "round 5: Wick's sales at the full price");
        const w = match("wick", { cmd: { k: "wick", lv: 1 } }), wp = me(w), k3 = keyOf(3, 0); wp.gold = 0; wp.bench = Array(W.BENCH).fill(null); wp.bench[0] = { k: k3, s: 1 }; wp.bench[1] = { k: k3, s: 1 };
        W.planAction(cat, w, 0, { t: "sell", from: "bench", i: 0 }); W.planAction(cat, w, 0, { t: "sell", from: "bench", i: 1 });
        assert.equal(wp.gold, 3 + 2, "one at the full price (3), then 1 less (2)");
        const dw = match("wick2", { cmd: { k: "wick", lv: 1 } }), dq = me(dw); dq.bench[0] = { k: Object.values(cat).find(u => u.dummy).key, s: 1 }; const g0 = dq.gold;
        W.planAction(cat, dw, 0, { t: "sell", from: "bench", i: 0 });
        assert.deepEqual([dq.gold, dq.free], [g0, 1], "a 🎯 dummy: still nothing, and the full-price sale kept");
        assert.deepEqual([0, 4, 5, 12, 25, 60].map(g => W.interestFor(g, { k: "oswin", lv: 1 })), [0, 0, 1, 2, 5, 5], "every 5, up to 5 (level 1)");
        assert.deepEqual([0, 4, 5, 12, 25, 60].map(g => W.interestFor(g, null)), [0, 0, 0, 1, 2, 5]);
        for (let g = 0; g <= 120; g++) [1, 10].forEach(lv => assert.ok(W.interestFor(g, { k: "oswin", lv }) >= W.interestFor(g, null), `Oswin never pays less (${g} 💰)`));
        assert.equal(W.interestFor(100, { k: "oswin", lv: 10 }), W.COMMANDERS.oswin.vals[9]);
        assert.equal(next({ k: "oswin", lv: 1 }, { gold: 25 }).gold - next(null, { gold: 25 }).gold, 1 + 3, "a round's pay: +1, and +3 more interest at 25");
        assert.equal(next({ k: "oswin", lv: 1 }, { gold: 0 }).gold - next(null, { gold: 0 }).gold, 1, "…+1 even with nothing kept");
        assert.equal(next({ k: "amsel", lv: 1 }, { level: 8, xp: 0 }).xp - next(null, { level: 8, xp: 0 }).xp, 2, "📚 +2 XP every round");
        assert.deepEqual([W.xpCost(null), W.xpCost({ k: "amsel", lv: 1 }), W.xpCost({ k: "amsel", lv: 10 })], [4, 3, 4 - W.COMMANDERS.amsel.vals[9]]);
        const a = match("amsel", { cmd: { k: "amsel", lv: 10 } }); me(a).level = 5; me(a).xp = 0; me(a).gold = W.levelCost(me(a));
        assert.equal(me(a).gold, Math.ceil(14 * W.xpCost({ k: "amsel", lv: 10 }) / 4), "⬆️ Level up for less: the XP still needed × Amsel's price");
        assert.ok(me(a).gold < 14, "(14 without him)");
        W.planAction(cat, a, 0, { t: "xp" }); assert.deepEqual([me(a).gold, me(a).level, me(a).xp], [0, 6, 0]);
    });
    test("🎁 Bess: a free unit from the pool on your bench every round (if there's room); 🔨 Durra: equipment to start with, more every 3rd round", () => {
        const st = match("bess", { cmd: { k: "bess", lv: 1 } }), p = me(st);
        const got = p.bench.filter(Boolean);
        assert.equal(got.length, 1, "round 1: one"); assert.ok(cat[got[0].k].cost <= 3, "costing up to 3 at level 1");
        assert.ok(poolAdds(st), "out of the pool");
        const hi = match("bess2", { cmd: { k: "bess", lv: 10 } });
        assert.ok(cat[me(hi).bench.find(Boolean).k].cost <= 4);
        const costs = new Set(); for (let i = 0; i < 40; i++) costs.add(cat[me(match("bess" + i, { cmd: { k: "bess", lv: 10 } })).bench.find(Boolean).k].cost);
        assert.ok(costs.has(1) && costs.has(4) && !costs.has(5), "level 10: 1 to 4 — " + [...costs]);
        p.bench = p.bench.map((u, i) => (i < W.benchSize(p.level) ? { k: keyOf(5, i % 6), s: 1 } : null));
        const before = JSON.stringify(p.bench); st.round = 1; W.startRound(cat, st);
        assert.equal(JSON.stringify(p.bench), before, "a full bench: none");
        const d = match("durra", { cmd: { k: "durra", lv: 10 } });
        assert.equal(me(d).items.length, 4, "level 10: 4 to start with");
        assert.equal(me(match("durra1", { cmd: { k: "durra", lv: 1 } })).items.length, 2);
        const rounds = []; const d2 = match("durra2", { cmd: { k: "durra", lv: 1 } });
        for (let r = 2; r <= 9; r++) { const n = me(d2).items.length; d2.round = r - 1; W.startRound(cat, d2); rounds.push(me(d2).items.length - n); }
        assert.deepEqual(rounds, [0, 0, 1, 0, 0, 1, 0, 0], "rounds 4 and 7");
        assert.ok(me(d2).items.every(it => W.ITEMS[it]));
    });
    test("👯 the Twins: 2 copies make a ★ (its price and its copies back to the pool are 2s, not 3s) — and a merged unit fights weaker", () => {
        const st = match("twins", { cmd: { k: "twins", lv: 1 } }), p = me(st), k = keyOf(2, 0);
        p.bench = Array(W.BENCH).fill(null); p.board = []; p.bench[0] = { k, s: 1 }; p.shop[0] = k; p.gold = 20; st.pool[k] = 10;
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.deepEqual(p.bench.filter(Boolean), [{ k, s: 2 }], "2 → ★2");
        assert.equal(W.mergeNeed(p.cmd), 2);
        assert.equal(W.sellValue(cat, { k, s: 2 }, null, 2), 2 * 2 - 1, "it cost 2 copies: sells for 3");
        assert.equal(W.sellValue(cat, { k, s: 3 }, null, 2, true), 2 * 4, "a ★3 is 4 copies (at the full price)");
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: p.bench.findIndex(Boolean) });
        assert.equal(st.pool[k], 9 + 2, "both copies back");
        // a full bench takes the one that makes a pair
        p.bench = p.bench.map((u, i) => (i < W.benchSize(p.level) ? { k: keyOf(3, i), s: 1 } : null)); p.shop[0] = keyOf(3, 0); p.gold = 20; st.pool[keyOf(3, 0)] = 5;
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(p.bench.find(u => u && u.k === keyOf(3, 0)).s, 2);
        const at = (cmd) => W.fightStart(cat, [{ k, s: 2, x: 3, y: 0 }, { k, s: 1, x: 4, y: 0 }], [], [cmd, null]);
        const base = at(null), tw = at({ k: "twins", lv: 1 });
        assert.ok(Math.abs(tw[0].max - base[0].max * 0.7) <= 1 && Math.abs(tw[0].atk - base[0].atk * 0.7) <= 1, "★2 at 70%");
        assert.equal(tw[1].max, base[1].max, "a ★1: as it is");
        assert.ok(Math.abs(at({ k: "twins", lv: 10 })[0].max - base[0].max * W.COMMANDERS.twins.vals[9] / 100) <= 1 && W.COMMANDERS.twins.vals[9] > 70, "level 10: a bit more");
        assert.deepEqual([W.mergeNeed(null), W.mergeNeed({ k: "rowan", lv: 10 })], [3, 3]);
    });
    test("🏰 Gerrit: one more on the board (and HP from level 2) but only ❤️ 10; 🤺 Vane: the dearest unit on the board, stronger", () => {
        const st = match("gerrit", { cmd: { k: "gerrit", lv: 1 } }), p = me(st);
        assert.equal(W.fieldMax(p), p.level + 1);
        assert.deepEqual([p.hp, p.maxHp], [10, 10]);
        const plain = me(match("gerrit")); assert.equal(W.fieldMax(plain), plain.level);
        p.bench = Array(W.BENCH).fill(null); p.board = [];
        for (let i = 0; i < p.level + 1; i++) { p.bench[0] = { k: keyOf(1, i % 7), s: 1 }; W.planAction(cat, st, 0, { t: "move", from: "bench", i: 0, to: "board", x: i, y: 0 }); }
        assert.equal(p.board.length, p.level + 1);
        const one = [{ k: keyOf(2, 0), s: 1, x: 3, y: 0 }];
        assert.equal(W.fightStart(cat, one, [], [{ k: "gerrit", lv: 1 }, null])[0].max, W.fightStart(cat, one, [])[0].max, "level 1: no HP");
        assert.ok(W.fightStart(cat, one, [], [{ k: "gerrit", lv: 10 }, null])[0].max > W.fightStart(cat, one, [])[0].max, "level 10: +5%");
        const b = [{ k: keyOf(1, 0), s: 1, x: 1, y: 0 }, { k: keyOf(4, 0), s: 1, x: 2, y: 0 }, { k: keyOf(2, 0), s: 2, x: 3, y: 0 }];
        const base = W.fightStart(cat, b, []), v = W.fightStart(cat, b, [], [{ k: "vane", lv: 10 }, null]), n = W.COMMANDERS.vane.vals[9];
        const dear = [0, 1, 2].sort((x, y) => W.paidFor(cat, b[y]) - W.paidFor(cat, b[x]) || x - y)[0];
        [0, 1, 2].forEach(i => { if (i === dear) assert.ok(Math.abs(v[i].max - base[i].max * (1 + n / 100)) <= 1 && Math.abs(v[i].atk - base[i].atk * (1 + n / 100)) <= 1, "the dearest: +" + n + "%"); else assert.equal(v[i].max, base[i].max, "the rest: as they are"); });
    });
});

describe("⚔️ who you'll fight, before you plan", () => {
    test("the pairs are made when the round starts — you can see your opponent's board, and it's the board you fight", () => {
        const st = match("pair");
        assert.equal(st.pairs.length, 2);
        assert.equal(new Set(st.pairs.flatMap(p => [p[0], p[1]])).size, 4);
        const opp = W.opponentOf(st, 0);
        assert.ok(opp && opp.vs > 0);
        const seen = JSON.stringify(st.players[opp.vs].board);
        assert.ok(st.players[opp.vs].board.length >= 1, "their formation's there to see");
        const res = W.endRound(cat, st);
        const mine = res.results.find(r => r.a === 0 || r.b === 0);
        assert.equal(mine.a === 0 ? mine.b : mine.a, opp.vs, "you fight who it said");
        assert.equal(JSON.stringify(mine.a === 0 ? mine.boards[1] : mine.boards[0]), seen, "…with the board you saw");
        assert.ok(W.opponentOf(st, 0), "the next round's is known straight away");
    });
});

describe("⚔️ abilities, in a fight", () => {
    const evs = (r, kind) => r.events.filter(e => e[1] === kind);
    const one = (k, x = 3, y = 0) => ({ k, s: 2, x, y });
    test("a countdown: the first comes early — at a quarter of it (Mages with their bonus: a tenth), then every full countdown", () => {
        const r = W.fight(cat, [{ k: "dragonRider", s: 3, x: 3, y: 0 }], [{ k: "stoneGolem", s: 2, x: 3, y: 0 }, { k: "stoneGolem", s: 2, x: 2, y: 0 }], "cd", true);
        const casts = evs(r, "skill").filter(e => e[2] === 0).map(e => e[0]);
        assert.ok(casts.length >= 2, JSON.stringify(casts));
        assert.equal(casts[0], Math.round(cat.dragonRider.ability.cd * 10 * 0.25) - 1);
        assert.equal(casts[1] - casts[0], cat.dragonRider.ability.cd * 10);
        const start = r.start.find(s => s.id === 0);
        assert.deepEqual([start.abName, start.ab, start.cdMax], ["Meteor Strike", "blast", 70]);
        const mages = Object.values(cat).filter(u => u.faction === "Mage").slice(0, 2).map((u, i) => ({ k: u.key, s: 1, x: i, y: 0 }));
        assert.ok(W.fightStart(cat, mages, []).every(f => f.cdLeft === Math.round(f.cdMax * 0.1)));
    });
    test("each does what it says: heal, stun, summon, leap, shield, fear, rally", () => {
        const pal = one("paladin"), r1 = W.fight(cat, [one("elevateSupport", 3, 1), { k: "archer", s: 1, x: 3, y: 0 }], [one("dragonRider"), one("stoneGolem", 1, 0)], "h", true);
        assert.ok(evs(r1, "heal").length >= 1, "💚 Healing Veil heals");
        // …and their HP really goes up: what it was (after the last hit) + the heal
        const healed = evs(r1, "heal").find(e => e[3] > 0);
        assert.ok(healed, "someone was hurt and healed");
        const lastHit = r1.events.slice(0, r1.events.indexOf(healed)).filter(e => e[1] === "hit" && e[3] === healed[2]).pop(); // (the last before it, in order)
        const before = lastHit ? lastHit[5] : r1.start.find(x => x.id === healed[2]).hp;
        assert.equal(healed[4], before + healed[3]);
        const r2 = W.fight(cat, [one("iceMage")], [one("stoneGolem"), one("paladin", 2, 0)], "s", true);
        const stun = evs(r2, "stun")[0];
        assert.ok(stun, "💫 Snowball stuns");
        assert.ok(!r2.events.some(e => (e[1] === "hit" || e[1] === "skill" || e[1] === "move") && e[2] === stun[2] && e[0] > stun[0] && e[0] < stun[3]), "…and a stunned unit does nothing till it wears off");
        const r3 = W.fight(cat, [one("undeadWarrior")], [one("stoneGolem"), one("paladin", 2, 0)], "u", true);
        const sm = evs(r3, "summon")[0];
        assert.ok(sm && r3.events.some(e => e[1] === "hit" && e[2] === sm[2]), "👻 Cursed Army calls up a helper, and it fights");
        const r4 = W.fight(cat, [one("assasin")], [one("stoneGolem", 3, 0), one("archer", 0, 3)], "l", true);
        assert.ok(r4.events.some(e => e[1] === "move" && e[2] === 0 && e[5] === 1), "🌀 Teleport leaps");
        const r5 = W.fight(cat, [pal], [one("stoneGolem")], "sh", true);
        assert.ok(evs(r5, "shield").length >= 1, "🛡️ Divine Guards shields");
        const r6 = W.fight(cat, [one("flyingMonster")], [one("stoneGolem"), one("paladin", 2, 0)], "f", true);
        assert.ok(evs(r6, "fear").length >= 1, "😱 Nightmare scares");
        // …and a scared unit doesn't attack till it wears off
        evs(r6, "fear").forEach(f => {
            assert.ok(f[3] > f[0], "it lasts");
            assert.ok(!r6.events.some(e => e[1] === "hit" && e[2] === f[2] && e[6] === "a" && e[0] > f[0] && e[0] < f[3]), "no attacks while scared");
        });
        const r7 = W.fight(cat, [one("bardHero"), one("archer", 2, 1)], [one("stoneGolem")], "r", true);
        assert.ok(evs(r7, "rally").length >= 1, "📯 Song of Courage rallies");
    });
    test("talents in a fight: thorns hit back, evasion dodges", () => {
        const r = W.fight(cat, [one("forestQueen")], [{ k: "infantry", s: 3, x: 3, y: 0 }, { k: "lancer", s: 2, x: 2, y: 0 }], "t", true);
        assert.ok(r.events.some(e => e[1] === "hit" && e[2] === 0 && e[6] === "r"), "Thorns: damage sent back");
        const d = W.fight(cat, [one("airMage")], [{ k: "infantry", s: 3, x: 3, y: 0 }, { k: "archer", s: 3, x: 1, y: 1 }], "d", true);
        assert.ok(evs(d, "miss").some(e => e[3] === 0), "Wind Tamer: some attacks miss it");
    });
});

describe("⚔️ rounds, the bots, the end", () => {
    test("a round: the bots plan, everyone fights, losers lose ❤️, the next round starts with pay and a shop", () => {
        const st = match("e");
        const res = W.endRound(cat, st);
        assert.equal(res.results.length, 2, "4 players: 2 fights");
        assert.equal(new Set(res.results.flatMap(r => [r.a, r.b])).size, 4);
        st.players.filter(p => p.bot).forEach(p => assert.ok(p.board.length >= 1, "every bot fields someone"));
        assert.equal(st.round, 2);
        assert.ok(st.players.filter(p => p.alive).every(p => p.shop.length === W.shopSize(p.level) && p.level >= 3));
        // you fielded nobody: you lost
        const mine = res.results.find(r => r.a === 0 || r.b === 0);
        assert.equal(mine.winner, mine.a === 0 ? 1 : 0);
        assert.ok(me(st).hp < me(st).maxHp);
    });
    test("a whole match ends: everyone placed 1st–4th, you included", () => {
        for (const seed of ["end1", "end2", "end3"]) {
            const st = match(seed);
            me(st).bot = { skill: 0.7, style: "Human" }; // (you, played by a bot)
            let guard = 0;
            while (!st.over && guard++ < 100) W.endRound(cat, st);
            assert.ok(st.over && st.round <= W.MAX_ROUNDS);
            const places = st.players.map(p => p.place).filter(Boolean).sort((a, b) => a - b);
            assert.ok(me(st).place >= 1 && me(st).place <= 4);
            assert.equal(new Set(places).size, places.length, "no two the same place");
            assert.throws(() => W.endRound(cat, st), /over/);
        }
    });
    test("an odd number left: one fights a copy of someone (who loses nothing)", () => {
        for (const seed of ["o1", "o2", "o3", "o4", "o5", "o6"]) {
            const st = match(seed);
            st.players[3].alive = false; st.players[3].place = 4;
            st.pairs = W.makePairs(st);
            const hp = st.players.map(p => p.hp);
            const res = W.endRound(cat, st);
            const ghost = res.results.filter(r => r.ghost);
            assert.equal(ghost.length, 1);
            assert.equal(ghost[0].dmg[1], 0);
            // the copied player loses only what their own fight cost them
            const owner = ghost[0].b, own = res.results.find(r => !r.ghost && (r.a === owner || r.b === owner));
            assert.equal(hp[owner] - st.players[owner].hp, own.a === owner ? own.dmg[0] : own.dmg[1], seed);
        }
    });
    test("a better bot does better (over many matches)", () => {
        // (70 matches, each team style in turn: one style alone over a few matches is mostly luck)
        const STYLES = ["Undead", "Human", "Mage", "Demon", "Elevate", "Guardian", "Marksman"], G = 70;
        const avg = (skill) => {
            let total = 0;
            for (let g = 0; g < G; g++) {
                const st = match("skill" + g, { skill: 0.5 });
                me(st).bot = { skill, style: STYLES[g % STYLES.length] };
                me(st).cmd = { k: W.CMD_KEYS.find(k => W.COMMANDERS[k].trait === me(st).bot.style), lv: 1 }; // (👑 like the bots)
                W.botPlan(cat, st, 0); // (round 1 too)
                while (!st.over) W.endRound(cat, st);
                total += me(st).place;
            }
            return total / G;
        };
        const good = avg(0.95), poor = avg(0.05);
        assert.ok(good <= 2.7 && good + 0.5 < poor, `skill 0.95: ${good} · skill 0.05: ${poor} of 4 (a good bot fields its strongest — ranks will need this)`);
    });
});

// (2026-12-19) 4 players, ❤️ by commander, the shop changing with every buy, and a 🎲 mode every match
describe("🎲 modes, 🛒 the shop and bench by level, 🎯 dummies", () => {
    const long = () => [{ k: keyOf(2, 1), s: 3, x: 3, y: 0 }]; // (a ★3 Baron Benua: shields up again and again — a long fight)
    test("🛒 the shop and the bench grow with your level: 4 each at first, one more every 2 levels (shop 7, bench 8 at most)", () => {
        assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(W.shopSize), [4, 4, 5, 5, 6, 6, 7, 7, 7]);
        assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(W.benchSize), [4, 4, 5, 5, 6, 6, 7, 7, 8]);
        assert.deepEqual([W.SHOP, W.BENCH], [7, 8]);
        const st = match("grow"), p = me(st);
        [1, 4, 9].forEach(lv => { p.level = lv; assert.equal(W.rollShop(cat, st, 0, 3).length, W.shopSize(lv), "level " + lv); });
        // level 1: the 4 open slots full — the shut ones can't take a buy
        p.level = 1; p.gold = 50;
        p.bench = Array(W.BENCH).fill(null); [0, 1, 2, 3].forEach(i => { p.bench[i] = { k: keyOf(2, i), s: 1 }; });
        p.shop = [keyOf(1, 0), null, null, null];
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 0 }), /bench is full/);
        p.level = 3; W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.deepEqual(p.bench[4], { k: keyOf(1, 0), s: 1 }, "level 3: a 5th slot");
    });
    test("🏪 a buy changes the whole shop — every time", () => {
        const st = match("reroll"), p = me(st), rolls = p.rolls;
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(p.rolls, rolls + 1); assert.deepEqual(p.shop, W.rollShop(cat, st, 0, p.rolls));
        assert.equal(p.gold, 10 - W.priceOf(cat[me(match("reroll")).shop[0]]), "only the unit's price");
        const was = p.shop.slice(); p.gold = 50; W.planAction(cat, st, 0, { t: "buy", i: 1 });
        assert.notDeepEqual(p.shop, was); assert.deepEqual(p.shop, W.rollShop(cat, st, 0, p.rolls));
    });
    test("🎲 every match has a mode, picked at random (the same seed, the same mode) — all seven come up; \"none\" is the plain rules", () => {
        assert.deepEqual(W.MODE_KEYS, ["fair", "bounty", "armory", "dummies", "mist", "stand", "blink"]);
        W.MODE_KEYS.forEach(k => { const M = W.MODES[k]; assert.ok(M.icon && M.name && M.desc.length > 20, k); });
        assert.equal(new Set(W.MODE_KEYS.map(k => W.MODES[k].icon)).size, 7, "each its own icon");
        const seen = new Set();
        for (let i = 0; i < 80; i++) { const st = W.newMatch(cat, "md" + i); assert.ok(W.MODES[st.mode]); seen.add(st.mode); }
        assert.equal(seen.size, 7);
        assert.equal(W.newMatch(cat, "md3").mode, W.newMatch(cat, "md3").mode);
        assert.deepEqual([W.newMatch(cat, "x", { mode: "mist" }).mode, W.newMatch(cat, "x", { mode: "none" }).mode, W.newMatch(cat, "x", { mode: "junk" }).mode in W.MODES], ["mist", null, true]);
        assert.equal(W.forPlayer(W.newMatch(cat, "x", { mode: "blink" })).mode, "blink", "the page knows it");
        assert.deepEqual([W.modeOf({ mode: "fair" }), W.modeOf({ mode: "nope" }), W.modeOf(null)], ["fair", null, null]);
    });
    test("🎁 Free Pick: the first unit you buy every round is free — then the price; selling as ever (1 less)", () => {
        assert.deepEqual([W.MODES.fair.icon, W.MODES.fair.name], ["🎁", "Free Pick"]);
        const st = match("fair", { mode: "fair" }), p = me(st);
        assert.equal(p.fp, 1, "round 1: one free");
        const k0 = p.shop[0], g = p.gold;
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.deepEqual([p.gold, p.fp], [g, 0], "the first: free");
        const k1 = p.shop[0]; W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(p.gold, g - W.priceOf(cat[k1]), "the next: its price");
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: p.bench.findIndex(u => u && u.k === k0) });
        assert.equal(p.gold, g - W.priceOf(cat[k1]) + W.priceOf(cat[k0]) - 1, "sold: 1 less than its price (as ever)");
        st.round = 1; W.startRound(cat, st);
        assert.equal(p.fp, 1, "round 2: one free again");
        const pl = match("fair"), q = me(pl), g2 = q.gold, k2 = q.shop[0];
        W.planAction(cat, pl, 0, { t: "buy", i: 0 });
        assert.equal(q.gold, g2 - W.priceOf(cat[k2]), "without the mode: its price");
    });
    test("✨ Merge Bounty: +1 💰 for a ★2, +3 for a ★3", () => {
        const st = match("bounty", { mode: "bounty" }), p = me(st), k = keyOf(1, 2);
        p.gold = 100;
        p.board = [{ k, s: 1, x: 3, y: 0 }]; p.bench[0] = { k, s: 1 }; p.shop = [k, k, k, k, k];
        let r = W.planAction(cat, st, 0, { t: "buy", i: 0 });
        const pr = W.priceOf(cat[k]);
        assert.deepEqual([r.bounty, p.gold], [1, 100 - pr + 1], "a ★2: +1");
        p.bench[0] = { k, s: 2 }; p.bench[1] = { k, s: 1 }; p.bench[2] = { k, s: 1 }; p.shop = [k, k, k, k, k];
        r = W.planAction(cat, st, 0, { t: "buy", i: 1 });
        assert.deepEqual([p.board[0].s, r.bounty, p.gold], [3, 4, 100 - 2 * pr + 1 + 4], "a ★2 then a ★3: +1 +3");
        const plain = match("bounty"), q = me(plain); q.gold = 100; q.board = [{ k, s: 1, x: 3, y: 0 }]; q.bench[0] = { k, s: 1 }; q.shop = [k, k, k, k, k];
        assert.equal(W.planAction(cat, plain, 0, { t: "buy", i: 0 }).bounty, 0); assert.equal(q.gold, 100 - pr);
    });
    test("🎒 Armory: a piece of equipment in everyone's bag every round (from round 2, 10 at most)", () => {
        const st = match("arm", { mode: "armory" });
        assert.equal((me(st).items || []).length, 0, "round 1: none yet");
        W.endRound(cat, st);
        assert.equal(me(st).items.length, 1); assert.ok(W.ITEMS[me(st).items[0]]);
        st.players.filter(p => p.bot && p.alive).forEach(p => assert.ok((p.items || []).length + p.board.filter(u => u.it).length >= 1, "the bots get theirs (and wear them)"));
        me(st).items = Array(W.ARMORY_BAG).fill("blade"); st.round = 4; W.startRound(cat, st);
        assert.equal(me(st).items.length, W.ARMORY_BAG, "a full bag: no more");
    });
    test("🎒 Armory (BUILD 10): no more pieces than units you can field — in your bag and worn (board or bench) together", () => {
        const st = match("arm2", { mode: "armory" }), p = me(st);
        p.level = 4; p.extra = 0; p.board = []; p.bench = Array(W.BENCH).fill(null); p.items = ["blade", "orb", "cloak"];
        assert.deepEqual([W.fieldMax(p), W.gearCount(p)], [4, 3]);
        const at = (r) => { p.level = 4; p.xp = 0; st.round = r; W.startRound(cat, st); }; // (the level held: a round's XP comes after)
        at(3);
        assert.equal(p.items.length, 4, "3 of 4: one more");
        at(4);
        assert.equal(p.items.length, 4, "4 of 4: none");
        p.items = ["blade", "orb"]; p.board = [{ k: keyOf(1, 0), s: 1, x: 0, y: 0, it: "cloak" }]; p.bench[0] = { k: keyOf(1, 1), s: 1, it: "orb" };
        assert.equal(W.gearCount(p), 4, "2 in the bag, 1 worn on the board, 1 on the bench");
        at(5);
        assert.equal(p.items.length, 2, "worn ones count: none");
        p.extra = 1; at(6);
        assert.equal(p.items.length, 3, "👥 room for one more: one more piece");
        assert.equal(W.MODES.armory.desc, "a piece of equipment in your bag every round — up to one for each unit you can field");
    });
    test("🎯 Training Dummies: in rounds 2, 4, 6, 8 and 10 a dummy with 2 random bonuses, a faction and a class — on the bench, one more of each; never in a shop, sold for nothing, never in the pool", () => {
        assert.deepEqual(W.DUMMY_ROUNDS, [2, 4, 6, 8, 10]);
        const dummies = Object.values(cat).filter(c => c.dummy), pairs = dummies.filter(c => c.pair);
        assert.equal(pairs.length, W.DUMMY_F.length * W.DUMMY_C.length, "one for every faction + class");
        assert.ok(W.DUMMY_F.length >= 5 && W.DUMMY_C.length === 6);
        pairs.forEach(c => { const [F, C] = c.pair; assert.ok(W.TRAITS[F].of === "faction" && W.TRAITS[C].of === "class"); assert.deepEqual([c.key, c.faction, c.role, c.type, c.name], [`dummy${F}${C}`, F, C, "dummy", `${W.TRAITS[F].name} ${W.TRAITS[C].name} Dummy`]); assert.ok(W.ABILITIES[c.ability.kind]); });
        const old = dummies.filter(c => !c.pair);
        assert.equal(old.length, Object.keys(W.TRAITS).length, "the old one-bonus kind kept (a match already going when they changed)");
        old.forEach(c => assert.equal(c.key, "dummy" + c.dummy));
        assert.equal(W.traitsOf([cat.dummyHuman]).Human.n, 1, "…and still counts");
        const st = match("dum", { mode: "dummies" }), p = me(st), h = keyOf(2, 0);
        assert.ok(Object.values(cat).filter(c => c.dummy).every(c => st.pool[c.key] === 0), "none in the pool");
        p.bench = Array(W.BENCH).fill(null); p.board = []; p.bench[0] = { k: h, s: 1 };
        st.round = 1; W.startRound(cat, st);
        const d = p.bench.find(u => u && cat[u.k].dummy);
        assert.ok(d && cat[d.k].pair, "round 2: a dummy, with 2 bonuses — " + (d && d.k));
        const [F, C] = cat[d.k].pair, alone = W.traitsOf([cat[d.k]]);
        assert.deepEqual([alone[F].n, alone[C].n, Object.keys(alone).length], [1, 1, 2], "on its own: one of its faction and one of its class");
        const t = W.traitsOf([cat[h], cat[d.k]]);
        assert.equal(t[F].n, cat[h].faction === F ? 2 : 1); assert.equal(t[C].n, W.classOf(cat[h]) === C ? 2 : 1);
        // random: not just the bonuses you have — any faction, any class
        const seen = { F: new Set(), C: new Set() };
        for (let i = 0; i < 60; i++) { const s2 = match("dum" + i, { mode: "dummies" }), q = me(s2); q.bench = Array(W.BENCH).fill(null); q.board = []; q.bench[0] = { k: h, s: 1 }; s2.round = 1; W.startRound(cat, s2); const x = q.bench.find(u => u && cat[u.k].dummy); seen.F.add(cat[x.k].pair[0]); seen.C.add(cat[x.k].pair[1]); }
        assert.ok(seen.F.size === W.DUMMY_F.length && seen.C.size === W.DUMMY_C.length, `every faction and class turns up: ${[...seen.F]} · ${[...seen.C]}`);
        const at = p.bench.indexOf(d), g = p.gold;
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: at });
        assert.deepEqual([p.gold, st.pool[d.k]], [g, 0], "sold: nothing, and not into the pool");
        st.round = 2; W.startRound(cat, st);
        assert.ok(!p.bench.some(u => u && cat[u.k].dummy), "round 3: none");
        p.level = 9;
        for (let i = 0; i < 200; i++) assert.ok(W.rollShop(cat, st, 0, i).every(k => !k || !cat[k].dummy), "never in a shop");
        assert.ok(W.makeCamp(cat, { ...st, round: 23 }).board.every(u => !cat[u.k].dummy) && W.makeOffer(cat, st, p, true).list.every(o => o.t !== "unit" || !cat[o.k].dummy), "nor a camp or a reward");
    });
    test("🎯 one training dummy on the board takes no spot: at 4/4, 4 units and a dummy — a 2nd dummy takes one; a swap can't sneak a unit into the dummy's free spot; bots field one too", () => {
        assert.equal(W.FREE_DUMMIES, 1);
        const dums = Object.values(cat).filter(c => c.pair).map(c => c.key), st = match("free", { mode: "dummies" }), p = me(st);
        const ks = [keyOf(2, 0), keyOf(2, 1), keyOf(2, 2), keyOf(2, 3), keyOf(3, 0)];
        p.level = 4; p.extra = 0; p.board = []; p.bench = Array(W.BENCH).fill(null);
        ks.forEach((k, i) => { p.bench[i] = { k, s: 1 }; }); p.bench[5] = { k: dums[0], s: 1 }; p.bench[6] = { k: dums[1], s: 1 };
        assert.equal(W.fieldMax(p), 4);
        for (let i = 0; i < 4; i++) W.planAction(cat, st, 0, { t: "move", from: "bench", i, to: "board", x: i, y: 0 });
        assert.equal(W.boardUsed(cat, p.board), 4, "4/4");
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "bench", i: 4, to: "board", x: 5, y: 0 }), /You can field 4 units/, "a 5th unit: no room");
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 5, to: "board", x: 5, y: 1 });
        assert.deepEqual([p.board.length, W.boardUsed(cat, p.board)], [5, 4], "…but the dummy goes on: 5 on the board, still 4/4");
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "bench", i: 6, to: "board", x: 6, y: 1 }), /You can field 4 units/, "a 2nd dummy takes a spot");
        assert.equal(W.boardUsed(cat, [...p.board, { k: dums[1], s: 1 }]), 5);
        assert.throws(() => W.planAction(cat, st, 0, { t: "move", from: "bench", i: 4, to: "board", x: 5, y: 1 }), /You can field 4 units/, "a unit swapped onto the dummy's square: no — that'd be 5 units");
        assert.ok(p.board.some(u => u.k === dums[0]) && p.bench[4].k === ks[4], "(nothing moved)");
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 4, to: "board", x: 0, y: 0 });
        assert.ok(p.board.some(u => u.k === ks[4]) && p.bench[4].k === ks[0], "a unit for a unit: fine");
        W.planAction(cat, st, 0, { t: "move", from: "bench", i: 6, to: "board", x: 5, y: 1 });
        assert.ok(p.board.some(u => u.k === dums[1]) && W.boardUsed(cat, p.board) === 4, "a dummy for the dummy: fine");
        // the server's check is the same move: a board over the limit never comes from a plan
        // 🤖 a bot fields its best units and a dummy on top
        const sb = match("freebot", { mode: "dummies" }), b = sb.players[1];
        b.level = 3; b.extra = 0; b.board = []; b.bench = Array(W.BENCH).fill(null);
        [keyOf(2, 0), keyOf(2, 1), keyOf(2, 2), keyOf(2, 3)].forEach((k, i) => { b.bench[i] = { k, s: 1 }; }); b.bench[4] = { k: dums[2], s: 1 }; b.bench[5] = { k: dums[3], s: 1 };
        W.botPlan(cat, sb, 1);
        const bd = b.board.filter(u => cat[u.k].dummy).length;
        assert.ok(W.boardUsed(cat, b.board) <= W.fieldMax(b) && bd >= 1 && b.board.length === W.fieldMax(b) + 1, `the bot: ${b.board.length} on the board (${bd} dummy) of ${W.fieldMax(b)}`);
    });
    test("☠️ Toxic Mist: from 15 s, every unit loses 3% of its HP a second, 1% more each second — a long fight ends sooner", () => {
        const f = W.fight(cat, long(), long(), "mist", true, null, "mist"), plain = W.fight(cat, long(), long(), "mist", true);
        assert.deepEqual(f.events.filter(e => e[1] === "mist"), [[W.MIST_AT, "mist"]]);
        const ps = f.events.filter(e => e[1] === "poison" && e[2] === 0);
        assert.ok(ps.length >= 3 && ps.every(e => e[0] >= W.MIST_AT && (e[0] - W.MIST_AT) % 10 === 0), "every second from 15 s");
        assert.equal(ps[0][3], Math.max(1, Math.round(f.start[0].hp * 0.03)), "3% first");
        assert.ok(ps[2][3] > ps[0][3], "…more each second");
        assert.ok(f.ticks < plain.ticks, `ends sooner: ${plain.ticks} → ${f.ticks}`);
        assert.ok(!plain.events.some(e => e[1] === "poison" || e[1] === "mist"), "no mist without the mode");
        assert.deepEqual(W.fight(cat, long(), long(), "mist", false, null, "mist"), W.fight(cat, long(), long(), "mist", false, null, "mist"), "the same fight, the same end");
    });
    test("🔥 Last Stand: the last unit up on a side (that had more than one) — once: harder, faster, 30% healed", () => {
        const A = [{ k: keyOf(1, 0), s: 1, x: 1, y: 0 }, { k: keyOf(1, 1), s: 1, x: 2, y: 0 }, { k: keyOf(1, 2), s: 1, x: 3, y: 0 }], B = [{ k: keyOf(4, 0), s: 2, x: 3, y: 0 }];
        const f = W.fight(cat, A, B, "st", true, null, "stand"), stands = f.events.filter(e => e[1] === "stand");
        assert.equal(stands.length, 1, "B started alone: only A's last one");
        const s0 = stands[0], i0 = f.events.indexOf(s0), id = s0[2];
        assert.equal(f.start.find(x => x.id === id).side, 0);
        const deadBefore = new Set(f.events.slice(0, i0).filter(e => e[1] === "die").map(e => e[2]));
        assert.equal(A.length - f.start.filter(x => x.side === 0 && deadBefore.has(x.id)).length, 1, "the last of its side");
        const hitsBy = (from, to) => f.events.filter(e => e[1] === "hit" && e[2] === id && e[6] === "a" && e[0] >= from && e[0] < to).map(e => e[4]);
        const before = hitsBy(0, s0[0]), after = hitsBy(s0[0] + 1, W.MAX_TICKS);
        if (before.length && after.length) assert.ok(Math.min(...after) > Math.max(...before), `harder: ${Math.max(...before)} → ${Math.min(...after)}`);
        assert.ok(!W.fight(cat, A, B, "st", true).events.some(e => e[1] === "stand"), "not without the mode");
    });
    test("🌀 Blink: every 5 s, one unit on each side teleports beside the enemy farthest from it", () => {
        const f = W.fight(cat, long(), [{ k: keyOf(2, 1), s: 3, x: 0, y: 3 }, { k: keyOf(1, 0), s: 3, x: 6, y: 3 }], "bl", true, null, "blink");
        const bl = f.events.filter(e => e[1] === "blink");
        assert.ok(bl.length >= 2 && bl.every(e => e[0] > 0 && e[0] % W.BLINK_EVERY === 0), JSON.stringify(bl.slice(0, 4)));
        bl.forEach(e => { const mv = f.events[f.events.indexOf(e) + 1]; assert.ok(mv[1] === "move" && mv[2] === e[2] && mv[5] === 1, "then a leap"); });
        assert.ok(!W.fight(cat, long(), long(), "bl", true).events.some(e => e[1] === "blink"));
    });
    test("🎲 a match played out in each mode: no errors, everyone placed — and the page replays every fight the same", () => {
        W.MODE_KEYS.forEach(mode => {
            const st = W.newMatch(cat, "all-" + mode, { mode, skill: 0.6 }), rk = st.rk;
            me(st).bot = { skill: 0.6, style: "Human" };
            let g = 0, checked = 0;
            while (!st.over && g++ < 40) { W.botPlan(cat, st, 0); const r = W.endRound(cat, st); r.results.slice(0, 1).forEach(x => { const f = W.fight(cat, x.boards[0], x.boards[1], x.seed, false, x.cmds, st.mode); assert.equal(f.winner, x.winner, mode); checked++; }); }
            assert.ok(st.over && checked > 0 && rk, mode);
            assert.deepEqual(st.players.map(p => p.place).sort(), [1, 2, 3, 4], mode);
        });
    });
});

describe("⚔️ on the server (api/games.js): it plays every round itself", () => {
    let db;
    const act = (body, token = "player-token") => call("games.js", { token, body });
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("publicProfiles/player1", { name: "Ezra" });
        state.db = db;
    });
    test("a new match: you (by your name) and 3 bots, and a 🎲 mode — the page never gets the seed; asked again, the same match", async () => {
        const r = await act({ action: "wbStart" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.match(r.body.runId, /^[0-9a-f]{24}$/);
        assert.equal(r.body.match.seed, undefined);
        assert.equal(r.body.match.players[0].name, "Ezra");
        assert.equal(r.body.match.players.length, 4);
        assert.ok(W.MODES[r.body.match.mode], "a mode: " + r.body.match.mode);
        assert.deepEqual([r.body.match.players[0].hp, r.body.match.players[0].maxHp], [W.COMMANDERS.rowan.hp, W.COMMANDERS.rowan.hp], "🧑 Rowan leads you: his ❤️");
        assert.equal(r.body.match.round, 1);
        assert.ok(r.body.match.rk && r.body.match.rk.length >= 16, "this round's key, for the shop after each buy");
        const doc = db._data.get("warbandRuns/" + r.body.runId);
        assert.ok(JSON.parse(doc.state).seed, "the seed stays here");
        const again = await act({ action: "wbStart" });
        assert.equal(again.body.runId, r.body.runId);
        assert.equal(again.body.resumed, true);
        const got = await act({ action: "wbGet" });
        assert.equal(got.body.runId, r.body.runId);
        const season = W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)), x = W.seasonPool(cat, season);
        assert.deepEqual([r.body.match.season, r.body.match.open, r.body.match.locked], [season, x.open, x.locked], "🔄 this month's troops (BUILD 11)");
    });
    test("a round: your moves replayed here, the same as the page worked out; then the round played", async () => {
        const start = await act({ action: "wbStart" });
        const page = start.body.match; // the page plans on its copy
        const moves = [{ t: "buy", i: 0 }, { t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 }, { t: "buy", i: 1 }, { t: "sell", from: "bench", i: 0 }];
        moves.forEach(a => W.planAction(cat, page, 0, a));
        const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: moves });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.match.round, 2);
        assert.equal(r.body.results.length, 2);
        const mine = r.body.results.find(x => x.a === 0 || x.b === 0);
        const myBoard = mine.a === 0 ? mine.boards[0] : mine.boards[1];
        assert.deepEqual(myBoard, page.players[0].board, "what you fielded is what the page had");
        // the page can replay its fight and see the same ending
        const replay = W.fight(cat, mine.boards[0], mine.boards[1], mine.seed, false, mine.cmds, r.body.match.mode);
        assert.equal(replay.winner, mine.winner);
        assert.ok(r.body.match.rk !== page.rk, "a new round, a new key");
        const seed = JSON.parse(db._data.get("warbandRuns/" + start.body.runId).state).seed;
        assert.ok(r.body.results.every(x => !x.seed.includes(seed)) && !JSON.stringify(r.body).includes(seed), "nothing sent gives the match's seed away");
        // the same round again: refused
        const twice = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [] });
        assert.equal(twice.status, 409);
    });
    test("🎯 challenges on the server: a step reached as the round's played, then its 🎁 reward picked — a move the server takes", async () => {
        const start = await act({ action: "wbStart" }), id = start.body.runId;
        assert.equal(start.body.match.ch, 1, "the page sees they're on");
        const doc = db._data.get("warbandRuns/" + id), st0 = JSON.parse(doc.state);
        st0.players[0].cmd = { k: "tobb", lv: 1 }; st0.players[0].hp = 999; st0.players[0].mg = W.chOf("tobb").steps[0]; // (⭐ merges made: 🪙 Tobb's step 1)
        db._data.set("warbandRuns/" + id, { ...doc, state: JSON.stringify(st0) });
        let r = await act({ action: "wbRound", runId: id, round: 1, actions: [] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const p = r.body.match.players[0];
        assert.deepEqual([p.cq, p.cs], [W.chOf("tobb").steps[0], 1]);
        assert.deepEqual([p.offer.ch, p.offer.step, p.offer.list.length], [1, 1, 3]);
        const it = p.offer.list[0].it;
        r = await act({ action: "wbRound", runId: id, round: 2, actions: [{ t: "pick", i: 0 }] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const saved = JSON.parse(db._data.get("warbandRuns/" + id).state).players[0];
        assert.ok(saved.items.includes(it), "🎒 the piece picked is in your bag");
        assert.ok(!saved.offer || saved.offer.step !== 1, "and that reward's gone");
        // a pick with nothing to pick: refused
        const st2 = JSON.parse(db._data.get("warbandRuns/" + id).state); st2.players[0].offer = null; st2.players[0].later = [];
        db._data.set("warbandRuns/" + id, { ...db._data.get("warbandRuns/" + id), state: JSON.stringify(st2) });
        r = await act({ action: "wbRound", runId: id, round: r.body.match.round, actions: [{ t: "pick", i: 0 }] });
        assert.equal(r.status, 400);
    });
    test("🔒 lock and 🔄 refresh: gone (BUILD 8) — an old page's move is refused, saying why", async () => {
        const start = await act({ action: "wbStart" });
        for (const t of ["lock", "reroll"]) {
            const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [{ t }] });
            assert.equal(r.status, 400, t); assert.match(r.body.error, /changes with every buy now — buy and sell to see new units/);
        }
    });
    test("🏕️ a rest stage on the server: round 3 against the camp, then 🎁 pick a reward and 🎒 put it on a unit — moves the server takes", async () => {
        const start = await act({ action: "wbStart" }), id = start.body.runId;
        const doc = db._data.get("warbandRuns/" + id), st0 = JSON.parse(doc.state); st0.players[0].hp = 999; // (fielding nobody till round 5: kept in)
        db._data.set("warbandRuns/" + id, { ...doc, state: JSON.stringify(st0) });
        let r = await act({ action: "wbRound", runId: id, round: 1, actions: [{ t: "buy", i: 0 }] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        r = await act({ action: "wbRound", runId: id, round: 2, actions: [] });
        assert.equal(r.body.match.rest, true, "round 3: a rest stage");
        assert.ok(r.body.match.camp && r.body.match.camp.board.length >= 3, "its camp, to see before you fight");
        r = await act({ action: "wbRound", runId: id, round: 3, actions: [] });
        const mine = r.body.results.find(x => x.a === 0);
        assert.ok(mine.camp && mine.b === -1 && mine.dmg[0] === 0);
        const p = r.body.match.players[0];
        assert.equal(p.offer.list[0].t, "item");
        const at = p.bench.findIndex(Boolean) >= 0 ? { from: "bench", i: p.bench.findIndex(Boolean) } : { from: "board", i: 0 };
        const n = (p.items || []).length; // (picked, it goes to the end of the bag — 🎒 Armory may have put some there already)
        r = await act({ action: "wbRound", runId: id, round: 4, actions: [{ t: "pick", i: 0, junk: 1 }, { t: "equip", n, ...at }] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const q = r.body.match.players[0], u = (at.from === "bench" ? q.bench : q.board)[at.i] || q.board.concat(q.bench.filter(Boolean)).find(x => x.it);
        assert.equal(u && u.it, p.offer.list[0].it, "wearing it");
        assert.equal(q.offer, null);
        const bad = await act({ action: "wbRound", runId: id, round: 5, actions: [{ t: "equip", n: 99, from: "bench", i: 0 }] });
        assert.equal(bad.status, 400, "nothing there in the bag: refused");
    });
    test("a move that isn't allowed refuses the whole round (nothing changes)", async () => {
        const start = await act({ action: "wbStart" });
        const before = db._data.get("warbandRuns/" + start.body.runId).state;
        for (const actions of [Array(13).fill({ t: "buy", i: 0 }), [{ t: "xp" }, { t: "xp" }, { t: "xp" }, { t: "xp" }], [{ t: "sell", from: "bench", i: 0 }], [{ t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 }]]) {
            const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions });
            assert.equal(r.status, 400, JSON.stringify(actions));
            assert.match(r.body.error, /^Move \d+:/);
        }
        for (const actions of [[{ t: "steal" }], "buy", [null], Array(401).fill({ t: "reroll" })]) {
            const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions });
            assert.equal(r.status, 400);
            if (Array.isArray(actions) && actions.length > 400) assert.match(r.body.error, /Too many moves/);
        }
        assert.equal(db._data.get("warbandRuns/" + start.body.runId).state, before);
    });
    test("a match from before an update isn't carried on: a new one starts", async () => {
        const start = await act({ action: "wbStart" });
        const doc = db._data.get("warbandRuns/" + start.body.runId), old = JSON.parse(doc.state);
        old.v = 1; db._data.set("warbandRuns/" + start.body.runId, { ...doc, state: JSON.stringify(old) });
        assert.equal((await act({ action: "wbGet" })).body.match, null);
        assert.equal((await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [] })).status, 409);
        const fresh = await act({ action: "wbStart" });
        assert.notEqual(fresh.body.runId, start.body.runId);
        assert.equal(fresh.body.match.v, W.VERSION);
        const gone = db._data.get("warbandRuns/" + start.body.runId);
        assert.deepEqual([gone.over, gone.outdated, gone.place], [true, true, null], "ended, unplaced (not last)");
    });
    // 🎁 rewards
    const inv = () => db._data.get("inventories/player1") || {}, wallet = () => db._data.get("tokenWallets/player1") || {};
    async function playOut(start) { let r, round = start.body.match.round; do { r = await act({ action: "wbRound", runId: start.body.runId, round, actions: [] }); round = r.body.match && r.body.match.round; } while (r.status === 200 && !r.body.over); return r; }
    // a match you're about to win: one rival left, with nobody on its board, and you've a strong one
    function winNext(runId) {
        const doc = db._data.get("warbandRuns/" + runId), st = JSON.parse(doc.state);
        st.players.forEach((p, i) => { if (i > 1) { p.alive = false; p.place = W.PLAYERS + 2 - i; p.board = []; } });
        st.players[1].hp = 1; st.players[1].board = []; st.players[1].bench = Array(W.BENCH).fill(null);
        st.players[0].board = [{ k: "dragonRider", s: 3, x: 3, y: 0 }];
        st.pairs = [[0, 1, false]];
        db._data.set("warbandRuns/" + runId, { ...doc, state: JSON.stringify(st) });
    }
    test("🎁 what each place pays", () => {
        assert.deepEqual(W.rewardFor(1), { tokens: 1, stardust: 250, hearts: 0, draws: 1 });
        assert.deepEqual(W.rewardFor(2), { tokens: 1, stardust: 150, hearts: 0, draws: 0 });
        assert.deepEqual(W.rewardFor(3), { tokens: 0, stardust: 80, hearts: 2, draws: 0 });
        assert.deepEqual(W.rewardFor(4), { tokens: 0, stardust: 40, hearts: 0, draws: 0 });
        assert.deepEqual(Object.keys(W.REWARDS), ["1", "2", "3", "4"], "4 places");
        assert.equal(W.rewardText(W.rewardFor(1)), "🪙 1 · ✨ 250 · 🧰 1 chest draw");
        for (let p = 1; p < 4; p++) assert.ok(W.rewardFor(p).stardust >= W.rewardFor(p + 1).stardust, "a better place never pays less");
    });
    test("🎁 no limit a day — the first 3 pay it all, then 10% less a match, never under 20%; your tier multiplies it (×1 … ×2)", () => {
        assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 50].map(W.payPct), [100, 100, 100, 90, 80, 70, 60, 50, 40, 30, 20, 20, 20]);
        assert.deepEqual(W.TIER_PAY, [100, 120, 140, 160, 180, 200], "Bronze ×1, Silver ×1.2, Gold ×1.4, Platinum ×1.6, Diamond ×1.8, Champion ×2");
        assert.equal(W.TIER_PAY.length, W.TIERS.length);
        assert.deepEqual(W.rewardFor(1, 2, 0), W.rewardFor(1), "the 3rd match today: all of it");
        assert.deepEqual(W.rewardFor(1, 3, 0), { tokens: 0, stardust: 225, hearts: 0, draws: 0 }, "the 4th: 90% (🪙 and 🧰 rounded down)");
        assert.deepEqual(W.rewardFor(4, 99, 0), { tokens: 0, stardust: 8, hearts: 0, draws: 0 }, "the 100th: still 20%");
        assert.deepEqual(W.rewardFor(1, 0, 5), { tokens: 2, stardust: 500, hearts: 0, draws: 2 }, "👑 Champion: double");
        assert.deepEqual(W.rewardFor(3, 4, 2), { tokens: 0, stardust: 90, hearts: 2, draws: 0 }, "🥇 Gold, 5th match: 80 × 80% × 1.4");
        for (let n = 0; n < 15; n++) for (let t = 0; t < 6; t++) {
            const r = W.rewardFor(1, n, t);
            assert.ok(r.stardust > 0, "every match pays something");
            if (n) assert.ok(r.stardust <= W.rewardFor(1, n - 1, t).stardust, "never more than the match before");
            if (t) assert.ok(r.stardust >= W.rewardFor(1, n, t - 1).stardust, "a higher tier never pays less");
        }
        assert.equal(W.payPct(-3), 100); assert.equal(W.tierPay(99), 200); assert.equal(W.tierPay("x"), 100);
    });
    test("🏆 trophies: by place (+40 / +20 / −10 / −20; harder from 🏆 1,000, every 500), a season a month — a new one starts everyone at 0 (no season prize: the 🛣️ Glory Road instead)", () => {
        assert.deepEqual(W.RANK_POINTS, [40, 20, -10, -20]);
        assert.deepEqual([[1, 0], [1, 999], [1, 1000], [1, 1499], [1, 1500], [2, 1000], [3, 1000], [4, 999], [4, 1000], [4, 1600]].map(([pl, rp]) => W.rankPoints(pl, rp)), [40, 40, 35, 35, 30, 15, -15, -20, -25, -30], "from 🏆 1,000: a win 5 less and a loss 5 more, every 500");
        assert.deepEqual([W.rankPoints(1, 99999), W.rankPoints(2, 99999), W.rankPoints(4, 99999), W.rankPoints(9, 0), W.rankPoints(1, "x")], [20, 10, -40, -20, 40], "never under half a win, never over twice a loss");
        assert.deepEqual(W.TIERS.map(t => t.at), [0, 200, 450, 750, 1100, 1500], "(kept by trophy count: the bots' skill and the pay ×)");
        for (let i = 1; i < W.TIERS.length; i++) assert.ok(W.TIERS[i].skill > W.TIERS[i - 1].skill, "more trophies, sharper bots");
        assert.deepEqual([W.tierOf(0), W.tierOf(199), W.tierOf(200), W.tierOf(1499), W.tierOf(1500), W.tierOf(-5), W.tierOf("x")], [0, 0, 1, 4, 5, 0, 0]);
        assert.equal(W.seasonOf("2026-12-31"), "2026-12");
        let r = W.rankFor(null, "2026-12").rank; [1, 1, 1, 1, 1].forEach(pl => { r = W.rankAfter(r, pl); });
        assert.deepEqual(r, { season: "2026-12", rp: 200, best: 1, top: 200, played: 5 });
        r = W.rankAfter(r, 4); assert.deepEqual(r, { season: "2026-12", rp: 180, best: 1, top: 200, played: 6 }, "dropping back keeps the best reached, and the most trophies");
        const hi = W.rankAfter({ season: "2026-12", rp: 1600, best: 5, top: 1600, played: 9 }, 1); assert.equal(hi.rp, 1630, "🏆 1,600: 1st is +30");
        assert.deepEqual(W.rankFor({ season: "junk", rp: 5000 }, "2026-12").rank, { season: "2026-12", rp: 0, best: 0, top: 0, played: 0 }, "a saved rank that makes no sense starts again");
        assert.deepEqual(W.rankFor({ season: "2026-12", rp: 1e9, best: 99, played: -3 }, "2026-12").rank, { season: "2026-12", rp: 99999, best: 5, top: 99999, played: 0 });
        assert.deepEqual(W.rankFor({ season: "2027-01", rp: 300, best: 1, played: 2 }, "2026-12").ended, null, "a clock that's behind: no new season");
        assert.deepEqual(W.rankFor({ season: "2026-11", rp: 1200, best: 4, top: 1350, played: 6 }, "2026-12"),
            { rank: { season: "2026-12", rp: 0, best: 0, top: 0, played: 0 }, ended: { season: "2026-11", best: 4, top: 1350, rp: 1200, played: 6 } }, "a new month: back to 0");
        ["SEASON_PRIZES", "seasonPrize", "rankStars", "seasonStartRp"].forEach(k => assert.equal(W[k], undefined, k + " is gone"));
    });
    test("🎁 a match ends: its place's reward is paid, there and then — 1st: 🪙 (earned), ✨ and a 🧰 chest draw", async () => {
        db._data.set("tokenWallets/player1", { balance: 5, lifetimeEarned: 1 });
        db._data.set("inventories/player1", { stardust: 100, freeDraws: 0, hearts: 2 });
        const start = await act({ action: "wbStart" });
        assert.equal(start.body.today, 0, "no matches today yet");
        winNext(start.body.runId);
        const r = await act({ action: "wbRound", runId: start.body.runId, round: start.body.match.round, actions: [] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.over, r.body.place], [true, 1]);
        assert.deepEqual(r.body.reward, W.rewardFor(1));
        assert.deepEqual([r.body.today, r.body.pay], [1, { pct: 100, tier: 0, tierPct: 100 }]);
        assert.deepEqual([wallet().balance, wallet().lifetimeEarned], [6, 2], "🪙 1 into the wallet, counted as earned");
        assert.deepEqual([inv().stardust, inv().freeDraws, inv().hearts], [350, 1, 2]);
        assert.deepEqual(db._data.get("warbandRuns/" + start.body.runId).reward, W.rewardFor(1));
        // the same match can't be paid again
        assert.equal((await act({ action: "wbRound", runId: start.body.runId, round: r.body.match.round, actions: [] })).status, 409);
        assert.equal(inv().stardust, 350);
    });
    test("🎁 every match pays — less after the day's first 3; starting again mid-match counts as one (and pays nothing); a new day, full pay again", async () => {
        const realNow = Date.now;
        try {
            Date.now = () => Date.UTC(2026, 11, 2, 4); // a Wednesday, noon in Singapore
            // (fielding nobody: last — 4th, ✨ 40; now and then 3rd, when a bot falls in the same round: 1 in 40)
            const last = (m) => assert.ok(m.body.place >= W.PLAYERS - 1, "fielding nobody: " + m.body.place);
            let paid = 0;
            const m1 = await playOut(await act({ action: "wbStart" }));
            last(m1); paid += W.rewardFor(m1.body.place).stardust;
            assert.deepEqual([m1.body.reward, m1.body.today], [W.rewardFor(m1.body.place), 1]);
            assert.equal(inv().stardust, paid);
            // starting again mid-match: given up, 4th, nothing paid, but it counts
            await act({ action: "wbStart" });
            const again = await act({ action: "wbStart", fresh: true });
            assert.equal(again.body.today, 2, "the one given up counts");
            assert.equal(inv().stardust, paid, "…and paid nothing");
            const m3 = await playOut(again);
            last(m3); paid += W.rewardFor(m3.body.place).stardust;
            assert.deepEqual([m3.body.reward, m3.body.today, m3.body.pay.pct], [W.rewardFor(m3.body.place), 3, 100], "the 3rd: still all of it");
            assert.equal(inv().stardust, paid);
            const m4 = await playOut(await act({ action: "wbStart" }));
            last(m4); paid += W.rewardFor(m4.body.place, 3).stardust;
            assert.deepEqual([m4.body.over, m4.body.reward, m4.body.today, m4.body.pay.pct], [true, W.rewardFor(m4.body.place, 3), 4, 90], "the 4th: paid — 90%");
            if (m4.body.place === 4) assert.deepEqual(m4.body.reward, { tokens: 0, stardust: 36, hearts: 0, draws: 0 });
            assert.equal(inv().stardust, paid);
            for (let n = 5; n <= 12; n++) {
                const m = await playOut(await act({ action: "wbStart" }));
                last(m); paid += m.body.reward.stardust;
                assert.deepEqual([m.body.today, m.body.pay.pct, m.body.reward.stardust], [n, W.payPct(n - 1), Math.round(W.REWARDS[m.body.place].stardust * W.payPct(n - 1) / 100)], "match " + n);
            }
            assert.equal(inv().stardust, paid, "…down to 20%, and no lower");
            assert.deepEqual([W.payPct(10), W.payPct(11)], [20, 20]);
            assert.equal((await act({ action: "wbGet" })).body.today, 12);
            // the next day
            Date.now = () => Date.UTC(2026, 11, 3, 4);
            assert.equal((await act({ action: "wbGet" })).body.today, 0, "a new day");
            const before = inv().stardust, m5 = await playOut(await act({ action: "wbStart" }));
            last(m5);
            assert.deepEqual([m5.body.reward, m5.body.pay.pct], [W.rewardFor(m5.body.place), 100]);
            assert.equal(inv().stardust, before + W.rewardFor(m5.body.place).stardust);
        } finally { Date.now = realNow; }
    });
    test("🎁 your tier multiplies it: 💎 Diamond's 1st is ×1.8", async () => {
        db._data.set("tokenWallets/player1", { balance: 0, lifetimeEarned: 0 });
        db._data.set("inventories/player1", { stardust: 0, freeDraws: 0, hearts: 0 });
        const season = W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10));
        db._data.set("warbandPlayers/player1", { rank: { season, rp: 1200, best: 4, played: 3 } });
        const start = await act({ action: "wbStart" });
        winNext(start.body.runId);
        const r = await act({ action: "wbRound", runId: start.body.runId, round: start.body.match.round, actions: [] });
        assert.deepEqual([r.body.place, r.body.reward, r.body.pay], [1, { tokens: 1, stardust: 450, hearts: 0, draws: 1 }, { pct: 100, tier: 4, tierPct: 180 }]);
        assert.deepEqual([wallet().balance, inv().stardust, inv().freeDraws], [1, 450, 1]);
    });
    test("🏆 the season's board: the top players this month by RP, your place — older seasons and Casual-only players left out, no uids", async () => {
        const season = W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10));
        const P = (rp, played, name, s = season) => ({ name, rank: { season: s, rp, best: W.tierOf(rp), played }, updatedAt: 1 });
        db._data.set("warbandPlayers/a", P(900, 12, "Ana"));
        db._data.set("warbandPlayers/b", P(1600, 30, "Bo"));
        db._data.set("warbandPlayers/c", P(5000, 40, "Old Champ", "2020-01"));
        db._data.set("warbandPlayers/d", { name: "Casual Dee", active: null });
        db._data.set("warbandPlayers/e", P(900, 8, ""));
        db._data.set("publicProfiles/e", { name: "Eve" });
        db._data.set("warbandPlayers/player1", P(260, 6, "Me"));
        const r = await act({ action: "wbBoard" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.top.map(x => [x.place, x.name, x.rp, x.tier, x.played, !!x.me]), [[1, "Bo", 1600, 5, 30, false], [2, "Eve", 900, 3, 8, false], [3, "Ana", 900, 3, 12, false], [4, "Me", 260, 1, 6, true]],
            "by RP (a tie: fewer matches first); last month's champion and a Casual-only player aren't on it; a name from the profile if none was saved");
        assert.equal(r.body.you.place, 4);
        assert.equal(r.body.you.rank.rp, 260);
        assert.ok(!JSON.stringify(r.body).includes('"uid"'), "no uids");
        assert.equal((await act({ action: "wbBoard" }, null)).status, 401, "signed in only");
    });
    test("📖 no match: the units still come (for the troop book)", async () => {
        const g = await act({ action: "wbGet" });
        assert.deepEqual([g.body.match, Object.values(g.body.cat).filter(c => !c.dummy).length, Object.values(g.body.cat).filter(c => c.dummy).length], [null, 75, Object.keys(W.TRAITS).length + W.DUMMY_F.length * W.DUMMY_C.length], "the 75, and 🎯 the dummies (every faction + class, and the old one-bonus kind)");
    });
    test("🏆 a match started saves your name, for the board", async () => {
        db._data.set("publicProfiles/player1", { name: "Zed" });
        await act({ action: "wbStart" });
        assert.equal(player().name, "Zed");
    });
    // 🏆 ranks
    const player = () => db._data.get("warbandPlayers/player1") || {};
    const at = (y, m, d) => Date.UTC(y, m - 1, d, 4); // (noon in Singapore)
    async function withClock(ms, fn) { const realNow = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = realNow; } }
    test("🏆 your trophies: 0 this season to start — ⚔️ practice keeps them; a 🏆 trophy match moves them by your place", async () => {
        await withClock(at(2026, 12, 11), async () => {
            const g = await act({ action: "wbGet" });
            assert.deepEqual(g.body.rank, { season: "2026-12", rp: 0, best: 0, top: 0, played: 0 });
            const casual = await act({ action: "wbStart" });
            assert.equal(casual.body.ranked, false); assert.equal(db._data.get("warbandRuns/" + casual.body.runId).ranked, false);
            winNext(casual.body.runId);
            const c = await act({ action: "wbRound", runId: casual.body.runId, round: casual.body.match.round, actions: [] });
            assert.deepEqual([c.body.place, c.body.rankResult], [1, undefined], "practice: 1st, and no trophies");
            assert.deepEqual(player().rank, { season: "2026-12", rp: 0, best: 0, top: 0, played: 0 });
            const ranked = await act({ action: "wbStart", ranked: true });
            assert.equal(ranked.body.ranked, true); assert.equal(db._data.get("warbandRuns/" + ranked.body.runId).ranked, true);
            assert.equal((await act({ action: "wbGet" })).body.ranked, true, "carried on later, it's still a trophy match");
            winNext(ranked.body.runId);
            const r = await act({ action: "wbRound", runId: ranked.body.runId, round: ranked.body.match.round, actions: [] });
            assert.equal(r.body.place, 1);
            assert.deepEqual(r.body.rankResult, { before: 0, rank: { season: "2026-12", rp: 40, best: 0, top: 40, played: 1 }, change: 40 });
            assert.deepEqual(player().rank, { season: "2026-12", rp: 40, best: 0, top: 40, played: 1 });
            assert.deepEqual([player().last.ranked, player().last.rp], [true, 40]);
            assert.deepEqual(r.body.reward, W.rewardFor(1), "…and the day's reward, the same as practice");
        });
    });
    test("🏆 the bots in a trophy match are as sharp as your trophies (1,600: about 0.92), their 👑 commanders level 10; practice: about 0.3, at your commander's level", async () => {
        db._data.set("warbandPlayers/player1", { rank: { season: W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)), rp: 1600, best: 5, played: 9 } });
        const bots = (runId) => JSON.parse(db._data.get("warbandRuns/" + runId).state).players.slice(1);
        const ranked = await act({ action: "wbStart", ranked: true });
        bots(ranked.body.runId).forEach(p => { assert.ok(Math.abs(p.bot.skill - 0.92) <= 0.151, `trophy match: ${p.bot.skill}`); assert.equal(p.cmd.lv, 10); assert.ok(W.COMMANDERS[p.cmd.k].trait === p.bot.style || W.BOT_POWERS.includes(p.cmd.k), "the commander of its style, or one with a power"); });
        const casual = await act({ action: "wbStart", fresh: true });
        bots(casual.body.runId).forEach(p => { assert.ok(Math.abs(p.bot.skill - 0.3) <= 0.151, `practice: ${p.bot.skill}`); assert.equal(p.cmd.lv, 1, "as yours"); });
        assert.equal(player().rank.rp, 1570, "giving up the trophy match (to start again) cost 4th's 30 (20, and 10 more at 🏆 1,600)");
    });
    test("🏆 giving up a trophy match is 4th (last) for your trophies too; never below 0", async () => {
        await withClock(at(2026, 12, 11), async () => {
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 20, best: 0, played: 3 } });
            await act({ action: "wbStart", ranked: true });
            await act({ action: "wbStart", ranked: true, fresh: true });
            assert.deepEqual(player().rank, { season: "2026-12", rp: 0, best: 0, top: 20, played: 4 });
        });
    });
    test("🏆 a new month: everyone back to 0 — and the 🛣️ Glory Road rewards you'd reached but not claimed are given, once", async () => {
        db._data.set("tokenWallets/player1", { balance: 5, lifetimeEarned: 1 });
        db._data.set("inventories/player1", { stardust: 100, hearts: 0 });
        db._data.set("warbandPlayers/player1", { rank: { season: "2026-11", rp: 1200, best: 4, top: 1250, played: 6 }, road: { season: "2026-11", got: [25, 50, 100] }, medals: 10 });
        await withClock(at(2026, 12, 1), async () => {
            const g = await act({ action: "wbGet" });
            assert.deepEqual(g.body.rank, { season: "2026-12", rp: 0, best: 0, top: 0, played: 0 }, "everyone starts again at 0");
            assert.deepEqual([g.body.seasonEnded.season, g.body.seasonEnded.top, g.body.seasonEnded.played], ["2026-11", 1250, 6]);
            assert.match(g.body.seasonEnded.road, /👑 Archmage Veyla/);
            // reached by 1,250 and not claimed: 150 … 1,200 (25, 50 and 100 were) — 🪙 1 + 2, ✨ 300, 💗 5, four commanders, 🎖️ 1,050 + chests'
            assert.deepEqual([wallet().balance, wallet().lifetimeEarned, inv().stardust, inv().hearts], [8, 4, 400, 5], "🪙 3 (earned), ✨ 300, 💗 5");
            assert.deepEqual(["veyla", "brannoc", "kazrek", "abbess"].map(k => !!player().cmds[k]), [true, true, true, true], "the road's commanders up to 1,200 (Seraph Ilun's at 1,500 — only a chest could have brought it)");
            assert.ok(player().medals >= 10 + 1050 + 40 + 100 + 100 + 250, `🎖️ ${player().medals}`);
            assert.deepEqual(player().road, { season: "2026-12", got: [] }, "the road starts again");
            assert.equal(player().lastSeason.season, "2026-11");
            const again = await act({ action: "wbGet" });
            assert.equal(again.body.seasonEnded, undefined); assert.equal(again.body.lastSeason.season, "2026-11", "…said again, not given again");
            assert.deepEqual([wallet().balance, inv().stardust], [8, 400]);
        });
    });
    test("🏆 a trophy match that ends in the new month: the old road's leftovers first, then it counts in the new season", async () => {
        let start;
        await withClock(at(2026, 12, 31), async () => {
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 120, best: 0, played: 9 } });
            start = await act({ action: "wbStart", ranked: true });
        });
        await withClock(at(2027, 1, 1), async () => {
            winNext(start.body.runId);
            const r = await act({ action: "wbRound", runId: start.body.runId, round: start.body.match.round, actions: [] });
            assert.deepEqual([r.body.rankResult.ended.season, r.body.rankResult.ended.top], ["2026-12", 120]);
            assert.deepEqual(r.body.rankResult.rank, { season: "2027-01", rp: 40, best: 0, top: 40, played: 1 }, "0, then +40 for 1st");
            assert.equal(inv().stardust, 150 + 250, "the road's ✨ 150 (at 🏆 100) — and 1st place's ✨ 250");
            assert.deepEqual(player().road, { season: "2027-01", got: [] });
        });
    });
    // 🎖️ 📦 👑 on the server
    test("🎖️ a match pays medals by your place, and 1st or 2nd a chest (1st: 🗃️ a War Chest), opened there and then — 4 a day", async () => {
        await withClock(at(2026, 12, 11), async () => {
            const s = await act({ action: "wbStart" });
            winNext(s.body.runId);
            const r = await act({ action: "wbRound", runId: s.body.runId, round: s.body.match.round, actions: [] });
            assert.deepEqual([r.body.place, r.body.got.chests, r.body.chests], [1, ["war"], 1]);
            assert.ok(r.body.got.medals >= 60 + W.CHESTS.war.lo && r.body.got.medals <= 60 + W.CHESTS.war.hi, `🎖️ ${r.body.got.medals}`);
            const sh = Object.values(r.body.got.shards).reduce((t, n) => t + n, 0);
            assert.equal(sh + (r.body.got.cmds.length ? 0 : 0), W.CHESTS.war.shards, "its 15 shards, to your commanders");
            assert.deepEqual([player().medals, r.body.meta.medals], [r.body.got.medals, r.body.got.medals]);
            Object.keys(r.body.got.shards).forEach(k => assert.equal(player().cmds[k].sh, r.body.got.shards[k]));
            assert.equal(db._data.get(`warbandDays/player1_2026-12-11`).chests, 1);
            assert.match(player().last.got, /🗃️ War Chest/);
            // the day's 4 chests won already: medals only
            db._data.set("warbandDays/player1_2026-12-11", { ...db._data.get("warbandDays/player1_2026-12-11"), chests: 4 });
            const s2 = await act({ action: "wbStart" });
            winNext(s2.body.runId);
            const before = player().medals, r2 = await act({ action: "wbRound", runId: s2.body.runId, round: s2.body.match.round, actions: [] });
            assert.deepEqual([r2.body.place, r2.body.got.chests, r2.body.got.medals], [1, [], 60], "no chest — 🎖️ 60 (the day's 2nd match: all of it)");
            assert.equal(player().medals, before + 60);
            // last (4th — now and then 3rd): 🎖️ 10 (20), no chest
            const m = await playOut(await act({ action: "wbStart" }));
            assert.ok(m.body.place >= W.PLAYERS - 1);
            assert.deepEqual([m.body.got.medals, m.body.got.chests], [W.MEDALS[m.body.place], []]);
        });
    });
    test("👑 a match: you lead with the commander you picked, at its level (another of yours if you ask; one you haven't got: no)", async () => {
        db._data.set("warbandPlayers/player1", { cmds: { rowan: { lv: 3, sh: 0 }, elowen: { lv: 1, sh: 0 }, kazrek: { lv: 7, sh: 2 } }, pick: "kazrek" });
        const s = await act({ action: "wbStart" });
        assert.deepEqual(s.body.match.players[0].cmd, { k: "kazrek", lv: 7 });
        assert.equal(s.body.meta.pick, "kazrek");
        const s2 = await act({ action: "wbStart", fresh: true, cmd: "rowan" });
        assert.deepEqual(s2.body.match.players[0].cmd, { k: "rowan", lv: 3 });
        assert.equal(s2.body.match.players[0].gold, W.START_GOLD + W.COMMANDERS.rowan.vals[2], "💰 War Chest at level 3");
        assert.equal(player().pick, "rowan", "…and kept as your pick");
        const s3 = await act({ action: "wbStart", fresh: true, cmd: "ilun" });
        assert.deepEqual(s3.body.match.players[0].cmd, { k: "rowan", lv: 3 }, "Seraph Ilun isn't yours: your pick instead");
    });
    test("👑 wbCmd: pick one of yours — not one you haven't got, nor a made-up one; signed in only", async () => {
        let r = await act({ action: "wbCmd", k: "elowen" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.meta.pick, player().pick], ["elowen", "elowen"]);
        assert.deepEqual(Object.keys(player().cmds).sort(), ["elowen", "rowan"], "you start with two");
        assert.equal((await act({ action: "wbCmd", k: "veyla" })).status, 400);
        assert.equal((await act({ action: "wbCmd", k: "__proto__" })).status, 400);
        assert.equal((await act({ action: "wbCmd" })).status, 400);
        assert.equal((await call("games.js", { body: { action: "wbCmd", k: "rowan" } })).status, 401);
        assert.equal(player().pick, "elowen");
    });
    test("👑 wbUpgrade: a level up for its shards and 🎖️ medals — not without enough, not past the top", async () => {
        db._data.set("warbandPlayers/player1", { medals: 120, cmds: { rowan: { lv: 1, sh: 3 } } });
        let r = await act({ action: "wbUpgrade", k: "rowan" });
        assert.deepEqual([r.status, r.body.error], [400, "It needs 4 shards (you have 3)."]);
        db._data.set("warbandPlayers/player1", { medals: 40, cmds: { rowan: { lv: 1, sh: 9 } } });
        r = await act({ action: "wbUpgrade", k: "rowan" });
        assert.deepEqual([r.status, r.body.error], [400, "It needs 🎖️ 50 medals (you have 40)."]);
        db._data.set("warbandPlayers/player1", { medals: 160, cmds: { rowan: { lv: 1, sh: 13 } } });
        r = await act({ action: "wbUpgrade", k: "rowan" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.level, player().cmds.rowan, player().medals], [2, { lv: 2, sh: 9 }, 110], "4 shards and 🎖️ 50 spent");
        r = await act({ action: "wbUpgrade", k: "rowan" });
        assert.deepEqual([r.body.level, player().cmds.rowan, player().medals], [3, { lv: 3, sh: 1 }, 10], "8 shards and 🎖️ 100");
        assert.equal((await act({ action: "wbUpgrade", k: "veyla" })).status, 400, "not yours");
        db._data.set("warbandPlayers/player1", { medals: 99999, cmds: { rowan: { lv: 10, sh: 999 } } });
        assert.deepEqual([(await act({ action: "wbUpgrade", k: "rowan" })).body.error, player().cmds.rowan.lv], ["It's at the top level.", 10]);
    });
    test("🛣️ wbRoad: claim a reward you've reached — once; one you haven't, no; 'all' claims every one ready (✨💗🪙 to your wallet, 👑 to your commanders)", async () => {
        await withClock(at(2026, 12, 11), async () => {
            db._data.set("tokenWallets/player1", { balance: 0, lifetimeEarned: 0 });
            db._data.set("inventories/player1", { stardust: 0, hearts: 0 });
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 180, best: 0, top: 230, played: 9 } });
            assert.equal((await act({ action: "wbRoad", at: 250 })).status, 409, "🏆 250: not reached (your best is 230)");
            assert.equal((await act({ action: "wbRoad", at: 7 })).status, 400, "no such reward");
            let r = await act({ action: "wbRoad", at: 100 });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual([r.body.claimed, r.body.got.stardust, inv().stardust], [[100], 150, 150]);
            assert.equal((await act({ action: "wbRoad", at: 100 })).status, 409, "claimed already");
            r = await act({ action: "wbRoad", at: 200 });
            assert.deepEqual([r.body.got.cmds, !!player().cmds.veyla], [["veyla"], true], "👑 Archmage Veyla is yours");
            r = await act({ action: "wbRoad", all: true });
            assert.deepEqual(r.body.claimed, [25, 50, 125, 150], "everything else reached (by your best: 230)");
            assert.ok(r.body.got.cmds.includes("tobb"), "…🪙 Merchant Tobb too (and maybe one from the 📦 chest) — " + r.body.got.cmds);
            assert.ok(r.body.got.medals >= 100 + 150 + W.CHESTS.crate.lo);
            assert.deepEqual(player().road, { season: "2026-12", got: [100, 200, 25, 50, 125, 150] });
            assert.equal((await act({ action: "wbRoad", all: true })).status, 409, "nothing left to claim");
            // 👑 a commander you have already: its shards
            db._data.set("warbandPlayers/player1", { ...player(), rank: { season: "2026-12", rp: 500, best: 2, top: 500, played: 20 }, cmds: { ...player().cmds, brannoc: { lv: 1, sh: 0 } } });
            r = await act({ action: "wbRoad", at: 450 });
            assert.deepEqual([r.body.got.cmds, r.body.got.shards.brannoc, player().cmds.brannoc.sh], [[], W.CMD_DUPE, W.CMD_DUPE]);
            r = await act({ action: "wbRoad", at: 500 });
            assert.deepEqual([wallet().balance, wallet().lifetimeEarned], [1, 1], "🪙 1, counted as earned");
            assert.equal((await call("games.js", { body: { action: "wbRoad", all: true } })).status, 401);
        });
    });
    test("🏳️ forfeit: 4th (last), nothing paid, one of today's matches; 🏆 ranked: 4th's trophies — once, and only your own", async () => {
        await withClock(at(2026, 12, 11), async () => {
            db._data.set("tokenWallets/player1", { balance: 0, lifetimeEarned: 0 });
            db._data.set("inventories/player1", { stardust: 0, freeDraws: 0, hearts: 0 });
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 500, best: 2, played: 3 } });
            const s = await act({ action: "wbStart", ranked: true });
            const f = await act({ action: "wbForfeit", runId: s.body.runId });
            assert.equal(f.status, 200, JSON.stringify(f.body));
            assert.deepEqual([f.body.over, f.body.forfeit, f.body.ranked, f.body.place, f.body.reward, f.body.today], [true, true, true, 4, null, 1]);
            assert.deepEqual([f.body.match.players[0].place, f.body.match.players[0].alive], [4, false]);
            assert.deepEqual(f.body.rankResult, { before: 500, rank: { season: "2026-12", rp: 480, best: 2, top: 500, played: 4 }, change: -20 }, "🏆 4th's −20");
            assert.deepEqual(player().rank, { season: "2026-12", rp: 480, best: 2, top: 500, played: 4 });
            assert.deepEqual([player().active, player().last.place, player().last.forfeit, player().last.reward], [null, 4, true, null]);
            const run = db._data.get("warbandRuns/" + s.body.runId);
            assert.deepEqual([run.over, run.forfeit, run.place, run.reward, JSON.parse(run.state).players[0].place], [true, true, 4, null, 4]);
            assert.deepEqual([inv().stardust, inv().freeDraws, inv().hearts, wallet().balance], [0, 0, 0, 0], "nothing paid");
            // once only; no round after it; no match to come back to
            assert.equal((await act({ action: "wbForfeit", runId: s.body.runId })).status, 409, "given up twice: refused");
            assert.equal((await act({ action: "wbRound", runId: s.body.runId, round: 1, actions: [] })).status, 409);
            assert.equal((await act({ action: "wbGet" })).body.match, null);
            // ⚔️ casual: your rank stays as it is — but it's still one of today's matches
            const c = await act({ action: "wbStart" });
            const f2 = await act({ action: "wbForfeit", runId: c.body.runId });
            assert.deepEqual([f2.status, f2.body.today, f2.body.rankResult, f2.body.ranked], [200, 2, undefined, false]);
            assert.deepEqual(player().rank, { season: "2026-12", rp: 480, best: 2, top: 500, played: 4 });
            const m = await playOut(await act({ action: "wbStart" }));
            assert.deepEqual([m.body.today, m.body.pay.pct], [3, 100], "the next is today's 3rd");
            // someone else's, a made-up one, no sign-in
            const o = await act({ action: "wbStart" });
            db._data.set("users/player2", { name: "Bo" });
            assert.equal((await act({ action: "wbForfeit", runId: o.body.runId }, "player2-token")).status, 404);
            assert.equal((await act({ action: "wbForfeit", runId: "0".repeat(24) })).status, 404);
            assert.equal((await act({ action: "wbForfeit", runId: "nope" })).status, 400);
            assert.equal((await call("games.js", { body: { action: "wbForfeit", runId: o.body.runId } })).status, 401);
            assert.equal(db._data.get("warbandRuns/" + o.body.runId).over, false, "…and it's still on");
        });
    });
    test("someone else's match, a made-up one, no sign-in — refused", async () => {
        const start = await act({ action: "wbStart" });
        db._data.set("users/player2", { name: "Bo" });
        assert.equal((await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [] }, "player2-token")).status, 404);
        assert.equal((await act({ action: "wbRound", runId: "0".repeat(24), round: 1, actions: [] })).status, 404);
        assert.equal((await act({ action: "wbRound", runId: "nope", round: 1, actions: [] })).status, 400);
        assert.equal((await call("games.js", { body: { action: "wbStart" } })).status, 401);
        db._data.set("users/player1", { name: "Ezra", banned: true, banUntil: 0 });
        assert.equal((await act({ action: "wbStart", fresh: true })).status, 403);
    });
    test("played to the end: your place is kept, and a new match can start; starting again mid-match gives the old one up (4th)", async () => {
        let s = await act({ action: "wbStart" });
        const id = s.body.runId;
        let round = 1, r;
        do { r = await act({ action: "wbRound", runId: id, round, actions: [] }); round = r.body.match.round; } while (!r.body.over && round < 80);
        assert.equal(r.body.over, true);
        assert.ok(r.body.place >= W.PLAYERS - 1, "fielding nobody: last (now and then 3rd, if a bot falls the same round)");
        assert.equal(db._data.get("warbandRuns/" + id).place, r.body.place);
        assert.deepEqual(db._data.get("warbandPlayers/player1").last.runId, id);
        assert.equal((await act({ action: "wbRound", runId: id, round, actions: [] })).status, 409);
        const next = await act({ action: "wbStart" });
        assert.notEqual(next.body.runId, id);
        const fresh = await act({ action: "wbStart", fresh: true });
        assert.notEqual(fresh.body.runId, next.body.runId);
        assert.deepEqual([db._data.get("warbandRuns/" + next.body.runId).over, db._data.get("warbandRuns/" + next.body.runId).place, db._data.get("warbandRuns/" + next.body.runId).abandoned], [true, 4, true]);
    });
});
