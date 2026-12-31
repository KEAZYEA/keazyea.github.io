/* gear-core.js — 🛡️ Equipment & 📈 My bonuses (gear.html, 2026-12-31). The user, about the competitor's site: a bonus
   calculator (hero, armour and weapon bonuses on the stats) and the equipment's stats and when to use each piece —
   "the absorption series is edelina, steel revenant, spider boss … u should know based on the game files what benefit".

   The numbers are data/gear.json's. Every hero you own and every equipment level adds to your ownership bonus, which
   boosts the HP, basic attack and abilities of all your units: a hero's own[level − 1] (0.2% a level for Rare, 0.5%
   Epic, 1% Legendary, 2% Mythic) and 0.20% per equipment level.

   Sums are done in hundredths of a percent (whole numbers), so nothing like 0.1 + 0.2 creeps in.
   Shared by gear.html (window.GearCore) and tests/gear.test.js (require). */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.GearCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const H = (pct) => Math.round(pct * 100); // 0.2 (%) → 20 (hundredths of a percent)
    const MAX_HERO = 10, MAX_GEAR = 45;

    // a percent given in hundredths, every digit: 1240 → "12.4%", 20 → "0.2%", 0 → "0%"
    function pctText(h) {
        const neg = h < 0, a = Math.abs(Math.round(h)), whole = Math.floor(a / 100), rest = a % 100;
        return (neg ? "−" : "") + whole.toLocaleString("en-US") + (rest ? "." + String(rest).padStart(2, "0").replace(/0$/, "") : "") + "%";
    }
    // a number as written in the game's tables: 21286.125 → "21,286.125" (no rounding — at most 4 decimals ever)
    const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 });

    // what you picked, kept to what can be: { heroes: { id: 1–10 }, gear: { id: 0–45 } }
    function cleanPicks(data, raw) {
        raw = raw && typeof raw === "object" ? raw : {};
        const out = { heroes: {}, gear: {} };
        const lv = (v, max) => { const n = Math.floor(Number(v)); return n >= 1 && n <= max ? n : 0; };
        for (const h of data.heroes) { const n = lv(raw.heroes && raw.heroes[h.id], Math.min(MAX_HERO, h.own.length)); if (n) out.heroes[h.id] = n; }
        for (const g of data.gear) { const n = lv(raw.gear && raw.gear[g.id], Math.min(MAX_GEAR, g.levels.length)); if (n) out.gear[g.id] = n; }
        return out;
    }

    // your ownership bonus, in hundredths of a percent: { heroes, gear, total, count }
    function ownTotal(data, picks) {
        const p = cleanPicks(data, picks);
        let heroes = 0, gear = 0, count = 0;
        for (const h of data.heroes) if (p.heroes[h.id]) { heroes += H(h.own[p.heroes[h.id] - 1]); count++; }
        for (const g of data.gear) if (p.gear[g.id]) gear += H(g.own * p.gear[g.id]);
        return { heroes, gear, total: heroes + gear, count };
    }

    // a stat with the bonus on it: base × (1 + bonus) — exact (base is whole, the bonus whole hundredths of a percent)
    const boosted = (base, h) => (base * (10000 + h)) / 10000;

    // a piece at a level: its number, that level's shards, all the shards up to it, its own ownership bonus
    function pieceAt(g, lv) {
        lv = Math.max(1, Math.min(g.levels.length, Math.floor(lv) || 1));
        const L = g.levels[lv - 1];
        return { lv, v: L.v, shards: L.shards, total: g.levels.slice(0, lv).reduce((s, x) => s + x.shards, 0), own: H(g.own * lv), text: g.text.replace("{0}", String(L.v)) };
    }

    return { H, MAX_HERO, MAX_GEAR, pctText, num, cleanPicks, ownTotal, boosted, pieceAt };
});
