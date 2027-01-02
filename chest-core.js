/* chest-core.js — 📦 Chests on Spin odds (odds.html, 2026-12-31). The user: "can u do like a chest opening trial and 350
   chest and 3000 chest and all that, 120k draw etc... so people can get confidence/test it out before it comes."

   data/chests.json (the game's own drop tables) → each chest's exact chances, and opening as many as you like.
   Shared by odds.html (window.ChestCore) and tests/chests.test.js (require).

   A chest: { count, troopW, heroW, troop: { rows: [{ rar, w, u: [{ id, n, w, lv }] }] }, hero: { rows: [{ rar, w, u: [{ id, n, w, c }] }] } }
     troopW : heroW — a troop or a hero; then a row by its weight (a rarity and level), then a unit in it by its weight
     u.r    — the unit's own rarity (a row's rar is only the game's label for it: the Gold Chest's "rare" hero row has epic
              heroes in it, the Epic Chest's "epic" one 5 rare heroes) — the chances by rarity go by u.r
     count  — how many chests one buy is (the Legendary Bundle: 10 Epic Chests)
   🃏 Troops for gold: { steps: [{ n, price, chest, stars }], chests: { id: troop part } } — the nth draw (from 0) costs
     steps[n].price; from the last step's n on, you pick a 1★–4★ card, each its own price and chest. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.ChestCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";
    const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
    const add = (x, y) => { const d = x.den * y.den / gcd(x.den, y.den), n = x.num * (d / x.den) + y.num * (d / y.den), g = gcd(n, d); return { num: n / g, den: d / g }; };
    const sum = (L) => L.reduce((s, x) => s + x.w, 0);

    /* every result one chest can give, with its exact chance as a fraction { num, den } (the same unit at the same level
       from two rows added together), the most likely first */
    function outcomes(chest) {
        const tw = chest.troop ? chest.troopW : 0, hw = chest.hero ? chest.heroW : 0, top = tw + hw, m = new Map();
        for (const [kind, w, part] of [["troop", tw, chest.troop], ["hero", hw, chest.hero]]) {
            if (!part || !w) continue;
            const rs = sum(part.rows);
            for (const r of part.rows) {
                const us = sum(r.u);
                for (const u of r.u) {
                    const key = kind + ":" + u.id + ":" + (u.lv || 0), f = { num: w * r.w * u.w, den: top * rs * us };
                    const o = m.get(key);
                    if (o) Object.assign(o, add(o, f));
                    else { const g = gcd(f.num, f.den); m.set(key, { key, kind, id: u.id, n: u.n, rar: u.r || r.rar, lv: u.lv || 0, c: u.c || 1, p: !!u.p, num: f.num / g, den: f.den / g }); }
                }
            }
        }
        return [...m.values()].sort((a, b) => b.num / b.den - a.num / a.den || a.n.localeCompare(b.n));
    }
    // the chance of each rarity (troops and heroes apart; withLv: each troop level apart too), as fractions, troops first
    function byRarity(chest, withLv) {
        const m = new Map();
        for (const o of outcomes(chest)) {
            const lv = withLv && o.kind === "troop" ? o.lv : 0, k = o.kind + ":" + o.rar + ":" + lv, x = m.get(k);
            m.set(k, x ? { ...x, ...add(x, o) } : { kind: o.kind, rar: o.rar, lv, num: o.num, den: o.den });
        }
        const R = ["common", "rare", "epic", "legendary", "mythic"];
        return [...m.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "troop" ? -1 : 1) || R.indexOf(a.rar) - R.indexOf(b.rar) || a.lv - b.lv);
    }
    // 🎯 the chance of at least one of something (its chance f = { num, den }) in k chests: 1 − (1 − f)^k
    const atLeastOne = (f, k) => 1 - Math.pow(1 - f.num / f.den, k);

    // one result by weight, the game's way: troop or hero, then a row, then a unit (rnd() → 0 ≤ r < 1)
    function pickW(list, rnd) { let x = rnd() * sum(list); for (const it of list) { if (x < it.w) return it; x -= it.w; } return list[list.length - 1]; }
    function openOne(chest, rnd) {
        const tw = chest.troop ? chest.troopW : 0, hw = chest.hero ? chest.heroW : 0;
        const kind = rnd() * (tw + hw) < tw ? "troop" : "hero", part = chest[kind];
        const r = pickW(part.rows, rnd), u = pickW(r.u, rnd);
        return kind + ":" + u.id + ":" + (u.lv || 0);
    }
    /* open n buys of a chest (each buy = chest.count chests): { key: how many } — counts, so 100,000 opens stay small */
    function openMany(chest, n, rnd) {
        rnd = rnd || Math.random;
        const got = {};
        for (let i = 0, k = n * (chest.count || 1); i < k; i++) { const key = openOne(chest, rnd); got[key] = (got[key] || 0) + 1; }
        return got;
    }

    /* 🃏 troops for gold: n draws, having made `done` already; from the last step on, the card picked (1–4 stars).
       → { gold, draws: [{ chest, price }] grouped: { chestId: { draws, gold } } } */
    function goldPlan(G, done, n, stars) {
        const steps = G.steps, lastN = steps[steps.length - 1].n, base = steps.filter(s => s.n < lastN), top = steps.filter(s => s.n === lastN);
        const card = top.find(s => s.stars === stars) || top[0];
        const plan = {}; let gold = 0;
        for (let i = done; i < done + n; i++) {
            const s = i < lastN ? base.find(x => x.n === i) : card;
            gold += s.price;
            const p = plan[s.chest] || (plan[s.chest] = { draws: 0, gold: 0, stars: s.stars });
            p.draws++; p.gold += s.price;
        }
        return { gold, plan, lastN, cards: top };
    }
    // the troop part of a gold draw's chest as a chest (troops only)
    const goldChest = (G, id) => ({ count: 1, troopW: 1, heroW: 0, troop: G.chests[id] });

    return { outcomes, byRarity, atLeastOne, openOne, openMany, goldPlan, goldChest, add, gcd };
});
