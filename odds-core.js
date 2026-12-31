/* odds-core.js — 🎡 Spin odds (odds.html, 2026-12-31). The user, about the competitor's site: "yes u can add in both
   spinners and the wheel" — so the page shows each Kingdom Clash wheel's exact chances (a prize's weight ÷ the wheel's
   total, from data/odds.json) and lets you try it: 🎡 a wheel that spins once, and a spinner that does 10 or "until
   the guaranteed one" with the same weights and the pity ("every N spins").

   Shared by odds.html (window.OddsCore) and tests/odds.test.js (require).

   A wheel: { id, name, total, pity, prizes: [{ id, name, w, g }] }
     w     — the prize's weight; its chance is w / total
     g     — the guaranteed one (the pity gives it)
     pity  — 0 = none; N = the Nth spin since the last time you got the guaranteed prize always gives it
             (an educated guess at how "Every 100 spins is a guaranteed event hero" counts: it starts again when you get it) */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.OddsCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    // the total of every weight on a wheel (data/odds.json's total is checked against it in the tests)
    const totalOf = (wheel) => wheel.prizes.reduce((s, p) => s + p.w, 0);

    /* "1.5%", "0.01%", "21.45%", "27.5%" — the exact chance, never rounded: every wheel's total is 200 or 10,000, so a
       weight ÷ total always ends within 2 decimals of a percent; a longer one (a different total) shows all its digits. */
    function pctText(w, total) {
        if (!(total > 0) || !(w >= 0)) return "—";
        // percent = w × 100 / total, done in whole numbers so nothing like 0.1 + 0.2 creeps in
        const num = w * 100, whole = Math.floor(num / total);
        let rest = num - whole * total, dec = "";
        for (let i = 0; rest && i < 6; i++) { rest *= 10; dec += Math.floor(rest / total); rest = rest % total; }
        return (whole.toLocaleString("en-US")) + (dec ? "." + dec : "") + (rest ? "…" : "") + "%";
    }

    /* the chance (0–1) of getting the guaranteed prize at least once in n spins: 1 − (1 − p)ⁿ, or certain once n reaches
       the pity */
    function chanceAtLeastOne(wheel, n) {
        const g = wheel.prizes.find(p => p.g);
        if (!g || !(n > 0)) return 0;
        if (wheel.pity > 0 && n >= wheel.pity) return 1;
        const p = g.w / (wheel.total || totalOf(wheel));
        return 1 - Math.pow(1 - p, n);
    }

    // a chance 0–1 as a percent with 2 decimals ("39.50%"); 100% only when it's certain, 0% only when it's none
    function chanceText(c) {
        if (c >= 1) return "100%";
        if (c <= 0) return "0%";
        const t = (c * 100).toFixed(2);
        if (t === "100.00") return "99.99%";
        if (t === "0.00") return "0.01%";
        return t + "%";
    }

    // one prize, by weight; r is a number 0 ≤ r < 1 (Math.random() unless a test gives one)
    function pick(wheel, r) {
        const total = totalOf(wheel);
        let x = Math.floor((r == null ? Math.random() : r) * total);
        for (let i = 0; i < wheel.prizes.length; i++) {
            if (x < wheel.prizes[i].w) return i;
            x -= wheel.prizes[i].w;
        }
        return wheel.prizes.length - 1;
    }

    /* a spinner: keeps the pity count between spins. spin() → { i, prize, pity } (pity = the pity gave it);
       left() — spins until the pity gives the guaranteed one (0 = no pity on this wheel) */
    function spinner(wheel, rand) {
        const rnd = rand || Math.random;
        const gi = wheel.prizes.findIndex(p => p.g);
        let since = 0, spins = 0;
        return {
            get spins() { return spins; },
            left() { return wheel.pity > 0 && gi >= 0 ? wheel.pity - since : 0; },
            spin() {
                spins++; since++;
                let i = pick(wheel, rnd()), byPity = false;
                if (wheel.pity > 0 && gi >= 0 && i !== gi && since >= wheel.pity) { i = gi; byPity = true; }
                if (i === gi) since = 0;
                return { i, prize: wheel.prizes[i], pity: byPity };
            }
        };
    }

    // "Gold x1,000,000" → "1M", "Gems x300" → "300", "Gold x2,500" → "2.5K" — the short count on a wheel slice (the table has the exact one)
    function shortCount(name) {
        const m = /x([\d,]+)/.exec(name || "");
        if (!m) return "";
        const n = Number(m[1].replace(/,/g, ""));
        if (n >= 1e6) return (n / 1e6) + "M";
        if (n >= 1e4 || (n >= 1000 && n % 1000 === 0)) return (n / 1000) + "K";
        if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "K";
        return String(n);
    }

    // the picture on a slice / a table row, from the prize's kind
    function iconOf(prize) {
        const id = prize.id || "";
        if (/^(hero_|mythHero)/.test(id)) return "🦸";
        if (/^squad_/.test(id)) return "🪖";
        if (/_Gold_/.test(id)) return "🪙";
        if (/_Gem_/.test(id)) return "💎";
        if (/^BadgesX2/.test(id)) return "✖️2";
        if (/roulette_spin/.test(id)) return "🧲";
        if (/^selection_.*Weapon/i.test(id)) return "🗡️";
        if (/^selection_.*Armor/i.test(id)) return "🛡️";
        return "🎁";
    }

    return { totalOf, pctText, chanceAtLeastOne, chanceText, pick, spinner, shortCount, iconOf };
});
