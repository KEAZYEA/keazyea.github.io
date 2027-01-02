/* gatekeepers-core.js — 🏯 Gatekeepers: a tower-defence game with the site's own troops and heroes.
   The rules, shared by the page (window.GatekeepersCore), the server (api/_gatekeepers.js) and the tests —
   no drawing here.

   - A level: a map (a road from the left edge to the gate on the right, with stone pads beside it) and its
     waves of enemies. 60 stages in 6 lands, one after another (each opens when the one before is
     cleared), and a 📅 daily map — the same for everyone that day (Singapore time).
   - 📜 Missions: 5 a day and 5 a week (the same for everyone), each paid once claimed — and all five: a chest
     and the site's own 🪙 ✨ 💗 (🧰). 🧰 Chests (from wins and missions): 👑, ✴️, sometimes a unit.
   - Your units: you start with 1 hero (1 of 3) and 3 troops; more come from clearing stages. Each has a
     level (1–100) and ★ (1–5). Matches give XP; 👑 crowns turn it into levels. A unit stops at level 30,
     50, 70, 90 and 100 until it breaks through with ✴️ gatestones — each breakthrough adds a ★ (the one at
     90 doesn't; at 100 it awakens: ★★★★★) and a perk. Another unit can be merged into it for its XP.
   - A level's squad: 1–6 of your units. In it, 💰 gold (the level's own money) places each on a pad once,
     upgrades it (▲2, ▲3) or sells it back (60%). Kills and cleared waves pay gold; calling a wave early
     pays a little more.
   - Enemies walk the road; each one that reaches the gate costs ❤️ (a boss: 5). 0 ❤️: the level's lost.
     Some stages have more than one road in: a second (or third) comes in from the top or bottom and joins the
     first. 🪽 Flying monsters go over the road: only 🏹 ranged units and the units that fly themselves can hit them.
     Clear every wave: ★★★ with every ❤️ left, ★★ with 15+, ★ otherwise.
   - Each unit has its own ability on a countdown. 🤖 Auto: it uses it by itself; ✋ Manual: it waits, ready,
     until you tap it. Ranged units shoot far; melee units reach only the road beside them, but hit harder
     and HOLD enemies for a moment.
   - A match is played in the page; what you did (each tap, and the tick it was on) is sent at the end and
     played again on the server (replay) — that result is the one that counts, and pays. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.GatekeepersCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    /* ---------------- random, from a seed (the same everywhere) ---------------- */
    function hashString(s) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        return h >>> 0;
    }
    function rng(seed) {
        let a = (typeof seed === "string" ? hashString(seed) : seed >>> 0) || 1;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const pick = (r, list) => list[Math.floor(r() * list.length)];

    /* ---------------- a match's numbers ---------------- */
    const VERSION = 2;
    // 🔄 which update of this file it is: gatekeepers.html checks it (a browser can keep an old copy for a while
    // after an update). Raise it — and the page's BUILD — whenever the page needs something new from here.
    const BUILD = 8;
    const COLS = 13, ROWS = 7, TPS = 10, COLS0 = COLS, ROWS0 = ROWS;          // the map, in tiles; ticks a second
    const START_LIVES = 20, SQUAD = 6, START_GOLD = 250, DAILY_GOLD = 270;
    const TIER_MULT = [0, 1, 1.8, 3.24];          // a unit's damage at ▲1, ▲2, ▲3 (upgraded in the match)
    const RANGE = { Ranged: 2.6, Melee: 1.55 };   // in tiles (melee: the road beside its pad, corners too)
    // 🪽 the units that fly themselves: they can hit 🪽 flying monsters even up close (a ranged unit always can)
    const SKY = ["boneDragon", "dragonRider", "flyingMonster", "phoenix", "windElemental"];
    const flies = (c) => !!c && SKY.includes(c.key);
    const hitsAir = (c) => !!c && (c.attack === "Ranged" || flies(c));
    const placeCost = (c) => 50 + 15 * c.cost;    // 65 (a common) … 125 (a mythic)
    const r5 = (n) => Math.round(n / 5) * 5;
    const upgradeCost = (c, tier) => (tier === 1 ? r5(placeCost(c) * 1.2) : tier === 2 ? r5(placeCost(c) * 2.2) : null); // ▲1 → ▲2, ▲2 → ▲3
    const SELL_BACK = 0.6;
    const BREAK = 12 * TPS;     // after a wave's last enemy comes out: the next one, at the latest
    const CLEAR_BREAK = 5 * TPS; // … or this long after the road's clear, if that's sooner
    const bounty = (m, boss) => (boss ? 60 : m.child ? 2 : 4 + m.tier);
    // 💎 drops: how often, what (weights), how long they lie there; the site's currencies at most this much a day
    const DROP_CHANCE = 0.05, DROP_LIFE = 12 * TPS;
    const DROP_TABLE = [["crowns", 0.55], ["stones", 0.2], ["stardust", 0.15], ["hearts", 0.07], ["tokens", 0.03]];
    const DROP_SITE = ["stardust", "hearts", "tokens"];
    const DROP_CAPS = { stardust: 60, hearts: 2, tokens: 1 };
    const DROP_ICON = { crowns: "👑", stones: "✴️", stardust: "✨", hearts: "💗", tokens: "🪙" };
    const dropAmount = (kind, n, boss) => (kind === "crowns" ? (10 + 2 * n) * (boss ? 5 : 1) : kind === "stones" ? (boss ? 3 : 1) : kind === "stardust" ? (boss ? 15 : 5) : 1);
    const waveBonus = (w) => 25 + 5 * w;
    const MAX_SPEED = 2;        // ⏩ the fastest a match can be played (a finished match can't have taken less)
    const MAX_TICKS = 60 * 60 * TPS, MAX_INPUTS = 4000;

    /* ---------------- what each ability does here ---------------- */
    // (from its kind in Warband — WarbandCore.ABILITIES; x = the unit's damage)
    const ABILITIES = {
        blast: { icon: "☄️", desc: "hits every enemy around its target for 2×", cd: 1.5, aim: true },
        strike: { icon: "💥", desc: "hits its target for 3.5×", cd: 1.5, aim: true },
        stun: { icon: "💫", desc: "hits the enemies around its target for 1.5× and stuns them for 2 s", cd: 1.5, aim: true },
        volley: { icon: "🏹", desc: "hits its target for 2× and two other enemies in reach for 1×", cd: 1.5, aim: true },
        leap: { icon: "🌀", desc: "pounces on the toughest enemy in reach for 3×", cd: 1.5, aim: true },
        fear: { icon: "😱", desc: "scares the enemies in reach back down the road", cd: 1.8, aim: true },
        guard: { icon: "🛡️", desc: "slams the enemies in reach for 1.2× and slows them for 2 s", cd: 1.5, aim: true },
        shield: { icon: "✨", desc: "blesses it and the units near it: +40% damage for 5 s", cd: 1.5, aim: false },
        rally: { icon: "📯", desc: "it and the units near it attack 50% faster for 5 s", cd: 1.5, aim: false },
        heal: { icon: "💚", desc: "brings back a lost ❤️, and blesses the units near it (+30% damage for 4 s)", cd: 2.2, aim: false },
        summon: { icon: "👻", desc: "calls up a helper on the road: it holds back the enemies there for 6 s", cd: 2.5, aim: true }
    };
    const NEAR = 2.2;                 // "the units near it" (bless, rally, heal)
    /* 🦸 a hero you move, and 🚩 a hut's rally flag (2026-12-31, the user: "the rally flag will be for each hut, to tell that
       unit where to go else it will stay there/ walk to enemies in their rnage"): a placed HERO walks where you tap it to
       (anywhere on the map) and fights from there; a placed MELEE TROOP is a hut — its soldiers stand by it, or at its 🚩
       flag if you put one on the road near it (at most FLAG_R from its pad). On the way they don't fight; once there they
       hold and hit as before, from that spot (before the first wave: there at once). Never moved: everything just as it
       was (an old match plays out the same). */
    const HERO_SPD = 1.8, SOLDIER_SPD = 2.4;  // tiles a second
    const FLAG_R = 2.2;                       // how far from its hut a flag can go
    const canWalk = (c) => !!c && c.type === "hero";
    const hasFlag = (c) => !!c && c.type !== "hero" && c.attack === "Melee";
    // a spot on the map as one whole number (what a move carries): x, y in hundredths of a tile (+1, so the map's edge,
    // half a tile out, is never below 0)
    // (🗺️ a big map's lower rows — y past 8.99 — don't fit in 3 digits: those are packed below 0, with 4; the rest exactly as
    // before, so a match from before still replays the same)
    const packSpot = (x, y) => { const X = Math.round((x + 1) * 100), Y = Math.round((y + 1) * 100); return Y < 1000 ? X * 1000 + Y : -(X * 10000 + Y); };
    const unpackSpot = (n) => (n < 0 ? [(Math.floor(-n / 10000) - 100) / 100, (-n % 10000 - 100) / 100] : [(Math.floor(n / 1000) - 100) / 100, (n % 1000 - 100) / 100]);

    /* ---------------- your units: levels, ★, perks ---------------- */
    const MAX_LV = 100;
    const CAPS = [30, 50, 70, 90, 100];                 // where a unit stops until it breaks through (asc 0 … 4)
    const capOf = (asc) => (asc >= CAPS.length ? MAX_LV : CAPS[asc]);
    const STARS = [1, 2, 3, 4, 4, 5];                   // ★ by breakthroughs: <30 ★ · 30 ★★ · 50 ★★★ · 70 ★★★★ · (90) · 100 awakened ★★★★★
    const starsOf = (u) => STARS[Math.max(0, Math.min(5, u.asc | 0))];
    const AWAKENED = 5;
    // XP for the next level, and the 👑 crowns that level costs
    const xpNeed = (lv) => (lv >= MAX_LV ? Infinity : Math.round(20 + 6 * Math.pow(lv, 1.35)));
    const levelCost = (lv) => Math.round(4 + 1.2 * Math.pow(lv, 1.3));
    const xpToReach = (lv) => { let t = 0; for (let i = 1; i < lv; i++) t += xpNeed(i); return t; };
    // a breakthrough (asc → asc + 1): ✴️ gatestones and 👑
    const ASCEND = [{ stones: 5, crowns: 400 }, { stones: 12, crowns: 1200 }, { stones: 25, crowns: 3000 }, { stones: 45, crowns: 7000 }, { stones: 80, crowns: 15000 }];
    // how much harder a unit hits for its level (and its veteran perk)
    const power = (lv, asc) => (1 + 0.04 * (Math.max(1, lv) - 1)) * (asc >= 4 ? 1.2 : 1);
    // 🎖️ perks: one for each breakthrough (by what the unit is)
    const PERKS = [
        { asc: 1, icon: "🎯", name: "Keen eye", desc: () => "reaches 15% further" },
        { asc: 2, icon: "⏱️", name: "Quick hands", desc: () => "its ability comes back 20% sooner" },
        { asc: 3, icon: "➕", name: "Second skill", desc: (c) => (c.attack === "Ranged" ? "Piercing shots: every 4th attack also hits 2 more enemies in reach (60%)" : "Hold firm: holds one more enemy, 50% longer") },
        { asc: 4, icon: "🎖️", name: "Veteran", desc: () => "+20% damage" },
        { asc: 5, icon: "🌟", name: "Awakened", desc: () => "its ability is 50% stronger (and lasts longer)" }
    ];
    const perksOf = (c, asc) => PERKS.map(p => ({ ...p, desc: p.desc(c), on: asc >= p.asc, at: CAPS[p.asc - 1] }));
    // merging a unit into another: what it gives (its own worth, and most of the XP put into it)
    const MERGE_BASE = { common: 80, rare: 200, epic: 450, legendary: 900, mythic: 1600 };
    const mergeXp = (cat, u) => (MERGE_BASE[(cat[u.k] || {}).rarity] || 80) + Math.floor(0.8 * (xpToReach(u.lv) + (u.xp || 0)));

    /* ---------------- the 60 stages (6 lands, 10 each), and the daily map ---------------- */
    const CHAPTERS = [
        { n: 1, name: "Greenwood", icon: "🌲", theme: "green" },
        { n: 2, name: "Ashlands", icon: "🌋", theme: "ash" },
        { n: 3, name: "Frostreach", icon: "❄️", theme: "frost" },
        { n: 4, name: "Sunscorch Dunes", icon: "🏜️", theme: "sand" },
        { n: 5, name: "Gloomfen", icon: "🍄", theme: "swamp" },
        { n: 6, name: "Starfall Peaks", icon: "🌌", theme: "void" }
    ];
    const LANDS = CHAPTERS.length, PER_LAND = 10;
    const STAGE_LIST = [
        "Mossgate Road", "Bonefield Ford", "Willow Crossing", "Old Mill Lane", "Whispering Fen",
        "Glasswater Mill", "Highwatch Steps", "Thornwood Gate", "Hollow Oak Pass", "Greenwood Keep",
        "Ember Pass", "Ashen Causeway", "Cinder Vale", "Smoke Hollow", "Sulfur Springs",
        "Charred Bridge", "Gravewind Moor", "Obsidian Steps", "Furnace Road", "The Burning Gate",
        "Rimeglass Trail", "Snowveil Ford", "Starfall Ridge", "Icebound Mill", "Silent Pines",
        "Frozen Bastion", "Glacier Stair", "Aurora Pass", "Winter's Throne", "The Last Gate",
        "Sunbleached Road", "Dune Sea Ford", "Scorpion Hollow", "Mirage Wells", "Sandstorm Pass",
        "Buried Temple", "Glass Flats", "Oasis Gate", "Bone Canyon", "The Sun Throne",
        "Mistwater Bridge", "Rotroot Path", "Toadstool Ring", "Drowned Chapel", "Witchlight Bog",
        "Leech Marsh", "Hangman's Wood", "Sunken Keep", "Plague Hollow", "The Gloom Heart",
        "Skyward Stair", "Crystal Ridge", "Moonlit Pass", "Starglass Falls", "Comet Crossing",
        "Eclipse Gate", "Celestial Forge", "Voidtouched Peak", "The Astral Bridge", "The First Gate"
    ];
    const HP_STEP = 0.27, SUGG_STEP = 2;   // (stages 31–60: how much tougher each is; the level suggested for it)
    // how tough a stage's enemies are (tuned with the campaign bot: a player levelling as they go can clear them)
    // (after stage 30: a steady climb — your units' levels and breakthroughs keep up with it)
    // 🛣️ how many roads come in: one at first; from stage 5, every third stage two; two late ones three
    const roadsOf = (n) => (n < 5 || n % 3 !== 2 ? 1 : n > 35 && n % 9 === 8 ? 3 : 2);
    const stageHp = (n) => Math.round(100 * (n <= 30 ? 1 + 0.11 * (n - 1) + 0.0035 * (n - 1) * (n - 1) : 7.1336 + HP_STEP * (n - 30))) / 100;
    const STAGES = STAGE_LIST.map((name, i) => {
        const n = i + 1, chapter = Math.floor(i / PER_LAND) + 1;
        return {
            name, lands: [chapter], chapter,
            top: Math.min(5, 2 + Math.floor(i / 5)),
            waves: Math.min(12, 6 + Math.floor(i / 4)),
            turns: Math.min(5, 2 + ((n * 7) % 3) + (n > 20 ? 1 : 0)),
            pads: Math.max(9, 12 - Math.floor(i / 7)),
            roads: roadsOf(n),
            hp: stageHp(n)
        };
    });
    const DAILY_NAMES = ["Old Toll Road", "Lantern Crossing", "Hollow Bridge", "Thornwall Path", "Red Mire", "Frostbite Trail", "Ravens' Rest", "Copper Ford"];
    const DAILY_LIKE = 12;                // the daily map is about as tough as this stage (and pays like it)
    // today in Singapore (the site's day): "2026-12-15"
    function sgDay(ms) { const d = new Date((ms == null ? Date.now() : ms) + 8 * 3600 * 1000); return d.toISOString().slice(0, 10); }
    const isDaily = (id) => typeof id === "string" && /^d:\d{4}-\d{2}-\d{2}$/.test(id);

    /* ---------------- a map: the road, and the pads beside it ---------------- */
    // The road runs left to right, turning up or down `turns` times (never back on itself, never touching
    // itself); pads are the tiles beside it that can reach the most road, no two side by side.
    // 🛣️ roads > 1: each more one comes straight in from the top or the bottom edge, down (or up) one column, and
    // joins the first where it runs straight (never beside another one). Its own random numbers, so a one-road map
    // is just as it was. map.roads: each road's way in to the gate (0: the first); map.tiles: every road tile.
    const JOIN_TAIL = 0.45;
    function makeMap(seed, turns, padCount, roads, dims) {
        const r = rng("map:" + seed), COLS = dims ? dims.cols : COLS0, ROWS = dims ? dims.rows : ROWS0; // (🗺️ Build 3: a bigger map)
        // the columns it turns at: 1 … COLS-3, at least 2 apart
        const cols = [];
        for (let tries = 0; cols.length < turns && tries < 400; tries++) {
            const c = 1 + Math.floor(r() * (COLS - 3));
            if (cols.every(x => Math.abs(x - c) >= 2)) cols.push(c);
        }
        cols.sort((a, b) => a - b);
        let row = 1 + Math.floor(r() * (ROWS - 2));
        const path = [[0, row]];
        for (let c = 0; c < COLS; c++) {
            if (c > 0) path.push([c, row]);
            if (cols.includes(c)) {
                let to = row;
                for (let tries = 0; Math.abs(to - row) < 2 && tries < 50; tries++) to = Math.floor(r() * ROWS);
                const step = to > row ? 1 : -1;
                while (row !== to) { row += step; path.push([c, row]); }
            }
        }
        const side = [];
        if ((roads | 0) > 1) {
            const r2 = rng("roads:" + seed), ok = [];
            const colOf = (c) => path.filter(p => p[0] === c);
            const down = (m, ra, from) => { const t = []; if (from === "top") for (let y = 0; y < ra; y++) t.push([m, y]); else for (let y = ROWS - 1; y > ra; y--) t.push([m, y]); return t; };
            // (2+ tiles long, and nowhere beside the first but where they meet)
            const clear = (tiles, ra) => tiles.length >= 2 && tiles.every(([c, y]) => !path.some(([pc, pr]) => pr !== ra && Math.abs(pc - c) <= 1 && Math.abs(pr - y) <= 1));
            // (where they meet: far enough from the gate that most of the way is the same road — a road that met the first
            // just before the gate would let half of them walk straight in)
            const way = routeOf(path, null, COLS), farEnough = (m, ra) => way.length - way.routeAt[path.findIndex(p => p[0] === m && p[1] === ra) + 1] >= JOIN_TAIL * way.length;
            for (let m = 2; m <= COLS - 3; m++) {
                const col = colOf(m);
                if (col.length !== 1) continue; // (the first crosses that column, not runs along it)
                const ra = col[0][1];
                if (!farEnough(m, ra)) continue;
                ["top", "bottom"].forEach(from => { const tiles = down(m, ra, from); if (clear(tiles, ra)) ok.push({ m, ra, from, tiles }); });
            }
            for (let k = 1; k < roads && ok.length; k++) {
                const o = ok.splice(Math.floor(r2() * ok.length), 1)[0];
                side.push({ from: o.from, col: o.m, join: path.findIndex(p => p[0] === o.m && p[1] === o.ra), tiles: o.tiles });
                for (let i = ok.length - 1; i >= 0; i--) if (Math.abs(ok[i].m - o.m) <= 2) ok.splice(i, 1); // (never side by side)
            }
            side.sort((a, b) => a.col - b.col);
        }
        const all = path.concat(...side.map(s => s.tiles));
        const onRoad = new Set(all.map(([c, rr]) => c + "," + rr));
        const reach = (c, rr, R) => all.filter(([pc, pr]) => Math.hypot(pc - c, pr - rr) <= R).length;
        const cand = [];
        for (let c = 0; c < COLS; c++) for (let rr = 0; rr < ROWS; rr++) {
            if (onRoad.has(c + "," + rr)) continue;
            if (!all.some(([pc, pr]) => Math.abs(pc - c) <= 1 && Math.abs(pr - rr) <= 1)) continue; // beside the road (corners too)
            cand.push({ c, r: rr, score: reach(c, rr, RANGE.Ranged) * 10 + reach(c, rr, RANGE.Melee) * 4 + r() });
        }
        cand.sort((a, b) => b.score - a.score);
        const pads = [];
        cand.forEach(p => {
            if (pads.length >= padCount) return;
            if (pads.some(([qc, qr]) => Math.abs(qc - p.c) + Math.abs(qr - p.r) <= 1)) return; // none side by side
            pads.push([p.c, p.r]);
        });
        pads.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const main = routeOf(path, null, COLS);
        // each more road: in from its edge, down its column, then on along the first from where they meet (tail: how
        // far that is from the gate — from there on, it's the same road)
        const more = side.map(s => {
            const way = routeOf(s.tiles.concat(path.slice(s.join)), [s.col, s.from === "top" ? -1.5 : ROWS + 0.5], COLS);
            return { ...way, from: s.from, col: s.col, tiles: s.tiles, tail: way.length - way.routeAt[s.tiles.length + 1] };
        });
        return { cols: COLS, rows: ROWS, path, pads, ...main, roads: [{ ...main, from: "left", tail: Infinity }, ...more], tiles: all };
    }
    // the way the enemies walk: from just off the left edge (or `start`), along the road's tiles, into the gate
    function routeOf(path, start, cols) {
        const first = path[0], end = path[path.length - 1];
        const pts = [start || [-1.5, first[1]], ...path.map(p => [p[0], p[1]]), [(cols || COLS0) + 0.4, end[1]]];
        const at = [0];
        for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        return { route: pts, routeAt: at, length: at[at.length - 1] };
    }
    // a road of a map (0: the first; a map from before there were more: just its own)
    const roadOf = (map, ri) => (ri && map.roads && map.roads[ri]) || map;
    // where on the map (in tiles) something is, `d` tiles down its road (ri: which road)
    function posAt(map, d, ri) {
        const R = roadOf(map, ri), P = R.route, A = R.routeAt;
        if (d <= 0) return [P[0][0], P[0][1]];
        for (let i = 1; i < P.length; i++) {
            if (d <= A[i]) { const k = (d - A[i - 1]) / (A[i] - A[i - 1]); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k]; }
        }
        const L = P[P.length - 1]; return [L[0], L[1]];
    }
    // 🚩 the nearest spot on a road (any of them, on the map) to p: [x, y, how far] — where a tap on the map sends a
    // hero or puts a flag
    function nearRoad(map, p) {
        let best = null;
        const lo = [-0.4, -0.4], hi = [map.cols - 0.6, map.rows - 0.6];
        (map.roads || [map]).forEach(R => {
            const P = R.route;
            for (let i = 1; i < P.length; i++) {
                const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
                const k = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
                const x = Math.max(lo[0], Math.min(hi[0], a[0] + dx * k)), y = Math.max(lo[1], Math.min(hi[1], a[1] + dy * k)), d = Math.hypot(p[0] - x, p[1] - y);
                if (!best || d < best[2]) best = [x, y, d];
            }
        });
        return best;
    }

    /* ---------------- 👹 the monsters: the road's own enemies (never your troops and heroes) ---------------- */
    // Each land has its own: tier 1 … 5 (the tougher come later in a land, like a stage's top), its boss at the land's
    // last stage. hp / def on the same scale as a troop's; spd: tiles a second. Their traits:
    const TRAITS = {
        fast: { icon: "💨", name: "Fast", desc: "Runs the road quicker than most." },
        armored: { icon: "🛡️", name: "Armoured", desc: "Thick hide or plate — a high defence." },
        regen: { icon: "💚", name: "Regenerates", desc: "Heals 1.2% of its HP every second." },
        revive: { icon: "♻️", name: "Rises again", desc: "Falls once, then gets back up with 40% of its HP." },
        split: { icon: "🫧", name: "Splits", desc: "Bursts into two little ones when it falls." },
        flying: { icon: "🪽", name: "Flies", desc: "Over the road: only 🏹 ranged units and units that fly themselves can hit it — and helpers can't block it." },
        ghost: { icon: "👻", name: "Ghostly", desc: "Takes half damage from attacks — abilities hit it in full." },
        healer: { icon: "💗", name: "Healer", desc: "Every 4 seconds heals the monsters near it by 10%." },
        steadfast: { icon: "🪨", name: "Steadfast", desc: "Can't be stunned or scared off; slows last half as long." },
        charge: { icon: "😤", name: "Charges", desc: "Hurt below half its HP, it runs 60% faster." },
        burrow: { icon: "🕳️", name: "Burrows", desc: "Every 6 seconds dives underground for 1.5 s — nothing can hit it there." },
        summoner: { icon: "📯", name: "Calls help", desc: "Every 7 seconds calls two more onto the road." },
        enrage: { icon: "🔥", name: "Enrages", desc: "Below 40% of its HP it runs 40% faster." },
        wrecker: { icon: "🔨", name: "Wrecker", desc: "Stays on the road, but smashes any hut or machine near it — twice as hard. It walks past your soldiers unless one hits it first." },
        shield: { icon: "🔰", name: "Shield-bearer", desc: "Monsters close to it take 30% less damage (not itself) — bring it down first." },
        cleave: { icon: "🪓", name: "Cleaves", desc: "Each swing hits your soldiers close to the one it's fighting too." },
        raider: { icon: "🎯", name: "Raider", desc: "Leaves the road and walks straight to your nearest hut or machine — your soldiers don't hold it up. With none left, it heads for the gate." }
    };
    const M_ = (name, icon, land, tier, hp, def, spd, traits, desc, more) => ({ name, icon, land, tier, hp, def, spd, traits, desc, ...(more || {}) });
    const MONSTERS = {
        // 🌲 Greenwood
        goblin: M_("Goblin", "👺", 1, 1, 330, 14, 1.05, [], "Small, green and greedy — there are always more of them."),
        wolf: M_("Grey Wolf", "🐺", 1, 1, 290, 12, 1.35, ["fast"], "Hunts in packs along the forest roads."),
        boar: M_("Tusk Boar", "🐗", 1, 2, 520, 22, 0.95, ["charge", "wrecker"], "Wound it and it charges — through your huts."),
        duskBat: M_("Dusk Bat", "🦇", 1, 3, 380, 10, 1.2, ["flying"], "Swoops out of the trees at nightfall."),
        goblinShaman: M_("Goblin Shaman", "🧙", 1, 2, 420, 14, 0.95, ["healer"], "Mutters spells that close its friends' wounds."),
        forestSpider: M_("Thicket Spider", "🕷️", 1, 3, 560, 18, 1.0, ["split"], "Carries its young on its back.", { split: "spiderling" }),
        troll: M_("Moss Troll", "🧌", 1, 3, 820, 26, 0.8, ["regen"], "Its wounds knit shut while you watch."),
        goblinKing: M_("The Goblin King", "👑", 1, 5, 900, 30, 0.75, ["summoner"], "Rides to war on the shoulders of his horde.", { boss: true, summon: "goblin" }),
        // 🌋 Ashlands
        fireImp: M_("Fire Imp", "😈", 2, 1, 300, 12, 1.3, ["fast"], "A spark with teeth."),
        skeleton: M_("Skeleton", "💀", 2, 1, 330, 16, 1.0, ["revive"], "Knock it down and it pulls itself together again."),
        hellhound: M_("Hellhound", "🐕", 2, 2, 470, 18, 1.3, ["fast", "charge"], "Smoke pours from its jaws."),
        lavaSlime: M_("Lava Slime", "🟠", 2, 2, 520, 16, 0.9, ["split"], "Molten rock that won't stay in one piece.", { split: "emberling" }),
        orc: M_("Orc Brute", "👹", 2, 3, 800, 34, 0.9, ["armored", "wrecker"], "Plated in scrap iron, and proud of it — it smashes what it can't steal."),
        ashGolem: M_("Ash Golem", "🗿", 2, 4, 1000, 40, 0.7, ["steadfast"], "Nothing moves it but its own will."),
        emberDrake: M_("Ember Drake", "🐉", 2, 5, 1150, 34, 0.95, ["flying"], "A young dragon, all wings and fire."),
        emberLord: M_("The Ember Lord", "🔥", 2, 5, 1100, 36, 0.75, ["enrage"], "The fire mountain's king — angrier the more it burns.", { boss: true }),
        // ❄️ Frostreach
        frostWolf: M_("Frost Wolf", "🐺", 3, 1, 300, 14, 1.35, ["fast"], "Its breath freezes on its fur."),
        snowGoblin: M_("Snow Goblin", "👺", 3, 1, 350, 16, 1.0, [], "A goblin in furs, just as greedy."),
        iceSkeleton: M_("Frost Skeleton", "💀", 3, 2, 460, 20, 0.95, ["revive"], "Ice holds its bones together."),
        frostWraith: M_("Frost Wraith", "👻", 3, 3, 600, 16, 1.05, ["ghost", "flying"], "A cold wind with a face."),
        yeti: M_("Yeti", "🦍", 3, 4, 1000, 30, 0.85, ["steadfast", "wrecker"], "Too big to stun, too stubborn to scare — it tears down whatever's in reach."),
        iceTroll: M_("Ice Troll", "🧌", 3, 4, 980, 32, 0.75, ["regen"], "Frost seals its wounds."),
        glacierGolem: M_("Glacier Golem", "🧊", 3, 5, 1250, 45, 0.65, ["steadfast", "armored"], "A walking wall of ice."),
        frostGiant: M_("The Frost Giant", "🥶", 3, 5, 1200, 40, 0.65, ["steadfast", "summoner"], "Calls the wolves of the north to run ahead of it.", { boss: true, summon: "frostWolf" }),
        // 🏜️ Sunscorch Dunes
        scarab: M_("Scarab", "🪲", 4, 1, 280, 24, 1.15, ["armored"], "A beetle with a shell like a shield."),
        jackal: M_("Jackal", "🐕", 4, 1, 290, 12, 1.4, ["fast"], "Quick, lean and always hungry."),
        mummy: M_("Mummy", "🧟", 4, 2, 520, 18, 0.85, ["revive"], "Wrapped for the grave — and not staying there."),
        scorpion: M_("Giant Scorpion", "🦂", 4, 3, 700, 30, 0.95, ["burrow"], "Vanishes under the sand, then comes up further on."),
        dustWraith: M_("Dust Wraith", "🌪️", 4, 3, 580, 14, 1.1, ["ghost"], "A sandstorm that walks."),
        duneWyvern: M_("Dune Wyvern", "🐉", 4, 3, 640, 22, 1.05, ["flying"], "Rides the hot winds over the dunes."),
        sandWorm: M_("Sand Worm", "🪱", 4, 4, 1050, 28, 0.85, ["burrow", "raider"], "Swims through the dunes like water — and comes up under your huts."),
        sandGolem: M_("Sandstone Golem", "🗿", 4, 5, 1250, 42, 0.7, ["steadfast"], "Carved from the desert's old temples."),
        scorpionQueen: M_("The Scorpion Queen", "🦂", 4, 5, 1150, 38, 0.75, ["burrow", "summoner"], "Her brood of scarabs swarms out wherever she surfaces.", { boss: true, summon: "scarab" }),
        // 🍄 Gloomfen
        bogSlime: M_("Bog Slime", "🟢", 5, 1, 360, 10, 0.9, ["split"], "Squelches along, then splits in two.", { split: "slimeling" }),
        bat: M_("Cave Bat", "🦇", 5, 1, 260, 10, 1.35, ["flying", "fast"], "Flits over everything."),
        rat: M_("Plague Rat", "🐀", 5, 2, 400, 12, 1.35, ["fast"], "Big as a dog, twice as fast."),
        bogHag: M_("Bog Hag", "🧙‍♀️", 5, 3, 620, 18, 0.9, ["healer"], "Stirs up healing brews for the swamp's beasts."),
        swampTroll: M_("Swamp Troll", "🧌", 5, 4, 1000, 28, 0.8, ["regen", "wrecker"], "Mud and moss and a terrible appetite — for wood."),
        shroom: M_("Toadstool Brute", "🍄", 5, 4, 950, 30, 0.8, ["split"], "Bursts into sporelings when it falls.", { split: "sporeling" }),
        bogHorror: M_("Bog Horror", "🐙", 5, 5, 1250, 34, 0.8, ["regen", "armored"], "Something old that lives at the bottom of the fen."),
        rotwood: M_("The Rotwood", "🌳", 5, 5, 1250, 36, 0.65, ["regen", "summoner"], "A rotting tree that walks — and shakes slimes from its branches.", { boss: true, summon: "bogSlime" }),
        // 🌌 Starfall Peaks
        voidWisp: M_("Void Wisp", "🔮", 6, 1, 280, 10, 1.2, ["ghost", "flying"], "A floating spark of the night sky."),
        shade: M_("Shade", "👤", 6, 1, 330, 14, 1.15, ["ghost"], "A shadow that walked off without its owner."),
        voidSpider: M_("Void Spider", "🕸️", 6, 2, 500, 18, 1.05, ["split"], "Weaves its webs between the stars.", { split: "spiderling" }),
        shadowKnight: M_("Shadow Knight", "♞", 6, 3, 820, 40, 0.85, ["armored", "steadfast", "raider"], "A fallen knight in black armour, sworn to burn every hut in the land."),
        starSerpent: M_("Star Serpent", "🐍", 6, 3, 700, 22, 1.15, ["charge"], "Its scales are full of stars."),
        crystalGolem: M_("Crystal Golem", "💎", 6, 4, 1100, 45, 0.7, ["steadfast"], "Living crystal from the peaks."),
        voidDrake: M_("Void Drake", "🐲", 6, 5, 1200, 36, 0.95, ["flying", "regen"], "Born where the stars went out."),
        voidDragon: M_("The Void Dragon", "🐉", 6, 5, 1300, 40, 0.7, ["flying", "enrage", "summoner"], "The last gate's keeper; wisps swirl round it.", { boss: true, summon: "voidWisp" }),
        // 🗺️ the big maps' own (Build 3): they turn up in every land
        ironWarden: M_("Iron Warden", "🛡️", 0, 3, 760, 38, 0.85, ["shield"], "Holds up a great shield — and the monsters round it hide behind it too.", { roams: true }),
        boneReaver: M_("Bone Reaver", "🪓", 0, 3, 700, 26, 0.95, ["cleave"], "Swings an axe as long as it is tall, through three soldiers at a time.", { roams: true }),
        // the little ones (from a split, or called)
        spiderling: M_("Spiderling", "🕷️", 0, 1, 180, 10, 1.3, ["fast"], "Small, but there are lots.", { child: true }),
        slimeling: M_("Slimeling", "🟢", 0, 1, 160, 6, 1.0, [], "A blob of bog.", { child: true }),
        emberling: M_("Emberling", "🟠", 0, 1, 170, 10, 1.0, [], "A drip of lava with eyes.", { child: true }),
        sporeling: M_("Sporeling", "🍄", 0, 1, 180, 10, 1.05, [], "A walking mushroom, knee-high.", { child: true })
    };
    Object.keys(MONSTERS).forEach(k => { MONSTERS[k].key = k; });
    const MON_KEYS = Object.keys(MONSTERS);
    const isMonster = (k) => Object.prototype.hasOwnProperty.call(MONSTERS, k);
    const has = (m, t) => m.traits.includes(t);
    const landBoss = (land) => MONSTERS[MON_KEYS.find(k => MONSTERS[k].boss && MONSTERS[k].land === land)];
    // the codex's order: land by land, tier by tier, the boss last; the little ones at the end
    const CODEX = MON_KEYS.slice().sort((a, b) => { const A = MONSTERS[a], B = MONSTERS[b]; return ((A.land || (A.roams ? 98 : 99)) - (B.land || (B.roams ? 98 : 99))) || ((A.boss ? 9 : A.tier) - (B.boss ? 9 : B.tier)) || (a < b ? -1 : 1); });
    const REGEN = 0.012, HEAL_EVERY = 4 * TPS, HEAL_R = 1.5, HEAL_PART = 0.1, SUMMON_EVERY = 7 * TPS, BURROW_EVERY = 6 * TPS, BURROW_FOR = Math.round(1.5 * TPS);
    const REVIVE_PART = 0.4, SPLIT_GAP = 0.15;
    // 🔰 a shield-bearer: the monsters within SHIELD_R of it take SHIELD_PART less; 🪓 a cleave also hits your soldiers within CLEAVE_R of its target
    const SHIELD_R = 1.5, SHIELD_PART = 0.3, CLEAVE_R = 0.9;
    // how tough each land's monsters are, on top of the stage's own toughness (tuned with the campaign bot)
    const LAND_HP = [1, 0.95, 0.8, 0.9, 0.9, 0.78];
    // … and with more than one road in (they're split between them, and the ones on a new road miss the units along
    // the first): each a little less tough (1 road, 2, 3)
    const ROAD_HP = [1, 0.8, 0.7];

    /* ---------------- the waves ---------------- */
    // the monsters a level can send: its lands' (not the little ones, not the bosses) up to its top tier; its boss: the
    // land's own at its last stage (and on the day's map), else the toughest of them as a 👑 champion
    function foesOf(lands, top, n) {
        const all = MON_KEYS.map(k => MONSTERS[k]).filter(m => lands.includes(m.land) && !m.boss && !m.child).sort((a, b) => a.tier - b.tier || (a.key < b.key ? -1 : 1));
        const troops = all.filter(m => m.tier <= top);
        const named = n == null || n % PER_LAND === 0;
        // (a 👑 champion walks: one of the toughest on the ground — a flying one, six times as tough, only your ranged could fight)
        const boss = named ? landBoss(lands[0]) : all.filter(m => m.tier <= top + 1 && !has(m, "flying")).sort((a, b) => b.tier - a.tier || b.hp - a.hp || (a.key < b.key ? -1 : 1))[0];
        return { troops: troops.length ? troops : all.slice(0, 2), boss };
    }
    // each wave: when each enemy comes out (its tick, from the wave's start), how tough it is, and its road (r: taking
    // turns, with more than one; the boss on the first)
    function makeWaves(cat, seed, L, roads) {
        const nr = Math.max(1, roads | 0);
        const r = rng("waves:" + seed), { troops, boss } = foesOf(L.lands, L.top, L.daily ? null : L.id);
        const out = [];
        for (let w = 1; w <= L.waves; w++) {
            const last = w === L.waves;
            // the dearer troops come later in the level
            const cap = Math.max(1, Math.min(L.top, 1 + Math.floor((w - 1) * L.top / Math.max(1, L.waves - 2))));
            const pool = troops.filter(c => c.tier <= cap);
            const pool2 = pool.length ? pool : troops;
            const n = 5 + w + Math.floor(Math.min(L.hp, 3) * 2);
            const kinds = [pick(r, pool2), pick(r, pool2)];
            const hpMul = 0.3 * L.hp * Math.pow(1.12, w - 1) * LAND_HP[L.lands[0] - 1] * ROAD_HP[nr - 1];
            const list = [];
            let t = 0;
            for (let i = 0; i < n; i++) {
                const c = i < Math.ceil(n / 2) ? kinds[0] : kinds[1];
                list.push({ at: t, k: c.key, hp: Math.max(20, Math.round(c.hp * hpMul)), boss: false, mul: hpMul, r: i % nr });
                t += c.spd < 0.85 ? 13 : c.spd > 1.2 ? 8 : 10;
            }
            // (🗺️ a big map, from the 3rd wave: a 🔰 Iron Warden in the odd ones, a 🪓 Bone Reaver in the even — two from the 7th —
            // in place of one of the others, in the middle of the wave)
            if (L.big && w >= 3) {
                const rk = w % 2 ? "ironWarden" : "boneReaver", c = MONSTERS[rk], k = w >= 7 ? 2 : 1;
                for (let j = 0; j < k; j++) { const i = Math.floor(n * (j + 1) / (k + 1)); list[i] = { ...list[i], k: rk, hp: Math.max(20, Math.round(c.hp * hpMul)) }; }
            }
            if (last) list.push({ at: t + 15, k: boss.key, hp: Math.round(boss.hp * hpMul * 6), boss: true, mul: hpMul, r: 0 });
            out.push(list);
        }
        return out;
    }

    // a level by its id: 1 … 30 (a stage) or "d:2026-12-15" (that day's map)
    function levelInfo(id) {
        if (isDaily(id)) {
            const day = id.slice(2), r = rng("daily:" + day);
            const a = 1 + Math.floor(r() * LANDS), b = 1 + (a + Math.floor(r() * (LANDS - 1))) % LANDS; // (two lands' monsters; the first one's boss)
            return { seed: "daily:" + day, L: { id, daily: true, day, chapter: a, name: `📅 ${pick(r, DAILY_NAMES)}`, lands: [a, b], top: 4, waves: 10, turns: 3 + Math.floor(r() * 2), pads: 10, roads: r() < 0.5 ? 2 : 1, hp: stageHp(DAILY_LIKE), gold: DAILY_GOLD } };
        }
        const n = Math.floor(Number(id));
        if (!(n >= 1 && n <= STAGES.length) || String(n) !== String(id)) throw new Error("No such stage.");
        return { seed: "stage:" + n, L: { id: n, daily: false, ...STAGES[n - 1], gold: START_GOLD } };
    }
    // 🗺️ Build 3: a bigger map than the screen (the camera moves over it), the road winding twice as often
    const BIG = { cols: 24, rows: 13 };
    function level(cat, id, big) {
        const { seed, L } = levelInfo(id);
        if (big) { L.turns = L.turns * 2; L.big = true; }
        L.boss = foesOf(L.lands, L.top, L.daily ? null : L.id).boss.key;
        // (a stage with more roads and no room for them on its map: another way for its first road, up to 24 tries;
        // the one with the most roads)
        let map = null;
        for (let k = 0; k < ((L.roads | 0) > 1 ? 24 : 1); k++) {
            const m = makeMap(k ? seed + "#" + k : seed, L.turns, L.pads, L.roads, big ? BIG : null);
            if (!map || m.roads.length > map.roads.length) map = m;
            if (map.roads.length >= L.roads) break;
        }
        L.roads = map.roads.length; // (as many as there was room for)
        return { ...L, map, waves: makeWaves(cat, seed, L, L.roads) };
    }
    // 👟 a monster's speed, in tiles a second (a 👑 champion — one of the road's own, as its boss — slower)
    const enemySpeed = (m, boss) => m.spd * (boss && !m.boss ? 0.7 : 1);
    // what a level sends (shown before you play it): each kind of monster — how many, its HP (its first wave … its last),
    // 🛡️ defence (your damage × 100 / (100 + def)), 👟 speed, the ❤️ it costs at the gate, the wave it first comes in, its traits
    function enemyStats(cat, id, o) {
        const L = level(cat, id, !!o && o.b >= 3), by = {};
        L.waves.forEach((list, w) => list.forEach(q => {
            const key = q.k + (q.boss ? ":boss" : ""), c = MONSTERS[q.k];
            const x = by[key] || (by[key] = { k: q.k, boss: q.boss, n: 0, hpMin: Infinity, hpMax: 0, from: w + 1, def: c.def, spd: enemySpeed(c, q.boss), cost: q.boss ? 5 : 1, traits: c.traits.slice() });
            x.n++; x.hpMin = Math.min(x.hpMin, q.hp); x.hpMax = Math.max(x.hpMax, q.hp);
        }));
        return Object.values(by).sort((a, b) => (a.boss - b.boss) || a.from - b.from || (a.k < b.k ? -1 : 1));
    }

    /* ---------------- a level being played ---------------- */
    // squad: 1–6 of { k, lv, asc } (or just keys: level 1); no unit twice
    function cleanSquad(cat, squad) {
        const list = (squad || []).map(s => (typeof s === "string" ? { k: s, lv: 1, asc: 0 } : s)).filter(s => s && cat[s.k]);
        const seen = new Set(), out = [];
        list.forEach(s => { if (seen.has(s.k) || out.length >= SQUAD) return; seen.add(s.k); out.push({ k: s.k, lv: Math.max(1, Math.min(MAX_LV, s.lv | 0 || 1)), asc: Math.max(0, Math.min(AWAKENED, s.asc | 0)) }); });
        return out;
    }
    // o: { salt (the match's id: what drops where), allow ({ stardust, hearts, tokens }: what the site's currencies can still drop today) }
    function newGame(cat, id, squad, o) {
        const sq = cleanSquad(cat, squad);
        if (!sq.length) throw new Error("Pick at least one unit for your squad.");
        const opt = o || {}, L = level(cat, id, !!opt.big), allow = {};
        DROP_SITE.forEach(k => { allow[k] = Math.max(0, Math.floor(Number(opt.allow && opt.allow[k]) || 0)); });
        return {
            v: VERSION, id: L.id, L, squad: sq, tick: 0, gold: L.gold, lives: START_LIVES, wave: 0, phase: "build",
            towers: [], enemies: [], helpers: [], queue: [], waveStart: 0, spawnEnd: null, nextAt: null, clearAt: null,
            nextId: 1, nextDrop: 1, kills: 0, leaked: 0, healed: 0, paid: 0, auto: true, casts: 0, ups: 0, bosses: 0,
            killsBy: {}, drops: [], got: {}, dropped: {}, grabs: 0, allow, dr: rng("drops:" + L.id + ":" + String(opt.salt || ""))
        };
    }
    const towerOn = (st, pad) => st.towers.find(t => t.pad === pad) || null;
    const towerById = (st, id) => st.towers.find(t => t.id === id) || null;
    const tilePos = (st, pad) => st.L.map.pads[pad];
    // where a unit stands: its pad — or where it walked to (🦸 a hero; 🚩 a hut's soldiers)
    const spotOf = (st, t) => t.at || tilePos(st, t.pad);
    const over = (st) => st.phase === "won" || st.phase === "lost";
    // a unit's ability countdown (in ticks), with its perks
    const abCd = (c, asc) => Math.round((Math.max(4 * TPS, Math.round(c.ability.cd * ABILITIES[c.ability.kind].cd * TPS)) + (c.ability.kind === "summon" ? 6 * TPS : 0)) * ((asc | 0) >= 2 ? 0.8 : 1));
    // what you can do (each throws a sentence if you can't)
    function place(cat, st, pad, slot) {
        if (over(st)) throw new Error("This level is over.");
        if (!(pad >= 0 && pad < st.L.map.pads.length)) throw new Error("No such pad.");
        if (towerOn(st, pad)) throw new Error("There's a unit on that pad already.");
        const s = st.squad[slot];
        if (!s) throw new Error("That unit isn't in your squad.");
        if (st.towers.some(t => t.slot === slot)) throw new Error("That unit's on the map already.");
        const c = cat[s.k], cost = placeCost(c);
        if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
        st.gold -= cost;
        const t = { id: st.nextId++, pad, slot, k: s.k, star: 1, spent: cost, cd: 0, ab: Math.round(abCd(c, s.asc) / 2), holding: [], blessT: 0, bless: 0, hasteT: 0, dmg: 0, face: null, auto: st.auto, shots: 0 };
        st.towers.push(t);
        return t;
    }
    function upgrade(cat, st, pad) {
        if (over(st)) throw new Error("This level is over.");
        const t = towerOn(st, pad); if (!t) throw new Error("No unit there.");
        const cost = upgradeCost(cat[t.k], t.star);
        if (cost == null) throw new Error("It's ▲3 already.");
        if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
        st.gold -= cost; t.spent += cost; t.star++; st.ups++;
        return t;
    }
    function sell(cat, st, pad) {
        if (over(st)) throw new Error("This level is over.");
        const t = towerOn(st, pad); if (!t) throw new Error("No unit there.");
        const back = Math.floor(t.spent * SELL_BACK);
        st.gold += back;
        st.enemies.forEach(e => { if (e.holdBy === t.id) { e.holdBy = null; e.holdT = 0; } });
        st.towers = st.towers.filter(x => x !== t);
        return back;
    }
    // ▶ the first wave (or ⏭ the next one, early: +1 gold for each second sooner)
    function callWave(st, ev) {
        if (over(st)) throw new Error("This level is over.");
        if (st.wave >= st.L.waves.length) throw new Error("That was the last wave.");
        if (st.queue.length) throw new Error("This wave's still coming.");
        let bonus = 0;
        if (st.nextAt != null) bonus = Math.max(0, Math.floor((st.nextAt - st.tick) / TPS));
        st.gold += bonus;
        startWave(st, ev);
        return bonus;
    }
    function startWave(st, ev) {
        const list = st.L.waves[st.wave];
        st.wave++; st.phase = "wave"; st.waveStart = st.tick; st.nextAt = null; st.clearAt = null; st.spawnEnd = null;
        st.queue = list.map(x => ({ ...x, at: st.tick + x.at, w: st.wave }));
        if (ev) ev.push(["wave", st.wave]);
    }
    // 🤖 / ✋: every unit (and the ones placed after), or one
    function setAuto(st, on) { st.auto = !!on; st.towers.forEach(t => { t.auto = !!on; }); }
    function setMode(st, id, on) { const t = towerById(st, id); if (!t) throw new Error("No such unit."); t.auto = !!on; return t; }
    // 🦸 a hero: walk there (spot: packSpot) · 🚩 a hut: its soldiers' flag there (near it, on the map)
    function walkTo(cat, st, id, spot, ev) {
        if (over(st)) throw new Error("This level is over.");
        const t = towerById(st, id); if (!t) throw new Error("No such unit.");
        const c = cat[t.k], hero = canWalk(c);
        if (!hero && !hasFlag(c)) throw new Error("Only heroes walk, and only melee troops have a flag.");
        if (!(Number.isInteger(spot) && (spot >= 0 || st.b >= 3))) throw new Error("No such spot."); // (🗺️ below 0: a big map's lower rows)
        const q = unpackSpot(spot), map = st.L.map, pad = tilePos(st, t.pad);
        if (!(q[0] >= -0.5 && q[0] <= map.cols - 0.5 && q[1] >= -0.5 && q[1] <= map.rows - 0.5)) throw new Error("That's off the map.");
        if (!hero && dist(q, pad) > FLAG_R + 0.01) throw new Error("Put the flag on the road near its hut.");
        if (!t.at) t.at = [pad[0], pad[1]];
        if (Math.abs(t.at[0] - q[0]) < 1e-9 && Math.abs(t.at[1] - q[1]) < 1e-9) { t.to = null; return t; }
        t.walks = (t.walks | 0) + 1;
        // (before the first wave: no time passes — it's there at once)
        if (st.phase === "build") { t.at = [q[0], q[1]]; t.to = null; if (ev) ev.push(["walk", t.id, q[0], q[1]], ["there", t.id]); return t; }
        t.to = q;
        // (off they go: whoever they held walks on)
        st.enemies.forEach(e => { if (e.holdBy === t.id) { e.holdBy = null; e.holdT = 0; } });
        t.holding = [];
        if (ev) ev.push(["walk", t.id, q[0], q[1]]);
        return t;
    }

    /* ---------------- a tick ---------------- */
    const facts = (cat, st, t) => {
        const c = cat[t.k], s = st.squad[t.slot] || { lv: 1, asc: 0 }, tal = c.talent && c.talent.kind === "atk" ? 1 + c.talent.val / 100 : 1;
        return {
            c, asc: s.asc, range: RANGE[c.attack] * (s.asc >= 1 ? 1.15 : 1), melee: c.attack === "Melee", air: hitsAir(c),
            dmg: c.atk * TIER_MULT[t.star] * tal * power(s.lv, s.asc) * (t.blessT > 0 ? 1 + t.bless : 1),
            period: Math.round(TPS / c.aspd * (t.hasteT > 0 ? 2 / 3 : 1)),
            holds: t.star + (c.attack === "Melee" && s.asc >= 3 ? 1 : 0), holdK: c.attack === "Melee" && s.asc >= 3 ? 1.5 : 1,
            ab: s.asc >= AWAKENED ? 1.5 : 1
        };
    };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // the enemies within R of p (air: 🪽 flying ones too — a unit on the ground, up close, can't reach those)
    const inReach = (st, p, R, air) => st.enemies.filter(e => e.hp > 0 && e.pos && !(e.burT > 0) && (air || !e.fly) && dist(e.pos, p) <= R + 0.01);
    // how far it still has to go to the gate (roads differ in length: this is what "furthest along" means)
    const togo = (e) => e.len - e.d;
    const byFirst = (a, b) => togo(a) - togo(b);
    const firstOf = (list) => list.reduce((a, b) => (!a || togo(b) < togo(a) ? b : a), null);
    // on the same stretch of road: the same road — or both past where theirs joined the first (it's one road from there)
    const tailOf = (map, ri) => (ri ? roadOf(map, ri).tail : Infinity); // (the first road: all of it is the one road)
    const sameWay = (map, a, b) => (a.r | 0) === (b.r | 0) || (togo(a) <= tailOf(map, a.r) && togo(b) <= tailOf(map, b.r));
    function hurt(st, ev, t, e, amt, how, list, from) {
        if (e.hp <= 0) return;
        // (🔰 one close to a shield-bearer — Build 3: less)
        const guard = st.b >= 3 && !e.shield && e.pos && st.enemies.some(o => o.shield && o !== e && o.hp > 0 && o.pos && dist(o.pos, e.pos) <= SHIELD_R + 0.01);
        const dmg = Math.max(1, Math.round(amt * (e.ghost && how !== "s" ? 0.5 : 1) * (guard ? 1 - SHIELD_PART : 1) * 100 / (100 + e.def)));
        e.hp = Math.max(0, e.hp - dmg); t.dmg += dmg;
        if (list) list.push([e.id, dmg, e.hp]); else if (ev) ev.push(["hit", from || t.id, e.id, dmg, e.hp, how]);
    }
    // who it'd aim at now: one it's holding, else the enemy in reach furthest down the road
    function aimOf(cat, st, t) {
        const f = facts(cat, st, t), p = spotOf(st, t), reach = inReach(st, p, f.range, f.air);
        const target = (f.melee && t.holding.length ? st.enemies.find(e => e.id === t.holding[0] && e.hp > 0) : null) || firstOf(reach);
        return { f, p, reach, target };
    }
    // ✨ its ability, now (it was ready)
    function useAbility(cat, st, t, ev, a) {
        const { f, p, reach, target } = a || aimOf(cat, st, t), kind = f.c.ability.kind, K = f.ab, T = st.tick, map = st.L.map;
        const hits = [], ally = st.towers.filter(o => dist(spotOf(st, o), p) <= NEAR + 0.01);
        let tgt = target, extra = null;
        const h2 = (e, x) => hurt(st, ev, t, e, f.dmg * x * K, "s", hits);
        if (kind === "blast") inReach(st, target.pos, 1.2, f.air).forEach(e => h2(e, 2));
        else if (kind === "strike") h2(target, 3.5);
        else if (kind === "stun") inReach(st, target.pos, 1.0, f.air).forEach(e => { h2(e, 1.5); if (e.hp > 0 && !e.steady) e.stunT = Math.round((e.boss ? TPS : 2 * TPS) * K); });
        else if (kind === "volley") { h2(target, 2); reach.filter(e => e !== target).sort(byFirst).slice(0, 2).forEach(e => h2(e, 1)); }
        else if (kind === "leap") { tgt = reach.reduce((a, b) => (b.hp > a.hp ? b : a)); h2(tgt, 3); }
        else if (kind === "fear") reach.forEach(e => { if (e.steady) return; if (e.boss) e.slowT = Math.round(2 * TPS * K); else { e.backT = Math.round(6 * K); e.holdT = 0; e.holdBy = null; } });
        else if (kind === "guard") reach.forEach(e => { h2(e, 1.2); if (e.hp > 0) e.slowT = Math.round(2 * TPS * K * (e.steady ? 0.5 : 1)); });
        else if (kind === "shield") ally.forEach(o => { o.blessT = 5 * TPS; o.bless = 0.4 * K; });
        else if (kind === "rally") ally.forEach(o => { o.hasteT = Math.round(5 * TPS * K); });
        else if (kind === "heal") {
            ally.forEach(o => { o.blessT = 4 * TPS; o.bless = Math.max(o.blessT > 0 ? o.bless : 0, 0.3); });
            const back = Math.min(START_LIVES - st.lives, K > 1 ? 2 : 1);
            if (back > 0) { st.lives += back; st.healed += back; extra = st.lives; }
        } else if (kind === "summon") {
            // on the road, just in front of the enemy furthest along (on its road)
            const h = { id: st.nextId++, k: t.k, from: t.id, r: target.r | 0, len: target.len, d: Math.min(target.len - 0.6, target.d + 0.35), until: T + Math.round(6 * TPS * K), hit: 0, atk: f.dmg * 0.8 };
            h.pos = posAt(map, h.d, h.r);
            st.helpers.push(h); extra = [h.id, h.d];
        }
        t.ab = abCd(f.c, f.asc);
        if (ev) ev.push(["skill", t.id, kind, tgt ? tgt.id : null, hits, extra, kind === "shield" || kind === "rally" || kind === "heal" ? ally.map(o => o.id) : null]);
    }
    // ✋ you use a unit's ability (it must be ready; most need an enemy in reach)
    function cast(cat, st, id, ev) {
        if (st.phase !== "wave") throw new Error(over(st) ? "This level is over." : "Start the first wave first.");
        const t = towerById(st, id); if (!t) throw new Error("No such unit.");
        if (t.ab > 0) throw new Error(`Not ready — ${Math.ceil(t.ab / TPS)} s`);
        if (t.to) throw new Error("It's on its way — once it's there");
        const a = aimOf(cat, st, t);
        if (ABILITIES[a.f.c.ability.kind].aim && !a.target) throw new Error("No enemy in reach yet");
        useAbility(cat, st, t, ev, a);
        st.casts++;
        return t;
    }
    // a monster onto a road (r; at d: a split's or a call's — the ones from a portal start at 0)
    function monster(st, k, boss, hp, w, d, mul, r) {
        const m = MONSTERS[k], ri = r | 0;
        const e = { id: st.nextId++, k, w, boss, r: ri, len: roadOf(st.L.map, ri).length, d: d || 0, hp, max: hp, def: m.def, spd: enemySpeed(m, boss), stunT: 0, slowT: 0, holdT: 0, holdBy: null, held: [], backT: 0, gold: bounty(m, boss), cost: boss ? 5 : 1, mul: mul || 1 };
        if (has(m, "flying")) e.fly = true;
        if (has(m, "ghost")) e.ghost = true;
        if (has(m, "steadfast")) e.steady = true;
        if (has(m, "charge")) e.charge = true;
        if (has(m, "enrage")) e.enrage = true;
        if (has(m, "regen")) e.regen = true;
        if (has(m, "revive")) e.revive = true;
        if (has(m, "healer")) { e.healer = true; e.healCd = HEAL_EVERY; }
        if (has(m, "summoner") && m.summon) { e.summon = true; e.sumCd = SUMMON_EVERY; }
        if (has(m, "burrow")) { e.burrow = true; e.burT = 0; e.burCd = BURROW_EVERY; }
        if (has(m, "wrecker")) e.wreck = true;
        if (has(m, "raider")) e.raid = true;
        if (has(m, "shield")) e.shield = true;
        if (has(m, "cleave")) e.cleave = true;
        e.pos = posAt(st.L.map, e.d, ri);
        st.enemies.push(e);
        return e;
    }
    // 💎 what a fallen monster drops (sometimes; a boss always): tap it in time to keep it. Mostly 👑 and ✴️; now and then
    // ✨ 💗 🪙 — only as much as today still allows (st.allow: the server's count). Rolled from the match's own seed.
    function dropFrom(st, e, ev) {
        const r = st.dr, roll = r(), what = r(), boss = e.boss, n = st.L.daily ? DAILY_LIKE : st.L.id;
        if (!boss && roll >= DROP_CHANCE) return null;
        let kind = "crowns", x = what;
        for (const [k, w] of DROP_TABLE) { x -= w; if (x < 0) { kind = k; break; } }
        let amt = dropAmount(kind, n, boss);
        if (DROP_SITE.includes(kind) && (st.allow[kind] || 0) - (st.dropped[kind] || 0) < amt) { kind = "crowns"; amt = dropAmount(kind, n, boss); }
        st.dropped[kind] = (st.dropped[kind] || 0) + amt;
        const drop = { id: st.nextDrop++, kind, // (its own numbers: drops never change who's who on the road)
            n: amt, d: e.d, r: e.r | 0, pos: e.pos ? [e.pos[0], e.pos[1]] : posAt(st.L.map, e.d, e.r), until: st.tick + DROP_LIFE };
        st.drops.push(drop);
        if (ev) ev.push(["drop", drop.id, kind, amt, e.d, e.id, drop.pos]);
        return drop;
    }
    // 👆 you tap a drop: yours (if it's still there)
    function grab(st, id, ev) {
        const at = st.drops.findIndex(x => x.id === id);
        if (at < 0) throw new Error("It's gone.");
        const x = st.drops.splice(at, 1)[0];
        st.got[x.kind] = (st.got[x.kind] || 0) + x.n; st.grabs++;
        if (ev) ev.push(["grab", x.id, x.kind, x.n]);
        return x;
    }
    function step(cat, st, ev) {
        if (over(st) || st.phase === "build") return st;
        const T = ++st.tick, map = st.L.map;
        // 🚪 enemies coming out
        while (st.queue.length && st.queue[0].at <= T) {
            const q = st.queue.shift(), e = monster(st, q.k, q.boss, q.hp, q.w, 0, q.mul, q.r);
            if (ev) ev.push(["spawn", e.id, e.k, e.boss, e.max]);
            if (!st.queue.length) st.spawnEnd = T;
        }
        // 🧙 their traits: burrowing, healing, calling help, regenerating
        const mend = [];
        st.enemies.slice().forEach(e => {
            if (e.hp <= 0) return;
            const m = MONSTERS[e.k];
            if (e.burrow) { if (e.burT > 0) { if (--e.burT === 0 && ev) ev.push(["burrow", e.id, false]); } else if (e.stunT <= 0 && --e.burCd <= 0) { e.burT = BURROW_FOR; e.burCd = BURROW_EVERY; if (e.holdBy) { const h = towerById(st, e.holdBy); if (h) h.holding = h.holding.filter(x => x !== e.id); e.holdBy = null; e.holdT = 0; } if (ev) ev.push(["burrow", e.id, true]); } }
            if (e.healer && --e.healCd <= 0) {
                e.healCd = HEAL_EVERY;
                const near = st.enemies.filter(o => o !== e && o.hp > 0 && o.hp < o.max && o.pos && e.pos && dist(o.pos, e.pos) <= HEAL_R + 0.01);
                near.forEach(o => { o.hp = Math.min(o.max, o.hp + Math.round(o.max * HEAL_PART)); mend.push([o.id, o.hp]); });
                if (ev && near.length) ev.push(["heal", e.id, near.map(o => o.id)]);
            }
            if (e.summon && --e.sumCd <= 0) {
                e.sumCd = SUMMON_EVERY;
                const c = MONSTERS[m.summon], got = [];
                [-0.25, -0.45].forEach(dd => { const x = monster(st, c.key, false, Math.max(20, Math.round(c.hp * e.mul)), e.w, Math.max(0, e.d + dd), e.mul, e.r); got.push(x.id); if (ev) ev.push(["spawn", x.id, x.k, false, x.max, e.id]); });
                if (ev) ev.push(["call", e.id, got]);
            }
            if (e.regen && T % TPS === 0 && e.hp < e.max) { e.hp = Math.min(e.max, e.hp + Math.max(1, Math.round(e.max * REGEN))); mend.push([e.id, e.hp]); }
        });
        if (ev && mend.length) ev.push(["mend", mend]);
        if (st.spawnEnd != null && st.nextAt == null && st.wave < st.L.waves.length) st.nextAt = st.spawnEnd + BREAK;
        // 🚶 walking (held, stunned, scared back, slowed)
        st.enemies.forEach(e => {
            e.pos = posAt(map, e.d, e.r);
            if (e.stunT > 0) { e.stunT--; return; }
            if (e.backT > 0) { e.backT--; e.d = Math.max(0, e.d - 2.6 / TPS); return; }
            if (e.holdT > 0) { e.holdT--; if (!e.holdT) e.holdBy = null; return; }
            const h = !e.fly && st.helpers.find(x => !e.boss && togo(e) - togo(x) >= -0.05 && togo(e) - togo(x) < 0.45 && sameWay(map, e, x)); // (a helper just ahead: it holds them there)
            if (h) return;
            const rush = (e.charge && e.hp < e.max * 0.5 ? 1.6 : 1) * (e.enrage && e.hp < e.max * 0.4 ? 1.4 : 1);
            e.d += e.spd * rush * (e.slowT > 0 ? 0.6 : 1) / TPS;
            if (e.slowT > 0) e.slowT--;
        });
        st.enemies.forEach(e => { e.pos = posAt(map, e.d, e.r); });
        // 🏰 at the gate
        const out = st.enemies.filter(e => e.d >= e.len);
        out.forEach(e => {
            st.lives = Math.max(0, st.lives - e.cost); st.leaked++;
            st.towers.forEach(t => { t.holding = t.holding.filter(id => id !== e.id); });
            if (ev) ev.push(["leak", e.id, e.cost, st.lives]);
        });
        if (out.length) st.enemies = st.enemies.filter(e => e.d < e.len);
        if (st.lives <= 0) { st.phase = "lost"; if (ev) ev.push(["over", false]); return st; }
        // 🦸 🚩 the ones on their way
        st.towers.forEach(t => {
            if (!t.to) return;
            const v = (canWalk(cat[t.k]) ? HERO_SPD : SOLDIER_SPD) / TPS, dx = t.to[0] - t.at[0], dy = t.to[1] - t.at[1], d = Math.hypot(dx, dy);
            if (d <= v) { t.at = [t.to[0], t.to[1]]; t.to = null; if (ev) ev.push(["there", t.id]); }
            else t.at = [t.at[0] + dx / d * v, t.at[1] + dy / d * v];
        });
        // ⚔️ the units
        st.towers.forEach(t => {
            if (t.blessT > 0) t.blessT--; if (t.hasteT > 0) t.hasteT--;
            if (t.cd > 0) t.cd--; if (t.ab > 0) t.ab--;
            t.holding = t.holding.filter(id => st.enemies.some(e => e.id === id && e.holdBy === t.id && e.hp > 0));
            if (t.to) return; // (on its way: it fights once it's there)
            const f = facts(cat, st, t), p = spotOf(st, t), reach = inReach(st, p, f.range, f.air);
            // 🛑 a melee unit holds who reaches it (one at a time; two at ▲2, three at ▲3; each once — 🪽 a flying one: only
            // if it flies itself)
            if (f.melee) reach.filter(e => !e.boss && !e.holdBy && !e.held.includes(t.id) && e.backT <= 0).sort(byFirst).forEach(e => {
                if (t.holding.length >= f.holds) return;
                e.holdBy = t.id; e.holdT = Math.round(TPS * (1 + Math.max(0, f.c.def - 15) / 30) * f.holdK); e.held.push(t.id); t.holding.push(e.id);
                if (ev) ev.push(["hold", t.id, e.id]);
            });
            const target = (f.melee && t.holding.length ? st.enemies.find(e => e.id === t.holding[0]) : null) || firstOf(reach);
            if (target) t.face = target.id;
            // ✨ its ability (🤖 auto: by itself; ✋ manual: it waits for you)
            if (t.auto && t.ab <= 0 && reach.length) useAbility(cat, st, t, ev, { f, p, reach, target });
            // 🗡️ its attack
            else if (target && t.cd <= 0 && target.hp > 0) {
                hurt(st, ev, t, target, f.dmg, "a");
                if (f.c.splash) inReach(st, target.pos, 0.8, f.air).forEach(e => { if (e !== target) hurt(st, ev, t, e, f.dmg * 0.5, "p"); });
                // ➕ piercing shots (a ranged unit's second skill)
                if (!f.melee && f.asc >= 3 && ++t.shots % 4 === 0) reach.filter(e => e !== target && e.hp > 0).sort(byFirst).slice(0, 2).forEach(e => hurt(st, ev, t, e, f.dmg * 0.6, "p"));
                t.cd = f.period;
            }
        });
        // 👻 helpers: hit an enemy they're holding, then go
        st.helpers.forEach(h => {
            if (h.hit > 0) h.hit--;
            const e = st.enemies.find(x => x.hp > 0 && !x.boss && !x.fly && !(x.burT > 0) && Math.abs(togo(x) - togo(h)) < 0.5 && sameWay(map, x, h));
            if (e && h.hit <= 0) { const t = st.towers.find(x => x.id === h.from) || { dmg: 0 }; hurt(st, ev, t, e, h.atk, "h", null, h.id); h.hit = TPS; }
        });
        const gone = st.helpers.filter(h => h.until <= T);
        if (gone.length) { st.helpers = st.helpers.filter(h => h.until > T); if (ev) gone.forEach(h => ev.push(["unhelp", h.id])); }
        // 💀 the fallen (♻️ one that rises again gets up; 🫧 one that splits leaves two little ones; 💎 sometimes a drop)
        const dead = st.enemies.filter(e => e.hp <= 0);
        dead.forEach(e => {
            st.towers.forEach(t => { t.holding = t.holding.filter(id => id !== e.id); });
            if (e.holdBy) e.holdBy = null;
            if (e.revive && !e.revived) {
                e.revived = true; e.hp = Math.max(1, Math.round(e.max * REVIVE_PART)); e.stunT = Math.round(1.5 * TPS); e.holdT = 0;
                if (ev) ev.push(["revive", e.id, e.hp]);
                return;
            }
            st.gold += e.gold; st.kills++; if (e.boss) st.bosses++;
            st.killsBy[e.k] = (st.killsBy[e.k] || 0) + 1;
            if (ev) ev.push(["die", e.id, e.gold]);
            const m = MONSTERS[e.k];
            if (m.split) [-SPLIT_GAP, SPLIT_GAP].forEach(dd => { const c = MONSTERS[m.split], x = monster(st, c.key, false, Math.max(20, Math.round(c.hp * e.mul)), e.w, Math.max(0, Math.min(e.len - 0.05, e.d + dd)), e.mul, e.r); if (ev) ev.push(["spawn", x.id, x.k, false, x.max, e.id]); });
            dropFrom(st, e, ev);
        });
        if (dead.length) st.enemies = st.enemies.filter(e => e.hp > 0);
        // 💎 drops left lying too long: gone
        if (st.drops.length && st.drops.some(x => x.until <= T)) { st.drops.filter(x => x.until <= T).forEach(x => { if (ev) ev.push(["undrop", x.id]); }); st.drops = st.drops.filter(x => x.until > T); }
        // 🌊 a wave's done (all of it out, and none of it left): its pay — even if the next one was called early
        while (st.paid < st.wave && (st.paid + 1 < st.wave || !st.queue.length) && !st.enemies.some(e => e.w === st.paid + 1)) {
            st.paid++; const pay = waveBonus(st.paid); st.gold += pay;
            if (ev) ev.push(["cleared", st.paid, pay]);
        }
        if (st.paid >= st.L.waves.length) { st.phase = "won"; if (ev) ev.push(["over", true]); return st; }
        // the road's clear: the next wave soon
        if (!st.queue.length && !st.enemies.length && st.clearAt == null) { st.clearAt = T; st.nextAt = Math.min(st.nextAt == null ? Infinity : st.nextAt, T + CLEAR_BREAK); }
        if (st.nextAt != null && T >= st.nextAt && !st.queue.length) startWave(st, ev);
        return st;
    }
    // 👀 the next wave (before you call it): who's in it, in the order they come — [{ k, n, boss, fly }]
    function nextWave(st) {
        const list = st.L.waves[st.wave];
        if (!list || st.queue.length) return null;
        const out = [];
        list.forEach(x => { const last = out[out.length - 1]; if (last && last.k === x.k && last.boss === !!x.boss) last.n++; else out.push({ k: x.k, n: 1, boss: !!x.boss, fly: has(MONSTERS[x.k], "flying") }); });
        return out;
    }
    // ★ for a won level
    const starsFor = (st) => (st.phase !== "won" ? 0 : st.lives >= START_LIVES ? 3 : st.lives >= START_LIVES - 5 ? 2 : 1);

    /* ---------------- 📼 what you did, played again ---------------- */
    // One move: [tick, what, …]. The page records each one it made (at the tick it was on, before the next
    // tick); played again from the start, the match comes out exactly the same.
    function input(cat, st, m, ev) {
        const a = m[2], b = m[3];
        switch (m[1]) {
            case "place": return place(cat, st, a | 0, b | 0);
            case "up": return upgrade(cat, st, a | 0);
            case "sell": return sell(cat, st, a | 0);
            case "call": return callWave(st, ev);
            case "cast": return cast(cat, st, a | 0, ev);
            case "mode": return setMode(st, a | 0, b === true);
            case "auto": return setAuto(st, a === true);
            case "grab": return grab(st, a | 0, ev);
            case "go": return walkTo(cat, st, a | 0, b, ev);
            default: throw new Error("Unknown move.");
        }
    }
    const cleanLog = (log) => (Array.isArray(log) ? log : []).slice(0, MAX_INPUTS).filter(m => Array.isArray(m) && m.length <= 4 && Number.isInteger(m[0]) && m[0] >= 0 && typeof m[1] === "string" && m.slice(2).every(x => typeof x === "number" || typeof x === "boolean"));
    // plays a match from its start with these moves, to its end (no moves left: it carries on by itself)
    // (o.v 3: 🏯 Gatekeepers 2's rules — huts, units that walk, buildings with health; else the old ones)
    function replay(cat, levelId, squad, log, o) {
        const v3 = !!o && o.v === V3, st = v3 ? newGame3(cat, levelId, squad, o) : newGame(cat, levelId, squad, o), list = cleanLog(log);
        const doIt = v3 ? input3 : input, tick = v3 ? step3 : step;
        let i = 0;
        for (let n = 0; n < MAX_TICKS && !over(st); n++) {
            while (i < list.length && list[i][0] <= st.tick) { try { doIt(cat, st, list[i]); } catch (e) { /* (the page didn't make it either) */ } i++; }
            if (st.phase === "build") { if (i >= list.length) callWave(st); else if (list[i][0] > st.tick) callWave(st); continue; }
            if (!over(st)) tick(cat, st);
        }
        return st;
    }

    /* ================= 🏯 Gatekeepers 2: huts, units that walk, buildings with health (match v: 3) =================
       (2027-01-01, the user: no pads — "they can place these tiles on places that are green, if its red then they cant
       put it down"; "they all should be in huts. some special troops are just normal defensive buildings … each hut has
       healths, huts can be destroyed … huts can be dismanteled"; "archers all the way at the end can still walk to the
       front, they can awalk anywhere"; "repair costs gold and is instantaneous"; "destroyed hut need to pay more gold …
       u cannot dismantle huts that died"; "some troops/heroes can heal the huts and troops"; "each tap can be of a radius,
       that groups them up"; "monsters attack the troops first then the huts"; gather: "soldiers follow the hero")
       - Build on any 🟩 green tile: not the road, not a tree or rock, not another building. A war machine takes 2 tiles.
       - Each troop is a 🛖 hut: it sends out its units (3 at ▲1, 4 at ▲2, 5 at ▲3 — the first lot at once, then one at a
         time, quicker at ▲2/▲3). Unmoved, they stand by their hut and go after the monsters that come near, then walk back.
         Tap an area: your units in it are one group — tap a spot and off they go, together. Anywhere on the map.
       - 🏹 War machines (Catapult, Cursed Catapult) have no units: they shoot from where they stand.
       - 🦸 Heroes: put down once each, walk where you send them, fight, use their ability (🤖 / ✋); 📯 Gather: every
         hut's units follow that hero. A hero that falls gets up again after HERO_BACK.
       - ❤️ Everything has health. Monsters fight the units in their way first, then hit the buildings beside the road.
         A destroyed hut sends no one (its units are gone); a destroyed machine stops. 🔧 Repair: instant, to full, for
         gold; a ruin can be rebuilt for half of what went into it (more than a repair); dismantling a standing one (any
         health) gives half back — a ruin can't be dismantled.
       Never in a match from before (v 2): those play out by the old rules. */
    const V3 = 3;
    const MACHINES = ["catapult", "damnCatapult"];
    const isMachine = (c) => !!c && MACHINES.includes(c.key);
    const footOf = (c) => (isMachine(c) ? [[0, 0], [1, 0]] : [[0, 0]]);
    const HUT_CAP = [0, 3, 4, 5];
    const SPAWN_T = [0, 8 * TPS, Math.round(6.5 * TPS), 5 * TPS];
    // (tuned with the campaign bot against the old rules — see TUNE)
    const TUNE = { unitK: 1, monK: 0.45, hutHpK: 1.3, siegeK: 0.25, unitHpK: 1.6 };
    /* 🏯 Build 2 (2027-01-02): 🔨 wreckers (monsters that walk past your soldiers for your huts — the user: "some monsters focus only on huts")
       and all 60 stages re-tuned with the bot: its own numbers (TUNE2) and a monster-HP factor per stage (STAGE_K2). A match started before it
       (p.match.b missing) plays out by Build 1's. */
    const RULES = 3;
    // 🗺️ Build 3's own fit (the big maps): each stage's monster HP × this (1 if not listed) — fitted with the bot (gk3-fit) so
    // each stage plays about as hard as it does in Build 2
    const STAGE_K3 = { 7: 0.92, 9: 0.45, 12: 0.92, 13: 0.45, 14: 0.75, 15: 1.25, 16: 1.25, 17: 0.92, 20: 0.75, 21: 1.1, 22: 1.25, 23: 0.45, 26: 0.45, 27: 0.55, 33: 0.45, 35: 0.35, 38: 0.55, 39: 0.55, 40: 0.75, 41: 0.45, 43: 0.65, 45: 0.45, 46: 0.35, 48: 0.45, 50: 0.85, 51: 0.55, 54: 0.75, 56: 0.55, 57: 0.45, 58: 0.45, 59: 0.35, 60: 0.85 };
    // … and 📅 the day's map on a big map: one for every day (gk3-dfit: 30 days × 3 squads × 3 levels — 260 wins vs Build 2's 257)
    const DAILY_K3 = 0.45;
    const TUNE2 = { unitK: 1, monK: 0.45, hutHpK: 1.3, siegeK: 0.25, unitHpK: 1.6 };
    // stage → × its monsters' HP (1 if not listed) — fitted with the bot (gk2c-fit) so each stage plays as hard as it did in Build 1
    const STAGE_K2 = { 13: 0.65, 15: 0.85, 17: 0.92, 20: 0.92, 21: 0.92, 22: 0.75, 27: 0.85, 33: 0.65, 39: 0.7, 40: 0.92, 47: 0.92, 50: 0.85, 52: 0.85, 54: 0.8, 57: 0.85, 58: 0.7, 60: 0.65 };
    const WRECK_K = 2;                    // 🔨 a wrecker's blows on a building
    /* 🔨🎯 (the user, 2027-01-02: "some target huts, but they wont go out of the way … if its along the path and within a certain
       radius, or if the troops agro it, then it will attack, else it will walk past … alternatively some troops solely target
       huts/tower straight") */
    const WRECK_R = 1.6;                  // 🔨 how far from its spot on the road a wrecker reaches a building (others: MON_BUILD_R)
    const AGGRO_FOR = 2 * TPS;            // 🔨 a soldier that hit it this long ago: it fights back
    const RAID_R = 0.75;                  // 🎯 a raider hits a building this close to one of its tiles
    // 🎯 the nearest spot on its road ahead of a raider (to walk back to): every quarter tile along it
    function roadBack(map, e) {
        let best = e.d, bd = Infinity;
        for (let d = Math.min(e.d, e.len); d <= e.len; d += 0.25) { const q = posAt(map, d, e.r), k = dist(q, e.pos); if (k < bd - 1e-9) { bd = k; best = d; } }
        return best;
    }
    // how far down its road a monster is on the map (past the portal it came out of)
    const onMapAt = (map, ri) => { const A = roadOf(map, ri).routeAt; return (A && A[1]) || 0; };
    const nearTile = (b, p) => b.tiles.reduce((m, t) => (dist(t, p) < dist(m, p) ? t : m), b.tiles[0]);
    const tuneOf = (st) => (st && st.b >= 2 ? TUNE2 : TUNE);
    const UNIT_K = TUNE.unitK;            // a unit's blows, next to what the whole unit did on its pad before
    const REACH_M = 0.55, AGGRO = 1.6, LEASH = 2.4;
    const SPD = { Melee: 1.6, Ranged: 1.4, hero: 1.8 };
    const REPAIR_K = 0.4, REBUILD_K = 0.5, DISMANTLE_K = 0.5;
    const HERO_BACK = 15 * TPS, SEL_R = 1.3, SUMMON_LIFE = 8 * TPS;
    const MON_REACH = 0.6, MON_BUILD_R = 1.1;
    const MACHINE_RANGE = 1.25;           // × a ranged unit's reach
    // the formation round a spot (a group, a hut's own, the hero's escort)
    const FORM = [[0, 0], [0.32, 0.22], [-0.32, 0.22], [0.3, -0.28], [-0.3, -0.28], [0, 0.45], [0.6, 0], [-0.6, 0], [0, -0.55], [0.6, 0.45], [-0.6, 0.45], [0.6, -0.5], [-0.6, -0.5]];
    const formAt = (p, i) => { const f = FORM[i % FORM.length], ring = Math.floor(i / FORM.length); return [p[0] + f[0] * (1 + 0.5 * ring), p[1] + f[1] * (1 + 0.5 * ring)]; };
    const monAtk = (m, boss, mul, T) => Math.max(1, Math.round((20 + 10 * m.tier) * (mul || 0.3) / 0.3 * (boss ? 3 : 1) * (m.child ? 0.6 : 1) * (T || TUNE).monK));
    // 🌳 the trees and rocks on a map (where nothing can be built): mostly away from the road
    function blocksOf(map, seed) {
        const r = rng("blocks:" + seed), road = new Set(map.tiles.map(p => p + "")), out = [];
        const near = (c, rr) => map.tiles.reduce((a, q) => Math.min(a, Math.max(Math.abs(q[0] - c), Math.abs(q[1] - rr))), 99);
        const first = map.path[0], last = map.path[map.path.length - 1];
        for (let c = 0; c < map.cols; c++) for (let rr = 0; rr < map.rows; rr++) {
            if (road.has(c + "," + rr)) continue;
            if ((c <= 1 && Math.abs(rr - first[1]) <= 1) || (c >= map.cols - 2 && Math.abs(rr - last[1]) <= 1)) continue; // (the portal, the gate)
            const d = near(c, rr), x = r();
            if ((d >= 2 && x < 0.34) || (d === 1 && x < 0.06)) out.push([c, rr]);
        }
        return out;
    }
    // a building's stats: its health (by its unit's level and ★, and ▲ in the match), its units' and its own blows
    const tierHp = (star) => 1 + 0.5 * (star - 1);
    const talOf = (c) => (c.talent && c.talent.kind === "atk" ? 1 + c.talent.val / 100 : 1);
    function hutFacts(cat, st, b) {
        const c = cat[b.k], s = st.squad[b.slot] || { lv: 1, asc: 0 }, pw = power(s.lv, s.asc), bless = b.blessT > 0 ? 1 + b.bless : 1;
        const towerDmg = c.atk * TIER_MULT[b.star] * talOf(c) * pw * bless;
        return {
            c, s, asc: s.asc, melee: c.attack === "Melee", air: hitsAir(c), ab: s.asc >= AWAKENED ? 1.5 : 1,
            max: Math.round((500 + 150 * c.cost) * pw * tierHp(b.star) * tuneOf(st).hutHpK),
            unitHp: Math.round(c.hp * pw * tierHp(b.star) * (s.asc >= 3 && c.attack === "Melee" ? 1.25 : 1) * tuneOf(st).unitHpK),
            unitDmg: towerDmg * tuneOf(st).unitK, towerDmg,
            reach: c.attack === "Melee" ? REACH_M : RANGE.Ranged * (s.asc >= 1 ? 1.15 : 1) * (isMachine(c) ? MACHINE_RANGE : 1),
            period: Math.round(TPS / c.aspd * (b.hasteT > 0 ? 2 / 3 : 1)),
            cap: HUT_CAP[b.star], spawn: Math.round(SPAWN_T[b.star] * (s.asc >= 2 ? 0.85 : 1)), spd: SPD[c.attack] || 1.5
        };
    }
    function heroFacts(cat, st, u) {
        const c = cat[u.k], s = st.squad[u.slot] || { lv: 1, asc: 0 }, pw = power(s.lv, s.asc), bless = u.blessT > 0 ? 1 + u.bless : 1;
        return {
            c, s, asc: s.asc, melee: c.attack === "Melee", air: hitsAir(c), ab: s.asc >= AWAKENED ? 1.5 : 1,
            max: Math.round(c.hp * 2.5 * pw * tierHp(u.star)), towerDmg: c.atk * TIER_MULT[u.star] * talOf(c) * pw * bless,
            reach: c.attack === "Melee" ? REACH_M : RANGE.Ranged * (s.asc >= 1 ? 1.15 : 1),
            period: Math.round(TPS / c.aspd * (u.hasteT > 0 ? 2 / 3 : 1)), spd: SPD.hero
        };
    }
    function newGame3(cat, id, squad, o) {
        const b = o && o.b >= 2 ? Math.min(o.b | 0, RULES) : 1; // (a match keeps the rules it started with)
        const st = newGame(cat, id, squad, { ...(o || {}), big: b >= 3 });
        st.v = V3; st.buildings = []; st.units = []; st.gather = null; st.grp = []; st.lost = 0; st.fixes = 0;
        st.b = b;
        const k = typeof id !== "number" ? (st.b >= 3 ? DAILY_K3 : 1) : st.b >= 3 ? STAGE_K3[id] || 1 : st.b >= 2 ? STAGE_K2[id] || 1 : 1;
        if (k !== 1) st.L = { ...st.L, waves: st.L.waves.map(w => w.map(x => ({ ...x, hp: Math.max(20, Math.round(x.hp * k)) }))) };
        st.L.map.blocks = blocksOf(st.L.map, levelInfo(id).seed);
        return st;
    }
    const isV3 = (st) => !!st && st.v === V3;
    const bById = (st, id) => st.buildings.find(b => b.id === id) || null;
    const uById = (st, id) => st.units.find(u => u.id === id) || null;
    // 🟩 can this go here (its top-left tile c, r)? — a sentence why not, or null
    function whyNot(cat, st, c, r, k) {
        const map = st.L.map, foot = footOf(cat[k]);
        for (const [dc, dr] of foot) {
            const x = c + dc, y = r + dr;
            if (!(x >= 0 && x < map.cols && y >= 0 && y < map.rows)) return "That's off the map.";
            if (map.tiles.some(q => q[0] === x && q[1] === y)) return "Not on the road.";
            if (map.blocks.some(q => q[0] === x && q[1] === y)) return "There's a tree or a rock there.";
            if (st.buildings.some(b => b.tiles.some(q => q[0] === x && q[1] === y))) return "There's a building there already.";
        }
        return null;
    }
    const canBuild = (cat, st, c, r, k) => !whyNot(cat, st, c, r, k);
    // where its units stand when they're not sent anywhere: by the hut, a step towards the road (🏹 ranged: half a
    // step — just off the hut's own tile, so a tap on them isn't a tap on the hut; they shoot from there)
    function homeOf(st, b, cat) {
        const ranged = !!(cat && cat[b.k] && cat[b.k].attack !== "Melee");
        const near = nearRoad(st.L.map, b.pos), d = near ? near[2] : 0;
        if (!near || d < 0.01) return [b.pos[0], b.pos[1]];
        const k = Math.min(1, (ranged ? 0.6 : 0.75) / d);
        return [b.pos[0] + (near[0] - b.pos[0]) * k, b.pos[1] + (near[1] - b.pos[1]) * k];
    }
    // ⚒️ put a hut or a machine down (spot: packSpot(c, r) — its top-left tile), or a hero (anywhere off the trees)
    function build3(cat, st, spot, slot, ev) {
        if (over(st)) throw new Error("This level is over.");
        const s = st.squad[slot];
        if (!s) throw new Error("That unit isn't in your squad.");
        if (!(Number.isInteger(spot) && (spot >= 0 || st.b >= 3))) throw new Error("No such spot."); // (🗺️ below 0: a big map's lower rows)
        const c = cat[s.k], q = unpackSpot(spot), cost = placeCost(c);
        if (c.type === "hero") {
            if (st.units.some(u => u.hero && u.slot === slot)) throw new Error("That hero's on the map already.");
            const map = st.L.map;
            if (!(q[0] >= -0.5 && q[0] <= map.cols - 0.5 && q[1] >= -0.5 && q[1] <= map.rows - 0.5)) throw new Error("That's off the map.");
            if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
            st.gold -= cost;
            const u = { id: st.nextId++, k: s.k, from: null, hero: true, slot, star: 1, spent: cost, def: c.def, pos: [q[0], q[1]], post: [q[0], q[1]], hp: 0, max: 0, cd: 0, tgt: null, dead: false, back: 0, ab: 0, auto: st.auto, dmg: 0, blessT: 0, bless: 0, hasteT: 0, i: 0 };
            const f = heroFacts(cat, st, u); u.hp = u.max = f.max; u.ab = Math.round(abCd(c, s.asc) / 2);
            st.units.push(u);
            if (ev) ev.push(["hero", u.id, u.k]);
            return u;
        }
        const cc = Math.round(q[0]), rr = Math.round(q[1]);
        const why = whyNot(cat, st, cc, rr, s.k); if (why) throw new Error(why);
        if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
        st.gold -= cost;
        const tiles = footOf(c).map(([dc, dr]) => [cc + dc, rr + dr]);
        const pos = [tiles.reduce((a, t) => a + t[0], 0) / tiles.length, tiles.reduce((a, t) => a + t[1], 0) / tiles.length];
        const b = { id: st.nextId++, kind: isMachine(c) ? "machine" : "hut", k: s.k, slot, tiles, pos, star: 1, spent: cost, hp: 0, max: 0, dead: false, spawnT: 0, batch: 0, cd: 0, ab: 0, auto: st.auto, dmg: 0, blessT: 0, bless: 0, hasteT: 0, face: null, made: 0 };
        const f = hutFacts(cat, st, b); b.hp = b.max = f.max; b.ab = Math.round(abCd(c, s.asc) / 2);
        if (b.kind === "hut") { b.batch = f.cap; b.post = homeOf(st, b, cat); }
        st.buildings.push(b);
        if (ev) ev.push(["build", b.id, b.k]);
        // (before the first wave: its first lot's out at once, in their places)
        if (b.kind === "hut" && st.phase === "build") { for (let i = 0; i < f.cap; i++) { const u = spawnUnit(cat, st, b, f, ev, i); u.pos = [u.post[0], u.post[1]]; } b.batch = 0; b.spawnT = f.spawn; }
        return b;
    }
    // ⬆ a building (or a hero): ▲2, ▲3
    function upgrade3(cat, st, id, ev) {
        if (over(st)) throw new Error("This level is over.");
        const x = bById(st, id) || uById(st, id);
        if (!x || (x.from != null && !x.hero)) throw new Error("No such building.");
        if (x.dead && !x.hero) throw new Error("Rebuild it first.");
        const c = cat[x.k], cost = upgradeCost(c, x.star);
        if (cost == null) throw new Error("It's ▲3 already.");
        if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
        st.gold -= cost; x.spent += cost;
        const before = x.max; x.star++; st.ups++;
        const f = x.hero ? heroFacts(cat, st, x) : hutFacts(cat, st, x);
        x.max = f.max; if (!x.dead) x.hp = Math.min(x.max, x.hp + (x.max - before));
        if (!x.hero) st.units.forEach(u => { if (u.from === x.id && !u.dead) { const m0 = u.max; u.max = f.unitHp; u.hp = Math.min(u.max, u.hp + (u.max - m0)); } });
        if (x.kind === "hut") x.spawnT = Math.min(x.spawnT, f.spawn); // (the next one: no later than ▲'s own wait)
        if (ev) ev.push(["up", x.id, x.star]);
        return x;
    }
    const repairCost = (b) => (b.dead ? Math.max(1, Math.round(b.spent * REBUILD_K)) : b.hp >= b.max ? 0 : Math.max(1, Math.ceil(b.spent * REPAIR_K * (b.max - b.hp) / b.max)));
    const dismantleBack = (b) => Math.floor(b.spent * DISMANTLE_K);
    // 🔧 repair (to full, now) — or rebuild a ruin
    function fix3(cat, st, id, ev) {
        if (over(st)) throw new Error("This level is over.");
        const b = bById(st, id); if (!b) throw new Error("No such building.");
        const cost = repairCost(b);
        if (!cost) throw new Error("It's at full health.");
        if (st.gold < cost) throw new Error(`Not enough gold (it costs ${cost}).`);
        st.gold -= cost; st.fixes++;
        const was = b.dead;
        b.hp = b.max; b.dead = false;
        if (was) { b.spawnT = hutFacts(cat, st, b).spawn; b.batch = 0; } // (rebuilt: its units come one at a time)
        if (ev) ev.push([was ? "rebuilt" : "fixed", b.id, cost]);
        return cost;
    }
    // 💰 dismantle a standing building (any health): half of what went in back; its units go with it
    function sell3(cat, st, id, ev) {
        if (over(st)) throw new Error("This level is over.");
        const b = bById(st, id);
        if (!b) { const u = uById(st, id); if (u && u.hero) throw new Error("Heroes stay to the end."); throw new Error("No such building."); }
        if (b.dead) throw new Error("A ruin can't be dismantled — rebuild it or leave it.");
        const back = dismantleBack(b);
        st.gold += back;
        dropUnitsOf(st, b, ev);
        st.buildings = st.buildings.filter(x => x !== b);
        if (ev) ev.push(["sold", b.id, back]);
        return back;
    }
    function dropUnitsOf(st, b, ev) {
        st.units.filter(u => u.from === b.id).forEach(u => { freeFoe(st, u); if (ev) ev.push(["gone", u.id]); });
        st.units = st.units.filter(u => u.from !== b.id);
    }
    const freeFoe = (st, u) => st.enemies.forEach(e => { if (e.blk === u.id) e.blk = null; });
    // 🦸 a hero: walk there
    function go3(cat, st, id, spot, ev) {
        if (over(st)) throw new Error("This level is over.");
        const u = uById(st, id); if (!u || !u.hero) throw new Error("Only heroes can be sent on their own.");
        if (!(Number.isInteger(spot) && (spot >= 0 || st.b >= 3))) throw new Error("No such spot."); // (🗺️ below 0: a big map's lower rows)
        const q = unpackSpot(spot), map = st.L.map;
        if (!(q[0] >= -0.5 && q[0] <= map.cols - 0.5 && q[1] >= -0.5 && q[1] <= map.rows - 0.5)) throw new Error("That's off the map.");
        u.post = [q[0], q[1]]; u.tgt = null; freeFoe(st, u);
        if (st.phase === "build" && !u.dead) u.pos = [q[0], q[1]];
        if (ev) ev.push(["walk", u.id, q[0], q[1]]);
        return u;
    }
    // 👆 your units in an area (SEL_R round `at`): the heroes aren't (they're sent on their own)
    const unitsNear = (st, at) => st.units.filter(u => !u.hero && !u.dead && dist(u.pos, at) <= SEL_R + 0.01).sort((a, b) => a.id - b.id);
    // 👆 your units in an area: picked (one group) — the next "mv" sends them (a move of its own, so the server picks
    // the very same ones)
    function pick3(cat, st, at, ev) {
        if (over(st)) throw new Error("This level is over.");
        if (!(Number.isInteger(at) && (at >= 0 || st.b >= 3))) throw new Error("No such spot."); // (🗺️ below 0: a big map's lower rows)
        const list = unitsNear(st, unpackSpot(at));
        if (!list.length) throw new Error("None of your units there.");
        st.grp = list.map(u => u.id);
        if (ev) ev.push(["grp", st.grp.slice()]);
        return list;
    }
    // 🚩 the group picked: to that spot, together (the ones still standing)
    function move3(cat, st, to, ev) {
        if (over(st)) throw new Error("This level is over.");
        if (!(Number.isInteger(to) && (to >= 0 || st.b >= 3))) throw new Error("No such spot."); // (🗺️ below 0: a big map's lower rows)
        const q = unpackSpot(to), map = st.L.map;
        if (!(q[0] >= -0.5 && q[0] <= map.cols - 0.5 && q[1] >= -0.5 && q[1] <= map.rows - 0.5)) throw new Error("That's off the map.");
        const list = (st.grp || []).map(id => uById(st, id)).filter(u => u && !u.dead && !u.hero);
        if (!list.length) throw new Error("Tap your units first, then where they go.");
        list.forEach((u, i) => { u.post = formAt(q, i); u.tgt = null; u.stay = st.gather != null; freeFoe(st, u); if (st.phase === "build") u.pos = [u.post[0], u.post[1]]; });
        if (ev) ev.push(["move", list.map(u => u.id), q[0], q[1]]);
        return list;
    }
    // 📯 every hut's units follow this hero (on), or go back to where they were (off)
    function gather3(cat, st, id, on, ev) {
        if (over(st)) throw new Error("This level is over.");
        const u = uById(st, id); if (!u || !u.hero) throw new Error("Only a hero can gather them.");
        st.gather = on ? u.id : (st.gather === u.id ? null : st.gather);
        st.units.forEach(x => { x.stay = false; x.tgt = null; });
        if (ev) ev.push(["gather", u.id, !!on]);
        return st.gather;
    }
    function setMode3(st, id, on) { const x = bById(st, id) || uById(st, id); if (!x || (x.from != null && !x.hero)) throw new Error("No such unit."); x.auto = !!on; return x; }
    function setAuto3(st, on) { st.auto = !!on; st.buildings.forEach(b => { b.auto = !!on; }); st.units.forEach(u => { if (u.hero) u.auto = !!on; }); }
    // where a unit means to be now (📯 with the hero; else its own spot)
    function postOf(st, u, idx) {
        if (!u.hero && st.gather != null && !u.stay) { const h = uById(st, st.gather); if (h && !h.dead) return formAt([h.pos[0] - 0.4, h.pos[1]], idx + 1); }
        return u.post;
    }
    // ✨ an ability (a hut's: from its first unit standing; a machine's or a hero's: from itself)
    function casterOf(st, x) {
        if (x.hero) return x.dead ? null : x;
        if (x.dead) return null;
        if (x.kind === "machine") return x;
        return st.units.find(u => u.from === x.id && !u.dead) || null;
    }
    function abilityFacts(cat, st, x) {
        const f = x.hero ? heroFacts(cat, st, x) : hutFacts(cat, st, x), who = casterOf(st, x);
        if (!who) return null;
        const p = who.pos, reach = x.kind === "hut" ? (f.melee ? 1.55 : f.reach) : f.reach;
        const list = inReach(st, p, reach, f.air);
        return { f, who, p, reach: list, target: firstOf(list) };
    }
    function useAbility3(cat, st, x, ev, a) {
        const A = a || abilityFacts(cat, st, x); if (!A) return false;
        const { f, p, reach, target } = A, kind = f.c.ability.kind, K = f.ab, hits = [];
        const h2 = (e, m) => hurt(st, ev, x, e, f.towerDmg * m * K, "s", hits);
        const near = (pt) => st.buildings.filter(b => !b.dead && dist(b.pos, pt) <= NEAR + 0.01).concat(st.units.filter(u => u.hero && !u.dead && dist(u.pos, pt) <= NEAR + 0.01));
        let tgt = target, extra = null, allies = null;
        if (kind === "blast") inReach(st, target.pos, 1.2, f.air).forEach(e => h2(e, 2));
        else if (kind === "strike") h2(target, 3.5);
        else if (kind === "stun") inReach(st, target.pos, 1.0, f.air).forEach(e => { h2(e, 1.5); if (e.hp > 0 && !e.steady) e.stunT = Math.round((e.boss ? TPS : 2 * TPS) * K); });
        else if (kind === "volley") { h2(target, 2); reach.filter(e => e !== target).sort(byFirst).slice(0, 2).forEach(e => h2(e, 1)); }
        else if (kind === "leap") { tgt = reach.reduce((m, b) => (b.hp > m.hp ? b : m)); h2(tgt, 3); }
        else if (kind === "fear") reach.forEach(e => { if (e.steady) return; if (e.boss) e.slowT = Math.round(2 * TPS * K); else { e.backT = Math.round(6 * K); e.blk = null; e.siege = null; } });
        else if (kind === "guard") reach.forEach(e => { h2(e, 1.2); if (e.hp > 0) e.slowT = Math.round(2 * TPS * K * (e.steady ? 0.5 : 1)); });
        else if (kind === "shield") { allies = near(p); allies.forEach(o => { o.blessT = 5 * TPS; o.bless = 0.4 * K; }); }
        else if (kind === "rally") { allies = near(p); allies.forEach(o => { o.hasteT = Math.round(5 * TPS * K); }); }
        else if (kind === "heal") {
            // 💚 mends the units and buildings near it (a quarter of their health), and a lost ❤️
            const mend = [];
            st.units.forEach(u => { if (!u.dead && u.hp < u.max && dist(u.pos, p) <= NEAR + 0.01) { u.hp = Math.min(u.max, u.hp + Math.round(u.max * 0.25 * K)); mend.push(["u", u.id, u.hp]); } });
            st.buildings.forEach(b => { if (!b.dead && b.hp < b.max && dist(b.pos, p) <= NEAR + 0.01) { b.hp = Math.min(b.max, b.hp + Math.round(b.max * 0.25 * K)); mend.push(["b", b.id, b.hp]); } });
            const back = Math.min(START_LIVES - st.lives, K > 1 ? 2 : 1);
            if (back > 0) { st.lives += back; st.healed += back; }
            extra = { lives: st.lives, mend, back: Math.max(0, back) }; allies = [];
        } else if (kind === "summon") {
            // 👻 a helper on the road in front of the enemy furthest along: it fights there for a while
            const at = target ? target.pos : p, c = f.c;
            const u = { id: st.nextId++, k: x.k, from: x.hero ? null : x.id, hero: false, summoned: true, slot: x.slot, pos: [at[0], at[1]], post: [at[0], at[1]], hp: Math.round(c.hp * 0.8), max: Math.round(c.hp * 0.8), def: c.def, dmg: 0, cd: 0, tgt: null, dead: false, until: st.tick + Math.round(SUMMON_LIFE * K), stay: true, dmgK: 0.8 };
            st.units.push(u); extra = [u.id, at[0], at[1]];
        }
        x.ab = abCd(f.c, f.asc);
        if (ev) ev.push(["skill", A.who.id, kind, tgt ? tgt.id : null, hits, extra, allies ? allies.map(o => o.id) : null, x.id]);
        return true;
    }
    function cast3(cat, st, id, ev) {
        if (st.phase !== "wave") throw new Error(over(st) ? "This level is over." : "Start the first wave first.");
        const x = bById(st, id) || uById(st, id); if (!x || (x.from != null && !x.hero)) throw new Error("No such unit.");
        if (x.ab > 0) throw new Error(`Not ready — ${Math.ceil(x.ab / TPS)} s`);
        const A = abilityFacts(cat, st, x);
        if (!A) throw new Error(x.dead ? "It's down — not now" : "None of its units out yet");
        if (ABILITIES[A.f.c.ability.kind].aim && !A.target) throw new Error("No enemy in reach yet");
        useAbility3(cat, st, x, ev, A); st.casts++;
        return x;
    }
    function spawnUnit(cat, st, b, f, ev, idx) {
        const n = st.units.filter(u => u.from === b.id && !u.summoned).length;
        const u = { id: st.nextId++, k: b.k, from: b.id, hero: false, slot: b.slot, pos: [b.pos[0], b.pos[1]], post: formAt(b.post || homeOf(st, b, cat), n), hp: f.unitHp, max: f.unitHp, def: f.c.def, dmg: 0, cd: 0, tgt: null, dead: false, stay: false, i: idx };
        st.units.push(u); b.made++;
        if (ev) ev.push(["spawnu", u.id, b.id, u.k]);
        return u;
    }
    // 👹 how a monster fights here (set the first time it's met)
    const armFoe = (e, st) => { if (e.atk == null) { const m = MONSTERS[e.k]; e.atk = monAtk(m, e.boss, e.mul, tuneOf(st)); e.acd = 0; e.blk = null; e.siege = null; } return e; };
    function foeHits(st, ev, e, x, isB) {
        if (e.acd > 0) return;
        e.acd = TPS;
        const def = isB ? 20 : (x.def || 20), dmg = Math.max(1, Math.round(e.atk * (isB ? tuneOf(st).siegeK * ((e.wreck || e.raid) && st.b >= 2 ? WRECK_K : 1) : 1) * 100 / (100 + def)));
        x.hp = Math.max(0, x.hp - dmg);
        if (ev) ev.push([isB ? "bhurt" : "hurt", e.id, x.id, dmg, x.hp]);
        // (🪓 a cleave: your other soldiers right by it too)
        if (!isB && e.cleave && x.pos) st.units.forEach(o => {
            if (o === x || o.dead || o.hp <= 0 || !o.pos || dist(o.pos, x.pos) > CLEAVE_R + 0.01) return;
            const d2 = Math.max(1, Math.round(e.atk * 100 / (100 + (o.def || 20))));
            o.hp = Math.max(0, o.hp - d2);
            if (ev) ev.push(["hurt", e.id, o.id, d2, o.hp]);
        });
    }
    function step3(cat, st, ev) {
        if (over(st) || st.phase === "build") return st;
        const T = ++st.tick, map = st.L.map;
        while (st.queue.length && st.queue[0].at <= T) {
            const q = st.queue.shift(), e = monster(st, q.k, q.boss, q.hp, q.w, 0, q.mul, q.r);
            armFoe(e, st);
            if (ev) ev.push(["spawn", e.id, e.k, e.boss, e.max]);
            if (!st.queue.length) st.spawnEnd = T;
        }
        // 🧙 their traits (as before)
        const mend = [];
        st.enemies.slice().forEach(e => {
            armFoe(e, st);
            if (e.hp <= 0) return;
            const m = MONSTERS[e.k];
            if (e.burrow) { if (e.burT > 0) { if (--e.burT === 0 && ev) ev.push(["burrow", e.id, false]); } else if (e.stunT <= 0 && --e.burCd <= 0) { e.burT = BURROW_FOR; e.burCd = BURROW_EVERY; e.blk = null; e.siege = null; if (ev) ev.push(["burrow", e.id, true]); } }
            if (e.healer && --e.healCd <= 0) {
                e.healCd = HEAL_EVERY;
                const nearE = st.enemies.filter(o => o !== e && o.hp > 0 && o.hp < o.max && o.pos && e.pos && dist(o.pos, e.pos) <= HEAL_R + 0.01);
                nearE.forEach(o => { o.hp = Math.min(o.max, o.hp + Math.round(o.max * HEAL_PART)); mend.push([o.id, o.hp]); });
                if (ev && nearE.length) ev.push(["heal", e.id, nearE.map(o => o.id)]);
            }
            if (e.summon && --e.sumCd <= 0) {
                e.sumCd = SUMMON_EVERY;
                const c = MONSTERS[m.summon], got = [];
                [-0.25, -0.45].forEach(dd => { const x = armFoe(monster(st, c.key, false, Math.max(20, Math.round(c.hp * e.mul)), e.w, Math.max(0, e.d + dd), e.mul, e.r), st); got.push(x.id); if (ev) ev.push(["spawn", x.id, x.k, false, x.max, e.id]); });
                if (ev) ev.push(["call", e.id, got]);
            }
            if (e.regen && T % TPS === 0 && e.hp < e.max) { e.hp = Math.min(e.max, e.hp + Math.max(1, Math.round(e.max * REGEN))); mend.push([e.id, e.hp]); }
        });
        if (ev && mend.length) ev.push(["mend", mend]);
        if (st.spawnEnd != null && st.nextAt == null && st.wave < st.L.waves.length) st.nextAt = st.spawnEnd + BREAK;
        // 🚶 the monsters: held by a unit in their way (they fight it), stopped at a building (they hit it), or on
        const alive = (id) => { const u = uById(st, id); return u && !u.dead ? u : null; };
        const B2 = st.b >= 2;
        st.enemies.forEach(e => {
            if (!e.off) e.pos = posAt(map, e.d, e.r);
            if (e.acd > 0) e.acd--;
            if (e.stunT > 0) { e.stunT--; return; }
            if (e.backT > 0) { e.backT--; if (!e.off) e.d = Math.max(0, e.d - 2.6 / TPS); return; } // (😱 off the road: it just stops)
            const rush = (e.charge && e.hp < e.max * 0.5 ? 1.6 : 1) * (e.enrage && e.hp < e.max * 0.4 ? 1.4 : 1), v = e.spd * rush * (e.slowT > 0 ? 0.6 : 1) / TPS;
            const walk = (p) => { const dx = p[0] - e.pos[0], dy = p[1] - e.pos[1], d = Math.hypot(dx, dy); if (d <= v) { e.pos = [p[0], p[1]]; return true; } e.pos = [e.pos[0] + dx * v / d, e.pos[1] + dy * v / d]; return false; };
            // 🎯 a raider: straight to the nearest building (soldiers don't stop it), then back to its road
            if (B2 && e.raid && !e.fly) {
                if (e.slowT > 0) e.slowT--;
                if (!e.off && e.d < onMapAt(map, e.r)) { e.d += v; return; } // (out of its portal first: on the map, then off the road)
                let b = e.siege != null ? bById(st, e.siege) : null;
                if (b && b.dead) { e.siege = null; b = null; }
                if (!b) { b = st.buildings.filter(x => !x.dead).sort((a, c) => dist(nearTile(a, e.pos), e.pos) - dist(nearTile(c, e.pos), e.pos) || a.id - c.id)[0] || null; if (b) e.siege = b.id; }
                if (b) {
                    const t = nearTile(b, e.pos);
                    if (dist(t, e.pos) <= RAID_R + 0.01) { if (!(e.burT > 0)) foeHits(st, ev, e, b, true); return; }
                    if (!e.off) { e.off = true; e.back = null; }
                    const dx = t[0] - e.pos[0], dy = t[1] - e.pos[1], d = Math.hypot(dx, dy), k = Math.max(0, d - RAID_R) / d;
                    walk([e.pos[0] + dx * k, e.pos[1] + dy * k]);
                    return;
                }
                if (e.off) { // (nothing left to smash: back to the road, where it's nearest ahead)
                    if (e.back == null) e.back = roadBack(map, e);
                    if (walk(posAt(map, e.back, e.r))) { e.off = false; e.d = e.back; e.back = null; }
                    return;
                }
                e.d += v; return;
            }
            if (e.burT > 0) { e.d += e.spd / TPS; return; }
            if (!e.fly && B2 && e.wreck) {
                // 🔨 a wrecker: a building near its spot on the road first; a soldier only if one hit it just now (and is in reach); else on it goes
                let b = e.siege != null ? bById(st, e.siege) : null;
                if (b && (b.dead || !b.tiles.some(t => dist(t, e.pos) <= WRECK_R + 0.6))) { e.siege = null; b = null; }
                if (!b) { b = st.buildings.filter(x => !x.dead && x.tiles.some(t => dist(t, e.pos) <= WRECK_R + 0.01)).sort((a, c) => a.id - c.id)[0] || null; if (b) e.siege = b.id; }
                if (b) { e.blk = null; foeHits(st, ev, e, b, true); return; }
                const u = e.aggro != null && st.tick - e.aggroT <= AGGRO_FOR ? alive(e.aggro) : null;
                if (u && dist(u.pos, e.pos) <= MON_REACH + 0.35) { e.blk = u.id; foeHits(st, ev, e, u, false); return; }
                e.blk = null;
            } else if (!e.fly) {
                let u = e.blk != null ? alive(e.blk) : null;
                if (u && dist(u.pos, e.pos) > MON_REACH + 0.35) { e.blk = null; u = null; }
                if (!u) { u = st.units.filter(x => !x.dead && dist(x.pos, e.pos) <= MON_REACH + 0.01).sort((a, b) => dist(a.pos, e.pos) - dist(b.pos, e.pos) || a.id - b.id)[0] || null; if (u) e.blk = u.id; }
                if (u) { foeHits(st, ev, e, u, false); return; }
                let b = e.siege != null ? bById(st, e.siege) : null;
                if (b && (b.dead || dist(b.pos, e.pos) > MON_BUILD_R + 0.6)) { e.siege = null; b = null; }
                if (!b) { b = st.buildings.filter(x => !x.dead && x.tiles.some(t => dist(t, e.pos) <= MON_BUILD_R + 0.01)).sort((a, c) => a.id - c.id)[0] || null; if (b) e.siege = b.id; }
                if (b) { foeHits(st, ev, e, b, true); return; }
            }
            e.d += v;
            if (e.slowT > 0) e.slowT--;
        });
        st.enemies.forEach(e => { if (!e.off) e.pos = posAt(map, e.d, e.r); });
        // 🏰 at the gate
        const out = st.enemies.filter(e => e.d >= e.len);
        out.forEach(e => { st.lives = Math.max(0, st.lives - e.cost); st.leaked++; if (ev) ev.push(["leak", e.id, e.cost, st.lives]); });
        if (out.length) st.enemies = st.enemies.filter(e => e.d < e.len);
        if (st.lives <= 0) { st.phase = "lost"; if (ev) ev.push(["over", false]); return st; }
        // 💀 units, heroes and buildings that fell
        st.units.filter(u => !u.dead && u.hp <= 0).forEach(u => {
            freeFoe(st, u);
            if (u.hero) { u.dead = true; u.back = HERO_BACK; u.tgt = null; if (ev) ev.push(["fall", u.id, true]); }
            else { u.dead = true; st.lost++; if (ev) ev.push(["fall", u.id, false]); }
        });
        st.units = st.units.filter(u => u.hero || !u.dead);
        st.buildings.filter(b => !b.dead && b.hp <= 0).forEach(b => {
            b.dead = true; b.hp = 0; dropUnitsOf(st, b, ev);
            st.enemies.forEach(e => { if (e.siege === b.id) e.siege = null; });
            if (ev) ev.push(["ruin", b.id]);
        });
        // 👻 helpers whose time is up
        const gone = st.units.filter(u => u.summoned && u.until <= T);
        if (gone.length) { gone.forEach(u => { freeFoe(st, u); if (ev) ev.push(["gone", u.id]); }); st.units = st.units.filter(u => !(u.summoned && u.until <= T)); }
        // 🛖 huts send their units; 🏹 machines shoot; abilities
        st.buildings.forEach(b => {
            if (b.blessT > 0) b.blessT--; if (b.hasteT > 0) b.hasteT--;
            if (b.dead) return;
            const f = hutFacts(cat, st, b);
            if (b.ab > 0) b.ab--;
            if (b.kind === "hut") {
                const mine = st.units.filter(u => u.from === b.id && !u.summoned).length;
                if (b.batch > 0 && mine < f.cap) { spawnUnit(cat, st, b, f, ev, mine); b.batch--; b.spawnT = f.spawn; }
                else if (mine < f.cap) { if (--b.spawnT <= 0) { spawnUnit(cat, st, b, f, ev, mine); b.spawnT = f.spawn; } }
                else { b.batch = 0; b.spawnT = f.spawn; }
            } else {
                if (b.cd > 0) b.cd--;
                const reach = inReach(st, b.pos, f.reach, f.air), target = firstOf(reach);
                if (target) b.face = target.id;
                if (b.auto && b.ab <= 0 && reach.length && useAbility3(cat, st, b, ev)) { /* (its ability instead) */ }
                else if (target && b.cd <= 0) {
                    hurt(st, ev, b, target, f.towerDmg, "a", null, "b" + b.id);
                    if (f.c.splash) inReach(st, target.pos, 0.8, f.air).forEach(e => { if (e !== target) hurt(st, ev, b, e, f.towerDmg * 0.5, "p", null, "b" + b.id); });
                    b.cd = f.period;
                }
                return;
            }
            if (b.auto && b.ab <= 0) { const A = abilityFacts(cat, st, b); if (A && A.reach.length && !(ABILITIES[A.f.c.ability.kind].aim && !A.target)) useAbility3(cat, st, b, ev, A); }
        });
        // ⚔️ the units and heroes: after the monster near them (furthest along), within LEASH of where they mean to be
        let gi = 0;
        const facts = new Map(), factsOf = (b, u) => { const key = b ? b.id : "s" + u.id; let f = facts.get(key); if (!f) { f = hutFacts(cat, st, b || { k: u.k, slot: u.slot, star: 1 }); facts.set(key, f); } return f; };
        const foes = st.enemies.filter(e => e.hp > 0 && e.pos && !(e.burT > 0));
        st.units.forEach(u => {
            if (u.hero) {
                if (u.blessT > 0) u.blessT--; if (u.hasteT > 0) u.hasteT--;
                if (u.dead) { if (--u.back <= 0) { u.dead = false; const f0 = heroFacts(cat, st, u); u.hp = u.max = f0.max; u.pos = [u.post[0], u.post[1]]; if (ev) ev.push(["up-again", u.id]); } return; }
                if (u.ab > 0) u.ab--;
            }
            if (u.dead) return;
            const b = u.from != null ? bById(st, u.from) : null;
            const f = u.hero ? heroFacts(cat, st, u) : factsOf(b, u);
            const dmg = u.hero ? f.towerDmg : f.unitDmg * (u.dmgK || 1);
            if (u.cd > 0) u.cd--;
            const post = postOf(st, u, u.hero ? 0 : gi++);
            let t = u.tgt != null ? st.enemies.find(e => e.id === u.tgt && e.hp > 0 && !(e.burT > 0) && (f.air || !e.fly)) : null;
            if (t && dist(t.pos, post) > LEASH + 0.5) t = null;
            if (!t) {
                const seen = foes.filter(e => e.hp > 0 && (f.air || !e.fly) && dist(e.pos, u.pos) <= f.reach + AGGRO && dist(e.pos, post) <= LEASH);
                t = f.melee ? seen.filter(e => e.blk == null || e.blk === u.id).sort((a, c) => dist(a.pos, u.pos) - dist(c.pos, u.pos) || a.id - c.id)[0] || seen.sort((a, c) => dist(a.pos, u.pos) - dist(c.pos, u.pos) || a.id - c.id)[0] || null : firstOf(seen);
            }
            u.tgt = t ? t.id : null;
            const goTo = (p, stopAt) => { const dx = p[0] - u.pos[0], dy = p[1] - u.pos[1], d = Math.hypot(dx, dy), v = f.spd / TPS; if (d <= stopAt) return; if (d - stopAt <= v) { const k = (d - stopAt) / d; u.pos = [u.pos[0] + dx * k, u.pos[1] + dy * k]; } else u.pos = [u.pos[0] + dx / d * v, u.pos[1] + dy / d * v]; };
            if (t) {
                const d = dist(t.pos, u.pos);
                if (d <= f.reach + 0.01) {
                    if (f.melee && t.blk == null && !t.fly && !(t.wreck && st.b >= 2) && !(t.raid && st.b >= 2)) t.blk = u.id;
                    if (u.cd <= 0) { hurt(st, ev, b || u, t, dmg, "a", null, u.id); u.cd = f.period; if (t.wreck && f.melee) { t.aggro = u.id; t.aggroT = st.tick; } }
                } else goTo(t.pos, f.reach * 0.9);
            } else goTo(post, 0.02);
            if (u.hero && u.auto && u.ab <= 0) { const A = abilityFacts(cat, st, u); if (A && A.reach.length && !(ABILITIES[A.f.c.ability.kind].aim && !A.target)) useAbility3(cat, st, u, ev, A); }
        });
        // 💀 the fallen monsters (as before: ♻️ rises, 🫧 splits, 💎 drops)
        const dead = st.enemies.filter(e => e.hp <= 0);
        dead.forEach(e => {
            if (e.revive && !e.revived) {
                e.revived = true; e.hp = Math.max(1, Math.round(e.max * REVIVE_PART)); e.stunT = Math.round(1.5 * TPS); e.blk = null; e.siege = null;
                if (ev) ev.push(["revive", e.id, e.hp]);
                return;
            }
            st.gold += e.gold; st.kills++; if (e.boss) st.bosses++;
            st.killsBy[e.k] = (st.killsBy[e.k] || 0) + 1;
            if (ev) ev.push(["die", e.id, e.gold]);
            const m = MONSTERS[e.k];
            if (m.split) [-SPLIT_GAP, SPLIT_GAP].forEach(dd => { const c = MONSTERS[m.split], x = armFoe(monster(st, c.key, false, Math.max(20, Math.round(c.hp * e.mul)), e.w, Math.max(0, Math.min(e.len - 0.05, e.d + dd)), e.mul, e.r), st); if (ev) ev.push(["spawn", x.id, x.k, false, x.max, e.id]); });
            dropFrom(st, e, ev);
        });
        if (dead.length) { st.enemies = st.enemies.filter(e => e.hp > 0); st.units.forEach(u => { if (u.tgt != null && !st.enemies.some(e => e.id === u.tgt)) u.tgt = null; }); }
        if (st.drops.length && st.drops.some(x => x.until <= T)) { st.drops.filter(x => x.until <= T).forEach(x => { if (ev) ev.push(["undrop", x.id]); }); st.drops = st.drops.filter(x => x.until > T); }
        while (st.paid < st.wave && (st.paid + 1 < st.wave || !st.queue.length) && !st.enemies.some(e => e.w === st.paid + 1)) {
            st.paid++; const pay = waveBonus(st.paid); st.gold += pay;
            if (ev) ev.push(["cleared", st.paid, pay]);
        }
        if (st.paid >= st.L.waves.length) { st.phase = "won"; if (ev) ev.push(["over", true]); return st; }
        if (!st.queue.length && !st.enemies.length && st.clearAt == null) { st.clearAt = T; st.nextAt = Math.min(st.nextAt == null ? Infinity : st.nextAt, T + CLEAR_BREAK); }
        if (st.nextAt != null && T >= st.nextAt && !st.queue.length) startWave(st, ev);
        return st;
    }
    function input3(cat, st, m, ev) {
        const a = m[2], b = m[3];
        switch (m[1]) {
            case "build": return build3(cat, st, a, b | 0, ev);
            case "up": return upgrade3(cat, st, a | 0, ev);
            case "fix": return fix3(cat, st, a | 0, ev);
            case "sell": return sell3(cat, st, a | 0, ev);
            case "call": return callWave(st, ev);
            case "cast": return cast3(cat, st, a | 0, ev);
            case "mode": return setMode3(st, a | 0, b === true);
            case "auto": return setAuto3(st, a === true);
            case "grab": return grab(st, a | 0, ev);
            case "go": return go3(cat, st, a | 0, b, ev);
            case "grp": return pick3(cat, st, a, ev);
            case "mv": return move3(cat, st, a, ev);
            case "gather": return gather3(cat, st, a | 0, b === true, ev);
            default: throw new Error("Unknown move.");
        }
    }
    // 🤖 the campaign bot, Gatekeepers 2: huts on the green tiles that see the most road (near the gate first), the
    // heroes on the road, upgrades, repairs
    const COVER = new WeakMap();
    function coverOf(map, cc, rr, melee) {
        let m = COVER.get(map); if (!m) { m = new Map(); COVER.set(map, m); }
        const key = cc + "," + rr + (melee ? "m" : "r");
        if (m.has(key)) return m.get(key);
        let cover = 0;
        (map.roads || [map]).forEach((R, ri) => { for (let d = 0; d < R.length; d += 0.5) { const q = posAt(map, d, ri); if (dist(q, [cc, rr]) <= (melee ? 1.6 : 2.5)) cover += 1 + d / R.length; } });
        m.set(key, cover);
        return cover;
    }
    function autoPlay3(cat, st, opts, rec) {
        const map = st.L.map, o = opts || {}, log = (m) => { if (rec) rec.push([st.tick, ...m]); };
        if (over(st)) return;
        if (o.grab) st.drops.slice().forEach(x => { grab(st, x.id); log(["grab", x.id]); });
        const tryMove = (m) => { try { input3(cat, st, [st.tick, ...m]); log(m); return true; } catch (e) { return false; } };
        st.buildings.filter(b => b.dead || b.hp < b.max * 0.5).forEach(b => { if (st.gold >= repairCost(b)) tryMove(["fix", b.id]); });
        st.squad.forEach((s, i) => {
            if (cat[s.k].type !== "hero" || st.units.some(u => u.hero && u.slot === i)) return;
            const p = posAt(map, map.length * 0.62); tryMove(["build", packSpot(p[0], p[1]), i]);
        });
        const want = o.huts || 6;
        for (let guard = 0; guard < 12; guard++) {
            const slots = st.squad.map((s, i) => i).filter(i => cat[st.squad[i].k].type !== "hero").sort((a, b) => placeCost(cat[st.squad[a].k]) - placeCost(cat[st.squad[b].k]));
            if (slots.length && st.buildings.length < want && !o.noPlace) {
                const i = slots[st.buildings.length % slots.length], c = cat[st.squad[i].k];
                if (st.gold < placeCost(c)) break;
                let best = null;
                const melee = c.attack === "Melee";
                for (let cc = 0; cc < map.cols; cc++) for (let rr = 0; rr < map.rows; rr++) {
                    if (!canBuild(cat, st, cc, rr, c.key)) continue;
                    // (🏹 one tile back from the road — the monsters walk by; ⚔️ melee right beside it)
                    const beside = map.tiles.some(q => Math.abs(q[0] - cc) + Math.abs(q[1] - rr) === 1);
                    // (how much of the way in it covers — the stretch near the gate counts more; roads that join: each)
                    const cover = coverOf(map, cc, rr, melee);
                    const sc = cover * 10 - st.buildings.filter(b => dist(b.pos, [cc, rr]) < 1.5).length * 8 - (!melee && beside ? 40 : 0) - (melee && !beside ? 40 : 0);
                    if (!best || sc > best.sc) best = { cc, rr, sc };
                }
                if (best && tryMove(["build", packSpot(best.cc, best.rr), i])) continue;
                break;
            }
            if (o.noUpgrade) break;
            const up = st.buildings.concat(st.units.filter(u => u.hero)).filter(x => x.star < 3 && !x.dead).sort((a, b) => upgradeCost(cat[a.k], a.star) - upgradeCost(cat[b.k], b.star))[0];
            if (up && st.gold >= upgradeCost(cat[up.k], up.star)) { if (tryMove(["up", up.id])) continue; }
            break;
        }
    }
    function simulate3(cat, id, squad, opts) {
        const o = opts || {}, st = newGame3(cat, id, squad, o), rec = [];
        if (o.manual) { setAuto3(st, false); rec.push([0, "auto", false]); }
        autoPlay3(cat, st, o, rec);
        callWave(st); rec.push([0, "call"]);
        for (let i = 0; i < MAX_TICKS && !over(st); i++) {
            if (o.manual) st.buildings.concat(st.units.filter(u => u.hero)).forEach(x => { if (x.ab <= 0) { try { cast3(cat, st, x.id); rec.push([st.tick, "cast", x.id]); } catch (e) { } } });
            step3(cat, st);
            if (!o.idle && st.tick % TPS === 0) autoPlay3(cat, st, o, rec);
        }
        return { won: st.phase === "won", stars: starsFor(st), lives: st.lives, st, log: rec };
    }

    /* ---------------- your account: units, crowns, stones, stars ---------------- */
    const STARTERS = ["swordmasterHero", "undeadGunner", "undeadWarrior"];   // pick 1 (rare heroes)
    const START_TROOPS = ["archer", "undeadJavelin", "infantry"];
    const START_CROWNS = 200;
    // 🎁 a unit for clearing a stage the first time (stages 1–10, then every 5th, to 60)
    const DROPS = { 1: "mageStudent", 2: "bomber", 3: "general", 4: "catapult", 5: "undeadMage", 6: "clericHero", 7: "ironGuards", 8: "magicArcher", 9: "pyrotechnician", 10: "fireMage", 15: "drunkTank", 20: "hunter", 25: "dragonRider", 30: "elevateArcher", 35: "iceMage", 40: "phoenix", 45: "lordInquisitor", 50: "demonMage", 55: "stoneGolem", 60: "elevateTank" };
    // what a stage pays (before ★): 👑 and each squad unit's XP
    const stagePay = (n) => ({ crowns: 40 + 16 * n, xp: 50 + 12 * n });
    const STAR_PAY = [0.25, 0.7, 0.85, 1];       // a defeat (0) … ★★★
    const firstBonus = (n) => 100 + 25 * n;
    const FODDER = ["archer", "infantry", "undeadInfantry", "undeadJavelin", "golemInfantry", "mageStudent", "catapult", "assasin", "butcher", "imp", "gravedigger"];

    function newAccount() { return { v: VERSION, starter: null, crowns: 0, stones: 0, units: [], nextUid: 1, stars: {}, daily: null, squad: [], match: null, stats: { matches: 0, wins: 0, three: 0, kills: 0, bosses: 0, dailyWins: 0, chests: 0, drops: 0 }, q: { d: null, w: null }, chests: [], nextCid: 1, dust: null, winDay: null, codex: {}, ach: {}, picked: null, shop: null }; }
    // an account from the database (anything missing or broken: as new)
    function cleanAccount(p) {
        const a = newAccount();
        if (!p || typeof p !== "object") return a;
        a.starter = typeof p.starter === "string" ? p.starter : null;
        a.crowns = Math.max(0, Math.floor(Number(p.crowns) || 0)); a.stones = Math.max(0, Math.floor(Number(p.stones) || 0));
        a.units = Array.isArray(p.units) ? p.units.filter(u => u && typeof u.id === "string" && typeof u.k === "string").map(u => ({ id: u.id, k: u.k, lv: Math.max(1, Math.min(MAX_LV, u.lv | 0 || 1)), xp: Math.max(0, Math.floor(Number(u.xp) || 0)), asc: Math.max(0, Math.min(AWAKENED, u.asc | 0)) })) : [];
        a.nextUid = Math.max(1, p.nextUid | 0, ...a.units.map(u => (parseInt(u.id.slice(1), 10) || 0) + 1));
        a.stars = {}; if (p.stars && typeof p.stars === "object") Object.keys(p.stars).forEach(k => { const n = Number(k), s = p.stars[k] | 0; if (n >= 1 && n <= STAGES.length && s > 0) a.stars[n] = Math.min(3, s); });
        a.daily = p.daily && typeof p.daily.day === "string" ? { day: p.daily.day, stars: Math.min(3, p.daily.stars | 0), paid: p.daily.paid === true } : null;
        a.squad = Array.isArray(p.squad) ? p.squad.filter(id => a.units.some(u => u.id === id)).slice(0, SQUAD) : [];
        a.match = p.match && typeof p.match.id === "string" ? p.match : null;
        const statKeys = Object.keys(a.stats); a.stats = {}; statKeys.forEach(k => { a.stats[k] = Math.max(0, Math.floor(Number(p.stats && p.stats[k]) || 0)); });
        a.codex = {}; if (p.codex && typeof p.codex === "object") MON_KEYS.forEach(k => { const n = Math.floor(Number(p.codex[k]) || 0); if (n > 0) a.codex[k] = n; });
        a.ach = {}; if (p.ach && typeof p.ach === "object") ACHIEVEMENTS.forEach(x => { const t = Math.max(0, Math.min(x.goals.length, p.ach[x.k] | 0)); if (t) a.ach[x.k] = t; });
        a.picked = p.picked && typeof p.picked.day === "string" ? { day: p.picked.day, stardust: Math.max(0, p.picked.stardust | 0), hearts: Math.max(0, p.picked.hearts | 0), tokens: Math.max(0, p.picked.tokens | 0) } : null;
        a.shop = p.shop && typeof p.shop.day === "string" ? { day: p.shop.day, bought: [...Array(SHOP_SIZE).keys()].map(i => Array.isArray(p.shop.bought) && p.shop.bought[i] === true), gift: p.shop.gift === true } : null;
        a.q = { d: cleanQ(p.q && p.q.d), w: cleanQ(p.q && p.q.w) };
        a.chests = Array.isArray(p.chests) ? p.chests.filter(c => c && typeof c.id === "string" && Object.prototype.hasOwnProperty.call(CHESTS, c.t)).slice(0, MAX_CHESTS).map(c => ({ id: c.id, t: c.t })) : [];
        a.nextCid = Math.max(1, p.nextCid | 0, ...a.chests.map(c => (parseInt(c.id.slice(1), 10) || 0) + 1));
        a.dust = p.dust && typeof p.dust.day === "string" ? { day: p.dust.day, n: Math.max(0, Math.min(DUST_CHESTS, p.dust.n | 0)) } : null;
        a.winDay = typeof p.winDay === "string" ? p.winDay : null;
        return a;
    }
    function addUnit(p, k) { const u = { id: "u" + p.nextUid++, k, lv: 1, xp: 0, asc: 0 }; p.units.push(u); return u; }
    const unitOf = (p, id) => { const u = p.units.find(x => x.id === id); if (!u) throw new Error("You don't have that unit."); return u; };
    const stageOpen = (p, n) => n === 1 || (p.stars[n - 1] | 0) > 0;
    const totalStars = (p) => Object.values(p.stars).reduce((s, x) => s + (x | 0), 0);
    // 🧙 your first hero (and the 3 troops everyone starts with)
    function pickStarter(cat, p, k) {
        if (p.starter) throw new Error("You've picked your hero already.");
        if (!STARTERS.includes(k) || !cat[k]) throw new Error("Pick one of the three heroes.");
        p.starter = k;
        addUnit(p, k); START_TROOPS.forEach(t => { if (cat[t]) addUnit(p, t); });
        p.crowns += START_CROWNS;
        p.squad = p.units.map(u => u.id);
        return p;
    }
    // ⬆ levels (n at most): each needs its XP, and costs 👑; it stops at the unit's cap
    function canLevel(p, u) {
        if (u.lv >= capOf(u.asc)) return u.lv >= MAX_LV ? "It's at the top level." : `It's at level ${u.lv} — break through to go higher.`;
        if (u.xp < xpNeed(u.lv)) return `It needs ${(xpNeed(u.lv) - u.xp).toLocaleString("en-US")} more XP — play a match with it (or merge a unit into it).`;
        if (p.crowns < levelCost(u.lv)) return `Not enough 👑 (it costs ${levelCost(u.lv).toLocaleString("en-US")}).`;
        return null;
    }
    function levelUp(p, id, n) {
        const u = unitOf(p, id), want = Math.max(1, Math.min(MAX_LV, n | 0 || 1));
        const why = canLevel(p, u); if (why) throw new Error(why);
        let done = 0, spent = 0;
        while (done < want && !canLevel(p, u)) { const c = levelCost(u.lv); p.crowns -= c; spent += c; u.xp -= xpNeed(u.lv); u.lv++; done++; }
        bump(p, "level", done); bump(p, "spend", spent);
        return { unit: u, levels: done, crowns: spent };
    }
    // ✴️ a breakthrough: at its cap, for gatestones and 👑 — a ★ (and a perk)
    function canAscend(p, u) {
        if (u.asc >= AWAKENED) return "It's awakened already.";
        if (u.lv < capOf(u.asc)) return `Reach level ${capOf(u.asc)} first.`;
        const c = ASCEND[u.asc];
        if (p.stones < c.stones) return `Not enough ✴️ gatestones (it needs ${c.stones}).`;
        if (p.crowns < c.crowns) return `Not enough 👑 (it needs ${c.crowns.toLocaleString("en-US")}).`;
        return null;
    }
    function ascend(p, id) {
        const u = unitOf(p, id), why = canAscend(p, u); if (why) throw new Error(why);
        const c = ASCEND[u.asc]; p.stones -= c.stones; p.crowns -= c.crowns; u.asc++;
        bump(p, "spend", c.crowns);
        return u;
    }
    // 🔥 merging others into one: they're gone, it gets their XP
    function merge(cat, p, id, fodder) {
        const u = unitOf(p, id), ids = Array.from(new Set(Array.isArray(fodder) ? fodder : []));
        if (!ids.length) throw new Error("Pick a unit to merge into it.");
        if (ids.includes(id)) throw new Error("A unit can't be merged into itself.");
        const list = ids.map(f => unitOf(p, f));
        if (p.units.length - list.length < 1) throw new Error("Keep at least one unit.");
        const xp = list.reduce((s, f) => s + mergeXp(cat, f), 0);
        p.units = p.units.filter(x => !ids.includes(x.id));
        p.squad = p.squad.filter(x => !ids.includes(x));
        u.xp += xp;
        return { unit: u, xp, gone: ids.length };
    }
    // ⚔️ a match: on an open stage (or today's map), with 1–6 of your units (as they are now)
    function startMatch(cat, p, levelId, squadIds, now, matchId) {
        if (!p.starter) throw new Error("Pick your hero first.");
        if (isDaily(levelId)) { if (levelId !== "d:" + sgDay(now)) throw new Error("That's not today's map."); }
        else { levelInfo(levelId); if (!stageOpen(p, Number(levelId))) throw new Error(`Clear stage ${Number(levelId) - 1} first.`); }
        const ids = Array.from(new Set(Array.isArray(squadIds) ? squadIds : []));
        if (!ids.length || ids.length > SQUAD) throw new Error(`Pick 1–${SQUAD} units for your squad.`);
        const units = ids.map(id => unitOf(p, id));
        if (new Set(units.map(u => u.k)).size !== units.length) throw new Error("A unit can only be in the squad once.");
        p.match = { id: matchId, v: V3, b: RULES, level: isDaily(levelId) ? levelId : Number(levelId), squad: units.map(u => ({ id: u.id, k: u.k, lv: u.lv, asc: u.asc })), at: now, allow: dropsLeft(p, now) };
        p.squad = ids;
        return p.match;
    }
    // 🏳️ leaving a match: nothing paid
    function quitMatch(p, matchId) {
        if (!p.match || p.match.id !== matchId) throw new Error("This match is over.");
        p.match = null;
        p.stats.matches++;
        return p;
    }
    // 🎁 what a match pays: by ★ (a defeat: a little), the first clear more (and its unit); today's map once a day
    function rewardsFor(p, m, won, stars, rnd, now) {
        const daily = isDaily(m.level), n = daily ? DAILY_LIKE : m.level, base = stagePay(n), k = won ? STAR_PAY[stars] : STAR_PAY[0];
        const out = { crowns: Math.round(base.crowns * k), xp: Math.round(base.xp * k), stones: 0, units: [], first: false, dailyPaid: false };
        if (daily) {
            const today = sgDay(now), d = p.daily && p.daily.day === today ? p.daily : null;
            if (won && !(d && d.paid)) { out.crowns += 300; out.stones += 5; out.xp = Math.round(out.xp * 1.5); out.dailyPaid = true; }
            else if (d && d.paid) { out.crowns = Math.round(out.crowns * 0.3); out.xp = Math.round(out.xp * 0.5); }
        } else if (won) {
            const before = p.stars[n] | 0;
            if (!before) { out.first = true; out.crowns += firstBonus(n); if (DROPS[n]) out.units.push(DROPS[n]); }
            if (stars > before) out.stones += 2 * (stars - before);
            if (stars === 3) out.stones += 1 + Math.floor(n / 6);
            if (before && stars === 3 && (rnd || Math.random)() < 0.06) out.units.push(FODDER[Math.floor((rnd || Math.random)() * FODDER.length)]);
        }
        // 🧰 a chest for a win: today's map (the paid win) and a first clear a 🥈 (every 10th stage a 🥇); your first win
        // of the day a 🪵 for sure — after that, sometimes (★★★ more often)
        out.chest = null;
        if (won) {
            if (out.dailyPaid) out.chest = "silver";
            else if (out.first) out.chest = n % PER_LAND === 0 ? "gold" : "silver";
            else if (p.winDay !== sgDay(now) || (rnd || Math.random)() < (stars === 3 ? WOOD_3 : WOOD_WIN)) out.chest = "wood";
        }
        return out;
    }
    // the match's end: played again here from its moves — that's the result — then paid
    // (opts.anyTime: 🧪 practice on this device — no check on how long it took)
    function finishMatch(cat, p, matchId, log, now, rnd, opts) {
        const m = p.match;
        if (!m || m.id !== matchId) throw new Error("This match is over.");
        const st = replay(cat, m.level, m.squad, log, { salt: m.id, allow: m.allow, v: m.v, b: m.b });
        if (!(opts && opts.anyTime) && now - m.at < st.tick / TPS / MAX_SPEED * 1000 * 0.85) throw new Error("That was quicker than the match can be played — play it through.");
        const won = st.phase === "won", stars = starsFor(st), out = rewardsFor(p, m, won, stars, rnd, now);
        p.match = null;
        p.crowns += out.crowns; p.stones += out.stones;
        const ups = [];
        m.squad.forEach(s => { const u = p.units.find(x => x.id === s.id); if (u) { u.xp += out.xp; if (!canLevel(p, u)) ups.push(u.id); } });
        out.newUnits = out.units.filter(k => cat[k]).map(k => gainUnit(cat, p, k));
        // 💎 what you picked up: 👑 ✴️ here; ✨ 💗 🪙 (the server pays them) — never past today's cap
        const today = sgDay(now);
        if (!p.picked || p.picked.day !== today) p.picked = { day: today, stardust: 0, hearts: 0, tokens: 0 };
        out.drops = {}; out.site = {};
        Object.keys(st.got).forEach(k => {
            let n = st.got[k] | 0;
            if (DROP_SITE.includes(k)) { n = Math.max(0, Math.min(n, DROP_CAPS[k] - p.picked[k])); p.picked[k] += n; if (n) out.site[k] = n; }
            else if (k === "crowns") p.crowns += n; else if (k === "stones") p.stones += n; else n = 0;
            if (n) out.drops[k] = n;
        });
        p.stats.kills += st.kills; p.stats.bosses += st.bosses; p.stats.drops += st.grabs;
        Object.keys(st.killsBy).forEach(k => { if (isMonster(k)) p.codex[k] = (p.codex[k] || 0) + st.killsBy[k]; });
        if (isDaily(m.level)) { const day = m.level.slice(2), d = p.daily && p.daily.day === day ? p.daily : { day, stars: 0, paid: false }; p.daily = { day, stars: Math.max(d.stars, stars), paid: d.paid || out.dailyPaid }; }
        if (out.dailyPaid) p.stats.dailyWins++;
        else if (won) p.stars[m.level] = Math.max(p.stars[m.level] | 0, stars);
        p.stats.matches++; if (won) p.stats.wins++; if (stars === 3) p.stats.three++;
        out.chestGot = out.chest ? addChest(p, out.chest) : null; out.chestFull = !!out.chest && !out.chestGot;
        if (won) p.winDay = sgDay(now);
        // 📜 what the missions count
        const done = [].concat(bump(p, "play", 1), bump(p, "win", won ? 1 : 0), bump(p, "three", stars === 3 ? 1 : 0), bump(p, "kills", st.kills), bump(p, "boss", st.bosses),
            bump(p, "daily", out.dailyPaid ? 1 : 0), bump(p, "cast", st.casts), bump(p, "upgrade", st.ups));
        return { won, stars, lives: st.lives, kills: st.kills, wave: st.wave, waves: st.L.waves.length, tick: st.tick, rewards: out, ready: ups, missions: done, site: out.site };
    }
    // what the page is told about a finished match
    const resultView = (r) => ({
        result: { won: r.won, stars: r.stars, lives: r.lives, kills: r.kills, wave: r.wave, waves: r.waves },
        rewards: { crowns: r.rewards.crowns, stones: r.rewards.stones, xp: r.rewards.xp, first: r.rewards.first, dailyPaid: r.rewards.dailyPaid, units: r.rewards.newUnits.map(unitView),
            chest: r.rewards.chestGot ? { id: r.rewards.chestGot.id, t: r.rewards.chestGot.t } : null, chestFull: r.rewards.chestFull, drops: r.rewards.drops || {} },
        ready: r.ready, missions: r.missions || []
    });
    // about the level a stage suggests for your squad (what the campaign bot had, a little rounded)
    const suggestedLevel = (n) => (isDaily(n) ? suggestedLevel(DAILY_LIKE) : n <= 12 ? n : n <= 30 ? Math.round(12 + (n - 12) * 2.2) : Math.min(MAX_LV, Math.round(52 + (n - 30) * SUGG_STEP)));
    // what the page is shown (the match in progress: its level and squad, not its moves)
    const view = (p) => ({ v: VERSION, starter: p.starter, crowns: p.crowns, stones: p.stones, units: p.units, stars: p.stars, daily: p.daily, squad: p.squad, match: p.match, stats: p.stats, q: p.q, chests: p.chests, dust: p.dust, codex: p.codex, ach: p.ach, picked: p.picked, shop: p.shop });

    /* ---------------- 📜 daily and weekly missions ---------------- */
    // what they count: matches played / won / won with ★★★, enemies and 👹 bosses defeated, today's map won, levels
    // bought, abilities used by hand (✋), units upgraded in matches (▲), chests opened, 👑 spent
    const fmtN = (n) => Number(n).toLocaleString("en-US");
    const MISSIONS = {
        play: { icon: "⚔️", text: (n) => (n === 1 ? "Play a match" : `Play ${n} matches`) },
        win: { icon: "🏆", text: (n) => (n === 1 ? "Win a match" : `Win ${n} matches`) },
        three: { icon: "⭐", text: (n) => (n === 1 ? "Win a match with ★★★" : `Win ${n} matches with ★★★`) },
        kills: { icon: "💀", text: (n) => `Defeat ${fmtN(n)} enemies` },
        boss: { icon: "👹", text: (n) => (n === 1 ? "Defeat a boss" : `Defeat ${n} bosses`) },
        daily: { icon: "📅", text: (n) => (n === 1 ? "Win today's map" : `Win the day's map on ${n} days`) },
        level: { icon: "⬆", text: (n) => `Level your units up ${n} times` },
        cast: { icon: "✋", text: (n) => `Use abilities yourself ${n} times` },
        upgrade: { icon: "▲", text: (n) => `Upgrade units ${n} times in matches` },
        chest: { icon: "🧰", text: (n) => (n === 1 ? "Open a chest" : `Open ${n} chests`) },
        spend: { icon: "👑", text: (n) => `Spend ${fmtN(n)} crowns` }
    };
    const MISSION_COUNT = 5;
    const DAILY_FIRST = ["play", 3];        // (every day: play 3 — then 4 of these)
    const DAILY_POOL = [["win", 2], ["three", 1], ["kills", 200], ["boss", 2], ["daily", 1], ["level", 4], ["cast", 8], ["upgrade", 6], ["chest", 1]];
    const WEEKLY_POOL = [["win", 12], ["three", 6], ["kills", 1500], ["boss", 10], ["daily", 3], ["level", 25], ["cast", 50], ["upgrade", 40], ["chest", 6], ["spend", 5000]];
    // 🎁 what they pay — in the game, and on the site: 🪙 tokens, ✨ stardust, 💗 hearts, 🧰 free draws
    const DAILY_ALL_PAY = { chest: "gold", tokens: 2, stardust: 100, hearts: 2 };
    const WEEKLY_MISSION_PAY = { chest: "silver", stardust: 150 };
    const WEEKLY_ALL_PAY = { chest: "royal", tokens: 8, stardust: 300, hearts: 5, draws: 1 };
    const SITE = ["tokens", "stardust", "hearts", "draws", "tickets"]; // (🎟️ tickets: weekly giveaway tickets — only from a chest's 🍀 luck)
    // a daily mission: 👑, ✴️ and XP for your squad (more as you get further) + ✨ 30
    const bestStage = (p) => Math.max(1, ...Object.keys(p.stars).map(Number).filter(n => (p.stars[n] | 0) > 0));
    const dailyMissionPay = (p) => { const b = bestStage(p); return { crowns: 100 + 10 * b, stones: 1, xp: Math.round(stagePay(b).xp / 2), stardust: 30 }; };
    // the week (from Monday, in Singapore): "2026-12-14"
    function sgWeek(ms) { const d = new Date(sgDay(ms) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
    // the day's (or the week's) missions — the same for everyone: [{ k, n }] × 5
    function missionsFor(kind, key) {
        const r = rng("missions:" + kind + ":" + key), pool = (kind === "w" ? WEEKLY_POOL : DAILY_POOL).slice(), out = kind === "w" ? [] : [DAILY_FIRST];
        while (out.length < MISSION_COUNT && pool.length) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
        return out.map(([k, n]) => ({ k, n }));
    }
    const blankQ = (key) => ({ key, p: [0, 0, 0, 0, 0], c: [false, false, false, false, false], all: false });
    function cleanQ(q) {
        if (!q || typeof q.key !== "string") return null;
        const n5 = (a, f) => [0, 1, 2, 3, 4].map(i => f(Array.isArray(a) ? a[i] : null));
        return { key: q.key, p: n5(q.p, x => Math.max(0, Math.floor(Number(x) || 0))), c: n5(q.c, x => x === true), all: q.all === true };
    }
    // a new day (or week): its own missions, from nothing
    function rollQuests(p, now) {
        const d = sgDay(now), w = sgWeek(now);
        if (!p.q) p.q = { d: null, w: null };
        if (!p.q.d || p.q.d.key !== d) p.q.d = blankQ(d);
        if (!p.q.w || p.q.w.key !== w) p.q.w = blankQ(w);
        return p;
    }
    // something the missions count was done n times: their progress (the ones it finished: listed)
    function bump(p, k, n) {
        const done = [];
        if (!(n > 0) || !p.q) return done;
        ["d", "w"].forEach(kind => {
            const Q = p.q[kind]; if (!Q) return;
            missionsFor(kind, Q.key).forEach((m, i) => {
                if (m.k !== k || Q.p[i] >= m.n) return;
                Q.p[i] = Math.min(m.n, Q.p[i] + n);
                if (Q.p[i] >= m.n) done.push({ kind, i, k: m.k, n: m.n });
            });
        });
        return done;
    }
    // what a reward adds: 👑, ✴️, XP (your squad's units), a chest; the site's currencies are listed (the server pays them)
    function grant(p, pay) {
        if (pay.chest && p.chests.length >= MAX_CHESTS) throw new Error(`Your chests are full (${MAX_CHESTS}) — open some first.`);
        const out = { crowns: pay.crowns | 0, stones: pay.stones | 0, xp: pay.xp | 0, chest: pay.chest ? addChest(p, pay.chest) : null, site: {} };
        p.crowns += out.crowns; p.stones += out.stones;
        if (out.xp) p.squad.forEach(id => { const u = p.units.find(x => x.id === id); if (u) u.xp += out.xp; });
        SITE.forEach(k => { if (pay[k] > 0) out.site[k] = pay[k]; });
        return out;
    }
    // 🎁 a finished mission's reward (i: 0–4), or the chest for all five (i: "all") — each once
    function claimMission(p, kind, i, now) {
        if (kind !== "d" && kind !== "w") throw new Error("No such mission.");
        rollQuests(p, now);
        const Q = p.q[kind], list = missionsFor(kind, Q.key);
        if (i === "all") {
            if (Q.all) throw new Error("You've opened it already.");
            if (!Q.c.every(Boolean)) throw new Error(`Claim all ${MISSION_COUNT} missions first.`);
            const out = grant(p, kind === "d" ? DAILY_ALL_PAY : WEEKLY_ALL_PAY);
            Q.all = true;
            return out;
        }
        const n = typeof i === "number" ? i : NaN;
        if (!(Number.isInteger(n) && n >= 0 && n < list.length)) throw new Error("No such mission.");
        if (Q.c[n]) throw new Error("You've claimed it already.");
        if (Q.p[n] < list[n].n) throw new Error("Not done yet.");
        const out = grant(p, kind === "d" ? dailyMissionPay(p) : WEEKLY_MISSION_PAY);
        Q.c[n] = true;
        return out;
    }

    /* ---------------- 🧰 chests ---------------- */
    // 👑 (more the further you are), ✴️, sometimes a unit (by rarity); the first 3 opened each day: ✨ 20–50 too
    const CHESTS = {
        wood: { icon: "🪵", name: "Wooden chest", crowns: [60, 8], stones: [0, 2], unit: 0.1, pool: [["common", 1]] },
        silver: { icon: "🥈", name: "Silver chest", crowns: [150, 20], stones: [2, 4], unit: 0.4, pool: [["common", 0.55], ["rare", 0.45]] },
        gold: { icon: "🥇", name: "Golden chest", crowns: [300, 40], stones: [4, 8], unit: 1, pool: [["rare", 0.6], ["epic", 0.35], ["legendary", 0.05]] },
        royal: { icon: "👑", name: "Royal chest", crowns: [600, 80], stones: [10, 16], unit: 1, pool: [["epic", 0.6], ["legendary", 0.33], ["mythic", 0.07]], more: "rare" }
    };
    const CHEST_ORDER = ["wood", "silver", "gold", "royal"];
    const MAX_CHESTS = 30, DUST_CHESTS = 3, CHEST_DUST = [20, 50];
    /* 🍀 a little luck in every chest (2026-12-29, the user: "include the weekly giveaway ticket as random prizes with a
       small drop rate from the other games … as well as tokens, chest, hearts"): each its own roll — [what, how many,
       % chance]: 🎟️ a weekly giveaway ticket, 🪙 tokens, 💗 hearts, 🧰 a free draw of the site's chest — 🧰 a tenth as
       often as it was (2026-12-30: a draw is ✨500, 50 🪙' worth) */
    const CHEST_LUCK = {
        wood: [["tickets", 1, 0.5], ["tokens", 1, 2], ["hearts", 1, 2], ["draws", 1, 0.05]],
        silver: [["tickets", 1, 1], ["tokens", 1, 3], ["hearts", 1, 3], ["draws", 1, 0.1]],
        gold: [["tickets", 1, 2], ["tokens", 2, 4], ["hearts", 2, 4], ["draws", 1, 0.2]],
        royal: [["tickets", 1, 5], ["tokens", 3, 6], ["hearts", 3, 6], ["draws", 1, 0.4]]
    };
    const WOOD_WIN = 0.3, WOOD_3 = 0.5;     // a 🪵 for a win after your first of the day (★★★: more often)
    function addChest(p, t) { if (!Object.prototype.hasOwnProperty.call(CHESTS, t) || p.chests.length >= MAX_CHESTS) return null; const c = { id: "c" + p.nextCid++, t }; p.chests.push(c); return c; }
    const unitPool = (cat, rarity) => Object.values(cat).filter(c => c.rarity === rarity).sort((a, b) => (a.key < b.key ? -1 : 1));
    function rollRarity(r, pool) { let x = r(); for (const [k, w] of pool) { x -= w; if (x < 0) return k; } return pool[pool.length - 1][0]; }
    function openChest(cat, p, id, rnd, now) {
        const at = p.chests.findIndex(c => c.id === id);
        if (at < 0) throw new Error("You don't have that chest.");
        const r = rnd || Math.random, t = p.chests[at].t, C = CHESTS[t], best = bestStage(p);
        p.chests.splice(at, 1);
        const out = { id, t, crowns: Math.round((C.crowns[0] + C.crowns[1] * best) * (1 + 0.5 * r())), stones: C.stones[0] + Math.floor(r() * (C.stones[1] - C.stones[0] + 1)), units: [], site: {} };
        const keys = [], one = (rarity) => { const list = unitPool(cat, rarity); if (list.length) keys.push(list[Math.floor(r() * list.length)].key); };
        if (r() < C.unit) one(rollRarity(r, C.pool));
        if (C.more) one(C.more);
        const today = sgDay(now);
        if (!p.dust || p.dust.day !== today) p.dust = { day: today, n: 0 };
        if (p.dust.n < DUST_CHESTS) { p.dust.n++; out.site.stardust = CHEST_DUST[0] + Math.floor(r() * (CHEST_DUST[1] - CHEST_DUST[0] + 1)); }
        (CHEST_LUCK[t] || []).forEach(([k, n, pct]) => { if (r() * 100 < pct) { out.site[k] = (out.site[k] || 0) + n; (out.luck = out.luck || []).push({ k, n }); } }); // 🍀 (last)
        p.crowns += out.crowns; p.stones += out.stones;
        out.units = keys.map(k => gainUnit(cat, p, k));
        p.stats.chests++;
        out.missions = bump(p, "chest", 1);
        return out;
    }
    // what a chest's opening shows the page
    const chestView = (o) => ({ id: o.id, t: o.t, crowns: o.crowns, stones: o.stones, units: o.units.map(unitView), site: o.site, ...(o.luck ? { luck: o.luck } : {}) });

    /* ---------------- 🧙 a unit you get: new — or one you have already, as XP for it (maxed: 👑) ---------------- */
    const DUP_XP = { common: 400, rare: 1000, epic: 2500, legendary: 5000, mythic: 9000 };
    const DUP_CROWNS = 0.5;                      // (XP it can't take any more: 👑 at this much each)
    const xpRoom = (u) => Math.max(0, xpToReach(MAX_LV) - xpToReach(u.lv) - u.xp);
    function gainUnit(cat, p, k) {
        const mine = p.units.filter(u => u.k === k).sort((a, b) => b.lv - a.lv || b.asc - a.asc || b.xp - a.xp)[0];
        if (!mine) { const u = addUnit(p, k); return { id: u.id, k, isNew: true }; }
        const xp = DUP_XP[(cat[k] || {}).rarity] || DUP_XP.common, take = Math.min(xp, xpRoom(mine)), crowns = Math.round((xp - take) * DUP_CROWNS);
        mine.xp += take; p.crowns += crowns;
        return { id: mine.id, k, isNew: false, xp: take, crowns };
    }
    const unitView = (u) => (u.isNew === false ? { id: u.id, k: u.k, dup: true, xp: u.xp, crowns: u.crowns } : { id: u.id, k: u.k });

    /* ---------------- 💎 drops: what today still allows ---------------- */
    function dropsLeft(p, now) {
        const today = sgDay(now), used = p.picked && p.picked.day === today ? p.picked : { stardust: 0, hearts: 0, tokens: 0 }, out = {};
        DROP_SITE.forEach(k => { out[k] = Math.max(0, DROP_CAPS[k] - (used[k] | 0)); });
        return out;
    }

    /* ---------------- 🏆 achievements ---------------- */
    // five tiers each; a tier's reward once. The top two pay 🪙 too.
    const ACHIEVEMENTS = [
        { k: "stages", icon: "🗺️", name: "Road Warden", text: (n) => `Clear ${n} stages`, goals: [5, 15, 30, 45, 60], of: (p) => Object.values(p.stars).filter(s => s > 0).length },
        { k: "stars", icon: "⭐", name: "Starcatcher", text: (n) => `Earn ${n} ★`, goals: [15, 45, 90, 135, 180], of: (p) => totalStars(p) },
        { k: "kills", icon: "⚔️", name: "Monster Slayer", text: (n) => `Defeat ${fmtN(n)} monsters`, goals: [500, 2500, 10000, 30000, 75000], of: (p) => p.stats.kills },
        { k: "bosses", icon: "👹", name: "Boss Hunter", text: (n) => `Defeat ${n} bosses`, goals: [5, 25, 60, 120, 250], of: (p) => p.stats.bosses },
        { k: "three", icon: "🌟", name: "Flawless", text: (n) => `Win ${n} matches with ★★★`, goals: [5, 20, 50, 100, 200], of: (p) => p.stats.three },
        { k: "daily", icon: "📅", name: "Daily Defender", text: (n) => `Win the day's map ${n} times`, goals: [3, 10, 30, 60, 120], of: (p) => p.stats.dailyWins },
        { k: "units", icon: "🧙", name: "Collector", text: (n) => `Own ${n} different units`, goals: [8, 15, 25, 40, 60], of: (p) => new Set(p.units.map(u => u.k)).size },
        { k: "level", icon: "⬆", name: "Trainer", text: (n) => `Raise a unit to level ${n}`, goals: [20, 40, 60, 80, 100], of: (p) => Math.max(0, ...p.units.map(u => u.lv)) },
        { k: "awake", icon: "🌠", name: "Awakener", text: (n) => (n === 1 ? "Awaken a unit" : `Awaken ${n} units`), goals: [1, 2, 3, 4, 6], of: (p) => p.units.filter(u => u.asc >= AWAKENED).length },
        { k: "chests", icon: "🧰", name: "Treasure Opener", text: (n) => `Open ${n} chests`, goals: [5, 25, 75, 150, 300], of: (p) => p.stats.chests },
        { k: "drops", icon: "💎", name: "Quick Hands", text: (n) => `Pick up ${n} drops`, goals: [10, 50, 150, 400, 1000], of: (p) => p.stats.drops },
        { k: "codex", icon: "📖", name: "Monster Scholar", text: (n) => `Defeat ${n} kinds of monster`, goals: [5, 12, 20, 32, 46], of: (p) => Object.keys(p.codex).filter(k => (p.codex[k] | 0) > 0 && !MONSTERS[k].child).length }
    ];
    const ACH_PAY = [
        { crowns: 200, stones: 2, stardust: 20 },
        { crowns: 500, stones: 5, stardust: 50, hearts: 1 },
        { crowns: 1200, stones: 10, stardust: 100, hearts: 2, chest: "silver" },
        { crowns: 3000, stones: 20, stardust: 200, hearts: 3, chest: "gold", tokens: 2 },
        { crowns: 6000, stones: 35, stardust: 300, hearts: 5, chest: "royal", tokens: 5 }
    ];
    const achOf = (k) => ACHIEVEMENTS.find(x => x.k === k) || null;
    // each one now: { k, tier (claimed), have, goal (the next), ready }
    const achView = (p) => ACHIEVEMENTS.map(x => { const t = p.ach[x.k] | 0, have = x.of(p), goal = x.goals[Math.min(t, x.goals.length - 1)]; return { k: x.k, tier: t, have, goal, ready: t < x.goals.length && have >= goal }; });
    // 🏆 claim an achievement's next tier (k), or every one that's ready ("all")
    function claimAch(p, k) {
        const ks = k === "all" ? achView(p).filter(a => a.ready).map(a => a.k) : [k];
        if (k !== "all" && !achOf(k)) throw new Error("No such achievement.");
        if (!ks.length) throw new Error("Nothing to claim yet.");
        const out = { crowns: 0, stones: 0, chests: [], site: {}, claimed: [] };
        ks.forEach(key => {
            const x = achOf(key);
            for (;;) {
                const t = p.ach[key] | 0;
                if (t >= x.goals.length) { if (k !== "all") throw new Error("You've claimed every tier."); break; }
                if (x.of(p) < x.goals[t]) { if (k !== "all" && !out.claimed.length) throw new Error(`Not yet — ${fmtN(x.of(p))} / ${fmtN(x.goals[t])}.`); break; }
                const g = grant(p, ACH_PAY[t]);
                p.ach[key] = t + 1;
                out.crowns += g.crowns; out.stones += g.stones; if (g.chest) out.chests.push(g.chest);
                Object.keys(g.site).forEach(s => { out.site[s] = (out.site[s] || 0) + g.site[s]; });
                out.claimed.push({ k: key, tier: t + 1 });
            }
        });
        return out;
    }

    /* ---------------- 🛒 the daily shop, 🪙 → 👑 ---------------- */
    // 4 offers a day (the same for everyone; prices grow with how far you are), each bought once that day, for 👑
    const SHOP_SLOTS = [[["wood", 0.6], ["silver", 0.4]], [["silver", 0.65], ["gold", 0.35]], [["stones", 1]], [["gold", 0.7], ["royal", 0.3]]];
    const CHEST_EXTRA = { wood: 150, silver: 600, gold: 2500, royal: 8000 };
    const STONE_PRICE = 100, STONE_PACKS = [5, 10, 15];
    const TOKEN_CROWNS = 100;                  // 🪙 1 → 👑 100 (never the other way)
    // 🧙 and 2 units a day: a troop and a hero (how rare: rolled — the same for everyone), for 👑; one you have already
    // comes as XP for it (as from a chest)
    const UNIT_SLOTS = [{ type: "troop", pool: [["common", 0.5], ["rare", 0.35], ["epic", 0.15]] }, { type: "hero", pool: [["rare", 0.5], ["epic", 0.38], ["legendary", 0.12]] }];
    const UNIT_PRICE = { common: 1500, rare: 4000, epic: 9000, legendary: 20000, mythic: 40000 };
    const SHOP_SIZE = SHOP_SLOTS.length + UNIT_SLOTS.length;
    // 🎁 a free gift every day (more the further you are)
    const giftFor = (p) => ({ crowns: 100 + 20 * bestStage(p), stones: 2 });
    const today = (p, day) => !!(p.shop && p.shop.day === day);
    const giftReady = (p, now) => !(today(p, sgDay(now)) && p.shop.gift);
    // today's offers (cat: the units', for the 2 units — without it, just the 4)
    function shopFor(p, now, cat) {
        const day = sgDay(now), r = rng("shop:" + day), best = bestStage(p);
        const bought = (i) => !!(today(p, day) && p.shop.bought[i]);
        const list = SHOP_SLOTS.map((slot, i) => {
            const t = rollRarity(r, slot), n = STONE_PACKS[Math.floor(r() * STONE_PACKS.length)];
            if (t === "stones") return { i, kind: "stones", n, price: n * STONE_PRICE, bought: bought(i) };
            const C = CHESTS[t];
            return { i, kind: "chest", t, price: Math.round(((C.crowns[0] + C.crowns[1] * best) * 1.25 + CHEST_EXTRA[t]) / 50) * 50, bought: bought(i) };
        });
        if (cat) {
            const ru = rng("shopu:" + day); // (their own random numbers: the 4 above are as they were)
            UNIT_SLOTS.forEach((slot, j) => {
                const i = SHOP_SLOTS.length + j, rarity = rollRarity(ru, slot.pool), x = ru();
                const pool = Object.values(cat).filter(c => c.type === slot.type && c.rarity === rarity).sort((a, b) => (a.key < b.key ? -1 : 1));
                if (!pool.length) return;
                const c = pool[Math.floor(x * pool.length)];
                list.push({ i, kind: "unit", k: c.key, type: slot.type, rarity, price: UNIT_PRICE[rarity], bought: bought(i), have: p.units.some(u => u.k === c.key) });
            });
        }
        return list;
    }
    const freshShop = (day) => ({ day, bought: new Array(SHOP_SIZE).fill(false), gift: false });
    function buyShop(p, i, now, cat) {
        const list = shopFor(p, now, cat), o = list.find(x => x.i === i);
        if (!o) throw new Error("No such offer.");
        if (o.bought) throw new Error("You've bought that today — new offers tomorrow.");
        if (p.crowns < o.price) throw new Error(`Not enough 👑 (it's ${fmtN(o.price)}).`);
        if (o.kind === "chest" && p.chests.length >= MAX_CHESTS) throw new Error(`Your chests are full (${MAX_CHESTS}) — open some first.`);
        const day = sgDay(now);
        if (!today(p, day)) p.shop = freshShop(day);
        p.crowns -= o.price; p.shop.bought[i] = true;
        bump(p, "spend", o.price);
        if (o.kind === "stones") { p.stones += o.n; return { offer: o, stones: o.n }; }
        if (o.kind === "unit") return { offer: o, unit: unitView(gainUnit(cat, p, o.k)) };
        return { offer: o, chest: addChest(p, o.t) };
    }
    // 🎁 today's free gift
    function claimGift(p, now) {
        const day = sgDay(now);
        if (!giftReady(p, now)) throw new Error("You've had today's gift — another tomorrow.");
        if (!today(p, day)) p.shop = freshShop(day);
        const g = giftFor(p);
        p.crowns += g.crowns; p.stones += g.stones; p.shop.gift = true;
        return g;
    }
    // 🪙 → 👑: n tokens (the server takes them from your wallet — `balance` is what it holds)
    function convertTokens(p, n, balance) {
        if (!Number.isInteger(n) || n < 1 || n > 10000) throw new Error("Pick how many 🪙 to turn into 👑.");
        if (!(balance >= n)) throw new Error(`You have ${fmtN(balance | 0)} 🪙.`);
        const crowns = n * TOKEN_CROWNS;
        p.crowns += crowns;
        return { tokens: n, crowns };
    }

    /* ---------------- a simple player (for the tests and the tuning) ---------------- */
    // places its squad on the pads that reach the most road (melee units: where they reach the most), then upgrades
    function autoPlay(cat, st, opts, rec) {
        const map = st.L.map, o = opts || {}, log = (m) => { if (rec) rec.push([st.tick, ...m]); };
        if (over(st)) return;
        if (o.grab) st.drops.slice().forEach(x => { grab(st, x.id); log(["grab", x.id]); });
        const reachOf = (pad, R) => (map.tiles || map.path).filter(q => dist(q, map.pads[pad]) <= R).length;
        const free = () => map.pads.map((_, i) => i).filter(i => !towerOn(st, i));
        for (let guard = 0; guard < 20; guard++) {
            const todo = st.squad.map((s, i) => i).filter(i => !st.towers.some(t => t.slot === i)).sort((a, b) => placeCost(cat[st.squad[a].k]) - placeCost(cat[st.squad[b].k]));
            if (todo.length && !o.noPlace) {
                const i = todo[0], c = cat[st.squad[i].k], R = RANGE[c.attack], pads = free().sort((a, b) => reachOf(b, R) - reachOf(a, R) || a - b);
                if (pads.length && st.gold >= placeCost(c)) { place(cat, st, pads[0], i); log(["place", pads[0], i]); continue; }
                if (pads.length) break;
            }
            if (o.noUpgrade) break;
            const up = st.towers.filter(t => t.star < 3).sort((a, b) => upgradeCost(cat[a.k], a.star) - upgradeCost(cat[b.k], b.star))[0];
            if (up && st.gold >= upgradeCost(cat[up.k], up.star)) { upgrade(cat, st, up.pad); log(["up", up.pad]); continue; }
            break;
        }
    }
    // plays a level to its end: { won, stars, lives, st, log } (squad: keys or { k, lv, asc })
    function simulate(cat, id, squad, opts) {
        const o = opts || {}, st = newGame(cat, id, squad, o), rec = [];
        if (o.manual) { setAuto(st, false); rec.push([0, "auto", false]); }
        autoPlay(cat, st, o, rec);
        callWave(st); rec.push([0, "call"]);
        for (let i = 0; i < MAX_TICKS && !over(st); i++) {
            if (o.manual) st.towers.forEach(t => { if (t.ab <= 0) { try { cast(cat, st, t.id); rec.push([st.tick, "cast", t.id]); } catch (e) { } } });
            step(cat, st);
            if (!o.idle && st.tick % TPS === 0) autoPlay(cat, st, o, rec);
        }
        return { won: st.phase === "won", stars: starsFor(st), lives: st.lives, st, log: rec };
    }
    // the best squad of your units for a match: the strongest (by level, rarity) — 6 at most
    function bestSquad(cat, p) {
        const by = {};
        p.units.forEach(u => { const c = cat[u.k]; if (!c) return; const s = power(u.lv, u.asc) * c.atk * (1 + 0.1 * u.asc); if (!by[u.k] || s > by[u.k].s) by[u.k] = { u, s }; });
        return Object.values(by).sort((a, b) => b.s - a.s).slice(0, SQUAD).map(x => x.u.id);
    }

    return {
        VERSION, BUILD, COLS, ROWS, TPS, START_LIVES, SQUAD, START_GOLD, DAILY_GOLD, TIER_MULT, RANGE, SKY, flies, hitsAir, roadsOf, roadOf, ROAD_HP, LAND_HP, JOIN_TAIL, SELL_BACK, BREAK, CLEAR_BREAK, ABILITIES, STAGES, CHAPTERS, NEAR, MAX_SPEED, MAX_TICKS,
        MONSTERS, MON_KEYS, TRAITS, CODEX, isMonster, landBoss, monster, dropFrom, grab, DROP_CHANCE, DROP_LIFE, DROP_TABLE, DROP_SITE, DROP_CAPS, DROP_ICON, dropAmount, dropsLeft,
        REGEN, HEAL_EVERY, HEAL_R, HEAL_PART, SUMMON_EVERY, BURROW_EVERY, BURROW_FOR, REVIVE_PART,
        DUP_XP, DUP_CROWNS, xpRoom, gainUnit, unitView, ACHIEVEMENTS, ACH_PAY, achView, claimAch, SHOP_SLOTS, CHEST_EXTRA, STONE_PRICE, TOKEN_CROWNS, UNIT_SLOTS, UNIT_PRICE, SHOP_SIZE, giftFor, giftReady, claimGift, shopFor, buyShop, convertTokens,
        MAX_LV, CAPS, STARS, AWAKENED, ASCEND, PERKS, MERGE_BASE, STARTERS, START_TROOPS, START_CROWNS, DROPS, STAR_PAY, DAILY_LIKE, FODDER,
        hashString, rng, sgDay, isDaily, makeMap, routeOf, posAt, foesOf, makeWaves, levelInfo, level, newGame, cleanSquad, place, upgrade, sell, callWave, setAuto, setMode, cast, step, starsFor, over,
        placeCost, upgradeCost, bounty, waveBonus, abCd, towerOn, towerById, aimOf, hurt, input, cleanLog, replay,
        HERO_SPD, SOLDIER_SPD, FLAG_R, canWalk, hasFlag, packSpot, unpackSpot, spotOf, walkTo, nearRoad, nextWave,
        capOf, starsOf, xpNeed, xpToReach, levelCost, power, perksOf, mergeXp, stageHp, stagePay, firstBonus,
        newAccount, cleanAccount, addUnit, unitOf, stageOpen, totalStars, pickStarter, canLevel, levelUp, canAscend, ascend, merge, startMatch, quitMatch, rewardsFor, finishMatch, resultView, suggestedLevel, view,
        LANDS, PER_LAND, MISSIONS, MISSION_COUNT, DAILY_POOL, WEEKLY_POOL, DAILY_FIRST, DAILY_ALL_PAY, WEEKLY_MISSION_PAY, WEEKLY_ALL_PAY, SITE, CHESTS, CHEST_ORDER, MAX_CHESTS, DUST_CHESTS, CHEST_DUST, CHEST_LUCK, WOOD_WIN, WOOD_3,
        enemySpeed, enemyStats, sgWeek, missionsFor, rollQuests, bump, grant, claimMission, dailyMissionPay, bestStage, addChest, openChest, chestView, unitPool, cleanQ,
        autoPlay, simulate, bestSquad,
        V3, TUNE, RULES, TUNE2, STAGE_K2, STAGE_K3, DAILY_K3, BIG, SHIELD_R, SHIELD_PART, CLEAVE_R, WRECK_K, WRECK_R, AGGRO_FOR, RAID_R, roadBack, onMapAt, tuneOf, MACHINES, isMachine, footOf, HUT_CAP, SPAWN_T, UNIT_K, LEASH, SPD, REPAIR_K, REBUILD_K, DISMANTLE_K, HERO_BACK, SEL_R, MON_REACH, MON_BUILD_R, FORM, formAt, monAtk, blocksOf,
        hutFacts, heroFacts, newGame3, isV3, bById, uById, whyNot, canBuild, homeOf, build3, upgrade3, repairCost, dismantleBack, fix3, sell3, go3, unitsNear, pick3, move3, gather3, setMode3, setAuto3,
        postOf, abilityFacts, useAbility3, cast3, step3, input3, autoPlay3, simulate3
    };
});
