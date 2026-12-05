/**
 * api/push.js — 📣 Chrome notifications for new giveaways and promo codes (see api/_push.js).
 *
 * POST JSON { action, ... } — as plain text (so the browser and the service worker send it straight
 * away, no CORS preflight); the sign-in token, where it's needed, as body.idToken or a Bearer header.
 *   publicKey                       -> { key }   the site's VAPID public key (null: push isn't set up)
 *   subscribe { sub: { endpoint } } -> { ok }    keep this browser's subscription (signed in or not)
 *   unsubscribe { endpoint }        -> { ok }    forget it (turned off in ⚙️ Settings)
 *   latest                          -> { notice } what the newest notification says (the service worker asks)
 *   adminAnnounce { notifId }       -> { sent, gone, failed }  admin: a new promo code or Secret Giveaway
 *                                      just went in the inbox (notifications/{notifId}) — tell everyone
 *                                      who turned notifications on (once per notice)
 *
 * Data (server-only — the browser never reads these):
 *   pushSubs/{sha256(endpoint)}  { endpoint, uid (if signed in), createdAt }
 *   pushNotices/latest           { title, body, url, tag, at }
 *   pushSent/{notifId}           { at, sent } — that notice has been pushed (never twice)
 */
const { getFirebaseAdmin, ADMIN_UID } = require("./_lib");
const { sendPush, okEndpoint, subId, vapidKeys } = require("./_push");

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// (signed in or not — `required`: refuse if not)
async function verifyCaller(admin, req, required, body) {
  const header = req.headers.authorization || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : (body && typeof body.idToken === "string" ? body.idToken : null);
  if (!idToken) { if (required) throw new HttpError(401, "Sign in first."); return null; }
  try { return (await admin.auth().verifyIdToken(idToken)).uid; }
  catch (e) { if (required) throw new HttpError(401, "Your session expired — refresh the page and try again."); return null; }
}

// what the inbox's notice turns into on the phone (only things to take part in are pushed)
const PUSHABLE = {
  promo: { tag: "promo", url: "?open=inbox" },
  secretGiveawayNew: { tag: "giveaway", url: "?open=inbox" },
  weeklyGiveawayNew: { tag: "weekly", url: "?open=inbox" }
};
function noticeFrom(n) {
  const kind = PUSHABLE[n.type];
  if (!kind) return null;
  const firstLine = String(n.body || "").split("\n").map(s => s.trim()).filter(Boolean)[0] || "";
  return { title: n.title, body: firstLine, url: kind.url, tag: kind.tag };
}

async function subscribe(db, uid, body, now) {
  const sub = body.sub && typeof body.sub === "object" ? body.sub : {};
  if (!okEndpoint(sub.endpoint)) throw new HttpError(400, "That browser's notifications can't be used here.");
  await db.collection("pushSubs").doc(subId(sub.endpoint)).set({ endpoint: sub.endpoint, uid: uid || null, createdAt: now });
  return { ok: true };
}
async function unsubscribe(db, body) {
  if (!okEndpoint(body.endpoint)) return { ok: true };
  await db.collection("pushSubs").doc(subId(body.endpoint)).delete();
  return { ok: true };
}
async function latest(db) {
  const d = await db.collection("pushNotices").doc("latest").get();
  return { ok: true, notice: d.exists ? d.data() : null };
}
async function adminAnnounce(db, uid, body, now) {
  if (uid !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
  const id = typeof body.notifId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(body.notifId) ? body.notifId : null;
  if (!id) throw new HttpError(400, "Which notice?");
  const n = await db.collection("notifications").doc(id).get();
  if (!n.exists) throw new HttpError(404, "That notice doesn't exist.");
  const notice = noticeFrom(n.data());
  if (!notice) throw new HttpError(400, "Only new giveaways and promo codes are sent as notifications.");
  try { await db.collection("pushSent").doc(id).create({ at: now }); } // (once per notice — a second tap does nothing)
  catch (e) { if (e && e.code === 6) return { ok: true, already: true }; throw e; }
  const r = await sendPush(db, notice, now);
  await db.collection("pushSent").doc(id).set({ at: now, sent: r.sent || 0 }, { merge: true });
  return { ok: true, ...r };
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Method not allowed" }); return; }
  let body = req.body || {};
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const now = Date.now();
  try {
    if (body.action === "publicKey") { const k = vapidKeys(); res.status(200).json({ ok: true, key: k ? k.pub : null }); return; }
    const admin = getFirebaseAdmin();
    const db = admin.firestore();
    let result;
    switch (body.action) {
      case "subscribe": result = await subscribe(db, await verifyCaller(admin, req, false, body), body, now); break;
      case "unsubscribe": result = await unsubscribe(db, body); break;
      case "latest": result = await latest(db); break;
      case "adminAnnounce": result = await adminAnnounce(db, await verifyCaller(admin, req, true, body), body, now); break;
      default: throw new HttpError(400, "Unknown action.");
    }
    res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("push:", e);
    res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong — try again." : e.message });
  }
};
module.exports._internals = { noticeFrom, PUSHABLE };
