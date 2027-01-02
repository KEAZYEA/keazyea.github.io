/**
 * api/_month-plan.js — 🗓️ This month in Kingdom Clash: the admin fills in the month (battle pass, boss battles, clan
 * hunts…), and on the 1st everyone gets it in their 📬 Inbox with a 📣 Chrome notification, once. See month-plan-core.js
 * for a plan. (Called from api/games.js and the daily cron api/weekly-notify.js; not itself an API route.)
 *
 *   adminMonthPlanGet    { month? }         -> { plan|null, sent: { at, edited }|null, month, thisMonth, nextMonth,
 *                                               both: [this month's, next month's] { month, lines, sent } } — the admin only
 *   adminMonthPlanSave   { month, items }   -> saved; if it was sent already, the Inbox message is changed to match
 *   adminMonthPlanSend   { month }          -> this month's, to everyone now (if the 1st went by before it was ready);
 *                                             { posted: false, already: true } if it went out before
 *   adminMonthPlanDelete { month }          -> the plan gone, and its Inbox message
 *   cron (weekly-notify.js): on the 1st, monthNews() sends that month's plan, if there is one
 *   monthPlan            {}                 -> { month, plan|null, months: [{ month, plan|null } × 2], past: [{ month, plan }] }
 *                                             — anyone: this month's and next month's, as soon as the admin saves them (📖 Guide,
 *                                             to plan ahead); month/plan = this month's (as before); past = the months before
 *                                             with a plan, oldest first (the 📍 calendar's ‹ — at most the last 24)
 *
 * Firestore (server-only — the rules give the browser no access, so no rules change):
 *   monthPlans/{YYYY-MM}          { month, items, at, by }
 *   notifications/month-{YYYY-MM} { type: "monthPlan", title, body, plan, sourceId, createdAt, edited? } — the Inbox
 *                                  post everyone already listens to; .create() makes sure it goes in once
 * The month is the site's (the same day the calendars' doors open on), but only days are ever shown — no time zone.
 */
const MP = require("../month-plan-core.js");
const { sendPush } = require("./_push");

// the site's day — the one the 📅 calendars and the cron go by
const siteDay = (now) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10);
const docId = (m) => "month-" + m;

function makeMonthPlan(HttpError) {
  const thisMonth = (now) => siteDay(now).slice(0, 7);
  const nextMonth = (now) => { const [y, mo] = thisMonth(now).split("-").map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; };
  let pubCache = null; // (🗓️ current(): { at, month, plan })
  const monthOf = (body, now) => {
    const m = body.month == null || body.month === "" ? thisMonth(now) : body.month;
    if (!MP.isMonth(m)) throw new HttpError(400, "Which month?");
    return m;
  };

  async function get(db, body, now) {
    const m = monthOf(body, now);
    // the one picked, and this month's and next month's at a glance (saved? sent?) — the admin plans two months at a time
    const ms = [...new Set([m, thisMonth(now), nextMonth(now)])];
    const docs = await Promise.all(ms.map(x => Promise.all([db.collection("monthPlans").doc(x).get(), db.collection("notifications").doc(docId(x)).get()])));
    const at = (x) => docs[ms.indexOf(x)];
    const [p, n] = at(m);
    const plan = p.exists ? { month: m, items: p.data().items || [] } : null;
    const sent = n.exists ? { at: n.data().createdAt || 0, edited: n.data().edited || 0 } : null;
    const both = [thisMonth(now), nextMonth(now)].map(x => { const [pp, nn] = at(x); return { month: x, lines: pp.exists ? (pp.data().items || []).length : 0, sent: nn.exists }; });
    return { ok: true, month: m, thisMonth: thisMonth(now), nextMonth: nextMonth(now), plan, sent, both };
  }

  async function save(db, caller, body, now) {
    const c = MP.clean(body);
    if (c.error) throw new HttpError(400, c.error);
    const m = c.plan.month;
    if (m < thisMonth(now)) throw new HttpError(400, "That month is over.");
    await db.collection("monthPlans").doc(m).set({ month: m, items: c.plan.items, at: now, by: caller });
    // sent already: the Inbox message says what the plan says now
    const ref = db.collection("notifications").doc(docId(m));
    const sent = (await ref.get()).exists;
    if (sent) await ref.update({ ...MP.message(c.plan), plan: c.plan, edited: now });
    pubCache = null;
    return { ok: true, month: m, updatedSent: sent };
  }

  /* everyone gets it: the Inbox post (once — .create()), then the 📣 push (only after the post went in, so never twice).
     opts.push false: the post only (the cron, when the 📅 calendar's push went the same morning — one at a time) */
  async function send(db, m, now, opts) {
    opts = opts || {};
    const p = await db.collection("monthPlans").doc(m).get();
    if (!p.exists) return { ok: true, posted: false, reason: "no plan" };
    const c = MP.clean({ month: m, items: p.data().items });
    if (c.error) return { ok: true, posted: false, reason: c.error };
    const msg = MP.message(c.plan);
    try {
      await db.collection("notifications").doc(docId(m)).create({ type: "monthPlan", ...msg, plan: c.plan, sourceId: m, createdAt: now });
    } catch (e) {
      if (e && e.code === 6) return { ok: true, posted: false, already: true };
      throw e;
    }
    pubCache = null;
    let push = null;
    if (opts.push !== false) {
      const kinds = MP.KINDS.filter(k => c.plan.items.some(it => it.kind === k.id)).map(k => k.name.toLowerCase());
      const what = kinds.length > 1 ? kinds.slice(0, -1).join(", ") + " and " + kinds[kinds.length - 1] : kinds[0];
      try { push = await sendPush(db, { title: msg.title, body: `What's on this month: ${what} — tap to see the calendar.`, url: "?open=inbox", tag: "month" }, now); }
      catch (e) { console.warn("month plan push:", e.message); }
    }
    return { ok: true, posted: true, month: m, push };
  }

  async function sendNow(db, body, now) {
    const m = monthOf(body, now);
    if (m !== thisMonth(now)) throw new HttpError(400, m > thisMonth(now) ? `It goes out by itself on 1 ${MP.monthName(m).split(" ")[0]}.` : "That month is over.");
    const r = await send(db, m, now);
    if (r.reason === "no plan") throw new HttpError(400, "Save the plan first.");
    if (r.reason) throw new HttpError(400, r.reason);
    return r;
  }

  async function del(db, body, now) {
    const m = monthOf(body, now);
    await Promise.all([db.collection("monthPlans").doc(m).delete(), db.collection("notifications").doc(docId(m)).delete()]);
    pubCache = null;
    return { ok: true, month: m };
  }

  // the cron: the 1st of a month — that month's plan, if the admin put one in
  async function monthNews(db, now, opts) {
    const day = siteDay(now);
    if (day.slice(8) !== "01") return null;
    return send(db, day.slice(0, 7), now, opts);
  }

  /* 🗓️ for everyone, signed in or not (📖 Kingdom Clash Guide): this month's and next month's plans, as soon as the admin
     saves them — to plan ahead (the user, 2027-01-01: "this month and next months things should be here for early planning").
     The 📬 Inbox message still goes on the 1st. Read at most once a minute per server. */
  // (2027-01-01, the user: "this shows all previous months + the current month and the next month" — one read of them all:
  //  a plan a month, so a few dozen at most)
  async function current(db, now) {
    const m = thisMonth(now), ms = [m, nextMonth(now)];
    let hit = pubCache && pubCache.month === m && now - pubCache.at < 60e3 ? pubCache : null;
    if (!hit) {
      const plans = {};
      (await db.collection("monthPlans").get()).docs.forEach(d => {
        const x = d.data() || {}, c = MP.isMonth(x.month) && x.month === d.id && x.month <= ms[1] ? MP.clean({ month: x.month, items: x.items }) : null;
        if (c && !c.error) plans[x.month] = c.plan;
      });
      const months = ms.map(x => ({ month: x, plan: plans[x] || null }));
      const past = Object.keys(plans).filter(x => x < m).sort().slice(-24).map(x => ({ month: x, plan: plans[x] }));
      hit = pubCache = { at: now, month: m, months, past };
    }
    return { ok: true, month: m, plan: hit.months[0].plan, months: hit.months, past: hit.past };
  }

  return { get, save, send, sendNow, del, monthNews, thisMonth, nextMonth, current, resetCache: () => { pubCache = null; } };
}

module.exports = { makeMonthPlan, siteDay, MONTH_PLAN_ADMIN: ["adminMonthPlanGet", "adminMonthPlanSave", "adminMonthPlanSend", "adminMonthPlanDelete"] };
