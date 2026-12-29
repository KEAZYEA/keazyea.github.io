/* progress-core.js — achievements, badges, items, styles and chests, shared
   by the pages (as window.ProgressCore) and the server (api/progress.js,
   api/games.js, api/tokens.js, via require). The server is the only one that
   pays tokens or hands out items; the pages use this file to show the same.

   ACHIEVEMENTS: six tiers each. Reaching a tier's target makes it ready to
   claim; claiming pays its tokens and upgrades its badge (Bronze → Mythic).
   Gold (tier 3) also gives a free Perk Chest draw, and Mythic (tier 6) an
   exclusive reward that no chest has (ACHIEVEMENT_REWARDS).

   ITEMS have perks. Each is owned once — a duplicate pays tokens back by
   rarity instead. Every perk counts while you own it (nothing to equip), and
   perks of the same kind add up.

   STYLES are looks only: avatar borders, name effects and chat bubbles (you
   show one of each at a time) and emote packs (all yours are on at once).

   To release something new, add it with a new id. Never reuse or rename an
   id: inventories store ids. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.ProgressCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    /* ---------------- badges ---------------- */
    const TIERS = [
        { name: "Bronze", color: "#cd7f32" },
        { name: "Silver", color: "#c0c8d8" },
        { name: "Gold", color: "#ffd24a" },
        { name: "Platinum", color: "#7fe0d0" },
        { name: "Diamond", color: "#7cc4ff" },
        { name: "Mythic", color: "#ff6bd6" }
    ];
    const TIER_REWARDS = [1, 2, 3, 5, 8, 12]; // tokens for tiers 1..6
    const FREE_DRAW_TIER = 3;                  // Gold: a free Perk Chest draw
    const MAX_BADGES = 3;                      // +1 with the Badge Pin

    /* ---------------- achievements ---------------- */
    const ACHIEVEMENTS = [
        { id: "posts", stat: "posts", icon: "📝", name: "Content Creator", desc: "Share formations, tier lists and clan posts", targets: [1, 5, 10, 25, 50, 100] },
        { id: "comments", stat: "comments", icon: "💬", name: "Helping Hand", desc: "Comment on other players' posts (one per post counts)", targets: [1, 10, 25, 50, 75, 100] },
        { id: "visits", stat: "visits", icon: "👀", name: "Explorer", desc: "Visit other players' profiles", targets: [1, 10, 25, 50, 75, 100] },
        // 💗 hearts took over from 👍 profile likes: same ids (your tiers stay), and old likes still count
        { id: "likesGiven", stat: "likesGiven", icon: "💌", name: "Heart Giver", desc: "Send hearts to your friends (old profile likes count too)", targets: [1, 10, 25, 50, 75, 100] },
        { id: "likesReceived", stat: "likesReceived", icon: "💗", name: "Beloved", desc: "Get hearts from your friends (old profile likes count too)", targets: [1, 10, 25, 50, 75, 100] },
        { id: "heartSpins", stat: "heartSpins", icon: "💞", name: "Heart Spinner", desc: "Spin the wheel in the 💗 Heart Shop", targets: [1, 5, 10, 25, 50, 100] },
        { id: "gamePoints", stat: "gamePoints", icon: "🎮", name: "Gamer", desc: "Score points in Games (ranked runs)", targets: [50, 100, 250, 500, 750, 1000] },
        { id: "champion", stat: "lbTop5", icon: "🏆", name: "Champion", desc: "Finish top 5 on the weekly Games leaderboard", targets: [1, 2, 3, 5, 10, 25] },
        { id: "puzzles", stat: "puzzles", icon: "🧩", name: "Puzzle Solver", desc: "Finish Today's Puzzle in Games", targets: [1, 7, 14, 30, 60, 100] },
        { id: "logins", stat: "logins", icon: "📅", name: "Loyal Commander", desc: "Claim your daily login", targets: [1, 7, 14, 30, 60, 100] },
        { id: "weekly", stat: "weekly", icon: "🎡", name: "Weekly Regular", desc: "Enter the weekly giveaway", targets: [1, 2, 4, 8, 12, 25] },
        { id: "secret", stat: "secret", icon: "🎁", name: "Treasure Hunter", desc: "Enter Secret Giveaways", targets: [1, 5, 10, 25, 50, 100] },
        { id: "supporter", stat: "purchases", icon: "🛒", name: "Supporter", desc: "Buy a token pack or a monthly plan payment", targets: [1, 2, 3, 5, 10, 25] },
        { id: "collector", stat: "items", icon: "🎒", name: "Collector", desc: "Collect different items and styles from chests", targets: [1, 5, 10, 25, 40, 60] },
        // ⚔️ Warband (2026-12-18): counted from your matches played on the server (warbandRuns) and your ranked seasons
        { id: "wbWins", stat: "wbWins", icon: "⚔️", name: "Warlord", desc: "Win Warband matches (finish 1st)", targets: [1, 3, 5, 10, 25, 50] },
        { id: "wbTop4", stat: "wbTop4", icon: "🛡️", name: "Survivor", desc: "Finish Warband matches in the top 2", targets: [1, 5, 10, 25, 50, 100] },
        { id: "wbRank", stat: "wbRank", icon: "🏔️", name: "Climber", desc: "Warband trophies in a season: 1 play a trophy match · 2 reach 🏆 200 · 3 🏆 450 · 4 🏆 750 · 5 🏆 1,100 · 6 🏆 1,500", targets: [1, 2, 3, 4, 5, 6] }
    ];
    const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));

    function tiersReached(ach, value) {
        const v = Math.max(0, Number(value) || 0);
        return ach.targets.filter(t => v >= t).length;
    }
    // Tokens for claiming tiers from+1..to.
    function rewardBetween(from, to) {
        let sum = 0;
        for (let i = Math.max(0, from); i < Math.min(to, TIER_REWARDS.length); i++) sum += TIER_REWARDS[i];
        return sum;
    }
    function achievementStates(stats, claimed) {
        return ACHIEVEMENTS.map(a => {
            const value = Math.max(0, Math.floor(Number((stats || {})[a.stat]) || 0));
            const reached = tiersReached(a, value);
            const done = Math.min(reached, Math.max(0, Math.floor(Number((claimed || {})[a.id]) || 0)));
            const next = a.targets[done] ?? null;
            return { id: a.id, value, reached, claimed: done, ready: reached - done, readyTokens: rewardBetween(done, reached), next };
        });
    }

    /* ---------------- rarities ---------------- */
    const RARITIES = {
        // refund: ✨ Stardust back for a duplicate
        common: { label: "Common", color: "#b8c0d0", weight: 55, refund: 100 },
        uncommon: { label: "Uncommon", color: "#5fd38a", weight: 27, refund: 150 },
        rare: { label: "Rare", color: "#5aa8ff", weight: 12, refund: 250 },
        epic: { label: "Epic", color: "#b46bff", weight: 5, refund: 350 },
        legendary: { label: "Legendary", color: "#ffb02e", weight: 1, refund: 500 }
    };
    const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"];

    /* ---------------- perks ----------------
       kind            what it does                                    where it's applied
       gameFlat        +N on your weekly Games total                   api/games.js
       gameBest        +N% of your strongest game's points             api/games.js
       gameMult        +N% of your whole weekly Games total            api/games.js
       doubleBoost     +N% on points from ⭐ doubled runs               api/games.js
       gameTime        +N seconds per question in ranked runs          games-core.js runNew
       lives           +N extra lives per ranked run                   games-core.js runStep
       blurHints       +N free hints per Blur run                      games-core.js runNew
       gameTen         +N 🪙 the first time a day a ranked run hits 10 api/games.js
       prizeMult       +N% on your weekly Games prize                  api/games.js finalizeWeek
       loginBonus      +N 🪙 on your daily login                        api/tokens.js
       sundayBonus     +N 🪙 in the Sunday chest                        api/tokens.js
       puzzleBonus     +N 🪙 for Today's Puzzle                         api/tokens.js
       questMult       +N% on the day's quest tokens, rounded up, paid
                       once all the day's quests are claimed           api/tokens.js
       secretChance    +N chances in every Secret Giveaway (tokens on)  appState draw
       stakeMult       tokens you add count +N%                         appState draw
       weeklyTickets   +N tickets in the weekly giveaway                appState draw
       chestDiscount   chests cost N 🪙 less per draw                    api/progress.js
       dupBonus        +N 🪙 back on a duplicate                         api/progress.js
       badgeSlots      +N badges shown on your profile                  api/progress.js
       questFlat       +N 🪙 once all of a day's quests are claimed      api/tokens.js
       tierBonus       +N 🪙 for every achievement tier you claim         api/progress.js
       weeklyFreeDraw  +N free chest draws every week (Mon, SGT)         api/progress.js
       heartGetChance  N% chance of an extra 💗 for each heart you collect api/progress.js
       heartSendChance N% chance of a 💗 for you when you send one         api/progress.js
       loginStardust   +N ✨ with every daily login                       api/tokens.js
       spinStardust    +N ✨ with every Heart Spin                        api/progress.js
       heartSends      +N hearts you can send a day                       api/progress.js
       tokenBack       N% of the 🪙 you add to a Secret Giveaway comes back
                       at once (never more than TOKEN_BACK_MAX %; taking
                       tokens back out gives that bonus back)              api/tokens.js */
    const PERK_KINDS = ["gameFlat", "gameBest", "gameMult", "doubleBoost", "gameTime", "lives", "blurHints", "gameTen", "prizeMult",
        "loginBonus", "sundayBonus", "puzzleBonus", "questMult", "secretChance", "stakeMult", "weeklyTickets", "chestDiscount", "dupBonus", "badgeSlots",
        "questFlat", "tierBonus", "weeklyFreeDraw", "heartGetChance", "heartSendChance", "loginStardust", "spinStardust", "heartSends", "tokenBack"];
    const x = (v) => `×${(1 + v / 100).toFixed(2).replace(/0$/, "")}`;
    const TOKEN_BACK_MAX = 20; // tokenBack never pays more than this % back
    const PERK_TEXT = {
        gameFlat: (v) => `+${v} weekly Games score`,
        gameBest: (v) => `+${v}% on your best game`,
        gameMult: (v) => `${x(v)} weekly Games score`,
        doubleBoost: (v) => `⭐ double game ×${(2 * (1 + v / 100)).toFixed(1)}`,
        gameTime: (v) => `+${v}s per Games question`,
        lives: (v) => `+${v} extra li${v === 1 ? "fe" : "ves"} per Games run`,
        blurHints: (v) => `+${v} Blur hint${v === 1 ? "" : "s"} per run`,
        gameTen: (v) => `+${v} 🪙 a day for a 10+ Games run`,
        prizeMult: (v) => `${x(v)} weekly Games prize (top 5)`,
        loginBonus: (v) => `+${v} 🪙 daily login`,
        sundayBonus: (v) => `+${v} 🪙 Sunday chest`,
        puzzleBonus: (v) => `+${v} 🪙 Today's Puzzle`,
        questMult: (v) => `${x(v)} daily quest tokens`,
        secretChance: (v) => `+${v} Secret Giveaway chance${v === 1 ? "" : "s"}`,
        stakeMult: (v) => `Secret Giveaway tokens count ${x(v)}`,
        weeklyTickets: (v) => `+${v} weekly giveaway ticket${v === 1 ? "" : "s"}`,
        chestDiscount: (v) => `chests ${v * 10} ✨ cheaper`,
        dupBonus: (v) => `+${v * 10} ✨ on duplicates`,
        badgeSlots: (v) => `+${v} badge slot${v === 1 ? "" : "s"}`,
        questFlat: (v) => `+${v} 🪙 for finishing all of a day's quests`,
        tierBonus: (v) => `+${v} 🪙 per achievement tier you claim`,
        weeklyFreeDraw: (v) => `${v} free chest draw${v === 1 ? "" : "s"} every week`,
        heartGetChance: (v) => `${Math.min(100, v)}% chance of an extra 💗 for each heart you collect`,
        heartSendChance: (v) => `${Math.min(100, v)}% chance of a 💗 for you when you send one`,
        loginStardust: (v) => `+${v} ✨ with every daily login`,
        spinStardust: (v) => `+${v} ✨ with every Heart Spin`,
        heartSends: (v) => `+${v} heart${v === 1 ? "" : "s"} you can send a day`,
        tokenBack: (v) => `${Math.min(TOKEN_BACK_MAX, v)}% of the 🪙 you add to a Secret Giveaway back at once`
    };
    const perkText = (perk) => (PERK_TEXT[perk.kind] ? PERK_TEXT[perk.kind](perk.value) : "");

    /* ---------------- items (perks) ----------------
       chest: true → in the Perk Chest. Achievement items come only from a
       Mythic tier. "gloves" was Leather Gloves at launch; it's the Ration
       Pack now (its owners keep it). */
    const ITEMS = [
        // common
        { id: "cap", icon: "🧢", name: "Recruit's Cap", rarity: "common", chest: true, perks: [{ kind: "gameFlat", value: 1 }] },
        { id: "gloves", icon: "🍞", name: "Ration Pack", rarity: "common", chest: true, perks: [{ kind: "loginBonus", value: 1 }] },
        { id: "candle", icon: "🏮", name: "Candle Lantern", rarity: "common", chest: true, perks: [{ kind: "puzzleBonus", value: 1 }] },
        { id: "compass", icon: "🧭", name: "Compass", rarity: "common", chest: true, perks: [{ kind: "gameTime", value: 1 }] },
        { id: "clover", icon: "🍀", name: "Clover Hairpin", rarity: "common", chest: true, perks: [{ kind: "secretChance", value: 1 }] },
        { id: "quill", icon: "✒️", name: "Quill", rarity: "common", chest: true, perks: [{ kind: "questMult", value: 5 }] },
        { id: "crate", icon: "🧺", name: "Trader's Apron", rarity: "common", chest: true, perks: [{ kind: "dupBonus", value: 5 }] },
        { id: "muddy", icon: "🥾", name: "Muddy Boots", rarity: "common", chest: true, perks: [{ kind: "gameTen", value: 1 }] },
        { id: "juice", icon: "🧃", name: "Juice Box", rarity: "common", chest: true, perks: [{ kind: "sundayBonus", value: 1 }] },
        { id: "raffle", icon: "🎩", name: "Showman's Top Hat", rarity: "rare", chest: true, perks: [{ kind: "weeklyTickets", value: 1 }] },
        // uncommon
        { id: "boots", icon: "👢", name: "Swift Boots", rarity: "uncommon", chest: true, perks: [{ kind: "gameFlat", value: 3 }] },
        { id: "ticket", icon: "🎟️", name: "Golden Ticket", rarity: "epic", chest: true, perks: [{ kind: "weeklyTickets", value: 2 }] },
        { id: "ledger", icon: "👓", name: "Reading Glasses", rarity: "uncommon", chest: true, perks: [{ kind: "questFlat", value: 2 }] },
        { id: "beads", icon: "📿", name: "Lucky Beads", rarity: "uncommon", chest: true, perks: [{ kind: "stakeMult", value: 10 }] },
        { id: "torch", icon: "🔥", name: "Torch", rarity: "uncommon", chest: true, perks: [{ kind: "sundayBonus", value: 2 }] },
        { id: "hourglass", icon: "⏱️", name: "Hourglass", rarity: "uncommon", chest: true, perks: [{ kind: "gameTime", value: 2 }] },
        { id: "heart", icon: "💋", name: "Heart Lips", rarity: "uncommon", chest: true, perks: [{ kind: "lives", value: 1 }, { kind: "heartGetChance", value: 5 }] },
        { id: "spyglass", icon: "🧐", name: "Monocle", rarity: "uncommon", chest: true, perks: [{ kind: "blurHints", value: 1 }] },
        // rare
        { id: "crest", icon: "🦸", name: "Champion's Cape", rarity: "rare", chest: true, perks: [{ kind: "gameBest", value: 10 }] },
        { id: "pouch", icon: "💰", name: "Coin Pouch", rarity: "rare", chest: true, perks: [{ kind: "questMult", value: 10 }] },
        { id: "mark", icon: "🎯", name: "Hunter's Gaze", rarity: "rare", chest: true, perks: [{ kind: "secretChance", value: 2 }] },
        { id: "key", icon: "🗝️", name: "Key Pendant", rarity: "rare", chest: true, perks: [{ kind: "chestDiscount", value: 5 }] },
        { id: "pin", icon: "📌", name: "Badge Pin", rarity: "rare", chest: true, perks: [{ kind: "badgeSlots", value: 1 }] },
        { id: "dice", icon: "🕶️", name: "Gambler's Shades", rarity: "rare", chest: true, perks: [{ kind: "doubleBoost", value: 10 }] },
        { id: "medal", icon: "🏅", name: "Champion's Medal", rarity: "rare", chest: true, perks: [{ kind: "tierBonus", value: 1 }] },
        // epic
        { id: "crown", icon: "👑", name: "Royal Crown", rarity: "epic", chest: true, perks: [{ kind: "gameMult", value: 10 }] },
        { id: "amulet", icon: "💎", name: "Gem Amulet", rarity: "epic", chest: true, perks: [{ kind: "questMult", value: 20 }] },
        { id: "trophy", icon: "🏆", name: "Victor's Trophy", rarity: "epic", chest: true, perks: [{ kind: "prizeMult", value: 25 }] },
        { id: "feather", icon: "🪶", name: "Phoenix Plume Hat", rarity: "epic", chest: true, perks: [{ kind: "lives", value: 1 }, { kind: "gameTime", value: 2 }] },
        { id: "scroll", icon: "📜", name: "Weekly Scroll", rarity: "epic", chest: true, perks: [{ kind: "weeklyFreeDraw", value: 1 }] },
        // legendary
        { id: "dragon", icon: "🐉", name: "Baby Dragon", rarity: "legendary", chest: true, perks: [{ kind: "questMult", value: 30 }] },
        { id: "blade", icon: "⚡", name: "Storm Blade", rarity: "legendary", chest: true, perks: [{ kind: "gameMult", value: 20 }, { kind: "gameFlat", value: 5 }] },
        { id: "star", icon: "🤩", name: "Starry Eyes", rarity: "legendary", chest: true, perks: [{ kind: "secretChance", value: 3 }, { kind: "stakeMult", value: 20 }] },
        { id: "jackpot", icon: "🪙", name: "Jackpot Medallion", rarity: "legendary", chest: true, perks: [{ kind: "weeklyTickets", value: 3 }, { kind: "secretChance", value: 2 }] },
        // 👕 clothes for your character (character-core.js draws them)
        { id: "sh_jerkin", icon: "🦺", name: "Leather Jerkin", rarity: "common", chest: true, perks: [{ kind: "questMult", value: 5 }] },
        { id: "pa_linen", icon: "👖", name: "Linen Trousers", rarity: "common", chest: true, perks: [{ kind: "puzzleBonus", value: 1 }] },
        { id: "sh_tabard", icon: "👕", name: "Knight's Tabard", rarity: "uncommon", chest: true, perks: [{ kind: "gameFlat", value: 2 }] },
        { id: "pa_leather", icon: "🩳", name: "Leather Breeches", rarity: "uncommon", chest: true, perks: [{ kind: "gameTime", value: 1 }] },
        { id: "sh_robe", icon: "👘", name: "Mage Robe", rarity: "rare", chest: true, perks: [{ kind: "blurHints", value: 1 }] },
        { id: "pa_chain", icon: "⛓️", name: "Chainmail Leggings", rarity: "rare", chest: true, perks: [{ kind: "lives", value: 1 }] },
        { id: "sh_plate", icon: "🥋", name: "Steel Breastplate", rarity: "epic", chest: true, perks: [{ kind: "secretChance", value: 2 }] },
        { id: "pa_shadow", icon: "🌑", name: "Shadow Greaves", rarity: "epic", chest: true, perks: [{ kind: "stakeMult", value: 15 }] },
        { id: "sh_dragon", icon: "🐲", name: "Dragonscale Armor", rarity: "legendary", chest: true, perks: [{ kind: "gameMult", value: 15 }, { kind: "lives", value: 1 }] },
        // 💇 hair, eyes and mouths for your character
        { id: "hr_crop", icon: "💇", name: "Messy Crop", rarity: "common", chest: true, perks: [{ kind: "sundayBonus", value: 1 }] },
        { id: "hr_waves", icon: "👱‍♀️", name: "Long Waves", rarity: "common", chest: true, perks: [{ kind: "puzzleBonus", value: 1 }] },
        { id: "hr_spiky", icon: "🔥", name: "Spiky Crest", rarity: "uncommon", chest: true, perks: [{ kind: "gameTime", value: 1 }] },
        { id: "hr_twin", icon: "🎀", name: "Twin Tails", rarity: "uncommon", chest: true, perks: [{ kind: "questFlat", value: 1 }] },
        { id: "ey_sleepy", icon: "😪", name: "Sleepy Eyes", rarity: "common", chest: true, perks: [{ kind: "dupBonus", value: 5 }] },
        { id: "ey_fierce", icon: "😠", name: "Fierce Eyes", rarity: "uncommon", chest: true, perks: [{ kind: "secretChance", value: 1 }] },
        { id: "mo_grin", icon: "😁", name: "Toothy Grin", rarity: "common", chest: true, perks: [{ kind: "questMult", value: 5 }] },
        { id: "mo_fangs", icon: "🧛", name: "Little Fangs", rarity: "uncommon", chest: true, perks: [{ kind: "stakeMult", value: 5 }] },
        // ✨ more to wear — every one with a perk, the rarer the stronger
        { id: "nk_scarf", icon: "🧣", name: "Woolly Scarf", rarity: "common", chest: true, perks: [{ kind: "sundayBonus", value: 1 }] },
        { id: "sw_sandals", icon: "🩴", name: "Sandals", rarity: "common", chest: true, perks: [{ kind: "gameTen", value: 1 }] },
        { id: "gl_aviator", icon: "✈️", name: "Aviators", rarity: "uncommon", chest: true, perks: [{ kind: "gameFlat", value: 2 }] },
        { id: "mo_stache", icon: "🥸", name: "Gentleman's Moustache", rarity: "uncommon", chest: true, perks: [{ kind: "questFlat", value: 1 }, { kind: "dupBonus", value: 5 }] },
        { id: "sh_hoodie", icon: "🧥", name: "Cosy Hoodie", rarity: "uncommon", chest: true, perks: [{ kind: "puzzleBonus", value: 1 }, { kind: "questMult", value: 5 }] },
        { id: "pt_fox", icon: "🦊", name: "Fox Cub", rarity: "uncommon", chest: true, perks: [{ kind: "dupBonus", value: 5 }, { kind: "sundayBonus", value: 1 }] },
        { id: "ht_wizard", icon: "🧙", name: "Wizard Hat", rarity: "rare", chest: true, perks: [{ kind: "blurHints", value: 1 }, { kind: "puzzleBonus", value: 1 }] },
        { id: "hr_silver", icon: "🤍", name: "Silver Ponytail", rarity: "rare", chest: true, perks: [{ kind: "gameTime", value: 1 }, { kind: "questFlat", value: 1 }] },
        { id: "ey_ice", icon: "🧊", name: "Frost Eyes", rarity: "rare", chest: true, perks: [{ kind: "lives", value: 1 }] },
        { id: "nk_fang", icon: "🦷", name: "Fang Necklace", rarity: "rare", chest: true, perks: [{ kind: "gameBest", value: 8 }] },
        { id: "hd_bow", icon: "🏹", name: "Hunter's Bow", rarity: "rare", chest: true, perks: [{ kind: "gameBest", value: 10 }] },
        { id: "pt_owl", icon: "🦉", name: "Wise Owl", rarity: "rare", chest: true, perks: [{ kind: "puzzleBonus", value: 2 }] },
        { id: "ht_viking", icon: "⛑️", name: "Viking Helmet", rarity: "epic", chest: true, perks: [{ kind: "gameMult", value: 8 }, { kind: "lives", value: 1 }] },
        { id: "hr_flame", icon: "🔥", name: "Flame Hair", rarity: "epic", chest: true, perks: [{ kind: "gameMult", value: 8 }, { kind: "gameFlat", value: 3 }] },
        { id: "hd_staff", icon: "🪄", name: "Arcane Staff", rarity: "epic", chest: true, perks: [{ kind: "blurHints", value: 2 }, { kind: "gameMult", value: 5 }] },
        { id: "ht_halo", icon: "😇", name: "Golden Halo", rarity: "legendary", chest: true, perks: [{ kind: "secretChance", value: 3 }, { kind: "weeklyTickets", value: 1 }] },
        { id: "ey_dragon", icon: "👁️", name: "Dragon Eyes", rarity: "legendary", chest: true, perks: [{ kind: "gameMult", value: 12 }, { kind: "secretChance", value: 1 }] },
        { id: "sh_royal", icon: "🫅", name: "Royal Robe", rarity: "legendary", chest: true, perks: [{ kind: "prizeMult", value: 25 }, { kind: "weeklyTickets", value: 1 }] },
        { id: "sw_wings", icon: "🪽", name: "Winged Boots", rarity: "legendary", chest: true, perks: [{ kind: "gameTime", value: 3 }, { kind: "gameMult", value: 10 }] },
        { id: "pt_phoenix", icon: "🐦", name: "Phoenix", rarity: "legendary", chest: true, perks: [{ kind: "lives", value: 2 }, { kind: "gameTime", value: 2 }] },
        // 💗 the Heart Shop: bought with hearts (heart: its price) …
        { id: "hs_band", icon: "💕", name: "Heart Headband", rarity: "uncommon", heart: 150, perks: [{ kind: "heartGetChance", value: 10 }] },
        { id: "hs_shades", icon: "😍", name: "Heart Shades", rarity: "uncommon", heart: 150, perks: [{ kind: "heartSendChance", value: 10 }] },
        { id: "hs_locket", icon: "💝", name: "Heart Locket", rarity: "rare", heart: 300, perks: [{ kind: "heartGetChance", value: 20 }, { kind: "loginBonus", value: 1 }] },
        { id: "hs_letter", icon: "💌", name: "Love Letter", rarity: "rare", heart: 300, perks: [{ kind: "heartSends", value: 1 }, { kind: "heartSendChance", value: 20 }, { kind: "questFlat", value: 1 }] },
        { id: "hs_sweater", icon: "🧶", name: "Sweetheart Sweater", rarity: "epic", heart: 600, perks: [{ kind: "heartGetChance", value: 15 }, { kind: "heartSendChance", value: 15 }, { kind: "questMult", value: 10 }] },
        // … and only ever from its 🎡 Heart Spin (heartSpin: true)
        { id: "hs_rose", icon: "🌹", name: "Red Rose", rarity: "rare", heartSpin: true, perks: [{ kind: "heartSendChance", value: 15 }, { kind: "secretChance", value: 1 }] },
        { id: "hs_bunny", icon: "🐰", name: "Love Bunny", rarity: "epic", heartSpin: true, perks: [{ kind: "heartGetChance", value: 25 }, { kind: "weeklyTickets", value: 1 }] },
        // ✨ / 💗 helpers in the chest
        { id: "hd_starpouch", icon: "👛", name: "Stardust Pouch", rarity: "uncommon", chest: true, perks: [{ kind: "loginStardust", value: 10 }] },
        { id: "hd_cupid", icon: "💘", name: "Cupid's Bow", rarity: "rare", chest: true, perks: [{ kind: "heartSends", value: 1 }, { kind: "heartSendChance", value: 5 }] },
        { id: "ht_beanie", icon: "🧶", name: "Heart Beanie", rarity: "rare", chest: true, perks: [{ kind: "heartSends", value: 1 }, { kind: "heartGetChance", value: 5 }] },
        // 🌌 the Celestial Set: only as a set, in the Store (SETS) — set: its id
        { id: "cs_hair", icon: "🌌", name: "Nebula Hair", rarity: "rare", set: "celestial", perks: [{ kind: "loginStardust", value: 5 }] },
        { id: "cs_eyes", icon: "🌟", name: "Starlit Eyes", rarity: "rare", set: "celestial", perks: [{ kind: "spinStardust", value: 20 }] },
        { id: "cs_mouth", icon: "🌙", name: "Moonlit Smile", rarity: "rare", set: "celestial", perks: [{ kind: "heartGetChance", value: 5 }] },
        { id: "cs_neck", icon: "☄️", name: "Comet Pendant", rarity: "rare", set: "celestial", perks: [{ kind: "loginStardust", value: 10 }] },
        { id: "cs_top", icon: "🔭", name: "Stargazer Coat", rarity: "epic", set: "celestial", perks: [{ kind: "loginStardust", value: 15 }, { kind: "heartSends", value: 1 }] },
        { id: "cs_bottom", icon: "👖", name: "Nebula Trousers", rarity: "rare", set: "celestial", perks: [{ kind: "spinStardust", value: 20 }] },
        { id: "cs_shoes", icon: "🥾", name: "Moonwalkers", rarity: "rare", set: "celestial", perks: [{ kind: "heartSendChance", value: 5 }] },
        // 🎅 the Santa Set: only as a set, in the Store, at Christmas (SETS: from / until)
        { id: "xs_hat", icon: "🎅", name: "Santa Hat", rarity: "epic", set: "santa", perks: [{ kind: "tokenBack", value: 3 }, { kind: "loginStardust", value: 10 }] },
        { id: "xs_specs", icon: "👓", name: "Santa's Spectacles", rarity: "uncommon", set: "santa", perks: [{ kind: "questFlat", value: 1 }] },
        { id: "xs_beard", icon: "🧔", name: "Snowy Beard", rarity: "rare", set: "santa", perks: [{ kind: "tokenBack", value: 2 }] },
        { id: "xs_suit", icon: "🧥", name: "Santa Suit", rarity: "epic", set: "santa", perks: [{ kind: "tokenBack", value: 3 }, { kind: "secretChance", value: 1 }] },
        { id: "xs_trousers", icon: "👖", name: "Santa Trousers", rarity: "rare", set: "santa", perks: [{ kind: "loginStardust", value: 10 }] },
        { id: "xs_boots", icon: "👢", name: "Chimney Boots", rarity: "rare", set: "santa", perks: [{ kind: "spinStardust", value: 20 }] },
        { id: "xs_present", icon: "🎁", name: "Wrapped Present", rarity: "rare", set: "santa", perks: [{ kind: "heartSends", value: 1 }] },
        { id: "xs_reindeer", icon: "🦌", name: "Reindeer", rarity: "epic", set: "santa", perks: [{ kind: "tokenBack", value: 2 }, { kind: "stakeMult", value: 5 }] },
        { id: "xs_sleigh", icon: "🛷", name: "Sleigh Ride", rarity: "rare", set: "santa", perks: [{ kind: "loginStardust", value: 10 }] },
        // 🥳 the Countdown Set: only as a set, in the Store, in January (SETS: from / until) — smaller perks than Santa's
        { id: "ny_crown", icon: "🥳", name: "2027 Party Crown", rarity: "rare", set: "countdown", perks: [{ kind: "loginStardust", value: 5 }] },
        { id: "ny_glasses", icon: "🤓", name: "2027 Glasses", rarity: "uncommon", set: "countdown", perks: [{ kind: "spinStardust", value: 10 }] },
        { id: "ny_bowtie", icon: "🎀", name: "Bow Tie", rarity: "uncommon", set: "countdown", perks: [{ kind: "loginStardust", value: 5 }] },
        { id: "ny_jacket", icon: "✨", name: "Sequin Jacket", rarity: "epic", set: "countdown", perks: [{ kind: "tokenBack", value: 2 }] },
        { id: "ny_trousers", icon: "👖", name: "Sequin Trousers", rarity: "uncommon", set: "countdown", perks: [{ kind: "loginStardust", value: 5 }] },
        { id: "ny_shoes", icon: "👞", name: "Dancing Shoes", rarity: "uncommon", set: "countdown", perks: [{ kind: "spinStardust", value: 10 }] },
        { id: "ny_sparkler", icon: "🎇", name: "Sparkler", rarity: "rare", set: "countdown", perks: [{ kind: "tokenBack", value: 1 }] },
        { id: "ny_owl", icon: "🦉", name: "Midnight Owl", rarity: "epic", set: "countdown", perks: [{ kind: "tokenBack", value: 2 }] },
        { id: "ny_skyline", icon: "🎆", name: "Fireworks Skyline", rarity: "rare", set: "countdown", perks: [{ kind: "loginStardust", value: 5 }] },
        // 🎄 the Christmas Calendar's own (cal: which calendar; prem: the ⭐ Premium track's)
        { id: "xp_elf", icon: "🧝", name: "Little Elf", rarity: "legendary", cal: "xmas2026", prem: true, perks: [{ kind: "tokenBack", value: 2 }, { kind: "heartSends", value: 1 }, { kind: "loginStardust", value: 10 }] },
        // achievement rewards (Mythic only)
        { id: "a_joystick", icon: "🥽", name: "Gamer Visor", rarity: "epic", perks: [{ kind: "gameTime", value: 1 }, { kind: "blurHints", value: 1 }] },
        { id: "a_laurel", icon: "🌿", name: "Champion's Laurel", rarity: "legendary", perks: [{ kind: "gameMult", value: 5 }] },
        // 🏰 The Keep's one reward that leaves it: finish Story 1 (The Missing Warden) — api/progress.js keepStoryReward
        { id: "kp_warden", icon: "🛡️", name: "Warden's Crest", rarity: "legendary", keep: "story1", perks: [{ kind: "loginStardust", value: 10 }] },
        { id: "a_pass", icon: "🎡", name: "Regular's Pass", rarity: "epic", perks: [{ kind: "weeklyTickets", value: 1 }, { kind: "loginBonus", value: 1 }] },
        { id: "a_charm", icon: "🧿", name: "Hunter's Charm", rarity: "epic", perks: [{ kind: "secretChance", value: 1 }, { kind: "stakeMult", value: 5 }] },
        // 🎃 Halloween 2026 (Trick or Treat, 31 Oct only) — limited
        { id: "h_candy", icon: "🍭", name: "Lollipop", rarity: "common", event: "halloween2026", perks: [{ kind: "loginBonus", value: 1 }] },
        { id: "h_broom", icon: "🧹", name: "Witch's Broom", rarity: "uncommon", event: "halloween2026", perks: [{ kind: "gameTime", value: 2 }] },
        { id: "h_cat", icon: "🐈‍⬛", name: "Black Cat", rarity: "rare", event: "halloween2026", perks: [{ kind: "secretChance", value: 1 }, { kind: "puzzleBonus", value: 1 }] },
        { id: "h_king", icon: "🎃", name: "Pumpkin King", rarity: "legendary", event: "halloween2026", perks: [{ kind: "weeklyTickets", value: 1 }, { kind: "secretChance", value: 1 }] }
    ];

    /* ---------------- styles (looks only) ----------------
       type: border | name | bubble | background | emotes. css: the class
       suffix the pages style (fx-border-<css>, fx-name-<css>, fx-bubble-<css>,
       fx-bg-<css>). season (optional, none right now): only in the chest
       between those dates (month-day, Singapore time). */
    const EMOTE_PACKS = {
        party: ["🎉", "🥳", "🍾", "🎊", "🎈", "🪅", "🎂", "🍰"],
        food: ["🍕", "🍔", "🍟", "🍩", "🍣", "🍜", "🧋", "🍓"],
        animals: ["🐶", "🦊", "🐼", "🐸", "🦁", "🐧", "🦄", "🐙"],
        cats: ["😺", "😹", "😻", "🙀", "😼", "😿", "😽", "🐱"],
        battle: ["⚔️", "🛡️", "🏹", "💥", "🗡️", "🏰", "🐉", "🪓"],
        spooky: ["🎃", "👻", "💀", "🦇", "🕷️", "🧛", "🕸️", "🧟"],
        winter: ["❄️", "⛄", "🎄", "🦌", "🧣", "☃️", "🌨️", "🎁"],
        hearts: ["💞", "💖", "💘", "💝", "💗", "💓", "💕", "💟"],
        snowday: ["⛄", "🛷", "🧤", "🌨️", "🍪", "🥛", "🔔", "🕯️"],
        treats: ["🍬", "🍭", "🧙", "🔮", "🍫", "🧹", "🪦", "🌕"],
        // 🎆 our own drawn (and moving) emojis — a short code each (in a message, a reaction), shown as its picture
        newyear: [":ny_2027:", ":ny_firework:", ":ny_sparkler:", ":ny_popper:", ":ny_cheers:", ":ny_clock:", ":ny_confetti:", ":ny_party:"]
    };
    // 🎨 the site's own emojis: code → { name, img } (images/emoji/*.svg — each one drawn for the site, animated)
    const CUSTOM_EMOJI = {
        ":ny_2027:": { name: "2027", img: "images/emoji/ny_2027.svg" },
        ":ny_firework:": { name: "Firework", img: "images/emoji/ny_firework.svg" },
        ":ny_sparkler:": { name: "Sparkler", img: "images/emoji/ny_sparkler.svg" },
        ":ny_popper:": { name: "Party popper", img: "images/emoji/ny_popper.svg" },
        ":ny_cheers:": { name: "Cheers", img: "images/emoji/ny_cheers.svg" },
        ":ny_clock:": { name: "Countdown", img: "images/emoji/ny_clock.svg" },
        ":ny_confetti:": { name: "Confetti", img: "images/emoji/ny_confetti.svg" },
        ":ny_party:": { name: "Party face", img: "images/emoji/ny_party.svg" }
    };
    const isCustomEmoji = (e) => Object.prototype.hasOwnProperty.call(CUSTOM_EMOJI, e);
    // an emoji as HTML: one of ours → its picture; anything else → itself (escaped)
    function emojiHtml(e) {
        if (isCustomEmoji(e)) { const c = CUSTOM_EMOJI[e]; return `<img class="cemoji" src="${c.img}" alt="${e}" title="${c.name}" width="20" height="20" draggable="false">`; }
        return String(e == null ? "" : e).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    }
    // text that's already escaped HTML: our emojis' codes in it → their pictures (only codes we have; the rest left as typed)
    const emojify = (html) => String(html == null ? "" : html).replace(/:ny_[a-z0-9]+:/g, (m) => (isCustomEmoji(m) ? emojiHtml(m) : m));
    const STYLES = [
        // borders
        { id: "b_bronze", type: "border", css: "bronze", icon: "🟤", name: "Bronze Ring", rarity: "common", chest: true },
        { id: "b_silver", type: "border", css: "silver", icon: "⚪", name: "Silver Ring", rarity: "common", chest: true },
        { id: "b_emerald", type: "border", css: "emerald", icon: "🟢", name: "Emerald Vine", rarity: "uncommon", chest: true },
        { id: "b_sapphire", type: "border", css: "sapphire", icon: "🔵", name: "Sapphire Glow", rarity: "uncommon", chest: true },
        { id: "b_amethyst", type: "border", css: "amethyst", anim: "pulse", icon: "🟣", name: "Amethyst Pulse", rarity: "rare", chest: true },
        { id: "b_inferno", type: "border", css: "inferno", anim: "spin", icon: "🌋", name: "Inferno", rarity: "epic", chest: true },
        { id: "b_rainbow", type: "border", css: "rainbow", anim: "spin", icon: "🌈", name: "Rainbow", rarity: "legendary", chest: true },
        { id: "b_supporter", type: "border", css: "supporter", anim: "spin", icon: "👑", name: "Supporter Gold", rarity: "legendary", vip: true },
        { id: "b_scribe", type: "border", css: "scribe", icon: "🖋️", name: "Scribe", rarity: "legendary" },
        { id: "b_wanderer", type: "border", css: "wanderer", icon: "🧭", name: "Wanderer", rarity: "legendary" },
        { id: "b_arcade", type: "border", css: "arcade", anim: "spin", icon: "🕹️", name: "Arcade", rarity: "legendary" },
        { id: "b_laurel", type: "border", css: "laurel", icon: "🌿", name: "Laurel", rarity: "legendary" },
        { id: "b_flame", type: "border", css: "flame", anim: "spin", icon: "🔥", name: "Loyal Flame", rarity: "legendary" },
        { id: "b_patron", type: "border", css: "patron", anim: "spin", icon: "💠", name: "Patron", rarity: "legendary" },
        { id: "b_aura", type: "border", css: "aura", anim: "pulse", icon: "✨", name: "Collector's Aura", rarity: "legendary" },
        { id: "b_warlord", type: "border", css: "warlord", anim: "spin", icon: "⚔️", name: "Warlord", rarity: "legendary" },
        { id: "b_summit", type: "border", css: "summit", anim: "pulse", icon: "🏔️", name: "Summit", rarity: "legendary" },
        // name effects
        { id: "n_gold", type: "name", css: "gold", icon: "🥇", name: "Gold Name", rarity: "uncommon", chest: true },
        { id: "n_ice", type: "name", css: "ice", icon: "🧊", name: "Ice Name", rarity: "uncommon", chest: true },
        { id: "n_toxic", type: "name", css: "toxic", icon: "☢️", name: "Toxic Glow", rarity: "rare", chest: true },
        { id: "n_fire", type: "name", css: "fire", icon: "🔥", name: "Fire Name", rarity: "epic", chest: true },
        { id: "n_rainbow", type: "name", css: "rainbow", icon: "🌈", name: "Rainbow Shimmer", rarity: "legendary", chest: true },
        { id: "n_helper", type: "name", css: "helper", icon: "💬", name: "Helper Glow", rarity: "legendary" },
        { id: "n_star", type: "name", css: "star", icon: "⭐", name: "Star Name", rarity: "legendary" },
        { id: "n_puzzle", type: "name", css: "puzzle", icon: "🧩", name: "Puzzle Master", rarity: "legendary" },
        { id: "n_survivor", type: "name", css: "survivor", icon: "🛡️", name: "Survivor's Steel", rarity: "legendary" },
        // chat bubbles
        { id: "c_ocean", type: "bubble", css: "ocean", icon: "🌊", name: "Ocean Bubble", rarity: "common", chest: true },
        { id: "c_rose", type: "bubble", css: "rose", icon: "🌹", name: "Rose Bubble", rarity: "common", chest: true },
        { id: "c_forest", type: "bubble", css: "forest", icon: "🌲", name: "Forest Bubble", rarity: "common", chest: true },
        { id: "c_midnight", type: "bubble", css: "midnight", icon: "🌙", name: "Midnight Bubble", rarity: "uncommon", chest: true },
        { id: "c_gold", type: "bubble", css: "gold", icon: "✨", name: "Gold Bubble", rarity: "rare", chest: true },
        { id: "c_cloud", type: "bubble", css: "cloud", icon: "☁️", name: "Cloud Bubble", rarity: "common", chest: true },
        { id: "c_capy", type: "bubble", css: "capy", icon: "🦫", name: "Capybara Bubble", rarity: "uncommon", chest: true },
        // profile backgrounds (your card, and your profile as others see it)
        { id: "g_stars", type: "background", css: "stars", icon: "🌌", name: "Starry Night", rarity: "common", chest: true },
        { id: "g_sakura", type: "background", css: "sakura", icon: "🌸", name: "Sakura", rarity: "uncommon", chest: true },
        { id: "g_capy", type: "background", css: "capy", icon: "♨️", name: "Capybara Spa", rarity: "rare", chest: true },
        { id: "g_galaxy", type: "background", css: "galaxy", icon: "🪐", name: "Galaxy", rarity: "epic", chest: true },
        // emote packs
        { id: "e_party", type: "emotes", pack: "party", icon: "🎉", name: "Party Pack", rarity: "common", chest: true },
        { id: "e_food", type: "emotes", pack: "food", icon: "🍕", name: "Food Pack", rarity: "common", chest: true },
        { id: "e_animals", type: "emotes", pack: "animals", icon: "🐶", name: "Animal Pack", rarity: "common", chest: true },
        { id: "e_cats", type: "emotes", pack: "cats", icon: "😺", name: "Cat Pack", rarity: "uncommon", chest: true },
        { id: "e_battle", type: "emotes", pack: "battle", icon: "⚔️", name: "Battle Pack", rarity: "uncommon", chest: true },
        { id: "e_spooky", type: "emotes", pack: "spooky", icon: "🎃", name: "Spooky Pack", rarity: "rare", chest: true },
        { id: "e_winter", type: "emotes", pack: "winter", icon: "❄️", name: "Winter Pack", rarity: "rare", chest: true },
        { id: "e_hearts", type: "emotes", pack: "hearts", icon: "💞", name: "Hearts Pack", rarity: "legendary" },
        { id: "b_heartbeat", type: "border", css: "heartbeat", anim: "pulse", icon: "💓", name: "Heartbeat Ring", rarity: "legendary" },
        // 🎃 Halloween 2026 (Trick or Treat, 31 Oct only) — limited
        { id: "hb_pumpkin", type: "border", css: "pumpkin", anim: "spin", icon: "🎃", name: "Jack-o'-Lantern", rarity: "epic", event: "halloween2026" },
        { id: "hb_ghost", type: "border", css: "ghost", anim: "pulse", icon: "👻", name: "Ghost Glow", rarity: "rare", event: "halloween2026" },
        { id: "hn_ghost", type: "name", css: "ghost", icon: "👻", name: "Ghostly", rarity: "rare", event: "halloween2026" },
        { id: "hn_pumpkin", type: "name", css: "pumpkin", icon: "🧡", name: "Pumpkin Spice", rarity: "epic", event: "halloween2026" },
        { id: "hc_web", type: "bubble", css: "web", icon: "🕸️", name: "Cobweb Bubble", rarity: "common", event: "halloween2026" },
        { id: "hc_pumpkin", type: "bubble", css: "pumpkin", icon: "🎃", name: "Pumpkin Bubble", rarity: "uncommon", event: "halloween2026" },
        { id: "hg_haunted", type: "background", css: "haunted", icon: "🌕", name: "Haunted Night", rarity: "rare", event: "halloween2026" },
        { id: "he_treats", type: "emotes", pack: "treats", icon: "🍭", name: "Trick-or-Treat Pack", rarity: "uncommon", event: "halloween2026" },
        // 🎄 the Christmas Calendar (cal; prem: the ⭐ Premium track's)
        { id: "xe_snow", type: "emotes", pack: "snowday", icon: "⛄", name: "Snow Day Pack", rarity: "rare", cal: "xmas2026" },
        { id: "xg_village", type: "background", css: "village", icon: "🏘️", name: "Snowy Village", rarity: "rare", cal: "xmas2026" },
        { id: "xc_ginger", type: "bubble", css: "ginger", icon: "🍪", name: "Gingerbread Bubble", rarity: "uncommon", cal: "xmas2026" },
        { id: "xb_antler", type: "border", css: "antler", anim: "pulse", icon: "🦌", name: "Reindeer Glow", rarity: "epic", cal: "xmas2026" },
        { id: "xc_elf", type: "bubble", css: "elf", icon: "🧝", name: "Elf Bubble", rarity: "rare", cal: "xmas2026", prem: true },
        { id: "xb_frost", type: "border", css: "frost", anim: "spin", icon: "❄️", name: "Frost Crown", rarity: "legendary", cal: "xmas2026", prem: true },
        { id: "xn_aurora", type: "name", css: "aurora", icon: "🌌", name: "Aurora Name", rarity: "legendary", cal: "xmas2026", prem: true },
        // 🎆 the New Year Calendar (nothing legendary)
        { id: "ne_party", type: "emotes", pack: "newyear", icon: "🎆", name: "New Year Emoji Pack", rarity: "rare", cal: "ny2027" },
        { id: "ng_rooftop", type: "background", css: "rooftop", icon: "🌃", name: "Midnight Rooftop", rarity: "uncommon", cal: "ny2027" },
        { id: "nc_popper", type: "bubble", css: "popper", icon: "🎉", name: "Party Popper Bubble", rarity: "uncommon", cal: "ny2027" },
        { id: "nb_sparkler", type: "border", css: "sparkler", anim: "spin", icon: "🎇", name: "Sparkler Ring", rarity: "rare", cal: "ny2027" },
        { id: "nc_confetti", type: "bubble", css: "confetti", icon: "🎊", name: "Confetti Bubble", rarity: "rare", cal: "ny2027", prem: true },
        { id: "nb_firework", type: "border", css: "firework", anim: "pulse", icon: "🎆", name: "Firework Ring", rarity: "epic", cal: "ny2027", prem: true },
        { id: "nn_gold", type: "name", css: "gold2027", icon: "✨", name: "2027 Gold Name", rarity: "epic", cal: "ny2027", prem: true },
        // Halloween profile pictures: everyone who logs in on the day gets one
        // of the three free (at random); the others cost `price` 🪙 each.
        // Not treats at the door. img: the picture (pick it in Profile → Edit).
        { id: "ha_warlock", type: "avatar", img: "images/halloween/ha_warlock.jpg", icon: "🧙‍♂️", name: "Void Warlock", rarity: "epic", event: "halloween2026", price: 15 },
        { id: "ha_knight", type: "avatar", img: "images/halloween/ha_knight.jpg", icon: "💀", name: "Grave Knight", rarity: "epic", event: "halloween2026", price: 15 },
        { id: "ha_witch", type: "avatar", img: "images/halloween/ha_witch.jpg", icon: "🧙‍♀️", name: "Bone Witch", rarity: "epic", event: "halloween2026", price: 15 }
    ];
    const STYLE_TYPES = { border: "Avatar border", name: "Name effect", bubble: "Chat bubble", background: "Profile background", emotes: "Emote pack", avatar: "Profile picture" };

    const ALL = [...ITEMS.map(i => ({ ...i, kind: "item" })), ...STYLES.map(s => ({ ...s, kind: "style" }))];
    const BY_ID = Object.fromEntries(ALL.map(x => [x.id, x]));
    const ITEM_BY_ID = Object.fromEntries(ITEMS.map(i => [i.id, i]));
    const STYLE_BY_ID = Object.fromEntries(STYLES.map(s => [s.id, s]));

    // Mythic rewards: what each achievement's 6th tier gives.
    const ACHIEVEMENT_REWARDS = {
        posts: ["b_scribe"], comments: ["n_helper"], visits: ["b_wanderer"], likesGiven: ["e_hearts"], likesReceived: ["n_star"],
        gamePoints: ["b_arcade", "a_joystick"], champion: ["b_laurel", "a_laurel"], puzzles: ["n_puzzle"], logins: ["b_flame"],
        weekly: ["a_pass"], secret: ["a_charm"], supporter: ["b_patron"], collector: ["b_aura"], heartSpins: ["b_heartbeat"],
        wbWins: ["b_warlord"], wbTop4: ["n_survivor"], wbRank: ["b_summit"]
    };

    // Reactions: the six everyone has, plus the first four of each emote pack.
    const BASE_REACTIONS = ["❤️", "😂", "😮", "😢", "👍", "🔥"];
    const packReactions = (pack) => (EMOTE_PACKS[pack] || []).slice(0, 4);
    const ALL_REACTIONS = [...BASE_REACTIONS, ...Object.keys(EMOTE_PACKS).flatMap(packReactions)];
    // The reactions and extra typing emojis an owned set of ids unlocks.
    function emotesOf(ids) {
        const packs = (ids || []).map(id => STYLE_BY_ID[id]).filter(s => s && s.type === "emotes").map(s => s.pack);
        return {
            reactions: [...BASE_REACTIONS, ...packs.flatMap(packReactions)],
            emojis: packs.flatMap(p => EMOTE_PACKS[p])
        };
    }

    /* ---------------- the chest ----------------
       One chest holds both: perk items and styles. Each rarity's chance is
       split evenly between everything in it. A duplicate (anything you already
       own) is turned into ✨ Stardust by its rarity (RARITIES[...].refund).
       Prices are in ✨ Stardust. */
    const CHEST = { id: "chest", icon: "🧰", name: "Adventurer's Chest", price: 500, price10: 4500,
        desc: "Perk items (bonuses that are always on) and styles (borders, name effects, chat bubbles, emote packs)." };
    // Is a seasonal style in the chest on this day ("YYYY-MM-DD")?
    function inSeason(s, dayKey) {
        if (!s.season) return true;
        const md = String(dayKey || "").slice(5);
        const [from, to] = s.season;
        return from <= to ? md >= from && md <= to : md >= from || md <= to;
    }
    function chestPool(dayKey) {
        return [...ITEMS.filter(i => i.chest), ...STYLES.filter(st => st.chest && inSeason(st, dayKey))];
    }
    // Each entry's chance per draw, in percent.
    function dropRates(dayKey) {
        const pool = chestPool(dayKey);
        const count = {};
        pool.forEach(x => { count[x.rarity] = (count[x.rarity] || 0) + 1; });
        const total = Object.keys(count).reduce((t, r) => t + RARITIES[r].weight, 0);
        return Object.fromEntries(pool.map(x => [x.id, total ? RARITIES[x.rarity].weight / total / count[x.rarity] * 100 : 0]));
    }
    // One draw; `rand` in [0, 1). minRarity limits it to that rarity and up
    // (the 10-draw's guaranteed Rare), keeping their relative odds.
    function rollChest(rand, dayKey, minRarity) {
        const rates = dropRates(dayKey);
        const floor = minRarity ? RARITY_ORDER.indexOf(minRarity) : 0;
        const pool = chestPool(dayKey).filter(x => RARITY_ORDER.indexOf(x.rarity) >= floor);
        const total = pool.reduce((t, x) => t + rates[x.id], 0);
        let t = rand * total;
        for (const x of pool) { t -= rates[x.id]; if (t < 0) return x.id; }
        return pool[pool.length - 1].id;
    }
    /* Guarantees: at least one Epic-or-better every PITY.epic draws, and a
       Legendary every PITY.legendary draws. Each counter is "draws since you
       last got one", kept on your inventory, and a Legendary resets both. A
       10-draw also always has at least one Rare or better. */
    const PITY = { epic: 30, legendary: 100 };
    const rank = (id) => RARITY_ORDER.indexOf(BY_ID[id].rarity);
    // count draws: rolls[] (and `rescue`) are numbers in [0, 1); pity is
    // { epic, legendary } so far. Returns the ids and the counters after.
    function drawChest(count, rolls, rescue, pity, dayKey) {
        let e = Math.max(0, Math.floor(Number((pity || {}).epic) || 0));
        let l = Math.max(0, Math.floor(Number((pity || {}).legendary) || 0));
        const ids = [];
        for (let i = 0; i < count; i++) {
            const floor = l + 1 >= PITY.legendary ? "legendary" : e + 1 >= PITY.epic ? "epic" : null;
            let id = rollChest(rolls[i], dayKey, floor);
            if (count === 10 && i === count - 1 && !ids.some(x => rank(x) >= 2) && rank(id) < 2) id = rollChest(rescue, dayKey, "rare");
            ids.push(id);
            if (rank(id) >= 4) { e = 0; l = 0; }
            else if (rank(id) >= 3) { e = 0; l++; }
            else { e++; l++; }
        }
        return { ids, pity: { epic: e, legendary: l } };
    }
    // Draws left until each guarantee (1 = the very next draw).
    const pityLeft = (pity) => ({
        epic: PITY.epic - Math.max(0, Math.floor(Number((pity || {}).epic) || 0)),
        legendary: PITY.legendary - Math.max(0, Math.floor(Number((pity || {}).legendary) || 0))
    });

    // What a draw costs you (the Chest Key makes each draw cheaper).
    function chestPrice(count, perks) {
        const off = 10 * Math.max(0, Math.floor(Number((perks || {}).chestDiscount) || 0)) * count;
        return Math.max(0, (count === 10 ? CHEST.price10 : CHEST.price) - off);
    }
    /* Buying one thing outright (instead of trying the chest): only what the
       chest has, and well above a draw — the chest is the cheap way to
       collect; this is for the one piece you really want. Achievement and
       event things can't be bought. */
    // ✨ Stardust. Lined up with money: the $10 token pack (1,000 🪙) is 10,000 ✨ —
    // a Legendary, or the Celestial Set with some left over.
    const BUY_PRICES = { common: 500, uncommon: 1000, rare: 2000, epic: 4000, legendary: 10000 };
    const buyPrice = (id) => { const x = Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null; return x && x.chest && !x.vip ? BUY_PRICES[x.rarity] || null : null; };
    const refundFor = (id, perks) => RARITIES[BY_ID[id].rarity].refund + 10 * Math.max(0, Math.floor(Number((perks || {}).dupBonus) || 0));

    /* ---------------- ✨ Stardust ----------------
       The fun money: the chest, buying things outright, more looks — so 🪙
       tokens stay for giveaways. Tokens turn into Stardust (perToken each),
       never back. The daily login (Daily Quests) pays some days in ✨ — see
       LOGIN_WEEK. In the Store: `dealCount` Daily Deals — things to wear at
       `dealOff`% off. Every achievement tier you claim adds `tierBonus`.
       api/progress.js and api/tokens.js keep the balances. */
    const STARDUST = { perToken: 10, dealCount: 4, dealOff: 30, tierBonus: 100 };
    /* 🎟️ where to win weekly giveaway tickets (2026-12-30, the user: "just a button at the weekly giveaway tab … add
       additional tickets, then tickets can be won from where and where and where and how to win them"): what the
       Weekly Giveaway's 🎟️ Add extra tickets shows. The numbers are the games' own (warband-core ACHS / MASTERY /
       CHEST_LUCK, gatekeepers-core CHEST_LUCK, keep-quests BONUS_LUCK — tests/weekly-tickets.test.js checks they match).
       Each game: { icon, game, go, parts: [{ how, list: [[what, how many or "x%"]] }] } (one card a game — the user: "for
       warband u can merge the 2 tabs into 1"). */
    const TICKET_WAYS = [
        { icon: "⚔️", game: "Warband", go: "warband", parts: [{ how: "🏅 Achievements — claim the tier and they're yours", list: [
            ["⚔️ Veteran: play 50 matches to the end", 1], ["⚔️ Veteran: play 1,000 matches to the end", 2],
            ["🏆 Conqueror: win 75 matches (1st)", 2], ["📦 Treasure Hunter: open 50 chests", 1], ["👑 Collector: have 20 commanders", 2],
            ["🏔️ Summit: reach 🏆 300 trophies", 1], ["🏔️ Summit: reach 🏆 2,000 trophies", 2],
            ["👑 Every commander's mastery: 50 matches with it", 1]] },
            { how: "🍀 Luck in a chest — a chest every match (🗃️ for 1st, 📦 for the rest, 4 a day); 💎 and 👑 in the 🏪 shop", list: [
                ["📦 Supply Crate", "1%"], ["🗃️ War Chest", "2%"], ["💎 Royal Chest", "5%"], ["👑 Legend Chest", "8%"]] }] },
        { icon: "🏯", game: "Gatekeepers", go: "gatekeepers", parts: [{ how: "🍀 Luck in a chest — from stages, missions and the shop", list: [
            ["🪵 Wooden chest", "0.5%"], ["🥈 Silver chest", "1%"], ["🥇 Golden chest", "2%"], ["👑 Royal chest", "5%"]] }] },
        { icon: "🏰", game: "The Keep", go: "keep", parts: [{ how: "🍀 Luck in the big quest rewards", list: [
            ["☀️ All of a day's daily quests done", "1%"], ["📜 The week's contract done", "2%"]] }] }
    ];
    /* 🗓️ The daily login, Monday → Sunday (Singapore): 🪙 some days, ✨ others,
       and on Sunday a chest of `chest` rarity or better — on top of Sunday's
       coins (3–5 🪙 after logging in Monday to Saturday, 1 otherwise; the
       Ration Pack's +🪙 comes every day). api/tokens.js pays it on Claim. */
    const LOGIN_WEEK = [{ tokens: 2 }, { stardust: 50 }, { tokens: 2 }, { stardust: 100 }, { tokens: 2 }, { stardust: 50 }, { chest: "uncommon" }];
    const loginGift = (dayKey) => LOGIN_WEEK[(new Date(String(dayKey) + "T00:00:00Z").getUTCDay() + 6) % 7];
    const isSunday = (dayKey) => new Date(String(dayKey) + "T00:00:00Z").getUTCDay() === 0;
    // the day's Daily Deals: the same for everyone that day (a seeded shuffle of
    // the chest's things to wear — at most one Legendary)
    function dailyDeals(dayKey) {
        let h = 2166136261;
        for (const c of String(dayKey)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
        const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6D2B79F5) >>> 0; return h / 4294967296; };
        const pool = ITEMS.filter(i => i.chest && BUY_PRICES[i.rarity]).map(i => i.id);
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        const out = [];
        for (const id of pool) {
            if (out.length >= STARDUST.dealCount) break;
            if (ITEM_BY_ID[id].rarity === "legendary" && out.some(x => ITEM_BY_ID[x].rarity === "legendary")) continue;
            out.push(id);
        }
        return out.map(id => ({ id, was: BUY_PRICES[ITEM_BY_ID[id].rarity], price: Math.round(BUY_PRICES[ITEM_BY_ID[id].rarity] * (100 - STARDUST.dealOff) / 1000) * 10 }));
    }
    const dealPrice = (id, dayKey) => { const d = dailyDeals(dayKey).find(x => x.id === id); return d ? d.price : null; };
    /* 👘 Outfit sets: a whole look, head to toe, sold together for ✨ in the
       Store (its pieces can't be had any other way). Buy it and you can wear
       every piece; together their bonuses add up like any items'.
       Its price adds up: `worth` is its pieces at BUY_PRICES (what each would
       cost on its own), and a set is SET_OFF % off that (to the 100 ✨). */
    const SET_OFF = 40;
    const SETS = [
        { id: "celestial", icon: "🌌", name: "Celestial Set", desc: "Nebula hair, starlit eyes and a coat full of stars — a little more ✨ with every login and spin.",
            pieces: ["cs_hair", "cs_eyes", "cs_mouth", "cs_neck", "cs_top", "cs_bottom", "cs_shoes"] },
        // from / until (Singapore days): only sold between them — the admin can see (and buy) it any day
        { id: "santa", icon: "🎅", name: "Santa Set", from: "2026-12-01", until: "2027-01-06",
            desc: "Santa's hat, beard, spectacles and red suit, a present to hand out, a reindeer and a sleigh ride across the moon — and some of your Secret Giveaway 🪙 back every time you add them.",
            pieces: ["xs_hat", "xs_specs", "xs_beard", "xs_suit", "xs_trousers", "xs_boots", "xs_present", "xs_reindeer", "xs_sleigh"] },
        // (price: set by hand — just what the 🎆 New Year Calendar's ⭐ Premium ✨ add up to)
        { id: "countdown", icon: "🥳", name: "Countdown Set", from: "2027-01-01", until: "2027-02-05", price: 6000,
            desc: "A 2027 party crown and glasses, a bow tie, a sequin suit and dancing shoes, a sparkler, a midnight owl and fireworks over the city — a little more ✨ every login and spin, and some of your Secret Giveaway 🪙 back.",
            pieces: ["ny_crown", "ny_glasses", "ny_bowtie", "ny_jacket", "ny_trousers", "ny_shoes", "ny_sparkler", "ny_owl", "ny_skyline"] }
    ];
    SETS.forEach(s => {
        s.worth = s.pieces.reduce((n, p) => n + BUY_PRICES[ITEM_BY_ID[p].rarity], 0);
        s.price = s.price || Math.round(s.worth * (100 - SET_OFF) / 10000) * 100;
    });
    const SET_BY_ID = Object.fromEntries(SETS.map(s => [s.id, s]));
    const setOf = (id) => { const x = Object.prototype.hasOwnProperty.call(ITEM_BY_ID, id) ? ITEM_BY_ID[id] : null; return x && x.set ? SET_BY_ID[x.set] || null : null; };
    // Is a set in the Store on this day ("YYYY-MM-DD", Singapore)?
    const setOnSale = (set, dayKey) => !!set && (!set.from || String(dayKey) >= set.from) && (!set.until || String(dayKey) <= set.until);

    /* ---------------- 🎄 the Christmas Calendar ----------------
       A door a day, 1 to 31 December (Singapore). Two tracks:
       - 🎁 Free, everyone's: each day's door opens on that day only — miss
         it and it's gone.
       - ⭐ Premium, for XMAS.price 🪙 (sold in December): a second, much
         bigger door every day, and they keep: open any you've missed, up to
         today, until XMAS.claimUntil. After that whatever's still shut is
         opened for you (the next time you open the app). Its doors give
         back more 🪙 than it costs, lots of ✨, chest draws, 💗, three ❄️
         Frost Doublers and things nobody else can get.
       A ❄️ Frost Doubler (only from Premium): use one on a Secret Giveaway
       you're in and your 🪙 there count XMAS.doubler× in its draw. One use,
       one giveaway; it doesn't run out until you use it, and it can be taken
       back off (api/tokens.js removeFrost) until entries close.
       A door's prize: { tokens, stardust, hearts, draws, doubler, item }.
       api/progress.js opens the doors and keeps them in inventories/{uid}.xmas
       = { premium, boughtAt, free: { day: at }, prem: { day: at }, swept }. */
    const XMAS = { id: "xmas2026", icon: "🎄", name: "Christmas Calendar", from: "2026-12-01", to: "2026-12-31", claimUntil: "2027-01-06",
        price: 300, doubler: 2 };
    const XMAS_FREE = [
        null, // day 0: none
        { stardust: 50 }, { hearts: 5 }, { item: "xe_snow" }, { tokens: 1 }, { stardust: 50 }, { hearts: 5 }, { item: "xg_village" },
        { tokens: 1 }, { stardust: 50 }, { draws: 1 }, { hearts: 5 }, { tokens: 1 }, { stardust: 50 }, { item: "xc_ginger" },
        { hearts: 5 }, { tokens: 1 }, { stardust: 50 }, { stardust: 150 }, { tokens: 1 }, { hearts: 5 }, { hearts: 15 },
        { stardust: 50 }, { tokens: 1 }, { tokens: 3 }, { draws: 2, stardust: 200 }, { hearts: 5 }, { stardust: 50 }, { tokens: 1 },
        { hearts: 5 }, { stardust: 100 }, { item: "xb_antler" }
    ];
    // ⭐ Premium's ✨, all month, adds up to just the 🎅 Santa Set's price: open
    // every door and you can buy the set (the last door's ✨ makes it exact).
    const XMAS_PREM = [
        null,
        { doubler: 1, tokens: 20 }, { stardust: 1000 }, { tokens: 10 }, { hearts: 20 }, { item: "xc_elf" }, { stardust: 1500 }, { draws: 1 },
        { doubler: 1 }, { tokens: 10 }, { tokens: 20 }, { hearts: 20 }, { tokens: 40 }, { stardust: 1500 }, { draws: 1 },
        { item: "xb_frost" }, { tokens: 10 }, { tokens: 10 }, { doubler: 1 }, { hearts: 20 }, { tokens: 40 }, { stardust: 2000 },
        { item: "xn_aurora" }, { tokens: 20 }, { draws: 3 }, { item: "xp_elf", tokens: 60 }, { stardust: 1500 }, { tokens: 20 },
        { hearts: 30 }, { stardust: 2000 }, { tokens: 40 }, { tokens: 60, stardust: 0 }
    ];
    XMAS_PREM[31].stardust = SET_BY_ID.santa.price - XMAS_PREM.reduce((n, p) => n + ((p && p !== XMAS_PREM[31] && p.stardust) || 0), 0);
    const XMAS_DAYS = XMAS_FREE.length - 1;

    /* ---------------- 🎆 the New Year Calendar (January) ----------------
       Just like December's, smaller: ⭐ Premium costs NY.price 🪙 and gives a
       little more 🪙 back, ✨ that add up to the 🥳 Countdown Set's price, two
       chest draws, 💗, one ×2 Doubler and three things nobody else can get.
       Kept in inventories/{uid}[NY.key] (the same shape as .xmas). */
    const NY = { id: "ny2027", icon: "🎆", name: "New Year Calendar", from: "2027-01-01", to: "2027-01-31", claimUntil: "2027-02-05",
        price: 100, doubler: 2 };
    const NY_FREE = [
        null,
        { tokens: 5, stardust: 100 }, { hearts: 5 }, { item: "ne_party" }, { tokens: 1 }, { stardust: 50 }, { hearts: 5 }, { stardust: 50 },
        { tokens: 1 }, { stardust: 50 }, { item: "ng_rooftop" }, { hearts: 5 }, { tokens: 1 }, { stardust: 50 }, { hearts: 5 },
        { tokens: 1 }, { stardust: 50 }, { item: "nc_popper" }, { stardust: 100 }, { tokens: 1 }, { hearts: 5 }, { hearts: 10 },
        { stardust: 50 }, { tokens: 1 }, { tokens: 3 }, { draws: 1, stardust: 100 }, { hearts: 5 }, { stardust: 50 }, { tokens: 1 },
        { hearts: 5 }, { stardust: 100 }, { item: "nb_sparkler" }
    ];
    // (2026-12-29: 70 🪙 back, was 120 — less than its 100 🪙, so ⭐ Premium never pays for itself in 🪙; still the whole
    // 🥳 Countdown Set's ✨, 2 draws, 30 💗, a ×2 Doubler and three looks — it's New Year's)
    const NY_PREM = [
        null,
        { doubler: 1, tokens: 10 }, { stardust: 300 }, { stardust: 150 }, { tokens: 5 }, { item: "nc_confetti" }, { hearts: 10 }, { tokens: 5 },
        { stardust: 300 }, { stardust: 150 }, { tokens: 5 }, { stardust: 300 }, { stardust: 150 }, { tokens: 5 }, { draws: 1 },
        { item: "nb_firework" }, { tokens: 5 }, { stardust: 500 }, { hearts: 10 }, { tokens: 5 }, { stardust: 300 }, { item: "nn_gold" },
        { tokens: 5 }, { stardust: 300 }, { draws: 1 }, { tokens: 5 }, { stardust: 500 }, { hearts: 10 }, { tokens: 5 },
        { stardust: 300 }, { stardust: 500 }, { tokens: 15, stardust: 0 }
    ];
    NY_PREM[31].stardust = SET_BY_ID.countdown.price - NY_PREM.reduce((n, p) => n + ((p && p !== NY_PREM[31] && p.stardust) || 0), 0);

    /* ---------------- 📅 the calendars, one engine ----------------
       key: where its state is kept on the inventory; month: its name; set: the
       outfit set its Premium ✨ add up to; at: its part of the Store (store.html#at). A calendar's doors are 1 … days of
       its month (from … to); claimUntil: Premium's catch-up days after. */
    Object.assign(XMAS, { key: "xmas", at: "xmas", month: "December", set: "santa", free: XMAS_FREE, prem: XMAS_PREM, days: XMAS_DAYS });
    Object.assign(NY, { key: "ny2027", at: "newyear", month: "January", set: "countdown", free: NY_FREE, prem: NY_PREM, days: NY_FREE.length - 1 });
    const CALS = [XMAS, NY];
    const CAL_BY_ID = Object.fromEntries(CALS.map(C => [C.id, C]));
    const calOf = (id) => (Object.prototype.hasOwnProperty.call(CAL_BY_ID, id) ? CAL_BY_ID[id] : null);
    // the calendar's day (1–31) on a day ("YYYY-MM-DD"), or 0 outside its month
    const calDay = (C, dayKey) => { const d = String(dayKey || ""); return C && d >= C.from && d <= C.to ? Number(d.slice(8, 10)) : 0; };
    // the calendar's page is up (its month, and the catch-up days after)
    const calOn = (C, dayKey) => !!C && String(dayKey || "") >= C.from && String(dayKey || "") <= C.claimUntil;
    // the calendars up on a day — the newest first (early January: New Year's, then December's catch-up)
    const calsOn = (dayKey) => CALS.filter(C => calOn(C, dayKey)).sort((a, b) => (a.from < b.from ? 1 : -1));
    const calPrize = (C, track, day) => { if (!C) return null; const list = track === "prem" ? C.prem : C.free; return Number.isInteger(day) && day >= 1 && day <= C.days ? list[day] : null; };
    // Can this door be opened today? state: inventories/{uid}[C.key]
    function calCanOpen(C, state, track, day, dayKey) {
        const s = state || {}, today = calDay(C, dayKey), dk = String(dayKey || "");
        if (!calPrize(C, track, day)) return false;
        if (track === "free") return today === day && !(s.free && s.free[day]);
        if (track !== "prem" || !s.premium || dk < C.from || dk > C.claimUntil) return false;
        return day <= (today || C.days) && !(s.prem && s.prem[day]);
    }
    // how many of its doors you can open today (Home's card and the Store's "!")
    function calReady(C, state, dayKey) {
        let n = 0;
        if (C) for (let d = 1; d <= C.days; d++) n += (calCanOpen(C, state, "free", d, dayKey) ? 1 : 0) + (calCanOpen(C, state, "prem", d, dayKey) ? 1 : 0);
        return n;
    }
    // a track's whole worth (for the page: "⭐ Premium: 70 🪙 back…")
    function calTotals(C, track) {
        const t = { tokens: 0, stardust: 0, hearts: 0, draws: 0, doubler: 0, items: [] };
        (track === "prem" ? C.prem : C.free).forEach(p => { if (!p) return; ["tokens", "stardust", "hearts", "draws", "doubler"].forEach(k => { t[k] += p[k] || 0; }); if (p.item) t.items.push(p.item); });
        return t;
    }
    // December's, as before
    const xmasDay = (dayKey) => calDay(XMAS, dayKey);
    const xmasOn = (dayKey) => calOn(XMAS, dayKey);
    const xmasPrize = (track, day) => calPrize(XMAS, track, day);
    const xmasCanOpen = (state, track, day, dayKey) => calCanOpen(XMAS, state, track, day, dayKey);
    const xmasTotals = (track) => calTotals(XMAS, track);
    /* ✖️2 the ×2 Doubler (from a calendar's ⭐ Premium — December's were called ❄️ Frost Doublers; the same thing):
       on a Secret Giveaway you've put 🪙 on, they count ×2 in its draw. Its picture: images/doubler.svg */
    const DOUBLER = { name: "×2 Doubler", plural: "×2 Doublers", img: "images/doubler.svg" };
    const doublerText = (n) => (n === 1 ? DOUBLER.name : `${n} ${DOUBLER.plural}`);
    // a door's prize, in words ("+20 🪙 · ×2 Doubler")
    function xmasPrizeText(p) {
        if (!p) return "";
        const out = [];
        if (p.item) out.push(`${BY_ID[p.item].icon} ${BY_ID[p.item].name}`);
        if (p.doubler) out.push(doublerText(p.doubler));
        if (p.tokens) out.push(`+${p.tokens} 🪙`);
        if (p.stardust) out.push(`+${p.stardust.toLocaleString("en-US")} ✨`);
        if (p.hearts) out.push(`+${p.hearts} 💗`);
        if (p.draws) out.push(`🧰 ${p.draws} free chest draw${p.draws === 1 ? "" : "s"}`);
        return out.join(" · ");
    }
    // The 🪙 a tokenBack perk owes on `tokens` staked (whole tokens, rounded down).
    const tokenBackOf = (tokens, perks) => Math.floor(Math.max(0, Math.floor(Number(tokens) || 0)) * Math.min(TOKEN_BACK_MAX, Math.max(0, Math.floor(Number((perks || {}).tokenBack) || 0))) / 100);

    /* ---------------- 💗 hearts ----------------
       Send a friend a heart once a Singapore day each — perDay a day
       (vipPerDay with Super Supporter). It's theirs, not yours: it waits in
       their 💗 Hearts (Social → Friends) to collect, and they can send one
       back. Items with heartGetChance / heartSendChance can add a heart
       (for each one collected / sent). Spend them in the Heart Shop: a 🎡
       spin (spinCost) or a Heart Shop thing (its `heart` price). Send all
       hearts in a day (the 5th — perDay — for everyone, even with more to
       send) and you get dayBonus 💗 (once a day).
       api/progress.js does it all; this is the rulebook. */
    const HEARTS = { perDay: 5, vipPerDay: 10, spinCost: 30, dayBonus: 3 };
    // + your items' heartSends (Heart Beanie, Stargazer Coat), never more than +5
    const heartsPerDay = (vip, perks) => (vip ? HEARTS.vipPerDay : HEARTS.perDay) + Math.min(5, Math.max(0, Math.floor((perks && perks.heartSends) || 0)));
    // ✨ your items add to every login / Heart Spin (never more than 200)
    const perkStardust = (perks, kind) => Math.min(200, Math.max(0, Math.floor((perks && perks[kind]) || 0)));
    // an extra heart's chance from your items' perks, as 0–1
    const heartChance = (perks, kind) => Math.min(100, Math.max(0, Number((perks || {})[kind]) || 0)) / 100;
    // What a spin can land on (weights add up to 100). "item": a chest item
    // you don't have, Rare or below; "exclusive": a Heart Spin-only thing you
    // don't have. Nothing left of either? Then the fallback's tokens.
    const HEART_SPIN = [
        { key: "s150", kind: "stardust", value: 150, weight: 33, icon: "✨", label: "150 ✨" },
        { key: "s300", kind: "stardust", value: 300, weight: 22, icon: "✨", label: "300 ✨" },
        { key: "draw", kind: "draw", value: 1, weight: 15, icon: "🧰", label: "A free chest draw" },
        { key: "s750", kind: "stardust", value: 750, weight: 10, icon: "🌟", label: "750 ✨" },
        { key: "item", kind: "item", weight: 10, icon: "🎁", label: "A chest item you don't have (up to Rare)" },
        { key: "exclusive", kind: "exclusive", weight: 8, icon: "🌹", label: "A Heart Spin-only treasure" },
        { key: "t50", kind: "tokens", value: 50, weight: 2, icon: "💎", label: "Jackpot: 50 🪙" }
    ];
    const HEART_SPIN_FALLBACK = 750; // ✨ Stardust, when there's no item left for you
    const heartPrice = (id) => { const x = Object.prototype.hasOwnProperty.call(ITEM_BY_ID, id) ? ITEM_BY_ID[id] : null; return x && x.heart > 0 ? x.heart : null; };
    const HEART_SHOP = ITEMS.filter(i => i.heart > 0);
    const HEART_SPIN_ONLY = ITEMS.filter(i => i.heartSpin);
    // One spin: { key, kind, tokens, stardust, hearts, draws, id } (id: the item you got). rnd: () => [0, 1).
    function rollHeartSpin(owned, rnd) {
        const r = typeof rnd === "function" ? rnd : Math.random;
        const have = new Set(owned || []);
        let roll = r() * 100, slot = HEART_SPIN[HEART_SPIN.length - 1];
        for (const s of HEART_SPIN) { if (roll < s.weight) { slot = s; break; } roll -= s.weight; }
        const out = { key: slot.key, kind: slot.kind, tokens: 0, stardust: 0, hearts: 0, draws: 0, id: null };
        const pick = (list) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
        if (slot.kind === "tokens") out.tokens = slot.value;
        else if (slot.kind === "stardust") out.stardust = slot.value;
        else if (slot.kind === "hearts") out.hearts = slot.value;
        else if (slot.kind === "draw") out.draws = slot.value;
        else {
            const list = slot.kind === "item"
                ? ITEMS.filter(i => i.chest && ["common", "uncommon", "rare"].includes(i.rarity) && !have.has(i.id))
                : HEART_SPIN_ONLY.filter(i => !have.has(i.id));
            if (list.length) out.id = pick(list).id;
            else { out.kind = "stardust"; out.stardust = HEART_SPIN_FALLBACK; }
        }
        return out;
    }

    /* ---------------- events ----------------
       A limited chest that's only open for a while (Singapore days, both
       ends included). Trick or Treat: each knock is a treat (treatChance %)
       or a trick (nothing). A treat is always one of the event's things you
       don't have yet — picked by rarity weight among the ones you're
       missing, so rarer ones tend to come later — and at least every `pity`
       knocks is a treat. Once you have them all you can't knock any more
       (in a ×10 that finishes the set, the treats after it are `candy`
       tokens). Your first knock of the event is free. Event things are never in the
       Adventurer's Chest; whoever gets one keeps it. */
    const EVENTS = {
        halloween2026: { id: "halloween2026", name: "Trick or Treat", icon: "🎃", label: "Halloween 2026", from: "2026-10-31", to: "2026-10-31",
            price: 10, price10: 90, treatChance: 30, pity: 10, candy: 5,
            // the profile pictures (login gift + shop); false switches them off
            picturesOn: true,
            // 🎃 Spooky Gifts: everyone has one to send to another player
            spookyGifts: true }
    };
    /* A Spooky Gift's reward, rolled when it's opened (weights out of 100).
       knock: a free knock at Trick or Treat — +10 🪙 instead once the event is
       over; treat: one of the event's treats you don't have — +10 🪙 if you
       have them all. */
    const SPOOKY_REWARDS = [
        { kind: "tokens", amount: 5, weight: 40 },
        { kind: "tokens", amount: 10, weight: 25 },
        { kind: "draw", weight: 15 },
        { kind: "knock", weight: 15 },
        { kind: "treat", weight: 5 }
    ];
    function rollSpooky(r) {
        const total = SPOOKY_REWARDS.reduce((t, x) => t + x.weight, 0);
        let t = r * total;
        for (const x of SPOOKY_REWARDS) { t -= x.weight; if (t < 0) return x; }
        return SPOOKY_REWARDS[SPOOKY_REWARDS.length - 1];
    }
    // One of the event's treats you don't have, picked by rarity weight (null: you have them all).
    function pickMissingTreat(evId, owned, r) {
        const have = new Set(owned || []);
        const missing = ALL.filter(x => x.event === evId && x.type !== "avatar" && !have.has(x.id));
        if (!missing.length) return null;
        const total = missing.reduce((t, x) => t + RARITIES[x.rarity].weight, 0);
        let t = r * total;
        for (const x of missing) { t -= RARITIES[x.rarity].weight; if (t < 0) return x.id; }
        return missing[missing.length - 1].id;
    }
    const TRICKS = ["👻 Boo! Nothing this time.", "🕸️ Just cobwebs…", "🦇 A bat flew out — and that's all.", "🧟 The door slammed shut!",
        "💀 The skeleton kept the candy.", "🧙 The witch cackled. Trick!"];
    // the treats at the door (profile pictures are given / bought instead)
    const eventThings = (evId) => ALL.filter(x => x.event === evId && x.type !== "avatar");
    const eventAvatars = (evId) => (EVENTS[evId] && EVENTS[evId].picturesOn === false) ? [] : STYLES.filter(s => s.event === evId && s.type === "avatar");
    const activeEvent = (dayKey) => Object.values(EVENTS).find(e => dayKey >= e.from && dayKey <= e.to) || null;
    const eventPrice = (ev, count) => (count === 10 ? ev.price10 : ev.price);
    // count knocks. rolls[i] = [r1, r2], numbers in [0, 1): r1 decides treat
    // or trick, r2 which treat (or which trick message). owned: the ids you
    // have; pity: tricks in a row so far. Returns the results and the count after.
    function knock(ev, count, rolls, owned, pity) {
        const have = new Set(owned || []);
        let streak = Math.max(0, Math.floor(Number(pity) || 0));
        const results = [];
        for (let i = 0; i < count; i++) {
            const [r1, r2] = rolls[i];
            if (streak + 1 < ev.pity && r1 * 100 >= ev.treatChance) {
                streak++;
                results.push({ trick: true, msg: Math.min(TRICKS.length - 1, Math.floor(r2 * TRICKS.length)) });
                continue;
            }
            streak = 0;
            const missing = eventThings(ev.id).filter(x => !have.has(x.id));
            if (!missing.length) { results.push({ candy: ev.candy }); continue; }
            const total = missing.reduce((t, x) => t + RARITIES[x.rarity].weight, 0);
            let t = r2 * total, pick = missing[missing.length - 1];
            for (const x of missing) { t -= RARITIES[x.rarity].weight; if (t < 0) { pick = x; break; } }
            have.add(pick.id);
            results.push({ id: pick.id });
        }
        return { results, pity: streak };
    }

    /* ---------------- perk maths ---------------- */
    function perksOf(ids) {
        const out = Object.fromEntries(PERK_KINDS.map(k => [k, 0]));
        (ids || []).forEach(id => {
            const it = ITEM_BY_ID[id];
            if (it) it.perks.forEach(p => { if (p.kind in out) out[p.kind] += p.value; });
        });
        return out;
    }
    // Points items add to a weekly Games row: flat, % of the best game, % of
    // the doubled runs, % of the whole total. Nothing until you've scored this
    // week, so items alone never put anyone on the board.
    function gamePerkBonus(perks, pts, dbl) {
        const p = perks || {};
        const vals = Object.values(pts || {}).map(v => Math.max(0, Math.floor(Number(v) || 0)));
        const base = vals.reduce((a, b) => a + b, 0);
        if (!(base > 0)) return 0;
        const n = (k) => Math.max(0, Number(p[k]) || 0);
        const best = Math.max(0, ...vals);
        const doubled = Object.entries(pts || {}).filter(([g]) => dbl && dbl[g]).reduce((s, [, v]) => s + Math.max(0, Math.floor(Number(v) || 0)), 0);
        return Math.floor(n("gameFlat")) + Math.round(best * n("gameBest") / 100) + Math.round(doubled * n("doubleBoost") / 100) + Math.round(base * n("gameMult") / 100);
    }
    // What a ranked run gets from items.
    function runPerks(perks) {
        const p = perks || {};
        const n = (k, max) => Math.min(max, Math.max(0, Math.floor(Number(p[k]) || 0)));
        return { extraMs: n("gameTime", 10) * 1000, lives: n("lives", 5), blurHints: n("blurHints", 5) };
    }
    // The day's item bonus on quest tokens: rounded UP, so ×1.05 on 5 tokens is +1.
    function questBonus(perks, earned) {
        const m = Math.max(0, Number((perks || {}).questMult) || 0);
        const e = Math.max(0, Math.floor(Number(earned) || 0));
        return m > 0 && e > 0 ? Math.ceil(e * m / 100) : 0;
    }
    // A Secret Giveaway entry's chances: 1 + staked tokens (×stakeMult) + item chances.
    // frost: a ❄️ Frost Doubler is on this entry — its tokens count XMAS.doubler×.
    function secretWeight(tokens, perks, frost) {
        const p = perks || {};
        const t = Math.max(0, Math.floor(Number(tokens) || 0));
        return 1 + t * (1 + Math.max(0, Number(p.stakeMult) || 0) / 100) * (frost === true ? XMAS.doubler : 1) + Math.max(0, Math.floor(Number(p.secretChance) || 0));
    }
    // The same balls, in their parts (admin's entries list): the free ball, the
    // tokens put in, what items add to those tokens (stakeMult %), what a ×2
    // Doubler adds on top, and items' extra chances — they add up to secretWeight.
    function secretBreakdown(tokens, perks, frost) {
        const p = perks || {};
        const t = Math.max(0, Math.floor(Number(tokens) || 0));
        const pct = Math.max(0, Number(p.stakeMult) || 0);
        const withItems = t * (1 + pct / 100);
        const doubler = frost === true;
        const extra = Math.max(0, Math.floor(Number(p.secretChance) || 0));
        return { free: 1, tokens: t, itemPct: pct, itemBalls: withItems - t, doubler, doublerBalls: doubler ? withItems * (XMAS.doubler - 1) : 0, extra,
            total: secretWeight(t, p, frost) };
    }
    // 🎯 The chance that entry `i` (of `weights`, its balls) wins at least one of
    // `places`, drawn one at a time with no repeats (as the draw does) — exact,
    // not an estimate: a draw like this is the same as each entry's turn coming
    // at a random time, sooner the more balls it has (exponential, rate = its
    // balls), so P(i is in the first `places`) = ∫₀^∞ e^(−s) · P(fewer than
    // `places` others came before i) ds, s = wᵢ·t: the others' counts added up
    // one by one; the integral by adaptive Simpson on log-spaced pieces (every
    // size of entry, a ball to thousands, has its own) to ~1e-12.
    function secretWinChance(weights, i, places) {
        const w = (weights || []).map(v => Math.max(0, Number(v) || 0));
        const wi = w[i] || 0, k = Math.max(0, Math.floor(Number(places) || 0));
        if (!(wi > 0) || k < 1) return 0;
        const others = w.filter((v, j) => j !== i && v > 0).map(v => v / wi);
        if (others.length < k) return 1;
        const q = new Array(k);
        // e^(−s) × P(at most k − 1 of the others came before i, by s)
        const f = (s) => {
            q.fill(0); q[0] = 1;
            for (const r of others) {
                const stay = Math.exp(-r * s), p = 1 - stay; // p: this one came before i
                for (let c = k - 1; c > 0; c--) q[c] = q[c] * stay + q[c - 1] * p;
                q[0] *= stay;
            }
            let sum = 0;
            for (let c = 0; c < k; c++) sum += q[c];
            return Math.exp(-s) * sum;
        };
        const simpson = (a, b, fa, fm, fb) => (b - a) / 6 * (fa + 4 * fm + fb);
        const adapt = (a, b, fa, fm, fb, whole, eps, depth) => {
            const m = (a + b) / 2, flm = f((a + m) / 2), frm = f((m + b) / 2);
            const left = simpson(a, m, fa, flm, fm), right = simpson(m, b, fm, frm, fb);
            if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps) return left + right + (left + right - whole) / 15;
            return adapt(a, m, fa, flm, fm, left, eps / 2, depth - 1) + adapt(m, b, fm, frm, fb, right, eps / 2, depth - 1);
        };
        // pieces: 0, then 1e-9 … 100 in steps of ×√10 (past 100, e^(−s) < 4e-44)
        const cuts = [0];
        for (let e = -9; e <= 2; e += 0.5) cuts.push(Math.pow(10, e));
        let sum = 0;
        for (let c = 0; c + 1 < cuts.length; c++) {
            const a = cuts[c], b = cuts[c + 1], fa = f(a), fb = f(b), fm = f((a + b) / 2);
            sum += adapt(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), 1e-13, 30);
        }
        return Math.min(1, Math.max(0, sum));
    }
    // 🎱 Admin's entries list for a Secret Giveaway: every entry's balls in parts
    // (secretBreakdown, from its owner's inventory — perks, frostOn, tokenBackGot,
    // items), its share of its draw's balls, the tokens items paid back and so what
    // it really cost, the items doing it, whether it won; and each draw's totals.
    // giveaway: the doc; entries: [{uid, name, platform, tokens, enteredAt}];
    // invs: { uid: inventory }. The same sums the draw makes (appState secretWeightFn).
    const SECRET_PERKS = ["stakeMult", "secretChance", "tokenBack"];
    function secretOdds(giveaway, entries, invs, giveawayId) {
        const g = giveaway || {};
        const everyone = (g.allWinnerCount || 0) > 0;
        const tokensAllowed = g.tokensAllowed !== false;
        const winners = Array.isArray(g.winners) ? g.winners : [];
        const rows = (entries || []).map(e => {
            const uid = e.uid || e.id, inv = (invs || {})[uid] || {};
            const frost = !!(inv.frostOn && Object.prototype.hasOwnProperty.call(inv.frostOn, giveawayId) && inv.frostOn[giveawayId]);
            const t = Math.max(0, Math.floor(Number(e.tokens) || 0));
            const b = tokensAllowed ? secretBreakdown(t, inv.perks || {}, frost)
                : { free: 1, tokens: t, itemPct: 0, itemBalls: 0, doubler: false, doublerBalls: 0, extra: 0, total: 1 };
            const back = Math.min(t, Math.max(0, Math.floor(Number((inv.tokenBackGot || {})[giveawayId]) || 0)));
            const items = Object.keys(inv.items || {}).map(id => ITEM_BY_ID[id]).filter(it => it && (it.perks || []).some(q => SECRET_PERKS.includes(q.kind)))
                .map(it => ({ id: it.id, name: it.name, icon: it.icon || "", perks: it.perks.filter(q => SECRET_PERKS.includes(q.kind)).map(perkText) }));
            const won = winners.find(w => w.uid === uid);
            return { uid, name: e.name || "?", platform: e.platform, enteredAt: e.enteredAt || 0, group: everyone ? "all" : e.platform === "android" ? "android" : "ios",
                b, back, paid: t - back, items, won: won ? { place: won.place || 0, pool: won.pool || won.platform } : null };
        });
        const pools = {};
        rows.forEach(r => {
            const p = pools[r.group] || (pools[r.group] = { entries: 0, balls: 0, tokens: 0, itemBalls: 0, doublerBalls: 0, extra: 0, doublers: 0, back: 0 });
            p.entries++; p.balls += r.b.total; p.tokens += r.b.tokens; p.itemBalls += r.b.itemBalls; p.doublerBalls += r.b.doublerBalls; p.extra += r.b.extra;
            p.doublers += r.b.doubler ? 1 : 0; p.back += r.back;
        });
        rows.forEach(r => { const p = pools[r.group]; r.pct = p.balls > 0 ? r.b.total / p.balls * 100 : 0; });
        // 🎯 how many places each draw has, and each entry's chance of one of them
        const placesOf = (group) => Math.max(0, Math.floor(Number(group === "all" ? g.allWinnerCount : group === "android" ? g.androidWinnerCount : g.iosWinnerCount) || 0));
        Object.keys(pools).forEach(k => {
            const p = pools[k], inPool = rows.filter(r => r.group === k), ws = inPool.map(r => r.b.total);
            p.places = placesOf(k);
            inPool.forEach((r, j) => { r.places = p.places; r.win = p.places > 0 ? secretWinChance(ws, j, p.places) * 100 : 0; });
        });
        rows.sort((a, z) => z.b.total - a.b.total || z.b.tokens - a.b.tokens || a.enteredAt - z.enteredAt);
        return { everyone, tokensAllowed, doubler: XMAS.doubler, pools, rows };
    }
    const badgeLimit = (perks) => MAX_BADGES + Math.min(3, Math.max(0, Math.floor(Number((perks || {}).badgeSlots) || 0)));
    // Every perk an owned set adds up to, as lines of text (for the pages).
    const perkLines = (perks) => PERK_KINDS.filter(k => (perks || {})[k] > 0).map(k => ({ kind: k, value: perks[k], text: PERK_TEXT[k](perks[k]) }));

    // One shown badge ({a, t}) as HTML. Only fixed text goes in.
    function badgeHtml(b) {
        const a = b && ACHIEVEMENT_BY_ID[b.a];
        const t = b ? Math.floor(Number(b.t)) : 0;
        if (!a || !(t >= 1)) return "";
        const tier = TIERS[Math.min(TIERS.length, t) - 1];
        return `<span class="pf-badge" style="--tc:${tier.color}" title="${a.name} · ${tier.name}"><span class="pf-badge-ico">${a.icon}</span><span class="pf-badge-name">${a.name}</span><span class="pf-badge-tier">${tier.name}</span></span>`;
    }
    // An avatar (HTML) inside its owner's border, if they show one.
    function withBorder(avatarHtml, style) {
        const s = style && STYLE_BY_ID[style.border];
        if (!s || s.type !== "border") return avatarHtml;
        return `<span class="fx-av fx-border-${s.css}${s.anim ? " fx-" + s.anim : ""}">${avatarHtml}</span>`;
    }
    // The CSS class for someone's shown style of a type ("" if none).
    // (fx-styles.css names backgrounds fx-bg-<css>, not fx-background-<css>)
    const CLASS_PREFIX = { background: "bg" };
    function styleClass(style, type) {
        const s = style && STYLE_BY_ID[style[type]];
        return s && s.type === type && s.css ? `fx-${CLASS_PREFIX[type] || type}-${s.css}` : "";
    }

    /* 🗂️ where a thing (an item or a style) comes from (2026-12-30, the user: "sort the items and styles nicely … so i know
       whats what easily") — the admin's lists are grouped by it, and its 🔎 who-owns-it search says it. Each thing has one:
       an 🎃 event's, a 👘 set piece, a 📅 calendar prize, the 💗 Heart Spin / Heart Shop, 🏰 The Keep, 👑 Super Supporter,
       an 🏅 achievement's reward, or 🧰 the chest (which the Store sells outright too). */
    const SOURCES = [
        ["chest", "🧰 Chest (and the Store)"], ["set", "👘 Outfit sets"], ["cal", "📅 Calendars"], ["event", "🎃 Events (limited)"],
        ["heartSpin", "💗 Heart Spin"], ["heart", "💗 Heart Shop"], ["keep", "🏰 The Keep"], ["ach", "🏅 Achievement rewards"],
        ["vip", "👑 Super Supporter"], ["other", "Other"]];
    const EVENT_NAMES = { halloween2026: "🎃 Halloween 2026 (Trick or Treat, 31 Oct)" };
    const ACH_REWARD_OF = {};
    Object.keys(ACHIEVEMENT_REWARDS).forEach(a => ACHIEVEMENT_REWARDS[a].forEach(id => { ACH_REWARD_OF[id] = a; }));
    function sourceOf(id) {
        const x = Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
        if (!x) return null;
        const k = x.event ? "event" : x.set ? "set" : x.cal ? "cal" : x.heartSpin ? "heartSpin" : x.heart ? "heart" : x.keep ? "keep" : x.vip ? "vip" : ACH_REWARD_OF[id] ? "ach" : x.chest ? "chest" : "other";
        const cal = k === "cal" ? CALS.find(c => c.id === x.cal) : null, ach = k === "ach" ? ACHIEVEMENT_BY_ID[ACH_REWARD_OF[id]] : null;
        const detail = k === "event" ? EVENT_NAMES[x.event] || x.event
            : k === "set" ? (SET_BY_ID[x.set] ? SET_BY_ID[x.set].name : x.set)
            : k === "cal" ? `${cal ? `${cal.icon} ${cal.name}` : x.cal}${x.prem ? " · ⭐ Premium" : " · free"}`
            : k === "heart" ? `💗 ${x.heart}`
            : k === "ach" ? (ach ? `${ach.icon} ${ach.name} — its last tier` : ACH_REWARD_OF[id])
            : k === "chest" ? (buyPrice(id) ? `buy ✨ ${buyPrice(id).toLocaleString("en-US")}` : "")
            : "";
        return { k, name: SOURCES.find(s => s[0] === k)[1], detail };
    }

    return {
        TIERS, TIER_REWARDS, FREE_DRAW_TIER, MAX_BADGES, ACHIEVEMENTS, ACHIEVEMENT_BY_ID, tiersReached, rewardBetween, achievementStates,
        RARITIES, RARITY_ORDER, PERK_KINDS, perkText, perkLines, ITEMS, ITEM_BY_ID, STYLES, STYLE_BY_ID, STYLE_TYPES, BY_ID,
        EMOTE_PACKS, BASE_REACTIONS, ALL_REACTIONS, emotesOf, ACHIEVEMENT_REWARDS,
        CHEST, PITY, inSeason, chestPool, dropRates, rollChest, drawChest, pityLeft, chestPrice, refundFor, BUY_PRICES, buyPrice,
        STARDUST, TICKET_WAYS, SOURCES, EVENT_NAMES, sourceOf, LOGIN_WEEK, loginGift, isSunday, dailyDeals, dealPrice, SET_OFF, SETS, SET_BY_ID, setOf, setOnSale,
        TOKEN_BACK_MAX, tokenBackOf, XMAS, XMAS_FREE, XMAS_PREM, XMAS_DAYS, xmasDay, xmasOn, xmasPrize, xmasCanOpen, xmasTotals, xmasPrizeText,
        NY, NY_FREE, NY_PREM, CALS, calOf, calDay, calOn, calsOn, calPrize, calCanOpen, calReady, calTotals, DOUBLER, doublerText,
        CUSTOM_EMOJI, isCustomEmoji, emojiHtml, emojify,
        HEARTS, heartsPerDay, perkStardust, heartChance, HEART_SPIN, HEART_SPIN_FALLBACK, heartPrice, HEART_SHOP, HEART_SPIN_ONLY, rollHeartSpin,
        EVENTS, TRICKS, eventThings, eventAvatars, activeEvent, eventPrice, knock, SPOOKY_REWARDS, rollSpooky, pickMissingTreat,
        perksOf, gamePerkBonus, runPerks, questBonus, secretWeight, secretBreakdown, secretOdds, secretWinChance, badgeLimit, badgeHtml, styleClass, withBorder
    };
});
