/* 🚩 appState.js's moderation helpers (2026-12-30): what each player sees of a thing hidden after 3 players' reports —
   "fold" (the note in its place) for everyone else, "mine" for its writer, "admin" for the admin; a clan post's next
   post (same document, new createdAt) isn't hidden; pages are told when what's hidden changes (not when it's the same);
   a report that hides a thing reads the list again; the admin calls refuse anyone else. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");
const ADMIN = /const ADMIN_UID = "([^"]+)"/.exec(SRC)[1];
const start = SRC.indexOf("/* 🚩 Moderation (2026-12-30"), end = SRC.indexOf("async function submitReport(", start);
assert.ok(start > 0 && end > start, "the moderation block is in appState.js");
const BLOCK = SRC.slice(start, end);

function load({ user = null, items = [] } = {}) {
    const calls = [];
    const env = {
        currentUser: user, ADMIN_UID: ADMIN, items, calls, console: { warn() { } }, t: 1e12, Date: { now: () => env.t },
        waitForAuthReady: async () => env.currentUser,
        callChatApi: async (action, payload) => { calls.push([action, payload]); if (env.fail) throw new Error("offline"); return action === "modHidden" ? { items: env.items } : (env.reply || { ok: true }); },
        setInterval: (fn, ms) => { env.timer = { fn, ms }; return 1; }, document: { visibilityState: "visible" }
    };
    vm.createContext(env);
    vm.runInContext(BLOCK + "\n;this.api = { loadModHidden, isModHidden, modView, onModHidden, reportContent, adminModList, adminModDelete, adminModUnhide };", env);
    return env;
}

test("what each player sees: fold for others, mine for its writer, admin for the admin; nothing for a thing not hidden", async () => {
    const items = [{ p: "formationPosts/f1", c: null }, { p: "publicProfiles/bad", c: null }];
    const p = load({ user: { uid: "ann" }, items });
    await p.api.loadModHidden();
    assert.equal(p.api.modView("formationPosts/f1", "bad"), "fold");
    assert.equal(p.api.modView("formationPosts/f2", "bad"), null);
    assert.equal(p.api.modView("publicProfiles/bad", "bad"), "fold");
    const w = load({ user: { uid: "bad" }, items });
    await w.api.loadModHidden();
    assert.equal(w.api.modView("formationPosts/f1", "bad"), "mine");
    assert.equal(w.api.modView("formationPosts/f1", undefined), "fold", "no writer known: folded");
    const a = load({ user: { uid: ADMIN }, items });
    await a.api.loadModHidden();
    assert.equal(a.api.modView("formationPosts/f1", "bad"), "admin");
    assert.equal(a.api.modView("formationPosts/f2", "bad"), null);
});

test("a clan post: hidden only while it's the same post (its createdAt)", async () => {
    const e = load({ user: { uid: "ann" }, items: [{ p: "clanPosts/bo", c: 1000 }] });
    await e.api.loadModHidden();
    assert.equal(e.api.isModHidden("clanPosts/bo", 1000), true);
    assert.equal(e.api.isModHidden("clanPosts/bo", "1000"), true);
    assert.equal(e.api.isModHidden("clanPosts/bo", 2000), false, "their next post isn't hidden");
    assert.equal(e.api.modView("clanPosts/bo", "bo", 2000), null);
    assert.equal(e.api.isModHidden("clanPosts/bo", null), true, "createdAt unknown: hidden");
});

test("signed out: nothing asked, nothing hidden", async () => {
    const e = load({ user: null, items: [{ p: "worldChat/m1" }] });
    await e.api.loadModHidden(true);
    assert.equal(e.calls.length, 0);
    assert.equal(e.api.modView("worldChat/m1", "x"), null);
});

test("pages are told when what's hidden changes — once, not when it's the same; asked about once a minute", async () => {
    const e = load({ user: { uid: "ann" }, items: [{ p: "worldChat/m1", c: null }] });
    let told = 0;
    e.api.onModHidden(() => told++);
    await new Promise(r => setImmediate(r));
    assert.equal(told, 1, "the first list: told");
    assert.equal(e.timer.ms, 60000);
    await e.api.loadModHidden();
    assert.equal(e.calls.filter(c => c[0] === "modHidden").length, 1, "read again within a minute: the list it has");
    await e.api.loadModHidden(true);
    assert.equal(told, 1, "the same list again: not told");
    e.items = [{ p: "worldChat/m1", c: null }, { p: "worldChat/m2", c: null }];
    await e.api.loadModHidden(true);
    assert.equal(told, 2, "one more hidden: told");
    e.items = [{ p: "worldChat/m2", c: null }];
    await e.api.loadModHidden(true);
    assert.equal(told, 3, "one shown again (same count): told");
    e.t += 60000; e.document.visibilityState = "hidden"; const n = e.calls.length; e.timer.fn();
    assert.equal(e.calls.length, n, "a page out of view isn't asking");
    e.document.visibilityState = "visible"; e.timer.fn(); await new Promise(r => setImmediate(r));
    assert.equal(e.calls.length, n + 1, "in view: asked again (once a minute)");
    e.fail = true;
    await e.api.loadModHidden(true);
    assert.equal(e.api.isModHidden("worldChat/m2"), true, "offline: the last list stays");
});

test("a report: to the server with its path; one that hides it reads the list again", async () => {
    const e = load({ user: { uid: "ann" }, items: [] });
    e.reply = { ok: true, hidden: false };
    await e.api.reportContent({ path: "worldChat/m1", text: "spam" });
    assert.deepEqual(e.calls.map(c => c[0]), ["modReport"]);
    assert.equal(JSON.stringify(e.calls[0][1]), JSON.stringify({ path: "worldChat/m1", text: "spam" }));
    e.reply = { ok: true, hidden: true }; e.items = [{ p: "worldChat/m1", c: null }];
    await e.api.reportContent({ path: "worldChat/m1", text: "spam" });
    assert.deepEqual(e.calls.map(c => c[0]), ["modReport", "modReport", "modHidden"]);
    assert.equal(e.api.modView("worldChat/m1", "bad"), "fold");
});

test("the admin's calls: anyone else is refused before the server's asked; the admin's re-read the list", async () => {
    const e = load({ user: { uid: "ann" } });
    for (const f of ["adminModList", "adminModDelete", "adminModUnhide"]) await assert.rejects(e.api[f]("worldChat/m1"), /Not authorized\./);
    assert.equal(e.calls.length, 0);
    const a = load({ user: { uid: ADMIN }, items: [] });
    await a.api.adminModList();
    await a.api.adminModDelete("worldChat/m1");
    await a.api.adminModUnhide("publicProfiles/x");
    assert.equal(JSON.stringify(a.calls), JSON.stringify([["modList", undefined], ["modDelete", { path: "worldChat/m1" }], ["modHidden", undefined], ["modUnhide", { path: "publicProfiles/x" }], ["modHidden", undefined]]));
});
