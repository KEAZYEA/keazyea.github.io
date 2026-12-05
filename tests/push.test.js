/* 📣 Chrome notifications for new giveaways and promo codes: api/_push.js (signing, sending), api/push.js
   (subscribing, the latest notice, the admin's announce), api/weekly-notify.js (the weekly giveaway), sw.js
   (showing it), and the ⚙️ Settings toggle. On an in-memory database; the push services are faked.
   Run:  npm test */
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { state, memoryFirestore, call, ADMIN_UID } = require("./api-harness");
const P = require("../api/_push");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
// a key pair, as Vercel's environment would hold it
const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
const PUB = P.b64u(ecdh.getPublicKey()), PRIV = P.b64u(ecdh.getPrivateKey());
const FCM = "https://fcm.googleapis.com/fcm/send/abc123", MOZ = "https://updates.push.services.mozilla.com/wpush/v2/xyz";

// the push services, faked: what was sent, and what each says back
let pushed, replies;
const realFetch = global.fetch;
function fakePushServices() {
    pushed = []; replies = {};
    global.fetch = async (url, opts) => {
        const u = new URL(String(url));
        if (!P.okEndpoint(String(url))) throw new Error("TEST: called somewhere that isn't a push service: " + url);
        pushed.push({ url: String(url), opts });
        const status = replies[String(url)] || 201;
        return { ok: status < 300, status, json: async () => ({}), text: async () => "" };
    };
}

describe("📣 api/_push.js — only real push services, signed with the site's key", () => {
    test("a push service's address: Chrome/Edge (FCM), Firefox, Windows, Safari — nothing else (no calling round the internet)", () => {
        [FCM, MOZ, "https://wns2-par02p.notify.windows.com/w/?token=x", "https://web.push.apple.com/QAB"].forEach(u => assert.ok(P.okEndpoint(u), u));
        ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evil.com/fcm.googleapis.com", "https://169.254.169.254/latest", "https://localhost/x",
            "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "ftp://fcm.googleapis.com/x", "", null, 42, "https://" + "a".repeat(1000) + ".push.services.mozilla.com/"]
            .forEach(u => assert.ok(!P.okEndpoint(u), String(u).slice(0, 60)));
    });
    test("the signature (RFC 8292): a JWT for the push service's origin, 12 hours, from the site — that the public key checks out", () => {
        process.env.VAPID_PUBLIC_KEY = PUB; process.env.VAPID_PRIVATE_KEY = PRIV;
        try {
            const keys = P.vapidKeys(), now = Date.UTC(2026, 11, 5);
            const h = P.vapidAuth(FCM, keys, now), m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
            assert.ok(m, h);
            assert.deepEqual(JSON.parse(P.fromB64u(m[1])), { typ: "JWT", alg: "ES256" });
            assert.deepEqual(JSON.parse(P.fromB64u(m[2])), { aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "https://keazyea.github.io" });
            assert.equal(m[4], PUB);
            const pub = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: P.b64u(ecdh.getPublicKey().subarray(1, 33)), y: P.b64u(ecdh.getPublicKey().subarray(33)) }, format: "jwk" });
            assert.ok(crypto.verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: "ieee-p1363" }, P.fromB64u(m[3])), "signed with the private key");
            assert.ok(!JSON.stringify(P.fromB64u(m[2]).toString()).includes("@"), "no email address in it");
        } finally { delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY; }
        assert.equal(P.vapidKeys(), null, "no keys: push is simply off");
    });
});

describe("📣 api/push.js — turning it on and off, the latest notice, the admin's announce (once)", () => {
    let db;
    const act = (body, token) => call("push.js", { token, body });
    beforeEach(() => {
        db = memoryFirestore(); state.db = db; fakePushServices();
        process.env.VAPID_PUBLIC_KEY = PUB; process.env.VAPID_PRIVATE_KEY = PRIV;
    });
    afterEach(() => { global.fetch = realFetch; delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY; });

    test("the public key for browsers (none without the keys) — and no database for it", async () => {
        state.db = new Proxy({}, { get: () => { throw new Error("TEST: database used"); } });
        assert.equal((await act({ action: "publicKey" })).body.key, PUB);
        delete process.env.VAPID_PUBLIC_KEY;
        assert.equal((await act({ action: "publicKey" })).body.key, null);
    });
    test("on: this browser's subscription kept (signed in or not, once however often); a made-up address refused; off: dropped", async () => {
        assert.equal((await act({ action: "subscribe", sub: { endpoint: FCM, keys: { p256dh: "x", auth: "y" } } }, "player-token")).status, 200);
        assert.equal((await act({ action: "subscribe", sub: { endpoint: FCM } }, "player-token")).status, 200);
        assert.equal((await act({ action: "subscribe", sub: { endpoint: MOZ } })).status, 200, "signed out too");
        const subs = db._docs("pushSubs");
        assert.equal(subs.length, 2, "the same browser twice: one");
        assert.deepEqual(subs.map(s => [s.endpoint, s.uid]).sort(), [[FCM, "player1"], [MOZ, null]].sort());
        assert.ok(!JSON.stringify(subs).includes("p256dh"), "only the address is kept");
        for (const bad of ["https://evil.com/x", "http://fcm.googleapis.com/x", ""]) assert.equal((await act({ action: "subscribe", sub: { endpoint: bad } })).status, 400, bad);
        assert.equal(db._docs("pushSubs").length, 2);
        await act({ action: "unsubscribe", endpoint: FCM });
        assert.deepEqual(db._docs("pushSubs").map(s => s.endpoint), [MOZ]);
        assert.equal((await act({ action: "unsubscribe", endpoint: "https://evil.com/x" })).status, 200, "nothing to do");
    });
    test("a new promo code (the admin): everyone who turned it on gets a push — signed, no message in it — gone ones dropped; never twice; only the admin", async () => {
        await act({ action: "subscribe", sub: { endpoint: FCM } }); await act({ action: "subscribe", sub: { endpoint: MOZ } });
        db._data.set("notifications/n1", { type: "promo", title: "🎁 New Promo Code!", body: "A new code just dropped: WINTER26", sourceId: "p1", createdAt: 1 });
        assert.equal((await act({ action: "adminAnnounce", notifId: "n1" }, "player-token")).status, 403, "a player can't");
        assert.equal(pushed.length, 0);
        replies[MOZ] = 410; // (Firefox: that one's turned off)
        const r = await act({ action: "adminAnnounce", notifId: "n1" }, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.sent, r.body.gone, r.body.failed], [1, 1, 0]);
        assert.deepEqual(pushed.map(p => p.url).sort(), [FCM, MOZ].sort());
        pushed.forEach(p => { assert.match(p.opts.headers.Authorization, /^vapid t=.+, k=/); assert.equal(p.opts.headers.TTL, "86400"); assert.equal(p.opts.body, undefined, "no message (nothing to encrypt)"); });
        assert.deepEqual(db._docs("pushSubs").map(s => s.endpoint), [FCM], "the gone one's dropped");
        assert.deepEqual(db._data.get("pushNotices/latest"), { title: "🎁 New Promo Code!", body: "A new code just dropped: WINTER26", url: "?open=inbox", tag: "promo", at: db._data.get("pushNotices/latest").at });
        const again = await act({ action: "adminAnnounce", notifId: "n1" }, "admin-token");
        assert.equal(again.body.already, true); assert.equal(pushed.length, 2, "never twice");
        const latest = await act({ action: "latest" });
        assert.equal(latest.body.notice.title, "🎁 New Promo Code!", "what the service worker gets");
    });
    test("an open Secret Giveaway is pushed (its first line); a tip or an announcement isn't; no such notice — refused", async () => {
        await act({ action: "subscribe", sub: { endpoint: FCM } });
        db._data.set("notifications/g1", { type: "secretGiveawayNew", title: "🎁 New Secret Giveaway!", body: "Winter Bundle\n\nOpen to everyone…\n🔓 No password needed", createdAt: 1 });
        db._data.set("notifications/t1", { type: "tip", title: "💡 New Tip", body: "x", createdAt: 1 });
        assert.equal((await act({ action: "adminAnnounce", notifId: "g1" }, "admin-token")).body.sent, 1);
        assert.equal(db._data.get("pushNotices/latest").body, "Winter Bundle");
        assert.equal((await act({ action: "adminAnnounce", notifId: "t1" }, "admin-token")).status, 400);
        assert.equal((await act({ action: "adminAnnounce", notifId: "nope" }, "admin-token")).status, 404);
        assert.equal((await act({ action: "adminAnnounce", notifId: "../x" }, "admin-token")).status, 400);
        assert.equal(pushed.length, 1);
    });
    test("no keys yet: nothing's sent (the notice is still kept)", async () => {
        delete process.env.VAPID_PRIVATE_KEY;
        await act({ action: "subscribe", sub: { endpoint: FCM } });
        db._data.set("notifications/n2", { type: "promo", title: "🎁 New Promo Code!", body: "A new code", createdAt: 1 });
        const r = await act({ action: "adminAnnounce", notifId: "n2" }, "admin-token");
        assert.equal(r.body.off, true); assert.equal(pushed.length, 0);
    });
});

describe("📣 the weekly giveaway: pushed when its post goes in — and only then", () => {
    afterEach(() => { global.fetch = realFetch; delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY; });
    test("the first run of a new week posts and pushes; the next run that week does neither", async () => {
        const db = memoryFirestore(); state.db = db; fakePushServices();
        process.env.VAPID_PUBLIC_KEY = PUB; process.env.VAPID_PRIVATE_KEY = PRIV;
        db._data.set("pushSubs/a", { endpoint: FCM, uid: null, createdAt: 1 });
        const cron = () => call("weekly-notify.js", { method: "GET", auth: "Bearer ci-cron-secret" });
        const r = await cron();
        assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.posted, true); assert.equal(r.body.push.sent, 1);
        assert.equal(db._data.get("pushNotices/latest").title, "🎡 New Weekly Giveaway!");
        const r2 = await cron();
        assert.equal(r2.body.posted, false); assert.equal(pushed.length, 1, "not twice");
    });
});

describe("📣 sw.js — shows the newest notice, puts a 1 on the app, opens the inbox", () => {
    function load(fetchImpl) {
        const handlers = {}, shown = [], opened = [], badge = [];
        const self = { addEventListener: (t, f) => { handlers[t] = f; }, registration: { scope: "https://keazyea.github.io/", showNotification: async (t, o) => { shown.push([t, o]); } },
            navigator: { setAppBadge: async (n) => badge.push(n) }, clients: { matchAll: async () => [], openWindow: async (u) => opened.push(u), claim: async () => { } }, skipWaiting: () => { } };
        vm.runInNewContext(read("sw.js"), { self, fetch: fetchImpl, URL, JSON, console });
        const fire = async (type, ev) => { let p; handlers[type]({ ...ev, waitUntil: (x) => { p = x; } }); await p; };
        return { fire, shown, opened, badge };
    }
    test("a push: asks the server what's new, shows it, puts a 1 on the app's icon", async () => {
        const asked = [];
        const sw = load(async (url, o) => { asked.push([url, JSON.parse(o.body)]); return { json: async () => ({ ok: true, notice: { title: "🎁 New Promo Code!", body: "A new code just dropped: WINTER26", url: "?open=inbox", tag: "promo" } }) }; });
        await sw.fire("push", {});
        assert.deepEqual(asked, [["https://kih-store.vercel.app/api/push", { action: "latest" }]]);
        assert.equal(sw.shown[0][0], "🎁 New Promo Code!"); assert.equal(sw.shown[0][1].body, "A new code just dropped: WINTER26"); assert.equal(sw.shown[0][1].data.url, "?open=inbox");
        assert.deepEqual(sw.badge, [1]);
    });
    test("the server can't be reached: still something to tap; tapping opens the site on the inbox", async () => {
        const sw = load(async () => { throw new Error("offline"); });
        await sw.fire("push", {});
        assert.match(sw.shown[0][0], /Something new/);
        let closed = false;
        await sw.fire("notificationclick", { notification: { close: () => { closed = true; }, data: { url: "?open=inbox" } } });
        assert.ok(closed); assert.deepEqual(sw.opened, ["https://keazyea.github.io/?open=inbox"]);
        assert.doesNotMatch(read("sw.js"), /addEventListener\("fetch"/, "no caching — pages always come fresh");
    });
});

describe("📣 the page: ⚙️ Settings → 📣 Notifications; a new promo code or Secret Giveaway is announced", () => {
    const index = read("index.html"), app = read("appState.js");
    test("the toggle, its states, and opening the site from a notification lands on the inbox", () => {
        assert.match(index, /<div class="settings-label">📣 Notifications<\/div>/);
        assert.match(index, /<button type="button" class="music-toggle" id="pushToggle" aria-pressed="false" onclick="togglePush\(\)">Off<\/button>/);
        assert.match(index, /if \(st === "on"\) \{ await AppState\.pushDisable\(\);/); assert.match(index, /else \{ await AppState\.pushEnable\(\);/);
        assert.match(index, /if \(q\.get\("open"\) === "inbox"\) \{ history\.replaceState\(history\.state, "", location\.pathname\); setTimeout\(\(\) => goToPage\("inbox"\), 300\); \}/);
        assert.match(index, /if \(navigator\.clearAppBadge\) navigator\.clearAppBadge\(\);/, "seen: the 1 goes");
    });
    test("turning it on asks the browser first, then subscribes with the server's key; off unsubscribes here and there", () => {
        const en = app.slice(app.indexOf("async function pushEnable() {"), app.indexOf("async function pushDisable() {"));
        assert.ok(en.indexOf("Notification.requestPermission()") < en.indexOf("pushManager.subscribe("), "permission first");
        assert.match(en, /applicationServerKey: keyBytes\(key\)/); assert.match(en, /await callPushApi\("subscribe", \{ sub: sub\.toJSON\(\) \}, true\);/);
        assert.match(app, /if \(sub\) \{ const endpoint = sub\.endpoint; try \{ await sub\.unsubscribe\(\); \} catch \(e\) \{ \} try \{ await callPushApi\("unsubscribe", \{ endpoint \}\); \} catch \(e\) \{ \} \}/);
    });
    test("a new promo code and an open Secret Giveaway: the inbox post, then the push", () => {
        assert.match(app, /const notifId = await addNotification\("promo", "🎁 New Promo Code!"[^\n]*\n\s*await pushAnnounce\(notifId\);/);
        assert.match(app, /const notifId = await addNotification\(\s*"secretGiveawayNew",[\s\S]{0,400}?docRef\.id\s*\);\s*await pushAnnounce\(notifId\);/);
        assert.match(read("api/weekly-notify.js"), /push = await sendPush\(db, \{ title: "🎡 New Weekly Giveaway!"/);
    });
});
