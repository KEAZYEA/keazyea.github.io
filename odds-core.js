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
       spin(10) — the Wheel of Fortune's "Spin 10 times": ONE prize, ×10 (the user, 2027-01-01: "the x10 spin gives
       x10 of the same item"), counted as 10 spins;
       left() — spins until the pity gives the guaranteed one (0 = no pity on this wheel) */
    function spinner(wheel, rand) {
        const rnd = rand || Math.random;
        const gi = wheel.prizes.findIndex(p => p.g);
        let since = 0, spins = 0;
        return {
            get spins() { return spins; },
            left() { return wheel.pity > 0 && gi >= 0 ? wheel.pity - since : 0; },
            spin(times) {
                const k = Math.max(1, Math.floor(times) || 1);
                spins += k; since += k;
                let i = pick(wheel, rnd()), byPity = false;
                if (wheel.pity > 0 && gi >= 0 && i !== gi && since >= wheel.pity) { i = gi; byPity = true; }
                if (i === gi) since = 0;
                return { i, prize: wheel.prizes[i], pity: byPity, times: k };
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

    // 🖼️ a prize's picture, if it has one: a hero's or a troop's portrait (images/thumbs), the 🛡️ armor / 🗡️ weapon you
    // pick (images/gear); gold, gems, horseshoes, Double Gold and the Elevate / Dread chests have none (their icon instead)
    const GEAR_IMG = { Armor: "images/gear/armor-of-devourment.jpg", Weapon: "images/gear/hammer-of-devourment.jpg" };
    function imgOf(prize) {
        const id = prize.id || "", m = /^(?:hero|squad)_([A-Za-z0-9]+)_/.exec(id);
        if (m) return "images/thumbs/" + m[1].toUpperCase() + ".jpg";
        const s = /^selection_\w*?(Armor|Weapon)_/.exec(id);
        return s ? GEAR_IMG[s[1]] : null;
    }
    // the game's event board: 16 prizes in reading order — 5 along the top, then a left and a right one for each of the 3
    // rows down the sides, then 5 along the bottom. cellOf(i) = [row, col] on its 5×5 grid; RING = the order round it, clockwise.
    function cellOf(i) {
        if (i < 5) return [0, i];
        if (i < 11) return [1 + Math.floor((i - 5) / 2), (i - 5) % 2 ? 4 : 0];
        return [4, i - 11];
    }
    const RING = [0, 1, 2, 3, 4, 6, 8, 10, 15, 14, 13, 12, 11, 9, 7, 5];

    // 🎡 the Wheel of Fortune's price (the game's shop): 1 spin 120 gems, 10 spins 1,000 gems — or a 🧲 horseshoe a spin
    const WOF_PRICE = { one: 120, ten: 1000 };
    const gemsFor = (how) => how === 10 ? WOF_PRICE.ten : how === 1 ? WOF_PRICE.one : 0;

    // 🧮 what you got, added up: [{ id, name }] → [{ base: "Gold", amount: 45000, times: 3, id }] — the same thing together
    // ("Merida x1" and "Merida x4" → Merida 5), the most first
    function sumPrizes(list) {
        const m = new Map();
        for (const p of list) {
            const x = /^(.*?) x([\d,]+)$/.exec(p.name || ""), base = x ? x[1] : p.name, amount = x ? Number(x[2].replace(/,/g, "")) : 1;
            const e = m.get(base) || { base, amount: 0, times: 0, id: p.id };
            e.amount += amount; e.times++; m.set(base, e);
        }
        return [...m.values()].sort((a, b) => b.times - a.times || a.base.localeCompare(b.base));
    }
    // a Wheel of Fortune's spin-count reward as a prize (so it has the hero's picture, or a chest's icon)
    const stepPrize = (wheel, s) => ({ id: s.name.indexOf(wheel.heroName + " x") === 0 ? "hero_" + wheel.hero + "_step" : "chest_step", name: s.name });

    // 🗓️ the wheel on now: the admin's monthly calendar has 🎡 Wheel of Fortune lines ("Merida", 3–6 Jan); the one that's
    // on today, matched to a wheel by its hero's name → that wheel's id (or null)
    const letters = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
    function wheelOnNow(wheels, plans, day) {
        for (const pl of plans || []) for (const it of (pl && pl.plan && pl.plan.items) || []) {
            if (it.kind !== "wheel" || !(it.from <= day && day <= (it.to || it.from))) continue;
            const t = letters(it.title);
            const w = t && wheels.find(w => { const h = letters(w.heroName), first = letters(String(w.heroName).split(" ")[0]); return h === t || h.indexOf(t) === 0 || (first.length > 2 && t.indexOf(first) >= 0); });
            if (w) return w.id;
        }
        return null;
    }

    /* 🗓️ when each wheel or event spinner is on, from the admin's monthly calendars (the user, 2027-01-01: "for the event
       wheels and all that u can add a current wheel or the next time whats gonna be on the wheel"):
       list = [{ id, name }] → { id: { now: { from, to } | null, next: { from, to } | null } } — a 🎡 wheel line or a
       🎉 event line whose title is the wheel's hero or the event's name; "now" = on today, "next" = the soonest after today */
    function whenOn(list, plans, day) {
        const out = {};
        for (const pl of plans || []) for (const it of (pl && pl.plan && pl.plan.items) || []) {
            if (it.kind !== "wheel" && it.kind !== "event") continue;
            const t = letters(it.title); if (!t) continue;
            // (the closest name first: "Awakening the Abyss" is that one, not "Awakening the Heavens" by its first word)
            const L = list.map(x => ({ x, h: letters(x.name), first: letters(String(x.name).split(" ")[0]) })).filter(o => o.h);
            const m = L.find(o => o.h === t) || L.find(o => o.h.indexOf(t) === 0 || t.indexOf(o.h) >= 0) || L.find(o => o.first.length > 2 && t.indexOf(o.first) >= 0 && L.filter(p => p.first === o.first).length === 1);
            const e = m && m.x;
            if (!e) continue;
            const span = { from: it.from, to: it.to || it.from }, o = out[e.id] || (out[e.id] = { now: null, next: null });
            if (span.from <= day && day <= span.to) { if (!o.now || span.to > o.now.to) o.now = span; }
            else if (span.from > day && (!o.next || span.from < o.next.from)) o.next = span;
        }
        return out;
    }
    /* 🎡 two sets of days (the Wheel of Fortune's turn, the admin's calendar): on now = the calendar's, else the turn's;
       next = whichever comes first (a far-off calendar line never hides the turn's nearer one) */
    function mergeWhen(turn, plan) {
        const out = {};
        for (const id of new Set(Object.keys(turn || {}).concat(Object.keys(plan || {})))) {
            const a = (turn || {})[id] || {}, b = (plan || {})[id] || {};
            const next = [a.next, b.next].filter(Boolean).sort((x, y) => x.from < y.from ? -1 : x.from > y.from ? 1 : 0)[0] || null;
            out[id] = { now: b.now || a.now || null, next };
        }
        return out;
    }

    /* ⏳ how long till a wheel ends or starts (the user, 2027-01-02: "in spin odds, mention when they end how many days,
       hours etc..."). The game's day starts at 00:00 UTC, so a line "1–4 Jan" runs from 00:00 UTC on the 1st till 00:00 UTC
       on the 5th. dayStart("2027-01-05") → that time (ms); timeLeft(ms) → "3 days 5 h", "5 h 12 min", "12 min", or "" (past) */
    const dayStart = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    const dayEnd = (d) => dayStart(d) + 864e5;
    function timeLeft(ms) {
        if (!(ms > 0)) return "";
        const min = Math.ceil(ms / 60e3), d = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60), m = min % 60;
        const s = (n, one) => `${n} ${one}${n === 1 || one !== "day" ? "" : "s"}`;
        return d ? s(d, "day") + (h ? ` ${h} h` : "") : h ? `${h} h` + (m ? ` ${m} min` : "") : `${m} min`;
    }
    // the game's day for a time (UTC) — what the wheels' lines are in
    const gameDay = (ms) => new Date(ms).toISOString().slice(0, 10);

    return { totalOf, pctText, chanceAtLeastOne, chanceText, pick, spinner, shortCount, iconOf, imgOf, cellOf, RING, WOF_PRICE, gemsFor, sumPrizes, stepPrize, wheelOnNow, whenOn, mergeWhen, dayStart, dayEnd, timeLeft, gameDay };
});
