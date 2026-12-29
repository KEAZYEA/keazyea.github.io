/* 🎆 The New Year Calendar (January 2027), like December's but smaller: progress-core.js NY + CALS (one
   engine for every calendar), the 🥳 Countdown Set (drawn in character-core.js), the site's own moving
   emojis (images/emoji, shown as pictures in chat), the ×2 Doubler (December's ❄️ Frost Doubler, renamed —
   the same thing), and api/progress.js with { cal }. The server part runs on an in-memory database.
   Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { state, memoryFirestore, call } = require("./api-harness");
const P = require("../progress-core.js");
const C = require("../character-core.js");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const NY = P.NY, SET = P.SET_BY_ID.countdown;
const CODES = P.EMOTE_PACKS.newyear;

describe("🎆 the New Year Calendar's rules (progress-core.js)", () => {
    test("31 doors in January, ⭐ Premium 100 🪙, catch-up until 5 February; its own place on the inventory", () => {
        assert.deepEqual([NY.id, NY.key, NY.at, NY.month, NY.from, NY.to, NY.claimUntil, NY.price, NY.days, NY.doubler], ["ny2027", "ny2027", "newyear", "January", "2027-01-01", "2027-01-31", "2027-02-05", 100, 31, 2]);
        assert.deepEqual(P.CALS.map(c => c.id), ["xmas2026", "ny2027"]);
        assert.equal(P.calOf("ny2027"), NY); assert.equal(P.calOf("constructor"), null); assert.equal(P.calOf("nope"), null);
        for (let d = 1; d <= 31; d++) { assert.ok(P.calPrize(NY, "free", d), "free " + d); assert.ok(P.calPrize(NY, "prem", d), "prem " + d); }
        assert.equal(P.calPrize(NY, "free", 0), null); assert.equal(P.calPrize(NY, "prem", 32), null); assert.equal(P.calPrize(NY, "free", "1"), null);
    });
    test("🎁 1 January's free door is a big one: 5 🪙 and 100 ✨ (it's New Year's)", () => {
        assert.deepEqual(P.calPrize(NY, "free", 1), { tokens: 5, stardust: 100 });
        const rest = P.NY_FREE.slice(2);
        assert.ok(rest.every(p => !p.tokens || p.tokens < 5), "no other free door gives as many 🪙");
    });
    test("what each track adds up to: free 15 🪙, 750 ✨, 45 💗, a draw, four things; ⭐ Premium 70 🪙 back — less than it costs (2026-12-29: was 120, more than its 100) — and ✨ just enough for the 🥳 Countdown Set", () => {
        const free = P.calTotals(NY, "free"), prem = P.calTotals(NY, "prem");
        assert.deepEqual([free.tokens, free.stardust, free.hearts, free.draws, free.doubler], [15, 750, 45, 1, 0]);
        assert.deepEqual(free.items.sort(), ["nb_sparkler", "nc_popper", "ne_party", "ng_rooftop"]);
        assert.deepEqual([prem.tokens, prem.stardust, prem.hearts, prem.draws, prem.doubler], [70, 6000, 30, 2, 1]);
        assert.ok(prem.tokens < NY.price, "never more 🪙 back than it costs");
        assert.equal(prem.stardust, SET.price, "⭐ Premium's ✨ add up to just the 🥳 Countdown Set");
        assert.deepEqual(prem.items.sort(), ["nb_firework", "nc_confetti", "nn_gold"]);
        assert.ok(P.NY_PREM.slice(1).every(p => !p.stardust || p.stardust <= 2500), "spread over the month");
        assert.deepEqual(P.calPrize(NY, "prem", 1), { doubler: 1, tokens: 10 }, "the ×2 Doubler on day 1");
        for (const id of [...free.items, ...prem.items]) {
            const x = P.BY_ID[id];
            assert.equal(x.cal, "ny2027", id);
            assert.equal(!!x.prem, prem.items.includes(id), id);
            assert.ok(!x.chest && !P.buyPrice(id), `${id}: only from the calendar`);
        }
    });
    test("smaller than December's: nothing legendary, epic at most — the calendar's things and the whole Countdown Set", () => {
        const things = [...P.calTotals(NY, "free").items, ...P.calTotals(NY, "prem").items, ...SET.pieces];
        for (const id of things) assert.ok(["common", "uncommon", "rare", "epic"].includes(P.BY_ID[id].rarity), `${id}: ${P.BY_ID[id].rarity}`);
        assert.ok(NY.price < P.XMAS.price && P.calTotals(NY, "prem").tokens < P.calTotals(P.XMAS, "prem").tokens);
        assert.ok(SET.price < P.SET_BY_ID.santa.price);
    });
    test("free doors on their day only; ⭐ Premium up to today, until 5 February, once it's yours", () => {
        const none = { free: {}, prem: {} }, prem = { premium: true, free: {}, prem: {} };
        assert.equal(P.calDay(NY, "2026-12-31"), 0); assert.equal(P.calDay(NY, "2027-01-01"), 1); assert.equal(P.calDay(NY, "2027-01-31"), 31); assert.equal(P.calDay(NY, "2027-02-01"), 0);
        assert.equal(P.calCanOpen(NY, none, "free", 3, "2027-01-03"), true);
        assert.equal(P.calCanOpen(NY, none, "free", 2, "2027-01-03"), false);
        assert.equal(P.calCanOpen(NY, none, "free", 4, "2027-01-03"), false);
        assert.equal(P.calCanOpen(NY, none, "prem", 1, "2027-01-03"), false, "Premium needs Premium");
        assert.equal(P.calCanOpen(NY, prem, "prem", 3, "2027-01-03"), true);
        assert.equal(P.calCanOpen(NY, prem, "prem", 4, "2027-01-03"), false);
        assert.equal(P.calCanOpen(NY, prem, "prem", 31, "2027-02-05"), true, "catch up until 5 February");
        assert.equal(P.calCanOpen(NY, prem, "prem", 31, "2027-02-06"), false);
        assert.equal(P.calCanOpen(NY, prem, "prem", 1, "2026-12-31"), false);
    });
    test("📅 the calendars up on a day — the newest first: early January has January's and December's catch-up", () => {
        const on = (d) => P.calsOn(d).map(c => c.id);
        assert.deepEqual(on("2026-11-30"), []);
        assert.deepEqual(on("2026-12-31"), ["xmas2026"]);
        assert.deepEqual(on("2027-01-01"), ["ny2027", "xmas2026"]);
        assert.deepEqual(on("2027-01-06"), ["ny2027", "xmas2026"]);
        assert.deepEqual(on("2027-01-07"), ["ny2027"]);
        assert.deepEqual(on("2027-02-05"), ["ny2027"]);
        assert.deepEqual(on("2027-02-06"), []);
    });
    test("doors ready today (Home's card, the Store's \"!\"): today's free one, and every ⭐ Premium one not opened", () => {
        assert.equal(P.calReady(NY, { free: {}, prem: {} }, "2027-01-03"), 1);
        assert.equal(P.calReady(NY, { premium: true, free: {}, prem: {} }, "2027-01-03"), 4);
        assert.equal(P.calReady(NY, { premium: true, free: { 3: 1 }, prem: { 1: 1, 2: 1, 3: 1 } }, "2027-01-03"), 0);
        assert.equal(P.calReady(NY, { premium: true, free: {}, prem: {} }, "2027-02-03"), 31, "after January: just the Premium catch-up");
        assert.equal(P.calReady(NY, null, "2026-12-20"), 0);
        assert.equal(P.calReady(null, {}, "2027-01-03"), 0);
    });
    test("the doors in words: the ×2 Doubler (December's ❄️ Frost Doubler — one doubler for every season)", () => {
        assert.deepEqual([P.DOUBLER.name, P.DOUBLER.plural, P.DOUBLER.img], ["×2 Doubler", "×2 Doublers", "images/doubler.svg"]);
        assert.equal(P.doublerText(1), "×2 Doubler"); assert.equal(P.doublerText(3), "3 ×2 Doublers");
        assert.equal(P.xmasPrizeText(P.calPrize(NY, "prem", 1)), "×2 Doubler · +10 🪙");
        assert.equal(P.xmasPrizeText(P.calPrize(NY, "free", 1)), "+5 🪙 · +100 ✨");
        assert.ok(!/Frost/.test(P.xmasPrizeText(P.XMAS_PREM[8])), "December's doors say ×2 Doubler too");
        const svg = read("images/doubler.svg");
        assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64"/); assert.match(svg, />×2<\/text>/, "a gold ×2 coin");
        assert.doesNotMatch(svg, /<script|href=|url\(/i);
    });
});

describe("🥳 the Countdown Set — drawn, worn where it belongs, sold 1 January – 5 February", () => {
    test("crown, glasses, bow tie, jacket, trousers, dancing shoes, a sparkler, a midnight owl and fireworks over the city — each drawn, with a perk", () => {
        assert.deepEqual(SET.pieces.map(id => C.wearOf(id).slot), ["hat", "glasses", "neck", "top", "bottom", "shoes", "held", "pet", "bg"]);
        for (const id of SET.pieces) {
            const it = P.ITEM_BY_ID[id];
            assert.equal(it.set, "countdown", id);
            assert.ok(!it.chest && !P.buyPrice(id) && !it.heart, `${id}: only in the set`);
            assert.ok(it.perks.length, `${id} has a perk`);
            const w = C.wearOf(id), one = C.svg({ base: C.DEFAULT_BASE, wear: { [w.slot]: id } }, { only: w.slot, size: 60 });
            assert.ok(one.length > 400, `${id} is drawn`);
            assert.doesNotMatch(one, /<script|on[a-z]+=/i);
        }
        assert.equal(SET.price, 6000); assert.equal(SET.worth, 18000);
        assert.equal(P.setOnSale(SET, "2026-12-31"), false); assert.equal(P.setOnSale(SET, "2027-01-01"), true);
        assert.equal(P.setOnSale(SET, "2027-02-05"), true); assert.equal(P.setOnSale(SET, "2027-02-06"), false);
        assert.equal(P.perksOf(SET.pieces).tokenBack, 5, "some of your Secret Giveaway 🪙 back");
    });
    test("2027 on the crown and the glasses; the jacket and crown sparkle (epic and rare); the sparkler fizzes and the owl bobs when it's big", () => {
        assert.match(C.svg({ wear: { hat: "ny_crown" } }), />2027<\/text>/);
        const g = C.svg({ wear: { glasses: "ny_glasses" } });
        assert.ok(g.includes(">20</text>") && g.includes(">27</text>"));
        const big = C.svg({ base: C.DEFAULT_BASE, wear: { held: "ny_sparkler", pet: "ny_owl", top: "ny_jacket" } }, { animate: true });
        assert.match(big, /kc-a-tw/); assert.match(big, /kc-a-bob/);
        assert.doesNotMatch(C.svg({ base: C.DEFAULT_BASE, wear: { held: "ny_sparkler", pet: "ny_owl" } }), /class="kc-a-/, "still in small cards");
        assert.ok(C.itemPic("ny_sparkler").includes('viewBox="99.6 98 85.7 85.7"'), "the sparkler drawn alone, framed round it");
    });
    test("the calendar's looks have their styles (fx-styles.css): the rooftop, the popper and confetti bubbles, the sparkler and firework rings, the gold name", () => {
        const fx = read("fx-styles.css");
        for (const s of P.STYLES.filter(x => x.cal === "ny2027" && x.css)) {
            const cls = `.fx-${s.type === "background" ? "bg" : s.type}-${s.css}`;
            assert.ok(fx.includes(cls + " ") || fx.includes(cls + "::") || fx.includes(cls + ","), `${s.id}: ${cls}`);
        }
        assert.equal(C.wearOf("ng_rooftop").slot, "bg");
        assert.match(fx, /@media \(prefers-reduced-motion: reduce\) \{ \.fx-name-gold2027 \{ animation: none; \} \}/);
    });
});

describe("🎆 the site's own emojis — drawn, moving, shown as pictures (chat, reactions, packs)", () => {
    test("the New Year Emoji Pack: eight codes, each its own picture (images/emoji) — a safe little SVG that keeps still for reduced motion", () => {
        assert.equal(CODES.length, 8);
        assert.equal(P.STYLE_BY_ID.ne_party.pack, "newyear");
        for (const code of CODES) {
            assert.match(code, /^:ny_[a-z0-9]+:$/);
            assert.ok(P.isCustomEmoji(code), code);
            const f = P.CUSTOM_EMOJI[code].img;
            assert.equal(f, `images/emoji/${code.slice(1, -1)}.svg`);
            const svg = read(f);
            assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64"/, f);
            assert.doesNotMatch(svg, /<script|on[a-z]+=|href=|url\(|<foreignObject|<image/i, f + ": nothing that runs or loads");
            assert.match(svg, /prefers-reduced-motion: reduce/, f);
        }
        assert.equal(P.isCustomEmoji("constructor"), false); assert.equal(P.isCustomEmoji("🎉"), false);
    });
    test("emojiHtml: one of ours → its picture (alt = its code); any other emoji → itself, escaped", () => {
        assert.equal(P.emojiHtml(":ny_2027:"), '<img class="cemoji" src="images/emoji/ny_2027.svg" alt=":ny_2027:" title="2027" width="20" height="20" draggable="false">');
        assert.equal(P.emojiHtml("🎉"), "🎉");
        assert.equal(P.emojiHtml('<img src=x onerror="a">'), "&lt;img src=x onerror=&quot;a&quot;&gt;");
    });
    test("emojify (on text that's already escaped): only our codes become pictures; anything else is left as typed", () => {
        assert.equal(P.emojify("Happy :ny_2027: !"), `Happy ${P.emojiHtml(":ny_2027:")} !`);
        assert.equal(P.emojify(":ny_nope: :ny_firework:"), `:ny_nope: ${P.emojiHtml(":ny_firework:")}`);
        assert.equal(P.emojify("&lt;b&gt;:ny_2027&lt;"), "&lt;b&gt;:ny_2027&lt;");
        assert.equal(P.emojify(":NY_2027: :ny_2027"), ":NY_2027: :ny_2027", "only the exact codes");
        assert.equal(P.emojify(null), "");
    });
    test("reactions: the first four of the pack — the same list in progress-core.js and appState.js (the Firestore rules' list too); the Snow Day Pack's were missing", () => {
        for (const code of CODES.slice(0, 4)) assert.ok(P.ALL_REACTIONS.includes(code), code);
        assert.ok(!P.ALL_REACTIONS.includes(CODES[4]));
        const app = read("appState.js"), m = app.match(/const REACTIONS = (\[[\s\S]*?\]);/);
        const list = JSON.parse(m[1].replace(/\/\/[^\n]*\n/g, "\n"));
        assert.deepEqual([...new Set(list)].sort(), [...new Set(P.ALL_REACTIONS)].sort(), "appState.js REACTIONS = ProgressCore.ALL_REACTIONS (⛄ is in two packs)");
        for (const e of ["🛷", "🧤", "🌨️"]) assert.ok(list.includes(e), e + " (🎄 Snow Day Pack)");
        assert.deepEqual(P.emotesOf(["ne_party"]).reactions.slice(-4), CODES.slice(0, 4));
        assert.deepEqual(P.emotesOf(["ne_party"]).emojis, CODES);
    });
    test("chat shows them: messages, replies, the friends list, reaction chips, the reaction picker and the emoji panel (social.html)", () => {
        const s = read("social.html");
        assert.match(s, /const emo = \(e\) => \(window\.ProgressCore && ProgressCore\.emojiHtml \? ProgressCore\.emojiHtml\(e\) : escapeHtml\(e\)\);/);
        assert.match(s, /<div style="margin-top:4px; white-space:pre-wrap;">\$\{at\}\$\{emojify\(escapeHtml\(c\.text \|\| ""\)\)\}<\/div>/, "comments");
        assert.match(s, /<span class="dm-msg-text">\$\{emojify\(escapeHtml\(m\.text\)\)\}<\/span>/, "🌍 World Chat");
        assert.match(s, /if \(!c\) return `<span class="dm-msg-text">\$\{emojify\(escapeHtml\(text\)\)\}<\/span>`;/, "DMs");
        assert.match(s, /\$\{emojify\(escapeHtml\(previewRaw\)\)\}/, "the friends list's last message");
        assert.match(s, />\$\{emo\(e\)\} \$\{counts\[e\]\}<\/button>/, "reaction chips");
        assert.match(s, /aria-label="React \$\{escapeHtml\(emoName\(e\)\)\}">\$\{emo\(e\)\}<\/button>/, "the reaction picker");
        assert.match(s, /packs\.map\(e => `<button type="button" data-e="\$\{escapeHtml\(e\)\}" title="\$\{escapeHtml\(emoName\(e\)\)\}">\$\{emo\(e\)\}<\/button>`\)/, "the emoji panel");
        assert.match(s, /const add = b\.dataset\.e \|\| b\.textContent;/, "typed in as its code");
        assert.doesNotMatch(s, /\$\{escapeHtml\(m\.text\)\}<\/span>|\$\{escapeHtml\(text\)\}<\/span>/, "no message text left without them");
        assert.match(read("fx-styles.css"), /img\.cemoji \{ width: 1\.25em; height: 1\.25em;/);
    });
    test("an emote pack's contents show the pictures too (Style, the Store, a thing's details)", () => {
        assert.match(read("index.html"), /PC\.EMOTE_PACKS\[s\.pack\]\.map\(PC\.emojiHtml\)\.join\(" "\)/);
        assert.match(read("thing-details.js"), /PC\.EMOTE_PACKS\[st\.pack\]\.map\(PC\.emojiHtml\)\.join\(" "\)/);
        assert.equal((read("store.html").match(/PC\.emojify\(escS\(chestWhat\(/g) || []).length, 5);
    });
});

describe("🎆 the New Year Calendar on the server (api/progress.js, { cal: \"ny2027\" })", () => {
    let db, realNow;
    const act = (body, token = "player-token") => call("progress.js", { token, body });
    const at = (y, m, d) => { Date.now = () => Date.UTC(y, m - 1, d, 4); }; // noon in Singapore
    const inv = () => db._data.get("inventories/player1") || {};
    const wallet = () => db._data.get("tokenWallets/player1") || {};
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 1000 });
        db._data.set("inventories/player1", { items: {}, stardust: 0, hearts: 0, freeDraws: 0 });
        state.db = db;
        realNow = Date.now;
    });
    test("⭐ Premium: only in January, 100 🪙, once — its own, apart from December's; logged with its calendar", async () => {
        try {
            at(2026, 12, 20);
            assert.match((await act({ action: "xmasBuy", cal: "ny2027" })).body.error, /on sale on 2027-01-01/);
            assert.equal(wallet().balance, 1000);
            at(2027, 1, 3);
            const r = await act({ action: "xmasBuy", cal: "ny2027" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(r.body.cal, "ny2027");
            assert.equal(wallet().balance, 900);
            assert.equal(inv().ny2027.premium, true);
            assert.ok(!inv().xmas || !inv().xmas.premium, "not December's");
            const [log] = db._docs("chestOpens");
            assert.deepEqual([log.kind, log.cal, log.price, log.currency], ["xmasPass", "ny2027", 100, "tokens"]);
            assert.match((await act({ action: "xmasBuy", cal: "ny2027" })).body.error, /already have/);
            assert.match((await act({ action: "xmasBuy" })).body.error, /only sold in December/, "no cal: December's, as before");
            at(2027, 2, 1);
            db._data.set("tokenWallets/player2", { balance: 500 }); db._data.set("users/player2", { name: "Mia" });
            assert.match((await act({ action: "xmasBuy", cal: "ny2027" }, "player2-token")).body.error, /only sold in January/);
        } finally { Date.now = realNow; }
    });
    test("🎁 1 January's free door: 5 🪙 (gifted, logged) and 100 ✨; once; its state kept at inventories.ny2027", async () => {
        try {
            at(2027, 1, 1);
            const r = await act({ action: "xmasOpen", cal: "ny2027", track: "free", day: 1 });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(r.body.cal, "ny2027");
            assert.equal(wallet().balance, 1005); assert.equal(wallet().lifetimeGifted, 5);
            assert.equal(inv().stardust, 100);
            assert.ok(inv().ny2027.free[1]);
            assert.ok(r.body.xmas.free[1], "the page gets this calendar's state back");
            assert.match((await act({ action: "xmasOpen", cal: "ny2027", track: "free", day: 1 })).body.error, /opened that one/);
            const log = db._docs("chestOpens").find(o => o.kind === "xmas");
            assert.deepEqual([log.cal, log.tokens], ["ny2027", 5]);
            at(2027, 1, 3);
            const t = await act({ action: "xmasOpen", cal: "ny2027", track: "free", day: 3 });
            assert.ok("ne_party" in inv().items, "day 3: the 🎆 New Year Emoji Pack");
            assert.ok(t.body.xmas.free[1] > 0, "keeps the doors already open");
        } finally { Date.now = realNow; }
    });
    test("Open all, both calendars in early January: each its own doors; ×2 Doublers are one count (December's and January's)", async () => {
        try {
            at(2026, 12, 31);
            await act({ action: "xmasBuy" });
            db._data.set("inventories/player1", { ...inv(), frostDoublers: 1 });
            at(2027, 1, 2);
            await act({ action: "xmasBuy", cal: "ny2027" });
            const r = await act({ action: "xmasOpen", cal: "ny2027", all: true });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual(r.body.opened.map(x => x.track + x.day), ["free2", "prem1", "prem2"]);
            assert.equal(inv().frostDoublers, 2, "January's day-1 doubler joins the one from before");
            assert.equal(r.body.xmas.frostDoublers, 2);
            assert.equal(Object.keys((inv().xmas || {}).prem || {}).length, 0, "December's doors untouched");
            const dec = await act({ action: "xmasOpen", all: true });
            assert.equal(dec.body.opened.length, 31, "December's Premium catch-up: all 31 (its free doors are gone)");
            assert.equal(inv().frostDoublers, 5);
            const st = await act({ action: "status" });
            assert.ok(st.body.cals.ny2027.premium && st.body.cals.xmas2026.premium);
            assert.equal(st.body.cals.ny2027.frostDoublers, 5);
        } finally { Date.now = realNow; }
    });
    test("no such calendar: refused, nothing taken", async () => {
        try {
            at(2027, 1, 3);
            for (const cal of ["nope", "constructor", 5, ["ny2027"]]) {
                assert.match((await act({ action: "xmasBuy", cal })).body.error, /No such calendar/, String(cal));
                assert.match((await act({ action: "xmasOpen", cal, track: "free", day: 3 })).body.error, /No such calendar/, String(cal));
            }
            assert.equal(wallet().balance, 1000);
        } finally { Date.now = realNow; }
    });
    test("after 5 February the ⭐ Premium doors still shut open by themselves — once, and the page is told which calendar", async () => {
        try {
            at(2027, 1, 30);
            await act({ action: "xmasBuy", cal: "ny2027" });
            at(2027, 2, 6);
            const r = await act({ action: "status" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(r.body.sweptCal, "ny2027");
            assert.equal(r.body.xmasSwept.tokens, 70);
            assert.equal(Object.keys(inv().ny2027.prem).length, 31);
            assert.equal(inv().ny2027.swept, true);
            assert.equal(inv().stardust, 6000, "just the Countdown Set's price");
            assert.equal(wallet().balance, 900 + 70);
            const again = await act({ action: "status" });
            assert.ok(!again.body.xmasSwept);
            assert.equal(wallet().balance, 900 + 70, "not twice");
        } finally { Date.now = realNow; }
    });
    test("🥳 the Countdown Set: in the Store from 1 January, 6,000 ✨ for all nine; gone after 5 February", async () => {
        try {
            db._data.set("inventories/player1", { items: {}, stardust: 7000 });
            at(2026, 12, 31);
            assert.match((await act({ action: "buySet", id: "countdown" })).body.error, /from 2027-01-01/);
            at(2027, 1, 10);
            const r = await act({ action: "buySet", id: "countdown" });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(inv().stardust, 1000);
            for (const id of SET.pieces) assert.ok(id in inv().items, id);
            at(2027, 2, 6);
            db._data.set("inventories/player1", { items: {}, stardust: 7000 });
            assert.match((await act({ action: "buySet", id: "countdown" })).body.error, /gone for this year/);
        } finally { Date.now = realNow; }
    });
});

describe("🎆 the pages: the Store's cards, Home's card with a \"!\", ×2 Doubler everywhere", () => {
    const store = read("store.html"), index = read("index.html"), promo = read("promo.html");
    test("the Store: a card for each calendar that's up (the admin also sees the next one, as a preview); January's in midnight blue and gold", () => {
        assert.match(store, /const list = PC\.calsOn\(day\)\.map\(C => \(\{ C, preview: false \}\)\);/);
        assert.match(store, /const next = PC\.CALS\.filter\(C => C\.from > day\)/);
        assert.match(store, /<h2 class="store-section" id="\$\{C\.at\}">/);
        assert.match(store, /\.xm-card\.ny \{ border-color:/);
        assert.match(store, /ny2027: \{ theme: " ny", burst: \["✨", "🎆", "🎉", "⭐", "🥂"\]/);
        assert.match(store, /onclick="openXmas\('\$\{tr\}', \$\{d\}, '\$\{C\.id\}'\)"/);
        assert.match(store, /onclick="buyXmas\('\$\{C\.id\}'\)"/);
        assert.match(read("appState.js"), /return callProgressApi\("xmasOpen", \{ \.\.\.\(track === "all" \? \{ all: true \} : \{ track, day \}\), \.\.\.\(cal \? \{ cal \} : \{\}\) \}\);/);
    });
    test("no Singapore time on the page (\"SGT\", \"Singapore time\"); dates in words", () => {
        const cal = store.slice(store.indexOf("/* ---- 📅 THE CALENDARS"), store.indexOf("/* ---- 🎃 An event"));
        assert.doesNotMatch(cal, /SGT|Singapore/);
        assert.match(cal, /const dayName = \(k\) =>/);
        assert.match(cal, /until \$\{claim\}/);
    });
    test("🎆 1 January's first door: fireworks and Happy 2027! (tap to close; still for reduced motion)", () => {
        assert.match(store, /if \(C\.id === PC\.NY\.id && r\.opened\.some\(o => o\.track === "free" && o\.day === 1\)\) await happyNewYear\(\);/);
        assert.match(store, /el\.innerHTML = `<div class="ny-splash-text">🎆 Happy \$\{year\}! 🎆<\/div>`;/);
        assert.match(store, /\.ny-fw \{ display: none; \}/);
    });
    test("Home: a card for each calendar — hot with a red \"!\" when a door's waiting; the Store's badge shows \"!\" for them (a number for chests)", () => {
        assert.match(index, /return PCa\.calsOn\(day\)\.map\(C => \{/);
        assert.match(index, /C\.icon \+ \(waiting \? `<i class="tc-bang" aria-label="Doors to open">!<\/i>` : ""\)/);
        assert.match(index, /el\.textContent = count \? \(count > 9 \? "9\+" : String\(count\)\) : doors \? "!" : "0";/);
        assert.match(index, /el\.hidden = !count && !doors;/);
        assert.match(index, /return PC\.calsOn\(day\)\.reduce\(\(n, C\) => n \+ PC\.calReady\(C, calStateOf\(C\), day\), 0\);/);
        assert.match(index, /window\.kihXmasChanged = function \(x, cal\) \{/);
        assert.match(index, /updateStoreBadge\(\);\n\s+\};/, "a door opened in the Store: the \"!\" updates");
    });
    test("one doubler for every season: ×2 Doubler with its gold coin (Secret Giveaways, the Store, the server's words)", () => {
        assert.doesNotMatch(promo + read("api/tokens.js") + store, /Frost Doubler/);
        assert.match(promo, /artHtml: `<img src="images\/doubler\.svg" alt="" width="64" height="64">`, title: "Use a ×2 Doubler here\?"/);
        assert.match(store, /const dblPic = \(px\) => `<img class="dbl-ic" src="\$\{PC\.DOUBLER\.img\}" alt="×2" width="\$\{px\}" height="\$\{px\}">`;/);
        assert.match(read("api/tokens.js"), /"You don't have a ×2 Doubler — they come with a calendar's ⭐ Premium \(🛒 Store\)\."/);
    });
    test("the admin's token history says which calendar (older logs: December's)", () => {
        const admin = read("admin.html");
        assert.match(admin, /const calLabel = \(o\) => \{ const C = \(PC\.calOf && PC\.calOf\(o\.cal\)\) \|\| PC\.XMAS; return `\$\{C\.icon\} \$\{escapeHtml\(C\.name\)\}`; \};/);
        assert.match(admin, /\$\{calLabel\(o\)\} ⭐ Premium · \$\{o\.price\} 🪙/);
    });
});
