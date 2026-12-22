/* data/guide-units.json — what the 🧭 KIH Guide knows about every troop and hero
   (tools/build-guide-data.js): up to date with the game data, and every picture,
   pairing and number in it points at something real.
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const B = require("../tools/build-guide-data.js");
const G = require("../games-core.js");
const D = JSON.parse(fs.readFileSync(B.OUT, "utf8"));

describe("data/guide-units.json", () => {
    test("is what the game data gives today (re-run: node tools/build-guide-data.js)", () => {
        assert.deepEqual(D, B.build());
    });
    test("tools/build-unit-pages.js makes it again with the unit pages", () => {
        assert.match(fs.readFileSync(path.join(ROOT, "tools/build-unit-pages.js"), "utf8"), /require\(path\.join\(__dirname, "build-guide-data\.js"\)\)\.write\(\)/);
    });
    test("every troop and hero Troops & Heroes shows, with its numbers at every level", () => {
        const units = G.unitsFromFiles(f => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8")));
        assert.deepEqual(D.units.map(u => u.k), units.map(u => u.key));
        D.units.forEach((u, i) => {
            const src = units[i];
            assert.equal(u.n, src.name);
            assert.ok(["troop", "hero"].includes(u.t), u.k);
            assert.deepEqual(u.L, src.levels.map(l => [l.level, l.hp, l.atk, l.def, l.count, l.power]), u.k);
            assert.ok(u.L.every((r, j) => j === 0 || r[0] > u.L[j - 1][0]), "levels in order: " + u.k);
            assert.ok(fs.existsSync(path.join(ROOT, u.img)), "picture: " + u.img);
            if (u.roles) assert.equal(u.t, "troop", "only troops have roles: " + u.k);
            if (u.tal) assert.equal(u.t, "hero", "only heroes have talents: " + u.k);
        });
    });
    test("roles, range, abilities and talents as the game has them", () => {
        const by = (n) => D.units.find(u => u.n === n);
        assert.deepEqual(by("Monk").roles, ["Tank"]);
        assert.equal(by("Monk").rng, 1.2);
        assert.equal(by("Archers").rng, 999);
        assert.equal(by("Inquisitor Durand").tal.n, "Immutability");
        assert.equal(by("Inquisitor Durand").ab[0].n, "Righteous Flame");
        assert.deepEqual(by("Inquisitor Durand").ab[0].x.dmg[9], [10, 800]);
        assert.deepEqual(by("Dragon Rider").tal.s[0].v[9], [10, 25]);
    });
    test("every pairing points at a unit and a reason; each reason is kept once", () => {
        const keys = new Set(D.units.map(u => u.k));
        assert.equal(new Set(D.why).size, D.why.length);
        D.units.forEach(u => (u.pr || []).forEach(g => {
            assert.ok(g.t && (g.i.length || g.note), u.k); // a note only: Bumi's Sand Storm helps every troop
            g.i.forEach(([k, w]) => { assert.ok(keys.has(k), k); assert.equal(typeof D.why[w], "string", u.k); });
        }));
        const monk = D.units.find(u => u.n === "Monk");
        assert.deepEqual(monk.pr[0].i.map(([k]) => D.units.find(u => u.k === k).n), ["Dragon Rider", "Inquisitor Durand", "Lirael, Aria of Triumph"]);
    });
});
