/* 🎲 Today's Puzzle on the weekly Games leaderboard (2026-12): the day's
   puzzle is ONE endless run a day of the day's game — the same for everyone,
   played on the server like a ranked run (api/games.js runStart { daily }) —
   scored like any run, doubled (it's the ⭐ game): up to 40 a day, kept in the
   row's `daily`, so playing just the puzzle each day scores well and the runs
   count on top. +1 🪙 when it ends. And 🔎 Unitle's "still fits" list
   (look-alike mages). On an in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { state, memoryFirestore, call } = require("./api-harness");
const G = require("../games-core.js");
const { loadUnits } = require("../api/_units");

const UNITS = loadUnits();
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

describe("🎲 the puzzle's points (games-core.js)", () => {
    test("a puzzle run scores like any run, doubled: its score up to the cap, ×2 — so up to a game's best", () => {
        assert.equal(G.DAILY_LB_MAX, G.LB_GAME_MAX);
        assert.equal(G.dailyRunPoints("hilo", 3), 6);
        assert.equal(G.dailyRunPoints("trivia", 0), 0);
        assert.equal(G.dailyRunPoints("unitle", 57), 2 * G.LB_CAP, "past the cap: the cap, doubled");
        assert.equal(G.dailyRunPoints("memory", 7), G.lbRunPoints("memory", 7, true));
        assert.equal(G.DAILY_LB, undefined, "no separate puzzle scoring (the fixed puzzle's 3/10 is gone)");
    });
    test("the week's puzzle points: a day each, cut to the most a day can score, at most 7 days, junk ignored", () => {
        assert.equal(G.lbDaily({ daily: { "2026-12-07": 40, "2026-12-08": 999, "2026-12-09": -5, nope: 30, "2026-12-10": "12" } }), 40 + 40 + 0 + 12);
        const lots = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`2026-12-${String(10 + i).padStart(2, "0")}`, 40]));
        assert.equal(G.lbDaily({ daily: lots }), 7 * 40);
        assert.equal(G.lbDaily({}), 0); assert.equal(G.lbDaily(null), 0);
        assert.equal(G.lbTotal({ pts: { unitle: 20, hilo: 40 }, daily: { "2026-12-07": 26 } }), 86, "the runs and the puzzle together");
        assert.equal(G.lbTotal({ pts: { unitle: 20 } }), 20, "a row without puzzle points is as before");
        assert.equal(G.LB_WEEK_MAX, G.LB_MAX + 7 * G.DAILY_LB_MAX);
        assert.ok(7 * G.DAILY_LB_MAX >= G.LB_MAX, "the puzzle alone, every day, can score as much as every game's best run");
    });
    test("every place that sets a row's total keeps the puzzle points in it (a run, a rescore, item perks)", () => {
        const games = read("api/games.js"), progress = read("api/progress.js");
        assert.match(games, /best, pts, dbl, perk, total: G\.lbTotal\(\{ pts, daily: row\.daily \}\) \+ perk,/, "a run");
        assert.match(games, /total = G\.lbTotal\(\{ pts, daily: d\.data\(\)\.daily \}\) \+ \(d\.data\(\)\.perk \|\| 0\);/, "the rescore");
        assert.match(progress, /tx\.update\(lbRef, \{ perk, total: G\.lbTotal\(\{ pts, daily: lbSnap\.data\(\)\.daily \}\) \+ perk \}\);/, "item perks");
        assert.doesNotMatch(games + progress, /G\.lbTotal\(\{ pts \}\)/, "none that drops them");
        assert.match(games, /max: G\.LB_WEEK_MAX, dailyMax: G\.DAILY_LB_MAX \}/);
        assert.match(games, /pts: G\.lbPts\(p\), daily: G\.lbDaily\(p\),/);
        assert.doesNotMatch(read("api/tokens.js"), /gameLeaderboards/, "the old fixed puzzle's claim (old pages) only pays its token");
    });
});

describe("🎲 Today's Puzzle: one run a day, the same for everyone, on the board (api/games.js runStart { daily })", () => {
    let db;
    const realNow = Date.now;
    // 2026-12-10 (a Thursday, the week of 2026-12-07) and 2026-12-14 are Hi-Lo days; 2026-12-12 is Memory's
    const at = (day, h = 4) => { Date.now = () => Date.parse(`${day}T${String(h).padStart(2, "0")}:00:00Z`); }; // noon in Singapore
    const startDaily = (game = "hilo", token = "player-token") => call("games.js", { token, body: { action: "runStart", game, daily: true } });
    const answer = (runId, input, token = "player-token") => call("games.js", { token, body: { action: "runAnswer", runId, input } });
    const right = (v) => ({ pick: G.hiloWinner(UNITS, v) });
    const wrongOf = (v) => ({ pick: G.hiloWinner(UNITS, v) === v.a ? v.b : v.a });
    const row = (week, uid = "player1") => db._data.get(`gameLeaderboards/${week}/players/${uid}`);
    const wallet = () => db._data.get("tokenWallets/player1") || {};
    // n right, then a miss: the run's over
    async function play(n, token) {
        const s = await startDaily("hilo", token);
        assert.equal(s.status, 200, JSON.stringify(s.body));
        let v = s.body.view, last;
        for (let i = 0; i < n; i++) { last = await answer(s.body.runId, right(v), token); assert.equal(last.status, 200, JSON.stringify(last.body)); v = last.body.view; }
        last = await answer(s.body.runId, wrongOf(v), token);
        assert.equal(last.status, 200, JSON.stringify(last.body));
        return { start: s.body, end: last.body };
    }
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("publicProfiles/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 10 });
        for (const w of ["2026-11-30", "2026-12-07", "2026-12-14"]) db._data.set(`gameLeaderboards/${w}`, { scoring: 3 });
        state.db = db;
    });

    test("only today's game", async () => {
        at("2026-12-10");
        try {
            assert.equal(G.dailyGameFor("2026-12-10"), "hilo");
            const r = await startDaily("trivia");
            assert.equal(r.status, 400);
        } finally { Date.now = realNow; }
    });
    test("it keeps going till you miss — 3 right: 🏆 +6 on the day (×2), +1 🪙 when it ends; the games' best runs untouched", async () => {
        at("2026-12-10");
        db._data.set("gameLeaderboards/2026-12-07/players/player1", { uid: "player1", name: "Ezra", week: "2026-12-07", pts: { trivia: 20 }, perk: 3, total: 23 });
        try {
            const { start, end } = await play(3);
            assert.equal(start.bonus, true); assert.equal(start.daily, "2026-12-10");
            assert.equal(end.over, true); assert.equal(end.score, 3);
            assert.equal(end.pts, 6, "the day's puzzle points");
            assert.equal(end.dailyPaid, 1);
            assert.equal(end.seed, undefined, "the day's seed isn't given away (it's everyone's run all day)");
            const w = row("2026-12-07");
            assert.deepEqual(w.daily, { "2026-12-10": 6 });
            assert.equal(w.total, 20 + 6 + 3, "runs + puzzle + item perks");
            assert.equal((w.pts || {}).hilo || 0, 0, "not counted as a Hi-Lo run as well");
            assert.equal(wallet().balance, 11);
            const claim = db._data.get("tokenWallets/player1/claims/2026-12-10_dailyPuzzle");
            assert.equal(claim.questId, "dailyPuzzle"); assert.equal(claim.reward, 1); assert.equal(claim.dayKey, "2026-12-10"); assert.equal(claim.score, 3);
        } finally { Date.now = realNow; }
    });
    test("one a day: asked again mid-run, the same run carries on; once it's over, just how it went — never a second one", async () => {
        at("2026-12-10");
        try {
            const a = await startDaily();
            const b = await startDaily();
            assert.equal(b.body.runId, a.body.runId, "the same run");
            assert.deepEqual(b.body.view, a.body.view);
            await answer(a.body.runId, wrongOf(a.body.view));
            const c = await startDaily();
            assert.equal(c.status, 200);
            assert.deepEqual([c.body.done, c.body.score, c.body.points, c.body.runId], [true, 0, 0, undefined]);
            assert.equal([...db._data.keys()].filter(k => /^gameRuns\//.test(k)).length, 1, "no second run made");
            at("2026-12-14"); // a new day, a new puzzle
            const d = await startDaily();
            assert.ok(d.body.runId && d.body.runId !== a.body.runId && !d.body.done);
        } finally { Date.now = realNow; }
    });
    test("the same for everyone (a secret seed, not one the page could work out)", async () => {
        at("2026-12-10");
        try {
            const mine = await startDaily("hilo", "player-token");
            const theirs = await startDaily("hilo", "admin-token");
            assert.deepEqual(theirs.body.view, mine.body.view);
            const seedA = db._data.get(`gameRuns/${mine.body.runId}`).run.seed, seedB = db._data.get(`gameRuns/${theirs.body.runId}`).run.seed;
            assert.equal(seedA, seedB);
            assert.notEqual(seedA, G.hashString("2026-12-10") % (2 ** 31));
        } finally { Date.now = realNow; }
    });
    test("🚪 left part-way ({ end: true }): over there and then — with ❤️ extra lives too — the points kept, +1 🪙 (2026-12-29: a player's puzzle left part-way stayed open, no 🪙)", async () => {
        at("2026-12-10");
        db._data.set("inventories/player1", { perks: { lives: 2 } });
        try {
            const s = await startDaily();
            const a = await answer(s.body.runId, right(s.body.view));
            const b = await answer(a.body.runId || s.body.runId, right(a.body.view));
            assert.equal(b.body.score, 2);
            // the old way: "time up" (null) — an extra life takes it and the run carries on, so nothing's paid
            const t = await answer(s.body.runId, null);
            assert.equal(t.body.over, false); assert.equal(t.body.lives, 1); assert.equal(t.body.dailyPaid, undefined);
            const end = await answer(s.body.runId, { end: true });
            assert.equal(end.status, 200, JSON.stringify(end.body));
            assert.equal(end.body.over, true); assert.equal(end.body.score, 2);
            assert.equal(end.body.dailyPaid, 1); assert.equal(wallet().balance, 11);
            assert.equal(row("2026-12-07").daily["2026-12-10"], 4, "its points kept");
            assert.ok(db._data.get("tokenWallets/player1/claims/2026-12-10_dailyPuzzle"), "the quest's done");
            const again = await answer(s.body.runId, { end: true });
            assert.equal(again.status, 409, "once");
            const c = await startDaily();
            assert.deepEqual([c.body.done, c.body.score], [true, 2], "the day's run: done");
        } finally { Date.now = realNow; }
    });
    test("🚪 left part-way: Memory too (mid-level and between levels)", async () => {
        at("2026-12-12");
        db._data.set("inventories/player1", { perks: { lives: 3 } });
        try {
            assert.equal(G.dailyGameFor("2026-12-12"), "memory");
            const s = await startDaily("memory");
            assert.equal(s.status, 200, JSON.stringify(s.body));
            const go = await answer(s.body.runId, { start: true });
            assert.equal(go.status, 200, JSON.stringify(go.body));
            const end = await answer(s.body.runId, { end: true });
            assert.equal(end.body.over, true); assert.equal(end.body.dailyPaid, 1);
        } finally { Date.now = realNow; }
    });
    test("🏮 Candle Lantern: more 🪙; already had the day's 🪙 (an old page's fixed puzzle): the points still count, no second 🪙", async () => {
        at("2026-12-10");
        db._data.set("inventories/player1", { perks: { puzzleBonus: 1 } });
        try {
            const { end } = await play(1);
            assert.equal(end.dailyPaid, 2); assert.equal(wallet().balance, 12);
        } finally { Date.now = realNow; }
        db = memoryFirestore(); state.db = db;
        db._data.set("tokenWallets/player1", { balance: 10 });
        db._data.set("tokenWallets/player1/claims/2026-12-10_dailyPuzzle", { questId: "dailyPuzzle", dayKey: "2026-12-10", status: "claimed", reward: 1 });
        at("2026-12-10");
        try {
            const { end } = await play(2);
            assert.equal(end.dailyPaid, undefined); assert.equal(wallet().balance, 10);
            assert.equal(row("2026-12-07").daily["2026-12-10"], 4);
        } finally { Date.now = realNow; }
    });
    test("🃏 Memory's puzzle: the same decks for everyone, asked for card by card with the day signed in", async () => {
        at("2026-12-12");
        try {
            assert.equal(G.dailyGameFor("2026-12-12"), "memory");
            const peekAll = async (token) => {
                const s = await startDaily("memory", token);
                assert.equal(s.status, 200, JSON.stringify(s.body));
                const go = await answer(s.body.runId, { start: true }, token);
                const p = go.body.view.peek;
                assert.equal(p.daily, "2026-12-12");
                const keys = [];
                for (let i = 0; i < 4; i++) {
                    const r = await call("games.js", { token, body: { action: "runPeek", runId: s.body.runId, ...p, card: i } });
                    assert.equal(r.status, 200, JSON.stringify(r.body)); keys.push(r.body.key);
                }
                const { daily, ...noDay } = p;
                const forged = await call("games.js", { token, body: { action: "runPeek", runId: s.body.runId, ...noDay, card: 0 } });
                assert.equal(forged.status, 403, "the day is part of what's signed");
                const done = await answer(s.body.runId, { cards: keys }, token);
                assert.equal(done.body.score, 1, "the deck it dealt is the deck it checks");
                return keys.join();
            };
            assert.equal(await peekAll("player-token"), await peekAll("admin-token"));
        } finally { Date.now = realNow; }
    });
});

describe("🎲 the Games page shows it", () => {
    const page = read("games.html");
    test("🎲 Today's tab: spin, ▶ Play — one run of the day's game (the server's daily run), then how it went; no fixed 3/10 puzzle", () => {
        const today = page.slice(page.indexOf("function startToday() {"), page.indexOf("function renderRoulette()"));
        assert.match(today, /if \(dailyRun && dailyRun\.daily === day && !\(dailyRun\.over && dailyRun\.seenOver\)\) \{ showRun\(dailyRun\); return; \}/, "a run going (or just over, not seen yet): back to it");
        assert.match(today, /if \(daily\.result\) \{ renderDailyDone\(\); closeLeftDaily\(\); return; \}\s*renderDailyReady\(\);/, "played: how it went; not yet: ▶ Play");
        assert.doesNotMatch(today, /startGame\(/, "not the old fixed puzzle");
        assert.match(page, /function startDailyRun\(\) \{ if \(tab === "today" && daily && !\(daily\.result && daily\.result\.ranked\)\) startRun\(daily\.game, \{ daily: true \}\); \}/, "a run that wasn't ranked (signed out / no connection) doesn't use up the day");
        assert.match(page, /ranked: !!ui\.ranked, why: ui\.note === "signin" \? "signin" : "server", closed: !!\(resp && resp\.over\) \}/, "why it wasn't ranked, kept (and whether the server's run is over)");
        assert.match(page, /\$\{r\.ranked \? "" : signedInNow \? `<div class="game-actions" style="margin-top:12px;"><button class="btn-primary" id="dailyRetry" onclick="startDailyRun\(\)">/, "signed in now: ▶ play it for the leaderboard");
        assert.match(page, /resp = await AS\.gamesRunStart\(id, day \? \{ daily: true \} : undefined\);/);
        assert.match(page, /if \(day && resp && resp\.done\) \{/, "played already (another device): how it went");
        assert.match(page, /if \(day && resp\.daily !== day\) throw new Error\("server out of date"\);/, "an older server's ordinary run isn't passed off as the puzzle");
        assert.match(page, /if \(day\) dailyRun = ui; else runs\.set\(id, ui\);/, "kept apart from the game's own runs (🎮 More games)");
        assert.match(read("appState.js"), /const gamesRunStart = \(game, opts\) => callGamesApi\("runStart", \{ game, \.\.\.\(opts && opts\.daily \? \{ daily: true \} : \{\}\) \}\);/);
        assert.match(read("appState.js"), /sig: peek\.sig, \.\.\.\(peek\.daily \? \{ daily: peek\.daily \} : \{\}\), card \}\);/, "🃏 Memory's cards: the day goes with the ask");
    });
    test("🎲 its end: the points it put on the board and the 🪙, no 'Play again'; leaving it once played ends it (one a day) — left before a move, it's only put away; kept for the tab", () => {
        const over = page.slice(page.indexOf("function dailyOverHtml(ui, fb) {"), page.indexOf("// 👑 The game's all-time high score"));
        assert.match(over, /🏆 <b>\+\$\{r \? r\.points : C\.dailyRunPoints\(ui\.game, ui\.score\)\}<\/b> on this week's leaderboard/);
        assert.doesNotMatch(over, /Play again|Challenge a friend/, "one a day — and its seed is everyone's all day");
        assert.match(page, /if \(ui\.daily\) return dailyOverHtml\(ui, fb\);/);
        assert.match(page, /noteDailyResult\(ui, resp\);/); assert.match(page, /ui\.abandoned = true;\s*if \(!putAway\) noteDailyResult\(ui, null\);/);
        assert.match(page, /const putAway = !!ui\.daily && !ui\.moved;/, "opened, then another tab before a move: not done (2026-12-19: a player tapped away while it started)");
        assert.match(page, /window\.AppState && !putAway\) endOnServer\(ui, 0\);/, "…and the server's run waits for ▶");
        assert.match(page, /Today's puzzle ends now, at <b>\$\{esc\(what\)\}<\/b> — it's one run a day\./);
        assert.match(page, /JSON\.stringify\(\{ sig: daily\.sig, spun: daily\.spun, play: daily\.play, reward: daily\.reward, balance: daily\.balance, result: daily\.result \}\)/, "a reload still shows how it went");
        assert.match(page, /const dailyDone = \(\) => !!\(daily && daily\.day === dayKey\(\) && daily\.result\);/, "the tab's ✅");
    });
    test("🏆 Ranks shows a 🎲 chip, and the rules say the puzzle counts (one run, ×2)", () => {
        assert.match(page, /<span class="daily" title="🎲 Today's Puzzle points this week">🎲 <b>\$\{dly\}<\/b><\/span>/);
        assert.match(page, /<li>🎲 <b>Today's Puzzle counts:<\/b> one run a day of the day's game, the same for everyone — it keeps going till you miss/);
        assert.doesNotMatch(page, /not friends' challenges or 🎲 Today's Puzzle|DAILY_LB\.|lbLine/, "the old rules are gone");
        assert.match(page, /finish 🎲 Today's Puzzle or a run in any game to get on it/);
    });
    test("⚔️ Adventures holds the big games; the quick games are under 🎲 Today's Puzzle", () => {
        assert.match(page, /<span class="tab-icon">⚔️<\/span><span class="tab-label">Adventures<\/span>/);
        assert.doesNotMatch(page, /arcade|🕹️|Quick games/, "no quick-game cards");
        assert.match(page, /const lit = C\.GAMES\.includes\(id\) \? "today" : id;/, "a quick game lights 🎲 Today");
        assert.match(page, /onclick="switchTab\('today'\)">← Today's Puzzle<\/button>/);
        assert.match(page, /document\.querySelector\('\.games-tabs \[data-tab="today"\]'\)\.classList\.toggle\("run-live", any\);/, "a run going: the dot's on 🎲 Today");
        assert.doesNotMatch(read("help-guide.js"), /🕹️ Play/);
    });
    test("🎮 the six quick games sit under 🎲 Today's Puzzle (only there), ×2 on today's, a dot on one with a run going", () => {
        assert.match(page, /<div id="gameArea">[^\n]*\n\s*<div id="moreGames" hidden><\/div>/);
        const fn = page.slice(page.indexOf("function paintMoreGames() {"), page.indexOf("$(\"moreGames\").addEventListener"));
        assert.match(fn, /box\.hidden = tab !== "today";/, "only on 🎲 Today");
        assert.match(fn, /\$\{C\.GAMES\.map\(g =>/, "every quick game");
        assert.match(fn, /class="qg-card\$\{g === bonus \? " bonus" : ""\}" data-game="\$\{g\}"/);
        assert.match(page, /else startRun\(tab\);\s*paintMoreGames\(\);/, "painted (or hidden) with every tab");
        assert.match(page, /const c = e\.target\.closest\("\.qg-card\[data-game\]"\);\s*if \(c\) switchTab\(c\.dataset\.game\);/, "tap one: it opens");
        assert.match(page, /const card = document\.querySelector\(`\.qg-card\[data-game="\$\{g\}"\]`\);\s*if \(card\) card\.classList\.toggle\("run-live", live\);/);
        const play = page.slice(page.indexOf("function renderPlay() {"), page.indexOf("function prefetchGames"));
        assert.doesNotMatch(play, /qg-|C\.GAMES/, "not on ⚔️ Adventures");
    });
    test("🛠️ the Keep card's maintenance look is its own rule (not inside .keep-card's)", () => {
        assert.match(page, /\.keep-card \{[^}]*box-shadow: 0 8px 22px rgba\(0, 0, 0, 0\.35\); \}\s*\.keep-card\.maint \{ filter: grayscale\(\.75\); opacity: \.8; \}/);
    });
});

describe("🔎 Unitle: the units that still fit the clues (look-alike mages)", () => {
    test("the answer always still fits, whatever was guessed — and a guess narrows the look-alikes down", () => {
        let most = 0;
        for (const t of UNITS) for (const g of UNITS) {
            if (g === t) continue;
            const fits = G.unitleFits(UNITS, [{ key: g.key, cells: G.unitleCells(g, t) }]);
            assert.ok(fits.includes(t), `${g.key} → ${t.key}`);
            assert.ok(!fits.includes(g), "not one already guessed");
            const want = G.unitleCells(g, t).map(c => c[0] + (c[2] || ""));
            fits.forEach(u => assert.deepEqual(G.unitleCells(g, u).map(c => c[0] + (c[2] || "")), want, `${u.key}: every colour and arrow as shown`));
            most = Math.max(most, fits.length);
        }
        assert.ok(most < UNITS.length / 3, `never more than a third left after one guess (${most})`);
        const by = (s) => UNITS.find(u => u.name.startsWith(s));
        const fits = G.unitleFits(UNITS, [{ key: by("Ophelia").key, cells: G.unitleCells(by("Ophelia"), by("Keyra")) }]).map(u => u.name);
        assert.ok(fits.length <= 5 && fits.includes(by("Keyra").name), fits.join(", "));
        assert.deepEqual(G.unitleFits(UNITS, []).length, UNITS.length, "no guesses yet: everyone");
    });
    test("the page lists them (each with its HP and attack) under the guess box — daily, free play and runs", () => {
        const page = read("games.html");
        assert.match(page, /const fits = C\.unitleFits\(UNITS, rows\);/);
        assert.match(page, /\$\{fitsHtml\(g\.guesses\.map\(k => \(\{ key: k, cells: C\.unitleCells\(unitByKey\(k\), t\) \}\)\), "makeUnitleGuess", "renderUnitle\(\)"\)\}/);
        assert.match(page, /\$\{ui\.reveal \? "" : fitsHtml\(rows, "runUnitlePick", "renderRun\(\)"\)\}/);
        assert.match(page, /<small>\$\{u\.splash \? "💥 · " : ""\}❤️ \$\{C\.shortNum\(u\.hpMax\)\} · ⚔️ \$\{C\.shortNum\(u\.atkMax\)\}<\/small>/);
    });
});

describe("💥 Unitle: a Splash column tells the look-alike legendary mages apart", () => {
    const by = (s) => UNITS.find(u => u.name.startsWith(s));
    test("the column after Fights: Yes / No, green when it matches, red when not", () => {
        UNITS.forEach(g => UNITS.forEach(t => {
            const c = G.unitleCells(g, t);
            assert.equal(c.length, 7, "Type, Rarity, Faction, Fights, Splash, Max HP, Max ATK");
            assert.deepEqual(c[4], [g.splash === t.splash ? "hit" : "miss", g.splash ? "Yes" : "No", ""], `${g.key} → ${t.key}`);
        }));
        assert.equal(by("Keyra").splash, true);
        assert.equal(by("Ophelia").splash, false);
        assert.deepEqual(G.unitleCells(by("Ophelia"), by("Keyra"))[4], ["miss", "No", ""]);
        assert.deepEqual(G.unitleCells(by("Anavin") || by("Firetamer"), by("Keyra"))[4], ["hit", "Yes", ""]);
    });
    test("a guess among the 7 legendary Mage heroes leaves at most 3 of them (was up to 5)", () => {
        const mages = UNITS.filter(u => u.type === "hero" && u.rarity === "legendary" && u.faction === "Mage" && u.attack === "Ranged");
        assert.equal(mages.length, 7, mages.map(u => u.name).join(", "));
        mages.forEach(g => mages.forEach(t => {
            if (g === t) return;
            const left = G.unitleFits(UNITS, [{ key: g.key, cells: G.unitleCells(g, t) }]).filter(u => mages.includes(u));
            assert.ok(left.includes(t) && left.length <= 3, `${g.name} → ${t.name}: ${left.map(u => u.name).join(", ")}`);
        }));
    });
    test("the page heads the column and explains it — daily, free play and runs", () => {
        const page = read("games.html");
        assert.match(page, /\.unitle-head, \.unitle-row \{ display: grid; grid-template-columns: 0\.85fr repeat\(var\(--cols, 7\), minmax\(0, 1fr\)\);/);
        assert.deepEqual(G.UNITLE_COLS, ["Type", "Rarity", "Faction", "Fights", "Splash", "Max HP", "Max ATK"]);
        assert.match(page, /\$\{unitleHead\(C\.UNITLE_COLS\.length\)\}/, "daily and free play: this page's own 7 clues");
        assert.match(page, /\$\{unitleLegend\(C\.UNITLE_COLS\.length\)\}/);
        assert.match(page, /const cols = rows\.length \? rows\[0\]\.cells\.length : C\.UNITLE_COLS\.length;/, "a run: as many as the server sent");
        assert.match(page, /\$\{unitleHead\(cols\)\}/);
        assert.match(page, /\$\{unitleLegend\(cols\)\}/);
        assert.match(page, /<div class="unitle-row" style="--cols:\$\{r\.cells\.length\}">/);
        assert.match(page, /\$\{C\.unitleCols\(n\)\.includes\("Splash"\) \? "Splash: hits an area\. " : ""\}HP and attack are at max level\.<\/p>/);
        assert.equal(page.split("<span>Max ATK</span>").length - 1, 0, "no column list typed out by hand");
    });
    test("a server still on the 6 clues from before (mid-deploy): its 6 shown under their own names, and 🔎 still works", () => {
        assert.deepEqual(G.unitleCols(7), G.UNITLE_COLS);
        assert.deepEqual(G.unitleCols(6), ["Type", "Rarity", "Faction", "Fights", "Max HP", "Max ATK"]);
        const old = (g, t) => G.unitleCells(g, t).filter((_, i) => i !== 4);
        let n = 0;
        for (const t of UNITS) for (const g of UNITS) {
            if (g === t || (n++ % 7)) continue;
            const fits = G.unitleFits(UNITS, [{ key: g.key, cells: old(g, t) }]);
            assert.ok(fits.includes(t), `${g.key} → ${t.key}: the answer still fits`);
            const want = old(g, t).map(c => c[0] + (c[2] || ""));
            fits.forEach(u => assert.deepEqual(old(g, u).map(c => c[0] + (c[2] || "")), want, `${u.key}: the 6 clues as shown`));
        }
        const by = (s) => UNITS.find(u => u.name.startsWith(s));
        const six = G.unitleFits(UNITS, [{ key: by("Ophelia").key, cells: old(by("Ophelia"), by("Keyra")) }]);
        const seven = G.unitleFits(UNITS, [{ key: by("Ophelia").key, cells: G.unitleCells(by("Ophelia"), by("Keyra")) }]);
        assert.ok(six.length > 0 && seven.every(u => six.includes(u)), "6 clues: never fewer than with Splash, never none");
    });
});

describe("📱 Games fit a phone — unit pictures cropped from the top, a run's bar on one line", () => {
    const page = read("games.html");
    test("a unit's picture (its name printed along the bottom) is cropped from the top — the name strip left out whole, never cut in half", () => {
        [".opt-btn img", ".suggestions img", ".unitle-cell.name img", ".hilo-card img", ".mem-face img", ".run-over-unit img"].forEach(sel => {
            const i = page.indexOf(sel + " {"); assert.ok(i >= 0, sel);
            assert.match(page.slice(i, page.indexOf("}", i)), /object-position: top/, sel);
        });
    });
    test("small phones (≤400 wide): a run's bar shrinks to one line; Today's Puzzle shows one tag (🎲 ×2), not two; the leaderboard's title row can wrap", () => {
        const m = page.slice(page.indexOf("@media (max-width: 400px) {"), page.indexOf("@media (max-width: 400px) {") + 600);
        assert.match(m, /\.run-score \{ font-size: 1\.1rem; padding: 3px 10px; \}/); assert.match(m, /\.run-tag \{ font-size: 0\.66rem; padding: 3px 7px; \}/);
        assert.match(m, /\.lb-hero \{ flex-wrap: wrap; row-gap: 2px; \}/);
        assert.match(page, /\$\{ui\.ranked && ui\.bonus && !ui\.daily \? `<span class="run-tag bonus"/, "no separate ⭐ ×2 on today's puzzle");
        assert.match(page, /const tag = ui\.daily \? `<span class="run-tag ranked" title="Today's Puzzle: your score counts double on the leaderboard">🎲 \$\{ui\.ranked \? `×2 = /);
    });
});

describe("🚪 leaving a run ends it on the server (games-core runStep { end }, games.html)", () => {
    test("runStep { end: true }: over now, whatever lives are left; the score as it was", () => {
        const run = { ...G.runNew("hilo", 7, 1000, { lives: 3 }), score: 4 };
        const r = G.runStep(UNITS, run, { end: true }, 2000);
        assert.equal(r.run.over, true); assert.equal(r.run.score, 4); assert.equal(r.run.lives, 3);
        assert.deepEqual(r.feedback, { ended: true, left: true });
        assert.equal(run.over, false, "the run given isn't changed");
        assert.throws(() => G.runStep(UNITS, r.run, { end: true }, 3000), /ended/);
        const t = G.runStep(UNITS, run, null, 2000);
        assert.equal(t.run.over, false, "(time up with a life left: carries on — why leaving can't send it)");
    });
    test("the page: leaving sends { end: true } (tried again if it doesn't get through); a puzzle left open is ended when Games opens", () => {
        const page = read("games.html"), api = read("api/games.js");
        assert.match(api, /if \(input\.end === true\) return \{ end: true \};/);
        assert.match(page, /if \(ui\.ranked && ui\.runId && window\.AppState && !putAway\) endOnServer\(ui, 0\);/);
        assert.doesNotMatch(page, /gamesRunAnswer\(ui\.runId, null\)/, "never time up for a run you've left");
        assert.match(page, /window\.AppState\.gamesRunAnswer\(ui\.runId, \{ end: true \}\)\.then\(\(resp\) => dailyClosed\(ui\.daily, resp\)/);
        assert.match(page, /else if \(tries < 3\) setTimeout\(\(\) => endOnServer\(ui, tries \+ 1\), 2000 \* \(tries \+ 1\)\);/);
        assert.match(page, /if \(daily\.result\) \{ renderDailyDone\(\); closeLeftDaily\(\); return; \}/);
        assert.match(page, /if \(resp && resp\.runId\) dailyClosed\(day, await AS\.gamesRunAnswer\(resp\.runId, \{ end: true \}\)\);/);
    });
});
