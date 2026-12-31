/* profile-card.js — a player's profile card, the same everywhere: your
   Profile page ("How others see you") and the popup when you open someone's
   profile (Home and Social). Each page puts in the character, looks, name
   and badges; these are the parts they share, and how they all look:

     ProfileCard.facts(profile)   their game stats: 🏆 trophies · ⭐ level ·
                                  ⚡ power (three to a row), 🛡️ clan · 📱 server
                                  (two to a row) — only what they've filled in
     ProfileCard.itemsText(n)     "🎒 11 items"
     ProfileCard.heartsText(n)    "💗 22 hearts"
     ProfileCard.ranks(r)         🎮 their ranks in the site's games (api/games.js gamesProfile): ⚔️ Warband's
                                  tier, 🏯 Gatekeepers' ★ and place, 🏰 The Keep's level and place — only the
                                  ones they play (2026-12-18)
     ProfileCard.fillRanks(el, uid)  fetches that player's into el (.pf-ranks) — signed in only; no uid: none — and,
                                  under it, their 🏅 Warband achievements (ProfileCard.wbAch), a list that opens
     ProfileCard.wbAch(list, sum)   that list: "🏅 Warband achievements · N of M tiers", each one's tiers claimed (2026-12-30)

   Markup (in this order): character, looks, .pf-hero-name, .pf-hero-stats
   (a 💗 pill — a button on someone else's — and a 🎒 pill), .pf-badges,
   .pf-hero-bio, .pf-hero-facts. A popup wraps them in .pf-card. */
(function () {
    const CSS = `
.pf-card { display: flex; flex-direction: column; align-items: center; gap: 9px; text-align: center; }
.pf-card .vp-char { margin: 0 auto; }
/* their border round the character (fx-styles.css draws it) */
.fx-av:has(> .vp-char) { border-radius: 18px; }
.fx-av:has(> .vp-char)::before { border-radius: 20px; }
.pf-hero-name { max-width: 100%; font-size: 1.45rem; font-weight: 900; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pf-card .pf-hero-name { font-size: 1.3rem; }
.pf-hero-stats { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; }
.pf-stat { display: inline-flex; align-items: center; gap: 4px; padding: 4px 11px; border-radius: 999px; background: rgba(0, 0, 0, 0.28); border: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 0.8rem; font-weight: 800; color: inherit; white-space: nowrap; }
.pf-stat[hidden] { display: none; }
.pf-hero-stats .pf-like-btn { margin: 0; padding: 4px 11px; font-size: 0.8rem; }
.pf-card .pf-badges, .pf-hero .pf-badges { justify-content: center; margin: 0; }
.pf-hero-bio { max-width: 36ch; font-size: 0.88rem; font-style: italic; line-height: 1.45; color: #d9d5f3; overflow-wrap: anywhere; }
.pf-hero-bio::before { content: "“"; } .pf-hero-bio::after { content: "”"; }
.pf-hero-bio:empty, .pf-hero-facts:empty { display: none; }
.pf-hero-facts { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; width: 100%; margin-top: 2px; }
.pf-fact { grid-column: span 2; min-width: 0; padding: 8px 6px; border-radius: 12px; background: rgba(0, 0, 0, 0.24); }
.pf-fact.wide { grid-column: span 3; }
.pf-fact b { display: block; font-size: 0.92rem; font-weight: 900; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pf-fact.wide b { white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; }
.pf-fact small { display: block; margin-top: 1px; font-size: 0.64rem; font-weight: 700; opacity: 0.7; }
@media (max-width: 360px) { .pf-fact b { font-size: 0.86rem; } }
.pf-ranks:empty { display: none; }
.pf-ranks { display: flex; }
.pf-ranks .pf-fact { flex: 1 1 0; background: linear-gradient(160deg, rgba(108, 99, 255, 0.22), rgba(0, 0, 0, 0.24)); }
.pf-ranks .pf-fact b { white-space: normal; overflow-wrap: anywhere; font-size: 0.86rem; line-height: 1.2; }
/* (4 boxes — ⚔️ now and best, 🏯, 🏰 — don't fit a narrow phone's row: two to a row there) */
@media (max-width: 420px) { .pf-ranks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); } .pf-ranks .pf-fact { grid-column: auto; } }
.pf-wbach { width: 100%; text-align: left; }
.pf-wbach:empty { display: none; }
.pf-wbach details { border-radius: 12px; background: linear-gradient(160deg, rgba(255, 196, 64, 0.16), rgba(0, 0, 0, 0.24)); }
.pf-wbach summary { cursor: pointer; list-style: none; display: flex; align-items: center; gap: 8px; padding: 9px 12px; font-weight: 800; font-size: 0.86rem; }
.pf-wbach summary::-webkit-details-marker { display: none; }
.pf-wbach summary small { margin-left: auto; font-weight: 700; opacity: 0.75; font-size: 0.72rem; white-space: nowrap; }
.pf-wbach summary::after { content: "▾"; opacity: 0.7; } .pf-wbach details[open] summary::after { content: "▴"; }
.pf-wb-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; padding: 0 8px 9px; }
.pf-wb-a { display: flex; align-items: center; gap: 7px; min-width: 0; padding: 6px 8px; border-radius: 10px; background: rgba(0, 0, 0, 0.24); }
.pf-wb-a.none { opacity: 0.55; }
.pf-wb-a > span { font-size: 1.15rem; line-height: 1; flex-shrink: 0; }
.pf-wb-a div { min-width: 0; } .pf-wb-a b { display: block; font-size: 0.76rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pf-wb-a small { display: block; font-size: 0.64rem; opacity: 0.75; }
.pf-wb-pips { display: flex; gap: 2px; margin-top: 2px; } .pf-wb-pips i { width: 9px; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.18); } .pf-wb-pips i.got { background: #ffc440; }`;

    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const SERVER_NAMES = { ios: "iOS", android: "Android", both: "iOS & Android" };
    const compact = (v) => { try { return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v); } catch (e) { return v.toLocaleString("en-US"); } };

    function facts(profile) {
        const p = profile || {};
        return [
            ["🏆", n(p.highestTrophies) ? n(p.highestTrophies).toLocaleString("en-US") : "", "Trophies", false],
            ["⭐", n(p.currentLevel) ? "Lv " + n(p.currentLevel).toLocaleString("en-US") : "", "Level", false],
            ["⚡", n(p.currentPower) ? compact(n(p.currentPower)) : "", "Power", false],
            ["🛡️", String(p.currentClan || "").trim(), "Clan", true],
            ["📱", Object.prototype.hasOwnProperty.call(SERVER_NAMES, p.server) ? SERVER_NAMES[p.server] : "", "Server", true]
        ].filter(f => f[1]).map(([ico, v, label, wide]) =>
            `<div class="pf-fact${wide ? " wide" : ""}" title="${label}: ${esc(v)}"><b>${esc(v)}</b><small>${ico} ${label}</small></div>`).join("");
    }
    // 🎮 ranks in the games: only the games they play; a place once they're on the board
    function ranks(r) {
        const x = r || {}, place = (p) => (n(p) ? ` · #${n(p).toLocaleString("en-US")}` : "");
        return [
            // ⚔️ (2026-12-31, the user: "profile will show the max rating of warband and the current one"): 🏆 now, and 👑 their best ever
            x.wb ? [`🏆 ${n(x.wb.rp).toLocaleString("en-US")}`, `⚔️ Warband now`, `Warband: ${n(x.wb.rp).toLocaleString("en-US")} trophies this season${n(x.wb.top) > n(x.wb.rp) ? ` (${n(x.wb.top).toLocaleString("en-US")} at the most this season)` : ""}`] : null,
            x.wb && n(x.wb.best) ? [`👑 ${n(x.wb.best).toLocaleString("en-US")}`, `⚔️ Warband best`, `Warband: ${n(x.wb.best).toLocaleString("en-US")} trophies at the most, ever`] : null,
            x.gk ? [`⭐ ${n(x.gk.stars)} / ${n(x.gk.of)}`, `🏯 Gatekeepers${place(x.gk.place)}`, `Gatekeepers: ${n(x.gk.stars)} of ${n(x.gk.of)} ★${n(x.gk.place) ? ", #" + n(x.gk.place) : ""}`] : null,
            x.keep ? [`Lv ${n(x.keep.lv)} / ${n(x.keep.cap)}`, `🏰 The Keep${place(x.keep.place)}`, `The Keep: level ${n(x.keep.lv)} of ${n(x.keep.cap)}, ${n(x.keep.kills)} monsters beaten${n(x.keep.place) ? ", #" + n(x.keep.place) : ""}`] : null
        ].filter(Boolean).map(([big, small, title]) => `<div class="pf-fact" title="${esc(title)}"><b>${big}</b><small>${small}</small></div>`).join("");
    }
    // 🏅 their Warband achievements: the ones with a tier claimed first, then the most done
    function wbAch(list, sum) {
        if (!Array.isArray(list) || !list.length) return "";
        const done = (a) => (a.next == null ? 1 : Math.min(1, n(a.have) / Math.max(1, n(a.next))));
        const rows = list.slice().sort((a, b) => n(b.claimed) - n(a.claimed) || done(b) - done(a)).map(a => {
            const pips = Array.from({ length: n(a.of) }, (_, i) => `<i class="${i < n(a.claimed) ? "got" : ""}"></i>`).join("");
            return `<div class="pf-wb-a${n(a.claimed) ? "" : " none"}" title="${esc(a.desc)}"><span>${esc(a.icon)}</span><div><b>${esc(a.name)}</b><small>${n(a.claimed)} of ${n(a.of)}${a.next == null ? " · all done" : ` · ${n(a.have).toLocaleString("en-US")} / ${n(a.next).toLocaleString("en-US")}`}</small><div class="pf-wb-pips">${pips}</div></div></div>`;
        }).join("");
        const s = sum || { got: list.reduce((t, a) => t + n(a.claimed), 0), of: list.reduce((t, a) => t + n(a.of), 0) };
        return `<details class="pf-wb"><summary>🏅 Warband achievements<small>${n(s.got).toLocaleString("en-US")} of ${n(s.of).toLocaleString("en-US")} tiers</small></summary><div class="pf-wb-list">${rows}</div></details>`;
    }
    // the box for it, just under the ranks (made the first time)
    function wbBox(el) {
        const next = el.nextElementSibling;
        if (next && next.classList.contains("pf-wbach")) return next;
        if (typeof document === "undefined" || !el.parentNode) return null;
        const box = document.createElement("div");
        box.className = "pf-wbach";
        el.insertAdjacentElement("afterend", box);
        return box;
    }
    async function fillRanks(el, uid) {
        if (!el) return null;
        el.innerHTML = "";
        const box = wbBox(el); if (box) box.innerHTML = "";
        const A = typeof window !== "undefined" ? window.AppState : null;
        if (!uid || typeof uid !== "string" || !A || !A.getGamesProfile || !A.getCurrentUser || !A.getCurrentUser()) return null;
        const ask = el.dataset.ranksFor = uid + ":" + Date.now() + Math.random();
        try {
            const r = await A.getGamesProfile(uid);
            if (el.dataset.ranksFor !== ask) return null; // (another profile opened meanwhile)
            el.innerHTML = ranks(r && r.ranks);
            if (box) box.innerHTML = wbAch(r && r.wbAch, r && r.ranks && r.ranks.wbAch);
            return r;
        } catch (e) { return null; }
    }
    const plural = (k, word) => `${n(k).toLocaleString("en-US")} ${word}${n(k) === 1 ? "" : "s"}`;
    const itemsText = (k) => `🎒 ${plural(k, "item")}`;
    const heartsText = (k) => `💗 ${plural(k, "heart")}`;

    if (typeof document !== "undefined" && !document.getElementById("profileCardCss")) {
        const style = document.createElement("style");
        style.id = "profileCardCss";
        style.textContent = CSS;
        document.head.appendChild(style);
    }
    const api = { facts, itemsText, heartsText, ranks, fillRanks, wbAch, SERVER_NAMES };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (typeof window !== "undefined") window.ProfileCard = api;
})();
