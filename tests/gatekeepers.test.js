/* 🏯 Gatekeepers (gatekeepers-core.js + api/_gatekeepers.js): the maps, the waves, gold, placing / upgrading /
   selling, the road (walking, holding, the gate), each ability, 🤖 auto and ✋ manual abilities, a match
   played again from its moves, your units (levels, ★, breakthroughs, perks, merging), what a match pays,
   the campaign (a new player can get through the first 30 stages; a maxed squad holds stage 60), 📜 daily and weekly
   missions, 🧰 chests, the site's currencies they pay, 👹 the monsters and their traits, 💎 drops, units you have
   already, 🏆 achievements, 🛒 the shop and 🪙 → 👑, and the server. Run: npm test */
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const W = require("../warband-core.js");
const GK = require("../gatekeepers-core.js");
const { loadUnits } = require("../api/_units.js");
const { ADMIN_UID } = require("../api/_lib.js");

const cat = W.catalog(loadUnits(), { dummies: false }); // (as the game and its server have it: no 🎯 Warband dummies)
const byName = (n) => Object.values(cat).find(c => c.name === n).key;
const SQUADS = {
    cheap: ["Archers", "Infantry", "Catapult", "Sorcerer's Apprentice", "Bone Spearthrower", "Battle Golem"],
    mid: ["Archers", "Bombers", "Magic Archer", "Royal Guard", "Paladin", "Alchemist"],
    strong: ["Sigurd the Ice Mage", "Herald of Flame Harkon", "Huntress", "Bonebreaker", "Ophelia the Spellcaster", "Phoenix"] // (legendaries — one that flies, for the 🪽 fliers)
};
const squad = (n, lv, asc) => SQUADS[n].map(byName).map(k => ({ k, lv: lv || 1, asc: asc || 0 }));
// a match's own bot: 🏯 Gatekeepers 2's for a match started now (v 3), the old one for one from before
const simFor = (m, opts) => (m.v === GK.V3 ? GK.simulate3 : GK.simulate)(cat, m.level, m.squad, { ...(opts || {}), b: m.b }); // (🔨 by the rules it started under)
const ofKind = (kind, attack) => Object.values(cat).filter(c => c.ability.kind === kind && (!attack || c.attack === attack)).sort((a, b) => (a.key < b.key ? -1 : 1))[0].key;
// a level with its waves set by hand: `foes` come out one by one (tick 1, 2…), nothing after them
function lab(units, foes, opts) {
    const o = opts || {};
    const sq = units.map(k => (typeof k === "string" ? { k, lv: o.lv || 1, asc: o.asc || 0 } : k));
    for (const c of Object.values(cat)) if (sq.length < GK.SQUAD && !sq.some(s => s.k === c.key)) sq.push({ k: c.key, lv: 1, asc: 0 });
    const st = GK.newGame(cat, o.stage || 1, sq);
    st.gold = 100000;
    st.L.waves = [foes.map((f, i) => ({ at: f.at != null ? f.at : i * (o.gap != null ? o.gap : 1), k: f.k || "goblin", hp: f.hp || 100000, boss: !!f.boss }))];
    return st;
}
const run = (st, n, ev) => { for (let i = 0; i < n && (st.phase === "wave"); i++) GK.step(cat, st, ev); return st; };
const padFor = (st, k, R) => { const m = st.L.map; R = R || GK.RANGE[cat[k].attack]; return m.pads.map((p, i) => [i, m.path.slice(0, 6).filter(q => Math.hypot(q[0] - p[0], q[1] - p[1]) <= R).length]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]; };
const T0 = Date.UTC(2026, 11, 15, 4, 0); // (noon in Singapore)
// a monster with this trait (and, if there is one, nothing else)
const withTrait = (t) => GK.MON_KEYS.find(k => !GK.MONSTERS[k].boss && GK.MONSTERS[k].traits.length === 1 && GK.MONSTERS[k].traits[0] === t) || GK.MON_KEYS.find(k => !GK.MONSTERS[k].boss && GK.MONSTERS[k].traits.includes(t)) || GK.MON_KEYS.find(k => GK.MONSTERS[k].traits.length === 1 && GK.MONSTERS[k].traits[0] === t);
const holdPad = (st) => st.L.map.pads.map((p, i) => [i, GK.posAt(st.L.map, 3)]).map(([i, q]) => [i, Math.hypot(st.L.map.pads[i][0] - q[0], st.L.map.pads[i][1] - q[1])]).sort((a, b) => a[1] - b[1])[0][0];

describe("🗺️ maps, waves, a match", () => {
    test("every map: a road from the left edge to the right that never doubles back or touches itself; pads beside it, none side by side", () => {
        const ids = [...GK.STAGES.keys()].map(i => i + 1).concat(["d:2026-12-15", "d:2026-12-16", "d:2027-01-01"]);
        ids.forEach(id => {
            const L = GK.level(cat, id), m = L.map, P = m.path;
            assert.equal(P[0][0], 0, `${id}: starts on the left edge`);
            assert.equal(P[P.length - 1][0], GK.COLS - 1, `${id}: ends on the right edge`);
            P.forEach(([c, r], i) => {
                assert.ok(c >= 0 && c < GK.COLS && r >= 0 && r < GK.ROWS, `${id}: on the map`);
                if (i) assert.equal(Math.abs(c - P[i - 1][0]) + Math.abs(r - P[i - 1][1]), 1, `${id}: each tile next to the last`);
                if (i) assert.ok(c >= P[i - 1][0], `${id}: never back to the left`);
                P.forEach(([c2, r2], j) => { if (Math.abs(i - j) > 1) assert.ok(Math.abs(c - c2) + Math.abs(r - r2) > 1, `${id}: tiles ${i} and ${j} touch`); });
            });
            assert.equal(m.pads.length, L.pads, `${id}: ${L.pads} pads`);
            const road = new Set(m.tiles.map(p => p + "")); // (every road: a stage can have more than one)
            m.pads.forEach((p, i) => {
                assert.ok(!road.has(p + ""), `${id}: pad ${p} off the road`);
                assert.ok(m.tiles.some(q => Math.abs(q[0] - p[0]) <= 1 && Math.abs(q[1] - p[1]) <= 1), `${id}: pad ${p} beside a road`);
                m.pads.forEach((q, j) => { if (i !== j) assert.ok(Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > 1, `${id}: pads ${p} and ${q} side by side`); });
            });
            assert.ok(m.route[0][0] < 0 && m.route[m.route.length - 1][0] > GK.COLS - 1);
            assert.deepEqual(GK.posAt(m, 1.5), P[0]); assert.deepEqual(GK.posAt(m, m.length), m.route[m.route.length - 1]);
            assert.equal(m.length, 1.5 + (P.length - 1) + 1.4, `${id}: the route's length`);
        });
    });
    test("🛣️ more roads: from stage 5 every third stage has two (stage 44: three) — each straight in from the top or bottom, down one column, meeting the first far enough from the gate; never beside another road but where it meets; the enemies take turns between them (the boss on the first) and walk on into the gate", () => {
        const draw = (m) => [...Array(GK.ROWS).keys()].map(r => [...Array(GK.COLS).keys()].map(c => (m.path.some(p => p[0] === c && p[1] === r) ? "#" : m.tiles.some(p => p[0] === c && p[1] === r) ? "+" : ".")).join("")).join("\n");
        const ids = [...GK.STAGES.keys()].map(i => i + 1).concat(["d:2026-12-15", "d:2026-12-16", "d:2026-12-17", "d:2027-01-01", "d:2027-01-02"]);
        let many = 0;
        ids.forEach(id => {
            const L = GK.level(cat, id), m = L.map, want = GK.isDaily(id) ? GK.levelInfo(id).L.roads : GK.STAGES[id - 1].roads;
            if (!GK.isDaily(id)) assert.equal(want, GK.roadsOf(id));
            assert.equal(m.roads.length, L.roads, `${id}: its roads`);
            assert.ok(L.roads >= Math.min(2, want) && L.roads <= want, `${id}: ${L.roads} of ${want} roads\n${draw(m)}`);
            if (L.roads > 1) many++;
            assert.equal(m.roads[0].length, m.length, "the first: the map's own route"); assert.deepEqual(m.roads[0].route, m.route);
            const main = new Set(m.path.map(p => p + "")), tiles = m.path.concat(...m.roads.slice(1).map(w => w.tiles));
            assert.deepEqual(m.tiles.map(String).sort(), tiles.map(String).sort(), `${id}: every road's tiles`);
            assert.equal(new Set(m.tiles.map(String)).size, m.tiles.length, `${id}: no tile on two roads`);
            m.roads.slice(1).forEach((w, k) => {
                const col = w.col, first = w.tiles[0], last = w.tiles[w.tiles.length - 1];
                assert.ok(w.tiles.length >= 2 && w.tiles.every(t => t[0] === col), `${id}: straight down one column`);
                assert.equal(first[1], w.from === "top" ? 0 : GK.ROWS - 1, `${id}: from the ${w.from} edge`);
                w.tiles.forEach((t, i) => { if (i) assert.equal(Math.abs(t[1] - w.tiles[i - 1][1]), 1, `${id}: one tile after another`); });
                const join = [col, last[1] + (w.from === "top" ? 1 : -1)];
                assert.ok(main.has(join + ""), `${id}: it meets the first`);
                assert.equal(m.path.filter(p => p[0] === col).length, 1, `${id}: where the first crosses that column`);
                w.tiles.forEach(t => m.path.forEach(p => { if (p[1] !== join[1]) assert.ok(Math.abs(p[0] - t[0]) > 1 || Math.abs(p[1] - t[1]) > 1, `${id}: road ${k + 1} beside the first at ${t}\n${draw(m)}`); }));
                m.roads.slice(1).forEach((o, j) => { if (j !== k) assert.ok(Math.abs(o.col - col) > 2, `${id}: two roads side by side`); });
                // its way: from off its edge, down its column, then on along the first into the gate
                assert.deepEqual(w.route[0], [col, w.from === "top" ? -1.5 : GK.ROWS + 0.5]);
                assert.deepEqual(w.route[w.route.length - 1], m.route[m.route.length - 1], `${id}: into the same gate`);
                assert.ok(w.tail >= GK.JOIN_TAIL * m.length - 1e-9, `${id}: meets it ${w.tail.toFixed(1)} from the gate (of ${m.length.toFixed(1)})`);
                assert.deepEqual(GK.posAt(m, w.length - w.tail, k + 1), join, `${id}: at the meeting`);
                [0.3, 2, w.tail - 0.2].forEach(x => { const a = GK.posAt(m, w.length - x, k + 1), b = GK.posAt(m, m.length - x, 0); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, `${id}: one road from there (${x} from the gate)`); });
            });
            // the waves: taking turns between the roads, each wave; the boss on the first
            L.waves.forEach(list => list.forEach((q, i) => assert.equal(q.r, q.boss ? 0 : i % L.roads, `${id}: who takes which road`)));
        });
        assert.ok(many >= 21, `most of the stages meant to have more than one road have them (${many})`);
        assert.equal(GK.level(cat, 44).roads, 3, "stage 44: three");
        // one road: just as before (the extra roads have their own random numbers — the first road's are the same)
        [1, 2, 3, 4, 6, 7].forEach(n => { const S = GK.STAGES[n - 1], m = GK.level(cat, n).map, old = GK.makeMap("stage:" + n, S.turns, S.pads); assert.deepEqual([m.path, m.pads], [old.path, old.pads], `stage ${n}: as it was`); assert.equal(m.roads.length, 1); });
        // the less tough for it: 1, 2, 3 roads
        assert.deepEqual(GK.ROAD_HP, [1, 0.8, 0.7]);
        const s5 = GK.level(cat, 5), s4 = GK.levelInfo(5);
        assert.equal(s5.roads, 2);
        // a match: the ones on the second road come out at its edge, walk down it, then along the first — and reach the gate
        const st = GK.newGame(cat, 5, squad("cheap")), ev = []; GK.callWave(st, ev);
        const seen = {}; let leaked = 0;
        for (let i = 0; i < 4000 && !GK.over(st); i++) {
            GK.step(cat, st, ev);
            st.enemies.forEach(e => { if (!seen[e.id] && e.d < 0.2) seen[e.id] = { r: e.r, at: e.pos.slice() }; }); // (out of a portal: not a split's)
        }
        leaked = ev.filter(e => e[0] === "leak").length;
        const on2 = Object.values(seen).filter(x => x.r === 1), w2 = s5.map.roads[1];
        assert.ok(on2.length >= 5 && Object.values(seen).filter(x => x.r === 0).length >= 5, "both roads used");
        on2.forEach(x => assert.equal(x.at[0], w2.col, "out of the second road's edge"));
        assert.ok(leaked > 0 && st.phase === "lost", "(nobody defending: they all reach the gate)");
        assert.ok(s4.L.roads === 2);
        // 👻 a helper (a summon) holds and hits only one on its own road — or, past where the roads meet, on the one road
        const held = (er, hr, gap) => {
            const g = GK.newGame(cat, 5, squad("cheap")); GK.callWave(g, []); g.queue = []; g.enemies = [];
            const e = GK.monster(g, "goblin", false, 500, 1, 0, 1, er), roadH = GK.roadOf(g.L.map, hr);
            e.d = e.len - (w2.tail + gap);
            const h = { id: g.nextId++, k: "x", from: -1, r: hr, len: roadH.length, d: roadH.length - (w2.tail + gap - 0.2), until: g.tick + 100, hit: 0, atk: 10 };
            h.pos = GK.posAt(g.L.map, h.d, hr); g.helpers = [h];
            const d0 = e.d; GK.step(cat, g, []);
            return { walked: e.d > d0 + 1e-9, hit: e.hp < 500 };
        };
        assert.deepEqual(held(1, 0, 0.6), { walked: true, hit: false }, "on the second road, before they meet: the first road's helper can't hold it or hit it");
        assert.deepEqual(held(1, 1, 0.6), { walked: false, hit: true }, "on its own road: held and hit");
        assert.deepEqual(held(1, 0, -0.6), { walked: false, hit: true }, "past where they meet: one road — held and hit");
    });
    test("📅 the same level every time; today's map is the same for everyone (Singapore's day); 60 stages in 6 lands", () => {
        assert.deepEqual(GK.level(cat, 4), GK.level(cat, 4));
        assert.deepEqual(GK.level(cat, "d:2026-12-15"), GK.level(cat, "d:2026-12-15"));
        const days = ["2026-12-15", "2026-12-16", "2026-12-17"].map(d => JSON.stringify(GK.level(cat, "d:" + d).map.path));
        assert.equal(new Set(days).size, 3);
        assert.equal(GK.sgDay(Date.UTC(2026, 11, 14, 16, 30)), "2026-12-15"); // 00:30 in Singapore
        assert.equal(GK.sgDay(Date.UTC(2026, 11, 14, 15, 30)), "2026-12-14");
        assert.equal(GK.STAGES.length, 60); assert.equal(GK.CHAPTERS.length, 6); assert.equal(GK.LANDS * GK.PER_LAND, 60);
        assert.deepEqual([1, 10, 11, 20, 21, 30, 31, 40, 41, 50, 51, 60].map(n => GK.STAGES[n - 1].chapter), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
        assert.deepEqual(GK.CHAPTERS.map(C => C.theme), ["green", "ash", "frost", "sand", "swamp", "void"]);
        assert.equal(new Set(GK.STAGES.map(L => L.name)).size, 60, "each stage its own name");
        GK.STAGES.forEach((L, i) => assert.deepEqual(L.lands, [L.chapter], `stage ${i + 1}: its land's monsters`));
        ["2026-12-15", "2026-12-16", "2027-01-01"].forEach(d => { const L = GK.levelInfo("d:" + d).L; assert.equal(L.lands.length, 2); assert.notEqual(L.lands[0], L.lands[1]); assert.equal(L.chapter, L.lands[0]); });
        assert.throws(() => GK.level(cat, 61), /No such stage/); assert.throws(() => GK.level(cat, 0), /No such stage/); assert.throws(() => GK.level(cat, "d:soon"), /No such stage/); assert.throws(() => GK.level(cat, "1.5"), /No such stage/);
        // tougher stage by stage
        for (let n = 2; n <= 60; n++) assert.ok(GK.STAGES[n - 1].hp > GK.STAGES[n - 2].hp && GK.STAGES[n - 1].waves >= GK.STAGES[n - 2].waves, `stage ${n} is tougher`);
        for (let n = 2; n <= 60; n++) assert.ok(GK.suggestedLevel(n) >= GK.suggestedLevel(n - 1) && GK.suggestedLevel(n) <= GK.MAX_LV, `stage ${n}: the level suggested`);
        assert.equal(GK.suggestedLevel(60), GK.MAX_LV);
        // 🎁 a unit for every 5th stage's first clear, to 60 — each a different one, each a real unit
        [35, 40, 45, 50, 55, 60].forEach(n => assert.ok(cat[GK.DROPS[n]], `stage ${n} drops a unit`));
        assert.equal(new Set(Object.values(GK.DROPS)).size, Object.keys(GK.DROPS).length);
    });
    test("🌊 the waves: the land's own monsters (up to the stage's tier — no bosses, no little ones), tougher each wave; at the end its boss (every 10th stage) or a 👑 champion", () => {
        GK.STAGES.forEach((S, i) => {
            const n = i + 1, L = GK.level(cat, n);
            assert.equal(L.waves.length, S.waves);
            L.waves.forEach((w, j) => {
                const last = j === L.waves.length - 1;
                w.forEach((e, x) => { if (!(last && x === w.length - 1)) { const m = GK.MONSTERS[e.k]; assert.ok(m && m.land === S.chapter && m.tier <= S.top && !m.boss && !m.child && !e.boss, `stage ${n}: ${e.k}`); } });
                if (j) assert.ok(w[0].hp / GK.MONSTERS[w[0].k].hp > L.waves[j - 1][0].hp / GK.MONSTERS[L.waves[j - 1][0].k].hp, "tougher each wave");
            });
            const boss = L.waves[L.waves.length - 1].slice(-1)[0], m = GK.MONSTERS[boss.k];
            assert.ok(boss.boss, `stage ${n}: a boss at the end`); assert.equal(L.boss, boss.k);
            if (n % GK.PER_LAND === 0) assert.equal(boss.k, GK.landBoss(S.chapter).key, `stage ${n}: the land's own boss`);
            else assert.ok(!m.boss && m.land === S.chapter && m.tier <= S.top + 1, `stage ${n}: one of the land's own as a champion`);
        });
        // 📅 today's map: two lands' monsters, the first one's boss
        const d = GK.level(cat, "d:2026-12-15"), lands = GK.levelInfo("d:2026-12-15").L.lands;
        d.waves.flat().forEach(e => assert.ok(lands.includes(GK.MONSTERS[e.k].land)));
        assert.equal(d.boss, GK.landBoss(lands[0]).key);
        // a 👑 champion walks slower than its kind (a land's boss: as it is)
        const champ = GK.MONSTERS[GK.level(cat, 3).boss]; assert.equal(GK.enemySpeed(champ, true), champ.spd * 0.7); assert.equal(GK.enemySpeed(GK.landBoss(1), true), GK.landBoss(1).spd);
    });
    test("👹 a stage's enemies, shown before you play it: every one in its waves, counted once; HP, defence, speed and the ❤️ each costs — what the match itself uses", () => {
        [1, 12, 37, 60, "d:2026-12-15"].forEach(id => {
            const L = GK.level(cat, id), list = GK.enemyStats(cat, id), all = L.waves.flat();
            assert.equal(list.reduce((t, f) => t + f.n, 0), all.length, `${id}: every enemy counted`);
            assert.equal(list.filter(f => f.boss).length, 1, `${id}: one boss`); assert.ok(list[list.length - 1].boss, "the boss last");
            list.forEach(f => {
                const mine = all.filter(q => q.k === f.k && q.boss === f.boss);
                assert.equal(f.n, mine.length); assert.equal(f.hpMin, Math.min(...mine.map(q => q.hp))); assert.equal(f.hpMax, Math.max(...mine.map(q => q.hp)));
                assert.equal(f.from, L.waves.findIndex(w => w.some(q => q.k === f.k && q.boss === f.boss)) + 1);
                assert.equal(f.def, GK.MONSTERS[f.k].def); assert.equal(f.cost, f.boss ? 5 : 1); assert.deepEqual(f.traits, GK.MONSTERS[f.k].traits);
            });
        });
        // 👟 the speed shown is the speed it walks at (and its defence the one that cuts your damage)
        const st = GK.newGame(cat, 12, squad("cheap", 1)), ev = []; GK.callWave(st, ev);
        for (let i = 0; i < 40; i++) GK.step(cat, st, ev);
        const shown = GK.enemyStats(cat, 12);
        st.enemies.forEach(e => { const f = shown.find(x => x.k === e.k && x.boss === e.boss); assert.equal(e.spd, f.spd); assert.equal(e.def, f.def); });
        assert.ok(st.enemies.length > 0);
    });
    test("💰 placing, upgrading (▲) and selling: your squad only (1–6, each once), on a free pad, if you can pay", () => {
        const sq = squad("mid");
        assert.throws(() => GK.newGame(cat, 1, []), /at least one/);
        assert.equal(GK.newGame(cat, 1, sq.slice(0, 2)).squad.length, 2, "a squad of 2 is fine");
        assert.equal(GK.newGame(cat, 1, [...sq.slice(0, 3), sq[0]]).squad.length, 3, "no unit twice");
        assert.equal(GK.newGame(cat, 1, [...sq, { k: byName("Huntress") }]).squad.length, 6, "6 at most");
        assert.deepEqual(GK.cleanSquad(cat, [{ k: sq[0].k, lv: 500, asc: 9 }])[0], { k: sq[0].k, lv: 100, asc: 5 });
        const st = GK.newGame(cat, 1, sq);
        assert.equal(st.gold, GK.START_GOLD); assert.equal(st.lives, GK.START_LIVES);
        const c = cat[sq[0].k], cost = GK.placeCost(c);
        GK.place(cat, st, 0, 0);
        assert.equal(st.gold, GK.START_GOLD - cost);
        assert.throws(() => GK.place(cat, st, 1, 0), /on the map already/);
        assert.throws(() => GK.place(cat, st, 0, 1), /already/);
        assert.throws(() => GK.place(cat, st, 1, 6), /isn't in your squad/);
        assert.throws(() => GK.place(cat, st, 99, 1), /No such pad/);
        st.gold = 10; assert.throws(() => GK.place(cat, st, 1, 1), /Not enough gold/);
        st.gold = 1000;
        GK.upgrade(cat, st, 0); assert.equal(st.towers[0].star, 2); assert.equal(st.gold, 1000 - GK.upgradeCost(c, 1));
        GK.upgrade(cat, st, 0); assert.equal(st.towers[0].star, 3);
        assert.throws(() => GK.upgrade(cat, st, 0), /▲3 already/);
        const spent = cost + GK.upgradeCost(c, 1) + GK.upgradeCost(c, 2), before = st.gold;
        assert.equal(GK.sell(cat, st, 0), Math.floor(spent * GK.SELL_BACK));
        assert.equal(st.gold, before + Math.floor(spent * GK.SELL_BACK)); assert.equal(st.towers.length, 0);
        GK.place(cat, st, 2, 0); // (sold: it can go back on)
        assert.ok(GK.placeCost(cat[byName("Archers")]) < GK.placeCost(cat[byName("Herald of Flame Harkon")]), "a dearer unit costs more");
    });
    test("🏰 an enemy at the gate costs a ❤️ (a 👑 boss five); none left: the level's lost; ★ by the ❤️ kept", () => {
        const st = lab([], [{ hp: 9e9 }, { hp: 9e9, boss: true }], { gap: 1 });
        const ev = []; GK.callWave(st, ev); run(st, 400, ev);
        assert.deepEqual(ev.filter(e => e[0] === "leak").map(e => e[2]), [1, 5]);
        assert.equal(st.lives, GK.START_LIVES - 6);
        const st2 = lab([], [...Array(25)].map(() => ({ hp: 9e9 })), { gap: 3 });
        GK.callWave(st2); run(st2, 2000);
        assert.equal(st2.phase, "lost"); assert.equal(st2.lives, 0);
        const won = (lives) => ({ phase: "won", lives });
        assert.equal(GK.starsFor(won(20)), 3); assert.equal(GK.starsFor(won(19)), 2); assert.equal(GK.starsFor(won(15)), 2); assert.equal(GK.starsFor(won(14)), 1); assert.equal(GK.starsFor({ phase: "lost", lives: 0 }), 0);
    });
    test("🛑 a melee unit holds who reaches it — one at a time (two at ▲2), each once; never a boss; ➕ Hold firm: one more, longer", () => {
        const melee = byName("Royal Guard");
        const st = lab([melee], [{ hp: 9e9 }, { hp: 9e9 }, { hp: 9e9, boss: true }], { gap: 40 });
        const pad = holdPad(st);
        GK.place(cat, st, pad, 0);
        const ev = []; GK.callWave(st, ev);
        let held = null, still = 0;
        for (let i = 0; i < 400 && st.phase === "wave"; i++) {
            const before = st.enemies.map(e => [e.id, e.d]);
            GK.step(cat, st, ev);
            const h = st.enemies.filter(e => e.holdBy);
            assert.ok(h.length <= 1, "one at a time at ▲1");
            assert.ok(!st.enemies.some(e => e.boss && e.holdBy), "never a boss");
            h.forEach(e => { const b = before.find(x => x[0] === e.id); if (b && b[1] === e.d) { still++; held = e.id; } });
        }
        assert.ok(held && still >= 8, `held still for a moment (${still} ticks)`);
        const holds = ev.filter(e => e[0] === "hold");
        assert.equal(new Set(holds.map(e => e[2])).size, holds.length, "each enemy held once");
        assert.equal(holds.length, 2, "both troops held, not the boss");
        const most = (asc, tiers) => {
            const s = lab([melee], [{ hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }], { gap: 0, asc });
            GK.place(cat, s, pad, 0); for (let i = 1; i < tiers; i++) GK.upgrade(cat, s, pad);
            GK.callWave(s); let m = 0, longest = 0;
            for (let i = 0; i < 300 && s.phase === "wave"; i++) { GK.step(cat, s); m = Math.max(m, s.enemies.filter(e => e.holdBy).length); s.enemies.forEach(e => { longest = Math.max(longest, e.holdT); }); }
            return [m, longest];
        };
        assert.equal(most(0, 2)[0], 2, "two at ▲2");
        const [m3, long3] = most(3, 1), [, long0] = most(0, 1);
        assert.equal(m3, 2, "Hold firm (★★★★): one more at ▲1");
        assert.ok(long3 > long0 * 1.4, `and longer (${long3} vs ${long0})`);
    });
    test("✨ abilities: a meteor hits a crowd, a stun stops them, fear sends them back, a war song speeds units up, healing brings a ❤️ back, a helper holds the road", () => {
        const setup = (k, opts) => {
            const st = lab([k], [{ hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }], { gap: 0, ...(opts || {}) });
            GK.place(cat, st, padFor(st, k), 0); st.towers[0].ab = 0;
            const ev = []; GK.callWave(st, ev);
            return { st, ev };
        };
        const firstSkill = (st, ev) => { for (let i = 0; i < 300; i++) { GK.step(cat, st, ev); const s = ev.find(e => e[0] === "skill"); if (s) return s; } return null; };
        {   const { st, ev } = setup(ofKind("blast", "Ranged")); const s = firstSkill(st, ev);
            assert.equal(s[2], "blast"); assert.ok(s[4].length >= 2, `a meteor hits ${s[4].length}`); }
        {   const { st, ev } = setup(ofKind("stun", "Ranged")); const s = firstSkill(st, ev);
            const hit = st.enemies.filter(e => s[4].some(h => h[0] === e.id));
            assert.ok(hit.length && hit.every(e => e.stunT > 0));
            const d = hit.map(e => e.d); GK.step(cat, st); assert.deepEqual(hit.map(e => e.d), d, "stunned: they don't move"); }
        {   const k = ofKind("fear"); const { st, ev } = setup(k); let s = null, d0 = null;
            for (let i = 0; i < 300 && !s; i++) { d0 = st.enemies.map(e => [e.id, e.d]); GK.step(cat, st, ev); s = ev.find(e => e[0] === "skill"); }
            assert.equal(s[2], "fear"); run(st, 6);
            assert.ok(st.enemies.some(e => { const b = d0.find(x => x[0] === e.id); return b && e.d < b[1] - 1; }), "scared back down the road"); }
        {   const k = ofKind("rally"); const { st, ev } = setup(k); const s = firstSkill(st, ev);
            assert.equal(s[2], "rally"); assert.ok(st.towers[0].hasteT > 0 && s[6].includes(st.towers[0].id));
            const gaps = []; let last = null;
            for (let i = 0; i < 40; i++) { const e2 = []; GK.step(cat, st, e2); if (e2.some(e => e[0] === "hit" && e[1] === st.towers[0].id && e[5] === "a")) { if (last != null) gaps.push(st.tick - last); last = st.tick; } }
            assert.ok(gaps.length && Math.max(...gaps) < Math.round(GK.TPS / cat[k].aspd), `faster: ${gaps}`); }
        {   const k = ofKind("heal"); const { st, ev } = setup(k); st.lives = 17; const s = firstSkill(st, ev);
            assert.equal(s[2], "heal"); assert.equal(st.lives, 18); assert.equal(s[5], 18);
            st.lives = GK.START_LIVES; st.towers[0].ab = 0; ev.length = 0; firstSkill(st, ev); assert.equal(st.lives, GK.START_LIVES, "never over 20"); }
        {   const k = ofKind("summon"); const { st, ev } = setup(k); const s = firstSkill(st, ev);
            assert.equal(s[2], "summon"); assert.equal(st.helpers.length, 1);
            const h = st.helpers[0];
            for (let i = 0; i < 50 && !st.enemies.some(e => h.d - e.d < 0.4); i++) GK.step(cat, st);
            const at = st.enemies.filter(e => h.d - e.d < 0.45 && h.d - e.d > -0.05 && !e.stunT && !e.holdT).map(e => [e.id, e.d]);
            run(st, 10);
            assert.ok(at.length && at.every(([id, d]) => { const e = st.enemies.find(x => x.id === id); return !e || e.d === d; }), "they're held at the helper");
            run(st, 6 * GK.TPS); assert.equal(st.helpers.length, 0, "it goes after 6 s"); }
        {   const k = ofKind("volley", "Ranged"); const { st, ev } = setup(k); const s = firstSkill(st, ev);
            assert.equal(s[2], "volley"); assert.equal(s[4].length, 3); }
        // 🌟 awakened: the ability 50% stronger (a strike: its hit)
        {   const k = ofKind("strike", "Ranged");
            const hit = (asc) => { const { st, ev } = setup(k, { asc, lv: 100 }); const s = firstSkill(st, ev); return s[4][0][1]; };
            const a4 = hit(4), a5 = hit(5); assert.ok(Math.abs(a5 / a4 - 1.5) < 0.02, `awakened: ${a5} vs ${a4}`); }
        // every unit's ability means something here; ⏱️ Quick hands: 20% sooner
        Object.values(cat).forEach(c => { assert.ok(GK.ABILITIES[c.ability.kind], c.name); assert.ok(GK.abCd(c, 0) >= 4 * GK.TPS); assert.equal(GK.abCd(c, 2), Math.round(GK.abCd(c, 0) * 0.8)); });
    });
    test("🌊 a wave's gold comes when it's all gone — even if the next was called early; calling early pays the seconds left", () => {
        const st = GK.newGame(cat, 1, squad("mid"));
        const ev = []; GK.callWave(st, ev);
        while (st.queue.length) GK.step(cat, st, ev);
        run(st, 5, ev);
        const left = Math.floor((st.nextAt - st.tick) / GK.TPS), g = st.gold;
        assert.equal(GK.callWave(st, ev), left); assert.equal(st.gold, g + left);
        assert.equal(st.wave, 2);
        run(st, 3000, ev);
        assert.deepEqual(ev.filter(e => e[0] === "cleared").map(e => e[1]).slice(0, 2), [1, 2], "wave 1's pay too");
        const busy = GK.newGame(cat, 1, squad("mid")); busy.queue = [{}];
        assert.throws(() => GK.callWave(busy), /still coming/);
    });
    test("📈 a unit's level makes it hit harder (and its perks reach further): a stage lost at level 1 is won at level 40", () => {
        assert.equal(GK.power(1, 0), 1); assert.ok(GK.power(30, 0) > 2 && GK.power(100, 4) / GK.power(100, 3) === 1.2);
        const at = (lv, asc) => { const st = lab([{ k: byName("Archers"), lv, asc }], [{ hp: 9e9 }]); GK.place(cat, st, padFor(st, byName("Archers")), 0); st.towers[0].ab = 99999; const ev = []; GK.callWave(st, ev); run(st, 200, ev); return ev.find(e => e[0] === "hit" && e[5] === "a")[3]; };
        assert.ok(at(40, 0) > at(1, 0) * 2.4, "level 40: well over twice the damage");
        assert.equal(GK.newGame(cat, 1, [{ k: byName("Archers"), lv: 30, asc: 1 }]).squad[0].asc, 1);
        const st = lab([{ k: byName("Archers"), lv: 30, asc: 1 }], [{ hp: 9e9 }]); GK.place(cat, st, 0, 0);
        const st0 = lab([{ k: byName("Archers"), lv: 30, asc: 0 }], [{ hp: 9e9 }]); GK.place(cat, st0, 0, 0);
        assert.ok(GK.aimOf(cat, st, st.towers[0]).f.range > GK.aimOf(cat, st0, st0.towers[0]).f.range, "🎯 Keen eye: further");
        // ➕ piercing shots (a ranged unit at ★★★★): every 4th attack also hits 2 more, for 60%
        const pierce = (asc) => { const k = byName("Archers"); assert.ok(!cat[k].splash); const s = lab([{ k, lv: 50, asc }], [{ hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }], { gap: 0 }); GK.place(cat, s, padFor(s, k), 0); s.towers[0].ab = 99999; const ev = []; GK.callWave(s, ev); run(s, 300, ev); const hits = ev.filter(e => e[0] === "hit" && e[1] === s.towers[0].id); return { a: hits.filter(e => e[5] === "a"), p: hits.filter(e => e[5] === "p") }; };
        const p2 = pierce(2), p3 = pierce(3);
        assert.equal(p2.p.length, 0, "no piercing before ★★★★");
        assert.ok(p3.a.length >= 4 && p3.p.length === 2 * Math.floor(p3.a.length / 4), `piercing: ${p3.p.length} extra hits for ${p3.a.length} attacks`);
        assert.ok(Math.abs(p3.p[0][3] / p3.a[0][3] - 0.6) < 0.05, `at 60% (${p3.p[0][3]} vs ${p3.a[0][3]})`);
        // (the squad you'd have there: your first hero, the 3 troops, and the units stages 1 and 2 give — 🏹 ones, for the 🪽 fliers)
        const n = 20, starters = [GK.STARTERS[0], ...GK.START_TROOPS, GK.DROPS[1], GK.DROPS[2]];
        assert.ok(!GK.simulate(cat, n, starters.map(k => ({ k, lv: 1, asc: 0 }))).won, `stage ${n}: lost at level 1`);
        assert.ok(GK.simulate(cat, n, starters.map(k => ({ k, lv: 40, asc: 2 }))).won, `stage ${n}: won at level 40`);
    });
});

describe("🤖 auto / ✋ manual, and a match played again from its moves", () => {
    test("✋ manual: a unit waits, ready, until you use it — then its countdown starts again; 🤖 auto: by itself", () => {
        const k = ofKind("strike", "Ranged");
        const mk = () => { const st = lab([k], [{ hp: 9e9 }, { hp: 9e9 }, { hp: 9e9 }], { gap: 0 }); GK.place(cat, st, padFor(st, k), 0); st.towers[0].ab = 0; return st; };
        const auto = mk(), ev1 = []; GK.callWave(auto, ev1); run(auto, 80, ev1);
        assert.ok(ev1.some(e => e[0] === "skill"), "auto: it used it");
        const man = mk(); GK.setAuto(man, false); assert.equal(man.towers[0].auto, false);
        const ev2 = []; assert.throws(() => GK.cast(cat, man, man.towers[0].id), /Start the first wave/);
        GK.callWave(man, ev2);
        let inReach = 0;
        for (let i = 0; i < 300 && inReach < 20; i++) { GK.step(cat, man, ev2); if (GK.aimOf(cat, man, man.towers[0]).target) inReach++; }
        assert.equal(inReach, 20, "enemies in its reach for 2 s");
        assert.ok(!ev2.some(e => e[0] === "skill"), "manual: it waits");
        assert.equal(man.towers[0].ab, 0, "…ready");
        const t = man.towers[0];
        GK.cast(cat, man, t.id, ev2);
        assert.ok(ev2.some(e => e[0] === "skill" && e[1] === t.id), "used when you tap it");
        assert.equal(t.ab, GK.abCd(cat[k], 0)); assert.equal(man.casts, 1);
        assert.throws(() => GK.cast(cat, man, t.id), /Not ready/);
        assert.throws(() => GK.cast(cat, man, 999), /No such unit/);
        // one unit at a time; units placed after: as the switch is
        GK.setMode(man, t.id, true); assert.equal(t.auto, true);
        man.towers[0].ab = 0; man.gold = 9999; GK.place(cat, man, (padFor(man, k) + 1) % man.L.map.pads.length, 1); assert.equal(man.towers[1].auto, false);
        // most abilities need an enemy in reach; a war song or a blessing doesn't
        const st = lab([k], [{ hp: 9e9, at: 500 }], { gap: 0 }); GK.place(cat, st, 0, 0); st.towers[0].ab = 0; GK.setAuto(st, false); GK.callWave(st);
        GK.step(cat, st); assert.throws(() => GK.cast(cat, st, st.towers[0].id), /No enemy in reach/);
        const rk = ofKind("rally"); const st2 = lab([rk], [{ hp: 9e9, at: 500 }]); GK.place(cat, st2, 0, 0); st2.towers[0].ab = 0; GK.setAuto(st2, false); GK.callWave(st2); GK.step(cat, st2);
        GK.cast(cat, st2, st2.towers[0].id); assert.ok(st2.towers[0].hasteT > 0);
    });
    test("📼 played again from its moves (places, upgrades, sells, calls, casts, switches), a match comes out exactly the same", () => {
        for (const [id, q, opts] of [[1, "mid", {}], [3, "cheap", { manual: true }], [6, "strong", { manual: true }], ["d:2026-12-15", "mid", {}]]) {
            const r = GK.simulate(cat, id, squad(q), opts);
            const rp = GK.replay(cat, id, squad(q), r.log);
            assert.deepEqual([rp.phase, rp.tick, rp.lives, rp.kills, rp.gold, rp.casts], [r.st.phase, r.st.tick, r.st.lives, r.st.kills, r.st.gold, r.st.casts], `${id}: the same`);
            if (opts.manual) assert.ok(r.log.some(m => m[1] === "cast") && r.st.casts > 5, "with casts");
        }
        // a hand-made match: sell, switch one, cast — the same again
        const sq = squad("mid"), st = GK.newGame(cat, 2, sq), log = [];
        const mv = (m) => { try { GK.input(cat, st, [st.tick, ...m]); log.push([st.tick, ...m]); } catch (e) { /* (not made: not kept) */ } };
        mv(["auto", false]); mv(["place", 0, 0]); mv(["place", 3, 1]); mv(["call"]);
        for (let i = 0; i < 2500 && !GK.over(st); i++) {
            if (i === 50) mv(["sell", 3]);
            if (i === 60) mv(["place", 5, 2]);
            if (i === 70) mv(["mode", st.towers[0].id, true]);
            st.towers.forEach(t => { if (!t.auto && t.ab <= 0) mv(["cast", t.id]); });
            if (i % 40 === 0) mv(["up", 0]);
            GK.step(cat, st);
        }
        assert.ok(log.some(m => m[1] === "sell") && log.some(m => m[1] === "mode") && log.some(m => m[1] === "cast") && log.some(m => m[1] === "up"), JSON.stringify(log.map(m => m[1])));
        const rp = GK.replay(cat, 2, sq, log);
        assert.deepEqual([rp.tick, rp.lives, rp.kills, rp.gold, rp.casts, rp.towers.map(t => [t.pad, t.star, t.auto])], [st.tick, st.lives, st.kills, st.gold, st.casts, st.towers.map(t => [t.pad, t.star, t.auto])]);
    });
    test("📼 moves that couldn't be made are left out; junk is dropped; no moves: the units on the map (none) fight on — it's lost", () => {
        const sq = squad("mid");
        const idle = GK.replay(cat, 1, sq, []);
        assert.equal(idle.phase, "lost");
        const junk = GK.replay(cat, 1, sq, [[0, "place", 0, 0], [0, "place", 0, 1], [0, "place", 1, 0], [0, "nuke"], "x", [0, "place", "1", 1], [-5, "call"], [0, "gold", 9999], [0, "call"]]);
        assert.equal(junk.towers.length, 1, "only the one move that could be made");
        assert.deepEqual(GK.cleanLog([[0, "call"], [1.5, "call"], [0, "place", {}], null]), [[0, "call"]]);
        assert.equal(GK.cleanLog([...Array(5000)].map(() => [0, "call"])).length, 4000);
        // 💰 a place you couldn't pay for: not made, here either
        const poor = GK.replay(cat, 1, squad("strong"), [[0, "place", 0, 0], [0, "place", 1, 1], [0, "place", 2, 2], [0, "place", 3, 3], [0, "call"]]);
        assert.ok(poor.towers.length < 4);
    });
});

describe("🧙 your account: the first hero, levels, ★, breakthroughs, merging", () => {
    const fresh = (k) => { const p = GK.newAccount(); GK.pickStarter(cat, p, k || GK.STARTERS[1]); return p; };
    test("🎬 the first hero: one of the three, once — with the three starting troops and 👑 200", () => {
        const p = GK.newAccount();
        assert.throws(() => GK.pickStarter(cat, p, byName("Herald of Flame Harkon")), /one of the three/);
        GK.pickStarter(cat, p, "undeadGunner");
        assert.deepEqual(p.units.map(u => u.k), ["undeadGunner", ...GK.START_TROOPS]);
        assert.ok(p.units.every(u => u.lv === 1 && u.xp === 0 && u.asc === 0));
        assert.equal(p.crowns, GK.START_CROWNS); assert.deepEqual(p.squad, p.units.map(u => u.id));
        assert.throws(() => GK.pickStarter(cat, p, "general"), /already/);
        GK.STARTERS.forEach(k => assert.equal(cat[k].type, "hero")); GK.STARTERS.forEach(k => assert.equal(cat[k].rarity, "rare"));
    });
    test("⬆ a level needs its XP and costs 👑; it stops at 30, 50, 70, 90 until it breaks through (✴️ + 👑): a ★ and a perk each; 100: awakened ★★★★★", () => {
        const p = fresh(), u = p.units[0];
        assert.throws(() => GK.levelUp(p, u.id, 1), /more XP/);
        u.xp = GK.xpNeed(1); p.crowns = 0;
        assert.throws(() => GK.levelUp(p, u.id, 1), /Not enough 👑/);
        p.crowns = 10000;
        assert.deepEqual(GK.levelUp(p, u.id, 1), { unit: u, levels: 1, crowns: GK.levelCost(1) });
        assert.equal(u.lv, 2); assert.equal(u.xp, 0); assert.equal(p.crowns, 10000 - GK.levelCost(1));
        assert.throws(() => GK.levelUp(p, "u999", 1), /don't have/);
        // many at once: as many as the XP and 👑 allow, up to the cap
        u.xp = 10 ** 7; p.crowns = 10 ** 7;
        const r = GK.levelUp(p, u.id, 100);
        assert.equal(u.lv, 30); assert.equal(r.levels, 28);
        assert.throws(() => GK.levelUp(p, u.id, 1), /break through/);
        assert.equal(GK.starsOf(u), 1);
        const ladder = [];
        for (let i = 0; i < 5; i++) {
            const before = { s: p.stones, c: p.crowns };
            p.stones = 0; assert.throws(() => GK.ascend(p, u.id), /gatestones/); p.stones = before.s + 1000;
            const cost = GK.ASCEND[u.asc]; const s0 = p.stones, c0 = p.crowns;
            GK.ascend(p, u.id);
            assert.equal(p.stones, s0 - cost.stones); assert.equal(p.crowns, c0 - cost.crowns);
            ladder.push([u.lv, GK.starsOf(u), GK.capOf(u.asc)]);
            if (u.asc < 5) { assert.throws(() => GK.ascend(p, u.id), /Reach level/); GK.levelUp(p, u.id, 100); }
        }
        assert.deepEqual(ladder, [[30, 2, 50], [50, 3, 70], [70, 4, 90], [90, 4, 100], [100, 5, 100]]);
        assert.throws(() => GK.ascend(p, u.id), /awakened already/); assert.throws(() => GK.levelUp(p, u.id, 1), /top level/);
        assert.equal(GK.starsOf({ asc: 0 }), 1);
        // perks: one for each breakthrough
        const perks = GK.perksOf(cat[u.k], 3);
        assert.deepEqual(perks.map(x => x.on), [true, true, true, false, false]);
        assert.match(GK.perksOf(cat[byName("Archers")], 0)[2].desc, /Piercing/); assert.match(GK.perksOf(cat[byName("Infantry")], 0)[2].desc, /Hold firm/);
        assert.ok(GK.xpNeed(50) > GK.xpNeed(10) && GK.levelCost(50) > GK.levelCost(10), "higher levels cost more");
    });
    test("🔥 merging: the others are gone (and out of the squad); it gets their XP — never itself, never your last unit", () => {
        const p = fresh(), [a, b, c] = p.units;
        b.lv = 5; b.xp = 7;
        const want = GK.mergeXp(cat, b) + GK.mergeXp(cat, c);
        assert.equal(GK.mergeXp(cat, b), GK.MERGE_BASE[cat[b.k].rarity] + Math.floor(0.8 * (GK.xpToReach(5) + 7)));
        assert.deepEqual(GK.merge(cat, p, a.id, [b.id, c.id, b.id]), { unit: a, xp: want, gone: 2 });
        assert.equal(a.xp, want); assert.equal(p.units.length, 2); assert.ok(!p.squad.includes(b.id) && !p.squad.includes(c.id));
        assert.throws(() => GK.merge(cat, p, a.id, [a.id]), /itself/);
        assert.throws(() => GK.merge(cat, p, a.id, []), /Pick a unit/);
        assert.throws(() => GK.merge(cat, p, a.id, ["u99"]), /don't have/);
        const only = GK.newAccount(); GK.addUnit(only, "archer"); GK.addUnit(only, "infantry");
        assert.throws(() => GK.merge(cat, only, only.units[0].id, [only.units[0].id, only.units[1].id]), /itself/);
        assert.ok(GK.mergeXp(cat, { k: byName("Herald of Flame Harkon"), lv: 1, xp: 0 }) > GK.mergeXp(cat, { k: "archer", lv: 1, xp: 0 }), "a rarer one gives more");
    });
    test("🧹 an account from the database: anything broken is cleaned, nothing made up", () => {
        assert.deepEqual(GK.cleanAccount(null), GK.newAccount());
        const p = GK.cleanAccount({ starter: "general", crowns: -5, stones: "7", units: [{ id: "u3", k: "archer", lv: 900, xp: -1, asc: 12 }, { k: "x" }, null], stars: { 1: 3, 2: 9, 99: 3, x: 1 }, squad: ["u3", "u8"], daily: { day: "2026-12-15", stars: 2, paid: "yes" }, match: { id: "m1", level: 3 } });
        assert.equal(p.crowns, 0); assert.equal(p.stones, 7);
        assert.deepEqual(p.units, [{ id: "u3", k: "archer", lv: 100, xp: 0, asc: 5 }]);
        assert.equal(p.nextUid, 4); assert.deepEqual(p.stars, { 1: 3, 2: 3 }); assert.deepEqual(p.squad, ["u3"]);
        assert.deepEqual(p.daily, { day: "2026-12-15", stars: 2, paid: false });
        // 📜 missions and 🧰 chests: cleaned too
        const q = GK.cleanAccount({ q: { d: { key: "2026-12-15", p: [3, -2, "x", 9.7], c: [true, "yes"], all: 1 }, w: { p: [1] } }, chests: [{ id: "c4", t: "gold" }, { id: "c5", t: "diamond" }, { t: "wood" }, null], dust: { day: "2026-12-15", n: 99 }, winDay: 5 });
        assert.deepEqual(q.q.d, { key: "2026-12-15", p: [3, 0, 0, 9, 0], c: [true, false, false, false, false], all: false });
        assert.equal(q.q.w, null);
        assert.deepEqual(q.chests, [{ id: "c4", t: "gold" }]); assert.equal(q.nextCid, 5);
        assert.deepEqual(q.dust, { day: "2026-12-15", n: GK.DUST_CHESTS }); assert.equal(q.winDay, null);
        const many = GK.cleanAccount({ chests: Array.from({ length: 50 }, (_, i) => ({ id: "c" + i, t: "wood" })) });
        assert.equal(many.chests.length, GK.MAX_CHESTS);
    });
});

describe("📜 daily and weekly missions, 🧰 chests", () => {
    const fresh = () => { const p = GK.newAccount(); GK.pickStarter(cat, p, GK.STARTERS[0]); return GK.rollQuests(p, T0); };
    const play = (p, level, at, opts) => { const m = GK.startMatch(cat, p, level, p.squad, at, "m" + Math.random()); const r = simFor(m, opts); return GK.finishMatch(cat, p, m.id, r.log, at + 3600e3, () => 0.99); };
    const DAY = 86400e3;
    test("the day's 5 (play 3, then 4 others) and the week's 5: the same for everyone, new each day / week (Singapore's)", () => {
        const d = GK.missionsFor("d", "2026-12-15");
        assert.equal(d.length, 5); assert.deepEqual(d[0], { k: "play", n: 3 });
        assert.equal(new Set(d.map(m => m.k)).size, 5, "five different ones");
        assert.deepEqual(GK.missionsFor("d", "2026-12-15"), d, "the same for everyone");
        const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map(k => JSON.stringify(GK.missionsFor("d", k)));
        assert.ok(new Set(days).size >= 3, "they change from day to day");
        const w = GK.missionsFor("w", "2026-12-14");
        assert.equal(w.length, 5); assert.equal(new Set(w.map(m => m.k)).size, 5);
        [...d, ...w].forEach(m => assert.ok(GK.MISSIONS[m.k] && m.n > 0 && GK.MISSIONS[m.k].text(m.n).length > 5, m.k));
        // the week starts on Monday (in Singapore)
        assert.equal(GK.sgWeek(T0), "2026-12-14"); // (Tuesday the 15th)
        assert.equal(GK.sgWeek(Date.UTC(2026, 11, 20, 15, 59)), "2026-12-14"); // Sunday, 23:59 in Singapore
        assert.equal(GK.sgWeek(Date.UTC(2026, 11, 20, 16, 0)), "2026-12-21"); // Monday, 00:00
        // a new day: the day's missions start again; the week's carry on (to Monday)
        const p = fresh(); GK.bump(p, "play", 2); GK.bump(p, "win", 1);
        const dp = p.q.d.p.slice(), wp = p.q.w.p.slice();
        assert.equal(dp[0], 2);
        GK.rollQuests(p, T0 + 3600e3); assert.deepEqual(p.q.d.p, dp, "the same day: kept");
        GK.rollQuests(p, T0 + DAY); assert.deepEqual(p.q.d.p, [0, 0, 0, 0, 0], "the next day: from nothing"); assert.equal(p.q.d.key, "2026-12-16");
        assert.deepEqual(p.q.w.p, wp, "the week's: kept");
        GK.rollQuests(p, T0 + 6 * DAY); assert.equal(p.q.w.key, "2026-12-21"); assert.deepEqual(p.q.w.p, [0, 0, 0, 0, 0]);
    });
    test("📈 what counts: matches played / won / ★★★, enemies, bosses, today's map, abilities used by hand, upgrades, levels, 👑 spent, chests — never past the goal", () => {
        const p = fresh(), day = GK.missionsFor("d", p.q.d.key), week = GK.missionsFor("w", p.q.w.key);
        // a real match, played by hand (✋ casts, ▲ upgrades)
        const r = play(p, 1, T0, { manual: true });
        assert.ok(r.won);
        assert.equal(p.q.d.p[0], 1, "played: 1 of 3");
        // every kind of counter goes where it should — straight from the core's own bump
        const q = fresh();
        GK.bump(q, "kills", 150); GK.bump(q, "kills", 999);
        const qi = GK.missionsFor("d", q.q.d.key).findIndex(m => m.k === "kills");
        if (qi >= 0) assert.equal(q.q.d.p[qi], 200, "never past the goal");
        assert.deepEqual(GK.bump(q, "play", 0), [], "nothing done: nothing counted");
        const done = GK.bump(q, "play", 5);
        assert.ok(done.some(x => x.kind === "d" && x.i === 0 && x.k === "play"), "listed when finished");
        assert.equal(q.q.d.p[0], 3);
        assert.deepEqual(GK.bump(q, "play", 1).filter(x => x.kind === "d"), [], "finished already: not listed again");
        // the match's own numbers
        const m2 = GK.startMatch(cat, p, 1, p.squad, T0, "mx"), sim = simFor(m2, { manual: true });
        const before = { d: p.q.d.p.slice(), w: p.q.w.p.slice() };
        const res = GK.finishMatch(cat, p, "mx", sim.log, T0 + 3600e3, () => 0.99);
        assert.ok(sim.st.casts > 0 && sim.st.ups > 0 && sim.st.bosses === 1, "the match counted its casts, upgrades and its boss");
        const want = { play: 1, win: 1, three: res.stars === 3 ? 1 : 0, kills: sim.st.kills, boss: 1, cast: sim.st.casts, upgrade: sim.st.ups, daily: 0 };
        [["d", day], ["w", week]].forEach(([kind, list]) => list.forEach((m, i) => {
            if (!(m.k in want)) return;
            assert.equal(p.q[kind].p[i], Math.min(m.n, before[kind][i] + want[m.k]), `${kind} ${m.k}`);
        }));
        assert.ok(Array.isArray(res.missions));
        // ⬆ levels and 👑 spent (on a week that has both)
        const wk = ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"].find(k => { const l = GK.missionsFor("w", k); return l.some(m => m.k === "level") && l.some(m => m.k === "spend"); });
        assert.ok(wk, "a week with both");
        const y = fresh(); y.crowns = 1e6; y.units[0].xp = 1e6; y.q.w = { key: wk, p: [0, 0, 0, 0, 0], c: [false, false, false, false, false], all: false };
        const yl = GK.missionsFor("w", wk), yr = GK.levelUp(y, y.units[0].id, 5);
        assert.equal(y.q.w.p[yl.findIndex(m => m.k === "level")], 5); assert.equal(y.q.w.p[yl.findIndex(m => m.k === "spend")], yr.crowns);
        y.units[0].lv = 30; y.stones = 100; const c0 = y.crowns, s0 = y.q.w.p[yl.findIndex(m => m.k === "spend")];
        GK.ascend(y, y.units[0].id);
        assert.equal(y.q.w.p[yl.findIndex(m => m.k === "spend")], s0 + (c0 - y.crowns), "a breakthrough's 👑 count");
    });
    test("🎁 claiming: only when done, each once; the day's pays 👑 ✴️ XP + ✨ 30; all five: a 🥇 chest + 🪙 2 ✨ 100 💗 2 — the week's: a 🥈 + ✨ 150 each, all five: a 👑 Royal chest + 🪙 8 ✨ 300 💗 5 🧰 1", () => {
        const p = fresh(), list = GK.missionsFor("d", p.q.d.key);
        assert.throws(() => GK.claimMission(p, "d", 0, T0), /Not done/);
        assert.throws(() => GK.claimMission(p, "d", 5, T0), /No such/); assert.throws(() => GK.claimMission(p, "x", 0, T0), /No such/); assert.throws(() => GK.claimMission(p, "d", "0", T0), /No such/);
        assert.throws(() => GK.claimMission(p, "d", "all", T0), /Claim all 5/);
        list.forEach((m, i) => { p.q.d.p[i] = m.n; });
        const c0 = p.crowns, s0 = p.stones, xp0 = p.units.map(u => u.xp), pay = GK.dailyMissionPay(p);
        const r = GK.claimMission(p, "d", 0, T0);
        assert.deepEqual(r.site, { stardust: 30 });
        assert.ok(pay.crowns >= 100 && pay.stones === 1 && pay.xp > 0);
        assert.equal(p.crowns, c0 + pay.crowns); assert.equal(p.stones, s0 + 1);
        p.units.forEach((u, i) => assert.equal(u.xp, xp0[i] + (p.squad.includes(u.id) ? pay.xp : 0), "XP: the squad's"));
        assert.throws(() => GK.claimMission(p, "d", 0, T0), /claimed it already/);
        assert.throws(() => GK.claimMission(p, "d", "all", T0), /Claim all 5/, "not before all five");
        [1, 2, 3, 4].forEach(i => GK.claimMission(p, "d", i, T0));
        const all = GK.claimMission(p, "d", "all", T0);
        assert.deepEqual(all.site, { tokens: 2, stardust: 100, hearts: 2 }); assert.equal(all.chest.t, "gold");
        assert.throws(() => GK.claimMission(p, "d", "all", T0), /opened it already/);
        // further along: more 👑 and XP for the same mission
        const far = fresh(); for (let n = 1; n <= 40; n++) far.stars[n] = 3;
        assert.ok(GK.dailyMissionPay(far).crowns > pay.crowns && GK.dailyMissionPay(far).xp > pay.xp);
        // the week's
        const wl = GK.missionsFor("w", p.q.w.key); wl.forEach((m, i) => { p.q.w.p[i] = m.n; });
        const w0 = GK.claimMission(p, "w", 0, T0);
        assert.deepEqual(w0.site, { stardust: 150 }); assert.equal(w0.chest.t, "silver"); assert.equal(w0.crowns, 0);
        [1, 2, 3, 4].forEach(i => GK.claimMission(p, "w", i, T0));
        const wall = GK.claimMission(p, "w", "all", T0);
        assert.deepEqual(wall.site, { tokens: 8, stardust: 300, hearts: 5, draws: 1 }); assert.equal(wall.chest.t, "royal");
        // a new day: claimed missions start again (yesterday's claims don't carry)
        assert.throws(() => GK.claimMission(p, "d", 0, T0 + DAY), /Not done/);
        // a chest reward with no room: refused (nothing claimed, nothing lost)
        const full = fresh(); while (full.chests.length < GK.MAX_CHESTS) GK.addChest(full, "wood");
        GK.missionsFor("w", full.q.w.key).forEach((m, i) => { full.q.w.p[i] = m.n; });
        assert.throws(() => GK.claimMission(full, "w", 0, T0), /chests are full/);
        assert.equal(full.q.w.c[0], false, "still there to claim");
    });
    test("🧰 a chest for a win: your first win each day for sure (🪵), a first clear 🥈 (every 10th stage 🥇), today's map 🥈; later wins sometimes; none when full", () => {
        const p = fresh(); p.units.forEach(u => { u.lv = 25; }); // (enough for that day's map, under 🏯 Gatekeepers 2's rules too)
        const a = play(p, 1, T0);
        assert.ok(a.won && a.rewards.first); assert.equal(a.rewards.chestGot.t, "silver", "a first clear: 🥈");
        const b = play(p, 1, T0 + 60e3);
        assert.equal(b.rewards.chest, null, "a later win (unlucky roll): none");
        const lucky = GK.rewardsFor(p, { level: 1 }, true, 3, () => 0.1, T0); assert.equal(lucky.chest, "wood", "… or lucky: a 🪵");
        assert.equal(GK.rewardsFor(p, { level: 1 }, false, 0, () => 0, T0).chest, null, "a defeat: none");
        const c = play(p, 1, T0 + DAY);
        assert.equal(c.rewards.chestGot.t, "wood", "the next day's first win: a 🪵 for sure");
        assert.equal(GK.rewardsFor({ stars: {}, daily: null }, { level: 10 }, true, 1, () => 0.99, T0).chest, "gold", "stage 10's first clear: 🥇");
        const d = play(p, "d:" + GK.sgDay(T0 + DAY), T0 + DAY);
        assert.ok(d.won && d.rewards.dailyPaid); assert.equal(d.rewards.chestGot.t, "silver", "today's map: 🥈");
        while (p.chests.length < GK.MAX_CHESTS) GK.addChest(p, "wood");
        const e = play(p, 2, T0 + 2 * DAY);
        assert.ok(e.rewards.first && e.rewards.chestFull && !e.rewards.chestGot, "full: no chest (and the page is told)");
        assert.equal(p.chests.length, GK.MAX_CHESTS);
        assert.deepEqual(GK.resultView(e).rewards.chest, null); assert.equal(GK.resultView(e).rewards.chestFull, true);
        assert.deepEqual(GK.resultView(c).rewards.chest, { id: c.rewards.chestGot.id, t: "wood" });
    });
    test("🍀 a chest's luck: 🎟️ a weekly giveaway ticket, 🪙, 💗, 🧰 — each its own small chance, more in better chests; to your account (site), said (luck)", () => {
        assert.deepEqual(GK.CHEST_LUCK, {
            wood: [["tickets", 1, 0.5], ["tokens", 1, 2], ["hearts", 1, 2], ["draws", 1, 0.05]],
            silver: [["tickets", 1, 1], ["tokens", 1, 3], ["hearts", 1, 3], ["draws", 1, 0.1]],
            gold: [["tickets", 1, 2], ["tokens", 2, 4], ["hearts", 2, 4], ["draws", 1, 0.2]],
            royal: [["tickets", 1, 5], ["tokens", 3, 6], ["hearts", 3, 6], ["draws", 1, 0.4]]
        }, "🧰 a tenth as often as 2026-12-29's (a draw is ✨500)");
        assert.ok(GK.SITE.includes("tickets"));
        const p = fresh(); p.dust = { day: GK.sgDay(T0), n: GK.DUST_CHESTS }; // (no ✨ today: only the luck in site)
        GK.addChest(p, "royal"); const lucky = GK.openChest(cat, p, p.chests[0].id, () => 0, T0);
        assert.deepEqual([lucky.site, lucky.luck.map(x => x.k)], [{ tickets: 1, tokens: 3, hearts: 3, draws: 1 }, ["tickets", "tokens", "hearts", "draws"]], "every roll lucky");
        assert.deepEqual(GK.chestView(lucky).luck, lucky.luck);
        GK.addChest(p, "wood"); const none = GK.openChest(cat, p, p.chests[0].id, () => 0.999, T0);
        assert.deepEqual([none.site, none.luck, "luck" in GK.chestView(none)], [{}, undefined, false]);
        let n = 0; const q = fresh(), rr = GK.rng("luck"); for (let i = 0; i < 3000; i++) { GK.addChest(q, "royal"); n += GK.openChest(cat, q, q.chests[0].id, rr, T0).site.tickets || 0; }
        assert.ok(n > 90 && n < 220, `about 5% of 👑 Royal chests: ${n} in 3,000`);
    });
    test("🔓 opening: 👑 (more the further you are) and ✴️; a unit sometimes (🥇 always, 👑 Royal two); ✨ 20–50 in the first 3 opened each day; each chest once", () => {
        const p = fresh(), r = GK.rng("chests");
        assert.throws(() => GK.openChest(cat, p, "c99", r, T0), /don't have/);
        const ids = GK.CHEST_ORDER.map(t => GK.addChest(p, t).id);
        const rank = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
        const out = ids.map(id => { const c0 = p.crowns, s0 = p.stones, u0 = p.units.length, o = GK.openChest(cat, p, id, r, T0); assert.equal(p.crowns, c0 + o.crowns); assert.equal(p.stones, s0 + o.stones); assert.equal(p.units.length, u0 + o.units.filter(u => u.isNew !== false).length, "new ones added (one you have already: XP for it)"); return o; });
        assert.deepEqual(p.chests, [], "opened: gone");
        assert.throws(() => GK.openChest(cat, p, ids[0], r, T0), /don't have/, "once");
        assert.ok(out[2].units.length === 1 && rank[cat[out[2].units[0].k].rarity] >= 2, "🥇: a rare unit or better");
        assert.ok(out[3].units.length === 2 && out[3].units.some(u => rank[cat[u.k].rarity] >= 3), "👑 Royal: an epic or better, and a rare");
        assert.ok(out.every((o, i) => o.crowns >= GK.CHESTS[GK.CHEST_ORDER[i]].crowns[0]));
        assert.ok(out[3].crowns > out[0].crowns && out[3].stones > out[0].stones, "a better chest, more in it");
        // ✨ the first 3 opened today; then none; tomorrow: again
        assert.ok(out.slice(0, 3).every(o => o.site.stardust >= 20 && o.site.stardust <= 50)); assert.equal(out[3].site.stardust, undefined, "the 4th: no ✨");
        GK.addChest(p, "wood"); assert.equal(GK.openChest(cat, p, p.chests[0].id, r, T0 + DAY).site.stardust >= 20, true, "a new day: ✨ again");
        // further along: more 👑 in the same chest
        const near = fresh(), far = fresh(); for (let n = 1; n <= 50; n++) far.stars[n] = 1;
        const mid = () => 0.5;
        GK.addChest(near, "silver"); GK.addChest(far, "silver");
        assert.ok(GK.openChest(cat, far, far.chests[0].id, mid, T0).crowns > GK.openChest(cat, near, near.chests[0].id, mid, T0).crowns);
        // the odds: over many, a 🪵 gives a unit now and then (a common), a 🥈 more often
        const many = (t) => { const q = fresh(), rr = GK.rng("odds" + t); let units = 0; for (let i = 0; i < 400; i++) { GK.addChest(q, t); units += GK.openChest(cat, q, q.chests[0].id, rr, T0).units.length; } return units / 400; };
        const wu = many("wood"), su = many("silver");
        assert.ok(wu > 0.04 && wu < 0.18 && su > 0.3 && su < 0.5, `units: 🪵 ${wu}, 🥈 ${su}`);
        // opening counts for the missions
        const z = fresh(); GK.addChest(z, "wood");
        const wk = ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"].find(k => GK.missionsFor("w", k).some(m => m.k === "chest"));
        z.q.w = { key: wk, p: [0, 0, 0, 0, 0], c: [false, false, false, false, false], all: false };
        GK.openChest(cat, z, z.chests[0].id, r, T0);
        assert.equal(z.q.w.p[GK.missionsFor("w", wk).findIndex(m => m.k === "chest")], 1);
        assert.deepEqual(Object.keys(GK.chestView(out[3])).filter(k => k !== "luck").sort(), ["crowns", "id", "site", "stones", "t", "units"]); // (+ luck: a lucky one's 🍀)
    });
});

describe("🎁 a match on your account: started, played again, paid", () => {
    const fresh = () => { const p = GK.newAccount(); GK.pickStarter(cat, p, GK.STARTERS[0]); return p; };
    const play = (p, level, opts) => { const m = GK.startMatch(cat, p, level, p.squad, T0, "m" + Math.random()); const r = simFor(m, opts); return { m, r, done: GK.finishMatch(cat, p, m.id, r.log, T0 + 3600e3, () => 0.5) }; };
    test("⚔️ a match: on an open stage or today's map, with 1–6 of your units (each once)", () => {
        const p = GK.newAccount();
        assert.throws(() => GK.startMatch(cat, p, 1, [], T0, "m1"), /hero first/);
        GK.pickStarter(cat, p, GK.STARTERS[0]);
        assert.throws(() => GK.startMatch(cat, p, 2, p.squad, T0, "m1"), /Clear stage 1 first/);
        assert.throws(() => GK.startMatch(cat, p, 61, p.squad, T0, "m1"), /No such stage/);
        assert.throws(() => GK.startMatch(cat, p, 31, p.squad, T0, "m1"), /Clear stage 30 first/);
        assert.throws(() => GK.startMatch(cat, p, "d:2026-12-14", p.squad, T0, "m1"), /not today's/);
        assert.throws(() => GK.startMatch(cat, p, 1, [], T0, "m1"), /Pick 1–6/);
        assert.throws(() => GK.startMatch(cat, p, 1, ["u99"], T0, "m1"), /don't have/);
        GK.addUnit(p, GK.STARTERS[0]);
        assert.throws(() => GK.startMatch(cat, p, 1, [p.units[0].id, p.units[4].id], T0, "m1"), /only be in the squad once/);
        p.units[0].lv = 12; p.units[0].asc = 0;
        const m = GK.startMatch(cat, p, 1, [p.units[0].id, p.units[1].id], T0, "m1");
        assert.deepEqual(m, { id: "m1", v: GK.V3, b: GK.RULES, level: 1, squad: [{ id: p.units[0].id, k: p.units[0].k, lv: 12, asc: 0 }, { id: p.units[1].id, k: p.units[1].k, lv: 1, asc: 0 }], at: T0, allow: { stardust: 60, hearts: 2, tokens: 1 } });
        assert.deepEqual(p.squad, [p.units[0].id, p.units[1].id], "your squad, kept for next time");
        assert.ok(GK.startMatch(cat, p, "d:2026-12-15", p.squad, T0, "m2"), "today's map");
    });
    test("🏆 the result is the server's own replay; ★★★ pays the most, then ★★, ★, a defeat a little — leaving nothing", () => {
        const pay = (stars, won) => GK.rewardsFor({ stars: { 5: 3 }, daily: null }, { level: 5 }, won, stars, () => 0.9, T0);
        const [s3, s2, s1, lost] = [pay(3, true), pay(2, true), pay(1, true), pay(0, false)];
        assert.ok(s3.crowns > s2.crowns && s2.crowns > s1.crowns && s1.crowns > lost.crowns && lost.crowns > 0, "👑 by ★");
        assert.ok(s3.xp > s2.xp && s2.xp > s1.xp && s1.xp > lost.xp && lost.xp > 0, "XP by ★");
        assert.ok(s3.stones > 0 && s2.stones === 0 && lost.stones === 0, "✴️ for ★★★");
        // a real match: won, paid, ★ kept, XP for the squad only, the first clear's unit
        const p = fresh(), extra = GK.addUnit(p, "general");
        const before = p.crowns, { done } = play(p, 1);
        assert.ok(done.won && done.stars >= 1);
        assert.equal(p.stars[1], done.stars); assert.equal(p.match, null);
        assert.ok(done.rewards.first && done.rewards.units.includes(GK.DROPS[1]));
        assert.equal(p.units.filter(u => u.k === GK.DROPS[1]).length, 1, "🎁 it joins you");
        assert.equal(p.crowns, before + done.rewards.crowns);
        assert.ok(p.units.slice(0, 4).every(u => u.xp === done.rewards.xp) && extra.xp === 0, "XP: the squad's");
        assert.equal(p.stats.matches, 1); assert.equal(p.stats.wins, 1);
        // the same stage again: no first-clear bonus, no new unit
        const again = play(p, 1);
        assert.ok(!again.done.rewards.first && !again.done.rewards.units.includes(GK.DROPS[1]));
        assert.ok(again.done.rewards.crowns < done.rewards.crowns);
        // a finished match can't be paid twice
        assert.throws(() => GK.finishMatch(cat, p, again.m.id, again.r.log, T0 + 3600e3), /over/);
        // a worse win later keeps the ★ you had
        assert.equal(p.stars[1], 3);
        const keep = p.squad; p.squad = p.squad.slice(0, 1); // (one soldier, nobody moved: a close win)
        const worse = play(p, 1, { idle: true }); p.squad = keep;
        assert.ok(worse.done.won && worse.done.stars < 3, `a ★${worse.done.stars} win`); assert.equal(p.stars[1], 3, "★★★ kept");
        // 🏳️ leaving: nothing
        const c0 = p.crowns, xp0 = p.units[0].xp, m = GK.startMatch(cat, p, 2, p.squad, T0, "mq");
        assert.throws(() => GK.finishMatch(cat, p, "another", [], T0 + 3600e3), /over/, "only this match can be finished");
        assert.equal(p.match.id, "mq");
        GK.quitMatch(p, m.id);
        assert.equal(p.crowns, c0); assert.equal(p.units[0].xp, xp0); assert.equal(p.match, null);
        assert.throws(() => GK.quitMatch(p, m.id), /over/);
        // 💀 a defeat: a little (no moves: nobody placed)
        const p2 = fresh(), m2 = GK.startMatch(cat, p2, 1, p2.squad, T0, "ml"), c2 = p2.crowns;
        const lostR = GK.finishMatch(cat, p2, m2.id, [], T0 + 3600e3, () => 0.5);
        assert.ok(!lostR.won && lostR.rewards.crowns > 0 && lostR.rewards.crowns < done.rewards.crowns);
        assert.equal(p2.crowns, c2 + lostR.rewards.crowns); assert.equal(p2.stars[1], undefined);
    });
    test("⏱️ a match can't be finished quicker than it can be played (⏩ 2×)", () => {
        const p = fresh(), m = GK.startMatch(cat, p, 1, p.squad, T0, "mt"), r = simFor(m);
        const need = r.st.tick / GK.TPS / GK.MAX_SPEED * 1000;
        assert.throws(() => GK.finishMatch(cat, p, m.id, r.log, T0 + need * 0.5), /quicker/);
        assert.ok(p.match, "still there to finish properly");
        assert.ok(GK.finishMatch(cat, p, m.id, r.log, T0 + need).won);
    });
    test("📅 today's map pays its bonus once a day; again, a little", () => {
        const p = fresh(); p.units.forEach(u => { u.lv = 25; });
        const day = "d:" + GK.sgDay(T0);
        const a = play(p, day);
        assert.ok(a.done.won, "won at level 25");
        assert.ok(a.done.rewards.dailyPaid && a.done.rewards.stones >= 5);
        assert.deepEqual(p.daily, { day: GK.sgDay(T0), stars: a.done.stars, paid: true });
        const b = play(p, day);
        assert.ok(!b.done.rewards.dailyPaid && b.done.rewards.crowns < a.done.rewards.crowns / 2);
        assert.equal(p.stars[GK.DAILY_LIKE], undefined, "(not a stage's ★)");
    });
    test("🗺️ the campaign: a new player — playing, levelling up and breaking through as they go — clears stage 1 first time and the first 30 stages", () => {
        const p = fresh(); let now = T0, n = 0, lost = false, firstTry = null;
        const spend = () => {
            for (let pass = 0; pass < 300; pass++) {
                const us = GK.bestSquad(cat, p).map(id => p.units.find(u => u.id === id)).sort((a, b) => a.lv - b.lv);
                const u = us.find(x => !GK.canAscend(p, x) || !GK.canLevel(p, x));
                if (!u) break;
                if (!GK.canAscend(p, u)) GK.ascend(p, u.id); else GK.levelUp(p, u.id, 1);
            }
        };
        while (n < 600) {
            spend();
            const next = GK.STAGES.map((_, i) => i + 1).find(s => s <= 30 && !p.stars[s]);
            if (!next) break;
            const lv = lost && next > 1 ? next - 1 : next;
            const m = GK.startMatch(cat, p, lv, GK.bestSquad(cat, p), now, "c" + n), r = simFor(m);
            now += 3600e3; n++;
            const d = GK.finishMatch(cat, p, m.id, r.log, now, GK.rng("camp" + n));
            if (next === 1 && firstTry == null) firstTry = d.won;
            lost = lv === next && !d.won;
        }
        assert.equal(firstTry, true, "stage 1: won the first time");
        assert.equal(Object.keys(p.stars).length, 30, `the first 30 cleared (${Object.keys(p.stars).length} after ${n} matches)`);
        assert.ok(n >= 60 && n <= 400, `it takes a while — ${n} matches`);
        assert.ok(p.units.some(u => u.asc >= 2), "breakthroughs needed on the way");
    });
    test("🌌 stages 31–60: the last one needs your squad at level 100, awakened (rares and better) — level 90 isn't enough", () => {
        const max = GK.simulate(cat, 60, squad("mid", 100, 5)), best = GK.simulate(cat, 60, squad("strong", 100, 5));
        assert.ok(max.won, `level 100 ★★★★★: won (${max.lives} ❤️ left)`);
        assert.ok(best.won, `legendaries, maxed: won (${best.lives} ❤️ left)`);
        assert.ok(!GK.simulate(cat, 60, squad("strong", 90, 4)).won, "level 90, even legendaries: the gate falls");
        assert.ok(!GK.simulate(cat, 60, squad("cheap", 100, 5)).won, "commons, even maxed: the gate falls");
        assert.ok(GK.simulate(cat, 40, squad("cheap", 85, 3)).won, "stage 40 at level 85");
        assert.ok(!GK.simulate(cat, 40, squad("cheap", 40, 1)).won, "… not at 40");
    });
});

describe("👹 monsters: their own kinds, their traits", () => {
    const hitOf = (k, howKind) => {
        // one ranged unit's first hit on monster k (its defence set to 0): an attack, or (howKind) its ability
        const u = howKind ? ofKind(howKind, "Ranged") : byName("Archers");
        const st = lab([u], [{ k, hp: 9e9 }]); GK.place(cat, st, padFor(st, u), 0); st.towers[0].ab = howKind ? 0 : 99999;
        const ev = []; GK.callWave(st, ev);
        for (let i = 0; i < 400; i++) { GK.step(cat, st, ev); st.enemies.forEach(e => { e.def = 0; }); const h = howKind ? ev.find(e => e[0] === "skill") : ev.find(e => e[0] === "hit" && e[5] === "a"); if (h) return howKind ? h[4][0][1] : h[3]; }
        return null;
    };
    test("55 monsters, none of them your units: 6 lands (the first: 7 and a boss; the Dunes: 8 and a boss; the rest: 7 and a boss), 2 of the big maps' own, 4 little ones; every land has a 🪽 flier; every trait real; splits and calls make real monsters; the codex lists them all, land by land", () => {
        assert.equal(GK.MON_KEYS.length, 55);
        const roam = GK.MON_KEYS.filter(k => GK.MONSTERS[k].roams);
        assert.deepEqual(roam.sort(), ["boneReaver", "ironWarden"]); roam.forEach(k => { const m = GK.MONSTERS[k]; assert.equal(m.land, 0); assert.ok(!m.child && !m.boss); });
        for (let L = 1; L <= GK.LANDS; L++) {
            const list = GK.MON_KEYS.filter(k => GK.MONSTERS[k].land === L);
            assert.equal(list.length, L === 1 ? 8 : L === 4 ? 9 : 8, `land ${L}`);
            assert.ok(list.some(k => !GK.MONSTERS[k].boss && GK.MONSTERS[k].traits.includes("flying")), `land ${L}: a flier`); assert.equal(list.filter(k => GK.MONSTERS[k].boss).length, 1); assert.equal(GK.landBoss(L).land, L);
            assert.deepEqual([...new Set(list.filter(k => !GK.MONSTERS[k].boss).map(k => GK.MONSTERS[k].tier))].sort(), L === 1 ? [1, 2, 3] : [1, 2, 3, 4, 5], `land ${L}: its tiers`);
        }
        const kids = GK.MON_KEYS.filter(k => GK.MONSTERS[k].child);
        assert.equal(kids.length, 4);
        GK.MON_KEYS.forEach(k => {
            const m = GK.MONSTERS[k];
            assert.equal(m.key, k); assert.ok(m.name && m.icon && m.desc && m.hp > 0 && m.def >= 0 && m.spd > 0, k);
            assert.ok(!cat[k], `${k}: not one of your units`); assert.ok(GK.isMonster(k));
            m.traits.forEach(t => assert.ok(GK.TRAITS[t], `${k}: ${t}`));
            assert.equal(!!m.split, m.traits.includes("split"), `${k}: splits`); if (m.split) assert.ok(GK.MONSTERS[m.split].child);
            if (m.summon) assert.ok(GK.MONSTERS[m.summon] && m.traits.includes("summoner"), `${k}: calls`);
        });
        kids.forEach(k => assert.ok(GK.MON_KEYS.some(x => GK.MONSTERS[x].split === k), `${k} comes out of something`));
        Object.keys(GK.TRAITS).forEach(t => { const T = GK.TRAITS[t]; assert.ok(T.icon && T.name && T.desc); assert.ok(GK.MON_KEYS.some(k => GK.MONSTERS[k].traits.includes(t)), `${t}: some monster has it`); });
        assert.ok(!GK.isMonster("archer") && !GK.isMonster("nope"));
        assert.deepEqual(GK.CODEX.slice().sort(), GK.MON_KEYS.slice().sort());
        assert.deepEqual(GK.CODEX.slice(0, 9).map(k => GK.MONSTERS[k].land), [1, 1, 1, 1, 1, 1, 1, 1, 2]); assert.ok(GK.MONSTERS[GK.CODEX[7]].boss, "the boss last in its land");
        assert.deepEqual(GK.CODEX.slice(-4).sort(), kids.slice().sort(), "the little ones at the end");
        assert.deepEqual(GK.CODEX.slice(-6, -4).sort(), roam, "the big maps' own just before them");
    });
    test("🪽 a flier: only 🏹 ranged units and units that fly themselves can hit it — a melee unit on the ground can't (its attack, its ability, its splash), nor hold it; one that flies can; a 👑 champion never flies; 👻 a ghost takes half from attacks, all of an ability; 🪨 steadfast: no stun", () => {
        const melee = byName("Royal Guard"), fly = withTrait("flying"), sky = byName("Night Hunter");
        assert.deepEqual(GK.SKY.filter(k => cat[k]), GK.SKY, "each one that flies is a real unit");
        assert.ok(GK.SKY.every(k => GK.flies(cat[k]) && GK.hitsAir(cat[k])) && cat[sky].attack === "Melee");
        assert.ok(GK.hitsAir(cat[byName("Archers")]) && !GK.hitsAir(cat[melee]) && !GK.hitsAir(cat[byName("Infantry")]) && !GK.flies(cat[byName("Archers")]));
        // one unit by the road, one monster walking past: what it did to it
        const vs = (u, k, ab) => { const st = lab([u], [{ k, hp: 9e9 }], { gap: 0 }); GK.place(cat, st, holdPad(st), 0); if (!ab) st.towers[0].ab = 9e9; const ev = []; GK.callWave(st, ev); run(st, 300, ev);
            const t = st.towers[0].id; return { holds: ev.filter(e => e[0] === "hold").length, hits: ev.filter(e => e[0] === "hit" && e[1] === t).length, skills: ev.filter(e => e[0] === "skill" && e[1] === t).length, skillHits: ev.filter(e => e[0] === "skill" && e[1] === t).reduce((n, e) => n + e[4].length, 0) }; };
        const gg = vs(melee, "goblin"), gf = vs(melee, fly);
        assert.equal(gg.holds, 1); assert.ok(gg.hits > 0, "a melee unit hits one that walks");
        assert.equal(gf.holds, 0, "a flier isn't held"); assert.equal(gf.hits, 0, "… nor hit, by a melee unit on the ground");
        const blast = Object.values(cat).filter(c => c.attack === "Melee" && c.ability.kind === "blast" && !GK.flies(c)).sort((a, b) => (a.key < b.key ? -1 : 1))[0].key;
        const bg = vs(blast, "goblin", true), bf = vs(blast, fly, true);
        assert.ok(bg.skillHits > 0, "its ability hits one that walks"); assert.equal(bf.skillHits + bf.hits, 0, "… not a flier");
        const splash = Object.values(cat).find(c => c.attack === "Melee" && c.splash && !GK.flies(c));
        if (splash) { const st = lab([splash.key], [{ k: "goblin", hp: 9e9 }, { k: fly, hp: 9e9 }], { gap: 0 }); GK.place(cat, st, holdPad(st), 0); st.towers[0].ab = 9e9; const ev = []; GK.callWave(st, ev); run(st, 300, ev); const fid = ev.find(e => e[0] === "spawn" && e[2] === fly)[1], gid = ev.find(e => e[0] === "spawn" && e[2] === "goblin")[1]; assert.ok(ev.some(e => e[0] === "hit" && e[2] === gid), "(it fought)"); assert.ok(!ev.some(e => e[0] === "hit" && e[2] === fid), "its splash: not a flier"); }
        const af = vs(byName("Archers"), fly);
        assert.ok(af.hits > 0, "🏹 a ranged unit hits a flier");
        const sf = vs(sky, fly);
        assert.ok(sf.hits > 0 && sf.holds === 1, "🪽 a melee unit that flies: hits it, and holds it");
        // a 👑 champion (the toughest of a stage's own, leading its last wave) walks; a land's boss can fly (🌌 the Void Dragon)
        for (let n = 1; n <= 60; n++) { const L = GK.level(cat, n); if (n % GK.PER_LAND) assert.ok(!GK.MONSTERS[L.boss].traits.includes("flying"), `stage ${n}: its champion walks`); }
        assert.ok(GK.MONSTERS[GK.level(cat, 60).boss].traits.includes("flying"));
        const g = withTrait("ghost"), a = hitOf("goblin"), b = hitOf(g);
        assert.ok(Math.abs(b / a - 0.5) < 0.02, `a ghost: half from an attack (${b} vs ${a})`);
        assert.equal(hitOf(g, "strike"), hitOf("goblin", "strike"), "an ability: all of it");
        const stunned = (k) => { const u = ofKind("stun", "Ranged"), st = lab([u], [{ k, hp: 9e9 }]); GK.place(cat, st, padFor(st, u), 0); st.towers[0].ab = 0; const ev = []; GK.callWave(st, ev); for (let i = 0; i < 300 && !ev.some(e => e[0] === "skill"); i++) GK.step(cat, st, ev); return st.enemies[0].stunT; };
        assert.ok(stunned("goblin") > 0); assert.equal(stunned(withTrait("steadfast")), 0, "steadfast: not stunned");
        const scared = (k) => { const u = ofKind("fear"), st = lab([u], [{ k, hp: 9e9 }]); GK.place(cat, st, padFor(st, u), 0); st.towers[0].ab = 0; const ev = []; GK.callWave(st, ev); for (let i = 0; i < 300 && !ev.some(e => e[0] === "skill"); i++) GK.step(cat, st, ev); return st.enemies[0].backT + st.enemies[0].slowT; };
        assert.ok(scared("goblin") > 0); assert.equal(scared(withTrait("steadfast")), 0, "steadfast: not scared off");
    });
    test("💚 regenerates 1.2% a second; ♻️ rises once with 40%; 🫧 splits into two little ones; 💗 heals those near it; 📯 calls two more; 🕳️ burrows (nothing reaches it); 😤 charges, 🔥 enrages when hurt", () => {
        const one = (k, extra) => { const st = lab([], [{ k, hp: 1000 }, ...(extra || [])], { gap: 0 }); const ev = []; GK.callWave(st, ev); GK.step(cat, st, ev); return { st, ev }; };
        {   const { st } = one(withTrait("regen")), e = st.enemies[0]; e.hp = 500; run(st, GK.TPS); assert.equal(e.hp, 500 + Math.round(1000 * 0.012));
            e.hp = 995; run(st, GK.TPS); assert.equal(e.hp, 1000, "never past its full HP"); }
        {   const { st, ev } = one(withTrait("revive")), e = st.enemies[0]; e.hp = 0; GK.step(cat, st, ev);
            assert.ok(ev.some(x => x[0] === "revive" && x[1] === e.id)); assert.equal(e.hp, 400); assert.ok(e.stunT > 0); assert.equal(st.kills, 0);
            e.hp = 0; GK.step(cat, st, ev); assert.equal(st.kills, 1, "the second time: down for good"); assert.equal(ev.filter(x => x[0] === "revive").length, 1); }
        {   const k = withTrait("split"), { st, ev } = one(k), e = st.enemies[0], c = GK.MONSTERS[GK.MONSTERS[k].split]; e.hp = 0; GK.step(cat, st, ev);
            const sp = ev.filter(x => x[0] === "spawn" && x[5] === e.id); assert.equal(sp.length, 2);
            assert.deepEqual(st.enemies.map(x => x.k), [c.key, c.key]); st.enemies.forEach(x => assert.equal(x.max, Math.max(20, Math.round(c.hp)))); }
        {   const { st, ev } = one(withTrait("healer"), [{ k: "goblin", hp: 1000 }]), hurt = st.enemies.find(x => x.k === "goblin"); hurt.hp = 300;
            run(st, Math.round(4 * GK.TPS), ev); assert.equal(hurt.hp, 400, "+10% of its HP"); assert.ok(ev.some(x => x[0] === "heal" && x[2].includes(hurt.id))); }
        {   const k = GK.MON_KEYS.find(x => GK.MONSTERS[x].summon), { st, ev } = one(k); run(st, 7 * GK.TPS, ev);
            const called = ev.find(x => x[0] === "call"); assert.ok(called && called[2].length === 2); assert.equal(st.enemies.filter(x => x.k === GK.MONSTERS[k].summon).length, 2); }
        {   const k = withTrait("burrow"), st = lab([byName("Archers")], [{ k, hp: 9e9 }]); GK.place(cat, st, padFor(st, byName("Archers")), 0); const ev = []; GK.callWave(st, ev);
            let under = 0, hitUnder = 0;
            for (let i = 0; i < 200; i++) { const e2 = []; GK.step(cat, st, e2); ev.push(...e2); const e = st.enemies[0]; if (e.burT > 0) { under++; if (e2.some(x => x[0] === "hit" && x[2] === e.id)) hitUnder++; } }
            assert.ok(ev.some(x => x[0] === "burrow" && x[2] === true) && ev.some(x => x[0] === "burrow" && x[2] === false)); assert.ok(under >= 15); assert.equal(hitUnder, 0, "nothing hits it underground"); }
        const pace = (k, part) => { const { st } = one(k), e = st.enemies[0]; e.hp = Math.round(1000 * part); const d0 = e.d; GK.step(cat, st); return e.d - d0; };
        {   const k = withTrait("charge"); assert.ok(Math.abs(pace(k, 0.4) / pace(k, 1) - 1.6) < 0.01, "charges below half"); }
        {   const k = withTrait("enrage"); assert.ok(Math.abs(pace(k, 0.3) / pace(k, 1) - 1.4) < 0.01, "enraged below 40%"); assert.ok(Math.abs(pace(k, 0.5) / pace(k, 1) - 1) < 0.01); }
    });
});

describe("💎 drops, units you have already, 🏆 achievements, 🛒 the shop, 🪙 → 👑", () => {
    const fresh = () => { const p = GK.newAccount(); GK.pickStarter(cat, p, GK.STARTERS[0]); return GK.rollQuests(p, T0); };
    const ALL = { stardust: 60, hearts: 2, tokens: 1 }, NONE = { stardust: 0, hearts: 0, tokens: 0 };
    // a match played by the simple player, every event kept (grab: it taps every drop)
    const watch = (id, sq, o) => {
        const st = GK.newGame(cat, id, sq, o), ev = [], log = [];
        GK.autoPlay(cat, st, o, log); GK.callWave(st, ev); log.push([0, "call"]);
        for (let i = 0; i < GK.MAX_TICKS && !GK.over(st); i++) { GK.step(cat, st, ev); if (st.tick % GK.TPS === 0) GK.autoPlay(cat, st, o, log); }
        return { st, ev, log };
    };
    test("💎 a monster sometimes drops something where it fell (a boss always): mostly 👑 ✴️, now and then ✨ 💗 🪙 — never more than today allows; gone after 12 s; the same match drops the same", () => {
        let kills = 0, drops = 0, bossDied = 0, site = 0;
        for (const id of [8, 12, 20, 27]) {
            const { st, ev } = watch(id, squad("mid", 45, 2), { salt: "s" + id, allow: ALL });
            const dr = ev.filter(e => e[0] === "drop"), bosses = ev.filter(e => e[0] === "spawn" && e[3]).map(e => e[1]);
            kills += st.kills; drops += dr.length;
            ev.filter(e => e[0] === "die" && bosses.includes(e[1])).forEach(e => { bossDied++; assert.ok(dr.some(x => x[5] === e[1]), `${id}: its boss dropped something`); });
            dr.forEach(e => { assert.ok(GK.DROP_ICON[e[2]] && e[3] > 0); if (GK.DROP_SITE.includes(e[2])) site++; });
            GK.DROP_SITE.forEach(k => assert.ok(dr.filter(e => e[2] === k).reduce((t, e) => t + e[3], 0) <= ALL[k], `${id}: ${k} within today's`));
            // not tapped: each one gone 12 s after it fell
            dr.forEach(e => { const at = ev.indexOf(e), gone = ev.findIndex((x, i) => i > at && x[0] === "undrop" && x[1] === e[1]); assert.ok(gone > at || st.drops.some(x => x.id === e[1]), "gone after a while"); });
        }
        assert.ok(drops / kills > 0.03 && drops / kills < 0.1, `about 1 in 20 (${drops} of ${kills})`);
        assert.ok(bossDied >= 2, "bosses fell (and dropped)"); assert.ok(site < drops / 2, "mostly 👑 ✴️");
        const none = watch(27, squad("mid", 45, 2), { salt: "s27", allow: NONE });
        assert.ok(!none.ev.some(e => e[0] === "drop" && GK.DROP_SITE.includes(e[2])), "nothing left today: 👑 instead");
        const a = watch(12, squad("mid", 45, 2), { salt: "x", allow: ALL }), b = watch(12, squad("mid", 45, 2), { salt: "x", allow: ALL }), c = watch(12, squad("mid", 45, 2), { salt: "y", allow: ALL });
        const of = (w) => JSON.stringify(w.ev.filter(e => e[0] === "drop"));
        assert.equal(of(a), of(b), "the same match: the same drops"); assert.notEqual(of(a), of(c), "another match: others");
        assert.deepEqual([a.st.kills, a.st.lives, a.st.tick], [c.st.kills, c.st.lives, c.st.tick], "drops never change the fight");
        assert.equal(GK.DROP_LIFE, 12 * GK.TPS);
    });
    test("👆 tapping a drop keeps it (once); the server's replay keeps the same; a match pays 👑 ✴️ picked up, and ✨ 💗 🪙 up to the day's ✨ 60 💗 2 🪙 1", () => {
        const { st, log } = watch(12, squad("mid", 45, 2), { salt: "g", allow: ALL, grab: true });
        assert.ok(log.some(m => m[1] === "grab") && Object.keys(st.got).length, "it picked things up");
        assert.equal(st.grabs, log.filter(m => m[1] === "grab").length);
        assert.ok(st.drops.every(x => x.until - GK.DROP_LIFE > st.tick - GK.TPS), "every one tapped (but one that fell in the last second)");
        const rp = GK.replay(cat, 12, squad("mid", 45, 2), log, { salt: "g", allow: ALL });
        assert.deepEqual(rp.got, st.got, "played again: the same picked up");
        // ⏱️ 12 s on the road, then gone
        {   const s = lab([], [{ hp: 9e9, boss: true }, { hp: 9e9, at: 5000 }]), e2 = []; GK.callWave(s, e2); GK.step(cat, s, e2); s.enemies[0].hp = 0; GK.step(cat, s, e2);
            const dd = e2.find(e => e[0] === "drop"); assert.ok(dd, "a boss always drops");
            assert.equal(dd[1], 1, "drops have their own numbers"); assert.equal(s.nextId, 2, "… a drop never takes one of the road's");
            run(s, GK.DROP_LIFE - 1, e2); assert.ok(s.drops.some(x => x.id === dd[1]), "still there at 11.9 s");
            run(s, 1, e2); assert.ok(!s.drops.some(x => x.id === dd[1]) && e2.some(e => e[0] === "undrop" && e[1] === dd[1]), "gone at 12 s"); }
        const st2 = GK.newGame(cat, 1, squad("mid")); st2.drops.push({ id: 7, kind: "crowns", n: 5, d: 2, until: 999 });
        assert.deepEqual(GK.grab(st2, 7), { id: 7, kind: "crowns", n: 5, d: 2, until: 999 }); assert.throws(() => GK.grab(st2, 7), /gone/); assert.deepEqual(st2.got, { crowns: 5 });
        // on your account
        const p = fresh(); p.units.forEach(u => { u.lv = 45; u.asc = 2; }); for (let n = 1; n < 12; n++) p.stars[n] = 3;
        const m = GK.startMatch(cat, p, 12, p.squad, T0, "mm"); assert.deepEqual(m.allow, ALL);
        const r = simFor(m, { salt: m.id, allow: m.allow, grab: true }), c0 = p.crowns, s0 = p.stones;
        const done = GK.finishMatch(cat, p, m.id, r.log, T0 + 3600e3, () => 0.99);
        assert.deepEqual(done.rewards.drops, Object.fromEntries(Object.entries(r.st.got).filter(([, n]) => n > 0)));
        assert.equal(p.crowns, c0 + done.rewards.crowns + (r.st.got.crowns || 0) + (done.rewards.newUnits || []).reduce((t, u) => t + (u.crowns || 0), 0));
        assert.equal(p.stones, s0 + done.rewards.stones + (r.st.got.stones || 0));
        GK.DROP_SITE.forEach(k => { assert.equal(done.site[k] || 0, r.st.got[k] || 0); assert.equal(p.picked[k], r.st.got[k] || 0); });
        assert.equal(p.stats.drops, r.st.grabs); assert.equal(p.stats.kills, r.st.kills); assert.ok(r.st.bosses >= 1); assert.equal(p.stats.bosses, r.st.bosses);
        Object.keys(r.st.killsBy).forEach(k => assert.equal(p.codex[k], r.st.killsBy[k], `📖 ${k}`));
        // the day's used up: the next match can't drop any; tomorrow: again
        p.picked = { day: GK.sgDay(T0), stardust: 60, hearts: 2, tokens: 1 };
        assert.deepEqual(GK.startMatch(cat, p, 12, p.squad, T0, "m2").allow, NONE);
        assert.deepEqual(GK.dropsLeft(p, T0 + 86400e3), ALL);
        // a page that says it picked up more than today allows: capped
        const q = fresh(); q.picked = { day: GK.sgDay(T0), stardust: 55, hearts: 0, tokens: 0 }; q.units.forEach(u => { u.lv = 45; u.asc = 2; }); for (let n = 1; n < 12; n++) q.stars[n] = 3;
        const salt = [...Array(60).keys()].map(i => "mq" + i).find(id => (GK.simulate3(cat, 12, squad("mid", 45, 2), { salt: id, allow: ALL, grab: true }).st.got.stardust || 0) >= 10);
        assert.ok(salt, "a match that drops ✨ 10 or more");
        const qm = GK.startMatch(cat, q, 12, q.squad, T0, salt); assert.equal(qm.allow.stardust, 5);
        qm.allow = ALL; // (as if the page had changed what it allows)
        const qr = simFor(qm, { salt, allow: ALL, grab: true });
        assert.ok(qr.st.got.stardust >= 10);
        const qd = GK.finishMatch(cat, q, qm.id, qr.log, T0 + 3600e3, () => 0.99);
        assert.equal(q.picked.stardust, 60, "never past ✨ 60 a day"); assert.equal(qd.site.stardust, 5);
        // the day's used up when the match began: the server plays it with nothing allowed (👑 instead), as the page did
        const z = fresh(); z.picked = { day: GK.sgDay(T0), stardust: 60, hearts: 2, tokens: 1 }; z.units.forEach(u => { u.lv = 45; u.asc = 2; }); for (let n = 1; n < 12; n++) z.stars[n] = 3;
        const zm = GK.startMatch(cat, z, 12, z.squad, T0, salt); assert.deepEqual(zm.allow, NONE);
        const zr = simFor(zm, { salt, allow: zm.allow, grab: true }), zd = GK.finishMatch(cat, z, zm.id, zr.log, T0 + 3600e3, () => 0.99);
        assert.ok(zr.st.got.crowns > 0); assert.deepEqual(zd.rewards.drops, Object.fromEntries(Object.entries(zr.st.got).filter(([, n]) => n > 0)), "the 👑 the page showed");
        // yesterday's count doesn't hold today back
        const y = fresh(); y.picked = { day: GK.sgDay(T0 - 86400e3), stardust: 60, hearts: 2, tokens: 1 }; y.units.forEach(u => { u.lv = 45; u.asc = 2; }); for (let n = 1; n < 12; n++) y.stars[n] = 3;
        const ym = GK.startMatch(cat, y, 12, y.squad, T0, salt); assert.deepEqual(ym.allow, ALL);
        const yd = GK.finishMatch(cat, y, ym.id, qr.log, T0 + 3600e3, () => 0.99);
        assert.equal(yd.site.stardust, qr.st.got.stardust); assert.equal(y.picked.day, GK.sgDay(T0)); assert.equal(y.picked.stardust, qr.st.got.stardust);
    });
    test("🧙 a unit you have already: XP for yours (by rarity) — and 👑 for any it can't take (at the top level)", () => {
        const p = fresh(), u = p.units[1], c = cat[u.k], n0 = p.units.length;
        const a = GK.gainUnit(cat, p, u.k);
        assert.deepEqual(a, { id: u.id, k: u.k, isNew: false, xp: GK.DUP_XP[c.rarity], crowns: 0 });
        assert.equal(u.xp, GK.DUP_XP[c.rarity]); assert.equal(p.units.length, n0, "no second copy");
        u.lv = 100; u.asc = 5; u.xp = 0; const c0 = p.crowns;
        const b = GK.gainUnit(cat, p, u.k);
        assert.equal(b.xp, 0); assert.equal(b.crowns, Math.round(GK.DUP_XP[c.rarity] * GK.DUP_CROWNS)); assert.equal(p.crowns, c0 + b.crowns);
        // nearly at the top: XP for the room left, 👑 for the rest
        u.lv = 99; u.xp = GK.xpNeed(99) - 100; const c1 = p.crowns;
        const half = GK.gainUnit(cat, p, u.k);
        assert.equal(half.xp, 100); assert.equal(half.crowns, Math.round((GK.DUP_XP[c.rarity] - 100) * GK.DUP_CROWNS)); assert.equal(p.crowns, c1 + half.crowns);
        const nu = GK.gainUnit(cat, p, "general"); assert.equal(nu.isNew, true); assert.equal(p.units.length, n0 + 1);
        assert.deepEqual(GK.unitView(a), { id: u.id, k: u.k, dup: true, xp: a.xp, crowns: 0 }); assert.deepEqual(GK.unitView(nu), { id: nu.id, k: "general" });
        // the copy goes to the best of yours
        const q = fresh(), k = q.units[1].k, extra = GK.addUnit(q, k); extra.lv = 20;
        assert.equal(GK.gainUnit(cat, q, k).id, extra.id);
        const kinds = new Set([GK.STARTERS[0], ...GK.START_TROOPS].map(k => cat[k].rarity)); assert.ok(kinds.size >= 2);
        [GK.STARTERS[0], ...GK.START_TROOPS].forEach(k => { const z = fresh(); GK.addUnit(z, k); assert.equal(GK.gainUnit(cat, z, k).xp, GK.DUP_XP[cat[k].rarity], `${k}: ${cat[k].rarity}`); });
        assert.ok(GK.DUP_XP.common < GK.DUP_XP.rare && GK.DUP_XP.rare < GK.DUP_XP.epic && GK.DUP_XP.epic < GK.DUP_XP.legendary && GK.DUP_XP.legendary < GK.DUP_XP.mythic);
    });
    test("🏆 achievements: 12, five tiers each, each tier paid once (the top two in 🪙 too); claim one or all; never before it's done", () => {
        assert.equal(GK.ACHIEVEMENTS.length, 12); assert.equal(new Set(GK.ACHIEVEMENTS.map(x => x.k)).size, 12);
        GK.ACHIEVEMENTS.forEach(x => { assert.equal(x.goals.length, 5); for (let i = 1; i < 5; i++) assert.ok(x.goals[i] > x.goals[i - 1], x.k); assert.ok(x.icon && x.name && x.text(x.goals[0]).length > 4); });
        assert.deepEqual(GK.ACH_PAY.map(t => t.tokens || 0), [0, 0, 0, 2, 5]);
        const p = fresh();
        assert.ok(GK.achView(p).every(a => a.tier === 0 && !a.ready));
        assert.throws(() => GK.claimAch(p, "stages"), /Not yet/); assert.throws(() => GK.claimAch(p, "all"), /Nothing to claim/); assert.throws(() => GK.claimAch(p, "nope"), /No such/);
        for (let n = 1; n <= 16; n++) p.stars[n] = 1;
        const v = GK.achView(p).find(a => a.k === "stages"); assert.deepEqual([v.have, v.goal, v.ready], [16, 5, true]);
        const c0 = p.crowns, s0 = p.stones;
        const r = GK.claimAch(p, "stages");
        assert.deepEqual(r.claimed, [{ k: "stages", tier: 1 }, { k: "stages", tier: 2 }], "both tiers that are done");
        assert.equal(r.crowns, 700); assert.equal(r.stones, 7); assert.deepEqual(r.site, { stardust: 70, hearts: 1 });
        assert.equal(p.crowns, c0 + 700); assert.equal(p.stones, s0 + 7); assert.equal(p.ach.stages, 2);
        assert.throws(() => GK.claimAch(p, "stages"), /Not yet — 16 \/ 30/);
        // all at once; the top tiers pay 🪙 and a chest
        p.stats.kills = 80000; p.stats.chests = 5;
        const all = GK.claimAch(p, "all");
        assert.ok(all.claimed.filter(c => c.k === "kills").length === 5 && all.claimed.some(c => c.k === "chests"));
        assert.ok(all.site.tokens >= 7 && all.chests.length >= 3); assert.deepEqual(all.chests.slice(-3).map(c => c.t), ["silver", "gold", "royal"]);
        assert.throws(() => GK.claimAch(p, "kills"), /every tier/);
        // the 📖 one counts the kinds you've defeated (not the little ones)
        const q = fresh(); ["goblin", "wolf", "boar", "troll", "spiderling", "orc"].forEach(k => { q.codex[k] = 3; });
        assert.equal(GK.achView(q).find(a => a.k === "codex").have, 5);
        // a chest with no room: refused, nothing claimed
        const f = fresh(); for (let n = 1; n <= 60; n++) f.stars[n] = 3; f.ach.stages = 2; while (f.chests.length < GK.MAX_CHESTS) GK.addChest(f, "wood");
        assert.throws(() => GK.claimAch(f, "stages"), /chests are full/); assert.equal(f.ach.stages, 2);
    });
    test("🛒 the day's shop: 4 offers, the same for everyone, new each day; each bought once, for 👑; dearer the further you are", () => {
        const p = fresh(), list = GK.shopFor(p, T0);
        assert.equal(list.length, 4); assert.deepEqual(list.map(o => o.i), [0, 1, 2, 3]);
        assert.equal(list[2].kind, "stones"); assert.ok([5, 10, 15].includes(list[2].n)); assert.equal(list[2].price, list[2].n * GK.STONE_PRICE);
        assert.ok(["wood", "silver"].includes(list[0].t) && ["silver", "gold"].includes(list[1].t) && ["gold", "royal"].includes(list[3].t));
        list.forEach(o => { assert.equal(o.bought, false); assert.ok(o.price > 0 && o.price % 50 === 0); });
        assert.deepEqual(GK.shopFor(fresh(), T0), list, "the same for everyone");
        const other = fresh(); other.nextUid += 17; GK.addUnit(other, "general"); assert.deepEqual(GK.shopFor(other, T0), list, "… whatever they own");
        const days = [0, 1, 2, 3, 4, 5].map(d => JSON.stringify(GK.shopFor(p, T0 + d * 86400e3).map(o => [o.t, o.n]))); assert.ok(new Set(days).size >= 3, "new each day");
        const far = fresh(); for (let n = 1; n <= 40; n++) far.stars[n] = 3;
        assert.ok(GK.shopFor(far, T0)[3].price > list[3].price, "dearer further on");
        p.crowns = 0; assert.throws(() => GK.buyShop(p, 0, T0), /Not enough 👑/);
        p.crowns = 1e6; const c0 = p.crowns;
        const r = GK.buyShop(p, 0, T0); assert.equal(r.chest.t, list[0].t); assert.equal(p.crowns, c0 - list[0].price); assert.equal(p.chests.length, 1);
        assert.throws(() => GK.buyShop(p, 0, T0), /bought that today/); assert.equal(GK.shopFor(p, T0)[0].bought, true);
        const s0 = p.stones; GK.buyShop(p, 2, T0); assert.equal(p.stones, s0 + list[2].n);
        assert.throws(() => GK.buyShop(p, 4, T0), /No such/);
        assert.equal(GK.shopFor(p, T0 + 86400e3)[0].bought, false, "tomorrow: new");
        const full = fresh(); full.crowns = 1e6; while (full.chests.length < GK.MAX_CHESTS) GK.addChest(full, "wood");
        assert.throws(() => GK.buyShop(full, 0, T0), /chests are full/); assert.equal(full.crowns, 1e6);
    });
    test("🎁 a free gift every day (👑 more the further you are, ✴️ 2), once; 🧙 a troop and a hero for sale each day — how rare, rolled, the same for everyone; one you have: XP for it", () => {
        const p = fresh(), DAY = 86400e3;
        assert.ok(GK.giftReady(p, T0)); assert.deepEqual(GK.giftFor(p), { crowns: 120, stones: 2 });
        const c0 = p.crowns, s0 = p.stones, g = GK.claimGift(p, T0);
        assert.deepEqual(g, { crowns: 120, stones: 2 }); assert.equal(p.crowns, c0 + 120); assert.equal(p.stones, s0 + 2);
        assert.ok(!GK.giftReady(p, T0)); assert.throws(() => GK.claimGift(p, T0), /today's gift/); assert.equal(p.crowns, c0 + 120, "refused: nothing");
        assert.ok(GK.cleanAccount(JSON.parse(JSON.stringify(p))).shop.gift, "kept with the account"); assert.ok(!GK.giftReady(GK.cleanAccount(JSON.parse(JSON.stringify(p))), T0));
        assert.ok(GK.giftReady(p, T0 + DAY), "tomorrow: another"); const far = fresh(); for (let n = 1; n <= 40; n++) far.stars[n] = 3; assert.deepEqual(GK.giftFor(far), { crowns: 900, stones: 2 });
        // the gift doesn't touch the day's offers (and buying doesn't touch the gift)
        p.crowns = 1e6; GK.buyShop(p, 2, T0); assert.ok(!GK.giftReady(p, T0)); const q = fresh(); q.crowns = 1e6; GK.buyShop(q, 2, T0); assert.ok(GK.giftReady(q, T0)); GK.claimGift(q, T0); assert.equal(GK.shopFor(q, T0)[2].bought, true);
        // 🧙 the units
        const list = GK.shopFor(fresh(), T0, cat);
        assert.equal(list.length, GK.SHOP_SIZE); assert.equal(GK.SHOP_SIZE, 6); assert.deepEqual(list.slice(0, 4), GK.shopFor(fresh(), T0), "the 4 as they were");
        assert.deepEqual(list.slice(4).map(o => [o.i, o.kind, o.type]), [[4, "unit", "troop"], [5, "unit", "hero"]]);
        assert.deepEqual(GK.shopFor(fresh(), T0, cat), list, "the same for everyone");
        const seen = { troop: new Set(), hero: new Set() };
        for (let d = 0; d < 120; d++) GK.shopFor(fresh(), T0 + d * DAY, cat).slice(4).forEach(o => {
            const c = cat[o.k]; assert.equal(c.type, o.type); assert.equal(c.rarity, o.rarity); assert.equal(o.price, GK.UNIT_PRICE[o.rarity]);
            assert.ok(GK.UNIT_SLOTS.find(sl => sl.type === o.type).pool.some(([r]) => r === o.rarity), `${o.type}: ${o.rarity} is sold`);
            seen[o.type].add(o.rarity);
        });
        assert.deepEqual([...seen.troop].sort(), ["common", "epic", "rare"], "troops: common, rare, epic"); assert.deepEqual([...seen.hero].sort(), ["epic", "legendary", "rare"], "heroes: rare, epic, legendary");
        // buying one: it joins you (once a day); one you have: XP for it
        const b = fresh(), hero = list[5]; b.crowns = 0;
        assert.throws(() => GK.buyShop(b, 5, T0, cat), /Not enough 👑/);
        b.crowns = 1e6; const n0 = b.units.length, r = GK.buyShop(b, 5, T0, cat);
        assert.equal(r.unit.k, hero.k); assert.ok(!r.unit.dup); assert.equal(b.units.length, n0 + 1); assert.equal(b.crowns, 1e6 - hero.price);
        assert.throws(() => GK.buyShop(b, 5, T0, cat), /bought that today/); assert.equal(GK.shopFor(b, T0, cat)[5].bought, true); assert.equal(GK.shopFor(b, T0, cat)[5].have, true);
        assert.equal(GK.cleanAccount(JSON.parse(JSON.stringify(b))).shop.bought[5], true, "kept with the account");
        const d = fresh(); GK.addUnit(d, list[4].k); d.crowns = 1e6; const u0 = d.units.length, rd = GK.buyShop(d, 4, T0, cat);
        assert.ok(rd.unit.dup && rd.unit.xp > 0, "one you have: XP for it"); assert.equal(d.units.length, u0);
        assert.throws(() => GK.buyShop(fresh(), 4, T0), /No such/, "(without the units' numbers: just the 4)");
    });
    test("🪙 → 👑: 1 🪙 = 100 👑, only what your wallet holds, whole 🪙 (1–10,000)", () => {
        const p = fresh(), c0 = p.crowns;
        assert.deepEqual(GK.convertTokens(p, 3, 5), { tokens: 3, crowns: 300 }); assert.equal(p.crowns, c0 + 300);
        assert.throws(() => GK.convertTokens(p, 6, 5), /You have 5/); assert.throws(() => GK.convertTokens(p, 0, 5), /Pick how many/);
        assert.throws(() => GK.convertTokens(p, 1.5, 5), /Pick how many/); assert.throws(() => GK.convertTokens(p, 10001, 1e6), /Pick how many/);
        assert.equal(p.crowns, c0 + 300, "refused: nothing");
    });
});

describe("🏯 on the server (api/games.js → api/_gatekeepers.js): your account, and every match played again", () => {
    // 🍀 a chest's luck is random on the server (crypto): off here, so the exact payouts hold — the 🍀 test turns it on itself
    const LUCK0 = JSON.parse(JSON.stringify(GK.CHEST_LUCK));
    beforeEach(() => Object.values(GK.CHEST_LUCK).forEach(l => l.forEach(x => { x[2] = 0; })));
    afterEach(() => Object.entries(LUCK0).forEach(([k, l]) => l.forEach((x, i) => { GK.CHEST_LUCK[k][i] = x.slice(); })));
    let db;
    // (these play as the owner's account; 🔓 open to everyone since 2026-12-17 — see the first test)
    const ME = ADMIN_UID, KEY = "gkPlayers/" + ME;
    const act = (body, token = "admin-token") => call("games.js", { token, body });
    const doc = () => GK.cleanAccount(JSON.parse(db._data.get(KEY).data));
    const backdate = (ms) => { const d = db._data.get(KEY), p = JSON.parse(d.data); p.match.at -= ms; db._data.set(KEY, { ...d, data: JSON.stringify(p) }); };
    beforeEach(() => { db = memoryFirestore(); db._data.set("users/" + ME, { name: "Ezra" }); db._data.set("users/player1", { name: "Mo" }); state.db = db; });
    test("🔓 open to everyone (2026-12-17): any signed-in player gets their own account — and the lock is still there to close it again", async () => {
        const GKS = require("../api/_gatekeepers.js");
        assert.equal(GKS.GK_OPEN, true);
        const g = await act({ action: "gkGet" }, "player-token");
        assert.equal(g.status, 200, "a player (not the owner) gets in");
        const p = await act({ action: "gkPick", k: GK.STARTERS[0] }, "player-token");
        assert.equal(p.status, 200); assert.equal(p.body.me.starter, GK.STARTERS[0]);
        assert.ok(db._data.has("gkPlayers/player1") && !db._data.has(KEY), "their own account — not the owner's");
        assert.equal((await act({ action: "gkGet" })).status, 200, "the owner too");
        const src = require("fs").readFileSync(require("path").join(__dirname, "..", "api/_gatekeepers.js"), "utf8");
        assert.match(src, /if \(!GK_OPEN && uid !== ADMIN_UID\) throw new HttpError\(403, "Gatekeepers isn't open yet\."\);/, "GK_OPEN = false closes it to all but the owner");
    });
    test("signed in only; a new account has no hero yet — then you pick one", async () => {
        assert.equal((await call("games.js", { body: { action: "gkGet" } })).status, 401);
        const g = await act({ action: "gkGet" });
        assert.equal(g.status, 200); assert.equal(g.body.me.starter, null); assert.deepEqual(g.body.me.units, []);
        assert.equal((await act({ action: "gkPick", k: "fireMage" })).status, 400);
        const r = await act({ action: "gkPick", k: GK.STARTERS[2] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.me.units.length, 4); assert.equal(doc().starter, GK.STARTERS[2]);
        assert.equal((await act({ action: "gkPick", k: GK.STARTERS[0] })).status, 400, "once");
        assert.equal((await act({ action: "gkNope" })).status, 400);
    });
    test("a match: started here, played in the page, played again here from its moves — and paid for that", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        assert.equal((await act({ action: "gkStart", level: 2, squad: doc().squad })).status, 400, "stage 2 isn't open");
        assert.equal((await act({ action: "gkStart", level: "2", squad: doc().squad })).status, 400);
        assert.equal((await act({ action: "gkStart", level: 1, squad: [] })).status, 400);
        const s = await act({ action: "gkStart", level: 1, squad: doc().squad });
        assert.equal(s.status, 200, JSON.stringify(s.body));
        const m = s.body.match; assert.match(m.id, /^[0-9a-f]{24}$/);
        const r = simFor(m);
        // too soon: refused (and the match is still there)
        const quick = await act({ action: "gkFinish", matchId: m.id, log: r.log });
        assert.equal(quick.status, 400); assert.match(quick.body.error, /quicker/);
        backdate(3600e3);
        const f = await act({ action: "gkFinish", matchId: m.id, log: r.log });
        assert.equal(f.status, 200, JSON.stringify(f.body));
        assert.equal(f.body.result.won, true); assert.equal(f.body.result.stars, r.stars);
        assert.equal(f.body.rewards.units[0].k, GK.DROPS[1]);
        const p = doc();
        assert.equal(p.stars[1], r.stars); assert.equal(p.crowns, GK.START_CROWNS + f.body.rewards.crowns); assert.equal(p.units.length, 5);
        assert.equal((await act({ action: "gkFinish", matchId: m.id, log: r.log })).status, 400, "paid once");
    });
    test("a match can't be faked: the server's replay decides — moves that win nothing win nothing", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        const s = await act({ action: "gkStart", level: 1, squad: doc().squad });
        backdate(3600e3);
        const f = await act({ action: "gkFinish", matchId: s.body.match.id, log: [[0, "call"]], won: true, stars: 3 });
        assert.equal(f.status, 200);
        assert.equal(f.body.result.won, false, "nobody placed: lost, whatever the page says");
        assert.equal(doc().stars[1], undefined);
        assert.equal((await act({ action: "gkFinish", matchId: "nope!", log: [] })).status, 400);
        assert.equal((await act({ action: "gkFinish", matchId: "abc", log: "x" })).status, 400);
    });
    test("🏳️ leaving pays nothing; ⬆ levels, ✴️ breakthroughs and 🔥 merges are made here", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        const s = await act({ action: "gkStart", level: 1, squad: doc().squad });
        const c0 = doc().crowns;
        assert.equal((await act({ action: "gkQuit", matchId: s.body.match.id })).status, 200);
        assert.equal(doc().crowns, c0); assert.equal(doc().match, null);
        const id = doc().units[0].id;
        assert.equal((await act({ action: "gkLevel", unit: id, n: 1 })).status, 400, "no XP yet");
        // (some XP and 👑, put there as a match would)
        const d = db._data.get(KEY), p = JSON.parse(d.data); p.units[0].xp = 50000; p.crowns = 100000; p.stones = 50; db._data.set(KEY, { ...d, data: JSON.stringify(p) });
        const l = await act({ action: "gkLevel", unit: id, n: 100 });
        assert.equal(l.status, 200, JSON.stringify(l.body)); assert.equal(doc().units[0].lv, 30); assert.equal(l.body.levels, 29);
        assert.equal((await act({ action: "gkAscend", unit: id })).status, 200); assert.equal(doc().units[0].asc, 1);
        const other = doc().units[1].id, xp0 = doc().units[0].xp;
        const mg = await act({ action: "gkMerge", unit: id, fodder: [other] });
        assert.equal(mg.status, 200); assert.equal(doc().units.length, 3); assert.equal(doc().units[0].xp, xp0 + mg.body.xp);
        assert.equal((await act({ action: "gkMerge", unit: id, fodder: [id] })).status, 400);
        assert.equal((await act({ action: "gkLevel", unit: "../x" })).status, 400);
    });
    test("📜 a mission claimed here pays 🪙 ✨ 💗 🧰 into your wallet and inventory — in the same transaction; a refused claim pays nothing", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        db._data.set("tokenWallets/" + ME, { balance: 10, lifetimeEarned: 50 }); db._data.set("inventories/" + ME, { stardust: 5, hearts: 1, freeDraws: 0, other: "kept" });
        const g = await act({ action: "gkGet" });
        assert.equal(g.status, 200); assert.ok(g.body.me.q.d.key && g.body.me.q.w.key && g.body.week);
        const no = await act({ action: "gkClaim", kind: "d", i: 0 });
        assert.equal(no.status, 400); assert.match(no.body.error, /Not done/);
        assert.equal(db._data.get("inventories/" + ME).stardust, 5, "nothing paid");
        assert.equal((await act({ action: "gkClaim", kind: "d", i: 7 })).status, 400);
        assert.equal((await act({ action: "gkClaim", kind: "z", i: 0 })).status, 400);
        // (every mission done, as matches would have)
        const d = db._data.get(KEY), p = GK.rollQuests(GK.cleanAccount(JSON.parse(d.data)), Date.now());
        ["d", "w"].forEach(kind => GK.missionsFor(kind, p.q[kind].key).forEach((m, i) => { p.q[kind].p[i] = m.n; }));
        db._data.set(KEY, { ...d, data: JSON.stringify(p) });
        const c = await act({ action: "gkClaim", kind: "d", i: 0 });
        assert.equal(c.status, 200, JSON.stringify(c.body));
        assert.deepEqual(c.body.claimed.site, { stardust: 30 });
        assert.equal(db._data.get("inventories/" + ME).stardust, 35); assert.equal(db._data.get("inventories/" + ME).other, "kept");
        assert.equal(db._data.get("tokenWallets/" + ME).balance, 10, "no 🪙 for this one");
        assert.equal((await act({ action: "gkClaim", kind: "d", i: 0 })).status, 400, "once");
        for (const i of [1, 2, 3, 4]) assert.equal((await act({ action: "gkClaim", kind: "d", i })).status, 200);
        const all = await act({ action: "gkClaim", kind: "d", i: "all" });
        assert.equal(all.status, 200); assert.equal(all.body.claimed.chest.t, "gold");
        const w = db._data.get("tokenWallets/" + ME), inv = db._data.get("inventories/" + ME);
        assert.equal(w.balance, 12); assert.equal(w.lifetimeEarned, 52);
        assert.equal(inv.stardust, 35 + 4 * 30 + 100); assert.equal(inv.hearts, 3);
        for (const i of [0, 1, 2, 3, 4]) await act({ action: "gkClaim", kind: "w", i });
        const wall = await act({ action: "gkClaim", kind: "w", i: "all" });
        assert.equal(wall.status, 200, JSON.stringify(wall.body));
        assert.equal(db._data.get("tokenWallets/" + ME).balance, 20); assert.equal(db._data.get("inventories/" + ME).freeDraws, 1);
        assert.equal(db._data.get("inventories/" + ME).stardust, 35 + 4 * 30 + 100 + 5 * 150 + 300); assert.equal(db._data.get("inventories/" + ME).hearts, 8);
        assert.equal(doc().chests.length, 7, "🥇 + 5 🥈 + 👑");
        // 🧰 opening them here: rolled here; ✨ for the first 3 today, into the inventory
        const before = db._data.get("inventories/" + ME).stardust, first = doc().chests[0].id, u0 = doc().units.length;
        const o = await act({ action: "gkOpen", chest: first });
        assert.equal(o.status, 200, JSON.stringify(o.body)); assert.equal(o.body.opened.length, 1);
        assert.equal(db._data.get("inventories/" + ME).stardust, before + o.body.opened[0].site.stardust);
        assert.equal((await act({ action: "gkOpen", chest: first })).status, 400, "once");
        assert.equal((await act({ action: "gkOpen", chest: "../x" })).status, 400);
        const rest = await act({ action: "gkOpen", chest: "all" });
        assert.equal(rest.status, 200); assert.equal(rest.body.opened.length, 6); assert.equal(doc().chests.length, 0);
        const dust = rest.body.opened.reduce((t, x) => t + (x.site.stardust || 0), 0);
        assert.equal(rest.body.opened.filter(x => x.site.stardust).length, 2, "✨ in 3 a day: 1 + 2");
        assert.equal(db._data.get("inventories/" + ME).stardust, before + o.body.opened[0].site.stardust + dust);
        assert.equal((await act({ action: "gkOpen", chest: "all" })).status, 400, "none left");
        const fresh = (x) => x.units.filter(u => !u.dup).length;
        assert.equal(doc().units.length, u0 + fresh(o.body.opened[0]) + rest.body.opened.reduce((t, x) => t + fresh(x), 0), "their new units joined you (one you had: XP for it)");
        rest.body.opened.forEach(x => x.units.forEach(u => { assert.ok(doc().units.some(v => v.id === u.id && v.k === u.k)); if (u.dup) assert.ok(u.xp + u.crowns > 0); }));
        // 🍀 a lucky chest (here: always a 🎟️, never the rest): the ticket into your inventory, kept to use
        const keepL = GK.CHEST_LUCK.wood.map(x => x.slice());
        GK.CHEST_LUCK.wood.forEach(x => { x[2] = x[0] === "tickets" ? 100 : 0; });
        try {
            const pl = JSON.parse(db._data.get(KEY).data); GK.addChest(pl, "wood"); db._data.set(KEY, { ...db._data.get(KEY), data: JSON.stringify(pl) });
            const lk = await act({ action: "gkOpen", chest: "all" });
            assert.deepEqual([lk.status, lk.body.opened[0].luck, lk.body.opened[0].site.tickets], [200, [{ k: "tickets", n: 1 }], 1], JSON.stringify(lk.body));
            assert.deepEqual(db._data.get("inventories/" + ME).gwTickets, { have: 1, used: {} });
        } finally { keepL.forEach((x, i) => { GK.CHEST_LUCK.wood[i] = x; }); }
        // 📅 a new day (and week): opening the game shows the new missions, not yesterday's half-done ones
        const d2 = db._data.get(KEY), p2 = JSON.parse(d2.data);
        p2.q.d = { key: "2020-01-01", p: [3, 1, 0, 0, 0], c: [true, false, false, false, false], all: false }; p2.q.w = { key: "2019-12-30", p: [1, 0, 0, 0, 0], c: [false, false, false, false, false], all: false };
        db._data.set(KEY, { ...d2, data: JSON.stringify(p2) });
        const g2 = await act({ action: "gkGet" });
        assert.equal(g2.body.me.q.d.key, GK.sgDay(Date.now())); assert.equal(g2.body.me.q.w.key, GK.sgWeek(Date.now()));
        assert.deepEqual(g2.body.me.q.d.p, [0, 0, 0, 0, 0]); assert.deepEqual(g2.body.me.q.d.c, [false, false, false, false, false]); assert.deepEqual(g2.body.me.q.w.p, [0, 0, 0, 0, 0]);
    });
    test("💎 a match's ✨ 💗 🪙 picked up go to your wallet and inventory; 🏆 achievements and 🛒 the shop here; 🪙 → 👑 takes your 🪙 (logged) — never more than you have", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        db._data.set("tokenWallets/" + ME, { balance: 7, lifetimeEarned: 7 }); db._data.set("inventories/" + ME, { stardust: 0, hearts: 0 });
        const g = await act({ action: "gkGet" }); assert.equal(g.body.balance, 7, "gkGet: your 🪙");
        // a match with drops (stage 12, a squad that can win it)
        const d0 = db._data.get(KEY), p0 = JSON.parse(d0.data); p0.units.forEach(u => { u.lv = 45; u.asc = 2; }); p0.crowns = 50000; for (let n = 1; n < 12; n++) p0.stars[n] = 3; db._data.set(KEY, { ...d0, data: JSON.stringify(p0) });
        const s = await act({ action: "gkStart", level: 12, squad: doc().squad }); const m = s.body.match;
        assert.deepEqual(m.allow, { stardust: 60, hearts: 2, tokens: 1 });
        const r = simFor(m, { salt: m.id, allow: m.allow, grab: true });
        backdate(3600e3);
        const f = await act({ action: "gkFinish", matchId: m.id, log: r.log });
        assert.equal(f.status, 200, JSON.stringify(f.body));
        const got = r.st.got;
        assert.deepEqual(f.body.rewards.drops, Object.fromEntries(Object.entries(got).filter(([, n]) => n > 0)));
        assert.equal(db._data.get("inventories/" + ME).stardust, got.stardust || 0); assert.equal(db._data.get("inventories/" + ME).hearts, got.hearts || 0);
        assert.equal(db._data.get("tokenWallets/" + ME).balance, 7 + (got.tokens || 0)); assert.equal(f.body.balance, 7 + (got.tokens || 0));
        assert.equal(doc().picked.stardust, got.stardust || 0); assert.ok(Object.keys(doc().codex).length > 0, "📖 the codex counted them");
        // 🏆 an achievement here (its ✨ to the inventory)
        const before = db._data.get("inventories/" + ME).stardust;
        const a = await act({ action: "gkAch", a: "stages" });
        assert.equal(a.status, 200, JSON.stringify(a.body)); assert.deepEqual(a.body.claimed.claimed, [{ k: "stages", tier: 1 }]);
        assert.equal(db._data.get("inventories/" + ME).stardust, before + 20);
        assert.equal((await act({ action: "gkAch", a: "stages" })).status, 400); assert.equal((await act({ action: "gkAch", a: "x" })).status, 400); assert.equal((await act({ action: "gkAch", a: 3 })).status, 400);
        // 🛒 the shop
        const offer = GK.shopFor(doc(), Date.now())[2], c0 = doc().crowns, st0 = doc().stones;
        const b = await act({ action: "gkShop", i: 2 });
        assert.ok(c0 >= offer.price);
        assert.equal(b.status, 200, JSON.stringify(b.body)); assert.equal(b.body.bought.stones, offer.n); assert.equal(doc().stones, st0 + offer.n); assert.equal(doc().crowns, c0 - offer.price);
        assert.equal((await act({ action: "gkShop", i: 2 })).status, 400, "once a day");
        const ch = await act({ action: "gkShop", i: 0 }); assert.equal(ch.status, 200); assert.equal(ch.body.bought.chest.t, GK.shopFor(doc(), Date.now())[0].t); assert.ok(doc().chests.some(c => c.id === ch.body.bought.chest.id));
        assert.equal((await act({ action: "gkShop", i: 9 })).status, 400); assert.equal((await act({ action: "gkShop", i: "1" })).status, 400); assert.equal((await act({ action: "gkShop", i: "gifts" })).status, 400);
        // 🎁 the day's gift (once), 🧙 the day's hero
        const g0 = doc().crowns, gs0 = doc().stones, want = GK.giftFor(doc());
        const gf = await act({ action: "gkShop", i: "gift" });
        assert.equal(gf.status, 200, JSON.stringify(gf.body)); assert.deepEqual(gf.body.gift, want); assert.equal(doc().crowns, g0 + want.crowns); assert.equal(doc().stones, gs0 + want.stones);
        assert.equal((await act({ action: "gkShop", i: "gift" })).status, 400, "the gift: once a day"); assert.equal(doc().crowns, g0 + want.crowns);
        { const p2 = doc(); p2.crowns = 1e6; db._data.set(KEY, { ...db._data.get(KEY), data: JSON.stringify(p2) }); }
        const hero = GK.shopFor(doc(), Date.now(), cat).find(o => o.kind === "unit" && o.type === "hero"), n0 = doc().units.length, had = doc().units.some(u => u.k === hero.k);
        const hb = await act({ action: "gkShop", i: hero.i });
        assert.equal(hb.status, 200, JSON.stringify(hb.body)); assert.equal(hb.body.bought.unit.k, hero.k); assert.equal(doc().crowns, 1e6 - hero.price);
        assert.equal(doc().units.length, n0 + (had ? 0 : 1), "it joins you"); assert.ok(doc().units.some(u => u.k === hero.k));
        assert.equal((await act({ action: "gkShop", i: hero.i })).status, 400, "once a day");
        // 🪙 → 👑
        const bal = db._data.get("tokenWallets/" + ME).balance, cr = doc().crowns;
        const no = await act({ action: "gkConvert", tokens: bal + 1 });
        assert.equal(no.status, 400); assert.equal(db._data.get("tokenWallets/" + ME).balance, bal); assert.equal(doc().crowns, cr, "refused: nothing taken, nothing given");
        assert.equal((await act({ action: "gkConvert", tokens: 0 })).status, 400); assert.equal((await act({ action: "gkConvert", tokens: "5" })).status, 400);
        const cv = await act({ action: "gkConvert", tokens: 5 });
        assert.equal(cv.status, 200, JSON.stringify(cv.body)); assert.deepEqual(cv.body.converted, { tokens: 5, crowns: 500 }); assert.equal(cv.body.balance, bal - 5); assert.equal(cv.body.spend, undefined);
        assert.equal(db._data.get("tokenWallets/" + ME).balance, bal - 5); assert.equal(doc().crowns, cr + 500);
        const logs = [...db._data.entries()].filter(([k]) => k.startsWith("chestOpens/")).map(([, v]) => v);
        assert.equal(logs.length, 1); assert.deepEqual([logs[0].uid, logs[0].kind, logs[0].price, logs[0].currency, logs[0].crownsGot], [ME, "gkConvert", 5, "tokens", 500]);
        // a restricted account can't
        db._data.set("users/" + ME, { name: "Ezra", banned: true, banUntil: 0 });
        assert.equal((await act({ action: "gkConvert", tokens: 1 })).status, 403); assert.equal(db._data.get("tokenWallets/" + ME).balance, bal - 5);
    });
    test("a bug is a bug (an error, nothing saved), not a refusal; a restricted account can't start a match", async () => {
        await act({ action: "gkPick", k: GK.STARTERS[0] });
        const real = GK.levelUp, before = db._data.get(KEY).data;
        GK.levelUp = () => { throw new TypeError("boom"); };
        try { assert.equal((await act({ action: "gkLevel", unit: doc().units[0].id, n: 1 })).status, 500); } finally { GK.levelUp = real; }
        assert.equal(db._data.get(KEY).data, before, "nothing saved");
        db._data.set("users/" + ME, { name: "Ezra", banned: true, banUntil: 0 });
        assert.equal((await act({ action: "gkStart", level: 1, squad: doc().squad })).status, 403);
        assert.equal(doc().match, null);
    });
});

test("🎮 Games → ⚔️ Adventures opens it full screen, like Warband; its page loads what it needs and talks to the server", () => {
    const fs = require("fs"), path = require("path"), read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const games = read("games.html"), index = read("index.html"), page = read("gatekeepers.html"), app = read("appState.js"), api = read("api/games.js");
    assert.match(games, /id="gkCard"/);
    assert.match(games, /e\.target\.closest\("#gkCard"\)\) \{ openGatekeepers\(\); return; \}/);
    assert.match(games, /window\.top\.openKeepHome\("gatekeepers"\)/);
    assert.match(index, /page === "gatekeepers" \? `<iframe src="gatekeepers\.html" title="Gatekeepers"><\/iframe>`/);
    // its ★ for the card: left by the page, read by Games
    assert.match(games, /localStorage\.getItem\("kih_gatekeepers_card"\)/); assert.match(page, /localStorage\.setItem\("kih_gatekeepers_card"/);
    assert.match(games, /const GK_STAGES = 60;/);
    ["games-core.js", "warband-core.js", "warband3d.js", "gatekeepers-core.js"].forEach(f => assert.ok(page.includes(`<script src="${f}"></script>`), `gatekeepers.html loads ${f}`));
    assert.ok(page.includes(`<script type="module" src="appState.js"></script>`));
    assert.match(app, /const gatekeepers = \(action, payload\) => callGamesApi\(action, payload \|\| \{\}\);/);
    assert.match(app, /warbandBoard, gatekeepers, gamesPing,/);
    assert.match(api, /if \(GK_ACTIONS\.includes\(body\.action\)\) \{ result = await gkAction\(body\.action, db, await verifyCaller\(admin, req, true, body\), body, now, \{ HttpError, assertNotBanned \}\); break; \}/);
    // 🔓 open to everyone (2026-12-17); GATEKEEPERS_OPEN = false: the card only for the owner, the page (practice too) lets only the owner in
    assert.match(app, /const GATEKEEPERS_OPEN = true;/);
    assert.match(app, /function canPlayGatekeepers\(\) \{ const u = currentUser; return GATEKEEPERS_OPEN \|\| \(!!u && u\.uid === ADMIN_UID\); \}/);
    assert.match(app, /canPlayKeep, canPlayGatekeepers,/);
    assert.match(games, /id="gkCard" hidden>/);
    assert.match(page, /if \(!c\.allowed\) return renderClosed\(\);/);
    // ← back: closes the full screen (or Games, on its own)
    assert.match(page, /window\.parent\.postMessage\(\{ kih: "keepClose" \}, location\.origin\)/);
});

test("🔄 the page knows which update of its scripts it needs (an old copy kept by the browser: fresh ones, not a page stuck on Loading…)", () => {
    const fs = require("fs"), path = require("path"), read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const page = read("gatekeepers.html"), need = Number((page.match(/const BUILD = (\d+);/) || [])[1]);
    assert.ok(need >= 3);
    assert.equal(GK.BUILD, need, "gatekeepers-core.js: the update the page needs");
    assert.ok(Number((read("warband3d.js").match(/const api = \{ BUILD: (\d+),/) || [])[1]) >= need, "warband3d.js: that update or a later one (⚔️ Warband moves it on too)");
    const need3d = Number((page.match(/const BUILD_3D = (\d+);/) || [])[1]);
    assert.ok(need3d >= 11, "the page needs warband3d.js 11 (🦸 heroes walking, 🛖 huts, 🚩 flags)");
    assert.ok(Number((read("warband3d.js").match(/const api = \{ BUILD: (\d+),/) || [])[1]) >= need3d, "warband3d.js: the update the page needs");
    assert.match(page, /\(window\.Warband3D\.BUILD \| 0\) < BUILD_3D/);
    assert.match(page, /fetch\(f, \{ cache: "reload" \}\)/);
    assert.match(page, /\}\)\(\)\.catch\(\(e\) => \{/, "a start that goes wrong says so");
});

describe("🎯 Warband's training dummies stay in Warband", () => {
    test("the server's units and the page's: no dummies — the same 75 as before Warband's 🎯 mode", () => {
        const server = require("../api/_gatekeepers.js").catalog();
        assert.equal(Object.values(server).filter(c => c.dummy || c.type === "dummy").length, 0);
        assert.equal(Object.keys(server).length, 75);
        assert.equal(Object.values(W.catalog(loadUnits())).filter(c => c.dummy).length, Object.keys(W.TRAITS).length + W.DUMMY_F.length * W.DUMMY_C.length, "(Warband's own has its dummies: every faction + class, and the old one-bonus kind)");
        const page = require("fs").readFileSync(require("path").join(__dirname, "..", "gatekeepers.html"), "utf8");
        assert.match(page, /cat = W\.catalog\(G\.unitsFromFiles\(f => byName\[f\]\), \{ dummies: false \}\);/, "the page asks for it without dummies");
    });
    test("2,000 chests from the server's units: never a dummy", () => {
        const server = require("../api/_gatekeepers.js").catalog(), r = GK.rng("no-dummies");
        const q = GK.newAccount(); GK.pickStarter(server, q, GK.STARTERS[0]);
        let got = 0;
        for (let i = 0; i < 2000; i++) {
            GK.addChest(q, ["wood", "silver", "gold"][i % 3]);
            const o = GK.openChest(server, q, q.chests[0].id, r, T0);
            o.units.forEach(u => { got++; assert.ok(!server[u.k].dummy && u.k.indexOf("dummy") !== 0, "a dummy from a chest: " + u.k); });
        }
        assert.ok(got > 100, "(plenty of units came out: " + got + ")");
    });
});

/* 🦸 heroes you move · 🛖 huts and their 🚩 flags · 👀 the next wave (2026-12-31, the user: "the rally flag will be for each
   hut, to tell that unit where to go else it will stay there/ walk to enemies in their rnage") */
describe("🦸 heroes walk, 🚩 huts have flags, 👀 the next wave", () => {
    const HERO = "swordmasterHero", HUT = "infantry", RANGED = "archer";
    const roadSpot = (st, d) => GK.posAt(st.L.map, d);
    test("who walks and who has a flag: heroes walk; melee troops are huts; ranged troops stay on their pad", () => {
        assert.equal(GK.canWalk(cat[HERO]), true); assert.equal(GK.hasFlag(cat[HERO]), false);
        assert.equal(GK.canWalk(cat[HUT]), false); assert.equal(GK.hasFlag(cat[HUT]), true);
        assert.equal(GK.canWalk(cat[RANGED]), false); assert.equal(GK.hasFlag(cat[RANGED]), false);
        const st = lab([RANGED], [{ k: "goblin" }]);
        const t = GK.place(cat, st, 0, 0);
        assert.throws(() => GK.input(cat, st, [0, "go", t.id, GK.packSpot(3, 3)]), /Only heroes walk/);
    });
    test("a spot packs into one whole number and back (hundredths of a tile)", () => {
        [[0, 0], [12.34, 6.5], [0, 0.01], [6.99, 3.07], [-0.4, -0.4], [-0.5, 6.5]].forEach(([x, y]) => assert.deepEqual(GK.unpackSpot(GK.packSpot(x, y)), [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
        assert.deepEqual(GK.cleanLog([[5, "go", 1, GK.packSpot(4.5, 3.25)]]), [[5, "go", 1, 550425]], "the server keeps the move");
        assert.ok(GK.packSpot(-0.5, -0.5) > 0, "the edge of the map: still a spot");
    });
    test("🦸 a hero walks where it's sent (HERO_SPD a second), doesn't fight on the way, then fights from there", () => {
        const st = lab([HERO], [{ k: "goblin", at: 0 }], { gap: 0 });
        const t = GK.place(cat, st, 0, 0), pad = st.L.map.pads[0];
        GK.callWave(st);
        const to = roadSpot(st, 9), q = GK.unpackSpot(GK.packSpot(to[0], to[1])), ev = [];
        GK.input(cat, st, [st.tick, "go", t.id, GK.packSpot(to[0], to[1])], ev);
        assert.deepEqual(ev[0], ["walk", t.id, q[0], q[1]]);
        assert.deepEqual(t.at, [pad[0], pad[1]], "it starts from its pad");
        const far = Math.hypot(q[0] - pad[0], q[1] - pad[1]), ticks = Math.ceil(far / (GK.HERO_SPD / GK.TPS));
        const ev2 = []; GK.step(cat, st, ev2);
        assert.ok(Math.abs(Math.hypot(t.at[0] - pad[0], t.at[1] - pad[1]) - GK.HERO_SPD / GK.TPS) < 1e-9, "one tick: HERO_SPD / TPS tiles");
        assert.ok(!ev2.some(e => (e[0] === "hit" || e[0] === "hold") && e[1] === t.id), "no blows on the way");
        const ev3 = []; run(st, ticks + 2, ev3);
        assert.deepEqual(t.at, q, "it's there"); assert.equal(t.to, null);
        assert.equal(ev3.filter(e => e[0] === "there" && e[1] === t.id).length, 1);
        assert.equal(GK.spotOf(st, t), t.at, "its reach is round where it stands");
        // (before the first wave: no time passes — there at once)
        const st0 = lab([HERO], [{ k: "goblin" }]); const t0 = GK.place(cat, st0, 0, 0), ev0 = [];
        GK.walkTo(cat, st0, t0.id, GK.packSpot(to[0], to[1]), ev0);
        assert.deepEqual(t0.at, q); assert.equal(t0.to, null); assert.deepEqual(ev0.map(e => e[0]), ["walk", "there"]);
        // a goblin walking past: held and hit there
        const st2 = lab([HERO], [{ k: "goblin", at: 0 }]); const t2 = GK.place(cat, st2, 0, 0);
        const p2 = st2.L.map.pads[0], dFar = [6, 7, 8, 9, 10, 11, 12].find(d => { const q = roadSpot(st2, d); return Math.hypot(q[0] - p2[0], q[1] - p2[1]) > GK.RANGE.Melee + 1; });
        assert.ok(dFar, "a bit of road far from its pad"); const spot = roadSpot(st2, dFar); GK.walkTo(cat, st2, t2.id, GK.packSpot(spot[0], spot[1]));
        for (let i = 0; i < 80; i++) { if (!t2.to) break; t2.at = t2.to; t2.to = null; } // (there already)
        GK.callWave(st2); let held = null;
        for (let i = 0; i < 160 && !held; i++) { const ev4 = []; GK.step(cat, st2, ev4); held = ev4.find(e => e[0] === "hold" && e[1] === t2.id); }
        assert.ok(held, "it holds the goblin on the road where it stands");
        const g = st2.enemies.find(e => e.id === held[2]);
        assert.ok(g && Math.hypot(g.pos[0] - t2.at[0], g.pos[1] - t2.at[1]) <= GK.RANGE.Melee + 0.01, "there — not by its pad");
        // (left on its pad: it'd have held it somewhere else — further back up the road)
        const st3 = lab([HERO], [{ k: "goblin", at: 0 }]); const t3 = GK.place(cat, st3, 0, 0); GK.callWave(st3); let held3 = null;
        for (let i = 0; i < 160 && !held3; i++) { const ev5 = []; GK.step(cat, st3, ev5); held3 = ev5.find(e => e[0] === "hold" && e[1] === t3.id); }
        const g3 = held3 && st3.enemies.find(e => e.id === held3[2]);
        assert.ok(!g3 || g.d - g3.d > 0.5, "held further down the road than it would have been from its pad");
    });
    test("🦸 sent away in the middle of a fight: it lets go and walks — no blows, no hold, no ability till it's there", () => {
        const st = lab([HERO], [0, 1, 2, 3, 4].map(i => ({ k: "goblin", at: i * 3 })));
        const t = GK.place(cat, st, holdPad(st), 0); GK.callWave(st);
        let fought = false;
        for (let i = 0; i < 200 && !fought; i++) { const ev = []; GK.step(cat, st, ev); fought = ev.some(e => e[0] === "hit" && e[1] === t.id) && t.holding.length > 0; }
        assert.ok(fought, "it's holding and hitting a goblin");
        // (back up the road, right through the goblins still coming — in reach the whole way)
        const far = GK.nearRoad(st.L.map, GK.posAt(st.L.map, 0.2)), ev0 = [];
        GK.input(cat, st, [st.tick, "go", t.id, GK.packSpot(far[0], far[1])], ev0);
        assert.equal(t.holding.length, 0, "it lets go");
        assert.ok(!st.enemies.some(e => e.holdBy === t.id), "…and nobody's held by it");
        let n = 0; const evs = [];
        while (t.to && n++ < 300) GK.step(cat, st, evs);
        assert.ok(n > 5, "a long walk");
        assert.ok(evs.filter(e => e[0] === "spawn").length + st.enemies.length > 0, "(goblins on the way)");
        const there = evs.findIndex(e => e[0] === "there" && e[1] === t.id);
        assert.ok(there >= 0, "it got there");
        assert.ok(!evs.slice(0, there).some(e => (e[0] === "hit" || e[0] === "hold" || e[0] === "skill") && e[1] === t.id), "no blows, no hold, no ability on the way (once there, it may)");
        assert.throws(() => { t.ab = 0; t.to = [0, 0]; GK.cast(cat, st, t.id); }, /on its way|Start the first wave|over/);
    });
    test("🚩 a hut's flag: only on the map, only within FLAG_R of its hut; its soldiers walk there and hold the monsters there", () => {
        const st = lab([HUT], [{ k: "goblin", at: 0 }]);
        const pi = holdPad(st), t = GK.place(cat, st, pi, 0), pad = st.L.map.pads[pi];
        const near = GK.nearRoad(st.L.map, pad);
        assert.ok(near[2] <= 1.01, "a road beside every pad");
        assert.throws(() => GK.walkTo(cat, st, t.id, GK.packSpot(pad[0] + GK.FLAG_R + 0.3, pad[1])), /near its hut/);
        assert.throws(() => GK.walkTo(cat, st, t.id, GK.packSpot(GK.COLS + 2, 3)), /off the map|near its hut/);
        assert.throws(() => GK.walkTo(cat, st, t.id, 1.5), /No such spot/);
        assert.throws(() => GK.walkTo(cat, st, t.id, -5), /No such spot/);
        GK.walkTo(cat, st, t.id, GK.packSpot(near[0], near[1]));
        GK.callWave(st);
        const ev = []; run(st, 150, ev);
        assert.ok(!t.to, "there");
        const held = ev.find(e => e[0] === "hold" && e[1] === t.id);
        assert.ok(held, "its soldiers hold a goblin");
        const fp = GK.unpackSpot(GK.packSpot(near[0], near[1]));
        assert.deepEqual(t.at, fp);
    });
    test("never moved — or sent to its own pad: the match plays out exactly as it did (old matches replay the same)", () => {
        const sq = [HERO, HUT, RANGED, "undeadWarrior", "undeadJavelin", "Royal Guard"].map(k => ({ k: cat[k] ? k : byName(k), lv: 20, asc: 1 }));
        const st0 = GK.newGame(cat, 7, sq);
        const pads = st0.L.map.pads;
        const log = [[0, "place", 0, 0], [0, "place", 1, 1], [0, "place", 2, 3], [0, "place", 3, 4]];
        const a = GK.replay(cat, 7, sq, log);
        const heroSlot = sq.findIndex(s => GK.canWalk(cat[s.k])), hutSlot = sq.findIndex(s => GK.hasFlag(cat[s.k]));
        assert.ok(heroSlot >= 0 && hutSlot >= 0, "the squad has a hero and a hut");
        const withHome = log.concat([[0, "place", 4, heroSlot === 0 || heroSlot === 1 || heroSlot === 3 || heroSlot === 4 ? 5 : heroSlot]]);
        const b0 = GK.replay(cat, 7, sq, withHome);
        const placedHero = b0.towers.find(t => GK.canWalk(cat[t.k])), placedHut = b0.towers.find(t => GK.hasFlag(cat[t.k]));
        const home = withHome.concat([[1, "go", placedHero ? placedHero.id : 99, placedHero ? GK.packSpot(pads[placedHero.pad][0], pads[placedHero.pad][1]) : 0], [1, "go", placedHut ? placedHut.id : 99, placedHut ? GK.packSpot(pads[placedHut.pad][0], pads[placedHut.pad][1]) : 0]]);
        const b = GK.replay(cat, 7, sq, home);
        assert.ok(placedHero || placedHut);
        [["lives"], ["kills"], ["gold"], ["tick"], ["phase"], ["leaked"]].forEach(([k]) => assert.equal(b[k], b0[k], k));
        b.towers.forEach((t, i) => assert.equal(t.dmg, b0.towers[i].dmg, "every unit's damage the same"));
        assert.ok(a.tick > 0);
    });
    test("📼 a match with walks and flags: the page's play and the server's replay come out the same", () => {
        const sq = [HERO, HUT, RANGED, "undeadGunner", "undeadJavelin", "Royal Guard"].map(k => ({ k: cat[k] ? k : byName(k), lv: 25, asc: 1 })), id = 9;
        const st = GK.newGame(cat, id, sq), log = [];
        const mv = (m) => { try { GK.input(cat, st, [st.tick, ...m]); log.push([st.tick, ...m]); } catch (e) { /* (not allowed: not kept) */ } };
        const pads = st.L.map.pads;
        sq.forEach((s, i) => mv(["place", i, i]));
        mv(["call"]);
        let n = 0;
        while (!GK.over(st) && n++ < GK.MAX_TICKS) {
            if (st.phase === "build") { mv(["call"]); continue; }
            if (n % 70 === 0) st.towers.forEach(t => {
                const c = cat[t.k];
                if (GK.canWalk(c)) { const q = GK.posAt(st.L.map, (n / 7) % 12); mv(["go", t.id, GK.packSpot(q[0], q[1])]); }
                else if (GK.hasFlag(c)) { const q = GK.nearRoad(st.L.map, [pads[t.pad][0] + ((n / 70) % 2 ? 1 : -1), pads[t.pad][1]]); mv(["go", t.id, GK.packSpot(q[0], q[1])]); }
            });
            GK.step(cat, st);
        }
        assert.ok(log.some(m => m[1] === "go"), "it walked");
        assert.ok(st.towers.some(t => t.walks > 0));
        const r = GK.replay(cat, id, sq, log);
        ["phase", "lives", "kills", "gold", "tick", "leaked", "paid"].forEach(k => assert.equal(r[k], st[k], k));
        r.towers.forEach((t, i) => { assert.equal(t.dmg, st.towers[i].dmg); assert.deepEqual(t.at, st.towers[i].at); });
    });
    test("🚩 nearRoad: a road tile's own middle is on the road; a spot off it comes back to the nearest bit of road, on the map", () => {
        const m = GK.level(cat, 5).map;
        m.tiles.forEach(([c, r]) => { const q = GK.nearRoad(m, [c, r]); assert.ok(q[2] < 1e-9, `${c},${r}`); });
        const q = GK.nearRoad(m, [-3, m.path[0][1]]);
        assert.ok(q[0] >= -0.4 && q[0] <= GK.COLS - 0.6 && q[1] >= -0.4 && q[1] <= GK.ROWS - 0.6, "on the map");
    });
    test("👀 the next wave: who's in it in order, each run counted, the boss in the last; nothing while a wave's still coming", () => {
        const st = GK.newGame(cat, 10, squad("cheap"));
        const w1 = GK.nextWave(st);
        assert.equal(w1.reduce((a, x) => a + x.n, 0), st.L.waves[0].length);
        assert.ok(w1.every(x => GK.MONSTERS[x.k] && typeof x.fly === "boolean"));
        GK.callWave(st);
        assert.equal(GK.nextWave(st), null, "this wave's still coming");
        st.wave = st.L.waves.length - 1; st.queue = [];
        const last = GK.nextWave(st);
        assert.ok(last.some(x => x.boss), "the final wave's boss");
        assert.equal(last.reduce((a, x) => a + x.n, 0), st.L.waves[st.L.waves.length - 1].length);
        st.wave = st.L.waves.length; assert.equal(GK.nextWave(st), null, "no more waves");
    });
});
describe("🏯 Gatekeepers 2: huts on green tiles, units that walk, buildings with health", () => {
    const HERO = "swordmasterHero", HUT = "infantry", RANGED = "archer", MACH = "catapult";
    // a v3 level with its waves set by hand (as lab), no trees unless asked
    function lab3(units, foes, opts) {
        const o = opts || {};
        const sq = units.map(k => (typeof k === "string" ? { k, lv: o.lv || 1, asc: o.asc || 0 } : k));
        for (const c of Object.values(cat)) if (sq.length < GK.SQUAD && !sq.some(s => s.k === c.key)) sq.push({ k: c.key, lv: 1, asc: 0 });
        const st = GK.newGame3(cat, o.stage || 1, sq, o.b ? { b: o.b } : undefined);
        st.gold = 100000;
        if (!o.trees) st.L.map.blocks = [];
        st.L.waves = [foes.map((f, i) => ({ at: f.at != null ? f.at : i * (o.gap != null ? o.gap : 1), k: f.k || "goblin", hp: f.hp || 100000, boss: !!f.boss }))];
        return st;
    }
    const run3 = (st, n, ev) => { for (let i = 0; i < n && st.phase === "wave"; i++) GK.step3(cat, st, ev); return st; };
    const slot = (st, k) => st.squad.findIndex(s => s.k === k);
    const isRoad = (m, c, r) => m.tiles.some(q => q[0] === c && q[1] === r);
    // a green tile right beside the road (and its road tile), near the start
    const beside = (st, from) => { const m = st.L.map; for (const [c, r] of m.path.slice(from || 1)) for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const x = c + dc, y = r + dr; if (GK.canBuild(cat, st, x, y, HUT)) return { tile: [x, y], road: [c, r] }; } return null; };
    const put = (st, k, tile) => GK.input3(cat, st, [st.tick, "build", GK.packSpot(tile[0], tile[1]), slot(st, k)]);
    const mine = (st, b) => st.units.filter(u => u.from === b.id && !u.summoned);
    test("🟩 build on green: not on the road, a tree or rock, another building, or off the map; a war machine takes 2 tiles; a hero goes anywhere, once", () => {
        const st = lab3([HERO, HUT, RANGED, MACH], [{}], { trees: true }), m = st.L.map;
        assert.ok(m.blocks.length > 0, "the map has trees and rocks");
        m.blocks.forEach(([c, r]) => assert.ok(!isRoad(m, c, r), "never on the road"));
        const [rc, rr] = m.path[3];
        assert.throws(() => put(st, HUT, [rc, rr]), /Not on the road/);
        assert.throws(() => put(st, HUT, m.blocks[0]), /tree or a rock/);
        assert.throws(() => put(st, HUT, [-1, 0]), /off the map/);
        assert.throws(() => put(st, HUT, [m.cols, 0]), /off the map/);
        const spot = beside(st);
        const g0 = st.gold, b = put(st, HUT, spot.tile);
        assert.equal(st.gold, g0 - GK.placeCost(cat[HUT]), "it costs its price");
        assert.deepEqual(b.tiles, [spot.tile]); assert.equal(b.kind, "hut");
        assert.throws(() => put(st, RANGED, spot.tile), /building there already/);
        // (a second hut of the same troop: fine — as many as the gold allows)
        const two = []; for (let c = 0; c < m.cols && two.length < 1; c++) for (let r = 0; r < m.rows && two.length < 1; r++) if (GK.canBuild(cat, st, c, r, HUT)) two.push(put(st, HUT, [c, r]));
        assert.equal(st.buildings.filter(x => x.k === HUT).length, 2);
        // ⚙️ the machine: 2 tiles side by side, both green
        assert.deepEqual(GK.footOf(cat[MACH]), [[0, 0], [1, 0]]); assert.deepEqual(GK.footOf(cat[HUT]), [[0, 0]]);
        let edge = null; for (let r = 0; r < m.rows && !edge; r++) if (GK.canBuild(cat, st, m.cols - 1, r, HUT)) edge = [m.cols - 1, r];
        if (edge) assert.throws(() => put(st, MACH, edge), /off the map/, "its second tile's off the map");
        let roadNext = null; for (const [c, r] of m.path) if (c > 0 && GK.canBuild(cat, st, c - 1, r, HUT)) { roadNext = [c - 1, r]; break; }
        assert.throws(() => put(st, MACH, roadNext), /Not on the road/, "its second tile's on the road");
        let ok = null; for (let c = 0; c < m.cols - 1 && !ok; c++) for (let r = 0; r < m.rows && !ok; r++) if (GK.canBuild(cat, st, c, r, MACH)) ok = [c, r];
        const mc = put(st, MACH, ok);
        assert.equal(mc.kind, "machine"); assert.deepEqual(mc.tiles, [ok, [ok[0] + 1, ok[1]]]); assert.deepEqual(mc.pos, [ok[0] + 0.5, ok[1]]);
        assert.equal(mine(st, mc).length, 0, "no units");
        assert.throws(() => put(st, HUT, [ok[0] + 1, ok[1]]), /building there already/, "both its tiles are taken");
        // 🦸 a hero: on the road is fine, but once
        const h = put(st, HERO, [rc, rr]);
        assert.ok(h.hero); assert.deepEqual(h.pos, [rc, rr]);
        assert.throws(() => put(st, HERO, [rc + 1, rr]), /on the map already/);
        assert.throws(() => GK.input3(cat, st, [0, "build", GK.packSpot(spot.tile[0], spot.tile[1]), 99]), /isn't in your squad/);
        const poor = lab3([HUT], [{}]); poor.gold = 10;
        assert.throws(() => put(poor, HUT, beside(poor).tile), /Not enough gold/);
        assert.equal(poor.buildings.length, 0);
    });
    test("🛖 a hut sends its units: 3 at ▲1 (all at once before the first wave, one a tick after), then one every SPAWN_T when one's lost — never more; ▲2 4 and ▲3 5, quicker", () => {
        assert.deepEqual(GK.HUT_CAP, [0, 3, 4, 5]); assert.ok(GK.SPAWN_T[1] > GK.SPAWN_T[2] && GK.SPAWN_T[2] > GK.SPAWN_T[3]);
        const st = lab3([HUT, RANGED], [{ k: "goblin", hp: 9e9, at: 99999 }]), spot = beside(st);
        const b = put(st, HUT, spot.tile);
        assert.equal(mine(st, b).length, 3, "before the first wave: all 3 out at once");
        mine(st, b).forEach(u => assert.deepEqual(u.pos, u.post, "in their places"));
        GK.callWave(st);
        run3(st, 50); assert.equal(mine(st, b).length, 3, "never more than 3");
        // one lost: another after SPAWN_T
        const lost = mine(st, b)[0]; lost.hp = 0; run3(st, 1);
        assert.equal(mine(st, b).length, 2);
        const f = GK.hutFacts(cat, st, b);
        run3(st, f.spawn - 2); assert.equal(mine(st, b).length, 2, "not yet");
        run3(st, 2); assert.equal(mine(st, b).length, 3, `back to 3 after ${f.spawn} ticks`);
        // ▲2: 4, ▲3: 5 — the new ones one at a time
        GK.input3(cat, st, [st.tick, "up", b.id]);
        assert.equal(GK.hutFacts(cat, st, b).cap, 4);
        run3(st, GK.hutFacts(cat, st, b).spawn + 1); assert.equal(mine(st, b).length, 4);
        GK.input3(cat, st, [st.tick, "up", b.id]);
        run3(st, GK.hutFacts(cat, st, b).spawn + 1); assert.equal(mine(st, b).length, 5);
        run3(st, 200); assert.equal(mine(st, b).length, 5, "never more than 5");
        assert.throws(() => GK.input3(cat, st, [st.tick, "up", b.id]), /▲3 already/);
        // built in the middle of a wave: the first lot one a tick
        const r = put(st, RANGED, beside(st, 6).tile);
        assert.equal(mine(st, r).length, 0);
        run3(st, 1); assert.equal(mine(st, r).length, 1); run3(st, 2); assert.equal(mine(st, r).length, 3);
    });
    test("🔧 repair: instant, to full, for gold (more the more it's hurt); 🏚️ a ruin: rebuilt for half of what went in; 💰 dismantle (any health) gives half back — a ruin can't be; heroes stay", () => {
        const st = lab3([HERO, HUT], [{ hp: 9e9, at: 99999 }]), b = put(st, HUT, beside(st).tile), h = put(st, HERO, [0, 0]);
        assert.equal(GK.repairCost(b), 0); assert.throws(() => GK.input3(cat, st, [0, "fix", b.id]), /full health/);
        b.hp = Math.round(b.max / 2);
        const half = GK.repairCost(b); assert.equal(half, Math.ceil(b.spent * GK.REPAIR_K * (b.max - b.hp) / b.max));
        b.hp = Math.round(b.max * 0.9); const tenth = GK.repairCost(b); assert.ok(tenth < half, "less hurt, less gold");
        b.hp = Math.round(b.max / 2);
        let g = st.gold; GK.input3(cat, st, [0, "fix", b.id]);
        assert.equal(b.hp, b.max); assert.equal(st.gold, g - half);
        // upgraded: what went in counts
        GK.input3(cat, st, [0, "up", b.id]); assert.equal(b.spent, GK.placeCost(cat[HUT]) + GK.upgradeCost(cat[HUT], 1));
        // ruined: its units gone, nothing comes out, no dismantling; rebuilt for half
        GK.callWave(st); b.hp = 0; const ev = []; run3(st, 1, ev);
        assert.ok(b.dead); assert.ok(ev.some(e => e[0] === "ruin" && e[1] === b.id)); assert.equal(mine(st, b).length, 0, "its units went with it");
        run3(st, 300); assert.equal(mine(st, b).length, 0, "a ruin sends no one");
        assert.throws(() => GK.input3(cat, st, [st.tick, "sell", b.id]), /ruin can't be dismantled/);
        assert.throws(() => GK.input3(cat, st, [st.tick, "up", b.id]), /Rebuild it first/);
        assert.equal(GK.repairCost(b), Math.round(b.spent * GK.REBUILD_K));
        g = st.gold; GK.input3(cat, st, [st.tick, "fix", b.id]);
        assert.equal(st.gold, g - Math.round(b.spent * GK.REBUILD_K)); assert.ok(!b.dead); assert.equal(b.hp, b.max);
        run3(st, GK.hutFacts(cat, st, b).spawn); assert.equal(mine(st, b).length, 1, "rebuilt: its units come again, one at a time");
        // dismantled at 1 health: half of what went in, its units gone with it
        b.hp = 1; g = st.gold; const ids = mine(st, b).map(u => u.id);
        GK.input3(cat, st, [st.tick, "sell", b.id]);
        assert.equal(st.gold, g + Math.floor(b.spent * GK.DISMANTLE_K));
        assert.ok(!st.buildings.includes(b)); assert.ok(!st.units.some(u => ids.includes(u.id)));
        assert.throws(() => GK.input3(cat, st, [st.tick, "sell", h.id]), /Heroes stay/);
    });
    test("👹 monsters fight the units in their way first (and stop there); with none, they hit the buildings beside the road; 🪽 fliers do neither", () => {
        const st = lab3([HUT], [{ k: "goblin", hp: 9e9 }], { gap: 0 }), spot = beside(st, 2), b = put(st, HUT, spot.tile);
        const us = mine(st, b); us.forEach(u => { u.hp = u.max = 9e9; });
        GK.callWave(st); const ev = []; run3(st, 300, ev);
        const e = st.enemies[0];
        assert.ok(ev.some(x => x[0] === "hurt"), "it hit a unit"); assert.ok(!ev.some(x => x[0] === "bhurt"), "… and not the hut, while they're there");
        assert.ok(e.d < e.len, "held");
        // no units: it hits the hut beside the road
        const st2 = lab3([HUT], [{ k: "goblin", hp: 9e9 }], { gap: 0 }), b2 = put(st2, HUT, beside(st2, 2).tile);
        st2.units = []; b2.spawnT = 9e9; b2.hp = b2.max = 9e9;
        GK.callWave(st2); const ev2 = []; run3(st2, 400, ev2);
        const bh = ev2.filter(x => x[0] === "bhurt"); assert.ok(bh.length > 0 && bh.every(x => x[2] === b2.id), "it hit the hut");
        assert.ok(!ev2.some(x => x[0] === "leak"), "stopped there");
        // 🪽 a flier flies over both
        const fl = GK.MON_KEYS.find(k => GK.MONSTERS[k].traits.includes("flying") && !GK.MONSTERS[k].boss);
        const st3 = lab3([HUT], [{ k: fl, hp: 9e9 }], { gap: 0 }), b3 = put(st3, HUT, beside(st3, 2).tile);
        mine(st3, b3).forEach(u => { u.hp = u.max = 9e9; u.post = [u.pos[0], u.pos[1]]; });
        GK.callWave(st3); const ev3 = []; run3(st3, 2000, ev3);
        assert.ok(!ev3.some(x => x[0] === "hurt" || x[0] === "bhurt"), "a flier hits nothing"); assert.ok(ev3.some(x => x[0] === "leak"), "… and gets through");
    });
    /* 🔨🎯 Build 2's two kinds (the user, 2027-01-02: "some target huts, but they wont go out of the way, meaning taht if its along the
       path and within a certain radius, or if the troops agro it, then it will attack, else it will walk past if out of range,
       alternatively some troops solely target huts/ tower straight") */
    const roadGap = (st, t) => Math.min(...st.L.map.tiles.map(q => Math.hypot(q[0] - t[0], q[1] - t[1])));
    const greenAt = (st, lo, hi) => { for (let c = 0; c < (st.L.map.cols || GK.COLS); c++) for (let r = 0; r < (st.L.map.rows || GK.ROWS); r++) { const g = roadGap(st, [c, r]); if (g >= lo && g <= hi && GK.canBuild(cat, st, c, r, HUT)) return [c, r]; } return null; };
    const still = (st, h) => { h.hp = h.max = 9e9; mine(st, h).forEach(u => { u.hp = u.max = 9e9; }); };
    test("🔨🎯 the two kinds: wreckers (Tusk Boar, Orc Brute, Yeti, Swamp Troll) stay on the road; raiders (Sand Worm, Shadow Knight) go straight for buildings", () => {
        const kind = (t) => GK.MON_KEYS.filter(k => GK.MONSTERS[k].traits.includes(t));
        assert.deepEqual(kind("wrecker"), ["boar", "orc", "yeti", "swampTroll"]); assert.deepEqual(kind("wrecker").map(k => GK.MONSTERS[k].land), [1, 2, 3, 5]);
        assert.deepEqual(kind("raider"), ["sandWorm", "shadowKnight"]); assert.deepEqual(kind("raider").map(k => GK.MONSTERS[k].land), [4, 6]);
        assert.ok(kind("wrecker").concat(kind("raider")).every(k => !GK.MONSTERS[k].boss && !GK.MONSTERS[k].traits.includes("flying")));
        assert.deepEqual(GK.TRAITS.wrecker, { icon: "🔨", name: "Wrecker", desc: "Stays on the road, but smashes any hut or machine near it — twice as hard. It walks past your soldiers unless one hits it first." });
        assert.deepEqual(GK.TRAITS.raider, { icon: "🎯", name: "Raider", desc: "Leaves the road and walks straight to your nearest hut or machine — your soldiers don't hold it up. With none left, it heads for the gate." });
        assert.deepEqual([GK.WRECK_R, GK.AGGRO_FOR, GK.RAID_R, GK.WRECK_K], [1.6, 20, 0.75, 2]);
    });
    test("🔨 a wrecker reaches further for a building than other monsters (no soldiers about): it smashes a hut a step off the road — twice as hard — and stays on the road", () => {
        const run = (wreck, b) => {
            const st = lab3([HUT], [{ k: "boar", hp: 9e9 }], { gap: 0, b }), t = greenAt(st, GK.MON_BUILD_R + 0.1, GK.WRECK_R - 0.1), h = put(st, HUT, t);
            st.units = []; h.spawnT = 9e9; h.hp = h.max = 9e9;
            GK.callWave(st); GK.step3(cat, st); if (!wreck) st.enemies[0].wreck = false;
            const ev = []; run3(st, 3000, ev);
            return { t, st, bhurt: ev.filter(x => x[0] === "bhurt").map(x => x[3]), leak: ev.some(x => x[0] === "leak") };
        };
        const w = run(true, 2), plain = run(false, 2), old = run(true, undefined);
        assert.ok(w.t, "a green tile a step off the road (between the two reaches)");
        assert.ok(w.bhurt.length > 0 && !w.leak, "🔨 it stops and smashes the hut"); assert.ok(!w.st.enemies[0].off, "… from the road");
        assert.ok(!plain.bhurt.length && plain.leak, "a monster that isn't a wrecker: out of its reach — past it to the gate");
        assert.ok(!old.bhurt.length && old.leak, "Build 1 (a match from before): the same as any monster");
        // twice as hard: the same boar, a hut right beside the road, as a wrecker and not
        const hit = (wreck) => { const st = lab3([HUT], [{ k: "boar", hp: 9e9 }], { gap: 0, b: 2 }), h = put(st, HUT, beside(st, 2).tile); st.units = []; h.spawnT = 9e9; h.hp = h.max = 9e9; GK.callWave(st); GK.step3(cat, st); if (!wreck) st.enemies[0].wreck = false; const ev = []; run3(st, 900, ev); return ev.find(x => x[0] === "bhurt")[3]; };
        const two = hit(true), one = hit(false);
        assert.ok(Math.abs(two - 2 * one) <= 1, `${two} = 2 × ${one}`);
    });
    test("🔨 a wrecker: a hut out of its reach and no soldiers — it walks past to the gate; soldiers that hit it — it fights back (only after it's hit)", () => {
        const st = lab3([HUT], [{ k: "boar", hp: 9e9 }], { gap: 0, b: 2 }), far = greenAt(st, GK.WRECK_R + 1.2, 9);
        assert.ok(far, "a green tile away from the road");
        const h = put(st, HUT, far); st.units = []; h.spawnT = 9e9; h.hp = h.max = 9e9;
        GK.callWave(st); const ev = []; run3(st, 3000, ev);
        assert.equal(ev.filter(x => x[0] === "bhurt").length, 0, "the hut out of reach: untouched");
        assert.ok(ev.some(x => x[0] === "leak"), "it walked on to the gate");
        // a hut just beside the road with its soldiers: they run out and hit it first — then it fights them
        const s2 = lab3([HUT], [{ k: "boar", hp: 9e9 }], { gap: 0, b: 2 }), h2 = put(s2, HUT, beside(s2, 2).tile); still(s2, h2);
        GK.callWave(s2); const e2 = []; run3(s2, 900, e2);
        const id = e2.find(x => x[0] === "spawn")[1], firstHit = e2.findIndex(x => x[0] === "hit" && x[2] === id), firstBack = e2.findIndex(x => x[0] === "hurt" && x[1] === id);
        assert.ok(firstHit >= 0, "a soldier hit it"); assert.ok(firstBack > firstHit, "it fought back — after it was hit");
        assert.ok(e2.filter(x => x[0] === "hurt" && x[1] === id).every(x => s2.units.some(u => u.id === x[2] && u.from === h2.id)), "… the soldiers that fight it");
    });
    test("🎯 a raider: off the road, straight to the nearest building, soldiers don't stop it; twice as hard; then back to the road and on to the gate", () => {
        const st = lab3([HUT], [{ k: "shadowKnight", hp: 9e9 }], { gap: 0, b: 2 }), far = greenAt(st, 2.2, 9);
        assert.ok(far, "a green tile away from the road");
        const h = put(st, HUT, far); still(st, h);
        GK.callWave(st); const ev = []; let off = null;
        for (let i = 0; i < 1500 && st.phase === "wave"; i++) { GK.step3(cat, st, ev); const x = st.enemies[0]; if (x && x.off && !off) off = { d: x.d, pos: x.pos.slice() }; if (ev.some(y => y[0] === "bhurt")) break; }
        const e = st.enemies[0];
        assert.ok(off, "it left the road");
        assert.ok(off.d >= GK.onMapAt(st.L.map, e.r) && off.pos[0] >= 0, "…only once it's out of its portal, on the map " + JSON.stringify(off)); assert.ok(ev.some(x => x[0] === "bhurt" && x[1] === e.id), "it reached the hut and hits it");
        assert.ok(Math.min(...h.tiles.map(t => Math.hypot(t[0] - e.pos[0], t[1] - e.pos[1]))) <= GK.RAID_R + 0.05, "right beside it");
        assert.equal(ev.filter(x => x[0] === "hurt" && x[1] === e.id).length, 0, "it never stopped for a soldier");
        assert.ok(ev.some(x => x[0] === "hit" && x[2] === e.id), "(your soldiers did hit it)"); assert.equal(e.blk, null, "… and none holds it (it faces the hut it's smashing)");
        // twice as hard on a building: the same knight, a hut right beside the road, as a raider and not
        const hit = (raid) => { const s2 = lab3([HUT], [{ k: "shadowKnight", hp: 9e9 }], { gap: 0, b: 2 }), h2 = put(s2, HUT, beside(s2, 3).tile); s2.units = []; h2.spawnT = 9e9; h2.hp = h2.max = 9e9; GK.callWave(s2); GK.step3(cat, s2); if (!raid) s2.enemies[0].raid = false; const e2 = []; run3(s2, 1500, e2); return e2.find(x => x[0] === "bhurt")[3]; };
        const two = hit(true), one = hit(false);
        assert.ok(Math.abs(two - 2 * one) <= 1, `🎯 ${two} = 2 × ${one}`);
        // the hut falls: it goes back to the road and out at the gate
        h.hp = 0; const ev2 = []; let back = false;
        for (let i = 0; i < 4000 && st.phase === "wave"; i++) { GK.step3(cat, st, ev2); const x = st.enemies.find(q => q.id === e.id); if (x && !x.off) back = true; if (ev2.some(y => y[0] === "leak")) break; }
        assert.ok(back, "back on the road"); assert.ok(ev2.some(x => x[0] === "leak" && x[1] === e.id), "and out at the gate");
        // Build 1: the same monster just walks the road
        const s1 = lab3([HUT], [{ k: "shadowKnight", hp: 9e9 }], { gap: 0 }), h1 = put(s1, HUT, greenAt(s1, 2.2, 9)); still(s1, h1);
        GK.callWave(s1); let off1 = false; for (let i = 0; i < 400; i++) { GK.step3(cat, s1); if (s1.enemies[0] && s1.enemies[0].off) off1 = true; }
        assert.equal(off1, false, "Build 1: on the road");
    });
    test("🎯 a raider's pick: the nearest building (of several); with none on the map it walks the road like the rest", () => {
        const st = lab3([HUT, RANGED], [{ k: "sandWorm", hp: 9e9 }], { gap: 0, b: 2 });
        const a = put(st, HUT, beside(st, 2).tile), b = put(st, RANGED, greenAt(st, 2.2, 9)); st.units = []; [a, b].forEach(x => { x.spawnT = 9e9; x.hp = x.max = 9e9; });
        GK.callWave(st); GK.step3(cat, st);
        assert.ok(st.enemies[0].siege == null && !st.enemies[0].off, "(still in its portal: not yet)");
        for (let i = 0; i < 200 && st.enemies[0].siege == null; i++) GK.step3(cat, st);
        const e = st.enemies[0], near = [a, b].sort((x, y) => Math.min(...x.tiles.map(t => Math.hypot(t[0] - e.pos[0], t[1] - e.pos[1]))) - Math.min(...y.tiles.map(t => Math.hypot(t[0] - e.pos[0], t[1] - e.pos[1]))))[0];
        assert.equal(e.siege, near.id, "the nearest one");
        const s0 = lab3([HUT], [{ k: "sandWorm", hp: 9e9 }], { gap: 0, b: 2 }); GK.callWave(s0); const ev = []; run3(s0, 3000, ev);
        assert.ok(ev.some(x => x[0] === "leak"), "no buildings: down the road to the gate");
    });
    test("🔨 a match started now plays by the newest rules (match.b), one from before by its own; Build 2's numbers (TUNE2) and each stage's monster HP (STAGE_K2)", () => {
        assert.equal(GK.RULES, 3);
        const sq = squad("mid", 20);
        assert.equal(GK.newGame3(cat, 5, sq).b, 1, "no mark: Build 1"); assert.equal(GK.newGame3(cat, 5, sq, { b: 2 }).b, 2);
        assert.equal(GK.newGame3(cat, 5, sq, { b: 7 }).b, GK.RULES, "(any later mark: the newest rules here)");
        assert.equal(GK.tuneOf({ b: 2 }), GK.TUNE2); assert.equal(GK.tuneOf({ b: 1 }), GK.TUNE); assert.equal(GK.tuneOf(null), GK.TUNE);
        // a stage's factor: on its monsters' HP in Build 2 only; not on 📅 daily maps
        const was = GK.STAGE_K2[5]; GK.STAGE_K2[5] = 1.5;
        try {
            const a = GK.newGame3(cat, 5, sq), b = GK.newGame3(cat, 5, sq, { b: 2 });
            a.L.waves.forEach((w, i) => w.forEach((x, j) => assert.equal(b.L.waves[i][j].hp, Math.max(20, Math.round(x.hp * 1.5)))));
            assert.notEqual(a.L.waves, b.L.waves); assert.equal(GK.newGame3(cat, 5, sq).L.waves[0][0].hp, a.L.waves[0][0].hp, "the level itself untouched");
        } finally { if (was == null) delete GK.STAGE_K2[5]; else GK.STAGE_K2[5] = was; }
        const d = "d:2027-01-02"; assert.deepEqual(GK.newGame3(cat, d, sq, { b: 2 }).L.waves, GK.newGame3(cat, d, sq).L.waves, "📅 daily maps: no stage factor");
        // the server plays a match again by its own mark
        const p = GK.newAccount(); GK.pickStarter(cat, p, GK.STARTERS[0]);
        const m = GK.startMatch(cat, p, 1, p.units.slice(0, 2).map(u => u.id), Date.parse("2027-01-02T00:00:00Z"), "m9");
        assert.equal(m.b, GK.RULES);
        const sim = simFor(m); assert.equal(sim.st.b, 3);
        assert.equal(GK.replay(cat, m.level, m.squad, sim.log, { v: m.v, b: m.b }).b, 3); assert.equal(GK.replay(cat, m.level, m.squad, sim.log, { v: m.v }).b, 1);
        // (a match from before Build 3 — b 2 — still replays by Build 2: its map, its monsters)
        const s2 = GK.simulate3(cat, 1, m.squad.map(u => ({ k: u.k, lv: u.lv, asc: u.asc })), { b: 2 }), r2 = GK.replay(cat, 1, s2.st.squad, s2.log, { v: GK.V3, b: 2 });
        assert.equal(r2.b, 2); assert.equal(r2.L.map.cols, GK.COLS); assert.equal(r2.phase, s2.st.phase); assert.equal(r2.lives, s2.st.lives); assert.equal(r2.kills, s2.st.kills);
    });
    test("🗺️ Build 3: a big map (24 × 13, the road turning twice as often), 🔰 Iron Wardens and 🪓 Bone Reavers from the 3rd wave; Build 2 keeps its own map and monsters", () => {
        assert.deepEqual(GK.BIG, { cols: 24, rows: 13 });
        const sq = squad("mid", 20);
        for (const id of [5, 13, 44, "d:2027-01-02"]) {
            const a = GK.newGame3(cat, id, sq, { b: 2 }), c = GK.newGame3(cat, id, sq, { b: 3 });
            assert.equal(a.b, 2); assert.equal(c.b, 3);
            assert.deepEqual([a.L.map.cols, a.L.map.rows], [GK.COLS, GK.ROWS], `${id}: Build 2's map`); assert.deepEqual([c.L.map.cols, c.L.map.rows], [24, 13], `${id}: the big map`);
            assert.equal(c.L.turns, a.L.turns * 2); assert.ok(c.L.map.length > a.L.map.length * 1.5, `${id}: a longer road (${a.L.map.length.toFixed(1)} → ${c.L.map.length.toFixed(1)})`);
            c.L.map.tiles.forEach(([x, y]) => assert.ok(x >= 0 && x < 24 && y >= 0 && y < 13, "the road on the map"));
            assert.equal(c.L.roads, a.L.roads, `${id}: as many roads`);
            const roam = (st) => st.L.waves.map(w => w.filter(q => GK.MONSTERS[q.k].roams).map(q => q.k));
            assert.ok(roam(a).every(w => !w.length), "Build 2: none of them");
            roam(c).forEach((w, i) => { const n = i + 1; assert.deepEqual(w, n < 3 ? [] : Array(n >= 7 ? 2 : 1).fill(n % 2 ? "ironWarden" : "boneReaver"), `${id}: wave ${n}`); });
            // (in place of others: as many monsters, at the same times)
            c.L.waves.forEach((w, i) => { assert.equal(w.length, a.L.waves[i].length); w.forEach((q, j) => assert.equal(q.at, a.L.waves[i][j].at)); });
        }
        assert.ok(GK.enemyStats(cat, 13, { b: 3 }).some(f => f.k === "ironWarden"), "the stage sheet: by the newest rules"); assert.ok(!GK.enemyStats(cat, 13).some(f => f.k === "ironWarden"));
        // each stage's factor: STAGE_K3 on Build 3 only (not Build 2, not 📅 daily maps)
        const was = GK.STAGE_K3[5], was2 = GK.STAGE_K2[5];
        try {
            delete GK.STAGE_K3[5]; const base = GK.newGame3(cat, 5, sq, { b: 3 }), b2 = GK.newGame3(cat, 5, sq, { b: 2 });
            GK.STAGE_K3[5] = 1.5; const k = GK.newGame3(cat, 5, sq, { b: 3 });
            base.L.waves.forEach((w, i) => w.forEach((x, j) => assert.equal(k.L.waves[i][j].hp, Math.max(20, Math.round(x.hp * 1.5)))));
            assert.deepEqual(GK.newGame3(cat, 5, sq, { b: 2 }).L.waves, b2.L.waves, "Build 2: its own factor");
        } finally { if (was == null) delete GK.STAGE_K3[5]; else GK.STAGE_K3[5] = was; GK.STAGE_K2[5] = was2; }
        Object.keys(GK.STAGE_K3).forEach(n => { assert.ok(Number(n) >= 1 && Number(n) <= 60); assert.ok(GK.STAGE_K3[n] > 0.2 && GK.STAGE_K3[n] < 2); });
        // 📅 the day's map: DAILY_K3 on Build 3 (its own fit), none on Build 2
        assert.equal(GK.DAILY_K3, 0.45);
        const d = "d:2027-01-05", d2 = GK.newGame3(cat, d, sq, { b: 2 }), d3 = GK.newGame3(cat, d, sq, { b: 3 });
        const L3 = GK.level(cat, d, true); L3.waves.forEach((w, i) => w.forEach((x, j) => assert.equal(d3.L.waves[i][j].hp, Math.max(20, Math.round(x.hp * GK.DAILY_K3)))));
        assert.deepEqual(d2.L.waves, GK.level(cat, d).waves, "Build 2: as it was");
    });
    test("🗺️ a spot on a big map's lower rows is packed below 0 (the rest exactly as before); Build 3 takes it, Build 2 doesn't", () => {
        [[0, 0], [23.5, 12.5], [-0.5, 12.49], [5, 9], [12.34, 6.5], [-0.5, -0.5], [7.25, 8.99]].forEach(([x, y]) => assert.deepEqual(GK.unpackSpot(GK.packSpot(x, y)), [x, y]));
        assert.equal(GK.packSpot(4.5, 3.25), 550425, "as before"); assert.ok(GK.packSpot(5, 8.99) > 0); assert.ok(GK.packSpot(5, 9) < 0);
        const s3 = lab3([HERO, HUT], [{}], { b: 3 }), s2 = lab3([HERO, HUT], [{}], { b: 2 });
        let low = null; for (let r = 12; r >= 9 && !low; r--) for (let c = 0; c < 24 && !low; c++) if (GK.canBuild(cat, s3, c, r, HUT)) low = [c, r];
        assert.ok(low, "a green tile on a lower row"); const b = put(s3, HUT, low); assert.deepEqual(b.tiles, [low]);
        const h = GK.input3(cat, s3, [0, "build", GK.packSpot(low[0] + 0.5, 11.75), slot(s3, HERO)]); assert.ok(h, "a hero there too");
        assert.throws(() => GK.input3(cat, s2, [0, "build", -GK.packSpot(3, 3), slot(s2, HUT)]), /No such spot/);
    });
    test("🔰 an Iron Warden: the monsters within SHIELD_R of it take SHIELD_PART less (not itself, not once it's down, Build 3 only) · 🪓 a Bone Reaver's swing hits your soldiers within CLEAVE_R of the one it fights", () => {
        const hit = (b, far, down, self) => {
            const st = lab3([RANGED], [{ k: "goblin", hp: 50000 }, { k: "ironWarden", hp: 50000 }, { k: "ironWarden", hp: 50000 }], { gap: 0, b });
            GK.callWave(st); for (let i = 0; i < 5 && st.enemies.length < 3; i++) GK.step3(cat, st);
            const g = st.enemies.find(e => e.k === "goblin"), [w, w2] = st.enemies.filter(e => e.k === "ironWarden");
            g.pos = [5, 3]; w.pos = far ? [5 + GK.SHIELD_R + 0.2, 3] : [5 + GK.SHIELD_R - 0.1, 3]; if (down) w.hp = 0;
            w2.pos = self ? [w.pos[0] + 0.5, 3] : [20, 3]; // (the other Warden: right beside the first when it's the one hit — a Warden never shields a Warden)
            const x = self ? w : g, hp0 = x.hp; GK.hurt(st, null, { id: 0, dmg: 0 }, x, 1000, "a"); return hp0 - x.hp;
        };
        const full = (def) => Math.round(1000 * 100 / (100 + def)), G = GK.MONSTERS.goblin.def;
        assert.equal(hit(3), Math.round(1000 * (1 - GK.SHIELD_PART) * 100 / (100 + G)), "next to it: less");
        assert.equal(hit(3, true), full(G), "further than SHIELD_R: all of it");
        assert.equal(hit(3, false, true), full(G), "the Warden down: all of it");
        assert.equal(hit(3, false, false, true), full(GK.MONSTERS.ironWarden.def), "a Warden — even beside another: all of it");
        assert.equal(hit(2), full(G), "Build 2: no shield");
        // 🪓 cleave: hurt events from the same swing (same tick) on more than one soldier — each within CLEAVE_R of the first
        const swing = (k) => {
            const st = lab3([HUT], [{ k, hp: 9e9 }], { gap: 0, b: 3, lv: 60 }), spot = beside(st, 3), b = put(st, HUT, spot.tile);
            b.hp = b.max = 9e9; const ev = []; GK.callWave(st); for (let i = 0; i < 1500 && st.phase === "wave"; i++) { ev.push(["tick"]); GK.step3(cat, st, ev); }
            // (one swing: "hurt" events from the monster one right after the other)
            const swings = []; ev.forEach((x, i) => { if (x[0] !== "hurt") return; const p = ev[i - 1]; if (p && p[0] === "hurt" && p[1] === x[1]) swings[swings.length - 1].push(x[2]); else swings.push([x[2]]); });
            return { st, multi: swings.filter(t => t.length > 1), all: swings.length };
        };
        const r = swing("boneReaver"); assert.ok(r.multi.length > 0, "a swing hit more than one");
        r.multi.forEach(t => assert.equal(new Set(t).size, t.length, "each soldier once a swing"));
        const gob = swing("goblin"); assert.ok(gob.all > 3, "the goblin fought them"); assert.equal(gob.multi.length, 0, "a goblin: one at a time");
    });
    test("⚔️ unmoved units go after a monster that comes near, then walk back; never further than LEASH from their spot", () => {
        const st = lab3([HUT], [{ k: "goblin", hp: 300 }, { k: "goblin", at: 99999 }], { gap: 0, lv: 30 }), spot = beside(st, 3), b = put(st, HUT, spot.tile);
        const u = mine(st, b)[0], home = [u.post[0], u.post[1]];
        GK.callWave(st);
        let far = 0, left = false;
        for (let i = 0; i < 800 && st.phase === "wave" && (st.enemies.length || st.kills === 0); i++) { GK.step3(cat, st); const d = Math.hypot(u.pos[0] - home[0], u.pos[1] - home[1]); far = Math.max(far, d); if (d > 0.1) left = true; }
        assert.ok(left, "it left its spot to fight"); assert.ok(far <= GK.LEASH + 0.6, `not further than LEASH (${far.toFixed(2)})`);
        assert.equal(st.enemies.length, 0, "the monster fell");
        run3(st, 60); for (let i = 0; i < 60 && Math.hypot(u.pos[0] - home[0], u.pos[1] - home[1]) > 0.05; i++) GK.step3(cat, st);
        assert.ok(Math.hypot(u.pos[0] - home[0], u.pos[1] - home[1]) <= 0.05, "back at its spot");
    });
    test("👆 an area: your units in it go together to the spot tapped (a formation); units outside stay; 📯 gather: they follow the hero — and go back when it's off", () => {
        const st = lab3([HERO, HUT, RANGED], [{ k: "goblin", hp: 9e9, at: 99999 }]), m = st.L.map;
        const a = put(st, HUT, beside(st, 1).tile);
        // (the archers' hut well away from it: their units outside the area tapped)
        let rt = null; for (const [c, rr] of m.path) for (const [dc, dr] of [[0, -1], [0, 1], [0, -2], [0, 2]]) { const x = c + dc, y = rr + dr; if (!rt && GK.canBuild(cat, st, x, y, RANGED) && Math.hypot(x - a.pos[0], y - a.pos[1]) > GK.SEL_R + 3) rt = [x, y]; }
        const r = put(st, RANGED, rt);
        const at = mine(st, a)[0].pos, rPos = mine(st, r).map(u => u.pos.slice());
        assert.throws(() => GK.input3(cat, st, [0, "mv", GK.packSpot(1, 1)]), /Tap your units first/);
        assert.throws(() => GK.input3(cat, st, [0, "grp", GK.packSpot(m.cols - 0.5, -0.5)]), /None of your units there/);
        const dest = [Math.round(m.cols / 2), m.rows - 1];
        const ev = []; GK.input3(cat, st, [0, "grp", GK.packSpot(at[0], at[1])], ev);
        assert.deepEqual(ev[0], ["grp", st.grp]);
        GK.input3(cat, st, [0, "mv", GK.packSpot(dest[0], dest[1])], ev);
        const moved = ev.find(e => e[0] === "move")[1];
        assert.deepEqual(moved, st.grp, "the very ones picked");
        assert.ok(mine(st, a).every(u => moved.includes(u.id)), "the hut's units");
        assert.ok(rPos.every(p => Math.hypot(p[0] - at[0], p[1] - at[1]) > GK.SEL_R) && !mine(st, r).some(u => moved.includes(u.id)), "only those in the area (the archers, away from it, stay)");
        mine(st, a).forEach((u, i) => assert.deepEqual(u.post, GK.formAt(dest, i)));
        assert.deepEqual(mine(st, a)[0].pos, mine(st, a)[0].post, "before the first wave: there at once");
        assert.throws(() => GK.input3(cat, st, [0, "mv", GK.packSpot(m.cols + 3, 1)]), /off the map/);
        // (picked, then they walked off: still the same ones go — the server's replay picks them the same way)
        const keep = st.grp.slice(); mine(st, a)[0].pos = [0, 0];
        const ev2 = []; GK.input3(cat, st, [0, "mv", GK.packSpot(dest[0], dest[1] - 1)], ev2); assert.deepEqual(ev2[0][1], keep);
        // 📯 gather
        const h = put(st, HERO, [0, 0]);
        GK.callWave(st);
        GK.input3(cat, st, [st.tick, "gather", h.id, true]); assert.equal(st.gather, h.id);
        GK.input3(cat, st, [st.tick, "go", h.id, GK.packSpot(m.cols - 2, 0)]);
        run3(st, 200);
        const near = st.units.filter(u => !u.hero).every(u => Math.hypot(u.pos[0] - h.pos[0], u.pos[1] - h.pos[1]) < 1.6);
        assert.ok(near, "every unit is with the hero");
        GK.input3(cat, st, [st.tick, "gather", h.id, false]); assert.equal(st.gather, null);
        run3(st, 200);
        mine(st, a).forEach(u => assert.ok(Math.hypot(u.pos[0] - u.post[0], u.pos[1] - u.post[1]) < 0.05, "back at their own spots"));
        assert.throws(() => GK.input3(cat, st, [st.tick, "gather", mine(st, a)[0].id, true]), /Only a hero/);
    });
    test("🦸 a hero: fights, falls, gets up again at its spot after HERO_BACK; 🏹 a war machine shoots from where it stands — a ruined one doesn't", () => {
        const st = lab3([HERO, MACH], [{ k: "goblin", hp: 9e9 }], { gap: 0 }), m = st.L.map;
        const p = GK.posAt(m, 3), h = put(st, HERO, p);
        GK.callWave(st); const ev = []; run3(st, 200, ev);
        assert.ok(ev.some(e => e[0] === "hit" && e[1] === h.id), "it fought");
        h.hp = 0; const ev2 = []; run3(st, 1, ev2);
        assert.ok(h.dead && ev2.some(e => e[0] === "fall" && e[1] === h.id && e[2] === true));
        run3(st, GK.HERO_BACK - 2); assert.ok(h.dead, "not yet");
        const ev3 = []; run3(st, 2, ev3);
        assert.ok(!h.dead && ev3.some(e => e[0] === "up-again" && e[1] === h.id)); assert.equal(h.hp, h.max); assert.deepEqual(h.pos, h.post);
        // the machine
        const s2 = lab3([MACH], [{ k: "goblin", hp: 9e9 }], { gap: 0 });
        let ok = null; for (const [c, r] of m.path.slice(2)) { for (const [dc, dr] of [[0, -1], [0, 1], [-1, -1], [0, -2], [0, 2]]) if (!ok && GK.canBuild(cat, s2, c + dc, r + dr, MACH)) ok = [c + dc, r + dr]; if (ok) break; }
        const mc = put(s2, MACH, ok); GK.setMode3(s2, mc.id, false);
        GK.callWave(s2); const e4 = []; run3(s2, 300, e4);
        assert.ok(e4.some(e => e[0] === "hit" && e[1] === "b" + mc.id), "it shot");
        mc.hp = 0; run3(s2, 1); const e5 = []; run3(s2, 300, e5);
        assert.ok(mc.dead && !e5.some(e => e[0] === "hit" && e[1] === "b" + mc.id), "a ruined machine doesn't shoot");
    });
    test("💚 healers mend the huts and units near them (and a lost ❤️)", () => {
        const hk = Object.values(cat).filter(c => c.ability.kind === "heal" && c.type !== "hero" && !GK.isMachine(c)).map(c => c.key).sort()[0];
        assert.ok(hk, "a troop that heals");
        const st = lab3([hk, HUT], [{ k: "goblin", hp: 9e9, at: 99999 }]);
        const hb = put(st, hk, beside(st, 2).tile), ib = put(st, HUT, beside(st, 3).tile);
        GK.callWave(st);
        hb.hp = Math.round(hb.max / 2); const u = mine(st, hb)[0]; u.hp = 1; st.lives = 15;
        const near = Math.hypot(ib.pos[0] - u.pos[0], ib.pos[1] - u.pos[1]) <= GK.NEAR; if (near) ib.hp = Math.round(ib.max / 2);
        const before = hb.hp, ev = [];
        hb.ab = 0; GK.useAbility3(cat, st, hb, ev);
        const s = ev.find(e => e[0] === "skill"); assert.equal(s[2], "heal");
        assert.ok(u.hp > 1, "the unit"); assert.equal(st.lives, 16, "a ❤️ back");
        if (Math.hypot(hb.pos[0] - u.pos[0], hb.pos[1] - u.pos[1]) <= GK.NEAR) assert.ok(hb.hp > before, "its hut");
        if (near) assert.ok(ib.hp > Math.round(ib.max / 2), "the hut beside it");
    });
    test("📼 a match by the new rules: the page's play and the server's replay come out the same; a match from before (no v) plays by the old rules", () => {
        const sq = [HERO, HUT, RANGED, MACH, "undeadJavelin", "clericHero"].map(k => ({ k, lv: 25, asc: 1 })), id = 7;
        const st = GK.newGame3(cat, id, sq), log = [], m = st.L.map;
        const mv = (x) => { try { GK.input3(cat, st, [st.tick, ...x]); log.push([st.tick, ...x]); } catch (e) { /* (not allowed: not kept) */ } };
        GK.autoPlay3(cat, st, {}, log);
        mv(["call"]);
        let n = 0;
        while (!GK.over(st) && n++ < GK.MAX_TICKS) {
            if (st.phase === "build") { mv(["call"]); continue; }
            if (n % 10 === 0) GK.autoPlay3(cat, st, {}, log);
            const h = st.units.find(u => u.hero && !u.dead);
            if (n % 90 === 0 && h) { const q = GK.posAt(m, 2 + (n / 9) % 12); mv(["go", h.id, GK.packSpot(q[0], q[1])]); }
            if (n % 250 === 0 && h) mv(["gather", h.id, (n / 250) % 2 === 1]);
            if (n % 130 === 0) { const u = st.units.find(x => !x.hero); if (u) mv(["grp", GK.packSpot(u.pos[0], u.pos[1])]); }
            if (n % 130 === 40) { const q = GK.posAt(m, 2 + (n / 13) % 10); mv(["mv", GK.packSpot(q[0], q[1])]); }
            if (n % 170 === 0 && st.buildings[0]) { mv(["fix", st.buildings[0].id]); mv(["cast", st.buildings[0].id]); }
            GK.step3(cat, st);
        }
        ["grp", "mv", "go", "gather", "build"].forEach(k => assert.ok(log.some(x => x[1] === k), `it had a ${k}`));
        const r = GK.replay(cat, id, sq, log, { v: GK.V3 });
        ["phase", "lives", "kills", "gold", "tick", "leaked", "paid", "lost", "fixes"].forEach(k => assert.equal(r[k], st[k], k));
        assert.deepEqual(r.buildings.map(b => [b.id, b.hp, b.dmg, b.star]), st.buildings.map(b => [b.id, b.hp, b.dmg, b.star]));
        assert.deepEqual(r.units.map(u => [u.id, u.hp, u.pos]), st.units.map(u => [u.id, u.hp, u.pos]));
        // the same moves without v: the old rules (no buildings)
        const old = GK.replay(cat, id, sq, log);
        assert.notEqual(old.v, GK.V3); assert.equal(old.buildings, undefined); assert.ok(Array.isArray(old.towers));
    });
    test("🎁 on your account: a match started now is a v3 one, finished by v3's replay; one started before (no v) finishes by the old rules", () => {
        const T = Date.UTC(2026, 11, 15, 4, 0);
        const fresh = () => { const p = GK.newAccount(); GK.pickStarter(cat, p, "swordmasterHero"); p.units.forEach(u => { u.lv = 25; }); return p; };
        const p = fresh(), m = GK.startMatch(cat, p, 1, p.squad, T, "v3m");
        assert.equal(m.v, GK.V3);
        const r = GK.simulate3(cat, 1, m.squad, { salt: m.id, allow: m.allow });
        assert.ok(r.won, "the bot wins stage 1");
        const d = GK.finishMatch(cat, p, m.id, r.log, T + 3600e3, () => 0.99);
        assert.equal(d.won, true); assert.equal(p.stars[1], r.stars);
        // from before: no v
        const q = fresh(), om = GK.startMatch(cat, q, 1, q.squad, T, "oldm"); delete om.v;
        const or = GK.simulate(cat, 1, om.squad, { salt: om.id, allow: om.allow });
        const od = GK.finishMatch(cat, q, om.id, or.log, T + 3600e3, () => 0.99);
        assert.equal(od.won, or.won); assert.equal(q.stars[1], or.stars, "the old rules' ★");
    });
    test("🤖 the bot wins the first stages with the starter squad at the suggested level", () => {
        [1, 2, 3, 4, 5].forEach(n => { const lv = GK.suggestedLevel(n); const r = GK.simulate3(cat, n, ["swordmasterHero", "archer", "undeadJavelin", "infantry"].map(k => ({ k, lv, asc: 0 }))); assert.ok(r.won, `stage ${n} at level ${lv}`); });
    });
});
