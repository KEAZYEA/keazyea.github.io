/* dungeon-core.js — 🏰 The Keep: an open-world adventure you play as your own
   character. The rules, shared by the page (window.DungeonCore), the server
   and the tests — no drawing here.

   - What you wear is your loadout (STATS_BY_SLOT): boots = speed, a top = HP,
     a bottom = defense, a hat = crit, a necklace = luck (more drops), hair and
     glasses = mana; the rarer, the more (TIER), up to the CAPS. What you hold
     is your weapon (weaponFor) — stronger weapons cost mana to use; out of
     mana, you fall back on your sling. Your pet fights beside you.
   - 📜 Stories (STORY): Story 1, "The Missing Warden" — from the city of
     Hearthmoor, four roads (REGIONS) open one after another (roadOpen): the
     🌾 south, 🕸️ west, 🏜️ east and ❄️ north. Each is an open land
     (regionMap) — three zones, tougher further out; monsters roaming in packs;
     things to gather — with a boss in its lair at the far end. Each boss
     leaves a clue to the next road; the last leads to the Warden.
   - Enemies and bosses come from the game's own troops and bosses; so do the
     weapons you can find (FIND_WEAPONS).
   - Loot (LOOT): 🔶 shards (the Keep's own money), mana, potions, ✨, 💗 and
     sometimes 🪙 — big ones from a boss.
   - 🎒 The Keep's own things (ITEMS): materials each monster drops, potions,
     and gear made by ⚗️ fusion (RECIPES: A + B → C, a chance; a failure
     loses both; a pair with no recipe makes 🪨 slag) — worn in the Keep's gear
     slots (GEAR_SLOTS) on top of your outfit (gearStats). They live in the
     bag (BAG: slots, stacks — bagAdd, bagTake), and sell (sellPrice). Things
     bought in the Store are worn, never fused or sold. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory(require("./progress-core.js"), require("./character-core.js"));
    else root.DungeonCore = factory(root.ProgressCore, root.CharacterCore);
})(typeof self !== "undefined" ? self : this, function (P, C) {
    "use strict";

    /* ---------------- randomness you can replay ---------------- */
    function hashString(s) {
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return h >>> 0;
    }
    function rng(seed) {
        let s = typeof seed === "number" ? seed >>> 0 : hashString(String(seed));
        return function () {
            s = (s + 0x6D2B79F5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const pick = (r, arr) => arr[Math.min(arr.length - 1, Math.floor(r() * arr.length))];
    const between = (r, a, b) => a + Math.floor(r() * (b - a + 1));
    function shuffle(r, arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }

    /* ---------------- your gear → your stats ---------------- */
    const TIER = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };
    const BASE = { hp: 60, mana: 100, def: 0, speed: 70, crit: 5, luck: 0, dmg: 0 };
    /* 🧙 who you are (2026-12): pick one at the start — its stats to begin with, its weapon, its ability and
       where your story starts. More (a merchant, a healer…) can come later. */
    const CLASSES = {
        mage: { name: "Mage", icon: "🔮", base: { hp: 50, mana: 160, def: 0, speed: 70, crit: 5, luck: 5, dmg: 10 }, weapon: "staff", ability: "fireball",
            home: "Aurelspire, the academy on the cliffs", homeId: "aurelspire", blurb: "An apprentice of the Mage Tower — your spells hit hard, but you can't take many hits.", tag: "Strong spells · lots of mana · fragile" },
        knight: { name: "Knight", icon: "🛡️", base: { hp: 110, mana: 60, def: 15, speed: 62, crit: 3, luck: 0, dmg: 0 }, weapon: "sword", ability: "shieldWall",
            home: "Ashford Hold, a castle in the highlands", homeId: "ashford", blurb: "The youngest of a knight's household — built to stand in front and take the blows.", tag: "Lots of HP and defense · slow" },
        assassin: { name: "Assassin", icon: "🗡️", base: { hp: 60, mana: 80, def: 0, speed: 86, crit: 18, luck: 10, dmg: 5 }, weapon: "daggers", ability: "shadowStep",
            home: "Murkwater, the canal city", homeId: "murkwater", blurb: "An orphan of the city streets — quick, lucky and deadly, if you strike first.", tag: "Fast · big crits · lucky · fragile" }
    };
    const CLASS_IDS = Object.keys(CLASSES);
    // ✨ an ability's rank (II and III come from the story): stronger, and back sooner
    function abilityAt(id, rank) {
        const A = ABILITIES[id]; if (!A) return null;
        const k = Math.max(1, Math.min(3, Math.floor(Number(rank) || 1))) - 1;
        return { ...A, rank: k + 1, dmg: A.dmg ? Math.round(A.dmg * (1 + 0.35 * k)) : A.dmg, cd: +(A.cd * (1 - 0.15 * k)).toFixed(2), dur: A.dur ? A.dur + k : A.dur, dist: A.dist ? Math.round(A.dist * (1 + 0.15 * k)) : A.dist, mult: A.mult ? A.mult + 0.5 * k : A.mult, push: A.push ? A.push + 15 * k : A.push };
    }
    /* ✨ each class's ability (its own button): what it costs, how often, what it does — the page plays it */
    const ABILITIES = {
        fireball: { name: "Fireball", icon: "🔥", mana: 20, cd: 6, dmg: 36, blast: 42, desc: "Hurls a fireball that bursts where it lands — hits everything around it." },
        shieldWall: { name: "Shield Wall", icon: "🛡️", mana: 15, cd: 10, dur: 3, cut: 0.75, push: 70, desc: "For 3 seconds you take a quarter of the damage, and it shoves back whatever's close." },
        shadowStep: { name: "Shadow Step", icon: "🌑", mana: 12, cd: 5, dist: 95, mult: 2.5, desc: "Vanish and strike through everything in your path — every hit a critical one." }
    };
    // what each slot adds per tier of rarity (a starter piece adds nothing)
    const STATS_BY_SLOT = {
        shoes: { speed: 5 }, top: { hp: 10 }, bottom: { def: 4 }, hat: { crit: 3 }, glasses: { crit: 2, mana: 5 },
        neck: { luck: 6 }, eyes: { crit: 1, dmg: 2 }, mouth: { luck: 2 }, hair: { mana: 10 }, held: { dmg: 6 }
    };
    const CAPS = { def: 45, speed: 115, crit: 40, luck: 60, dmg: 60, mana: 220 }; // def / crit / luck / dmg in %
    const STAT_INFO = {
        hp: { icon: "❤️", name: "HP" }, mana: { icon: "🔷", name: "Mana" }, def: { icon: "🛡️", name: "Defense", unit: "%" }, speed: { icon: "👟", name: "Speed" },
        crit: { icon: "🎯", name: "Crit", unit: "%" }, luck: { icon: "🍀", name: "Luck", unit: "%" }, dmg: { icon: "⚔️", name: "Damage", unit: "%" }
    };
    const tierOf = (id) => { if (!id || (C && C.isStarter && C.isStarter(id))) return 0; const x = P && P.BY_ID && P.BY_ID[id]; return x ? TIER[x.rarity] || 1 : 0; };

    /* ---------------- weapons ----------------
       kind: shot (a bolt) · slash (an arc in front) · thrust (a long narrow
       stab) · orb (homes in) · lob (lands where they are, then bursts) ·
       flame (a short cone, very fast) · spin (a thrown axe that pierces).
       mana: what each attack costs — holding ⚔️ empties a full bar in about
       8–12 s; only the sling (what you fall back on) is free. */
    const WEAPONS = {
        sling: { name: "Recruit's Sling", icon: "🪨", kind: "shot", dmg: 5, rate: 3, speed: 210, range: 150, mana: 0, color: "#c9b48a" },
        sword: { name: "Sword", icon: "🗡️", kind: "slash", dmg: 11, rate: 2.2, reach: 28, arc: 120, mana: 2, color: "#dbe7f3" },
        staff: { name: "Arcane Staff", icon: "🪄", kind: "orb", dmg: 10, rate: 1.7, speed: 150, range: 170, mana: 8, color: "#c99bff" },
        bow: { name: "Bow", icon: "🏹", kind: "shot", dmg: 8, rate: 2.2, speed: 270, range: 210, mana: 4, color: "#e8d3a6", pierce: 1 },
        daggers: { name: "Twin Daggers", icon: "🗡️", kind: "slash", dmg: 7, rate: 3.6, reach: 22, arc: 90, mana: 2, color: "#e6e9f0" },
        torch: { name: "Torch", icon: "🔥", kind: "flame", dmg: 3, rate: 9, reach: 34, arc: 50, mana: 1, color: "#ff8a2f" },
        // 🎒 found in the Keep — the game's troops' own weapons (for that run)
        lance: { name: "Lancer's Lance", icon: "🔱", kind: "thrust", dmg: 16, rate: 1.6, reach: 44, arc: 26, mana: 5, color: "#e0e6ee", find: true },
        axes: { name: "Axe-Thrower's Axes", icon: "🪓", kind: "spin", dmg: 12, rate: 1.5, speed: 190, range: 160, mana: 7, color: "#b9c2cc", pierce: 2, find: true },
        bombs: { name: "Bomber's Bombs", icon: "💣", kind: "lob", dmg: 20, rate: 0.9, range: 150, blast: 30, mana: 14, color: "#3a3a46", find: true },
        longbow: { name: "Archer's Longbow", icon: "🏹", kind: "shot", dmg: 13, rate: 1.6, speed: 330, range: 260, mana: 7, color: "#f2d38a", pierce: 2, find: true },
        skulls: { name: "Necromancer's Skull Staff", icon: "💀", kind: "orb", dmg: 11, rate: 2.2, speed: 140, range: 180, mana: 6, color: "#9effb0", find: true },
        rocket: { name: "Pyrotechnician's Rockets", icon: "🎆", kind: "lob", dmg: 15, rate: 1.4, range: 180, blast: 24, mana: 9, color: "#ff5a5a", find: true }
    };
    const FIND_WEAPONS = Object.keys(WEAPONS).filter(k => WEAPONS[k].find);
    // what you hold → which weapon it fights as (looks from character-core.js WEAR)
    const HELD_WEAPON = { sword: "sword", broom: "sword", pinwheel: "sword", bread: "sword", staff: "staff", quill: "staff", scroll: "staff", lantern: "staff",
        bow: "bow", cupidbow: "bow", torch: "torch" };
    function weaponFor(heldId) {
        const w = heldId && C && C.wearOf ? C.wearOf(heldId) : null;
        return (w && HELD_WEAPON[w.look]) || "sling";
    }
    // Your stats in the Keep, from the outfit you wear (as character-core.js cleans it).
    // (`cls`: your class — its stats to begin with, its weapon unless you hold one)
    function statsOf(outfit, cls) {
        const wear = (outfit && outfit.wear) || {};
        const C0 = Object.prototype.hasOwnProperty.call(CLASSES, cls) ? CLASSES[cls] : null;
        const s = { ...(C0 ? C0.base : BASE) };
        Object.keys(STATS_BY_SLOT).forEach(slot => {
            const t = tierOf(wear[slot]);
            if (!t) return;
            Object.entries(STATS_BY_SLOT[slot]).forEach(([k, v]) => { s[k] += v * t; });
        });
        Object.keys(CAPS).forEach(k => { s[k] = Math.min(CAPS[k], s[k]); });
        const petTier = tierOf(wear.pet);
        const held = weaponFor(wear.held), weapon = held !== "sling" || !C0 ? held : C0.weapon; // (a weapon in your hand, or your class's)
        return { ...s, weapon, weaponTier: tierOf(wear.held), pet: wear.pet || null, petDmg: petTier ? 2 + petTier * 2 : 0 };
    }

    /* ---------------- who you fight ----------------
       ai: chase · ranged (keeps away and shoots) · kamikaze (rushes, bursts) ·
       leap (jumps onto you) · guard (a shield in front). An elite (a hunt's
       quarry) is one of these, bigger and much tougher (ELITE). */
    const ENEMIES = {
        imp: { name: "Imp", hp: 10, speed: 82, r: 6, ai: "chase", touch: 6, gold: [1, 2], color: "#e0453a" },
        boneWarrior: { name: "Bone Warrior", hp: 24, speed: 44, r: 7, carries: true, ai: "chase", touch: 10, gold: [1, 3], color: "#e8e2d0" },
        spearthrower: { name: "Bone Spearthrower", hp: 16, speed: 34, r: 7, carries: true, ai: "ranged", shot: { dmg: 8, speed: 140, every: 1.9 }, gold: [2, 3], color: "#d8d0b8" },
        axeThrower: { name: "Axe Thrower", hp: 20, speed: 36, r: 7, carries: true, ai: "ranged", shot: { dmg: 9, speed: 120, every: 2.2, spin: true }, gold: [2, 3], color: "#8a5a2b" },
        spider: { name: "Explosive Spider", hp: 8, speed: 95, r: 5, ai: "kamikaze", boom: { dmg: 16, r: 26 }, gold: [1, 2], color: "#2a2433" },
        ironGuard: { name: "Iron Guard", hp: 46, speed: 30, r: 9, carries: true, ai: "guard", touch: 12, gold: [3, 5], color: "#8d97a8" },
        toad: { name: "Giant Toad", hp: 34, speed: 0, r: 9, ai: "leap", leap: { dmg: 14, r: 22, every: 2.4 }, gold: [3, 4], color: "#5f8f3a" },
        // the bosses' own (they summon them)
        spiderling: { name: "Spiderling", hp: 6, speed: 90, r: 4, ai: "chase", touch: 5, gold: [0, 1], color: "#3a2a4a" },
        iceGuardian: { name: "Ice Guardian", hp: 30, speed: 0, r: 8, ai: "ranged", shot: { dmg: 8, speed: 160, every: 1.6, bolt: true }, gold: [1, 2], color: "#8fd8ff" },
        // 🐾 (2026-12) each land's own: 🌾 the Farmlands, 🕸️ the Spider Woods, 🏜️ the Sunken Dunes, ❄️ the Frost Peaks
        fieldRat: { name: "Field Rat", hp: 6, speed: 96, r: 4, ai: "chase", touch: 4, gold: [0, 1], color: "#8a7a6a" },
        scarecrow: { name: "Scarecrow", hp: 30, speed: 26, r: 8, ai: "chase", touch: 11, gold: [1, 2], color: "#c9a64a" },
        wolf: { name: "Grey Wolf", hp: 18, speed: 100, r: 7, ai: "chase", touch: 8, gold: [1, 2], color: "#8d8d99" },
        shroom: { name: "Puffshroom", hp: 12, speed: 60, r: 6, ai: "kamikaze", boom: { dmg: 13, r: 24 }, gold: [1, 2], color: "#c0392b" },
        scorpion: { name: "Dune Scorpion", hp: 26, speed: 58, r: 8, ai: "chase", touch: 12, gold: [2, 3], color: "#c8963a" },
        sandWraith: { name: "Sand Wraith", hp: 22, speed: 30, r: 7, ai: "ranged", shot: { dmg: 10, speed: 150, every: 1.8, bolt: true }, gold: [2, 3], color: "#d8c08a" },
        yeti: { name: "Yeti", hp: 60, speed: 0, r: 10, ai: "leap", leap: { dmg: 18, r: 26, every: 2.6 }, gold: [3, 5], color: "#eef4ff" },
        frostBat: { name: "Frost Bat", hp: 9, speed: 105, r: 5, ai: "chase", touch: 6, gold: [0, 1], color: "#8fd8ff" },
        // 🏠 (2026-12, the story) each class's home region has its own: 🔮 Aurelspire, 🛡️ Ashford Hold, 🗡️ Murkwater
        tome: { name: "Animated Tome", hp: 12, speed: 72, r: 6, ai: "chase", touch: 6, gold: [0, 1], color: "#8a5a3a" },
        wisp: { name: "Storm Wisp", hp: 10, speed: 40, r: 5, ai: "ranged", shot: { dmg: 7, speed: 170, every: 1.8, bolt: true }, gold: [0, 1], color: "#9fd8ff" },
        golem: { name: "Crystal Golem", hp: 40, speed: 24, r: 9, ai: "guard", touch: 11, gold: [1, 2], color: "#b48cff" },
        bandit: { name: "Bandit", hp: 18, speed: 50, r: 7, carries: true, ai: "chase", touch: 9, gold: [1, 3], color: "#6a4a3a" },
        banditBow: { name: "Bandit Archer", hp: 14, speed: 38, r: 7, carries: true, ai: "ranged", shot: { dmg: 7, speed: 180, every: 2 }, gold: [1, 3], color: "#5a6a3a" },
        boar: { name: "Wild Boar", hp: 22, speed: 92, r: 7, ai: "chase", touch: 10, gold: [0, 1], color: "#7a5a44" },
        sewerRat: { name: "Sewer Rat", hp: 6, speed: 98, r: 4, ai: "chase", touch: 4, gold: [0, 1], color: "#6a6a5a" },
        ooze: { name: "Sewer Slime", hp: 16, speed: 32, r: 7, ai: "chase", touch: 8, gold: [0, 1], color: "#7ab04a" },
        thug: { name: "Red Lantern Thug", hp: 22, speed: 48, r: 7, carries: true, ai: "chase", touch: 10, gold: [1, 3], color: "#c0392b" },
        lanternBow: { name: "Red Lantern Archer", hp: 15, speed: 36, r: 7, carries: true, ai: "ranged", shot: { dmg: 8, speed: 170, every: 1.9 }, gold: [1, 3], color: "#a8322a" },
        // 🐾 (2026-12-06, "more monsters") two more for each land: 🌾 carrion crows, a possessed harvester · 🕸️ thorn mantises,
        // sporelings · 🏜️ sand mummies, sandworms · ❄️ ice wraiths, snow wolves
        crow: { name: "Carrion Crow", hp: 7, speed: 112, r: 5, ai: "chase", touch: 4, gold: [0, 1], color: "#2a2a34" },
        harvester: { name: "Possessed Harvester", hp: 26, speed: 30, r: 8, ai: "ranged", shot: { dmg: 9, speed: 140, every: 2.2, spin: true }, gold: [1, 2], color: "#8a6a3a" },
        mantis: { name: "Thorn Mantis", hp: 20, speed: 92, r: 7, ai: "chase", touch: 11, gold: [1, 2], color: "#5aa04a" },
        sporeling: { name: "Sporeling", hp: 14, speed: 34, r: 6, ai: "ranged", shot: { dmg: 7, speed: 130, every: 1.9, bolt: true }, gold: [0, 1], color: "#a07ac0" },
        mummy: { name: "Sand Mummy", hp: 46, speed: 26, r: 8, ai: "chase", touch: 13, gold: [1, 3], color: "#d8c8a0" },
        sandworm: { name: "Sandworm", hp: 32, speed: 0, r: 9, ai: "leap", leap: { dmg: 15, r: 24, every: 2.5 }, gold: [1, 2], color: "#b8905a" },
        iceWraith: { name: "Ice Wraith", hp: 20, speed: 34, r: 7, ai: "ranged", shot: { dmg: 10, speed: 175, every: 1.7, bolt: true }, gold: [1, 2], color: "#bfe8ff" },
        snowWolf: { name: "Snow Wolf", hp: 24, speed: 104, r: 7, ai: "chase", touch: 10, gold: [1, 2], color: "#e8eef8" },
        // ⛵ (2026-12-06, Story 2) Saltmere and the Drowned Coast
        crab: { name: "Rock Crab", hp: 22, speed: 46, r: 7, ai: "guard", touch: 9, gold: [0, 1], color: "#c8503a" },
        gull: { name: "Thieving Gull", hp: 8, speed: 115, r: 5, ai: "chase", touch: 4, gold: [0, 1], color: "#e8e8e0" },
        drowned: { name: "Drowned Sailor", hp: 30, speed: 34, r: 7, ai: "chase", touch: 11, gold: [1, 2], color: "#5a8a8a" },
        seaSerpent: { name: "Sea Serpent", hp: 26, speed: 26, r: 8, ai: "ranged", shot: { dmg: 10, speed: 160, every: 1.8, bolt: true }, gold: [1, 2], color: "#3a8aa8" },
        wrecker: { name: "Wrecker", hp: 24, speed: 50, r: 7, carries: true, ai: "chase", touch: 11, gold: [1, 3], color: "#3a4a5a" },
        // 🏝️ (2026-12-11, Story 3) the Pale Isles: the King's thralls (islanders with empty eyes — they carry nothing), his hounds,
        // the mist's wraiths, the marble sentinels — and his archers (soldiers: they carry coin)
        paleThrall: { name: "Pale Thrall", hp: 34, speed: 40, r: 7, ai: "chase", touch: 12, gold: [0, 1], color: "#d8d4c8" },
        boneHound: { name: "Bone Hound", hp: 26, speed: 108, r: 7, ai: "chase", touch: 11, gold: [0, 1], color: "#e8e0d0" },
        mistWraith: { name: "Mist Wraith", hp: 24, speed: 30, r: 7, ai: "ranged", shot: { dmg: 12, speed: 170, every: 1.7, bolt: true }, gold: [0, 1], color: "#c8d0e0" },
        marbleSentinel: { name: "Marble Sentinel", hp: 60, speed: 22, r: 9, ai: "guard", touch: 15, gold: [0, 1], color: "#e8e8f0" },
        paleArcher: { name: "Pale Archer", hp: 26, speed: 36, r: 7, carries: true, ai: "ranged", shot: { dmg: 11, speed: 180, every: 1.8 }, gold: [1, 3], color: "#9aa0b0" }
    };
    const ELITE = { hp: 4, size: 1.4, dmg: 1.5, drops: 4 };
    // crates and barrels in the buildings: break them for loot
    const PROPS = { crate: { name: "Crate", hp: 6, r: 6 }, barrel: { name: "Barrel", hp: 8, r: 6 } };
    // the boss's floor theme, and their attacks (the page plays them)
    const BOSSES = {
        ashira: { name: "Ashira, the Spider Queen", icon: "🕷️", hp: 620, r: 18, speed: 26, theme: "swamp", attacks: ["webVolley", "summonSpiders", "poisonPuddles", "reflectAura"], color: "#4a2a6a" },
        shaiKhold: { name: "Shai-Khold, the Ice Snake", icon: "❄️", hp: 660, r: 18, speed: 30, theme: "ice", attacks: ["iceNeedles", "summonGuardians", "frostRing"], color: "#5ab8e8" },
        kalidor: { name: "Kalidor of the Sands", icon: "🏜️", hp: 700, r: 19, speed: 24, theme: "desert", attacks: ["sandTraps", "hammerThrow", "spearLines"], color: "#c8963a" },
        rattlebones: { name: "Captain Rattlebones", icon: "💀", hp: 520, r: 17, speed: 30, theme: "outskirts", attacks: ["boneVolley", "summonBones", "charge"], color: "#e8e2d0" },
        /* 👑 (2026-12) each land's lesser (tier 1, by the town) and greater (tier 2, the middle) bosses — giant,
           crowned kin of the land's own monsters (`art`: whose picture, `size`: how tall) */
        impLord: { name: "Grubtooth the Imp Lord", icon: "😈", hp: 420, r: 15, speed: 46, attacks: ["emberRing", "summonImps", "charge"], color: "#e0453a", art: "imp", size: 40, tier: 1 },
        clatter: { name: "Sergeant Clatter", icon: "🦴", hp: 520, r: 16, speed: 32, attacks: ["boneVolley", "summonBones", "charge"], color: "#e8e2d0", art: "boneWarrior", size: 48, tier: 2 },
        toadKing: { name: "Old Wartjaw, the Toad King", icon: "🐸", hp: 480, r: 17, speed: 22, attacks: ["poisonPuddles", "charge", "emberRing"], color: "#5f8f3a", art: "toad", size: 44, tier: 1 },
        broodMother: { name: "The Brood Mother", icon: "🕸️", hp: 560, r: 17, speed: 30, attacks: ["summonSpiders", "webVolley", "poisonPuddles"], color: "#2a2433", art: "spider", size: 44, tier: 2 },
        harrak: { name: "Chieftain Harrak", icon: "🪓", hp: 520, r: 16, speed: 34, attacks: ["axeStorm", "charge", "sandTraps"], color: "#8a5a2b", art: "axeThrower", size: 46, tier: 1 },
        colossus: { name: "The Iron Colossus", icon: "🛡️", hp: 640, r: 19, speed: 20, attacks: ["spearLines", "charge", "hammerThrow"], color: "#8d97a8", art: "ironGuard", size: 54, tier: 2 },
        frostwarden: { name: "The Frostwarden", icon: "🧊", hp: 560, r: 16, speed: 26, attacks: ["iceNeedles", "frostRing", "summonGuardians"], color: "#8fd8ff", art: "iceGuardian", size: 46, tier: 1 },
        frozenChampion: { name: "The Frozen Champion", icon: "🔱", hp: 640, r: 17, speed: 30, attacks: ["boneVolley", "spearLines", "frostRing", "charge"], color: "#d8d0b8", art: "spearthrower", size: 50, tier: 2 },
        /* 📜 (2026-12) the story's own (`quest`: they wake only when your story reaches them — `summon`: who they call) —
           not counted for 🏆 Boss Slayer (that's the four lands' twelve) */
        crystalGolem: { name: "The Crystal Golem", icon: "💎", hp: 300, r: 16, speed: 18, attacks: ["iceNeedles", "charge", "summon"], summon: "wisp", color: "#b48cff", art: "golem", size: 46, tier: 2, quest: true },
        archivist: { name: "The Archivist Wraith", icon: "📖", hp: 380, r: 15, speed: 30, attacks: ["emberRing", "summon", "iceNeedles", "reflectAura"], summon: "tome", color: "#7a6aa8", art: "wraith", size: 44, tier: 2, quest: true },
        greatTusk: { name: "Great Tusk, the Boar King", icon: "🐗", hp: 320, r: 17, speed: 30, attacks: ["charge", "summon", "charge", "sandTraps"], summon: "boar", color: "#7a5a44", art: "boar", size: 44, tier: 2, quest: true },
        varn: { name: "Captain Varn", icon: "🏴", hp: 380, r: 15, speed: 32, attacks: ["axeStorm", "summon", "charge"], summon: "bandit", color: "#6a4a3a", art: "bandit", size: 46, tier: 2, quest: true },
        harbourmaster: { name: "The Harbourmaster", icon: "⚓", hp: 380, r: 16, speed: 28, attacks: ["hammerThrow", "summon", "poisonPuddles", "charge"], summon: "thug", color: "#c0392b", art: "thug", size: 48, tier: 2, quest: true },
        hollowKnight: { name: "The Hollow Knight", icon: "⚫", hp: 560, r: 17, speed: 26, attacks: ["spearLines", "charge", "frostRing", "summon"], summon: "ironGuard", color: "#4a4a5a", art: "ironGuard", size: 52, tier: 2, quest: true },
        // ⛵ Story 2's: the Drowned Coast's three
        tidecaller: { name: "The Tidecaller", icon: "🌊", hp: 600, r: 16, speed: 26, attacks: ["iceNeedles", "summon", "poisonPuddles", "frostRing"], summon: "drowned", color: "#5a8a8a", art: "drowned", size: 48, tier: 2, quest: true },
        morrow: { name: "Captain Morrow", icon: "🏴‍☠️", hp: 640, r: 16, speed: 32, attacks: ["axeStorm", "summon", "charge", "hammerThrow"], summon: "wrecker", color: "#3a4a5a", art: "wrecker", size: 48, tier: 2, quest: true },
        maw: { name: "The Maw of the Deep", icon: "🐉", hp: 760, r: 19, speed: 20, attacks: ["iceNeedles", "summon", "spearLines", "frostRing", "charge"], summon: "seaSerpent", color: "#3a8aa8", art: "seaSerpent", size: 58, tier: 2, quest: true },
        // 🏝️ Story 3's: the Pale Isles' three, and the Pale King
        ferryman: { name: "The Bone Ferryman", icon: "⛴️", hp: 700, r: 16, speed: 28, attacks: ["iceNeedles", "summon", "spearLines", "charge"], summon: "paleThrall", color: "#d8d4c8", art: "paleThrall", size: 50, tier: 2, quest: true },
        mistmother: { name: "The Mistmother", icon: "🌫️", hp: 760, r: 17, speed: 24, attacks: ["iceNeedles", "summon", "poisonPuddles", "reflectAura"], summon: "mistWraith", color: "#c8d0e0", art: "mistWraith", size: 56, tier: 2, quest: true },
        marbleColossus: { name: "The Marble Colossus", icon: "🗿", hp: 820, r: 20, speed: 18, attacks: ["hammerThrow", "charge", "frostRing", "summon"], summon: "marbleSentinel", color: "#e8e8f0", art: "marbleSentinel", size: 62, tier: 2, quest: true },
        paleKing: { name: "The Pale King", icon: "☠️", hp: 1000, r: 18, speed: 30, attacks: ["frostRing", "iceNeedles", "spearLines", "summon", "reflectAura", "charge"], summon: "paleArcher", color: "#e8e4f0", art: "paleKing", size: 56, tier: 2, quest: true },
        maren: { name: "Councillor Maren", icon: "👑", hp: 600, r: 15, speed: 34, attacks: ["emberRing", "iceNeedles", "summon", "reflectAura", "charge"], summon: "thug", color: "#6a2a8a", art: "councillor", size: 44, tier: 2, quest: true }
    };
    /* 👑 how strong a boss is, by its tier (× its land's toughness): a lesser one, a greater one, the land's own
       (Story 1's — much stronger than they were) */
    const BOSS_POWER = { 1: { hp: 0.7, dm: 1.15 }, 2: { hp: 1.1, dm: 1.4 }, 3: { hp: 2, dm: 1.8 } };
    const bossTier = (id) => (BOSSES[id] && BOSSES[id].tier) || 3;
    const BOSS_ORDER = ["rattlebones", "ashira", "kalidor", "shaiKhold"]; // (the story's order)
    const THEMES = {
        outskirts: { floor: "#4a5a36", floor2: "#435232", wall: "#2a2218", wallTop: "#7a6448", name: "The Fallen Outskirts" },
        keep: { floor: "#3a3550", floor2: "#342f49", wall: "#1d1a2b", wallTop: "#544c74", name: "The Keep" },
        swamp: { floor: "#2f3d2c", floor2: "#2a3727", wall: "#151d14", wallTop: "#4a6140", name: "The Webbed Marsh" },
        ice: { floor: "#3a4f66", floor2: "#34485e", wall: "#18222f", wallTop: "#7fa6c8", name: "The Frozen Halls" },
        desert: { floor: "#6b5634", floor2: "#634f2f", wall: "#2e2414", wallTop: "#a3854f", name: "The Sunken Sands" }
    };

    const GRID = 4; // (the world's grid: 4 × 4 cells of tiles — one open map fills it)

    /* ---------------- loot ----------------
       What dies (or breaks) drops something; luck (your necklace…) makes it
       more. Gold is for this run (the merchant); ✨ / 💗 / 🪙 are yours. */
    // 🧪 a hit that would knock you out drinks a health potion instead (dungeon.html hurtPlayer): this long safe after (s)
    const POTION_SAVE_SAFE = 1.2;
    const LOOT = {
        enemy: { mana: { chance: 0.4, amount: [5, 10] }, potion: 0.06, manaPotion: 0.05, weapon: 0.015, recipe: 0.03 },
        prop: { gold: [1, 3], potion: 0.18, manaPotion: 0.22, mana: 0.4, recipe: 0.05 },
        boss: { gold: [40, 60] },
        chest: { gold: [10, 18], stardust: [10, 20] },
        potionHeal: 0.35, manaPotion: 0.5, // of your max HP / mana
        manaRegen: 0.8, manaRegenDelay: 1.5, // a second — only once you've stopped attacking for manaRegenDelay s
        merchant: { potion: 15, manaPotion: 12, weapon: 40 }
    };
    /* what one leaves (its parts — the materials — come from rollMats): drops that make sense (2026-12).
       A beast (an imp, a spider, a toad…) leaves only its parts and the magic in it (🔷 mana). Someone who
       `carries` things (a skeleton raider, an axe thrower, an iron guard) has 🔶 coins on them, and maybe a
       potion, a weapon or a 📜 recipe. Nothing in the world drops ✨ 💗 🪙 — those come from achievements. */
    function rollDrop(type, r, luck) {
        const e = ENEMIES[type];
        const L = LOOT.enemy, mult = 1 + Math.max(0, luck || 0) / 100;
        const out = [];
        if (r() < L.mana.chance) out.push({ kind: "mana", amount: between(r, L.mana.amount[0], L.mana.amount[1]) });
        if (!e || !e.carries) return out;
        const coins = between(r, e.gold[0], e.gold[1]) + (r() < (mult - 1) ? 1 : 0);
        for (let i = 0; i < coins; i++) out.push({ kind: "gold", amount: 1 });
        if (r() < L.potion * mult) out.push({ kind: "potion" });
        if (r() < L.manaPotion * mult) out.push({ kind: "manaPotion" });
        if (r() < L.weapon * mult) out.push({ kind: "weapon", weapon: pick(r, FIND_WEAPONS) });
        if (r() < L.recipe * mult) out.push({ kind: "recipe" }); // 📜 a note of how to make something
        return out;
    }
    function rollProp(r, luck) {
        const L = LOOT.prop, mult = 1 + Math.max(0, luck || 0) / 100, out = [];
        for (let i = 0, n = between(r, L.gold[0], L.gold[1]); i < n; i++) out.push({ kind: "gold", amount: 1 });
        if (r() < L.potion * mult) out.push({ kind: "potion" });
        if (r() < L.manaPotion * mult) out.push({ kind: "manaPotion" });
        if (r() < L.mana) out.push({ kind: "mana", amount: 8 });
        if (r() < L.recipe * mult) out.push({ kind: "recipe" });
        return out;
    }
    function rollBoss(r, luck, tier) {
        const B = LOOT.boss, mult = (1 + Math.max(0, luck || 0) / 100) * ({ 1: 0.6, 2: 0.85, 3: 1 }[tier] || 1);
        const out = [{ kind: "gold", amount: Math.round(between(r, B.gold[0], B.gold[1]) * mult) }]; // (a boss's hoard — a lesser one's smaller — and its own part, from rollMats)
        out.push({ kind: "recipe" }); // 📜 a boss always has one
        return out;
    }

    /* ================= 🎒 the Keep's things · ⚗️ fusion · 🌲 the Wilds ================= */
    // kind: mat (fuse it) · potion (carried — drinks itself when you need it) · gear (worn in a gear slot) · bag (makes the bag bigger)
    // 🪙 the first time you have one of these that's rare or better (findPays): paid by the
    // server (api/progress.js keepFinds), once per thing per account — common and uncommon things pay nothing
    const FIND_TOKENS = 1, FIND_RARITIES = ["rare", "epic", "legendary"];
    const ITEMS = {
        // materials: each monster has its own; the Wilds grow the rest
        bone: { kind: "mat", icon: "🦴", name: "Bone", rarity: "common", from: "Bone warriors and spearthrowers" },
        fang: { kind: "mat", icon: "🦷", name: "Imp fang", rarity: "common", from: "Imps" },
        branch: { kind: "mat", icon: "🪵", name: "Branch", rarity: "common", from: "Broken crates and barrels on the roads" },
        feather: { kind: "mat", icon: "🪶", name: "Imp feather", rarity: "uncommon", from: "Imps (their wings)" },
        rustyBlade: { kind: "mat", icon: "🗡️", name: "Rusty blade", rarity: "common", from: "Bone warriors" },
        spearTip: { kind: "mat", icon: "🔺", name: "Spear tip", rarity: "common", from: "Bone spearthrowers" },
        leather: { kind: "mat", icon: "🟫", name: "Leather", rarity: "common", from: "Axe throwers" },
        venomSac: { kind: "mat", icon: "🟢", name: "Venom sac", rarity: "uncommon", from: "Explosive spiders" },
        cog: { kind: "mat", icon: "⚙️", name: "Iron cog", rarity: "uncommon", from: "Iron guards" },
        toadSkin: { kind: "mat", icon: "🐸", name: "Toad skin", rarity: "uncommon", from: "Giant toads" },
        iceShard: { kind: "mat", icon: "🔷", name: "Ice shard", rarity: "uncommon", from: "Ice guardians" },
        flower: { kind: "mat", icon: "🌼", name: "Wild flower", rarity: "common", from: "Grows in the farmlands" },
        moss: { kind: "mat", icon: "🍀", name: "Glow moss", rarity: "uncommon", from: "Grows in the spider woods" },
        cactus: { kind: "mat", icon: "🌵", name: "Cactus flesh", rarity: "common", from: "Grows in the dunes" },
        snowbloom: { kind: "mat", icon: "❄️", name: "Snowbloom", rarity: "rare", from: "Grows on the frost peaks" },
        silk: { kind: "mat", icon: "🕸️", name: "Spider silk", rarity: "common", from: "Spiders and spiderlings" },
        herb: { kind: "mat", icon: "🌿", name: "Healing herb", rarity: "common", from: "The Farmlands and the Spider Woods" },
        shroom: { kind: "mat", icon: "🍄", name: "Glow mushroom", rarity: "common", from: "The Spider Woods" },
        axehead: { kind: "mat", icon: "🪓", name: "Axe head", rarity: "uncommon", from: "Axe throwers" },
        iron: { kind: "mat", icon: "⛓️", name: "Iron scrap", rarity: "uncommon", from: "Iron guards" },
        slime: { kind: "mat", icon: "🫧", name: "Toad slime", rarity: "uncommon", from: "Giant toads" },
        ore: { kind: "mat", icon: "🪨", name: "Ore", rarity: "uncommon", from: "The raiders' camp, the Sunken Dunes, the Frost Peaks" },
        frost: { kind: "mat", icon: "❄️", name: "Frost crystal", rarity: "rare", from: "Ice guardians; the Frost Peaks" },
        ember: { kind: "mat", icon: "🔥", name: "Ember", rarity: "rare", from: "Imps, now and then" },
        queenSilk: { kind: "mat", icon: "👑", name: "Queen's silk", rarity: "epic", from: "Ashira, the Spider Queen" },
        sandCore: { kind: "mat", icon: "⏳", name: "Sand core", rarity: "epic", from: "Kalidor of the Sands" },
        frostHeart: { kind: "mat", icon: "💠", name: "Frost heart", rarity: "epic", from: "Shai-Khold" },
        captainJaw: { kind: "mat", icon: "☠️", name: "Rattlebones' jaw", rarity: "epic", from: "Captain Rattlebones" },
        slag: { kind: "mat", icon: "🪨", name: "Slag", rarity: "common", from: "A fusion of two things that don't go together", junk: true },
        // 🏠 (2026-12) the home regions' own
        inkPage: { kind: "mat", icon: "📄", name: "Inked page", rarity: "common", from: "Animated tomes (Aurelspire)" },
        wispSpark: { kind: "mat", icon: "⚡", name: "Storm spark", rarity: "uncommon", from: "Storm wisps (Aurelspire)" },
        crystalShard: { kind: "mat", icon: "💎", name: "Crystal shard", rarity: "uncommon", from: "Crystal golems; Aurelspire's crystal gardens" },
        boarTusk: { kind: "mat", icon: "🦷", name: "Boar tusk", rarity: "uncommon", from: "Wild boars (Ashford Hold)" },
        ratTail: { kind: "mat", icon: "🐀", name: "Rat tail", rarity: "common", from: "Sewer rats (Murkwater)" },
        oozeGlob: { kind: "mat", icon: "🟩", name: "Sewer ooze", rarity: "common", from: "Sewer slimes (Murkwater)" },
        lanternGlass: { kind: "mat", icon: "🏮", name: "Red lantern glass", rarity: "uncommon", from: "The Red Lantern gang (Murkwater)" },
        golemCore: { kind: "mat", icon: "🔮", name: "Golem core", rarity: "rare", from: "The Crystal Golem" },
        greatTusk: { kind: "mat", icon: "🐗", name: "The Boar King's tusk", rarity: "rare", from: "Great Tusk, the Boar King" },
        harbourSeal: { kind: "mat", icon: "⚓", name: "Harbour seal", rarity: "rare", from: "The Harbourmaster" },
        // 📜 the story's riddles — made in the furnace (work out what goes in)
        // ⛵ Story 2's: Saltmere's shore
        crabShell: { kind: "mat", icon: "🦀", name: "Crab shell", rarity: "common", from: "Rock crabs (Saltmere)" },
        seaPearl: { kind: "mat", icon: "🫧", name: "Sea pearl", rarity: "uncommon", from: "Rock crabs and sea serpents, now and then (Saltmere)" },
        // 🏝️ Story 3's: the Pale Isles
        boneDust: { kind: "mat", icon: "🦴", name: "Bone dust", rarity: "common", from: "Pale thralls and bone hounds (the Pale Isles)" },
        wraithVeil: { kind: "mat", icon: "🌫️", name: "Wraith veil", rarity: "uncommon", from: "Mist wraiths (the Pale Isles)" },
        paleMarble: { kind: "mat", icon: "🪨", name: "Pale marble", rarity: "uncommon", from: "Marble sentinels (the Pale Isles)" },
        dawnLantern: { kind: "mat", icon: "🏮", name: "Dawn lantern", rarity: "rare", from: "The furnace — a riddle of Sister Ysra's" },
        truthglassLens: { kind: "mat", icon: "🔍", name: "Truthglass lens", rarity: "rare", from: "The furnace — a riddle of Orren's" },
        nightshade: { kind: "mat", icon: "🌙", name: "Nightshade draught", rarity: "rare", from: "The furnace — a riddle of Vesna's" },
        // materials you make in the furnace (for the better things)
        ironIngot: { kind: "mat", icon: "🔩", name: "Iron ingot", rarity: "rare", from: "The furnace: iron scrap + iron scrap" },
        silkThread: { kind: "mat", icon: "🧵", name: "Silk thread", rarity: "uncommon", from: "The furnace: spider silk + a healing herb" },
        emberCore: { kind: "mat", icon: "🌋", name: "Ember core", rarity: "rare", from: "The furnace: ember + ember" },
        glacierGlass: { kind: "mat", icon: "🧊", name: "Glacier glass", rarity: "epic", from: "The furnace: frost crystal + frost crystal" },
        toxicGel: { kind: "mat", icon: "☣️", name: "Toxic gel", rarity: "uncommon", from: "The furnace: toad slime + a glow mushroom" },
        // potions: carried; they drink themselves when you need them
        hpPot: { kind: "potion", color: "#ff4f6a", name: "Health potion", rarity: "common", heal: 0.35, desc: "Heals 35% — drinks itself when your HP drops below 30%." },
        mpPot: { kind: "potion", color: "#3a8bff", name: "Mana potion", rarity: "common", mana: 0.5, desc: "Refills half your mana — drinks itself when you run out." },
        bigHp: { kind: "potion", color: "#d6246e", name: "Greater health potion", rarity: "rare", heal: 0.7, desc: "Heals 70% — drinks itself when your HP drops below 30%." },
        bigMp: { kind: "potion", color: "#1f5fd6", name: "Greater mana potion", rarity: "rare", mana: 1, desc: "Fills your mana — drinks itself when you run out." },
        twinPot: { kind: "potion", color: "#a35cff", name: "Twin potion", rarity: "uncommon", heal: 0.35, mana: 0.5, desc: "Heals 35% and refills half your mana — drinks itself when you're low on either." },
        greaterTwin: { kind: "potion", color: "#7a2fe0", name: "Greater twin potion", rarity: "rare", heal: 0.7, mana: 1, desc: "Heals 70% and fills your mana — drinks itself when you're low on either." },
        lifeElixir: { kind: "potion", color: "#ffb02e", name: "Elixir of life", rarity: "epic", heal: 1, desc: "Heals you to full — drinks itself when your HP drops below 30%." },
        // gear: weapons (your weapon — and more damage), armour, charms
        boneClub: { kind: "gear", slot: "weapon", icon: "🦴", name: "Bone Club", rarity: "common", weapon: "sword", add: { dmg: 8 } },
        fangDagger: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Imp-fang Dagger", rarity: "uncommon", weapon: "sword", add: { dmg: 10, crit: 4 } },
        silkBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Silk Bow", rarity: "uncommon", weapon: "bow", add: { dmg: 10 } },
        balancedAxes: { kind: "gear", slot: "weapon", icon: "🪓", name: "Balanced Axes", rarity: "rare", weapon: "axes", add: { dmg: 14 } },
        ironMace: { kind: "gear", slot: "weapon", icon: "🔨", name: "Iron Mace", rarity: "rare", weapon: "sword", add: { dmg: 20 } },
        emberStaff: { kind: "gear", slot: "weapon", icon: "🪄", name: "Ember Staff", rarity: "rare", weapon: "staff", add: { dmg: 16 } },
        frostBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Frostbow", rarity: "epic", weapon: "longbow", add: { dmg: 20, crit: 5 } },
        queenBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Spider Queen's Bow", rarity: "legendary", weapon: "longbow", add: { dmg: 30, crit: 8, luck: 10 } },
        duneBreaker: { kind: "gear", slot: "weapon", icon: "🔱", name: "Dune Breaker", rarity: "legendary", weapon: "lance", add: { dmg: 30, def: 8 } },
        frostScepter: { kind: "gear", slot: "weapon", icon: "💀", name: "Frost Scepter", rarity: "legendary", weapon: "skulls", add: { dmg: 28, mana: 40 } },
        boneReaver: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Bone Reaver", rarity: "legendary", weapon: "sword", add: { dmg: 28, crit: 6 } },
        skullStaff: { kind: "gear", slot: "weapon", icon: "💀", name: "Bone Skull Staff", rarity: "rare", weapon: "skulls", add: { dmg: 15, mana: 15 } },
        venomBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Venom Bow", rarity: "rare", weapon: "bow", add: { dmg: 14, crit: 4 } },
        ironSword: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Iron Sword", rarity: "rare", weapon: "sword", add: { dmg: 16, crit: 3 } },
        ironLance: { kind: "gear", slot: "weapon", icon: "🔱", name: "Iron Lance", rarity: "rare", weapon: "lance", add: { dmg: 18, def: 3 } },
        emberBrand: { kind: "gear", slot: "weapon", icon: "🔥", name: "Ember Brand", rarity: "rare", weapon: "torch", add: { dmg: 15 } },
        toadBombs: { kind: "gear", slot: "weapon", icon: "💣", name: "Toad Bombs", rarity: "rare", weapon: "bombs", add: { dmg: 16 } },
        steelMace: { kind: "gear", slot: "weapon", icon: "🔨", name: "Steel Mace", rarity: "epic", weapon: "sword", add: { dmg: 26 } },
        huntersAxes: { kind: "gear", slot: "weapon", icon: "🪓", name: "Hunter's Axes", rarity: "epic", weapon: "axes", add: { dmg: 22, crit: 4 } },
        rocketPack: { kind: "gear", slot: "weapon", icon: "🚀", name: "Rocket Pack", rarity: "epic", weapon: "rocket", add: { dmg: 22 } },
        glacierStaff: { kind: "gear", slot: "weapon", icon: "🪄", name: "Glacier Staff", rarity: "epic", weapon: "staff", add: { dmg: 22, mana: 20 } },
        captainsCutlass: { kind: "gear", slot: "weapon", icon: "⚔️", name: "Captain's Cutlass", rarity: "legendary", weapon: "sword", add: { dmg: 30, luck: 8 } },
        webweaverStaff: { kind: "gear", slot: "weapon", icon: "🪄", name: "Webweaver Staff", rarity: "legendary", weapon: "staff", add: { dmg: 28, mana: 30, crit: 5 } },
        sandstormRockets: { kind: "gear", slot: "weapon", icon: "🚀", name: "Sandstorm Rockets", rarity: "legendary", weapon: "rocket", add: { dmg: 32 } },
        wintersBite: { kind: "gear", slot: "weapon", icon: "🪓", name: "Winter's Bite", rarity: "legendary", weapon: "axes", add: { dmg: 30, crit: 6 } },
        bonePlate: { kind: "gear", slot: "armour", icon: "🦺", name: "Bone Plate", rarity: "common", add: { def: 6 } },
        silkCloak: { kind: "gear", slot: "armour", icon: "🧥", name: "Silk Cloak", rarity: "uncommon", add: { def: 4, speed: 6 } },
        chainShirt: { kind: "gear", slot: "armour", icon: "🎽", name: "Chain Shirt", rarity: "uncommon", add: { def: 8, hp: 15 } },
        ironPlate: { kind: "gear", slot: "armour", icon: "🛡️", name: "Iron Plate", rarity: "rare", add: { def: 12 } },
        knightMail: { kind: "gear", slot: "armour", icon: "🛡️", name: "Knight's Mail", rarity: "epic", add: { def: 18, hp: 30 } },
        threadVest: { kind: "gear", slot: "armour", icon: "🦺", name: "Thread Vest", rarity: "uncommon", add: { def: 5, speed: 4 } },
        emberMail: { kind: "gear", slot: "armour", icon: "🧯", name: "Ember Mail", rarity: "rare", add: { def: 10, dmg: 4 } },
        frostGuard: { kind: "gear", slot: "armour", icon: "🛡️", name: "Frost Guard", rarity: "epic", add: { def: 16, mana: 20 } },
        raiderCoat: { kind: "gear", slot: "armour", icon: "🧥", name: "Raider King's Coat", rarity: "legendary", add: { def: 22, hp: 40 } },
        queenRobe: { kind: "gear", slot: "armour", icon: "👘", name: "Queen's Silk Robe", rarity: "legendary", add: { def: 14, speed: 12, luck: 8 } },
        fangCharm: { kind: "gear", slot: "charm", icon: "🦷", name: "Lucky Fang", rarity: "uncommon", add: { luck: 10 } },
        toadAmulet: { kind: "gear", slot: "charm", icon: "🧿", name: "Toad Amulet", rarity: "uncommon", add: { hp: 20 } },
        emberCharm: { kind: "gear", slot: "charm", icon: "📿", name: "Ember Charm", rarity: "rare", add: { dmg: 6 } },
        frostRing: { kind: "gear", slot: "charm", icon: "💍", name: "Frost Ring", rarity: "rare", add: { mana: 30 } },
        phoenixCharm: { kind: "gear", slot: "charm", icon: "🪶", name: "Phoenix Charm", rarity: "epic", add: { dmg: 10, luck: 10, crit: 5 } },
        herbPouch: { kind: "gear", slot: "charm", icon: "🌱", name: "Herb Pouch", rarity: "uncommon", add: { hp: 15 } },
        venomCharm: { kind: "gear", slot: "charm", icon: "🐍", name: "Venom Charm", rarity: "rare", add: { crit: 6 } },
        ironBand: { kind: "gear", slot: "charm", icon: "⭕", name: "Iron Band", rarity: "rare", add: { def: 5, hp: 10 } },
        sunAmulet: { kind: "gear", slot: "charm", icon: "☀️", name: "Sun Amulet", rarity: "epic", add: { dmg: 8, hp: 20 } },
        starCharm: { kind: "gear", slot: "charm", icon: "🌟", name: "Star of Hearthmoor", rarity: "legendary", add: { luck: 15, crit: 8, dmg: 8 } },
        // 🪵🪶 more to make (2026-12): a branch and a sword make a Branchblade — and much more
        walkingStick: { kind: "gear", slot: "weapon", icon: "🦯", name: "Walking Stick", rarity: "common", weapon: "staff", add: { dmg: 6, mana: 5 } },
        twigBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Twig Bow", rarity: "common", weapon: "bow", add: { dmg: 7 } },
        stoneAxe: { kind: "gear", slot: "weapon", icon: "🪓", name: "Stone Axe", rarity: "common", weapon: "axes", add: { dmg: 8 } },
        spikedClub: { kind: "gear", slot: "weapon", icon: "🏏", name: "Spiked Club", rarity: "uncommon", weapon: "sword", add: { dmg: 10, crit: 2 } },
        boneSpear: { kind: "gear", slot: "weapon", icon: "🔱", name: "Bone Spear", rarity: "uncommon", weapon: "lance", add: { dmg: 11 } },
        webSling: { kind: "gear", slot: "weapon", icon: "🪃", name: "Web Sling", rarity: "uncommon", weapon: "sling", add: { dmg: 8, luck: 3 } },
        campTorch: { kind: "gear", slot: "weapon", icon: "🔥", name: "Camp Torch", rarity: "uncommon", weapon: "torch", add: { dmg: 9 } },
        branchblade: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Branchblade", rarity: "rare", weapon: "sword", add: { dmg: 18, luck: 4 } },
        icicleWand: { kind: "gear", slot: "weapon", icon: "🪄", name: "Icicle Wand", rarity: "rare", weapon: "staff", add: { dmg: 14, mana: 15 } },
        venomFang: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Venom Fang", rarity: "rare", weapon: "sword", add: { dmg: 13, crit: 7 } },
        featherBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Feathered Bow", rarity: "rare", weapon: "bow", add: { dmg: 14, crit: 5 } },
        frostblade: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Frostblade", rarity: "epic", weapon: "sword", add: { dmg: 22, crit: 5 } },
        flameSword: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Flame Sword", rarity: "epic", weapon: "sword", add: { dmg: 24 } },
        plumedLance: { kind: "gear", slot: "weapon", icon: "🔱", name: "Plumed Lance", rarity: "epic", weapon: "lance", add: { dmg: 22, speed: 6 } },
        phoenixQuill: { kind: "gear", slot: "weapon", icon: "🪶", name: "Phoenix Quill", rarity: "epic", weapon: "staff", add: { dmg: 20, mana: 20 } },
        jawboneClub: { kind: "gear", slot: "weapon", icon: "☠️", name: "Jawbone Club", rarity: "epic", weapon: "sword", add: { dmg: 24, crit: 4 } },
        barkVest: { kind: "gear", slot: "armour", icon: "🦺", name: "Bark Vest", rarity: "common", add: { def: 5, hp: 10 } },
        featherCloak: { kind: "gear", slot: "armour", icon: "🧥", name: "Feather Cloak", rarity: "rare", add: { def: 6, speed: 12 } },
        twigWreath: { kind: "gear", slot: "charm", icon: "🌿", name: "Twig Wreath", rarity: "common", add: { hp: 10 } },
        featherCharm: { kind: "gear", slot: "charm", icon: "🪶", name: "Feather Charm", rarity: "uncommon", add: { speed: 6, luck: 4 } },
        threadBracelet: { kind: "gear", slot: "charm", icon: "🧵", name: "Thread Bracelet", rarity: "uncommon", add: { speed: 4, luck: 4 } },
        huntersTotem: { kind: "gear", slot: "charm", icon: "🗿", name: "Hunter's Totem", rarity: "rare", add: { crit: 5, luck: 5 } },
        queensFan: { kind: "gear", slot: "charm", icon: "🪭", name: "Queen's Fan", rarity: "epic", add: { luck: 15, speed: 6 } },
        heartOfSeasons: { kind: "gear", slot: "charm", icon: "💞", name: "Heart of Seasons", rarity: "legendary", add: { dmg: 10, mana: 30, hp: 20 } },
        // 🧪 more potions
        flowerTea: { kind: "potion", color: "#ff7ac0", name: "Flower tea", rarity: "uncommon", heal: 0.5, desc: "Heals half your HP — drinks itself when your HP drops below 30%." },
        mossBrew: { kind: "potion", color: "#46c99a", name: "Glowmoss brew", rarity: "uncommon", mana: 0.75, desc: "Refills three-quarters of your mana — drinks itself when you run out." },
        cactusJuice: { kind: "potion", color: "#8fd14f", name: "Cactus juice", rarity: "common", heal: 0.3, mana: 0.3, desc: "A little HP and mana — drinks itself when you're low on either." },
        snowElixir: { kind: "potion", color: "#e6f6ff", name: "Snowbloom elixir", rarity: "epic", heal: 1, mana: 1, desc: "Fills your HP and your mana — drinks itself when you're low on either." },
        // ⚔️ more weapons — what each monster leaves, put to use; and two great ones merged into one
        rustyCleaver: { kind: "gear", slot: "weapon", icon: "🔪", name: "Rusty Cleaver", rarity: "uncommon", weapon: "sword", add: { dmg: 10 } },
        huntingSpear: { kind: "gear", slot: "weapon", icon: "🔱", name: "Hunting Spear", rarity: "uncommon", weapon: "lance", add: { dmg: 11, speed: 2 } },
        leatherSling: { kind: "gear", slot: "weapon", icon: "🪃", name: "Leather Sling", rarity: "common", weapon: "sling", add: { dmg: 7 } },
        cactusClub: { kind: "gear", slot: "weapon", icon: "🌵", name: "Cactus Club", rarity: "uncommon", weapon: "sword", add: { dmg: 11 } },
        blossomWand: { kind: "gear", slot: "weapon", icon: "🪄", name: "Blossom Wand", rarity: "uncommon", weapon: "staff", add: { dmg: 9, mana: 15 } },
        strappedAxes: { kind: "gear", slot: "weapon", icon: "🪓", name: "Strapped Axes", rarity: "uncommon", weapon: "axes", add: { dmg: 10 } },
        reforgedBlade: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Reforged Blade", rarity: "rare", weapon: "sword", add: { dmg: 17, crit: 3 } },
        venomDarts: { kind: "gear", slot: "weapon", icon: "🎯", name: "Venom Darts", rarity: "rare", weapon: "bow", add: { dmg: 13, crit: 6 } },
        mossStaff: { kind: "gear", slot: "weapon", icon: "🪄", name: "Glowmoss Staff", rarity: "rare", weapon: "staff", add: { dmg: 15, mana: 20 } },
        snowBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Snowbloom Bow", rarity: "rare", weapon: "bow", add: { dmg: 13, crit: 4 } },
        icefangSpear: { kind: "gear", slot: "weapon", icon: "🔱", name: "Icefang Spear", rarity: "rare", weapon: "lance", add: { dmg: 16 } },
        cogBombs: { kind: "gear", slot: "weapon", icon: "💣", name: "Clockwork Bombs", rarity: "epic", weapon: "bombs", add: { dmg: 24 } },
        dunesTrident: { kind: "gear", slot: "weapon", icon: "🔱", name: "Trident of the Dunes", rarity: "epic", weapon: "lance", add: { dmg: 24, crit: 3 } },
        vipersEdge: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Viper's Edge", rarity: "epic", weapon: "sword", add: { dmg: 22, crit: 7 } },
        broodStaff: { kind: "gear", slot: "weapon", icon: "💀", name: "Brood Staff", rarity: "epic", weapon: "skulls", add: { dmg: 20, mana: 20 } },
        stingwingBow: { kind: "gear", slot: "weapon", icon: "🏹", name: "Stingwing Bow", rarity: "epic", weapon: "longbow", add: { dmg: 22, crit: 6 } },
        clockworkRockets: { kind: "gear", slot: "weapon", icon: "🚀", name: "Clockwork Rockets", rarity: "legendary", weapon: "rocket", add: { dmg: 34, crit: 4 } },
        everflameBranch: { kind: "gear", slot: "weapon", icon: "🔥", name: "Everflame Branch", rarity: "epic", weapon: "sword", add: { dmg: 26, luck: 6 } },
        twinSeasons: { kind: "gear", slot: "weapon", icon: "⚔️", name: "Twin Seasons", rarity: "epic", weapon: "sword", add: { dmg: 28, crit: 5 } },
        // 🛡️ more armour
        leatherJerkin: { kind: "gear", slot: "armour", icon: "🦺", name: "Leather Jerkin", rarity: "common", add: { def: 6, speed: 2 } },
        cactusPlate: { kind: "gear", slot: "armour", icon: "🌵", name: "Thornback Plate", rarity: "uncommon", add: { def: 9 } },
        toadhideCoat: { kind: "gear", slot: "armour", icon: "🧥", name: "Toadhide Coat", rarity: "uncommon", add: { def: 7, hp: 15 } },
        patchworkMail: { kind: "gear", slot: "armour", icon: "🎽", name: "Patchwork Mail", rarity: "rare", add: { def: 12, hp: 10 } },
        mossCloak: { kind: "gear", slot: "armour", icon: "🧥", name: "Mossweave Cloak", rarity: "rare", add: { def: 8, hp: 20, speed: 6 } },
        cogPlate: { kind: "gear", slot: "armour", icon: "🛡️", name: "Clockwork Plate", rarity: "epic", add: { def: 18, dmg: 4 } },
        snowMantle: { kind: "gear", slot: "armour", icon: "🧣", name: "Snowbloom Mantle", rarity: "epic", add: { def: 10, speed: 12, mana: 20 } },
        // 📿 more charms
        flowerCrown: { kind: "gear", slot: "charm", icon: "💐", name: "Flower Crown", rarity: "common", add: { luck: 6 } },
        mossLocket: { kind: "gear", slot: "charm", icon: "🍀", name: "Glowmoss Locket", rarity: "uncommon", add: { hp: 12 } },
        snowPin: { kind: "gear", slot: "charm", icon: "❄️", name: "Snowbloom Pin", rarity: "uncommon", add: { mana: 15, luck: 4 } },
        explorerBelt: { kind: "gear", slot: "charm", icon: "🎗️", name: "Explorer's Belt", rarity: "uncommon", add: { def: 3, speed: 4 } },
        spearTotem: { kind: "gear", slot: "charm", icon: "🗿", name: "Spear Totem", rarity: "uncommon", add: { crit: 4, dmg: 2 } },
        desertRose: { kind: "gear", slot: "charm", icon: "🌹", name: "Desert Rose", rarity: "rare", add: { luck: 10, hp: 10 } },
        cogCharm: { kind: "gear", slot: "charm", icon: "⚙️", name: "Clockwork Heart", rarity: "rare", add: { def: 6, crit: 4 } },
        toadkingCharm: { kind: "gear", slot: "charm", icon: "🐸", name: "Toadking's Charm", rarity: "rare", add: { hp: 35 } },
        shardPendant: { kind: "gear", slot: "charm", icon: "🔷", name: "Ice Shard Pendant", rarity: "rare", add: { mana: 25 } },
        viperRing: { kind: "gear", slot: "charm", icon: "💍", name: "Viper Ring", rarity: "epic", add: { crit: 8, mana: 20 } },
        hearthmoorCrown: { kind: "gear", slot: "charm", icon: "👑", name: "Crown of Hearthmoor", rarity: "legendary", add: { luck: 20, crit: 10, dmg: 12 } },
        // 📜 (2026-12) the story's gear: each class's own (quests give them; the furnace makes them too)
        apprenticeRobe: { kind: "gear", slot: "armour", icon: "🥋", name: "Apprentice Robe", rarity: "common", add: { def: 3, mana: 15 } },
        kaelStaff: { kind: "gear", slot: "weapon", icon: "🪄", name: "Kael's Staff", rarity: "uncommon", weapon: "staff", add: { dmg: 12, mana: 10 } },
        towerMantle: { kind: "gear", slot: "armour", icon: "🧙", name: "Tower-Sworn Mantle", rarity: "epic", add: { def: 12, mana: 40, dmg: 4 } },
        squireTabard: { kind: "gear", slot: "armour", icon: "🎽", name: "Squire's Tabard", rarity: "common", add: { def: 7, hp: 10 } },
        wolfhideCloak: { kind: "gear", slot: "armour", icon: "🐺", name: "Wolfhide Cloak", rarity: "uncommon", add: { def: 6, speed: 5 } },
        ashfordBulwark: { kind: "gear", slot: "armour", icon: "🛡️", name: "Ashford Bulwark", rarity: "rare", add: { def: 14, hp: 25 } },
        oathboundBlade: { kind: "gear", slot: "weapon", icon: "⚔️", name: "Oathbound Blade", rarity: "rare", weapon: "sword", add: { dmg: 18, def: 3 } },
        oathkeeperPlate: { kind: "gear", slot: "armour", icon: "🛡️", name: "Oathkeeper Plate", rarity: "epic", add: { def: 20, hp: 40 } },
        shadowCloak: { kind: "gear", slot: "armour", icon: "🧥", name: "Shadow Cloak", rarity: "common", add: { def: 3, speed: 6 } },
        lockpickCharm: { kind: "gear", slot: "charm", icon: "🗝️", name: "Lockpick Charm", rarity: "uncommon", add: { luck: 8 } },
        quietFangs: { kind: "gear", slot: "weapon", icon: "🗡️", name: "Quiet Hands' Fangs", rarity: "uncommon", weapon: "daggers", add: { dmg: 11, crit: 5 } },
        nightveil: { kind: "gear", slot: "armour", icon: "🌑", name: "Nightveil", rarity: "epic", add: { def: 10, speed: 10, crit: 5 } },
        shellArmour: { kind: "gear", slot: "armour", icon: "🦀", name: "Shell Armour", rarity: "uncommon", add: { def: 9, hp: 12 } },
        tideTrident: { kind: "gear", slot: "weapon", icon: "🔱", name: "Tidecaller's Trident", rarity: "rare", weapon: "lance", add: { dmg: 20, mana: 15 } },
        // 🏝️ (2026-12-11, Story 3)
        boneMail: { kind: "gear", slot: "armour", icon: "🦴", name: "Bone-Plate Mail", rarity: "uncommon", add: { def: 11, hp: 14 } },
        ysraLantern: { kind: "gear", slot: "charm", icon: "🏮", name: "Ysra's Lantern", rarity: "rare", add: { luck: 6, mana: 12, def: 4 } },
        // (bags: no longer needed — your bag has no limit now. Ones you have can be sold.)
        satchel: { kind: "bag", icon: "👜", name: "Sturdy Satchel", rarity: "rare", slots: 5, desc: "Not needed any more — your bag has no limit. The shop will buy it." },
        threadPouch: { kind: "bag", icon: "👝", name: "Thread Pouch", rarity: "uncommon", slots: 3, desc: "Not needed any more — your bag has no limit. The shop will buy it." },
        explorerPack: { kind: "bag", icon: "🎒", name: "Explorer's Pack", rarity: "epic", slots: 10, desc: "Not needed any more — your bag has no limit. The shop will buy it." }
    };
    const GEAR_SLOTS = [{ id: "weapon", icon: "⚔️", name: "Weapon" }, { id: "armour", icon: "🛡️", name: "Armour" }, { id: "charm", icon: "💍", name: "Charm" }];
    /* 📖 what each material is and what it's good for (2026-12: tap anything and it says what it does — found or not;
       which two things make what stays a secret till you find its 📜 recipe) */
    const MAT_DESC = {
        // ⛵ (2026-12-06, Story 2) Saltmere's
        crabShell: "A rock crab's hard shell, off Saltmere's shore. Shell armour, with a bit of leather.",
        seaPearl: "A pearl from the Drowned Coast — the crabs and serpents keep them. Saltmere's council takes them as bribes; a trident takes one too.",
        // 🏝️ (2026-12-11, Story 3) the Pale Isles'
        boneDust: "Grey dust off the Pale King's thralls and hounds. Boatwrights mix it into pitch; with leather it makes bone-plate mail.",
        wraithVeil: "A scrap of a mist wraith — cold, and lighter than air. Half of a riddle of Sister Ysra's.",
        paleMarble: "White stone from a marble sentinel. It was a living thing once, they say on the isles.",
        dawnLantern: "Dawn, held in glass. Sister Ysra's riddle, answered — it lights a way through the Mistmother's mist.",
        // 🏠 (2026-12, the story) the home regions' own
        inkPage: "A page torn from an animated tome, still faintly inked. Robes and scrolls in the furnace.",
        wispSpark: "A crackling spark left by a storm wisp — it never quite goes out. Staffs, and half of a riddle of Orren's.",
        crystalShard: "A shard of the crystal that grows in Aurelspire's gardens (the golems are made of it). The other half of Orren's riddle.",
        boarTusk: "A curved tusk off a wild boar of Ashford Hold. Cloaks and armour — Ashford's smith swears by them.",
        ratTail: "A sewer rat's tail, from Murkwater. Nobody asks what it's for. Cloaks, charms — and a sleeping draught, if you know the rhyme.",
        oozeGlob: "A wobbling glob of sewer slime from Murkwater's canals. Sticky, smelly, and the start of more than you'd think.",
        lanternGlass: "Red glass from a Red Lantern's lamp. Old Mags pays for it, and the Quiet Hands' daggers are made with it.",
        golemCore: "The glowing heart of the Crystal Golem. It hums. Mages want it for their finest mantles.",
        greatTusk: "Great Tusk's own tusk — the Boar King of Ashford's woods. An Oathbound Blade needs it.",
        harbourSeal: "The Harbourmaster's red seal. With it, Murkwater's harbour opened for anyone who paid — now it's yours.",
        truthglassLens: "A lens that shows what's hidden — the answer to Orren's riddle. Keep it.",
        nightshade: "A sleeping draught, brewed to Vesna's rhyme. One sip and a guard dreams for hours.",
        bone: "Old, dry bone from the skeleton raiders. Sturdy enough to shape into clubs, plates and staff handles — the furnace's everyday stuff.",
        fang: "A sharp little fang off an imp, with a bite of poison in it. Daggers, spiked clubs and lucky charms.",
        branch: "A plain stick of wood from a broken crate. Humble, but it goes into more things than anything else: sticks, bows, spears, torches, wands…",
        feather: "A light, leathery feather from an imp's wing. Bows, lances, cloaks and totems.",
        rustyBlade: "A notched old blade off a bone warrior. Reforge it into a cleaver or a proper blade, or patch it into mail.",
        spearTip: "An iron spear point the bone spearthrowers throw. Put it on a shaft for a spear — or a trident.",
        leather: "Tough leather from an axe thrower's kit. Slings, straps, jerkins and belts.",
        venomSac: "A swollen sac from an explosive spider — handle with care. It makes blades, staffs and rings venomous.",
        cog: "A heavy iron cog from an iron guard's armour. Clockwork things: bombs, plate and charms.",
        toadSkin: "Thick, slick skin of a giant toad. A tough coat — and charms fit for a toad king.",
        iceShard: "A shard of living ice off an ice guardian; it never melts. Spear points and pendants.",
        flower: "A wild flower from the farmlands. Brews into a soothing tea, and makes wands, crowns and pins.",
        moss: "A soft green moss that glows in the dark of the Spider Woods. Brews into a mana draught, and goes into a glowing staff, a cloak and a locket.",
        cactus: "Juicy cactus flesh from the dunes. Squeeze it for a drink, or use its spines for clubs and plate.",
        snowbloom: "A rare white flower that only opens on the frost peaks. Elixirs, a bow, a mantle and a pin — all cold and bright.",
        silk: "Strong spider silk. Bows, cloaks, chain shirts and thread — half the cloth in The Keep starts here.",
        herb: "A common healing herb — the start of every health and mana potion, and pouches, wreaths and thread.",
        shroom: "A mushroom that glows faintly. Mana potions, staffs and poison gel.",
        axehead: "A spare head off an axe thrower's axe. Balance a pair and they fly true.",
        iron: "Scrap iron off the iron guards. Smelt two into an ingot, or use it as it is in maces, plate and chain.",
        slime: "Sticky toad slime. Strong potions, amulets, slings, poison gel — and bombs.",
        ore: "Raw ore from the hills. Plate, rings, lances, axes and charms.",
        frost: "A crystal of deep frost. Everything cold: bows, rings, wands, blades, glacier glass and the elixir of life.",
        ember: "A coal that never goes out — imps drop one now and then. Fiery staffs, brands, mail, charms and bombs.",
        queenSilk: "Silk spun by Ashira herself — shimmering and unbreakable. The finest bows, staffs and robes.",
        sandCore: "The heart of Kalidor's sandstorm, still swirling. The mightiest maces and rockets.",
        frostHeart: "The frozen heart of Shai-Khold. Legendary scepters, axes and charms.",
        captainJaw: "Captain Rattlebones' own jawbone — it still grins. Legendary cutlasses, coats and crowns.",
        slag: "What's left when two things that don't go together are fused. Worth almost nothing — sell it.",
        ironIngot: "A bar of good iron, smelted from scrap. Swords, lances, maces, axes, rockets and bands.",
        silkThread: "Spider silk spun fine with a herb. Vests, pouches, bracelets and belts.",
        emberCore: "Two embers fused into one blazing core. Rockets, amulets, quills — and something legendary.",
        glacierGlass: "Frost crystal fused clear as glass. Glacier staffs and frost guards.",
        toxicGel: "Slime and mushroom fused into a glowing poison. Venom bows, charms and fangs."
    };
    const KIND_SAYS = { shot: "shoots", slash: "swings in an arc", thrust: "stabs far ahead", orb: "casts orbs that home in", lob: "throws bombs that burst", flame: "burns everything close", spin: "throws blades that cut through" };
    // a line on what a thing is: a material's (MAT_DESC), a potion's or bag's own, and for gear what it is and how it fights
    function itemDesc(id) {
        const it = Object.prototype.hasOwnProperty.call(ITEMS, id) ? ITEMS[id] : null;
        if (!it) return "";
        if (it.kind === "mat") return MAT_DESC[id] || "";
        if (it.kind !== "gear") return it.desc || "";
        const W = it.weapon && WEAPONS[it.weapon], slot = GEAR_SLOTS.find(g => g.id === it.slot);
        const what = it.slot === "weapon" ? (W ? `A weapon — you fight with it as ${W.icon} ${W.name}: it ${KIND_SAYS[W.kind] || "hits"}${W.pierce ? ", through more than one" : ""}.` : "A weapon.")
            : it.slot === "armour" ? "Armour — worn over your clothes, in your 🛡️ armour slot." : "A charm — worn in your 💍 charm slot.";
        return `${what} Worn in The Keep on top of your outfit. Each one you find rolls its own rarity and stats — the rarer, the stronger.`;
    }
    // 🔥 A + B → C (either way round), and the chance it works. A failure loses the materials and potions; gear drops a rarity (Common gear breaks)
    const RECIPES = [
        ["herb", "herb", "hpPot", 0.95], ["shroom", "herb", "mpPot", 0.95], ["hpPot", "slime", "bigHp", 0.7],
        ["hpPot", "mpPot", "twinPot", 0.85], ["hpPot", "hpPot", "bigHp", 0.6], ["mpPot", "mpPot", "bigMp", 0.6], ["fangDagger", "captainJaw", "boneReaver", 0.25],
        ["bone", "bone", "boneClub", 0.85], ["fang", "bone", "fangDagger", 0.75], ["silk", "bone", "silkBow", 0.75],
        ["axehead", "iron", "balancedAxes", 0.6], ["boneClub", "iron", "ironMace", 0.6], ["ember", "shroom", "emberStaff", 0.55],
        ["silkBow", "frost", "frostBow", 0.45], ["frostBow", "queenSilk", "queenBow", 0.25], ["ironMace", "sandCore", "duneBreaker", 0.25], ["emberStaff", "frostHeart", "frostScepter", 0.25],
        ["bone", "iron", "bonePlate", 0.8], ["silk", "silk", "silkCloak", 0.8], ["iron", "silk", "chainShirt", 0.7],
        ["iron", "ore", "ironPlate", 0.6], ["ironPlate", "chainShirt", "knightMail", 0.4],
        ["fang", "shroom", "fangCharm", 0.75], ["slime", "herb", "toadAmulet", 0.75], ["ember", "ore", "emberCharm", 0.6],
        ["frost", "ore", "frostRing", 0.55], ["emberCharm", "fangCharm", "phoenixCharm", 0.35],
        ["silk", "slime", "webSling", 0.75],
        // made materials
        ["iron", "iron", "ironIngot", 0.8], ["silk", "herb", "silkThread", 0.85], ["ember", "ember", "emberCore", 0.6], ["frost", "frost", "glacierGlass", 0.5], ["slime", "shroom", "toxicGel", 0.8],
        // potions
        ["twinPot", "twinPot", "greaterTwin", 0.6], ["bigHp", "frost", "lifeElixir", 0.45],
        // weapons
        ["bone", "shroom", "skullStaff", 0.6], ["silkBow", "toxicGel", "venomBow", 0.55], ["ironIngot", "bone", "ironSword", 0.7], ["ironIngot", "ore", "ironLance", 0.6],
        ["ember", "boneClub", "emberBrand", 0.6], ["slime", "ember", "toadBombs", 0.55], ["ironMace", "ironIngot", "steelMace", 0.45], ["balancedAxes", "ironIngot", "huntersAxes", 0.45],
        ["emberCore", "ironIngot", "rocketPack", 0.4], ["emberStaff", "glacierGlass", "glacierStaff", 0.4],
        ["ironSword", "captainJaw", "captainsCutlass", 0.25], ["glacierStaff", "queenSilk", "webweaverStaff", 0.25], ["rocketPack", "sandCore", "sandstormRockets", 0.25], ["huntersAxes", "frostHeart", "wintersBite", 0.25],
        // armour
        ["silkThread", "bone", "threadVest", 0.8], ["chainShirt", "ember", "emberMail", 0.55], ["ironPlate", "glacierGlass", "frostGuard", 0.45], ["knightMail", "captainJaw", "raiderCoat", 0.25], ["silkCloak", "queenSilk", "queenRobe", 0.3],
        // charms
        ["herb", "silkThread", "herbPouch", 0.85], ["toxicGel", "fang", "venomCharm", 0.6], ["ironIngot", "silkThread", "ironBand", 0.65], ["emberCore", "toadAmulet", "sunAmulet", 0.45], ["phoenixCharm", "frostHeart", "starCharm", 0.25],
        // 🪵🪶 more to make: branches, feathers — and what goes with what
        ["branch", "branch", "walkingStick", 0.9], ["branch", "silk", "twigBow", 0.85], ["branch", "ore", "stoneAxe", 0.85], ["branch", "fang", "spikedClub", 0.75],
        ["branch", "bone", "boneSpear", 0.75], ["branch", "ember", "campTorch", 0.75], ["branch", "ironSword", "branchblade", 0.6], ["branch", "frost", "icicleWand", 0.55],
        ["branch", "silkThread", "barkVest", 0.85], ["branch", "herb", "twigWreath", 0.9], ["branch", "captainJaw", "jawboneClub", 0.4],
        ["fangDagger", "toxicGel", "venomFang", 0.55], ["feather", "silkBow", "featherBow", 0.55], ["feather", "ironLance", "plumedLance", 0.4], ["feather", "emberCore", "phoenixQuill", 0.4],
        ["feather", "silkCloak", "featherCloak", 0.55], ["feather", "herb", "featherCharm", 0.8], ["feather", "fang", "huntersTotem", 0.6], ["feather", "queenSilk", "queensFan", 0.35],
        ["ironSword", "frost", "frostblade", 0.45], ["ironSword", "ember", "flameSword", 0.45], ["frostHeart", "emberCore", "heartOfSeasons", 0.2],
        ["silkThread", "silkThread", "threadBracelet", 0.8],
        // 🌼🍀🌵❄️ what grows, and what each monster leaves (2026-12): more potions, weapons, armour, charms — and some merged
        ["flower", "herb", "flowerTea", 0.85], ["moss", "shroom", "mossBrew", 0.85], ["cactus", "cactus", "cactusJuice", 0.9], ["snowbloom", "lifeElixir", "snowElixir", 0.4],
        ["rustyBlade", "branch", "rustyCleaver", 0.8], ["spearTip", "branch", "huntingSpear", 0.8], ["leather", "branch", "leatherSling", 0.85], ["cactus", "branch", "cactusClub", 0.8],
        ["flower", "walkingStick", "blossomWand", 0.7], ["leather", "stoneAxe", "strappedAxes", 0.75], ["rustyBlade", "ironIngot", "reforgedBlade", 0.6], ["venomSac", "fang", "venomDarts", 0.6],
        ["moss", "walkingStick", "mossStaff", 0.6], ["snowbloom", "twigBow", "snowBow", 0.6], ["iceShard", "boneSpear", "icefangSpear", 0.6], ["cog", "toadBombs", "cogBombs", 0.45],
        ["spearTip", "ironLance", "dunesTrident", 0.45], ["venomSac", "ironSword", "vipersEdge", 0.45], ["venomSac", "skullStaff", "broodStaff", 0.45], ["featherBow", "venomBow", "stingwingBow", 0.4],
        ["sandCore", "cogBombs", "clockworkRockets", 0.3], ["branchblade", "flameSword", "everflameBranch", 0.3], ["frostblade", "flameSword", "twinSeasons", 0.25],
        ["leather", "leather", "leatherJerkin", 0.9], ["cactus", "bonePlate", "cactusPlate", 0.75], ["toadSkin", "leather", "toadhideCoat", 0.75], ["rustyBlade", "chainShirt", "patchworkMail", 0.6],
        ["moss", "silkCloak", "mossCloak", 0.55], ["cog", "ironPlate", "cogPlate", 0.45], ["snowbloom", "featherCloak", "snowMantle", 0.45],
        ["flower", "flower", "flowerCrown", 0.9], ["moss", "herb", "mossLocket", 0.85], ["snowbloom", "flower", "snowPin", 0.75], ["leather", "silkThread", "explorerBelt", 0.8], ["spearTip", "feather", "spearTotem", 0.8],
        ["cactus", "flower", "desertRose", 0.6], ["cog", "ironBand", "cogCharm", 0.55], ["toadSkin", "toadAmulet", "toadkingCharm", 0.55], ["iceShard", "silkThread", "shardPendant", 0.6], ["venomSac", "frostRing", "viperRing", 0.45],
        ["heartOfSeasons", "captainJaw", "hearthmoorCrown", 0.2],
        // 📜 (2026-12) the story's: the riddles' answers, and each class's own gear
        ["crystalShard", "wispSpark", "truthglassLens", 0.7], ["ratTail", "shroom", "nightshade", 0.7], ["ironSword", "greatTusk", "oathboundBlade", 0.6],
        ["inkPage", "silk", "apprenticeRobe", 0.85], ["wispSpark", "branch", "kaelStaff", 0.75], ["frostGuard", "golemCore", "towerMantle", 0.4],
        ["leather", "rustyBlade", "squireTabard", 0.85], ["leather", "boarTusk", "wolfhideCloak", 0.75], ["ironPlate", "boarTusk", "ashfordBulwark", 0.55], ["knightMail", "greatTusk", "oathkeeperPlate", 0.4],
        ["crabShell", "leather", "shellArmour", 0.8], ["ironLance", "seaPearl", "tideTrident", 0.5],
        ["boneDust", "leather", "boneMail", 0.8], ["seaPearl", "wraithVeil", "dawnLantern", 0.7], ["dawnLantern", "paleMarble", "ysraLantern", 0.45],
        ["ratTail", "silk", "shadowCloak", 0.85], ["iron", "ratTail", "lockpickCharm", 0.75], ["fangDagger", "lanternGlass", "quietFangs", 0.6], ["silkCloak", "harbourSeal", "nightveil", 0.45]
    ];
    const recipeFor = (a, b) => RECIPES.find(r => (r[0] === a && r[1] === b) || (r[0] === b && r[1] === a)) || null;
    /* 🎲 gear (2026-12 — gear levels are gone): every piece rolls its OWN rarity when you get it — any sword can turn
       up Common … Legendary, centred on what that kind usually is (ITEMS[id].rarity: RARITY_SHIFT — the same tier
       most often, a rarer one less and less often; 🍀 luck, and better things going into the furnace, nudge it up) —
       and its own quality q (0–100). Its stats: the kind's own (add — what a usual one is) × how much rarer or plainer
       this one is (GEAR_RARITY[r].mult ÷ the usual rarity's) × (0.85 + 0.3 × q/100);
       from Rare up it also rolls a bonus stat of its own (b, from BONUS_STATS for its slot). Two Iron Swords can be
       very different. Gear no longer grows from use — what you find is what it is. */
    const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"];
    const GEAR_RARITY = { common: { mult: 0.6 }, uncommon: { mult: 0.8 }, rare: { mult: 1, bonus: 1 }, epic: { mult: 1.3, bonus: 2 }, legendary: { mult: 1.7, bonus: 3.5 } };
    const RARITY_SHIFT = [[-2, 0.1], [-1, 0.3], [0, 0.45], [1, 0.12], [2, 0.025], [3, 0.005]]; // (a shift past Common or Legendary can't happen — the rest share it)
    const BONUS_STATS = { weapon: ["crit", "luck", "speed"], armour: ["hp", "def", "mana"], charm: ["luck", "crit", "mana"] };
    const BONUS_SCALE = { hp: 4, mana: 4, speed: 2, crit: 1, luck: 1, def: 1, dmg: 1 }; // (a bonus point of each, in its own units)
    const KILL_XP = { enemy: 4, elite: 25, boss: 120 }; // ⭐ what a monster's worth to your level
    const isGear = (id) => Object.prototype.hasOwnProperty.call(ITEMS, id) && ITEMS[id].kind === "gear";
    const rarityTier = (r) => Math.max(0, RARITY_ORDER.indexOf(r));
    // a rarity for a piece whose kind is usually `base`: luck (0…) and `boost` (0…) make the rarer shifts likelier
    function rollRarity(base, r, luck, boost) {
        const up = 1 + Math.max(0, Math.min(60, Number(luck) || 0)) / 60 + Math.max(0, Number(boost) || 0);
        const t0 = rarityTier(base), w = RARITY_SHIFT.filter(([d]) => t0 + d >= 0 && t0 + d < RARITY_ORDER.length).map(([d, p]) => [d, d > 0 ? p * up : p]);
        const total = w.reduce((t, [, p]) => t + p, 0);
        let x = r() * total, d = 0;
        for (const [k, p] of w) { if ((x -= p) < 0) { d = k; break; } }
        return RARITY_ORDER[t0 + d];
    }
    // a new piece of gear: { id, r (rarity), q (quality 0–100), b (a bonus stat, from Rare up) }
    function gearRoll(id, r, luck, boost) {
        if (!isGear(id)) return null;
        const rar = rollRarity(ITEMS[id].rarity, r, luck, boost), q = Math.floor(r() * 101);
        return GEAR_RARITY[rar].bonus ? { id, r: rar, q, b: pick(r, BONUS_STATS[ITEMS[id].slot] || BONUS_STATS.charm) } : { id, r: rar, q };
    }
    // a piece of gear, worn or carried, made sure of (an old save's { id, lv } → its usual rarity, a better quality the higher it was;
    // a plain id → its usual rarity at quality 50: exactly its kind's own stats)
    function gearEntry(x) {
        const id = typeof x === "string" ? x : x && x.id;
        if (!isGear(id)) return null;
        const rar = x && RARITY_ORDER.includes(x.r) ? x.r : ITEMS[id].rarity;
        const q = x && Number.isFinite(Number(x.q)) && x.q !== null && x.q !== "" ? Math.max(0, Math.min(100, Math.floor(Number(x.q)))) : x && Number(x.lv) > 0 ? Math.min(100, 30 + 5 * Math.floor(Number(x.lv))) : 50;
        const pool = BONUS_STATS[ITEMS[id].slot] || BONUS_STATS.charm;
        return GEAR_RARITY[rar].bonus && pool.includes(x && x.b) ? { id, r: rar, q, b: x.b } : { id, r: rar, q }; // (a bonus stat only if it rolled one)
    }
    // what a piece adds: its kind's stats at its rarity and quality, and its bonus stat
    function gearAdd(x) {
        const e = gearEntry(x);
        if (!e) return {};
        const k = GEAR_RARITY[e.r].mult / GEAR_RARITY[ITEMS[e.id].rarity].mult * (0.85 + 0.3 * e.q / 100); // (a usual one at q 50: its kind's own)
        const out = Object.fromEntries(Object.entries(ITEMS[e.id].add || {}).map(([s, v]) => [s, v > 0 ? Math.max(1, Math.round(v * k)) : v]));
        if (e.b) out[e.b] = (out[e.b] || 0) + Math.max(1, Math.round(GEAR_RARITY[e.r].bonus * (BONUS_SCALE[e.b] || 1) * (0.6 + 0.4 * e.q / 100)));
        return out;
    }
    /* ⭐ you level up: XP from what you beat (KILL_XP), 30 × your
       level to the next one, up to Lv 30. Each level past 1: +3 ❤️ HP, +2 🔷
       mana, +1% ⚔️ damage; +1% 🛡️ defense every 2 levels, +1% 🎯 crit every 3
       (the caps still hold). */
    const HERO = { cap: 30, per: { hp: 3, mana: 2, dmg: 1 }, every: { def: 2, crit: 3 } };
    /* ⭐ a level gives you SKILL.perLevel points to spend (2026-12 — levels used to add stats by themselves):
       each point adds SKILL.per of a stat; some take only so many points (SKILL.max), and every stat
       still stops at CAPS. Spent points can be taken back, free, any time (2026-12-11). */
    const SKILL = { perLevel: 3, per: { hp: 6, mana: 6, dmg: 2, def: 1, crit: 1, speed: 2, luck: 2 }, max: { def: 15, crit: 15, speed: 10, luck: 10 } };
    const SKILL_KEYS = Object.keys(SKILL.per);
    // (`bonus`: points the story gave you — 📜 a quest's reward, on top of your levels')
    const skillPoints = (lv, bonus) => (Math.max(1, Math.min(HERO.cap, Math.floor(Number(lv) || 1))) - 1) * SKILL.perLevel + Math.max(0, Math.min(10, Math.floor(Number(bonus) || 0)));
    // a saved spread of points, made sure of: whole numbers, none past a stat's max, never more than you have
    function cleanAlloc(a, lv, bonus) {
        const out = {}; let left = skillPoints(lv, bonus);
        SKILL_KEYS.forEach(k => { const v = Math.max(0, Math.min(SKILL.max[k] || Infinity, left, Math.floor(Number(a && a[k]) || 0))); if (v) { out[k] = v; left -= v; } });
        return out;
    }
    const pointsLeft = (a, lv, bonus) => skillPoints(lv, bonus) - SKILL_KEYS.reduce((t, k) => t + (cleanAlloc(a, lv, bonus)[k] || 0), 0);
    const heroNext = (lv) => 30 * lv;
    function heroEntry(x) {
        const lv = Math.max(1, Math.min(HERO.cap, Math.floor(Number(x && x.lv) || 1)));
        const xp = lv >= HERO.cap ? 0 : Math.max(0, Math.min(heroNext(lv) - 1, Math.floor(Number(x && x.xp) || 0)));
        return { lv, xp };
    }
    // what your level adds
    function heroAdd(lv) {
        const n = Math.max(1, Math.min(HERO.cap, Math.floor(Number(lv) || 1))) - 1, out = {};
        Object.entries(HERO.per).forEach(([k, v]) => { out[k] = v * n; });
        Object.entries(HERO.every).forEach(([k, v]) => { out[k] = Math.floor(n / v); });
        return out;
    }
    // your stats with your points spent (`alloc`); an old save with no spread: the levels as they used to add
    function heroStats(st, lv, alloc, bonus) {
        const out = { ...st };
        if (alloc) Object.entries(cleanAlloc(alloc, lv, bonus)).forEach(([k, n]) => { out[k] = (out[k] || 0) + n * SKILL.per[k]; });
        else Object.entries(heroAdd(lv)).forEach(([k, v]) => { out[k] = (out[k] || 0) + v; });
        Object.keys(CAPS).forEach(k => { out[k] = Math.min(CAPS[k], out[k]); });
        return out;
    }
    // XP for you: how many levels you went up (it stops at Lv 30)
    function heroXp(e, n) {
        let ups = 0;
        if (e.lv >= HERO.cap) { e.xp = 0; return 0; }
        e.xp += Math.max(0, Math.floor(n || 0));
        while (e.lv < HERO.cap && e.xp >= heroNext(e.lv)) { e.xp -= heroNext(e.lv); e.lv++; ups++; }
        if (e.lv >= HERO.cap) e.xp = 0;
        return ups;
    }
    // the chance, with rarer gear going in (never past FUSE_MAX, never below the recipe's own) —
    // and +FUSE_PITY for every time that recipe has failed you since it last worked: it can't fail forever (100% at most)
    const FUSE_PITY = 0.1;
    const FUSE_MAX = 0.95, FUSE_RARITY = 0.03;
    // (+FUSE_RARITY for each step of rarity of the gear going in — a Rare piece is two steps)
    const rarityBonus = (...es) => FUSE_RARITY * es.filter(e => e && isGear(e.id)).reduce((t, e) => t + rarityTier(gearEntry(e).r), 0);
    // how much rarer what the furnace (or the smith) makes is likely to be, from the gear going in
    const rarityBoost = (...es) => 0.4 * es.filter(e => e && isGear(e.id)).reduce((t, e) => t + rarityTier(gearEntry(e).r), 0);
    const fuseChance = (rec, bonus, fails) => Math.min(1, Math.min(FUSE_MAX, Math.max(rec[3], rec[3] + (bonus || 0))) + FUSE_PITY * Math.max(0, Math.floor(Number(fails) || 0)));
    // fuse two things: { ok, out } — or { ok: false } (it fizzled) — or, two that don't go together, 🪨 slag ({ junk: true })
    // (`fails`: how many times this recipe has failed you in a row)
    function fuse(a, b, r, bonus, fails) {
        const rec = recipeFor(a, b);
        if (!rec) return { ok: true, out: "slag", junk: true };
        const chance = fuseChance(rec, bonus, fails);
        return r() < chance ? { ok: true, out: rec[2], chance } : { ok: false, chance };
    }
    // what's left of a thing after a failed fusion (or slag): gear a rarity down — Common gear breaks; anything else is gone
    const afterFail = (e) => { const g = e && isGear(e.id) ? gearEntry(e) : null; if (!g || rarityTier(g.r) === 0) return null; const r = RARITY_ORDER[rarityTier(g.r) - 1]; return gearEntry({ ...g, r }); };
    // a failure costs only ONE of the two: the one worth less (rarity, then gear over a material, then quality) —
    // the other comes back. Which goes: 0 (the first) or 1 (the second; it goes on a tie)
    const fuseWorth = (e) => (isGear(e.id) ? (rarityTier(gearEntry(e).r) + 1) * 1000 + 100 + gearEntry(e).q / 10 : (TIER[ITEMS[e.id].rarity] || 1) * 1000);
    const failLoses = (a, b) => (fuseWorth(b) <= fuseWorth(a) ? 1 : 0);
    /* ☁️ your progress on two devices: one save from the newer (its bag, chest, gear, shards…), and from
       both what only ever grows — the roads you've cleared, the story you've seen, what you've found, the
       recipes you know, the finds already paid for — and the higher ⭐ level. (`t`: when each was saved.) */
    const plainObj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
    function mergeSaves(a, b) {
        const A = plainObj(a), B = plainObj(b), ta = Number(A.t) || 0, tb = Number(B.t) || 0;
        const newer = tb > ta ? B : A, older = newer === A ? B : A;
        const out = JSON.parse(JSON.stringify(newer));
        const both = (x, y) => ({ ...plainObj(x), ...plainObj(y) });
        ["seen", "recipes", "coined", "gifts"].forEach(k => { const m = both(older[k], newer[k]); if (Object.keys(m).length) out[k] = m; }); // (🎁 gifts: the admin's, had on either device)
        const so = plainObj(older.story), sn = plainObj(newer.story);
        out.story = { ...sn, cleared: both(so.cleared, sn.cleared), seen: both(so.seen, sn.seen) };
        if (so.rewarded || sn.rewarded) out.story.rewarded = true; // (🛡️ Story 1's reward: given — on either device)
        // 🏆 what achievements count only grows: the higher of each count, every boss beaten and land seen on either device
        const to = plainObj(older.stats), tn = plainObj(newer.stats), num = (v) => Math.max(0, Math.floor(Number(v) || 0));
        if (Object.keys(to).length || Object.keys(tn).length) out.stats = { ...tn, ...Object.fromEntries(["kills", "made", "quests", "deals"].map(k => [k, Math.max(num(to[k]), num(tn[k]))])), bosses: both(to.bosses, tn.bosses), lands: both(to.lands, tn.lands) };
        const qo = plainObj(older.quests), qn = plainObj(newer.quests); // 📜 a quest done on either device stays done
        if (Object.keys(plainObj(qo.done)).length || Object.keys(plainObj(qn.done)).length) out.quests = { ...qn, done: both(qo.done, qn.done) };
        if (plainObj(older.home).arrived || plainObj(newer.home).arrived) out.home = { ...plainObj(newer.home), arrived: true }; // (🏠 you've reached Hearthmoor — on either)
        // 🔍 a part found, a tool made, a sealed place opened (and paid) on either device stays so
        const lo = plainObj(older.lost), ln = plainObj(newer.lost), lk = ["found", "made", "open"];
        if (lk.some(k => Object.keys(plainObj(lo[k])).length || Object.keys(plainObj(ln[k])).length)) out.lost = Object.fromEntries(lk.map(k => [k, both(lo[k], ln[k])]));
        const ho = plainObj(older.hero), hn = plainObj(newer.hero), lv = (h) => (Number(h.lv) || 0) * 1e6 + (Number(h.xp) || 0);
        if (lv(ho) > lv(hn)) out.hero = { ...ho };
        out.t = Math.max(ta, tb);
        return out;
    }
    /* 📍 where you find a thing: [{ how, who, road, zones }] — which monster leaves it, on which road and
       in which places; a boss in its lair; crates and barrels; what grows where. (From the drops and the
       maps, so it's always right.) Things only the furnace makes: []. */
    function whereFound(id) {
        const out = [];
        Object.entries(MAT_DROPS).forEach(([k, list]) => {
            if (!list.some(([m]) => m === id)) return;
            if (BOSSES[k]) { const road = ROADS.find(r => REGIONS[r].boss === k || REGIONS[r].lesser.includes(k)); if (road) out.push({ how: "boss", who: BOSSES[k].name, road, zones: [] });
                else { const home = Object.keys(HOMES).find(h => HOMES[h].lairs.some(l => l.boss === k)); if (home) out.push({ how: "boss", who: BOSSES[k].name, road: null, home, zones: [] }); } return; }
            if (PROPS[k]) { out.push({ how: "prop", who: PROPS[k].name + "s", road: null, zones: [] }); return; }
            ROADS.forEach(r => { const zs = REGIONS[r].zones.filter(z => z.pool.includes(k)).map(z => z.name); if (zs.length) out.push({ how: "monster", who: ENEMIES[k].name, road: r, zones: zs }); });
            Object.keys(HOMES).forEach(h => { const zs = HOMES[h].zones.filter(z => z.pool.includes(k)).map(z => z.name); if (zs.length) out.push({ how: "monster", who: ENEMIES[k].name, road: null, home: h, zones: zs }); });
        });
        ROADS.forEach(r => { const zs = REGIONS[r].zones.filter(z => z.node === id || z.node2 === id).map(z => z.name); if (zs.length) out.push({ how: "grows", who: null, road: r, zones: zs }); });
        Object.keys(HOMES).forEach(h => { const zs = HOMES[h].zones.filter(z => z.node === id || z.node2 === id).map(z => z.name); if (zs.length) out.push({ how: "grows", who: null, road: null, home: h, zones: zs }); });
        return out;
    }
    /* 🧺 Hearthmoor's traders (2026-12) — what they trade stays in The Keep (your bag), never your account:
       Pip the peddler sells today's stock (each once a day), Mara the collector pays double the shop's price
       for what she wants today, Old Tom the tinker sells a mystery bundle. Today's picks come from the day
       (the same for everyone). Pip sells for 3× (gear 2.5×) what the shop pays — Mara's 2× never beats it. */
    const TRADE = { markup: 3, gearMarkup: 2.5, collectorPays: 2, bundle: { price: 60, n: 3 } };
    const BOSS_MATS = ["captainJaw", "queenSilk", "sandCore", "frostHeart"];
    const tradeBuy = (id) => Math.max(5, Math.round(sellPrice(id) * (ITEMS[id].kind === "gear" ? TRADE.gearMarkup : TRADE.markup)));
    const tradePays = (id) => Math.round(sellPrice(id) * TRADE.collectorPays);
    const pickN = (r, list, n) => { const a = [...list], out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]); return out; };
    const shopMats = () => Object.keys(ITEMS).filter(id => ITEMS[id].kind === "mat" && !ITEMS[id].junk && !BOSS_MATS.includes(id));
    function peddlerStock(day) {
        const r = rng("kih-keep:peddler:" + day);
        const potions = Object.keys(ITEMS).filter(id => ITEMS[id].kind === "potion" && TIER[ITEMS[id].rarity] <= 3);
        const gear = Object.keys(ITEMS).filter(id => isGear(id) && TIER[ITEMS[id].rarity] <= 3);
        return [...pickN(r, shopMats(), 3), ...pickN(r, potions, 2), ...pickN(r, gear, 1)].map(id => ({ id, price: tradeBuy(id) }));
    }
    function collectorWants(day) {
        const r = rng("kih-keep:collector:" + day);
        return pickN(r, [...shopMats(), ...BOSS_MATS], 3).map(id => ({ id, pays: tradePays(id) }));
    }
    // 🎁 Old Tom's bundle: TRADE.bundle.n materials, the commoner ones more often
    function rollBundle(r) {
        const W = { common: 6, uncommon: 3, rare: 1 }, list = shopMats().filter(id => W[ITEMS[id].rarity]), total = list.reduce((a, id) => a + W[ITEMS[id].rarity], 0);
        return Array.from({ length: TRADE.bundle.n }, () => { let t = r() * total; for (const id of list) { t -= W[ITEMS[id].rarity]; if (t < 0) return id; } return list[list.length - 1]; });
    }
    /* ================= 🏘️ the town (2026-12, stage 2): the smithy, the market, the quest board ================= */
    /* 🙏 holy places (2026-12-11 — the tavern's gone: you come back to Hearthmoor with HP and mana full). Pray at one
       once a day: HP and mana full, and its blessing (BLESSINGS, on top of your stats) for the rest of the day.
       ⛪ the chapel in the meadow by Hearthmoor, 🛕 the Temple of the Tides in Saltmere, ⛩️ a wayside shrine by each
       land's camp and in each home's courtyard (one shrine's favour at a time — each shrine still heals once a day). */
    const HOLY = {
        chapel: { icon: "⛪", name: "The Meadow Chapel", who: "Sister Maren", bless: "grace", says: "Rest a moment, child. The road is long — take a little light with you." },
        temple: { icon: "🛕", name: "Temple of the Tides", who: "Tide-priest Corran", bless: "tide", says: "The sea gives and the sea takes. Today, it gives." },
        shrine: { icon: "⛩️", name: "Wayside shrine", who: "", bless: "shrine", says: "A small stone shrine, moss on its roof. Someone left a candle burning." }
    };
    const BLESSINGS = {
        grace: { icon: "🕊️", name: "Chapel's grace", add: { hp: 20, mana: 20 } },
        tide: { icon: "🌊", name: "Blessing of the Tides", add: { luck: 10, speed: 10 } },
        shrine: { icon: "⛩️", name: "Shrine's favour", add: { luck: 10, crit: 3 } }
    };
    // what a blessing gives, in words ("+20 ❤️ HP · +20 🔷 mana")
    const blessText = (k) => Object.entries((BLESSINGS[k] || { add: {} }).add).map(([s2, v]) => `+${v}${(STAT_INFO[s2] && STAT_INFO[s2].unit) || ""} ${STAT_INFO[s2] ? STAT_INFO[s2].icon + " " + STAT_INFO[s2].name : s2}`).join(" · ");
    // save.holy = { day, used: [places prayed at today], on: [blessings you have till you're back in Hearthmoor] }
    function cleanHoly(v, day) {
        const h = plainObj(v), ids = (a) => (Array.isArray(a) ? a.filter(x => typeof x === "string" && x.length < 40).slice(0, 40) : []);
        return { day: String(day), used: h.day === String(day) ? ids(h.used) : [], on: h.day === String(day) ? ids(h.on).filter(k => Object.prototype.hasOwnProperty.call(BLESSINGS, k)) : [] };
    }
    /* ⚒️ the smithy: anything you know the recipe for (but potions — that's the furnace's work), made for sure,
       for a fee (SMITH.fee of what the thing sells for, at least SMITH.min) — the furnace is free, but a gamble */
    const SMITH = { fee: 0.6, min: 8 };
    const smithMakes = (id) => Object.prototype.hasOwnProperty.call(ITEMS, id) && ITEMS[id].kind !== "potion" && RECIPES.some(r => r[2] === id);
    const smithFee = (id) => Math.max(SMITH.min, Math.round(sellPrice(id) * SMITH.fee));
    /* 🏪 the market: selling is a haggle. The trader opens below what it's worth (HAGGLE.open × the shop's price)
       and would pay up to HAGGLE.top × — you don't see that. Ask for more: within reach, they meet you part-way
       (HAGGLE.meet of the gap); too much, they scoff. Every round tires them (the 😠 gauge: HAGGLE.tire, and
       more the greedier you are); full, they walk away — and won't buy that thing again today. Ask close enough
       to their offer (HAGGLE.close of its worth) and it's a deal. Their mood for a thing is the same all day. */
    const HAGGLE = { open: [0.8, 0.95], top: [1.15, 1.45], meet: 0.5, tire: 0.1, greed: 1, maxStep: 0.6, close: 0.03 };
    /* 🍀 Luck makes a trader easier (2026-12): at your most luck (CAPS.luck) he opens HAGGLE_LUCK.open higher, would pay
       up to HAGGLE_LUCK.top more, tires HAGGLE_LUCK.calm slower — and sells HAGGLE_LUCK.buy cheaper (never below
       what Mara pays, so still nothing to buy from him to sell on). The same each day for the same luck. */
    const HAGGLE_LUCK = { open: 0.08, top: 0.15, calm: 0.35, buy: 0.04 };
    const luckShare = (luck) => Math.max(0, Math.min(1, (Number(luck) || 0) / CAPS.luck));
    function haggleStart(value, r, luck) {
        const v = Math.max(1, Math.floor(Number(value) || 0)), L = luckShare(luck);
        const top = (HAGGLE.top[0] + r() * (HAGGLE.top[1] - HAGGLE.top[0])) * (1 + HAGGLE_LUCK.top * L);
        const open = Math.min(top - 0.05, (HAGGLE.open[0] + r() * (HAGGLE.open[1] - HAGGLE.open[0])) * (1 + HAGGLE_LUCK.open * L));
        return { value: v, offer: Math.max(1, Math.floor(v * open)), top: Math.max(1, Math.floor(v * top)), gauge: 0, rounds: 0, deal: null, walked: false, said: "open", calm: 1 - HAGGLE_LUCK.calm * L };
    }
    const calmOf = (h) => (Number.isFinite(h.calm) ? Math.max(0.5, Math.min(1, h.calm)) : 1);
    // you ask `ask` 🔶 — they take it, meet you part-way, scoff, or (out of patience) walk away
    function haggleAsk(h, ask) {
        if (!h || h.deal != null || h.walked) return h;
        const a = Math.max(1, Math.floor(Number(ask) || 0)), out = { ...h, rounds: h.rounds + 1 };
        const over = (a - h.offer) / h.value; // (how much more than they offer, of what it's worth)
        if (a <= h.offer || a - h.offer <= Math.max(1, h.value * HAGGLE.close) && a <= h.top) return { ...out, deal: a, said: "deal" };
        if (a > h.top) { out.gauge = h.gauge + Math.min(HAGGLE.maxStep, HAGGLE.tire + over * HAGGLE.greed) * calmOf(h); out.said = "scoff"; }
        else {
            out.offer = Math.min(a, h.offer + Math.max(1, Math.round((a - h.offer) * HAGGLE.meet)));
            out.gauge = h.gauge + Math.min(HAGGLE.maxStep, HAGGLE.tire + over * HAGGLE.greed * 0.5) * calmOf(h); out.said = "counter";
            if (out.offer >= a) return { ...out, gauge: Math.min(1, out.gauge), deal: a, said: "deal" };
        }
        if (out.gauge >= 1) return { ...out, gauge: 1, walked: true, said: "walk" };
        return out;
    }
    // 🤝 take what they offer now
    const haggleTake = (h) => (!h || h.deal != null || h.walked ? h : { ...h, deal: h.offer, said: "deal" });
    // a trader's mood for a thing on a day (the same all day — no asking again for a better one)
    const gearKey = (e) => (e && typeof e === "object" && e.r ? e.r + (e.q | 0) : "1"); // (his mood for a piece: its rarity and quality)
    const haggleFor = (id, n, e, day, luck) => haggleStart(sellPrice(id, e) * Math.max(1, Math.floor(n || 1)), rng("kih-keep:market:" + day + ":" + id + ":" + gearKey(e)), luck);
    /* 📊 the market rate: what a thing's worth in Hearthmoor (MARKET.rate × what the shop used to pay). Gideon buys
       below it and sells above it — haggling pulls him towards it. He sells for at least MARKET.buyLow × the shop's
       price, more than anyone in town pays you for it (Mara's double too): no buying from him to sell on. Materials
       come in lots of MARKET.lot. */
    const MARKET = { rate: 1.6, buyOpen: [2.6, 2.9], buyLow: [2.1, 2.25], insult: 0.85, lot: 5, stock: { mat: 4, potion: 2, gear: 2 } };
    const marketRate = (id, e, n) => Math.max(1, Math.round(sellPrice(id, e) * MARKET.rate)) * Math.max(1, Math.floor(n || 1));
    // 🛒 buying from him: he asks above the rate; offer less and he comes down part-way (to his lowest, which you don't see) — the same 😠 patience
    function haggleBuyStart(value, r, luck) {
        const v = Math.max(1, Math.floor(Number(value) || 0)), L = luckShare(luck), off = 1 - HAGGLE_LUCK.buy * L;
        const open = (MARKET.buyOpen[0] + r() * (MARKET.buyOpen[1] - MARKET.buyOpen[0])) * off, low = (MARKET.buyLow[0] + r() * (MARKET.buyLow[1] - MARKET.buyLow[0])) * off;
        return { buy: true, value: v, offer: Math.max(2, Math.ceil(v * open)), top: Math.max(2, Math.ceil(v * low)), gauge: 0, rounds: 0, deal: null, walked: false, said: "open", calm: 1 - HAGGLE_LUCK.calm * L };
    }
    // you offer `bid` 🔶 — he takes it, comes down part-way, scoffs (far too low), or walks away
    function haggleOffer(h, bid) {
        if (!h || h.deal != null || h.walked) return h;
        const b = Math.max(1, Math.floor(Number(bid) || 0)), out = { ...h, rounds: h.rounds + 1 };
        const under = (h.offer - b) / h.value; // (how far under his price, of what it's worth)
        if (b >= h.offer || h.offer - b <= Math.max(1, h.value * HAGGLE.close) && b >= h.top) return { ...out, deal: Math.min(b, h.offer), said: "deal" };
        if (b < h.top * MARKET.insult) { out.gauge = h.gauge + Math.min(HAGGLE.maxStep, HAGGLE.tire + under * HAGGLE.greed * 0.5) * calmOf(h); out.said = "scoff"; } // (far too low: an insult)
        else { // (he comes down part-way — never below his lowest)
            out.offer = Math.max(b, h.top, h.offer - Math.max(1, Math.round((h.offer - b) * HAGGLE.meet)));
            if (out.offer === h.offer) out.said = "lowest";
            out.gauge = h.gauge + Math.min(HAGGLE.maxStep, HAGGLE.tire + under * HAGGLE.greed * 0.25) * calmOf(h); if (out.said !== "lowest") out.said = "counter";
            if (out.offer <= b) return { ...out, gauge: Math.min(1, out.gauge), deal: b, said: "deal" };
        }
        if (out.gauge >= 1) return { ...out, gauge: 1, walked: true, said: "walk" };
        return out;
    }
    const haggleBuyFor = (id, n, day, luck, e) => haggleBuyStart(sellPrice(id, e) * Math.max(1, Math.floor(n || 1)), rng("kih-keep:market-buy:" + day + ":" + id), luck);
    // 🛒 what Gideon has for sale today (the same for everyone; each once a day): materials, potions, a little gear — no boss's treasures
    function marketStock(day) {
        const r = rng("kih-keep:market-stock:" + day);
        const potions = Object.keys(ITEMS).filter(id => ITEMS[id].kind === "potion");
        const gear = Object.keys(ITEMS).filter(id => isGear(id) && TIER[ITEMS[id].rarity] <= 3);
        return [...pickN(r, shopMats(), MARKET.stock.mat), ...pickN(r, potions, MARKET.stock.potion), ...pickN(r, gear, MARKET.stock.gear)].map(id => { const n = ITEMS[id].kind === "mat" ? MARKET.lot : 1;
            const e = isGear(id) ? gearRoll(id, rng("kih-keep:market-gear:" + day + ":" + id), 0) : null; // (🎲 his piece: its own rarity — the same for everyone that day)
            return { id, n, ...(e ? { e } : {}), rate: marketRate(id, e, n) }; });
    }
    /* 📋 the quest board: new quests every BOARD.hours hours (Singapore time), only from the lands the story has
       reached — 🗡️ hunt so many of a monster (counted as you beat them), or 📦 bring so many of a material (handed in
       at the board). The higher your ⭐ level, the more you're offered (boardShows) and the more you can take on at
       once (boardTakes). One you've taken stays till you finish it (or drop it) — only the rest are swapped. Paid in
       🔶 and ⭐ XP. The same for everyone at the same time with the same lands reached. */
    const BOARD = { hours: 4, shows: [3, 6], takes: [2, 4], xp: 20 };
    const boardShows = (lv) => Math.min(BOARD.shows[1], BOARD.shows[0] + Math.floor((Math.max(1, lv || 1) - 1) / 5));
    const boardTakes = (lv) => Math.min(BOARD.takes[1], BOARD.takes[0] + Math.floor((Math.max(1, lv || 1) - 1) / 10));
    // which batch of quests it is at a moment (ms): the day and which BOARD.hours-hour stretch of it, in Singapore
    const boardSlot = (ms) => { const t = new Date(ms + 8 * 3600e3); return t.toISOString().slice(0, 10) + "#" + Math.floor(t.getUTCHours() / BOARD.hours); };
    const boardNext = (ms) => { const t = ms + 8 * 3600e3, span = BOARD.hours * 3600e3; return (Math.floor(t / span) + 1) * span - 8 * 3600e3; }; // (when the next batch comes)
    function boardQuests(slot, open, count) {
        const roads = ROADS.filter(rd => (open || []).includes(rd));
        if (!roads.length) roads.push(ROADS[0]);
        const n = Math.max(1, Math.min(BOARD.shows[1], Math.floor(count || BOARD.shows[0])));
        const r = rng("kih-keep:board:" + slot + ":" + roads.join(","));
        const foes = [], mats = [];
        roads.forEach(rd => REGIONS[rd].zones.forEach(z => {
            z.pool.forEach(f => { if (!foes.some(x => x.id === f)) foes.push({ id: f, road: rd }); (MAT_DROPS[f] || []).forEach(([m]) => { if (!mats.some(x => x.id === m) && TIER[ITEMS[m].rarity] <= 2) mats.push({ id: m, road: rd }); }); });
            [z.node, z.node2].forEach(m => { if (m && !mats.some(x => x.id === m) && TIER[ITEMS[m].rarity] <= 3) mats.push({ id: m, road: rd }); });
        }));
        const kinds = Array.from({ length: n }, (_, i) => (i === 0 ? "hunt" : i === 1 ? "bring" : r() < 0.5 ? "hunt" : "bring")), used = new Set();
        return kinds.map((kind, i) => {
            const pool = kind === "hunt" ? foes : mats, list = pool.filter(x => !used.has(x.id)), x = list[Math.floor(r() * list.length)] || pool[Math.floor(r() * pool.length)];
            used.add(x.id);
            if (kind === "hunt") { const k = between(r, 5, 10), e = ENEMIES[x.id]; return { id: slot + ":" + i, kind, target: x.id, road: x.road, n: k, pay: Math.round(k * (3 + e.hp / 5) * REGIONS[x.road].mult) }; }
            const rare = TIER[ITEMS[x.id].rarity] >= 3, k = rare ? between(r, 2, 3) : between(r, 3, 6);
            return { id: slot + ":" + i, kind, target: x.id, road: x.road, n: k, pay: Math.round(k * sellPrice(x.id) * 2.5) + 10 };
        });
    }
    /* 🏆 The Keep's achievements (2026-12, stage 4) — with the 🌟 big daily / weekly rewards (keep-quests.js BONUS), how anything real leaves The Keep: each pays its
       reward to your account (🪙 tokens, ✨ stardust, 💗 hearts, or something to wear) once, ever. The server pays
       only when the progress kept on your account (keepSaves) shows it done (keepAchProgress), so the most there is
       to earn is this list. `stat`: what it counts (keepAchStats), `need`: how many. */
    /* 🏆 The Keep's achievements — tiered, like the site's own (2026-12): one row for each thing counted, several
       targets along it, and each tier pays as you reach it (the site's 🪙 1 · 2 · 3 · 5 · 8 · 12) — some tiers ✨ or 💗
       too, or ⚔️ a piece of The Keep's gear (into your 🎒 bag, at its set rarity: `gear`). Claimed tier by tier, once each. */
    const g = (id, r) => ({ id, r, q: 60 }); // (⚔️ a piece of a set rarity, a fair roll)
    const KEEP_ACH = [
        { id: "kills", icon: "🗡️", name: "Monster Hunter", desc: "Beat monsters", stat: "kills", targets: [10, 50, 100, 250, 500, 1000],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3, gear: g("ironSword", "uncommon") }, { tokens: 5 }, { tokens: 8, stardust: 100 }, { tokens: 12, stardust: 200, gear: g("flameSword", "rare") }] },
        { id: "bosses", icon: "👑", name: "Boss Slayer", desc: "Beat different bosses (12 in all)", stat: "bosses", targets: [1, 3, 6, 9, 12],
            rewards: [{ tokens: 3 }, { tokens: 5 }, { tokens: 8, gear: g("knightMail", "rare") }, { tokens: 12 }, { tokens: 20, stardust: 300, hearts: 10, gear: g("heartOfSeasons", "epic") }] },
        { id: "story1", icon: "🛡️", name: "The Missing Warden", desc: "Finish Story 1 — bring Elda home", stat: "story1", targets: [1],
            rewards: [{ item: "kp_warden", tokens: 30 }] },
        { id: "lv", icon: "⭐", name: "Getting Stronger", desc: "Reach a higher level", stat: "lv", targets: [5, 10, 15, 20, 25, 30],
            rewards: [{ tokens: 1 }, { tokens: 2, gear: g("emberCharm", "uncommon") }, { tokens: 3 }, { tokens: 5, gear: g("frostGuard", "rare") }, { tokens: 8 }, { tokens: 12, stardust: 200, hearts: 5, gear: g("webweaverStaff", "epic") }] },
        { id: "found", icon: "📖", name: "Collector", desc: "Find or make different things", stat: "found", targets: [10, 25, 50, 75, 100, 150],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3, gear: g("featherCloak", "uncommon") }, { tokens: 5 }, { tokens: 8, stardust: 150 }, { tokens: 12, gear: g("starCharm", "epic") }] },
        { id: "made", icon: "⚗️", name: "Maker", desc: "Make things — in the furnace or at the smithy", stat: "made", targets: [1, 5, 10, 25, 50, 100],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3 }, { tokens: 5, gear: g("emberStaff", "rare") }, { tokens: 8 }, { tokens: 12, stardust: 250 }] },
        { id: "quests", icon: "📋", name: "For Hire", desc: "Finish quests from the board", stat: "quests", targets: [1, 5, 10, 25, 50, 100],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3, gear: g("sunAmulet", "rare") }, { tokens: 5 }, { tokens: 8 }, { tokens: 12, stardust: 250 }] },
        { id: "lands", icon: "🌍", name: "Explorer", desc: "Set foot in the four lands", stat: "lands", targets: [1, 2, 3, 4],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3 }, { tokens: 5, gear: g("venomBow", "uncommon") }] },
        { id: "story", icon: "📜", name: "Storyteller", desc: "Finish your class's story quests", stat: "story", targets: [3, 10, 20, 32],
            rewards: [{ tokens: 2 }, { tokens: 4 }, { tokens: 6, stardust: 100 }, { tokens: 10, stardust: 150, hearts: 3 }] },
        { id: "deals", icon: "🤝", name: "Haggler", desc: "Strike deals with Gideon at the market", stat: "deals", targets: [1, 5, 10, 25, 50, 100],
            rewards: [{ tokens: 1 }, { tokens: 2 }, { tokens: 3 }, { tokens: 5, stardust: 100 }, { tokens: 8, gear: g("raiderCoat", "rare") }, { tokens: 12 }] }
    ];
    const KEEP_ACH_BY_ID = Object.assign(Object.create(null), Object.fromEntries(KEEP_ACH.map(a => [a.id, a])));
    // how far a save's got on each thing achievements count — from what only grows (a cheat would have to edit the save, and still meets the cap)
    function keepAchStats(save) {
        const S = plainObj(save), st = plainObj(S.stats), n = (v) => Math.max(0, Math.min(1e7, Math.floor(Number(v) || 0)));
        const story = plainObj(S.story), cleared = plainObj(story.cleared);
        return {
            kills: n(st.kills), made: n(st.made), quests: n(st.quests), deals: n(st.deals),
            bosses: Object.keys(plainObj(st.bosses)).filter(id => Object.prototype.hasOwnProperty.call(BOSSES, id) && !BOSSES[id].quest).length,
            story: Object.values(plainObj(plainObj(S.quests).done)).filter(v => v === "story").length,
            lands: Object.keys(plainObj(st.lands)).filter(r => ROADS.includes(r)).length,
            story1: cleared.north === true ? 1 : 0,
            lv: heroEntry(S.hero).lv,
            found: Object.keys(plainObj(S.seen)).filter(id => Object.prototype.hasOwnProperty.call(ITEMS, id)).length
        };
    }
    // how many tiers a count reaches
    const keepAchTiers = (a, have) => a.targets.filter(t => (have || 0) >= t).length;
    // tiers claimed, from what the server keeps ({ id: tiers }) — a number, 0 … all of them (anything else: 0)
    const keepAchClaimedOf = (claimed, a) => { const v = plainObj(claimed)[a.id]; return Number.isFinite(v) ? Math.max(0, Math.min(a.targets.length, Math.floor(v))) : v === true ? a.targets.length : 0; };
    // each achievement: { have, tiers (reached), of (how many tiers), next (the next target, or null) }
    function keepAchProgress(save) {
        const st = keepAchStats(save);
        return Object.fromEntries(KEEP_ACH.map(a => { const have = st[a.stat] || 0, tiers = keepAchTiers(a, have); return [a.id, { have, tiers, of: a.targets.length, next: a.targets[tiers] ?? null }]; }));
    }
    // what tiers from+1 … to pay, added up ({ tokens, stardust, hearts, items: [account item ids], gear: [{ id, lv }] })
    function keepAchRewards(a, from, to) {
        const out = { tokens: 0, stardust: 0, hearts: 0, items: [], gear: [] };
        for (let i = Math.max(0, from); i < Math.min(to, a.rewards.length); i++) {
            const R = a.rewards[i];
            ["tokens", "stardust", "hearts"].forEach(k => { out[k] += Math.max(0, Math.floor(R[k] || 0)); });
            if (R.item) out.items.push(R.item);
            if (R.gear) out.gear.push({ ...R.gear });
        }
        return out;
    }
    // the most there is to earn, all of it (the cap)
    const keepAchTotal = () => KEEP_ACH.reduce((t, a) => { const r = keepAchRewards(a, 0, a.targets.length); ["tokens", "stardust", "hearts"].forEach(k => { t[k] += r[k]; }); t.items.push(...r.items); t.gear.push(...r.gear); return t; }, { tokens: 0, stardust: 0, hearts: 0, items: [], gear: [] });
    const SAVE_MAX = 300000; // (characters: a save bigger than this isn't kept on your account)
    // 💀 falling on a road: you keep DEATH_KEEP of what you found on that trip (rounded your way) — how many of `n` are lost
    const DEATH_KEEP = 0.5;
    const deathLoss = (n) => Math.floor(Math.max(0, Math.floor(n || 0)) * (1 - DEATH_KEEP));
    // 📜 a recipe found: one you don't know yet (the commoner ones more often) — or null, you know them all
    function recipeToLearn(known, r) {
        const W = { common: 5, uncommon: 4, rare: 3, epic: 2, legendary: 1 };
        const outs = [...new Set(RECIPES.map(x => x[2]))].filter(id => !(known && known[id]));
        if (!outs.length) return null;
        let t = r() * outs.reduce((a, id) => a + W[ITEMS[id].rarity], 0);
        for (const id of outs) { t -= W[ITEMS[id].rarity]; if (t < 0) return id; }
        return outs[outs.length - 1];
    }
    // what each monster drops (on top of shards); a boss always leaves its own
    const MAT_DROPS = {
        imp: [["fang", 0.35], ["feather", 0.25], ["ember", 0.04]], boneWarrior: [["bone", 0.4], ["rustyBlade", 0.25]], spearthrower: [["bone", 0.4], ["spearTip", 0.25]], axeThrower: [["axehead", 0.3], ["leather", 0.3]],
        spider: [["silk", 0.35], ["venomSac", 0.2]], spiderling: [["silk", 0.2]], ironGuard: [["iron", 0.4], ["cog", 0.2]], toad: [["slime", 0.4], ["toadSkin", 0.25]], iceGuardian: [["frost", 0.3], ["iceShard", 0.2]],
        fieldRat: [["leather", 0.15], ["herb", 0.2]], scarecrow: [["branch", 0.5], ["flower", 0.2]], wolf: [["fang", 0.35], ["leather", 0.3]], shroom: [["shroom", 0.45], ["moss", 0.2]],
        scorpion: [["venomSac", 0.3], ["cactus", 0.2]], sandWraith: [["ember", 0.15], ["cactus", 0.25]], yeti: [["leather", 0.35], ["frost", 0.3], ["iceShard", 0.1]], frostBat: [["frost", 0.25], ["feather", 0.2]],
        crate: [["branch", 0.6]], barrel: [["branch", 0.45]], // (🪵 the wood of a broken crate or barrel)
        ashira: [["queenSilk", 1]], kalidor: [["sandCore", 1]], shaiKhold: [["frostHeart", 1]], rattlebones: [["captainJaw", 1]],
        // (the lesser and greater bosses: a haul of their kin's parts — and a chance at the land's own treasure)
        impLord: [["ember", 1], ["feather", 1], ["fang", 1], ["ember", 0.5]], clatter: [["bone", 1], ["rustyBlade", 1], ["spearTip", 1], ["captainJaw", 0.15]],
        toadKing: [["toadSkin", 1], ["slime", 1], ["slime", 0.6]], broodMother: [["venomSac", 1], ["silk", 1], ["silk", 1], ["queenSilk", 0.15]],
        harrak: [["axehead", 1], ["leather", 1], ["leather", 0.6]], colossus: [["cog", 1], ["iron", 1], ["iron", 1], ["sandCore", 0.15]],
        frostwarden: [["iceShard", 1], ["frost", 1], ["frost", 0.5]], frozenChampion: [["spearTip", 1], ["iceShard", 1], ["snowbloom", 1], ["frostHeart", 0.15]],
        // 🏠 the home regions' monsters, and the story's bosses
        tome: [["inkPage", 0.45], ["branch", 0.1]], wisp: [["wispSpark", 0.35], ["ember", 0.03]], golem: [["crystalShard", 0.45], ["ore", 0.15]],
        bandit: [["leather", 0.3], ["rustyBlade", 0.25]], banditBow: [["leather", 0.3], ["spearTip", 0.2]], boar: [["boarTusk", 0.4], ["leather", 0.3]],
        sewerRat: [["ratTail", 0.4]], ooze: [["oozeGlob", 0.45], ["slime", 0.1]], thug: [["lanternGlass", 0.3], ["leather", 0.2]], lanternBow: [["lanternGlass", 0.35]],
        crystalGolem: [["golemCore", 1], ["crystalShard", 1], ["crystalShard", 0.6]], archivist: [["inkPage", 1], ["wispSpark", 1], ["ember", 0.5]],
        greatTusk: [["greatTusk", 1], ["boarTusk", 1], ["leather", 1]], varn: [["leather", 1], ["axehead", 1], ["rustyBlade", 1]],
        crow: [["feather", 0.35]], harvester: [["branch", 0.4], ["rustyBlade", 0.2]], mantis: [["silk", 0.3], ["venomSac", 0.12]], sporeling: [["shroom", 0.4], ["moss", 0.15]],
        mummy: [["bone", 0.4], ["cactus", 0.2]], sandworm: [["slime", 0.3], ["ore", 0.2]], iceWraith: [["frost", 0.3], ["iceShard", 0.15]], snowWolf: [["leather", 0.35], ["fang", 0.25]],
        crab: [["crabShell", 0.45], ["seaPearl", 0.06]], gull: [["feather", 0.4]], drowned: [["rustyBlade", 0.3], ["slime", 0.2]], seaSerpent: [["seaPearl", 0.12], ["iceShard", 0.15]], wrecker: [["leather", 0.3], ["axehead", 0.15]],
        tidecaller: [["seaPearl", 1], ["slime", 1], ["iceShard", 0.5]], morrow: [["axehead", 1], ["leather", 1], ["seaPearl", 0.6]], maw: [["seaPearl", 1], ["seaPearl", 1], ["frost", 1]],
        paleThrall: [["boneDust", 0.4], ["rustyBlade", 0.1]], boneHound: [["boneDust", 0.45], ["fang", 0.2]], mistWraith: [["wraithVeil", 0.3], ["frost", 0.15]], marbleSentinel: [["paleMarble", 0.4], ["ore", 0.2]], paleArcher: [["leather", 0.3], ["feather", 0.25]],
        ferryman: [["boneDust", 1], ["boneDust", 1], ["wraithVeil", 0.6]], mistmother: [["wraithVeil", 1], ["wraithVeil", 1], ["frost", 1]], marbleColossus: [["paleMarble", 1], ["paleMarble", 1], ["ironIngot", 0.5]], paleKing: [["paleMarble", 1], ["wraithVeil", 1], ["frost", 1]],
        harbourmaster: [["harbourSeal", 1], ["lanternGlass", 1], ["ratTail", 1]], hollowKnight: [["iron", 1], ["cog", 1], ["ironIngot", 0.4]], maren: [["emberCore", 1], ["frost", 1]]
    };
    function rollMats(type, r, luck) {
        const mult = 1 + Math.max(0, luck || 0) / 100;
        return (MAT_DROPS[type] || []).filter(([, p]) => r() < Math.min(1, p * mult)).map(([id]) => id);
    }
    // 🎒 the bag: no limit (2026-12 — it was 20 slots of 10 a stack, and a chest at home for the rest);
    // the same material or potion is one stack, however many
    const BAG = { start: 100000, stack: 1000000, max: 100000 };
    // 📦 your chest at home: no limit (as many slots as you'll ever fill)
    const CHEST = { slots: 100000 };
    const stackOf = (id) => (ITEMS[id] && (ITEMS[id].kind === "mat" || ITEMS[id].kind === "potion") ? BAG.stack : 1);
    // (`max`: the most slots it can have — a bag's BAG.max, the chest's CHEST.slots)
    function cleanBag(b, max) {
        const slots = Math.max(BAG.start, Math.min(max || BAG.max, Math.floor(Number(b && b.slots) || BAG.start)));
        const items = (Array.isArray(b && b.items) ? b.items : []).filter(x => x && Object.prototype.hasOwnProperty.call(ITEMS, x.id) && x.n >= 1)
            .map(x => (isGear(x.id) ? { n: 1, ...gearEntry(x) } : { id: x.id, n: Math.min(stackOf(x.id), Math.floor(x.n)) })).slice(0, slots);
        return { slots, items };
    }
    const bagCount = (b, id) => b.items.filter(x => x.id === id).reduce((a, x) => a + x.n, 0);
    // as many as fit (topping up stacks first): how many went in. Gear goes in one a slot, as it rolled (`lv`: the piece — { r, q, b }; none: its usual rarity)
    function bagAdd(b, id, n, lv) {
        let left = Math.max(0, Math.floor(n == null ? 1 : n));
        const cap = stackOf(id);
        for (const x of b.items) if (left && cap > 1 && x.id === id && x.n < cap) { const k = Math.min(cap - x.n, left); x.n += k; left -= k; }
        while (left && b.items.length < b.slots) { const k = Math.min(cap, left); b.items.push(isGear(id) ? { n: 1, ...gearEntry({ id, ...(lv || {}) }) } : { id, n: k }); left -= k; }
        return (n == null ? 1 : n) - left;
    }
    // everything of one kind from one bag to another (the chest), as much as fits — gear keeps its roll. How many moved.
    function bagMoveAll(from, to, id) {
        if (stackOf(id) > 1) { const went = bagAdd(to, id, bagCount(from, id)); if (went) bagTake(from, id, went); return went; }
        let went = 0;
        for (let i = 0; i < from.items.length;) { const x = from.items[i]; if (x.id === id && to.items.length < to.slots) { to.items.push(x); from.items.splice(i, 1); went++; } else i++; }
        return went;
    }
    // take n out (all or nothing)
    function bagTake(b, id, n) {
        let left = Math.max(1, Math.floor(n == null ? 1 : n));
        if (bagCount(b, id) < left) return false;
        for (let i = b.items.length - 1; i >= 0 && left; i--) { const x = b.items[i]; if (x.id !== id) continue; const k = Math.min(x.n, left); x.n -= k; left -= k; if (!x.n) b.items.splice(i, 1); }
        return true;
    }
    // 🔶 what the shop pays for one (the Store's things are never sold here)
    const SELL = { mat: { common: 2, uncommon: 5, rare: 12, epic: 30, legendary: 60 }, potion: { common: 8, uncommon: 14, rare: 20, epic: 30, legendary: 40 },
        gear: { common: 12, uncommon: 25, rare: 50, epic: 110, legendary: 260 }, bag: { common: 20, uncommon: 30, rare: 40, epic: 60, legendary: 80 } };
    // (gear: the piece's own rarity and quality — `e`, the piece; none: a usual one)
    const sellPrice = (id, e) => { const it = Object.prototype.hasOwnProperty.call(ITEMS, id) ? ITEMS[id] : null; if (!it) return 0; if (it.junk) return 1;
        if (it.kind !== "gear") return SELL[it.kind][it.rarity] || 1;
        const g = gearEntry(e && typeof e === "object" ? { ...e, id } : id);
        return Math.max(1, Math.round((SELL.gear[g.r] || 1) * (0.9 + 0.2 * g.q / 100))); };
    const bagFull = (b, id) => b.items.length >= b.slots && !b.items.some(x => x.id === id && x.n < stackOf(id));
    // your stats with the Keep's gear on (a gear weapon is your weapon)
    function gearStats(st, gear) {
        const out = { ...st };
        GEAR_SLOTS.forEach(g => {
            const e = gearEntry(gear && gear[g.id]), it = e && ITEMS[e.id];
            if (!it || it.slot !== g.id) return;
            Object.entries(gearAdd(e)).forEach(([k, v]) => { out[k] = (out[k] || 0) + v; });
            if (it.weapon) { out.weapon = it.weapon; out.weaponTier = 0; }
        });
        Object.keys(CAPS).forEach(k => { out[k] = Math.min(CAPS[k], out[k]); });
        return out;
    }
    /* 🗺️ the roads out of Hearthmoor — each an open land (WILDS.pw × WILDS.ph px
       inside its walls): three zones (the gate's at the bottom; tougher further
       up), monsters in packs (an elite in the far zone), things to gather,
       crates and barrels, and the road's boss in its lair at the top. */
    const WILDS = { w: 103, h: 93, pw: 100 * 16, ph: 90 * 16 }; // (2026-12: bigger — room for three bosses each)
    const ROADS = ["south", "west", "east", "north"];
    const BANDS = [[0.62, 1], [0.3, 0.62], [0, 0.3]]; // (by the gate · the middle · the far end)
    const REGIONS = {
        south: { name: "The Farmlands", icon: "🌾", dir: "South", boss: "rattlebones", lesser: ["impLord", "clatter"], mult: 1, foes: "Bone raiders and imps",
            zones: [{ name: "🌾 The wheat fields", pool: ["imp", "boneWarrior", "fieldRat", "crow"], node: "herb", node2: "flower", colors: ["#8a9a3c", "#829236"] },
                { name: "🍎 The old orchard", pool: ["boneWarrior", "spearthrower", "imp", "scarecrow", "crow", "harvester"], node: "herb", node2: "flower", colors: ["#5c8f40", "#56883b"] },
                { name: "⛺ The raiders' camp", pool: ["boneWarrior", "spearthrower", "axeThrower", "scarecrow", "fieldRat", "harvester"], node: "ore", node2: "flower", colors: ["#7f7350", "#796d4b"] }],
            obstacles: { tree: 12, rock: 6, pond: 1, wall: 4 } },
        west: { name: "The Spider Woods", icon: "🕸️", dir: "West", boss: "ashira", lesser: ["toadKing", "broodMother"], mult: 1.5, foes: "Spiders, axe throwers and toads",
            zones: [{ name: "🌲 The woods' edge", pool: ["spider", "spiderling", "imp", "wolf", "sporeling"], node: "shroom", node2: "moss", colors: ["#3f7a3a", "#3a7336"] },
                { name: "🕸️ The webbed hollow", pool: ["spider", "axeThrower", "spiderling", "shroom", "mantis", "sporeling"], node: "shroom", node2: "moss", colors: ["#2f5a2c", "#2b5428"] },
                { name: "🕷️ The nest", pool: ["spider", "toad", "axeThrower", "wolf", "shroom", "mantis"], node: "herb", node2: "moss", colors: ["#2b3f2a", "#283a27"] }],
            obstacles: { tree: 34, rock: 4, pond: 2, wall: 0 } },
        east: { name: "The Sunken Dunes", icon: "🏜️", dir: "East", boss: "kalidor", lesser: ["harrak", "colossus"], mult: 2, foes: "Axe throwers, iron guards and toads",
            zones: [{ name: "🏜️ The dunes", pool: ["axeThrower", "spearthrower", "toad", "scorpion", "sandworm"], node: "ore", node2: "cactus", colors: ["#c2a266", "#ba9b60"] },
                { name: "🌵 The cactus flats", pool: ["ironGuard", "toad", "axeThrower", "sandWraith", "sandworm", "mummy"], node: "ore", node2: "cactus", colors: ["#b08d55", "#a88650"] },
                { name: "🏛️ The sunken ruins", pool: ["ironGuard", "spearthrower", "boneWarrior", "scorpion", "sandWraith", "mummy"], node: "ore", node2: "cactus", colors: ["#8a7552", "#836f4e"] }],
            obstacles: { tree: 8, rock: 14, pond: 1, wall: 8 } },
        north: { name: "The Frost Peaks", icon: "❄️", dir: "North", boss: "shaiKhold", lesser: ["frostwarden", "frozenChampion"], mult: 2.6, foes: "Ice guardians and iron guards",
            zones: [{ name: "🌲 The pine slopes", pool: ["iceGuardian", "ironGuard", "spearthrower", "frostBat", "snowWolf"], node: "frost", node2: "snowbloom", colors: ["#a9bfcf", "#a2b8c8"] },
                { name: "🏔️ The ice fields", pool: ["iceGuardian", "ironGuard", "toad", "yeti", "snowWolf", "iceWraith"], node: "frost", node2: "snowbloom", colors: ["#c9dbe8", "#c2d4e1"] },
                { name: "🧊 The Frost King's hall", pool: ["iceGuardian", "ironGuard", "yeti", "frostBat", "iceWraith"], node: "ore", node2: "snowbloom", colors: ["#8fa8c4", "#88a1bd"] }],
            obstacles: { tree: 16, rock: 12, pond: 2, wall: 4 } }
    };
    const zoneAt = (road, y) => { const i = BANDS.findIndex(([a, b]) => y / WILDS.ph >= a && y / WILDS.ph <= b); return REGIONS[road].zones[i < 0 ? 0 : i]; };
    function regionMap(road) {
        const R = REGIONS[road]; if (!R) return null;
        const r = rng("kih-keep:road:" + road), W = WILDS.pw, H = WILDS.ph;
        const gate = { x: W / 2, y: H - 20 }, camp = { x: W / 2 + 70, y: H - 70 }, lair = { x: W / 2, y: 120, r: 130 };
        // 👑 its three lairs: the lesser boss's in the near zone, the greater one's in the middle, the land's own at the far end
        const lairs = [{ ...lair, boss: R.boss, tier: 3 }, { x: W * (r() < 0.5 ? 0.28 : 0.72), y: H * 0.46, r: 110, boss: R.lesser[1], tier: 2 }, { x: W * (r() < 0.5 ? 0.25 : 0.75), y: H * 0.8, r: 100, boss: R.lesser[0], tier: 1 }];
        const obstacles = [], nodes = [], packs = [], props = [];
        const clearOf = (x, y, rad) => Math.hypot(x - gate.x, y - gate.y) > 110 && Math.hypot(x - camp.x, y - camp.y) > 60 && lairs.every(l => Math.hypot(x - l.x, y - l.y) > l.r + rad) &&
            obstacles.every(o => Math.hypot(x - o.x, y - o.y) > rad + (o.r || Math.max(o.w, o.h) / 2) + 26) && nodes.every(n => Math.hypot(x - n.x, y - n.y) > rad + 30) && props.every(o => Math.hypot(x - o.x, y - o.y) > rad + 24);
        const place = (band, rad) => { for (let i = 0; i < 60; i++) { const x = 40 + r() * (W - 80), y = BANDS[band][0] * H + 30 + r() * ((BANDS[band][1] - BANDS[band][0]) * H - 60); if (clearOf(x, y, rad)) return { x, y }; } return null; };
        const add = (n, mk) => { for (let i = 0; i < n; i++) { const o = mk(i % 3); if (o) obstacles.push(o); } };
        const O = Object.fromEntries(Object.entries(R.obstacles).map(([k, n]) => [k, Math.round(n * 1.9)])); // (a bigger land: more of everything)
        add(O.pond, () => { const p = place(1, 46); return p && { kind: "pond", ...p, w: 80 + Math.floor(r() * 20), h: 44 }; });
        add(O.wall, (b) => { const p = place(2 - (b % 2), 40); return p && { kind: "wall", ...p, w: r() < 0.5 ? 80 : 14, h: r() < 0.5 ? 14 : 70 }; });
        add(O.tree, (b) => { const p = place(b, 10); return p && { kind: "tree", ...p, r: 7 }; });
        add(O.rock, (b) => { const p = place(b, 10); return p && { kind: "rock", ...p, r: 9 }; });
        [[0, 12], [1, 11], [2, 9]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p) nodes.push({ kind: R.zones[band].node, ...p }); } });
        [[0, 5], [1, 5], [2, 5]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p) props.push({ kind: r() < 0.5 ? "crate" : "barrel", ...p }); } }); // (📦 crates and barrels to break)
        [[0, 7], [1, 8], [2, 7]].forEach(([band, n]) => {
            for (let i = 0; i < n; i++) { let p = null; for (let t = 0; t < 6 && (!p || Math.hypot(p.x - gate.x, p.y - gate.y) < 200); t++) p = place(band, 30); if (p && Math.hypot(p.x - gate.x, p.y - gate.y) < 200) p = null;
                if (p) packs.push({ zone: band, ...p, types: Array.from({ length: between(r, 2, 3) }, () => pick(r, R.zones[band].pool)), mult: R.mult * (1 + band * 0.2) }); }
        });
        const elite = place(2, 30) || { x: W / 2 + 200, y: H * 0.2 };
        packs.push({ zone: 2, ...elite, types: [pick(r, R.zones[2].pool)], elite: true, mult: R.mult * 1.4 });
        // (and a second thing growing in each place — placed last, so the rest of the map is as it was)
        [[0, 5], [1, 5], [2, 5]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p && R.zones[band].node2) nodes.push({ kind: R.zones[band].node2, ...p }); } });
        // 🪨 the land's own things about (placed last — the rest of the map is as it was)
        const decor = [], D2 = LAND_DECOR[road];
        if (D2) for (let i = 0; i < D2.n; i++) { const p = place(i % 3, 6); if (p) decor.push({ kind: pick(r, D2.kinds), ...p, seed: Math.floor(r() * 1000) }); }
        return { road, gate, camp, lair, lairs, obstacles, nodes, props, packs, decor };
    }
    /* 🌍 the open world (2026-12, stage 2): one map — Hearthmoor's walls in the middle, a meadow round them, and
       the four lands around that: the 🌾 Farmlands south, the 🕸️ Spider Woods west, the 🏜️ Sunken Dunes east,
       the ❄️ Frost Peaks north. Each land is its regionMap turned to face the town (its gate side in, its lair at
       the far edge); the corners are cliffs. You walk anywhere from the start — "open, but dangerous": the
       further lands are much tougher, and a boss only wakes once the one before it is beaten (roadOpen). */
    const WORLD = (() => { const S = WILDS.ph, M = WILDS.pw; return { side: S, mid: M, pw: S * 2 + M, ph: S * 2 + M, town: 352 }; })();
    // each land's block, and where a point of its own map (gate at the bottom) lands in the world (and back: its depth `ly`)
    const LANDS = (() => {
        const S = WORLD.side, M = WORLD.mid, W = WILDS.pw, H = WILDS.ph;
        return {
            north: { x0: S, y0: 0, w: M, h: S, turn: false, to: (x, y) => [S + x, y], ly: (x, y) => y },
            south: { x0: S, y0: S + M, w: M, h: S, turn: false, to: (x, y) => [S + (W - x), S + M + (H - y)], ly: (x, y) => H - (y - S - M) },
            west: { x0: 0, y0: S, w: S, h: M, turn: true, to: (x, y) => [y, S + (W - x)], ly: (x, y) => x },
            east: { x0: S + M, y0: S, w: S, h: M, turn: true, to: (x, y) => [S + M + (H - y), S + x], ly: (x, y) => H - (x - S - M) }
        };
    })();
    // which land (x, y) is in — null in the middle (the meadow and the town) and the corners
    function landAt(x, y) {
        for (const road of ROADS) { const L = LANDS[road]; if (x >= L.x0 && x < L.x0 + L.w && y >= L.y0 && y < L.y0 + L.h) return road; }
        return null;
    }
    // how far out into its land a point is, as regionMap measures it (y: 0 at the far end … WILDS.ph by the town) — its zone
    const landDepth = (road, x, y) => LANDS[road].ly(x, y);
    const worldZoneAt = (x, y) => { const road = landAt(x, y); return road ? { road, zone: zoneAt(road, landDepth(road, x, y)) } : null; };
    /* 🧑 Hearthmoor's townsfolk (2026-12: they wandered the whole square and stood on each other — hard to talk to
       the right one): each strolls only in their own patch (TOWN_ROAM either side of where they live), and no two
       patches touch (a gap of TOWN_GAP at least). Elda joins them once Story 1's done. */
    const TOWN_ROAM = { x: 0.04, y: 0.05 }, TOWN_GAP = 0.015;
    const TOWNSFOLK = [
        { icon: "🧑‍🌾", fx: 0.32, fy: 0.72, says: ["The south road's crawling with bone raiders…", "Elda always knew what to do. We miss her.", "Rats in the wheat again. And scarecrows that walk!"] },
        { icon: "👵", fx: 0.7, fy: 0.3, says: ["The town furnace fuses things, dear — try two together!", "Worn out, dear? Sister Maren's chapel is just outside the north-west wall."] },
        { icon: "🧒", fx: 0.35, fy: 0.32, says: ["Try your weapon on the dummy!", "I want to be a Warden like Elda one day!"] },
        { icon: "🧺", trade: "peddler", name: "Pip the Peddler", fx: 0.42, fy: 0.62, says: ["Fresh stock every day!", "Wares, adventurer? Only shards!"] },
        { icon: "🧐", trade: "collector", name: "Mara the Collector", fx: 0.6, fy: 0.42, says: ["I pay double for what I'm after…", "Show me something rare, dear."] },
        { icon: "🔧", trade: "tinker", name: "Old Tom the Tinker", fx: 0.62, fy: 0.68, says: ["A mystery bundle? Never know what's in it!", "Bits and bobs, bits and bobs…"] }
    ];
    const ELDA_AT = { fx: 0.5, fy: 0.5 };
    // a townsperson's patch, as fractions of the square: { x0, x1, y0, y1 }
    const townRoam = (w) => ({ x0: w.fx - TOWN_ROAM.x, x1: w.fx + TOWN_ROAM.x, y0: w.fy - TOWN_ROAM.y, y1: w.fy + TOWN_ROAM.y });
    /* 🛡️ out of each gate (2026-12): a guard just outside the town's gate, and a scout at the land's camp — talk to
       them: what lives out there, its bosses, a word of advice */
    const GATE_FOLK = {
        south: { guard: { icon: "💂", name: "Sergeant Bren", says: ["The Farmlands — rats in the wheat, raiders further on.", "Mind the scarecrows. They walk at night. And day."] },
            scout: { icon: "🧑‍🌾", name: "Wren the Farmhand", says: ["The raiders' camp is past the orchard — bring potions.", "Captain Rattlebones holds the far end."] },
            tip: "Field rats come in a rush but fall to one hit — swing wide. Scarecrows are slow: hit, step back, hit again." },
        west: { guard: { icon: "💂‍♀️", name: "Corporal Ivy", says: ["The Spider Woods. Watch your feet — the spiders burst.", "Wolves hunt at the woods' edge."] },
            scout: { icon: "🏹", name: "Fenn the Ranger", says: ["Puffshrooms pop when they reach you — keep your distance.", "Ashira's nest is at the far end."] },
            tip: "Puffshrooms and explosive spiders burst when they reach you — dash away, or hit them from range." },
        east: { guard: { icon: "💂‍♂️", name: "Warden Tamsin", says: ["The Sunken Dunes — scorpions under every dune.", "Sand wraiths shoot from afar. Close in fast."] },
            scout: { icon: "🧕", name: "Salma the Guide", says: ["The ruins are at the far end — Kalidor waits there.", "Cactus needles grow back. Don't stand in them."] },
            tip: "Dune scorpions hit hard up close — keep moving. Sand wraiths stay back and shoot: rush them." },
        north: { guard: { icon: "🧔", name: "Old Harl", says: ["The Frost Peaks. Few come back from there.", "Frost bats come in flocks. Yetis leap — watch for the shadow."] },
            scout: { icon: "🧝", name: "Ysolde the Climber", says: ["The Frost King's hall is at the very top.", "Shai-Khold sleeps there… for now."] },
            tip: "A yeti leaps where you stand — move when it crouches. The north is the toughest land: come strong." }
    };
    /* 🪨 each land's own things about (2026-12, "more elements"): just for the look — nothing to walk round
       (LAND_DECOR: what's about in each, and how many) */
    const LAND_DECOR = { south: { kinds: ["hay", "fence", "wheat"], n: 34 }, west: { kinds: ["mushroom", "log", "fern"], n: 34 }, east: { kinds: ["skull", "pillar", "dune"], n: 30 }, north: { kinds: ["crystal", "snowpine", "icerock"], n: 32 } };
    // 🌼 the meadow's packs: how far out from the town's gate (0…1 of the way to the land) and how far to the side (−1…1)
    const MEADOW = { gap: 170, mult: 0.75, toward: 0.35, at: [[0.12, -0.3], [0.5, 0.45], [0.85, -0.2]] }; // (the first in sight a few steps out of the gate)
    const inCorner = (x, y) => { const S = WORLD.side, M = WORLD.mid; return (x < S || x >= S + M) && (y < S || y >= S + M); };
    /* 🛣️ (2026-12-11, the user: "make them walk… in the map there is say Aurelspire… red dots on the ground to follow")
       each class's home has its own road out of the meadow, at one of its corners (HOME_ROADS.at from the town's middle):
       walk into it and you're on your home's road; your home's way out brings you back to it. No coach. */
    const HOME_ROADS = {
        aurelspire: { corner: [1, -1], gate: "north", dir: "north-east" },
        ashford: { corner: [1, 1], gate: "east", dir: "south-east" },
        murkwater: { corner: [-1, 1], gate: "west", dir: "south-west" },
        at: 600
    };
    function worldMap() {
        const S = WORLD.side, M = WORLD.mid, c = { x: WORLD.pw / 2, y: WORLD.ph / 2 }, half = WORLD.town / 2;
        const town = { ...c, half, gates: { north: { x: c.x, y: c.y - half - 18 }, south: { x: c.x, y: c.y + half + 18 }, west: { x: c.x - half - 18, y: c.y }, east: { x: c.x + half + 18, y: c.y } } };
        const out = { town, lands: {}, obstacles: [], nodes: [], props: [], packs: [], camps: [], lairs: [], decor: [], folk: [] };
        ROADS.forEach(road => {
            const L = LANDS[road], m = regionMap(road);
            const P = (p) => { const [x, y] = L.to(p.x, p.y); return { ...p, x, y, road }; };
            m.obstacles.forEach(o => out.obstacles.push(L.turn && o.w ? { ...P(o), w: o.h, h: o.w } : P(o)));
            m.nodes.forEach(n => out.nodes.push(P(n)));
            m.props.forEach(o => out.props.push(P(o)));
            m.packs.forEach(pk => out.packs.push(P(pk)));
            out.camps.push(P(m.camp));
            m.lairs.forEach(l => out.lairs.push({ ...P(l), boss: l.boss, tier: l.tier }));
            m.decor.forEach(o => out.decor.push(P(o)));
            // 🛡️ the guard just outside the town's gate (off to the side of the way out), the scout at the land's camp
            const F = GATE_FOLK[road], gt = town.gates[road], out1 = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[road], cp = P(m.camp);
            out.folk.push({ ...F.guard, road, role: "guard", x: gt.x + out1[0] * 34 + out1[1] * 46, y: gt.y + out1[1] * 34 + out1[0] * 46 });
            out.folk.push({ ...F.scout, road, role: "scout", x: cp.x - 40, y: cp.y + 6 });
            out.lands[road] = { entry: P(m.gate) }; // (where the land meets the meadow)
        });
        /* 🌼 the meadow round the town (2026-12: it was all grass — "just green grass" out of a gate): MEADOW.packs
           small packs on each side, of that land's nearest monsters but gentler (MEADOW.mult, and only MEADOW.toward of the
           land's own toughness — the meadow's for everyone, even by the north gate), off to the side of the
           way out and none close to the town's gate */
        ROADS.forEach(road => {
            const R = REGIONS[road], r = rng("kih-keep:meadow:" + road), g = town.gates[road];
            const out1 = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[road], side = [out1[1], out1[0]];
            const room = M / 2 - half - 18; // (from the town's gate to the land's edge)
            MEADOW.at.forEach(([along, across], i) => {
                const d = MEADOW.gap + along * (room - MEADOW.gap - 60), w = across * (M / 2 - 60) * (0.85 + r() * 0.15);
                out.packs.push({ zone: 0, road, meadow: true, x: g.x + out1[0] * d + side[0] * w, y: g.y + out1[1] * d + side[1] * w,
                    types: Array.from({ length: i === 1 ? 2 : 1 + Math.floor(r() * 2) }, () => pick(r, R.zones[0].pool)), mult: (1 + (R.mult - 1) * MEADOW.toward) * MEADOW.mult });
            });
        });
        // ⛪ the chapel: in the meadow off the town's north-west corner (no pack of the meadow's near it); ⛩️ a shrine by each land's camp
        out.chapel = { id: "chapel", kind: "chapel", x: c.x - half - 150, y: c.y - half - 150 };
        out.homeRoads = Object.keys(HOME_ROADS).filter(id => HOMES[id]).map(id => { const h = HOME_ROADS[id]; return { id, gate: h.gate, dir: h.dir, corner: h.corner, x: c.x + h.corner[0] * HOME_ROADS.at, y: c.y + h.corner[1] * HOME_ROADS.at }; });
        out.shrines = out.camps.map(cp => ({ id: "shrine:" + cp.road, kind: "shrine", road: cp.road, ...freeSpot((x, y, pd) => worldBlocked(out, x, y, pd), cp.x + 4, cp.y - 62, 16) }));
        // 🔍 the lost parts lying about, and the sealed places (2026-12-12)
        out.clues = Object.keys(PARTS).filter(id => !PARTS[id].in).map(id => ({ id, ...lostSpot(out, PARTS[id]) }));
        out.sealed = Object.keys(SEALED).map(id => ({ id, ...lostSpot(out, SEALED[id]) }));
        return out;
    }
    // is (x, y) somewhere you can't stand? (the world's edge, a cliff in a corner, the town's walls, a tree or a rock…)
    function worldBlocked(map, x, y, pad) {
        const p = pad || 0, T = map.town;
        if (x < 4 || y < 4 || x > WORLD.pw - 4 || y > WORLD.ph - 4 || inCorner(x, y)) return true;
        if (Math.abs(x - T.x) < T.half + p && Math.abs(y - T.y) < T.half + p) return true;
        return map.obstacles.some(o => o.r ? Math.hypot(x - o.x, y - o.y) < o.r + p : Math.abs(x - o.x) < o.w / 2 + p && Math.abs(y - o.y) < o.h / 2 + p);
    }
    /* 🏠 (2026-12, the story) each class starts in its own home region — its own place, look and monsters — and
       its story there (Act 1) ends on the road to Hearthmoor. One open map each (homeMap: three zones, the
       nearest by where you start — the hub — tougher further up; the exit to Hearthmoor at the bottom edge);
       its people stand where they live (npcs: `after`, a quest that brings them there); its bosses (lairs) wake
       only when the story reaches them. Spots are fractions of the map (fx across, fy down). */
    const HOME = { pw: 100 * 16, ph: 75 * 16 };
    const HOMES = {
        aurelspire: { cls: "mage", name: "Aurelspire", icon: "🔮", sub: "the academy on the cliffs", style: "rune", mult: 0.8,
            hub: { fx: 0.5, fy: 0.86, name: "The Spire's courtyard" },
            zones: [{ name: "🏛️ The terraces", pool: ["tome", "wisp", "tome"], node: "moss", node2: "herb", colors: ["#6f7f9a", "#6a7a94"] },
                { name: "💎 The crystal gardens", pool: ["wisp", "golem", "tome"], node: "crystalShard", node2: "moss", colors: ["#5f8a7a", "#5a8475"] },
                { name: "🌫️ The mist caves", pool: ["golem", "wisp", "tome"], node: "crystalShard", node2: "shroom", colors: ["#4f4a6a", "#4a4564"] }],
            obstacles: { tree: 12, rock: 16, pond: 3, wall: 6 }, decor: { kinds: ["crystal", "runestone", "fern"], n: 34 },
            npcs: { orren: { icon: "🧙", name: "Archmage Orren", fx: 0.45, fy: 0.8, says: ["The spire remembers every spell cast in it.", "Keep your sparks for monsters, not my curtains."] },
                kael: { icon: "🧑‍🎓", name: "Kael", fx: 0.57, fy: 0.81, after: "m7", says: ["I owe you one. Don't tell Orren I said that.", "Next time I'll rescue you."] },
                mirelle: { icon: "📚", name: "Librarian Mirelle", fx: 0.27, fy: 0.74, says: ["Quiet, please. Even the books are listening.", "Half my shelves walked off on their own."] },
                tomas: { icon: "👨‍🌾", name: "Gardener Tomas", fx: 0.73, fy: 0.74, says: ["Crystal roses need pruning, or they grow teeth.", "Mind the gardens — the golems think they own them."] } },
            lairs: [{ boss: "crystalGolem", fx: 0.8, fy: 0.42 }, { boss: "archivist", fx: 0.5, fy: 0.1 }] },
        ashford: { cls: "knight", name: "Ashford Hold", icon: "🛡️", sub: "a castle in the highlands", style: "grass", mult: 0.8,
            hub: { fx: 0.5, fy: 0.86, name: "The castle yard" },
            zones: [{ name: "🌾 The village fields", pool: ["wolf", "boar", "wolf"], node: "herb", node2: "flower", colors: ["#6f9a4a", "#699445"] },
                { name: "🌉 The river and the watchtowers", pool: ["bandit", "wolf", "banditBow", "boar"], node: "ore", node2: "herb", colors: ["#5a8a50", "#55844b"] },
                { name: "🏰 The border fort", pool: ["bandit", "banditBow", "boar"], node: "ore", node2: "flower", colors: ["#7a7350", "#746d4b"] }],
            obstacles: { tree: 30, rock: 8, pond: 3, wall: 6 }, decor: { kinds: ["hay", "fence", "wheat"], n: 34 },
            npcs: { bertram: { icon: "🧔‍♂️", name: "Sir Bertram", fx: 0.4, fy: 0.81, says: ["Shield up, chin down. Again.", "Your brother never dropped his guard. Don't drop yours."] },
                lord: { icon: "🤴", name: "Lord Aldric Ashford", fx: 0.53, fy: 0.77, says: ["House Ashford keeps its oaths.", "Bring him home."] },
                hanne: { icon: "👩‍🏭", name: "Hanne the Smith", fx: 0.27, fy: 0.73, says: ["Iron's iron. Bring me some.", "A blade's only as good as the hand that holds it."] },
                milla: { icon: "👩‍🌾", name: "Farmer Milla", fx: 0.73, fy: 0.74, says: ["Boars in the barley again!", "The bandits took my best cart."] },
                tam: { icon: "🧒", name: "Squire Tam", fx: 0.62, fy: 0.84, after: "k7", says: ["I'm not scared. Well. A bit.", "Thank you for coming for me."] } },
            lairs: [{ boss: "greatTusk", fx: 0.2, fy: 0.42 }, { boss: "varn", fx: 0.5, fy: 0.1 }] },
        murkwater: { cls: "assassin", name: "Murkwater", icon: "🗡️", sub: "the canal city", style: "canal", mult: 0.8,
            hub: { fx: 0.5, fy: 0.86, name: "The Quiet Hands' hideout" },
            zones: [{ name: "⚓ The docks", pool: ["sewerRat", "thug", "sewerRat"], node: "herb", node2: "shroom", colors: ["#5f6060", "#5a5b5b"] },
                { name: "🏮 The black market", pool: ["thug", "lanternBow", "sewerRat"], node: "shroom", node2: "herb", colors: ["#5a4f63", "#554a5e"] },
                { name: "🕳️ The sewers", pool: ["ooze", "sewerRat", "ooze", "thug"], node: "shroom", node2: "moss", colors: ["#3f4f3f", "#3a4a3a"] }],
            obstacles: { tree: 6, rock: 10, pond: 6, wall: 10 }, decor: { kinds: ["lantern", "log", "mushroom"], n: 34 },
            npcs: { vesna: { icon: "🦊", name: "Vesna \"the Fox\"", fx: 0.47, fy: 0.8, says: ["Debts get paid. One way or another.", "Quiet hands, quick feet."] },
                mags: { icon: "🧓", name: "Old Mags", fx: 0.27, fy: 0.74, says: ["Everything's for sale, dearie. Everything.", "Bring me something shiny."] },
                joss: { icon: "🎣", name: "Fisher Joss", fx: 0.73, fy: 0.74, says: ["The canals give up all sorts.", "Lost my lucky hook in the sewers. Don't ask."] },
                wren: { icon: "👧", name: "Wren", fx: 0.6, fy: 0.83, after: "a8", says: ["I hear things. That's my job.", "I'd be spider food without you."] } },
            lairs: [{ boss: "harbourmaster", fx: 0.5, fy: 0.1 }] },
        // ⛵ (2026-12-06, Story 2) Saltmere — no class's home (`place`): you sail there once The Hollow Crown's done; its houses are for sale
        saltmere: { place: true, cls: null, name: "Saltmere", icon: "⛵", sub: "the harbour town by the sea", style: "sea", mult: 2.4,
            hub: { fx: 0.5, fy: 0.86, name: "Saltmere's quay" },
            zones: [{ name: "⚓ The harbour", pool: ["crab", "gull", "crab"], node: "herb", node2: "flower", colors: ["#b8a27a", "#b09a72"] },
                { name: "🏖️ The Drowned Coast", pool: ["crab", "drowned", "seaSerpent", "gull"], node: "cactus", node2: "herb", colors: ["#d8c08a", "#d0b882"] },
                { name: "🕳️ The sea caves", pool: ["drowned", "seaSerpent", "wrecker"], node: "ore", node2: "moss", colors: ["#4a5a6a", "#455565"] }],
            obstacles: { tree: 6, rock: 18, pond: 6, wall: 6 }, decor: { kinds: ["lantern", "log", "fence"], n: 30 },
            npcs: { elda: { icon: "💂‍♀️", name: "Warden Elda", fx: 0.42, fy: 0.81, says: ["Salt and secrets. Stay close.", "Maren's here somewhere. I can feel it."] },
                ines: { icon: "🧑‍✈️", name: "Portmaster Ines", fx: 0.55, fy: 0.79, says: ["Ships in, ships out — and none of them honest lately.", "The council says all's well. The council lies."] },
                bertie: { icon: "🤵", name: "Bertie the Land Agent", fx: 0.27, fy: 0.74, says: ["Property, my friend! Nothing beats a roof of your own.", "Rent comes in every day — like the tide."] },
                morag: { icon: "👵", name: "Morag the Fishwife", fx: 0.72, fy: 0.74, says: ["Fresh fish! Well. Fresh-ish.", "The gulls steal half my catch."] },
                tobin: { icon: "🧔", name: "Tobin the Lighthouse Keeper", fx: 0.62, fy: 0.84, says: ["The lighthouse went dark the night the fleet came.", "I saw lights out on the wreck. Lanterns. Crowns."] } },
            lairs: [{ boss: "tidecaller", fx: 0.8, fy: 0.45 }, { boss: "morrow", fx: 0.2, fy: 0.2 }, { boss: "maw", fx: 0.55, fy: 0.08 }],
            // ⚓ (2026-12-11, Story 3) the pier: Captain Rook's ship to the Pale Isles sails from its end (once Maren's in chains)
            pier: { fx: 0.08, fy: 0.93, to: "paleIsles" } },
        // 🏝️ (2026-12-11, Story 3) the Pale Isles — no class's home (`place`): Captain Rook's ship from Saltmere's pier, once Story 2's
        // done; its ship goes back to Saltmere (`back`), not Hearthmoor. The Pale King's islands: white stone, mist, and his thralls.
        paleIsles: { place: true, back: "saltmere", cls: null, name: "The Pale Isles", icon: "🏝️", sub: "the Pale King's islands, across the sea", style: "pale", mult: 2.8,
            hub: { fx: 0.5, fy: 0.86, name: "Ysra's lantern chapel" },
            zones: [{ name: "🌫️ The misty shore", pool: ["paleThrall", "boneHound", "paleThrall"], node: "herb", node2: "shroom", colors: ["#a6a8a6", "#a0a2a0"] },
                { name: "🗿 The marble gardens", pool: ["marbleSentinel", "mistWraith", "paleThrall", "boneHound"], node: "ore", node2: "moss", colors: ["#c4c4c0", "#bcbcb8"] },
                { name: "🏰 The Pale King's causeway", pool: ["paleArcher", "marbleSentinel", "mistWraith"], node: "ore", node2: "herb", colors: ["#787886", "#727280"] }],
            obstacles: { tree: 14, rock: 16, pond: 4, wall: 8 }, decor: { kinds: ["runestone", "crystal", "log"], n: 30 },
            npcs: { warden: { icon: "💂‍♀️", name: "Warden Elda", fx: 0.42, fy: 0.81, says: ["Not a bird singing. I don't like it.", "The Frost King, Maren — and now their master. Let's finish it."] },
                ysra: { icon: "🧝‍♀️", name: "Sister Ysra", fx: 0.5, fy: 0.78, says: ["Keep close to the light.", "The lantern's never gone out. Not once in a hundred years."] },
                rook: { icon: "🧑‍✈️", name: "Captain Rook", fx: 0.6, fy: 0.84, says: ["Say the word and we sail home. Any time.", "My crew don't like the mist. Neither do I."] },
                harl: { icon: "🧔", name: "Harl the Boatwright", fx: 0.27, fy: 0.74, says: ["Every boat on these isles, I built. Not many left.", "Pitch, planks and patience."] },
                wenna: { icon: "👵", name: "Old Wenna", fx: 0.73, fy: 0.74, says: ["I remember when the stone was grass.", "Don't stare at the mist too long, dear."] } },
            lairs: [{ boss: "ferryman", fx: 0.16, fy: 0.5 }, { boss: "mistmother", fx: 0.84, fy: 0.42 }, { boss: "marbleColossus", fx: 0.3, fy: 0.18 }, { boss: "paleKing", fx: 0.62, fy: 0.08 }] }
    };
    /* 🏠 houses for sale (Saltmere — 2026-12-06): buy one with 🔶 and it's yours — sleep in it for free (HP and mana full) — and it pays rent: 🔶 `rent` for each day you play (paid when you first come in that day — not
       saved up for days you don't). No travelling straight to it — sail there like anyone. */
    const HOUSES = [
        { id: "hut", icon: "🛖", name: "Fisher's Hut", price: 400, rent: 12, fx: 0.2, fy: 0.82 },
        { id: "townhouse", icon: "🏠", name: "Harbour Townhouse", price: 1500, rent: 35, fx: 0.8, fy: 0.82 },
        { id: "manor", icon: "🏰", name: "Cliff-top Manor", price: 4000, rent: 80, fx: 0.9, fy: 0.66 }
    ];
    const ownedHouses = (save) => HOUSES.filter(h => plainObj(plainObj(save).houses)[h.id] === true);
    const rentOf = (save) => ownedHouses(save).reduce((t, h) => t + h.rent, 0);
    const homeOf = (cls) => (CLASSES[cls] && CLASSES[cls].homeId) || null;
    const homeZoneAt = (id, x, y) => { const H = HOMES[id]; if (!H) return null; const i = BANDS.findIndex(([a, b]) => y / HOME.ph >= a && y / HOME.ph <= b); return { home: id, band: i < 0 ? 0 : i, zone: H.zones[i < 0 ? 0 : i] }; };
    function homeMap(id) {
        const Hm = HOMES[id]; if (!Hm) return null;
        const r = rng("kih-keep:home:" + id), W = HOME.pw, H = HOME.ph, at = (o) => ({ x: o.fx * W, y: o.fy * H });
        const hub = at(Hm.hub), exit = { x: W / 2, y: H - 14 };
        const houses = Hm.place && !Hm.back ? HOUSES : []; // (🏠 houses: Saltmere's — not the Pale Isles')
        const npcs = [...Object.entries(Hm.npcs).map(([nid, n]) => ({ id: nid, ...n, ...at(n) })), ...houses.map(h => ({ id: "house:" + h.id, house: true, ...at(h) })),
            ...(Hm.pier ? [{ id: "pier", house: true, ...at(Hm.pier) }] : [])]; // (🏠 houses and ⚓ the pier kept clear too)
        const lairs = Hm.lairs.map(l => ({ ...at(l), r: 100, boss: l.boss, home: id }));
        const obstacles = [], nodes = [], packs = [], props = [], decor = [];
        const pierAt = Hm.pier ? at(Hm.pier) : null; // (⚓ you step off the ship there: as clear as the hub)
        const clearOf = (x, y, rad) => Math.hypot(x - hub.x, y - hub.y) > 150 && !(pierAt && Math.hypot(x - pierAt.x, y - pierAt.y) < 150) && Math.abs(x - exit.x) > 60 + rad && lairs.every(l => Math.hypot(x - l.x, y - l.y) > l.r + rad) && npcs.every(n => Math.hypot(x - n.x, y - n.y) > rad + 40) &&
            obstacles.every(o => Math.hypot(x - o.x, y - o.y) > rad + (o.r || Math.max(o.w, o.h) / 2) + 26) && nodes.every(n => Math.hypot(x - n.x, y - n.y) > rad + 30) && props.every(o => Math.hypot(x - o.x, y - o.y) > rad + 24);
        const place = (band, rad) => { for (let i = 0; i < 60; i++) { const x = 40 + r() * (W - 80), y = BANDS[band][0] * H + 30 + r() * ((BANDS[band][1] - BANDS[band][0]) * H - 60); if (clearOf(x, y, rad)) return { x, y }; } return null; };
        const add = (n, mk) => { for (let i = 0; i < n; i++) { const o = mk(i % 3); if (o) obstacles.push(o); } };
        add(Hm.obstacles.pond, (b) => { const p = place(b, 46); return p && { kind: "pond", ...p, w: 80 + Math.floor(r() * 30), h: 40 + Math.floor(r() * 10) }; });
        add(Hm.obstacles.wall, (b) => { const p = place(b, 40); return p && { kind: "wall", ...p, w: r() < 0.5 ? 80 : 14, h: r() < 0.5 ? 14 : 70 }; });
        add(Hm.obstacles.tree, (b) => { const p = place(b, 10); return p && { kind: "tree", ...p, r: 7 }; });
        add(Hm.obstacles.rock, (b) => { const p = place(b, 10); return p && { kind: "rock", ...p, r: 9 }; });
        [[0, 7], [1, 7], [2, 6]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p) nodes.push({ kind: Hm.zones[band].node, ...p }); } });
        [[0, 4], [1, 4], [2, 4]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p) props.push({ kind: r() < 0.5 ? "crate" : "barrel", ...p }); } });
        [[0, 5], [1, 6], [2, 6]].forEach(([band, n]) => {
            for (let i = 0; i < n; i++) { const p = place(band, 30); if (p && Math.hypot(p.x - hub.x, p.y - hub.y) > 230) packs.push({ zone: band, ...p, types: Array.from({ length: between(r, 2, 3) }, () => pick(r, Hm.zones[band].pool)), mult: Hm.mult * (1 + band * 0.15) }); }
        });
        [[0, 4], [1, 4], [2, 4]].forEach(([band, n]) => { for (let i = 0; i < n; i++) { const p = place(band, 8); if (p && Hm.zones[band].node2) nodes.push({ kind: Hm.zones[band].node2, ...p }); } });
        for (let i = 0; i < Hm.decor.n; i++) { const p = place(i % 3, 6); if (p) decor.push({ kind: pick(r, Hm.decor.kinds), ...p, seed: Math.floor(r() * 1000) }); }
        const holy = { id: (Hm.place && !Hm.back ? "temple:" : "shrine:") + id, kind: Hm.place && !Hm.back ? "temple" : "shrine", x: hub.x - 110, y: hub.y + 40 }; // (🛕 / ⛩️ in the courtyard — inside its clear ring)
        return { id, hub, exit, holy, npcs: npcs.filter(n => !n.house), houses: houses.map(h => ({ ...h, ...at(h) })), pier: Hm.pier ? { to: Hm.pier.to, ...at(Hm.pier) } : null, lairs, obstacles, nodes, props, packs, decor };
    }
    // is (x, y) somewhere you can't stand on a home region's map?
    const homeBlocked = (map, x, y, pad) => { const p = pad || 0; return x < 8 + p || y < 8 + p || x > HOME.pw - 8 - p || y > HOME.ph - 8 - p || map.obstacles.some(o => o.r ? Math.hypot(x - o.x, y - o.y) < o.r + p : Math.abs(x - o.x) < o.w / 2 + p && Math.abs(y - o.y) < o.h / 2 + p); };
    // the nearest free spot to (x, y) — a quest's thing never lands inside a rock (searched in rings outwards)
    function freeSpot(blocked, x, y, pad) {
        if (!blocked(x, y, pad)) return { x, y };
        for (let d = 12; d < 400; d += 12) for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, nx = x + Math.cos(a) * d, ny = y + Math.sin(a) * d; if (!blocked(nx, ny, pad)) return { x: nx, y: ny }; }
        return { x, y };
    }

    /* 🔍 lost things (2026-12-12, the user: "make some parts where u need to create equipments in order to use… like those
       detective games, e.g. find this to help u with the next lvl"): three tools, each made at ⚒️ the smithy from three parts
       found about the four lands (🔍 your notebook — Quests › Clues — says where each lies); each tool opens one sealed place,
       and what's inside leads on: the 🕳️ dark cave (needs the 🏮 lantern) holds the grappling hook's rope, the 🧗 high ledge
       (the 🪝 hook) holds the last rune, the 🚪 rune door (the 🗝️ key) holds a treasure. Each pays once. */
    const TOOLS = {
        lantern: { name: "Miner's Lantern", icon: "🏮", parts: ["lampGlass", "lampWick", "lampOil"], fee: 50, opens: "darkCave" },
        grapple: { name: "Grappling Hook", icon: "🪝", parts: ["ironHook", "longRope", "leatherGrip"], fee: 100, opens: "highLedge" },
        runeKey: { name: "Rune Key", icon: "🗝️", parts: ["runeSun", "runeMoon", "runeStar"], fee: 150, opens: "runeDoor" }
    };
    // where a part lies: by a land's camp fire (by: "camp") or one of its bosses' lairs (by: the boss), `deg` round from it and
    // `out` past it (past the lair's edge) — or inside a sealed place (in)
    const PARTS = {
        lampGlass: { name: "Cracked lamp glass", icon: "🫙", tool: "lantern", land: "south", by: "camp", deg: 150, out: 150, line: "A lamp's glass, cracked but whole — someone dropped it running from the raiders." },
        lampWick: { name: "A lamp wick", icon: "🧵", tool: "lantern", land: "south", by: "impLord", deg: 200, out: 80, line: "A coil of wick, singed at one end. The imps like to steal anything that burns." },
        lampOil: { name: "A flask of lamp oil", icon: "🛢️", tool: "lantern", land: "west", by: "camp", deg: 60, out: 150, line: "A stoppered flask, still full. Smells like a miner's lamp." },
        ironHook: { name: "A bent iron hook", icon: "🔩", tool: "grapple", land: "west", by: "toadKing", deg: 300, out: 80, line: "An iron hook in the mud — a climber's, by the look of it." },
        longRope: { name: "A long rope", icon: "🪢", tool: "grapple", in: "darkCave", line: "Coiled on a ledge deep in the cave — a long, strong rope. Someone climbed out of here once." },
        leatherGrip: { name: "A leather grip", icon: "🧤", tool: "grapple", land: "east", by: "camp", deg: 120, out: 150, line: "A worn leather grip, half in the sand — made to wrap a hook's shaft." },
        runeSun: { name: "The sun rune", icon: "☀️", tool: "runeKey", land: "east", by: "harrak", deg: 240, out: 80, line: "A gold stone with a sun cut in it. It's warm to the touch." },
        runeMoon: { name: "The moon rune", icon: "🌙", tool: "runeKey", land: "north", by: "camp", deg: 330, out: 150, line: "A pale stone with a moon cut in it, cold as the snow it was under." },
        runeStar: { name: "The star rune", icon: "✴️", tool: "runeKey", in: "highLedge", line: "Up on the ledge, in an old nest: a stone with a star cut in it. The last rune." }
    };
    // the sealed places: where (as a part's), which tool opens one, what you see while it's shut, what's inside (a part, and a reward)
    const SEALED = {
        darkCave: { name: "The dark cave", icon: "🕳️", tool: "lantern", land: "west", by: "broodMother", deg: 150, out: 90, shut: "A cave mouth, pitch black inside — you can't see a step in. A light would do it.",
            opened: "Your lantern lights the cave: old bones, a miner's pick… and a rope coiled on a ledge.", holds: "longRope", pay: { gold: 250, xp: 150 } },
        highLedge: { name: "The high ledge", icon: "🧗", tool: "grapple", land: "east", by: "colossus", deg: 300, out: 90, shut: "A cliff, far too sheer to climb — but there's a ledge up there. Something to throw and hold on to…",
            opened: "The hook bites, and up you go. On the ledge: an old nest, and something glinting in it.", holds: "runeStar", pay: { gold: 400, xp: 250 } },
        runeDoor: { name: "The rune door", icon: "🚪", tool: "runeKey", land: "north", by: "frozenChampion", deg: 210, out: 90, shut: "A stone door in the ice with three holes cut in it: a sun, a moon, a star.",
            opened: "The three runes click in and the door grinds open: the Frost King's old treasure room.", pay: { gold: 700, xp: 400, gearFrom: "rare" } }
    };
    const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
    const compassOf = (dx, dy) => COMPASS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
    // where one of them lands on the world's map (map: worldMap's), off anything solid, out of every lair and in its own land
    function lostSpot(map, w) {
        const lm = w.by === "camp" ? map.camps.find(c => c.road === w.land) : map.lairs.find(l => l.boss === w.by); if (!lm) return null;
        const d = w.by === "camp" ? w.out : lm.r + w.out, a = (w.deg * Math.PI) / 180;
        const blocked = (x, y, pd) => worldBlocked(map, x, y, pd) || landAt(x, y) !== w.land || map.lairs.some(l => Math.hypot(x - l.x, y - l.y) < l.r + 40);
        const at = freeSpot(blocked, lm.x + Math.cos(a) * d, lm.y + Math.sin(a) * d, 14);
        return { x: at.x, y: at.y, road: w.land, by: w.by, dir: compassOf(at.x - lm.x, at.y - lm.y) };
    }
    // 🔍 the notebook's clue for where something lies (spot: lostSpot's)
    const clueText = (spot) => `${REGIONS[spot.road].icon} ${REGIONS[spot.road].name}: ${spot.dir} of ${spot.by === "camp" ? "the camp fire" : `${BOSSES[spot.by].name}'s lair`}`;
    // what you've found, made and opened (save.lost): only known ones, true or left out
    const cleanLost = (v) => { const o = v && typeof v === "object" ? v : {}, pick = (src, ok) => Object.fromEntries(Object.keys(ok).filter(k => src && typeof src === "object" && src[k] === true).map(k => [k, true]));
        return { found: pick(o.found, PARTS), made: pick(o.made, TOOLS), open: pick(o.open, SEALED) }; };
    // can this tool be made now? (all its parts found, not made yet)
    const toolReady = (lost, id) => !!TOOLS[id] && !lost.made[id] && TOOLS[id].parts.every(p => lost.found[p]);

    /* 📜 the stories. Story 1, "The Missing Warden": the roads open one after
       another (roadOpen); each boss leaves a clue (STORY[0].beats[road].after);
       the last road ends it. Lines: [icon, who, what they say]. */
    const STORY = [{
        id: 1, title: "The Missing Warden", city: "Hearthmoor", roads: ROADS,
        intro: [["👴", "Elder Bram", "Thank the stars you've come. Our Warden — Elda, who kept Hearthmoor safe — vanished the night the four roads fell."],
            ["👴", "Elder Bram", "Monsters hold every road out of the city now. Folk say the bone raiders on the south road took her cloak. Start there."],
            ["👴", "Elder Bram", "The town furnace, in the square's corner, fuses what you find — and you'll always come back to us whole. Go carefully."]],
        beats: {
            south: { goal: "🌾 Take the south road — Captain Rattlebones holds the Farmlands",
                after: [["🧥", "Elda's cloak", "Torn, but it's hers. A map is stitched into the lining — a path into the Spider Woods, west of the city."]] },
            west: { goal: "🕸️ Follow the map into the Spider Woods (the west road) — Ashira's nest",
                after: [["✉️", "A letter in the web", "\"If anyone finds this — I followed the raiders' master east, into the dunes. — E.\""]] },
            east: { goal: "🏜️ Head east to the Sunken Dunes — Kalidor",
                after: [["🏜️", "Kalidor", "\"Too late, little hero… the Frost King took her north, up to the peaks.\""], ["🎖️", "Elda's badge", "Her Warden's badge — still warm. The north road is open."]] },
            north: { goal: "❄️ Climb the Frost Peaks (the north road) — find Elda",
                after: [["🧊", "", "The ice around Shai-Khold's throne cracks — and someone steps out of it."], ["🛡️", "Warden Elda", "You came all this way… for me? Thank you. Let's go home."], ["👴", "Elder Bram", "Elda's home! Hearthmoor won't forget what you did."]] }
        },
        end: [["⛵", "Story 2 — coming soon", "A ship has sailed in from Saltmere, by the sea. Its captain says there are houses for sale there — and a mystery in the harbour…"]]
    }];
    // a road's open once the one before it's cleared (the first, from the start)
    const roadOpen = (cleared, road) => { const i = ROADS.indexOf(road); return i === 0 || (i > 0 && !!(cleared && cleared[ROADS[i - 1]])); };
    const nextRoad = (cleared) => ROADS.find(r => !(cleared && cleared[r])) || null;
    // is (x, y) inside something solid? (for the tests: every spot can be reached)
    const blockedAt = (map, x, y, pad) => x < 4 || y < 4 || x > WILDS.pw - 4 || y > WILDS.ph - 4 || map.obstacles.some(o => o.r ? Math.hypot(x - o.x, y - o.y) < o.r + (pad || 0) : Math.abs(x - o.x) < o.w / 2 + (pad || 0) && Math.abs(y - o.y) < o.h / 2 + (pad || 0));

    // (the story's own things — 2026-12 — aren't part of that old, retired list: it stays as it was)
    const FIND_SKIP = new Set(["golemCore", "greatTusk", "harbourSeal", "truthglassLens", "nightshade", "ashfordBulwark", "oathboundBlade", "towerMantle", "oathkeeperPlate", "nightveil", "tideTrident", "dawnLantern", "ysraLantern"]);
    const findPays = (id) => Object.prototype.hasOwnProperty.call(ITEMS, id) && FIND_RARITIES.includes(ITEMS[id].rarity) && !FIND_SKIP.has(id);
    return {
        ITEMS, FIND_TOKENS, FIND_RARITIES, findPays, mergeSaves, SAVE_MAX, whereFound, TRADE, BOSS_MATS, tradeBuy, tradePays, peddlerStock, collectorWants, rollBundle, GEAR_SLOTS, RECIPES, recipeFor, fuse, FUSE_PITY, failLoses, DEATH_KEEP, deathLoss, CHEST, MAT_DROPS, rollMats, BAG, stackOf, cleanBag, bagCount, bagAdd, bagTake, bagFull, bagMoveAll, gearStats,
        RARITY_ORDER, GEAR_RARITY, RARITY_SHIFT, BONUS_STATS, KILL_XP, isGear, rarityTier, rollRarity, gearRoll, gearEntry, gearAdd, HERO, heroNext, heroEntry, heroAdd, heroStats, heroXp, rarityBonus, rarityBoost, FUSE_MAX, fuseChance, afterFail, recipeToLearn,
        WILDS, ROADS, BANDS, REGIONS, zoneAt, regionMap, blockedAt, STORY, roadOpen, nextRoad, SELL, sellPrice,
        WORLD, LANDS, landAt, landDepth, worldZoneAt, inCorner, worldMap, worldBlocked, MEADOW, TOWN_ROAM, TOWN_GAP, TOWNSFOLK, ELDA_AT, townRoam, GATE_FOLK, LAND_DECOR,
        HOME, HOMES, HOUSES, ownedHouses, rentOf, homeOf, homeZoneAt, homeMap, homeBlocked, freeSpot, abilityAt, TOOLS, PARTS, SEALED, COMPASS, compassOf, lostSpot, clueText, cleanLost, toolReady,
        CLASSES, CLASS_IDS, ABILITIES, SKILL, SKILL_KEYS, skillPoints, cleanAlloc, pointsLeft,
        KEEP_ACH, KEEP_ACH_BY_ID, keepAchStats, keepAchTiers, keepAchClaimedOf, keepAchProgress, keepAchRewards, keepAchTotal, MAT_DESC, itemDesc, HOME_ROADS, HOLY, BLESSINGS, blessText, cleanHoly, SMITH, smithMakes, smithFee, HAGGLE, HAGGLE_LUCK, luckShare, haggleStart, haggleAsk, haggleTake, haggleFor, MARKET, marketRate, haggleBuyStart, haggleOffer, haggleBuyFor, marketStock, BOARD, boardShows, boardTakes, boardSlot, boardNext, boardQuests,
        hashString, rng, TIER, BASE, STATS_BY_SLOT, CAPS, STAT_INFO, tierOf, WEAPONS, FIND_WEAPONS, HELD_WEAPON, weaponFor, statsOf,
        ENEMIES, ELITE, PROPS, BOSSES, BOSS_ORDER, BOSS_POWER, bossTier, THEMES, GRID, LOOT, POTION_SAVE_SAFE, rollDrop, rollProp, rollBoss
    };
});
