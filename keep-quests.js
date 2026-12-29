/* keep-quests.js — 📜 The Keep's story (2026-12): every quest, and the rules for how they go. No drawing here —
   shared by the page (window.KeepQuests) and the tests.

   - Your class's story (`line`: mage · knight · assassin), one quest after another:
       Act 1 — 10 quests in your own home region (D.HOMES), ending on the road to Hearthmoor;
       Act 2 — 12 more of your own out in the four lands, 3 a land (a land's open once Story 1 reaches it);
       Act 3 — "The Hollow Crown" (line "all": the same for every class) once Elda's home.
   - Side quests (`giver`: someone who asks — talk to them), hidden ones (`hidden`: found by walking onto an odd
     spot), a weekly contract, and the monster codex (beat each kind 10 / 50 / 100 times).
   - Every quest pays something — mostly 🔶 shards, ⭐ XP, potions, plain gear; a few Epics at most, never a Legendary.
   - Steps (`do`): kill (beat N of `foe`) · bring (have N of `item` — handed over; `riddle`: make it in the furnace)
     · spots (walk onto each of `at`; `secs`: all before the time's up) · talk (to `npc`) · boss · free (break the
     cage at `at`, guarded) · defend (stay by `at` for `secs`) · deals (haggled at the market) · cast (your ability)
     · go (to a place).
   - Places (`at`): { h: 1, fx, fy } your home region · { land, fx, fy } a land (fy 1 by the town, 0 its far end) ·
     { town: 1, fx, fy } Hearthmoor's square · { meadow, fx (−1 … 1 across), fy (0 … 1 out from its gate) }.
   Progress lives in the save (save.quests): see clean(). */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory(require("./dungeon-core.js"));
    else root.KeepQuests = factory(root.DungeonCore);
})(typeof self !== "undefined" ? self : this, function (D) {
    "use strict";
    const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

    /* ---------------- steps, in short ---------------- */
    const kill = (foe, n, more) => ({ do: "kill", foe, n, ...(more || {}) });
    const bring = (item, n, more) => ({ do: "bring", item, n, ...(more || {}) });
    const spots = (at, label, icon, more) => ({ do: "spots", at, label, icon, n: at.length, ...(more || {}) });
    const talk = (npc, who) => ({ do: "talk", npc, who });
    const boss = (id, more) => ({ do: "boss", boss: id, ...(more || {}) });
    const free = (at, who, guards) => ({ do: "free", at, who, guards });
    const defend = (at, secs, foes, who) => ({ do: "defend", at, secs, foes, who });
    const deals = (n) => ({ do: "deals", n });
    const cast = (n) => ({ do: "cast", n });
    const go = (to) => ({ do: "go", to });
    const house = () => ({ do: "house" }); // (🏠 buy a house — any)
    const S2 = (fx, fy) => ({ home: "saltmere", fx, fy }); // (a place in ⛵ Saltmere)
    const P3 = (fx, fy) => ({ home: "paleIsles", fx, fy }); // (a place on 🏝️ the Pale Isles)
    const H = (fx, fy) => ({ h: 1, fx, fy }), L = (land, fx, fy) => ({ land, fx, fy }), T = (fx, fy) => ({ town: 1, fx, fy }), M = (meadow, fx, fy) => ({ meadow, fx, fy });

    // who talks in a quest's lines: [icon, name] — a line can also be [icon, who, text] (someone else)
    const ORREN = ["🧙", "Archmage Orren"], BERTRAM = ["🧔‍♂️", "Sir Bertram"], LORD = ["🤴", "Lord Aldric Ashford"], VESNA = ["🦊", "Vesna \"the Fox\""];
    const ORREN_L = ["✉️", "A letter from Orren"], ASHFORD_L = ["✉️", "A letter from Ashford Hold"], VESNA_L = ["✉️", "A note from Vesna"], BRAM = ["👴", "Elder Bram"];

    /* ================= 🔮 the Mage — "The Burnt Page" ================= */
    const MAGE = [
        { id: "m1", act: 1, title: "First Spark", giver: ORREN, ask: ["Every apprentice starts the same way: light the three rune lamps on the terraces.", "Walk up to each — your spark does the rest."],
            steps: [spots([H(0.3, 0.68), H(0.62, 0.64), H(0.8, 0.76)], "rune lamps", "🕯️")], done: ["Not a scorch mark on them. Well done — here, your robe."], reward: { gold: 20, xp: 20, gear: ["apprenticeRobe", "common"] } },
        { id: "m2", act: 1, title: "Bookworms", giver: ORREN, ask: ["Some of the library's tomes have chewed their way out and are biting students.", "Beat ten of them before they eat the poetry section."],
            steps: [kill("tome", 10)], done: ["Ten fewer biting books. Take this — the mana tonic recipe. Herb and mushroom, in the furnace."], reward: { xp: 40, items: { mpPot: 2 }, recipe: "mpPot" } },
        { id: "m3", act: 1, title: "Ink of the Isle", giver: ORREN, ask: ["I need revealing ink, and revealing ink needs glow moss.", "Bring me five — it grows on the terraces and in the crystal gardens."],
            steps: [bring("moss", 5)], done: ["Perfect. The ink's brewing."], reward: { gold: 40, items: { mpPot: 3 } } },
        { id: "m4", act: 1, title: "The Burnt Page", giver: ORREN, ask: ["The ink's ready. Come and see what the burnt page has to say."],
            steps: [talk("orren", "Archmage Orren")], done: [["📜", "The burnt page", "The ink creeps over the char… a map of a land far to the south, and a mark: a crown, hollow in the middle."], ["🧙", "Archmage Orren", "The rest of the Grimoire of Winter was stolen the night the Warden vanished. Whoever took it wears that crown. Grow stronger — you'll need to."]],
            reward: { xp: 40, pts: 1 } },
        { id: "m5", act: 1, title: "Wisp Hunt", giver: ORREN, ask: ["Storm wisps are drifting off the cliffs and zapping the students.", "Beat fifteen. Mind their sparks — they shoot from afar."],
            steps: [kill("wisp", 15)], done: ["The air's calmer already. Take this charm."], reward: { gold: 60, gear: ["emberCharm", "uncommon"] } },
        { id: "m6", act: 1, title: "The Truthglass", giver: ORREN, ask: ["To read the page's last line I need a Truthglass lens. I can't tell you how it's made — only this:",
            "\"Clear as the garden grows it, quick as the storm that sings — fuse the two, and what's hidden shows.\""],
            steps: [bring("truthglassLens", 1, { riddle: "Clear as the garden grows it, quick as the storm that sings — fuse the two, and what's hidden shows.", keep: true })], done: ["You worked it out! Keep the lens — you've earned it."], reward: { gold: 50, xp: 60 } },
        { id: "m7", act: 1, title: "The Lost Apprentice", giver: ORREN, ask: ["Kael went into the mist caves to find the page thief alone. He hasn't come back.", "Find him — and mind the golems."],
            steps: [free(H(0.22, 0.16), "Kael", ["golem", "wisp"]), talk("kael", "Kael")], done: [["🧑‍🎓", "Kael", "I had it handled. Mostly. Here — take my staff. I'm, er… grateful."]], reward: { xp: 60, gear: ["kaelStaff", "uncommon"] } },
        { id: "m8", act: 1, title: "Golem Garden", giver: ORREN, ask: ["The Crystal Golem has woken in the gardens and won't let anyone near.", "Put it back to sleep. Permanently."],
            steps: [boss("crystalGolem")], done: ["The gardens are ours again — and your Fireball burns hotter for it."], reward: { gold: 100, xp: 80, rank: 1 } },
        { id: "m9", act: 1, title: "The Sealed Door", giver: ORREN, ask: ["The thief went through the Sealed Door in the caves. Three rune keys open it — hidden about the spire."],
            steps: [spots([H(0.9, 0.5), H(0.12, 0.4), H(0.66, 0.2)], "rune keys", "🗝️")], done: ["The door's open — and look, a spark wisp's taken a liking to you. It'll fight beside you."], reward: { xp: 60, pet: "sparkWisp" } },
        { id: "m10", act: 1, title: "The Grimoire Thief", giver: ORREN, ask: ["Beyond the door: the Archivist Wraith, keeper of stolen books. It has the Grimoire.", "Beat it — then come and tell me."],
            steps: [boss("archivist"), talk("orren", "Archmage Orren"), go("hearthmoor")], stepSays: { 2: "🛣️ Take the road south to Hearthmoor (the bottom of the map)" },
            done: [["🧙", "Archmage Orren", "Only half the Grimoire — the rest went to Hearthmoor, with whoever wears the hollow crown. Go. Find the Warden, and you'll find them."], ["👴", "Elder Bram", "A Tower mage! Welcome to Hearthmoor — we need you."]],
            reward: { gold: 80, xp: 100, title: "Tower-Sworn" } },
        // Act 2 — the stolen pages, scattered across the four lands
        { id: "m11", act: 2, needs: { road: "south" }, title: "Pages in the Wheat", giver: ORREN_L, ask: ["\"The thief fled south through the farmlands. Pages blow off in the wind — find them.\""],
            steps: [spots([L("south", 0.2, 0.75), L("south", 0.75, 0.55), L("south", 0.4, 0.35)], "burnt pages", "📄")], done: ["Three pages, each with the hollow crown in the corner."], reward: { gold: 40, xp: 40 } },
        { id: "m12", act: 2, needs: { road: "south" }, title: "The Scarecrow's Stuffing", giver: ["🧑‍🌾", "Wren the Farmhand"], ask: ["Pages? The scarecrows are stuffed with them! Somebody's idea of a joke.", "Beat eight of them and see."],
            steps: [kill("scarecrow", 8)], done: ["Straw and spells everywhere. Take these — for your trouble."], reward: { xp: 50, items: { mpPot: 2 } } },
        { id: "m13", act: 2, needs: { road: "south" }, title: "Grubtooth's Hoard", giver: ORREN_L, ask: ["\"An imp lord hoards anything that glows — a page of the Grimoire would glow. Take it from him.\""],
            steps: [boss("impLord")], done: ["A page, singed but whole, in the hoard."], reward: { gold: 60, gear: ["emberStaff", "uncommon"] } },
        { id: "m14", act: 2, needs: { road: "west" }, title: "Webbed Words", giver: ["🏹", "Fenn the Ranger"], ask: ["The spiders have been eating paper. Your paper, I'd guess.", "Clear twenty of them and I'll show you what I found."],
            steps: [kill(["spider", "spiderling"], 20)], done: ["Fair's fair."], reward: { gold: 50, xp: 50 } },
        { id: "m15", act: 2, needs: { road: "west" }, title: "The Ranger's Find", giver: ["🏹", "Fenn the Ranger"], ask: ["I found a page in a web near my camp. Come and get it."],
            steps: [talk("scout:west", "Fenn the Ranger")], done: [["🏹", "Fenn the Ranger", "Here — it's got that crown on it again. And a name, half burnt: \"…ren\"."]], reward: { xp: 60, pts: 1 } },
        { id: "m16", act: 2, needs: { road: "west" }, title: "The Brood Mother's Nest", giver: ORREN_L, ask: ["\"The Brood Mother wraps her eggs in stolen pages. Charming. Get them back.\""],
            steps: [boss("broodMother")], done: ["Sticky, but readable. A storm owl's followed you out of the woods."], reward: { gold: 60, pet: "stormOwl" } },
        { id: "m17", act: 2, needs: { road: "east" }, title: "Sand-Buried Script", giver: ORREN_L, ask: ["\"Brother Pell copied the Grimoire before it was stolen. His notes were buried in the dunes.\""],
            steps: [spots([L("east", 0.25, 0.7), L("east", 0.7, 0.5), L("east", 0.5, 0.3)], "buried notes", "📜")], done: ["Pell's handwriting — and a warning: \"They took me to the ruins.\""], reward: { gold: 60, xp: 50 } },
        { id: "m18", act: 2, needs: { road: "east" }, title: "Brother Pell", giver: ORREN_L, ask: ["\"Pell's alive — held in the sunken ruins. Free him.\""],
            steps: [free(L("east", 0.3, 0.18), "Brother Pell", ["ironGuard", "sandWraith"])], done: [["🧑‍🦲", "Brother Pell", "Bless you. They wanted the last page's spell — the one that freezes. I wouldn't write it for them."]], reward: { xp: 70, gear: ["frostRing", "uncommon"] } },
        { id: "m19", act: 2, needs: { road: "east" }, title: "The Colossus' Key", giver: ["🧑‍🦲", "Brother Pell"], ask: ["The Iron Colossus guards the key to their strongbox. Break it."],
            steps: [boss("colossus")], done: ["The strongbox held a ledger of payments… all signed with the hollow crown."], reward: { gold: 80, title: "Page-Finder" } },
        { id: "m20", act: 2, needs: { road: "north" }, title: "Cold Ink", giver: ORREN_L, ask: ["\"The last page will be in the peaks. Frost crystals keep ink from freezing — bring four.\""],
            steps: [bring("frost", 4)], done: ["Ink that won't freeze. Now you can read in the cold."], reward: { gold: 60, items: { hpPot: 2 } } },
        { id: "m21", act: 2, needs: { road: "north" }, title: "The Frostwarden's Page", giver: ORREN_L, ask: ["\"The Frostwarden keeps a page under its ice. Melt it out of it.\""],
            steps: [boss("frostwarden")], done: ["The page — and your Fireball burns hotter still."], reward: { xp: 100, rank: 1 } },
        { id: "m22", act: 2, needs: { road: "north" }, title: "The Last Page", giver: ["🧝", "Ysolde the Climber"], ask: ["I saw your thief on the slopes — they dropped something. Come and see."],
            steps: [talk("scout:north", "Ysolde the Climber")], done: [["📜", "The last page", "The spell that froze the Warden — sealed with a hollow crown, and a name in full: Councillor Maren."]], reward: { gold: 80, gear: ["glacierStaff", "rare"] } }
    ];

    /* ================= 🛡️ the Knight — "Oath of House Ashford" ================= */
    const KNIGHT = [
        { id: "k1", act: 1, title: "The Practice Yard", giver: BERTRAM, ask: ["Your brother Garran could hold a shield wall against a charging bull. Show me yours.", "Raise your Shield Wall three times — the purple button, or Q."],
            steps: [cast(3)], done: ["Hm. Not bad. Wear the tabard with pride."], reward: { gold: 20, xp: 20, gear: ["squireTabard", "common"] } },
        { id: "k2", act: 1, title: "Wolves at the Fold", giver: ["👩‍🌾", "Farmer Milla"], ask: ["Wolves have been at the sheep every night this week.", "Beat twelve and the flock might sleep."],
            steps: [kill("wolf", 12)], done: ["Bless you! Here — a cloak from the pelts."], reward: { xp: 40, gear: ["wolfhideCloak", "uncommon"] } },
        { id: "k3", act: 1, title: "The Smith's Errand", giver: ["👩‍🏭", "Hanne the Smith"], ask: ["Every knight needs a proper sword. I need ore to make one.", "Five pieces — it lies about the river and the fort."],
            steps: [bring("ore", 5)], done: ["Good iron. Here's your sword."], reward: { gold: 40, gear: ["ironSword", "uncommon"] } },
        { id: "k4", act: 1, title: "Bandit Toll", giver: BERTRAM, ask: ["Bandits are charging a toll on our own bridge. Our bridge!", "Clear twelve of them."],
            steps: [kill(["bandit", "banditBow"], 12)], done: ["The bridge is free again. Ashford thanks you."], reward: { gold: 60, xp: 40 } },
        { id: "k5", act: 1, title: "The Broken Shield", giver: LORD, ask: ["Come to the hall. There's something you need to hear."],
            steps: [talk("lord", "Lord Aldric Ashford")], done: [["🤴", "Lord Aldric Ashford", "A squire brought this back — Garran's shield, split down the middle. He rode out with the Warden the night she vanished."], ["🤴", "Lord Aldric Ashford", "Bring him home. Or bring me the one who took him. Grow strong first."]],
            reward: { xp: 40, pts: 1 } },
        { id: "k6", act: 1, title: "Beacons", giver: BERTRAM, ask: ["The watchtower beacons have gone dark. Light all three — the hold must see danger coming."],
            steps: [spots([H(0.15, 0.55), H(0.85, 0.5), H(0.5, 0.32)], "watchtower beacons", "🔥")], done: ["The hills are lit. Your Shield Wall's stronger for the practice."], reward: { xp: 60, rank: 1 } },
        { id: "k7", act: 1, title: "The Captive Squire", giver: BERTRAM, ask: ["The bandits took Squire Tam to their camp by the fort. Get him out."],
            steps: [free(H(0.78, 0.2), "Squire Tam", ["bandit", "banditBow"]), talk("tam", "Squire Tam")], done: [["🧒", "Squire Tam", "They were going to sell me! Your father sent this for you — the Ashford Bulwark."]], reward: { xp: 60, gear: ["ashfordBulwark", "rare"] } },
        { id: "k8", act: 1, title: "The Boar King", giver: ["👩‍🌾", "Farmer Milla"], ask: ["Great Tusk, the Boar King, has flattened half my barley. He's in the west woods.", "Nobody's been brave enough. Are you?"],
            steps: [boss("greatTusk")], done: ["The Boar King, beaten! Oh — and that hound's been following you. Looks like he's yours now."], reward: { gold: 100, xp: 80, pet: "hound" } },
        { id: "k9", act: 1, title: "The Oathbound Blade", giver: BERTRAM, ask: ["Only an Oathbound Blade can cut what took your brother. The old verse goes:",
            "\"The steel you earned at the forge, and the pride the Boar King left behind.\""],
            steps: [bring("oathboundBlade", 1, { riddle: "The steel you earned at the forge, and the pride the Boar King left behind.", keep: true })], done: ["You made it. Your brother would be proud. Keep it close."], reward: { gold: 60, xp: 60 } },
        { id: "k10", act: 1, title: "Siege of the Border Fort", giver: LORD, ask: ["Captain Varn's raiders hold the border fort. They're the ones who ambushed Garran's squad.", "Take it back — then tell me what you find."],
            steps: [boss("varn"), talk("lord", "Lord Aldric Ashford"), go("hearthmoor")], stepSays: { 2: "🛣️ Take the road south to Hearthmoor (the bottom of the map)" },
            done: [["🤴", "Lord Aldric Ashford", "Varn was paid in coin stamped with a hollow crown. Garran's trail leads to Hearthmoor. Go — keep our oath."], ["👴", "Elder Bram", "An Ashford knight! Welcome to Hearthmoor — your brother rode with our Warden."]],
            reward: { gold: 80, xp: 100, title: "Oathkeeper" } },
        // Act 2 — the tokens of Garran's squad
        { id: "k11", act: 2, needs: { road: "south" }, title: "Bones of the Fallen", giver: ASHFORD_L, ask: ["\"The raiders in the farmlands wear what they took from Garran's squad. Take it back.\""],
            steps: [kill(["boneWarrior", "spearthrower"], 15)], done: ["A dented helm with the Ashford stag on it."], reward: { gold: 40, xp: 40 } },
        { id: "k12", act: 2, needs: { road: "south" }, title: "Sergeant Clatter's Shield", giver: ["💂", "Sergeant Bren"], ask: ["That bony sergeant in the orchard carries a shield with a stag on it.", "Yours, I'd guess."],
            steps: [boss("clatter")], done: ["Another Ashford shield. Garran's squad fought hard."], reward: { xp: 60, gear: ["ironPlate", "uncommon"] } },
        { id: "k13", act: 2, needs: { road: "south" }, title: "The First Token", giver: ASHFORD_L, ask: ["\"Each of Garran's squad carried a silver token. Find them — they'll tell us where he went.\""],
            steps: [spots([L("south", 0.8, 0.25)], "a squad token", "🎖️")], done: ["The first token, half buried by the raiders' camp."], reward: { xp: 60, pts: 1 } },
        { id: "k14", act: 2, needs: { road: "west" }, title: "Wolves of the Woods' Edge", giver: ["🏹", "Fenn the Ranger"], ask: ["Wolves dragged off something shiny. Beat twelve and we'll find it."],
            steps: [kill("wolf", 12)], done: ["Nothing yet — but their den's further in."], reward: { gold: 50, xp: 40 } },
        { id: "k15", act: 2, needs: { road: "west" }, title: "The Second Token", giver: ["🏹", "Fenn the Ranger"], ask: ["The wolves' den's in the webbed hollow. Your token'll be there."],
            steps: [spots([L("west", 0.25, 0.45)], "a squad token", "🎖️")], done: ["The second token. A falcon's taken an interest in you."], reward: { xp: 60, pet: "falcon" } },
        { id: "k16", act: 2, needs: { road: "west" }, title: "The Toad King's Belly", giver: ["🏹", "Fenn the Ranger"], ask: ["Old Wartjaw swallowed one of your squad's things, they say. Make him cough it up."],
            steps: [boss("toadKing")], done: ["A squad badge, slimy but whole. They went east, into the dunes."], reward: { gold: 60, xp: 60 } },
        { id: "k17", act: 2, needs: { road: "east" }, title: "Hired Blades", giver: ASHFORD_L, ask: ["\"The dunes are full of sellswords paid in crown coin. Thin them out.\""],
            steps: [kill(["axeThrower", "ironGuard"], 15)], done: ["Each one carried a crown coin."], reward: { gold: 60, xp: 50 } },
        { id: "k18", act: 2, needs: { road: "east" }, title: "The Third Token", giver: ["🧕", "Salma the Guide"], ask: ["An old knight's been caged in the ruins for months. Says he rode with your brother."],
            steps: [free(L("east", 0.65, 0.2), "Old Dunmore", ["scorpion", "ironGuard"])], done: [["👴", "Old Dunmore", "Garran's squire, I was. Here — the third token. Garran went north, with the Warden. Into the ice."]], reward: { xp: 70, gear: ["chainShirt", "rare"] } },
        { id: "k19", act: 2, needs: { road: "east" }, title: "Chieftain Harrak", giver: ["👴", "Old Dunmore"], ask: ["Harrak's axes cut our squad down. Make it right."],
            steps: [boss("harrak")], done: ["It's done. For the squad."], reward: { gold: 80, title: "Shieldbearer" } },
        { id: "k20", act: 2, needs: { road: "north" }, title: "Into the Cold", giver: ASHFORD_L, ask: ["\"The peaks will freeze a knight in his armour. Bring three ice shards — the smith can line your plate.\""],
            steps: [bring("iceShard", 3)], done: ["Your armour's lined against the cold."], reward: { gold: 60, items: { hpPot: 2 } } },
        { id: "k21", act: 2, needs: { road: "north" }, title: "The Frozen Champion", giver: ["🧝", "Ysolde the Climber"], ask: ["A champion in ice guards the high pass. Some say it was a knight, once."],
            steps: [boss("frozenChampion")], done: ["Not Garran — but your Shield Wall holds stronger still."], reward: { xp: 100, rank: 1 } },
        { id: "k22", act: 2, needs: { road: "north" }, title: "The Fourth Token", giver: ["🧝", "Ysolde the Climber"], ask: ["I saw something in the Frost King's hall. Come and hear it."],
            steps: [talk("scout:north", "Ysolde the Climber")], done: [["🧝", "Ysolde the Climber", "A knight in the ice, beside a woman in a Warden's cloak. And this token at his feet — with a note: \"Maren lied to us.\""]], reward: { gold: 80, gear: ["knightMail", "rare"] } }
    ];

    /* ================= 🗡️ the Assassin — "Shadows of the Quiet Hands" ================= */
    const ASSASSIN = [
        { id: "a1", act: 1, title: "Light Feet", giver: VESNA, ask: ["Three letters, three drops, one bell. Get them all there before it rings.", "Ninety seconds, from the first drop. Run."],
            steps: [spots([H(0.25, 0.7), H(0.72, 0.6), H(0.45, 0.5)], "letter drops", "📮", { secs: 90 })], done: ["Quick feet. Here — a cloak to keep you unseen."], reward: { gold: 20, xp: 20, gear: ["shadowCloak", "common"] } },
        { id: "a2", act: 1, title: "Canal Rats", giver: ["🧓", "Old Mags"], ask: ["Rats in my stock again, dearie. Twenty of them, at least.", "Clear them and I'll give you something useful."],
            steps: [kill("sewerRat", 20)], done: ["Lovely. A lockpick charm — every Quiet Hand needs one."], reward: { xp: 40, gear: ["lockpickCharm", "uncommon"] } },
        { id: "a3", act: 1, title: "Pockets Full", giver: VESNA, ask: ["Five purses were hidden about the city by a careless guild member. Find them before anyone else does."],
            steps: [spots([H(0.1, 0.62), H(0.88, 0.7), H(0.35, 0.42), H(0.68, 0.36), H(0.15, 0.28)], "hidden purses", "💰")], done: ["All five. You keep the guild's cut — just this once."], reward: { gold: 60, xp: 40 } },
        { id: "a4", act: 1, title: "Sewer Slimes", giver: ["🎣", "Fisher Joss"], ask: ["Slimes are clogging the canal locks. Beat fifteen before the whole quarter floods."],
            steps: [kill("ooze", 15)], done: ["Water's moving again. Take these — I fish them out all the time."], reward: { xp: 50, items: { hpPot: 2, mpPot: 1 } } },
        { id: "a5", act: 1, title: "The Debt", giver: VESNA, ask: ["Come to the hideout. It's time we talked about what you owe."],
            steps: [talk("vesna", "Vesna \"the Fox\"")], done: [["🦊", "Vesna \"the Fox\"", "The night the Warden vanished, someone opened every gate on the roads. Someone paid for it."], ["🦊", "Vesna \"the Fox\"", "Find out who, and your debt's paid. Sharpen up first."]],
            reward: { xp: 40, pts: 1 } },
        { id: "a6", act: 1, title: "Nightshade Draught", giver: VESNA, ask: ["I need a sleeping draught for a Red Lantern guard. The recipe's a guild secret — here's the rhyme:", "\"A rat's tail, and a toadstool's dream.\""],
            steps: [bring("nightshade", 1, { riddle: "A rat's tail, and a toadstool's dream.", keep: false })], done: ["Sweet dreams to the guard. Nicely made."], reward: { gold: 50, xp: 60 } },
        { id: "a7", act: 1, title: "The Rival Guild", giver: VESNA, ask: ["The Red Lanterns think this is their city. Remind ten of them it isn't."],
            steps: [kill(["thug", "lanternBow"], 10)], done: ["They'll think twice. Your Shadow Step's sharper for it."], reward: { xp: 60, rank: 1 } },
        { id: "a8", act: 1, title: "The Cocooned Informant", giver: VESNA, ask: ["Wren, my best ears, was taken into the sewers. Cut her free — then keep the slimes off her while she gets her breath."],
            steps: [free(H(0.75, 0.16), "Wren", ["ooze", "sewerRat"]), defend(H(0.75, 0.16), 45, ["ooze", "sewerRat"], "Wren"), talk("wren", "Wren")],
            done: [["👧", "Wren", "Thanks. I heard the Harbourmaster talking about a crown. Here — the guild's fangs. Vesna said they're yours now."]], reward: { xp: 60, gear: ["quietFangs", "uncommon"] } },
        { id: "a9", act: 1, title: "The Fence's Price", giver: ["🧓", "Old Mags"], ask: ["Information costs, dearie. Four pieces of red lantern glass and I'll tell you what I know."],
            steps: [bring("lanternGlass", 4)], done: ["The Harbourmaster takes crown coin. And that alley cat? She's chosen you."], reward: { xp: 60, pet: "alleyCat" } },
        { id: "a10", act: 1, title: "The Harbourmaster", giver: VESNA, ask: ["The Harbourmaster opened the city to whoever paid him. Take him down — then report to me."],
            steps: [boss("harbourmaster"), talk("vesna", "Vesna \"the Fox\""), go("hearthmoor")], stepSays: { 2: "🛣️ Take the road south to Hearthmoor (the bottom of the map)" },
            done: [["🦊", "Vesna \"the Fox\"", "His ledger points to Hearthmoor — to someone who wears a hollow crown. Follow the coin."], ["👴", "Elder Bram", "Murkwater's finest, in Hearthmoor? Well — we'll take all the help we can get."]],
            reward: { gold: 80, xp: 100, title: "Shadow of Murkwater" } },
        // Act 2 — following the smugglers' coin
        { id: "a11", act: 2, needs: { road: "south" }, title: "Rats in the Wheat", giver: VESNA_L, ask: ["\"Smugglers use the rat tunnels under the farms. Clear the rats and look for their trail.\""],
            steps: [kill("fieldRat", 25)], done: ["Fewer rats, and a tunnel full of crates."], reward: { gold: 40, xp: 40 } },
        { id: "a12", act: 2, needs: { road: "south" }, title: "The Smuggler's Note", giver: VESNA_L, ask: ["\"Somebody always drops something. Find it.\""],
            steps: [spots([L("south", 0.6, 0.6)], "a smuggler's note", "📜")], done: ["\"Deliver to the woods. Payment in crown coin.\""], reward: { xp: 60, pts: 1 } },
        { id: "a13", act: 2, needs: { road: "south" }, title: "The Farmhand Saw", giver: ["🧑‍🌾", "Wren the Farmhand"], ask: ["I saw a cart go by at night. Come to the camp and I'll tell you."],
            steps: [talk("scout:south", "Wren the Farmhand")], done: [["🧑‍🌾", "Wren the Farmhand", "Black cart, no lamps, heading west into the Spider Woods. Driver wore a ring — a crown with nothing in the middle."]], reward: { gold: 40, gear: ["fangDagger", "uncommon"] } },
        { id: "a14", act: 2, needs: { road: "west" }, title: "Poison Trade", giver: VESNA_L, ask: ["\"The smugglers buy venom by the sack. Bring me four sacs — I want to know who's selling.\""],
            steps: [bring("venomSac", 4)], done: ["Fresh. Somebody's farming those spiders."], reward: { gold: 50, xp: 40 } },
        { id: "a15", act: 2, needs: { road: "west" }, title: "The Cocooned Courier", giver: ["🏹", "Fenn the Ranger"], ask: ["The spiders caught a courier in the hollow. Cut him loose — he might talk."],
            steps: [free(L("west", 0.7, 0.4), "the courier", ["spider", "spiderling"])], done: [["🧔", "The courier", "I just carry the coin! East, to the dunes. That's all I know. That raven's been following me — have it."]], reward: { xp: 70, pet: "raven" } },
        { id: "a16", act: 2, needs: { road: "west" }, title: "The Brood Mother's Payment", giver: VESNA_L, ask: ["\"The Brood Mother's nest is full of coin. Someone pays the spiders to guard the road.\""],
            steps: [boss("broodMother")], done: ["Crown coin, sticky with web."], reward: { gold: 60, xp: 60 } },
        { id: "a17", act: 2, needs: { road: "east" }, title: "Following the Coin", giver: VESNA_L, ask: ["\"Three caches in the dunes. Empty them.\""],
            steps: [spots([L("east", 0.15, 0.6), L("east", 0.85, 0.45), L("east", 0.4, 0.25)], "smugglers' caches", "💰")], done: ["Gold, gems — and a seal: the hollow crown."], reward: { gold: 70, xp: 50 } },
        { id: "a18", act: 2, needs: { road: "east" }, title: "Paid Blades", giver: ["🧕", "Salma the Guide"], ask: ["Sellswords in crown pay roam the flats. Fifteen fewer would make my job easier."],
            steps: [kill(["axeThrower", "sandWraith", "scorpion"], 15)], done: ["Thank you. Go carefully."], reward: { xp: 60, title: "Coin-Tracker" } },
        { id: "a19", act: 2, needs: { road: "east" }, title: "The Iron Colossus", giver: VESNA_L, ask: ["\"The Colossus guards the smugglers' strongroom. Break it.\""],
            steps: [boss("colossus")], done: ["The strongroom's ledger: every payment signed by a councillor of Hearthmoor."], reward: { gold: 80, gear: ["venomBow", "uncommon"] } },
        { id: "a20", act: 2, needs: { road: "north" }, title: "Cold Trail", giver: ["🧔", "Old Harl"], ask: ["A councillor's carriage went up the north road a while back. Come and I'll tell you more."],
            steps: [talk("guard:north", "Old Harl")], done: [["🧔", "Old Harl", "Grey robes, a hood, and guards in black iron. Went up toward the Frost King's hall."]], reward: { gold: 40, xp: 60 } },
        { id: "a21", act: 2, needs: { road: "north" }, title: "Frost Bats in the Pass", giver: VESNA_L, ask: ["\"Bats nest in the pass. Clear twenty and the way's yours.\""],
            steps: [kill("frostBat", 20)], done: ["The pass is clear — and your Shadow Step sharper still."], reward: { xp: 100, rank: 1 } },
        { id: "a22", act: 2, needs: { road: "north" }, title: "The Frostwarden's Purse", giver: VESNA_L, ask: ["\"The Frostwarden carries the last payment. Take it.\""],
            steps: [boss("frostwarden")], done: [["🪙", "The last coin", "Stamped with the hollow crown — and on the back, scratched in: \"For Maren, from the Frost King.\""]], reward: { gold: 80, gear: ["fangDagger", "rare"] } }
    ];

    /* ================= 👑 Act 3 — "The Hollow Crown" (every class) ================= */
    const CROWN = [
        { id: "h1", act: 3, needs: { cleared: "north" }, title: "Three Clues", giver: BRAM, ask: ["You've a clue, and so did Elda. Come and talk — I think they're the same."],
            steps: [talk("elder", "Elder Bram")], done: [["👴", "Elder Bram", "A hollow crown. Elda found it scratched on the gates the night they opened. Someone in this town let the monsters in."]], reward: { gold: 50, xp: 60 } },
        { id: "h2", act: 3, needs: { cleared: "north" }, title: "Questioning the Town", giver: BRAM, ask: ["The traders see everyone come and go. Ask Pip, Mara and Old Tom what they know."],
            steps: [talk("peddler", "Pip the Peddler"), talk("collector", "Mara the Collector"), talk("tinker", "Old Tom")], done: [["🔧", "Old Tom", "Councillor Maren bought a lot of rope and lantern oil the week before. Odd, for a councillor."]], reward: { xp: 60, items: { hpPot: 2 } } },
        { id: "h3", act: 3, needs: { cleared: "north" }, title: "The Councillor's Ledger", giver: BRAM, ask: ["Maren's ledger went missing from the council hall — the raiders' camp, Tom thinks. Find it."],
            steps: [spots([L("south", 0.5, 0.12)], "Maren's ledger", "📒")], done: ["Pages of payments: to the raiders, the spiders' keepers, the sellswords — and the Frost King."], reward: { gold: 60, xp: 60 } },
        { id: "h4", act: 3, needs: { cleared: "north" }, title: "Break into the Vault", giver: BRAM, ask: ["The council vault has three locks. The guard changes in ninety seconds. Open all three before he's back."],
            steps: [spots([T(0.1, 0.35), T(0.9, 0.35), T(0.5, 0.9)], "vault locks", "🔒", { secs: 90 })], done: ["Inside: a hollow iron crown on a cushion, and the rest of the Grimoire of Winter."], reward: { xp: 80, pts: 1 } },
        { id: "h5", act: 3, needs: { cleared: "north" }, title: "The Crown's Hired Blades", giver: BRAM, ask: ["Maren knows we know. Her hired blades are gathering in the dunes. Break them up — twenty."],
            steps: [kill(["ironGuard", "axeThrower", "sandWraith"], 20)], done: ["They're scattering. Good."], reward: { gold: 80, xp: 60 } },
        { id: "h6", act: 3, needs: { cleared: "north" }, title: "Night at the North Gate", giver: ["🛡️", "Warden Elda"], ask: ["They're coming for the north gate tonight. Hold it with me — a minute, no more."],
            steps: [defend(M("north", 0.25, 0.3), 60, ["wolf", "frostBat", "iceGuardian"], "the north gate")], done: ["The gate held. Thank you — again."], reward: { xp: 80, gear: ["silkCloak", "rare"] } },
        { id: "h7", act: 3, needs: { cleared: "north" }, title: "The Witness", giver: ["🛡️", "Warden Elda"], ask: ["Corin, my aide, saw Maren open the gates. She hid him in the Spider Woods — in a cage."],
            steps: [free(L("west", 0.5, 0.2), "Corin", ["spider", "axeThrower"])], done: [["🧑", "Corin", "I saw her. Councillor Maren, with the hollow crown, opening every gate. I'll say it to the whole town."]], reward: { gold: 60, xp: 60 } },
        { id: "h8", act: 3, needs: { cleared: "north" }, title: "The Trial", giver: BRAM, ask: ["Corin's ready. Come to me — we'll bring it before the town."],
            steps: [talk("elder", "Elder Bram")], done: [["👴", "Elder Bram", "Councillor Maren — you stand accused of opening the roads to the monsters…"], ["👑", "Councillor Maren", "Accused? I'm the only one who saw this town was weak. The Frost King paid well. And I'm not staying for your trial."], ["👴", "Elder Bram", "She's gone — north, past the gate! After her!"]],
            reward: { xp: 150 } },
        { id: "h9", act: 3, needs: { cleared: "north" }, title: "The Hollow Knight", giver: ["🛡️", "Warden Elda"], ask: ["Maren's champion, the Hollow Knight, holds the pine slopes so she can get away. Break through."],
            steps: [boss("hollowKnight", { at: L("north", 0.5, 0.72), mult: 2 })], done: ["Its armour was empty — just a hollow crown inside."], reward: { gold: 100, xp: 100 } },
        { id: "h10", act: 3, needs: { cleared: "north" }, title: "The Hollow Crown", giver: ["🛡️", "Warden Elda"], ask: ["Maren's in the meadow by the north gate, waiting for a ship's boat on the river. End this."],
            steps: [boss("maren", { at: M("north", -0.45, 0.55), mult: 2.2 })], done: [["👑", "Councillor Maren", "You've won nothing! The crown has other heads…"], ["⛵", "", "A boat slips away down the river — Maren in it, laughing. Its sail: the colours of Saltmere."], ["🛡️", "Warden Elda", "Saltmere, then. We'll follow her. But tonight — Hearthmoor celebrates you."]],
            reward: { gold: 150, xp: 150, title: "Crownbreaker", classGear: { mage: ["towerMantle", "epic"], knight: ["oathkeeperPlate", "epic"], assassin: ["nightveil", "epic"] } } }
    ];

    /* ================= ⛵ Story 2 — "The Drowned Crown" (every class; after The Hollow Crown) =================
       Maren fled down the river to Saltmere, a harbour town by the sea. Its council's in her pocket; her fleet hides on
       the Drowned Coast. 12 quests — sail there (⛵ from the coach yard), and end it. */
    const ELDA = ["💂‍♀️", "Warden Elda"], INES = ["🧑‍✈️", "Portmaster Ines"], TOBIN = ["🧔", "Tobin the Lighthouse Keeper"];
    const STORY2 = [
        { id: "s1", act: 4, title: "A Ship to Saltmere", giver: ELDA, ask: ["Maren's boat went down the river to the sea — to Saltmere. A ship sails from the coach yard.", "Come with me. We finish this."],
            steps: [go("saltmere")], stepSays: { 0: "⛵ Sail to Saltmere — the ship's at 🐴 the coach yard in Hearthmoor" }, done: ["Saltmere. Smells of salt — and secrets."], reward: { gold: 40, xp: 60 } },
        { id: "s2", act: 4, title: "The Portmaster", giver: ELDA, ask: ["The portmaster will know who's come and gone. Find Ines on the quay."],
            steps: [talk("ines", "Portmaster Ines")], done: [["🧑‍✈️", "Portmaster Ines", "Warden Elda! The council swears there's no trouble here. The council's lying — a fleet with no flags hides out on the Drowned Coast."]], reward: { xp: 60 } },
        { id: "s3", act: 4, title: "Crabs on the Quay", giver: INES, ask: ["First things first — the rock crabs have taken over my quay. Twelve of them, at least."],
            steps: [kill("crab", 12)], done: ["My quay's my own again. Thank you."], reward: { gold: 50, xp: 50 } },
        { id: "s4", act: 4, title: "Harbour Whispers", giver: INES, ask: ["Three notices with a hollow crown on them are nailed about the harbour. Tear them down before folk get ideas."],
            steps: [spots([S2(0.12, 0.7), S2(0.45, 0.64), S2(0.85, 0.72)], "Hollow Crown notices", "📜")], done: ["\"The Crown pays well. Ask at the wreck.\" — so that's where they meet."], reward: { xp: 60, items: { hpPot: 2 } } },
        { id: "s5", act: 4, title: "The Drowned Sailors", giver: INES, ask: ["Sailors who went down with Maren's sunk ships walk the coast at night. Fifteen of them, give them rest."],
            steps: [kill("drowned", 15)], done: ["They wore crowns stitched on their sleeves. Every one."], reward: { gold: 60, xp: 60 } },
        { id: "s6", act: 4, title: "The Lighthouse Dark", giver: TOBIN, ask: ["The lighthouse went dark the night the fleet came. Light it again and we'll see what's out there."],
            steps: [talk("tobin", "Tobin the Lighthouse Keeper"), spots([S2(0.9, 0.32)], "the lighthouse lamp", "🔥")], stepSays: { 0: "💬 Talk to Tobin on the quay" }, done: ["Light across the water — and there, by the rocks: the Tidecaller, calling up the drowned."], reward: { xp: 80, pts: 1 } },
        { id: "s7", act: 4, title: "The Tidecaller", giver: TOBIN, ask: ["The Tidecaller raises the drowned for Maren. Put it down."],
            steps: [boss("tidecaller")], done: ["The sea's quiet. And look — an otter's taken a shine to you."], reward: { gold: 100, pet: "seaOtter" } },
        { id: "s8", act: 4, title: "Pearls for the Council", giver: INES, ask: ["The council takes its bribes in pearls. Bring me three — we'll use them as bait for whoever comes to collect."],
            steps: [bring("seaPearl", 3)], done: ["The bait's set. The one who comes for it… wears Maren's colours."], reward: { xp: 100 } },
        { id: "s9", act: 4, title: "The Wreckers' Cages", giver: INES, ask: ["The wreckers caged three fishermen in the sea caves. Get them out."],
            steps: [free(S2(0.3, 0.33), "the fishermen", ["wrecker", "drowned"])], done: [["🧑‍🌾", "A fisherman", "Captain Morrow runs the wreck. Maren's aboard it — we heard her."]], reward: { xp: 80, gear: ["shellArmour", "uncommon"] } },
        { id: "s10", act: 4, title: "Captain Morrow", giver: ELDA, ask: ["Morrow holds the wreck for Maren. Break through him."],
            steps: [boss("morrow")], done: ["Morrow's down. Maren ran — deeper, into the caves, to the thing she's been feeding."], reward: { gold: 120, xp: 100 } },
        { id: "s11", act: 4, title: "The Maw of the Deep", giver: ELDA, ask: ["The Maw of the Deep — Maren's last guard. Whatever it is, it ends tonight."],
            steps: [boss("maw")], done: ["The Maw sinks back into the dark. Maren's alone now."], reward: { gold: 100, xp: 150 } },
        { id: "s12", act: 4, title: "The Drowned Crown", giver: ELDA, ask: ["Maren's on the quay — trapped, with nowhere left to run. Come."],
            steps: [talk("elda", "Warden Elda")], stepSays: { 0: "💬 Meet Elda on Saltmere's quay" },
            done: [["👑", "Councillor Maren", "You think it ends with me? The Frost King served someone too — the Pale King, across the sea. He'll come."], ["💂‍♀️", "Warden Elda", "Then that's where we go next. But not tonight. Tonight, Maren goes in chains — and Saltmere sleeps easy."]],
            reward: { gold: 150, xp: 150, gear: ["tideTrident", "rare"], title: "Saviour of Saltmere" } }
    ];

    /* ================= 🏝️ Story 3 — "The Pale King" (every class; after The Drowned Crown) =================
       Maren named him: the Pale King, across the sea — who made the Frost King and the Hollow Crown, and drinks the warmth out
       of the world. Captain Rook's ship sails from the end of Saltmere's pier to his islands. 12 quests — and the end of the
       Hollow Crown. */
    const YSRA = ["🧝‍♀️", "Sister Ysra"], ROOK = ["🧑‍✈️", "Captain Rook"];
    const STORY3 = [
        { id: "p1", act: 5, title: "Across the Sea", giver: ELDA, ask: ["Maren named him: the Pale King, across the sea. He made the Frost King — and the Hollow Crown.", "Captain Rook's ship waits at the end of Saltmere's pier. We sail at dawn."],
            steps: [go("paleIsles")], stepSays: { 0: "⛵ Sail to the Pale Isles — Captain Rook's ship, at the end of Saltmere's pier" }, done: ["Mist, white stone, and not a bird singing. The Pale Isles."], reward: { gold: 40, xp: 80 } },
        { id: "p2", act: 5, title: "The Last Lantern", giver: ROOK, ask: ["There's one light left on these isles — the lantern chapel, up from the landing. A Sister keeps it. Talk to her."],
            steps: [talk("ysra", "Sister Ysra")], done: [["🧝‍♀️", "Sister Ysra", "You came from the warm lands? Then hear me: the Pale King drinks the warmth out of the world. Every isle he touches turns to white stone — and its people to his thralls."]], reward: { xp: 80 } },
        { id: "p3", act: 5, title: "Thralls on the Shore", giver: YSRA, ask: ["My people walk the shore with empty eyes. They're his now — give them rest. Fifteen."],
            steps: [kill("paleThrall", 15)], done: ["They went quiet. Some of them smiled, at the end."], reward: { gold: 50, xp: 70 } },
        { id: "p4", act: 5, title: "Rekindle the Beacons", giver: YSRA, ask: ["Three beacons once ringed this isle. Light them, and his mist will thin."],
            steps: [spots([P3(0.14, 0.62), P3(0.5, 0.56), P3(0.86, 0.64)], "old beacons", "🔥")], done: ["The mist pulls back from the shore — and out on the water, a black boat: the Bone Ferryman, rowing the dead to the King."], reward: { xp: 80, items: { hpPot: 2 } } },
        { id: "p5", act: 5, title: "Bone Hounds", giver: ROOK, ask: ["Bone hounds are sniffing round my ship. Twelve of them. My crew won't land till they're gone."],
            steps: [kill("boneHound", 12)], done: ["My crew will land now. We're with you."], reward: { gold: 50, xp: 70 } },
        { id: "p6", act: 5, title: "The Bone Ferryman", giver: YSRA, ask: ["The Ferryman carries every soul he takes across to the King's keep. Stop him, and the King starves a little."],
            steps: [boss("ferryman")], done: ["His oar breaks — and a little lantern moth creeps out of his lamp and won't leave you."], reward: { gold: 100, pet: "lanternMoth" } },
        { id: "p7", act: 5, title: "A Light That Sees", giver: YSRA, ask: ["Past the gardens the mist's too thick for any lamp. I need a dawn lantern — and only a furnace can make one. All I know is the old rhyme:",
            "\"A tear the drowned sea keeps, a veil from one that never sleeps — fuse the two, and dawn will come.\""],
            steps: [bring("dawnLantern", 1, { riddle: "A tear the drowned sea keeps, a veil from one that never sleeps — fuse the two, and dawn will come.", keep: true })], done: ["Dawn in a glass! Keep it — you'll carry it in."], reward: { gold: 50, xp: 100 } },
        { id: "p8", act: 5, title: "The Marble Garden", giver: YSRA, ask: ["His sentinels keep my Sisters in cages in the marble garden. Break the cages."],
            steps: [free(P3(0.62, 0.36), "Ysra's Sisters", ["marbleSentinel", "mistWraith"])], done: [["👵", "A freed Sister", "The Mistmother breathes the mist. While she lives, the King's keep stays hidden."]], reward: { xp: 90, gear: ["boneMail", "uncommon"] } },
        { id: "p9", act: 5, title: "The Mistmother", giver: ELDA, ask: ["The Mistmother hides the King's keep. With your lantern we can find her. End her."],
            steps: [boss("mistmother")], done: ["The mist tears open like a curtain. There — a causeway of white stone, and the King's keep at the end of it, with a giant at its gate."], reward: { gold: 100, xp: 120 } },
        { id: "p10", act: 5, title: "Hold the Causeway", giver: ROOK, ask: ["My crew's laying planks over the broken causeway. Keep the King's archers off them till it's done."],
            steps: [defend(P3(0.42, 0.3), 45, ["paleArcher", "boneHound"], "Rook's crew")], done: ["The planks are down. Only the Colossus stands between us and the keep."], reward: { gold: 60, xp: 100 } },
        { id: "p11", act: 5, title: "The Marble Colossus", giver: ELDA, ask: ["The Colossus guards the King's gate. Bring it down."],
            steps: [boss("marbleColossus")], done: ["It falls in a hundred white pieces. The gate stands open."], reward: { gold: 100, xp: 150 } },
        { id: "p12", act: 5, title: "The Pale King", giver: ELDA, ask: ["This is where it ends — the head the Hollow Crown was made for. Ysra's coming with her lantern. So am I."],
            steps: [boss("paleKing")],
            done: [["☠️", "The Pale King", "Warmth always fades, little hero. I only hurried it along…"], ["🧝‍♀️", "Sister Ysra", "Not tonight. Look — the stone's turning back to grass."], ["💂‍♀️", "Warden Elda", "The Frost King, Maren, and now him. The Hollow Crown is broken — for good. Let's go home."]],
            reward: { gold: 150, xp: 200, gear: ["ysraLantern", "rare"], title: "The Last Light" } }
    ];

    /* ================= ❗ side quests (talk to whoever asks — each has a few, one after another) ================= */
    const SIDE_GIVERS = {
        // in the home regions (their npcs)
        bertie: { home: "saltmere" }, morag: { home: "saltmere" }, harl: { home: "paleIsles" }, wenna: { home: "paleIsles" },
        mirelle: { home: "aurelspire" }, tomas: { home: "aurelspire" }, hanne: { home: "ashford" }, milla: { home: "ashford" }, mags: { home: "murkwater" }, joss: { home: "murkwater" },
        // at each land's camp (the page stands them there)
        odo: { land: "south", icon: "👨‍🌾", name: "Farmer Odo", says: ["Always something going wrong on the farm.", "You look like you can swing a sword."] },
        nell: { land: "west", icon: "🧝‍♀️", name: "Herbalist Nell", says: ["The woods give, if you know where to look.", "Mind the webs."] },
        qasim: { land: "east", icon: "🧳", name: "Trader Qasim", says: ["The dunes eat caravans whole.", "Everything has a price — even help."] },
        brynja: { land: "north", icon: "🏹", name: "Hunter Brynja", says: ["The cold keeps you honest.", "Watch the sky — the bats come in flocks."] }
    };
    const side = (id, giver, title, ask, steps, done, reward) => ({ id, act: "side", giver: [SIDE_GIVERS[giver].icon || "", SIDE_GIVERS[giver].name || ""], by: giver, title, ask: [ask], steps, done: [done], reward });
    const SIDES = [
        side("as1", "mirelle", "Overdue Books", "Eight tomes are long overdue and very bitey. Bring them back — beaten.", [kill("tome", 8)], "Thank you. Shh.", { gold: 25 }),
        side("as2", "mirelle", "The Lost Spellbook", "A spellbook flapped off into the mist caves. Find it?", [spots([H(0.85, 0.18)], "the lost spellbook", "📕")], "It's only singed a little. Here.", { gold: 30, items: { mpPot: 1 } }),
        side("as3", "tomas", "Crystal Pruning", "Four crystal shards from the gardens, if you please — I need cuttings.", [bring("crystalShard", 4)], "Lovely cuttings.", { gold: 35 }),
        side("as4", "tomas", "Moss for the Beds", "Three glow moss for the new beds?", [bring("moss", 3)], "They'll glow by spring.", { items: { hpPot: 2 } }),
        side("as5", "tomas", "Whiskers", "My cat Whiskers chased a wisp up to the gardens. Find her?", [spots([H(0.62, 0.48)], "Whiskers the cat", "🐈")], "Whiskers! Thank you.", { gold: 20, xp: 20 }),
        side("ks1", "hanne", "Leather for the Forge", "Four pieces of leather — I'm out of grips.", [bring("leather", 4)], "Good hides.", { gold: 30 }),
        side("ks2", "hanne", "Tusks for the Hall", "Three boar tusks for the great hall's horns.", [bring("boarTusk", 3)], "His lordship will be pleased.", { gold: 35 }),
        side("ks3", "milla", "Boars in the Barley", "Eight boars in the barley. Eight!", [kill("boar", 8)], "My barley thanks you.", { items: { hpPot: 2 } }),
        side("ks4", "milla", "The Lost Lamb", "A lamb wandered off toward the river. Find her?", [spots([H(0.3, 0.45)], "the lost lamb", "🐑")], "There she is!", { gold: 20, xp: 20 }),
        side("ks5", "milla", "Bandit Bounty", "Six bandit archers shoot at my cows. Make them stop.", [kill("banditBow", 6)], "The cows are grateful. So am I.", { gold: 40 }),
        side("ss1", "mags", "Fresh Glass", "Three pieces of red lantern glass, dearie. They sell.", [bring("lanternGlass", 3)], "Shiny.", { gold: 35 }),
        side("ss2", "mags", "Rat Tails, Fresh", "Six rat tails. Don't ask what for.", [bring("ratTail", 6)], "Perfect. Don't ask.", { gold: 25 }),
        side("ss3", "joss", "Nets in the Canal", "Three of my nets are torn loose in the canals. Fetch them?", [spots([H(0.2, 0.55), H(0.55, 0.62), H(0.82, 0.4)], "torn nets", "🕸️")], "Nets! I can fish again.", { gold: 30 }),
        side("ss4", "joss", "Slime in the Locks", "Ten slimes in the locks. Again.", [kill("ooze", 10)], "Flowing nicely.", { items: { hpPot: 2 } }),
        side("ss5", "joss", "Joss's Lucky Hook", "My lucky hook's down in the sewers. Somewhere.", [spots([H(0.3, 0.12)], "the lucky hook", "🪝")], "My hook! Here, for your trouble.", { gold: 30, xp: 20 }),
        // ⛵ Saltmere's (2026-12-06)
        side("ts1", "bertie", "A Roof of Your Own", "A house of your own — sleep free, and it pays rent every day! Buy any of them and I'll throw in a housewarming gift.", [house()], "Welcome home! Here — for the mantelpiece.", { gold: 40, items: { hpPot: 2 } }),
        side("ts2", "morag", "Fish for Supper", "Eight rock crabs, dearie — they've been at my nets.", [kill("crab", 8)], "Crab supper for everyone!", { gold: 30, items: { hpPot: 1 } }),
        side("ts3", "morag", "Gull Trouble", "Ten thieving gulls. Ten! They take my fish right out of the basket.", [kill("gull", 10)], "Peace and quiet at last.", { gold: 35 }),
        // 🏝️ the Pale Isles' (2026-12-11)
        side("ps1", "harl", "Planks and Pitch", "My boats need bone dust for the pitch — don't ask. Six of it.", [bring("boneDust", 6)], "Good thick pitch. Here.", { gold: 40 }),
        side("ps2", "wenna", "Wenna's Ring", "My wedding ring's out in the marble garden, by the old well.", [spots([P3(0.78, 0.5)], "Wenna's ring", "💍")], "Forty years I've worn it. Thank you, dear.", { gold: 35, items: { hpPot: 1 } }),
        side("ps3", "wenna", "Wraiths at the Window", "Eight mist wraiths moan at my window every night.", [kill("mistWraith", 8)], "I'll sleep tonight.", { gold: 40, items: { mpPot: 1 } }),
        side("ls1", "odo", "Rats Everywhere", "Fifteen rats in the grain store.", [kill("fieldRat", 15)], "The grain's safe.", { gold: 25 }),
        side("ls2", "odo", "Flowers for the Festival", "Five wild flowers for the harvest festival?", [bring("flower", 5)], "Beautiful.", { items: { hpPot: 1 }, xp: 20 }),
        side("ls3", "odo", "Odo's Pitchfork", "I left my pitchfork in the orchard. Daft of me.", [spots([L("south", 0.3, 0.5)], "Odo's pitchfork", "🔱")], "Thank you kindly.", { gold: 20 }),
        side("ls4", "odo", "Scarecrow Trouble", "Six of the scarecrows have gone walking again.", [kill("scarecrow", 6)], "Stay put, you lot!", { gold: 30 }),
        side("ls5", "odo", "Bounty: Sergeant Clatter", "There's a bounty on Sergeant Clatter.", [boss("clatter")], "Here's the bounty.", { gold: 60 }),
        side("lw1", "nell", "Mushroom Picking", "Five glow mushrooms for my brews.", [bring("shroom", 5)], "Thank you, dear.", { items: { mpPot: 2 } }),
        side("lw2", "nell", "Wolves at the Path", "Ten wolves hunt the path to my hut.", [kill("wolf", 10)], "I can walk home safe.", { gold: 30 }),
        side("lw3", "nell", "Nell's Basket", "My herb basket's somewhere in the hollow.", [spots([L("west", 0.8, 0.6)], "Nell's basket", "🧺")], "Not a herb lost!", { gold: 25 }),
        side("lw4", "nell", "Moss for Lanterns", "Four glow moss for the woods' lanterns.", [bring("moss", 4)], "They'll glow all winter.", { gold: 35 }),
        side("lw5", "nell", "Bounty: Old Wartjaw", "Old Wartjaw ate my goat.", [boss("toadKing")], "Rest well, goat.", { gold: 60 }),
        side("le1", "qasim", "Cactus Water", "Six cactus flesh — the caravans are thirsty.", [bring("cactus", 6)], "Water for a week.", { gold: 25 }),
        side("le2", "qasim", "Scorpion Season", "Ten scorpions under the trading post.", [kill("scorpion", 10)], "Business can resume.", { gold: 35 }),
        side("le3", "qasim", "The Lost Caravan", "Two crates of mine fell off a camel. Somewhere.", [spots([L("east", 0.2, 0.5), L("east", 0.8, 0.7)], "lost crates", "📦")], "My crates! Here's your cut.", { gold: 40 }),
        side("le4", "qasim", "Wraiths on the Road", "Eight sand wraiths shoot at my caravans.", [kill("sandWraith", 8)], "Safe roads.", { items: { hpPot: 2 } }),
        side("le5", "qasim", "Bounty: Chieftain Harrak", "Harrak robs every caravan that passes.", [boss("harrak")], "Business, at last.", { gold: 70 }),
        side("ln1", "brynja", "Snowbloom", "Two snowbloom — the rarest flower on the peaks.", [bring("snowbloom", 2)], "So rare. Thank you.", { gold: 40 }),
        side("ln2", "brynja", "The Bat Flocks", "Fifteen frost bats.", [kill("frostBat", 15)], "The sky's clearer.", { gold: 35 }),
        side("ln3", "brynja", "Brynja's Bow", "A yeti knocked my bow off a ledge. Find it?", [spots([L("north", 0.7, 0.55)], "Brynja's bow", "🏹")], "My bow! Take my old one.", { gear: ["silkBow", "uncommon"] }),
        side("ln4", "brynja", "Yeti Hunt", "Five yetis.", [kill("yeti", 5)], "Fine hunting.", { gold: 50 }),
        side("ln5", "brynja", "Bounty: The Frozen Champion", "The Frozen Champion bars the high pass.", [boss("frozenChampion")], "The pass is open.", { gold: 80 })
    ];

    /* ================= ❔ hidden quests (walk onto the odd spot to find one) ================= */
    const HIDDEN = [
        { id: "hd1", act: "hidden", hidden: L("west", 0.12, 0.3), icon: "🗿", title: "The Weeping Statue", giver: ["🗿", "A weeping statue"], ask: ["Moss tears run down its face. At its feet, a carving: three flowers."],
            steps: [bring("flower", 3)], done: ["The tears stop. Something glints in the moss."], reward: { gold: 40, items: { bigHp: 1 } } },
        { id: "hd2", act: "hidden", hidden: L("east", 0.9, 0.85), icon: "🍾", title: "Message in a Bottle", giver: ["🍾", "A bottle in the sand"], ask: ["\"My savings are buried by the frozen pines — north, where the peaks begin. — a sailor\""],
            steps: [spots([L("north", 0.15, 0.85)], "the sailor's stash", "💰")], done: ["A sailor's stash, safe and sound."], reward: { gold: 80 } },
        { id: "hd3", act: "hidden", hidden: T(0.05, 0.62), icon: "🚪", title: "The Locked Cellar", giver: ["🚪", "A locked cellar door"], ask: ["An old iron lock, rusted shut. An iron ingot might make a key."],
            steps: [bring("ironIngot", 1)], done: ["The cellar's dusty — and full of old charms."], reward: { gear: ["ironBand", "uncommon"] } },
        { id: "hd4", act: "hidden", hidden: { home: "aurelspire", fx: 0.06, fy: 0.08 }, icon: "⛩️", title: "The Old Shrine", giver: ["⛩️", "An old shrine"], ask: ["\"Silence the restless — five that walk among the crystals.\""],
            steps: [kill("golem", 5)], done: ["The shrine glows softly."], reward: { gold: 30, items: { mpPot: 2 } } },
        { id: "hd5", act: "hidden", hidden: { home: "ashford", fx: 0.94, fy: 0.08 }, icon: "🌳", title: "The Hollow Oak", giver: ["🌳", "A hollow oak"], ask: ["Carved inside: \"Five boars, and the oak gives back.\""],
            steps: [kill("boar", 5)], done: ["A little pouch in the roots."], reward: { gold: 30, items: { hpPot: 2 } } },
        { id: "hd6", act: "hidden", hidden: { home: "murkwater", fx: 0.94, fy: 0.08 }, icon: "🔔", title: "The Drowned Bell", giver: ["🔔", "A drowned bell"], ask: ["A bell under the water, still ringing. Three nets would pull it up."],
            steps: [spots([{ h: 1, fx: 0.08, fy: 0.45 }, { h: 1, fx: 0.92, fy: 0.3 }, { h: 1, fx: 0.5, fy: 0.22 }], "old nets", "🕸️")], done: ["Up comes the bell — and coins inside it."], reward: { gold: 40 } }
    ];
    HIDDEN.forEach(q => { if (q.hidden.home) q.home = q.hidden.home; }); // (a home region's: only there)

    /* ================= 📅 the weekly contract (the same for everyone each week) ================= */
    /* ================= ☀️ daily quests (2026-12-07): the same for everyone each day (picked from DAILY by the day),
       each pays a little — claimed in 📜 Quests. Counted as things happen (the page sends the same events as the week's).
       (2026-12-12, the user: "add more daily quest, but also increase the rewards. but they must complete all to get the main
       reward and smaller rewards for each tasks": five a day, each pays more, and 🌟 all five done pays BONUS.day on your account) */
    const DAILY = [
        { id: "d-kill", icon: "⚔️", name: "Beat 25 monsters", ev: "kill", n: 25, pay: { gold: 40, xp: 45 } },
        { id: "d-kill2", icon: "⚔️", name: "Beat 50 monsters", ev: "kill", n: 50, pay: { gold: 60, xp: 75 } },
        { id: "d-gather", icon: "🌿", name: "Gather 8 things that grow", ev: "gather", n: 8, pay: { gold: 30, xp: 45 } },
        { id: "d-made", icon: "⚗️", name: "Make 2 things (furnace or smithy)", ev: "made", n: 2, pay: { gold: 45, xp: 45 } },
        { id: "d-boss", icon: "👑", name: "Beat a boss", ev: "boss", n: 1, pay: { gold: 60, xp: 90 } },
        { id: "d-deal", icon: "🤝", name: "Strike 2 deals at the market", ev: "deal", n: 2, pay: { gold: 40, xp: 45 } },
        { id: "d-crate", icon: "📦", name: "Break 6 crates or barrels", ev: "crate", n: 6, pay: { gold: 30, xp: 30 } },
        { id: "d-quest", icon: "📜", name: "Finish a quest (story, side or the board's)", ev: "quest", n: 1, pay: { gold: 45, xp: 60 } },
        { id: "d-elite", icon: "💪", name: "Beat an elite (the big gold-ringed one)", ev: "elite", n: 1, pay: { gold: 50, xp: 70 } },
        { id: "d-pray", icon: "🙏", name: "Pray at a chapel, temple or shrine", ev: "pray", n: 1, pay: { gold: 30, xp: 40 } },
        { id: "d-potion", icon: "🧪", name: "Drink 2 potions", ev: "potion", n: 2, pay: { gold: 25, xp: 30 } }
    ];
    const DAILY_N = 5;
    // the day's five (a day: "YYYY-MM-DD", Singapore time — the page's day): the same for everyone, never two alike
    function dailies(day) {
        const r = D.rng("kih-keep:daily:" + day), pool = [...DAILY], out = [];
        while (out.length < DAILY_N && pool.length) { const q = pool.splice(Math.floor(r() * pool.length), 1)[0]; if (!out.some(x => x.ev === q.ev)) out.push(q); }
        return out;
    }

    const WEEKLY = [
        { id: "w-bosses", icon: "👑", name: "Beat 3 bosses", ev: "boss", n: 3 },
        { id: "w-kills", icon: "⚔️", name: "Beat 150 monsters", ev: "kill", n: 150 },
        { id: "w-made", icon: "⚗️", name: "Make 5 things", ev: "made", n: 5 },
        { id: "w-deals", icon: "🤝", name: "Strike 5 deals at the market", ev: "deal", n: 5 },
        { id: "w-gather", icon: "🌿", name: "Gather 30 things that grow", ev: "gather", n: 30 },
        { id: "w-board", icon: "📋", name: "Finish 4 quests from the board", ev: "board", n: 4 }
    ];
    const WEEKLY_PAY = { gold: 150, xp: 100, gearFrom: "uncommon" }; // (+ a piece of gear: a kind that's usually Uncommon, its own roll)
    // the week (Monday-start, UTC): a number, and which contract
    const weekNo = (ms) => Math.floor((Math.floor(ms / 86400000) + 3) / 7); // (1970-01-05 was a Monday: day 4)
    const weekly = (ms) => { const wk = weekNo(ms); return { wk, c: WEEKLY[((wk % WEEKLY.length) + WEEKLY.length) % WEEKLY.length] }; };
    /* 🌟 the big rewards (2026-12-12): every one of the day's dailies done → BONUS.day; the week's contract done → BONUS.week —
       on your account (✨ stardust, 💗 hearts, 🪙 tokens), paid by the server (api/progress.js keepBonus) once a day / once a week,
       when the progress kept on your account shows it all done (bonusReady — the same check on the page and the server) */
    const BONUS = { day: { tokens: 0, stardust: 150, hearts: 2 }, week: { tokens: 2, stardust: 500, hearts: 5 } };
    // 🍀 and maybe (2026-12-29 — the user: "include the weekly giveaway ticket as random prizes with a small drop rate from the
    // other games"): [what, how many, % chance] — 🎟️ a weekly giveaway ticket, kept on your account till used
    // (2026-12-30, the user: "the weekly quest is just 1 quest … 25% chance … isnt that alot, and the daily quest seems relatively
    // simple too, can u drop the rates, to similar to the rest" — was 5% / 25%: now a day's as a 📦 Supply Crate, a week's as a 🗃️ War Chest)
    const BONUS_LUCK = { day: [["tickets", 1, 1]], week: [["tickets", 1, 2]] };
    const sgtDayOf = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
    // which day / week a big reward is for (the key it's paid against)
    const bonusKey = (which, ms) => (which === "day" ? sgtDayOf(ms) : which === "week" ? "w" + weekNo(ms) : null);
    function bonusReady(save, which, ms) {
        const Qs = save && typeof save === "object" && save.quests && typeof save.quests === "object" ? save.quests : null; if (!Qs) return false;
        if (which === "day") { const day = sgtDayOf(ms), d = Qs.daily; return !!d && typeof d === "object" && d.day === day && !!d.n && typeof d.n === "object" && dailies(day).every(q => (Number(d.n[q.id]) || 0) >= q.n); }
        if (which === "week") { const w = weekly(ms), k = Qs.week; return !!k && typeof k === "object" && k.wk === w.wk && (Number(k.n) || 0) >= w.c.n; }
        return false;
    }

    /* ================= 🐾 the monster codex ================= */
    const CODEX = { tiers: [10, 50, 100], gold: [10, 25, 50], mats: 3 }; // (the last tier: 3 of its own material too)
    const codexKinds = () => Object.keys(D.ENEMIES).filter(k => D.MAT_DROPS[k] && D.MAT_DROPS[k].length);

    /* ================= pets, titles ================= */
    const PETS = {
        sparkWisp: { icon: "⚡", name: "Spark Wisp", dmg: 6, cls: "mage" }, stormOwl: { icon: "🦉", name: "Storm Owl", dmg: 7, cls: "mage" },
        hound: { icon: "🐕", name: "Ashford Hound", dmg: 6, cls: "knight" }, falcon: { icon: "🦅", name: "Falcon", dmg: 7, cls: "knight" },
        alleyCat: { icon: "🐈‍⬛", name: "Alley Cat", dmg: 6, cls: "assassin" }, raven: { icon: "🐦‍⬛", name: "Raven", dmg: 7, cls: "assassin" },
        seaOtter: { icon: "🦦", name: "Sea Otter", dmg: 8, cls: null }, // (⛵ Story 2's — anyone's)
        lanternMoth: { icon: "🦋", name: "Lantern Moth", dmg: 8, cls: null } // (🏝️ Story 3's — anyone's)
    };

    const LINES = { mage: MAGE, knight: KNIGHT, assassin: ASSASSIN };
    MAGE.forEach(q => { q.line = "mage"; }); KNIGHT.forEach(q => { q.line = "knight"; }); ASSASSIN.forEach(q => { q.line = "assassin"; }); CROWN.forEach(q => { q.line = "all"; }); STORY2.forEach(q => { q.line = "all"; }); STORY3.forEach(q => { q.line = "all"; });
    SIDES.forEach(q => { q.line = "side"; }); HIDDEN.forEach(q => { q.line = "hidden"; });
    const QUESTS = [...MAGE, ...KNIGHT, ...ASSASSIN, ...CROWN, ...STORY2, ...STORY3, ...SIDES, ...HIDDEN];
    const BY_ID = Object.assign(Object.create(null), Object.fromEntries(QUESTS.map(q => [q.id, q])));
    // a class's story, in order: its Act 1 and Act 2, then The Hollow Crown, ⛵ Story 2 and 🏝️ Story 3
    const storyOf = (cls) => (LINES[cls] ? [...LINES[cls], ...CROWN, ...STORY2, ...STORY3] : []);
    const isStory = (q) => !!q && (q.line === "all" || own(LINES, q.line));
    const act1Last = (cls) => (LINES[cls] ? LINES[cls].filter(q => q.act === 1).pop() : null);

    /* ================= your progress (save.quests) ================= */
    // { done: { id: "story" | "side" | "hidden" }, on: { id: { s, n, bits, t } }, found: { id: true }, codex: { kills: { type: n }, paid: { type: tiers } },
    //   week: { wk, n, paid }, pets: [ids], pet, titles: [..], title, ranks: { ability: rank }, pts (skill points from quests) }
    function clean(x) {
        const S = obj(x), out = { done: {}, on: {}, found: {}, codex: { kills: {}, paid: {} }, week: null, daily: null, pets: [], pet: null, titles: [], title: null, ranks: {}, pts: 0 };
        Object.entries(obj(S.done)).forEach(([id, v]) => { if (BY_ID[id]) out.done[id] = isStory(BY_ID[id]) ? "story" : BY_ID[id].act === "hidden" ? "hidden" : "side"; });
        Object.entries(obj(S.on)).forEach(([id, v]) => {
            const q = BY_ID[id]; if (!q || out.done[id]) return; const o = obj(v), s = Math.max(0, Math.min(q.steps.length - 1, Math.floor(Number(o.s) || 0)));
            out.on[id] = { s, n: Math.max(0, Math.floor(Number(o.n) || 0)), bits: Math.max(0, Math.floor(Number(o.bits) || 0)) & 0xffff, t: Number.isFinite(o.t) ? o.t : null };
        });
        Object.keys(obj(S.found)).forEach(id => { if (BY_ID[id] && BY_ID[id].act === "hidden") out.found[id] = true; });
        const C = obj(S.codex);
        Object.entries(obj(C.kills)).forEach(([k, n]) => { if (own(D.ENEMIES, k)) out.codex.kills[k] = Math.max(0, Math.min(1e7, Math.floor(Number(n) || 0))); });
        Object.entries(obj(C.paid)).forEach(([k, n]) => { if (own(D.ENEMIES, k)) out.codex.paid[k] = Math.max(0, Math.min(CODEX.tiers.length, Math.floor(Number(n) || 0))); });
        // ☀️ today's dailies: { day, n: { id: count }, paid: { id: true } }
        if (S.daily && typeof S.daily.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(S.daily.day)) {
            const ids = new Set(DAILY.map(q => q.id)), n = {}, paid = {};
            Object.entries(obj(S.daily.n)).forEach(([k, v]) => { if (ids.has(k)) n[k] = Math.max(0, Math.min(1e5, Math.floor(Number(v) || 0))); });
            Object.entries(obj(S.daily.paid)).forEach(([k, v]) => { if (ids.has(k) && v === true) paid[k] = true; });
            out.daily = { day: S.daily.day, n, paid };
        }
        if (S.week && Number.isFinite(S.week.wk)) out.week = { wk: Math.floor(S.week.wk), n: Math.max(0, Math.floor(Number(S.week.n) || 0)), paid: !!S.week.paid };
        out.pets = [...new Set((Array.isArray(S.pets) ? S.pets : []).filter(p => own(PETS, p)))];
        out.pet = out.pets.includes(S.pet) ? S.pet : null;
        const allTitles = new Set(QUESTS.map(q => q.reward && q.reward.title).filter(Boolean));
        out.titles = [...new Set((Array.isArray(S.titles) ? S.titles : []).filter(t => allTitles.has(t)))];
        out.title = out.titles.includes(S.title) ? S.title : null;
        Object.entries(obj(S.ranks)).forEach(([k, n]) => { if (own(D.ABILITIES, k)) out.ranks[k] = Math.max(1, Math.min(3, Math.floor(Number(n) || 1))); });
        out.pts = Math.max(0, Math.min(10, Math.floor(Number(S.pts) || 0)));
        return out;
    }
    const roadOpenOf = (cleared, road) => D.roadOpen(obj(cleared), road);
    // can the story go on to `q` yet? (null: yes; else what's in the way, in words)
    function blockedBy(q, cleared) {
        const n = obj(q.needs);
        if (n.road && !roadOpenOf(cleared, n.road)) { const i = D.ROADS.indexOf(n.road), prev = D.REGIONS[D.ROADS[i - 1]]; return `when ${prev ? `${D.BOSSES[prev.boss].name} (${prev.icon} ${prev.name}) is beaten` : "the road opens"}`; }
        if (n.cleared && !obj(cleared)[n.cleared]) return "once Story 1's done — Elda brought home";
        return null;
    }
    // your story's next quest: { q, blocked } (or null: all done)
    function nextStory(Q, cls, cleared) {
        const q = storyOf(cls).find(x => !Q.done[x.id]);
        return q ? { q, blocked: blockedBy(q, cleared) } : null;
    }
    // is the road out of your home region open? (Act 1's last quest: its "go" step reached, or done)
    function roadHomeOpen(Q, cls) {
        const q = act1Last(cls); if (!q) return true;
        if (Q.done[q.id]) return true;
        const st = Q.on[q.id], gi = q.steps.findIndex(s => s.do === "go");
        return !!st && gi >= 0 && st.s >= gi;
    }
    // side quests a giver has: the next one to offer (or the one going on), and how many are done
    function sideOf(Q, giver) {
        const list = SIDES.filter(q => q.by === giver);
        const going = list.find(q => Q.on[q.id]);
        return { list, going: going || null, next: going ? null : list.find(q => !Q.done[q.id]) || null, done: list.filter(q => Q.done[q.id]).length };
    }
    const start = (Q, q) => { if (!Q.done[q.id] && !Q.on[q.id]) Q.on[q.id] = { s: 0, n: 0, bits: 0, t: null }; return Q.on[q.id]; };
    const popcount = (n) => { let c = 0; while (n) { c += n & 1; n >>>= 1; } return c; };
    const matches = (want, got) => want == null || (Array.isArray(want) ? want.includes(got) : want === got);
    /* an event: something happened — which quests that are going on move along. Returns { moved: [{ q, step, done }],
       finished: [q], take: [[item, n]] } — the page hands over what's to take, and pays for the finished ones.
       ev: { kind: "kill", foe } · { kind: "boss", boss } · { kind: "talk", npc } · { kind: "spot", q, i } · { kind: "free", q } ·
       { kind: "defend", q } · { kind: "deal" } · { kind: "cast" } · { kind: "go", to } · { kind: "bag", count: (item) => n } */
    function event(Q, ev) {
        const out = { moved: [], finished: [], take: [] };
        for (const id of Object.keys(Q.on)) {
            const q = BY_ID[id], st = Q.on[id]; if (!q) continue;
            let guard = 0;
            while (guard++ < q.steps.length + 1 && Q.on[id]) {
                const step = q.steps[st.s]; let adv = false;
                if (step.do === "kill" && ev.kind === "kill" && matches(step.foe, ev.foe)) { st.n++; out.moved.push({ q, step }); adv = st.n >= step.n; }
                else if (step.do === "boss" && ev.kind === "boss" && ev.boss === step.boss) adv = true;
                else if (step.do === "talk" && ev.kind === "talk" && ev.npc === step.npc) adv = true;
                else if (step.do === "go" && ev.kind === "go" && ev.to === step.to) adv = true;
                else if (step.do === "spots" && ev.kind === "spot" && ev.q === id && ev.i >= 0 && ev.i < step.at.length && !(st.bits & (1 << ev.i))) {
                    if (step.secs && st.t == null) st.t = ev.now != null ? ev.now : 0;
                    st.bits |= 1 << ev.i; st.n = popcount(st.bits); out.moved.push({ q, step }); adv = st.n >= step.n; }
                else if ((step.do === "free" || step.do === "defend") && ev.kind === step.do && ev.q === id) adv = true;
                else if (step.do === "house" && ev.kind === "house") adv = true;
                else if ((step.do === "deals" && ev.kind === "deal") || (step.do === "cast" && ev.kind === "cast")) { st.n++; out.moved.push({ q, step }); adv = st.n >= step.n; }
                else if (step.do === "bring" && ev.count && ev.count(step.item) >= step.n) { adv = true; if (!step.keep) out.take.push([step.item, step.n]); }
                if (!adv) break;
                out.moved.push({ q, step, done: true });
                if (st.s >= q.steps.length - 1) { delete Q.on[id]; Q.done[id] = isStory(q) ? "story" : q.act === "hidden" ? "hidden" : "side"; out.finished.push(q); break; }
                st.s++; st.n = 0; st.bits = 0; st.t = null;
                // (the next step may already be met — say, you're carrying what it wants: go round again, but only for a bag check)
                if (q.steps[st.s].do !== "bring" || !ev.count) break;
            }
        }
        return out;
    }
    // a timed step (spots with `secs`) that's run out: back to the start of that step. Which quests were reset.
    function tick(Q, now) {
        const reset = [];
        Object.entries(Q.on).forEach(([id, st]) => { const q = BY_ID[id], step = q && q.steps[st.s]; if (step && step.secs && st.t != null && now - st.t > step.secs * 1000) { st.bits = 0; st.n = 0; st.t = null; reset.push(q); } });
        return reset;
    }
    // a step, in words: "Beat 10 Animated Tomes (3/10)"
    function stepText(q, st) {
        const step = q.steps[st ? st.s : 0], n = st ? st.n : 0;
        if (q.stepSays && q.stepSays[st ? st.s : 0]) return q.stepSays[st.s];
        const name = (k) => (D.ENEMIES[k] ? D.ENEMIES[k].name : k);
        switch (step.do) {
            case "kill": { const foes = Array.isArray(step.foe) ? step.foe.map(name).join(" / ") : name(step.foe); return `⚔️ Beat ${step.n} ${foes}${/s$/.test(foes) ? "" : "s"} (${Math.min(n, step.n)}/${step.n})`; }
            case "bring": return step.riddle ? `⚗️ Make it: ${D.ITEMS[step.item].icon} ${D.ITEMS[step.item].name} — "${step.riddle}"` : `🎒 Bring ${step.n} ${D.ITEMS[step.item].icon} ${D.ITEMS[step.item].name}`;
            case "spots": return `${step.icon} Find the ${step.label} (${popcount(st ? st.bits : 0)}/${step.n})${step.secs ? ` — ⏱️ ${step.secs}s from the first` : ""}`;
            case "talk": return `💬 Talk to ${step.who}`;
            case "boss": return `👑 Beat ${D.BOSSES[step.boss].name}`;
            case "free": return `🔓 Free ${step.who} — break the cage`;
            case "defend": return `🛡️ Guard ${step.who} for ${step.secs}s`;
            case "deals": return `🤝 Strike ${step.n} deals at the market (${n}/${step.n})`;
            case "cast": return `✨ Use your ability ${step.n} times (${n}/${step.n})`;
            case "go": return step.to === "saltmere" ? "⛵ Sail to Saltmere" : step.to === "paleIsles" ? "⛵ Sail to the Pale Isles" : `🛣️ Go to ${step.to === "hearthmoor" ? "Hearthmoor" : step.to}`;
            case "house": return "🏠 Buy a house in Saltmere (from Bertie's plots — 🔶)";
            default: return "";
        }
    }
    // a quest's reward, for your class (Act 3's last gives each class its own armour)
    function rewardOf(q, cls) {
        const R = { ...(q.reward || {}) };
        if (R.classGear) { R.gear = R.classGear[cls] || null; delete R.classGear; }
        return R;
    }
    // where a quest happens: "home" · a land · "town" · "meadow" (for words, and what the page puts out)
    const placeOf = (at) => (!at ? null : at.h || at.home ? "home" : at.land ? at.land : at.town ? "town" : at.meadow ? "meadow" : null);
    // the monster codex: tiers reached for a kind, and what claiming the next pays
    const codexTiers = (n) => CODEX.tiers.filter(t => n >= t).length;
    function codexPay(type, tier) { // tier: 1 … 3
        const out = { gold: CODEX.gold[tier - 1] || 0, items: {} };
        if (tier === CODEX.tiers.length) { const m = D.MAT_DROPS[type] && D.MAT_DROPS[type][0]; if (m) out.items[m[0]] = CODEX.mats; }
        return out;
    }

    return { DAILY, DAILY_N, dailies, QUESTS, BY_ID, MAGE, KNIGHT, ASSASSIN, CROWN, STORY2, STORY3, SIDES, SIDE_GIVERS, HIDDEN, WEEKLY, WEEKLY_PAY, weekNo, weekly, BONUS, BONUS_LUCK, sgtDayOf, bonusKey, bonusReady, CODEX, codexKinds, codexTiers, codexPay, PETS, LINES,
        storyOf, isStory, act1Last, clean, blockedBy, nextStory, roadHomeOpen, sideOf, start, event, tick, stepText, rewardOf, placeOf, popcount };
});
