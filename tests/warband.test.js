/* ⚔️ Warband (warband-core.js + api/games.js wbStart / wbRound / wbGet): buy
   units each round, merge three of a kind, outlast 7 bots. The rules, the
   fights (the same in the browser and on the server), the bots, and the
   server playing every round itself so a result can't be made up — on an
   in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const W = require("../warband-core.js");
const { loadUnits } = require("../api/_units.js");

const cat = W.catalog(loadUnits());
const keyOf = (cost, n = 0) => Object.values(cat).filter(u => u.cost === cost).map(u => u.key).sort()[n];
// a match with your shop set by hand
function match(seed = "t", opts) {
    const st = W.newMatch(cat, seed, opts);
    return st;
}
const me = (st) => st.players[0];

describe("⚔️ the units", () => {
    test("all 75 troops and heroes; cost = rarity; every faction and attack type is a team bonus", () => {
        const all = Object.values(cat);
        assert.equal(all.length, 75);
        const counts = {}; all.forEach(u => { counts[u.cost] = (counts[u.cost] || 0) + 1; });
        assert.deepEqual(counts, { 1: 7, 2: 14, 3: 23, 4: 25, 5: 6 });
        all.forEach(u => {
            assert.ok(W.TRAITS[u.faction] && W.TRAITS[u.attack], u.key);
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
    test("you and 7 bots, 100 ❤️ each; you start at level 3 with 💰 10 and a shop of 7 — the same seed, the same match", () => {
        const st = match("a");
        assert.equal(st.players.length, 8);
        st.players.forEach((p, i) => { assert.equal(p.hp, 100); assert.equal(p.level, 3); assert.equal(p.shop.length, 7); assert.equal(!!p.bot, i > 0); });
        assert.equal(me(st).gold, 10);
        st.players.filter(p => p.bot).forEach(p => assert.ok(p.board.length >= 1, "the bots have planned already"));
        assert.equal(st.round, 1);
        assert.deepEqual(match("a").players.map(p => p.shop), st.players.map(p => p.shop));
        assert.notDeepEqual(match("b").players.map(p => p.shop), st.players.map(p => p.shop));
        const bought = {}; st.players.forEach(p => W.units(p).forEach(u => { bought[u.k] = (bought[u.k] || 0) + W.copiesOf(u.s); }));
        Object.values(cat).forEach(u => assert.equal(st.pool[u.key] + (bought[u.key] || 0), W.POOL[u.cost], u.key));
    });
    test("the shop shows what your level allows (level 1: only 1-gold units), and only what's left in the pool", () => {
        const st = match("s"), p = me(st);
        p.level = 1;
        for (let i = 0; i < 50; i++) W.rollShop(cat, st, 0, i).forEach(k => assert.equal(cat[k].cost, 1));
        p.level = 9;
        const costs = {};
        for (let i = 0; i < 300; i++) W.rollShop(cat, st, 0, i).forEach(k => { costs[cat[k].cost] = (costs[cat[k].cost] || 0) + 1; });
        assert.ok(costs[5] > 60 && costs[4] > costs[1], JSON.stringify(costs));
        // nothing left of a unit: never shown
        const gone = keyOf(1, 0);
        st.pool[gone] = 0; p.level = 1;
        for (let i = 0; i < 100; i++) assert.ok(!W.rollShop(cat, st, 0, i).includes(gone));
        // every 1-gold unit gone: a level-1 shop is empty
        Object.values(cat).filter(u => u.cost === 1).forEach(u => { st.pool[u.key] = 0; });
        assert.deepEqual(W.rollShop(cat, st, 0, 7), Array(W.SHOP).fill(null));
    });
    test("a shop comes from the round's key — the page can redo a refresh, but not see next round's shop", () => {
        const key = (r) => "secret-" + r;
        const st = W.newMatch(cat, "k", { roundKey: key });
        assert.equal(st.rk, "secret-1");
        const page = W.forPlayer(st);
        assert.equal(page.seed, undefined, "the match's seed never goes to the page");
        // the page refreshes with the same rules and gets what the server gets
        W.planAction(cat, page, 0, { t: "reroll" });
        W.planAction(cat, st, 0, { t: "reroll" });
        assert.deepEqual(page.players[0].shop, st.players[0].shop);
        // a different key, a different shop
        const other = W.newMatch(cat, "k", { roundKey: (r) => "other-" + r });
        assert.notDeepEqual(other.players.map(p => p.shop), W.newMatch(cat, "k", { roundKey: key }).players.map(p => p.shop));
        W.endRound(cat, st, key);
        assert.equal(st.rk, "secret-2");
    });
    test("buy: costs its gold, leaves the pool, goes on the bench; not enough gold — refused", () => {
        const st = match("b"), p = me(st);
        const k = p.shop[0], left = st.pool[k];
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        assert.equal(p.gold, 10 - cat[k].cost);
        assert.equal(st.pool[k], left - 1);
        assert.deepEqual(p.bench[0], { k, s: 1 });
        assert.equal(p.shop[0], null);
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 0 }), /Nothing to buy/);
        p.gold = 0;
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 1 }), /Not enough gold/);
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
        W.planAction(cat, st, 0, { t: "buy", i: 1 }); // three ★1 → ★2, three ★2 → ★3
        assert.deepEqual(p.board, [{ k, s: 3, x: 3, y: 0 }]);
        assert.ok(p.bench.every(x => !x));
    });
    test("a full bench takes one more only if it makes three", () => {
        const st = match("f"), p = me(st), k = keyOf(1, 0), other = keyOf(1, 1);
        p.gold = 50;
        p.bench = Array(W.BENCH).fill(null).map(() => ({ k: other, s: 1 }));
        p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 1 };
        p.bench[2] = { k: keyOf(1, 3), s: 1 }; p.bench[3] = { k: keyOf(1, 4), s: 1 }; p.bench[4] = { k: keyOf(1, 5), s: 1 }; p.bench[5] = { k: keyOf(1, 6), s: 1 };
        p.bench[6] = { k: keyOf(2, 0), s: 1 }; p.bench[7] = { k: keyOf(2, 1), s: 1 }; p.bench[8] = { k: keyOf(2, 2), s: 1 };
        p.shop = [keyOf(2, 5), k, null, null, null];
        assert.throws(() => W.planAction(cat, st, 0, { t: "buy", i: 0 }), /bench is full/);
        W.planAction(cat, st, 0, { t: "buy", i: 1 });
        assert.equal(p.bench.filter(x => x && x.k === k && x.s === 2).length, 1);
        assert.equal(p.bench.filter(x => x && x.k === k).length, 1);
    });
    test("sell: its gold back (a ★2 for 3 × its cost − 1) and its copies back in the pool", () => {
        const st = match("v"), p = me(st), k = keyOf(3, 0);
        p.bench[0] = { k, s: 1 }; p.bench[1] = { k, s: 2 };
        st.pool[k] = 10;
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 0 });
        assert.equal(p.gold, 10 + 3);
        W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 1 });
        assert.equal(p.gold, 13 + 3 * 3 - 1);
        assert.equal(st.pool[k], 10 + 1 + 3);
        assert.throws(() => W.planAction(cat, st, 0, { t: "sell", from: "bench", i: 0 }), /Nothing to sell/);
    });
    test("refresh (2 gold, a new shop) and XP (4 gold for 4 XP — levels up)", () => {
        const st = match("r"), p = me(st);
        p.gold = 20;
        const before = p.shop.slice();
        W.planAction(cat, st, 0, { t: "reroll" });
        assert.equal(p.gold, 18);
        assert.notDeepEqual(p.shop, before);
        W.planAction(cat, st, 0, { t: "xp" });
        assert.deepEqual([p.gold, p.level, p.xp], [14, 4, 0], "4 XP: level 3 → 4");
        p.gold = 1;
        assert.throws(() => W.planAction(cat, st, 0, { t: "reroll" }), /Not enough gold/);
        assert.throws(() => W.planAction(cat, st, 0, { t: "xp" }), /Not enough gold/);
    });
    test("🔒 lock: the shop stays for the next round — what was bought from it is filled again — refresh still works, till it's unlocked", () => {
        const st = match("lock"), p = me(st);
        W.planAction(cat, st, 0, { t: "lock" });
        assert.equal(p.locked, true);
        W.planAction(cat, st, 0, { t: "buy", i: 0 });
        const was = p.shop.slice();
        assert.equal(was[0], null);
        W.endRound(cat, st);
        assert.deepEqual(p.shop.slice(1), was.slice(1), "round 2: the rest of the same shop");
        assert.ok(p.shop[0], "…and where you bought, a new one");
        const kept = p.shop.slice();
        W.endRound(cat, st);
        assert.deepEqual(p.shop, kept, "round 3: still");
        assert.equal(p.locked, true);
        p.gold = 20;
        W.planAction(cat, st, 0, { t: "reroll" });
        assert.notDeepEqual(p.shop, kept, "🔄 refresh still works");
        const rolled = p.shop.slice();
        W.endRound(cat, st);
        assert.deepEqual(p.shop, rolled, "…and the refreshed one's kept");
        // a shop locked back when it had 5 cards (a match from before 7): its 5 kept, 2 more added
        const old = p.shop.slice(0, 5); p.shop = old.slice();
        W.endRound(cat, st);
        assert.equal(p.shop.length, W.SHOP); assert.deepEqual(p.shop.slice(0, 5), old); assert.ok(p.shop[5] && p.shop[6]);
        W.planAction(cat, st, 0, { t: "lock" });
        assert.equal(p.locked, false);
        W.endRound(cat, st);
        assert.notDeepEqual(p.shop, rolled, "🔓 unlocked: a new shop");
        // the bots never lock
        assert.ok(st.players.every(x => x.id === 0 || !x.locked));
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
        W.planAction(cat, st, 0, { t: "move", from: "board", i: 0, to: "bench", slot: 5 });
        assert.equal(p.board.length, 0);
        assert.equal(p.bench[5].k, b);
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
    test("losing costs ❤️: 2 + the round, + 2 for every enemy ★ left standing", () => {
        assert.equal(W.lossDamage(1, 0), 3);
        assert.equal(W.lossDamage(8, 5), 2 + 8 + 2 * 5);
    });
});

describe("⚔️ who you'll fight, before you plan", () => {
    test("the pairs are made when the round starts — you can see your opponent's board, and it's the board you fight", () => {
        const st = match("pair");
        assert.equal(st.pairs.length, 4);
        assert.equal(new Set(st.pairs.flatMap(p => [p[0], p[1]])).size, 8);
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
        assert.equal(res.results.length, 4, "8 players: 4 fights");
        assert.equal(new Set(res.results.flatMap(r => [r.a, r.b])).size, 8);
        st.players.filter(p => p.bot).forEach(p => assert.ok(p.board.length >= 1, "every bot fields someone"));
        assert.equal(st.round, 2);
        assert.ok(st.players.filter(p => p.alive).every(p => p.shop.length === 7 && p.level >= 3));
        // you fielded nobody: you lost
        const mine = res.results.find(r => r.a === 0 || r.b === 0);
        assert.equal(mine.winner, mine.a === 0 ? 1 : 0);
        assert.ok(me(st).hp < 100);
    });
    test("a whole match ends: everyone placed 1st–8th, you included", () => {
        for (const seed of ["end1", "end2", "end3"]) {
            const st = match(seed);
            me(st).bot = { skill: 0.7, style: "Human" }; // (you, played by a bot)
            let guard = 0;
            while (!st.over && guard++ < 100) W.endRound(cat, st);
            assert.ok(st.over && st.round <= W.MAX_ROUNDS);
            const places = st.players.map(p => p.place).filter(Boolean).sort((a, b) => a - b);
            assert.ok(me(st).place >= 1 && me(st).place <= 8);
            assert.equal(new Set(places).size, places.length, "no two the same place");
            assert.throws(() => W.endRound(cat, st), /over/);
        }
    });
    test("an odd number left: one fights a copy of someone (who loses nothing)", () => {
        for (const seed of ["o1", "o2", "o3", "o4", "o5", "o6"]) {
            const st = match(seed);
            st.players[7].alive = false; st.players[7].place = 8;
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
        // (35 matches, each team style in turn: one style alone over a few matches is mostly luck)
        const STYLES = ["Undead", "Human", "Mage", "Demon", "Elevate", "Melee", "Ranged"], G = 35;
        const avg = (skill) => {
            let total = 0;
            for (let g = 0; g < G; g++) {
                const st = match("skill" + g, { skill: 0.5 });
                me(st).bot = { skill, style: STYLES[g % STYLES.length] };
                W.botPlan(cat, st, 0); // (round 1 too)
                while (!st.over) W.endRound(cat, st);
                total += me(st).place;
            }
            return total / G;
        };
        const good = avg(0.95), poor = avg(0.05);
        assert.ok(good <= 4.3 && good + 2 < poor, `skill 0.95: ${good} · skill 0.05: ${poor} (a good bot fields its strongest — ranks will need this)`);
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
    test("a new match: you (by your name) and 7 bots — the page never gets the seed; asked again, the same match", async () => {
        const r = await act({ action: "wbStart" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.match(r.body.runId, /^[0-9a-f]{24}$/);
        assert.equal(r.body.match.seed, undefined);
        assert.equal(r.body.match.players[0].name, "Ezra");
        assert.equal(r.body.match.round, 1);
        assert.ok(r.body.match.rk && r.body.match.rk.length >= 16, "this round's key, for refreshes");
        const doc = db._data.get("warbandRuns/" + r.body.runId);
        assert.ok(JSON.parse(doc.state).seed, "the seed stays here");
        const again = await act({ action: "wbStart" });
        assert.equal(again.body.runId, r.body.runId);
        assert.equal(again.body.resumed, true);
        const got = await act({ action: "wbGet" });
        assert.equal(got.body.runId, r.body.runId);
    });
    test("a round: your moves replayed here, the same as the page worked out; then the round played", async () => {
        const start = await act({ action: "wbStart" });
        const page = start.body.match; // the page plans on its copy
        const moves = [{ t: "buy", i: 0 }, { t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 }, { t: "reroll" }];
        moves.forEach(a => W.planAction(cat, page, 0, a));
        const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: moves });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.match.round, 2);
        assert.equal(r.body.results.length, 4);
        const mine = r.body.results.find(x => x.a === 0 || x.b === 0);
        const myBoard = mine.a === 0 ? mine.boards[0] : mine.boards[1];
        assert.deepEqual(myBoard, page.players[0].board, "what you fielded is what the page had");
        // the page can replay its fight and see the same ending
        const replay = W.fight(cat, mine.boards[0], mine.boards[1], mine.seed);
        assert.equal(replay.winner, mine.winner);
        assert.ok(r.body.match.rk !== page.rk, "a new round, a new key");
        const seed = JSON.parse(db._data.get("warbandRuns/" + start.body.runId).state).seed;
        assert.ok(r.body.results.every(x => !x.seed.includes(seed)) && !JSON.stringify(r.body).includes(seed), "nothing sent gives the match's seed away");
        // the same round again: refused
        const twice = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [] });
        assert.equal(twice.status, 409);
    });
    test("🔒 lock is a move the server takes: the next round has the same shop", async () => {
        const start = await act({ action: "wbStart" });
        const shop = start.body.match.players[0].shop;
        const r = await act({ action: "wbRound", runId: start.body.runId, round: 1, actions: [{ t: "lock" }] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.match.players[0].locked, true);
        assert.deepEqual(r.body.match.players[0].shop, shop);
    });
    test("🏕️ a rest stage on the server: round 3 against the camp, then 🎁 pick a reward and 🎒 put it on a unit — moves the server takes", async () => {
        const start = await act({ action: "wbStart" }), id = start.body.runId;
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
        r = await act({ action: "wbRound", runId: id, round: 4, actions: [{ t: "pick", i: 0, junk: 1 }, { t: "equip", n: 0, ...at }] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const q = r.body.match.players[0], u = (at.from === "bench" ? q.bench : q.board)[at.i] || q.board.concat(q.bench.filter(Boolean)).find(x => x.it);
        assert.equal(u && u.it, p.offer.list[0].it, "wearing it");
        assert.equal(q.offer, null);
        const bad = await act({ action: "wbRound", runId: id, round: 5, actions: [{ t: "equip", n: 0, from: "bench", i: 0 }] });
        assert.equal(bad.status, 400, "nothing in the bag: refused");
    });
    test("a move that isn't allowed refuses the whole round (nothing changes)", async () => {
        const start = await act({ action: "wbStart" });
        const before = db._data.get("warbandRuns/" + start.body.runId).state;
        for (const actions of [[{ t: "buy", i: 0 }, { t: "buy", i: 1 }, { t: "buy", i: 2 }, { t: "buy", i: 3 }, { t: "buy", i: 4 }, { t: "buy", i: 0 }], [{ t: "xp" }, { t: "xp" }, { t: "xp" }], [{ t: "sell", from: "bench", i: 0 }], [{ t: "move", from: "bench", i: 0, to: "board", x: 3, y: 0 }]]) {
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
        assert.deepEqual([gone.over, gone.outdated, gone.place], [true, true, null], "ended, unplaced (not 8th)");
    });
    // 🎁 rewards
    const inv = () => db._data.get("inventories/player1") || {}, wallet = () => db._data.get("tokenWallets/player1") || {};
    async function playOut(start) { let r, round = start.body.match.round; do { r = await act({ action: "wbRound", runId: start.body.runId, round, actions: [] }); round = r.body.match && r.body.match.round; } while (r.status === 200 && !r.body.over); return r; }
    // a match you're about to win: one rival left, with nobody on its board, and you've a strong one
    function winNext(runId) {
        const doc = db._data.get("warbandRuns/" + runId), st = JSON.parse(doc.state);
        st.players.forEach((p, i) => { if (i > 1) { p.alive = false; p.place = 10 - i; p.board = []; } });
        st.players[1].hp = 1; st.players[1].board = []; st.players[1].bench = Array(W.BENCH).fill(null);
        st.players[0].board = [{ k: "dragonRider", s: 3, x: 3, y: 0 }];
        st.pairs = [[0, 1, false]];
        db._data.set("warbandRuns/" + runId, { ...doc, state: JSON.stringify(st) });
    }
    test("🎁 what each place pays", () => {
        assert.deepEqual(W.rewardFor(1), { tokens: 2, stardust: 250, hearts: 0, draws: 1 });
        assert.deepEqual(W.rewardFor(3), { tokens: 0, stardust: 120, hearts: 3, draws: 0 });
        assert.deepEqual(W.rewardFor(8), { tokens: 0, stardust: 25, hearts: 0, draws: 0 });
        assert.equal(W.rewardText(W.rewardFor(1)), "🪙 2 · ✨ 250 · 🧰 1 chest draw");
        for (let p = 1; p < 8; p++) assert.ok(W.rewardFor(p).stardust >= W.rewardFor(p + 1).stardust, "a better place never pays less");
    });
    test("🎁 no limit a day — the first 3 pay it all, then 10% less a match, never under 20%; your tier multiplies it (×1 … ×2)", () => {
        assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 50].map(W.payPct), [100, 100, 100, 90, 80, 70, 60, 50, 40, 30, 20, 20, 20]);
        assert.deepEqual(W.TIER_PAY, [100, 120, 140, 160, 180, 200], "Bronze ×1, Silver ×1.2, Gold ×1.4, Platinum ×1.6, Diamond ×1.8, Champion ×2");
        assert.equal(W.TIER_PAY.length, W.TIERS.length);
        assert.deepEqual(W.rewardFor(1, 2, 0), W.rewardFor(1), "the 3rd match today: all of it");
        assert.deepEqual(W.rewardFor(1, 3, 0), { tokens: 1, stardust: 225, hearts: 0, draws: 0 }, "the 4th: 90% (🪙 and 🧰 rounded down)");
        assert.deepEqual(W.rewardFor(8, 99, 0), { tokens: 0, stardust: 5, hearts: 0, draws: 0 }, "the 100th: still 20%");
        assert.deepEqual(W.rewardFor(1, 0, 5), { tokens: 4, stardust: 500, hearts: 0, draws: 2 }, "👑 Champion: double");
        assert.deepEqual(W.rewardFor(3, 4, 2), { tokens: 0, stardust: 134, hearts: 3, draws: 0 }, "🥇 Gold, 5th match: 120 × 80% × 1.4");
        for (let n = 0; n < 15; n++) for (let t = 0; t < 6; t++) {
            const r = W.rewardFor(1, n, t);
            assert.ok(r.stardust > 0, "every match pays something");
            if (n) assert.ok(r.stardust <= W.rewardFor(1, n - 1, t).stardust, "never more than the match before");
            if (t) assert.ok(r.stardust >= W.rewardFor(1, n, t - 1).stardust, "a higher tier never pays less");
        }
        assert.equal(W.payPct(-3), 100); assert.equal(W.tierPay(99), 200); assert.equal(W.tierPay("x"), 100);
    });
    test("★ 5 stars a tier, one each fifth of the way to the next (40 … 80 RP a star); 👑 Champion: all 5", () => {
        assert.deepEqual([0, 1, 2, 3, 4, 5].map(W.starRp), [40, 50, 60, 70, 80, null]);
        const at = { 0: 0, 39: 0, 40: 1, 199: 4, 200: 0, 250: 1, 449: 4, 450: 0, 750: 0, 960: 3, 1099: 4, 1100: 0, 1180: 1, 1499: 4, 1500: 5, 2400: 5 };
        Object.entries(at).forEach(([rp, n]) => assert.equal(W.rankStars(+rp), n, rp + " RP"));
        for (let rp = 0; rp < 1500; rp++) { const g = W.rankProgress(rp); assert.equal(W.rankStars(rp), Math.floor(g.into * 5 / g.span), rp + " RP"); }
    });
    test("🏆 the rank rules: RP by place, six tiers, a season a month (a tier lower to start), small season prizes", () => {
        assert.deepEqual(W.RANK_POINTS, [40, 30, 20, 10, -5, -15, -25, -30]);
        assert.deepEqual(W.TIERS.map(t => [t.name, t.at]), [["Bronze", 0], ["Silver", 200], ["Gold", 450], ["Platinum", 750], ["Diamond", 1100], ["Champion", 1500]]);
        for (let i = 1; i < W.TIERS.length; i++) assert.ok(W.TIERS[i].skill > W.TIERS[i - 1].skill, "each tier's bots sharper");
        assert.deepEqual([W.tierOf(0), W.tierOf(199), W.tierOf(200), W.tierOf(1499), W.tierOf(1500), W.tierOf(-5), W.tierOf("x")], [0, 0, 1, 4, 5, 0, 0]);
        assert.equal(W.seasonOf("2026-12-31"), "2026-12");
        assert.deepEqual([W.seasonStartRp(0), W.seasonStartRp(260), W.seasonStartRp(1800)], [0, 0, 1100], "a tier lower, never below Bronze");
        assert.deepEqual(W.seasonPrize(0), { tokens: 0, stardust: 0, hearts: 0, draws: 0 });
        assert.deepEqual(W.seasonPrize(1), { tokens: 0, stardust: 100, hearts: 0, draws: 0 });
        assert.deepEqual(W.seasonPrize(5), { tokens: 5, stardust: 500, hearts: 0, draws: 0 });
        assert.ok(Object.values(W.SEASON_PRIZES).every(p => (p.tokens || 0) <= 5), "🪙 5 at most, once a month");
        let r = W.rankFor(null, "2026-12").rank; [1, 1, 1, 1, 1].forEach(pl => { r = W.rankAfter(r, pl); });
        assert.deepEqual(r, { season: "2026-12", rp: 200, best: 1, played: 5 });
        r = W.rankAfter(r, 8); assert.deepEqual(r, { season: "2026-12", rp: 170, best: 1, played: 6 }, "dropping back keeps the best tier reached");
        assert.deepEqual(W.rankFor({ season: "junk", rp: 5000 }, "2026-12").rank, { season: "2026-12", rp: 0, best: 0, played: 0 }, "a saved rank that makes no sense starts again");
        assert.deepEqual(W.rankFor({ season: "2026-12", rp: 1e9, best: 99, played: -3 }, "2026-12").rank, { season: "2026-12", rp: 99999, best: 5, played: 0 });
        assert.deepEqual(W.rankFor({ season: "2027-01", rp: 300, best: 1, played: 2 }, "2026-12").ended, null, "a clock that's behind: no new season");
        assert.deepEqual(W.rankProgress(260), { tier: 1, next: 2, into: 60, span: 250 });
        assert.equal(W.rankProgress(2000).next, null);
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
        assert.deepEqual([wallet().balance, wallet().lifetimeEarned], [7, 3], "🪙 2 into the wallet, counted as earned");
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
            const m1 = await playOut(await act({ action: "wbStart" }));
            assert.deepEqual([m1.body.place, m1.body.reward, m1.body.today], [8, W.rewardFor(8), 1], "fielding nobody: 8th — ✨ 25");
            assert.equal(inv().stardust, 25);
            // starting again mid-match: given up, 8th, nothing paid, but it counts
            await act({ action: "wbStart" });
            const again = await act({ action: "wbStart", fresh: true });
            assert.equal(again.body.today, 2, "the one given up counts");
            assert.equal(inv().stardust, 25, "…and paid nothing");
            const m3 = await playOut(again);
            assert.deepEqual([m3.body.reward, m3.body.today, m3.body.pay.pct], [W.rewardFor(8), 3, 100], "the 3rd: still all of it");
            assert.equal(inv().stardust, 50);
            const m4 = await playOut(await act({ action: "wbStart" }));
            assert.deepEqual([m4.body.over, m4.body.reward, m4.body.today, m4.body.pay.pct], [true, { tokens: 0, stardust: 23, hearts: 0, draws: 0 }, 4, 90], "the 4th: paid — 90%");
            assert.equal(inv().stardust, 73);
            for (let n = 5; n <= 12; n++) {
                const m = await playOut(await act({ action: "wbStart" }));
                assert.deepEqual([m.body.today, m.body.pay.pct, m.body.reward.stardust], [n, W.payPct(n - 1), Math.round(25 * W.payPct(n - 1) / 100)], "match " + n);
            }
            assert.equal(inv().stardust, 73 + [80, 70, 60, 50, 40, 30, 20, 20].reduce((t, p) => t + Math.round(25 * p / 100), 0), "…down to 20%, and no lower");
            assert.equal((await act({ action: "wbGet" })).body.today, 12);
            // the next day
            Date.now = () => Date.UTC(2026, 11, 3, 4);
            assert.equal((await act({ action: "wbGet" })).body.today, 0, "a new day");
            const before = inv().stardust, m5 = await playOut(await act({ action: "wbStart" }));
            assert.deepEqual([m5.body.reward, m5.body.pay.pct], [W.rewardFor(8), 100]);
            assert.equal(inv().stardust, before + 25);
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
        assert.deepEqual([r.body.place, r.body.reward, r.body.pay], [1, { tokens: 3, stardust: 450, hearts: 0, draws: 1 }, { pct: 100, tier: 4, tierPct: 180 }]);
        assert.deepEqual([wallet().balance, inv().stardust, inv().freeDraws], [3, 450, 1]);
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
        assert.deepEqual([g.body.match, Object.keys(g.body.cat).length], [null, 75]);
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
    test("🏆 your rank: Bronze, 0 RP this season, to start — Casual matches keep it; a ranked one moves it by your place", async () => {
        await withClock(at(2026, 12, 11), async () => {
            const g = await act({ action: "wbGet" });
            assert.deepEqual(g.body.rank, { season: "2026-12", rp: 0, best: 0, played: 0 });
            const casual = await act({ action: "wbStart" });
            assert.equal(casual.body.ranked, false); assert.equal(db._data.get("warbandRuns/" + casual.body.runId).ranked, false);
            winNext(casual.body.runId);
            const c = await act({ action: "wbRound", runId: casual.body.runId, round: casual.body.match.round, actions: [] });
            assert.deepEqual([c.body.place, c.body.rankResult], [1, undefined], "Casual: 1st, and no RP");
            assert.deepEqual(player().rank, { season: "2026-12", rp: 0, best: 0, played: 0 });
            const ranked = await act({ action: "wbStart", ranked: true });
            assert.equal(ranked.body.ranked, true); assert.equal(db._data.get("warbandRuns/" + ranked.body.runId).ranked, true);
            assert.equal((await act({ action: "wbGet" })).body.ranked, true, "carried on later, it's still ranked");
            winNext(ranked.body.runId);
            const r = await act({ action: "wbRound", runId: ranked.body.runId, round: ranked.body.match.round, actions: [] });
            assert.equal(r.body.place, 1);
            assert.deepEqual(r.body.rankResult, { before: 0, rank: { season: "2026-12", rp: 40, best: 0, played: 1 }, change: 40 });
            assert.deepEqual(player().rank, { season: "2026-12", rp: 40, best: 0, played: 1 });
            assert.deepEqual([player().last.ranked, player().last.rp], [true, 40]);
            assert.deepEqual(r.body.reward, W.rewardFor(1), "…and the day's reward, the same as Casual");
        });
    });
    test("🏆 the bots in a ranked match are as sharp as your tier (Champion: about 0.92); Casual: about 0.3", async () => {
        db._data.set("warbandPlayers/player1", { rank: { season: W.seasonOf(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)), rp: 1600, best: 5, played: 9 } });
        const skills = (runId) => JSON.parse(db._data.get("warbandRuns/" + runId).state).players.slice(1).map(p => p.bot.skill);
        const ranked = await act({ action: "wbStart", ranked: true });
        skills(ranked.body.runId).forEach(k => assert.ok(Math.abs(k - 0.92) <= 0.151, `ranked, Champion: ${k}`));
        const casual = await act({ action: "wbStart", fresh: true });
        skills(casual.body.runId).forEach(k => assert.ok(Math.abs(k - 0.3) <= 0.151, `casual: ${k}`));
        assert.equal(player().rank.rp, 1570, "giving up the ranked one (to start again) cost 8th's 30 RP");
    });
    test("🏆 giving up a ranked match is 8th for your rank too; RP never go below 0", async () => {
        await withClock(at(2026, 12, 11), async () => {
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 20, best: 0, played: 3 } });
            await act({ action: "wbStart", ranked: true });
            await act({ action: "wbStart", ranked: true, fresh: true });
            assert.deepEqual(player().rank, { season: "2026-12", rp: 0, best: 0, played: 4 });
        });
    });
    test("🏆 a new month: a new season, a tier lower — and the last one's prize for the best tier you reached, paid once", async () => {
        db._data.set("tokenWallets/player1", { balance: 5, lifetimeEarned: 1 });
        db._data.set("inventories/player1", { stardust: 100 });
        db._data.set("warbandPlayers/player1", { rank: { season: "2026-11", rp: 1200, best: 4, played: 6 } });
        await withClock(at(2026, 12, 1), async () => {
            const g = await act({ action: "wbGet" });
            assert.deepEqual(g.body.rank, { season: "2026-12", rp: 750, best: 3, played: 0 }, "Diamond → Platinum's start");
            assert.deepEqual(g.body.seasonEnded, { season: "2026-11", best: 4, played: 6, prize: W.seasonPrize(4) });
            assert.deepEqual([wallet().balance, wallet().lifetimeEarned, inv().stardust], [8, 4, 500], "💎 Diamond: 🪙 3 (earned) + ✨ 400");
            assert.equal(player().lastSeason.season, "2026-11");
            const again = await act({ action: "wbGet" });
            assert.equal(again.body.seasonEnded, undefined); assert.equal(again.body.lastSeason.season, "2026-11", "…said again, not paid again");
            assert.deepEqual([wallet().balance, inv().stardust], [8, 500]);
        });
    });
    test("🏆 a season's prize needs 5 ranked matches in it; Bronze pays nothing; a match that ends in the new month pays the old prize too", async () => {
        db._data.set("warbandPlayers/player1", { rank: { season: "2026-11", rp: 800, best: 3, played: 4 } });
        await withClock(at(2026, 12, 2), async () => {
            const g = await act({ action: "wbGet" });
            assert.deepEqual([g.body.rank.rp, g.body.seasonEnded.prize], [450, null], "4 matches: a tier lower, no prize");
            assert.equal(inv().stardust, undefined);
        });
        // a ranked match started in December, finished in January (Gold, 9 matches)
        let start;
        await withClock(at(2026, 12, 31), async () => {
            db._data.set("warbandPlayers/player1", { ...player(), rank: { season: "2026-12", rp: 500, best: 2, played: 9 } });
            start = await act({ action: "wbStart", ranked: true });
        });
        await withClock(at(2027, 1, 1), async () => {
            winNext(start.body.runId);
            const r = await act({ action: "wbRound", runId: start.body.runId, round: start.body.match.round, actions: [] });
            assert.deepEqual(r.body.rankResult.ended, { season: "2026-12", best: 2, played: 9, prize: W.seasonPrize(2) });
            assert.deepEqual(r.body.rankResult.rank, { season: "2027-01", rp: 240, best: 1, played: 1 }, "Silver's start (200), +40 for 1st");
            assert.equal(inv().stardust, 200 + 300, "🥇 Gold's ✨ 200 — and 1st place's ✨ 250 × 1.2 (the new season starts you at 🥈 Silver)");
        });
    });
    test("🏳️ forfeit: 8th, nothing paid, one of today's matches; 🏆 ranked: 8th's RP — once, and only your own", async () => {
        await withClock(at(2026, 12, 11), async () => {
            db._data.set("tokenWallets/player1", { balance: 0, lifetimeEarned: 0 });
            db._data.set("inventories/player1", { stardust: 0, freeDraws: 0, hearts: 0 });
            db._data.set("warbandPlayers/player1", { rank: { season: "2026-12", rp: 500, best: 2, played: 3 } });
            const s = await act({ action: "wbStart", ranked: true });
            const f = await act({ action: "wbForfeit", runId: s.body.runId });
            assert.equal(f.status, 200, JSON.stringify(f.body));
            assert.deepEqual([f.body.over, f.body.forfeit, f.body.ranked, f.body.place, f.body.reward, f.body.today], [true, true, true, 8, null, 1]);
            assert.deepEqual([f.body.match.players[0].place, f.body.match.players[0].alive], [8, false]);
            assert.deepEqual(f.body.rankResult, { before: 500, rank: { season: "2026-12", rp: 470, best: 2, played: 4 }, change: -30 }, "🏆 8th's −30 RP");
            assert.deepEqual(player().rank, { season: "2026-12", rp: 470, best: 2, played: 4 });
            assert.deepEqual([player().active, player().last.place, player().last.forfeit, player().last.reward], [null, 8, true, null]);
            const run = db._data.get("warbandRuns/" + s.body.runId);
            assert.deepEqual([run.over, run.forfeit, run.place, run.reward, JSON.parse(run.state).players[0].place], [true, true, 8, null, 8]);
            assert.deepEqual([inv().stardust, inv().freeDraws, inv().hearts, wallet().balance], [0, 0, 0, 0], "nothing paid");
            // once only; no round after it; no match to come back to
            assert.equal((await act({ action: "wbForfeit", runId: s.body.runId })).status, 409, "given up twice: refused");
            assert.equal((await act({ action: "wbRound", runId: s.body.runId, round: 1, actions: [] })).status, 409);
            assert.equal((await act({ action: "wbGet" })).body.match, null);
            // ⚔️ casual: your rank stays as it is — but it's still one of today's matches
            const c = await act({ action: "wbStart" });
            const f2 = await act({ action: "wbForfeit", runId: c.body.runId });
            assert.deepEqual([f2.status, f2.body.today, f2.body.rankResult, f2.body.ranked], [200, 2, undefined, false]);
            assert.deepEqual(player().rank, { season: "2026-12", rp: 470, best: 2, played: 4 });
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
    test("played to the end: your place is kept, and a new match can start; starting again mid-match gives the old one up (8th)", async () => {
        let s = await act({ action: "wbStart" });
        const id = s.body.runId;
        let round = 1, r;
        do { r = await act({ action: "wbRound", runId: id, round, actions: [] }); round = r.body.match.round; } while (!r.body.over && round < 80);
        assert.equal(r.body.over, true);
        assert.equal(r.body.place, 8, "fielding nobody: last");
        assert.equal(db._data.get("warbandRuns/" + id).place, 8);
        assert.deepEqual(db._data.get("warbandPlayers/player1").last.runId, id);
        assert.equal((await act({ action: "wbRound", runId: id, round, actions: [] })).status, 409);
        const next = await act({ action: "wbStart" });
        assert.notEqual(next.body.runId, id);
        const fresh = await act({ action: "wbStart", fresh: true });
        assert.notEqual(fresh.body.runId, next.body.runId);
        assert.deepEqual([db._data.get("warbandRuns/" + next.body.runId).over, db._data.get("warbandRuns/" + next.body.runId).place, db._data.get("warbandRuns/" + next.body.runId).abandoned], [true, 8, true]);
    });
});
