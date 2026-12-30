// 🕸️ The stat hexagon on a troop/hero card and in Compare (troopsandheroes.html):
// each corner is where the unit ranks among every troop (or hero) at its level.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const PAGE = fs.readFileSync(path.join(ROOT, "troopsandheroes.html"), "utf8");
const BUNDLE = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "bundle.json"), "utf8"));

// the chart's own code, cut out of the page
function chartCode() {
    const start = PAGE.indexOf("const RADAR_AXES");
    const tap = PAGE.indexOf("function radarTap(g)", start);
    const end = PAGE.indexOf("\n            }\n", tap);
    assert.ok(start > 0 && tap > start && end > tap, "the chart code is in the page");
    return PAGE.slice(start, end + 14);
}

// units the way the page lists them: shown, with levels, sorted by level
function units(metaFile, levelFile, idKey) {
    const meta = BUNDLE[metaFile], byId = {};
    Object.values(BUNDLE[levelFile]).forEach(e => (byId[e[idKey]] = byId[e[idKey]] || []).push(e));
    return Object.keys(meta).filter(k => byId[k] && meta[k].isDisplayed !== false)
        .map(k => ({ key: k, displayName: k, meta: meta[k], levels: byId[k].sort((a, b) => a.level - b.level) }));
}

function load() {
    const ctx = { troopList: units("troops.json", "troopsLevel.json", "troopId"), heroList: units("hero.json", "heroLevel.json", "heroId") };
    vm.createContext(ctx);
    vm.runInContext(chartCode() + "\nObject.assign(globalThis, { RADAR_AXES, radarRank, radarPool, radarVal, renderStatRadar });", ctx);
    return ctx;
}

const axis = (c, key) => c.RADAR_AXES.find(a => a.key === key);
// a corner's number: Health and Attack for the whole squad (× Count), the rest as they are
const SQUAD = ["health", "attack"];
const cornerVal = (row, key) => SQUAD.includes(key) ? row[key] * (row.count > 1 ? row.count : 1) : row[key];

test("six corners: health, attack, defense, move speed, range, attack speed (lower is better)", () => {
    const c = load();
    assert.strictEqual(JSON.stringify(c.RADAR_AXES.map(a => a.key)), JSON.stringify(["health", "attack", "defense", "moveSpeed", "attackRange", "aspd"]));
    assert.strictEqual(JSON.stringify(c.RADAR_AXES.filter(a => a.lowerBetter).map(a => a.key)), JSON.stringify(["aspd"]));
});

test("rank: the best at a stat sits on the edge, the lowest in the middle, ties share the middle of their places", () => {
    const c = load();
    for (const L of [1, 5, 10]) {
        for (const a of c.RADAR_AXES) {
            const vals = c.troopList.map(u => cornerVal(u.levels[L - 1], a.key));
            const best = a.lowerBetter ? Math.min(...vals) : Math.max(...vals);
            const worst = a.lowerBetter ? Math.max(...vals) : Math.min(...vals);
            c.troopList.forEach(u => {
                const r = c.radarRank(u, L, a, c.troopList), v = cornerVal(u.levels[L - 1], a.key);
                const others = vals.length - 1;
                assert.strictEqual(r.n, others, `${u.key} is ranked against the other ${others}`);
                const ov = o => cornerVal(o.levels[L - 1], a.key);
                const beats = c.troopList.filter(o => o !== u && (a.lowerBetter ? ov(o) > v : ov(o) < v)).length;
                const ties = c.troopList.filter(o => o !== u && ov(o) === v).length;
                assert.strictEqual(r.beats, beats); assert.strictEqual(r.ties, ties);
                assert.ok(Math.abs(r.score - (beats + ties / 2) / others) < 1e-12);
                if (v === best && ties === 0) assert.strictEqual(r.score, 1, `${u.key} best ${a.key} at L${L}`);
                if (v === worst && ties === 0) assert.strictEqual(r.score, 0, `${u.key} lowest ${a.key} at L${L}`);
            });
        }
    }
    // attack speed is seconds between attacks: the fastest (lowest) troop ranks highest
    const as = axis(c, "aspd");
    const fastest = c.troopList.reduce((m, u) => u.levels[0].aspd < m.levels[0].aspd ? u : m);
    const slowest = c.troopList.reduce((m, u) => u.levels[0].aspd > m.levels[0].aspd ? u : m);
    assert.ok(c.radarRank(fastest, 1, as, c.troopList).score > c.radarRank(slowest, 1, as, c.troopList).score);
});

test("Health and Attack are the squad's (× Count); a single hero, Defense and the speeds are as they are", () => {
    const c = load();
    const row = { health: 600, attack: 195, defense: 20, aspd: 1.2, count: 3 };
    assert.strictEqual(c.radarVal(row, axis(c, "health")), 1800);
    assert.strictEqual(c.radarVal(row, axis(c, "attack")), 585);
    assert.strictEqual(c.radarVal(row, axis(c, "defense")), 20);
    assert.strictEqual(c.radarVal(row, axis(c, "aspd")), 1.2);
    assert.strictEqual(c.radarVal({ health: 20000, count: 1 }, axis(c, "health")), 20000);
    assert.strictEqual(c.radarVal({ health: 500 }, axis(c, "health")), 500, "no Count: one unit");
    assert.strictEqual(c.radarVal({}, axis(c, "health")), undefined);
});

test("a troop is ranked with troops, a hero with heroes, a troop against a hero with both", () => {
    const c = load();
    const t = c.troopList[0], h = c.heroList[0];
    assert.strictEqual(c.radarPool([t]).list, c.troopList);
    assert.strictEqual(c.radarPool([h, c.heroList[1]]).list, c.heroList);
    const mixed = c.radarPool([t, h]);
    assert.strictEqual(mixed.list.length, c.troopList.length + c.heroList.length);
    assert.strictEqual(mixed.word, "troops and heroes");
    // a unit outside the list (a hidden summon) is still ranked against all of it
    const ghost = { key: "ghost", displayName: "Ghost", levels: c.troopList[0].levels };
    assert.strictEqual(c.radarRank(ghost, 1, axis(c, "health"), c.troopList).n, c.troopList.length);
});

test("the card's chart: six corners with the unit's own numbers; Compare: two shapes, a legend, the second dashed", () => {
    const c = load();
    const archer = c.troopList.find(u => u.key === "archer");
    const one = c.renderStatRadar([{ unit: archer, level: 1 }]);
    assert.strictEqual((one.match(/class="rax"/g) || []).length, 6);
    const lv = archer.levels[0];
    ["health", "attack", "defense", "moveSpeed", "attackRange", "aspd"].forEach(k =>
        assert.match(one, new RegExp(`class="rval"[^>]*>${cornerVal(lv, k).toLocaleString("en-US", { maximumFractionDigits: 3 })}<`), k));
    // Archers come 3 to a squad: 3 × 600 health, 3 × 195 attack
    assert.strictEqual(lv.count, 3);
    assert.match(one, /class="rval"[^>]*>1,800</); assert.match(one, /class="rval"[^>]*>585</);
    assert.match(one, /Health and Attack are all 3 units together \(3 × 600 health, 3 × 195 attack\)/);
    assert.match(one, /archer&lt;\/b&gt; 1,800 \(3 × 600\): better than/);
    assert.match(one, /among all \d+ troops at level 1/);
    assert.doesNotMatch(one, /th-radar-legend/);
    assert.strictEqual((one.match(/class="rshape"/g) || []).length, 1);

    const general = c.heroList.find(u => u.key === "general");
    const two = c.renderStatRadar([{ unit: archer, level: 1 }, { unit: general, level: 7 }]);
    assert.strictEqual((two.match(/class="rshape"/g) || []).length, 2);
    assert.match(two, /th-radar-legend[\s\S]*archer \(Lvl 1\)[\s\S]*general \(Lvl 7\)/);
    assert.match(two, /stroke="#e76624" stroke-dasharray="6 4"/);
    assert.match(two, /troops and heroes/);
    assert.match(two, /Health and Attack count every unit in a squad/);
    // Compare's right side on its own keeps its colour (orange, dashed)
    const right = c.renderStatRadar([{ unit: archer, level: 1, slot: 1 }]);
    assert.match(right, /class="rshape"[^>]*stroke="#e76624" stroke-dasharray="6 4"/);
    assert.match(c.renderStatRadar([{ unit: archer, level: 1, slot: 0 }]), /class="rshape"[^>]*stroke="#338ced"\/>/);
    // every fill comes before the first outline, so a shape never hides the other's line
    assert.ok(two.lastIndexOf('class="rfill"') < two.indexOf('class="rshape"'));
});

test("names are escaped in the chart, its label and its tips", () => {
    const c = load();
    const bad = { key: "x", displayName: `<img src=x onerror=alert(1)>"`, levels: c.troopList[0].levels };
    const html = c.renderStatRadar([{ unit: bad, level: 1 }, { unit: c.troopList[1], level: 1 }]);
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /onerror=alert\(1\)>"/);
    assert.strictEqual(c.renderStatRadar([{ unit: bad, level: 11 }]), "", "no chart for a level the unit doesn't have");
});

test("the chart sits on the unit card under its badges, in Compare under both badges, and under one side picked alone", () => {
    // (between them since 2026-12-30: the card's "⚔️ Compare with…" button)
    assert.match(PAGE, /renderRoleBadges\(selectTroop\.key, selectTroop\.meta\)\}\s*<div class="th-cmp-jump"><button type="button" class="th-cmp-btn" onclick="compareFromCard\(\)">⚔️ Compare with…<\/button><\/div>\s*\$\{renderStatRadar\(\[\{ unit: selectTroop, level: parseInt\(troopsLevel\) \}\]\)\}/);
    // Compare with only one side picked: its chart, in that side's colour
    assert.match(PAGE, /renderRoleBadges\(selected\.key, selected\.meta\)\}<\/td><\/tr>\s*<tr><td colspan="2">\$\{radarFold\(renderStatRadar\(\[\{ unit: selected, level: parseInt\(level\), slot: isLeft \? 0 : 1 \}\]\)\)\}/);
    assert.match(PAGE, /renderRoleBadges\(selectright\.key, selectright\.meta\)\}<\/td>\s*<\/tr>\s*<tr><td colspan="3">\$\{radarFold\(renderStatRadar\(\[\{ unit: selectleft, level: parseInt\(leftLevel\) \}, \{ unit: selectright, level: parseInt\(rightLevel\) \}\]\)\)\}/);
    // 📱 a phone opens Compare with the chart folded (stats first); a computer with it open; a tap is remembered
    assert.match(PAGE, /const open = radarOpen === null \? !window\.matchMedia\("\(max-width: 700px\)"\)\.matches : radarOpen;/);
    assert.match(PAGE, /<details class="radar-fold"\$\{open \? " open" : ""\} ontoggle="radarOpen = this\.open">/);
});
