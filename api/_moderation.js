/**
 * api/_moderation.js — 🚩 reports, auto-hiding and the admin's 🗑️ (2026-12-30; through api/chat.js)
 *
 * The user: "allow the admin to delete messages it feels as spam, and if more than X number of people reported that
 * message, auto hide it till admin is back to see. this applies both to random spam formations etc..."
 * Their picks: X = 3 different players; a hidden thing shows "🚩 Hidden after reports — waiting for a check" to
 * everyone but its writer and the admin; the admin can delete (🗑️) or un-hide; World Chat messages, posts
 * (formations, clan posts, tier lists, 📜 Lore), comments and profiles.
 *
 * A report comes here (not straight into Firestore any more) so it's counted once per player, against the thing's
 * real writer (read here, never taken from the page). The hidden list is kept here too (modFlags/, server-only):
 * pages ask for it (modHidden), so nobody — the writer included — can unhide their own by editing it.
 *
 *   modReport { path, text, evidenceUrls, evidencePaths, where } -> { ok, hidden, already }
 *   modHidden                       -> { items: [{ p, c }] }  what's hidden now (c: the thing's createdAt — a clan post's
 *                                      document is reused for the player's next one, which isn't hidden)
 *   modList   (admin)               -> { items: [...] } hidden, newest first, with what they say and who reported
 *   modDelete (admin) { path }      -> { ok, deleted, files }  gone (with its comments/likes/votes/pictures); a comment
 *                                      takes one off its post's count; a profile: its bio's cleared (the name stays)
 *   modUnhide (admin) { path }      -> { ok }  shown again; its reports closed ("kept"); 3 new ones hide it again
 *
 * Data: modFlags/{path with / as ~} { path, kind, authorUid, authorName, preview, media, c, reporters: [uid],
 *       count, hidden, hiddenAt, firstAt, lastAt, reviews, reviewedAt, deleted }
 *       reports/{id} as before (reporterUid, reporterName, targetUid, targetName, type, contentId, contentText,
 *       evidenceUrls, evidencePaths, where, createdAt, status) + path, kind, content (what it said, read here)
 */
const HIDE_AT = 3; // different players' reports that hide a thing till the admin's looked
const ADMIN_UID = "Ts92RY0ipMYDRJa2s5toQfDYxtp1"; // as in chat.js
const ID = "[A-Za-z0-9_-]{1,128}";
const BUCKET = "kc-giveaway.firebasestorage.app"; // as in chat.js
const PREVIEW = 600;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const str = (v) => (typeof v === "string" ? v : "");
const arr = (v) => (Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : []);
// What can be reported, and how each one is read / deleted
const KINDS = [
  { kind: "chat", re: new RegExp(`^worldChat/(${ID})$`), type: "message", where: "worldChat", label: "🌍 chat message",
    text: (d) => str(d.text) || (d.image ? "[a photo]" : d.video ? "[a video]" : ""),
    media: (d) => [d.image && d.image.url, d.video && d.video.posterUrl].filter(x => typeof x === "string" && x),
    files: (d) => [d.image && d.image.path, d.video && d.video.path, d.video && d.video.posterPath] },
  { kind: "formation", re: new RegExp(`^formationPosts/(${ID})$`), type: "post", where: "formation", label: "⚔️ formation", subs: ["comments", "likes"],
    text: (d) => str(d.description), media: (d) => arr(d.imageUrls), files: (d) => arr(d.imagePaths) },
  { kind: "clan", re: new RegExp(`^clanPosts/(${ID})$`), type: "post", where: "clan", label: "🛡️ clan post",
    text: (d) => [str(d.clanName), str(d.description)].filter(Boolean).join(" — "), media: (d) => arr([d.iconUrl]), files: (d) => [d.iconPath] },
  { kind: "tier", re: new RegExp(`^tierLists/(${ID})$`), type: "post", where: "tier", label: "📊 tier list", subs: ["comments", "votes"],
    text: (d) => [str(d.title), str(d.description)].filter(Boolean).join(" — "), media: () => [], files: () => [] },
  { kind: "lore", re: new RegExp(`^lorePosts/(${ID})$`), type: "post", where: "lore", label: "📜 story", subs: ["comments", "likes"],
    text: (d) => [str(d.title), str(d.text)].filter(Boolean).join(" — "), media: (d) => arr([d.coverUrl]), files: (d) => [d.coverPath] },
  { kind: "comment", re: new RegExp(`^(formationPosts|tierLists|lorePosts)/(${ID})/comments/(${ID})$`), type: "comment", where: "comment", label: "💬 comment",
    text: (d) => str(d.text), media: (d) => arr(d.imageUrls), files: (d) => arr(d.imagePaths) },
  { kind: "profile", re: new RegExp(`^publicProfiles/(${ID})$`), type: "profile", where: "profile", label: "👤 profile",
    text: (d) => [str(d.name), str(d.bio)].filter(Boolean).join(" — "), media: () => [], files: () => [] }
];
function kindOf(path) {
  if (typeof path !== "string" || path.length > 400) return null;
  return KINDS.find(K => K.re.test(path)) || null;
}
const flagId = (path) => path.replace(/\//g, "~");
// a document by its path (a/b/c/d): collection → doc → collection → doc
const docAt = (db, path) => path.split("/").reduce((r, seg, i) => (i % 2 ? r.doc(seg) : r.collection(seg)), db);
const authorOf = (K, path, d) => (K.kind === "profile" ? path.split("/")[1] : str(d.uid) || (K.kind === "clan" ? path.split("/")[1] : ""));
const createdOf = (d) => (Number.isFinite(Number(d && d.createdAt)) && Number(d.createdAt) > 0 ? Number(d.createdAt) : null);

// files in Storage go best-effort (a test swaps io.deleteFile)
const io = {
  deleteFile(path) {
    if (typeof path !== "string" || !path) return Promise.resolve();
    try { const { getStorage } = require("firebase-admin/storage"); return getStorage().bucket(BUCKET).file(path).delete().catch(() => { }); } catch (e) { return Promise.resolve(); }
  }
};

async function reporterName(db, uid) {
  try { const s = await db.collection("publicProfiles").doc(uid).get(); const n = s.exists ? str(s.data().name).trim() : ""; return n || "Commander"; } catch (e) { return "Commander"; }
}

async function modReport(db, uid, body, now) {
  const path = body && body.path, K = kindOf(path);
  if (!K) throw new HttpError(400, "That can't be reported.");
  const snap = await docAt(db, path).get();
  if (!snap.exists) throw new HttpError(404, "That's already gone — thanks anyway.");
  const d = snap.data() || {}, author = authorOf(K, path, d);
  if (author && author === uid) throw new HttpError(400, "That's yours — you can't report it.");
  const reason = str(body.text).trim().slice(0, 2000);
  if (!reason) throw new HttpError(400, "Please describe the issue.");
  const urls = arr(body.evidenceUrls).filter(u => /^https:\/\//.test(u) && u.length <= 2000).slice(0, 5);
  const paths = arr(body.evidencePaths).filter(p => p.startsWith(`reportEvidence/${uid}-`) && p.length <= 400).slice(0, 5);
  const preview = K.text(d).slice(0, PREVIEW), media = K.media(d).slice(0, 5), c = createdOf(d);
  const ref = db.collection("modFlags").doc(flagId(path));
  const res = await db.runTransaction(async (tx) => {
    const fs = await tx.get(ref), f = fs.exists ? fs.data() : {};
    const same = !fs.exists || (f.c || null) === c; // (a clan post's next one starts afresh)
    const reporters = same && Array.isArray(f.reporters) ? f.reporters.slice() : [];
    if (reporters.includes(uid)) return { already: true, hidden: same && f.hidden === true };
    reporters.push(uid);
    const hide = reporters.length >= HIDE_AT;
    const wasHidden = same && f.hidden === true;
    tx.set(ref, {
      path, kind: K.kind, authorUid: author || null, authorName: str(d.name).slice(0, 60), preview, media, c,
      reporters: reporters.slice(-50), count: reporters.length, hidden: wasHidden || hide,
      hiddenAt: wasHidden ? (f.hiddenAt || now) : hide ? now : null,
      firstAt: same && f.firstAt ? f.firstAt : now, lastAt: now, reviews: Number(f.reviews) || 0, reviewedAt: f.reviewedAt || null, deleted: false
    });
    return { already: false, hidden: wasHidden || hide };
  });
  if (res.already) return { ok: true, already: true, hidden: res.hidden };
  await db.collection("reports").add({
    reporterUid: uid, reporterName: await reporterName(db, uid),
    targetUid: author || null, targetName: str(d.name).slice(0, 60),
    type: K.type, contentId: path.split("/").pop(), path, kind: K.kind,
    contentText: `[Reason: ${reason}]\n\nOriginal content: ${preview}`, content: preview,
    evidenceUrls: [...media, ...urls].slice(0, 5), evidencePaths: paths,
    where: K.where, createdAt: now, status: "open"
  });
  hiddenCache = null;
  return { ok: true, already: false, hidden: res.hidden };
}

// what's hidden now — everyone signed in asks (each page about once a minute), so it's kept here a little
let hiddenCache = null;
const HIDDEN_TTL = 15 * 1000;
async function modHidden(db, now) {
  if (hiddenCache && now - hiddenCache.at < HIDDEN_TTL && hiddenCache.db === db) return { items: hiddenCache.items };
  const snap = await db.collection("modFlags").where("hidden", "==", true).get();
  const items = snap.docs.map(s => { const f = s.data(); return { p: f.path, c: f.c || null }; }).filter(x => kindOf(x.p));
  hiddenCache = { at: now, items, db };
  return { items };
}

async function modList(db) {
  const snap = await db.collection("modFlags").where("hidden", "==", true).get();
  const items = snap.docs.map(s => s.data()).filter(f => kindOf(f.path))
    .sort((a, b) => (b.hiddenAt || 0) - (a.hiddenAt || 0)).slice(0, 200)
    .map(f => ({ path: f.path, kind: f.kind, label: kindOf(f.path).label, authorUid: f.authorUid || null, authorName: f.authorName || "",
      preview: f.preview || "", media: f.media || [], count: f.count || 0, hiddenAt: f.hiddenAt || null, firstAt: f.firstAt || null }));
  return { items, hideAt: HIDE_AT };
}

// its reports: closed (with what was done); their screenshots go
async function closeReportsOf(db, path, action, now) {
  const snap = await db.collection("reports").where("path", "==", path).get();
  const open = snap.docs.filter(s => s.data().status !== "closed");
  await Promise.all(open.map(s => {
    arr(s.data().evidencePaths).forEach(p => io.deleteFile(p));
    return s.ref.set({ status: "closed", closedAt: now, action }, { merge: true });
  }));
  return open.length;
}

async function modDelete(db, body, now) {
  const path = body && body.path, K = kindOf(path);
  if (!K) throw new HttpError(400, "That can't be deleted here.");
  const ref = docAt(db, path), snap = await ref.get();
  const files = [];
  if (snap.exists) {
    const d = snap.data() || {};
    if (K.kind === "profile") {
      await ref.set({ bio: "" }, { merge: true }); // (the name stays — the admin's name tools are for that)
    } else {
      files.push(...K.files(d));
      for (const sub of K.subs || []) {
        const kids = await ref.collection(sub).get();
        for (const k of kids.docs) { if (sub === "comments") files.push(...arr((k.data() || {}).imagePaths)); await k.ref.delete(); }
      }
      await ref.delete();
      if (K.kind === "comment") {
        const parent = docAt(db, path.split("/").slice(0, 2).join("/")), ps = await parent.get();
        if (ps.exists) await parent.set({ commentCount: Math.max(0, (Number(ps.data().commentCount) || 0) - 1) }, { merge: true });
      }
    }
  }
  const gone = files.filter(p => typeof p === "string" && p);
  await Promise.all(gone.map(p => io.deleteFile(p)));
  await db.collection("modFlags").doc(flagId(path)).set({ path, kind: K.kind, hidden: false, deleted: true, reporters: [], count: 0, reviewedAt: now }, { merge: true });
  const closed = await closeReportsOf(db, path, K.kind === "profile" ? "bio cleared" : "deleted", now);
  hiddenCache = null;
  return { ok: true, deleted: snap.exists, files: gone, closed };
}

async function modUnhide(db, body, now) {
  const path = body && body.path, K = kindOf(path);
  if (!K) throw new HttpError(400, "That can't be shown again here.");
  const ref = db.collection("modFlags").doc(flagId(path)), fs = await ref.get();
  const f = fs.exists ? fs.data() : {};
  await ref.set({ path, kind: K.kind, hidden: false, hiddenAt: null, reporters: [], count: 0, reviews: (Number(f.reviews) || 0) + 1, reviewedAt: now }, { merge: true });
  const closed = await closeReportsOf(db, path, "kept", now);
  hiddenCache = null;
  return { ok: true, closed };
}

module.exports = { HIDE_AT, KINDS, kindOf, flagId, io, modReport, modHidden, modList, modDelete, modUnhide, ADMIN_UID, HttpError, _resetCache: () => { hiddenCache = null; } };
