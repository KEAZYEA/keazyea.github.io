/* ⚔️ Warband in 3D (warband3d.js): every troop and hero gets a model that fits it — its body from what it
   is, its weapon from how it fights (nothing that shoots is given a sword; nothing that fights up close a
   bow) — and the camera's sums are right. (The drawing itself is checked in Chrome.) Run:  npm test */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const W = require("../warband-core.js");
const W3 = require("../warband3d.js");
const { loadUnits } = require("../api/_units.js");

const cat = W.catalog(loadUnits());
const byName = (n) => Object.values(cat).find(c => c.name === n);
const RANGED = ["bow", "crossbow", "throwaxe", "spear", "bomb", "staff"], MELEE = ["sword", "swordShield", "axe", "hammer", "lance", "daggers", "fists"];

test("every unit: a body and a weapon that fit how it fights", () => {
    const bodies = {};
    Object.values(cat).forEach(c => {
        const b = W3.bodyOf(c), w = W3.weaponOf(c);
        assert.ok(["biped", "golem", "dragon", "bird", "spider", "toad", "siege", "elemental"].includes(b), c.name + ": " + b);
        if (b === "biped") assert.ok((c.attack === "Ranged" ? RANGED : MELEE).includes(w), `${c.name} (${c.attack}) holds a ${w}`);
        bodies[b] = (bodies[b] || 0) + 1;
    });
    assert.ok(bodies.biped >= 55, "most are people");
    assert.deepEqual(Object.keys(bodies).sort(), ["biped", "bird", "dragon", "elemental", "golem", "siege", "spider", "toad"]);
});
test("…as they are: archers have bows, the catapult's a catapult, the dragons dragons", () => {
    const is = (n, body, weapon) => { const c = byName(n); assert.ok(c, n); assert.equal(W3.bodyOf(c), body, n); if (weapon) assert.equal(W3.weaponOf(c), weapon, n); };
    is("Archers", "biped", "bow"); is("Huntress", "biped", "bow"); is("Vengar, Grim Arbalister", "biped", "crossbow");
    is("Sorcerer's Apprentice", "biped", "staff"); is("Necromancer", "biped", "staff"); is("Calyra, Celestial Healer", "biped", "staff");
    is("Bombers", "biped", "bomb"); is("Axe Throwers", "biped", "throwaxe"); is("Bone Spearthrower", "biped", "spear");
    is("Infantry", "biped", "swordShield"); is("Paladin", "biped", "hammer"); is("Assassins", "biped", "daggers"); is("Monk", "biped", "fists"); is("Lancer", "biped", "lance"); is("Butcher", "biped", "axe");
    is("Catapult", "siege"); is("Cursed Catapult", "siege"); is("Bone Dragon", "dragon"); is("Dragon Rider", "dragon"); is("Drake Terror of the Seas", "dragon");
    is("Phoenix", "bird"); is("Battle Golem", "golem"); is("Stone Golem", "golem"); is("Lava Golem", "golem");
    is("Explosive Spider", "spider"); is("Giant Toad", "toad"); is("Air Elemental", "elemental");
});
test("the camera's sums: what it looks at lands in the middle of the screen; nearer is bigger", () => {
    const M = W3._m, vp = M.mul(M.persp(0.62, 1.5, 0.1, 80), M.lookAt([0, 8, 6], [0, 0, 0.35], [0, 1, 0]));
    const ndc = (p) => { const q = M.xf(vp, p); return [q[0] / q[3], q[1] / q[3]]; };
    const c = ndc([0, 0, 0.35]);
    assert.ok(Math.abs(c[0]) < 1e-6 && Math.abs(c[1]) < 1e-6, JSON.stringify(c));
    const near = ndc([1, 0, 3])[0] - ndc([0, 0, 3])[0], far = ndc([1, 0, -3])[0] - ndc([0, 0, -3])[0];
    assert.ok(near > far && far > 0, "a square nearer the camera is wider on the screen");
    // turning in place: in order, and back again
    const m = M.ID(); M.ry(m, 0.7); M.ry(m, -0.7);
    assert.ok(Array.from(m).every((v, i) => Math.abs(v - M.ID()[i]) < 1e-6));
    const t = M.tr(M.ID(), 1, 2, 3), p = M.xf(M.rx(t, Math.PI / 2), [0, 1, 0]);
    assert.ok(Math.abs(p[0] - 1) < 1e-6 && Math.abs(p[1] - 2) < 1e-6 && Math.abs(p[2] - 4) < 1e-6, "rotate, then move: " + p);
});
