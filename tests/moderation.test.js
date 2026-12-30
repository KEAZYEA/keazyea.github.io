/* 🚩 Moderation (2026-12-30): a report goes through the server (api/chat.js → api/_moderation.js), counted once per
   player against the thing's real writer; 3 different players' reports hide it for everyone but its writer and the
   admin ("🚩 Hidden after reports — waiting for a check") till the admin deletes it (🗑️) or shows it again.
   The user: "allow the admin to delete messages it feels as spam, and if more than X number of people reported that
   message, auto hide it till admin is back to see. this applies both to random spam formations etc..."
   Run: npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call, ADMIN_UID } = require("./api-harness");
const MOD = require("../api/_moderation");

const act = (action, body = {}, token = "player-token") => call("chat.js", { token, body: { action, ...body } });
const report = (path, token, extra = {}) => act("modReport", { path, text: "spam", ...extra }, token);
let db, deleted;
beforeEach(() => {
    db = memoryFirestore(); state.db = db; MOD._resetCache();
    deleted = []; MOD.io.deleteFile = async (p) => { if (p) deleted.push(p); };
    db._data.set("publicProfiles/player1", { name: "Ana" });
    db._data.set("publicProfiles/player2", { name: "Bo" });
    db._data.set("publicProfiles/player3", { name: "Cy" });
    db._data.set("publicProfiles/spammer", { name: "Spammy", bio: "buy gold at spam.example" });
    db._data.set("worldChat/m1", { uid: "spammer", name: "Spammy", text: "BUY GOLD", createdAt: 100, image: { url: "https://x/i.jpg", path: "chatImages/world/spammer/i.jpg" } });
    db._data.set("formationPosts/f1", { uid: "spammer", name: "Spammy", description: "spam formation", imageUrls: ["https://x/f.jpg"], imagePaths: ["formationImages/spammer/f.jpg"], commentCount: 2, createdAt: 200 });
    db._data.set("formationPosts/f1/comments/c1", { uid: "player1", name: "Ana", text: "nice", imagePaths: ["formationImages/player1/c.jpg"], createdAt: 210 });
    db._data.set("formationPosts/f1/comments/c2", { uid: "spammer", name: "Spammy", text: "spam comment", imagePaths: [], createdAt: 220 });
    db._data.set("formationPosts/f1/likes/player2", { at: 1 });
    db._data.set("clanPosts/spammer", { uid: "spammer", name: "Spammy", clanName: "Spam Clan", description: "join", iconPath: "clanIcons/spammer.png", createdAt: 300 });
    db._data.set("tierLists/t1", { uid: "spammer", name: "Spammy", title: "spam", description: "list", commentCount: 0, createdAt: 400 });
    db._data.set("tierLists/t1/votes/player1", { dir: 1 });
    db._data.set("lorePosts/l1", { uid: "spammer", name: "Spammy", title: "Story", text: "spam story", coverPath: "formationImages/spammer/cover.jpg", commentCount: 1, createdAt: 500 });
    db._data.set("lorePosts/l1/comments/lc1", { uid: "spammer", text: "spam", createdAt: 510 });
});
const hidden = async (token = "player-token") => { MOD._resetCache(); return (await act("modHidden", {}, token)).body.items; };
const flag = (path) => db._data.get("modFlags/" + MOD.flagId(path));
const reports = () => db._docs("reports");

describe("🚩 a report: counted once a player, against its real writer", () => {
    test("World Chat: the report's stored with what it said (read here, not from the page) and the reason", async () => {
        const r = await report("worldChat/m1", "player-token", { text: "selling gold", evidenceUrls: ["https://shot/1.jpg", "http://bad"], evidencePaths: ["reportEvidence/player1-1-a.jpg", "reportEvidence/someoneElse-1.jpg"] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual({ ok: r.body.ok, hidden: r.body.hidden, already: r.body.already }, { ok: true, hidden: false, already: false });
        const [rep] = reports();
        assert.equal(rep.reporterUid, "player1"); assert.equal(rep.reporterName, "Ana");
        assert.equal(rep.targetUid, "spammer", "the writer from the message, not the page");
        assert.equal(rep.path, "worldChat/m1"); assert.equal(rep.where, "worldChat"); assert.equal(rep.type, "message"); assert.equal(rep.contentId, "m1");
        assert.equal(rep.content, "BUY GOLD"); assert.match(rep.contentText, /^\[Reason: selling gold\]\n\nOriginal content: BUY GOLD$/);
        assert.deepEqual(rep.evidenceUrls, ["https://x/i.jpg", "https://shot/1.jpg"], "the photo + a real https screenshot");
        assert.deepEqual(rep.evidencePaths, ["reportEvidence/player1-1-a.jpg"], "only the reporter's own uploads");
        assert.equal(rep.status, "open");
        assert.equal(flag("worldChat/m1").count, 1);
    });
    test("the same player again: not counted twice, no second report", async () => {
        await report("worldChat/m1", "player-token");
        const r = await report("worldChat/m1", "player-token");
        assert.equal(r.status, 200); assert.equal(r.body.already, true);
        assert.equal(reports().length, 1); assert.equal(flag("worldChat/m1").count, 1);
    });
    test("refused: your own, a reason left out, a thing that's gone, a path that isn't reportable, signed out", async () => {
        db._data.set("worldChat/mine", { uid: "player1", text: "hi", createdAt: 1 });
        assert.match((await report("worldChat/mine", "player-token")).body.error, /That's yours/);
        assert.match((await act("modReport", { path: "worldChat/m1", text: "  " })).body.error, /describe the issue/);
        assert.equal((await report("worldChat/nope", "player-token")).status, 404);
        for (const p of ["users/player2", "worldChat/../users/x", "tokenWallets/a", "formationPosts/f1/likes/player2", 7, ""]) {
            const r = await report(p, "player-token"); assert.equal(r.status, 400, String(p)); assert.match(r.body.error, /can't be reported/);
        }
        assert.equal((await call("chat.js", { body: { action: "modReport", path: "worldChat/m1", text: "x" } })).status, 401);
        assert.equal(reports().length, 0);
    });
});

describe("🙈 3 different players' reports hide it — for everyone but its writer and the admin (the page)", () => {
    test("1, 2: still shown; the 3rd: hidden, and in modHidden for every page", async () => {
        assert.equal((await report("formationPosts/f1", "player-token")).body.hidden, false);
        assert.equal((await report("formationPosts/f1", "player2-token")).body.hidden, false);
        assert.deepEqual(await hidden(), []);
        assert.equal((await report("formationPosts/f1", "player3-token")).body.hidden, true);
        assert.deepEqual(await hidden(), [{ p: "formationPosts/f1", c: 200 }]);
        assert.deepEqual(await hidden("player4-token"), [{ p: "formationPosts/f1", c: 200 }], "anyone signed in gets the list");
        assert.equal(MOD.HIDE_AT, 3);
        const f = flag("formationPosts/f1");
        assert.equal(f.hidden, true); assert.equal(f.authorUid, "spammer"); assert.equal(f.preview, "spam formation"); assert.ok(f.hiddenAt > 0);
        assert.equal(reports().length, 3);
    });
    test("a 4th report: still hidden, and still from when it was hidden (the admin's list goes by that)", async () => {
        for (const t of ["player-token", "player2-token", "player3-token"]) await report("formationPosts/f1", t);
        const at = flag("formationPosts/f1").hiddenAt, realNow = Date.now;
        Date.now = () => at + 60000;
        try { assert.equal((await report("formationPosts/f1", "player4-token")).body.hidden, true); } finally { Date.now = realNow; }
        const f = flag("formationPosts/f1");
        assert.equal(f.hidden, true); assert.equal(f.count, 4); assert.equal(f.hiddenAt, at);
    });
    test("one player 3 times: not hidden", async () => {
        for (let i = 0; i < 3; i++) await report("formationPosts/f1", "player-token");
        assert.deepEqual(await hidden(), []);
    });
    test("every kind: chat, formation, clan post, tier list, story, a comment, a profile", async () => {
        const paths = ["worldChat/m1", "formationPosts/f1", "clanPosts/spammer", "tierLists/t1", "lorePosts/l1", "formationPosts/f1/comments/c2", "tierLists/t1", "publicProfiles/spammer"];
        for (const p of new Set(paths)) for (const t of ["player-token", "player2-token", "player3-token"]) { const r = await report(p, t); assert.equal(r.status, 200, p + " " + JSON.stringify(r.body)); }
        assert.deepEqual((await hidden()).map(x => x.p).sort(), [...new Set(paths)].sort());
        assert.equal(flag("publicProfiles/spammer").authorUid, "spammer", "a profile's writer is its owner");
        assert.equal(flag("clanPosts/spammer").preview, "Spam Clan — join");
    });
    test("🛡️ a clan post is one document per player: their next post (a new createdAt) isn't hidden, and starts its count afresh", async () => {
        for (const t of ["player-token", "player2-token", "player3-token"]) await report("clanPosts/spammer", t);
        assert.deepEqual(await hidden(), [{ p: "clanPosts/spammer", c: 300 }], "the page hides it only while createdAt is 300");
        db._data.set("clanPosts/spammer", { uid: "spammer", name: "Spammy", clanName: "New", description: "ok", createdAt: 900 });
        const r = await report("clanPosts/spammer", "player-token");
        assert.equal(r.body.already, false, "the same player can report the new one");
        assert.equal(flag("clanPosts/spammer").count, 1); assert.equal(flag("clanPosts/spammer").hidden, false);
    });
});

describe("🗑️ the admin: delete or show again", () => {
    const hideIt = async (p) => { for (const t of ["player-token", "player2-token", "player3-token"]) await report(p, t); };
    test("only the admin", async () => {
        for (const a of ["modList", "modDelete", "modUnhide"]) {
            const r = await act(a, { path: "worldChat/m1" }); assert.equal(r.status, 403, a); assert.equal(r.body.error, "Not authorized.");
        }
        assert.ok(db._data.has("worldChat/m1"));
    });
    test("modList: what's hidden, newest first — what it said, its pictures, who wrote it, how many reported", async () => {
        await hideIt("worldChat/m1"); await hideIt("tierLists/t1");
        db._data.set("modFlags/" + MOD.flagId("worldChat/m1"), { ...flag("worldChat/m1"), hiddenAt: 5 });
        const r = await act("modList", {}, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.items.map(i => i.path), ["tierLists/t1", "worldChat/m1"]);
        const m = r.body.items[1];
        assert.deepEqual({ kind: m.kind, label: m.label, authorUid: m.authorUid, authorName: m.authorName, preview: m.preview, media: m.media, count: m.count },
            { kind: "chat", label: "🌍 chat message", authorUid: "spammer", authorName: "Spammy", preview: "BUY GOLD", media: ["https://x/i.jpg"], count: 3 });
        assert.equal(r.body.hideAt, 3);
    });
    test("a formation: gone with its comments, likes and every picture; its reports closed (screenshots too); not hidden any more", async () => {
        await hideIt("formationPosts/f1");
        db._data.set("reports/old", { path: "formationPosts/f1", status: "open", evidencePaths: ["reportEvidence/player2-9-x.jpg"] });
        const r = await act("modDelete", { path: "formationPosts/f1" }, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.deleted, true);
        for (const k of ["formationPosts/f1", "formationPosts/f1/comments/c1", "formationPosts/f1/comments/c2", "formationPosts/f1/likes/player2"]) assert.ok(!db._data.has(k), k);
        assert.deepEqual(deleted.sort(), ["formationImages/player1/c.jpg", "formationImages/spammer/f.jpg", "reportEvidence/player2-9-x.jpg"].sort());
        assert.ok(reports().every(x => x.status === "closed" && x.action === "deleted"), JSON.stringify(reports()));
        assert.equal(r.body.closed, 4);
        assert.deepEqual(await hidden(), []);
        assert.equal(flag("formationPosts/f1").deleted, true);
    });
    test("a comment: gone, its post's count one less; a story: its comments too and its cover; a chat message: its photo; a tier list: its votes", async () => {
        let r = await act("modDelete", { path: "formationPosts/f1/comments/c2" }, "admin-token");
        assert.equal(r.status, 200); assert.ok(!db._data.has("formationPosts/f1/comments/c2")); assert.ok(db._data.has("formationPosts/f1/comments/c1"));
        assert.equal(db._data.get("formationPosts/f1").commentCount, 1);
        await act("modDelete", { path: "lorePosts/l1" }, "admin-token");
        assert.ok(!db._data.has("lorePosts/l1") && !db._data.has("lorePosts/l1/comments/lc1"));
        await act("modDelete", { path: "worldChat/m1" }, "admin-token");
        await act("modDelete", { path: "tierLists/t1" }, "admin-token");
        assert.ok(!db._data.has("worldChat/m1") && !db._data.has("tierLists/t1") && !db._data.has("tierLists/t1/votes/player1"));
        await act("modDelete", { path: "clanPosts/spammer" }, "admin-token");
        assert.ok(!db._data.has("clanPosts/spammer"));
        assert.deepEqual(deleted.sort(), ["chatImages/world/spammer/i.jpg", "clanIcons/spammer.png", "formationImages/spammer/cover.jpg"].sort());
    });
    test("a profile: its bio's cleared (the name stays), shown again", async () => {
        await hideIt("publicProfiles/spammer");
        const r = await act("modDelete", { path: "publicProfiles/spammer" }, "admin-token");
        assert.equal(r.status, 200);
        assert.deepEqual(db._data.get("publicProfiles/spammer"), { name: "Spammy", bio: "" });
        assert.deepEqual(await hidden(), []);
        assert.ok(reports().every(x => x.action === "bio cleared"));
    });
    test("show again: not hidden, its reports closed as kept; 3 new reports (the same players can) hide it again", async () => {
        await hideIt("worldChat/m1");
        const r = await act("modUnhide", { path: "worldChat/m1" }, "admin-token");
        assert.equal(r.status, 200); assert.equal(r.body.closed, 3);
        assert.deepEqual(await hidden(), []);
        assert.ok(db._data.has("worldChat/m1"));
        assert.ok(reports().every(x => x.status === "closed" && x.action === "kept"));
        assert.equal(flag("worldChat/m1").reviews, 1);
        assert.equal((await report("worldChat/m1", "player-token")).body.already, false);
        await report("worldChat/m1", "player2-token");
        assert.equal((await report("worldChat/m1", "player3-token")).body.hidden, true);
        assert.deepEqual((await hidden()).map(x => x.p), ["worldChat/m1"]);
    });
    test("a path that isn't one of these: refused; one that's gone already: fine", async () => {
        assert.equal((await act("modDelete", { path: "users/player1" }, "admin-token")).status, 400);
        assert.equal((await act("modUnhide", { path: "tokenWallets/x" }, "admin-token")).status, 400);
        const r = await act("modDelete", { path: "worldChat/gone" }, "admin-token");
        assert.equal(r.status, 200); assert.equal(r.body.deleted, false);
    });
    test("the admin's id is the site's", () => assert.equal(MOD.ADMIN_UID, ADMIN_UID));
});
