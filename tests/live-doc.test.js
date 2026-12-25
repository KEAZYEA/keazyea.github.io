/* 📡 appState.js listenToMyDoc — your 🪙 and ✨ 💗 🧰, live, never a made-up 0 (2026-12-25: "sometimes it shows 0
   tokens 0 stardust … when i refresh it comes back"): on a weak connection Firestore first answers from what the device
   has saved — with nothing saved, "no such doc" is not known yet, so it waits for the server's answer; a failed
   listener keeps the last numbers and listens again (3 s, then longer, up to a minute); unsubscribing stops it.
   The function is taken from appState.js itself and run against a fake Firestore. Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");
const start = src.indexOf("    function listenToMyDoc(");
const body = src.slice(start, src.indexOf("\n    }\n", start) + 6);

// a fake Firestore (onSnapshot / doc) and clock (setTimeout / clearTimeout)
function harness() {
  const subs = [], timers = [];
  const fake = {
    doc: (db, ...p) => p.join("/"),
    onSnapshot: (ref, opts, next, fail) => { const s = { ref, opts, next, fail, live: true }; subs.push(s); return () => { s.live = false; }; },
    setTimeout: (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.done = true; },
    console: { warn: () => { } }
  };
  const make = new Function("db", "doc", "onSnapshot", "setTimeout", "clearTimeout", "console", body + "\nreturn listenToMyDoc;");
  const listen = make({}, fake.doc, fake.onSnapshot, fake.setTimeout, fake.clearTimeout, fake.console);
  const snap = (data, fromCache) => ({ exists: () => data !== null, data: () => data, metadata: { fromCache } });
  const runTimers = () => timers.filter(t => !t.done).forEach(t => { t.done = true; t.fn(); });
  return { listen, subs, timers, snap, runTimers };
}

describe("📡 listenToMyDoc", () => {
  test("found it was taken from appState.js", () => {
    assert.ok(start > 0 && body.includes("fromCache"), "listenToMyDoc is in appState.js");
  });
  test("nothing saved on this device yet ('no such doc' from the cache): not passed on — not a 0", () => {
    const h = harness(), got = [];
    h.listen(["tokenWallets", "me"], (d) => got.push(d), "Wallet");
    h.subs[0].next(h.snap(null, true));
    assert.deepEqual(got, [], "waits");
    h.subs[0].next(h.snap({ balance: 93020 }, false));
    assert.deepEqual(got, [{ balance: 93020 }], "the server's answer");
  });
  test("the server says there's no such doc: that's real (a new player) — null", () => {
    const h = harness(), got = [];
    h.listen(["tokenWallets", "me"], (d) => got.push(d), "Wallet");
    h.subs[0].next(h.snap(null, false));
    assert.deepEqual(got, [null]);
  });
  test("asks for the server's answer even when it's the same as the saved one (includeMetadataChanges)", () => {
    const h = harness();
    h.listen(["inventories", "me"], () => { }, "Inventory");
    assert.deepEqual(h.subs[0].opts, { includeMetadataChanges: true });
    assert.equal(h.subs[0].ref, "inventories/me");
  });
  test("saved numbers (from the cache) are shown meanwhile", () => {
    const h = harness(), got = [];
    h.listen(["inventories", "me"], (d) => got.push(d), "Inventory");
    h.subs[0].next(h.snap({ stardust: 3044 }, true));
    assert.deepEqual(got, [{ stardust: 3044 }]);
  });
  test("a failed listener: nothing passed on (the last numbers stay), listened to again in 3 s, then 6 s…", () => {
    const h = harness(), got = [];
    h.listen(["tokenWallets", "me"], (d) => got.push(d), "Wallet");
    h.subs[0].next(h.snap({ balance: 5 }, false));
    h.subs[0].fail(new Error("permission-denied"));
    assert.deepEqual(got, [{ balance: 5 }], "no 0 sent");
    assert.equal(h.subs[0].live, false, "the failed one is closed");
    assert.equal(h.timers.at(-1).ms, 3000);
    h.runTimers();
    assert.equal(h.subs.length, 2, "listening again");
    h.subs[1].fail(new Error("again"));
    assert.equal(h.timers.at(-1).ms, 6000, "longer each time");
    h.runTimers();
    h.subs[2].next(h.snap({ balance: 7 }, false));
    assert.deepEqual(got, [{ balance: 5 }, { balance: 7 }]);
    h.subs[2].fail(new Error("once more"));
    assert.equal(h.timers.at(-1).ms, 3000, "back to 3 s after it worked");
  });
  test("never longer than a minute between tries", () => {
    const h = harness();
    h.listen(["tokenWallets", "me"], () => { }, "Wallet");
    for (let i = 0; i < 10; i++) { h.subs.at(-1).fail(new Error("x")); h.runTimers(); }
    assert.ok(h.timers.every(t => t.ms <= 60000), h.timers.map(t => t.ms).join(","));
    assert.equal(h.timers.at(-1).ms, 60000);
  });
  test("unsubscribing stops it — no more tries", () => {
    const h = harness();
    const stop = h.listen(["tokenWallets", "me"], () => { }, "Wallet");
    h.subs[0].fail(new Error("x"));
    stop();
    h.runTimers();
    assert.equal(h.subs.length, 1, "not listened to again");
    const h2 = harness();
    const stop2 = h2.listen(["tokenWallets", "me"], () => { }, "Wallet");
    stop2();
    assert.equal(h2.subs[0].live, false, "the open one closed");
  });
});
