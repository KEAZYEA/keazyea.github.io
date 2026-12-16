/**
 * api/push.js — 📣 Chrome notifications for new giveaways and promo codes (see api/_push.js).
 *
 * POST JSON { action, ... } — as plain text (so the browser and the service worker send it straight
 * away, no CORS preflight); the sign-in token, where it's needed, as body.idToken or a Bearer header.
 *   publicKey                       -> { key }   the site's VAPID public key (null: push isn't set up)
 *   subscribe { sub: { endpoint } } -> { ok }    keep this browser's subscription (signed in or not)
 *   unsubscribe { endpoint }        -> { ok }    forget it (turned off in ⚙️ Settings)
 *   latest { endpoint? }            -> { notice } what the newest notification says (the service worker asks,
 *                                      with its own address: a message just for that player, if it's newer)
 *   adminAnnounce { notifId }       -> { sent, gone, failed }  admin: an announcement, a new promo code or
 *                                      Secret Giveaway just went in the inbox (notifications/{notifId}) —
 *                                      tell everyone who turned notifications on (once per notice)
 *   adminMessage { uid, notifId }   -> { sent, gone, failed, browsers }  admin: a message just went in one
 *                                      player's inbox (users/{uid}/personalNotifications/{notifId}) — tell
 *                                      that player's browsers (once per message)
 *
 * Data (server-only — the browser never reads these):
 *   pushSubs/{sha256(endpoint)}  { endpoint, uid (if signed in), createdAt, notice (the last one just for them) }
 *   pushNotices/latest           { title, body, url, tag, at }
 *   pushSent/{notifId}           { at, sent } — that notice has been pushed (never twice)
 */
const { getFirebaseAdmin, ADMIN_UID } = require("./_lib");
const { sendPush, sendPushTo, okEndpoint, subId, vapidKeys } = require("./_push");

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

// what the inbox's notice turns into on the phone (things to take part in, and the admin's announcements)
const PUSHABLE = {
  promo: { tag: "promo", url: "?open=inbox" },
  secretGiveawayNew: { tag: "giveaway", url: "?open=inbox" },
  weeklyGiveawayNew: { tag: "weekly", url: "?open=inbox" },
  announcement: { tag: "news", url: "?open=inbox" }, // 📢 whatever the admin posts
  adminMessage: { tag: "message", url: "?open=inbox" } // ✉️ the admin's message to one player
};
// a notice's words as plain text (an announcement can have a little HTML in it: a link, bold)
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
// every tag out (<b>, </p>, <!-- -->), and no < or > left at all (a broken tag — "<<b>b>" — or "1 < 2": just the < goes);
// then the &lt; &gt; written as text come back
function noTags(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "<") {
      const end = /[A-Za-z\/!]/.test(s[i + 1] || "") ? s.indexOf(">", i + 1) : -1;
      if (end !== -1) i = end; // a tag: skipped whole
    } else if (ch !== ">") out += ch;
  }
  return out;
}
const plain = (s) => noTags(String(s || "").replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, "\n")).replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m]);
function noticeFrom(n) {
  const kind = PUSHABLE[n.type];
  if (!kind) return null;
  const firstLine = plain(n.body).split("\n").map(s => s.trim()).filter(Boolean)[0] || "";
  return { title: plain(n.title), body: firstLine, url: kind.url, tag: kind.tag };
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
async function latest(db, body) {
  const d = await db.collection("pushNotices").doc("latest").get();
  const all = d.exists ? d.data() : null;
  // ✉️ the asking browser's own (a message to that player), when it's the newer one
  if (okEndpoint(body && body.endpoint)) {
    const s = await db.collection("pushSubs").doc(subId(body.endpoint)).get();
    const mine = s.exists && s.data().endpoint === body.endpoint ? s.data().notice : null;
    if (mine && mine.title && (!all || (mine.at || 0) > (all.at || 0))) return { ok: true, notice: mine };
  }
  return { ok: true, notice: all };
}
async function adminAnnounce(db, uid, body, now) {
  if (uid !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
  const id = typeof body.notifId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(body.notifId) ? body.notifId : null;
  if (!id) throw new HttpError(400, "Which notice?");
  const n = await db.collection("notifications").doc(id).get();
  if (!n.exists) throw new HttpError(404, "That notice doesn't exist.");
  const notice = noticeFrom(n.data());
  if (!notice || n.data().type === "adminMessage") throw new HttpError(400, "Only announcements, new giveaways and promo codes are sent to everyone.");
  try { await db.collection("pushSent").doc(id).create({ at: now }); } // (once per notice — a second tap does nothing)
  catch (e) { if (e && e.code === 6) return { ok: true, already: true }; throw e; }
  const r = await sendPush(db, notice, now);
  await db.collection("pushSent").doc(id).set({ at: now, sent: r.sent || 0 }, { merge: true });
  return { ok: true, ...r };
}

// ✉️ the admin's message to one player: to their browsers only (once per message)
async function adminMessage(db, uid, body, now) {
  if (uid !== ADMIN_UID) throw new HttpError(403, "Not authorized.");
  const to = typeof body.uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(body.uid) ? body.uid : null;
  const id = typeof body.notifId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(body.notifId) ? body.notifId : null;
  if (!to || !id) throw new HttpError(400, "Which message?");
  const n = await db.collection("users").doc(to).collection("personalNotifications").doc(id).get();
  if (!n.exists) throw new HttpError(404, "That message doesn't exist.");
  if (n.data().type !== "adminMessage") throw new HttpError(400, "Only your messages are sent as notifications.");
  const notice = noticeFrom(n.data());
  try { await db.collection("pushSent").doc(`dm-${to}-${id}`.slice(0, 1400)).create({ at: now }); } // (once per message)
  catch (e) { if (e && e.code === 6) return { ok: true, already: true }; throw e; }
  const r = await sendPushTo(db, to, notice, now);
  await db.collection("pushSent").doc(`dm-${to}-${id}`.slice(0, 1400)).set({ at: now, sent: r.sent || 0 }, { merge: true });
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
      case "latest": result = await latest(db, body); break;
      case "adminAnnounce": result = await adminAnnounce(db, await verifyCaller(admin, req, true, body), body, now); break;
      case "adminMessage": result = await adminMessage(db, await verifyCaller(admin, req, true, body), body, now); break;
      default: throw new HttpError(400, "Unknown action.");
    }
    res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("push:", e);
    res.status(status).json({ ok: false, error: status >= 500 ? "Something went wrong — try again." : e.message });
  }
};
module.exports._internals = { noticeFrom, PUSHABLE, plain };
