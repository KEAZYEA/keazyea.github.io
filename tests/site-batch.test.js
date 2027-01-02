/* The site's fixes from the 2 Dec 2026 list: ⏱ a ranked run's timer you can always see,
   🔑 a sign-in button on your profile, 🎁 emoji in a giveaway's name in full colour, and
   ⚔️ Warband's shop telling you a unit's faction (and its team bonus) before you buy. */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const between = (src, a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); return src.slice(i, src.indexOf(b, i + a.length)); };

describe("⏱ a ranked run's timer stays in sight (games.html)", () => {
    const games = read("games.html");
    test("it sticks to the top while you scroll, reads big, and goes red near the end", () => {
        assert.match(games, /\.run-clock \{ position: sticky; top: 0; z-index: 3;/);
        assert.match(games, /<div class="run-clock"><div class="run-timer"><div class="run-timer-fill" id="runTimerFill"><\/div><\/div><div class="run-timer-text" id="runTimerText"><\/div><\/div>/);
        assert.match(games, /\.run-timer-text \{ flex-shrink: 0; min-width: 58px; text-align: right; font-size: 1rem; font-weight: 800; color: #fff;/, "not the old small grey 0.75rem");
        assert.match(games, /text\.classList\.toggle\("low", !waiting && shown < total \* 0\.25\);/);
    });
});

describe("🔑 your profile: sign in right there (index.html)", () => {
    const index = read("index.html");
    test("a sign-in card at the top while you're signed out — gone once you're in", () => {
        const pf = between(index, '<div class="home-page-content" id="page-profile">', '<div class="pf-hero">');
        assert.match(pf, /<div class="pf-signin" id="pfSignIn" hidden>/, "hidden to start (no flash for the signed in)");
        assert.match(pf, /onclick="toggleGoogleSignIn\(\)">Sign in with Google<\/button>/);
        assert.match(index, /const showProfileSignIn = \(\) => \{ const el = document\.getElementById\("pfSignIn"\); if \(el\) el\.hidden = !!AppState\.getCurrentUser\(\); \};/);
        assert.match(index, /AppState\.onAuthChange\(showProfileSignIn\); AppState\.waitForAuthReady\(\)\.then\(showProfileSignIn\)/);
        assert.match(index, /\.pf-signin\[hidden\] \{ display: none; \}/, "hidden means hidden (its display: flex would show it)");
    });
});

describe("🎁 emoji in a giveaway's name keep their colours (promo.html)", () => {
    const promo = read("promo.html");
    const line = promo.split("\n").find(l => l.includes("const EMOJI_RUN = "));
    const re = new Function("return " + line.trim().replace(/^const EMOJI_RUN = /, "").replace(/;\s*$/, ""))();
    const keep = (h) => String(h).replace(re, m => `<span class="emo">${m}</span>`);
    test("each run of emoji gets a solid fill of its own (the title's gradient painted them white)", () => {
        assert.equal(keep("🎁 Big prize 🏆"), '<span class="emo">🎁</span> Big prize <span class="emo">🏆</span>');
        assert.equal(keep("Win 👨‍👩‍👧 now"), 'Win <span class="emo">👨‍👩‍👧</span> now', "a family is one emoji");
        assert.equal(keep("🇸🇬 💪🏽 ❤️ 1️⃣"), '<span class="emo">🇸🇬</span> <span class="emo">💪🏽</span> <span class="emo">❤️</span> <span class="emo">1️⃣</span>', "flags, skin tones, ❤️, keycaps");
        assert.equal(keep("Tom &amp; Jerry #1 2024"), "Tom &amp; Jerry #1 2024", "plain text (and what escaping made) untouched");
        assert.ok(/^[\x20-\x7e]*$/.test(line.trim()), "written with \\u escapes, nothing invisible in the code");
        assert.match(promo, /<h3>\$\{keepEmojiColour\(escapeHtml\(g\.title\)\)\}<\/h3>/, "escaped first, then the emoji wrapped");
        assert.match(promo, /\.secret-card h3 \.emo, h1 \.emo \{ color: #fff; -webkit-text-fill-color: #fff; \}/);
    });
});

describe("⚔️ Warband's shop: a unit's faction before you buy it (warband.html)", () => {
    const wb = read("warband.html");
    test("each card names its faction (and how many you'd have), and ⓘ tells you about it — tapping the card still buys", () => {
        const sh = between(wb, "function shopHtml() {", "const PLAN_PARTS");
        // (2026-12-29: counted like the bonuses beside the board — and one already on your board adds no new one: Tristan on it, 4/6 stays 4/6)
        assert.match(sh, /const tr = W\.traitsOf\(p\.board\.map\(u => cat\[u\.k\]\), W\.cmdTrait\(p\.cmd\), curSeason\(\)\);/);
        assert.match(sh, /const c = cat\[k\], fk = factionKey\(c\), n = tr\[fk\] \? tr\[fk\]\.n : 0, after = n \+ \(onB\.has\(k\) \? 0 : 1\), T = TR\(c\.faction\), next = T \? T\.steps\.find\(s => s > after\) \|\| T\.steps\[T\.steps\.length - 1\] : null;/);
        assert.match(sh, /<span class="fl\$\{n \? " got" : ""\}"/, "its faction, by name");
        assert.match(sh, /<span class="nm">\$\{esc\(c\.name\)\}<\/span>\$\{fl\}<\/button>`;/, "on the card, under its name");
        assert.match(sh, /<span class="inf" data-info="\$\{i\}" role="button"/);
        const tap = between(wb, 'const inf = el.closest("[data-info]")', "const here = whereOf(el);");
        assert.ok(tap.indexOf("shopSheet(") < tap.indexOf('act({ t: "buy"'), "ⓘ is checked before the card's buy");
        const ss = between(wb, "function shopSheet(i) {", "function traitSheet");
        assert.match(ss, /team bonus — \$\{Tr\.steps\.map/, "its faction's team bonus, step by step");
        assert.match(ss, /data-buyinfo="\$\{i\}"\$\{p\.gold < priceNow\(c\) \|\| mode !== "plan" \? " disabled" : ""\}/, "and a Buy you can't press without the gold (its price now: 🎁 Free Pick's first is free)");
        assert.match(wb, /const bi = el\.closest\("\[data-buyinfo\]"\); if \(bi\) \{ if \(bi\.disabled\) return; closeSheet\(\); return act\(\{ t: "buy", i: \+bi\.dataset\.buyinfo \}\); \}/);
        assert.match(wb, /function factionHave\(faction, but\) \{ return new Set\(W\.units\(me\(\)\)\.filter\(u => cat\[u\.k\] && cat\[u\.k\]\.faction === faction && u\.k !== but\)\.map\(u => u\.k\)\)\.size; \}/, "different units count once");
    });
});

// (2027-01-01, the user: "for troops and heroes can u sort it default by game order, so put game order as the first button")
describe("📋 Troops & Heroes: in game order by default, its button first", () => {
    const th = read("troopsandheroes.html").replace(/\r\n/g, "\n");
    test("📋 Game order, then 💎 Rarity, then 🔤 A–Z", () => {
        assert.ok(th.includes(`[["game", "📋 Game order"], ["rarity", "💎 Rarity"], ["az", "🔤 A–Z"]]`));
    });
    test("nothing saved (or something odd): 📋 Game order; an old choice (kih_th_sort, from when 💎 Rarity came first) isn't used", () => {
        const code = between(th, 'const SORT_KEY = "', "function setGallerySort");
        const sortFor = (saved) => new Function("localStorage", code + "; return gallerySort;")({ getItem: (k) => (k in saved ? saved[k] : null) });
        assert.equal(sortFor({}), "game");
        assert.equal(sortFor({ kih_th_sort2: "nonsense" }), "game");
        assert.equal(sortFor({ kih_th_sort: "rarity" }), "game");
        assert.equal(sortFor({ kih_th_sort2: "rarity" }), "rarity");
        assert.equal(sortFor({ kih_th_sort2: "az" }), "az");
    });
});

describe("🔢 Troops & Heroes / Bosses: small cards, more a row (not 2 on a phone)", () => {
    const th = read("troopsandheroes.html").replace(/\r\n/g, "\n");
    test("a grid of small cards: at least 62px each (5 a row on a phone), 92px from 700px; the row's and the cards' big padding undone", () => {
        assert.match(th, /#troopsResults div\.unit-gallery, #bossResults div\.unit-gallery \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(62px, 1fr\)\); gap: 6px; padding: 2px 0 6px;/);
        assert.match(th, /#troopsResults div\.gallery-item, #bossResults div\.gallery-item \{ width: auto; min-width: 0; padding: 5px 2px 6px;/);
        assert.match(th, /@media \(min-width: 700px\) \{\n\s+#troopsResults div\.unit-gallery, #bossResults div\.unit-gallery \{ grid-template-columns: repeat\(auto-fill, minmax\(92px, 1fr\)\);/);
        // (style.css's "#troopsResults div:not(.gallery-section-label)" — padding 10px 16px on the row and each card — is outweighed: div.… comes later, as strong)
        assert.match(read("style.css"), /#troopsResults div:not\(\.gallery-section-label\), #bossResults div:not\(\.gallery-section-label\) \{\s+padding: 10px 16px;/);
        assert.ok(th.indexOf('<link rel="stylesheet" href="style.css">') < th.indexOf("#troopsResults div.unit-gallery"));
    });
});
