/**
 * api/weekly-notify.js
 * Vercel Cron target. Posts the "new weekly giveaway is open" broadcast into
 * the shared `notifications` collection, which every client already listens
 * to for its inbox.
 *
 * Runs DAILY (see the crons entry in vercel.json) rather than only at Monday
 * 00:00, and no-ops unless the giveaway week has actually rolled over. Free
 * Vercel crons fire at approximate times, so a run that lands late — or is
 * skipped entirely — would otherwise lose a whole week's announcement. With
 * this shape, the first run that sees a new week posts it and every later run
 * that day is a no-op, so the schedule can drift without anyone noticing.
 *
 * Idempotency is enforced by the DOCUMENT ID (`weekly-<weekId>`) plus
 * .create(), which fails if the doc already exists. That's what makes a
 * duplicate run harmless even if two fire concurrently — unlike a
 * read-then-write check, which could race.
 *
 * 📅 It also says when a calendar starts (progress-core.js CALS — the 🎆 New
 * Year Calendar on 1 January): on its first day, one inbox post and one
 * Chrome notification — "go to the 🛒 Store and check it out". Once, the
 * same way (`cal-<id>` + .create()).
 *
 * 🗓️ And on the 1st of a month, the month's plan the admin put in (api/_month-plan.js — battle pass, boss
 * battles, clan hunts…): one inbox post (`month-<YYYY-MM>` + .create()) and one push.
 *
 * 📣 One push a run: the service worker shows whatever notice is the latest, so a second push in the same run would
 * show the second notice twice. First come the 📅 calendar's, then the 🗓️ month's, then the weekly giveaway's —
 * a run that already pushed one still puts the others' posts in the inbox, just without a push.
 */

const { getFirebaseAdmin } = require("./_lib");
const { sendPush } = require("./_push"); // 📣 and a Chrome notification, for whoever turned them on
const P = require("../progress-core.js");
const { makeMonthPlan } = require("./_month-plan");

// The browser computes getWeekId() from each visitor's OWN local clock, so
// clients in different timezones already disagree about the current week by
// up to a day. The server has to pick one, and it picks the admin's zone so
// the announcement lands at local midnight for whoever runs the site.
// Override with GIVEAWAY_TZ_OFFSET_HOURS if that ever changes.
const TZ_OFFSET_HOURS = parseFloat(process.env.GIVEAWAY_TZ_OFFSET_HOURS || "8");

/* Mirrors getNextSunday()/getWeekId() in appState.js. The id is the UPCOMING
   Sunday, which means it changes every Monday at 00:00 and stays put for the
   rest of the week — so "the id changed" is exactly "a new week started". */
function getWeekId() {
  const nowShifted = new Date(Date.now() + TZ_OFFSET_HOURS * 60 * 60 * 1000);
  const y = nowShifted.getUTCFullYear();
  const m = nowShifted.getUTCMonth();
  const d = nowShifted.getUTCDate();
  const daysUntilSunday = (7 - nowShifted.getUTCDay()) % 7;
  const sunday = new Date(Date.UTC(y, m, d + daysUntilSunday));
  const yyyy = sunday.getUTCFullYear();
  const mm = String(sunday.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(sunday.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/* 📅 A calendar starts today (the site's day — the same one the calendar's doors use): tell everyone,
   once. { posted, cal, push } — or null (none starts today). */
async function calendarNews(db, now) {
  const day = new Date(now + 8 * 3600e3).toISOString().slice(0, 10);
  const C = P.CALS.find(c => c.from === day);
  if (!C) return null;
  const title = `${C.icon} The ${C.name} is here!`;
  try {
    await db.collection("notifications").doc(`cal-${C.id}`).create({
      type: "calendarNew", title, createdAt: now, sourceId: C.id,
      body: `A door a day, all ${C.month} — open today's for something special.\n\nGo to the 🛒 Store and check it out.`
    });
  } catch (e) {
    if (e && e.code === 6) return { posted: false, cal: C.id };
    throw e;
  }
  let push = null;
  try { push = await sendPush(db, { title, body: `A door a day, all ${C.month} — go to the 🛒 Store and check it out.`, url: `?goto=store&at=${C.at}`, tag: "calendar" }, now); }
  catch (e) { console.warn("calendar push:", e.message); }
  return { posted: true, cal: C.id, push };
}

module.exports = async (req, res) => {
  // Vercel sends this header when CRON_SECRET is configured on the project.
  // Checked only when the variable is actually set, so the job still works
  // before you've configured one. Forging a call wouldn't achieve much
  // anyway — the worst case is posting the same announcement a day early.
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }

  let db;
  try { db = getFirebaseAdmin().firestore(); }
  catch (e) { console.error("weekly-notify failed:", e); res.status(500).json({ ok: false, error: e.message }); return; }
  // 📅 a calendar starting today (whatever the weekly post does)
  let calendar = null;
  try { calendar = await calendarNews(db, Date.now()); }
  catch (e) { console.error("calendar news failed:", e); calendar = { error: e.message }; }
  // 🗓️ the 1st: this month's plan (whatever the weekly post does)
  let month = null;
  try { month = await makeMonthPlan((s, m) => Object.assign(new Error(m), { status: s })).monthNews(db, Date.now(), { push: !(calendar && calendar.push) }); }
  catch (e) { console.error("month plan failed:", e); month = { error: e.message }; }
  try {
    const weekId = getWeekId();
    const docId = `weekly-${weekId}`;

    await db.collection("notifications").doc(docId).create({
      type: "weeklyGiveawayNew",
      title: "🎡 New Weekly Giveaway!",
      // Matches what the clients write: a plain epoch number, NOT a Firestore
      // Timestamp. The inbox renders this with new Date(n.createdAt), which
      // would show "Invalid Date" for a Timestamp object.
      createdAt: Date.now(),
      sourceId: weekId,
      body:
        "This week's giveaway is now open.\n\n" +
        "Open to 🍎 iOS and 🤖 Android players — everyone can enter.\n" +
        "Entries close Sunday, when the winner is drawn.\n\n" +
        "Tap below to spin and take part."
    });

    // 📣 Chrome notifications too — only after the post went in (so a repeat run never pushes it twice);
    // failing to push doesn't undo the post. Not if the calendar's or the month's went this run (one a run).
    let push = null;
    if ((calendar && calendar.push) || (month && month.push)) push = { skipped: "another notice went this run" };
    else try { push = await sendPush(db, { title: "🎡 New Weekly Giveaway!", body: "This week's giveaway is now open — spin and take part.", url: "?open=inbox", tag: "weekly" }, Date.now()); }
    catch (e) { console.warn("weekly-notify push:", e.message); }
    res.status(200).json({ ok: true, posted: true, weekId, push, calendar, month });
  } catch (e) {
    // create() on an existing doc — this week was already announced, which is
    // the expected outcome for every run after the first one each week.
    if (e && e.code === 6) {
      res.status(200).json({ ok: true, posted: false, reason: "already announced this week", calendar, month });
      return;
    }
    console.error("weekly-notify failed:", e);
    res.status(500).json({ ok: false, error: e.message });
  }
};
