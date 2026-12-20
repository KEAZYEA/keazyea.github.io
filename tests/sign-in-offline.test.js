/* 📶 Signing out and back in: the first reads can reach Firestore while it's still reconnecting — "Failed to get
   document because the client is offline" (shown as "Sign-in failed"), though the device is online. appState.js's
   own retryOffline, run here against a pretend Firestore. Run: npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const app = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");

function grab(name) {
    const at = app.indexOf(`function ${name}(`);
    assert.ok(at > 0, name);
    let i = app.indexOf("{", at), depth = 0;
    for (; i < app.length; i++) { if (app[i] === "{") depth++; else if (app[i] === "}" && --depth === 0) break; }
    return app.slice(app.lastIndexOf("\n", at) + 1, i + 1);
}
const line = (start) => { const at = app.indexOf(start); assert.ok(at >= 0, start); return app.slice(at, app.indexOf("\n", at)); };
// retryOffline, with the clock, the network switch and navigator pretended
function make(onLine = true) {
    const waits = [], net = [];
    const fn = new Function("db", "enableNetwork", "setTimeout", "navigator", `${line("const isOfflineErr = ")}\n${grab("retryOffline")}\nreturn retryOffline;`);
    const retry = fn({}, async () => { net.push("on"); }, (f, ms) => { waits.push(ms); f(); }, { onLine });
    return { retry, waits, net };
}
const offline = () => Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" });
const flaky = (fails, value) => { let n = 0; return { read: async () => { if (n++ < fails) throw offline(); return value; }, tries: () => n }; };

describe("📶 a read while Firestore reconnects (just after signing in)", () => {
    test("offline for a moment: tried again, and you get it", async () => {
        const { retry, waits, net } = make(), r = flaky(2, "profile");
        assert.equal(await retry(r.read), "profile");
        assert.equal(r.tries(), 3);
        assert.deepEqual(waits, [500, 1000]);
        assert.deepEqual(net, ["on"], "the network switched on once, in case");
    });
    test("still offline after 5 tries (about 7.5 s): it fails, as before", async () => {
        const { retry, waits } = make(), r = flaky(99, "x");
        await assert.rejects(retry(r.read), /client is offline/);
        assert.equal(r.tries(), 5);
        assert.deepEqual(waits, [500, 1000, 2000, 4000]);
    });
    test("any other error, or a device that's really offline: at once", async () => {
        const { retry, waits } = make();
        let n = 0;
        await assert.rejects(retry(async () => { n++; throw Object.assign(new Error("Missing or insufficient permissions."), { code: "permission-denied" }); }), /permissions/);
        assert.equal(n, 1); assert.deepEqual(waits, []);
        const off = make(false), r = flaky(1, "x");
        await assert.rejects(off.retry(r.read), /offline/);
        assert.equal(r.tries(), 1);
        assert.equal(await make().retry(async () => 7), 7, "a read that works: straight through");
    });
    test("every getDoc in appState.js goes through it — and the server re-check in getProfile", () => {
        assert.match(app, /\n    getDoc as getDocOnce,\n    enableNetwork,\n/);
        assert.match(app, /\nconst getDoc = \(ref\) => retryOffline\(\(\) => getDocOnce\(ref\)\);\n/);
        assert.equal((app.match(/getDocOnce\(/g) || []).length, 1, "nothing reads around it");
        assert.match(app, /serverSnap = await retryOffline\(\(\) => getDocFromServer\(ref\)\);/);
    });
});
