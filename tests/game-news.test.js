/* 📰 Game news (first on ⚔️ Adventures, now each game's 📰 News; 2026-12-30, the user: "an ingame new section for the adventures … any balance changes/
   changes that will happen and what will happen the following season etc... likewise the corresponding admin html that
   is able to send these changes to them"). Checks game-news-core.js (what may be posted, and how a post is drawn —
   nothing in it can become HTML) and api/games.js's gameNews / adminGameNewsPost / adminGameNewsDelete on an in-memory
   database: anyone can read them, only the admin writes, the newest first, the last 40 kept.
   Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call, ADMIN_UID } = require("./api-harness");
const GN = require("../game-news-core.js");

const good = { game: "wb", kind: "balance", title: "January balance changes", text: "# Troops\n+ Archer: damage 120 → 135\n- Stone Golem: health 2,400 → 2,200", starts: "2027-01-05" };

describe("📰 game-news-core.js: what may be posted", () => {
    test("a good post is kept as written (tidied: spaces at line ends, blank lines at the ends)", () => {
        const c = GN.clean({ ...good, title: "  January   balance changes ", text: "\n\n" + good.text + "   \n\n" });
        assert.equal(c.error, undefined);
        assert.deepEqual(c.post, good);
    });
    test("each thing missing or wrong says what", () => {
        assert.match(GN.clean({ ...good, game: "lol" }).error, /which game/);
        assert.match(GN.clean({ ...good, kind: "" }).error, /what kind/);
        assert.match(GN.clean({ ...good, title: "   " }).error, /title/);
        assert.match(GN.clean({ ...good, title: "x".repeat(101) }).error, /too long/);
        assert.match(GN.clean({ ...good, text: " \n " }).error, /what's changing/);
        assert.match(GN.clean({ ...good, text: "x".repeat(4001) }).error, /Too long/);
        assert.match(GN.clean({ ...good, text: Array(81).fill("a").join("\n") }).error, /Too many lines/);
        assert.match(GN.clean({ ...good, starts: "2027-02-31" }).error, /real day/);
        assert.match(GN.clean({ ...good, starts: "5 Jan" }).error, /real day/);
        assert.match(GN.clean(null).error, /Nothing/);
        assert.equal(GN.clean({ ...good, starts: "" }).post.starts, "");
        assert.equal(GN.clean({ ...good, title: 5 }).error, "Give it a title.");
    });
    test("every game and kind the user asked for is there", () => {
        assert.deepEqual(GN.GAMES.map(g => g.id), ["all", "wb", "gk", "keep"]);
        assert.deepEqual(GN.KINDS.map(k => k.id), ["balance", "change", "coming", "season"]);
    });
});

describe("📰 game-news-core.js: how a post is drawn", () => {
    test("+ buff, - nerf, * point, # heading, a line, a gap", () => {
        const h = GN.textHtml("# Troops\n+ up\n- down\n* point\n\nplain");
        assert.equal(h, '<div class="gn-h">Troops</div><ul class="gn-list"><li class="gn-up"><span class="gn-mark" aria-hidden="true">⬆️</span><span>up</span></li><li class="gn-down"><span class="gn-mark" aria-hidden="true">⬇️</span><span>down</span></li><li class="gn-pt"><span class="gn-mark" aria-hidden="true">•</span><span>point</span></li></ul><div class="gn-gap"></div><p class="gn-p">plain</p>');
    });
    test("a number with a minus is not a nerf ('-5%' with no space) — only '- ' starts one", () => {
        assert.equal(GN.textHtml("-5% health"), '<p class="gn-p">-5% health</p>');
    });
    test("nothing typed becomes HTML — title, text, id", () => {
        const h = GN.postHtml({ id: '"><img src=x onerror=alert(1)>', game: "wb", kind: "balance", title: "<script>alert(1)</script>", text: "+ <b>x</b>\n<img src=x onerror=alert(1)>\n# <i>h</i>", at: 0 }, {});
        assert.ok(!["<script", "<img", "<b>", "<i>"].some(t => h.toLowerCase().includes(t)), h);
        assert.ok(h.includes("&lt;script&gt;") && h.includes("&lt;img src=x onerror=alert(1)&gt;") && h.includes("&quot;&gt;&lt;img"));
    });
    test("the dates: posted, and ⏳ From the day it starts (the year only when it isn't this one) — no time, no time zone", () => {
        const at = new Date(2026, 11, 30, 15).getTime();
        const h = GN.postHtml({ ...good, at }, { thisYear: 2026, isNew: true });
        assert.ok(h.includes("📅 Posted 30 Dec<") && h.includes("⏳ From 5 Jan 2027<") && h.includes(">NEW<"), h);
        assert.ok(!/SGT|Singapore|\d:\d\d/.test(h));
        assert.ok(GN.postHtml({ ...good, at, starts: "" }, { thisYear: 2026 }).indexOf("From") < 0);
        assert.equal(GN.dayText("2026-03-09", 2026), "9 Mar");
    });
    test("a long post is marked long (gn-long, folded in a closed .gn-box) — a short one isn't", () => {
        assert.ok(!GN.postHtml(good, {}).includes("gn-long"));
        assert.ok(GN.postHtml({ ...good, text: Array(9).fill("+ a").join("\n") }, {}).includes("gn-long"));
        assert.ok(GN.postHtml({ ...good, text: "x".repeat(500) }, {}).includes("gn-long"));
    });
});

describe("📰 api/games.js: gameNews / adminGameNewsPost / adminGameNewsDelete", () => {
    let db, t = 1000;
    const games = (body, token) => call("games.js", { token, body });
    beforeEach(() => {
        db = memoryFirestore(); state.db = db;
        require("../api/games.js")._internals.resetGameNews();
    });
    test("anyone can read them — signed in or not; none yet: an empty list", async () => {
        const r = await games({ action: "gameNews" });
        assert.equal(r.status, 200); assert.deepEqual(r.body, { ok: true, posts: [] });
    });
    test("the admin posts one: everyone sees it, newest first, as written", async () => {
        let r = await games({ action: "adminGameNewsPost", ...good }, "admin-token");
        assert.equal(r.status, 200); assert.ok(r.body.ok && r.body.id);
        r = await games({ action: "adminGameNewsPost", ...good, kind: "season", title: "Season 2", starts: "" }, "admin-token");
        const saved = db._docs("gameNews");
        assert.equal(saved.length, 2);
        assert.equal(saved[0].by, ADMIN_UID);
        r = await games({ action: "gameNews" }, "player-token");
        assert.deepEqual(r.body.posts.map(p => p.title), ["Season 2", "January balance changes"]);
        const p = r.body.posts[1];
        assert.deepEqual({ game: p.game, kind: p.kind, title: p.title, text: p.text, starts: p.starts }, good);
        assert.ok(!("by" in p), "who posted it isn't sent");
    });
    test("a player can't post, edit or delete — 403, before anything's written", async () => {
        for (const action of ["adminGameNewsPost", "adminGameNewsDelete"]) {
            const r = await games({ action, ...good, id: "x" }, "player-token");
            assert.equal(r.status, 403, action);
        }
        assert.equal(db._docs("gameNews").length, 0);
        const r = await games({ action: "adminGameNewsPost", ...good });
        assert.equal(r.status, 401);
    });
    test("a bad post is refused with what's wrong", async () => {
        const r = await games({ action: "adminGameNewsPost", ...good, title: "" }, "admin-token");
        assert.equal(r.status, 400); assert.equal(r.body.error, "Give it a title.");
        assert.equal(db._docs("gameNews").length, 0);
    });
    test("edit: changed in place, marked edited; delete: gone — and the list shows it at once (no stale copy)", async () => {
        const { body: { id } } = await games({ action: "adminGameNewsPost", ...good }, "admin-token");
        await games({ action: "gameNews" });
        let r = await games({ action: "adminGameNewsPost", ...good, id, title: "Fixed title" }, "admin-token");
        assert.equal(r.status, 200);
        r = await games({ action: "gameNews" });
        assert.equal(r.body.posts.length, 1); assert.equal(r.body.posts[0].title, "Fixed title"); assert.ok(r.body.posts[0].edited > 0);
        r = await games({ action: "adminGameNewsPost", ...good, id: "nope" }, "admin-token");
        assert.equal(r.status, 404);
        r = await games({ action: "adminGameNewsPost", ...good, id: "../users/x" }, "admin-token");
        assert.equal(r.status, 400);
        r = await games({ action: "adminGameNewsDelete", id }, "admin-token");
        assert.equal(r.status, 200);
        r = await games({ action: "gameNews" });
        assert.deepEqual(r.body.posts, []);
    });
    test("only the newest 40 are kept", async () => {
        for (let i = 0; i < 42; i++) {
            db._data.set("gameNews/old" + i, { ...good, title: "old " + i, at: 100 + i, by: ADMIN_UID });
        }
        await games({ action: "adminGameNewsPost", ...good, title: "newest" }, "admin-token");
        const left = db._docs("gameNews").sort((a, b) => b.at - a.at);
        assert.equal(left.length, 40);
        assert.equal(left[0].title, "newest");
        assert.ok(!left.some(p => ["old 0", "old 1", "old 2"].includes(p.title)));
        const r = await games({ action: "gameNews" });
        assert.equal(r.body.posts.length, 30);
    });
});

/* 📰 inside each game (2026-12-31, the user: "put it somewhere inside the game … a dedicated ingame news section. do a !
   or something when a new news come"): a game's 📰 News shows its own posts and the 🎮 all-games ones; the "!" counts
   the ones after the last time you opened it (kept per game on the device). */
describe("📰 game-news-core.js: a game's news and its \"!\"", () => {
    const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
    const P = [
        { id: "a", game: "wb", at: 500 }, { id: "b", game: "all", at: 400 }, { id: "c", game: "gk", at: 300 }, { id: "d", game: "keep", at: 200 }, { id: "e", game: "wb", at: 100 }
    ];
    test("forGame: its own posts and the all-games ones, in the order given; nothing else", () => {
        assert.deepEqual(GN.forGame(P, "wb").map(p => p.id), ["a", "b", "e"]);
        assert.deepEqual(GN.forGame(P, "gk").map(p => p.id), ["b", "c"]);
        assert.deepEqual(GN.forGame(P, "keep").map(p => p.id), ["b", "d"]);
        assert.deepEqual(GN.forGame(null, "wb"), []);
        assert.deepEqual(GN.forGame([null, { game: "wb", at: 1 }], "wb").length, 1);
    });
    test("unread: every one of its posts the first time; after markSeen none — till a newer one comes", () => {
        const s = store();
        assert.equal(GN.unread(P, "wb", s), 3);
        assert.equal(GN.unread(P, "gk", s), 2);
        GN.markSeen(P, "wb", s);
        assert.equal(s.m.get("kih_gn_seen_wb"), "500");
        assert.equal(GN.unread(P, "wb", s), 0);
        assert.equal(GN.unread(P, "gk", s), 2, "each game keeps its own");
        assert.equal(GN.unread([{ game: "all", at: 501 }, ...P], "wb", s), 1, "a newer all-games post: 1");
        assert.equal(GN.unread([{ game: "gk", at: 900 }, ...P], "wb", s), 0, "a newer post for another game: none");
    });
    test("markSeen never goes back (an older list, or none of its posts)", () => {
        const s = store();
        GN.markSeen(P, "gk", s); assert.equal(s.m.get("kih_gn_seen_gk"), "400");
        GN.markSeen([{ game: "gk", at: 10 }], "gk", s); assert.equal(s.m.get("kih_gn_seen_gk"), "400");
        GN.markSeen([], "gk", s); assert.equal(s.m.get("kih_gn_seen_gk"), "400");
    });
    test("a broken or missing store: no crash, everything unread", () => {
        const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
        assert.equal(GN.unread(P, "wb", bad), 3);
        assert.doesNotThrow(() => GN.markSeen(P, "wb", bad));
        assert.equal(GN.unread(P, "wb", undefined), 3);
    });
    test("the games: no 🎲 puzzle any more (it has no in-game place) — a puzzle post is refused", () => {
        assert.equal(GN.gameOf("puzzle"), null);
        assert.ok(GN.clean({ ...good, game: "puzzle" }).error);
    });
});
