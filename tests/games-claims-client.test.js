/* 🔴 appState.js gamesClaims (2026-12-30): the numbers on Games' cards and Home's 🎮 Games — read at most once a minute
   (force: now, e.g. back from a game), one read at a time, the total added up; signed out: none, nothing asked;
   another account: asked afresh. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");
const start = SRC.indexOf("    let claimsCache = null"), end = SRC.indexOf("\n    }\n", start) + 7;
assert.ok(start > 0 && end > start, "gamesClaims is in appState.js");
const BLOCK = SRC.slice(start, end);

function load(user) {
    const env = {
        currentUser: user, calls: 0, t: 1e12, Date: { now: () => env.t },
        reply: { ok: true, wb: { n: 3 }, gk: { n: 4 }, keep: null },
        waitForAuthReady: async () => env.currentUser,
        callGamesApi: async (action) => { assert.equal(action, "gamesClaims"); env.calls++; await new Promise(r => setImmediate(r)); return JSON.parse(JSON.stringify(env.reply)); }
    };
    vm.createContext(env);
    vm.runInContext(BLOCK + "\n;this.gamesClaims = gamesClaims;", env);
    return env;
}

test("the total added up; read once a minute; force reads now", async () => {
    const e = load({ uid: "u1" });
    const c = await e.gamesClaims();
    assert.equal(JSON.stringify(c), JSON.stringify({ wb: { n: 3 }, gk: { n: 4 }, keep: null, total: 7 }));
    e.reply = { ok: true, wb: { n: 0 }, gk: null, keep: null };
    assert.equal((await e.gamesClaims()).total, 7, "within a minute: the last count");
    assert.equal(e.calls, 1);
    assert.equal((await e.gamesClaims(true)).total, 0, "force: asked now");
    e.reply = { ok: true, wb: { n: 2 }, gk: null, keep: { n: 1 } };
    e.t += 60001;
    assert.equal((await e.gamesClaims()).total, 3, "a minute on: asked again");
    assert.equal(e.calls, 3);
});

test("one read at a time; bad numbers count 0", async () => {
    const e = load({ uid: "u1" });
    e.reply = { ok: true, wb: { n: -2 }, gk: { n: "x" }, keep: { n: 5 } };
    const [a, b] = await Promise.all([e.gamesClaims(true), e.gamesClaims(true)]);
    assert.equal(e.calls, 1, "two at once: one read");
    assert.equal(a.total, 5); assert.equal(b.total, 5);
});

test("signed out: none, nothing asked; another account: asked afresh", async () => {
    const e = load(null);
    assert.equal((await e.gamesClaims()).total, 0);
    assert.equal(e.calls, 0);
    e.currentUser = { uid: "u1" };
    await e.gamesClaims();
    e.currentUser = { uid: "u2" };
    e.reply = { ok: true, wb: null, gk: null, keep: { n: 9 } };
    assert.equal((await e.gamesClaims()).total, 9, "u2's own count, not u1's");
    assert.equal(e.calls, 2);
});
