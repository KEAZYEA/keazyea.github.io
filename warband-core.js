/* warband-core.js — ⚔️ Warband: buy troops and heroes each round, merge three
   of a kind into a stronger one, and outlast 3 bots. The rules, shared by the
   page (window.WarbandCore), the server (api/games.js plays every fight, so
   a result can't be made up) and the tests — no drawing here.

   - A match: you and 3 bots. Each round everyone plans (buy,
     sell, refresh the shop, level up, place units), then fights one other
     player. Losing costs ❤️ — 1 for every enemy unit left standing (your 👑 commander sets
     how much you start with); at 0 you're out. The last one standing is 1st.
   - Units (catalog) are the site's own 75 troops and heroes (games-core.js
     buildUnits): their rarity is their cost (1–5 🪙 gold, the match's own
     money), their two roles — faction and class (classOf) — their team bonuses (TRAITS), and
     their shape — tanky or hard-hitting — comes from their real stats. Each
     uses its own ability (by name: Meteor Strike, Snowball, Healing Veil…)
     on a countdown (ABILITIES — what it does comes from what the ability is),
     and a hero with a talent has it too (TALENTS: a lasting bonus).
   - Who you'll fight is known at the start of the round (st.pairs — the bots
     have planned already), so you can see their formation and set yours.
   - Gold: ECON (a round's pay, interest on what you save, streaks); XP buys
     levels, your level is how many units you can field and which costs the
     shop shows (ODDS). The shop draws from one shared pool (POOL).
   - Three of the same unit at the same ★ merge into one ★ higher (★3 at most).
   - fight(): a deterministic fight on an 8 × 7 board, in ticks of 0.1 s, with
     only + − × ÷ and rounding, so the browser and the server always agree.
     It can record what happens (moves, hits, abilities, heals, stuns…) for
     the page to play back.
   - A match is about 8 rounds: you start at level 3 with 💰 10. The shop
     changes with every buy; it and the bench grow with your level (shopSize, benchSize).
   - 🎲 Every match has a mode (MODES, picked at random): 🪙 Fair Trade, ✨ Merge Bounty, 🎒 Armory,
     🎯 Training Dummies, ☠️ Toxic Mist, 🔥 Last Stand, 🌀 Blink, 🏕️ Rest Camps.
   - The bots (botPlan) play by the same rules; their skill (0–1) comes from
     your rank: low ones buy at random, high ones save, chase pairs and a
     faction, level on time and place tanks in front.
   - 🏕️ Rest stages (only in 🏕️ Rest Camps, BUILD 12 — restOn; rounds 3, 7, 11…): no rival that round — everyone fights a camp of wild
     ones (makeCamp, the same for all). Losing costs no ❤️; after it, a reward to pick (makeOffer:
     win — 1 of 3, lose — 1 of 2): 🎒 equipment (ITEMS, worn by a unit: one each), a troop or hero,
     👥 room for one more unit on the board (EXTRA_MAX), 💰 gold or ⬆️ XP.
   - ⏩ No time limit: a fight still going at MAX_TICKS goes on in overtime — every blow a little
     harder each tick, so it soon ends (HARD_TICKS: a backstop that's never reached in practice).
   - planAction() is every move you can make while planning; endRound() runs
     the bots, the fights, the ❤️ and the next round. The server replays your
     moves with the same functions, then plays the round itself. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.WarbandCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    /* ---------------- random, from a seed (the same everywhere) ---------------- */
    function hashString(s) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        return h >>> 0;
    }
    function rng(seed) {
        let a = (typeof seed === "string" ? hashString(seed) : seed >>> 0) || 1;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const pick = (r, list) => list[Math.floor(r() * list.length)];
    function shuffle(r, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

    /* ---------------- the rules' numbers ---------------- */
    // BUILD: which update of this file it is — warband.html checks it (an old copy kept by the browser → fresh ones)
    const BUILD = 15; // (15: 🎲 modes drawn at random for each 🏆 band every season (January 2027 on); 🕳️ Pits, 🌌 Portals, 🔮 Transmute; 14: 💎 commander rarities and a chest every match, ⚜️ Crests, 🏪 the shop, 🎨 skins, 🏅 achievements; 13: 📅 a season's own rules — January 2027: 3 factions, 4 classes, 💰5 legends, its own Glory Road; 12: 🎯 one training dummy a match; 🏕️ rest stages only in the 🏕️ Rest Camps mode; 11: 🔄 the season's troops — the rest not in the game that month, and each big faction's 6th 🔒 only from 🎯 challenges; 2: the classes; 3: 👑 commanders; 4: 4 players, ❤️ by commander, 🎲 modes; 5: 🎯 challenges; 6: 🎯 each commander its own; 7: 🎯 dummies with 2 bonuses; 8: no 🔄 refresh or 🔒 lock — buy and sell, nothing under 2 💰; 9: one 🎯 dummy on the board takes no spot, and the shop stays the same between rounds; 10: ⬆️ Level up (was ⬆️ XP) — straight to the next level, cheaper every round)
    const VERSION = 4; // a saved match from before this is ended, not carried on (3: 🏕️ rest stages, 🎒 items, ⏩ overtime; 4: 4 players, ❤️, modes)
    /* 2026-12-19: 4 players (you and 3 bots); ❤️ health set by your 👑 commander (START_HP without one); the shop and
       the bench grow with your level (shopSize / benchSize, up to SHOP and BENCH) */
    const PLAYERS = 4, START_HP = 20, BENCH = 8, SHOP = 7, MAX_LEVEL = 9, MAX_ROUNDS = 30, START_LEVEL = 3, START_GOLD = 10;
    const shopSize = (level) => Math.min(SHOP, 4 + Math.floor((Math.max(1, level) - 1) / 2));
    const benchSize = (level) => Math.min(BENCH, 4 + Math.floor((Math.max(1, level) - 1) / 2));
    const COLS = 7, ROWS = 4; // your half of the board (the fight's board is 8 × 7)
    const COST = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 }; // (its tier: the shop's odds, the pool, its stats)
    /* 💰 what a unit costs to buy: its tier, but never under MIN_PRICE — so a buy and a sell always lose 1 💰 (the shop changes
       with every buy: no 🔄 refresh or 🔒 lock since BUILD 8 — buying and selling is how you see new units) */
    const MIN_PRICE = 2, priceOf = (c) => Math.max(MIN_PRICE, c.cost);
    const POOL = { 1: 29, 2: 22, 3: 18, 4: 12, 5: 10 }; // copies of each unit, shared by everyone in the match
    // the shop's chance of each cost (1–5), in %, by your level
    // (BUILD 10: flatter — every tier comes sooner, so ★ epics, legendaries and mythics can be made too, not mostly commons)
    const ODDS = {
        1: [100, 0, 0, 0, 0], 2: [100, 0, 0, 0, 0], 3: [45, 35, 20, 0, 0], 4: [35, 30, 25, 10, 0], 5: [25, 28, 27, 15, 5],
        6: [20, 22, 28, 20, 10], 7: [15, 20, 27, 25, 13], 8: [12, 16, 25, 30, 17], 9: [10, 12, 23, 32, 23]
    };
    /* 🔁 OWN_LEAN in 100 shop cards are another copy of a unit you have (of the tier the card rolled, if you have one): with
       20+ epics and legendaries, three of the same one would hardly ever come — this is what lets them reach ★2 and ★3 */
    const OWN_LEAN = 40;
    const XP_TO_NEXT = { 1: 2, 2: 2, 3: 4, 4: 8, 5: 14, 6: 22, 7: 32, 8: 44 };
    const ECON = { base: 6, interestPer: 10, interestMax: 5, xpCost: 4, xpBuy: 4, xpPerRound: 4, streak: [[5, 3], [4, 2], [2, 1]] };
    const STAR_MULT = { 1: 1, 2: 1.8, 3: 3.24 };
    // ❤️ a lost fight costs 1 for each enemy unit still standing (a summon counts as one) — at least 1
    const lossDamage = (standing) => Math.max(1, Math.floor(Number(standing) || 0));
    /* 🎲 a mode for every match (picked at random as it starts): one twist on the rules */
    const MODES = {
        fair: { icon: "🎁", name: "Free Pick", desc: "the first unit you buy every round is free" },
        bounty: { icon: "✨", name: "Merge Bounty", desc: "every merge pays: +1 💰 for a ★2, +3 💰 for a ★3" },
        armory: { icon: "🎒", name: "Armory", desc: "a piece of equipment in your bag every round — up to one for each unit you can field" },
        dummies: { icon: "🎯", name: "Training Dummies", desc: "in round 2, a free training dummy on your bench (one a match) — a tough defender with 2 random team bonuses, a faction and a class (like 🧑 Human + 🥷 Assassin): on the board it counts as one more of each, and one dummy takes no spot (at 4/4: 4 units and a dummy). It sells for nothing" },
        mist: { icon: "☠️", name: "Toxic Mist", desc: "after 15 seconds a fight's mist hurts every unit, more and more" },
        stand: { icon: "🔥", name: "Last Stand", desc: "the last unit standing on a side gets +60% attack, attacks faster and heals 30%" },
        blink: { icon: "🌀", name: "Blink", desc: "every 5 seconds a unit on each side teleports next to an enemy at the back" },
        camps: { icon: "🏕️", name: "Rest Camps", desc: "round 3, then every 4th (7, 11…): no rival — everyone fights a bot camp, no ❤️ lost. Then 🎁 pick a reward: 🎒 equipment, a troop or hero, 👥 room for one more on the board, 💰 or ⬆️ XP" },
        pit: { icon: "🕳️", name: "Pits", desc: "2 pits on each half of the board, the same for everyone all match: nobody can stand on one, and a unit that walks into a pit is out of that fight — back on your board next round" },
        portal: { icon: "🌌", name: "Portals", desc: "2 portals on each half of the board, the same for everyone all match: a unit that steps on one comes out of the matching portal on the other half (if nobody's standing there). Nobody can stand on one to start" },
        shift: { icon: "🔮", name: "Transmute", desc: "a 🔮 tile beside your bench: put a unit on it and it turns into a different troop or hero of the same cost, at random (its ★ and equipment kept) — once a round" }
    };
    const MODE_KEYS = Object.keys(MODES);
    /* 🏆 trophy matches: 2 more modes every MODE_STEP trophies (your best this season) — 0–299: its band's 2, 300–599: those
       and the next band's 2… (2026-12-29, the user: "typically 2 modes every 300 trophies"); ⚔️ practice: any mode you pick, or 🎲 any.
       🎲 From January 2027 (MODE_RANDOM_FROM) the bands are drawn at random every season — the same draw for everyone that
       season (2026-12-30, the user: "each season the 0-300 trophies each tier will have 2 random modes so its not always the
       same"; a band still plays the lower bands' too). Before it: MODE_ORDER as it stands. */
    const MODE_STEP = 300, MODE_ORDER = ["fair", "bounty", "armory", "dummies", "stand", "camps", "mist", "blink", "pit", "portal", "shift"], MODE_RANDOM_FROM = "2027-01";
    const modeBands = (season) => {
        const keys = typeof season === "string" && /^\d{4}-\d{2}$/.test(season) && season >= MODE_RANDOM_FROM ? shuffle(rng("modes:" + season), MODE_ORDER) : MODE_ORDER.slice();
        const out = [];
        for (let i = 0; i < keys.length; i += 2) out.push(keys.slice(i, i + 2));
        return out;
    };
    const bandOf = (top) => Math.floor(Math.max(0, Number(top) || 0) / MODE_STEP); // (0: 0–299, 1: 300–599…)
    const modesFor = (top, season) => modeBands(season).slice(0, bandOf(top) + 1).flat();
    const modesNextAt = (top, season) => (bandOf(top) + 1 >= modeBands(season).length ? null : (bandOf(top) + 1) * MODE_STEP);
    /* 🕳️ 🌌 the match's tiles (made as it starts, kept all match): where on a half (x 0–6, y 0–3, your row 0 the front) —
       the same on every half, so both sides of a fight have them (theirs mirrored, facing you). Nobody's placed on one. */
    function makeTiles(r, mode) {
        if (mode === "pit") { // (in the front two rows, in two columns apart from each other)
            const cols = shuffle(r, [1, 2, 3, 4, 5]); const a = cols[0], b = cols.slice(1).find(c => Math.abs(c - a) > 1);
            return { pit: [[a, Math.floor(r() * 2)], [b, Math.floor(r() * 2)]] };
        }
        if (mode === "portal") return { portal: [[Math.floor(r() * 3), 1 + Math.floor(r() * 2)], [4 + Math.floor(r() * 3), 1 + Math.floor(r() * 2)]] }; // (one each side, the middle rows)
        return null;
    }
    const tileAt = (st, x, y) => { const T = st && st.tl; if (!T) return null; const at = (list) => (list || []).some(([a, b]) => a === x && b === y); return at(T.pit) ? "pit" : at(T.portal) ? "portal" : null; };
    const modeOf = (st) => (st && MODES[st.mode] ? st.mode : null);
    const MIST_AT = 150, STAND_ATK = 60, BLINK_EVERY = 50, ARMORY_BAG = 10, DUMMY_ROUNDS = [2]; // (🎯 one a match — BUILD 12; was rounds 2, 4, 6, 8 and 10)
    /* 🏕️ rest stages: round 3, then every 4th (7, 11, 15…) — only in 🏕️ Rest Camps (BUILD 12: st.rs). A match from before
       that (no rs) keeps them in every mode, as it started */
    const isRest = (round) => round >= 3 && (round - 3) % 4 === 0;
    const restOn = (st) => (st && st.rs ? st.mode === "camps" : true);
    const EXTRA_MAX = 2; // 👥 at most 2 more units on the board than your level, from rest-stage rewards
    const fieldMax = (p) => p.level + (p.extra || 0) + (p.cmd && COMMANDERS[p.cmd.k] && COMMANDERS[p.cmd.k].perk === "tile" ? 1 : 0); // (🏰 Gerrit: one more)
    // 🎒 your equipment: in your bag and worn (on the board or the bench)
    const gearCount = (p) => (p.items || []).length + [...(p.board || []), ...(p.bench || [])].filter(u => u && u.it).length;
    /* 👥 the spots a board takes: one a unit — but one 🎯 training dummy is free (at 4/4: 4 units and a dummy); a 2nd dummy takes a spot */
    const FREE_DUMMIES = 1;
    const boardUsed = (cat, board) => { let d = 0, n = 0; for (const u of board) { if (cat[u.k] && cat[u.k].dummy) d++; else n++; } return n + Math.max(0, d - FREE_DUMMIES); };
    const fullMsg = (p) => `You can field ${fieldMax(p)} unit${fieldMax(p) === 1 ? "" : "s"} — level up for more.`;
    const CAMP_NAMES = ["Raiders' camp", "Bandit hideout", "Deserters' fort", "Outlaws' wood", "Smugglers' cove", "Brigands' pass"];
    /* 🎒 equipment: one on a unit, for as long as it's on it (sold, it comes back to your bag) */
    const ITEMS = {
        blade: { icon: "🗡️", name: "Bloodied Blade", desc: "+25% attack" },
        heart: { icon: "❤️", name: "Giant's Heart", desc: "+30% HP" },
        plate: { icon: "🛡️", name: "Iron Plate", desc: "+35 defense" },
        gloves: { icon: "⚡", name: "Quick Gloves", desc: "attacks 30% faster" },
        fang: { icon: "🩸", name: "Vampire Fang", desc: "heals 20% of the damage it deals" },
        orb: { icon: "🔮", name: "Sage's Orb", desc: "its ability 40% stronger, and its first comes sooner" },
        thorns: { icon: "🌵", name: "Thorn Mail", desc: "sends back 25% of the damage it takes" },
        cloak: { icon: "🍃", name: "Wind Cloak", desc: "dodges 20% of attacks" },
        // (2026-12-18: eight more)
        phoenix: { icon: "🪶", name: "Phoenix Feather", desc: "the first time it falls, it gets back up with 30% HP" },
        scope: { icon: "🔭", name: "Hawk-Eye Scope", desc: "+1 range and +15% attack" },
        axe: { icon: "🪓", name: "Sunder Axe", desc: "1 attack in 4 (on average) hits twice as hard" },
        mace: { icon: "🔨", name: "Stunning Mace", desc: "every 4th attack stuns its target for 1 s" },
        bulwark: { icon: "🧱", name: "Bulwark", desc: "starts the fight behind a shield of 30% of its HP (4 s)" },
        moss: { icon: "🌿", name: "Troll Moss", desc: "heals 3% of its HP every second" },
        hourglass: { icon: "⏳", name: "Hourglass", desc: "its ability comes round 25% sooner each time" },
        reaper: { icon: "☠️", name: "Reaper's Edge", desc: "hits 60% harder on a foe under 35% HP" }
    };
    const ITEM_KEYS = Object.keys(ITEMS);

    /* ---------------- team bonuses ---------------- */
    // counted by different units on the board (two Archers count once)
    const TRAITS = {
        Human: { icon: "🧑", name: "Human", of: "faction", steps: [2, 4, 6], desc: (v) => `Humans: +${v} defense`, vals: [20, 45, 80] },
        Undead: { icon: "💀", name: "Undead", of: "faction", steps: [2, 4, 6], desc: (v) => `Undead heal ${v}% of the damage they deal`, vals: [15, 30, 50] },
        Mage: { icon: "🧙", name: "Mage", of: "faction", steps: [2, 4, 6], desc: (v) => `Mages' abilities hit ${v}% harder, and their first comes sooner`, vals: [30, 60, 100] },
        Demon: { icon: "😈", name: "Demon", of: "faction", steps: [1, 2, 3], desc: (v) => `Demons: +${v}% attack`, vals: [20, 45, 90] },
        Elevate: { icon: "🌟", name: "Elevate", of: "faction", steps: [1, 2, 3], desc: (v) => `Elevate: +${v}% HP`, vals: [20, 45, 90] },
        // each unit's second role: its class (2026-12-19 — was melee/ranged)
        Guardian: { icon: "🛡️", name: "Guardian", of: "class", steps: [2, 4], desc: (v) => `Guardians start the fight with a shield of ${v}% of their HP`, vals: [20, 50] },
        Brawler: { icon: "🗡️", name: "Brawler", of: "class", steps: [2, 4], desc: (v) => `Brawlers: +${v}% HP`, vals: [40, 70] },
        Assassin: { icon: "🥷", name: "Assassin", of: "class", steps: [2, 4], desc: (v) => `Assassins: +${v}% attack`, vals: [30, 45] },
        Marksman: { icon: "🏹", name: "Marksman", of: "class", steps: [2, 4], desc: (v) => `Marksmen attack ${v}% faster`, vals: [35, 65] },
        Caster: { icon: "✨", name: "Caster", of: "class", steps: [2, 4], desc: (v) => `Casters' abilities come ${v}% sooner`, vals: [25, 30] },
        Support: { icon: "💚", name: "Support", of: "class", steps: [2, 4], desc: (v) => `The whole team heals ${v}% of its HP every second`, vals: [2.5, 6] }
    };
    // what each class does in a fight, whatever the bonus (shown with the bonus)
    const CLASS_HOW = {
        Guardian: "a tank: lots of HP and defense — put it in front",
        Brawler: "fights up close and hits hard",
        Assassin: "leaps onto the enemy's back row as the fight starts",
        Marksman: "shoots from range — keep it behind",
        Caster: "casts big abilities from range — keep it behind",
        Support: "heals, shields or cheers on the allies near it"
    };
    const CLASS_KEYS = Object.keys(TRAITS).filter(k => TRAITS[k].of === "class");
    const DUMMY_F = Object.keys(TRAITS).filter(k => TRAITS[k].of === "faction"), DUMMY_C = CLASS_KEYS; // (🎯 a dummy: one of each)
    // its class, from what it is: leapers (and a few quick killers) are Assassins; healers, shielders and
    // cheerers Supports; ranged ones Casters (a spell) or Marksmen; melee ones Guardians (tough) or Brawlers
    const ASSASSINS = new Set(["Night Hunter", "Headless", "Swordmaster", "Storm Mistresses", "Air Elemental"]);
    function classOf(c) {
        const k = c.ability && c.ability.kind, ranged = c.attack === "Ranged";
        if (ASSASSINS.has(c.name) || (k === "leap" && !ranged)) return "Assassin";
        if (k === "heal" || k === "shield" || k === "rally") return "Support";
        if (ranged) return k === "blast" || k === "stun" || k === "fear" || k === "summon" ? "Caster" : "Marksman";
        return c.def >= 30 || k === "guard" ? "Guardian" : "Brawler";
    }
    // which tier of each bonus a board has: { Human: { n: 3, tier: 1, val: 20 } }. `plus`: 👑 a commander's
    // faction or class — one more of it (once you have at least one there: `cmd: true` marks it)
    // (season: 📅 a season with its own rules counts only its team bonuses, at its steps — traitMap)
    function traitsOf(units, plus, season) {
        const seen = {}, out = {}, TT = traitMap(season);
        units.forEach(u => {
            if (!u) return;
            [u.faction, u.role || classOf(u)].forEach(t => { if (TT[t]) (seen[t] = seen[t] || new Set()).add(u.key); });
        });
        Object.keys(seen).forEach(t => {
            const n = seen[t].size + (t === plus ? 1 : 0), steps = TT[t].steps;
            let tier = 0; steps.forEach((s, i) => { if (n >= s) tier = i + 1; });
            out[t] = { n, tier, val: tier ? TT[t].vals[tier - 1] : 0, next: steps.find(s => s > n) || null, ...(t === plus ? { cmd: true } : {}) };
        });
        return out;
    }

    /* ---------------- 👑 commanders (2026-12-19) ----------------
       Picked before a match (never on the board): one more of its faction or class (trait) for your team
       bonuses, and its own perk, stronger at each level (vals[level - 1], levels 1–CMD_MAX). You start with
       CMD_START; the others come from the 🛣️ Glory Road and chests. A level up costs shards of it and 🎖️
       medals (CMD_COST[level - 1]: to go from that level to the next). The bots have one too — of their style. */
    const CMD_MAX = 10;
    const COMMANDERS = {
        rowan: { icon: "🧑", name: "Captain Rowan", trait: "Human", perk: "gold", hp: 20, title: "War Chest", vals: [2, 3, 3, 4, 4, 5, 5, 6, 7, 8], text: (v) => `start the match with +${v} 💰` },
        elowen: { icon: "🏹", name: "Ranger Elowen", trait: "Marksman", perk: "haste", hp: 18, title: "Keen Eye", vals: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14], text: (v) => `your units attack ${v}% faster` },
        veyla: { icon: "🧙", name: "Archmage Veyla", trait: "Mage", perk: "xp", hp: 17, title: "Insight", vals: [1, 1, 1, 1, 2, 2, 2, 2, 3, 3], text: (v) => `+${v} XP every 3rd round` },
        brannoc: { icon: "🛡️", name: "Lord Brannoc", trait: "Guardian", perk: "shield", hp: 23, title: "Iron Line", vals: [5, 6, 7, 8, 9, 10, 11, 12, 13, 15], text: (v) => `your units start each fight with a shield of ${v}% of their HP` },
        kazrek: { icon: "😈", name: "Warlord Kazrek", trait: "Demon", perk: "atk", hp: 18, title: "Bloodlust", vals: [5, 6, 7, 8, 9, 10, 10, 11, 12, 13], text: (v) => `your units: +${v}% attack` },
        abbess: { icon: "💀", name: "The Pale Abbess", trait: "Undead", perk: "ward", hp: 17, title: "Deathless", vals: [1, 1, 1, 1, 1, 1, 2, 2, 2, 2], text: (v) => `a lost fight costs ${v} less ❤️ (at least 1)` },
        ilun: { icon: "🌟", name: "Seraph Ilun", trait: "Elevate", perk: "hp", hp: 22, title: "Blessing", vals: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15], text: (v) => `your units: +${v}% HP` },
        brakka: { icon: "🗡️", name: "Brakka the Unbroken", trait: "Brawler", perk: "spoils", hp: 22, title: "Spoils of War", vals: [1, 1, 1, 1, 1, 2, 2, 2, 2, 2], text: (v) => `on a win streak (2 or more), every round pays +${v} 💰 more` },
        nyx: { icon: "🥷", name: "Nyx Shadowstep", trait: "Assassin", perk: "ambush", hp: 17, title: "Ambush", vals: [8, 9, 10, 11, 12, 13, 14, 16, 18, 20], text: (v) => `your units hit ${v}% harder in a fight's first 3 seconds` },
        sefa: { icon: "✨", name: "Oracle Sefa", trait: "Caster", perk: "reroll", hp: 18, title: "Foresight", vals: [1, 1, 1, 1, 1, 1, 1, 1, 2, 2], text: (v) => `every round, your first ${v === 1 ? "sale gives" : `${v} sales give`} back the full price` },
        thessaly: { icon: "💚", name: "Mother Thessaly", trait: "Support", perk: "mend", hp: 20, title: "Mending", vals: [1, 1.1, 1.2, 1.35, 1.5, 1.65, 1.8, 2, 2.2, 2.4], text: (v) => `your units heal ${v}% of their HP every second` },
        // ⚔️ fight powers (no +1: the power's the thing) — they act from the edge of the board as the fight goes
        pyra: { icon: "🔥", name: "Pyra the Flamecaller", trait: null, type: "fight", perk: "fireball", hp: 20, title: "Fireball", vals: [13, 14, 15, 16, 17, 18, 19, 20, 22, 24], text: (v) => `every 6 s, a fireball on the 2×2 squares with the most enemies: ${v}% of their HP` },
        hild: { icon: "🛡️", name: "Warden Hild", trait: null, type: "fight", perk: "aegis", hp: 20, title: "Aegis", vals: [15, 17, 19, 21, 23, 25, 26, 27, 28, 30], text: (v) => `every 5 s, your most-hurt unit gets a shield of ${v}% of its HP` },
        maelis: { icon: "💖", name: "Sister Maelis", trait: null, type: "fight", perk: "mercy", hp: 18, title: "Mercy", vals: [17, 18, 19, 20, 22, 23, 24, 26, 28, 30], text: (v) => `every 4 s, your most-hurt unit is healed ${v}% of its HP` },
        morth: { icon: "💀", name: "Gravecaller Morth", trait: null, type: "fight", perk: "raise", hp: 17, title: "Raise the Fallen", vals: [40, 43, 45, 48, 50, 53, 55, 58, 61, 65], text: (v) => `your 1st and 3rd units to fall rise again as skeletons, with ${v}% of their HP and attack` },
        orin: { icon: "🐺", name: "Beastmaster Orin", trait: null, type: "fight", perk: "wolves", hp: 18, title: "The Pack", vals: [20, 21, 22, 23, 24, 25, 26, 27, 28, 30], text: (v) => `2 wolves join your front line as a fight starts, each with ${v}% of your strongest unit's HP and attack` },
        zeph: { icon: "⚡", name: "Stormcaller Zeph", trait: null, type: "fight", perk: "storm", hp: 18, title: "Chain Lightning", vals: [13, 14, 15, 16, 17, 18, 19, 21, 23, 25], text: (v) => `every 7 s, lightning jumps between 3 enemies: ${v}% of their HP each` },
        isra: { icon: "❄️", name: "Frost Queen Isra", trait: null, type: "fight", perk: "frost", hp: 18, title: "Deep Freeze", vals: [15, 16, 16, 17, 17, 18, 18, 19, 19, 20], text: (v) => `at 3 s, the 3 enemies nearest your units freeze for ${v / 10} s` },
        pell: { icon: "🧲", name: "Magus Pell", trait: null, type: "fight", perk: "pull", hp: 18, title: "Grasp", vals: [18, 20, 21, 23, 24, 26, 27, 29, 31, 33], text: (v) => `every 8 s, pulls the enemy farthest back into your lines: ${v}% of its HP, and stunned for ${v / 10} s` },
        cass: { icon: "🎺", name: "Herald Cass", trait: null, type: "fight", perk: "warcry", hp: 20, title: "War Cry", vals: [20, 22, 24, 26, 28, 30, 32, 34, 37, 40], text: (v) => `every 8 s, a war cry: your units hit ${v}% harder for 3 s` },
        // 💰 shop and gold
        tobb: { icon: "🪙", name: "Merchant Tobb", trait: null, type: "shop", perk: "mergegold", hp: 20, title: "Good Trade", vals: [2, 2, 2, 3, 3, 3, 4, 4, 4, 5], text: (v) => `every merge pays you: +1 💰 for a ★2, +${v} 💰 for a ★3` },
        wick: { icon: "🎲", name: "Lucky Wick", trait: null, type: "shop", perk: "freeroll", hp: 18, title: "Lucky Draw", vals: [1, 1, 1, 1, 2, 2, 2, 2, 2, 3], text: (v) => `every round, your first ${v === 1 ? "sale gives" : `${v} sales give`} back the full price` },
        oswin: { icon: "🏦", name: "Banker Oswin", trait: null, type: "shop", perk: "interest", hp: 22, title: "Compound Interest", vals: [5, 6, 6, 7, 7, 8, 8, 9, 9, 10], text: (v) => `+1 💰 every round, and interest on every 5 💰 you keep (not every 10), up to +${v}` },
        bess: { icon: "🎁", name: "Recruiter Bess", trait: null, type: "shop", perk: "recruit", hp: 23, title: "Fresh Recruits", vals: [3, 3, 3, 3, 3, 3, 4, 4, 4, 4], text: (v) => `every round, a free unit costing up to ${v} 💰 on your bench (if there's room)` },
        durra: { icon: "🔨", name: "Smith Durra", trait: null, type: "shop", perk: "forge", hp: 22, title: "The Forge", vals: [2, 2, 2, 2, 2, 3, 3, 3, 3, 4], text: (v) => `start with ${v === 1 ? "a piece" : `${v} pieces`} of 🎒 equipment, and another every 3rd round` },
        amsel: { icon: "📚", name: "Tutor Amsel", trait: null, type: "shop", perk: "tutor", hp: 22, title: "Quick Study", vals: [1, 1, 1, 2, 2, 2, 2, 3, 3, 3], text: (v) => `⬆️ Level up costs ${v * 25}% less, and +2 XP every round` },
        // 📜 rule-benders
        twins: { icon: "👯", name: "The Twins, Ash & Ember", trait: null, type: "rule", perk: "twins", hp: 18, title: "Two of a Kind", vals: [70, 70, 70, 71, 71, 71, 72, 72, 72, 73], text: (v) => `2 copies merge, not 3 — but a merged unit fights at ${v}% of its strength` },
        gerrit: { icon: "🏰", name: "Marshal Gerrit", trait: null, type: "rule", perk: "tile", hp: 10, title: "Forward Line", vals: [0, 1, 1, 2, 2, 3, 3, 4, 4, 5], text: (v) => `+1 unit on the board${v ? `, and your units +${v}% HP` : ""} (but less ❤️)` },
        vane: { icon: "🤺", name: "Duelist Vane", trait: null, type: "rule", perk: "mark", hp: 18, title: "Champion's Mark", vals: [18, 20, 22, 24, 26, 28, 30, 32, 34, 36], text: (v) => `your dearest unit on the board (the most 💰 in it) gets +${v}% HP and attack` }
    };
    // 🚩 the first eleven: +1 to a faction or class and a perk; the rest: ⚔️ a fight power, 💰 shop and gold, 📜 a rule-bender
    const CMD_TYPES = { banner: { icon: "🚩", name: "Banner", desc: "one more of its faction or class for your team bonuses, and a perk" }, fight: { icon: "⚔️", name: "Fight power", desc: "acts in every fight, from the edge of the board" }, shop: { icon: "💰", name: "Shop and gold", desc: "bends the shop and your gold" }, rule: { icon: "📜", name: "Rule-bender", desc: "changes a rule of the game for you" } };
    const cmdType = (k) => (COMMANDERS[k] && COMMANDERS[k].type) || "banner";
    const CMD_KEYS = Object.keys(COMMANDERS);
    const BOT_POWERS = CMD_KEYS.filter(k => COMMANDERS[k].type); // (a bot leads with the commander of its style, or one of these)
    const CMD_START = ["rowan", "elowen"];
    const CMD_COST = [{ sh: 4, md: 50 }, { sh: 8, md: 100 }, { sh: 15, md: 200 }, { sh: 25, md: 350 }, { sh: 40, md: 500 }, { sh: 60, md: 750 }, { sh: 80, md: 1000 }, { sh: 100, md: 1300 }, { sh: 120, md: 1600 }];
    const CMD_DUPE = 20, SHARD_MEDALS = 5; // a commander you have already, as a reward: 20 of its shards; a shard nobody can use: 🎖️ 5
    const cmdLevel = (lv) => Math.max(1, Math.min(CMD_MAX, Math.floor(Number(lv) || 1)));
    // a match player's commander, cleaned: { k, lv } or null
    const cmdOf = (c) => (c && typeof c === "object" && Object.prototype.hasOwnProperty.call(COMMANDERS, c.k) ? { k: c.k, lv: cmdLevel(c.lv), ...(typeof c.sk === "string" && Object.prototype.hasOwnProperty.call(SKINS, c.sk) ? { sk: c.sk } : {}) } : null); // (🎨 sk: the skin it wears)
    /* 🎨 skins (2026-12-29, the user: "skins for heroes, that gives some additional buffs that are mini also"): a new look
       for one of your commanders (its colours, a glow), bought with ⚜️ Crests in the 🏪 shop, and a small buff while it
       wears it — the same five for every commander */
    const SKINS = {
        ember: { icon: "🔥", name: "Ember", buff: "atk", v: 2, cost: 150, tint: "#ff5a1f", glow: "#ffb02e", text: "your units +2% attack" },
        frost: { icon: "❄️", name: "Frost", buff: "hp", v: 2, cost: 150, tint: "#4aa8ff", glow: "#bff0ff", text: "your units +2% HP" },
        verdant: { icon: "🌿", name: "Verdant", buff: "heart", v: 1, cost: 150, tint: "#3fbf5a", glow: "#a8ff8a", text: "+1 ❤️ in every match" },
        gilded: { icon: "👑", name: "Gilded", buff: "gold", v: 1, cost: 200, tint: "#e8b030", glow: "#fff0a8", text: "+1 💰 to start every match" },
        shadow: { icon: "🌑", name: "Shadow", buff: "xp", v: 2, cost: 200, tint: "#6a3ab8", glow: "#c08aff", text: "+2 XP to start every match" }
    };
    const SKIN_KEYS = Object.keys(SKINS);
    const skinBuff = (c, buff) => { const s = c && typeof c === "object" && Object.prototype.hasOwnProperty.call(SKINS, c.sk) ? SKINS[c.sk] : null; return s && s.buff === buff ? s.v : 0; };
    // what a commander does at its level: { trait, perk, v } (or null)
    const cmdPerk = (c) => { const x = cmdOf(c); if (!x) return null; const C = COMMANDERS[x.k]; return { trait: C.trait, perk: C.perk, v: C.vals[x.lv - 1] }; };
    const perkOf = (c, perk) => { const x = cmdPerk(c); return x && x.perk === perk ? x.v : 0; }; // (its value, if that's its perk; else 0)
    const mergeNeed = (c) => (perkOf(c, "twins") ? 2 : 3); // 👯 The Twins: 2 copies make a merge
    const cmdTrait = (c) => { const x = cmdOf(c); return x ? COMMANDERS[x.k].trait : null; };
    const cmdText = (k, lv) => COMMANDERS[k].text(COMMANDERS[k].vals[cmdLevel(lv) - 1]);
    // ❤️ a lost fight costs — less with 💀 the Abbess (rounded, at least 1)
    // ❤️ a lost fight, against `standing` enemy units still up — less with 💀 the Abbess (at least 1)
    const lossFor = (standing, c) => { const d = lossDamage(standing), x = cmdPerk(c); return x && x.perk === "ward" ? Math.max(1, d - x.v) : d; };
    // ❤️ a player's health to start: its commander's (START_HP without one)
    /* ⬆️ every level-up gives something (BUILD 10): its power grows — or, at a level where it doesn't (Sefa's 1 sale stays 1
       till level 9), ❤️ +1. cmdHp: its ❤️ at a level; cmdGain: what going from lv to lv + 1 gives — { v: [was, now] } or { hp: 1 } */
    const cmdHp = (k, lv) => { const C = COMMANDERS[k], L = cmdLevel(lv); let h = C.hp; for (let l = 2; l <= L; l++) if (C.vals[l - 1] === C.vals[l - 2]) h++; return h; };
    const cmdGain = (k, lv) => { const C = COMMANDERS[k], L = cmdLevel(lv); if (L >= CMD_MAX) return null; const a = C.vals[L - 1], b = C.vals[L]; return a === b ? { hp: 1 } : { v: [a, b] }; };
    const hpOf = (c, season) => { const x = cmdOf(c); return x ? cmdHp(x.k, x.lv) + (cmdOff(x.k, season) ? CMD_OFF_HP : 0) + skinBuff(x, "heart") : START_HP; }; // (🎨 🌿 Verdant: +1) // (📅 a banner out this season: ❤️ +CMD_OFF_HP)
    // the bots' commanders: as strong as your trophies (1 + one level for every 150, up to 10)
    const botCmdLevel = (trophies) => cmdLevel(1 + Math.floor(Math.max(0, Number(trophies) || 0) / 150));

    /* ---------------- the units ---------------- */
    // From games-core.js buildUnits: { key, name, rarity, faction, attack, levels, splash, abilityList, talent, talentStats, img }.
    // Each gets its cost from its rarity and its stats from its cost, shaped
    // by how tanky it really is (its own HP against its attack, among all 75).
    const BASE_HP = { 1: 560, 2: 700, 3: 860, 4: 1020, 5: 1220 }, BASE_ATK = { 1: 52, 2: 62, 3: 76, 4: 92, 5: 112 };
    // what an ability does, in a fight (x = the unit's attack)
    const ABILITIES = {
        blast: { icon: "☄️", desc: "hits every enemy around its target for 2× attack" },
        strike: { icon: "💥", desc: "hits its target for 3.5× attack" },
        stun: { icon: "💫", desc: "hits enemies around its target for 1.5× attack and stuns them for 2 s" },
        fear: { icon: "😱", desc: "scares the enemies near it: they can't attack for 2.5 s" },
        heal: { icon: "💚", desc: "heals itself and the allies near it by 25% of their HP" },
        shield: { icon: "🛡️", desc: "shields itself and the allies near it (20% of their HP) for 4 s" },
        rally: { icon: "📯", desc: "it and the allies near it attack 50% faster for 4 s" },
        summon: { icon: "👻", desc: "calls up a helper to fight beside it" },
        leap: { icon: "🌀", desc: "leaps onto the enemy farthest back and hits it for 2.5× attack" },
        volley: { icon: "🏹", desc: "hits its target for 2× attack and two other enemies for 1×" },
        guard: { icon: "🛡️", desc: "shields itself (35% of its HP) for 4 s" }
    };
    // what its first ability is, from its name and numbers (Meteor Strike: a blast; Snowball: a stun…)
    function abilityKind(a) {
        const t = ((a.title || "") + " " + (a.key || "")).toLowerCase(), n = a.nums || {};
        if (/summon|army|plague rat|tombstone|skeleton shot/.test(t)) return "summon";
        if (n.stun || /mind control|dream|snowball/.test(t)) return "stun";
        if (n.fear || /fear|nightmare/.test(t)) return "fear";
        if (n.heal || /heal|meds|veil|blessing/.test(t)) return "heal";
        if (/shield|guard|spirit form|immutab/.test(t)) return "shield";
        if (/song|courage|rage|fierce|furious|ale|vengeance/.test(t)) return "rally";
        if (/teleport|passage|charge|flight|jump|hop|cavalry/.test(t)) return "leap";
        if (n.dmg && n.radius) return "blast";
        if (n.dmg) return "strike";
        return null;
    }
    // a hero's talent: a bonus it always has
    const TALENTS = {
        atk: (v) => `+${v}% attack`, hp: (v) => `+${v}% HP`, thorns: (v) => `sends back ${v}% of the damage it takes`, dodge: (v) => `dodges ${v}% of attacks`, def: (v) => `+${v} defense`
    };
    function talentOf(u) {
        if (!u.talent) return null;
        const label = ((u.talentStats || [])[0] || {}).label || "";
        const kind = /return/i.test(label) ? "thorns" : /evasion|missing/i.test(label) ? "dodge" : /hp|health/i.test(label) ? "hp" : /decreased|delayed/i.test(label) ? "def" : "atk";
        const val = { atk: 15, hp: 15, thorns: 20, dodge: 15, def: 15 }[kind];
        return { name: u.talent, kind, val };
    }
    const cdOf = (a) => { const c = a && a.nums && a.nums.cd; const first = Array.isArray(c) && c.length ? Number(c[0][1]) : 0; return first > 0 ? Math.max(3, Math.min(7, Math.round(first * 0.4))) : 5; };
    // opts.dummies false: without the 🎯 training dummies (🏯 Gatekeepers — they're Warband's, never a unit you own)
    function catalog(units, opts) {
        const list = (units || []).filter(u => u && COST[u.rarity] && u.levels && u.levels.length && (u.faction in TRAITS));
        const ratio = (u) => { const l = u.levels[u.levels.length - 1]; return (l.hp * (l.count || 1)) / Math.max(1, l.atk * (l.count || 1)); };
        const order = list.slice().sort((a, b) => ratio(a) - ratio(b) || (a.key < b.key ? -1 : 1));
        const shapeOf = {};
        order.forEach((u, i) => { shapeOf[u.key] = order.length > 1 ? i / (order.length - 1) : 0.5; });
        const out = {};
        list.slice().sort((a, b) => (a.key < b.key ? -1 : 1)).forEach(u => {
            const cost = COST[u.rarity], s = shapeOf[u.key], ranged = u.attack === "Ranged";
            const last = u.levels[u.levels.length - 1];
            const tank = s >= 0.66, hitter = s < 0.33;
            // its own ability if it has one (named, on its own countdown); if not, one that fits it
            const own = (u.abilityList || []).map(a => ({ a, kind: abilityKind(a) })).find(x => x.kind);
            const kind = own ? own.kind : tank ? "guard" : ranged ? "volley" : hitter ? "strike" : "blast";
            const name = own ? own.a.title : { guard: "Shield Up", volley: "Volley", strike: "Power Strike", blast: "Cleave" }[kind];
            out[u.key] = {
                key: u.key, name: u.name, type: u.type, img: u.img || null, rarity: u.rarity, cost,
                faction: u.faction, attack: ranged ? "Ranged" : "Melee",
                hp: Math.round(BASE_HP[cost] * (0.75 + 0.5 * s) * (ranged ? 0.85 : 1)),
                atk: Math.round(BASE_ATK[cost] * (1.25 - 0.5 * s) * (ranged ? 0.9 : 1)),
                def: Math.round(15 + 30 * s),
                range: ranged ? 3 : 1,
                aspd: ranged ? 0.75 : 0.8, // attacks a second
                splash: !!(last && last.splash),
                ability: { name, kind, cd: own ? cdOf(own.a) : 5, own: !!own },
                talent: talentOf(u)
            };
            out[u.key].role = classOf(out[u.key]);
        });
        /* 🎯 training dummies (🎯 Training Dummies): never in a shop, worth nothing sold. One for every faction + class
           ("dummyHumanAssassin": counts as one more 🧑 Human and one more 🥷 Assassin) — and the old one-bonus kind
           ("dummyHuman"), kept for a match that was already going when they changed (BUILD 7) */
        if (!(opts && opts.dummies === false)) {
            const dummy = (key, name, F, C) => ({ key, name, type: "dummy", img: null, rarity: "common", cost: 1, dummy: F || C, ...(F && C ? { pair: [F, C] } : {}),
                faction: F || "Dummy", role: C || "Dummy", attack: "Melee", hp: 520, atk: 8, def: 25, range: 1, aspd: 0.5, splash: false,
                ability: { name: "Brace", kind: "guard", cd: 10, own: false }, talent: null });
            Object.keys(TRAITS).forEach(t => { const fac = TRAITS[t].of === "faction"; out["dummy" + t] = dummy("dummy" + t, `${TRAITS[t].name} Dummy`, fac ? t : null, fac ? null : t); });
            DUMMY_F.forEach(F => DUMMY_C.forEach(C => { out[`dummy${F}${C}`] = dummy(`dummy${F}${C}`, `${TRAITS[F].name} ${TRAITS[C].name} Dummy`, F, C); }));
        }
        return out;
    }
    /* 🎁 what a finished match pays, by your place (the server pays it, api/games.js). Every match pays —
       no limit a day (2026-12-12) — but less as the day goes on: your first FULL_PAY matches a day (Singapore
       time) pay all of it, then each one PAY_STEP% less, down to PAY_FLOOR%. And your tier multiplies it
       (TIER_PAY: Bronze ×1 … Champion ×2), Casual or Ranked. Starting again mid-match counts as a match
       (it pays nothing). ✨ and 💗 are rounded; 🪙 and 🧰 rounded down.
       2026-12-30 (the user: "1 chest draw costs 500 stardust … are we really gonna make it so easy to get a chest draw … so
       just scale it well"): was 1st 🪙1 ✨250 🧰1, 2nd 🪙1 ✨150, 3rd ✨80 💗2, 4th ✨40 — some ✨1,000–5,000 and 3–11 🧰
       (✨500 each) a day; now about ✨150–600 a day, like 🏯 Gatekeepers', and no 🧰 for a match. */
    const REWARDS = { 1: { tokens: 1, stardust: 60 }, 2: { stardust: 40 }, 3: { stardust: 25, hearts: 1 }, 4: { stardust: 15 } }; // (4 players, 2026-12-19)
    const FULL_PAY = 3, PAY_STEP = 10, PAY_FLOOR = 20;
    const TIER_PAY = [100, 120, 140, 160, 180, 200]; // % — Bronze … Champion
    // the % a match pays, when `before` matches have been played today already (0: your first)
    const payPct = (before) => { const n = Math.max(0, Math.floor(Number(before) || 0)); return n < FULL_PAY ? 100 : Math.max(PAY_FLOOR, 100 - PAY_STEP * (n - FULL_PAY + 1)); };
    const tierPay = (tier) => TIER_PAY[Math.max(0, Math.min(TIER_PAY.length - 1, Math.floor(Number(tier) || 0)))];
    // what finishing in `place` pays: the `before`+1th match today, at `tier`
    function rewardFor(place, before, tier) {
        const base = { tokens: 0, stardust: 0, hearts: 0, draws: 0, ...(REWARDS[place] || {}) }, k = payPct(before) * tierPay(tier);
        return { tokens: Math.floor(base.tokens * k / 10000), stardust: Math.round(base.stardust * k / 10000), hearts: Math.round(base.hearts * k / 10000), draws: Math.floor(base.draws * k / 10000) };
    }
    // "🪙 2 · ✨ 250 · 🧰 1 chest draw"
    const rewardText = (r) => [r.tokens ? `🪙 ${r.tokens}` : "", r.stardust ? `✨ ${r.stardust}` : "", r.hearts ? `💗 ${r.hearts}` : "", r.draws ? `🧰 ${r.draws} chest draw${r.draws === 1 ? "" : "s"}` : "", r.tickets ? `🎟️ ${r.tickets} weekly giveaway ticket${r.tickets === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
    /* 🏆 trophies (2026-12-19 — were ranks with tiers and stars, 2026-12-11): a 🏆 trophy match moves your trophies
       by where you finish; a ⚔️ practice (Casual) one doesn't. The more you have, the sharper the bots (TIERS: their
       skill, and what a match pays — kept by trophy count, not shown as ranks). A season is a calendar month
       (Singapore time): a new one starts everyone at 0 trophies, and the 🛣️ Glory Road's rewards come back
       (anything you'd reached but not claimed is given to you as the season ends). `best`: the best TIERS step you
       reached this season (for the ⚔️ Climber achievement), `top`: the most trophies you had in it. */
    const RANK_POINTS = [40, 20, -10, -20]; // 1st … 4th, below 🏆 1,000 (then RANK_STEP: harder every 500)
    const RANK_HARD = 1000, RANK_EVERY = 500, RANK_STEP = 5;
    const TIERS = [
        { id: "bronze", name: "Bronze", icon: "🥉", at: 0, skill: 0.25 },
        { id: "silver", name: "Silver", icon: "🥈", at: 200, skill: 0.4 },
        { id: "gold", name: "Gold", icon: "🥇", at: 450, skill: 0.55 },
        { id: "platinum", name: "Platinum", icon: "💠", at: 750, skill: 0.7 },
        { id: "diamond", name: "Diamond", icon: "💎", at: 1100, skill: 0.82 },
        { id: "champion", name: "Champion", icon: "👑", at: 1500, skill: 0.92 }
    ];
    const RP_MAX = 99999;
    const rpOf = (v) => Math.max(0, Math.min(RP_MAX, Math.floor(Number(v) || 0)));
    const tierOf = (rp) => { let t = 0; TIERS.forEach((T, i) => { if (rpOf(rp) >= T.at) t = i; }); return t; };
    const seasonOf = (dayKey) => String(dayKey).slice(0, 7); // "2026-12-11" → "2026-12"
    // 🏆 what a place moves your trophies by, at `rp`: from 🏆 1,000, every 500 more, a win RANK_STEP less (never below half)
    // and a loss RANK_STEP more (never more than twice)
    const rankPoints = (place, rp) => {
        const base = RANK_POINTS[Math.max(1, Math.min(PLAYERS, Math.floor(place) || PLAYERS)) - 1], n = Math.max(0, Math.floor(Number(rp) || 0)), k = n < RANK_HARD ? 0 : 1 + Math.floor((n - RANK_HARD) / RANK_EVERY);
        return base > 0 ? Math.max(Math.ceil(base / 2), base - RANK_STEP * k) : Math.max(base * 2, base - RANK_STEP * k);
    };
    // your trophies (as saved), made sure of and made current for `season`; `ended`: the season that just ended (or null)
    function rankFor(saved, season) {
        const r = saved && typeof saved === "object" && typeof saved.season === "string" && /^\d{4}-\d{2}$/.test(saved.season) ? saved : null;
        if (!r) return { rank: { season, rp: 0, best: 0, top: 0, played: 0 }, ended: null };
        const rp = rpOf(r.rp), played = Math.max(0, Math.floor(Number(r.played) || 0)), best = Math.max(tierOf(rp), Math.min(TIERS.length - 1, Math.max(0, Math.floor(Number(r.best) || 0))));
        const top = Math.max(rp, rpOf(r.top));
        if (r.season >= season) return { rank: { season: r.season, rp, best, top, played }, ended: null }; // (this season — or a clock that's behind: left as it is)
        return { rank: { season, rp: 0, best: 0, top: 0, played: 0 }, ended: { season: r.season, best, top, rp, played } };
    }
    // after a trophy match, finished in `place`
    function rankAfter(rank, place) {
        const rp = rpOf(rank.rp + rankPoints(place, rank.rp));
        return { season: rank.season, rp, best: Math.max(rank.best, tierOf(rp)), top: Math.max(rpOf(rank.top), rp), played: rank.played + 1 };
    }
    // the bots' skill for a trophy match at this many trophies
    const rankSkill = (rp) => TIERS[tierOf(rp)].skill;

    /* 🛣️ the Glory Road: a reward at each trophy count, claimed once a season (the road comes back with a new one).
       A reward: 🎖️ medals, ✨, 💗, 🪙 (site currencies, paid to your wallet), a chest (opened at once) or a 👑 commander
       (one you have already: CMD_DUPE of its shards instead). */
    const ROAD = [
        { at: 25, r: { medals: 100 } }, { at: 50, r: { chest: "crate" } }, { at: 100, r: { stardust: 150 } }, { at: 125, r: { cmd: "tobb" } }, { at: 150, r: { medals: 150 } },
        { at: 200, r: { cmd: "veyla" } }, { at: 250, r: { chest: "crate" } }, { at: 300, r: { hearts: 5 } }, { at: 350, r: { medals: 200 } },
        { at: 400, r: { chest: "war" } }, { at: 450, r: { cmd: "brannoc" } }, { at: 500, r: { tokens: 1 } }, { at: 575, r: { medals: 300 } }, { at: 625, r: { cmd: "hild" } },
        { at: 650, r: { stardust: 300 } }, { at: 725, r: { chest: "war" } }, { at: 800, r: { cmd: "kazrek" } }, { at: 900, r: { medals: 400 } }, { at: 950, r: { cmd: "pyra" } },
        { at: 1000, r: { tokens: 2 } }, { at: 1100, r: { chest: "royal" } }, { at: 1200, r: { cmd: "abbess" } }, { at: 1300, r: { medals: 600 } }, { at: 1350, r: { cmd: "orin" } },
        { at: 1400, r: { stardust: 500 } }, { at: 1500, r: { cmd: "ilun" } }, { at: 1650, r: { chest: "royal" } }, { at: 1800, r: { tokens: 3 } }, { at: 1900, r: { cmd: "twins" } },
        { at: 2000, r: { chest: "royal", medals: 1000 } }
    ];
    /* 💎 rarities (2026-12-29): what a chest can drop — a 📦 crate Common and Rare commanders, a 🗃️ war chest up to Epic, a
       💎 royal chest any. (A commander's power doesn't come from its rarity: it's how often chests drop it.) */
    const RARITIES = {
        common: { icon: "⚪", name: "Common", col: "#c8d0e0" },
        rare: { icon: "🔵", name: "Rare", col: "#4aa8ff" },
        epic: { icon: "🟣", name: "Epic", col: "#b46bff" },
        legendary: { icon: "🟡", name: "Legendary", col: "#ffc83a" }
    };
    const RARITY_KEYS = Object.keys(RARITIES);
    const CMD_RARITY = {
        rowan: "common", elowen: "common", tobb: "common", wick: "common", bess: "common", amsel: "common",
        veyla: "rare", brannoc: "rare", hild: "rare", durra: "rare", oswin: "rare", nyx: "rare", sefa: "rare", brakka: "rare",
        kazrek: "epic", abbess: "epic", pyra: "epic", orin: "epic", maelis: "epic", morth: "epic", zeph: "epic", thessaly: "epic", cass: "epic",
        ilun: "legendary", isra: "legendary", pell: "legendary", twins: "legendary", gerrit: "legendary", vane: "legendary"
    };
    const rarityOf = (k) => (Object.prototype.hasOwnProperty.call(CMD_RARITY, k) ? CMD_RARITY[k] : "common");
    /* 📦 chests (opened at once): 🎖️ medals (lo–hi), ⚜️ Crests (cr: lo–hi), shards for `picks` of your commanders (split
       between them — a commander at the top level gets none: SHARD_CRESTS ⚜️ each instead), and newPct% a 👑 commander:
       its rarity from `odds` (% of that newPct), then one of that rarity you don't have — you've got them all: CMD_DUPE of
       one's shards. (The 📊 drop rates in the 🏪 shop are these numbers.) */
    const CHESTS = {
        crate: { icon: "📦", name: "Supply Crate", lo: 40, hi: 80, cr: [1, 3], shards: 6, picks: 1, newPct: 3, odds: { common: 68, rare: 27, epic: 4, legendary: 1 } },
        war: { icon: "🗃️", name: "War Chest", lo: 100, hi: 180, cr: [3, 6], shards: 15, picks: 2, newPct: 10, odds: { common: 42, rare: 34, epic: 20, legendary: 4 } },
        royal: { icon: "💎", name: "Royal Chest", lo: 250, hi: 400, cr: [8, 14], shards: 40, picks: 3, newPct: 30, odds: { common: 20, rare: 35, epic: 30, legendary: 15 } },
        legend: { icon: "👑", name: "Legend Chest", lo: 500, hi: 800, cr: [15, 25], shards: 70, picks: 3, newPct: 60, odds: { rare: 15, epic: 45, legendary: 40 } }
    };
    /* (2026-12-30, the user: "how do they get legendary heroes? can u add a small drop rate for those also … u can consider adding
       more chests that give higher rarity stuff for higher cost"): a 🟡 Legendary in every chest now (📦 1%, 🗃️ 4% of a new
       commander — was none), and 👑 the Legend Chest: no Commons, 40% Legendary, a new commander 60% of the time — only from
       the 🏪 shop (⚜️, once a day), with 💎 the Royal Chest beside it */
    /* 🍀 a little luck in every chest (2026-12-29, the user: "include the weekly giveaway ticket as random prizes with a
       small drop rate … where we have a small random chance of getting this thing as well as tokens, chest, hearts"):
       each its own roll — [what, how many, % chance]: 🎟️ a weekly giveaway ticket, 🪙 tokens, 💗 hearts, 🧰 a free draw
       of the site's chest — paid to your account like the rest. 🧰 a tenth as often as it was (2026-12-30): a draw is ✨500,
       50 🪙' worth, so it's much rarer than 🪙 */
    const CHEST_LUCK = { // (✨ Stardust too, 2026-12-30 — rolled last, so the rest rolls as it did)
        crate: [["tickets", 1, 1], ["tokens", 1, 3], ["hearts", 1, 3], ["draws", 1, 0.1], ["stardust", 50, 10]],
        war: [["tickets", 1, 2], ["tokens", 2, 4], ["hearts", 2, 4], ["draws", 1, 0.2], ["stardust", 120, 12]],
        royal: [["tickets", 1, 5], ["tokens", 3, 6], ["hearts", 3, 6], ["draws", 1, 0.4], ["stardust", 300, 15]],
        legend: [["tickets", 1, 8], ["tokens", 5, 8], ["hearts", 5, 8], ["draws", 1, 1], ["stardust", 600, 20]]
    };
    const LUCK_ICON = { tickets: "🎟️", tokens: "🪙", hearts: "💗", draws: "🧰", stardust: "✨" };
    function chestLuck(kind, r, got) {
        (CHEST_LUCK[kind] || []).forEach(([k, n, pct]) => { if (r() * 100 < pct) { got[k] = (got[k] || 0) + n; (got.luck = got.luck || []).push({ k, n, chest: kind }); } });
    }
    // a rarity from a chest's odds (x: 0–1)
    const rollRarity = (odds, x) => { let w = x * 100; for (const k of RARITY_KEYS) { if (!odds[k]) continue; if (w < odds[k]) return k; w -= odds[k]; } return RARITY_KEYS.filter(k => odds[k]).pop(); };
    /* 🎖️ medals a match pays, by your place (less after the day's first FULL_PAY, like the rest: payPct); and a chest
       for every match played to its end (2026-12-29, was 1st or 2nd only): 🗃️ for 1st, 📦 for the rest — the day's first
       CHESTS_A_DAY of them (after those, the medals and trophies still come) */
    const MEDALS = { 1: 60, 2: 40, 3: 20, 4: 10 };
    const CHESTS_A_DAY = 4;
    const medalsFor = (place, before) => Math.round((MEDALS[place] || 0) * payPct(before) / 100);
    const chestFor = (place, chestsToday) => (Math.max(0, Math.floor(Number(chestsToday) || 0)) >= CHESTS_A_DAY || !(place >= 1 && place <= PLAYERS) ? null : place === 1 ? "war" : "crate");
    const MEDALS_MAX = 9999999, CRESTS_MAX = 999999, SHARD_CRESTS = 1;
    const int0 = (v, max) => Math.max(0, Math.min(max || 999999999, Math.floor(Number(v) || 0)));
    /* 🏅 what your matches have added up to (for the achievements): pl matches played to the end, wn won (1st), mg merges,
       s3 ★3s made, ch chests opened (any: from matches, quests, the road, the shop), top your most 🏆 trophies ever, cp: { k:
       matches played to the end with that 👑 commander } */
    const STAT_KEYS = ["pl", "wn", "mg", "s3", "ch", "top"];
    function statsOf(s) {
        const x = s && typeof s === "object" ? s : {}, cp = {}, raw = x.cp && typeof x.cp === "object" ? x.cp : {};
        CMD_KEYS.forEach(k => { const n = int0(raw[k]); if (n) cp[k] = n; });
        const out = { cp }; STAT_KEYS.forEach(k => { out[k] = int0(x[k]); });
        return out;
    }
    /* your Warband collection, as saved (warbandPlayers): { medals, crests, cmds: { k: { lv, sh } }, pick, road: { season,
       got: [at…] }, skins: { k: [skin…] }, wear: { k: skin }, st (statsOf), ach: { id: tiers claimed }, shop: { day, b: [deal…] } },
       made sure of — you always have CMD_START; the commander you picked, if it's yours (or the first you have) */
    function metaOf(saved) {
        const s = saved && typeof saved === "object" ? saved : {}, cmds = {};
        const raw = s.cmds && typeof s.cmds === "object" ? s.cmds : {};
        CMD_KEYS.forEach(k => {
            const c = raw[k];
            if (c && typeof c === "object") cmds[k] = { lv: cmdLevel(c.lv), sh: Math.max(0, Math.min(999999, Math.floor(Number(c.sh) || 0))) };
            else if (CMD_START.includes(k)) cmds[k] = { lv: 1, sh: 0 };
        });
        const pick = typeof s.pick === "string" && cmds[s.pick] ? s.pick : CMD_KEYS.find(k => cmds[k]);
        const road = s.road && typeof s.road === "object" && typeof s.road.season === "string" && Array.isArray(s.road.got) ? { season: s.road.season, got: s.road.got.filter(a => roadFor(s.road.season).some(x => x.at === a)) } : { season: "", got: [] };
        // 🎨 the skins you have (each once, for a commander that's yours) and the one each wears
        const skins = {}, wear = {}, rs = s.skins && typeof s.skins === "object" ? s.skins : {}, rw = s.wear && typeof s.wear === "object" ? s.wear : {};
        Object.keys(cmds).forEach(k => { const L = Array.isArray(rs[k]) ? [...new Set(rs[k].filter(x => typeof x === "string" && Object.prototype.hasOwnProperty.call(SKINS, x)))] : []; if (L.length) { skins[k] = L; if (L.includes(rw[k])) wear[k] = rw[k]; } });
        const ach = {}, ra = s.ach && typeof s.ach === "object" ? s.ach : {};
        Object.keys(ra).forEach(id => { const A = achDef(id), n = int0(ra[id]); if (A && n) ach[id] = Math.min(n, A.tiers.length); });
        const shop = s.shop && typeof s.shop === "object" && typeof s.shop.day === "string" && Array.isArray(s.shop.b) ? { day: s.shop.day.slice(0, 10), b: [...new Set(s.shop.b.filter(x => typeof x === "string" && DEAL_IDS.includes(x)))] } : { day: "", b: [] };
        return { medals: Math.max(0, Math.min(MEDALS_MAX, Math.floor(Number(s.medals) || 0))), crests: int0(s.crests, CRESTS_MAX), cmds, pick, road, skins, wear, st: statsOf(s.st), ach, shop };
    }
    // the road this season: what's reached and claimed — reached by the trophies you have NOW (2026-12-29, the user: a
    // stop below your best but above where you are isn't yours to claim — win the trophies back; was: your best this season)
    function roadOf(meta, rank) {
        const got = meta.road.season === rank.season ? meta.road.got : [], now = rpOf(rank.rp);
        return roadFor(rank.season).map(x => ({ at: x.at, r: x.r, reached: now >= x.at, got: got.includes(x.at) })); // (📅 the season's road)
    }
    const roadReady = (meta, rank) => roadOf(meta, rank).filter(x => x.reached && !x.got).map(x => x.at);
    // ⚜️ Crests in
    function addCrests(meta, n, got) { meta.crests = Math.min(CRESTS_MAX, (meta.crests || 0) + n); got.crests = (got.crests || 0) + n; }
    // shards for a commander you have (at the top level: ⚜️ SHARD_CRESTS each instead — 2026-12-29, were 🎖️ 5)
    function addShards(meta, k, n, got) {
        const c = meta.cmds[k];
        if (!c || c.lv >= CMD_MAX) { addCrests(meta, n * SHARD_CRESTS, got); return; }
        c.sh += n; got.shards[k] = (got.shards[k] || 0) + n;
    }
    // a commander as a reward: yours now — or, already yours, CMD_DUPE of its shards
    function addCmd(meta, k, got) {
        if (meta.cmds[k]) { addShards(meta, k, CMD_DUPE, got); return; }
        meta.cmds[k] = { lv: 1, sh: 0 }; got.cmds.push(k);
    }
    // a chest opened (r: random 0–1, from the server's secret)
    function openChest(meta, kind, r, got, noLuck) {
        const C = CHESTS[kind]; if (!C) return;
        const m = C.lo + Math.floor(r() * (C.hi - C.lo + 1));
        meta.medals = Math.min(MEDALS_MAX, meta.medals + m); got.medals += m;
        // 👑 newPct%: its rarity from the chest's odds, then one of that rarity you don't have (all of them yours: one's shards)
        if (r() * 100 < C.newPct) { const ra = rollRarity(C.odds, r()), of = CMD_KEYS.filter(k => rarityOf(k) === ra), locked = of.filter(k => !meta.cmds[k]); addCmd(meta, pick(r, locked.length ? locked : of), got); }
        const mine = CMD_KEYS.filter(k => meta.cmds[k] && meta.cmds[k].lv < CMD_MAX), n = Math.min(C.picks, mine.length);
        if (!n) addShards(meta, null, C.shards, got);
        else {
            const chosen = shuffle(r, mine).slice(0, n), each = Math.floor(C.shards / n);
            chosen.forEach((k, i) => addShards(meta, k, each + (i < C.shards - each * n ? 1 : 0), got));
        }
        addCrests(meta, C.cr[0] + Math.floor(r() * (C.cr[1] - C.cr[0] + 1)), got);
        if (meta.st) meta.st.ch++; // (🏅 Treasure Hunter)
        got.chests.push(kind);
        if (!noLuck) chestLuck(kind, r, got); // 🍀 (last, so the rest of the chest rolls as it always did)
    }
    /* a reward given: into your collection (🎖️, ⚜️, 👑, chests) — and what goes to the site: { tokens, stardust, hearts,
       draws, tickets (🎟️ in the weekly giveaway), items (🎒 the site's items, by id) } */
    const newGot = () => ({ medals: 0, crests: 0, shards: {}, cmds: [], chests: [], tokens: 0, stardust: 0, hearts: 0, draws: 0, tickets: 0, items: [] });
    function grant(meta, reward, r, got) {
        got = got || newGot();
        const x = reward || {};
        if (x.medals) { meta.medals = Math.min(MEDALS_MAX, meta.medals + x.medals); got.medals += x.medals; }
        if (x.crests) addCrests(meta, x.crests, got);
        ["tokens", "stardust", "hearts", "draws", "tickets"].forEach(k => { if (x[k]) got[k] = (got[k] || 0) + x[k]; });
        if (x.item && SITE_ITEMS[x.item]) (got.items = got.items || []).push(x.item);
        if (x.cmd && COMMANDERS[x.cmd]) addCmd(meta, x.cmd, got);
        if (x.shards && meta.cmds[x.shards.k]) addShards(meta, x.shards.k, x.shards.n, got);
        if (x.chest) openChest(meta, x.chest, r, got);
        return got;
    }
    // 🛣️ claiming road rewards (`ats`: the trophy counts; ones not reached, or claimed already, are skipped)
    function claimRoad(meta, rank, ats, r, got) {
        got = got || newGot();
        if (meta.road.season !== rank.season) meta.road = { season: rank.season, got: [] };
        const ready = new Set(roadReady(meta, rank));
        roadFor(rank.season).forEach(x => { if (ats.includes(x.at) && ready.has(x.at)) { grant(meta, x.r, r, got); meta.road.got.push(x.at); } });
        return got;
    }
    /* ---------------- 📜 daily and weekly quests (2026-12-29, like Gatekeepers' missions) ----------------
       5 a day (the first always ⚔️ play 3) and 5 a week, the same for everyone (from the day's / week's key), counted
       as each match is played to its end (⚔️ practice too — a forfeit doesn't count) and as a commander levels up. Each
       pays when it's claimed; all 5 claimed: a chest more. Kept on the player as q: { d: { key, p, c, all }, w: … } */
    const QUESTS = {
        play: { icon: "⚔️", text: (n) => (n === 1 ? "Play a match to the end" : `Play ${n} matches to the end`) },
        top2: { icon: "🥈", text: (n) => (n === 1 ? "Finish 1st or 2nd" : `Finish 1st or 2nd ${n} times`) },
        win: { icon: "🏆", text: (n) => (n === 1 ? "Win a match (1st)" : `Win ${n} matches (1st)`) },
        fights: { icon: "🗡️", text: (n) => `Win ${n} fights` },
        merge: { icon: "⭐", text: (n) => `Merge units ${n} times` },
        star3: { icon: "🌟", text: (n) => (n === 1 ? "Make a ★3 unit" : `Make ${n} ★3 units`) },
        sell: { icon: "💰", text: (n) => `Sell ${n} units` },
        level: { icon: "⬆️", text: (n) => `Level up ${n} times in matches` },
        ranked: { icon: "🏆", text: (n) => (n === 1 ? "Play a trophy match" : `Play ${n} trophy matches`) },
        chest: { icon: "📦", text: (n) => (n === 1 ? "Win a chest in a match" : `Win ${n} chests in matches`) },
        cmdup: { icon: "👑", text: (n) => (n === 1 ? "Level up a commander" : `Level up commanders ${n} times`) }
    };
    const QUEST_COUNT = 5;
    const QUEST_DAILY_FIRST = ["play", 3];
    const QUEST_DAILY = [["top2", 2], ["win", 1], ["fights", 8], ["merge", 6], ["star3", 1], ["sell", 5], ["level", 12], ["ranked", 2], ["chest", 1]];
    const QUEST_WEEKLY = [["play", 15], ["top2", 8], ["win", 4], ["fights", 45], ["merge", 35], ["star3", 4], ["sell", 30], ["level", 70], ["ranked", 10], ["chest", 6], ["cmdup", 2]];
    // 🎁 what they pay: Warband's own (🎖️, chests — opened as they're claimed) and the site's (🪙 ✨ 💗)
    const QUEST_PAY = { d: { medals: 40, stardust: 20 }, w: { medals: 150, chest: "crate" } };
    const QUEST_ALL = { d: { chest: "war", tokens: 1, stardust: 50, crests: 5 }, w: { chest: "royal", tokens: 4, stardust: 200, hearts: 3, crests: 25 } }; // (⚜️ 2026-12-29)
    // the week a day's in, from its Monday: "2026-12-29" → "2026-12-28"
    function weekOf(dayKey) { const d = new Date(String(dayKey).slice(0, 10) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
    // the day's (or the week's) quests: [{ k, n }] × 5
    function questsFor(kind, key) {
        const r = rng("wbq:" + kind + ":" + key), pool = (kind === "w" ? QUEST_WEEKLY : QUEST_DAILY).slice(), out = kind === "w" ? [] : [QUEST_DAILY_FIRST];
        while (out.length < QUEST_COUNT && pool.length) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
        return out.map(([k, n]) => ({ k, n }));
    }
    const blankQuest = (key) => ({ key, p: [0, 0, 0, 0, 0], c: [false, false, false, false, false], all: false });
    function cleanQuest(q) {
        if (!q || typeof q !== "object" || typeof q.key !== "string") return null;
        const five = (a, f) => [0, 1, 2, 3, 4].map(i => f(Array.isArray(a) ? a[i] : null));
        return { key: q.key.slice(0, 10), p: five(q.p, x => Math.max(0, Math.floor(Number(x) || 0))), c: five(q.c, x => x === true), all: q.all === true };
    }
    // your quests as of this day: a new day (or week) starts its own, from nothing
    function questsOf(q, dayKey) {
        const d = String(dayKey).slice(0, 10), w = weekOf(d), src = q && typeof q === "object" ? q : {};
        const D = cleanQuest(src.d), Wk = cleanQuest(src.w);
        return { d: D && D.key === d ? D : blankQuest(d), w: Wk && Wk.key === w ? Wk : blankQuest(w) };
    }
    // done `n` more times: progress on every quest that counts it (the ones it finished: listed)
    function bumpQuests(q, counts) {
        const done = [];
        ["d", "w"].forEach(kind => {
            const Q = q[kind];
            questsFor(kind, Q.key).forEach((m, i) => {
                const n = Math.max(0, Math.floor(Number(counts[m.k]) || 0));
                if (!n || Q.p[i] >= m.n) return;
                Q.p[i] = Math.min(m.n, Q.p[i] + n);
                if (Q.p[i] >= m.n) done.push({ kind, i, k: m.k, n: m.n });
            });
        });
        return done;
    }
    // what a match played to its end counts, for you (player 0): its place, fights won, merges, ★3s, sales, levels…
    function questCounts(st, extra) {
        const me = st.players[0], x = extra || {};
        const fights = (st.log || []).reduce((t, L) => t + L.results.filter(f => !f.camp && ((f.a === 0 && f.winner === 0) || (f.b === 0 && f.winner === 1))).length, 0);
        return { play: 1, top2: me.place <= 2 ? 1 : 0, win: me.place === 1 ? 1 : 0, fights, merge: me.mg || 0, star3: me.m3 || 0, sell: me.sd || 0, level: Math.max(0, me.level - START_LEVEL), ranked: x.ranked ? 1 : 0, chest: x.chest ? 1 : 0 };
    }
    // 🎁 claim one (i: 0–4), or "all": the chest for all 5 — each once; adds to meta (🎖️, chests opened) and lists the site's
    function claimQuest(meta, q, kind, i, r, got) {
        if (kind !== "d" && kind !== "w") throw new Error("No such quest.");
        const Q = q[kind], list = questsFor(kind, Q.key);
        if (i === "all") {
            if (Q.all) throw new Error("You've opened it already.");
            if (!Q.c.every(Boolean)) throw new Error(`Claim all ${QUEST_COUNT} quests first.`);
            Q.all = true;
            return grant(meta, QUEST_ALL[kind], r, got);
        }
        if (!(Number.isInteger(i) && i >= 0 && i < list.length)) throw new Error("No such quest.");
        if (Q.c[i]) throw new Error("You've claimed it already.");
        if (Q.p[i] < list[i].n) throw new Error("Not done yet.");
        Q.c[i] = true;
        return grant(meta, QUEST_PAY[kind], r, got);
    }
    // how many are ready to claim (the 🔴 on 📜)
    const questsReady = (q) => ["d", "w"].reduce((t, kind) => { const Q = q[kind], list = questsFor(kind, Q.key); return t + list.filter((m, i) => !Q.c[i] && Q.p[i] >= m.n).length + (!Q.all && Q.c.every(Boolean) ? 1 : 0); }, 0);

    /* ---------------- 🏅 achievements (2026-12-29, the user: "play with X X times"… paying "outside of game stuff like
       tokens, or extra chances in draws, or equipments/items") ----------------
       Counted from your matches played to the end (⚔️ practice too) — each has tiers, each tier claimed once, paying the
       site's: 🪙 tokens, 🎟️ tickets in the weekly giveaway, ✨ 💗 🧰, or one of the site's 🎒 items (one you have already:
       its ✨ Stardust instead, as a chest's duplicate) — and ⚜️ Crests. 👑 A mastery for every commander: matches with it. */
    // (2026-12-30, the user: "remove those 200, 300 etc from warband … i dont think that many people has played that many games,
    // so i think u can scrap those items" — the 🎩 Top Hat (400 matches), 🎟️ Golden Ticket (200 wins) and 🪙 Jackpot Medallion
    // (every commander) tiers are gone: no weekly giveaway ticket items from Warband (never live, so nobody had them))
    const SITE_ITEMS = { clover: { icon: "🍀", name: "Clover Hairpin" } }; // the site items a tier may give (progress-core.js ITEMS) — none does since 2026-12-30; kept for later ones
    const ACHS = [
        { id: "play", icon: "⚔️", name: "Veteran", stat: "pl", text: (n) => `Play ${n} matches to the end`, tiers: [[10, { tokens: 1 }], [50, { tickets: 1 }], [150, { tokens: 3 }]] }, // 1,000 dropped 2026-12-30 (too far off)
        { id: "win", icon: "🏆", name: "Conqueror", stat: "wn", text: (n) => `Win ${n} matches (1st)`, tiers: [[5, { stardust: 100 }], [25, { tokens: 2 }], [75, { tickets: 2 }]] },
        { id: "merge", icon: "⭐", name: "Merger", stat: "mg", text: (n) => `Merge units ${n} times`, tiers: [[50, { stardust: 150 }], [250, { draws: 1 }]] }, // 1,000 → 🍀 dropped 2026-12-30 (too far off)
        { id: "star3", icon: "🌟", name: "Star Maker", stat: "s3", text: (n) => `Make ${n} ★3 units`, tiers: [[3, { hearts: 3 }], [15, { draws: 1 }], [50, { tokens: 3 }]] },
        { id: "chests", icon: "📦", name: "Treasure Hunter", stat: "ch", text: (n) => `Open ${n} chests`, tiers: [[10, { crests: 20 }], [50, { tickets: 1 }], [200, { tokens: 5 }]] },
        { id: "collect", icon: "👑", name: "Collector", stat: "own", text: (n) => (n >= CMD_KEYS.length ? `Have every commander (${n})` : `Have ${n} commanders`), tiers: [[5, { crests: 30 }], [10, { tokens: 2 }], [20, { tickets: 2 }]] },
        { id: "summit", icon: "🏔️", name: "Summit", stat: "top", text: (n) => `Reach 🏆 ${n} trophies`, tiers: [[300, { tickets: 1 }], [1000, { tokens: 3 }], [2000, { tokens: 5, tickets: 2 }]] }
    ];
    const MASTERY = [[5, { crests: 10 }], [20, { crests: 25, stardust: 100 }], [50, { tokens: 1, tickets: 1 }]];
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    // an achievement by its id ("play"… or "m:rowan": 👑 a commander's mastery)
    function achDef(id) {
        if (typeof id !== "string") return null;
        if (id.startsWith("m:")) { const k = id.slice(2); return hasOwn(COMMANDERS, k) ? { id, k, icon: COMMANDERS[k].icon, name: `${COMMANDERS[k].name}'s mastery`, stat: "cp", text: (n) => `Play ${n} matches to the end with ${COMMANDERS[k].name}`, tiers: MASTERY } : null; }
        return ACHS.find(a => a.id === id) || null;
    }
    const ACH_IDS = [...ACHS.map(a => a.id), ...CMD_KEYS.map(k => "m:" + k)];
    const achCount = (meta, A) => (A.stat === "cp" ? meta.st.cp[A.k] || 0 : A.stat === "own" ? Object.keys(meta.cmds).length : meta.st[A.stat] || 0);
    // every achievement: how far you are (n), tiers claimed (got), the next tier ([at, reward]) and whether it's ready
    const achList = (meta) => ACH_IDS.map(id => { const A = achDef(id), got = meta.ach[id] || 0, next = A.tiers[got] || null, n = achCount(meta, A); return { id, A, n, got, next, ready: !!next && n >= next[0] }; });
    const achReady = (meta) => achList(meta).filter(x => x.ready).length;
    // 🏅 how many tiers you've claimed, all told (the 🥇 Leaders' 🏅 board) — and how many there are
    const achScore = (meta) => ACH_IDS.reduce((t, id) => t + Math.max(0, Math.min(achDef(id).tiers.length, Math.floor(Number(meta && meta.ach && meta.ach[id]) || 0))), 0);
    const ACH_MAX = ACH_IDS.reduce((t, id) => t + achDef(id).tiers.length, 0);
    // 🎁 claim an achievement's next tier ("all": every one that's ready, each as far as it's reached)
    function claimAch(meta, id, r, got) {
        got = got || newGot();
        if (id === "all") {
            let n = 0;
            for (let guard = 0; guard < 400; guard++) { const x = achList(meta).find(y => y.ready); if (!x) break; meta.ach[x.id] = x.got + 1; grant(meta, x.next[1], r, got); n++; }
            if (!n) throw new Error("Nothing to claim yet.");
            return got;
        }
        const A = achDef(id); if (!A) throw new Error("No such achievement.");
        const have = meta.ach[id] || 0, T = A.tiers[have];
        if (!T) throw new Error("You've claimed all of it.");
        if (achCount(meta, A) < T[0]) throw new Error("Not reached yet.");
        meta.ach[id] = have + 1;
        return grant(meta, T[1], r, got);
    }
    // 🏅 a match played to its end, added up (place, merges, ★3s, its commander; rp: 🏆 your trophies after it, a trophy match)
    function statsAfter(meta, st, rp) {
        const S = meta.st, me = st.players[0], cap = (v) => Math.min(999999999, v);
        S.pl = cap(S.pl + 1); if (me.place === 1) S.wn = cap(S.wn + 1);
        S.mg = cap(S.mg + (me.mg || 0)); S.s3 = cap(S.s3 + (me.m3 || 0));
        if (me.cmd && hasOwn(COMMANDERS, me.cmd.k)) S.cp[me.cmd.k] = cap((S.cp[me.cmd.k] || 0) + 1);
        if (rp != null) S.top = Math.max(S.top, rpOf(rp));
        return S;
    }

    /* ---------------- 🏪 the shop (2026-12-29): ⚜️ Crests for what you pick, and 🗓️ today's deals ----------------
       ⚜️ for the commander YOU want: SHOP_SHARDS of its shards, or the commander itself, by its rarity; a 🎨 skin. Today's
       deals (the same for everyone each day — the shards and the skin from your own commanders): a free 🎁 gift, shards
       for 🎖️ medals, a 📦 crate for 🎖️, a 🗃️ war chest for ⚜️, a skin of the day SKIN_OFF% off — each once a day. */
    const SHOP_SHARDS = 10;
    const SHOP_PRICE = { common: { sh: 25, cmd: 200 }, rare: { sh: 40, cmd: 350 }, epic: { sh: 60, cmd: 500 }, legendary: { sh: 90, cmd: 800 } }; // (⚜️)
    const SKIN_OFF = 30;
    const DEALS = [
        { id: "gift", icon: "🎁", name: "Daily gift", cost: null, r: { medals: 30, crests: 2 } },
        { id: "shards", icon: "🧩", name: "Commander shards", cost: { medals: 150 }, n: SHOP_SHARDS },
        { id: "crate", icon: "📦", name: "Supply Crate", cost: { medals: 300 }, r: { chest: "crate" } },
        { id: "war", icon: "🗃️", name: "War Chest", cost: { crests: 30 }, r: { chest: "war" } },
        { id: "royal", icon: "💎", name: "Royal Chest", cost: { crests: 90 }, r: { chest: "royal" } },
        { id: "legend", icon: "👑", name: "Legend Chest", cost: { crests: 300 }, r: { chest: "legend" } },
        { id: "skin", icon: "🎨", name: "Skin of the day", off: SKIN_OFF }
    ];
    const DEAL_IDS = DEALS.map(d => d.id);
    const skinPrice = (s, off) => Math.round(SKINS[s].cost * (100 - (off || 0)) / 100);
    const hasSkin = (meta, k, s) => !!(meta.skins[k] && meta.skins[k].includes(s));
    // today's deals, for you: [{ id, icon, name, cost, r, k (the commander), s (the skin), bought, gone (nothing to sell you) }]
    function shopDeals(meta, dayKey) {
        const r = rng("wbshop:" + String(dayKey).slice(0, 10)), r1 = r(), r2 = r(), r3 = r();
        const bought = meta.shop.day === String(dayKey).slice(0, 10) ? meta.shop.b : [];
        const mine = CMD_KEYS.filter(k => meta.cmds[k]), below = mine.filter(k => meta.cmds[k].lv < CMD_MAX);
        return DEALS.map(D => {
            const x = { id: D.id, icon: D.icon, name: D.name, cost: D.cost ? { ...D.cost } : null, r: D.r ? { ...D.r } : null, bought: bought.includes(D.id), gone: false };
            if (D.id === "shards") { const k = below[Math.floor(r1 * below.length)]; if (k) { x.k = k; x.r = { shards: { k, n: D.n } }; } else x.gone = true; }
            if (D.id === "skin") {
                const k = mine[Math.floor(r2 * mine.length)], start = Math.floor(r3 * SKIN_KEYS.length);
                const s = k ? [0, 1, 2, 3, 4].map(i => SKIN_KEYS[(start + i) % SKIN_KEYS.length]).find(y => !hasSkin(meta, k, y)) : null;
                if (k && s) { x.k = k; x.s = s; x.cost = { crests: skinPrice(s, D.off) }; x.was = SKINS[s].cost; } else x.gone = true;
            }
            return x;
        });
    }
    const shopGiftReady = (meta, dayKey) => !(meta.shop.day === String(dayKey).slice(0, 10) && meta.shop.b.includes("gift"));
    // pay for it (throws if you can't): { medals } or { crests }
    function payShop(meta, cost) {
        if (!cost) return;
        if (cost.medals && meta.medals < cost.medals) throw new Error(`It costs 🎖️ ${cost.medals} medals (you have ${meta.medals}).`);
        if (cost.crests && meta.crests < cost.crests) throw new Error(`It costs ⚜️ ${cost.crests} Crests (you have ${meta.crests}).`);
        if (cost.medals) meta.medals -= cost.medals;
        if (cost.crests) meta.crests -= cost.crests;
    }
    const giveSkin = (meta, k, s) => { (meta.skins[k] = meta.skins[k] || []).push(s); meta.wear[k] = s; }; // (it's worn straight away)
    /* 🛒 a buy: { deal: id } (today's), { shards: k } / { cmd: k } (⚜️, by its rarity), { skin: k, s } (⚜️) — what you got
       (got.skin: [k, s] for a skin) */
    function shopBuy(meta, req, dayKey, r, got) {
        got = got || newGot();
        const q = req || {}, day = String(dayKey).slice(0, 10);
        if (typeof q.deal === "string") {
            const D = shopDeals(meta, day).find(x => x.id === q.deal);
            if (!D) throw new Error("No such deal.");
            if (D.bought) throw new Error("You've had that one today — new deals tomorrow.");
            if (D.gone) throw new Error("Nothing to sell you there today.");
            payShop(meta, D.cost);
            if (meta.shop.day !== day) meta.shop = { day, b: [] };
            meta.shop.b.push(D.id);
            if (D.id === "skin") { giveSkin(meta, D.k, D.s); got.skin = [D.k, D.s]; return got; }
            return grant(meta, D.r, r, got);
        }
        const k = q.shards || q.cmd || q.skin;
        if (typeof k !== "string" || !hasOwn(COMMANDERS, k)) throw new Error("Which commander?");
        const P = SHOP_PRICE[rarityOf(k)];
        if (q.shards) {
            if (!meta.cmds[k]) throw new Error("Get the commander first — then its shards.");
            if (meta.cmds[k].lv >= CMD_MAX) throw new Error("It's at the top level.");
            payShop(meta, { crests: P.sh }); addShards(meta, k, SHOP_SHARDS, got); return got;
        }
        if (q.cmd) {
            if (meta.cmds[k]) throw new Error("It's yours already.");
            payShop(meta, { crests: P.cmd }); addCmd(meta, k, got); return got;
        }
        if (typeof q.s !== "string" || !hasOwn(SKINS, q.s)) throw new Error("Which skin?");
        if (!meta.cmds[k]) throw new Error("Get the commander first — then its skins.");
        if (hasSkin(meta, k, q.s)) throw new Error("You have that skin already.");
        payShop(meta, { crests: SKINS[q.s].cost }); giveSkin(meta, k, q.s); got.skin = [k, q.s]; return got;
    }
    // 🎨 put a skin on (s: one you have) — or take it off (s: null): the commander's own look
    function wearSkin(meta, k, s) {
        if (typeof k !== "string" || !meta.cmds[k]) throw new Error("You don't have that commander yet.");
        if (s == null || s === "") { delete meta.wear[k]; return null; }
        if (!hasSkin(meta, k, s)) throw new Error("You don't have that skin.");
        meta.wear[k] = s; return s;
    }
    // 👑 your commander for a match, as you lead with it: { k, lv, sk } (its skin, if it wears one)
    const myCmdFor = (meta, k) => (meta.cmds[k] ? { k, lv: meta.cmds[k].lv, ...(meta.wear[k] ? { sk: meta.wear[k] } : {}) } : null);

    // ⬆️ a commander a level up: its shards and 🎖️ medals (throws if it can't)
    function upgradeCmd(meta, k) {
        const c = meta.cmds[k];
        if (!c) throw new Error("You don't have that commander yet.");
        if (c.lv >= CMD_MAX) throw new Error("It's at the top level.");
        const need = CMD_COST[c.lv - 1];
        if (c.sh < need.sh) throw new Error(`It needs ${need.sh} shards (you have ${c.sh}).`);
        if (meta.medals < need.md) throw new Error(`It needs 🎖️ ${need.md} medals (you have ${meta.medals}).`);
        c.sh -= need.sh; meta.medals -= need.md; c.lv++;
        // at the top level its spare shards are no use: ⚜️ SHARD_CRESTS each, like any shard it gets from now on
        if (c.lv >= CMD_MAX && c.sh > 0) { meta.crests = Math.min(CRESTS_MAX, (meta.crests || 0) + c.sh * SHARD_CRESTS); c.sh = 0; }
        return c;
    }
    // "🎖️ 60 · 📦 Supply Crate · 👑 Archmage Veyla · 6 Captain Rowan shards · ✨ 150"
    function gotText(got) {
        if (!got) return "";
        return [got.medals ? `🎖️ ${got.medals}` : "", got.crests ? `⚜️ ${got.crests}` : "", ...(got.items || []).map(id => SITE_ITEMS[id] ? `${SITE_ITEMS[id].icon} ${SITE_ITEMS[id].name}` : ""), ...got.chests.map(k => `${CHESTS[k].icon} ${CHESTS[k].name}`), ...got.cmds.map(k => `👑 ${COMMANDERS[k].name}`),
            ...Object.keys(got.shards).map(k => `${got.shards[k]} ${COMMANDERS[k].name} shard${got.shards[k] === 1 ? "" : "s"}`), rewardText(got)].filter(Boolean).join(" · ");
    }
    // what a road reward is, in words: "👑 Archmage Veyla", "📦 Supply Crate", "🎖️ 100"
    const roadText = (x) => [x.cmd ? `👑 ${COMMANDERS[x.cmd].name}` : "", x.chest ? `${CHESTS[x.chest].icon} ${CHESTS[x.chest].name}` : "", x.medals ? `🎖️ ${x.medals}` : "", x.crests ? `⚜️ ${x.crests}` : "", x.item && SITE_ITEMS[x.item] ? `${SITE_ITEMS[x.item].icon} ${SITE_ITEMS[x.item].name}` : "", rewardText({ tokens: 0, stardust: 0, hearts: 0, draws: 0, ...x })].filter(Boolean).join(" + ");
    // 💰 what a unit sells for: 1 less than it cost you (at least 1) — 🪙 Fair Trade: all of it; a 🎯 dummy: nothing
    const paidFor = (cat, unit, need) => priceOf(cat[unit.k]) * Math.pow(need || 3, Math.max(1, unit.s) - 1); // (👯 need: 2 copies a merge)
    // (`full`: ✨ Sefa's / 🎲 Wick's sale that gives back all of it)
    const sellValue = (cat, unit, mode, need, full) => (cat[unit.k].dummy ? 0 : full ? paidFor(cat, unit, need) : Math.max(1, paidFor(cat, unit, need) - 1));
    const copiesOf = (s, need) => Math.pow(need || 3, s - 1);
    // back to the shared pool (a 🎯 dummy isn't from it, nor a 🔒 locked unit — that player's only)
    const toPool = (cat, st, u, need) => { if (cat[u.k] && !cat[u.k].dummy && !isLocked(st, u.k)) st.pool[u.k] += copiesOf(u.s, need); };

    /* ---------------- 📅 a season's own rules (BUILD 13: January 2027 on) ----------------
       A season with an entry here has its own: 3 factions (🧑 💀 🧙 — 6 troops each: 5 in the shop and 🔒 a 6th only from
       🎯 challenges, bonus at 2/4/6), 4 of the 6 classes (each its own steps — never past 6: three at 2/4/6, one with 3
       troops at 1/2/3; the other two sit the month out), 💰5 legends (😈 Demon and 🌟 Elevate aren't bonuses then: a
       legend counts for its class only), and its own 🛣️ Glory Road — a reward every 75 🏆 and just one 👑 commander
       (the rest come from chests) — 👑 Pyra at 🏆 1,400 (the user, 2026-12-30: "fall back is 1400. jans one will also be 1400";
       she was at 975 — the ✨ 400 and ✨ 500 moved down to 975 / 1,050 for it, the same in all). A 🚩 banner commander whose bonus is out that month: ❤️ +CMD_OFF_HP instead, and a
       kill challenge of its kind becomes "defeat enemy units" (cmdOff, chOf). A season without an entry: the rules as before. */
    const ROAD_2027_01 = [
        { at: 75, r: { medals: 100 } }, { at: 150, r: { chest: "crate" } }, { at: 225, r: { stardust: 150 } }, { at: 300, r: { hearts: 5 } },
        { at: 375, r: { medals: 200 } }, { at: 450, r: { tokens: 1 } }, { at: 525, r: { chest: "war" } }, { at: 600, r: { stardust: 250 } },
        { at: 675, r: { hearts: 10 } }, { at: 750, r: { medals: 300 } }, { at: 825, r: { tokens: 1 } }, { at: 900, r: { chest: "war" } },
        { at: 975, r: { stardust: 400 } }, { at: 1050, r: { stardust: 500 } }, { at: 1125, r: { tokens: 2 } }, { at: 1200, r: { chest: "royal" } },
        { at: 1275, r: { medals: 500 } }, { at: 1350, r: { hearts: 15 } }, { at: 1400, r: { cmd: "pyra" } }, { at: 1500, r: { tokens: 2 } },
        { at: 1575, r: { chest: "royal" } }, { at: 1650, r: { medals: 700 } }, { at: 1725, r: { hearts: 20 } }, { at: 1800, r: { stardust: 750 } },
        { at: 1875, r: { tokens: 3 } }, { at: 1950, r: { chest: "royal" } }, { at: 2025, r: { chest: "royal", medals: 1000 } }
    ];
    /* 🛣️ February–April 2027's own Glory Roads (2026-12-29, the user: "build the glory road for feb to april … switch up some
       different spots … typical hero should be 1000+ trophies, around 1400"): each pays what January's does — the same 🎖️ ✨ 💗 🪙
       and chests, in all — in its own order and at its own trophy counts, and one 👑 commander, at 🏆 1,370–1,410. These
       months keep the usual rules (no SEASONS entry): just their road. From May: January's road with another commander (roadFor). */
    const ROAD_2027_02 = [
        { at: 60, r: { chest: "crate" } }, { at: 135, r: { medals: 100 } }, { at: 210, r: { hearts: 5 } }, { at: 285, r: { stardust: 150 } },
        { at: 360, r: { tokens: 1 } }, { at: 435, r: { medals: 200 } }, { at: 510, r: { hearts: 10 } }, { at: 585, r: { chest: "war" } },
        { at: 660, r: { stardust: 250 } }, { at: 735, r: { tokens: 1 } }, { at: 810, r: { medals: 300 } }, { at: 885, r: { chest: "war" } },
        { at: 960, r: { hearts: 15 } }, { at: 1035, r: { stardust: 400 } }, { at: 1110, r: { tokens: 2 } }, { at: 1185, r: { medals: 500 } },
        { at: 1260, r: { chest: "royal" } }, { at: 1335, r: { stardust: 500 } }, { at: 1410, r: { cmd: "maelis" } }, { at: 1485, r: { tokens: 2 } },
        { at: 1560, r: { hearts: 20 } }, { at: 1635, r: { chest: "royal" } }, { at: 1710, r: { medals: 700 } }, { at: 1785, r: { tokens: 3 } },
        { at: 1860, r: { stardust: 750 } }, { at: 1935, r: { chest: "royal" } }, { at: 2010, r: { chest: "royal", medals: 1000 } }
    ];
    const ROAD_2027_03 = [
        { at: 110, r: { hearts: 5 } }, { at: 180, r: { chest: "crate" } }, { at: 250, r: { stardust: 150 } }, { at: 320, r: { medals: 100 } },
        { at: 390, r: { tokens: 1 } }, { at: 460, r: { chest: "war" } }, { at: 530, r: { medals: 200 } }, { at: 600, r: { stardust: 250 } },
        { at: 670, r: { hearts: 10 } }, { at: 740, r: { tokens: 1 } }, { at: 810, r: { chest: "war" } }, { at: 880, r: { medals: 300 } },
        { at: 950, r: { stardust: 400 } }, { at: 1020, r: { hearts: 15 } }, { at: 1090, r: { tokens: 2 } }, { at: 1160, r: { chest: "royal" } },
        { at: 1230, r: { medals: 500 } }, { at: 1300, r: { stardust: 500 } }, { at: 1370, r: { cmd: "morth" } }, { at: 1440, r: { hearts: 20 } },
        { at: 1510, r: { tokens: 2 } }, { at: 1580, r: { chest: "royal" } }, { at: 1650, r: { stardust: 750 } }, { at: 1720, r: { medals: 700 } },
        { at: 1790, r: { chest: "royal" } }, { at: 1860, r: { tokens: 3 } }, { at: 1930, r: { chest: "royal", medals: 1000 } }
    ];
    const ROAD_2027_04 = [
        { at: 40, r: { stardust: 150 } }, { at: 120, r: { medals: 100 } }, { at: 200, r: { chest: "crate" } }, { at: 280, r: { hearts: 5 } },
        { at: 360, r: { medals: 200 } }, { at: 440, r: { tokens: 1 } }, { at: 520, r: { stardust: 250 } }, { at: 600, r: { chest: "war" } },
        { at: 680, r: { hearts: 10 } }, { at: 760, r: { medals: 300 } }, { at: 840, r: { tokens: 1 } }, { at: 920, r: { stardust: 400 } },
        { at: 1000, r: { chest: "war" } }, { at: 1080, r: { hearts: 15 } }, { at: 1160, r: { tokens: 2 } }, { at: 1240, r: { medals: 500 } },
        { at: 1320, r: { stardust: 500 } }, { at: 1400, r: { cmd: "zeph" } }, { at: 1480, r: { chest: "royal" } }, { at: 1560, r: { tokens: 2 } },
        { at: 1640, r: { hearts: 20 } }, { at: 1720, r: { medals: 700 } }, { at: 1800, r: { chest: "royal" } }, { at: 1880, r: { stardust: 750 } },
        { at: 1960, r: { tokens: 3 } }, { at: 2040, r: { chest: "royal" } }, { at: 2120, r: { chest: "royal", medals: 1000 } }
    ];
    const ROADS = { "2027-02": ROAD_2027_02, "2027-03": ROAD_2027_03, "2027-04": ROAD_2027_04 };
    const SEASONS = {
        "2027-01": {
            factions: ["Human", "Undead", "Mage"],
            classes: { Guardian: { steps: [2, 4, 6], vals: [20, 45, 80] }, Marksman: { steps: [2, 4, 6], vals: [35, 65, 100] }, Caster: { steps: [2, 4, 6], vals: [25, 35, 50] }, Assassin: { steps: [1, 2, 3], vals: [15, 30, 45] } },
            troops: {
                Human: { open: ["Archers", "Butcher", "Assassins", "Merida", "Inquisitor Durand"], locked: "Dragon Rider" },
                Undead: { open: ["Bone Spearthrower", "Explosive Spider", "Vengar, Grim Arbalister", "Necromancer", "Steel Revenant"], locked: "Night Hunter" },
                Mage: { open: ["Sorcerer's Apprentice", "Magic Archer", "Storm Mistresses", "Zeirath the Lord of Lightning", "Ophelia the Spellcaster"], locked: "Stone Golem" }
            },
            legends: ["Brutallus the Terrorbringer", "Fire Fury Xana", "Atreya, Hand of Vengeance"],
            road: ROAD_2027_01
        }
    };
    const CMD_OFF_HP = 2;
    const rulesOf = (season) => (typeof season === "string" && Object.prototype.hasOwnProperty.call(SEASONS, season) ? SEASONS[season] : null);
    // the team bonuses in play in a season: { trait: its TRAITS entry, with the season's steps and values } (cached)
    const traitMaps = new Map();
    function traitMap(season) {
        const R = rulesOf(season), key = R ? season : "";
        if (traitMaps.has(key)) return traitMaps.get(key);
        const m = {};
        Object.keys(TRAITS).forEach(t => {
            const T = TRAITS[t];
            if (!R) m[t] = T;
            else if (T.of === "faction") { if (R.factions.includes(t)) m[t] = T; }
            else if (R.classes[t]) m[t] = { ...T, steps: R.classes[t].steps.slice(), vals: R.classes[t].vals.slice() };
        });
        traitMaps.set(key, m);
        return m;
    }
    const traitOf = (t, season) => traitMap(season)[t] || null;
    // 🚩 a banner commander whose bonus isn't in the season (its +1 would do nothing): true
    const cmdOff = (k, season) => { const C = COMMANDERS[k]; return !!(C && C.trait && rulesOf(season) && !traitOf(C.trait, season)); };
    /* 🛣️ a month from 2027 with no road of its own (the user, 2026-12-29: "don't fall back to the December one — December gives
       lots of heroes … can be exactly the same as Jan but a different hero"): January's road, its 👑 commander swapped for
       the month's — an 🟣 Epic one in turn (never January's), so each month's is different from the last — at 🏆 1,400, as January's. December 2026 and
       before (and a season that isn't a month): December's road, as it was. */
    const ROAD_CMDS = ["orin", "thessaly", "cass", "kazrek", "abbess", "maelis", "morth", "zeph"];
    const roadCmdFor = (season) => { const [y, m] = season.split("-").map(Number); return ROAD_CMDS[(y * 12 + m - 1) % ROAD_CMDS.length]; };
    const fallRoads = new Map();
    function roadFor(season) {
        const R = rulesOf(season); if (R && R.road) return R.road;
        if (typeof season !== "string") return ROAD;
        if (Object.prototype.hasOwnProperty.call(ROADS, season)) return ROADS[season];
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(season) || season < "2027-01") return ROAD;
        if (!fallRoads.has(season)) { const k = roadCmdFor(season); fallRoads.set(season, ROAD_2027_01.map(x => (x.r.cmd ? { at: x.at, r: { cmd: k } } : x))); }
        return fallRoads.get(season);
    }
    /* 🏷️ a season's name (the user, 2026-12-30: "name the season based on the main hero we are giving e.g. icy wrath season 1"):
       from 2027 the 👑 commander its Glory Road gives, and a number — January 2027 is Season 1 (🔥 Blazing Fury), each month
       one more. December 2026 (and before): 🏁 the Founders' Season (its road gave lots of commanders), no number. */
    const SEASON_TITLES = {
        pyra: ["🔥", "Blazing Fury"], maelis: ["💖", "Sacred Mercy"], morth: ["💀", "Grave Rising"], zeph: ["⚡", "Storm's Wrath"],
        orin: ["🐺", "Call of the Pack"], thessaly: ["💚", "Mother's Mending"], cass: ["🎺", "War Cry"], kazrek: ["😈", "Bloodlust"], abbess: ["🕯️", "Pale Vigil"]
    };
    const FOUNDERS = { icon: "🏁", name: "Founders' Season", n: 0, cmd: null };
    const seasonNames = new Map();
    function seasonName(season) {
        if (typeof season !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(season) || season < "2027-01") return { ...FOUNDERS, label: FOUNDERS.icon + " " + FOUNDERS.name };
        if (!seasonNames.has(season)) {
            const [y, m] = season.split("-").map(Number), n = y * 12 + m - (2027 * 12 + 1) + 1;
            const give = roadFor(season).find(x => x.r.cmd), k = give ? give.r.cmd : null, C = k && COMMANDERS[k];
            const T = k && Object.prototype.hasOwnProperty.call(SEASON_TITLES, k) ? SEASON_TITLES[k] : C ? [C.icon, C.name.split(" ")[0] + "'s Season"] : ["🏆", "Season"];
            seasonNames.set(season, { icon: T[0], name: T[1], n, cmd: k, label: `${T[0]} ${T[1]} · Season ${n}` });
        }
        return { ...seasonNames.get(season) };
    }

    /* ---------------- 🔄 the season's troops (BUILD 11, 2026-12-22) ----------------
       A season (a month) has only some of the troops and heroes in it. Each big faction (🧑 💀 🧙): SEASON_OPEN of its
       units in the shop — and a 6th, 🔒 locked: the one for its 6/6 bonus. A locked unit is never in a shop, a camp or a
       rest stage's rewards: it comes only from a 🎯 challenge step's 🔓 random locked troop (see lockOffer), and is that
       player's only, for that match (sold, it goes nowhere). 😈 Demon and 🌟 Elevate (3 units each, their
       bonus 1/2/3): all in. The rest aren't in the season at all — not in a match, nor the 📖 troop book.
       Picked from the season's name, so it's the same for everyone: each big faction gets one 💰1 unit and one 💰2 (when
       it has one) and the rest at random, its locked one costing 3 💰 or more; picked again (up to SEASON_TRIES times —
       about 1 draw in 35 fits) until the shop has at least SEASON_COST_MIN units of each cost 1–4 and SEASON_CLASS_MIN
       of each class, so every class's bonus can be had. A match keeps its season's (st.open, st.locked). */
    const SEASON_OPEN = 5, LOCK_PCT = 50, SEASON_TRIES = 2000, SEASON_COST_MIN = 2, SEASON_CLASS_MIN = 3;
    const seasonCache = new WeakMap();
    function seasonPool(cat, season) {
        let byCat = seasonCache.get(cat);
        if (!byCat) seasonCache.set(cat, (byCat = new Map()));
        if (byCat.has(season)) return byCat.get(season);
        const R = rulesOf(season);
        if (R) { // 📅 its own: by name
            const byName = (n) => { const u = Object.values(cat).find(c => !c.dummy && c.name === n); if (!u) throw new Error(`Season ${season}: no unit "${n}"`); return u.key; };
            const open = [], locked = {};
            R.factions.forEach(F => { open.push(...R.troops[F].open.map(byName)); locked[F] = byName(R.troops[F].locked); });
            open.push(...R.legends.map(byName));
            const x = { open: open.sort(), locked };
            byCat.set(season, x);
            return x;
        }
        const r = rng("wbseason:" + season), real = Object.values(cat).filter(u => !u.dummy);
        const draw = () => {
            const open = [], locked = {};
            Object.keys(TRAITS).filter(t => TRAITS[t].of === "faction").forEach(F => {
                const mine = real.filter(u => u.faction === F).map(u => u.key).sort(), steps = TRAITS[F].steps;
                if (mine.length <= steps[steps.length - 1]) { open.push(...mine); return; }
                const mix = shuffle(r, mine), six = [mix.find(k => cat[k].cost === 1), mix.find(k => cat[k].cost === 2)].filter(Boolean);
                for (const k of mix) if (six.length < SEASON_OPEN + 1 && !six.includes(k)) six.push(k);
                const big = six.filter(k => cat[k].cost >= 3), L = big.length ? pick(r, big) : six[six.length - 1];
                locked[F] = L;
                open.push(...six.filter(k => k !== L));
            });
            return { open: open.sort(), locked };
        };
        const fits = (x) => [1, 2, 3, 4].every(c => x.open.filter(k => cat[k].cost === c).length >= SEASON_COST_MIN)
            && CLASS_KEYS.every(C => x.open.filter(k => cat[k].role === C).length >= SEASON_CLASS_MIN);
        let x = draw();
        for (let i = 1; i < SEASON_TRIES && !fits(x); i++) x = draw();
        byCat.set(season, x);
        return x;
    }
    const isLocked = (st, k) => !!(st && st.locked && Object.values(st.locked).includes(k));
    const inSeason = (st, k) => !(st && st.open) || st.open.includes(k) || isLocked(st, k);

    /* ---------------- a match ---------------- */
    const BOT_NAMES = ["Sir Pellam", "Grimvar", "Lady Wren", "Old Haskel", "Morrow", "Talia Fen", "Brother Osk", "Kestrel", "Duskmere", "Ivo the Bold", "Rook", "Sable", "Captain Bryn", "Mother Ash"];
    // a new match: you (0) and 3 bots, whose skill is around `skill` (0–1). opts.cmd: 👑 your commander ({ k, lv });
    // opts.botLv: the level of the bots' (each has the one of its style, when there is one); opts.mode: 🎲 one of MODES, "none" (else one at random)
    function newMatch(cat, seed, opts) {
        opts = opts || {};
        const r = rng("wb:" + seed);
        const pool = {}, season = typeof opts.season === "string" && /^\d{4}-\d{2}$/.test(opts.season) ? opts.season : null; // (🔄 none: every unit — for tests)
        const sp = season ? seasonPool(cat, season) : null;
        Object.values(cat).forEach(u => { pool[u.key] = u.dummy || (sp && !sp.open.includes(u.key)) ? 0 : POOL[u.cost]; });
        const names = shuffle(r, BOT_NAMES);
        const skill = Math.max(0, Math.min(1, Number(opts.skill) || 0));
        const styles = ["Human", "Undead", "Mage", "Human", "Undead", "Mage", "Guardian", "Marksman", "Caster", "Assassin", "Brawler", "Support"].filter(t => !sp || traitOf(t, season)); // (📅 only the season's bonuses)
        const players = [];
        for (let i = 0; i < PLAYERS; i++) {
            players.push({
                id: i, name: i === 0 ? String(opts.name || "You").slice(0, 40) : names[i - 1],
                bot: i === 0 ? null : { skill: Math.max(0, Math.min(1, skill + (r() - 0.5) * 0.3)), style: pick(r, styles) },
                cmd: null, free: 0, // 👑 its commander; 🔄 free refreshes left this round (✨ Oracle Sefa)
                hp: START_HP, maxHp: START_HP, sold: 0, gold: 0, level: START_LEVEL, xp: 0, streak: 0, board: [], bench: Array(BENCH).fill(null), shop: [], rolls: 0,
                items: [], extra: 0, offer: null, later: [], // 🎒 equipment not on anyone yet; 👥 extra room on the board; 🎁 a reward to pick (and any after it)
                cq: 0, cs: 0, mg: 0, m3: 0, sd: 0, ig: 0, next: 0, // 🎯 how far along its commander's challenge, and its steps reached; ⭐ merges, ★3s, 💰 units sold, 🏦 interest so far; 💰 owed next round
                alive: true, place: null, last: null
            });
        }
        players[0].cmd = cmdOf(opts.cmd);
        const rc = rng("wbcmd:" + seed); // (its own: the rest of the match doesn't move)
        players.forEach(p => { if (p.bot) { const banner = CMD_KEYS.find(c => COMMANDERS[c].trait === p.bot.style), k = rc() < 0.5 && banner ? banner : pick(rc, BOT_POWERS); p.cmd = { k, lv: cmdLevel(opts.botLv) }; } });
        players.forEach(p => { p.hp = p.maxHp = hpOf(p.cmd, season); }); // ❤️ by commander
        const pool0 = Array.isArray(opts.modes) ? opts.modes.filter(k => MODES[k]) : [];
        const mode = opts.mode === "none" ? null : MODES[opts.mode] ? opts.mode : pick(r, pool0.length ? pool0 : MODE_KEYS); // ("none": the plain rules — for tests; opts.modes: 🏆 the ones your trophies have)
        const tl = makeTiles(rng("wbtiles:" + seed), mode); // 🕳️ 🌌 (its own: the rest of the match doesn't move)
        const st = { v: VERSION, seed: String(seed), round: 0, rk: "", mode, ...(tl ? { tl } : {}), pool, players, pairs: [], rest: false, camp: null, over: false, log: [], ch: 1, rs: 1, ...(sp ? { season, open: sp.open.slice(), locked: { ...sp.locked } } : {}) }; // (ch: 🎯 challenges on — a match from before them has none)
        startRound(cat, st, opts.roundKey);
        return st;
    }
    // the shop: shopSize(your level) units, each cost by your level's ODDS, each unit by its copies left
    function rollShop(cat, st, pid, salt) {
        const p = st.players[pid], r = rng(`shop:${st.rk}:${pid}:${salt}`);
        const byCost = {};
        Object.values(cat).forEach(u => { if (!u.dummy && st.pool[u.key] > 0) (byCost[u.cost] = byCost[u.cost] || []).push(u.key); });
        const odds = ODDS[p.level], owned = new Set([...(p.board || []), ...(p.bench || [])].filter(u => u && cat[u.k] && !cat[u.k].dummy).map(u => u.k));
        const out = [];
        for (let i = 0, n = shopSize(p.level); i < n; i++) {
            let roll = r() * 100, cost = 1;
            for (let c = 0; c < 5; c++) { if (roll < odds[c]) { cost = c + 1; break; } roll -= odds[c]; }
            while (cost > 1 && !(byCost[cost] || []).length) cost--;
            let keys = byCost[cost] || [];
            if (r() * 100 < OWN_LEAN) { const mine = keys.filter(k => owned.has(k)); if (mine.length) keys = mine; } // 🔁
            if (!keys.length) { out.push(null); continue; }
            const total = keys.reduce((t, k) => t + st.pool[k], 0);
            let w = r() * total, chosen = keys[keys.length - 1];
            for (const k of keys) { if (w < st.pool[k]) { chosen = k; break; } w -= st.pool[k]; }
            out.push(chosen);
        }
        return out;
    }
    const xpCost = (c) => ECON.xpCost - perkOf(c, "tutor");
    /* ⬆️ Level up: straight to your next level — you pay for the XP it still needs, 1 💰 each (📚 Amsel: less), so it gets
       cheaper every round as your free XP comes in: wait, or level up now (at least 1 💰) */
    const levelCost = (p) => (p.level >= MAX_LEVEL ? 0 : Math.max(1, Math.ceil((XP_TO_NEXT[p.level] - p.xp) * xpCost(p.cmd) / ECON.xpBuy)));
    // your interest at a round's start — 🏦 Banker Oswin: on every 5 (not 10), up to his most (never less than without him)
    const interestFor = (gold, c) => { const o = perkOf(c, "interest"); return o ? Math.min(o, Math.floor(Math.max(0, gold) / 5)) : interest(gold); };
    const interest = (gold) => Math.min(ECON.interestMax, Math.floor(Math.max(0, gold) / ECON.interestPer));
    const streakGold = (streak) => { const n = Math.abs(streak); const s = ECON.streak.find(([at]) => n >= at); return s ? s[1] : 0; };
    function addXp(p, n) {
        p.xp += n;
        while (p.level < MAX_LEVEL && p.xp >= XP_TO_NEXT[p.level]) { p.xp -= XP_TO_NEXT[p.level]; p.level++; }
        if (p.level >= MAX_LEVEL) p.xp = 0;
    }
    /* a new round: pay, XP, a fresh shop. The shop comes from the round's key
       (st.rk): the server makes it from a secret (roundKey(round)) and the
       page gets only this round's — enough for its refreshes, never the next
       round's shops. (The match's seed, which plays the bots, the pairs and
       the fights, stays on the server: forPlayer leaves it out.) */
    function startRound(cat, st, roundKey) {
        st.round++;
        st.rk = roundKey ? String(roundKey(st.round)) : `${st.seed}:${st.round}`;
        st.players.forEach(p => {
            if (!p.alive) return;
            const x = cmdPerk(p.cmd);
            const cp = (perk) => (x && x.perk === perk ? x.v : 0);
            const ig = st.round === 1 ? 0 : interestFor(p.gold, p.cmd); p.ig = (p.ig || 0) + ig; // (🏦 for 🎯 Oswin's challenge)
            if (st.round === 1 && skinBuff(p.cmd, "xp")) addXp(p, skinBuff(p.cmd, "xp")); // (🎨 🌑 Shadow)
            const pay = st.round === 1 ? START_GOLD + cp("gold") + skinBuff(p.cmd, "gold") : ECON.base + ig + (cp("interest") ? 1 : 0) + streakGold(p.streak) + (p.streak >= 2 ? cp("spoils") : 0);
            p.gold += pay + (p.next || 0); p.next = 0; // (🎯 a challenge's "💰 next round")
            p.fp = st.mode === "fair" ? 1 : 0; // (🎁 Free Pick: your first buy this round is free)
            p.sh = st.mode === "shift" ? 1 : 0; // (🔮 Transmute: once a round)
            if (st.mode === "armory" && st.round > 1 && gearCount(p) < Math.min(ARMORY_BAG, fieldMax(p))) (p.items = p.items || []).push(pick(rng(`armory:${st.rk}:${p.id}`), ITEM_KEYS)); // 🎒 (no more than you can field)
            if (st.mode === "dummies" && DUMMY_ROUNDS.includes(st.round)) giveDummy(cat, st, p); // 🎯
            if (st.round > 1) addXp(p, ECON.xpPerRound + (st.round % 3 === 0 ? cp("xp") : 0) + (cp("tutor") ? 2 : 0)); // (📚 Amsel: +2 every round)
            p.rolls = 0; p.free = cp("reroll") + cp("freeroll"); // (✨ Sefa, 🎲 Wick: sales that give back the full price, every round)
            if (cp("forge") && (p.items = p.items || []).length < ARMORY_BAG) { // 🔨 Durra: some to start with, then one every 3rd round
                const n = st.round === 1 ? cp("forge") : (st.round - 1) % 3 === 0 ? 1 : 0, rf = rng(`forge:${st.rk}:${p.id}`);
                for (let i = 0; i < n && p.items.length < ARMORY_BAG; i++) p.items.push(pick(rf, ITEM_KEYS));
            }
            if (cp("recruit")) recruit(cat, st, p, cp("recruit")); // 🎁 Bess
            // 🛒 the shop stays as it was — no new cards between rounds (buy and sell for new ones); only a card that's run out
            // (rivals bought the last) and the slot a new level adds get one. (🔒 the lock's gone: there's nothing to keep)
            const fresh = rollShop(cat, st, p.id, 0), had = Array.isArray(p.shop) ? p.shop : [];
            p.shop = fresh.map((k, i) => (had[i] && st.pool[had[i]] > 0 ? had[i] : k)); delete p.locked;
        });
        // 🏕️ a rest stage: everyone against the same camp; otherwise the pairs
        st.rest = restOn(st) && isRest(st.round);
        st.camp = st.rest ? makeCamp(cat, st) : null;
        // the bots plan now, and the pairs are made — so you can see who you'll fight, and their board
        st.players.forEach(p => { if (p.alive && p.bot) botPlan(cat, st, p.id); });
        st.pairs = st.rest ? [] : makePairs(st);
    }
    // 🎁 a free unit (costing up to `most`) from the pool onto the bench, if there's room — Recruiter Bess
    function recruit(cat, st, p, most) {
        const slot = p.bench.slice(0, benchSize(p.level)).indexOf(null);
        if (slot < 0) return;
        const keys = Object.values(cat).filter(c => !c.dummy && c.cost <= most && st.pool[c.key] > 0).map(c => c.key).sort();
        if (!keys.length) return;
        const k = pick(rng(`recruit:${st.rk}:${p.id}`), keys);
        st.pool[k]--; p.bench[slot] = { k, s: 1 };
        mergeAll(p);
    }
    // 🎯 a training dummy onto the bench: a random faction and a random class (one more of each, on the board)
    function giveDummy(cat, st, p) {
        const R = rulesOf(st.season), r = rng(`dummy:${st.rk}:${p.id}`), F = pick(r, R ? R.factions : DUMMY_F), C = pick(r, R ? Object.keys(R.classes) : DUMMY_C); // (📅 the season's bonuses)
        const slot = p.bench.slice(0, benchSize(p.level)).indexOf(null);
        if (slot >= 0 && cat[`dummy${F}${C}`]) p.bench[slot] = { k: `dummy${F}${C}`, s: 1 };
    }
    /* 🏕️ a rest stage's camp: wild troops and heroes, more and stronger as the match goes on (not from the shared
       pool — nobody's shop loses them). CAMPS[k]: the k-th rest stage's — n units, of cost lo–hi, the first `two` ★2
       (and `three` of them ★3); after the last, the last. (Tuned with all-bot matches: most beat the camp, not all.) */
    const CAMPS = [
        { n: 4, lo: 1, hi: 2, two: 0, three: 0 }, // round 3
        { n: 5, lo: 2, hi: 3, two: 1, three: 0 }, // round 7
        { n: 6, lo: 2, hi: 3, two: 3, three: 0 }, // round 11
        { n: 6, lo: 3, hi: 4, two: 4, three: 0 }, // round 15
        { n: 7, lo: 3, hi: 4, two: 7, three: 0 }, // round 19
        { n: 7, lo: 3, hi: 5, two: 7, three: 1 } // round 23 on
    ];
    function makeCamp(cat, st) {
        const r = rng(`camp:${st.seed}:${st.round}`), C = CAMPS[Math.min(CAMPS.length - 1, Math.max(0, Math.floor((st.round - 3) / 4)))];
        const keys = Object.values(cat).filter(c => !c.dummy && c.cost >= C.lo && c.cost <= C.hi && (!st.open || st.open.includes(c.key))).map(c => c.key).sort();
        const chosen = shuffle(r, keys).slice(0, C.n);
        const front = [3, 2, 4, 1, 5, 0, 6], used = new Set();
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (tileAt(st, x, y)) used.add(x + "," + y); // (🕳️ 🌌 not on a tile)
        const board = chosen.map((k, i) => {
            const s = i < C.three ? 3 : i < C.two ? 2 : 1;
            const rows = cat[k].attack === "Ranged" ? [3, 2, 1, 0] : [0, 1, 2, 3];
            for (const y of rows) for (const x of front) if (!used.has(x + "," + y)) { used.add(x + "," + y); return { k, s, x, y }; }
            return null;
        }).filter(Boolean);
        return { name: pick(r, CAMP_NAMES), board };
    }
    /* 🎁 what a rest stage offers you after its fight — won: 1 of 3, lost: 1 of 2. Always a piece of 🎒 equipment;
       then a troop or hero (its cost by the round — 💰1 at round 3, up to 💰5), or 👥 room for one more; and 💰 or ⬆️ XP */
    function makeOffer(cat, st, p, won) {
        const r = rng(`offer:${st.rk}:${p.id}`), round = st.round;
        const item = { t: "item", it: pick(r, ITEM_KEYS) };
        const tier = Math.min(5, 1 + Math.floor(round / 4));
        const keys = Object.values(cat).filter(c => !c.dummy && c.cost === tier && st.pool[c.key] > 0).map(c => c.key).sort();
        const unit = keys.length ? { t: "unit", k: pick(r, keys) } : { t: "gold", n: 2 + tier * 2 };
        const gold = { t: "gold", n: 3 + Math.floor(round / 2) }, xp = { t: "xp", n: 6 };
        const second = (p.extra || 0) < EXTRA_MAX && r() < 0.4 ? { t: "slot" } : unit;
        const third = r() < 0.5 ? gold : xp;
        return { won: !!won, list: won ? [item, second, third] : [item, r() < 0.5 ? unit : third] };
    }
    // 🎁 taking one of them (throws if it can't be had — a full bench for a unit)
    function takeOffer(st, p, i) {
        const o = p.offer && p.offer.list[i];
        if (!o) throw new Error("No such reward.");
        if (o.t === "unit") {
            const slot = p.bench.indexOf(null);
            if (slot < 0) throw new Error("Your bench is full — make room for it first.");
            if (o.lock) { if (!isLocked(st, o.k)) throw new Error("No such reward."); p.bench[slot] = { k: o.k, s: [1, 2, 3].includes(o.s) ? o.s : 1 }; mergeAll(p); } // (🔓 not from the pool; ★ by the step)
            else if (st.pool[o.k] > 0) { st.pool[o.k]--; p.bench[slot] = { k: o.k, s: 1 }; mergeAll(p); }
            else p.gold += 3; // (none left by now: its worth in gold)
        } else if (o.t === "item") p.items.push(o.it);
        else if (o.t === "slot") { if ((p.extra || 0) >= EXTRA_MAX) throw new Error("You've all the room you can have."); p.extra = (p.extra || 0) + 1; }
        else if (o.t === "gold") p.gold += o.n;
        else if (o.t === "next") p.next = (p.next || 0) + o.n;
        else if (o.t === "xp") addXp(p, o.n);
        nextOffer(p);
        return o;
    }
    // 🎁 a reward to pick: now, or after the one waiting (a rest stage's and a challenge's can come together)
    const give = (p, o) => { if (!p.offer) p.offer = o; else (p.later = p.later || []).push(o); };
    const nextOffer = (p) => { p.offer = p.later && p.later.length ? p.later.shift() : null; };
    // (a reward not picked by the end of the round: the first that can be had)
    function autoPick(st, p) {
        if (!p.offer) return;
        for (let i = 0; i < p.offer.list.length; i++) { try { takeOffer(st, p, i); return; } catch (e) { } }
        nextOffer(p);
    }
    /* 🎯 Challenges: each 👑 commander has its own — the same in every match, and a rival's commander brings its own too.
       🚩 a banner's: its faction's or class's units defeating enemy units; ⚔️ a fight power's: what the power does (🔥 enemies a
       fireball hits, 🛡️ damage Aegis blocks, 💖 HP Mercy heals…); 💰 📜 the rest: what they're about (⭐ merges, 🔄 refreshes…).
       3 steps each; every step reached: pick 1 of 3 rewards — 🎒 equipment, a troop or hero (a banner's: of its faction or class;
       dearer each step), or 💰 next round, ⬆️ XP or 👥 room for one more. (Counted as each round's fights end. The steps: from
       all-bot matches — scratch chq-sim.js: the 1st comes in the first rounds, about half reach the 2nd, 1 in 6 the 3rd; set again
       for BUILD 10's longer matches — 20 ❤️ — and flatter shop. 🎲 Wick's and 🏦 Oswin's: bots seldom sell or save, so set by hand.)
       m: what's counted — "kill" (its trait's units' kills), a fight's stats (fire, block, heal, raise, wolf, storm, frozeK, pullK,
       cryK, eq, mark, all), "wins"; and kept on you (not added up): "mg" ⭐ merges, "rf" 🔄 refreshes, "ig" 🏦 interest, "m3" ★3s, "level" */
    const CMD_CH = {
        rowan: { m: "kill", steps: [3, 45, 60] }, elowen: { m: "kill", steps: [3, 43, 60] }, veyla: { m: "kill", steps: [2, 32, 45] },
        brannoc: { m: "kill", steps: [1, 22, 40] }, kazrek: { m: "all", icon: "😈", text: "Defeat enemy units", short: "Kills", steps: [4, 52, 70] }, abbess: { m: "kill", steps: [2, 30, 50] },
        ilun: { m: "stand", icon: "🌟", text: "Units still standing when a fight ends", short: "Still standing", steps: [4, 40, 55] }, brakka: { m: "kill", steps: [2, 26, 45] }, nyx: { m: "kill", steps: [1, 17, 33] },
        sefa: { m: "kill", steps: [1, 12, 25] }, thessaly: { m: "mend", icon: "💚", text: "Your units heal HP (heals and mending)", short: "HP healed", steps: [500, 16000, 30000] },
        pyra: { m: "fire", icon: "🔥", text: "Hit enemies with fireballs", short: "Fireball hits", steps: [2, 37, 50] },
        hild: { m: "block", icon: "🛡️", text: "Block damage with Aegis shields", short: "Damage blocked", steps: [100, 2800, 5000] },
        maelis: { m: "heal", icon: "💖", text: "Heal HP with Mercy", short: "HP healed", steps: [150, 4500, 7000] },
        morth: { m: "raise", icon: "💀", text: "Raise skeletons from your fallen", short: "Skeletons", steps: [1, 11, 16] },
        orin: { m: "wolfD", icon: "🐺", text: "Your wolves deal damage", short: "Wolf damage", steps: [60, 1400, 2100] },
        zeph: { m: "storm", icon: "⚡", text: "Strike enemies with lightning", short: "Lightning hits", steps: [2, 43, 60] },
        isra: { m: "frozeK", icon: "❄️", text: "Defeat enemies you froze", short: "Frozen, then down", steps: [2, 27, 33] },
        pell: { m: "pullK", icon: "🧲", text: "Defeat enemies you pulled", short: "Pulled, then down", steps: [1, 11, 16] },
        cass: { m: "cryK", icon: "🎺", text: "Defeat enemies during a war cry", short: "War-cry kills", steps: [1, 20, 30] },
        tobb: { m: "mg", icon: "⭐", text: "Merge units (★2 or ★3)", short: "Merges", steps: [1, 9, 12] },
        wick: { m: "sd", icon: "💰", text: "Sell units", short: "Units sold", steps: [1, 3, 7] },
        oswin: { m: "ig", icon: "🏦", text: "Earn interest gold", short: "Interest 💰", steps: [2, 14, 20] },
        bess: { m: "wins", icon: "🏆", text: "Win fights", short: "Fights won", steps: [1, 9, 10] },
        durra: { m: "eq", icon: "🎒", text: "Units wearing equipment defeat enemies", short: "Kills in gear", steps: [3, 45, 65] },
        amsel: { m: "level", icon: "⬆️", text: "Reach a level", short: "Level", steps: [5, 8, 9] },
        twins: { m: "m3", icon: "🌟", text: "Make ★3 units", short: "★3 units", steps: [1, 5, 7] },
        gerrit: { m: "all", icon: "⚔️", text: "Defeat enemy units", short: "Kills", steps: [3, 40, 58] },
        vane: { m: "mark", icon: "🤺", text: "Your marked champion defeats enemies", short: "Champion's kills", steps: [1, 14, 20] }
    };
    const CH_KEPT = { mg: 1, sd: 1, ig: 1, m3: 1, level: 1 }; // (kept on you as the match goes — the rest are added up after each round's fights)
    const CH_MANY = { Undead: "Undead", Marksman: "Marksmen", Support: "Support units" };
    const chFits = (c, u) => !!u && (u.faction === c.tr || (u.role || classOf(u)) === c.tr);
    // a commander's challenge: { k, m, tr?, icon, text, short (for a small tile), steps } (or null)
    const CH_OFF = { m: "all", icon: "⚔️", text: "Defeat enemy units", short: "Kills", steps: [3, 40, 58] }; // (📅 a kill challenge whose kind is out this season)
    function chOf(k, season) {
        const C = Object.prototype.hasOwnProperty.call(CMD_CH, k) && COMMANDERS[k], x = C && CMD_CH[k];
        if (!x) return null;
        if (x.m === "kill" && cmdOff(k, season)) return { k, ...CH_OFF, steps: CH_OFF.steps.slice() };
        if (x.m !== "kill") return { k, ...x };
        const T = TRAITS[C.trait];
        return { k, m: "kill", tr: C.trait, icon: T.icon, text: `${CH_MANY[C.trait] || T.name + "s"} defeat enemy units`, short: `${T.name} kills`, steps: x.steps };
    }
    const chText = (c) => `${c.icon} ${c.text}`;
    function chOffer(cat, st, p, step) {
        const c = chOf(p.cmd && p.cmd.k, st.season), r = rng(`choffer:${st.rk}:${p.id}:${step}`);
        const item = { t: "item", it: pick(r, ITEM_KEYS) };
        const costs = [[1, 2], [3], [4, 5]][step - 1] || [4, 5], left = (u) => !u.dummy && costs.includes(u.cost) && st.pool[u.key] > 0;
        let keys = Object.values(cat).filter(u => left(u) && (!c || c.m !== "kill" || chFits(c, u))).map(u => u.key).sort();
        if (!keys.length) keys = Object.values(cat).filter(left).map(u => u.key).sort();
        const unit = keys.length ? { t: "unit", k: pick(r, keys) } : { t: "gold", n: 2 + step * 3 };
        const third = step === 1 ? { t: "next", n: 4 } : step === 2 ? (r() < 0.5 ? { t: "xp", n: 8 } : { t: "next", n: 7 })
            : (p.extra || 0) < EXTRA_MAX && r() < 0.5 ? { t: "slot" } : { t: "next", n: 12 };
        return { ch: 1, step, list: [item, lockOffer(cat, st, p, step) || unit, third] };
    }
    /* 🔓 a random locked troop, in a challenge reward's troop place: LOCK_PCT% of the time, each step on its own (so it
       can come at all 3, or none) — one of the season's locked units, each as likely (1 in however many are locked), and
       ★ by the step: ★1 at the 1st, ★2 at the 2nd, ★3 at the 3rd. Its card doesn't say which till it's taken; you can
       take one of the other two instead. (2026-12-22, the user's pick — it was your banner's faction's, at ★1.) */
    function lockOffer(cat, st, p, step) {
        if (!st.locked) return null;
        const r = rng(`chlock:${st.rk}:${p.id}:${step}`);
        if (r() * 100 >= LOCK_PCT) return null;
        const can = Object.values(st.locked).filter(k => cat[k] && !cat[k].dummy).sort();
        if (!can.length) return null;
        return { t: "unit", k: pick(r, can), s: Math.max(1, Math.min(3, step)), lock: 1 };
    }
    // what this round's fights added to a challenge (d: { kills, won, s: the fights' stats for your side })
    function chGain(cat, c, d) {
        if (!d) return 0;
        if (c.m === "kill") return (d.kills || []).filter(k => chFits(c, cat[k])).length;
        if (c.m === "all") return (d.kills || []).length;
        if (c.m === "wins") return d.won ? 1 : 0;
        return Math.round((d.s && d.s[c.m]) || 0);
    }
    // after a round's fights: counted — every step reached, a reward to pick
    function chAdvance(cat, st, p, d) {
        if (!st.ch) return; // (a match from before them — one from the three-challenge update (st.ch a list) goes on with this)
        const c = chOf(p.cmd && p.cmd.k, st.season);
        if (!c) return;
        p.cq = CH_KEPT[c.m] ? (c.m === "level" ? p.level : p[c.m] || 0) : (p.cq || 0) + chGain(cat, c, d);
        p.cs = p.cs || 0;
        while (p.cs < c.steps.length && p.cq >= c.steps[p.cs]) { p.cs++; give(p, chOffer(cat, st, p, p.cs)); }
    }
    // this round's fights: [a, b, ghost] — not the same as last round when it can be helped; one left over fights a copy of someone
    // already knocked out (2026-12-29: never a copy of someone still in — they have their own fight; their team as they went out, `copy`)
    function makePairs(st) {
        const live = st.players.filter(p => p.alive);
        const r = rng(`pair:${st.seed}:${st.round}`);
        const order = shuffle(r, live.map(p => p.id));
        const pairs = [];
        while (order.length >= 2) {
            const a = order.shift();
            let j = order.findIndex(b => st.players[a].last == null || st.players[a].last.vs !== b);
            if (j < 0) j = 0;
            pairs.push([a, order.splice(j, 1)[0], false]);
        }
        if (order.length) {
            const a = order[0], out = st.players.filter(p => !p.alive && Array.isArray(p.copy) && p.copy.length);
            const ghost = pick(r, out.length ? out : live.filter(p => p.id !== a)).id; // (nobody out with a team kept — a match from before copies were kept: someone still in, as it was)
            pairs.push([a, ghost, true]);
        }
        return pairs;
    }
    // the team a player fights with: theirs — or, a copy of someone knocked out, the team they went out with
    const fightBoard = (st, id, ghost) => { const P = st.players[id]; return ghost && P && !P.alive && Array.isArray(P.copy) ? P.copy : (P ? P.board : []); };
    // who a player fights this round: { vs, ghost, side } (side 0: they're "a")
    function opponentOf(st, pid) {
        const p = (st.pairs || []).find(x => x[0] === pid || x[1] === pid);
        if (!p) return null;
        return p[0] === pid ? { vs: p[1], ghost: p[2], side: 0 } : { vs: p[0], ghost: false, side: 1, copied: p[2] };
    }

    /* ---------------- planning: every move you can make ---------------- */
    const onBoard = (p, x, y) => p.board.find(u => u.x === x && u.y === y) || null;
    const inHalf = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < COLS && y >= 0 && y < ROWS;
    // three of a kind at the same ★ (board and bench) → one a ★ higher, where the first one was
    function mergeAll(p) {
        let merged = [];
        const need = mergeNeed(p.cmd);
        for (let guard = 0; guard < 6; guard++) {
            const groups = {};
            p.board.forEach((u, i) => { (groups[u.k + "|" + u.s] = groups[u.k + "|" + u.s] || []).push({ where: "board", i, u }); });
            p.bench.forEach((u, i) => { if (u) (groups[u.k + "|" + u.s] = groups[u.k + "|" + u.s] || []).push({ where: "bench", i, u }); });
            const g = Object.values(groups).find(list => list.length >= need && list[0].u.s < 3);
            if (!g) break;
            const three = g.slice(0, need), keep = three.find(x => x.where === "board") || three[0], up = { k: keep.u.k, s: keep.u.s + 1 };
            // take the other two away (bench slots emptied, board units removed), then upgrade the kept one
            const drop = three.filter(x => x !== keep);
            // 🎒 their equipment: the kept one keeps its own (or takes theirs); the rest back to the bag
            const worn = drop.map(x => x.u.it).filter(Boolean);
            if (keep.u.it) up.it = keep.u.it; else if (worn.length) up.it = worn.shift();
            worn.forEach(it => (p.items = p.items || []).push(it));
            drop.filter(x => x.where === "bench").forEach(x => { p.bench[x.i] = null; });
            const boardDrop = new Set(drop.filter(x => x.where === "board").map(x => x.u));
            if (keep.where === "board") { keep.u.s = up.s; if (up.it) keep.u.it = up.it; } else { p.bench[keep.i] = up; }
            p.board = p.board.filter(u => !boardDrop.has(u));
            merged.push(up);
            if (String(up.k).indexOf("dummy") !== 0) { p.mg = (p.mg || 0) + 1; if (up.s === 3) p.m3 = (p.m3 || 0) + 1; } // (⭐ 🌟 for 🎯 a challenge — not a 🎯 dummy's)
        }
        return merged;
    }
    const units = (p) => [...p.board, ...p.bench.filter(Boolean)];
    const withIt = (u, it) => { if (it) u.it = it; return u; }; // (a unit moved keeps its 🎒 equipment)
    // one planning move; throws if it isn't allowed. a: { t: "buy", i } | { t: "sell", from, i } |
    // { t: "xp" } | { t: "move", from, i, to, x, y, slot } |
    // { t: "pick", i } (🎁 a rest stage's reward) | { t: "equip", n, from, i } (🎒 the bag's n-th onto a unit) | { t: "unequip", from, i } |
    // { t: "shift", from, i } (🔮 Transmute)
    function planAction(cat, st, pid, a) {
        if (st.over) throw new Error("The match is over.");
        const p = st.players[pid];
        if (!p || !p.alive) throw new Error("You're out of this match.");
        if (!a || typeof a !== "object") throw new Error("What do you want to do?");
        if (a.t === "buy") {
            const i = a.i, key = Number.isInteger(i) ? p.shop[i] : null;
            if (!key) throw new Error("Nothing to buy there.");
            const u = cat[key];
            const price = p.fp > 0 ? 0 : priceOf(u); // (🎁 Free Pick: the round's first)
            if (p.gold < price) throw new Error("Not enough gold.");
            if (!(st.pool[key] > 0)) throw new Error("None of those left.");
            let slot = p.bench.slice(0, benchSize(p.level)).indexOf(null);
            // a full bench can still take one that makes a merge (three — 👯 or two)
            const need = mergeNeed(p.cmd);
            if (slot < 0) {
                const same = units(p).filter(x => x.k === key && x.s === 1).length;
                if (same < need - 1) throw new Error("Your bench is full.");
                slot = -1;
            }
            p.gold -= price; p.fp = 0; st.pool[key]--; p.shop[i] = null;
            let inline = 0;
            if (slot >= 0) p.bench[slot] = { k: key, s: 1 };
            else { // merge straight away, with the two (👯 one) you have
                const two = [...p.board.map((x, j) => ({ where: "board", j, x })), ...p.bench.map((x, j) => ({ where: "bench", j, x }))].filter(o => o.x && o.x.k === key && o.x.s === 1).slice(0, need - 1);
                const keep = two.find(o => o.where === "board") || two[0];
                two.filter(o => o !== keep).forEach(o => { if (o.x.it) { if (keep.x.it) (p.items = p.items || []).push(o.x.it); else keep.x.it = o.x.it; } if (o.where === "bench") p.bench[o.j] = null; else p.board = p.board.filter(x => x !== o.x); });
                keep.x.s = 2; inline = 1; p.mg = (p.mg || 0) + 1; // (⭐ for 🎯 a challenge)
            }
            const merged = mergeAll(p);
            // ✨ Merge Bounty: every merge pays (+1 a ★2, +3 a ★3)
            const real = merged.filter(m => !cat[m.k].dummy), tobb = perkOf(p.cmd, "mergegold");
            const bounty = (st.mode === "bounty" ? inline + real.reduce((g, m) => g + (m.s === 3 ? 3 : 1), 0) : 0)
                + (tobb ? inline + real.reduce((g, m) => g + (m.s === 3 ? tobb : 1), 0) : 0); // (🪙 Merchant Tobb: every merge pays too)
            p.gold += bounty;
            // the shop changes with every buy
            p.rolls++; p.shop = rollShop(cat, st, pid, p.rolls);
            return { merged, bounty };
        }
        if (a.t === "sell") {
            const list = a.from === "board" ? p.board : a.from === "bench" ? p.bench : null;
            const u = list && Number.isInteger(a.i) ? list[a.i] : null;
            if (!u) throw new Error("Nothing to sell there.");
            const full = p.free > 0 && !cat[u.k].dummy; // (✨ Sefa, 🎲 Wick: all of it back)
            p.gold += sellValue(cat, u, st.mode, mergeNeed(p.cmd), full);
            if (full) p.free--;
            if (!cat[u.k].dummy) p.sd = (p.sd || 0) + 1; // (💰 for 🎯 Wick's challenge)
            toPool(cat, st, u, mergeNeed(p.cmd));
            if (u.it) (p.items = p.items || []).push(u.it); // 🎒 its equipment back to the bag
            if (a.from === "board") p.board.splice(a.i, 1); else p.bench[a.i] = null;
            return {};
        }
        if (a.t === "pick") { if (!p.offer) throw new Error("No reward to pick."); return { took: takeOffer(st, p, a.i) }; }
        if (a.t === "equip" || a.t === "unequip") {
            const list = a.from === "board" ? p.board : a.from === "bench" ? p.bench : null;
            const u = list && Number.isInteger(a.i) ? list[a.i] : null;
            if (!u) throw new Error("No unit there.");
            p.items = p.items || [];
            if (a.t === "unequip") { if (!u.it) throw new Error("It isn't wearing anything."); p.items.push(u.it); delete u.it; return {}; }
            const it = Number.isInteger(a.n) ? p.items[a.n] : null;
            if (!it) throw new Error("No such item.");
            p.items.splice(a.n, 1);
            if (u.it) p.items.push(u.it); // (swapped: what it wore, back to the bag)
            u.it = it;
            return {};
        }
        if (a.t === "shift") { // 🔮 Transmute: a different troop or hero of the same cost (from those left), its ★ and equipment kept — once a round
            if (st.mode !== "shift") throw new Error("There's no 🔮 Transmute tile this match.");
            if (!(p.sh > 0)) throw new Error("🔮 Transmute's been used this round — it's back next round.");
            const list = a.from === "board" ? p.board : a.from === "bench" ? p.bench : null;
            const u = list && Number.isInteger(a.i) ? list[a.i] : null;
            if (!u) throw new Error("No unit there.");
            if (cat[u.k].dummy) throw new Error("A training dummy can't be transmuted.");
            const need = mergeNeed(p.cmd), n = copiesOf(u.s, need), was = u.k;
            const keys = Object.values(cat).filter(c => !c.dummy && c.cost === cat[u.k].cost && c.key !== u.k && st.pool[c.key] >= n).map(c => c.key).sort();
            if (!keys.length) throw new Error("No other unit of that cost is left to turn it into.");
            const k = pick(rng(`shift:${st.rk}:${pid}`), keys); // (the round's: the page and the server get the same one)
            toPool(cat, st, u, need); st.pool[k] -= n; u.k = k; p.sh = 0;
            return { from: was, to: k, merged: mergeAll(p) };
        }
        if (a.t === "reroll" || a.t === "lock") throw new Error("The shop changes with every buy now — buy and sell to see new units."); // (gone in BUILD 8)
        if (a.t === "xp") {
            if (p.level >= MAX_LEVEL) throw new Error("You're at the top level.");
            const cost = levelCost(p); // (⬆️ Level up: the XP still needed — 📚 Amsel: less)
            if (p.gold < cost) throw new Error("Not enough gold.");
            p.gold -= cost; addXp(p, XP_TO_NEXT[p.level] - p.xp);
            return {};
        }
        if (a.t === "move") {
            const fromBench = a.from === "bench", list = fromBench ? p.bench : a.from === "board" ? p.board : null;
            const u = list && Number.isInteger(a.i) ? list[a.i] : null;
            if (!u) throw new Error("Nothing there to move.");
            if (a.to === "board") {
                if (!inHalf(a.x, a.y)) throw new Error("That's not your side of the board.");
                const tk = tileAt(st, a.x, a.y);
                if (tk) throw new Error(tk === "pit" ? "🕳️ That's a pit — nobody can stand on it." : "🌌 That's a portal — nobody can stand on it.");
                const there = onBoard(p, a.x, a.y);
                if (fromBench) {
                    if (there) { // swap (a 🎯 dummy's free spot can't be swapped for a unit when you're full)
                        if (boardUsed(cat, p.board.map(b => (b === there ? u : b))) > Math.max(fieldMax(p), boardUsed(cat, p.board))) throw new Error(fullMsg(p));
                        p.bench[a.i] = withIt({ k: there.k, s: there.s }, there.it); there.k = u.k; there.s = u.s; if (u.it) there.it = u.it; else delete there.it; return {};
                    }
                    if (boardUsed(cat, [...p.board, u]) > fieldMax(p)) throw new Error(fullMsg(p));
                    p.bench[a.i] = null; p.board.push(withIt({ k: u.k, s: u.s, x: a.x, y: a.y }, u.it));
                    return {};
                }
                if (there && there !== u) { there.x = u.x; there.y = u.y; }
                u.x = a.x; u.y = a.y;
                return {};
            }
            if (a.to === "bench") {
                const slot = a.slot;
                if (!Number.isInteger(slot) || slot < 0 || slot >= benchSize(p.level)) throw new Error(slot >= 0 && slot < BENCH ? "That bench slot opens at a higher level." : "No such bench slot.");
                if (fromBench) { const t = p.bench[slot]; p.bench[slot] = u; p.bench[a.i] = t; return {}; }
                const t = p.bench[slot];
                if (t) { p.board[a.i] = withIt({ k: t.k, s: t.s, x: u.x, y: u.y }, t.it); } else p.board.splice(a.i, 1);
                p.bench[slot] = withIt({ k: u.k, s: u.s }, u.it);
                return {};
            }
            throw new Error("Move it where?");
        }
        throw new Error("Unknown move.");
    }

    /* ---------------- the fight ---------------- */
    // the fight's board: 8 rows × 7. Side 0 (a) on rows 4–7 (your row 0 = row 4,
    // the front), side 1 (b) on rows 3–0, mirrored, facing you.
    // ⏩ MAX_TICKS (40 s): overtime from there — every blow 2% harder each tick (twice as hard 5 s in), so it ends;
    // HARD_TICKS: a backstop (the most ❤️ left, as a share, wins) that a real fight never gets near
    const FIGHT_ROWS = 8, TICKS = 10, MAX_TICKS = 400, HARD_TICKS = 3000, OT_RAMP = 50, MOVE_TICKS = 4;
    const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    function fighters(cat, board, side, traits, cmd) {
        const x = cmdPerk(cmd) || { perk: null, v: 0 }, cp = (perk) => (x.perk === perk ? x.v : 0); // 👑 its commander's perk
        // 🤺 Duelist Vane: the dearest unit on the board (the most 💰 in it — then the first)
        let marked = -1;
        if (cp("mark")) board.forEach((u, i) => { if (marked < 0 || paidFor(cat, u) > paidFor(cat, board[marked])) marked = i; });
        return board.map((u, ui) => {
            const c = cat[u.k], m = STAR_MULT[u.s] || 1, ab = c.ability, tal = c.talent;
            let hp = c.hp * m, atk = c.atk * m, def = c.def, aspd = c.aspd, spell = 1, steal = 0, first = 0.25; // (its first comes early: a quarter of its countdown)
            const t = (name) => (traits[name] && traits[name].tier ? traits[name].val : 0);
            if (c.faction === "Human") def += t("Human");
            if (c.faction === "Undead") steal = t("Undead");
            if (c.faction === "Mage" && t("Mage")) { spell += t("Mage") / 100; first = 0.1; }
            if (c.faction === "Demon") atk *= 1 + t("Demon") / 100;
            if (c.faction === "Elevate") hp *= 1 + t("Elevate") / 100;
            const role = c.role || classOf(c);
            if (role === "Brawler") hp *= 1 + t("Brawler") / 100;
            if (role === "Assassin") atk *= 1 + t("Assassin") / 100;
            if (role === "Marksman") aspd *= 1 + t("Marksman") / 100;
            if (tal && tal.kind === "atk") atk *= 1 + tal.val / 100;
            if (tal && tal.kind === "hp") hp *= 1 + tal.val / 100;
            if (tal && tal.kind === "def") def += tal.val;
            // 🎒 what it's wearing
            let thorns = tal && tal.kind === "thorns" ? tal.val : 0, dodge = tal && tal.kind === "dodge" ? tal.val : 0;
            const it = u.it;
            atk *= 1 + (cp("atk") + skinBuff(cmd, "atk")) / 100; hp *= 1 + (cp("hp") + skinBuff(cmd, "hp")) / 100 + cp("tile") / 100; aspd *= 1 + cp("haste") / 100; // (🎨 🔥 Ember, ❄️ Frost: +2%)
            if (cp("twins") && u.s >= 2) { atk *= cp("twins") / 100; hp *= cp("twins") / 100; } // 👯 merged from 2: weaker
            if (ui === marked) { atk *= 1 + cp("mark") / 100; hp *= 1 + cp("mark") / 100; } // 🤺
            if (it === "blade") atk *= 1.25;
            else if (it === "heart") hp *= 1.3;
            else if (it === "plate") def += 35;
            else if (it === "gloves") aspd *= 1.3;
            else if (it === "fang") steal += 20;
            else if (it === "orb") { spell += 0.4; first = Math.min(first, 0.1); }
            else if (it === "thorns") thorns += 25;
            else if (it === "cloak") dodge = Math.min(60, dodge + 20);
            else if (it === "scope") atk *= 1.15;
            hp = Math.round(hp); atk = Math.round(atk);
            const range = c.range + (it === "scope" ? 1 : 0);
            const x = side === 0 ? u.x : COLS - 1 - u.x, y = side === 0 ? 4 + u.y : 3 - u.y;
            const cdMax = Math.round(ab.cd * TICKS * (it === "hourglass" ? 0.75 : 1) * (role === "Caster" ? 1 - t("Caster") / 100 : 1));
            const guard = role === "Guardian" ? t("Guardian") : 0, shield = Math.round(hp * (Math.max(it === "bulwark" ? 30 : 0, guard) + cp("shield")) / 100);
            return { k: u.k, s: u.s, side, x, y, hp, max: hp, atk, def, range, cd: Math.max(3, Math.round(TICKS / aspd)), next: Math.round(TICKS / aspd / 2),
                ab: ab.kind, abName: ab.name, cdMax, cdLeft: Math.round(cdMax * first), spell, steal, splash: c.splash,
                thorns, dodge, talent: tal ? tal.name : null, it: it || null,
                shield, shieldT: shield ? 40 : 0, moveT: 0, stunT: 0, fearT: 0, rallyT: 0, summon: false, role,
                rise: it === "phoenix", crit: it === "axe" ? 25 : 0, stunEvery: it === "mace" ? 4 : 0, hits: 0,
                regen: (it === "moss" ? 3 : 0) + t("Support") + cp("mend"), exec: it === "reaper" ? 60 : 0, ambush: cp("ambush"), mark: ui === marked };
        });
    }
    // a vs b (boards of { k, s, x, y, it? }; cmds: [a's 👑 commander, b's] — { k, lv } or null): { winner: 0 | 1 | null (only if even the backstop's reached, dead level),
    // survivors: [stars of a's, b's], standing: [how many of a's, b's are still up — summons too], ticks, overtime, events? }
    // mode: 🎲 the match's (☠️ mist, 🔥 stand, 🌀 blink change a fight)
    // events (recorded): [t, "move", id, x, y, leap?] · [t, "hit", from, to, dmg, hpLeft, "a" attack | "s" ability | "r" thorns] ·
    // [t, "miss", from, to] · [t, "die", id] · [t, "skill", id, kind, targetId] · [t, "heal", id, amount, hp] ·
    // [t, "shield", id, amount] · [t, "stun", id, untilTick] · [t, "fear", id, untilTick] · [t, "rally", id, untilTick] ·
    // [t, "summon", id, k, x, y, hp, side, fromId] · [t, "overtime"] · [t, "mist"] (☠️ it starts) · [t, "poison", id, dmg, hpLeft] ·
    // [t, "stand", id] (🔥 the last of its side) · [t, "blink", id] (🌀 then a "move" with leap) ·
    // [t, "fall", id] (🕳️ walked into a pit — then its "die") · [t, "portal", id] (🌌 stepped on one — then a "move" with leap to the other end)
    function fight(cat, boardA, boardB, seed, record, cmds, mode, season, tiles) { // (season: 📅 its team bonuses; tiles: 🕳️ 🌌 the match's — st.tl)
        const ca = (cmds && cmds[0]) || null, cb = (cmds && cmds[1]) || null;
        const ta = traitsOf(boardA.map(u => cat[u.k]), cmdTrait(ca), season), tb = traitsOf(boardB.map(u => cat[u.k]), cmdTrait(cb), season);
        const all = [...fighters(cat, boardA, 0, ta, ca), ...fighters(cat, boardB, 1, tb, cb)];
        all.forEach((f, i) => { f.id = i; });
        const start = record ? all.map(f => ({ id: f.id, k: f.k, s: f.s, side: f.side, x: f.x, y: f.y, hp: f.max, ab: f.ab, abName: f.abName, cdMax: f.cdMax, cdLeft: f.cdLeft, talent: f.talent, it: f.it })) : null;
        const r = rng("fight:" + seed);
        const ev = record ? [] : null, kills = [[], []];
        const stats = [0, 1].map(() => ({ fire: 0, block: 0, heal: 0, raise: 0, wolfD: 0, storm: 0, frozeK: 0, pullK: 0, cryK: 0, eq: 0, mark: 0, mend: 0, stand: 0, fell: 0, gate: 0 })); // (🎯 what each side's commander and units did)
        const alive = (side) => all.filter(f => f.hp > 0 && f.side === side);
        // 🕳️ 🌌 the match's tiles on both halves (a half's x, y → the fight's: yours as they are, theirs mirrored); a portal's other
        // end: the same tile on the other half. Nothing's put on a tile (free) — but walking (open) can take a unit onto one
        const onFight = (side, hx, hy) => (side === 0 ? [hx, 4 + hy] : [COLS - 1 - hx, 3 - hy]);
        const pits = new Set(), gates = new Map(), T = tiles && (mode === "pit" || mode === "portal") ? tiles : null;
        if (T) {
            (T.pit || []).forEach(([hx, hy]) => [0, 1].forEach(s => pits.add(onFight(s, hx, hy).join(","))));
            (T.portal || []).forEach(([hx, hy]) => { const a = onFight(0, hx, hy), b = onFight(1, hx, hy); gates.set(a.join(","), b); gates.set(b.join(","), a); });
        }
        const open = (x, y) => x >= 0 && x < COLS && y >= 0 && y < FIGHT_ROWS && !all.some(g => g.hp > 0 && g.x === x && g.y === y);
        const free = (x, y) => open(x, y) && !pits.has(x + "," + y) && !gates.has(x + "," + y);
        const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
        let t = 0;
        if (ev) all.forEach(f => { if (f.shield > 0) ev.push([0, "shield", f.id, f.shield]); }); // 🧱🛡️ shielded from the start
        // 🥷 Assassins leap onto the enemy's back row as it starts (beside the one farthest from them)
        all.filter(f => f.role === "Assassin").forEach(f => {
            const back = all.filter(g => g.side !== f.side).sort((a, b) => cheb(f, b) - cheb(f, a) || a.id - b.id)[0];
            const spot = back && DIRS.map(([dx, dy]) => [back.x + dx, back.y + dy]).find(([x, y]) => free(x, y));
            if (spot) { f.x = spot[0]; f.y = spot[1]; if (ev) ev.push([0, "move", f.id, f.x, f.y, 1]); }
        });
        const hit = (from, to, raw, how) => {
            if (to.hp <= 0) return;
            if (how === "a" && to.dodge && r() * 100 < to.dodge) { if (ev) ev.push([t, "miss", from.id, to.id]); return; }
            if (from.exec && how !== "r" && to.hp < to.max * 0.35) raw *= 1 + from.exec / 100; // ☠️ a foe that's nearly down
            if (from.crit && how === "a" && r() * 100 < from.crit) raw *= 2; // 🪓
            if (from.ambush && how !== "r" && t < 3 * TICKS) raw *= 1 + from.ambush / 100; // 🥷 the first 3 s
            if (from.cryT > t && how !== "r") raw *= 1 + from.cryV / 100; // 🎺 a war cry
            const ot = t >= MAX_TICKS && how !== "r" ? 1 + (t - MAX_TICKS) / OT_RAMP : 1; // ⏩ overtime: harder and harder
            let dmg = Math.max(1, Math.round((how === "s" ? raw : raw * 100 / (100 + to.def)) * ot));
            if (to.shield > 0) { const sh = Math.min(to.shield, dmg); to.shield -= sh; dmg -= sh; if (to.aeg) { const g = Math.min(to.aeg, sh); to.aeg -= g; stats[to.side].block += g; } } // (🛡️ Aegis's part)
            to.hp -= dmg;
            if (from.pow === "wolves" && from.side !== to.side) stats[from.side].wolfD += Math.min(dmg, dmg + to.hp); // (🐺 for 🎯: what it took, not past 0)
            const rose = to.hp <= 0 && to.rise; // 🪶 up again, once
            if (rose) { to.rise = false; to.hp = Math.round(to.max * 0.3); to.stunT = 0; to.fearT = 0; }
            if (from.steal && how !== "r") from.hp = Math.min(from.max, from.hp + Math.round(dmg * from.steal / 100));
            if (ev) ev.push([t, "hit", from.id, to.id, dmg, to.hp > 0 ? to.hp : 0, how]);
            if (rose && ev) ev.push([t, "heal", to.id, to.hp, to.hp]);
            if (to.hp <= 0) {
                if (ev) ev.push([t, "die", to.id]);
                if (from.k && !from.summon && from.side !== to.side) kills[from.side].push(from.k); // (🎯 who defeated it — not a 👑 power, a summon or poison)
                if (from.side !== to.side) { const S = stats[from.side]; if (from.k && !from.summon) { if (from.it) S.eq++; if (from.mark) S.mark++; } if (to.froze) S.frozeK++; if (to.pulled) S.pullK++; if (from.cryT > t) S.cryK++; }
                const P = pw[to.side];
                if (!to.summon && P && P.perk === "raise" && [1, 3].includes(++fell[to.side])) { // 💀 Morth: up again where it fell
                    const sk = summonAt(to.side, "undeadInfantry", to.x, to.y, Math.max(1, Math.round(to.max * P.v / 100)), Math.max(1, Math.round(to.atk * P.v / 100)));
                    stats[to.side].raise++;
                    if (ev) ev.splice(ev.length - 1, 0, [t, "cmd", to.side, "raise", [sk.id]]);
                }
                return;
            }
            if (to.thorns && how === "a" && from.hp > 0) hit(to, from, Math.round(dmg * to.thorns / 100), "r");
        };
        const near = (f, list, d) => list.filter(g => g.hp > 0 && cheb(f, g) <= d);
        // its ability: what it does
        const cast = (f, target, foes, friends) => {
            const p = f.atk * f.spell;
            if (ev) ev.push([t, "skill", f.id, f.ab, target ? target.id : null]);
            if (f.ab === "blast") near(target, foes, 1).forEach(g => hit(f, g, p * 2, "s"));
            else if (f.ab === "strike") hit(f, target, p * 3.5, "s");
            else if (f.ab === "stun") near(target, foes, 1).forEach(g => { hit(f, g, p * 1.5, "s"); if (g.hp > 0) { g.stunT = t + 20; if (ev) ev.push([t, "stun", g.id, g.stunT]); } });
            else if (f.ab === "fear") near(f, foes, 2).forEach(g => { g.fearT = t + 25; if (ev) ev.push([t, "fear", g.id, g.fearT]); });
            else if (f.ab === "heal") near(f, friends, 2).forEach(g => { const h = Math.min(g.max - g.hp, Math.round(g.max * 0.25 * f.spell)); g.hp += h; stats[f.side].mend += h; if (ev) ev.push([t, "heal", g.id, h, g.hp]); });
            else if (f.ab === "shield" || f.ab === "guard") (f.ab === "guard" ? [f] : near(f, friends, 2)).forEach(g => { g.aeg = 0; g.shield = Math.round(g.max * (f.ab === "guard" ? 0.35 : 0.2) * f.spell); g.shieldT = 40; if (ev) ev.push([t, "shield", g.id, g.shield]); });
            else if (f.ab === "rally") near(f, friends, 2).forEach(g => { g.rallyT = t + 40; if (ev) ev.push([t, "rally", g.id, g.rallyT]); });
            else if (f.ab === "summon") {
                const spot = DIRS.map(([dx, dy]) => [f.x + dx, f.y + dy]).find(([x, y]) => free(x, y));
                if (spot) {
                    const h = Math.round(f.max * 0.35 * f.spell);
                    const m = { k: f.k, s: 0, side: f.side, x: spot[0], y: spot[1], hp: h, max: h, atk: Math.round(f.atk * 0.45), def: 10, range: 1, cd: 12, next: 6,
                        ab: "strike", abName: "", cdMax: 99999, cdLeft: 99999, spell: 1, steal: 0, splash: false, thorns: 0, dodge: 0, talent: null,
                        shield: 0, shieldT: 0, moveT: 0, stunT: 0, fearT: 0, rallyT: 0, summon: true, it: null, id: all.length };
                    all.push(m);
                    if (ev) ev.push([t, "summon", m.id, m.k, m.x, m.y, m.hp, m.side, f.id]);
                }
            }
            else if (f.ab === "leap") {
                const back = foes.slice().sort((a, b) => cheb(f, b) - cheb(f, a) || a.id - b.id)[0];
                const spot = back && DIRS.map(([dx, dy]) => [back.x + dx, back.y + dy]).find(([x, y]) => free(x, y));
                if (spot) { f.x = spot[0]; f.y = spot[1]; if (ev) ev.push([t, "move", f.id, f.x, f.y, 1]); }
                if (back) hit(f, back, p * 2.5, "s");
            }
            else { // volley
                hit(f, target, p * 2, "s");
                shuffle(r, foes.filter(g => g !== target && g.hp > 0)).slice(0, 2).forEach(g => hit(f, g, p, "s"));
            }
        };
        const stood = [false, false], big = [boardA.length > 1, boardB.length > 1];
        /* 👑 the commanders' powers (⚔️ fight powers), from the edge of the board: [t, "cmd", side, perk, [ids]] says one went off
           (then its hits, heals, shields, stuns, moves, summons as usual — a commander's hit comes "from" -1 (yours) or -2) */
        const pw = [cmdPerk(ca), cmdPerk(cb)], fell = [0, 0]; // (a banner's perk is never a power's: the tests check the names)
        const edge = [0, 1].map(side => ({ id: -1 - side, side, hp: 1, steal: 0, exec: 0, crit: 0, ambush: 0, cryT: 0 }));
        const said = (side, ids) => { if (ev) ev.push([t, "cmd", side, pw[side].perk, ids]); };
        const summonAt = (side, k, x, y, hp, atk, range) => {
            const m = { k, s: 0, side, x, y, hp, max: hp, atk, def: 10, range: range || 1, cd: 10, next: 4,
                ab: "strike", abName: "", cdMax: 99999, cdLeft: 99999, spell: 1, steal: 0, splash: false, thorns: 0, dodge: 0, talent: null,
                shield: 0, shieldT: 0, moveT: 0, stunT: 0, fearT: 0, rallyT: 0, summon: true, it: null, id: all.length, pow: pw[side] && pw[side].perk }; // (pow: 🐺 or 💀, for 🎯)
            all.push(m);
            if (ev) ev.push([t, "summon", m.id, m.k, m.x, m.y, m.hp, m.side, -1 - side]);
            return m;
        };
        // 🐺 Orin's wolves: as the fight starts, on free squares in front of your line (nearest the middle, then the centre)
        [0, 1].forEach(side => {
            if (!pw[side] || pw[side].perk !== "wolves") return;
            const mine = alive(side); if (!mine.length) return;
            const top = mine.slice().sort((a, b) => b.max - a.max || a.id - b.id)[0], v = pw[side].v / 100;
            const spots = [];
            for (let y = 0; y < FIGHT_ROWS; y++) for (let x = 0; x < COLS; x++) if ((side === 0 ? y >= 4 : y <= 3) && free(x, y)) spots.push([x, y]);
            const fr = side === 0 ? (y) => y : (y) => -y;
            const ids = spots.sort((a, b) => fr(a[1]) - fr(b[1]) || Math.abs(a[0] - 3) - Math.abs(b[0] - 3) || a[0] - b[0]).slice(0, 2).map(([x, y]) => summonAt(side, "wolf", x, y, Math.max(1, Math.round(top.max * v)), Math.max(1, Math.round(top.atk * v))).id);
            if (ids.length) { const e = ev && ev.length; said(side, ids); if (ev) ev.splice(e - ids.length, 0, ev.pop()); } // (the "cmd" first, then its wolves)
        });
        const powers = () => [0, 1].forEach(side => {
            const x = pw[side]; if (!x) return;
            const foes = alive(1 - side), mine = alive(side), v = x.v;
            if (!foes.length || !mine.length) return;
            if (x.perk === "fireball" && t >= 30 && (t - 30) % 60 === 0) { // 🔥 the 2×2 with the most enemies
                let best = null, bn = 0;
                for (let y0 = 0; y0 < FIGHT_ROWS - 1; y0++) for (let x0 = 0; x0 < COLS - 1; x0++) {
                    const n = foes.filter(g => g.x >= x0 && g.x <= x0 + 1 && g.y >= y0 && g.y <= y0 + 1).length;
                    if (n > bn) { bn = n; best = [x0, y0]; }
                }
                const hitList = foes.filter(g => g.x >= best[0] && g.x <= best[0] + 1 && g.y >= best[1] && g.y <= best[1] + 1);
                said(side, hitList.map(g => g.id)); stats[side].fire += hitList.length; hitList.forEach(g => hit(edge[side], g, g.max * v / 100, "s"));
            } else if (x.perk === "storm" && t >= 40 && (t - 40) % 70 === 0) { // ⚡ the healthiest, then the nearest to the last one hit
                const chain = [foes.slice().sort((a, b) => b.hp - a.hp || a.id - b.id)[0]];
                while (chain.length < 3) { const last = chain[chain.length - 1], next = foes.filter(g => !chain.includes(g)).sort((a, b) => cheb(last, a) - cheb(last, b) || a.id - b.id)[0]; if (!next) break; chain.push(next); }
                said(side, chain.map(g => g.id)); stats[side].storm += chain.length; chain.forEach(g => hit(edge[side], g, g.max * v / 100, "s"));
            } else if (x.perk === "frost" && t === 30) { // ❄️ the 3 nearest your units
                const near3 = foes.slice().sort((a, b) => Math.min(...mine.map(m => cheb(m, a))) - Math.min(...mine.map(m => cheb(m, b))) || a.id - b.id).slice(0, 3);
                said(side, near3.map(g => g.id)); near3.forEach(g => { g.froze = true; g.stunT = Math.max(g.stunT, t + v); if (ev) ev.push([t, "stun", g.id, g.stunT]); });
            } else if (x.perk === "aegis" && t >= 20 && (t - 20) % 50 === 0) { // 🛡️ the most hurt (its share of HP)
                const g = mine.slice().sort((a, b) => a.hp / a.max - b.hp / b.max || a.id - b.id)[0], sh = Math.round(g.max * v / 100);
                said(side, [g.id]); if (sh >= g.shield) g.aeg = sh; g.shield = Math.max(g.shield, sh); g.shieldT = 40; if (ev) ev.push([t, "shield", g.id, g.shield]);
            } else if (x.perk === "mercy" && t >= 40 && (t - 40) % 40 === 0) { // 💖 the most hurt, if anyone is
                const g = mine.slice().sort((a, b) => a.hp / a.max - b.hp / b.max || a.id - b.id)[0];
                if (g.hp >= g.max) return;
                const h = Math.min(g.max - g.hp, Math.round(g.max * v / 100)); said(side, [g.id]); g.hp += h; stats[side].heal += h; if (ev) ev.push([t, "heal", g.id, h, g.hp]);
            } else if (x.perk === "pull" && t >= 50 && (t - 50) % 80 === 0) { // 🧲 the enemy farthest from your units, beside your sturdiest
                const far = foes.slice().sort((a, b) => Math.min(...mine.map(m => cheb(m, b))) - Math.min(...mine.map(m => cheb(m, a))) || a.id - b.id)[0];
                const host = mine.slice().sort((a, b) => b.hp - a.hp || a.id - b.id)[0];
                const spot = DIRS.map(([dx, dy]) => [host.x + dx, host.y + dy]).find(([x2, y2]) => free(x2, y2));
                if (!spot) return;
                said(side, [far.id]); far.x = spot[0]; far.y = spot[1]; far.moveT = 0; far.pulled = true;
                if (ev) ev.push([t, "move", far.id, far.x, far.y, 1]);
                hit(edge[side], far, far.max * v / 100, "s"); if (far.hp <= 0) return;
                far.stunT = Math.max(far.stunT, t + v); if (ev) ev.push([t, "stun", far.id, far.stunT]);
            } else if (x.perk === "warcry" && t >= 20 && (t - 20) % 80 === 0) { // 🎺 everyone hits harder for 3 s
                said(side, mine.map(g => g.id)); mine.forEach(g => { g.cryT = t + 30; g.cryV = v; if (ev) ev.push([t, "rally", g.id, g.cryT]); });
            }
        });
        for (; t < HARD_TICKS; t++) {
            if (!alive(0).length || !alive(1).length) break;
            if (t === MAX_TICKS && ev) ev.push([t, "overtime"]);
            // ☠️ Toxic Mist: from 15 s, every second each unit loses a share of its HP — 3%, then 1% more each second
            if (mode === "mist" && t >= MIST_AT && (t - MIST_AT) % TICKS === 0) {
                if (t === MIST_AT && ev) ev.push([t, "mist"]);
                const pct = 3 + (t - MIST_AT) / TICKS;
                all.filter(f => f.hp > 0).forEach(f => {
                    const dmg = Math.max(1, Math.round(f.max * pct / 100));
                    f.hp -= dmg;
                    if (ev) ev.push([t, "poison", f.id, dmg, f.hp > 0 ? f.hp : 0]);
                    if (f.hp <= 0) { if (ev) ev.push([t, "die", f.id]); }
                });
                if (!alive(0).length || !alive(1).length) break;
            }
            // 🔥 Last Stand: the last unit up on a side (that had more than one) — once: harder, faster, healed a little
            if (mode === "stand") [0, 1].forEach(side => {
                const left = alive(side);
                if (stood[side] || !big[side] || left.length !== 1) return;
                const f = left[0]; stood[side] = true;
                f.atk = Math.round(f.atk * (1 + STAND_ATK / 100)); f.cd = Math.max(2, Math.round(f.cd / 1.3));
                const h = Math.min(f.max - f.hp, Math.round(f.max * 0.3)); f.hp += h;
                if (ev) { ev.push([t, "stand", f.id]); if (h) ev.push([t, "heal", f.id, h, f.hp]); }
            });
            powers(); // 👑
            if (!alive(0).length || !alive(1).length) break;
            // 🌀 Blink: every 5 s, one unit on each side (at random) teleports beside the enemy farthest from it
            if (mode === "blink" && t && t % BLINK_EVERY === 0) [0, 1].forEach(side => {
                const mine = alive(side), foes = alive(1 - side);
                if (!mine.length || !foes.length) return;
                const f = mine[Math.floor(r() * mine.length)];
                const back = foes.slice().sort((a, b) => cheb(f, b) - cheb(f, a) || a.id - b.id)[0];
                const spot = DIRS.map(([dx, dy]) => [back.x + dx, back.y + dy]).find(([x, y]) => free(x, y));
                if (spot) { f.x = spot[0]; f.y = spot[1]; f.moveT = 0; if (ev) { ev.push([t, "blink", f.id]); ev.push([t, "move", f.id, f.x, f.y, 1]); } }
            });
            const order = all.filter(f => f.hp > 0);
            for (const f of order) {
                if (f.hp <= 0) continue;
                if (f.shieldT > 0 && --f.shieldT === 0) { f.shield = 0; f.aeg = 0; }
                if (f.regen && t % TICKS === 0 && t && f.hp < f.max) { const h = Math.min(f.max - f.hp, Math.round(f.max * f.regen / 100)); f.hp += h; stats[f.side].mend += h; if (ev) ev.push([t, "heal", f.id, h, f.hp]); } // 🌿
                if (f.stunT > t) continue; // stunned: nothing (its countdown waits too)
                const foes = alive(1 - f.side);
                if (!foes.length) break;
                // its target: the nearest (then the lowest id)
                let target = foes[0], best = cheb(f, foes[0]);
                for (const g of foes) { const d = cheb(f, g); if (d < best) { best = d; target = g; } }
                // ⏱ its ability's countdown
                if (--f.cdLeft <= 0) { f.cdLeft = f.cdMax; cast(f, target, foes, alive(f.side)); continue; }
                if (f.fearT > t) continue; // scared: it won't attack
                if (best <= f.range) {
                    if (--f.next > 0) continue;
                    f.next = f.rallyT > t ? Math.max(2, Math.round(f.cd / 1.5)) : f.cd;
                    hit(f, target, f.atk, "a");
                    if (f.stunEvery && ++f.hits % f.stunEvery === 0 && target.hp > 0) { target.stunT = Math.max(target.stunT, t + 10); if (ev) ev.push([t, "stun", target.id, target.stunT]); } // 🔨
                    if (f.splash) foes.filter(g => g !== target && g.hp > 0 && cheb(target, g) <= 1).forEach(g => hit(f, g, f.atk * 0.5, "a"));
                    continue;
                }
                // out of reach: a step towards it (to a free square that's closer)
                if (f.moveT > 0) { f.moveT--; continue; }
                let step = null, sd = best;
                let onPit = false;
                for (const [dx, dy] of DIRS) {
                    const nx = f.x + dx, ny = f.y + dy;
                    if (!open(nx, ny)) continue; // (🕳️ 🌌 a unit walks onto a tile like any other square —
                    const d = Math.max(Math.abs(nx - target.x), Math.abs(ny - target.y)), pit = pits.has(nx + "," + ny);
                    if (d < sd || (d === sd && step && onPit && !pit)) { sd = d; step = [nx, ny]; onPit = pit; } // — but round a 🕳️ pit when a step as good is there)
                }
                if (step) {
                    f.x = step[0]; f.y = step[1]; f.moveT = MOVE_TICKS; if (ev) ev.push([t, "move", f.id, f.x, f.y]);
                    const here = f.x + "," + f.y, to = gates.get(here);
                    if (pits.has(here)) { f.hp = 0; stats[f.side].fell++; if (ev) { ev.push([t, "fall", f.id]); ev.push([t, "die", f.id]); } } // 🕳️ out of this fight
                    else if (to && open(to[0], to[1])) { f.x = to[0]; f.y = to[1]; stats[f.side].gate++; if (ev) { ev.push([t, "portal", f.id]); ev.push([t, "move", f.id, f.x, f.y, 1]); } } // 🌌
                }
            }
        }
        const a = alive(0), b = alive(1);
        stats[0].stand = a.length; stats[1].stand = b.length; // (🌟 for 🎯)
        let winner = a.length && !b.length ? 0 : b.length && !a.length ? 1 : null;
        if (winner == null && a.length && b.length) { // (the backstop: the bigger share of its ❤️ left)
            const share = (list) => list.reduce((s, f) => s + f.hp / f.max, 0) / list.length, sa = share(a), sb = share(b);
            winner = sa > sb ? 0 : sb > sa ? 1 : null;
        }
        const out = { winner, ticks: t, overtime: t > MAX_TICKS, survivors: [a.reduce((s, f) => s + f.s, 0), b.reduce((s, f) => s + f.s, 0)], standing: [a.length, b.length], kills, stats };
        if (ev) { out.events = ev; out.start = start; }
        return out;
    }
    // where the units stand when a fight starts, with their stats (you at the bottom)
    const fightStart = (cat, boardA, boardB, cmds, season) => { const ca = (cmds && cmds[0]) || null, cb = (cmds && cmds[1]) || null;
        return [...fighters(cat, boardA, 0, traitsOf(boardA.map(u => cat[u.k]), cmdTrait(ca), season), ca), ...fighters(cat, boardB, 1, traitsOf(boardB.map(u => cat[u.k]), cmdTrait(cb), season), cb)]; };

    /* ---------------- the bots ---------------- */
    const unitValue = (cat, u) => cat[u.k].cost * copiesOf(u.s);
    function botPlan(cat, st, pid) {
        const p = st.players[pid], b = p.bot, r = rng(`bot:${st.seed}:${st.round}:${pid}`);
        // (some chance in every bot's buying — a buy shows a new shop, so a bot that only ever buys "the right one" sees fewer:
        // tuned with all-bot 4-player matches, scratch skill4.js — a 0.95 bot places better than a 0.5, a 0.5 than a 0.05)
        const skill = b.skill, noise = () => (r() - 0.5) * (3 + 3 * (1 - skill));
        const tryDo = (a) => { try { planAction(cat, st, pid, a); return true; } catch (e) { return false; } };
        // 🎁 a rest stage's reward: room for one more, then equipment, a unit, XP, gold (a poor bot: the first it's shown)
        if (p.offer) {
            const rankOf = { slot: 0, item: 1, unit: 2, xp: 3, next: 4, gold: 4 };
            for (let g = 0; p.offer && g < 20; g++) { // (and the next, if there's more than one)
                const was = p.offer, order = p.offer.list.map((o, i) => ({ o, i })).sort((x, y) => (skill < 0.25 ? x.i - y.i : rankOf[x.o.t] - rankOf[y.o.t] || x.i - y.i));
                for (const x of order) if (tryDo({ t: "pick", i: x.i })) break;
                if (p.offer === was) nextOffer(p);
            }
        }
        // how much it keeps for interest: nothing (a match is about 8 rounds — saving up doesn't pay)
        const reserve = () => 0;
        // level on time (a good bot), or now and then (a poor one)
        const wantLevel = Math.min(MAX_LEVEL, START_LEVEL + Math.floor(st.round / (skill >= 0.5 ? 2 : 3)));
        for (let guard = 0; guard < 8 && p.level < wantLevel && p.gold >= levelCost(p) + (p.hp > p.maxHp * 0.4 ? reserve() / 2 : 0); guard++) if (!tryDo({ t: "xp" })) break;
        for (let roll = 0; roll < 4; roll++) {
            // (the shop changes with every buy: the best of it each time, till nothing's worth it)
            for (let buys = 0; buys < 12; buys++) {
                const have = {};
                units(p).forEach(u => { have[u.k] = (have[u.k] || 0) + copiesOf(u.s); });
                const ranked = p.shop.map((k, i) => ({ k, i })).filter(o => o.k).map(o => {
                    const c = cat[o.k];
                    const score = (have[o.k] ? 4 : 0) + (c.faction === b.style || c.role === b.style ? 2.5 * skill + 0.5 : 0) + c.cost * 0.4 + noise();
                    return { ...o, score };
                }).sort((x, y) => y.score - x.score);
                let bought = false;
                for (const o of ranked) {
                    const c = cat[o.k];
                    if (o.score < 1.5 && units(p).length >= p.level + (skill >= 0.5 ? 3 : 2)) continue; // (a good bot keeps one more to merge)
                    if (p.gold - (p.fp > 0 ? 0 : priceOf(c)) < (have[o.k] ? 0 : reserve())) continue;
                    if (p.bench.slice(0, benchSize(p.level)).indexOf(null) < 0 && !have[o.k]) { // make room: sell the least useful thing on the bench
                        const worst = p.bench.map((u, i) => ({ u, i })).filter(x => x.u && !(have[x.u.k] >= 2)).sort((x, y) => unitValue(cat, x.u) - unitValue(cat, y.u))[0];
                        if (!worst) continue;
                        tryDo({ t: "sell", from: "bench", i: worst.i });
                    }
                    if (tryDo({ t: "buy", i: o.i })) { bought = true; break; }
                }
                if (!bought) break;
            }
            break; // (no 🔄 refresh since BUILD 8: the shop already changed with every buy)
        }
        // field the best it has: the strongest units, tanks in front, ranged at the back
        const pool = units(p).map(u => withIt({ k: u.k, s: u.s }, u.it));
        const style = (u) => (cat[u.k].faction === b.style || cat[u.k].role === b.style ? 1 : 0);
        // (its strongest — its own faction a little ahead; a poor bot muddles the order)
        pool.sort((x, y) => (unitValue(cat, y) * (1 + 0.15 * style(y)) + (r() - 0.5) * 4 * (1 - skill)) - (unitValue(cat, x) * (1 + 0.15 * style(x))));
        const field = [], rest = []; // (as many as it may field — 🎯 one dummy free)
        for (const u of pool) (boardUsed(cat, [...field, u]) <= fieldMax(p) ? field : rest).push(u);
        const used = new Set();
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (tileAt(st, x, y)) used.add(x + "," + y); // (🕳️ 🌌 not on a tile)
        const spot = (u, i) => {
            const c = cat[u.k];
            const rows = skill < 0.25 ? [Math.floor(r() * ROWS)] : c.attack === "Ranged" ? [3, 2, 1, 0] : [0, 1, 2, 3];
            const cols = [3, 2, 4, 1, 5, 0, 6];
            for (const y of rows) for (const x of (skill < 0.25 ? shuffle(r, cols) : cols)) { if (!used.has(x + "," + y)) { used.add(x + "," + y); return { x, y }; } }
            for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!used.has(x + "," + y)) { used.add(x + "," + y); return { x, y }; }
            return null;
        };
        p.board = field.map((u, i) => ({ ...u, ...spot(u, i) }));
        p.bench = Array(BENCH).fill(null);
        const room = benchSize(p.level);
        rest.slice(0, room).forEach((u, i) => { p.bench[i] = u; });
        rest.slice(room).forEach(u => { p.gold += sellValue(cat, u, st.mode, mergeNeed(p.cmd)); toPool(cat, st, u, mergeNeed(p.cmd)); if (u.it) (p.items = p.items || []).push(u.it); });
        // 🎒 its equipment onto its strongest units that have none (those on the bench give theirs up first)
        p.items = p.items || [];
        p.bench.forEach(u => { if (u && u.it) { p.items.push(u.it); delete u.it; } });
        p.board.forEach(u => { if (!u.it && p.items.length) u.it = p.items.shift(); });
    }

    /* ---------------- the end of a round ---------------- */
    // everyone still in fights who they were paired with, ❤️ is lost, the out are placed, the next round starts (the bots plan for it)
    function endRound(cat, st, roundKey) {
        if (st.over) throw new Error("The match is over.");
        const live = st.players.filter(p => p.alive);
        live.forEach(p => { for (let g = 0; p.offer && g < 20; g++) autoPick(st, p); }); // (🎁 a reward left unpicked: the first that can be had — each one waiting)
        const did = {}; live.forEach(p => { did[p.id] = { kills: [], won: false, s: {} }; }); // (🎯 for the challenges)
        const tally = (id, res, side) => { const d = did[id]; d.kills.push(...res.kills[side]); d.won = res.winner === side; Object.keys(res.stats[side]).forEach(k => { d.s[k] = (d.s[k] || 0) + res.stats[side][k]; }); };
        const pairs = st.rest ? [] : st.pairs && st.pairs.length ? st.pairs : makePairs(st); // (made when the round started)
        const results = [];
        const before = {};
        live.forEach(p => { before[p.id] = p.hp; });
        // 🏕️ a rest stage: each against the camp — no ❤️ lost, no streak; then a reward to pick (next round)
        if (st.rest && st.camp) live.forEach(P => {
            const seed = `${st.rk}:c${P.id}`, cmds = [P.cmd || null, null], res = fight(cat, P.board, st.camp.board, seed, false, cmds, st.mode, st.season, st.tl);
            give(P, makeOffer(cat, st, P, res.winner === 0));
            tally(P.id, res, 0);
            results.push({ a: P.id, b: -1, camp: true, ghost: false, seed, winner: res.winner, dmg: [0, 0], boards: [P.board.map(u => ({ ...u })), st.camp.board.map(u => ({ ...u }))], cmds });
        });
        pairs.forEach(([a, b, ghost], n) => {
            const A = st.players[a], B = st.players[b], Bb = fightBoard(st, b, ghost);
            const seed = `${st.rk}:f${n}`; // (from the round's key, never the match's seed: the page replays it)
            const cmds = [A.cmd || null, B.cmd || null], res = fight(cat, A.board, Bb, seed, false, cmds, st.mode, st.season, st.tl);
            const loseA = res.winner !== 0, loseB = res.winner !== 1 && !ghost;
            const dmgA = loseA ? lossFor(res.standing[1], A.cmd) : 0, dmgB = loseB ? lossFor(res.standing[0], B.cmd) : 0; // ❤️ 1 for each enemy still up
            A.hp -= dmgA; if (!ghost) B.hp -= dmgB;
            const mark = (P, won, vs, dmg) => { P.streak = won ? Math.max(1, P.streak + 1) : Math.min(-1, P.streak - 1); P.last = { vs, won, dmg }; };
            mark(A, res.winner === 0, b, dmgA);
            if (!ghost) mark(B, res.winner === 1, a, dmgB);
            tally(a, res, 0);
            if (!ghost) tally(b, res, 1); // (a copy of someone fights for nobody)
            results.push({ a, b, ghost, seed, winner: res.winner, dmg: [dmgA, ghost ? 0 : dmgB], boards: [A.board.map(u => ({ ...u })), Bb.map(u => ({ ...u }))], cmds });
        });
        // who's out: worst first (the most below 0, then the least ❤️ before)
        const out = live.filter(p => p.hp <= 0).sort((x, y) => x.hp - y.hp || before[x.id] - before[y.id] || y.id - x.id);
        let placeNext = live.length;
        out.forEach(p => {
            p.alive = false; p.place = placeNext--;
            p.copy = p.board.map(u => ({ ...u })); // (their team as they went out: a copy of it fights whoever's left over)
            units(p).forEach(u => toPool(cat, st, u, mergeNeed(p.cmd)));
            p.board = []; p.bench = Array(BENCH).fill(null); p.shop = []; p.items = []; p.offer = null; p.later = [];
        });
        const still = st.players.filter(p => p.alive);
        if (still.length > 1) still.forEach(p => chAdvance(cat, st, p, did[p.id])); // 🎯 (not once the match is over)
        st.log.push({ round: st.round, results: results.map(x => ({ a: x.a, b: x.b, ghost: x.ghost, winner: x.winner, dmg: x.dmg, ...(x.camp ? { camp: true } : {}) })) });
        if (st.log.length > 40) st.log.shift();
        const me = st.players[0];
        if (still.length <= 1 || !me.alive || st.round >= MAX_ROUNDS) {
            // the last one standing is 1st; at the round limit, the most ❤️
            still.sort((x, y) => y.hp - x.hp || x.id - y.id).forEach((p, i) => { p.place = i + 1; });
            st.over = true;
            return { results, over: true, place: me.place };
        }
        startRound(cat, st, roundKey);
        return { results, over: false };
    }

    // what anyone can see of a player (the page shows everyone's ❤️ and boards)
    const summary = (st) => st.players.map(p => ({ id: p.id, name: p.name, hp: p.hp, maxHp: p.maxHp || START_HP, level: p.level, alive: p.alive, place: p.place, bot: !!p.bot, streak: p.streak }));
    // the match as the page gets it: everything but its seed
    function forPlayer(st) {
        const out = JSON.parse(JSON.stringify(st));
        delete out.seed;
        return out;
    }

    return {
        hashString, rng, fightBoard, QUESTS, QUEST_COUNT, QUEST_DAILY_FIRST, QUEST_DAILY, QUEST_WEEKLY, QUEST_PAY, QUEST_ALL, weekOf, questsFor, questsOf, bumpQuests, questCounts, claimQuest, questsReady, BUILD, VERSION, PLAYERS, START_HP, shopSize, benchSize, hpOf, cmdHp, cmdGain, MODES, MODE_KEYS, modeOf, MODE_STEP, MODE_ORDER, MODE_RANDOM_FROM, modeBands, modesFor, modesNextAt, makeTiles, tileAt, MIST_AT, STAND_ATK, BLINK_EVERY, ARMORY_BAG, gearCount, OWN_LEAN, DUMMY_ROUNDS, DUMMY_F, DUMMY_C, MIN_PRICE, priceOf, paidFor, toPool, RANK_HARD, RANK_EVERY, RANK_STEP, START_LEVEL, START_GOLD, BENCH, SHOP, MAX_LEVEL, MAX_ROUNDS, COLS, ROWS, COST, POOL, ODDS, XP_TO_NEXT, ECON, STAR_MULT,
        REWARDS, FULL_PAY, PAY_STEP, PAY_FLOOR, TIER_PAY, payPct, tierPay, rewardFor, rewardText, RANK_POINTS, TIERS, tierOf, rpOf, seasonOf, rankPoints, rankFor, rankAfter, rankSkill, TRAITS,
        CMD_MAX, COMMANDERS, CMD_KEYS, CMD_TYPES, cmdType, perkOf, mergeNeed, xpCost, interestFor, BOT_POWERS, CMD_START, CMD_COST, CMD_DUPE, SHARD_CRESTS, CRESTS_MAX, cmdLevel, cmdOf, cmdPerk, cmdTrait, cmdText, lossFor, botCmdLevel,
        ROAD, ROAD_2027_01, ROAD_2027_02, ROAD_2027_03, ROAD_2027_04, ROADS, ROAD_CMDS, roadCmdFor, SEASON_TITLES, seasonName, SEASONS, CMD_OFF_HP, rulesOf, traitMap, traitOf, cmdOff, roadFor, CH_OFF, CHESTS, CHEST_LUCK, LUCK_ICON, chestLuck, MEDALS, CHESTS_A_DAY, medalsFor, chestFor, metaOf, roadOf, roadReady, newGot, grant, openChest, claimRoad, upgradeCmd, gotText, roadText, CLASS_HOW, CLASS_KEYS, classOf, ABILITIES, TALENTS, abilityKind, talentOf, traitsOf, catalog, sellValue, copiesOf, lossDamage, interest, streakGold, makePairs, opponentOf,
        newMatch, rollShop, startRound, planAction, mergeAll, units, fight, fightStart, botPlan, endRound, summary, forPlayer, MAX_TICKS, HARD_TICKS, OT_RAMP, TICKS,
        isRest, restOn, EXTRA_MAX, fieldMax, FREE_DUMMIES, boardUsed, levelCost, ITEMS, ITEM_KEYS, CAMPS, makeCamp, makeOffer, takeOffer, CAMP_NAMES,
        CMD_CH, CH_KEPT, chFits, chOf, chText, chOffer, chGain, chAdvance, give, nextOffer,
        SEASON_OPEN, LOCK_PCT, SEASON_COST_MIN, SEASON_CLASS_MIN, seasonPool, isLocked, inSeason, lockOffer,
        RARITIES, RARITY_KEYS, CMD_RARITY, rarityOf, rollRarity, SKINS, SKIN_KEYS, skinBuff, statsOf, STAT_KEYS, addCrests, SITE_ITEMS, ACHS, MASTERY, ACH_IDS, achDef, achCount, achList, achReady, achScore, ACH_MAX, claimAch, statsAfter,
        SHOP_SHARDS, SHOP_PRICE, SKIN_OFF, DEALS, DEAL_IDS, skinPrice, hasSkin, shopDeals, shopGiftReady, shopBuy, wearSkin, myCmdFor
    };
});
