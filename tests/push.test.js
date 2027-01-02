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
    test("📢 an announcement the admin posts is pushed to everyone — as plain words (its little HTML taken out)", async () => {
        await act({ action: "subscribe", sub: { endpoint: FCM } });
        db._data.set("notifications/a1", { type: "announcement", title: "📢 <b>Big</b> news &amp; more", body: "<p>The <a href=\"x\">New Year</a> is &lt;here&gt;!</p><p>Second line</p>", createdAt: 1 });
        const r = await act({ action: "adminAnnounce", notifId: "a1" }, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.sent, 1);
        const n = db._data.get("pushNotices/latest");
        assert.deepEqual([n.title, n.body, n.tag, n.url], ["📢 Big news & more", "The New Year is <here>!", "news", "?open=inbox"]);
        const { plain } = require("../api/push.js")._internals;
        assert.equal(plain("a <<script>script>alert(1)<</script>/script> b"), "a scriptalert(1)/script b", "a broken tag leaves no < or > behind");
        assert.equal(plain("1 < 2 and 3 > 2 &lt;3"), "1  2 and 3  2 <3", "a lone < or > is dropped, the rest kept; &lt; written as text comes back");
        assert.equal((await act({ action: "adminAnnounce", notifId: "a1" }, "admin-token")).body.already, true);
        assert.equal(pushed.length, 1, "never twice");
    });
    test("✉️ the admin's message to one player: only that player's browsers, the words kept just for them; once; only the admin, only messages", async () => {
        const OTHER = "https://fcm.googleapis.com/fcm/send/other9";
        await act({ action: "subscribe", sub: { endpoint: FCM } }, "player-token");
        await act({ action: "subscribe", sub: { endpoint: MOZ } }, "player-token");
        await act({ action: "subscribe", sub: { endpoint: OTHER } }, "player2-token");
        db._data.set("users/player1/personalNotifications/m1", { type: "adminMessage", title: "✉️ Message from the admin", body: "Hi <b>Ezra</b>\nyour prize is in", createdAt: 1 });
        db._data.set("users/player1/personalNotifications/f1", { type: "friendAccepted", title: "🤝", body: "x", createdAt: 1 });
        assert.equal((await act({ action: "adminMessage", uid: "player1", notifId: "m1" }, "player-token")).status, 403, "a player can't");
        assert.equal((await act({ action: "adminMessage", uid: "player1", notifId: "f1" }, "admin-token")).status, 400, "only the admin's messages");
        assert.equal((await act({ action: "adminMessage", uid: "player1", notifId: "nope" }, "admin-token")).status, 404);
        for (const bad of [{ uid: "../x", notifId: "m1" }, { uid: "player1", notifId: "a/b" }, { notifId: "m1" }]) assert.equal((await act({ action: "adminMessage", ...bad }, "admin-token")).status, 400, JSON.stringify(bad));
        assert.equal(pushed.length, 0);
        const r = await act({ action: "adminMessage", uid: "player1", notifId: "m1" }, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.sent, r.body.browsers], [2, 2]);
        assert.deepEqual(pushed.map(p => p.url).sort(), [FCM, MOZ].sort(), "not the other player's browser");
        pushed.forEach(p => assert.equal(p.opts.body, undefined, "no message in the push itself"));
        assert.equal(db._data.get("pushNotices/latest"), undefined, "not everyone's notice");
        const subs = db._docs("pushSubs");
        const mine = subs.filter(s => s.uid === "player1");
        mine.forEach(s => assert.deepEqual([s.notice.title, s.notice.body, s.notice.tag], ["✉️ Message from the admin", "Hi Ezra", "message"]));
        assert.ok(!subs.find(s => s.uid === "player2").notice);
        assert.equal((await act({ action: "adminMessage", uid: "player1", notifId: "m1" }, "admin-token")).body.already, true);
        assert.equal(pushed.length, 2, "never twice");
    });
    test("✉️ the service worker asks with its own address: its player's message, when that's the newer one; anyone else's — everyone's", async () => {
        await act({ action: "subscribe", sub: { endpoint: FCM } }, "player-token");
        await act({ action: "subscribe", sub: { endpoint: MOZ } });
        db._data.set("pushNotices/latest", { title: "🎁 New Promo Code!", body: "x", url: "?open=inbox", tag: "promo", at: 100 });
        db._data.set("users/player1/personalNotifications/m1", { type: "adminMessage", title: "✉️ For you", body: "hello", createdAt: 1 });
        const realNow = Date.now;
        try {
            Date.now = () => 200;
            await act({ action: "adminMessage", uid: "player1", notifId: "m1" }, "admin-token");
        } finally { Date.now = realNow; }
        assert.equal((await act({ action: "latest", endpoint: FCM })).body.notice.title, "✉️ For you");
        assert.equal((await act({ action: "latest", endpoint: MOZ })).body.notice.title, "🎁 New Promo Code!", "a browser it wasn't for");
        assert.equal((await act({ action: "latest" })).body.notice.title, "🎁 New Promo Code!", "no address");
        assert.equal((await act({ action: "latest", endpoint: "https://evil.com/x" })).body.notice.title, "🎁 New Promo Code!");
        db._data.set("pushNotices/latest", { title: "📢 Newer news", body: "x", url: "?open=inbox", tag: "news", at: 300 });
        assert.equal((await act({ action: "latest", endpoint: FCM })).body.notice.title, "📢 Newer news", "everyone's is newer now");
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
        // an ordinary day (no calendar's first day, not the 1st): on those days the run's one push is the calendar's or the
        // month's — this ran on the real clock and failed on 1 January 2027 (the New Year calendar's first day)
        const realNow = Date.now;
        try {
            Date.now = () => Date.UTC(2027, 0, 13, 4);
            const db = memoryFirestore(); state.db = db; fakePushServices();
            process.env.VAPID_PUBLIC_KEY = PUB; process.env.VAPID_PRIVATE_KEY = PRIV;
            db._data.set("pushSubs/a", { endpoint: FCM, uid: null, createdAt: 1 });
            const cron = () => call("weekly-notify.js", { method: "GET", auth: "Bearer ci-cron-secret" });
            const r = await cron();
            assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.posted, true); assert.equal(r.body.push.sent, 1);
            assert.equal(db._data.get("pushNotices/latest").title, "🎡 New Weekly Giveaway!");
            const r2 = await cron();
            assert.equal(r2.body.posted, false); assert.equal(pushed.length, 1, "not twice");
            assert.equal(r.body.calendar, null, "no calendar starts today");
        } finally { Date.now = realNow; }
    });
    test("📅 a calendar's first day: one inbox post and one push — go to the 🛒 Store; not again that day, not on other days; the weekly post still goes in", async () => {
        const realNow = Date.now;
        try {
            const db = memoryFirestore(); state.db = db; fakePushServices();
            process.env.VAPID_PUBLIC_KEY = PUB; process.env.VAPID_PRIVATE_KEY = PRIV;
            db._data.set("pushSubs/a", { endpoint: FCM, uid: null, createdAt: 1 });
            const cron = () => call("weekly-notify.js", { method: "GET", auth: "Bearer ci-cron-secret" });
            Date.now = () => Date.UTC(2026, 11, 31, 15, 30); // 31 Dec 23:30 in Singapore: not yet
            assert.equal((await cron()).body.calendar, null);
            assert.equal(db._data.get("notifications/cal-ny2027"), undefined);
            Date.now = () => Date.UTC(2026, 11, 31, 16, 5); // just after midnight, 1 January (the site's day)
            const r = await cron();
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.deepEqual([r.body.calendar.posted, r.body.calendar.cal, r.body.calendar.push.sent], [true, "ny2027", 1]);
            const post = db._data.get("notifications/cal-ny2027");
            assert.deepEqual([post.type, post.title, post.sourceId], ["calendarNew", "🎆 The New Year Calendar is here!", "ny2027"]);
            assert.match(post.body, /Go to the 🛒 Store and check it out\./);
            assert.doesNotMatch(post.body + post.title, /SGT|Singapore/);
            const calPush = pushed.length;
            assert.equal(db._data.get("pushNotices/latest").title, "🎆 The New Year Calendar is here!");
            assert.equal(r.body.posted, false, "that week's weekly post went in the day before — the calendar's goes in all the same");
            assert.equal(calPush, 2, "the weekly one (31 December) and the calendar's");
            Date.now = () => Date.UTC(2027, 0, 1, 10);
            const r2 = await cron();
            assert.deepEqual([r2.body.calendar.posted, r2.body.calendar.cal], [false, "ny2027"], "the same day again: nothing");
            assert.equal(pushed.length, calPush, "pushed once");
            Date.now = () => Date.UTC(2027, 0, 2, 4);
            assert.equal((await cron()).body.calendar, null, "2 January: nothing");
            assert.equal(db._docs("notifications").filter(x => x.type === "calendarNew").length, 1);
        } finally { Date.now = realNow; }
    });
    test("📅 the calendar's push opens the Store at that calendar", () => {
        assert.match(read("api/weekly-notify.js"), /url: `\?goto=store&at=\$\{C\.at\}`, tag: "calendar"/);
        assert.match(read("index.html"), /if \(gotoPage === "store" && \/\^\(event\|chest\|hearts\|deals\|xmas\|newyear\)\$\/\.test\(storeAt \|\| ""\)\)/);
    });
});

describe("📣 sw.js — shows the newest notice, puts a 1 on the app, opens the inbox", () => {
    function load(fetchImpl, endpoint) {
        const handlers = {}, shown = [], opened = [], badge = [];
        const pushManager = { getSubscription: async () => (endpoint ? { endpoint } : null) };
        const self = { addEventListener: (t, f) => { handlers[t] = f; }, registration: { scope: "https://keazyea.github.io/", pushManager, showNotification: async (t, o) => { shown.push([t, o]); } },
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
    test("✉️ it says which browser it is (its own address), so a message to its player can come back", async () => {
        const asked = [];
        const sw = load(async (url, o) => { asked.push(JSON.parse(o.body)); return { json: async () => ({ ok: true, notice: { title: "✉️ Message from the admin", body: "hi", url: "?open=inbox", tag: "message" } }) }; }, FCM);
        await sw.fire("push", {});
        assert.deepEqual(asked, [{ action: "latest", endpoint: FCM }]);
        assert.equal(sw.shown[0][0], "✉️ Message from the admin");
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
    test("📢 whatever the admin posts: an announcement to everyone, a message to that player — the inbox post, then the push (and the admin's told)", () => {
        assert.match(app, /const notifId = await addNotification\("announcement", trimmedTitle, trimmedBody, null\);\n\s*await pushAnnounce\(notifId\);/);
        assert.match(app, /const notifId = await addPersonalNotification\(uid, \{\s*type: "adminMessage",[\s\S]{0,200}?\}\);[\s\S]{0,200}?return \{ notifId, push: await pushMessage\(uid, notifId\) \};/);
        assert.match(app, /try \{ return await callPushApi\("adminMessage", \{ uid, notifId \}, true\); \}/);
        const admin = read("admin.html");
        assert.match(admin, /gets it as a Chrome notification too\./);
        assert.match(admin, /`📣 And a Chrome notification on \$\{n\} of their browser\$\{n === 1 \? "" : "s"\}\.`/);
    });
    test("✉️ turned on while signed out, then signed in: this browser becomes yours (so the admin's messages reach it) — once per player", () => {
        assert.match(app, /if \(!currentUser \|\| currentUser\.uid === pushLinkedUid\) return false;/);
        assert.match(app, /const uid = pushLinkedUid = currentUser\.uid;\n\s*try \{ await callPushApi\("subscribe", \{ sub: sub\.toJSON\(\) \}, true\); return true; \}/);
        assert.match(index, /if \(AppState\.pushLinkAccount\) \{ AppState\.pushLinkAccount\(\); AppState\.onAuthChange\(\(\) => AppState\.pushLinkAccount\(\)\); \}/);
    });
});
