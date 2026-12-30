/* game-news-core.js — 📰 Game news, inside each game (first on ⚔️ Adventures, 2026-12-30, the user: "create an ingame new section for the
   adventures? e.g. this will tell any balance changes/ changes that will happen and what will happen the following
   season etc... likewise the corresponding admin html that is able to send these changes to them").

   2026-12-31, the user: "put it somewhere inside the game that they can open up to read? not in the adventures tab but
   rather a dedicated ingame news section. do a ! or something when a new news come" — so each game has a 📰 News
   button (Warband's side column, Gatekeepers' home, The Keep's ☰ menu) that opens openSheet(): that game's posts and
   the 🎮 all-games ones; a "!" on it while there's a post newer than the last time you opened it (unread()).

   Shared by the pages (window.GameNewsCore: the games show the posts, admin.html writes them with a live preview)
   and the server (api/_game-news.js, via require — it checks every post with clean() before saving it).

   A post: { game, kind, title, text, starts }
     game   — which game it's about (GAMES)
     kind   — ⚖️ balance changes, 🛠️ changes, 🔮 coming soon, 🗓️ next season (KINDS)
     title  — one line
     text   — plain text, a line each (no HTML: it's escaped). A line starting with
                "+ "  ⬆️ a buff (green)       "- "  ⬇️ a nerf (red)
                "* "  • a point               "# "  a small heading
              anything else is a line of its own; a blank line is a gap
     starts — the day it happens ("2027-01-05"), or "" — shown as a date, never a time */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.GameNewsCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const GAMES = [
        { id: "all", icon: "🎮", name: "All games" },
        { id: "wb", icon: "⚔️", name: "Warband" },
        { id: "gk", icon: "🏯", name: "Gatekeepers" },
        { id: "keep", icon: "🏰", name: "The Keep" }
    ];
    const KINDS = [
        { id: "balance", icon: "⚖️", name: "Balance changes" },
        { id: "change", icon: "🛠️", name: "Changes" },
        { id: "coming", icon: "🔮", name: "Coming soon" },
        { id: "season", icon: "🗓️", name: "Next season" }
    ];
    const LIMITS = { title: 100, text: 4000, lines: 80, keep: 40, show: 30 };
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const byId = (list, id) => list.find(x => x.id === id) || null;
    const gameOf = (id) => byId(GAMES, id);
    const kindOf = (id) => byId(KINDS, id);

    // a real day "YYYY-MM-DD" (not 2027-02-31), or ""
    function cleanDay(v) {
        if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "";
        const [y, m, d] = v.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d));
        return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2020 && y <= 2100 ? v : "";
    }
    // "5 Jan 2027" (the year left out when it's `thisYear`)
    function dayText(day, thisYear) {
        const v = cleanDay(day); if (!v) return "";
        const [y, m, d] = v.split("-").map(Number);
        return `${d} ${MONTHS[m - 1]}${y === thisYear ? "" : " " + y}`;
    }

    /* a post as it may be saved, or { error } — the server's check (and the admin page's, before it sends) */
    function clean(p) {
        if (!p || typeof p !== "object") return { error: "Nothing to post." };
        const str = (v) => (typeof v === "string" ? v : "");
        const game = str(p.game), kind = str(p.kind);
        if (!gameOf(game)) return { error: "Pick which game it's about." };
        if (!kindOf(kind)) return { error: "Pick what kind of news it is." };
        const title = str(p.title).replace(/\s+/g, " ").trim();
        if (!title) return { error: "Give it a title." };
        if (title.length > LIMITS.title) return { error: `The title is too long (${LIMITS.title} letters at most).` };
        const text = str(p.text).replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
        if (!text) return { error: "Write what's changing." };
        if (text.length > LIMITS.text) return { error: `Too long (${LIMITS.text.toLocaleString("en-US")} letters at most).` };
        if (text.split("\n").length > LIMITS.lines) return { error: `Too many lines (${LIMITS.lines} at most).` };
        const starts = str(p.starts) ? cleanDay(p.starts) : "";
        if (str(p.starts) && !starts) return { error: "That start day isn't a real day." };
        return { post: { game, kind, title, text, starts } };
    }

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    /* the text, as HTML (everything escaped): buffs, nerfs, points, headings, lines */
    function textHtml(text) {
        const out = []; let list = null;
        const close = () => { if (list) { out.push(`<ul class="gn-list">${list.join("")}</ul>`); list = null; } };
        String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach(raw => {
            const line = raw.trim(), m = /^([+\-*•#])\s+(.*)$/.exec(line);
            if (m && m[1] !== "#") {
                const cls = m[1] === "+" ? "up" : m[1] === "-" ? "down" : "pt", mark = m[1] === "+" ? "⬆️" : m[1] === "-" ? "⬇️" : "•";
                (list || (list = [])).push(`<li class="gn-${cls}"><span class="gn-mark" aria-hidden="true">${mark}</span><span>${esc(m[2])}</span></li>`);
                return;
            }
            close();
            if (!line) out.push(`<div class="gn-gap"></div>`);
            else if (m) out.push(`<div class="gn-h">${esc(m[2])}</div>`);
            else out.push(`<p class="gn-p">${esc(line)}</p>`);
        });
        close();
        return out.join("");
    }
    /* one post's card. `o`: { thisYear, isNew } */
    function postHtml(p, o) {
        o = o || {};
        const g = gameOf(p.game) || GAMES[0], k = kindOf(p.kind) || KINDS[1];
        const posted = p.at ? (() => { const d = new Date(p.at); return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === o.thisYear ? "" : " " + d.getFullYear()}`; })() : "";
        const starts = dayText(p.starts, o.thisYear);
        return `<article class="gn-post gn-k-${k.id}${isLong(p) ? " gn-long" : ""}" data-gn-id="${esc(p.id || "")}">
            <div class="gn-tags"><span class="gn-kind">${k.icon} ${k.name}</span><span class="gn-game">${g.icon} ${g.name}</span>${o.isNew ? `<span class="gn-new">NEW</span>` : ""}</div>
            <h4 class="gn-title">${esc(p.title)}</h4>
            <div class="gn-meta">${posted ? `<span>📅 Posted ${posted}</span>` : ""}${starts ? `<span class="gn-starts">⏳ From ${starts}</span>` : ""}</div>
            <div class="gn-body">${textHtml(p.text)}</div>
        </article>`;
    }

    /* how a post looks — the same in the games' 📰 News and in the admin's preview (put on the page once by css()) */
    const CSS = `
.gn-box{margin:0 0 14px;padding:12px;border-radius:18px;border:1px solid rgba(140,160,255,.28);background:linear-gradient(180deg,#26264a,#1d1d3a);color:#fff;text-align:left}
.gn-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 2px 8px}
.gn-hd{font-weight:900;font-size:1rem;letter-spacing:.01em}
.gn-fresh{padding:2px 9px;border-radius:999px;background:#ff4d6a;color:#fff;font-size:.72rem;font-weight:900}
.gn-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.gn-chip{min-height:32px;padding:5px 11px;border-radius:999px;border:1px solid rgba(140,160,255,.3);background:rgba(255,255,255,.05);color:#d8d4f5;font:inherit;font-size:.78rem;font-weight:800;cursor:pointer}
.gn-chip[aria-pressed="true"]{background:#4169e1;border-color:#4169e1;color:#fff}
.gn-posts{display:flex;flex-direction:column;gap:10px}
.gn-post{position:relative;padding:11px 12px 10px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-left:4px solid #8aa2ff;min-width:0;overflow-wrap:anywhere}
.gn-k-balance{border-left-color:#ffd25e}.gn-k-change{border-left-color:#6fb4ff}.gn-k-coming{border-left-color:#c58bff}.gn-k-season{border-left-color:#5fe0c8}
.gn-tags{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}
.gn-tags>span{padding:2px 8px;border-radius:999px;font-size:.7rem;font-weight:800;line-height:1.5;background:rgba(255,255,255,.08);color:#d8d4f5}
.gn-k-balance .gn-kind{background:rgba(255,210,94,.18);color:#ffe08a}.gn-k-change .gn-kind{background:rgba(111,180,255,.18);color:#a9d2ff}
.gn-k-coming .gn-kind{background:rgba(197,139,255,.18);color:#dcbcff}.gn-k-season .gn-kind{background:rgba(95,224,200,.16);color:#9ff0e0}
.gn-tags .gn-new{background:#ff4d6a;color:#fff}
.gn-title{margin:0 0 4px;font-size:1rem;font-weight:900;line-height:1.3;color:#fff}
.gn-meta{display:flex;flex-wrap:wrap;gap:4px 12px;margin-bottom:6px;font-size:.74rem;color:#a9a3cf}
.gn-meta .gn-starts{color:#ffd25e;font-weight:800}
.gn-body{font-size:.88rem;line-height:1.45;color:#e6e3fa}
.gn-box:not(.open) .gn-post.gn-long .gn-body{max-height:10.5em;overflow:hidden;-webkit-mask-image:linear-gradient(#000 70%,transparent);mask-image:linear-gradient(#000 70%,transparent)}
.gn-p{margin:0 0 4px}.gn-gap{height:6px}
.gn-h{margin:8px 0 4px;font-weight:900;font-size:.82rem;letter-spacing:.03em;color:#fff;text-transform:uppercase}
.gn-list{list-style:none;margin:0 0 4px;padding:0}
.gn-list li{display:flex;gap:7px;align-items:flex-start;margin:0 0 3px;padding:3px 7px;border-radius:8px}
.gn-list .gn-mark{flex-shrink:0;width:1.3em;text-align:center}
.gn-list li.gn-up{background:rgba(111,227,154,.1);color:#b6f5cc}.gn-list li.gn-down{background:rgba(255,107,129,.1);color:#ffc0ca}
.gn-sheet-bg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:max(10px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));background:rgba(6,5,16,.66);font-family:inherit}
.gn-sheet{width:100%;max-width:560px;max-height:100%;margin:0;padding:0 12px 12px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;box-shadow:0 12px 40px rgba(0,0,0,.55)}
.gn-sheet-top{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:8px;margin:0 -12px 8px;padding:10px 8px 8px 14px;background:linear-gradient(180deg,#26264a 75%,rgba(38,38,74,0))}
.gn-sheet-top h2{flex:1;min-width:0;margin:0;font-size:1.08rem;font-weight:900;line-height:1.25;color:#fff;overflow-wrap:anywhere}
.gn-x{flex-shrink:0;width:44px;height:44px;border-radius:12px;border:1px solid rgba(140,160,255,.3);background:rgba(255,255,255,.07);color:#fff;font:inherit;font-size:1.05rem;cursor:pointer}
.gn-empty{margin:6px 2px 4px;color:#a9a3cf;font-size:.88rem;line-height:1.45}
.gn-retry{min-height:40px;margin-top:8px;padding:8px 16px;border-radius:12px;border:1px solid rgba(140,160,255,.3);background:#4169e1;color:#fff;font:inherit;font-weight:800;cursor:pointer}
.gn-more{display:block;width:100%;min-height:40px;margin-top:10px;padding:8px;border-radius:12px;border:1px solid rgba(140,160,255,.3);background:rgba(255,255,255,.05);color:#d8d4f5;font:inherit;font-weight:800;cursor:pointer}
`;
    function css(doc) {
        if (!doc || doc.getElementById("gnCss")) return;
        const st = doc.createElement("style"); st.id = "gnCss"; st.textContent = CSS; doc.head.appendChild(st);
    }
    // long enough to fold (in a folded .gn-box; the in-game sheet is always open)
    const isLong = (p) => String(p && p.text || "").split("\n").length > 7 || String(p && p.text || "").length > 420;

    /* ---- 📰 in a game: its news (and the all-games posts), the "!" while one's unread, the sheet that shows them ---- */
    const seenKey = (game) => "kih_gn_seen_" + game;
    const forGame = (posts, game) => (Array.isArray(posts) ? posts : []).filter(p => p && (p.game === game || p.game === "all"));
    function seenAt(game, store) { try { return Number(store.getItem(seenKey(game))) || 0; } catch (e) { return 0; } }
    // how many of this game's posts came after you last opened its news (0: no "!")
    const unread = (posts, game, store) => { const s = seenAt(game, store); return forGame(posts, game).filter(p => (Number(p.at) || 0) > s).length; };
    function markSeen(posts, game, store) {
        const top = Math.max(seenAt(game, store), ...forGame(posts, game).map(p => Number(p.at) || 0));
        try { store.setItem(seenKey(game), String(top)); } catch (e) { }
    }
    /* the sheet, over everything. o: { game, posts (a list, or a promise of one), store (localStorage), onClose }
       Opening it counts as reading them: the "!" goes (the posts you hadn't seen still say NEW while it's open). */
    function openSheet(doc, o) {
        o = o || {};
        const old = doc.getElementById("gnSheet"); if (old) old.remove();
        css(doc);
        const g = gameOf(o.game) || GAMES[0], store = o.store, before = seenAt(g.id, store), y = new Date().getFullYear();
        const bg = doc.createElement("div");
        bg.className = "gn-sheet-bg"; bg.id = "gnSheet";
        bg.setAttribute("role", "dialog"); bg.setAttribute("aria-modal", "true"); bg.setAttribute("aria-labelledby", "gnSheetH");
        bg.innerHTML = `<div class="gn-sheet gn-box open"><div class="gn-sheet-top"><h2 id="gnSheetH">📰 ${g.name} news</h2><button type="button" class="gn-x" id="gnSheetX" aria-label="Close">✖</button></div><div id="gnSheetBody"><p class="gn-empty">Loading the news…</p></div></div>`;
        doc.body.appendChild(bg);
        let posts = null, kind = "all";
        const body = bg.querySelector("#gnSheetBody");
        function paint() {
            if (!posts) return;
            const mine = forGame(posts, g.id);
            if (!mine.length) { body.innerHTML = `<p class="gn-empty">No news yet. Balance changes, new things and next season's plans will show up here.</p>`; return; }
            const kinds = KINDS.filter(k => mine.some(p => p.kind === k.id));
            if (kind !== "all" && !kinds.some(k => k.id === kind)) kind = "all";
            const list = mine.filter(p => kind === "all" || p.kind === kind);
            body.innerHTML = (kinds.length > 1 ? `<div class="gn-chips" role="group" aria-label="Show">${[{ id: "all", icon: "", name: "All" }, ...kinds].map(k => `<button type="button" class="gn-chip" data-gn-kind="${k.id}" aria-pressed="${kind === k.id}">${k.icon ? k.icon + " " : ""}${k.name}</button>`).join("")}</div>` : "")
                + `<div class="gn-posts">${list.map(p => postHtml(p, { thisYear: y, isNew: (Number(p.at) || 0) > before })).join("")}</div>`;
        }
        function load() {
            body.innerHTML = `<p class="gn-empty">Loading the news…</p>`;
            Promise.resolve(typeof o.posts === "function" ? o.posts() : o.posts).then(list => {
                if (!bg.isConnected) return;
                posts = Array.isArray(list) ? list : [];
                markSeen(posts, g.id, store); paint();
                if (typeof o.onSeen === "function") o.onSeen();
            }, () => {
                if (!bg.isConnected) return;
                body.innerHTML = `<p class="gn-empty">Couldn't load the news. Check your connection and try again.</p><button type="button" class="gn-retry" data-gn-retry>↻ Try again</button>`;
            });
        }
        function close() {
            if (!bg.isConnected) return;
            bg.remove(); doc.removeEventListener("keydown", onKey, true);
            if (typeof o.onClose === "function") o.onClose();
        }
        // (while it's open, keys are for it alone — Esc closes it, not the game's menu under it)
        function onKey(e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); close(); } }
        doc.addEventListener("keydown", onKey, true);
        // (a tap in here is the sheet's alone: Warband's page finds what's under a tap by its place on the screen — with the
        // sheet gone after ✖, the tap went on to the button under it, 🔄 Troops or 📰 News again)
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(t => bg.addEventListener(t, (e) => e.stopPropagation()));
        bg.addEventListener("click", (e) => {
            e.stopPropagation();
            if (e.target === bg || e.target.closest("#gnSheetX")) { close(); return; }
            const chip = e.target.closest("[data-gn-kind]"); if (chip) { kind = chip.dataset.gnKind; paint(); return; }
            if (e.target.closest("[data-gn-retry]")) load();
        });
        load();
        try { bg.querySelector("#gnSheetX").focus({ preventScroll: true }); } catch (e) { }
        return { close, el: bg };
    }

    return { GAMES, KINDS, LIMITS, gameOf, kindOf, cleanDay, dayText, clean, textHtml, postHtml, esc, css, isLong, CSS, seenKey, forGame, seenAt, unread, markSeen, openSheet };
});
