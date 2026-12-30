/**
 * api/_game-news.js — 📰 Game news (each game's 📰 News): balance changes, changes, what's coming, next season
 * (called from api/games.js; not itself an API route — the leading underscore). See game-news-core.js for a post.
 *
 *   gameNews            {}                         -> { ok, posts: [newest first, at most LIMITS.show] } — anyone,
 *                                                     signed in or not
 *   adminGameNewsPost   { id?, game, kind, title, text, starts } -> saved (a new one, or `id` changed); the admin only
 *   adminGameNewsDelete { id }                     -> gone; the admin only
 *
 * Firestore (server-only — the rules give the browser no access, so no rules change):
 *   gameNews/{id}  { game, kind, title, text, starts, at, by, edited? }
 * The oldest past LIMITS.keep are dropped when a new one is posted.
 */
const GN = require("../game-news-core.js");

const isId = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const CACHE_MS = 60 * 1000;

function makeGameNews(HttpError) {
  let cache = null; // { at, posts } — read at most once a minute per server
  const view = (d) => { const x = d.data(); return { id: d.id, game: x.game, kind: x.kind, title: x.title, text: x.text, starts: x.starts || "", at: x.at || 0, edited: x.edited || 0 }; };

  async function list(db, now) {
    if (cache && now - cache.at < CACHE_MS) return { ok: true, posts: cache.posts };
    const snap = await db.collection("gameNews").orderBy("at", "desc").limit(GN.LIMITS.show).get();
    const posts = snap.docs.map(view).filter(p => GN.gameOf(p.game) && GN.kindOf(p.kind));
    cache = { at: now, posts };
    return { ok: true, posts };
  }

  async function post(db, caller, body, now) {
    const c = GN.clean(body);
    if (c.error) throw new HttpError(400, c.error);
    cache = null;
    if (body.id != null) {
      if (!isId(body.id)) throw new HttpError(400, "Which post?");
      const ref = db.collection("gameNews").doc(body.id);
      if (!(await ref.get()).exists) throw new HttpError(404, "That post isn't there any more.");
      await ref.update({ ...c.post, edited: now });
      return { ok: true, id: body.id, edited: true };
    }
    const ref = await db.collection("gameNews").add({ ...c.post, at: now, by: caller });
    // only the newest LIMITS.keep are kept
    const all = await db.collection("gameNews").orderBy("at", "desc").limit(GN.LIMITS.keep + 20).get();
    await Promise.all(all.docs.slice(GN.LIMITS.keep).map(d => d.ref.delete()));
    return { ok: true, id: ref.id };
  }

  async function del(db, body) {
    if (!isId(body.id)) throw new HttpError(400, "Which post?");
    cache = null;
    await db.collection("gameNews").doc(body.id).delete();
    return { ok: true };
  }

  return { list, post, del, resetCache: () => { cache = null; } };
}

module.exports = { makeGameNews, GAME_NEWS_ADMIN: ["adminGameNewsPost", "adminGameNewsDelete"] };
