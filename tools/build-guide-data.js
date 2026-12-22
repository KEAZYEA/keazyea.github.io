/* Builds data/guide-units.json: what the 🧭 KIH Guide (help-guide.js) knows about every troop and
   hero, so it can answer "tell me about Bonebreaker", "monk hp at level 5", "best hero for monk",
   "strongest undead heroes" or "lancer vs paladin" itself — from the same game data as Troops &
   Heroes and the unit guide pages (games-core.js builds the units, pairings.js the pairings).

   One small file, fetched only when someone asks the guide something. Made again by
   tools/build-unit-pages.js (after the game data changes), or on its own:
       node tools/build-guide-data.js
   tests/guide-data.test.js checks the saved file is what the game data gives today. */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "data", "guide-units.json");
const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));

function build() {
    const G = require(path.join(ROOT, "games-core.js"));
    const Pairings = require(path.join(ROOT, "pairings.js"));
    const units = G.unitsFromFiles(readJSON);
    const loc = readJSON("localization.json"), en = readJSON("en.json");
    const text = (k) => { const l = loc[k]; return l ? en[l.value] : null; };

    // range: the stat the cards show, at the top level (the same at every level for all but a few)
    const rangeOf = {};
    const addRange = (rows, idField) => Object.values(rows).forEach(r => {
        const k = r[idField];
        if (k && typeof r.attackRange === "number" && (!rangeOf[k] || r.level >= rangeOf[k].level)) rangeOf[k] = { level: r.level, v: r.attackRange };
    });
    addRange(readJSON("troopsLevel.json"), "troopId");
    addRange(readJSON("heroLevel.json"), "heroId");

    // roles (Tank, Ranger, Trickster, Support): troopsSetNested + their names in troopsRole
    const roleName = {};
    Object.values(readJSON("troopsRole.json")).forEach(d => { roleName[d.troopsSetId] = text(d.name) || d.troopsSetId; });
    const roles = {};
    Object.values(readJSON("troopsSetNested.json")).forEach(r => {
        if (!roleName[r.troopsSetId]) return;
        (roles[r.troopsId] = roles[r.troopsId] || []).includes(roleName[r.troopsSetId]) || roles[r.troopsId].push(roleName[r.troopsSetId]);
    });

    // 🤝 the same pairings as the cards and the guide pages
    const files = {};
    [...new Set(["unitSetNested.json", "troopsSetNested.json", "heroTalent.json", "heroTalentLevel.json", "localization.json", "en.json",
        ...Pairings.TALENT_FILES, ...Pairings.SUMMON_FILES, ...Pairings.FEAR_FILES, ...Pairings.DEBUFF_FILES])]
        .forEach(f => { if (fs.existsSync(path.join(ROOT, f))) files[f] = readJSON(f); });
    const pairs = Pairings.build(files, units.map(u => ({ key: u.key, type: u.type, name: u.name, levels: u.levels.map(l => ({ count: l.count, attack: l.atk })) })));

    // a pairing's reason is often the same words for many units: each said once, in `why`, and pointed at by its index
    const why = [], whyAt = new Map();
    const whyIndex = (s) => { if (!whyAt.has(s)) { whyAt.set(s, why.length); why.push(s); } return whyAt.get(s); };
    const out = units.map(u => {
        const e = {
            k: u.key, n: u.name, t: u.type, r: u.rarity, f: u.faction, a: u.attack,
            img: u.img.replace(/^images\//, "images/thumbs/"),
            // every level: [level, hp, attack, defence, units, power]
            L: u.levels.map(l => [l.level, l.hp, l.atk, l.def, l.count, l.power]),
            spd: u.speed
        };
        if (rangeOf[u.key]) e.rng = rangeOf[u.key].v;
        if (u.splash) e.splash = 1;
        if (roles[u.key]) e.roles = roles[u.key];
        if (u.desc) e.d = u.desc;
        if (u.abilityList && u.abilityList.length) e.ab = u.abilityList.map(a => ({ n: a.title, d: a.desc || "", x: a.nums || {} }));
        if (u.talent) {
            e.tal = { n: u.talent, d: u.talentDesc || "" };
            if (u.talentStats && u.talentStats.length) e.tal.s = u.talentStats.map(s => ({ l: s.label, v: s.values }));
        }
        const p = u.type === "hero" ? pairs.forHero(u.key) : pairs.forTroop(u.key);
        // [{ t: title, note?, i: [[unit key, index in why], …] }]
        if (p.length) e.pr = p.map(g => ({ t: g.title, ...(g.note ? { note: g.note } : {}), i: g.items.map(it => [it.key, whyIndex(it.why)]) }));
        return e;
    });
    return { units: out, why };
}

function write() {
    const json = JSON.stringify(build());
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, json + "\n");
    return json.length;
}

module.exports = { build, write, OUT };
if (require.main === module) console.log(`data/guide-units.json: ${write().toLocaleString("en-US")} bytes`);
