/* month-plan-core.js — 🗓️ This month in Kingdom Clash (2026-12-31). The user: at the start of each month, players get a
   message with what's coming — the battle pass (its hero and dates), boss battle dates, clan hunts — like a calendar;
   the admin puts it in.

   The admin fills in the month on admin.html; on the 1st the server (api/_month-plan.js, from the daily cron in
   api/weekly-notify.js) posts it to everyone's 📬 Inbox with a 📣 Chrome notification, once. The Inbox message lists it
   and its "🗓️ See the calendar" button opens the month as a calendar (openSheet).

   Shared by the pages (window.MonthPlanCore) and the server (require — it checks every plan with clean() first).

   A plan: { month: "2027-01", items: [{ kind, title, from, to, note }] }
     kind  — 🎟️ battle pass, 👹 boss battle, 🏹 clan hunt, 🎉 event, 🎡 Wheel of Fortune, 🏟️ Arena pass, 📌 other (KINDS)
     title — one line ("Merida", "Shai-Khold")
     from / to — days ("2027-01-05"); to = from for one day. Only days, never times (no time zone in what players read)
     note  — one optional line */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.MonthPlanCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const KINDS = [
        { id: "bp", icon: "🎟️", name: "Battle pass", color: "#ffd75e" },
        { id: "boss", icon: "👹", name: "Boss battle", color: "#ff6b6b" },
        { id: "hunt", icon: "🏹", name: "Clan hunt", color: "#4fc3f7" },
        { id: "clash", icon: "⚔️", name: "Clan clash", color: "#ffb74d" },
        { id: "event", icon: "🎉", name: "Event", color: "#b388ff" },
        { id: "wheel", icon: "🎡", name: "Wheel of Fortune", color: "#81c784" },
        { id: "arena", icon: "🏟️", name: "Arena pass", color: "#ff8a65" },
        { id: "other", icon: "📌", name: "Other", color: "#c8c8e0" }
    ];
    const LIMITS = { items: 30, title: 80, note: 200, days: 62 };
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const kindOf = (id) => KINDS.find(k => k.id === id) || null;
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    // "2027-01" → its first day's time (UTC), or NaN
    const isMonth = (m) => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
    const dayMs = (d) => {
        if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return NaN;
        const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
        return new Date(t).toISOString().slice(0, 10) === d ? t : NaN; // 2027-02-30 isn't a day
    };
    const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
    const daysIn = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    const monthName = (m) => isMonth(m) ? MONTHS[+m.slice(5, 7) - 1] + " " + m.slice(0, 4) : "";
    const nextMonth = (m) => { const y = +m.slice(0, 4), n = +m.slice(5, 7); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`; };
    // one line, spaces tidied, nothing that isn't text
    const line = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

    // { plan } — tidied, sorted by day — or { error } saying what's wrong (and which line)
    function clean(raw) {
        raw = raw || {};
        if (!isMonth(raw.month)) return { error: "Which month?" };
        const m = raw.month, first = dayMs(m + "-01"), last = dayMs(m + "-" + String(daysIn(m)).padStart(2, "0"));
        if (!Array.isArray(raw.items) || !raw.items.length) return { error: "Add at least one thing for the month." };
        if (raw.items.length > LIMITS.items) return { error: `At most ${LIMITS.items} things a month.` };
        const items = [];
        for (let i = 0; i < raw.items.length; i++) {
            const it = raw.items[i] || {}, at = `Line ${i + 1}: `;
            if (!kindOf(it.kind)) return { error: at + "pick what it is (battle pass, boss battle…)." };
            const title = line(it.title), note = line(it.note);
            if (!title) return { error: at + "it needs a name (the hero, the boss…)." };
            if (title.length > LIMITS.title) return { error: at + `the name is too long (at most ${LIMITS.title} letters).` };
            if (note.length > LIMITS.note) return { error: at + `the note is too long (at most ${LIMITS.note} letters).` };
            const from = dayMs(it.from), to = it.to ? dayMs(it.to) : from;
            if (isNaN(from)) return { error: at + "when does it start?" };
            if (isNaN(to)) return { error: at + "when does it end?" };
            if (to < from) return { error: at + "it ends before it starts." };
            if ((to - from) / 864e5 + 1 > LIMITS.days) return { error: at + `at most ${LIMITS.days} days long.` };
            if (to < first || from > last) return { error: at + `it isn't in ${monthName(m)}.` };
            items.push({ kind: it.kind, title, from: dayOf(from), to: dayOf(to), note });
        }
        const order = (k) => KINDS.findIndex(x => x.id === k);
        items.sort((a, b) => a.from.localeCompare(b.from) || order(a.kind) - order(b.kind) || a.to.localeCompare(b.to));
        return { plan: { month: m, items } };
    }

    /* 🎟️ the game's own dates for a month (data/guide-tiles.json — the user, 2026-12-31: "can u start building the passes …
       as in the calendar for dec and jan"): every battle pass on in the month (its title, its hero in the note) and every
       Library season. A pass's "to" there is the morning it ends — the next one starts that day — so here it's the day before.
       Only these have dates in the game's data; Arena, event and tower passes, bosses and wheels are the admin's to add —
       except 🎡 the Wheel of Fortune, whose turn the user gave (tiles.wheel, wheelAt): one line a wheel, from its first day on. */
    function gameItems(tiles, month) {
        if (!isMonth(month) || !tiles) return [];
        const first = dayMs(month + "-01"), last = dayMs(month + "-" + String(daysIn(month)).padStart(2, "0")), out = [];
        const add = (kind, title, from, end, note) => {
            const f = dayMs(from), t = dayMs(end) - 864e5;
            if (isNaN(f) || isNaN(t) || t < f || t < first || f > last) return;
            out.push({ kind, title: line(title).slice(0, LIMITS.title), from: dayOf(f), to: dayOf(t), note: line(note).slice(0, LIMITS.note) });
        };
        for (const x of tiles.season || []) add("bp", x.title, x.from, x.to, x.hero ? "🦸 The hero: " + x.hero : "");
        for (const x of tiles.library || []) add("event", "📚 Library season", x.from, x.to, "A new season: new floors to climb and new rewards");
        const W = tiles.wheel;
        if (W) for (let d = first; d <= last;) {
            const w = wheelAt(W, dayOf(d)); if (!w) break;
            if (w.from >= W.from) add("wheel", w.name, w.from, addDays(w.to, 1), `🎡 Wheel of Fortune · the troop: ${w.troop} · ${w.name} x1 for sure at 25 spins`);
            d = dayMs(w.to) + 864e5;
        }
        // 🏟️ Arena seasons ("to" there is the last whole day already): the pass's name when it's known, else the season's number
        for (const x of tiles.arena || []) add("arena", x.title || "🏟️ Arena season " + x.season, x.from, dayOf(dayMs(x.to) + 864e5),
            x.title ? `🏟️ Season ${x.season} · the troop: ${x.unit}` : `🏟️ Season ${x.season} — its Arena pass is out when the season starts`);
        return out;
    }
    /* 🎡 the Wheel of Fortune on a day (the user, 2027-01-02: "today is the first day of general", and the order — "it should
       follow this order", each 4 days): W = { days, from, first, order: [{ hero, name, troop }] } → { hero, name, troop, i,
       from, to } (the wheel's 4 days round that day), or null */
    function wheelAt(W, day) {
        if (!W || !Array.isArray(W.order) || !W.order.length || !(W.days > 0)) return null;
        const t = dayMs(day), a = dayMs(W.from), at = W.order.findIndex(x => x && x.hero === W.first);
        if (isNaN(t) || isNaN(a) || at < 0) return null;
        const n = W.order.length, k = Math.floor(Math.round((t - a) / 864e5) / W.days), i = (((at + k) % n) + n) % n;
        const from = dayOf(a + k * W.days * 864e5);
        return { ...W.order[i], i, from, to: addDays(from, W.days - 1) };
    }
    // …and when a wheel (its hero) is on: { now: { from, to } | null, next: { from, to } | null } — next = its next turn
    function wheelWhen(W, hero, day) {
        const w = wheelAt(W, day); if (!w) return { now: null, next: null };
        const now = w.hero === hero ? { from: w.from, to: w.to } : null;
        let d = addDays(w.to, 1), next = null;
        for (let k = 0; k <= W.order.length && !next; k++) { const x = wheelAt(W, d); if (x.hero === hero) next = { from: x.from, to: x.to }; d = addDays(x.to, 1); }
        return { now, next };
    }

    /* the game's lines added to what's there (one already there — same kind, name and first day — isn't added again), up to
       the month's limit → { items, added, skipped, full } */
    function addGameItems(items, game) {
        const have = (items || []).filter(it => it && (line(it.title) || it.from)), key = (it) => it.kind + "|" + line(it.title).toLowerCase() + "|" + it.from;
        const seen = new Set(have.map(key)), out = have.slice();
        let added = 0, skipped = 0, full = 0;
        for (const it of game || []) {
            if (seen.has(key(it))) { skipped++; continue; }
            if (out.length >= LIMITS.items) { full++; continue; }
            out.push(it); seen.add(key(it)); added++;
        }
        return { items: out, added, skipped, full };
    }

    // "5 Jan", "5–11 Jan", "28 Jan – 3 Feb", "28 Dec 2026 – 3 Jan" (another year only when it isn't the plan's)
    function rangeText(from, to, month) {
        const y = month ? month.slice(0, 4) : from.slice(0, 4);
        const d = (s) => +s.slice(8, 10) + " " + SHORT[+s.slice(5, 7) - 1] + (s.slice(0, 4) !== y ? " " + s.slice(0, 4) : "");
        if (!to || to === from) return d(from);
        if (from.slice(0, 7) === to.slice(0, 7)) return +from.slice(8, 10) + "–" + d(to);
        return d(from) + " – " + d(to);
    }

    // the Inbox message: { title, body } — plain text (escaped: the Inbox shows a message's words as HTML)
    function message(plan) {
        const name = MONTHS[+plan.month.slice(5, 7) - 1];
        const lines = plan.items.map(it => { const k = kindOf(it.kind); return `${k.icon} ${k.name}: ${it.title} — ${rangeText(it.from, it.to, plan.month)}` + (it.note ? `\n      ${it.note}` : ""); });
        return {
            title: `🗓️ ${name} in Kingdom Clash`,
            body: esc(`Here's what's on in ${name}:\n\n${lines.join("\n")}\n\nTap 🗓️ See the calendar to see the month at a glance.`)
        };
    }

    // which items are on a day ("2027-01-05")
    const onDay = (plan, day) => plan.items.filter(it => it.from <= day && day <= it.to);

    // the month as a calendar (Monday first), then each thing on its own line
    function gridHtml(plan, o) {
        o = o || {};
        const m = plan.month, n = daysIn(m), lead = (new Date(dayMs(m + "-01")).getUTCDay() + 6) % 7;
        let cells = "";
        for (let i = 0; i < lead; i++) cells += `<div class="mp-day off" aria-hidden="true"></div>`;
        for (let d = 1; d <= n; d++) {
            const day = m + "-" + String(d).padStart(2, "0"), its = onDay(plan, day);
            const label = `${d} ${SHORT[+m.slice(5, 7) - 1]}` + (its.length ? ": " + its.map(it => kindOf(it.kind).name + " " + it.title).join(", ") : "");
            cells += `<div class="mp-day${its.length ? " has" : ""}${o.today === day ? " today" : ""}" data-day="${day}" title="${esc(label)}" aria-label="${esc(label)}"><span class="mp-n">${d}</span>`
                + `<span class="mp-ics">${its.filter(it => it.from === day || d === 1).slice(0, 3).map(it => kindOf(it.kind).icon).join("")}</span>`
                + `<span class="mp-bars">${its.slice(0, 4).map(it => `<i style="background:${kindOf(it.kind).color}"></i>`).join("")}</span></div>`;
        }
        const list = plan.items.map(it => { const k = kindOf(it.kind);
            return `<li class="mp-it" style="--k:${k.color}"><b>${k.icon} ${esc(k.name)}: ${esc(it.title)}</b><span class="mp-when">${esc(rangeText(it.from, it.to, m))}</span>${it.note ? `<small>${esc(it.note)}</small>` : ""}</li>`; }).join("");
        return `<div class="mp-grid" role="grid" aria-label="${esc(monthName(m))}">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(w => `<div class="mp-wd">${w}</div>`).join("")}${cells}</div><ul class="mp-list">${list}</ul>`;
    }

    const CSS = `
.mp-sheet-bg{position:fixed;inset:0;z-index:10050;background:rgba(6,6,18,.72);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box}
.mp-sheet{width:min(520px,100%);max-height:calc(100dvh - 24px);overflow-y:auto;padding:14px;border-radius:18px;border:1px solid rgba(140,160,255,.3);background:linear-gradient(180deg,#26264a,#1d1d3a);color:#fff;text-align:left;box-sizing:border-box;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.mp-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px}
.mp-top h2{margin:0;font-size:1.15rem;line-height:1.2;text-align:left}
.mp-x{flex-shrink:0;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:16px;line-height:1;cursor:pointer;display:grid;place-items:center}
.mp-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.mp-wd{text-align:center;font-size:11px;font-weight:800;color:#9fb0ff;padding:2px 0}
.mp-day{position:relative;min-height:46px;padding:3px 2px 7px;border-radius:8px;background:rgba(255,255,255,.05);box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:1px;overflow:hidden}
.mp-day.off{background:none}
.mp-day.has{background:rgba(255,255,255,.1)}
.mp-day.today{outline:2px solid #ffd75e}
.mp-n{font-size:12px;font-weight:800;color:#e8e8f6}
.mp-ics{font-size:12px;line-height:1.1;white-space:nowrap;max-width:100%;overflow:hidden}
.mp-bars{position:absolute;left:2px;right:2px;bottom:2px;display:flex;gap:1px}
.mp-bars i{flex:1;height:4px;border-radius:2px}
.mp-list{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.mp-it{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.06);border-left:4px solid var(--k);overflow-wrap:anywhere;line-height:1.35}
.mp-it b{display:block;font-size:.95rem}
.mp-when{display:block;color:#ffd75e;font-weight:800;font-size:.85rem}
.mp-it small{display:block;color:#c8c8e0;font-size:.82rem;margin-top:2px}
`;
    function css(doc) {
        if (!doc || doc.getElementById("mpCss")) return;
        const st = doc.createElement("style"); st.id = "mpCss"; st.textContent = CSS; doc.head.appendChild(st);
    }

    // a local day ("2027-01-05") from this device's clock — only to ring today on the calendar
    /* the game's day: Kingdom Clash resets at 00:00 UTC (the user, 2027-01-02), so "today" in the Guide's calendar is the UTC
       date — not the phone's own (in Asia that would turn to tomorrow hours before the game does) */
    const gameDay = (d) => (d || new Date()).toISOString().slice(0, 10);
    const localDay = (d) => { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

    // the pop-up with the month: ✖, a tap outside or Esc closes it (a tap in it is its alone)
    function openSheet(doc, plan, o) {
        o = o || {};
        const c = clean(plan);
        if (c.error) return null;
        const old = doc.getElementById("mpSheet"); if (old) old.remove();
        css(doc);
        const bg = doc.createElement("div");
        bg.className = "mp-sheet-bg"; bg.id = "mpSheet";
        bg.setAttribute("role", "dialog"); bg.setAttribute("aria-modal", "true"); bg.setAttribute("aria-labelledby", "mpSheetH");
        bg.innerHTML = `<div class="mp-sheet"><div class="mp-top"><h2 id="mpSheetH">🗓️ ${esc(monthName(c.plan.month))} in Kingdom Clash</h2><button type="button" class="mp-x" id="mpSheetX" aria-label="Close">✖</button></div>${gridHtml(c.plan, { today: o.today || localDay() })}</div>`;
        doc.body.appendChild(bg);
        function close() { if (!bg.isConnected) return; bg.remove(); doc.removeEventListener("keydown", onKey, true); if (typeof o.onClose === "function") o.onClose(); }
        function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); } }
        doc.addEventListener("keydown", onKey, true);
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(t => bg.addEventListener(t, (e) => e.stopPropagation()));
        bg.addEventListener("click", (e) => { e.stopPropagation(); if (e.target === bg || e.target.closest("#mpSheetX")) close(); });
        try { bg.querySelector("#mpSheetX").focus({ preventScroll: true }); } catch (e) { }
        return { close, el: bg };
    }

    /* 📍 The 📖 Guide's calendar (2027-01-01, the user: "make the jan and feb the calendar as a proper calendar and that will
       be the top of the guide and then there will be like u are here, and this shows all previous months + the current month
       and the next month, this way people can know what is going on today e.g. clan clash, new tower mode, new pass etc, and
       how long it last for"). */
    const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const prevMonth = (m) => { const y = +m.slice(0, 4), n = +m.slice(5, 7); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, "0")}`; };
    const addDays = (day, n) => dayOf(dayMs(day) + n * 864e5);
    const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
    // "Fri 1 Jan"
    const dayText = (day) => { const t = dayMs(day), d = new Date(t); return `${WD[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${SHORT[d.getUTCMonth()]}`; };
    // ⚔️ a clan's week, the game's (🏹 Clan Hunts Monday to Wednesday, ⚔️ Clan Clashes Thursday to Sunday): the one a day is in
    function clanWeek(day) {
        const t = dayMs(day); if (isNaN(t)) return null;
        const wd = (new Date(t).getUTCDay() + 6) % 7, mon = dayOf(t - wd * 864e5);
        return wd < 3 ? { kind: "hunt", title: "Clan Hunt", from: mon, to: addDays(mon, 2), note: "Monday to Wednesday, every week", clan: true }
            : { kind: "clash", title: "Clan Clash", from: addDays(mon, 3), to: addDays(mon, 6), note: "Thursday to Sunday, every week", clan: true };
    }
    /* a month's things: the admin's plan + the game's own dates (battle passes, Library and Arena seasons) that aren't in it
       already; a battle pass, Arena season or 🎡 wheel with its troop's or hero's picture (feat) when the game's data names it */
    function monthItems(month, plan, tiles) {
        const own = plan && Array.isArray(plan.items) ? plan.items : [], order = (k) => KINDS.findIndex(x => x.id === k);
        const pics = [].concat((tiles && tiles.season) || [], (tiles && tiles.arena) || []).filter(x => x && x.title && /^[A-Za-z0-9]+$/.test(x.feat || ""));
        const wheels = ((tiles && tiles.wheel && tiles.wheel.order) || []).filter(x => x && x.name && /^[A-Za-z0-9]+$/.test(x.hero || ""));
        return addGameItems(own, gameItems(tiles, month)).items.map(it => {
            const p = (it.kind === "bp" || it.kind === "arena") && pics.find(x => line(x.title).toLowerCase() === line(it.title).toLowerCase());
            // 🎡 a Wheel of Fortune turn: its hero's picture
            const w = it.kind === "wheel" && wheels.find(x => line(x.name).toLowerCase() === line(it.title).toLowerCase());
            return p ? { ...it, feat: p.feat } : w ? { ...it, feat: w.hero } : it;
        }).sort((a, b) => a.from.localeCompare(b.from) || order(a.kind) - order(b.kind) || a.to.localeCompare(b.to));
    }
    // how long it's on for, from a day (its last day counted): "Last day today", "Ends tomorrow", "9 days left — till 16 Jan"
    function leftText(it, day) {
        const n = daysBetween(day, it.to) + 1;
        return n <= 1 ? "Last day today" : n === 2 ? "Ends tomorrow" : `${n} days left — till ${dayText(it.to)}`;
    }
    // "Starts tomorrow", "Starts in 5 days — Wed 6 Jan"
    function startText(it, day) {
        const n = daysBetween(day, it.from);
        return n === 1 ? `Starts tomorrow — ${dayText(it.from)}` : `Starts in ${n} days — ${dayText(it.from)}`;
    }
    // what's on a day: the clan's week first, then the things on — what started that day first (new), then what ends soonest
    // (items: any months' — the same one twice is once)
    function onNow(items, day) {
        const seen = new Set(), key = (it) => it.kind + "|" + it.title + "|" + it.from;
        const its = (items || []).filter(it => it.from <= day && day <= it.to && !seen.has(key(it)) && seen.add(key(it)));
        its.sort((a, b) => (b.from === day) - (a.from === day) || a.to.localeCompare(b.to) || a.from.localeCompare(b.from));
        return [clanWeek(day)].concat(its);
    }
    // what starts in the next few days (not the clan's weeks — they're every week)
    function soon(items, day, within) {
        const until = addDays(day, within || 14), seen = new Set(), key = (it) => it.kind + "|" + it.title + "|" + it.from;
        return (items || []).filter(it => it.from > day && it.from <= until && !seen.has(key(it)) && seen.add(key(it))).sort((a, b) => a.from.localeCompare(b.from));
    }
    /* what a thing is, said (2027-01-02, the user: "also do indicate what it is battle pass, clan clash, arena etc"):
       "Battle pass", "Arena", "Boss"… — not when its name says it already ("Clan Clash", "🏟️ Arena season 96") */
    const TAGS = { bp: ["Battle pass", /\bpass\b/i], boss: ["Boss", /\bboss\b/i], hunt: ["Clan hunt", /\bhunt\b/i], clash: ["Clan clash", /\bclash\b/i],
        event: ["Event", /\bevent\b/i], wheel: ["Wheel of Fortune", /\bwheel\b/i], arena: ["Arena", /\barena\b/i] };
    const tagOf = (it) => { const t = TAGS[it && it.kind]; return t && !t[1].test(it.title) ? t[0] : ""; };
    // one thing as a line: what it is, its sign and name, then how long (o.left: from a day; else its dates)
    function lineHtml(it, o) {
        const k = kindOf(it.kind) || kindOf("other");
        return `<li class="kcal-it${it.clan ? " clan" : ""}" style="--k:${k.color}"><span class="kcal-ic" aria-hidden="true">${/^[A-Za-z0-9]+$/.test(it.feat || "") ? `<img src="images/thumbs/${it.feat.toUpperCase()}.jpg" alt="" loading="lazy" decoding="async">` : k.icon}</span><span class="kcal-tx">${tagOf(it) ? `<small class="kcal-kind">${esc(tagOf(it))}</small>` : ""}<b>${esc(it.title)}</b>`
            + `<small class="kcal-left">${o && o.left && it.from === o.left && !it.clan ? "🆕 New today · " : ""}${esc(o && o.left ? leftText(it, o.left) : o && o.start ? startText(it, o.start) : rangeText(it.from, it.to))}</small>`
            + (it.note ? `<small class="kcal-note">${esc(it.note)}</small>` : "") + `</span></li>`;
    }
    /* the month like a phone's calendar (2027-01-02, the user picked it over 4 other looks: "Phone calendar grid"): Monday
       first, a box a day, each box listing what's on that day in short lines — ⚔️ Clash / 🏹 Hunt (the clan's week), the short
       things (a Tower mode, a boss, a wheel), and a season (a battle pass, an Arena or Library season — 10 days or more) only on
       the day it starts and the day it ends (not in every box); 3 lines at most, then "+n". Each kind its own colour; a
       season's start solid, its end outlined with 🏁 (the user: "a different colour for a different event e.g. if season end
       and season start u need to show different colour"). Today's date in a gold ring. The boxes are the buttons (tap: all
       that's on, in a pop-up). */
    const LONG = 10; // days or more: a season (the Calendar's seasons list)
    const isLong = (it) => !it.clan && daysBetween(it.from, it.to) + 1 >= LONG;
    // a line's solid colour, one each (white writing on it readable) — the kinds' own colours are light, for borders
    const SOLID = { bp: "#a16207", boss: "#991b1b", hunt: "#2563eb", clash: "#ea580c", event: "#7c3aed", wheel: "#15803d", arena: "#db2777", other: "#475569" };
    const solidOf = (kind) => SOLID[kind] || SOLID.other;
    // a name's own sign split off ("🗼 Tower mode" → 🗼 + "Tower mode")
    const ownSign = (t) => { const m = String(t).match(/^([\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D]+)\s*/u); return m ? [m[1], t.slice(m[0].length)] : [null, t]; };
    const pad2 = (n) => String(n).padStart(2, "0");
    /* a day's lines: [{ it, sign, name, text, start, end }] — EVERYTHING on that day (the user, 2027-01-02: "show everything inside the box,
       not just a clash, where there is still arena, battle pass, an event"): the clan's week first, then the rest by kind, so a thing keeps
       its row from day to day. start: its first day (a bright edge); end: its last day (outlined, 🏁) */
    function dayLines(day, items) {
        const cw = clanWeek(day), order = (k) => { const i = KINDS.findIndex(x => x.id === k); return i < 0 ? KINDS.length : i; };
        const same = (it) => (it.kind === "hunt" || it.kind === "clash") && /^clan (hunt|clash)$/i.test(line(it.title));
        const on = (items || []).filter(it => it.from <= day && day <= it.to && !same(it));
        const by = (a, b) => order(a.kind) - order(b.kind) || a.from.localeCompare(b.from) || a.title.localeCompare(b.title);
        const mk = (it, sign, name, start, end) => ({ it, sign, name, text: sign + " " + name, start: !!start, end: !!end });
        const own = (it) => { const [sign, name] = ownSign(it.title); return [sign || (kindOf(it.kind) || kindOf("other")).icon, name]; };
        return [cw.kind === "hunt" ? mk(cw, "🏹", "Hunt") : mk(cw, "⚔️", "Clash")] // (every week — no start / end marks)
            .concat(on.sort(by).map(it => { const [sign, name] = own(it), end = it.to === day && it.from !== day; return mk(it, end ? "🏁" : sign, name, it.from === day, end); }));
    }
    function calendarHtml(month, items, o) {
        o = o || {};
        const n = daysIn(month), lead = (new Date(dayMs(month + "-01")).getUTCDay() + 6) % 7, max = o.lines || Infinity;
        let cells = "";
        for (let i = 0; i < lead; i++) cells += `<span class="kcal-day off" aria-hidden="true"></span>`;
        for (let d = 1; d <= n; d++) {
            const day = month + "-" + pad2(d), today = o.today === day, L = dayLines(day, items);
            const on = (items || []).filter(it => it.from <= day && day <= it.to);
            const label = `${dayText(day)}${today ? " — you are here" : ""}: ${[clanWeek(day)].concat(on).map(it => (kindOf(it.kind) || kindOf("other")).name + " " + it.title).join(", ")}`;
            const shown = L.length > max ? L.slice(0, max - 1) : L;
            cells += `<button type="button" class="kcal-day${today ? " today" : o.today && day < o.today ? " past" : ""}${o.sel === day ? " sel" : ""}" data-day="${day}" aria-label="${esc(label)}"${today ? ' aria-current="date"' : ""}>`
                + `<span class="kcal-n">${d}</span><span class="kcal-evs" aria-hidden="true">${shown.map(x => `<span class="kcal-ev${x.end ? " end" : x.start ? " start" : ""}" style="--kb:${solidOf(x.it.kind)}"><i>${esc(x.sign)}</i>${esc(x.name)}</span>`).join("")}`
                + (L.length > shown.length ? `<span class="kcal-more">+${L.length - shown.length}</span>` : "") + `</span></button>`;
        }
        const tail = (7 - (lead + n) % 7) % 7;
        for (let i = 0; i < tail; i++) cells += `<span class="kcal-day off" aria-hidden="true"></span>`;
        return `<div class="kcal-grid" role="group" aria-label="${esc(monthName(month))}">${WD.map(w => `<span class="kcal-wd">${w}</span>`).join("")}${cells}</div>`;
    }

    return { KINDS, LIMITS, kindOf, esc, isMonth, dayMs, daysIn, monthName, nextMonth, prevMonth, addDays, dayText, clean, gameItems, addGameItems, wheelAt, wheelWhen, rangeText, message, onDay, gridHtml, CSS, css, localDay, gameDay, openSheet,
        clanWeek, monthItems, leftText, startText, onNow, soon, tagOf, lineHtml, isLong, dayLines, calendarHtml };
});
