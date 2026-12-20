/* 🏷️ World Chat with no name yet: refused — you'd show as "Commander" and nobody could find you. The page sends you to
   your Profile to pick one (✏️ Set my name); DMs ask the same. Run: npm test */
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { state, memoryFirestore, call, ADMIN_UID } = require("./api-harness");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const send = (body, token = "player-token") => call("chat.js", { token, body: { action: "send", ...body } });
const posted = (db) => [...db._data.keys()].filter(k => k.startsWith("worldChat/"));
let db;
beforeEach(() => { db = memoryFirestore(); state.db = db; });

describe("🏷️ World Chat needs a name", () => {
    test("no name (none, blank, spaces): refused, nothing posted — the words the page knows", async () => {
        for (const pub of [null, {}, { name: "" }, { name: "   " }, { name: 7 }]) {
            db = memoryFirestore(); state.db = db;
            if (pub) db._data.set("publicProfiles/player1", pub);
            const r = await send({ text: "hello" });
            assert.equal(r.status, 403, JSON.stringify(pub));
            assert.equal(r.body.error, "Set an in-game name in your profile before you chat.");
            assert.deepEqual(posted(db), []);
        }
    });
    test("with a name: posted under it", async () => {
        db._data.set("publicProfiles/player1", { name: "  Ezra ", avatar: "" });
        const r = await send({ text: "hello" });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const ids = posted(db);
        assert.equal(ids.length, 1);
        assert.equal(db._data.get(ids[0]).name, "Ezra");
    });
    test("the admin: posts either way", async () => {
        const r = await send({ text: "notice" }, "admin-token");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(db._data.get(posted(db)[0]).uid, ADMIN_UID);
    });
    test("📄 the page: World Chat and DMs ask first (what you typed stays); the box offers ✏️ Set my name → your Profile's name box", () => {
        const social = read("social.html"), app = read("appState.js"), index = read("index.html");
        assert.match(social, /window\.needNameFirst = async function \(what\)/);
        assert.match(social, /if \(await window\.needNameFirst\("chat"\)\) return; \/\/ 🏷️\n            \/\/ on screen straight away/, "World Chat: before the message is put up");
        assert.match(social, /if \(await window\.needNameFirst\("message"\)\) return; \/\/ 🏷️\n    \/\/ on screen straight away/, "DMs: the same");
        assert.match(social, /const needName = \/\^Set \(an in-game name\|your name\)\/i\.test/);
        assert.match(social, /<button class="btn-primary" id="infoModalNameBtn" onclick="goSetName\(\)" hidden>✏️ Set my name<\/button>/);
        assert.match(social, /window\.top\.openProfileName\(\)/);
        assert.match(index, /window\.openProfileName = async function \(\) \{\n\s+showProfileTab\("edit"\);\n\s+await goToPage\("profile"\);\n\s+const i = document\.getElementById\("profileNameInput"\);/);
        assert.match(app, /if \(!profile\.name\) throw new Error\("Set an in-game name in your profile before you message\."\);/);
        // every "set a name" message in the site matches the button's test
        const msgs = [...(app + social).matchAll(/"(Set an in-game name[^"]*)"|`(Set an in-game name[^`]*)`/g)].map(m => m[1] || m[2]);
        assert.ok(msgs.length >= 8, msgs.length);
        msgs.forEach(m => assert.match(m, /^Set (an in-game name|your name)/i));
    });
});
