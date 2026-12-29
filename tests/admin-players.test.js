/* 🔎 Finding a player, 💳 buyers, and 🎮 giving things in the games — the admin's tools (2026-12-24).
   The bug: someone who bought tokens but never saved a profile has no users/{uid} record, so the admin's lookups
   (which read only that record) said "no account" for their email — and for their uid, the one with the most
   tokens. These check that every way of finding someone works without that record, that the admin can open and
   give to such an account, that everyone who's bought something is listed, and that what's given in 🏯 Gatekeepers,
   ⚔️ Warband and 🏰 The Keep lands where each game reads it.
   Runs on an in-memory database (api-harness.js). Run:  npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { state, memoryFirestore, call } = require("./api-harness");
const GK = require("../gatekeepers-core.js");
const W = require("../warband-core.js");
const D = require("../dungeon-core.js");

const BUYER = "BuyerNoProfile0000000000001"; // signed in, bought tokens, never saved a profile
const tokens = (body) => call("tokens.js", { token: "admin-token", body });
const games = (body, token = "admin-token") => call("games.js", { token, body });
let db;
beforeEach(() => {
    db = memoryFirestore();
    state.db = db;
    state.paypal = null;
    state.authUsers = {
        [BUYER]: { email: "Big.Spender@Gmail.com", displayName: "Big Spender", metadata: { creationTime: "Mon, 01 Dec 2026 10:00:00 GMT", lastSignInTime: "Tue, 23 Dec 2026 10:00:00 GMT" } },
        player1: { email: "ezra@example.com", displayName: "Ezra G" }
    };
    // the buyer: a wallet with the most tokens and a pack — but no users/{uid}, no public profile, no reserved name
    db._data.set(`tokenWallets/${BUYER}`, { balance: 900, lifetimePurchased: 900 });
    db._data.set("processedPaypalCaptures/CAP1", { uid: BUYER, packId: "p900", orderId: "ORDER1", tokensGranted: 900, amount: "49.99", currency: "SGD", source: "checkout", processedAt: 2000 });
    // a player with a profile
    db._data.set("users/player1", { name: "Ezra", email: "ezra@example.com" });
    db._data.set("publicProfiles/player1", { name: "Ezra", nameLower: "ezra" });
    db._data.set("usernames/ezra", { uid: "player1", name: "Ezra" });
    db._data.set("tokenWallets/player1", { balance: 30, lifetimeEarned: 30 });
    db._data.set("processedPaypalSales/SALE1", { uid: "player1", planKey: "vip", tokensGranted: 50, processedAt: 1000 });
});

describe("🔎 finding a player with no profile saved (api/tokens.js adminFindUsers)", () => {
    test("by uid — the one with the most tokens, copied from the wallets", async () => {
        const r = await tokens({ action: "adminFindUsers", q: BUYER });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.results.length, 1);
        const p = r.body.results[0];
        assert.equal(p.uid, BUYER);
        assert.equal(p.name, "Big Spender", "the sign-in account's name, when there's no profile");
        assert.equal(p.hasProfile, false);
        assert.equal(p.balance, 900);
        assert.equal(p.purchases, 1);
        assert.deepEqual(p.why, ["uid"]);
    });
    test("by the email they sign in with — any case", async () => {
        for (const q of ["big.spender@gmail.com", "BIG.SPENDER@GMAIL.COM", "  Big.Spender@Gmail.com "]) {
            const r = await tokens({ action: "adminFindUsers", q });
            assert.equal(r.status, 200);
            assert.deepEqual(r.body.results.map(x => x.uid), [BUYER], q);
            assert.equal(r.body.results[0].signInEmail, "big.spender@gmail.com");
            assert.ok(r.body.results[0].why.includes("sign-in email"));
        }
    });
    test("by the email on their PayPal receipt (another than the sign-in one)", async () => {
        db._data.set("processedPaypalCaptures/CAP1", { ...db._data.get("processedPaypalCaptures/CAP1"), payerEmail: "paypal.wallet@hotmail.com" });
        const r = await tokens({ action: "adminFindUsers", q: "PayPal.Wallet@hotmail.com" });
        assert.deepEqual(r.body.results.map(x => x.uid), [BUYER]);
        assert.deepEqual(r.body.results[0].why, ["PayPal email"]);
        assert.deepEqual(r.body.results[0].payerEmails, ["paypal.wallet@hotmail.com"]);
    });
    test("by name — exact, reserved, or how it starts, any case", async () => {
        db._data.set("publicProfiles/p3", { name: "Ezralynn", nameLower: "ezralynn" });
        const r = await tokens({ action: "adminFindUsers", q: "EZR" });
        assert.deepEqual(r.body.results.map(x => x.uid).sort(), ["p3", "player1"]);
        const exact = await tokens({ action: "adminFindUsers", q: "ezra" });
        const ez = exact.body.results.find(x => x.uid === "player1");
        assert.ok(ez.why.includes("name"));
        assert.equal(ez.email, "ezra@example.com");
        assert.equal(ez.hasProfile, true);
    });
    test("nothing found → an empty list (not an error); nothing typed → 400", async () => {
        const r = await tokens({ action: "adminFindUsers", q: "nobody@nowhere.com" });
        assert.equal(r.status, 200);
        assert.deepEqual(r.body.results, []);
        assert.equal((await tokens({ action: "adminFindUsers", q: "  " })).status, 400);
    });
    test("only the admin", async () => {
        const r = await call("tokens.js", { token: "player-token", body: { action: "adminFindUsers", q: BUYER } });
        assert.equal(r.status, 403);
    });
});

describe("👤 opening and giving to an account with no profile", () => {
    test("adminUserTokens opens it (it said: No account with that user id)", async () => {
        const r = await tokens({ action: "adminUserTokens", uid: BUYER });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.name, "Big Spender");
        assert.equal(r.body.balance, 900);
        assert.equal(r.body.hasProfile, false);
        assert.equal(r.body.signInEmail, "big.spender@gmail.com");
        assert.equal(r.body.purchases.length, 1);
        assert.ok(r.body.createdAt > 0 && r.body.lastSignIn > r.body.createdAt);
    });
    test("tokens can be given to it", async () => {
        const r = await tokens({ action: "adminAdjust", uid: BUYER, mode: "add", amount: 100, reason: "thanks", notify: false });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(db._data.get(`tokenWallets/${BUYER}`).balance, 1000);
    });
    test("an account that doesn't exist anywhere is still refused", async () => {
        const r = await tokens({ action: "adminUserTokens", uid: "NoSuchUser000000000000000001" });
        assert.equal(r.status, 404);
    });
});

describe("💳 buyers, 🏦 the most tokens, 📧 PayPal emails", () => {
    test("everyone who's bought something, with what and how much — newest first", async () => {
        db._data.set("processedPaypalCaptures/CAP2", { uid: BUYER, packId: "p100", orderId: "ORDER2", tokensGranted: 100, amount: "5.99", currency: "SGD", processedAt: 3000 });
        db._data.set("processedPaypalSales/SALE1", { ...db._data.get("processedPaypalSales/SALE1"), processedAt: 4000 }); // (the newest: first)
        const r = await tokens({ action: "adminBuyers" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.buyers.map(b => b.uid), ["player1", BUYER]);
        const b = r.body.buyers[1];
        assert.equal(b.name, "Big Spender");
        assert.equal(b.hasProfile, false);
        assert.equal(b.signInEmail, "big.spender@gmail.com");
        assert.equal(b.packs, 2);
        assert.equal(b.tokens, 1000);
        assert.deepEqual(b.spent, { SGD: 55.98 });
        assert.equal(b.list[0].at, 3000);
        assert.equal(r.body.buyers[0].plans, 1);
        assert.equal(r.body.buyers[0].name, "Ezra");
        assert.deepEqual(r.body.totals, { buyers: 2, purchases: 3, tokens: 1050, spent: { SGD: 55.98 } });
    });
    test("the biggest balances, with their names", async () => {
        const r = await tokens({ action: "adminTopWallets" });
        assert.deepEqual(r.body.top.map(t => [t.uid, t.balance, t.name]), [[BUYER, 900, "Big Spender"], ["player1", 30, "Ezra"]]);
    });
    test("📧 older payments' PayPal emails, from PayPal — once each", async () => {
        db._data.set("users/player1", { ...db._data.get("users/player1"), vipSubscriptionId: "I-SUB123" });
        state.paypal = {
            "/v2/checkout/orders/ORDER1": [200, { id: "ORDER1", payer: { email_address: "Receipt@Mail.com" } }],
            "/v1/billing/subscriptions/I-SUB123": [200, { id: "I-SUB123", subscriber: { email_address: "ezra.pays@mail.com" } }]
        };
        const r = await tokens({ action: "adminFillPayerEmails" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.asked, 2);
        assert.equal(r.body.filled, 2);
        assert.equal(db._data.get("processedPaypalCaptures/CAP1").payerEmail, "receipt@mail.com");
        assert.equal(db._data.get("processedPaypalSales/SALE1").payerEmail, "ezra.pays@mail.com");
        const found = await tokens({ action: "adminFindUsers", q: "receipt@mail.com" });
        assert.deepEqual(found.body.results.map(x => x.uid), [BUYER], "then the buyer is found by it");
        const again = await tokens({ action: "adminFillPayerEmails" });
        assert.equal(again.body.asked, 0, "not asked twice");
    });
    test("📧 PayPal doesn't know the order → marked checked, not asked again", async () => {
        const r = await tokens({ action: "adminFillPayerEmails" });
        assert.equal(r.body.filled, 0);
        assert.equal(db._data.get("processedPaypalCaptures/CAP1").payerChecked, true);
        assert.equal((await tokens({ action: "adminFillPayerEmails" })).body.asked, 0);
    });
    test("a new pack keeps the PayPal email (lower-cased)", async () => {
        const { creditTokenPack, getPack, packPrice, PACK_CURRENCY } = require("../api/_lib.js");
        const r = await creditTokenPack(db, { captureId: "CAPNEW", uid: "player1", packId: "small", orderId: "O9", amount: { value: packPrice(getPack("small")), currency_code: PACK_CURRENCY }, source: "checkout", payerEmail: " New.Buyer@Mail.COM " });
        assert.equal(r.credited, true, JSON.stringify(r));
        assert.equal(db._data.get("processedPaypalCaptures/CAPNEW").payerEmail, "new.buyer@mail.com");
    });
});

describe("📧 new payments keep the PayPal email", () => {
    test("a pack bought at checkout (api/token-packs.js)", async () => {
        const { getPack, packPrice, PACK_CURRENCY } = require("../api/_lib.js");
        const amount = { value: packPrice(getPack("small")), currency_code: PACK_CURRENCY };
        state.paypal = { "/v2/checkout/orders/ORDCHK1": [200, { id: "ORDCHK1", status: "COMPLETED", payer: { email_address: "Checkout.Payer@Mail.com" },
            purchase_units: [{ custom_id: "pack:small:player1", amount, payments: { captures: [{ id: "CAPCHK1", status: "COMPLETED", amount }] } }] }] };
        const r = await call("token-packs.js", { token: "player-token", body: { action: "captureOrder", orderID: "ORDCHK1" } });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(db._data.get("processedPaypalCaptures/CAPCHK1").payerEmail, "checkout.payer@mail.com");
    });
    test("a plan month (api/paypal-webhook.js PAYMENT.SALE.COMPLETED)", async () => {
        process.env.PAYPAL_VIP_PLAN_ID = "P-VIPTEST";
        state.paypal = {
            "/v1/notifications/verify-webhook-signature": [200, { verification_status: "SUCCESS" }],
            "/v1/billing/subscriptions/I-SUBNEW": [200, { id: "I-SUBNEW", status: "ACTIVE", plan_id: "P-VIPTEST", custom_id: "player1", subscriber: { email_address: "Sub.Payer@Mail.com" } }]
        };
        const ev = { id: "WH-1", event_type: "PAYMENT.SALE.COMPLETED", resource: { id: "SALENEW", billing_agreement_id: "I-SUBNEW", state: "completed" } };
        const text = JSON.stringify(ev);
        const r = await call("paypal-webhook.js", { body: JSON.parse(text), rawBody: text });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(db._data.get("processedPaypalSales/SALENEW").payerEmail, "sub.payer@mail.com");
        delete process.env.PAYPAL_VIP_PLAN_ID;
    });
});

describe("🎮 giving things in the games (api/games.js → api/_admin-games.js)", () => {
    const gkAcct = () => GK.cleanAccount(JSON.parse(db._data.get(`gkPlayers/${BUYER}`).data));
    test("only the admin — a player is refused before anything's read", async () => {
        for (const action of ["adminGameView", "adminGameGive", "adminKeepCancel"]) {
            const r = await games({ action, uid: BUYER, game: "gk", crowns: 5 }, "player-token");
            assert.equal(r.status, 403, action);
        }
        assert.equal(db._data.has(`gkPlayers/${BUYER}`), false);
    });
    test("🏯 Gatekeepers: 👑 ✴️, troops and heroes, chests — into the account", async () => {
        const units = ["accurateMerida", "archer"];
        const r = await games({ action: "adminGameGive", uid: BUYER, game: "gk", crowns: 5000, stones: 40, units, chests: ["royal", "gold"], reason: "thanks", notify: true });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const p = gkAcct();
        assert.equal(p.crowns, 5000);
        assert.equal(p.stones, 40);
        assert.deepEqual(p.units.map(u => u.k), units);
        assert.deepEqual(p.chests.map(c => c.t), ["royal", "gold"]);
        assert.equal(r.body.notStarted, true, "they haven't picked a hero yet — it's said");
        assert.match(r.body.text, /👑 5,000 crowns · ✴️ 40 gatestones · 🧙 Merida \(epic hero\) · 🛡️ .+ · 👑 Royal chest · 🥇 Golden chest/);
        const log = db._docs("adminGameGrants");
        assert.equal(log.length, 1);
        assert.equal(log[0].uid, BUYER);
        assert.equal(log[0].reason, "thanks");
        const inbox = db._docs(`users/${BUYER}/personalNotifications`);
        assert.equal(inbox.length, 1);
        assert.match(inbox[0].body, /in your account in the game now/);
        // given again: added to what's there; picking the first hero afterwards still works
        await games({ action: "adminGameGive", uid: BUYER, game: "gk", crowns: 1 });
        assert.equal(gkAcct().crowns, 5001);
        const pick = await call("games.js", { token: "player-token", body: { action: "gkGet" } }); // (another player: untouched)
        assert.equal(pick.status, 200);
        assert.equal(pick.body.me.crowns, 0);
    });
    test("🏯 refused: a unit or chest not in the game, too many chests, nothing", async () => {
        assert.equal((await games({ action: "adminGameGive", uid: BUYER, game: "gk", units: ["notAUnit"] })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: BUYER, game: "gk", chests: ["diamond"] })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: BUYER, game: "gk", crowns: -5 })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: BUYER, game: "gk" })).status, 400);
        const p = GK.newAccount(); for (let i = 0; i < GK.MAX_CHESTS - 1; i++) GK.addChest(p, "wood");
        db._data.set(`gkPlayers/${BUYER}`, { data: JSON.stringify(p) });
        const full = await games({ action: "adminGameGive", uid: BUYER, game: "gk", chests: ["wood", "wood"] });
        assert.equal(full.status, 400);
        assert.match(full.body.error, /room for 1 more chest/);
        assert.equal(db._docs("adminGameGrants").length, 0, "nothing logged when nothing's given");
    });
    test("⚔️ Warband: 🎖️, a commander, its shards, a chest opened", async () => {
        const k = W.CMD_KEYS.find(x => !W.CMD_START.includes(x));
        const r = await games({ action: "adminGameGive", uid: BUYER, game: "wb", medals: 500, cmd: k, shards: { k, n: 30 }, chest: "royal" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const meta = W.metaOf(db._data.get(`warbandPlayers/${BUYER}`));
        assert.ok(meta.cmds[k], "the commander is theirs");
        assert.ok(meta.medals >= 500 + W.CHESTS.royal.lo, "medals given, and the chest's");
        assert.ok(meta.cmds[k].sh >= 30, "its shards");
        assert.match(r.body.text, /🎖️ \d+/);
        assert.match(r.body.text, new RegExp(W.COMMANDERS[k].name));
        // shards for a commander they don't have: refused
        const other = W.CMD_KEYS.find(x => !meta.cmds[x]);
        const no = await games({ action: "adminGameGive", uid: BUYER, game: "wb", shards: { k: other, n: 5 } });
        assert.equal(no.status, 400);
        assert.match(no.body.error, /don't have/);
        assert.equal((await games({ action: "adminGameGive", uid: BUYER, game: "wb", cmd: "nobody" })).status, 400);
    });
    test("⚔️ the rest of the Warband record isn't touched (trophies, the road)", async () => {
        db._data.set(`warbandPlayers/${BUYER}`, { rank: { season: "2026-12", rp: 777, best: 2, top: 800, played: 9 }, medals: 10, road: { season: "2026-12", got: [] }, name: "Big" });
        await games({ action: "adminGameGive", uid: BUYER, game: "wb", medals: 5 });
        const x = db._data.get(`warbandPlayers/${BUYER}`);
        assert.equal(x.medals, 15);
        assert.equal(x.rank.rp, 777);
        assert.equal(x.name, "Big");
        assert.deepEqual(x.road, { season: "2026-12", got: [] });
    });
    test("🏰 The Keep: waits for them, comes once, can be taken back till then", async () => {
        const gear = Object.keys(D.ITEMS).find(id => D.isGear(id)), mat = Object.keys(D.ITEMS).find(id => D.ITEMS[id].kind === "mat");
        const r = await games({ action: "adminGameGive", uid: "player1", game: "keep", gold: 250, xp: 1000, items: [{ id: gear, n: 2, r: "legendary" }, { id: mat, n: 7 }], reason: "for the bug report" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.waiting, true);
        const r2 = await games({ action: "adminGameGive", uid: "player1", game: "keep", gold: 1 });
        // the player's page asks for them…
        const got = await call("progress.js", { token: "player-token", body: { action: "keepGifts" } });
        assert.equal(got.status, 200, JSON.stringify(got.body));
        assert.equal(got.body.gifts.length, 2);
        const g = got.body.gifts[0];
        assert.equal(g.gold, 250);
        assert.equal(g.xp, 1000);
        assert.deepEqual(g.items, [{ id: gear, n: 2, r: "legendary" }, { id: mat, n: 7 }]);
        assert.equal(g.note, "for the bug report");
        assert.match(g.text, /🔶 250 shards · ⭐ 1,000 XP/);
        // …the admin takes the 2nd back before it arrives
        const view = await games({ action: "adminGameView", uid: "player1" });
        assert.equal(view.body.keep.pending.length, 2);
        const gid2 = view.body.keep.pending[1].gid;
        assert.equal((await games({ action: "adminKeepCancel", uid: "player1", gid: gid2 })).status, 200);
        assert.equal((await games({ action: "adminKeepCancel", uid: "player1", gid: gid2 })).status, 409, "only once");
        // …the page says the first is in: off the list, so it doesn't come again
        const ack = await call("progress.js", { token: "player-token", body: { action: "keepGiftsAck", ids: [g.gid, gid2] } });
        assert.equal(ack.body.done, 1);
        const after = await call("progress.js", { token: "player-token", body: { action: "keepGifts" } });
        assert.deepEqual(after.body.gifts, []);
        assert.equal(r2.status, 200);
        // another player sees none of it
        const other = await call("progress.js", { token: "player2-token", body: { action: "keepGifts" } });
        assert.deepEqual(other.body.gifts, []);
    });
    test("🏰 refused: a thing The Keep hasn't, a rarity it hasn't, a count out of range", async () => {
        const gear = Object.keys(D.ITEMS).find(id => D.isGear(id));
        assert.equal((await games({ action: "adminGameGive", uid: "player1", game: "keep", items: [{ id: "excalibur" }] })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: "player1", game: "keep", items: [{ id: gear, r: "mythic" }] })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: "player1", game: "keep", items: [{ id: gear, n: 0 }] })).status, 400);
        assert.equal((await games({ action: "adminGameGive", uid: "player1", game: "chess", gold: 5 })).status, 400);
    });
    test("👀 what they have in each game, and the lists to give from", async () => {
        await games({ action: "adminGameGive", uid: BUYER, game: "gk", crowns: 50, units: ["archer"] });
        db._data.set(`keepSaves/${BUYER}`, { json: JSON.stringify({ v: 2, gold: 321, cls: "knight" }), lv: 7, kills: 99, updatedAt: 5 });
        const r = await games({ action: "adminGameView", uid: BUYER });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.gk.crowns, 50);
        assert.equal(r.body.gk.units[0].k, "archer");
        assert.equal(r.body.wb, null, "never played Warband");
        assert.deepEqual([r.body.keep.lv, r.body.keep.gold, r.body.keep.cls], [7, 321, "Knight"]);
        assert.equal(r.body.log.length, 1);
        const C = r.body.catalog;
        assert.ok(C.gkUnits.length > 50 && C.gkUnits.some(u => u.type === "hero") && C.gkUnits.some(u => u.type === "troop"));
        assert.deepEqual(C.gkChests.map(c => c.t), GK.CHEST_ORDER);
        assert.equal(C.wbCmds.length, W.CMD_KEYS.length);
        assert.equal(C.keepItems.length, Object.keys(D.ITEMS).length);
        assert.deepEqual(C.gearRarities, ["common", "uncommon", "rare", "epic", "legendary"]);
    });
});

describe("🏰 a gift had on either device stays had (dungeon-core.js mergeSaves)", () => {
    test("save.gifts from both", () => {
        const m = D.mergeSaves({ t: 1, gifts: { a: 1 } }, { t: 2, gifts: { b: 2 } });
        assert.deepEqual(m.gifts, { a: 1, b: 2 });
    });
});

// 2026-12-30, the user: "in admin allow me to search based on items, e.g. i search items and then the people who own the items
// pop up. and sort the items and styles nicely next time so i know whats what easily"
describe("🎒 who owns an item (api/tokens.js adminItemOwners) · 🗂️ where each thing comes from (PC.sourceOf)", () => {
    const P = require("../progress-core.js");
    test("everyone with it — newest first, when and how, their name and emails (no profile saved too); nobody else", async () => {
        db._data.set("inventories/early1", { items: { ticket: { at: 100, from: "buy" } } });
        db._data.set(`inventories/${BUYER}`, { items: { ticket: { at: 300, from: "admin" }, raffle: { at: 5 } } });
        db._data.set("inventories/player1", { items: { ticket: { at: 900, from: "warband" } } });
        db._data.set("inventories/mid1", { items: { ticket: { at: 500, from: "deal" } } });
        db._data.set("inventories/player2", { items: { raffle: { at: 7, from: "buy" } } });
        const r = await tokens({ action: "adminItemOwners", id: "ticket" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.owners.map(o => [o.uid, o.at, o.from]), [["player1", 900, "warband"], ["mid1", 500, "deal"], [BUYER, 300, "admin"], ["early1", 100, "buy"]], "newest first");
        assert.deepEqual([r.body.owners[0].name, r.body.owners[2].name], ["Ezra", "Big Spender"]);
        assert.deepEqual([r.body.owners[0].email, r.body.owners[2].signInEmail, r.body.owners[2].hasProfile, r.body.more], ["ezra@example.com", "big.spender@gmail.com", false, false]);
        const none = await tokens({ action: "adminItemOwners", id: "jackpot" });
        assert.deepEqual([none.status, none.body.owners], [200, []], "nobody owns it");
        const raffle = await tokens({ action: "adminItemOwners", id: "raffle" });
        assert.deepEqual(raffle.body.owners.map(o => [o.uid, o.from]), [["player2", "buy"], [BUYER, ""]], "one from the chest has no `from`");
    });
    test("admin only; a real item or style", async () => {
        assert.equal((await call("tokens.js", { token: "player-token", body: { action: "adminItemOwners", id: "ticket" } })).status, 403);
        for (const id of ["nope", "__proto__", "constructor", "", 5, "items.x", null]) assert.equal((await tokens({ action: "adminItemOwners", id })).status, 400, String(id));
        assert.equal((await tokens({ action: "adminItemOwners", id: "hb_pumpkin" })).status, 200, "a style too");
    });
    test("🗂️ every item and style has one source, in SOURCES — the chest, sets, calendars, events, the Heart Spin / Shop, The Keep, achievements, Super Supporter", () => {
        const all = [...P.ITEMS, ...P.STYLES], keys = P.SOURCES.map(s => s[0]);
        all.forEach(x => { const s = P.sourceOf(x.id); assert.ok(s && keys.includes(s.k) && s.name, x.id); });
        assert.deepEqual(all.filter(x => P.sourceOf(x.id).k === "other").map(x => x.id), [], "nothing left as Other");
        const k = (id) => [P.sourceOf(id).k, P.sourceOf(id).detail];
        assert.deepEqual(k("raffle"), ["chest", "buy ✨ 2,000"]);
        assert.deepEqual(k("h_king"), ["event", "🎃 Halloween 2026 (Trick or Treat, 31 Oct)"]);
        assert.deepEqual(k("hs_bunny"), ["heartSpin", ""]);
        assert.deepEqual(k("a_pass"), ["ach", "🎡 Weekly Regular — its last tier"]);
        assert.deepEqual(k("cs_hair"), ["set", "Celestial Set"]);
        assert.equal(P.sourceOf("kp_warden").k, "keep");
        assert.ok(all.some(x => P.sourceOf(x.id).k === "cal" && / · ⭐ Premium$/.test(P.sourceOf(x.id).detail)) && all.some(x => / · free$/.test((P.sourceOf(x.id) || {}).detail)));
        assert.deepEqual(P.sourceOf("nope"), null);
        assert.equal(P.sourceOf("__proto__"), null);
        all.forEach(x => assert.match(x.id, /^[A-Za-z_][A-Za-z0-9_]*$/, "an id that's a plain field name (the owners search orders by items.<id>)"));
    });
    test("the admin page: 🎒 Who owns an item?, and the item lists grouped by source (not 'Achievement-only items')", () => {
        const html = require("fs").readFileSync(require("path").join(__dirname, "..", "admin.html"), "utf8");
        assert.match(html, /<h3[^>]*>🎒 Who owns an item\?<\/h3>/);
        assert.match(html, /AppState\.adminTokens\("adminItemOwners", \{ id \}\)/);
        assert.match(html, /return PC\.SOURCES\.map\(\(\[k, name\]\) =>/);
        assert.doesNotMatch(html, /<optgroup label="Achievement-only items">/);
    });
});
