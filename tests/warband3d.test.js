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

// 📐 the troop book frames each model: the whole of it — turning, attacking, using its ability, wings
// beating — inside the frame, centred top to bottom, and as big as that allows (not small in a corner).
// Checked against far more poses and angles than the fit itself looks at, so nothing slips out between.
test("📐 the troop book: every model fits its frame in every move and at every turn, centred, filling it", () => {
    const m = W3._m, eng = { mesh: (g) => g };
    const base = { walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false };
    Object.values(cat).forEach((c, n) => {
        const M = m.buildModel(eng, c), s = M.scale || 1, u = { ...base, model: M };
        // a squad is three figures, in the book as in a fight
        const one = Object.values(M.bonePts).reduce((t, l) => t + l.length, 0);
        assert.equal(m.posedPoints(M, s, m.poseOf(u, 0)).length, one * (M.squad ? 3 : 1), c.name + (M.squad ? ": three figures" : ": one"));
        const poses = [];
        for (let k = 0; k < 36; k++) poses.push(m.poseOf(u, k * 0.1));
        [(Math.PI / 2 - 1) / 7, (3 * Math.PI / 2 - 1) / 7].forEach(now => {
            for (let k = 1; k < 20; k++) poses.push(m.poseOf({ ...u, atkAt: now - k * 0.05 * 0.36 }, now), m.poseOf({ ...u, castAt: now - k * 0.05 * 0.62 }, now));
        });
        // the farthest out at each height (every 1 cm), over all those poses
        const far = new Map();
        poses.forEach(pose => m.posedPoints(M, s, pose).forEach(p => { const k = Math.round(p[1] * 100), r = Math.hypot(p[0], p[2]); if (!(far.get(k) >= r)) far.set(k, r); }));
        // three frame shapes for a few, the book's own for the rest
        (n % 10 ? [1 / 0.95] : [1 / 0.95, 150 / 170, 1.4]).forEach(asp => {
            const fit = m.previewFit(M, s, asp), view = m.mul(m.persp(m.PV_FOV, asp, 0.1, 80), m.lookAt(m.previewCam(fit.d, fit.ty, 0), [0, fit.ty, 0], [0, 1, 0]));
            let x = 0, lo = Infinity, hi = -Infinity;
            const at = (r, y) => { for (let t = 0; t < 64; t++) { const a = t / 64 * Math.PI * 2, q = m.ndcOf(view, [Math.cos(a) * r, y, Math.sin(a) * r]); assert.ok(q, `${c.name}: in front of the camera`); x = Math.max(x, Math.abs(q[0])); lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } };
            far.forEach((r, k) => at(r, k / 100));
            at(0.56, 0); at(0.5, -0.14);   // its stand
            const where = `${c.name} at ${asp.toFixed(2)}: x ±${x.toFixed(3)}, y ${lo.toFixed(3)}…${hi.toFixed(3)}`;
            assert.ok(x <= 0.92 && lo >= -0.92 && hi <= 0.92, where + " — inside the frame");
            assert.ok(Math.abs(hi + lo) / 2 < 0.03, where + " — centred top to bottom");
            assert.ok(x >= 0.84 || hi - lo >= 1.68, where + " — as big as the frame allows");
        });
    });
});
