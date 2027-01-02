/* 🏟️ Game modes & 🛡️ Clans (modes.html). The user (2026-12-31): "be more specific since this is a guide … dont write what
   the game says … i dont think there is a vip privilege … tournament isnt here yet … 2day event isnt here yet … collection
   … just a wallpaper … put all functions that is meant to be there, there." Game modes are drawn from data/guide-modes.json
   (the game's numbers); each one is checked here — against the game's own text where it says it — so nothing is guessed.
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PAGE = fs.readFileSync(path.join(ROOT, "modes.html"), "utf8");
const EN = JSON.parse(fs.readFileSync(path.join(ROOT, "en.json"), "utf8"));
const GAME = Object.values(EN).filter(v => typeof v === "string").map(v => v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).join("\n");
const GM = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guide-modes.json"), "utf8"));
const text = (id) => { const m = PAGE.match(new RegExp(`<details class="md" id="${id}"[\\s\\S]*?</details>`)); assert.ok(m, id); return m[0].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " "); };
// a mode's drawing code: DRAW.arena = … up to the next DRAW. / function
const src = (k) => { const a = PAGE.indexOf(`DRAW.${k} = `); assert.ok(a > 0, k); const b = PAGE.slice(a + 5).search(/\n\s*(DRAW\.\w+ = |function |\/\/ )/); return PAGE.slice(a, a + 5 + b); };
// a helper of the page, run here: the same code, not a copy
const helper = (re, name, ...deps) => { const m = PAGE.match(re); assert.ok(m, name); return new Function(...deps, m[0] + "; return " + name + ";"); };
const says = (re) => assert.ok(re.test(GAME), "the game doesn't say: " + re.source); // (not assert.match: it'd print all the game's text)

describe("🗂️ data/guide-modes.json: the modes' numbers", () => {
    test("🏟️ Arena: level 50, 20 attacks a day (no buying more — the user: \"they remove that feature\"), gold ×3 up to 13,380, +25/−15, defence +25/−10, a 2-week season", () => {
        const A = GM.arena;
        assert.equal(A.extra, undefined);
        assert.deepEqual([A.opens, A.attacks, A.goldX, A.goldCap, A.win, A.lose, A.defWin, A.defLose, A.scale, A.seasonDays, A.over, A.passRating, A.leagues.length],
            [50, 20, 3, 13380, 25, 15, 25, 10, 400, 14, 4000, 1500, 16]);
        says(/The number of attacks is limited to 20 attempts per day/); says(/Gold for defeated units triples in Arena Battles/); says(/The season lasts two weeks/); says(/rating points above 4000/);
        assert.deepEqual([A.leagues[0], A.leagues[15]], ["Bronze League I", "Master League"]);
    });
    test("🏰 Conquests: chapter 1 from level 100 (premium 1,500 💎), chapter 2 from 250 (1,700 💎); 20 levels, 60 stars each", () => {
        const C = GM.conquests.chapters;
        assert.deepEqual(C.map(c => [c.n, c.needLevel, c.premium, c.levels, c.stars, c.firstGold.reduce((s, g) => s + g, 0)]), [[1, 100, 1500, 20, 60, 49500], [2, 250, 1700, 20, 60, 69500]]);
        for (const c of C) assert.equal(c.free.length, c.paid.length);
        assert.deepEqual(C[0].paid.slice(0, 3), [{ at: 3, r: { k: "gold", c: 15000 } }, { at: 5, r: { k: "x2", c: 3 } }, { at: 10, r: { k: "gems", c: 100 } }]);
        assert.equal(GM.conquests.comingChapters, 1);
    });
    test("🗺️ Expeditions: 2 h / 6 h / 12 h for 9,000 / 15,000 / 22,500 gold and 45 / 75 / 110 iron; epic / legendary / mythic heroes ×0.75 / ×0.625 / ×0.5 of the time; iron up to 6,000; 550 iron a piece", () => {
        const X = GM.expeditions;
        assert.deepEqual(X.tasks.map(t => [t.id, t.sec, t.gold, t.iron]), [["short", 7200, 9000, 45], ["medium", 21600, 15000, 75], ["long", 43200, 22500, 110]]);
        says(/Mythical Heroes complete expeditions 50% faster, Legendary heroes – 40% faster, and Epic heroes – 25% faster/);
        // (the game's text says legendary 40% faster; its own times are 37.5% faster — 2 h → 1 h 15 min — and the page shows the times)
        for (const t of X.tasks) assert.deepEqual([t.epic, t.legendary, t.mythic], [t.sec * 0.75, t.sec * 0.625, t.sec * 0.5], t.id);
        assert.deepEqual([X.ironCap, X.gearPrice], [6000, [550]]);
    });
    test("📚 Library: level 300, 30 days, 181 floors (150 battles), 677 keys, a key an hour up to 50, books kept up to 150 (50 💎 each over that)", () => {
        const L = GM.library;
        assert.deepEqual([L.opens, L.days, L.floors, L.battles, L.keys, L.keyEvery, L.keyCap, L.bookCap, L.bookGems], [300, 30, 181, 150, 677, 3600, 50, 150, 50]);
        assert.deepEqual(L.total, [{ k: "sphere", c: 156 }, { k: "gold", c: 840000 }, { k: "chest", c: 6, n: "🟨 Gold chest" }, { k: "gems", c: 2800 }, { k: "chest", c: 4, n: "🟪 Epic chest" }]);
        assert.equal(Object.values(L.keyFloors).reduce((s, n) => s + n, 0), L.floors);
        assert.equal(Object.entries(L.keyFloors).reduce((s, [k, n]) => s + Number(k) * n, 0), L.keys);
        says(/156 books of knowledge can be collected per season/); says(/The season lasts 30 days\. 2\. The Library/); says(/Keys are restored once per hour/); says(/The Library is available on the map from Campaign Level 300/);
    });
    test("🗼 Challenge Tower: Axe Throwers, Steel Revenant, Giant Toad — 4 days each: 3 troops + 35k/45k/60k/75k gold + 50/75/100/125 💎", () => {
        const W = GM.tower.towers;
        assert.deepEqual(W.map(t => t.troop), ["axeThrowers", "cactus", "stunToad"]);
        for (const t of W) {
            assert.deepEqual(t.days.map(d => d.total.map(r => r.c)), [[3, 35000, 50], [3, 45000, 75], [3, 60000, 100], [3, 75000, 125]], t.troop);
            assert.ok(t.days.every(d => d.total[0].k === "troop" && d.total[0].id === t.troop && d.floors === 11 && d.battles === 5), t.troop);
            assert.ok(GM.passes.some(p => p.id === t.pass && p.kind === "tower"), t.pass);
            assert.deepEqual(t.shop.map(x => [x.c, x.lv]), [[1, 1], [3, 1], [5, 2], [8, 2], [12, 2], [12, 3], [16, 3]]);
        }
        says(/The event lasts for 4 days\. 2\. Each day a new tower opens/);
    });
    test("⚗️ Fusion: level 500; common → rare 500 gold, rare → epic 7 💎, epic → legendary 20 💎; 5 troops can't be fused", () => {
        const { troops, maxLv, ...F } = GM.fusion;
        assert.deepEqual(F, { opens: 500, price: { common: { cur: "Gold", c: 500 }, rare: { cur: "Gem", c: 7 }, epic: { cur: "Gem", c: 20 } }, banned: ["stunToad", "phoenix", "axeThrowers", "cactus", "humanAdept"] });
        assert.equal(maxLv, 10);
        assert.deepEqual(Object.fromEntries(Object.entries(troops).map(([k, v]) => [k, v.length])), { common: 7, rare: 9, epic: 12, legendary: 11 });
        assert.ok(GM.fusion.banned.every(b => troops.legendary.includes(b)), "the banned ones are all legendary");
        says(/fusing three troops of the same rarity/);
    });
    test("👹 Glorious Hunt: level 300, 3 days, 3 tries a day, the demo battle 10 💎 · 🎯 Headhunt: level 17, new missions every 8 h, rewards at 15 … 120", () => {
        assert.deepEqual([GM.boss.opens, GM.boss.days, GM.boss.tries, GM.boss.demoGems], [300, 3, 3, 10]);
        says(/lasts 3 days\. 3\. Each day, you'll have 3 tries/); says(/The demo battle doesn't use up a boss battle attempt, but you can't earn gold/);
        const H = GM.headhunt;
        assert.deepEqual([H.opens, H.refreshSec, H.goldCap, H.steps.map(s => s.at)], [17, 28800, 9780, [15, 35, 55, 75, 95, 120]]);
    });
    test("🎟️ passes: 12 season, 6 Arena, 5 event, 3 tower — each with its rows; the season calendar", () => {
        const n = (k) => GM.passes.filter(p => p.kind === k).length;
        assert.deepEqual([n("season"), n("arena"), n("event"), n("tower"), GM.passes.length], [12, 6, 5, 3, 26]);
        for (const p of GM.passes) {
            assert.ok(p.title && p.levels > 0 && p.step > 0, p.id);
            assert.ok(p.rows && Array.isArray(p.rows.free) && Array.isArray(p.rows.premium), p.id);
        }
        assert.ok(GM.seasonSchedule.length > 0 && GM.seasonSchedule.every(s => GM.passes.some(p => p.id === s.pass) && s.from < s.to), "the calendar's passes");
    });
});

describe("🏟️ modes.html: drawn from the data, a guide (not the game's words)", () => {
    test("the parts: no Tournament or 2-day events (not in the game yet), 🎯 Headhunt and 🎟️ every pass; Collections just a wallpaper", () => {
        const ids = [...PAGE.matchAll(/<details class="md" id="([a-z-]+)"/g)].map(m => m[1]);
        assert.deepEqual(ids, ["m-path", "m-basics", "m-quests", "m-arena", "m-glory", "m-hunt", "m-headhunt", "m-conquests", "m-exp", "m-library", "m-tower", "m-fusion", "m-passes", "m-coll", "c-clans", "c-week", "c-hunt", "c-clash", "c-revenge", "c-shop", "c-keeper", "c-chest"]);
        for (const id of ["path", "basics", "quests", "arena", "hunt", "headhunt", "conquests", "exp", "library", "tower", "fusion", "passes"]) assert.match(PAGE, new RegExp(`<div class="md-body" data-draw="${id}">`), id);
        assert.match(text("m-coll"), /just a wallpaper/);
        assert.doesNotMatch(PAGE, /tournament|2-day|What the game says|the game says/i);
        // VIP only where the user asked: the idle chest's hours (2027-01-01: the Gold Keeper's "extended summon" is only a leftover caption — no VIP setting for it — so it's gone)
        assert.deepEqual((PAGE.match(/[^\n]*VIP[^\n]*/g) || []).map(l => /idle chest/.test(l) ? "idle" : l.trim()), ["idle"]);
    });
    test("the basics: no castles (those are Conquests); the field, merging, heroes, gold limits", () => {
        assert.doesNotMatch(src("basics"), /castle/i);
        assert.match(src("basics"), /F\.map\(f => .*f\.w \* f\.h/);
        assert.deepEqual(GM.basics.field.map(f => [f.from, f.w, f.h]), [[0, 3, 3], [17, 5, 4], [32, 7, 5], [47, 7, 6], [62, 7, 7]]);
        assert.deepEqual(GM.basics.goldCap, { campaign: 10980, arena: 13380, headHunt: 9780, library: 4760 });
    });
    test("🏟️ trophies: +25/−15 for the same rating; more for beating someone higher, less lost to someone higher; defence the same way round", () => {
        const trophies = helper(/const trophies = \(A, gap\) => \{[^\n]*\};/, "trophies")();
        const A = GM.arena;
        assert.deepEqual(trophies(A, 0), { win: 25, lose: 15, defWin: 25, defLose: 10 });
        assert.deepEqual([-400, -200, -100, 0, 100, 200, 400].map(g => [trophies(A, g).win, trophies(A, g).lose]), [[5, 27], [12, 23], [18, 19], [25, 15], [32, 11], [38, 7], [45, 3]]);
        // they attack you, and they're 100 higher: beating them back is worth more, losing to them costs less
        assert.deepEqual([trophies(A, 100).defWin, trophies(A, 100).defLose], [32, 7]);
        assert.match(PAGE, /t = trophies\(G\.arena, them - me\)/);
    });
    test("⚗️ no \"how many fusions\" box (level-1 troops fused again and again — the user: \"whats this for? i dont get that\"): the trial does one fusion at a time", () => {
        assert.doesNotMatch(PAGE, /fuseSim|paintFuse|id="fuseCalc"|how many fusions your troops make|Cost in all/);
        assert.doesNotMatch(PAGE, /fxTry|id="fxClear"/, "no running total of the trial's fusions");
        assert.match(src("fusion"), /<button type="button" class="fx-go" id="fxGo">⚗️ Fuse <span id="fxGoP"><\/span><\/button>/, "the price on the Fuse button, like the game's");
        assert.match(PAGE, /<div class="fx-price">💰 This fusion costs <b>\$\{price\}<\/b><\/div>/);
    });
    test("🏰 is the premium worth it: what it gives back in gems and horseshoes (120 💎 a spin), and what the rest really costs", () => {
        const s = src("conquests");
        assert.match(s, /rest = c\.premium - gems - shoes \* 120/);
        const back = GM.conquests.chapters.map(c => { const g = c.paid.filter(x => x.r.k === "gems").reduce((t, x) => t + x.r.c, 0), h = c.paid.filter(x => x.r.k === "horseshoe").reduce((t, x) => t + x.r.c, 0); return [g, h, c.premium - g - h * 120]; });
        assert.deepEqual(back, [[460, 2, 800], [210, 5, 890]]);
        assert.equal(require("../odds-core.js").WOF_PRICE.one, 120);
    });
    test("each part says the numbers a guide needs (from the data, not typed in)", () => {
        assert.match(src("hunt"), /The <b>demo battle<\/b> costs <b>\$\{B\.demoGems\} 💎<\/b>/);
        assert.match(src("exp"), /\$\{num\(X\.ironCap\)\}/); assert.match(src("exp"), /X\.gearPrice/); assert.match(src("exp"), /t\.gold/); assert.match(src("exp"), /t\.iron/);
        assert.match(src("library"), /\$\{L\.bookGems\} 💎<\/b> each/); assert.match(src("library"), /You get <b>1 key every \$\{dur\(L\.keyEvery\)\}<\/b> and can hold up to <b>\$\{L\.keyCap\}<\/b>/);
        assert.match(src("tower"), /t\.shop\.map/); assert.match(src("tower"), /data-pass="\$\{esc\(t\.pass\)\}"/);
        assert.match(src("fusion"), /p\.cur === "Gold" \? `\$\{num\(p\.c\)\} 🪙` : `\$\{num\(p\.c\)\} 💎`/);
        assert.doesNotMatch(src("arena"), /A\.extra/); assert.match(src("arena"), /you can't buy more/);
        // 🎡 the Wheel of Fortune's prices, the same as Spin odds'
        const W = require("../odds-core.js").WOF_PRICE;
        assert.match(src("passes"), new RegExp(`<b>1 spin = ${W.one} 💎</b>, <b>10 spins = ${W.ten.toLocaleString("en-US")} 💎</b>`));
    });
    test("every number typed into the page (not drawn from the data) is in the game's text or the game's data", () => {
        const a = PAGE.indexOf("DRAW.basics = "), b = PAGE.indexOf("function drawAll");
        // the drawing code's words, without its ${…}
        let s = PAGE.slice(a, b), out = "", inT = false, depth = 0;
        for (let i = 0; i < s.length; i++) {
            const c = s[i];
            if (!inT) { if (c === "`") inT = true; continue; }
            if (depth === 0) { if (c === "`") { inT = false; out += "\n"; continue; } if (c === "$" && s[i + 1] === "{") { depth = 1; i++; out += " "; continue; } out += c; continue; }
            if (c === "{") depth++; else if (c === "}") depth--;
            else if (c === "`") { let d2 = 0; for (i++; i < s.length; i++) { if (s[i] === "`" && d2 === 0) break; if (s[i] === "$" && s[i + 1] === "{") { d2++; i++; } else if (s[i] === "}" && d2 > 0) d2--; } }
        }
        const ids = [...PAGE.matchAll(/<details class="md" id="([a-z-]+)"/g)].map(m => m[1]);
        const all = out.replace(/<[^>]+>/g, " ") + ids.map(text).join(" ");
        const nums = new Set((all.match(/\d[\d,]*/g) || []).map(n => n.replace(/,/g, "")));
        const game = GAME.replace(/(\d),(\d{3})/g, "$1$2") + "\n" + JSON.stringify(GM);
        // (1,000 💎 for 10 spins: the user's, and odds-core.js's WOF_PRICE — checked above; the user's screenshots, 2027-01-01: the Temple's
        //  1+3+3 → 9 → 4,500 / 50% and the Clan Hunt mail's 18,000 → 26,100 + 1,750 = 27,850, +262 clan rating, the Clan Clash mail's 18,000 at rank 11 → 27,000 + 1,980 = 28,980,
        //  +258 — checked in their own tests; the user's gold tip, 2027-01-02: ×2 + the ad "if the level gives more thant 7000 gold" — also in their video; and "443 … 9 units for every tile", 2027-01-02)
        const SHOT = new Set(["1000", "9", "4500", "50", "3", "18000", "26100", "1750", "27850", "262", "45", "11", "27000", "1980", "28980", "258", "7000", "443"]);
        for (const n of nums) if (!SHOT.has(n)) assert.ok(new RegExp(`(^|[^\\d])${n}([^\\d]|$)`).test(game), `${n} isn't in the game's text or data`);
    });
    test("Open ▾ / Close ▴ on every part and every fold, so it's clear they open", () => {
        assert.match(PAGE, /\.md-open::before, \.fold-open::before \{ content: "Open ▾"; \}/);
        assert.match(PAGE, /\.md\[open\] > summary \.md-open::before, \.fold\[open\] > summary \.fold-open::before \{ content: "Close ▴"; \}/);
        const parts = (PAGE.match(/<details class="md" id=/g) || []).length;
        assert.equal((PAGE.match(/<span class="md-open" aria-hidden="true"><\/span><\/summary>/g) || []).length, parts);
        assert.match(PAGE, /const fold = \(title, inner, open\) => `<details class="fold"[^`]*<span class="fold-open" aria-hidden="true"><\/span><\/summary>/);
        assert.match(PAGE, /<details class="fold gl-all"><summary><span>📋 All \$\{R\.length\} rewards, power by power<\/span><span class="fold-open" aria-hidden="true"><\/span><\/summary>/);
    });
    test("clans: the game's rules, put plainly", () => {
        const PAIRS = [
        ["c-clans", /one Leader/, /There can only be one Leader in a clan/],
        ["c-clans", /must, before leaving the clan/, /You can't leave the clan because you're the Leader\. First transfer your responsibilities/],
        ["c-week", /Clan Hunt Monday to Wednesday, ⚔️ Clan Clash Thursday to Sunday/, /Clan Hunts are held weekly Monday to Wednesday[\s\S]*Clan Clashes run weekly from Thursday to Sunday/],
        ["c-hunt", /Monday to Wednesday/, /Clan Hunts are held weekly Monday to Wednesday/],
        ["c-clash", /up to 3 times a day .* 5 minutes at the most/, /Fight enemy clan players up to 3 times\/day\. 4\. Battles are auto-fought \(max 5 minutes\)/],
        ["c-revenge", /a new member has to stay in the clan for a while first/, /Stay in the clan for \{0\} more to take revenge/],
        ["c-revenge", /one clan member takes it at a time/, /Another clan member is already taking revenge!/],
        ["c-revenge", /Revenge rewards: up to 20 a day/, /The revenge reward limit for today has been reached/],
        ["c-shop", /ranks 1–4: Tier 1 , ranks 5–8: Tier 2 , rank 9 on: Tier 3/, /From rank 1 to 4, Tier 1 coin is awarded[\s\S]*From rank 5 to 8, Tier 2 coins[\s\S]*After rank 9, Tier 3 coins/],
        ["c-shop", /1 for 1/, /using higher-tier coins at a 1 to 1 ratio/],
        ["c-shop", /5% more clan coins/, /increases 5% for each new clan rank/],
        ["c-shop", /after rank 15 there are no new bonuses/, /after rank 15, there are no new clan bonuses/],
        ["c-keeper", /once a day .* each once , within 3 minutes/, /attack their own Gold Keeper once a day[\s\S]*only have 3 minutes to attack him[\s\S]*can only attack each Gold Keeper once/],
        ["c-keeper", /30 seconds at the most/, /Battles are limited to 30 seconds/],
        ["c-chest", /last 7 days/, /contributed to the clan chest over the last 7 days/],
        ];
        for (const [id, page, game] of PAIRS) { says(game); assert.match(text(id), page, id); }
        for (const id of ["c-clans", "c-week", "c-hunt", "c-clash", "c-revenge", "c-shop", "c-keeper", "c-chest"]) assert.ok(PAIRS.some(p => p[0] === id), id + " has no check");
    });
    test("the words: plain, no Singapore time, nothing about files; the in-app look", () => {
        assert.doesNotMatch(PAGE, /Singapore|SGT|game's own files|game files|≈|approx/i);
        assert.match(PAGE, /if \(window\.self !== window\.top\) \{ document\.documentElement\.classList\.add\("in-app"\)/);
        assert.match(PAGE, /\.tabs\[hidden\] \{ display: none; \}/);
        assert.match(PAGE, /const ONLY = \{ modes: "modes", clans: "clans" \}\[new URLSearchParams\(location\.search\)\.get\("only"\)\] \|\| null;/);
        assert.match(PAGE, /Promise\.all\(\["data\/guide-modes\.json", "data\/gear\.json"\]\.map\(u => fetch\(u\)/);
    });
});

describe("🔗 links between the Guide's pages: opened in the app, with ← Back (and the phone's Back)", () => {
    const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    test("Game modes links to 📈 My bonuses, 👹 Bosses, 🎡 Spin odds and 🛡️ Equipment (real links when it isn't in the app)", () => {
        for (const [href, part] of [["gear.html?only=bonus", "bonus"], ["troopsandheroes.html?tab=bosses", "bosses"], ["odds.html", "odds"], ["gear.html?only=gear", "gear"]])
            assert.ok(PAGE.includes(`<a href="${href}" data-guide="${part}">`), part);
    });
    test("each framed Guide page hands its data-guide links to the app; the app opens the page with ← that page", () => {
        for (const f of ["modes.html", "gear.html", "odds.html"]) assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), /e\.target\.closest\("a\[data-guide\]"\);[\s\S]{0,200}window\.parent\.kihGuideLink\(a\.dataset\.guide\)\) e\.preventDefault\(\)/, f);
        assert.match(home, /window\.kihGuideLink = function \(part\) \{/);
        assert.match(home, /backBtn\.textContent = linkBack \? "← " \+ linkBack :/);
        assert.match(home, /if \(L\.page !== "troops" && st\.kihPage === L\.page && !st\.kihPopup\) history\.back\(\);/);
    });
});

describe("🆕 the user's list (2026-12-31): idle chest, Arena, Expeditions, Library, Tower, Fusion, revenge, Clan Shop, Gold Keeper, clan chest", () => {
    test("🧰 the idle chest: 6 hours, 8 with VIP (the game's numbers)", () => {
        assert.deepEqual([GM.basics.idleChestHours, GM.basics.idleChestVipHours], [6, 8]);
        says(/Regular players will get passive income within 6 hours, and within 8 hours - for VIP players/);
        assert.match(src("basics"), /\$\{B\.idleChestHours\} hours<\/b> \(<b>\$\{B\.idleChestVipHours\} hours<\/b> with VIP\)/);
    });
    test("🏟️ trophies, not rating; no buying attacks; the Arena pass on now and next (🏟️ lines in the 🗓️ calendar)", () => {
        for (const t of [text("m-arena"), src("arena")]) { assert.doesNotMatch(t, /\brating\b/i); assert.match(t, /trophies/i); }
        assert.match(src("arena"), /Your trophies/);
        assert.match(PAGE, /<div id="arPassNow" hidden><\/div>/);
        assert.ok(require("../month-plan-core.js").KINDS.some(k => k.id === "arena" && k.icon === "🏟️" && k.name === "Arena pass"));
        // the calendar's 🏟️ lines → the pass by its title or its unit's name; now = on today, next = the first after
        const ar = GM.passes.filter(p => p.kind === "arena");
        assert.ok(ar.length >= 2);
        const [a, b] = ar, D = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "gear.json"), "utf8"));
        const T = Object.fromEntries(D.troops.map(t => [t.id, t])), H = Object.fromEntries(D.heroes.map(x => [x.id, x]));
        const m = PAGE.match(/const letters = [\s\S]*?\n            function paintArenaPass/);
        const f = new Function("G", "T", "H", m[0].replace(/function paintArenaPass$/, "") + "; return arenaNowNext;")(GM, T, H);
        const plans = [{ plan: { items: [{ kind: "arena", title: a.title, from: "2027-01-02", to: "2027-01-15" }, { kind: "arena", title: b.title.toUpperCase(), from: "2027-01-16", to: "2027-01-29" }, { kind: "wheel", title: a.title, from: "2027-01-01" }] } }];
        const r = f(plans, "2027-01-05");
        assert.deepEqual([r.now && r.now.p.id, r.next && r.next.p.id], [a.id, b.id]);
        const r2 = f(plans, "2027-01-01");
        assert.deepEqual([r2.now, r2.next && r2.next.p.id], [null, a.id]);
    });
    test("🗺️ Expeditions: a rare hero's time too (the base time — the game only shortens it for epic, legendary, mythic)", () => {
        for (const t of GM.expeditions.tasks) assert.equal(t.rare, t.sec, t.id);
        assert.match(src("exp"), /"\$Rare", "\$Epic", "\$Legendary", "\$Mythic"/);
    });
    test("📚 Library: every floor's key price (adds up to the season's keys) and the rewards along the way", () => {
        const L = GM.library;
        assert.equal(L.each.length, L.floors);
        assert.equal(L.each.reduce((s, f) => s + f.keys, 0), L.keys);
        assert.equal(L.each.filter(f => !f.t).length, L.battles);
        for (const f of L.each) assert.equal(f.t ? f.r.length > 0 : f.r.length === 0, true, "floor " + f.f);
        assert.match(src("library"), /The rewards along the way/); assert.match(src("library"), /All \$\{L\.floors\} floors: the keys for each one/);
        assert.match(src("library"), /Each floor has a price in keys — you pay it to open the floor/);
    });
    test("🗼 Challenge Tower: each day's treasure floors, and the free one in its shop added to the total", () => {
        for (const t of GM.tower.towers) for (const d of t.days) assert.equal(d.each.length, d.floors, t.id);
        assert.match(src("tower"), /Along each day/);
        assert.match(src("tower"), /Free in its shop: .*once a day — <b>\$\{free\.c \* t\.days\.length\}<\/b> over the \$\{t\.days\.length\} days/);
        assert.match(src("tower"), /tot\(t\.days\.flatMap\(d => d\.total\), "troop"\) \+ free\.c \* t\.days\.length/);
    });
    test("⚗️ Fusion: legendary troops can't be fused; the banned list = what never comes out; levels change price and stars", () => {
        assert.match(src("fusion"), /<b>legendary troops can't<\/b>/);
        assert.match(src("fusion"), /These never come out of a fusion/); assert.doesNotMatch(src("fusion"), /can't be fused<\/h3>/);
        assert.match(src("fusion"), /The levels of the 3 troops change both the price and the new troop's level/);
        assert.match(src("fusion"), /<h3>⚗️ Fusion trial: put 3 troops in<\/h3>/);
    });
    test("🛡️ Clan Shop: the real items and prices, the hero of the day in turn (7, 31,000 Tier 3, rank 9), the clan ranks", () => {
        const C = GM.clans;
        assert.deepEqual(C.shop.find(x => x.id === "clan_offer_gold"), { id: "clan_offer_gold", cur: "ClanCoinGrade1", price: 800, rank: 1, limit: 0, perDay: false, k: "cur", what: "🪙 Gold", c: 20000 });
        assert.deepEqual(C.shop.find(x => x.id === "clan_offer_gem"), { id: "clan_offer_gem", cur: "ClanCoinGrade2", price: 2000, rank: 5, limit: 1, perDay: true, k: "cur", what: "💎 Gems", c: 150 });
        // (the user's Clan Store screenshot, 2027-01-01: everything but the gold is 1 a day — the Giant Toad and the Phoenix too; 2027-01-02: "the epic troop in clan u can open it twice a day")
        assert.deepEqual(C.shop.filter(x => !(x.limit === 1 && x.perDay)).map(x => x.id), ["clan_offer_gold", "clan_chestOffer_EpicTroop"]);
        assert.deepEqual([C.shop.find(x => x.id === "clan_chestOffer_EpicTroop").limit, C.shop.find(x => x.id === "clan_chestOffer_EpicTroop").perDay], [2, true]);
        assert.equal(C.shop.length, 8);
        assert.deepEqual(C.heroDays.map(h => h.what), ["Inquisitor Durand", "Plague Lord Morgrane", "Bumi the Dreamwalker", "Edelina, Queen of the Forest", "Firetamer Anavin", "Morgana the Dark Mage", "Drake Terror of the Seas"]);
        assert.ok(C.heroDays.every(h => h.price === 31000 && h.cur === "ClanCoinGrade3" && h.rank === 9));
        // (the user: "why is there a what it opens there. i dont think number of members +X is there" — a clan's limit is 50 at every rank)
        assert.equal(C.ranks.length, 15); assert.deepEqual(C.ranks[0], { rank: 1, need: 1000 });
        assert.doesNotMatch(src("clanShop"), /What it opens|members \+/);
        assert.match(src("clanShop"), /"#Rank", "\$Clan rating", "Clan coins"/);
        for (let i = 1; i < C.ranks.length; i++) assert.ok(C.ranks[i].need > C.ranks[i - 1].need);
        assert.match(PAGE, /<div class="md-drawn" data-draw="clanShop">/);
    });
    test("💰 Gold Keeper: 300 levels, 2,000 → 8,000 gold on a slider (no 300-row list); no VIP line (not a real VIP setting)", () => {
        const L = GM.clans.keeper.levels;
        assert.equal(L.length, 300);
        assert.deepEqual([L[0], L[299]], [{ lv: 1, dmg: 0, gold: 2000 }, { lv: 300, dmg: 37556733, gold: 8000 }]);
        for (let i = 1; i < L.length; i++) assert.ok(L[i].lv === i + 1 && L[i].dmg > L[i - 1].dmg && L[i].gold >= L[i - 1].gold, "level " + (i + 1));
        // (the user, 2027-01-01: "vip i dont give extra timing … if its not there remove it" — only caption_vip_gold_keeper's text has it; VIP's rewards
        //  in subscriptions.json are auto-battles and gems, no Gold Keeper time)
        assert.doesNotMatch(src("keeper"), /VIP|extended summon|active for longer/);
        assert.match(src("keeper"), /<input type="range" id="kpLv" value="50" min="1" max="\$\{L\.length\}" step="1">/);
        // (the user, 2027-01-02: "make it a slider, no one is going to look through all 300")
        assert.doesNotMatch(src("keeper"), /All \$\{L\.length\} levels|table\(/);
        assert.match(PAGE, /\$\("kpNum"\)\.textContent = lv;/);
    });
    test("🔁 revenge: up to 20 a day; 📦 the clan chest opens like an Epic Chest, with a link to try it", () => {
        assert.match(text("c-revenge"), /Revenge rewards: up to 20 a day/);
        const E = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "chests.json"), "utf8")).chests.find(c => c.id === "bankChestOffer_2");
        const { troop, hero, sameAs } = GM.clans.chest; assert.deepEqual({ troop, hero, sameAs }, { troop: E.troopW, hero: E.heroW, sameAs: "Epic Chest" }); // (the game's clanChest: the Epic Chest's tables, 70 / 30)
        assert.deepEqual([E.troopW, E.heroW], [70, 30]);
        assert.match(PAGE, /<a href="odds\.html#chests" data-guide="odds">/);
    });
});

describe("🆕 the user's list (2027-01-01)", () => {
    const loop = new Function(PAGE.match(/const DAYN = [\s\S]*?(?=\n            DRAW\.clanShop)/)[0] + "; return heroLoop;")();
    test("🦸 the hero of the day: 1 January 2027 = Plague Lord Morgrane (the user's screenshot), then one a day — a hero EVERY day, 7 in turn", () => {
        // (the user, 2027-01-02: "clan shop has a hero everyday" — the game's offerClan list is the shop's usual items + the 7 heroes, a day each;
        //  the usual items are on sale every day, so they're not a hero-less day: 7 days in turn, counted from 1 Jan 1970, puts Morgrane on 1 Jan 2027)
        assert.deepEqual(GM.clans.loop, [0, 1, 2, 3, 4, 5, 6]);
        assert.equal(GM.clans.rotationDays, 7);
        assert.equal(GM.clans.heroDays[(Date.parse("2027-01-01T00:00:00Z") / 864e5) % 7].what, "Plague Lord Morgrane", "the anchor = the game's own count");
        assert.doesNotMatch(src("clanShop"), /No hero|no hero/);
        const at = (d) => loop(GM.clans, Date.parse(d));
        const today = (d) => { const x = at(d)[0]; return x.hero ? x.hero.what : null; };
        assert.equal(today("2027-01-01T07:56:00Z"), "Plague Lord Morgrane");
        assert.equal(today("2027-01-01T23:59:00Z"), "Plague Lord Morgrane");
        assert.equal(today("2027-01-02T00:00:00Z"), "Bumi the Dreamwalker", "a new day at 00:00 UTC (the shop's \"Update in\")");
        assert.equal(today("2027-01-06T12:00:00Z"), "Drake Terror of the Seas");
        assert.equal(today("2027-01-07T12:00:00Z"), "Inquisitor Durand");
        assert.equal(today("2027-01-08T12:00:00Z"), "Plague Lord Morgrane");
        assert.equal(today("2027-01-09T12:00:00Z"), "Bumi the Dreamwalker");
        for (let d = 0; d < 60; d++) assert.ok(today(new Date(Date.parse("2027-01-01T12:00:00Z") + d * 864e5).toISOString()), "a hero on day " + d);
        assert.equal(today("2026-12-31T12:00:00Z"), "Inquisitor Durand", "and backwards");
        const w = at("2027-01-01T07:56:00Z");
        assert.deepEqual(w.map(d => d.when).slice(0, 3), ["Today", "Tomorrow", "Sun 3 Jan"]);
        assert.equal(w.length, 7); assert.ok(w[0].today && !w[1].today);
    });
    test("🏟️ trophies over 4,000 turn into 👑 crowns at the end of the season", () => {
        assert.match(src("arena"), /Trophies above <b>\$\{num\(A\.over\)\}<\/b> are exchanged for <b>👑 crowns<\/b> at the end of the season/);
    });
    test("📚 the Library's \"keys\": from floor 1, every floor before added up (the user: \"are the keys in all the keys needed to reach that level?\")", () => {
        assert.match(src("library"), /"\$Keys from floor 1"/);
        assert.match(src("library"), /every floor before it added up/);
        const L = GM.library.each; let k = 0; for (const f of L) k += f.keys;
        assert.equal(k, GM.library.keys);
    });
    test("🎯 Headhunt: the user's tip — Play, leave, back 7 h 45 min later; the free 30-minute Hand of Midas (×4 coins, no ads)", () => {
        assert.deepEqual(GM.headhunt.midas, { name: "Hand of Midas", x: 4, perDay: 40, demoMin: 30, demoBadges: 5 });
        assert.equal(GM.headhunt.refreshSec, 8 * 3600);
        assert.match(src("headhunt"), /leave the match, and come back <b>7 h 45 min<\/b> later/);
        assert.match(src("headhunt"), /the free <b>\$\{X\.midas\.demoMin\}-minute \$\{esc\(X\.midas\.name\)\}<\/b>: ×\$\{X\.midas\.x\} coins without watching ads/);
        says(/Receive 4X bonus coins on the level walkthrough page without viewing ads \(up to 40 times per day\)/);
    });
    test("🎡 the Wheel of Fortune's ×10: one prize, 10 times over", () => {
        assert.match(src("passes"), /<b>10 spins = 1,000 💎<\/b> \(one prize, ×10\)/);
    });
    test("🗓️ data/guide-tiles.json: Arena seasons — 95 \"Furious Berserkers\" (Bonebreaker) 28 Dec – 10 Jan, then every 14 days", () => {
        const A = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guide-tiles.json"), "utf8")).arena;
        assert.deepEqual(A[0], { season: 95, from: "2026-12-28", to: "2027-01-10", pass: "ArenaSeason_MountainsChampion", title: "Furious Berserkers", feat: "mountainsChampion", unit: "Bonebreaker" });
        for (let i = 1; i < A.length; i++) {
            assert.equal(A[i].season, A[i - 1].season + 1);
            assert.equal((Date.parse(A[i].from) - Date.parse(A[i - 1].from)) / 864e5, 14);
            assert.equal((Date.parse(A[i].to) - Date.parse(A[i].from)) / 864e5, 13);
            assert.equal(A[i].pass, undefined, "the later seasons' passes aren't in the data");
        }
        assert.ok(GM.passes.some(p => p.id === "ArenaSeason_MountainsChampion" && p.kind === "arena" && p.title === "Furious Berserkers"));
    });
});

describe("📖 in the Kingdom Clash Guide", () => {
    const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    test("two tiles and two pages (modes.html, one part each), ← Guide on both", () => {
        assert.match(home, /<a class="kc-tile[^"]*" href="modes\.html" data-kc="modes"[^>]*><span class="kc-ic">🏟️<\/span><b>Game modes<\/b>/);
        assert.match(home, /<a class="kc-tile[^"]*" href="modes\.html#clans" data-kc="clans"[^>]*><span class="kc-ic">🛡️<\/span><b>Clans<\/b>/);
        assert.match(home, /<div class="home-page-content" id="page-modes">\s*<iframe data-src="modes\.html\?only=modes"/);
        assert.match(home, /<div class="home-page-content" id="page-clans">\s*<iframe data-src="modes\.html\?only=clans"/);
        assert.match(home, /const GUIDE_PAGES = \["calendar", "troops", "gear", "bonus", "odds", "modes", "clans", "tips"\];/);
        // 🗓️ Calendar first, the whole row (2027-01-02: "make it the first tab they see since it's one of the daily things they may use"),
        // then 8 tiles: 2 across on a phone (4 rows), 4 across on a computer (2 rows) — no gap at the end
        assert.equal((home.match(/class="kc-tile[ "]/g) || []).length, 9);
        assert.match(home, /<nav class="kc-grid" id="kcGrid" aria-label="Kingdom Clash Guide">\s*<a class="kc-tile kc-wide kc-emo" href="index\.html" data-kc="calendar" id="kcCalTile" data-emo="🗓️"/);
        assert.match(home, /\.kc-tile\.kc-wide \{ grid-column: 1 \/ -1;/);
        assert.match(home, /@media \(min-width: 900px\) \{ \.kc-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
    });
    test("🖼️ a picture behind each tile that makes sense (the user: \"why is game mode showing swordsmaster … it dont make sense\"): units, a boss, a piece; the modes, clans and tips their own sign; the months the battle pass hero", () => {
        const tiles = [...home.matchAll(/class="kc-tile[^"]*"[^>]* data-kc="(\w+)"[^>]* style="--kc: [\d, ]+; --kc-bg: url\(([^)]+)\)"/g)].map(m => [m[1], m[2]]);
        assert.deepEqual(tiles, [["troops", "images/thumbs/DARKKNIGHT.jpg"], ["bosses", "images/thumbs/BOSSDRAGON.jpg"], ["gear", "images/gear/hammer-of-devourment.jpg"], ["bonus", "images/thumbs/GENERAL.jpg"], ["odds", "images/thumbs/ACCURATEMERIDA.jpg"]]);
        for (const [k, u] of tiles) assert.ok(fs.existsSync(path.join(ROOT, u)), k + ": " + u + " isn't there");
        const emo = [...home.matchAll(/class="kc-tile (?:kc-wide )?kc-emo"[^>]* data-kc="(\w+)"[^>]* data-emo="([^"]+)"/g)].map(m => [m[1], m[2]]);
        assert.deepEqual(emo, [["calendar", "🗓️"], ["modes", "🏟️"], ["clans", "🛡️"], ["tips", "💡"]]);
        assert.match(home, /if \(pass\) setTilePic\("kcCalTile", pass\.feat,/, "🗓️ the battle pass's hero behind the Calendar");
        assert.match(home, /\.kc-tile::before \{ content: ""; position: absolute;[^}]*background: var\(--kc-bg\)[^}]*opacity: 0\.5; pointer-events: none;/);
        assert.match(home, /\.kc-tile\.kc-emo::before \{ content: attr\(data-emo\); background: none;/);
        assert.match(home, /mask-image: linear-gradient\(to right, transparent, #000 60%\)/);
        assert.match(home, /\.kc-tile > \* \{ position: relative; z-index: 1; \}/); // (the words over the picture)
        // 🎡 = the Wheel of Fortune hero on today's calendar (the battle pass's hero: beside its line in the 📍 calendar now)
        assert.match(home, /if \(w\) \{ setTilePic\("kcOdds", w\.hero,/);
    });
    test("🎟️ data/guide-tiles.json: every battle pass in turn, back to back, each with its hero's picture — Dec 26 to Jan 16 Sound of the Forest (bard), then Storm of the Seas (Drake)", () => {
        const T = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guide-tiles.json"), "utf8")).season;
        for (let i = 1; i < T.length; i++) assert.equal(T[i].from, T[i - 1].to, T[i].title);
        for (const x of T) assert.ok(fs.existsSync(path.join(ROOT, "images", "thumbs", x.feat.toUpperCase() + ".jpg")), x.feat);
        const on = (d) => T.find(x => x.from <= d && d < x.to);
        assert.deepEqual([on("2026-12-31").feat, on("2027-01-01").feat, on("2027-01-16").feat, on("2026-12-20").feat], ["bardHero", "bardHero", "undeadPirate", "fireMage"]);
        assert.equal(on("2027-01-16").title, "Storm of the Seas");
    });
    test("🧭 the guide answers: game modes → 🏟️, clans' rules → 🛡️ (finding a clan stays Social → 🏰 Clan)", () => {
        const H = require("../help-guide.js");
        assert.deepEqual(H.byId("modes").go, { page: "modes" });
        assert.deepEqual(H.byId("clans").go, { page: "clans" });
        assert.equal(H.ask("how does the arena work").topic.id, "modes");
        assert.equal(H.ask("how do clan clashes work").topic.id, "clans");
        assert.equal(H.ask("find clan").topic.id, "clan");
        assert.ok(H.PAGES.includes("modes") && H.PAGES.includes("clans"));
    });
    test("the sitemap and its build have modes.html", () => {
        assert.match(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /keazyea\.github\.io\/modes\.html</);
        assert.match(fs.readFileSync(path.join(ROOT, "tools", "build-unit-pages.js"), "utf8"), /"gear\.html", "modes\.html"/);
    });
});

describe("🛣️ data/glory-road.json: the Glory Road's rewards (the game's Total Rewards list, power by power)", () => {
    const G = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "glory-road.json"), "utf8")), R = G.rewards;
    const D = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "gear.json"), "utf8"));
    const val = (p) => { const m = /^(\d+(?:\.\d+)?)([kM]?)$/.exec(p); assert.ok(m, p); return Number(m[1]) * (m[2] === "k" ? 1e3 : m[2] === "M" ? 1e6 : 1); };
    test("281 rewards, from power 0 to 1.13M, each a bit more power than the last, each one thing", () => {
        assert.equal(R.length, 281);
        assert.deepEqual([R[0], R[1], R[R.length - 1]], [{ power: "0", gold: 2000 }, { power: "900", troop: "ironGuards" }, { power: "1.13M", chest: "wooden" }]);
        for (let i = 1; i < R.length; i++) assert.ok(val(R[i].power) > val(R[i - 1].power), R[i - 1].power + " → " + R[i].power);
        for (const r of R) assert.equal(Object.keys(r).filter(k => k !== "power").length, 1, JSON.stringify(r));
    });
    test("what's on the road in all: 3,766,000 gold, 21,500 gems, 60 gold and 60 wooden chests, 28 troops, hero limit +1 at 92.8k, speed ×2 at 98.2k", () => {
        const sum = (k) => R.reduce((s, r) => s + (r[k] || 0), 0);
        assert.deepEqual([sum("gold"), sum("gems"), R.filter(r => r.chest === "gold").length, R.filter(r => r.chest === "wooden").length, R.filter(r => r.troop).length],
            [3766000, 21500, 60, 60, 28]);
        assert.deepEqual(R.filter(r => r.unlock).map(r => [r.power, r.unlock]), [["92.8k", "hero"], ["98.2k", "speed"]]);
        assert.ok(R.every(r => !r.chest || r.chest === "gold" || r.chest === "wooden"));
    });
    test("every troop is a real one (its name, picture and page on the site), each once", () => {
        const ids = R.filter(r => r.troop).map(r => r.troop), T = Object.fromEntries(D.troops.map(t => [t.id, t]));
        assert.equal(new Set(ids).size, ids.length);
        for (const id of ids) {
            assert.ok(T[id], id + " isn't a troop");
            assert.ok(fs.existsSync(path.join(ROOT, "images", "thumbs", id.toUpperCase() + ".jpg")), id + " has no picture");
            assert.ok(D.pages[T[id].name], T[id].name + " has no page");
        }
        assert.deepEqual(ids.slice(0, 4).map(id => T[id].name), ["Iron Guards", "Bombers", "Butcher", "Assassins"]);
        assert.deepEqual(ids.slice(-3).map(id => T[id].name), ["Bonebreaker", "Royal Guard", "Air Elemental"]);
    });
    test("the page draws it from the data (nothing typed twice), the first time it's opened", () => {
        assert.match(PAGE, /<div id="gloryBox" aria-live="polite">/);
        assert.match(PAGE, /\["data\/glory-road\.json", "data\/gear\.json"\]\.map\(u => fetch\(u\)/);
        assert.match(PAGE, /\$\("m-glory"\)\.addEventListener\("toggle", \(e\) => \{ if \(e\.target\.open\) drawGlory\(\); \}\);/);
    });
});

describe("🆕 the user's answers (2027-01-01): ⚗️ the fusion rule, 🥇 league rewards, 🗺️ the free iron, 🦸 the Clan Shop's hero", () => {
    const fuseOut = new Function(PAGE.match(/function fuseOut\([\s\S]*?\n            }/)[0] + "; return fuseOut;")();
    const leagueAt = new Function(PAGE.match(/function leagueAt\([\s\S]*?\n            }/)[0] + "; return leagueAt;")();
    test("⚗️ the rule fits all 3 of the user's Temple screenshots exactly: price, level and chance", () => {
        const P = GM.fusion.price;
        // 1★ + 3★ + 3★, common → rare: 4,500 🪙, a level-2 troop, 50% chance of level 3
        assert.deepEqual((({ lv, pct, cost }) => ({ lv, pct, cost }))(fuseOut([1, 3, 3], P.common.c)), { lv: 2, pct: 50, cost: 4500 });
        // 1★ + 1★ + 3★, rare → epic: 42 💎, level 2, no bonus box
        assert.deepEqual((({ lv, pct, cost }) => ({ lv, pct, cost }))(fuseOut([1, 1, 3], P.rare.c)), { lv: 2, pct: 0, cost: 42 });
        // 6★ + 6★ + 5★, epic → legendary: 1,600 💎, level 5, 66% chance of level 6 (66.67% — the game drops the rest)
        assert.deepEqual((({ lv, pct, cost }) => ({ lv, pct, cost }))(fuseOut([6, 6, 5], P.epic.c)), { lv: 5, pct: 66, cost: 1600 });
        assert.deepEqual((({ lv, pct }) => ({ lv, pct }))(fuseOut([1, 1, 1], 500)), { lv: 1, pct: 0 });
        assert.deepEqual((({ lv, pct, cost }) => ({ lv, pct, cost }))(fuseOut([10, 10, 10], 20)), { lv: 10, pct: 0, cost: 30720 });
        for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) for (let c = 1; c <= 10; c++) {
            const o = fuseOut([a, b, c], 1);
            assert.ok(o.lv >= Math.min(a, b, c) && o.lv <= Math.max(a, b, c) && o.chance >= 0 && o.chance < 1 && (o.lv < 10 || o.chance === 0), [a, b, c].join());
        }
    });
    test("⚗️ the trial on the page: 3 troops in, the price / level / chance, ⚗️ Fuse; only troops that can come out", () => {
        assert.match(src("fusion"), /id="fxCalc"/); assert.match(src("fusion"), /id="fxGo">⚗️ Fuse <span id="fxGoP">/);
        assert.match(PAGE, /const pool = F\.troops\[nx\]\.filter\(id => !F\.banned\.includes\(id\)\)/);
        assert.match(PAGE, /const got = o\.lv \+ \(Math\.random\(\) < o\.chance \? 1 : 0\)/);
    });
    test("🥇 the league rewards (the user's 6 screenshots): Bronze I 0 → Master 9,000", () => {
        const L = GM.arena.leagueRewards;
        assert.equal(L.length, 16);
        assert.deepEqual(L.map(l => l.league), GM.arena.leagues);
        assert.deepEqual(L.map(l => l.at), [0, 1300, 1500, 1650, 1750, 1850, 2000, 2100, 2250, 2450, 2800, 3350, 4000, 6000, 8000, 9000]);
        assert.deepEqual(L[0], { league: "Bronze League I", at: 0, gems: 10, gold: 5000, crowns: 0 });
        assert.deepEqual(L[12], { league: "Diamond League I", at: 4000, gems: 450, gold: 500000, crowns: 450 });
        assert.deepEqual(L[15], { league: "Master League", at: 9000, gems: 1250, gold: 1250000, crowns: 1250 });
        assert.deepEqual(L.map(l => l.gold), [5000, 15000, 30000, 60000, 120000, 180000, 210000, 240000, 270000, 300000, 330000, 360000, 500000, 750000, 1000000, 1250000]);
        assert.ok(L.slice(1).every(l => l.gems === l.crowns));
        assert.deepEqual(GM.arena.frames, [10, 100, 1000]);
    });
    test("🥇 the trophies → rewards calculator: the league, the trophies over 4,000, the next league", () => {
        const at = (t) => { const r = leagueAt(GM.arena, t); return [r.now.league, r.next && r.next.league, r.over]; };
        assert.deepEqual(at(0), ["Bronze League I", "Bronze League II", 0]);
        assert.deepEqual(at(1299), ["Bronze League I", "Bronze League II", 0]);
        assert.deepEqual(at(1300), ["Bronze League II", "Bronze League III", 0]);
        assert.deepEqual(at(3999), ["Platinum League III", "Diamond League I", 0]);
        assert.deepEqual(at(4000), ["Diamond League I", "Diamond League II", 0]);
        assert.deepEqual(at(4500), ["Diamond League I", "Diamond League II", 500]);
        assert.deepEqual(at(9000), ["Master League", null, 5000]);
        assert.match(src("arena"), /id="leagueCalc"/);
        assert.match(PAGE, /trophies above \$\{num\(A\.over\)\}, exchanged for 👑 crowns/);
    });
    test("🗺️ the Expedition Shop's free gift: 12 iron (the user's screenshot)", () => {
        assert.equal(GM.expeditions.freeIron, 12);
        assert.match(src("exp"), /Free in the Expedition Shop: <b>\$\{X\.freeIron\} iron<\/b>, a new gift every day/);
    });
    test("🦸 not \"hero of the day\" (the user didn't know the name): the Clan Shop's legendary hero, a different one each day", () => {
        assert.doesNotMatch(src("clanShop"), /hero of the day/i);
        assert.match(src("clanShop"), /<h3>🦸 The Clan Shop's legendary hero — a different one each day<\/h3>/);
    });
});

describe("🪙 the user's Clan Hunt mail (2027-01-01): tokens → clan coins", () => {
    const clanCoins = new Function(PAGE.match(/const RANK_BONUS = [\s\S]*?\n            function clanCoins\([^\n]*\n/)[0] + "; return clanCoins;")();
    test("18,000 tokens at clan rank 10 → 26,100 Tier 3 coins + a 1,750 bonus = 27,850 (the mail's 27.85K)", () => {
        assert.deepEqual(clanCoins(18000, 10), { coins: 26100, pct: 45, tier: 3, bonus: 1750, total: 27850 });
    });
    test("+5% a rank after the 1st, up to rank 15; the tier by rank; other ranks' bonus not known yet", () => {
        assert.deepEqual([1, 4, 5, 8, 9, 15, 20].map(r => [clanCoins(1000, r).pct, clanCoins(1000, r).tier]), [[0, 1], [15, 1], [20, 2], [35, 2], [40, 3], [70, 3], [70, 3]]);
        assert.deepEqual([clanCoins(1000, 12).coins, clanCoins(1000, 12).bonus, clanCoins(1000, 12).total], [1550, null, null]);
        assert.match(src("clanShop"), /id="coinCalc"/);
        assert.match(text("c-hunt"), /wins of \+262 and \+258 clan rating/);
    });
    test("the Clan Clash mail: 18,000 tokens at clan rank 11 → +50% = 27,000 + a 1,980 bonus = 28,980 (the mail's 28.98K)", () => {
        assert.deepEqual(clanCoins(18000, 11), { coins: 27000, pct: 50, tier: 3, bonus: 1980, total: 28980 });
        assert.match(src("clanShop"), /A Clan Clash mail: \$\{coinAmt\(0, "18,000"\)\} at rank 11 → \+50% = \$\{coinAmt\(3, "27,000"\)\}, plus a \$\{coinAmt\(3, "1,980"\)\} bonus for rank 11 = <b>28,980<\/b>/);
    });
});

describe("🛡️ the game's clan coins (red shield, I / II / III) and gold token — the user's Clan Clash mail", () => {
    const webpSize = (f) => { const b = fs.readFileSync(path.join(ROOT, "images", "clan", f)); assert.equal(b.toString("ascii", 0, 4), "RIFF"); assert.equal(b.toString("ascii", 8, 12), "WEBP"); return b.toString("ascii", 12, 16); };
    test("a picture for each tier + the token, as real WebP files", () => {
        for (const f of ["coin-1.webp", "coin-2.webp", "coin-3.webp", "token.webp"]) assert.ok(["VP8L", "VP8X", "VP8 "].includes(webpSize(f)), f);
    });
    test("coinImg(t) = that tier's picture, named for people who can't see it", () => {
        const coinImg = new Function(PAGE.match(/const coinImg = [^\n]*\n/)[0] + "; return coinImg;")();
        for (const t of [1, 2, 3]) assert.equal(coinImg(t), `<img class="coin" src="images/clan/coin-${t}.webp" alt="Tier ${t}" title="Tier ${t} clan coins">`);
    });
    test("the shop's prices, the hero's price, the ranks table and the calculator show the coin of the right tier", () => {
        assert.match(src("clanShop"), /<td class="n">\$\{COIN\[it\.cur\] \? coinAmt\(COIN\[it\.cur\], num\(it\.price\)\) : `<b>\$\{num\(it\.price\)\}<\/b> 🪙`\}<\/td>/);
        assert.match(src("clanShop"), /\$\{coinAmt\(COIN\[C\.heroDays\[0\]\.cur\], num\(C\.heroDays\[0\]\.price\)\)\}/);
        assert.match(src("clanShop"), /<td><span class="cn">\$\{coinImg\(coinTier\(r\.rank\)\)\}Tier \$\{coinTier\(r\.rank\)\}<\/span> · \+\$\{coinPct\(r\.rank\)\}%<\/td>/);
        // (a coin and its number never split over two lines)
        const coinAmt = new Function("coinImg", "TOKEN_IMG", PAGE.match(/const coinAmt = [^\n]*\n/)[0] + "; return coinAmt;")((t) => `[${t}]`, "[T]");
        assert.deepEqual([coinAmt(3, "26,100"), coinAmt(0, "18,000")], ['<span class="cn">[3]<b>26,100</b></span>', '<span class="cn">[T]<b>18,000</b></span>']);
        assert.match(PAGE, /\.cn \{ white-space: nowrap; \}/);
        assert.match(PAGE, /const COIN = \{ ClanCoinGrade1: 1, ClanCoinGrade2: 2, ClanCoinGrade3: 3 \};/);
        assert.match(PAGE, /\$\("ccOut"\)\.innerHTML = `\$\{coinAmt\(o\.tier, num\(o\.coins\)\)\} Tier/);
        assert.match(PAGE, /<span class="md-ic"><img src="images\/clan\/coin-3\.webp" alt=""><\/span>/);
        for (const t of [1, 2, 3]) assert.match(PAGE, new RegExp(`<span class="cn"><img class="coin" src="images/clan/coin-${t}\\.webp" alt="">Tier ${t}</span></b>`));
    });
});

describe("💡 the guide's tips (the user, 2027-01-02: \"this is a guide afterall\")", () => {
    const vals = Object.values(EN).map(v => (typeof v === "string" ? v : JSON.stringify(v)));
    const inGame = (t) => vals.some(v => v.includes(t));
    test("🎬 tips from Keazyea's videos (GoIWObRMvas top 10 tips, 6UGlGuP6y7I + bJT3iu51Mso Arena gold, LQOZS4RTc2c Assassins, f3idUu7Th_o Gravediggers, yM52N9gmy0s enemy heroes)", () => {
        for (const n of ["Explosive Spider", "Storm Mistresses", "Magic Archer", "Alchemist", "Imp", "Zaheer the Airlord", "Night Hunter", "Monk", "Gravedigger", "Assassins", "Baron Benua"]) assert.ok(inGame(n), n);
        const rv = PAGE.match(/<div class="md-good" id="tipRevenge">[\s\S]*?<\/ul><\/div>/)[0];
        assert.match(rv, /Play <b>as many revenges as you can<\/b> — a win gives extra gold\. Set a time with your clanmates to come online together and share revenges/);
        assert.match(rv, /under \$\{num\(A\.over\)\} trophies<\/b> with low power: they usually play more troops \(<b>250\+<\/b> is a good haul\)/);
        assert.match(rv, /A win gives at most <b>\$\{A\.win\}<\/b> trophies — <b>\$\{num\(A\.win \* A\.attacks\)\}<\/b> a day/);
        assert.deepEqual([GM.arena.win, GM.arena.attacks, GM.arena.over], [25, 20, 4000]); // (the video: "25 … and in a day 500"; "under 4k trophies")
        assert.doesNotMatch(PAGE, /single hero|throw (it|the battle) away|lose on purpose to/i); // (the old "throw your last battle" tip is out: the user, 2027-01-02, "no u shouldn lose arena")
        const gold = PAGE.match(/<div class="md-good" id="tipGold">[\s\S]*?<\/ul><\/div>/)[0];
        assert.match(gold, /Fewer ×2 multipliers\? Save them for battles over <b>8,000 gold<\/b>, with the ad\. Don't use one without the ad, or on a small haul\./);
        assert.match(gold, /melee troops in a <b>staircase<\/b> or a <b>square<\/b>, with <b>Baron Benua<\/b> at the side — add <b>Night Hunters<\/b> to push the enemies back/);
        const c = PAGE.match(/<div class="md-good" id="tipCounters">[\s\S]*?<\/ul><\/div>/)[0];
        assert.match(c, /<b>Assassins:<\/b> put <b>Explosive Spiders<\/b> at the back\. If the enemy also plays <b>Magic Archers<\/b>, the spiders do less — put <b>Storm Mistresses<\/b> at the back instead/);
        assert.match(c, /<b>Gravediggers:<\/b> tanky ranged troops \(<b>Alchemists<\/b> or <b>Imps<\/b> — 4 or more\) in your <b>third row from the back<\/b>, and melee troops in the last two rows/);
        assert.match(c, /hero at the back\? <b>Gravediggers<\/b> or <b>Assassins<\/b> reach it\. If not: <b>Zaheer the Airlord<\/b> opposite it/);
        assert.match(PAGE, /<div class="md-good" id="tipBuys">💡 <b>Keazyea's best buys:<\/b> the regular \(not Advanced\) <b>Weapon<\/b> and <b>Armor<\/b> passes, and the regular <b>battle pass<\/b>\.<\/div>/);
        assert.match(PAGE, /a <b>promo code<\/b> about once a month/);
        assert.match(PAGE, /A troop that took a lot of damage and lived only a few seconds needs a new spot\./);
    });
    test("🎬 the music-only videos, read off the screen (inZXMeTdsPU revenges, pcEcCZLI7sY gold past level 10,000, PtgMlGgmZtI Limited PVP)", () => {
        for (const n of ["Zaheer the Airlord", "Bumi the Dreamwalker", "Mortimer the Damned", "Limited PVP", "You've already reached level 10000"]) assert.ok(inGame(n), n);
        const rv = PAGE.match(/<div class="md-good" id="tipRevenge">[\s\S]*?<\/ul><\/div>/)[0];
        assert.match(rv, /<li id="tipCC">Lost a revenge\? First <b>move your heroes to other spots<\/b> and try again\. Still no\? Turn <b>Auto off<\/b> and use your crowd-control heroes' abilities <b>one after the other<\/b> yourself/);
        assert.match(rv, /<b>Zaheer the Airlord<\/b>, <b>Bumi the Dreamwalker<\/b>, <b>Mortimer the Damned<\/b>/);
        assert.match(rv, /held twice over for <b>7–8 s<\/b>, then not at all for the next <b>6–7 s<\/b>\. Timed by hand, they're held the whole time\. Heroes that only heal or boost: leave them on Auto\./);
        const gold = PAGE.match(/<div class="md-good" id="tipGold">[\s\S]*?<\/ul><\/div>/)[0];
        assert.match(gold, /<li id="tipLv10k">Past <b>level 10,000<\/b> the campaign gives no more rewards \("You've already reached level 10000"\)/);
        assert.match(gold, /<b>leave the day's last mission unplayed<\/b>\. Put in a formation built for gold, fight it and <b>lose on purpose<\/b>\. You still keep the gold for every unit you defeated, the mission stays, and you can play it again\./);
        assert.ok(!/id="tipLv10k"[^<]*Arena/.test(PAGE), "(a Headhunt tip — never the Arena)");
        const cl = PAGE.match(/<li id="tipLimited">[\s\S]*?<\/li>/)[0];
        assert.ok(PAGE.indexOf(cl) > PAGE.indexOf('id="c-clans"') && PAGE.indexOf(cl) < PAGE.indexOf('id="c-week"'), "in 👥 Clans");
        assert.match(cl, /🚫 <b>Limited PVP<\/b> on a member: the game caught them cheating\. They can still help clanmates, but they bring the clan <b>no points in Clan Clashes<\/b>, and they can't appear on the <b>Arena<\/b> or <b>Boss<\/b> leaderboards\. If their trophies are high, your clan may be matched with stronger opponents in Clan Clashes\./);
        assert.doesNotMatch(PAGE, /Matheo|keepern|Nana\b|Boogeyman|Slayer\[/, "(no other players' names from the videos)");
    });
    test("🧭 Start here (the user's list: a beginner pathway): every step from the game's unlock levels, in order, each linking to its part", () => {
        const P = src("path");
        // the levels come from the data, not typed
        for (const k of ["G.headhunt.opens", "A.opens", "c.needLevel", "G.boss.opens", "G.library.opens", "G.fusion.opens", "f.from"]) assert.ok(P.includes(k), k);
        assert.match(P, /steps\.sort\(\(a, b\) => a\.lv - b\.lv\)/);
        assert.deepEqual([GM.headhunt.opens, GM.arena.opens, ...GM.conquests.chapters.map(c => c.needLevel), GM.boss.opens, GM.library.opens, GM.fusion.opens], [17, 50, 100, 250, 300, 300, 500]);
        for (const id of ["m-basics", "m-quests", "m-headhunt", "m-arena", "m-conquests", "m-hunt", "m-library", "m-fusion"]) assert.ok(P.includes(`goTo("${id}"`), id);
        assert.match(P, /Play it seriously — wins give rewards — and pick opponents you can beat/);
        assert.match(P, /Take <b>Baron Benua<\/b> for more gold, and stack the missions before they refresh/);
        assert.match(P, /but only when your field is full and a substitute can take the empty square/);
        assert.ok(PAGE.indexOf('id="m-path"') < PAGE.indexOf('id="m-basics"'), "first");
    });
    test("⚔️ Conquest missions (the user's list: mission cards from their videos): the game's 20 a chapter, 3 goals each in its words, the map, the video", () => {
        const C = GM.conquests.chapters, RE = vals.filter(v => /\{\d\}/.test(v) && v.length < 90).map(v => new RegExp("^" + v.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "\\d+") + "$"));
        assert.deepEqual(C.map(c => c.missions.length), [20, 20]);
        const ids = new Set();
        for (const c of C) for (const m of c.missions) {
            const at = `chapter ${c.n} mission ${m.n}`;
            assert.equal(m.n, c.missions.indexOf(m) + 1, at);
            assert.equal(m.goals.length, 3, at);
            for (const g of m.goals) assert.ok(vals.includes(g) || RE.some(re => re.test(g)), at + ": " + g);
            assert.ok([240, 300, 480, 600].includes(m.sec), at);
            assert.match(m.yt, /^[\w-]{11}$/, at); ids.add(m.yt);
            const img = path.join(ROOT, "images", "conquest", `c${c.n}-${String(m.n).padStart(2, "0")}.webp`);
            assert.ok(fs.existsSync(img) && fs.statSync(img).size < 40000, at + ": its map picture (small)");
        }
        assert.equal(ids.size, 40, "40 different videos");
        // (spot checks against Keazyea's videos' goal screens)
        assert.deepEqual(C[0].missions[0], { n: 1, sec: 240, goals: ["Complete the level within 240 sec", "Capture all castles", "Complete the level within 200 sec"], yt: "5KfJeUaCWpU" });
        assert.deepEqual(C[1].missions[4].goals, ["Complete the level within 600 sec", "Your castles can be captured no more than 3 times", "Complete the level within 240 sec"]);
        assert.deepEqual(C[1].missions[19].goals, ["Complete the level within 480 sec", "Capture all castles", "Capture 5 Level 5 castles"]);
        const card = PAGE.match(/const missionCard = [\s\S]*?<\/div><\/div>`; \};/)[0];
        assert.match(card, /<img src="images\/conquest\/\$\{id\}\.webp" alt="Chapter \$\{ch\}, mission \$\{m\.n\}: the map" loading="lazy" width="294" height="518">/);
        assert.match(card, /href="https:\/\/www\.youtube\.com\/watch\?v=\$\{esc\(m\.yt\)\}" target="_blank" rel="noopener noreferrer"/);
        assert.match(card, /firstGold\[m\.n - 1\]/);
        assert.match(src("conquests"), /Keazyea got all \$\{c\.stars\} stars — tap ▶ to watch how\./);
    });
    test("📜 quests (the user, 2027-01-02: \"if they get stuck on a mission … whats the best way to clear it\"): the game's daily pool + Permanent Quests, a tip for every kind, in Keazyea's words", () => {
        const Q = GM.quests;
        assert.equal(Q.perDay, 7);
        assert.equal(Q.daily.length, 16); assert.equal(Q.perm.length, 41);
        for (const q of Q.daily) { assert.ok(q.pts.every(p => [150, 175, 200].includes(p)), q.k); assert.ok(q.free || q.prem, q.k); }
        assert.deepEqual(Q.daily.filter(q => !q.free).map(q => q.k), ["toLevel4"]); // (premium only)
        assert.deepEqual([...new Set(Q.perm.filter(r => r.prem).map(r => r.d))], [1, 2, 3, 4, 5, 6, 7, 8]); // (the ⭐ Premium Quests: days 1–8)
        assert.deepEqual(Q.perm.filter(r => r.d === 1).map(r => r.t), ["Fight the boss 5 times", "Complete 12 expeditions", "Complete 60 missions in Headhunt"]);
        // every quest's text is the game's (with its {0} filled in, a range for the daily ones)
        const RE = vals.filter(v => /\{\d\}/.test(v) && v.length < 90).map(v => new RegExp("^" + v.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "\\d[\\d,]*(–\\d[\\d,]*)?") + "$"));
        for (const q of [...Q.daily, ...Q.perm].filter(q => q.k !== "passHero")) assert.ok(RE.some(re => re.test(q.t)) || vals.includes(q.t), q.t);
        assert.ok(inGame("Play as Lirael {0} times"), "Play as the pass hero (this season: Lirael; one such quest per pass hero)");
        for (const n of ["Premium Quest", "Permanent Quests", "Daily Quests", "Bonus Card", "Idle Chest", "Wooden Chest", "Epic Chest", "Clan Chest", "Magic Archer", "Immortal", "Gravedigger", "Assassins", "Butcher", "Bombers", "Calyra, Celestial Healer", "Malium the Herald of Corruption", "Cleric Tristan", "Baron Benua", "Alchemist"]) assert.ok(inGame(n), n);
        // a tip for every kind
        const T = PAGE.match(/const QTIP = \{[\s\S]*?\r?\n            \};\r?\n            QTIP\.arenaWin = QTIP\.arenaPlay; QTIP\.toLevel3 = QTIP\.toLevel4 = QTIP\.upgrade;/);
        assert.ok(T, "QTIP");
        const have = new Set([...T[0].matchAll(/\n                (\w+): \(\) =>/g)].map(m => m[1]).concat(["arenaWin", "toLevel3", "toLevel4"]));
        for (const k of new Set([...Q.daily, ...Q.perm].map(q => q.k))) assert.ok(have.has(k), "a tip for " + k);
        const tip = (k) => { const m = T[0].match(new RegExp(`\\n                ${k}: \\(\\) => ([\\s\\S]*?)(?=\\r?\\n                \\w+: \\(\\) =>|\\r?\\n            \\};)`)); assert.ok(m, k); return m[1]; };
        // Keazyea's answers (2027-01-02)
        assert.match(tip("epicHero"), /<b>Fastest:<\/b> in the campaign, a formation with just <b>2 epic heroes<\/b> and no troops — start, lose, repeat\./);
        assert.match(tip("epicHero"), /If you lose, pick a stronger epic hero, like <b>Cleric Tristan<\/b> or <b>Malium the Herald of Corruption<\/b>\./);
        assert.match(tip("arenaPlay"), /Don't lose on purpose — play the Arena seriously: wins give rewards\. Pick opponents you know you can beat; for gold, go after the <b>443<\/b> formations\./);
        assert.match(tip("ads"), /×3 gold/); assert.match(tip("ads"), /there's no rush to open chests/);
        assert.match(tip("anyChest"), /Keep a chest \(a <b>Wooden Chest<\/b>, say\) unopened until this quest comes up/);
        assert.match(tip("anyChest"), /After the Arena pass's last level \(<b>\$\{ap\.levels\}<\/b>\), its chests count too\./);
        assert.equal(GM.passes.find(p => p.kind === "arena").levels, 20); // (the user: "the chest after lvl 20")
        assert.match(tip("boss"), /the <b>demo battle<\/b> doesn't \(it's for testing troops and where they stand\)/);
        assert.match(tip("campaign"), /<b>10,000<\/b> levels, and there's no gold after level 10,000/);
        assert.match(tip("headhunt"), /brings <b>10<\/b> normal and <b>10<\/b> hard missions; the quest only counts how many you complete/);
        assert.match(tip("hero"), /its hero is yours for sure at <b>25 spins<\/b>/); assert.match(tip("hero"), /If you're desperate, buy an <b>Epic Chest<\/b>/);
        assert.match(tip("hero"), /its <b>Gold<\/b> and <b>Epic<\/b> chests can drop heroes too — Wooden chests never do/);
        assert.match(tip("kill_infantry"), /Infantry is a <b>9-unit<\/b> troop, weak to splash damage\./);
        assert.match(tip("kill_bomber"), /Troops that teleport reach them: <b>Assassins<\/b> or <b>Gravediggers<\/b>\./);
        for (const k of ["kill_bomber", "kill_infantry"]) assert.match(tip(k), /Play the <b>campaign<\/b> and <b>Headhunt<\/b> — most players in the Arena don't play/);
        assert.match(tip("upgrade"), /troops from chests come at <b>level 1<\/b> — merge them up to level 2, then 3/);
        // the 120,000 draw: level-4 troops, 6% epic (data/chests.json)
        const CH = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "chests.json"), "utf8")).gold, four = CH.chests[CH.steps.find(s => s.price === 120000).chest].rows;
        assert.equal(Math.round(100 * four.find(r => r.rar === "epic").w / four.reduce((a, r) => a + r.w, 0)), 6); assert.ok(four.every(r => r.u.every(u => u.lv === 4)));
        assert.match(tip("merge4"), /Merge two level-4 troops into a level 5\. Most players do it with the <b>120,000<\/b> gold draw — the best epic chance \(<b>6%<\/b>\), level-4 troops — and merge when they've got spares that do the same job\./);
        assert.match(tip("fusion"), /fuse <b>3 level-4 rare troops<\/b> into an epic/); assert.match(tip("fusion"), /like <b>Butchers<\/b> and <b>Bombers<\/b>/);
        assert.match(tip("heal"), /<b>Calyra, Celestial Healer<\/b> or <b>Alchemists<\/b>/);
        assert.match(tip("killHero"), /Play the <b>Arena<\/b> or the .*📚 Library/);
        // 🍀 Bonus Cards (the user, 2027-01-02: "afte ru get 200/200 lucktime" + their video S13V0xZ7C4g "WHAT ARE MULTIPLIERS???"; numbers: the game's luckyChestSequence, troopsLevel.luckyPoints, lucky_modifier_1_10)
        assert.deepEqual(GM.luck, { need: [15, 15, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200], bonusFrom: 6, bonus: [{ x: 1, pct: 65 }, { x: 2, pct: 17.5 }, { x: 3, pct: 10 }, { x: 5, pct: 5 }, { x: 10, pct: 2.5 }], points: { common: 2, rare: 4, epic: 6, legendary: 8 } });
        const bc = tip("bonusCards");
        assert.match(bc, /Every troop you get from a <b>gold draw<\/b> adds <b>luck points<\/b> — more for a higher rarity, and double for each ★/);
        assert.match(bc, /\$\{n \* 2 \*\* k\}/); // (the video's table: common 2 4 8 16, rare 4 8 16 32, epic 6 12 24 48)
        assert.match(bc, /it's <b>Lucky Time<\/b>: choose one of 3 cards \(2★\) — that's a <b>Bonus Card<\/b>/);
        assert.match(bc, /<b>Always draw the \$\{num\(120000\)\}<\/b> one \(4★\): the most epics, so the most points and the most Lucky Time\./);
        assert.match(bc, /Pick <b>Bonebreaker<\/b>, <b>Magic Archer<\/b>, <b>Immortal<\/b> or <b>Lava Golem<\/b> if one's there; if not, the highest rarity, or one you'll use \(like <b>Imps<\/b> or <b>Alchemists<\/b>\)/);
        for (const n of ["Bonebreaker", "Lava Golem", "Imp"]) assert.ok(inGame(n), n);
        assert.match(tip("expedition"), /Send your <b>highest-rarity heroes<\/b>.*while you play.*before you sleep/);
        assert.deepEqual(GM.expeditions.tasks.map(t => t.sec), [7200, 21600, 43200]); // (the user's 2 h, 6 h, 12 h)
        assert.equal(GM.expeditions.factionChestEvery, 6); assert.match(tip("expTroops"), /every <b>\$\{G\.expeditions\.factionChestEvery\}<\/b> expeditions for a faction give a 2★ troop/);
        assert.match(tip("undeadWin"), /<b>Every Undead hero on your field counts<\/b>: with 2 Undead heroes it takes half the battles\. Want gold at the same time\? <b>Baron Benua<\/b> \+ 1 Undead hero takes twice the battles, but his Gold Mark brings in more gold — time or gold, your pick\./);
        assert.match(tip("wheel"), /A <b>×10 spin counts as 10<\/b>, so one ×10 clears it — best when the wheel has <b>Immortals<\/b>\. Or take the <b>free spin<\/b> each day\./);
        assert.match(tip("golden"), /seems to have been taken out/);
        assert.match(tip("passHero"), /the free pass gives it/); assert.match(tip("legendaryHero"), /<b>2 legendary heroes<\/b> and no troops/);
        // "1 times" → once; Permanent Quests only up to the season's length; the season from its first day (on the day one ends, the next one's day 1)
        assert.match(PAGE, /const qText = \(t\) => esc\(t\)\.replace\(\/\\b1 times\\b\/, "once"\);/);
        assert.match(src("quests"), /const perm = Q\.perm\.filter\(r => !len \|\| r\.d <= len\)/);
        assert.match(PAGE, /const qSeason = \(\) => G\.seasonSchedule\.find\(x => x\.from <= today\(\) && today\(\) < x\.to\);/);
        assert.ok(GM.seasonSchedule.every(s => (Date.parse(s.to) - Date.parse(s.from)) / 864e5 === 21), "21-day seasons");
    });
    test("🎓 merging: field full + a substitute; no Tank on the bench → a ranged troop plays instead; Archive troops: no fusion, no merging", () => {
        const m = PAGE.match(/<div class="md-good" id="tipMerge">[\s\S]*?<\/div>/)[0];
        assert.match(m, /every square on your field is filled<\/b> and you have a <b>substitute<\/b>/);
        assert.match(m, /<b>no other Tank on your bench<\/b> means a ranged troop ends up playing in their place/);
        assert.match(m, /Troops in the <b>Archive<\/b> don't show up in the <a href="#m-fusion" data-open="m-fusion">⚗️ Temple of Fusion<\/a>, and you can't merge them\./);
    });
    test("🦸 getting heroes (the user, 2027-01-02): the battle pass, the Clan Shop, and the Wheel of Fortune's hero x1 for sure at 25 spins — in 🦸 Heroes", () => {
        const h = PAGE.match(/<div class="md-good" id="tipHeroes">[\s\S]*?<\/div>/)[0];
        assert.match(h, /the <b>battle pass<\/b>, the <b>Clan Shop<\/b> \(a legendary hero every day\) and, now and then, the <b>Wheel of Fortune<\/b> — its hero x1 is yours for sure at <b>25 spins<\/b>/);
        const odds = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "odds.json"), "utf8"));
        for (const w of odds.wheels) assert.ok(w.steps.some(st => st.at === 25 && st.name === w.heroName + " x1"), w.heroName + ": x1 at 25 spins");
        assert.match(PAGE, /the Clan Shop sells one legendary hero for/);
        assert.ok(PAGE.indexOf('id="tipHeroes"') > PAGE.indexOf("×${B.speedX} speed") && PAGE.indexOf('id="tipHeroes"') - PAGE.indexOf("×${B.speedX} speed") < 400, "under 🦸 Heroes");
    });
    test("🪙 gold: ×2 + the ad over 7,000 gold; more units; Baron Benua's Gold Mark in the game's words — and in 🎯 Headhunt", () => {
        const g = PAGE.match(/<div class="md-good" id="tipGold">[\s\S]*?<\/div>/)[0];
        assert.match(g, /<b>more than 7,000 gold<\/b>, use a <b>×2 gold<\/b> multiplier and <b>watch the ad<\/b>/);
        assert.match(g, /pick opponents with <b>more units<\/b>/);
        const quote = g.match(/"(gives an additional reward for enemy heads)"/);
        assert.ok(quote && inGame("G" + quote[1].slice(1)), "the game's own words for Gold Mark");
        assert.ok(inGame("Baron Benua") && inGame("Gold Mark"));
        assert.match(PAGE, /<div class="md-good" id="tipBaron">💡 <b>Take Baron Benua\.<\/b> His <b>Gold Mark<\/b>/);
        assert.ok(PAGE.indexOf('id="tipBaron"') > PAGE.indexOf("DRAW.headhunt") && PAGE.indexOf('id="tipBaron"') < PAGE.indexOf("DRAW.conquests"), "in 🎯 Headhunt");
    });
    test("👹 Boss: the Battle Report, the top players, the demo battle", () => {
        const b = PAGE.match(/<div class="md-good" id="tipBoss">[\s\S]*?<\/div>/)[0];
        assert.ok(inGame("Battle Report"));
        assert.match(b, /open the <b>Battle Report<\/b>: it shows which of your troops did the damage/);
        assert.match(b, /<b>top players<\/b> of the Boss ranking/);
        assert.match(b, /<b>demo battle<\/b> first — it doesn't use up a try/);
    });
    test("⚔️ Boss by Boss (the user: \"show the best formation against each bosses\" — from their videos): the game's names for every Boss, troop and hero", () => {
        const a = PAGE.indexOf('<h3 id="bossTactics">'), z = PAGE.indexOf("Try each in the demo battle.</div>");
        assert.ok(a > PAGE.indexOf("DRAW.hunt") && z > a && z < PAGE.indexOf("DRAW.headhunt"), "in 👹 Glorious Hunt");
        const t = PAGE.slice(a, z);
        assert.match(t, /From Keazyea's Boss videos — tested with one account's troops, so check yours in the demo battle\./);
        for (const [boss, alias] of [["Ashira", "Spider Queen"], ["Dagon", "Ancient Kraken"], ["Balthazar", "Fire Dragon"]]) { assert.ok(t.includes(`${boss} (${alias})`), boss); assert.ok(inGame(alias), alias); assert.ok(fs.existsSync(path.join(ROOT, "units", "boss-" + boss.toLowerCase() + ".html")), boss + "'s page"); }
        for (const n of ["Storm Mistresses", "Imp", "Necromancer", "Paladin", "Alchemist", "Drake Terror of the Seas", "Bone Dragon", "Dragon Rider", "Cleric Tristan", "Lava Golem", "Stone Golem", "Bonebreaker", "Mirage Glaive"]) assert.ok(inGame(n), n);
        assert.match(t, /<b>4<\/b> of them worked best \(more did less\)/);
        // 🪜 step by step (the user, 2027-01-02: "for the boss the tips and all can be in the form of steps … pick heroe pick equipments etc")
        const steps = t.match(/<div class="md-good" id="bossSteps">[\s\S]*?<\/ol><\/div>/)[0];
        assert.deepEqual([...steps.matchAll(/<li><b>([^<]+)<\/b>/g)].map((m) => m[1]), ["🪖 Troops", "📍 Where they stand", "🦸 Heroes", "🛡️ Equipment", "🔁 Test"]);
        assert.match(steps, /\$\{G\.boss\.demoGems\} 💎, no try used — and it doesn't count for quests/);
        const boxes = [...t.matchAll(/<div class="md-boss"><b>([^<]+)<\/b><ol class="md-steps">([\s\S]*?)<\/ol>/g)];
        assert.deepEqual(boxes.map((m) => m[1].split(" ")[1]), ["Ashira", "Dagon", "Balthazar", "Kalidor", "Shai-Khold"]);
        const order = ["🪖 Troops", "📍 Where they stand", "🦸 Heroes", "🛡️ Equipment", "⚔️ In the battle", "🔁 Test"];
        for (const [, name, body] of boxes) {
            const got = [...body.matchAll(/<li><b>([^<:]+):<\/b>/g)].map((m) => m[1]);
            assert.equal(got[0], "🪖 Troops", name); // (troops always first)
            assert.deepEqual(got, order.filter((k) => got.includes(k)), name + ": the same order every time");
            assert.equal(got.length, (body.match(/<li>/g) || []).length, name);
        }
        assert.match(t, /Press the <b>retreat<\/b> button on his first and second skills — not on the third: it can't be dodged/);
        assert.match(t, /The Absorption set doesn't help: it's only for reflected damage\./);
        // 🏜️ Kalidor (the user: "take the newest one with the most updated version of the boss") — their own words on screen, the game's names
        assert.ok(t.includes("<b>🏜️ Kalidor</b>") && fs.existsSync(path.join(ROOT, "units", "boss-kalidor.html")), "Kalidor and his page");
        for (const n of ["Wind Mantle", "Kalidor has increased resistance to ranged unit attacks.", "Headless", "Assassins", "Monk", "Royal Guard", "Iron Guards", "Firetamer Anavin", "Lirael", "Mirage"]) assert.ok(inGame(n), n);
        assert.match(t, /His <b>Wind Mantle<\/b> takes <b>30%<\/b> off ranged damage/);
        assert.match(t, /<b>Bonebreakers<\/b> did the most damage, then <b>Lava Golems<\/b>, <b>Storm Mistresses<\/b> and <b>Headless<\/b>\. <b>Iron Guards<\/b>, <b>Stone Golems<\/b> and <b>Paladins<\/b> weren't worth a place\./);
        assert.match(t, /<b>Firetamer Anavin<\/b> did best — she can't die, and she buffs your troops \(<b>28\.69M → 34\.87M<\/b>/);
        assert.match(t, /The Absorption set is useless — he has no reflected damage\./);
        // the formation: 7 rows of 7, as on Keazyea's screen (top row nearest the Boss)
        const forms = [...t.matchAll(/\$\{formation\((\[[^\]]+\])\)\}/g)].map(m => JSON.parse(m[1]).map(r => r.split(" ").flatMap(x => { const [k, n] = x.split("*"); return Array(+(n || 1)).fill(k); })));
        assert.equal(forms.length, 2, "Kalidor's and Shai-Khold's");
        const F = forms[0];
        assert.deepEqual(F.map(r => r.length), [7, 7, 7, 7, 7, 7, 7]);
        assert.deepEqual(F[0], ["mountainsChampion", "mountainsChampion", "mountainsChampion", "mountainsChampion", "mountainsChampion", "undeadHeadless", "undeadHeadless"]);
        assert.deepEqual(F[6], Array(7).fill("alchemist"));
        const cnt = {}; F.flat().forEach(k => { cnt[k] = (cnt[k] || 0) + 1; });
        assert.deepEqual(cnt, { mountainsChampion: 5, undeadHeadless: 3, assasin: 9, monk: 5, stormSpearman: 9, eliteWarrior: 4, vulkanGolem: 4, alchemist: 10 });
        for (const k of Object.keys(cnt)) assert.ok(fs.existsSync(path.join(ROOT, "images", "thumbs", k.toUpperCase() + ".jpg")), k + "'s picture");
        // ❄️ Shai-Khold (their newest Shai-Khold video): A.D.E.P.T.s in front — the game's Impenetrable shield: piercing damage × 0.25 (75% less), at every level
        assert.ok(t.includes("<b>❄️ Shai-Khold</b>") && fs.existsSync(path.join(ROOT, "units", "boss-shai-khold.html")), "Shai-Khold and his page");
        for (const n of ["A.D.E.P.T.", "Impenetrable shield", "Frost Needles", "Imp", "Lirael, Aria of Triumph", "Bone Dragon"]) assert.ok(inGame(n), n);
        assert.match(t, /Put <b>A\.D\.E\.P\.T\.s<\/b> in the <b>front row<\/b>: their Impenetrable Shield stops his piercing Frost Needles and cuts their damage by <b>75%<\/b> — even at level 1 — so the troops behind take less\. <b>Don't merge them<\/b>: 3 did better than 2\./);
        assert.match(t, /<b>Monks<\/b> and <b>Alchemists<\/b> didn't do much\./); assert.match(t, /Just swapping places added <b>1M\+<\/b> damage \(<b>30\.64M<\/b> with the formation below\)/);
        const S2 = forms[1], c2 = {}; S2.flat().forEach(k => { c2[k] = (c2[k] || 0) + 1; });
        assert.deepEqual(S2.map(r => r.length), [7, 7, 7, 7, 7, 7, 7]);
        assert.deepEqual(S2[0], ["mountainsChampion", "humanAdept", "humanAdept", "mountainsChampion", "humanAdept", "humanAdept", "mountainsChampion"], "the front row: A.D.E.P.T.s");
        assert.deepEqual(c2, { mountainsChampion: 6, humanAdept: 4, assasin: 10, imp: 19, stormSpearman: 10 });
        for (const k of Object.keys(c2)) assert.ok(fs.existsSync(path.join(ROOT, "images", "thumbs", k.toUpperCase() + ".jpg")), k + "'s picture");
    });
    test("📦 the clan chest's points: the daily quests (the user: \"i claim a 150 quest it goes 118750 … check if there's a cap\") — 7 a day, 1,200 each, none capped; 💰 443", () => {
        const C = GM.clans.chest;
        // (the game's 31 daily sets: 7 quests each, always 1,200 in all — the premium one 150, 175 or 200, the other six 1,050, 1,025 or 1,000)
        assert.deepEqual(C.quests, { perDay: 7, points: [150, 175, 200], day: 1200, free: [1000, 1050] }); assert.equal(C.members, 50, "clanConstants.maxMembersCount");
        assert.match(PAGE, /each one you claim adds its points to the chest — the same \$\{pts\.slice\(0, -1\)\.join\(", "\)\} or \$\{pts\[pts\.length - 1\]\} it gives your pass/);
        assert.match(PAGE, /up to <b>\$\{num\(all\)\}<\/b> points a player \(<b>\$\{num\(Q\.free\[0\]\)\}–\$\{num\(Q\.free\[1\]\)\}<\/b> without the premium one, by the day\) — <b>\$\{num\(all \* C\.members\)\}<\/b> a day for a full clan of \$\{C\.members\}\. There's no cap/);
        assert.match(PAGE, /The best is a <b>443<\/b>: every tile holds a troop of <b>9 units<\/b> \(any kind\), so you get the most gold as they fall\./);
    });
    test("👥 clans: share a formation (Share → a description → the chat → View; needs a hero); Weekly Activity", () => {
        for (const t of ["You shared formation", "Add a description before sharing this formation with your clan", "View clan member's formation", "You can't share a formation without a hero", "Weekly Activity", "Statistics on points players have contributed to the clan chest over the last 7 days"]) assert.ok(inGame(t), t);
        assert.match(PAGE, /<li id="tipShare"><b>Share a formation<\/b> with your clan: tap <b>Share<\/b> on your formation and add a description — it goes into the clan chat, where clanmates tap <b>View<\/b> to see it\. A formation needs a hero to be shared\./);
        assert.match(PAGE, /<b>Weekly Activity<\/b> shows their Arena fights, Boss fights and the points they've put into the <b>Clan Chest<\/b> over the last 7 days/);
    });
});
