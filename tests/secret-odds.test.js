/* 🎱 A Secret Giveaway entry's balls in their parts, for admin's entries list
   (progress-core.js secretBreakdown + secretOdds): the tokens put in, what
   items add to them (stakeMult %), what a ×2 Doubler adds on top, items' extra
   chances, the free ball — always adding up to the very balls the draw uses
   (secretWeight); each entry's share of its own draw's balls; the tokens items
   paid back (tokenBack) and so what it really cost; the items doing it; the
   Doublers used. 🎯 And the chance of winning at least one of a draw's places
   (secretWinChance), exact — checked against every order the winners can come
   out in — and the server's secretOdds giving the page everyone else's balls
   (numbers only) so the page's % is that same exact chance. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const P = require("../progress-core.js");
const { state, memoryFirestore, call } = require("./api-harness");

const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
const GID = "g1";

describe("🎱 secretBreakdown — the balls in parts", () => {
  test("the parts always add up to the draw's balls (secretWeight)", () => {
    const perksList = [{}, { stakeMult: 10 }, { stakeMult: 35, secretChance: 3 }, { secretChance: 2 }, { stakeMult: 12.5 }];
    for (const t of [0, 1, 43, 117, 319]) for (const perks of perksList) for (const frost of [false, true]) {
      const b = P.secretBreakdown(t, perks, frost);
      close(b.free + b.tokens + b.itemBalls + b.doublerBalls + b.extra, P.secretWeight(t, perks, frost), `${t} ${JSON.stringify(perks)} ${frost}`);
      close(b.total, P.secretWeight(t, perks, frost), "total");
    }
  });
  test("each part is what it says", () => {
    const b = P.secretBreakdown(100, { stakeMult: 20, secretChance: 3 }, true);
    assert.equal(b.tokens, 100);
    assert.equal(b.itemPct, 20);
    close(b.itemBalls, 20, "items add 20% of 100");
    assert.equal(b.doubler, true);
    close(b.doublerBalls, 120, "×2 doubles the 120 (tokens with items)");
    assert.equal(b.extra, 3);
    close(b.total, 1 + 100 + 20 + 120 + 3, "total");
  });
  test("no Doubler adds nothing; only a real true counts", () => {
    assert.equal(P.secretBreakdown(50, {}, false).doublerBalls, 0);
    assert.equal(P.secretBreakdown(50, {}, 1712345).doubler, false);
    assert.equal(P.secretBreakdown(50, {}, 1712345).doublerBalls, 0);
  });
});

describe("🎱 secretOdds — admin's entries list", () => {
  const entries = [
    { uid: "a", name: "Robert", platform: "android", tokens: 319, enteredAt: 1 },
    { uid: "b", name: "Cruz", platform: "android", tokens: 117, enteredAt: 2 },
    { uid: "c", name: "Gary", platform: "android", tokens: 43, enteredAt: 3 },
    { uid: "d", name: "Iris", platform: "ios", tokens: 10, enteredAt: 4 }
  ];
  const invs = {
    a: { perks: {} },
    b: { perks: { stakeMult: 30, secretChance: 3 }, items: { beads: 1, star: 1, cap: 1 }, frostOn: { [GID]: 1766000000000, other: false }, tokenBackGot: { [GID]: 11 } },
    c: { perks: { stakeMult: 10 }, frostOn: { [GID]: false } }
  };
  const g = { winners: [{ uid: "b", name: "Cruz", platform: "android", pool: "android", place: 2 }] };

  test("a ×2 Doubler and items count; the list is most balls first", () => {
    const v = P.secretOdds(g, entries, invs, GID);
    assert.deepEqual(v.rows.map(r => r.uid), ["a", "b", "c", "d"]); // 320, 308.2, 48.3, 11
    const cruz = v.rows.find(r => r.uid === "b");
    assert.equal(cruz.b.doubler, true);
    close(cruz.b.total, P.secretWeight(117, invs.b.perks, true), "Cruz's balls are the draw's");
    close(cruz.b.total, 1 + 117 * 1.3 * 2 + 3, "1 + 117 × 1.3 × 2 + 3");
    // a Doubler taken back off (false) doesn't count
    assert.equal(v.rows.find(r => r.uid === "c").b.doubler, false);
  });
  test("each entry's share is of its own draw's balls (iOS and Android apart)", () => {
    const v = P.secretOdds(g, entries, invs, GID);
    const android = v.pools.android, ios = v.pools.ios;
    assert.equal(android.entries, 3);
    assert.equal(ios.entries, 1);
    close(android.balls, v.rows.filter(r => r.group === "android").reduce((s, r) => s + r.b.total, 0), "android balls");
    close(v.rows.find(r => r.uid === "d").pct, 100, "the only iOS entry has all iOS balls");
    close(v.rows.filter(r => r.group === "android").reduce((s, r) => s + r.pct, 0), 100, "android shares add to 100%");
    close(v.rows[1].pct, 308.2 / (320 + 308.2 + 48.3) * 100, "Cruz's share");
  });
  test("an everyone giveaway is one draw", () => {
    const v = P.secretOdds({ allWinnerCount: 2 }, entries, invs, GID);
    assert.deepEqual(Object.keys(v.pools), ["all"]);
    assert.equal(v.everyone, true);
    close(v.rows.reduce((s, r) => s + r.pct, 0), 100, "shares add to 100%");
  });
  test("draw totals: tokens, items, Doublers used, paid back", () => {
    const p = P.secretOdds(g, entries, invs, GID).pools.android;
    assert.equal(p.tokens, 319 + 117 + 43);
    assert.equal(p.doublers, 1);
    close(p.doublerBalls, 117 * 1.3, "the Doubler's balls");
    close(p.itemBalls, 117 * 0.3 + 43 * 0.1, "items' balls");
    assert.equal(p.extra, 3);
    assert.equal(p.back, 11);
  });
  test("what it really cost: tokens put in less what items paid back", () => {
    const cruz = P.secretOdds(g, entries, invs, GID).rows.find(r => r.uid === "b");
    assert.equal(cruz.back, 11);
    assert.equal(cruz.paid, 106);
  });
  test("the items doing it are named, with what they do (only the giveaway ones)", () => {
    const cruz = P.secretOdds(g, entries, invs, GID).rows.find(r => r.uid === "b");
    assert.deepEqual(cruz.items.map(i => i.id).sort(), ["beads", "star"]);
    assert.ok(cruz.items.find(i => i.id === "beads").perks[0].includes("×1.1"));
  });
  test("winners are marked with their place", () => {
    const v = P.secretOdds(g, entries, invs, GID);
    assert.deepEqual(v.rows.find(r => r.uid === "b").won, { place: 2, pool: "android" });
    assert.equal(v.rows.find(r => r.uid === "a").won, null);
  });
  test("a giveaway without tokens: one ball each, whatever items say", () => {
    const v = P.secretOdds({ tokensAllowed: false }, entries, invs, GID);
    assert.ok(v.rows.every(r => r.b.total === 1 && !r.b.doubler));
    close(v.rows.find(r => r.uid === "b").pct, 100 / 3, "a third of Android");
  });
  test("an entry with no inventory is just its tokens and the free ball", () => {
    const v = P.secretOdds({}, [{ uid: "z", name: "New", platform: "ios", tokens: 5 }], {}, GID);
    assert.equal(v.rows[0].b.total, 6);
    assert.deepEqual(v.rows[0].items, []);
    assert.equal(v.rows[0].paid, 5);
  });
});

// every order the winners can come out in: the exact chance, by brute force
function everyOrder(w, i, k) {
  let p = 0;
  const go = (left, total, prob, depth) => {
    if (depth === k) return;
    for (let j = 0; j < w.length; j++) if (left[j]) {
      const q = prob * w[j] / total;
      if (j === i) { p += q; continue; }
      left[j] = false; go(left, total - w[j], q, depth + 1); left[j] = true;
    }
  };
  go(w.map(() => true), w.reduce((a, b) => a + b, 0), 1, 0);
  return p;
}

describe("🎯 secretWinChance — at least one of the places", () => {
  test("the same as counting every order the winners can come out in", () => {
    const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(11);
    let worst = 0;
    for (let c = 0; c < 120; c++) {
      const n = 2 + Math.floor(rnd() * 7), k = 1 + Math.floor(rnd() * 4);
      const w = Array.from({ length: n }, () => rnd() < 0.3 ? 1 : 1 + Math.round(rnd() * (rnd() < 0.2 ? 2000 : 300) * 10) / 10);
      for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(P.secretWinChance(w, i, k) - everyOrder(w, i, k)));
    }
    assert.ok(worst < 1e-9, "worst difference " + worst);
  });
  test("one place: just the share of the balls", () => {
    close(P.secretWinChance([320, 308.2, 48.3], 1, 1), 308.2 / 676.5, "share");
  });
  test("3 places from 22: far more than the share — and everyone's chances add up to 3", () => {
    const w = [320, 311, 195, 188, 308.2, 114, 44, ...Array.from({ length: 15 }, (_, j) => 1 + j * 3)];
    const all = w.map((_, i) => P.secretWinChance(w, i, 3));
    close(all.reduce((a, b) => a + b, 0), 3, "3 winners in all");
    assert.ok(all[4] > 2.2 * (308.2 / w.reduce((a, b) => a + b, 0)), "308.2 balls: " + all[4]);
  });
  test("equal balls: places ÷ players; more places than players: certain; nothing: 0", () => {
    close(P.secretWinChance([1, 1, 1, 1, 1], 2, 2), 0.4, "2 of 5");
    assert.equal(P.secretWinChance([5, 3], 0, 2), 1);
    assert.equal(P.secretWinChance([5, 3], 0, 0), 0);
    assert.equal(P.secretWinChance([0, 3], 0, 1), 0);
  });
  test("secretOdds: each entry's 🎯 chance of one of its draw's places (the giveaway's winner counts)", () => {
    const entries = [{ uid: "a", platform: "android", tokens: 319 }, { uid: "b", platform: "android", tokens: 117 }, { uid: "c", platform: "android", tokens: 43 }, { uid: "d", platform: "ios", tokens: 10 }];
    const invs = { b: { perks: { stakeMult: 30, secretChance: 3 }, frostOn: { g1: 1 } } };
    const v = P.secretOdds({ androidWinnerCount: 2, iosWinnerCount: 1 }, entries, invs, "g1");
    assert.equal(v.pools.android.places, 2);
    assert.equal(v.pools.ios.places, 1);
    const w = [320, 1 + 117 * 1.3 * 2 + 3, 44]; // (Gary: no items here)
    close(v.rows.find(r => r.uid === "b").win, everyOrder(w, 1, 2) * 100, "Cruz: 1 of 2");
    close(v.rows.find(r => r.uid === "d").win, 100, "the only iOS entry");
    close(v.rows.filter(r => r.group === "android").reduce((s, r) => s + r.win, 0), 200, "2 places");
  });
});

describe("🎯 secretOdds (api/tokens.js): everyone else's balls, for your real chance", () => {
  let db;
  const act = (body) => call("tokens.js", { token: "player-token", body });
  beforeEach(() => {
    db = memoryFirestore();
    db._data.set("users/player1", { name: "Ezra" });
    db._data.set("tokenWallets/player1", { balance: 1000 });
    db._data.set("secretGiveaways/g1", { title: "Big one", expiresAt: Date.now() + 864e5, winners: [], entryCount: 4, androidTokensStaked: 479, iosTokensStaked: 10, androidWinnerCount: 3, iosWinnerCount: 1 });
    db._data.set("secretGiveaways/g1/entries/player1", { platform: "android", tokens: 117 });
    db._data.set("inventories/player1", { items: {}, perks: { stakeMult: 30, secretChance: 3 }, frostOn: { g1: 1766000000000 } });
    db._data.set("secretGiveaways/g1/entries/rob", { platform: "android", tokens: 319 });
    db._data.set("secretGiveaways/g1/entries/gary", { platform: "android", tokens: 43 });
    db._data.set("inventories/gary", { items: {}, perks: { stakeMult: 10 }, frostOn: { g1: false } });
    db._data.set("secretGiveaways/g1/entries/iris", { platform: "ios", tokens: 10 });
    state.db = db;
  });
  test("others: the rest of your draw's balls — items and Doublers in, biggest first, no names", async () => {
    const r = await act({ action: "secretOdds", giveawayId: "g1" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.others, [320, 48.3], "Rob 1 + 319, Gary 1 + 43 × 1.1 — not you, not iOS");
    assert.equal(r.body.group, "android");
    assert.ok(!JSON.stringify(r.body).includes("rob") && !JSON.stringify(r.body).includes("gary"), "no uids");
    // your balls (the page's live ones) + theirs → the draw's very chance
    const mine = P.secretWeight(117, { stakeMult: 30, secretChance: 3 }, true);
    close(P.secretWinChance([mine, ...r.body.others], 0, 3), 1, "3 places, 3 players");
  });
  test("asked again with nothing changed: the same others, from what was kept (private/odds)", async () => {
    await act({ action: "secretOdds", giveawayId: "g1" });
    const kept = db._data.get("secretGiveaways/g1/private/odds");
    assert.equal(kept.balls.android.rob, 320);
    // the kept balls are what's answered (not worked out again)
    db._data.set("secretGiveaways/g1/private/odds", { ...kept, balls: { ...kept.balls, android: { ...kept.balls.android, rob: 999 } } });
    const r = await act({ action: "secretOdds", giveawayId: "g1" });
    assert.deepEqual(r.body.others, [999, 48.3]);
  });
  test("an iOS player gets iOS's draw; an everyone giveaway, everyone", async () => {
    let r = await call("tokens.js", { token: "player-token", body: { action: "secretOdds", giveawayId: "g1" } });
    db._data.set("secretGiveaways/g1/entries/player1", { platform: "ios", tokens: 117 });
    db._data.set("secretGiveaways/g1", { ...db._data.get("secretGiveaways/g1"), itemExtraKey: "x" });
    r = await act({ action: "secretOdds", giveawayId: "g1" });
    assert.deepEqual(r.body.others, [11]);
    db._data.set("secretGiveaways/g1", { ...db._data.get("secretGiveaways/g1"), allWinnerCount: 2, itemExtraKey: "y" });
    r = await act({ action: "secretOdds", giveawayId: "g1" });
    assert.equal(r.body.group, "all");
    assert.deepEqual(r.body.others, [320, 48.3, 11]);
  });
  test("a giveaway without tokens: everyone else is 1 ball", async () => {
    db._data.set("secretGiveaways/g1", { ...db._data.get("secretGiveaways/g1"), tokensAllowed: false });
    const r = await act({ action: "secretOdds", giveawayId: "g1" });
    assert.deepEqual(r.body.others, [1, 1]);
  });
});
