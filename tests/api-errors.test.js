/* ⚠️ errors said plainly (the user, 2026-12-30: "Give proper error messages") — AppState's apiError / apiFetch, which
   every call to the server goes through: never "Unknown action." or "Request failed (…)" in front of a player. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "appState.js"), "utf8");
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const code = cut("    const UNKNOWN_ACTION =", "    async function callTokensApi(");
const make = (navigatorLike, fetchLike) => new Function("navigator", "fetch", code + "\nreturn { apiError, apiFetch };")(navigatorLike, fetchLike);
const { apiError } = make({ onLine: true }, null);
const res = (status) => ({ status });

test("the server's 'Unknown action.' (a page newer than the server): 'isn't ready yet', and the page is told (unknownAction)", () => {
    ["Unknown action.", "Unknown action", "unknown action."].forEach(raw => {
        const e = apiError(res(400), { error: raw });
        assert.match(e.message, /^That isn't ready yet — the site's being updated\. Try again in a few minutes/);
        assert.doesNotMatch(e.message, /unknown action/i);
        assert.deepEqual([e.status, e.unknownAction], [400, true]);
    });
});
test("what the server says for the player is kept as it is", () => {
    const e = apiError(res(409), { error: "You've opened today's chest already." });
    assert.deepEqual([e.message, e.status, e.unknownAction], ["You've opened today's chest already.", 409, false]);
    assert.equal(apiError(res(400), { error: "Unknown action for this chest." }).message, "Unknown action for this chest.", "only the bare 'Unknown action.'");
});
test("no message from the server: said by its status — never 'Request failed'", () => {
    const say = (s, d) => apiError(res(s), d).message;
    assert.match(say(401, null), /sign in again/);
    assert.match(say(403, {}), /can't do that with this account/);
    assert.match(say(404, null), /isn't there any more/);
    assert.match(say(413, null), /too big/);
    assert.match(say(429, null), /a lot of tries/);
    [502, 503, 504].forEach(s => assert.match(say(s, null), /busy right now/));
    [500, 501].forEach(s => assert.match(say(s, { error: "" }), /went wrong on our side/));
    assert.equal(say(418, null), "That didn't work (error 418) — try again.");
    [400, 401, 403, 404, 429, 500, 503].forEach(s => assert.doesNotMatch(say(s, null), /Request failed/));
    assert.equal(apiError(res(500), { error: 42 }).message, "Something went wrong on our side — try again in a moment.", "an error that isn't words: by its status");
});
test("the server not reached (offline, the connection dropped): said so, status 0 (the retry code's !e.status still sees it)", async () => {
    const down = () => Promise.reject(new TypeError("Failed to fetch"));
    let e = await make({ onLine: true }, down).apiFetch("/api/x", {}).catch(x => x);
    assert.deepEqual([e.message, e.status, e.network], ["Couldn't reach the server — check your connection and try again.", 0, true]);
    e = await make({ onLine: false }, down).apiFetch("/api/x", {}).catch(x => x);
    assert.equal(e.message, "You're offline — check your connection and try again.");
    const ok = await make({ onLine: true }, async (u) => ({ status: 200, u })).apiFetch("/api/y", {});
    assert.equal(ok.u, "/api/y", "reached: the answer as it came");
});
test("every call to the server goes through them (AppState and the Store); pages that spot an old server use e.unknownAction", () => {
    assert.equal((src.match(/await fetch\(BACKEND_BASE/g) || []).length, 0, "no bare fetch to the server left in AppState");
    assert.equal((src.match(/await apiFetch\(BACKEND_BASE \+ "\/api\//g) || []).length, 9); // (+ getGiveawayBox, 2027-01-01: no sign-in, so not callProgressApi)
    assert.doesNotMatch(src, /`Request failed \(\$\{/);
    assert.match(src, /apiError, apiFetch, \/\/ /, "exported for the Store");
    const store = fs.readFileSync(path.join(__dirname, "..", "store.html"), "utf8");
    assert.match(store, /await AppState\.apiFetch\(BACKEND_BASE \+ "\/api\/token-packs"/);
    assert.match(store, /AppState\.apiError\(res, data\)/);
    assert.doesNotMatch(store, /Request failed/);
    const promo = fs.readFileSync(path.join(__dirname, "..", "promo.html"), "utf8");
    assert.match(promo, /e\.unknownAction \|\| \/Unknown action\//);
    const gk = fs.readFileSync(path.join(__dirname, "..", "gatekeepers.html"), "utf8");
    assert.doesNotMatch(gk, /new Error\("Unknown action\."\)/, "🧪 Practice says what it can't do");
});
