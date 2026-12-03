/* 🏰 The Keep: 🪙 for each of its rare (or better) things the first time you
   find it (api/progress.js keepFinds) — common and uncommon ones pay nothing. The Keep saves in the browser, so the server
   takes the player's word for what they've found — what it must never do is
   pay for a thing twice, or for anything that isn't one of The Keep's.
   Runs on an in-memory database. Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const D = require("../dungeon-core.js");

describe("🏰 The Keep: 🪙 for a new find (api/progress.js keepFinds)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body });
    const wallet = () => db._data.get("tokenWallets/player1") || {};
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 10, lifetimeEarned: 5 });
        state.db = db;
    });

    test("1 🪙 a thing, the first time — counted as earned", async () => {
        assert.equal(D.FIND_TOKENS, 1);
        const r = await act({ action: "keepFinds", ids: ["frost"] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.paid, 1);
        assert.deepEqual(r.body.fresh, ["frost"]);
        assert.deepEqual(r.body.found, ["frost"]);
        assert.equal(r.body.balance, 11);
        assert.equal(wallet().balance, 11);
        assert.equal(wallet().lifetimeEarned, 6, "earned, like Games (the admin's token check adds up)");
        const f = db._data.get("keepFinds/player1");
        assert.deepEqual(Object.keys(f.ids), ["frost"]);
        assert.equal(f.count, 1);
        assert.equal(f.tokens, 1);
    });

    test("never twice for the same thing — asked again, or twice in one go", async () => {
        await act({ action: "keepFinds", ids: ["frost"] });
        const again = await act({ action: "keepFinds", ids: ["frost"] });
        assert.equal(again.status, 200);
        assert.equal(again.body.paid, 0);
        assert.deepEqual(again.body.found, ["frost"], "…and it says what's already paid for (the page remembers it)");
        assert.equal(wallet().balance, 11);
        const dup = await act({ action: "keepFinds", ids: ["ember", "ember", "ember", "frost"] });
        assert.equal(dup.body.paid, 1, "ember once; frost was paid already");
        assert.deepEqual(dup.body.fresh, ["ember"]);
        assert.deepEqual(dup.body.found.sort(), ["ember", "frost"]);
        assert.equal(wallet().balance, 12);
        assert.equal(wallet().lifetimeEarned, 7);
    });

    test("several at once (what you'd found before this) — and never more than The Keep's 88 rare-or-better things", async () => {
        const all = Object.keys(D.ITEMS).filter(D.findPays);
        assert.equal(all.length, 88);
        assert.ok(all.every(id => ["rare", "epic", "legendary"].includes(D.ITEMS[id].rarity)));
        const r = await act({ action: "keepFinds", ids: all });
        assert.equal(r.body.paid, all.length * D.FIND_TOKENS);
        assert.equal(wallet().balance, 10 + all.length);
        const more = await act({ action: "keepFinds", ids: all });
        assert.equal(more.body.paid, 0, "everything's paid for: nothing more, ever");
        assert.equal(wallet().balance, 10 + all.length);
        assert.equal(db._data.get("keepFinds/player1").tokens, all.length);
    });

    test("only The Keep's own rare-or-better things count: common ones, made-up ids, the app's items, odd values — nothing paid", async () => {
        // common and uncommon things (bone, iron scrap) never pay
        assert.equal(D.ITEMS.bone.rarity, "common"); assert.equal(D.ITEMS.iron.rarity, "uncommon");
        assert.equal(D.findPays("bone"), false); assert.equal(D.findPays("frost"), true);
        for (const ids of [["bone"], ["iron", "herb"], ["notAThing"], ["crown"], ["__proto__"], ["constructor"], ["toString"], [42], [null], [{ id: "frost" }], [], undefined, "frost"]) {
            const r = await act({ action: "keepFinds", ids });
            assert.equal(r.status, 400, JSON.stringify(ids));
        }
        const mixed = await act({ action: "keepFinds", ids: ["notAThing", "bone", "frost", "iron", "__proto__"] });
        assert.equal(mixed.body.paid, 1, "the real one only");
        assert.equal(wallet().balance, 11);
        const tooMany = await act({ action: "keepFinds", ids: Array(201).fill("frost") });
        assert.equal(tooMany.status, 400);
        assert.equal(wallet().balance, 11);
    });

    test("each account is paid for its own finds", async () => {
        db._data.set("users/player2", { name: "Bo" });
        await act({ action: "keepFinds", ids: ["frost"] });
        const r = await act({ action: "keepFinds", ids: ["frost"] }, "player2-token");
        assert.equal(r.body.paid, 1);
        assert.equal(db._data.get("tokenWallets/player2").balance, 1, "a wallet that wasn't there yet");
        assert.equal(wallet().balance, 11);
    });

    test("signed in only; a restricted account gets nothing", async () => {
        const anon = await call("progress.js", { body: { action: "keepFinds", ids: ["frost"] } });
        assert.equal(anon.status, 401);
        db._data.set("users/player1", { name: "Ezra", banned: true, banUntil: 0 });
        const r = await act({ action: "keepFinds", ids: ["frost"] });
        assert.equal(r.status, 403);
        assert.equal(wallet().balance, 10);
        assert.equal(db._data.has("keepFinds/player1"), false);
    });
});

describe("☁️ The Keep's progress on your account (api/progress.js keepLoad / keepSave)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body });
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 10 });
        state.db = db;
    });
    test("nothing kept yet: an empty answer; kept: the same save back, on any device", async () => {
        const none = await act({ action: "keepLoad" });
        assert.equal(none.status, 200); assert.equal(none.body.save, null);
        const save = { t: Date.now() - 1000, story: { cleared: { south: true } }, gold: 120 };
        const put = await act({ action: "keepSave", save });
        assert.equal(put.status, 200, JSON.stringify(put.body));
        const back = await act({ action: "keepLoad" });
        assert.deepEqual(back.body.save, save);
        assert.equal(back.body.t, save.t);
        assert.equal((await act({ action: "keepLoad" }, "player2-token")).body.save, null, "your save is yours: someone else gets theirs");
        assert.equal(db._data.get("tokenWallets/player1").balance, 10, "keeping it pays nothing");
    });
    test("no save, a list, a giant one, no sign-in — refused; a time from the future is pulled back to now", async () => {
        assert.equal((await act({ action: "keepSave" })).status, 400);
        assert.equal((await act({ action: "keepSave", save: [1, 2] })).status, 400);
        assert.equal((await act({ action: "keepSave", save: { junk: "x".repeat(D.SAVE_MAX) } })).status, 400);
        assert.equal((await act({ action: "keepSave", save: { a: 1 } }, null)).status, 401);
        const r = await act({ action: "keepSave", save: { t: Date.now() + 9e9 } });
        assert.ok(r.body.t <= Date.now());
    });
});

describe("🛡️ Story 1's reward on your account (api/progress.js keepStoryReward)", () => {
    let db;
    const act = (body, token = "player-token") => call("progress.js", { token, body });
    beforeEach(() => {
        db = memoryFirestore();
        db._data.set("users/player1", { name: "Ezra" });
        db._data.set("tokenWallets/player1", { balance: 10 });
        state.db = db;
    });
    const kept = (cleared) => db._data.set("keepSaves/player1", { json: JSON.stringify({ t: 1, story: { cleared } }), t: 1 });
    test("not done (or nothing kept) — refused; done — the Warden's Crest, once", async () => {
        assert.match((await act({ action: "keepStoryReward", story: 1 })).body.error, /Finish the story first/);
        kept({ south: true, west: true, east: true });
        assert.equal((await act({ action: "keepStoryReward", story: 1 })).status, 400, "the north road isn't cleared");
        kept({ south: true, west: true, east: true, north: true });
        const r = await act({ action: "keepStoryReward", story: 1 });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual([r.body.already, r.body.item], [false, "kp_warden"]);
        const inv = db._data.get("inventories/player1");
        assert.ok(inv.items.kp_warden, "on your account"); assert.equal(inv.items.kp_warden.from, "keep:story1");
        assert.equal(inv.perks.loginStardust, 10, "its perk counts");
        const again = await act({ action: "keepStoryReward", story: 1 });
        assert.equal(again.body.already, true, "once");
        assert.equal((await act({ action: "keepStoryReward", story: 2 })).status, 400, "no such story yet");
        assert.equal((await act({ action: "keepStoryReward", story: 1 }, null)).status, 401);
    });
    test("it can't be bought or drawn from a chest", () => {
        const P = require("../progress-core.js");
        assert.equal(P.buyPrice("kp_warden"), null);
        assert.ok(!P.chestPool("2026-12-02").some(x => x.id === "kp_warden"));
    });
});
