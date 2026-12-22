/* help-guide.js — 🧭 the KIH Guide: "where is my profile?" → an answer, and
   a button that takes you there (or points at the button on Home).

   No AI service: every answer is written here, from the app's own wording,
   so it's instant, free, works signed out and can't make things up. A
   question is matched to a topic by its words — typos and other ways of
   saying it included ("pfp", "chnage my name") — and when nothing fits, the
   guide says so and offers topics instead of guessing.

   Shared by the page (window.HelpGuide, which also draws the guide) and the
   tests (require). A topic's `go` is data, not code: the page turns it into
   a move (goToPage, a tab inside a section, a button) — tests/help-guide.test.js
   checks every one points at something that exists. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.HelpGuide = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    /* ---------------- topics ----------------
       k: words and phrases that point to it (the more of them a question has,
          the better the match; a phrase counts more than a word; a word
          ending in "!" is a name that can only mean this topic, and counts more)
       a: the answer (written here, so it may hold a little HTML)
       go: where "Take me there" goes — { page, tab } / { page: "store", at } /
           { call } / { click }; none = an answer only. Social's World Chat
           opens on the chat, or on 📜 Lore with lore: true
       show: what "Show me" points at on Home (a selector)
       tiles: "bosses" — the answer also shows every boss as a picture to tap */
    const TOPICS = [
        // ----- you -----
        { id: "profile", broad: true, title: "👤 Your profile", k: ["profile", "my profile", "my account", "account page", "my card", "my stats", "me page", "change look", "switch look", "equip look", "wear look", "default picture"],
            a: "Tap <b>your character</b> at the top left of Home (or ☰ → Profile). It shows your card as others see it — your character, badges and 💗 hearts — and <b>✏️ Edit details</b> for your name, bio and game stats. Tap one of <b>Your looks</b> and <b>💾 Save profile</b> to wear it (your picture everywhere); <b>✏️ Edit</b> on your character opens the Wardrobe on that look.",
            go: { page: "profile" }, show: "#topbarAvatarWrap" },
        { id: "editProfile", title: "✏️ Change your name or details", k: ["change name", "edit name", "rename", "username", "name", "nickname", "bio", "edit profile", "trophies", "power", "clan name", "level", "server", "game stats", "change clan", "my clan name", "update profile"],
            a: "Open <b>Profile → ✏️ Edit details</b>. Change your in-game name, bio, server, level, trophies, power and clan there, then tap <b>Save profile</b>.",
            go: { page: "profile" } },
        { id: "character", title: "🧍 Your character", k: ["character", "my character", "avatar", "pfp", "profile picture", "picture", "change picture", "photo", "dress up", "outfit", "clothes", "wardrobe", "wear", "hat", "hats", "hair", "hairstyle", "eyes", "glasses", "shirt", "top", "pants", "shoes", "pet", "pets", "guy or girl", "skin"],
            a: "<b>🧍 Character</b> on Home: dress your character head to toe — hair, hat, eyes, glasses, mouth, neck, top, bottom, shoes, what you hold, a pet and a background. Pick guy or girl and skin; everything else comes from drops (the chest, achievements, events). Things you don't have are greyed out: 👁 Preview tries one on.",
            go: { page: "character", tab: "wardrobe" }, show: ".home-menu-btn[onclick=\"goToPage('character')\"]" },
        { id: "achievements", title: "🏅 Achievements & badges", k: ["achievement", "achievements", "badge", "badges", "trophy case", "milestone", "rewards for playing"],
            a: "<b>🏅 Achievements</b> on Home shows what you've unlocked and what's next — claim the rewards there. Badges you've earned can be shown on your card. ⚔️ Warband has three of its own there — <b>Warlord</b> (wins), <b>Survivor</b> (top-2 finishes) and <b>Climber</b> (your most Warband trophies in a season) — paid like the rest. Under them, <b>🎮 In the games</b> shows 🏰 The Keep's and 🏯 Gatekeepers' own achievements as they stand — you claim those inside each game (▶ Play).",
            go: { page: "achievements" }, show: ".home-menu-btn[onclick=\"goToPage('achievements')\"]" },
        { id: "items", title: "💪 Your items and bonuses", k: ["item", "items", "bag", "backpack", "inventory", "bonus", "bonuses", "perk", "perks"],
            a: "Every item is something to wear — find them in <b>Character → 👕 Wardrobe</b>. <b>Character → 💪 Bonuses</b> adds up what they all give you: always on, worn or not.",
            go: { page: "character", tab: "bonuses" } },
        { id: "style", title: "✨ Styles (frames, name effects, chat bubbles)", k: ["style", "styles", "border", "avatar border", "frame", "name effect", "name colour", "name color", "glow", "name glow", "glowing name", "make name glow", "chat bubble", "bubble", "emote", "emotes", "cosmetic", "cosmetics"],
            a: "<b>Character → ✨ Style</b>: pick the frame around your character, your name effect, chat bubble and emote packs. Everyone sees them — on your profile, posts, chat and the Games leaderboard. Faded ones aren't yours yet; tap ⓘ to see how to get them.",
            go: { page: "character", tab: "style" } },

        // ----- tokens, quests, store -----
        { id: "quests", title: "⚔️ Daily quests", k: ["quest", "quests", "daily quest", "daily quests", "mission", "missions", "task", "tasks", "daily login", "login reward", "check in", "streak", "sunday chest", "claim"],
            a: "Daily quests are the <b>📅 calendar icon</b> at the top of Home. Log in every day for <b>1 🪙</b>; quests are worth <b>4 🪙</b> a day — finish one, then tap <b>Claim</b>. Logging in Monday–Saturday unlocks Sunday's chest.",
            go: { page: "quests" }, show: ".icon-btn[title='Daily Quests']" },
        { id: "earnTokens", title: "🪙 How to earn tokens", k: ["token", "tokens", "coin", "coins", "earn tokens", "get tokens", "free tokens", "earn", "how to earn", "more tokens", "money"],
            a: "Free ways to earn 🪙: log in every day (<b>1 🪙</b>, plus Sunday's chest), do the <b>daily quests</b> (<b>4 🪙</b> a day), and finish <b>🎲 Today's Puzzle</b> in Games (<b>1 🪙</b>). The weekly Games leaderboard pays the top 5 too. You can also buy token packs in the Store.",
            go: { page: "quests" }, show: ".icon-btn[title='Daily Quests']" },
        { id: "store", title: "🛒 Store (token packs & supporter plans)", k: ["store", "shop", "buy", "purchase", "pay", "paypal", "token pack", "token packs", "buy tokens", "supporter", "subscription", "subscribe", "monthly plan", "vip", "premium", "no ads", "remove ads", "turn off ads", "ads", "donate"],
            a: "The <b>🛒 Store</b> has token packs ($1 to $10 — the $10 pack is 1,000 🪙, which turns into 10,000 ✨ Stardust if you like) and monthly Supporter plans (80 or 180 🪙 a month). Tap <b>+</b> next to your tokens on Home to get there too.",
            go: { page: "store" }, show: ".home-menu-btn[onclick=\"goToPage('store')\"]" },
        { id: "chest", title: "🧰 Adventurer's Chest", k: ["chest", "adventurer chest", "adventurers chest", "loot", "loot box", "open chest", "random item", "seasonal"],
            a: "The <b>🧰 Adventurer's Chest</b> is in the Store — open it with ✨ Stardust for a random thing to wear or a style.",
            go: { page: "store", at: "chest" } },
        { id: "hearts", title: "💗 Hearts (send a friend a heart)", k: ["heart", "hearts", "send heart", "send a heart", "send hearts", "give heart", "give a heart", "like profile", "like a profile", "collect hearts", "collect heart", "my hearts", "send back"],
            a: "Send each friend a <b>💗 heart</b> once a day (5 a day, 10 for Super Supporters): tap <b>💗</b> next to them in <b>Social → Friends</b>, or <b>💗 Send a heart</b> on their profile. It's theirs — they collect it in <b>Social → Friends → 💗 Hearts</b> and can send one back. Send all of yours in a day for +3 💗. Hearts took over from 👍 likes (your old likes still count).",
            go: { page: "social", tab: "friends" } },
        { id: "heartShop", title: "💗 Heart Shop", k: ["heart shop", "hearts shop", "spend hearts", "spend my hearts", "heart spin", "spin", "wheel", "love bunny", "red rose", "heart headband", "heart shades", "sweater"],
            a: "The <b>💗 Heart Shop</b> is in the Store (tap your 💗 at the top — beside the 🪙 — to go straight there): spend hearts on things to wear (each with a bonus) or a <b>🎡 spin</b> (30 💗) for tokens, chest draws, items and Heart Spin-only treasures like the Love Bunny.",
            go: { page: "store", at: "hearts" } },
        { id: "sets", title: "👘 Outfit Sets", k: ["outfit set", "outfit sets", "set", "suit", "full outfit", "buy a full outfit", "whole set", "full set", "costume", "celestial", "celestial set", "whole outfit", "stargazer coat", "nebula hair"],
            a: "<b>👘 Outfit Sets</b> are in the Store: a whole look, head to toe, for ✨ Stardust. Buy it and you get every piece at once (each with a bonus — more ✨ with every login and Heart Spin, an extra heart to send), and <b>🧍 Wear the set</b> puts it all on.",
            go: { page: "store", at: "sets" } },
        { id: "stardust", title: "✨ Stardust (free every day)", k: ["stardust", "star dust", "free stardust", "daily gift", "free gift", "daily deals", "deals", "discount", "sale", "convert tokens", "convert", "converter", "exchange", "free chest", "sunday chest"],
            a: "<b>✨ Stardust</b> pays for the chest, things to wear and more looks. Your <b>daily login</b> in <b>📅 Daily Quests</b> gives it on Tuesdays, Thursdays and Saturdays (and Sunday brings a free chest), achievements and the Heart Spin give more, and in the <b>🛒 Store</b> you can shop the <b>🛍️ Daily Deals</b> (30% off) or turn tokens into Stardust (1 🪙 = 10 ✨ — it can't be turned back). Your ✨ shows at the top — beside the 🪙 on Home and on every page — and tapping it takes you to the Daily Deals.",
            go: { page: "quests" } },
        { id: "xmas", title: "🎄 Christmas Calendar, ×2 Doublers and the 🎅 Santa Set", k: ["christmas", "xmas", "christmas calendar", "advent", "advent calendar", "calendar", "door", "doors", "premium", "premium pass", "christmas pass", "frost", "frost doubler", "doubler", "x2 doubler", "×2 doubler", "double tokens", "remove frost doubler", "take back frost doubler", "undo frost doubler", "remove doubler", "take back doubler", "santa", "santa set", "santa hat", "reindeer", "elf", "little elf", "sleigh", "token back", "tokens back", "december"],
            a: "In December the <b>🛒 Store</b> has the <b>🎄 Christmas Calendar</b>: a <b>🎁 free door</b> every day (open it on its day — miss it and it's gone), and <b>⭐ Premium</b> (300 🪙) adds a bigger door every day that waits for you until 6 January — over the month its ✨ add up to just the <b>🎅 Santa Set</b>'s price (13,800 ✨), plus 360 🪙 back, chest draws, hearts, the Little Elf and three <b>×2 Doublers</b> (they were called ❄️ Frost Doublers — the same thing). Use a ×2 Doubler on a Secret Giveaway you've put tokens on and they count ×2 in its draw. Changed your mind? Tap <b>↩️ Take the ×2 Doubler back</b> before entries close and it's back in your bag for another giveaway. The <b>🎅 Santa Set</b> (Outfit Sets, 1 Dec – 6 Jan) gives some of the tokens you add to a Secret Giveaway straight back.",
            go: { page: "store", at: "xmas" } },
        { id: "newyear", title: "🎆 New Year Calendar, the 🥳 Countdown Set and New Year emojis", k: ["new year", "new years", "new year's", "happy new year", "2027", "january", "new year calendar", "new years calendar", "january calendar", "january pass", "new year pass", "countdown", "countdown set", "party crown", "2027 glasses", "sequin", "sparkler", "midnight owl", "fireworks", "firework", "rooftop", "new year emojis", "new year emoji pack", "custom emojis", "moving emojis", "animated emojis"],
            a: "In January the <b>🛒 Store</b> has the <b>🎆 New Year Calendar</b>: a <b>🎁 free door</b> every day (1 January's is a big one: 5 🪙 and 100 ✨ — open it on its day, miss it and it's gone), with the <b>🎆 New Year Emoji Pack</b>, a Midnight Rooftop background and more inside. <b>⭐ Premium</b> (100 🪙) adds a bigger door every day that waits for you until 5 February — over the month its ✨ add up to just the <b>🥳 Countdown Set</b>'s price (6,000 ✨), plus 120 🪙 back, 2 chest draws, 30 💗, a <b>×2 Doubler</b> and three looks only Premium has. The New Year Emoji Pack has the site's own moving emojis (2027, fireworks, a sparkler, a party popper…) to use in chat and as reactions.",
            go: { page: "store", at: "newyear" } },
        { id: "event", title: "🎉 Events", k: ["event", "events", "limited time", "halloween", "festival"],
            a: "When there's an event on, it has its own part in the <b>🛒 Store</b>.",
            go: { page: "store", at: "event" } },

        // ----- promo -----
        { id: "codes", title: "🎁 Promo codes", k: ["promo", "promo code", "promo codes", "code", "codes", "redeem", "gift code", "coupon", "voucher", "new codes", "latest codes"],
            a: "The newest Kingdom Clash codes are in <b>🎁 Promo Codes → Latest Codes</b>.",
            go: { page: "promo", tab: "codes" }, show: ".home-menu-btn[onclick=\"openPromoTab('codes')\"]" },
        { id: "weeklyGiveaway", title: "🎡 Weekly giveaway", k: ["giveaway", "weekly giveaway", "wheel", "spin", "spin the wheel", "win", "winner", "prize", "raffle", "lucky draw", "draw"],
            a: "<b>Promo Codes → Weekly Giveaway</b>: free to enter, with a new winner every Sunday.",
            go: { page: "promo", tab: "vip" } },
        { id: "secretGiveaway", title: "🎁 Secret giveaways", k: ["secret giveaway", "secret giveaways", "secret", "extra chances", "drop tokens", "enter tokens"],
            a: "<b>Promo Codes → 🎁 Secret Giveaways</b>: free to enter, and every token you drop in is one more chance on top of your free one. Tokens are used up when the winners are drawn, win or lose — they come back if you take them out before.",
            go: { page: "promo", tab: "secret" } },

        // ----- games -----
        { id: "games", broad: true, title: "🎮 Games", k: ["game", "games", "play", "minigame", "mini game", "fun", "bored"],
            a: "<b>🎮 Games</b> on Home: 🎲 Today's Puzzle (one game a day, and 🎮 More games under it: Unitle, Higher or Lower, Trivia, Hangman, Blur and Memory), ⚔️ Adventures (🏰 The Keep — an open-world adventure — and ⚔️ Warband) and a weekly 🏆 leaderboard.",
            go: { page: "games", tab: "today" }, show: ".home-menu-btn[onclick=\"goToPage('games')\"]" },
        { id: "puzzle", title: "🎲 Today's Puzzle", k: ["today puzzle", "todays puzzle", "daily puzzle", "puzzle", "roulette", "daily game"],
            a: "<b>Games → 🎲 Today's Puzzle</b>: one game a day — one run, the same for everyone. It keeps going until you miss, like the other runs, and your score counts <b>double</b> on the weekly 🏆 leaderboard (up to 40 a day) — just the puzzle each day can put you high on the board. <b>+1 🪙</b> when it ends. That game's runs under 🎮 More games count double that day too.",
            go: { page: "games", tab: "today" } },
        { id: "leaderboard", title: "🏆 Games leaderboard", k: ["leaderboard", "ranks", "rank", "ranking", "top players", "weekly prize", "prizes", "high score", "record", "points"],
            a: "<b>Games → 🏆 Ranks</b>. 🎲 Today's Puzzle (one run a day, ×2) scores up to 40 points a day, and your best run this week in each game counts on top (up to 20 points, double on its puzzle day). The week ends Sunday midnight (Singapore time); the top 5 win <b>30 / 20 / 15 / 10 / 10 🪙</b>.",
            go: { page: "games", tab: "ranks" } },
        { id: "gameRanks", title: "🏅 Ranks in the games", k: ["gatekeepers rank", "gatekeepers ranks", "gatekeepers leaderboard", "gatekeepers board", "keep rank", "keep ranks", "keep leaderboard", "keep board", "game ranks", "my ranks", "hero level rank", "most stars", "warband rank on profile", "ranks on profile"],
            a: "Each big game has its own <b>🏅 Ranks</b> board — the top 50, and your place: 🏯 <b>Gatekeepers</b> by ★ earned (out of 180), then stages cleared (the 🏅 Ranks button under the land); 🏰 <b>The Keep</b> by your hero's level (up to 30), then monsters beaten (🏛️ Hall of Heroes → 🏅 Ranks); ⚔️ <b>Warband</b> by 🏆 trophies this season (🏆 Leaders). The same score: the same place. Your ranks show on your 👤 Profile, and on anyone's profile you open.",
            go: { page: "profile" } },
        { id: "keep", title: "🏰 The Keep", k: ["the keep", "keep", "dungeon", "dungeon game", "adventure", "rpg", "keep achievements", "keep achievement", "warden's crest", "haggle", "haggling", "tavern", "hall of heroes", "keep profile", "my hero", "chapel", "temple", "shrine", "pray", "blessing", "safe ground", "daily quests", "daily reward", "big reward", "weekly reward", "finish all dailies", "achievement tiers", "achievement rewards", "claim all", "claim everything", "back to the start", "back to start", "where did i come in", "leave the keep", "clues", "notebook", "lantern", "grappling hook", "rune key", "dark cave", "high ledge", "rune door", "lost things", "detective", "my pet not showing", "pet not showing", "homeland", "monsters while talking", "attacked while talking", "cant talk", "prompt shoots", "heal", "healing", "smithy", "blacksmith", "quest board", "soul knight", "quest game", "story mode", "the missing warden", "warden", "elda", "hearthmoor", "the roads", "fusion", "fuse", "fuse items", "fusing", "furnace", "alchemist", "the wilds", "wilds", "open world", "inventory", "my bag", "materials", "sell items", "gear level", "weapon level", "gear rarity", "rarity", "quality", "why is my sword weaker", "weapon xp", "recipe", "recipes", "fusion failed", "fuse failed", "character level", "my level", "level up my character", "how do i level up", "keep xp", "keep tokens", "tokens from the keep", "keep coins", "keep collection", "keep class", "pick a class", "mage", "knight", "assassin", "skill points", "keep skills", "respec", "fireball", "shield wall", "shadow step", "keep ability", "rotate my phone", "landscape"],
            a: "<b>Games → ⚔️ Adventures → 🏰 The Keep</b> (🧪 a demo — still being built, so things may change): an open-world adventure as your own character — your outfit is your gear. It plays sideways (turn your phone). 🧙 First you pick a class: 🔮 <b>Mage</b> (lots of mana, a staff, 🔥 Fireball — but fragile), 🛡️ <b>Knight</b> (lots of HP and defense, a sword, 🛡️ Shield Wall) or 🗡️ <b>Assassin</b> (fast, big crits, lucky, twin daggers, 🌑 Shadow Step) — each starts with its own stats, weapon and ability (its own button, or Q). 📜 <b>Each class has its own story</b>: it begins with a short drawn opening, in your own home region — 🔮 Aurelspire, the academy on the cliffs; 🛡️ Ashford Hold, a castle in the highlands; 🗡️ Murkwater, the canal city — with its own people and monsters. Quests come one after another (📜 the button at the top shows them): 10 at home, then the road to Hearthmoor, 12 more out in the four lands, and 'The Hollow Crown' once Elda's home. Every quest pays something (🔶, ⭐ XP, potions, gear, skill points, a stronger ability, a pet, a title). People with a ❗ have a side quest; odd things about the world hide ❔ hidden ones; there's a 📅 weekly contract and a 🐾 monster codex too. 🛣️ You walk home: each class's home has its own road out of the meadow round Hearthmoor — Aurelspire's at the north-east corner, Ashford Hold's at the south-east, Murkwater's at the south-west — walk through its arch; your home's road out (always open) brings you back to it. ⛵ Saltmere is by ship, from the coach yard. 🗺️ Tap the little map for the big one: tap a place and 🧭 a dotted trail on the ground guides you there (📜 or straight to your quest). 🔥 Each land's camp fire is a checkpoint — fall out there and you wake by it. 📜 Your next quest shows at the top as a gold button with 🧭 Guide me — tap it (or 🧭 Show me the way on any quest in 📜 Quests) and 🔴 a trail of red dots on the ground leads you to what it needs — through a gate or onto your home's road, it picks up again on the other side — round walls, trees and ponds (who to talk to, what to beat, where something grows); when the quest moves on, so does the trail. ☀️ Five daily quests a day too (📜 Quests → ☀️ Daily &amp; weekly), each paying 🔶 and ⭐ XP — and <b>🌟 finish all five</b> for the day's big reward on your account: ✨ 150 and 💗 2; finish the week's contract for ✨ 500, 💗 5 and 🪙 2 (sign in to claim those; once a day and once a week). 🎁 Claim shows only on what's done. When one's done, or the weekly contract or a codex step, the 📜 button glows with how many are waiting to be claimed, and <b>🎁 Claim all</b> takes them all at once (one for daily &amp; weekly, one for the codex). ⛵ <b>Story 2</b>: once The Hollow Crown's done, a ship sails from the coach yard to <b>Saltmere</b>, a harbour town by the sea — 12 more quests, new monsters and bosses, and 🏠 houses for sale: buy one with 🔶 to sleep there free (HP and mana full) and collect rent each day you play. 🏝️ <b>Story 3</b>: once Maren's in chains, Captain Rook's ship sails from the end of Saltmere's pier to <b>the Pale Isles</b> — 12 more quests, new monsters and four bosses, ending with the Pale King (its ship brings you back to Saltmere). 🌍 Hearthmoor's four gates open onto one big world — the 🌾 Farmlands south, the 🕸️ Spider Woods west, the 🏜️ Sunken Dunes east, the ❄️ Frost Peaks north. Go anywhere: the further lands are much tougher — each has monsters of its own (field rats and scarecrows, wolves and puffshrooms, scorpions and sand wraiths, yetis and frost bats), and a 🛡️ guard outside each gate and a scout at each land's camp tell you what's out there. 📜 Story 1, <i>The Missing Warden</i>: beat each land's boss in turn (south, west, east, north — each sleeps till the one before is beaten) and follow the clues to Elda. Walk back in through any gate to keep what you found. 👑 Each land has three bosses — a lesser one by the town, a greater one in the middle and its own at the far end — stronger the further out. 👤 Tap your HP and mana at the top (anywhere) for your hero: ⭐ skill points (− and ＋, free, any time), your gear and stats. 🔶 Your shards stay on screen out in the world too, with what you've found this trip. ❤️ Your HP and mana go with you from place to place, and fill up when you come back to Hearthmoor or your own home — in town you're always full, even the moment you log in. Somewhere that isn't yours (Saltmere, the Pale Isles) you come in as you are: pray, sleep in a house of your own or drink a potion. Out there, drink a potion, level up or pray — ⛪ the chapel in the meadow off Hearthmoor's north-west wall, 🛕 the Temple of the Tides in Saltmere, ⛩️ a shrine by each land's camp and in each home's courtyard: once a day each, HP and mana full and a blessing for the rest of the day (🧪 a health potion in your bag drinks itself when you're low — and saves you from a hit that would knock you out). 🕊️ Safe ground: beside the people you talk to (and the places you pray) monsters keep off and their shots fizzle out (the gate guards count too, so you step out of town safe), and ⚔️ always says ✅ Yes to talk — out in the open, ⚔️ fights when a monster's close by. 📍 Lost? ☰ → <b>Back to the start</b> takes you to where you came in (not while a monster's after you). 🚪 <b>Exit</b> (in ☰, in red) leaves The Keep — you keep everything. 🔍 <b>Lost things</b>: three tools — 🏮 a Miner's Lantern, 🪝 a Grappling Hook, 🗝️ a Rune Key — each made by ⚒️ Brann at the smithy from three parts half-buried about the four lands (📜 Quests → 🔍 Clues is your notebook: where each one lies, with 🧭 Guide me); each tool opens a sealed place (🕳️ a dark cave, 🧗 a high ledge, 🚪 a rune door) that pays once — and what's inside helps with the next tool. 🐾 The pet you wear in your outfit shows under 📜 Quests → 🏷️ Titles &amp; pets. 🏆 Achievements (the 🏆 cup at the top of the screen — it glows when one's ready) (with the 🌟 big daily and weekly rewards) are how anything real leaves The Keep — tiered like the site's (tap one to see every tier and what it pays; tap its gear for that piece's stats): beat monsters and bosses, level up, find and make things, finish quests, explore, haggle — every tier you reach pays 🪙 (some ✨, 💗 or something to wear too) on your account, and some give ⚔️ gear for your bag (sign in to claim). 📖 Tap any item to see what it does. 💨 Hold Sprint (Shift) to run; your ability has its own button (Q); a level up stops the game so you can spend your points. What you find goes in your 🎒 bag (B); 🔥 fuse it in the town furnace, your bag holds everything (no limit), or sell it at 🏪 the market — and buy there too: every item shows its 📊 market rate; take Gideon's price or haggle (push too hard and he won't deal in it today). In Hearthmoor: 🏛️ the Hall of Heroes (your hero — level, XP, stats, gear and records; ☰ → 👤 Your hero shows it anywhere), ⚒️ the smithy (Brann makes anything you know the recipe for — for sure, for 🔶) and 📋 the quest board (paid hunts and fetching — new ones every 4 hours; the higher your level, the more on offer and the more you can take at once). ⭐ You level up as you beat monsters (up to Lv 30) — each level gives 3 skill points to spend (tap your level, or ⭐ Skills in the bag) on HP, mana, damage, defense, crit, speed or luck; defense, crit, speed and luck take only so many, and you can take points back and put them elsewhere any time, free (− and ＋ in ⭐ Skills: tap ⭐ Lv at the top, ☰, or K). What a monster leaves makes sense: a beast leaves its parts, a raider carries coins, potions, maybe a weapon or a 📜 recipe. 🎲 Every piece of gear rolls its own rarity (Common → Legendary) and quality when you get it — two Iron Swords can be very different, and 🍀 luck helps. 📜 Recipes drop on the roads and show what a mix makes — and there's lots to try (a 🪵 branch and an iron sword make a Branchblade); the furnace always shows a fusion's chance first — a miss costs only one of the two things (gear drops a rarity instead — Common gear breaks) and makes that recipe's next try +10% likelier. 💀 Fall on a road and you keep half of what you found that trip; ⚔️ a weapon you find stays yours until you put it away. Buy and sort the Store's things in the 🪞 wardrobe. What you find and make stays in The Keep — 🏆 achievements will bring rewards to your account. (A new version started everyone afresh.)",
            go: { page: "games", tab: "play" } },
        { id: "warband", title: "⚔️ Warband", k: ["warband", "war band", "season troops", "locked unit", "locked troop", "troop rotation", "auto battler", "autobattler", "auto chess", "merge game", "merge units", "buy units", "team bonus", "team bonuses", "synergy", "synergies", "4 player", "bots game", "warband abilities", "delete unit", "sell unit", "warband ranked", "warband rank", "warband ranks", "warband season", "ranked match", "rank points", "warband trophies", "trophies", "trophy match", "glory road", "trophy road", "commander", "commanders", "commander power", "commander powers", "merge with 2", "warband twins", "extra unit on the board", "warband heroes", "equip a hero", "warband medals", "medals", "shards", "level up commander", "warband chest", "supply crate", "war chest", "royal chest", "practice match", "warband 3d", "warband fight", "warband leaderboard", "warband rewards", "troop book", "unit stats", "season prize", "casual match", "rest stage", "warband camp", "warband rewards pick", "warband equipment", "warband items", "equip unit", "overtime", "warband time limit", "lock shop", "warband sideways", "warband landscape", "vanguard", "marksman", "marksmen", "warband icons", "warband factions", "faction icons", "which units go in front", "warband classes", "warband class", "guardian", "brawler", "assassin class", "caster", "support class", "two roles", "warband modes", "warband mode", "fair trade", "merge bounty", "armory", "training dummy", "training dummies", "toxic mist", "last stand", "blink", "warband health", "warband hp"],
            a: "<b>Games → ⚔️ Adventures → ⚔️ Warband</b>: you and 3 rivals — your 👑 commander sets your ❤️ (10 to 23). Each round you get 💰 gold to buy troops and heroes from the shop (nothing under 2 💰; a unit sells for 1 less — the shop changes with every buy (and stays the same between rounds), so buying and selling is how you see new ones; ⬆️ level up to field more and see rarer ones — it gets cheaper every round; 4 in 10 cards are another copy of a unit you have, so your rarer units reach ★2 and ★3 too), put them on your board, then your team fights another's — lose and you lose 1 ❤️ for each of their units still standing. Three of the same merge into a ★2 (three ★2s into a ★3); every unit has <b>two roles</b>, shown over it — its faction (🧑 Human, 💀 Undead, 🧙 Mage, 😈 Demon, 🌟 Elevate) and its class: 🛡️ <b>Guardian</b> (the tank — put it in front), 🗡️ <b>Brawler</b> (hits hard up close), 🥷 <b>Assassin</b> (leaps onto the enemy's back row as the fight starts), 🏹 <b>Marksman</b> and ✨ <b>Caster</b> (from range — keep them behind) or 💚 <b>Support</b> (heals, shields, cheers on). Units of the same faction or class on the board give team bonuses. 🔄 Each <b>season</b> (a month) has its own troops: 5 of each big faction (🧑 💀 🧙) in the shop, and every 😈 and 🌟 — the rest aren't in the game that month. Each big faction's 6th, for its 6/6 bonus, is 🔒 <b>locked</b>: it comes only from a 🎯 challenge step (your 👑 commander's challenge — every step reached, pick 1 of 3 rewards), which can offer a 🔓 <b>random locked troop</b>: any of the locked ones, ★1 at the 1st step, ★2 at the 2nd, ★3 at the 3rd — only yours, for that match. You see who you'll fight next and their team, so you can set yours against it; each unit uses its own ability (Meteor Strike, Snowball, Healing Veil…) when its ⏱ countdown runs out, and heroes have their ⭐ talents. 👥 shows how many you can put on the board; ✕ deletes a unit (1 💰 less than it cost back). The shop changes with every buy; it shows 4 at first and the bench holds 4 — one more of each every 2 levels (up to 7 and 8). 🎲 Every match has a <b>mode</b>, picked at random — 🎁 Free Pick (your first buy every round is free), ✨ Merge Bounty (merges pay 💰), 🎒 Armory (equipment every round, up to one for each unit you can field), 🎯 Training Dummies (a free dummy every other round with 2 random team bonuses, a faction and a class), ☠️ Toxic Mist (after 15 s everyone's hurt), 🔥 Last Stand (the last unit on a side gets stronger) or 🌀 Blink (units teleport behind the enemy) — tap it at the top while you play. 🏕️ <b>Rest stages</b> (round 3, 7, 11…): no rival — you fight a bot camp, losing no ❤️ either way, then 🎁 pick a reward (beat it: 1 of 3, lose: 1 of 2) — 🎒 equipment, a troop or hero, 👥 room for one more unit on the board, 💰 or ⬆️ XP. 🎒 <b>Equipment</b>: tap it in your bag, then a unit, to put it on (one each; 📖 → 🎒 Items lists all 16). ⏩ No time limit: a long fight goes into overtime — it plays faster and every blow hits harder till one side falls. Last one standing wins. 📱 On a phone, play it upright. 🏆 Pick a <b>🏆 Trophy match</b> or <b>⚔️ Practice</b>: a trophy match moves your <b>trophies</b> by where you finish (1st +40, 2nd +20, 3rd −10, 4th −20 — a little harder from 🏆 1,000) — the more you have, the sharper the bots. The <b>🛣️ Glory Road</b> has a reward at each trophy count (🎖️ medals, ✨, 💗, 🪙, chests and new commanders): claim each one you reach. A season is a calendar month: then other troops come in, everyone goes back to 🏆 0 and the road's rewards come back (anything reached but not claimed is given to you). <b>👑 Commanders</b>: pick one before a match on the 👑 Commanders page — 🚩 banners count as one more of their faction or class for your team bonuses and have a perk (💰 at the start, faster attacks, a shield…); the others have a power instead: ⚔️ in the fight (fireballs, shields, heals, lightning, frost, wolves, skeletons), 💰 in the shop (merges that pay, sales at the full price, interest, a free unit, equipment, a cheaper ⬆️ level up) or 📜 a rule bent (👯 the Twins merge 2 copies, not 3; 🏰 Gerrit fields one more). You start with two, more come from the road and chests, and you level them up (to 10) with their shards and 🎖️ medals — every level, its power grows or it gets ❤️ +1. 🎖️ <b>Medals</b> come with every match (by your place), and 1st or 2nd wins a chest (🗃️ for 1st, 📦 for 2nd; 4 a day), opened at once. 🏆 <b>Leaders</b> shows this month's most trophies and your place. 🎁 <b>Every match pays</b> by where you finish — the day's first 3 all of it, then 10% less a match down to 20%, and your trophies multiply it (×1 up to ×2 at 🏆 1,500). Fights play out in <b>3D</b>: the troops walk, strike, shoot and cast their abilities — drag to turn the board, tap a unit for its stats, ⏩ 2× to speed it up. <b>📖</b> (top right) is the troop book: this season's units — each one's 3D model and stats at each ★, its ability and talent, and every team bonus. Every match is played on our server, so you need to be signed in.",
            go: { page: "games", tab: "play" } },
        { id: "memory", title: "🃏 Memory", k: ["memory", "memory game", "card", "cards", "matching", "match cards", "flip", "pairs"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → 🃏 Memory</b>: flip two cards at a time and find every pair before the clock runs out. Each level adds 4 more cards and more time.", go: { page: "games", tab: "memory" } },
        { id: "unitle", title: "🎯 Unitle", k: ["unitle", "wordle", "mystery unit", "guess the unit"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → 🎯 Unitle</b>: find the mystery troop or hero — each guess shows what matches.", go: { page: "games", tab: "unitle" } },
        { id: "hilo", title: "⬆️ Higher or Lower", k: ["higher or lower", "hilo", "hi lo", "higher lower", "which has more"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → ⬆️ Hi-Lo</b>: pick which unit has more of a stat — keep going until you miss.", go: { page: "games", tab: "hilo" } },
        { id: "trivia", title: "🧠 Trivia", k: ["trivia", "quiz", "questions", "test my knowledge"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → 🧠 Trivia</b>: questions about troops and heroes — how many can you get in a row?", go: { page: "games", tab: "trivia" } },
        { id: "hangman", title: "🪢 Hangman", k: ["hangman", "letters", "guess letters", "spell"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → 🪢 Hangman</b>: guess a unit's name a letter at a time — 6 misses and you're out.", go: { page: "games", tab: "guess" } },
        { id: "blur", title: "🔍 Blur", k: ["blur", "blurry", "blur game", "zoom", "close up", "guess the picture"], a: "<b>Games → 🎲 Today's Puzzle → 🎮 More games → 🔍 Blur</b>: name the troop or hero from a blurry close-up.", go: { page: "games", tab: "blur" } },

        // ----- social -----
        { id: "social", broad: true, title: "👥 Social", k: ["social", "community", "people", "players", "chat"],
            a: "<b>👥 Social</b> on Home: World Chat, Friends and messages, Clan recruitment, Formations and Tier lists.",
            go: { page: "social" }, show: ".home-menu-btn[onclick=\"goToPage('social')\"]" },
        { id: "worldChat", title: "🌍 World Chat", k: ["world chat", "global chat", "public chat", "chat with everyone", "chatroom", "chat room", "world", "talk", "talk to players", "talk to people", "delete message", "delete my message", "translate", "reply", "react"],
            a: "<b>Social → 🌍 World Chat</b> — one chat for everyone. Tap a message for Reply, React, Copy, Translate or Report — and Delete on your own messages.",
            go: { page: "social", tab: "world" } },
        { id: "lore", title: "📜 Lore & fan fiction", k: ["lore!", "fan fiction!", "fanfiction!", "fanfic!", "fan fic!", "lore theory", "lore theories", "theory", "theories", "story", "stories", "write a story", "my story", "backstory", "write"],
            a: "<b>Social → 🌍 World Chat → 📜 Lore</b> — fan fiction and lore theories. Tap <b>✍️ Write</b> for a title, your story (up to 20,000 characters) and a cover picture if you like. Tap a story to read it, ❤️ like it and comment.",
            go: { page: "social", tab: "world", lore: true } },
        { id: "notifications", title: "📣 Notifications", k: ["turn on notifications", "turn on notification", "turn off notifications", "stop notifications", "notification settings", "notify me", "push notifications", "chrome notification", "chrome notifications", "allow notifications", "alert me", "new promo code alert", "new giveaway alert", "notifications blocked"],
            a: "<b>⚙️ Settings → 📣 Notifications</b>: turn it on and your browser asks if the site can send notifications — say Allow, and you'll get one whenever there's a <b>new giveaway or promo code</b> you can take part in, <b>news</b> from the site (like a new 📅 calendar in the Store), or a <b>message to you</b> (tap it to open your 📬 Inbox). Tap it again to turn them off. Blocked by mistake? Allow notifications for this site in your browser's site settings. (On iPhone, add the site to your Home Screen first.)",
            go: { page: "settings" } },
        { id: "music", title: "🎵 Music & sound", k: ["music!", "sound", "sounds", "sound effects", "song", "background music", "mute", "unmute", "volume", "too loud", "turn off music", "turn off the music", "stop the music", "quiet", "noise", "ding", "buzz"],
            a: "Tap <b>🎵</b> at the top of Home (or any page): turn the <b>music</b> or the <b>🔔 game sounds</b> off, or slide the <b>volume</b>. It's also in <b>⚙️ Settings</b>. Your choices are remembered.",
            go: { page: "settings" }, show: "#musicBtnHome" },
        { id: "friends", title: "💬 Friends & messages", k: ["friends", "friend list", "my friends", "message", "messages", "dm", "dms", "private message", "inbox chat", "direct message", "talk to friend"],
            a: "<b>Social → Friends</b>: your friends and your private chats with them, plus suggested friends.",
            go: { page: "social", tab: "friends" } },
        { id: "addFriend", title: "➕ Add a friend", k: ["add friend", "add friends", "friend request", "send friend request", "follow", "make friends", "find player", "search player"],
            a: "Tap someone's <b>picture or name</b> — in World Chat, a post or Suggested Friends — then <b>➕ Add Friend</b>. Requests sent to you are under the <b>👥 icon</b> at the top of Home.",
            go: { page: "social", tab: "friends" }, show: "#friendReqBtnHome" },
        { id: "friendRequests", title: "👥 Friend requests", k: ["friend requests", "requests", "pending", "accept friend", "who added me", "accept"],
            a: "Friend requests sent to you are under the <b>👥 icon</b> at the top of Home — accept or decline them there.",
            go: { click: "#friendReqBtnHome" }, show: "#friendReqBtnHome" },
        { id: "clan", title: "🏰 Clan recruitment", k: ["clan", "clans", "recruit", "recruitment", "join clan", "find clan", "guild", "team up"],
            a: "<b>Social → Clan</b>: clan recruitment posts — post yours or find one to join.",
            go: { page: "social", tab: "clan" } },
        { id: "formation", title: "⚔️ Formations", k: ["formation", "formations", "lineup", "line up", "setup", "build", "deck", "team setup", "share lineup", "share formation", "post formation"],
            a: "<b>Social → Formation</b>: players share their formations — browse them or post your own.",
            go: { page: "social", tab: "formation" } },
        { id: "tierList", title: "📊 Tier lists", k: ["tier list", "tier lists", "tierlist", "tier", "best units", "best unit", "best hero", "best troop", "best", "strongest", "meta", "ranking units"],
            a: "<b>Social → Tier List</b>: tier lists made by players — rank the units yourself or see others'.",
            go: { page: "social", tab: "tierlist" } },
        { id: "reportPlayer", title: "🚩 Report a player or message", k: ["report player", "report message", "report someone", "report user", "abuse", "harass", "harassment", "spam", "spamming", "spammer", "scam", "scammer", "rude", "block", "toxic"],
            a: "In World Chat, tap the message → <b>🚩 Report</b>. Posts have a 🚩 Report link, and in a private chat it's in the chat's menu. You can add screenshots.",
            go: { page: "social", tab: "world" } },

        // ----- info -----
        { id: "troops", title: "⚔️ Troops, Heroes & Bosses", k: ["troops", "troop", "heroes", "hero", "units", "unit", "stats", "unit stats", "compare", "comparison", "damage", "hp", "abilities", "ability", "talent", "talents", "upgrade", "pairing", "pairings", "hero pairing", "best hero for", "which hero", "synergy", "buffs my troops"],
            a: "<b>⚔️ Troops, Heroes & Bosses</b> on Home: every unit's stats, abilities and talents — search one, or compare any two units side by side (a troop with a hero too). Under each card, <b>🤝 Good pairings</b>: the heroes whose talent buffs that troop, or the troops that get the most from a hero's talent and ability.",
            go: { page: "troops" }, show: ".home-menu-btn[onclick=\"goToPage('troops')\"]" },
        { id: "bosses", title: "🐉 Bosses", k: ["boss", "bosses", "boss calculator", "boss level", "boss stats", "boss abilities", "boss damage", "compare bosses", "glorious hunt", "hunt",
                "balthazar!", "ashira!", "dagon!", "kalidor!", "goltharax!", "shai khold", "khold!", "fire dragon", "spider queen", "kraken!", "ancient kraken", "ice snake", "gold keeper", "lord of the dunes", "dragon boss", "spiders"],
            a: "<b>Troops, Heroes & Bosses → Bosses</b>: tap a boss to see the game's own numbers at any level from 1 to 300 — every attack's damage, its spiders and guardians, and the damage it takes to reach that level. <b>Compare → Bosses</b> puts two side by side.",
            go: { page: "troops", tab: "bosses" }, tiles: "bosses" },
        { id: "tips", title: "💡 Tips & strategy", k: ["tips", "tip", "guide", "strategy", "team comp", "team comps", "comps", "how to win", "advice", "beginner", "event strategy"],
            a: "<b>💡 Tips</b> on Home: team comps, talents and event strategy.",
            go: { page: "tips" }, show: ".home-menu-btn[onclick=\"openTipsFresh()\"]" },
        { id: "inbox", title: "📬 Inbox", k: ["inbox", "mail", "mailbox", "notification", "notifications", "gift", "gifts", "reply to my report", "messages from admin"],
            a: "Your <b>📬 Inbox</b> is the mailbox icon at the top of Home: notifications, gifts, prizes and replies to your bug reports.",
            go: { page: "inbox" }, show: ".icon-btn[title='Inbox']" },
        { id: "news", title: "📰 News & rumours", k: ["news", "rumour", "rumours", "rumor", "rumors", "app update", "new update", "latest update", "announcement", "announcements", "patch", "poll", "polls", "whats new"],
            a: "<b>📰 News & Rumours</b> is the newspaper icon at the top of Home: the latest news, rumours and polls.",
            go: { click: "#newsBtnHome" }, show: "#newsBtnHome" },
        { id: "settings", title: "⚙️ Settings", k: ["settings", "setting", "options", "preferences", "config", "gear"],
            a: "<b>⚙️ Settings</b> is the gear at the top right of Home: your Google account, bug reports, and the privacy policy and terms.",
            go: { page: "settings" }, show: ".icon-btn[title='Settings']" },
        { id: "signIn", title: "🔑 Sign in / sign out", k: ["sign in", "signin", "log in", "login", "sign up", "signup", "register", "sign out", "signout", "log out", "logout", "google", "google account", "save progress", "create account"],
            a: "<b>⚙️ Settings → Google Account</b>: sign in with Google to save your progress and earn tokens (or sign out there).",
            go: { page: "settings" }, show: ".icon-btn[title='Settings']" },
        { id: "bug", title: "🐞 Report a bug", k: ["bug", "bugs", "report bug", "report a bug", "broken", "not working", "doesnt work", "glitch", "error", "crash", "problem", "issue", "feedback", "suggestion", "disappeared", "missing", "lost", "wrong", "tokens disappeared", "missing tokens", "lost tokens", "didnt get"],
            a: "Tap <b>🐞 Found a bug? Report it</b> on Home (also in Settings). Say what went wrong and add up to 5 screenshots — the reply comes to your Inbox.",
            go: { call: "openBugReport" }, show: "#bugHomeBtn" },
        { id: "privacy", title: "🔒 Privacy & terms", k: ["privacy", "privacy policy", "terms", "terms of service", "data", "my data", "rules", "tos"],
            a: "The <b>Privacy Policy</b> and <b>Terms of Service</b> are in <b>⚙️ Settings</b>.",
            go: { page: "settings" } },
        { id: "about", title: "👋 About & contact", k: ["about", "creator", "who made", "who made this", "developer", "dev", "owner", "contact", "email", "discord", "youtube", "keazyea", "join clan of creator"],
            a: "<b>👋 About &amp; contact</b> is at the bottom of Home: what's on the site, who made it, how to get in touch (🐞 bug report, email, Discord, YouTube) and the creator's clan.",
            go: { href: "about.html" }, show: "#aboutHomeBtn" },
        { id: "share", title: "📣 Share the app", k: ["share", "invite", "invite friends", "send link", "tell friends", "link"],
            a: "Tap <b>📣 Share KIH with friends</b> on Home to copy or send a link.",
            go: { call: "openShareSite" }, show: ".share-site-btn" },
        { id: "home", title: "🏠 Home", k: ["home", "home page", "main page", "main menu", "menu", "start", "go back", "back"],
            a: "The <b>🏠 Home</b> button at the top left of any page brings you back here.",
            go: { page: "home" } },

        // ----- small talk -----
        { id: "hello", title: "👋 Hi", k: ["hi", "hello", "hey", "yo", "good morning", "good evening", "sup"], small: true,
            a: "Hi! 👋 Ask me where anything is — like <i>\"where are my achievements?\"</i> or <i>\"how do I earn tokens?\"</i>" },
        { id: "thanks", title: "🙏 Thanks", k: ["thanks", "thank you", "thx", "ty", "great", "nice", "cool", "ok", "okay"], small: true,
            a: "Anytime! Ask me something else whenever you like. 🙂" },
        { id: "help", title: "🧭 What can you do?", k: ["help", "what can you do", "how does this work", "what is this", "what is this app", "guide me", "how to use"], small: true,
            a: "I can find anything in the app for you. Ask things like <i>\"where is World Chat?\"</i>, <i>\"how do I change my name?\"</i> or <i>\"where are the promo codes?\"</i> — then tap <b>▶ Take me there</b>. To ask me again from any page, tap <b>🧭</b> at the top." }
    ];

    /* The bosses, as the 🐉 answer's pictures (the same ids and pictures as
       boss-calc.js — the tests check). k: the words that name one, so
       "how strong is Shai-Khold" opens Shai-Khold. */
    const BOSSES = [
        { id: "dragon", name: "Balthazar", title: "Fire Dragon", img: "BOSSDRAGON", k: ["balthazar", "fire dragon"] },
        { id: "spiderQueen", name: "Ashira", title: "Spider Queen", img: "BOSSSPIDERQUEEN", k: ["ashira", "spider queen", "spider"] },
        { id: "kraken", name: "Dagon", title: "Ancient Kraken", img: "BOSSKRAKEN", k: ["dagon", "kraken"] },
        { id: "sand", name: "Kalidor", title: "Lord of the Dunes", img: "BOSSSAND", k: ["kalidor", "lord of the dunes", "dunes", "sand"] },
        { id: "gold", name: "Goltharax", title: "Gold Keeper", img: "BOSSDRAGON", gold: true, k: ["goltharax", "gold keeper", "gold dragon", "gold"] },
        { id: "iceSnake", name: "Shai-Khold", title: "Ice Snake", img: "BOSSICESNAKE", k: ["shai khold", "khold", "shai", "ice snake", "ice serpent", "snake", "serpent"] },
        { id: "iceSnake2", name: "Shai-Khold II", title: "Ice Snake (second version)", img: "BOSSICESNAKE", k: ["shai khold 2", "shai khold ii", "second shai khold", "new shai khold", "ice snake 2", "ice snake ii"] }
    ];
    // The one boss a question names (null: none, or more than one). A name inside a longer
    // one doesn't count ("shai khold 2" names Shai-Khold II, not Shai-Khold as well).
    function bossIn(question) {
        const q = " " + norm(question).split(" ").map(stem).join(" ") + " ";
        const said = (b) => b.k.map(k => " " + norm(k).split(" ").map(stem).join(" ") + " ").filter(k => q.includes(k));
        let hits = BOSSES.map(b => ({ b, words: said(b) })).filter(h => h.words.length);
        hits = hits.filter(h => !hits.some(o => o !== h && h.words.every(w => o.words.some(x => x !== w && x.includes(w)))));
        return hits.length === 1 ? hits[0].b : null;
    }

    // Asked often — shown as chips when the guide opens and after "I'm not sure".
    const STARTERS = ["profile", "earnTokens", "codes", "worldChat", "games", "bug"];

    /* ---------------- matching ---------------- */
    // Words that say nothing about WHERE ("where is the … button").
    const STOP = new Set("a an the is are am was be to of in on at for and or my me i im you your it its this that these those where wheres how do does did can could would should will what whats which who why when there here go get got see find show take open want need please pls plz page section screen button tab app thing place".split(" "));
    const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    // crude stemming, the same for a question and a keyword: plurals first
    // ("trophies", "matches", "updates", "rankings"), then "-ing"
    function stem(w) {
        if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
        else if (w.length > 4 && /(ch|sh|x|ss|z)es$/.test(w)) w = w.slice(0, -2);
        else if (w.length > 3 && w.endsWith("s") && !/(ss|us)$/.test(w)) w = w.slice(0, -1);
        if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
        return w;
    }
    function close(a, b) { // one letter off (typo), for longer words only
        if (a === b) return true;
        if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
        let i = 0, j = 0, edits = 0;
        while (i < a.length && j < b.length) {
            if (a[i] === b[j]) { i++; j++; continue; }
            if (++edits > 1) return false;
            if (a.length > b.length) i++;
            else if (b.length > a.length) j++;
            else if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; } // swapped letters
            else { i++; j++; }
        }
        return edits + (a.length - i) + (b.length - j) <= 1;
    }
    const words = (s) => norm(s).split(" ").filter(Boolean);
    // Prepared once: each keyword's words, stemmed — and without the little
    // words, so "add a friend" matches "add friend". A keyword that is ONLY
    // little words ("what can you do") is matched whole instead.
    // (A keyword that comes out the same as another of the topic's counts once.)
    const PREPARED = TOPICS.map(t => {
        const seen = new Set(), keys = [];
        for (const k0 of t.k) {
            const strong = k0.endsWith("!"), k = strong ? k0.slice(0, -1) : k0;
            const all = words(k).map(stem), main = all.filter(w => !STOP.has(w));
            const key = main.length ? { words: main } : { words: all, whole: true };
            if (strong) key.strong = true;
            const sig = (key.whole ? "=" : "") + key.words.join(" ");
            if (!seen.has(sig)) { seen.add(sig); keys.push(key); }
        }
        return { t, keys };
    });
    const has = (text, ws) => text.includes(" " + ws.join(" ") + " ");

    // How well a question fits each topic: [{ id, score }] best first. A
    // phrase scores more than a word; a word one typo off scores a little
    // less. On a tie, a specific topic beats a broad one ("blur game": Blur).
    function scores(question) {
        const all = words(question).map(stem);
        const meaningful = all.filter(w => !STOP.has(w));
        const allText = " " + all.join(" ") + " ", text = " " + meaningful.join(" ") + " ";
        return PREPARED.map(({ t, keys }) => {
            let score = 0;
            for (const kw of keys) {
                if (kw.whole) { if (has(allText, kw.words)) score += 2 * kw.words.length + 1; }
                else if (kw.words.length > 1) { if (has(text, kw.words)) score += 2 * kw.words.length + 1; }
                else if (meaningful.includes(kw.words[0])) score += kw.strong ? 3 : 2;
                else if (meaningful.some(w => close(w, kw.words[0]))) score += kw.strong ? 2.5 : 1.5;
            }
            // small talk only wins when the whole question is small talk
            if (t.small && meaningful.length > 3) score = Math.min(score, 1);
            return { id: t.id, score, broad: !!t.broad };
        }).filter(s => s.score > 0).sort((a, b) => b.score - a.score || a.broad - b.broad).map(({ id, score }) => ({ id, score }));
    }
    const MIN_SCORE = 1.5; // one keyword, even with a typo
    // { topic, also } — topic: the answer (null: not sure), also: other close fits
    function ask(question) {
        const ranked = scores(question);
        const best = ranked[0];
        if (!best || best.score < MIN_SCORE) return { topic: null, also: ranked.slice(0, 3).map(r => byId(r.id)) };
        const also = ranked.slice(1).filter(r => r.score >= MIN_SCORE && r.score >= best.score - 1).slice(0, 2).map(r => byId(r.id));
        return { topic: byId(best.id), also };
    }
    const byId = (id) => TOPICS.find(t => t.id === id) || null;

    /* ---------------- where "Take me there" can go ----------------
       (checked by the tests against index.html and the sections) */
    const PAGES = ["home", "troops", "promo", "tips", "games", "social", "store", "quests", "settings", "profile", "character", "achievements", "inbox"];
    const TABS = {
        character: ["wardrobe", "style", "bonuses"],
        social: ["world", "friends", "clan", "formation", "tierlist"],
        games: ["today", "play", "ranks", "trivia", "guess", "unitle", "hilo", "blur", "memory"],
        promo: ["codes", "vip", "secret"],
        troops: ["bosses"]
    };
    const STORE_AT = ["chest", "event", "hearts", "deals", "sets", "xmas", "newyear"];
    const CALLS = ["openBugReport", "openShareSite"];

    return { TOPICS, STARTERS, PAGES, TABS, STORE_AT, CALLS, BOSSES, bossIn, ask, scores, norm, stem, close, byId };
});

/* ================================================================
   The guide on the page (browser only): the 🧭 button on Home, the chat
   sheet, and the moves behind "Take me there" / "Show me".
   ================================================================ */
(function () {
    if (typeof window === "undefined" || typeof document === "undefined" || !window.HelpGuide) return;
    const G = window.HelpGuide;
    const $ = (id) => document.getElementById(id);

    // A function a section's page defines, once that page has loaded.
    function callInSection(page, fn, ...args) {
        const t0 = Date.now();
        (function tryIt() {
            const frame = document.querySelector(`#page-${page} iframe`);
            let w = null;
            try { w = frame && frame.contentWindow; } catch (e) { }
            if (w && typeof w[fn] === "function" && w.document && w.document.readyState !== "loading") { try { w[fn](...args); } catch (e) { } return; }
            if (Date.now() - t0 < 12000) setTimeout(tryIt, 150);
        })();
    }
    // "Take me there"
    function go(to) {
        if (!to) return;
        if (to.call) {
            const f = { openBugReport: () => window.openBugReport(), openShareSite: () => window.openShareSite() }[to.call];
            if (f) f();
            return;
        }
        if (to.click) { const el = document.querySelector(to.click); if (el) el.click(); return; }
        // a page of the site's own (About & contact)
        if (to.href) { location.href = to.href; return; }
        const page = to.page;
        if (page === "home") { window.goHome(); return; }
        if (page === "promo") { window.openPromoTab(to.tab || "codes"); return; }
        if (page === "store" && to.at) {
            const frame = document.querySelector("#page-store iframe");
            if (frame) window.setSectionFrameUrl(frame, "store.html#" + to.at);
            window.goToPage("store");
            return;
        }
        if (page === "social" && to.tab) {
            try { // a Social that hasn't loaded yet opens on it
                localStorage.setItem("kih_social_tab", to.tab);
                if (to.tab === "world") localStorage.setItem("kih_world_channel", to.lore ? "lore" : "general");
            } catch (e) { }
            Promise.resolve(window.goToPage("social")).then(() => {
                callInSection("social", "switchSocialTab", to.tab);
                if (to.tab === "world") callInSection("social", "setLoreOpen", !!to.lore); // World Chat: the chat, or 📜 Lore
            });
            return;
        }
        if (page === "games" && to.tab) {
            const frame = document.querySelector("#page-games iframe");
            let w = null;
            try { w = frame && frame.getAttribute("src") && frame.contentWindow; } catch (e) { }
            // Games already open: coming back to it sends it "gamesReturn" (back to
            // Today's Puzzle); a message sent after that one arrives after it.
            if (w && typeof w.switchTab === "function") {
                Promise.resolve(window.goToPage("games")).then(() => w.postMessage({ kih: "gamesOpen", tab: to.tab }, window.location.origin));
                return;
            }
            if (frame) window.setSectionFrameUrl(frame, "games.html?game=" + encodeURIComponent(to.tab));
            window.goToPage("games");
            return;
        }
        if (page === "troops" && to.tab) {
            const frame = document.querySelector("#page-troops iframe");
            let w = null;
            try { w = frame && frame.getAttribute("src") && frame.contentWindow; } catch (e) { }
            // one boss (a picture tapped): straight to its page
            if (to.boss && w && typeof w.openBoss === "function") { Promise.resolve(window.goToPage("troops")).then(() => w.openBoss(to.boss)); return; }
            if (w && typeof w.switchTab === "function") { Promise.resolve(window.goToPage("troops")).then(() => w.switchTab(to.tab)); return; }
            if (frame) window.setSectionFrameUrl(frame, "troopsandheroes.html?tab=" + encodeURIComponent(to.tab) + (to.boss ? "&boss=" + encodeURIComponent(to.boss) : ""));
            window.goToPage("troops");
            return;
        }
        Promise.resolve(window.goToPage(page)).then(() => {
            if (page === "character" && to.tab && typeof window.switchCharTab === "function") window.switchCharTab(to.tab);
        });
    }
    // A button glows for a few seconds. Glowing it again restarts that —
    // the earlier glow's timer is cancelled, or it would cut the new one short.
    const glowTimers = new WeakMap();
    function glow(el) {
        clearTimeout(glowTimers.get(el));
        el.classList.remove("kih-guide-spot");
        void el.offsetWidth;
        el.classList.add("kih-guide-spot");
        glowTimers.set(el, setTimeout(() => el.classList.remove("kih-guide-spot"), 4200));
    }
    // "Show me": back to Home, the button glows for a few seconds
    function show(selector) {
        const finish = () => {
            const el = document.querySelector(selector);
            if (!el) return;
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            glow(el);
        };
        const onHome = $("homeLanding") && !$("homeLanding").classList.contains("hidden");
        if (onHome) finish(); else { Promise.resolve(window.goHome()).then(() => setTimeout(finish, 350)); }
    }

    /* After "Take me there": the 🧭 on the page's top bar glows — that's the way
       back to the guide (with the conversation still there). The first few
       times a bubble says so too. */
    const TIP_KEY = "kih_guide_tips_seen";
    let tipTimer = null, pointTimer = null;
    function pointBack() {
        clearTimeout(pointTimer);
        pointTimer = setTimeout(() => {
            const btn = $("guideTopBtn"), bar = $("pageTopbar");
            if (!btn || !bar || getComputedStyle(bar).display === "none" || (sheet && sheet.classList.contains("open"))) return;
            glow(btn);
            let seen = 0;
            try { seen = parseInt(localStorage.getItem(TIP_KEY) || "0", 10) || 0; localStorage.setItem(TIP_KEY, String(seen + 1)); } catch (e) { }
            if (seen >= 3) return;
            const r = btn.getBoundingClientRect();
            const old = $("kihGuideTip");
            if (old) old.remove();
            clearTimeout(tipTimer);
            const tip = el("div", "kih-guide-tip", "Tap 🧭 to ask me something else");
            tip.id = "kihGuideTip";
            document.body.appendChild(tip);
            const left = Math.max(8, Math.min(r.left + r.width / 2 - 24, window.innerWidth - tip.offsetWidth - 8));
            tip.style.left = left + "px";
            tip.style.top = (r.bottom + 10) + "px";
            tip.style.setProperty("--tip-x", Math.round(r.left + r.width / 2 - left - 6) + "px");
            tipTimer = setTimeout(() => tip.remove(), 4000);
        }, 700);
    }

    /* ---------------- the sheet ---------------- */
    function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    let sheet = null, log = null, input = null;
    function build() {
        sheet = el("div", "kih-guide-overlay");
        sheet.id = "kihGuide";
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-modal", "true");
        sheet.setAttribute("aria-label", "KIH Guide");
        sheet.innerHTML = `<div class="kih-guide-sheet">
            <div class="kih-guide-head"><span class="kih-guide-title">🧭 KIH Guide<small>Ask where anything is</small></span><button type="button" class="kih-guide-x" aria-label="Close">✕</button></div>
            <div class="kih-guide-log" id="kihGuideLog" aria-live="polite"></div>
            <form class="kih-guide-ask" id="kihGuideForm" autocomplete="off">
                <input type="text" id="kihGuideInput" maxlength="160" placeholder="e.g. where is my profile?" enterkeyhint="send" aria-label="Your question">
                <button type="submit" aria-label="Ask">➤</button>
            </form></div>`;
        document.body.appendChild(sheet);
        log = $("kihGuideLog");
        input = $("kihGuideInput");
        sheet.querySelector(".kih-guide-x").onclick = () => closeGuide();
        sheet.addEventListener("click", (e) => { if (e.target === sheet) closeGuide(); });
        $("kihGuideForm").addEventListener("submit", (e) => {
            e.preventDefault();
            const q = input.value.trim();
            if (!q) return;
            input.value = "";
            answer(q);
        });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet.classList.contains("open")) closeGuide(); });
        botSay(null, "Hi! I'm the KIH Guide. 🧭 Ask me where anything is, or tap one of these:", G.STARTERS.map(G.byId));
    }
    function scrollDown() { log.scrollTop = log.scrollHeight; }
    function youSay(text) { log.appendChild(el("div", "kg-msg kg-you", text)); scrollDown(); }
    // A reply: the topic's answer and its buttons, or a line of text; chips = topics to tap
    // The bosses as pictures to tap; `pick` (the one the question named) glows and comes first.
    function bossTiles(pick) {
        const grid = el("div", "kg-bosses");
        const list = pick ? [pick, ...G.BOSSES.filter(b => b !== pick)] : G.BOSSES;
        list.forEach(b => {
            const t = el("button", "kg-boss" + (b === pick ? " kg-boss-pick" : "") + (b.gold ? " kg-boss-gold" : ""));
            t.type = "button";
            t.dataset.boss = b.id;
            t.setAttribute("aria-label", `${b.name}, ${b.title}`);
            const img = el("img");
            img.alt = "";
            img.loading = "lazy";
            img.decoding = "async";
            img.src = `images/thumbs/${b.img}.jpg`;
            img.onerror = () => { img.onerror = null; img.src = `images/${b.img}.jpg`; };
            const cap = el("span", "kg-boss-cap");
            cap.append(el("b", null, b.name), el("small", null, b.title));
            t.append(img, cap);
            t.onclick = () => { closeGuide(true); go({ page: "troops", tab: "bosses", boss: b.id }); pointBack(); };
            grid.appendChild(t);
        });
        return grid;
    }
    function botSay(topic, line, chips, question) {
        const m = el("div", "kg-msg kg-bot");
        if (topic) {
            const body = el("div", "kg-text");
            body.innerHTML = topic.a; // written in help-guide.js, never from what was typed
            m.appendChild(body);
            const pick = topic.tiles === "bosses" && question ? G.bossIn(question) : null;
            if (topic.tiles === "bosses") m.appendChild(bossTiles(pick));
            const acts = el("div", "kg-acts");
            if (topic.go) {
                const b = el("button", "kg-go", pick ? `▶ Open ${pick.name}` : "▶ Take me there");
                b.type = "button";
                const to = pick ? { ...topic.go, boss: pick.id } : topic.go;
                b.onclick = () => { closeGuide(true); go(to); pointBack(); };
                acts.appendChild(b);
            }
            if (topic.show) {
                const b = el("button", "kg-show", "👆 Show me");
                b.type = "button";
                b.onclick = () => { closeGuide(true); show(topic.show); };
                acts.appendChild(b);
            }
            if (acts.childNodes.length) m.appendChild(acts);
        } else {
            m.appendChild(el("div", "kg-text", line));
        }
        if (chips && chips.length) {
            const row = el("div", "kg-chips");
            chips.filter(Boolean).forEach(t => {
                const c = el("button", "kg-chip", t.title);
                c.type = "button";
                c.onclick = () => { youSay(t.title); botSay(t); };
                row.appendChild(c);
            });
            m.appendChild(row);
        }
        log.appendChild(m);
        scrollDown();
    }
    function answer(q) {
        youSay(q);
        const r = G.ask(q);
        if (r.topic) {
            botSay(r.topic, null, r.also.length ? r.also : null, q);
            if (r.also.length) log.lastChild.querySelector(".kg-chips").insertAdjacentElement("beforebegin", el("div", "kg-or", "Or did you mean:"));
        } else {
            botSay(null, "Hmm, I'm not sure about that one. Try other words — or tap one of these:",
                (r.also.length ? r.also : []).concat(G.STARTERS.map(G.byId)).filter((t, i, a) => a.indexOf(t) === i).slice(0, 6));
        }
    }
    /* The phone's Back button closes the guide: opening it adds a step to the
       history. Closing it with ✕ takes that step back out. Closing it to go
       somewhere ("Take me there", "Show me") just unmarks the step instead —
       a history.back() lands a moment later and would undo the page that
       move opens (the same trap Social's popups had). */
    const isGuideStep = () => !!(history.state && history.state.kihGuide);
    function hide() {
        if (!sheet) return;
        sheet.classList.remove("open");
        document.body.classList.remove("kih-guide-on");
        if (input) input.blur();
    }
    function openGuide() {
        const tip = $("kihGuideTip");
        if (tip) tip.remove();
        if (!sheet) build();
        sheet.classList.add("open");
        document.body.classList.add("kih-guide-on");
        if (!isGuideStep()) history.pushState({ ...(history.state || {}), kihGuide: 1 }, "");
        setTimeout(() => { scrollDown(); if (window.matchMedia("(hover: hover)").matches) input.focus(); }, 60);
    }
    function closeGuide(toGoSomewhere) {
        if (!sheet || !sheet.classList.contains("open")) return;
        hide();
        if (!isGuideStep()) return;
        if (toGoSomewhere === true) { const st = { ...history.state }; delete st.kihGuide; history.replaceState(st, ""); }
        else history.back();
    }
    window.addEventListener("popstate", () => { if (sheet && sheet.classList.contains("open") && !isGuideStep()) hide(); });
    window.openHelpGuide = openGuide;
    window.closeHelpGuide = closeGuide;
})();
