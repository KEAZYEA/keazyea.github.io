/**
 * api/_push.js — 📣 Chrome (web push) notifications, shared by api/push.js and api/weekly-notify.js.
 *
 * A player turns notifications on in ⚙️ Settings: their browser makes a push subscription (an
 * endpoint at Google's, Mozilla's, Microsoft's or Apple's push service) and api/push.js keeps it in
 * pushSubs/{id}. When there's something new to take part in — a promo code, an open Secret
 * Giveaway, the weekly giveaway — sendPush() writes it to pushNotices/latest and pings every
 * subscription. The ping carries no message (so nothing needs encrypting): the browser wakes the
 * site's service worker (sw.js), which asks api/push.js for the latest notice and shows it.
 *
 * Each ping is signed with the site's VAPID key (an ES256 JWT, RFC 8292) so the push services
 * know it's us. The keys are Vercel environment variables:
 *   VAPID_PUBLIC_KEY   the public key, base64url (65 bytes, uncompressed P-256 point) — browsers get it
 *   VAPID_PRIVATE_KEY  the private key, base64url (32 bytes) — never leaves the server
 * Without them, push is simply off (the toggle says it isn't available yet).
 *
 * One player's own (sendPushTo — an admin's message to them): the notice is kept on each of their
 * subscriptions (pushSubs/{id}.notice), and only those are pinged; the service worker sends its
 * subscription's address with "latest", so it gets that one (whichever of the two is newer).
 *
 * Only real push services are ever contacted (PUSH_HOSTS) — a made-up "endpoint" can't make this
 * server call anywhere else. A subscription the push service says is gone (404/410) is deleted.
 */
const crypto = require("crypto");

// who we are, for the push services (a URL, not an email address)
const VAPID_SUBJECT = "https://keazyea.github.io";
// the push services browsers use: Chrome / Edge (FCM), Firefox, Windows, Safari
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^[a-z0-9-]+\.push\.services\.mozilla\.com$/, /^[a-z0-9.-]+\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
const MAX_SUBS = 20000;   // the most ever pinged in one go
const MAX_PER_PLAYER = 20; // one player's browsers
const BATCH = 50;         // pinged at once
const TTL_S = 24 * 3600;  // a ping waits up to a day for a phone that's off

const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64u = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

// a push service's address we're willing to call: https, one of PUSH_HOSTS, sensible length
function okEndpoint(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  let u; try { u = new URL(endpoint); } catch (e) { return false; }
  return u.protocol === "https:" && !u.username && !u.password && !u.port && PUSH_HOSTS.some(h => h.test(u.hostname));
}
// a subscription's id: the same endpoint is always the same doc (turning it on twice doesn't add a second)
const subId = (endpoint) => crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 40);

// the VAPID keys from the environment (or null: push isn't set up)
function vapidKeys() {
  const pub = (process.env.VAPID_PUBLIC_KEY || "").trim(), priv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  if (!pub || !priv) return null;
  const P = fromB64u(pub);
  if (P.length !== 65 || P[0] !== 4) return null;
  try {
    const key = crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", d: priv, x: b64u(P.subarray(1, 33)), y: b64u(P.subarray(33, 65)) }, format: "jwk" });
    return { pub, key };
  } catch (e) { return null; }
}
// the Authorization header for one push service (RFC 8292: a JWT for that service's origin, good for 12 hours)
function vapidAuth(endpoint, keys, now) {
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: VAPID_SUBJECT }));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${claims}`), { key: keys.key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.pub}`;
}

// what a notice can say (and where tapping it goes)
function cleanNotice(n, now) {
  const s = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  return { title: s(n.title, 80) || "🎁 Something new", body: s(n.body, 180), url: /^\?[a-z0-9=&]{0,60}$/i.test(n.url || "") ? n.url : "?open=inbox", tag: s(n.tag, 40) || "kih", at: now };
}

/* Send a notice to everyone who turned notifications on. Returns { sent, gone, failed } (or { off: true }
   without the keys). The notice is kept as the latest, for the service worker to fetch. */
async function sendPush(db, notice, now) {
  const keys = vapidKeys();
  const N = cleanNotice(notice, now);
  await db.collection("pushNotices").doc("latest").set(N);
  if (!keys) return { off: true, sent: 0, gone: 0, failed: 0 };
  const snap = await db.collection("pushSubs").limit(MAX_SUBS).get();
  return ping(snap.docs.filter(d => okEndpoint(d.data().endpoint)), keys, now);
}
/* ✉️ A notice for one player only (uid): on each browser they turned notifications on in while signed
   in. Returns { sent, gone, failed, browsers } (or { off: true }). */
async function sendPushTo(db, uid, notice, now) {
  const keys = vapidKeys();
  const N = cleanNotice(notice, now);
  const snap = await db.collection("pushSubs").where("uid", "==", uid).limit(MAX_PER_PLAYER).get();
  const docs = snap.docs.filter(d => okEndpoint(d.data().endpoint));
  await Promise.all(docs.map(d => d.ref.set({ notice: N }, { merge: true }))); // (what its service worker will be told)
  if (!keys) return { off: true, sent: 0, gone: 0, failed: 0, browsers: docs.length };
  return { ...(await ping(docs, keys, now)), browsers: docs.length };
}
// ping each subscription (no message); the gone ones are dropped
async function ping(docs, keys, now) {
  let sent = 0, gone = 0, failed = 0;
  for (let i = 0; i < docs.length; i += BATCH) {
    await Promise.all(docs.slice(i, i + BATCH).map(async (d) => {
      const endpoint = d.data().endpoint;
      try {
        const r = await fetch(endpoint, { method: "POST", headers: { TTL: String(TTL_S), Urgency: "high", Authorization: vapidAuth(endpoint, keys, now), "Content-Length": "0" } });
        if (r.status === 404 || r.status === 410) { gone++; await d.ref.delete(); } // (turned off, or the browser's gone)
        else if (r.status >= 200 && r.status < 300) sent++;
        else failed++;
      } catch (e) { failed++; }
    }));
  }
  return { sent, gone, failed };
}

module.exports = { sendPush, sendPushTo, okEndpoint, subId, vapidKeys, vapidAuth, cleanNotice, PUSH_HOSTS, VAPID_SUBJECT, b64u, fromB64u };
