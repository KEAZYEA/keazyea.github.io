/* ⏎ 👀 👘 (2026-12-28, the user: "every enter be it both in phone or computer, be it for replies normal post is a
   newline … also in profile sometimes the images shown is different from the image they have in their profile … also
   profile should have the standard skins … e.g. i bought christmas skin, i can equip it with a click of a button"):
   - Social: every box you write in (a comment / a reply, 📜 Lore, 📋 tier lists, 🌍 World Chat, ✉️ DMs) — Enter is a
     new line, on a phone and a computer; Send sends, and on a keyboard Ctrl+Enter / ⌘+Enter (never an IME's Enter)
   - your Profile's "👀 How others see you" draws your saved card, live — what everyone else sees — never your old
     photo while loading, never the page's own older copy
   - 👘 Your sets (Profile and Wardrobe): each set you've got, one tap puts every piece of it you own on
   The functions are taken from social.html / index.html themselves. Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const social = read("social.html"), index = read("index.html");
const P = require("../progress-core.js"), C = require("../character-core.js");
function fn(src, head) {
  const start = src.indexOf(head);
  assert.ok(start > 0, "found: " + head);
  const end = src.indexOf("\n        }\n", start);
  return src.slice(start, end + 10);
}

describe("⏎ Enter is a new line in every box you write in", () => {
  const body = fn(social, "        function sendOnCtrlEnter(el, send) {");
  const sendOnCtrlEnter = new Function(body + "\nreturn sendOnCtrlEnter;")();
  const box = () => { const h = []; return { h, addEventListener: (t, f) => { if (t === "keydown") h.push(f); } }; };
  const press = (el, o) => { let prevented = false; const e = { key: "Enter", keyCode: 13, shiftKey: false, ctrlKey: false, metaKey: false, isComposing: false, ...o, preventDefault: () => { prevented = true; } }; el.h.forEach(f => f(e)); return prevented; };
  test("Enter and Shift+Enter: a new line (the browser's own), nothing sent", () => {
    const el = box(); let sent = 0;
    sendOnCtrlEnter(el, () => sent++);
    assert.equal(press(el, {}), false);
    assert.equal(press(el, { shiftKey: true }), false);
    assert.equal(sent, 0);
  });
  test("Ctrl+Enter / ⌘+Enter send; an IME picking a word doesn't", () => {
    const el = box(); let sent = 0;
    sendOnCtrlEnter(el, () => sent++);
    assert.equal(press(el, { ctrlKey: true }), true);
    assert.equal(press(el, { metaKey: true }), true);
    assert.equal(sent, 2);
    press(el, { ctrlKey: true, isComposing: true }); press(el, { metaKey: true, keyCode: 229 });
    assert.equal(sent, 2);
    press(el, { key: "a", ctrlKey: true });
    assert.equal(sent, 2);
  });
  test("every box uses it: comments / replies, Lore, tier lists, World Chat, DMs", () => {
    for (const id of ["formationCommentTextInput", "tierListCommentTextInput", "loreCommentTextInput"]) assert.match(social, new RegExp(`\\{ id: "${id}", send: `));
    assert.match(social, /\[\s*\{ id: "formationCommentTextInput"[\s\S]{0,300}\]\.forEach\(\(\{ id, send \}\) => \{[\s\S]{0,300}sendOnCtrlEnter\(el, send\);/);
    assert.match(social, /sendOnCtrlEnter\(document\.getElementById\("wcInput"\), \(\) => sendWorldChat\(\)\);/);
    assert.match(social, /sendOnCtrlEnter\(dmInputEl, \(\) => window\.sendDmFromInput\(\)\);/);
  });
  test("no box sends on a plain Enter any more (a computer's World Chat and every comment did)", () => {
    assert.doesNotMatch(social, /e\.key !== "Enter" \|\| e\.shiftKey/);
    assert.doesNotMatch(social, /e\.key === "Enter" && !e\.shiftKey/);
    assert.doesNotMatch(social, /pointer: coarse"\)\.matches\) \{\s*e\.preventDefault\(\);\s*sendWorldChat/);
  });
});

describe("👀 your Profile: your saved card, as everyone sees it", () => {
  test("your live card reaches the Profile (with whose it is)", () => {
    assert.match(index, /unsubTopbarCard = AppState\.listenToMyCard\(\(card\) => \{[^\n]*kihMyCardChanged\(cardUid, card\); \}\);/);
    assert.match(index, /window\.kihMyCardChanged = function \(uid, card\) \{\s*myLiveCard = uid \? \{ uid, card: card \|\| \{\} \} : null;\s*renderProfileHero\(null\);/);
    assert.match(index, /applyTopbarChar\(null\); if \(window\.kihMyCardChanged\) kihMyCardChanged\(null\);/, "signed out: forgotten");
    assert.match(index, /return me && myLiveCard && myLiveCard\.uid === me\.uid \? myLiveCard\.card : null;/, "only yours (another account's never)");
  });
  test("drawn from the card first — the page's own copy only till it's read; never your old photo when signed in", () => {
    const hero = fn(index, "        function renderProfileHero(profile) {");
    assert.match(index, /function myLooksNow\(\) \{\s*const live = myCardNow\(\), st = progressStatus;\s*if \(live\) return \{ looks: cardLooks\(live\), equipped: cardEquipped\(live\), lookNames: live\.lookNames \|\| \[\] \};\s*return st \? \{ looks: charLooks\(\), equipped: st\.equipped \|\| 0, lookNames: st\.lookNames \|\| \[\] \} : null;/);
    assert.match(hero, /const mine = myLooksNow\(\);/, "the big one and your looks row: the same looks");
    assert.match(hero, /const out = mine \? mine\.looks\[shownLook\] \|\| CC\.cleanOutfit\(\{\}, \[\]\) : null;/, "big: the very look its tile shows");
    assert.match(hero, /\$\{mine\.looks\.map\(\(o, i\) =>/, "the tiles: from the same looks");
    assert.match(index, /function pfShownLook\(\) \{\s*const m = myLooksNow\(\);/);
    assert.match(hero, /document\.getElementById\("pfHeroAvatar"\)\.style\.display = signedIn \? "none" : "";/);
    assert.doesNotMatch(hero, /charWorn\(\)/, "not what you're changing in the Wardrobe before it's saved");
    assert.match(hero, /: `<span class="pf-hero-wait" aria-label="Loading your character">…<\/span>`/, "nothing known yet: …, not a stand-in");
  });
});

describe("👘 Your sets: one tap puts a whole set on", () => {
  const make = new Function("PC", "CC", "escText",
    "var setBodyPick = null;\n" + fn(index, "        function setBodyFor(o) {").replace(/\n        }\n$/, "\n") + "\n" + fn(index, "        function setOutfit(s, o, owned) {") + "\n"
    + fn(index, "        function setsOwned(owned) {") + "\n" + fn(index, "        function setFigure(s, size, o) {").replace(/\n        }\n$/, "\n") + "\n" + fn(index, "        function setIsOn(s, o, owned) {") + "\n"
    + fn(index, "        function setsRowHtml(o, owned, where) {") + "\n" + fn(index, "        function withSet(o, set, owned) {")
    + "\nvar pfSetSaving = null; return { setsOwned, setIsOn, setsRowHtml, withSet, saving: (id) => { pfSetSaving = id; }, body: (b) => { setBodyPick = b; } };");
  const S = make(P, C, (s) => String(s));
  const santa = P.SET_BY_ID.santa.pieces, cel3 = ["cs_hair", "cs_eyes", "cs_top"];
  const me = { base: { body: "girl", skin: 3 }, wear: { hat: "xs_hat" } }; // (the Santa hat: the Celestial Set has no hat)
  test("only the sets you've got ALL of, in the Store's order, one tile each — some of one isn't yours yet (2026-12-30)", () => {
    const cel = P.SET_BY_ID.celestial.pieces;
    assert.deepEqual(S.setsOwned([...santa, ...cel3, "zz_nope"]).map(x => [x.s.id, x.got.length]), [["santa", santa.length]]);
    assert.deepEqual(S.setsOwned([...santa, ...cel]).map(x => x.s.id), ["celestial", "santa"]);
    const html = S.setsRowHtml(me, [...santa, ...cel3, "ny_crown"], "ch");
    assert.match(html, /data-ch-wearset="santa" aria-pressed="false"[^]*🎅 Santa Set<\/b><small>👘 Put on<\/small>/);
    assert.doesNotMatch(html, /celestial|countdown/, "3 of 7, 1 of 9: not on the row");
    assert.equal((html.match(/data-ch-wearset=/g) || []).length, 1);
  });
  test("each drawn as just the set — on the 🧑 / 👩 picked (at first the look's own), in your skin; never what you wear (2026-12-31)", () => {
    const cel = P.SET_BY_ID.celestial.pieces, wear = { ...C.DEFAULT_WEAR };
    cel.forEach(p => { const w = C.wearOf(p); if (w) wear[w.slot] = p; });
    const norm = (h) => String(h).replace(/kc[0-9a-z]+-/g, "kc-");
    const want = (body, skin) => norm(C.svg({ base: { body, skin }, wear }, { size: 56, bust: true }));
    const tile = (o) => norm(S.setsRowHtml(o, cel, "ch").match(/data-ch-wearset="celestial"[^>]*>([^]*?)<b>/)[1]);
    assert.equal(tile(me), want("girl", 3), "the girl look: the girl version, her skin — and no Santa hat");
    assert.equal(tile({ base: { body: "guy", skin: 5 }, wear: { hat: "xs_hat", glasses: "ny_glasses" } }), want("guy", 5), "no hat, no glasses: only the set");
    S.body("guy");
    assert.equal(tile(me), want("guy", 3), "🧑 Guy picked: the guy version");
    const row = S.setsRowHtml(me, cel, "ch");
    assert.match(row, /data-ch-setbody="guy" aria-pressed="true">🧑 Guy<\/button><button type="button" data-ch-setbody="girl" aria-pressed="false">👩 Girl/);
    S.body(null);
    assert.match(S.setsRowHtml(me, cel, "ch"), /data-ch-setbody="girl" aria-pressed="true"/, "nothing picked: the look's own");
  });
  test("none yet: a way to them in the Store", () => {
    const html = S.setsRowHtml(me, [], "pf");
    assert.match(html, /data-ch-set="1">🛒 See sets/);
    assert.doesNotMatch(html, /data-ch-wearset/);
  });
  test("putting one on: just the set — no hat, glasses, held thing or pet from before — on the body picked, your skin; then ✓ Wearing (2026-12-31)", () => {
    const cel = P.SET_BY_ID.celestial.pieces, set = P.SET_BY_ID.celestial;
    const dressed = { base: { body: "girl", skin: 3 }, wear: { hat: "xs_hat", glasses: "ny_glasses", held: "xs_present", pet: "xs_reindeer", top: "ny_jacket" } };
    const owned = [...cel, "xs_hat", "ny_glasses", "xs_present", "xs_reindeer", "ny_jacket"];
    const w = S.withSet(dressed, set, owned);
    assert.deepEqual(w.got, cel);
    assert.deepEqual(w.outfit.base, { body: "girl", skin: 3 });
    for (const p of cel) assert.equal(w.outfit.wear[C.wearOf(p).slot], p);
    for (const slot of ["hat", "glasses", "held", "pet"]) assert.equal(w.outfit.wear[slot], undefined, `no ${slot} (the Celestial Set has none)`);
    assert.equal(w.outfit.wear.bg, C.DEFAULT_WEAR.bg, "its background: the starter's, as on its tile");
    assert.ok(S.setIsOn(set, w.outfit, owned), "✓ Wearing");
    assert.ok(!S.setIsOn(set, { ...w.outfit, wear: { ...w.outfit.wear, hat: "xs_hat" } }, owned), "the set and a Santa hat: not wearing the set (the screenshot)");
    assert.match(S.setsRowHtml(w.outfit, owned, "ch"), /data-ch-wearset="celestial" aria-pressed="true"[^]*✓ Wearing<\/small>/);
    S.body("guy");
    assert.equal(S.withSet(dressed, set, owned).outfit.base.body, "guy", "🧑 picked: the guy version");
    assert.ok(!S.setIsOn(set, w.outfit, owned), "the girl version on, 🧑 picked: Put on (the guy one)");
    S.body(null);
    const part = S.withSet(me, set, cel3);
    assert.deepEqual(part.got, cel3, "only the pieces you've got");
  });
  test("tapped on your Profile: Saving… till it's saved", () => {
    S.saving("santa");
    assert.match(S.setsRowHtml(me, santa, "pf"), /data-ch-wearset="santa" aria-pressed="true"[^]*<small>Saving…<\/small>/);
    assert.doesNotMatch(S.setsRowHtml(me, santa, "ch"), /Saving…/, "(the Wardrobe says it under your character)");
    S.saving(null);
  });
  test("on your Profile (the look you wear, from your saved card) and in the Wardrobe (the look you're dressing)", () => {
    assert.match(index, /<div id="pfSets" class="pf-sets" hidden><\/div>\s*<!-- where you dress up/);
    assert.match(index, /const worn = mine \? mine\.looks\[mine\.equipped\] : null;\s*setsEl\.hidden = !\(st && worn\);\s*setsEl\.innerHTML = st && worn \? setsRowHtml\(worn, st\.items \|\| \[\], "pf"\) : "";/, "the look you wear, not one you've picked");
    assert.match(index, /const m = myLooksNow\(\), eq = m \? m\.equipped : progressStatus\.equipped \|\| 0;\s*const worn = CC\.cleanOutfit\(\(m && m\.looks\[eq\]\) \|\| \{\}, owned\);/);
    assert.match(index, /\$\{lookActs\}\s*\$\{setsRowHtml\(o, owned, "ch"\)\}/);
    assert.match(index, /#pfCharBody \[data-ch-wearset\]/);
    assert.match(index, /pfSetSaving = null;\s*renderCharacter\(\);/, "Saving… ends when the save does (or fails)");
  });
});

describe("👀 the look you wear is the one its ✓ marks — never a stale copy (2026-12-28 screenshot)", () => {
  const base = { body: "girl", skin: 1 };
  const L3 = { base, wear: { hair: "cs_hair" } }, copy = { base, wear: { hair: "cs_hair", glasses: "ny_glasses", held: "candle" } };
  test("CharacterCore.wornOf: outfits[equipped], not the card's copy", () => {
    assert.deepEqual(C.wornOf({ outfit: copy, outfits: [{ base }, { base }, L3], equipped: 2 }), L3);
    assert.deepEqual(C.wornOf({ outfit: copy }), copy, "an old card with one outfit: that one");
    assert.deepEqual(C.wornOf({ outfit: copy, outfits: [L3], equipped: 9 }), L3, "out of range: the first");
    assert.deepEqual(C.wornOf({ outfits: [L3], equipped: 2 }), C.cleanOutfit({}, []), "a look not dressed yet: the starter look");
    assert.deepEqual(C.wornOf(null), C.cleanOutfit({}, []));
  });
  test("CharacterCore.sameOutfit: key order aside", () => {
    assert.ok(C.sameOutfit({ base: { skin: 1, body: "girl" }, wear: { hair: "cs_hair" } }, L3));
    assert.ok(!C.sameOutfit(copy, L3));
  });
  test("everywhere it's drawn big: your Profile, your top-left, someone's profile (Home and Social)", () => {
    assert.match(index, /ch\.innerHTML = CharacterCore\.svg\(CharacterCore\.wornOf\(card\), \{ size: 38, title: "Your profile" \}\);/);
    assert.match(index, /charEl\.innerHTML = CC\.svg\(CC\.wornOf\(card\), \{ size: 150/);
    assert.match(social, /av\.innerHTML = CharacterCore\.svg\(CharacterCore\.wornOf\(card\), \{ size: 150/);
    assert.match(index, /function cardEquipped\(card\) \{\s*return Number\.isInteger\(card\.equipped\) && card\.equipped >= 0 && card\.equipped < cardLooks\(card\)\.length \? card\.equipped : 0;/);
  });
  test("your card's copy out of step: put right once a visit (wear that look again — the server writes the copy)", () => {
    assert.match(index, /&& myCardMended !== uid && !CC\.sameOutfit\(card\.outfit, CC\.wornOf\(card\)\) && AppState\.equipLook\) \{\s*myCardMended = uid;\s*AppState\.equipLook\(cardEquipped\(card\)\)\.then\(/);
    assert.match(read("api/progress.js"), /const out = \{ outfits: cur\.looks, equipped: look, outfit: cur\.looks\[look\] \};/, "equipLook writes the copy from the look");
  });
});
