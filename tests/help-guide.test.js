/* 🧭 The KIH Guide (help-guide.js): questions people actually ask land on
   the right answer (typos and other wordings included), nonsense gets "not
   sure" instead of a guess, and every "Take me there" / "Show me" points at
   something that really exists in the app.
   Run:  npm test */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const H = require("../help-guide.js");
const G = require("../games-core.js");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const INDEX = read("index.html");

describe("the topics", () => {
    test("each has an id, a title, words to match and an answer; ids are unique", () => {
        const ids = new Set();
        for (const t of H.TOPICS) {
            assert.ok(t.id && t.title && Array.isArray(t.k) && t.k.length && t.a, JSON.stringify(t));
            assert.ok(!ids.has(t.id), "duplicate id " + t.id);
            ids.add(t.id);
            assert.ok(!/<script|on\w+=|javascript:/i.test(t.a), `${t.id}: answers are text with a little formatting only`);
        }
        H.STARTERS.forEach(id => assert.ok(H.byId(id), "starter " + id));
    });
    test("every 'Take me there' goes somewhere that exists", () => {
        for (const t of H.TOPICS) {
            const to = t.go;
            if (!to) { assert.ok(t.small, `${t.id} has nowhere to go`); continue; }
            if (to.call) {
                assert.ok(H.CALLS.includes(to.call), `${t.id}: ${to.call}`);
                assert.match(INDEX, new RegExp(`(window\\.${to.call}\\s*=|function ${to.call}\\s*\\()`), `${t.id}: index.html defines ${to.call}`);
            } else if (to.click) {
                assert.match(to.click, /^#[A-Za-z]+$/);
                assert.ok(INDEX.includes(`id="${to.click.slice(1)}"`), `${t.id}: ${to.click} is on the page`);
            } else if (to.href) {
                assert.match(to.href, /^[a-z-]+\.html$/, `${t.id}: a page of this site`);
                assert.ok(fs.existsSync(path.join(__dirname, "..", to.href)), `${t.id}: ${to.href} exists`);
            } else {
                assert.ok(H.PAGES.includes(to.page), `${t.id}: page ${to.page}`);
                if (to.page !== "home") assert.ok(INDEX.includes(`id="page-${to.page}"`), `${t.id}: index.html has page-${to.page}`);
                if (to.tab) assert.ok((H.TABS[to.page] || []).includes(to.tab), `${t.id}: ${to.page} tab ${to.tab}`);
                if (to.at) assert.ok(to.page === "store" && H.STORE_AT.includes(to.at), `${t.id}: store at ${to.at}`);
            }
        }
    });
    test("the tabs it can open are the sections' real tabs", () => {
        H.TABS.character.forEach(t => assert.ok(INDEX.includes(`switchCharTab('${t}')`), "character tab " + t));
        const social = read("social.html");
        H.TABS.social.forEach(t => assert.ok(social.includes(`switchSocialTab('${t}')`), "social tab " + t));
        assert.match(social, /const SOCIAL_TAB_KEY = "kih_social_tab"/, "the key help-guide.js sets so Social opens on the tab");
        assert.deepEqual([...H.TABS.games].sort(), [...G.GAMES, "today", "play", "ranks"].sort());
        H.TABS.games.forEach(t => assert.ok(t === "play" || G.GAMES.includes(t) || read("games.html").includes(`switchTab('${t}')`), "games tab " + t));
        assert.match(read("games.html"), /data-tab="play" onclick="switchTab\('play'\)"/, "⚔️ Adventures (data-tab \"play\") is a tab");
        const games = read("games.html");
        assert.match(games, /params\.get\("game"\)/, "games.html?game= opens a tab");
        const promo = read("promo.html");
        H.TABS.promo.forEach(t => assert.ok(promo.includes(`switchPromoTab('${t}')`), "promo tab " + t));
        const troops = read("troopsandheroes.html");
        H.TABS.troops.forEach(t => assert.ok(troops.includes(`switchTab('${t}')`) && troops.includes(`get("tab") === "${t}"`), "troops tab " + t));
        const store = read("store.html");
        // (a calendar's part is drawn with its id from progress-core.js — XMAS.at "xmas", NY.at "newyear")
        const PCo = require("../progress-core.js"), calAt = PCo.CALS.map(C => C.at);
        H.STORE_AT.forEach(a => assert.ok((store.includes(`id="${a}"`) || (calAt.includes(a) && store.includes('id="${C.at}"'))) && store.includes(`"#${a}"`), "store part " + a));
        ["goToPage", "goHome", "openPromoTab", "setSectionFrameUrl", "switchProfileTab", "switchCharTab"].forEach(fn =>
            assert.match(INDEX, new RegExp(`(function ${fn}\\s*\\(|window\\.${fn}\\s*=\\s*function)`), `index.html has ${fn}()`));
    });
    test("every 'Show me' points at a button that's on Home", () => {
        for (const t of H.TOPICS) {
            if (!t.show) continue;
            const sel = t.show;
            let found;
            if (/^#\w+$/.test(sel)) found = INDEX.includes(`id="${sel.slice(1)}"`);
            else if (/^\.[\w-]+$/.test(sel)) found = new RegExp(`class="[^"]*\\b${sel.slice(1)}\\b`).test(INDEX);
            else {
                const m = /^\.([\w-]+)\[(\w+)=['"](.+)['"]\]$/.exec(sel);
                assert.ok(m, `${t.id}: selector ${sel}`);
                const [, cls, attr, val] = m;
                found = new RegExp(`class="${cls}"[^>]*${attr}="${val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(INDEX);
            }
            assert.ok(found, `${t.id}: ${sel} is on Home`);
        }
    });
});

describe("questions people ask", () => {
    const Q = {
        profile: ["where is my profile", "profile", "how do i see my profile?", "where's my account"],
        editProfile: ["how do i change my name", "where can I edit my bio", "update my trophies", "chnage my name", "how to rename myself", "change my clan"],
        character: ["change my pfp", "change avatar", "how do i dress up my character", "where can i change my hat", "my pet", "change my outfit"],
        achievements: ["where are my achievements", "acheivements", "badges"],
        items: ["where are my items", "my backpack"],
        style: ["how do i change my avatar border", "name effects", "chat bubble colour", "how do i make my name glow", "frame"],
        quests: ["daily quests", "where do I claim my login reward", "missions"],
        earnTokens: ["how do i earn tokens", "how to get coins", "free tokens?"],
        store: ["buy tokens", "where is the shop", "how do I subscribe", "remove ads", "how do i turn off ads"],
        chest: ["open a chest", "adventurer's chest"],
        hearts: ["how do i send a heart", "send my friend hearts", "give a heart"],
        heartShop: ["where is the heart shop", "spend my hearts", "heart spin"],
        sets: ["where can i buy a full outfit", "celestial set", "outfit sets"],
        stardust: ["where do i get stardust", "daily deals", "convert tokens to stardust", "free stardust"],
        xmas: ["christmas calendar", "how do i use a frost doubler", "is the santa set worth it", "what is premium on the advent calendar"],
        newyear: ["new year calendar", "what is the countdown set", "happy new year", "where are the new year emojis", "january pass"],
        event: ["is there an event", "halloween event"],
        codes: ["promo codes", "where are the codes", "redeem code"],
        weeklyGiveaway: ["spin the wheel", "weekly giveaway"],
        secretGiveaway: ["secret giveaway"],
        games: ["games", "i want to play a game"],
        puzzle: ["today's puzzle", "daily puzzle"],
        leaderboard: ["leaderboard", "weekly prizes", "rankings"],
        gameRanks: ["gatekeepers leaderboard", "where's my keep rank", "my game ranks", "rank on my profile", "who has the most stars in gatekeepers"],
        warband: ["warband", "how do i play warband", "warband locked troop", "warband season troops", "auto battler", "auto chess", "how do i merge units", "team bonuses", "what is a vanguard", "warband icons", "warband classes", "what does a guardian do", "what is the glory road", "warband commanders", "commander powers", "merge with 2", "how do i level up a commander", "warband trophies", "warband medals", "warband modes", "toxic mist", "training dummy"],
        gear: ["which equipment should i use", "absorption set", "mirage glaive", "what does the armor of devourment do"],
        bonus: ["ownership bonus calculator", "what is the ownership bonus", "how much is my hero bonus"],
        modes: ["how does the arena work", "kingdom clash glory road", "how do i unlock a second hero", "how do i get books of knowledge", "temple of fusion", "how does revenge work in arena", "is the conquest pass worth it", "how many arena trophies do i get", "headhunt rewards", "library keys", "fusion cost", "iron cap", "every pass", "what is the fusion chance", "arena league rewards", "what are the season rewards for diamond league", "expedition shop"],
        clans: ["how do clan clashes work", "how does gold keeper summoning work", "clan shop coins", "how do clans work", "who is the hero of the day", "gold keeper level 100 gold"],
        odds: ["what are the odds", "wheel of fortune", "event wheel drop rates", "how many spins for a guaranteed hero", "pity on the elevate wheel", "epic chest odds", "chest opening trial", "legendary bundle", "troops for gold card draw"],
        lostbanners: ["lost banners", "compare lost banners heroes", "where is lostbanners", "lost banner troops", "lost banners bosses", "viserion", "how strong is the cyclops"],
        keep: ["the keep", "dungeon game", "where is the adventure game", "how do i fuse items", "the missing warden", "where is the furnace", "how do i level up my weapon", "where do i find recipes", "my fusion failed", "how do i level up", "character level", "tokens from the keep", "keep coins"],
        memory: ["memory game", "card matching game"],
        unitle: ["unitle"], hilo: ["higher or lower"], trivia: ["trivia quiz"], hangman: ["hangman"], blur: ["blur game"],
        social: ["social", "where is the community"],
        worldChat: ["world chat", "where is global chat", "where is general chat", "chat with everyone", "can i talk to other players", "how to delete my message"],
        music: ["music", "how do i turn off the music", "mute the sound", "the music is too loud", "volume"],
        lore: ["lore", "where can i write fan fiction", "fanfic", "post my lore theory", "i want to write a story", "where are the stories"],
        friends: ["my friends", "where are my messages", "dm a friend"],
        addFriend: ["how do i add a friend", "add friends"],
        friendRequests: ["friend requests", "who added me", "accept friend requests"],
        clan: ["clan recruitment", "find a clan"],
        formation: ["formations", "share my lineup"],
        tierList: ["tier list", "best units", "who is the best hero"],
        reportPlayer: ["report a player", "someone is spamming", "how do i block someone"],
        troops: ["unit stats", "compare heroes", "where can i see troop stats", "best hero pairing for monk", "which hero buffs my troops", "troop hero synergy"],
        bosses: ["boss calculator", "where are the bosses", "balthazar abilities", "how strong is the kraken at level 50", "ashira spiders", "glorious hunt boss",
            "compare bosses", "shai khold", "how strong is the ice snake"],
        tips: ["team comps", "strategy tips"],
        kcGuide: ["kingdom clash guide", "where is the game guide", "kingdom clash wiki"],
        inbox: ["inbox", "where are my notifications", "did i get a gift"],
        monthPlan: ["what's on this month", "when is the battle pass", "boss battle dates", "when is the next clan hunt", "monthly calendar"],
        notifications: ["how do i turn on notifications", "turn off notifications", "chrome notifications", "alert me"],
        news: ["news", "polls"],
        settings: ["settings"],
        signIn: ["how do i log in", "sign out", "login with google"],
        bug: ["report a bug", "something is broken", "the app is not working", "my tokens disappeared"],
        privacy: ["privacy policy"],
        about: ["who made this app", "contact the creator", "discord"],
        share: ["share the app", "invite friends"],
        home: ["go home", "main menu"],
        hello: ["hi", "hello there"], thanks: ["thanks!"], help: ["help", "what can you do"]
    };
    for (const [id, qs] of Object.entries(Q)) {
        for (const q of qs) {
            test(`"${q}" → ${id}`, () => {
                const r = H.ask(q);
                assert.equal(r.topic && r.topic.id, id, `got ${r.topic && r.topic.id} (${JSON.stringify(H.scores(q).slice(0, 3))})`);
            });
        }
    }
    test("every topic is reachable by at least one question above (or is small talk)", () => {
        const covered = new Set(Object.keys(Q));
        H.TOPICS.forEach(t => assert.ok(covered.has(t.id), "no question tests " + t.id));
    });
    test("nonsense gets 'not sure' — never a guess", () => {
        for (const q of ["asdfgh", "what's the weather in paris", "qwerty uiop", "where is it", "", "???", "banana"]) {
            assert.equal(H.ask(q).topic, null, q);
        }
    });
    test("a typo one letter off still matches; two off doesn't", () => {
        assert.ok(H.close("acheivement", "achievement"));
        assert.ok(H.close("chnage", "change"));
        assert.ok(H.close("leaderbord", "leaderboard"));
        assert.ok(!H.close("chat", "cat"), "short words must match exactly");
        assert.ok(!H.close("profle", "pro"), "length");
        assert.ok(!H.close("abcdefg", "abxdeyg"));
    });
    test("small talk inside a real question doesn't hide the answer", () => {
        assert.equal(H.ask("hi where are my achievements please").topic.id, "achievements");
        assert.equal(H.ask("thanks, now how do i earn tokens").topic.id, "earnTokens");
    });
});

describe("🐉 the bosses as pictures to tap", () => {
    const B = require("../boss-calc.js");
    test("the bosses answer shows them; the same bosses and pictures as the Bosses tab", () => {
        assert.equal(H.byId("bosses").tiles, "bosses");
        assert.deepEqual(H.BOSSES.map(b => [b.id, b.img]), B.BOSSES.map(b => [b.id, b.img]));
        H.BOSSES.forEach(b => {
            assert.ok(fs.existsSync(path.join(ROOT, `images/${b.img}.jpg`)), b.img);
            assert.ok(b.name && b.title && b.k.length, b.id);
        });
    });
    test("a question that names one boss opens that boss", () => {
        const one = { "how strong is shai-khold": "iceSnake", "shai khold level 100": "iceSnake", "the ice snake": "iceSnake", "balthazar abilities": "dragon",
            "how strong is the kraken at level 50": "kraken", "ashira spiders": "spiderQueen", "kalidor": "sand", "goltharax": "gold", "Dagon!": "kraken",
            "shai khold 2": "iceSnake", "Shai-Khold II needles": "iceSnake", "the new shai-khold": "iceSnake", "ice snake 2 level 300": "iceSnake" }; // (one Shai-Khold since 2026-12-30)
        for (const [q, id] of Object.entries(one)) assert.equal(H.bossIn(q) && H.bossIn(q).id, id, q);
        ["where are the bosses", "boss calculator", "compare balthazar and dagon", "compare shai khold and dagon"].forEach(q => assert.equal(H.bossIn(q), null, q));
    });
    test("a picture opens Troops, Heroes & Bosses on that boss", () => {
        const guide = read("help-guide.js"), troops = read("troopsandheroes.html");
        assert.match(guide, /go\(\{ page: "troops", tab: "bosses", boss: b\.id \}\)/);
        assert.match(guide, /w\.openBoss\(to\.boss\)/);
        assert.match(guide, /"&boss=" \+ encodeURIComponent\(to\.boss\)/);
        assert.match(troops, /function openBoss\(id\)/);
        assert.match(INDEX, /\.kg-bosses \{/);
        assert.match(INDEX, /\.kg-boss-pick \{/);
    });
});

describe("⚔️ troop and hero questions, answered from the game's numbers (reply)", () => {
    const D = JSON.parse(read("data/guide-units.json"));
    const by = (name) => D.units.find(u => u.n === name);
    const key = (name) => by(name).k;
    const ans = (q) => { const r = H.reply(q, D); return r && r.topic; };
    const plain = (h) => h.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1");
    const n = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

    test("\"tell me about bone breakers\" is Bonebreaker — not About & contact", () => {
        assert.equal(H.ask("tell me about bone breakers").topic.id, "about"); // the words alone (what it used to answer)
        const t = ans("tell me about bone breakers");
        assert.equal(t.id, "unit:" + key("Bonebreaker"));
        assert.deepEqual(t.go, { page: "troops", unit: key("Bonebreaker"), type: "troop" });
        const b = by("Bonebreaker");
        assert.match(plain(t.a), new RegExp(`Bonebreaker Legendary Human troop · Melee · ${b.roles.join(" · ")}`));
        assert.ok(plain(t.a).includes(n(b.L[0][1])) && plain(t.a).includes(n(b.L[b.L.length - 1][1])), "HP at level 1 and 10");
    });
    test("names however they're typed: plural, spaced, a typo, a hero's own name, dots", () => {
        const Q = { "bonebraker": "Bonebreaker", "bone-breaker stats": "Bonebreaker", "monks": "Monk", "durand": "Inquisitor Durand", "xana": "Fire Fury Xana",
            "atreya": "Atreya, Hand of Vengeance", "who is bumi": "Bumi the Dreamwalker", "adept": "A.D.E.P.T.", "what is a.d.e.p.t.": "A.D.E.P.T.",
            "archer": "Archers", "sorcerer apprentice": "Sorcerer's Apprentice", "catapult": "Catapult", "cursed catapult": "Cursed Catapult",
            "tristan": "Cleric Tristan", "morgrane": "Plague Lord Morgrane", "harkon": "Herald of Flame Harkon", "lirael's ability": "Lirael, Aria of Triumph" };
        for (const [q, name] of Object.entries(Q)) assert.equal(ans(q) && ans(q).id, "unit:" + key(name), q);
        // a little word is never half of a typo: "bar in" isn't Baron
        assert.equal(H.reply("is there a bar in the keep", D), null);
    });
    test("a name that's also an app word ('general') is the unit only when the question is about units", () => {
        assert.equal(ans("general stats").id, "unit:" + key("General"));
        assert.equal(ans("general").id, "unit:" + key("General"));
        assert.equal(H.reply("where is general chat", D), null, "not even a General chip");
        assert.equal(ans("the general").id, "unit:" + key("General"), "little words only: still the name");
        assert.equal(ans("assassins").id, "unit:" + key("Assassins"));
        assert.equal(H.reply("warband assassins", D), null, "Warband's class — an app word, so not the troop");
        assert.equal(ans("assassins stats").id, "unit:" + key("Assassins"));
        assert.equal(ans("what does alchemist do").id, "unit:" + key("Alchemist"), "only little words around it (\"does\" too)");
    });
    test("another topic said with a unit wins, and the unit is offered under it", () => {
        const r = H.reply("warband lancer", D);
        assert.equal(r.topic, undefined);
        assert.deepEqual(r.also.map(t => t.id), ["unit:" + key("Lancer")]);
        assert.equal(H.reply("contact support", D), null);
        assert.equal(H.reply("who is the best hero", D), null, "🏆 Tier list");
        assert.equal(H.reply("shai khold", D), null, "a boss: the 🐉 answer");
        assert.equal(H.reply("is dagon stronger than drake", D), null, "a boss named: the 🐉 answer, even with a unit");
    });
    test("a stat, at a level: the exact number, its row lit", () => {
        const m = by("Monk"), t = ans("monk hp at level 5");
        assert.match(plain(t.a), new RegExp(`At level 5: ❤️ HP ${n(m.L[4][1])} for each of its units`));
        assert.match(t.a, /<tr class="kg-lit"><th>❤️ HP/);
        assert.match(t.a, /<th>Level 1<\/th><th>Level 5<\/th><th>Level 10<\/th>/);
        assert.match(plain(ans("monk attack").a), new RegExp(`⚔️ Attack: ${n(m.L[0][2])} at level 1 → ${n(m.L[9][2])} at level 10`));
        assert.match(plain(ans("how many units does monk have").a), new RegExp(`👥 Units: ${m.L[0][4]} at level 1 → ${m.L[9][4]} at level 10`));
        assert.match(plain(ans("archers range").a), new RegExp(`🎯 Range: ${n(by("Archers").rng)}`));
        assert.match(plain(ans("durand power").a), new RegExp(`💪 Power: ${n(by("Inquisitor Durand").L[0][5])} at level 1`));
        assert.match(plain(ans("monk level 12").a), /Monk goes from level 1 to 10/);
        assert.match(ans("monk lv7").a, /<th>Level 7<\/th>/);
    });
    test("ability and talent: the game's text and numbers", () => {
        const d = by("Inquisitor Durand"), ab = d.ab[0];
        const t = plain(ans("durand ability").a);
        assert.ok(t.includes(ab.n) && t.includes(ab.d), "name and text");
        assert.ok(t.includes(`Damage ${n(ab.x.dmg[0][1])} → ${n(ab.x.dmg[9][1])}`), t);
        assert.ok(plain(ans("durand ability level 5").a).includes(`Damage ${n(ab.x.dmg[4][1])} (level 5)`));
        assert.match(plain(ans("monk ability").a), /shows no special ability for Monk/);
        const tal = plain(ans("durands talent").a);
        assert.ok(tal.includes(d.tal.n) && tal.includes(d.tal.d));
        const dr = by("Dragon Rider").tal.s[0];
        assert.ok(plain(ans("dragon rider talent").a).includes(`${dr.l} +${dr.v[0][1]}% → +${dr.v[9][1]}%`));
        const troop = ans("monk talent");
        assert.match(plain(troop.a), /Troops don't have talents — heroes do\. Heroes whose talent helps Monk: Dragon Rider, Inquisitor Durand, Lirael, Aria of Triumph/);
        assert.deepEqual(troop.units, [key("Dragon Rider"), key("Inquisitor Durand"), key("Lirael, Aria of Triumph")]);
    });
    test("pairings: the same as under the card (pairings.js)", () => {
        const t = ans("best hero for monk");
        const p = plain(t.a);
        assert.match(p, /🤝 Heroes made for it/);
        ["Dragon Rider", "Inquisitor Durand", "Lirael, Aria of Triumph"].forEach(h => assert.ok(p.includes(h), h));
        assert.ok(t.units.includes(key("Inquisitor Durand")));
        const durand = plain(ans("which troops pair with durand").a);
        assert.match(durand, /For its talent: Immutability/);
        assert.ok(durand.includes("Bonebreaker") && durand.includes("Monk"));
        assert.match(durand, /\+\d+ more in Troops & Heroes/, "11 Tank troops: 6 shown");
        const bumi = ans("tell me about bumi"); // Sand Storm helps every troop: a note, no units
        assert.doesNotMatch(bumi.a, /Good with/);
        assert.equal(bumi.units, undefined);
        assert.match(plain(ans("bumi pairings").a), /For its talent: Sand Storm/);
    });
    test("two units: side by side, the higher number marked, whole-squad numbers multiplied out", () => {
        const t = ans("lancer vs paladin"), l = by("Lancer"), p = by("Paladin");
        assert.equal(t.id, `cmp:${l.k},${p.k}`);
        const L = l.L[l.L.length - 1], P = p.L[p.L.length - 1];
        assert.ok(t.a.includes(`<td${L[1] > P[1] ? ' class="kg-best"' : ""}>${n(L[1])}</td>`));
        assert.ok(t.a.includes(n(L[1] * L[4])) && t.a.includes(n(P[1] * P[4])), "HP of all units");
        assert.equal(L[5], P[5], "(the same power at level 10)");
        assert.ok(t.a.includes(`<tr><th>💪 Power</th><td>${n(L[5])}</td><td>${n(P[5])}</td></tr>`), "a tie: neither marked");
        assert.equal(ans("phoenix vs bone dragon vs imp").units.length, 3);
        assert.match(ans("compare monk and paladin at level 3").a, /at level 3:/);
        const four = ans("monk vs paladin vs lancer vs imp");
        assert.equal(four.id, "units");
        assert.deepEqual(four.units, ["Monk", "Paladin", "Lancer", "Imp"].map(key), "more than 3: tap one");
    });
    test("lists: filtered and ranked by the stat asked, from every unit", () => {
        const und = ans("strongest undead heroes");
        const pool = D.units.filter(u => u.f === "Undead" && u.t === "hero").sort((a, b) => b.L[b.L.length - 1][5] - a.L[a.L.length - 1][5] || a.n.localeCompare(b.n));
        assert.deepEqual(und.units, pool.slice(0, 5).map(u => u.k));
        assert.match(plain(und.a), new RegExp(`Top 5 Undead heroes by 💪 Power at their top level \\(of ${pool.length}\\)`));
        assert.match(plain(und.a), /The same number is a tie/);
        const fast = ans("fastest troops"), speeds = fast.units.map(k => D.units.find(u => u.k === k).spd);
        assert.deepEqual(speeds, speeds.slice().sort((a, b) => b - a));
        assert.equal(Math.max(...D.units.filter(u => u.t === "troop").map(u => u.spd)), speeds[0]);
        const slow = ans("slowest troops").units.map(k => D.units.find(u => u.k === k).spd);
        assert.deepEqual(slow, slow.slice().sort((a, b) => a - b));
        const all = ans("all undead troops");
        assert.equal(all.units.length, D.units.filter(u => u.f === "Undead" && u.t === "troop").length);
        assert.equal(ans("legendary tank troops").units.every(k => { const u = D.units.find(x => x.k === k); return u.r === "legendary" && u.roles.includes("Tank") && u.t === "troop"; }), true);
        assert.deepEqual(ans("highest hp troops").units.map(k => D.units.find(u => u.k === k).n)[0],
            D.units.filter(u => u.t === "troop").sort((a, b) => b.L[b.L.length - 1][1] - a.L[a.L.length - 1][1])[0].n);
    });
    test("the questions every other topic is tested with aren't taken over (only ones that name a unit)", () => {
        ["where is my profile", "how do i earn tokens", "which hero buffs my troops", "unit stats", "compare heroes", "where can i see troop stats", "troop hero synergy",
            "how do i level up", "power", "level", "best units", "help", "asdfgh", "banana", ""].forEach(q => {
            const r = H.reply(q, D);
            assert.ok(!r || !r.topic, `${q} → ${r && r.topic && r.topic.id}`);
        });
        assert.equal(H.reply("monk", null), null);
        assert.equal(H.reply("monk", { units: [] }), null);
    });
    test("the game's words are escaped, never HTML", () => {
        const evil = { units: [{ k: "x", n: "Evil <img src=x onerror=alert(1)>", t: "troop", r: "rare\"><b>", f: "Human", a: "Melee", img: "images/thumbs/X.jpg\"onerror=\"alert(1)",
            L: [[1, 1, 1, 1, 1, 1], [2, 2, 2, 2, 2, 2]], spd: 1, d: "<script>alert(1)</script>", ab: [{ n: "<b>Zap</b>", d: "<i>x</i>", x: {} }] }], why: [] };
        const t = H.reply(evil.units[0].n, evil).topic;
        const low = t.a.toLowerCase();
        ["<img src=x", "<script", "<b>zap", "onerror=\"alert", "\"><b>"].forEach(bad => assert.ok(!low.includes(bad), bad + " in " + t.a));
        assert.ok(t.a.includes("&lt;script&gt;") && t.a.includes("&lt;img src=x"));
    });
    test("a typo's distance", () => {
        assert.equal(H.dist("bonebraker", "bonebreaker", 2), 1);
        assert.equal(H.dist("monk", "monk", 1), 0);
        assert.equal(H.dist("abcdef", "uvwxyz", 2), 3, "past the limit: limit + 1");
    });
    test("the page: tiles, the Troops & Heroes button, the styles", () => {
        const guide = read("help-guide.js"), troops = read("troopsandheroes.html"), css = read("style.css");
        assert.match(guide, /fetch\("data\/guide-units\.json"\)/);
        assert.match(guide, /w\.openUnit\(to\.unit\)/);
        assert.match(guide, /"troopsandheroes\.html\?unit=" \+ encodeURIComponent\(to\.unit\)/);
        assert.match(troops, /function openUnit\(key\) \{/);
        [".kg-unit {", ".kg-stats {", ".kg-cmp td.kg-best", ".kg-rank {", ".kg-unit-tile {"].forEach(s => assert.ok(css.includes(s), s));
    });
});

describe("🏟️ Game modes: only what's in the game now", () => {
    test("no Tournament (not in the game yet): not a word to match, not in the answer; Headhunt, passes and the fusion calculator are", () => {
        const t = H.byId("modes");
        assert.ok(!t.k.some(k => /tournament/i.test(k)) && !/tournament/i.test(t.a), "a Tournament in the Game modes topic");
        assert.equal(H.ask("tournament").topic, null);
        for (const w of ["Headhunt", "281 rewards", "both passes", "the iron cap", "books → gems", "the price, the level and the chance of one more", "every league's reward", "every pass"]) assert.ok(t.a.includes(w), w);
    });
});

describe("📦 the chests' answer (2027-01-01)", () => {
    test("no free Wooden Chest (the shop's free gift is iron); the Epic Chest's ×10 is 3,000 💎 (the Legendary Bundle)", () => {
        const a = H.byId("odds").a;
        assert.ok(!/Wooden/.test(a), "the Wooden Chest is still in the answer");
        assert.ok(a.includes("the Epic Chest (350 💎, or ×10 for 3,000 💎 — the Legendary Bundle)"));
    });
});

describe("🎟️ the weekly giveaway's answer (2027-01-01, the user: tickets can be taken back out; the box = tickets, not people)", () => {
    test("says you can take them back out, and what the box counts", () => {
        const a = H.byId("weeklyGiveaway").a;
        assert.ok(a.includes("Changed your mind? <b>↩️ Take them back out</b> there, any day but Sunday."));
        assert.ok(a.includes("The box on the giveaway counts every ticket in it, not every player."));
    });
});
