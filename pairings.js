/* pairings.js — 🤝 good pairings on a Troops & Heroes card (2026-12-22).

   A troop's card: the heroes that buff it. A hero's card: the troops that make the most of its talent and ability.
   Who a talent reaches is read from the game's own rows, not typed in by hand:
   - heroTalent → heroTalentLevel (its level-10 ability) → that ability's row (abilityAddUnitModifier,
     abilityAddUnitAbility, abilityTroopCountAttackModifier, abilityAddUnitModifierOnStat / …OnHasStat,
     abilityMeteoriteCellsBuff): "units" is the set it reaches (unitSetNested: Human, Mage, Undead, Skeleton, Tank,
     Range…; null = every unit) and "group" whether it's your units (ally) or the enemy's;
   - Skeleton: the troops whose abilities summon a Skeleton-set unit (abilitySummon*, abilityDarknessRange…);
   - fear (Brutallus's Easy Prey): the troops whose abilities put fear on enemies (a fearTargetEffectId / fearRadius
     on an enemy attack — not Brutallus's own Primal Fear, which is on his allies);
   - debuffs (Morgrane's Black Plague): the troops whose abilities poison, bleed, hex or weaken enemies;
   - Lirael's Power of Unity: more damage the more units a squad has — the troop's unit count (troopsLevel "count").
   Hero abilities that buff allies (Tristan's Blessing, Bjorn's war cry, Lirael's Courage Song, Remus's Sacred Shield,
   Calyra's Healing Veil) are listed by key below, each checked against its row in the tests.

   Pairings.build(files, units) → { forTroop(key), forHero(key) }, each a list of groups
   { title, note?, items: [{ key, type, why }] } (empty groups left out).
   files: the game's JSON tables by file name; units: [{ key, type: "troop"|"hero", name, levels: [{ count, attack }] }]
   — the units the page shows. Shared by troopsandheroes.html (window.Pairings) and the tests. */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.Pairings = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const rowsOf = (d) => (Array.isArray(d) ? d : d && typeof d === "object" ? Object.values(d) : []);
    // the files a talent's ability can be in
    const TALENT_FILES = ["abilityAddUnitModifier.json", "abilityAddUnitAbility.json", "abilityTroopCountAttackModifier.json",
        "abilityAddUnitModifierOnStat.json", "abilityAddUnitModifierOnHasStat.json", "abilityMeteoriteCellsBuff.json"];
    // abilities that summon units (a Skeleton-set unit: a skeleton summoner)
    const SUMMON_FILES = ["abilitySummon.json", "abilitySummonMultiple.json", "abilitySummonProjectile.json", "abilitySummonAfterDeath.json",
        "abilitySummonAfterDeathNoTimeLimit.json", "abilityDarknessRange.json", "abilityDarknessSummon.json"];
    // abilities that put fear on enemies
    const FEAR_FILES = ["abilityFear.json", "abilityPoisonFearAoe.json"];
    // abilities that poison, bleed, hex or weaken enemies (debuffs)
    const DEBUFF_FILES = ["abilityMeleePoison.json", "abilityBleed.json", "abilityMultiShotDebuff.json", "abilityPoisonDebuffPuddles.json",
        "abilityRayPoison.json", "abilityPoisonAreas.json", "abilityPoisonPuddles.json", "abilityHex.json", "abilityAoeAttackReduction.json", "abilityPoisonFearAoe.json"];
    /* hero abilities that buff your units: what they do, and who gains most
       (kind: "near" — allies close to the hero; "all" — the whole army; "squad" — flat per unit, so big squads; "hp" — a % heal) */
    const ALLY_ABILITIES = {
        clericHero: { ability: "clericHero_blessing", what: "Blessing: + attack and + HP to each allied unit it reaches", kind: "squad" },
        druid: { ability: "druid_shapeShift", what: "his war cry: + attack and + HP to allied units around him", kind: "near" },
        bardHero: { ability: "bardHero_courageSong", what: "Courage Song: allies around her hit harder and take less damage", kind: "near" },
        elevateTank: { ability: "elevateTank_sacredShield", what: "Sacred Shield: a shield on allied units that absorbs the next hit", kind: "near" },
        elevateSupport: { ability: "elevateSupport_healingVeil", what: "Healing Veil: heals every allied unit a % of its HP", kind: "hp" }
    };

    function build(files, units) {
        const F = (n) => files[n] || {};
        const byKey = new Map(units.map(u => [u.key, u]));
        const troops = units.filter(u => u.type === "troop"), heroes = units.filter(u => u.type === "hero");
        const top = (u) => (u.levels && u.levels.length ? u.levels[u.levels.length - 1] : {}) || {};
        const count = (u) => Number(top(u).count) || 1;
        // the game's sets: Human → [units]
        const sets = {};
        rowsOf(F("unitSetNested.json")).forEach(r => { if (r && r.unitSetId) (sets[r.unitSetId] = sets[r.unitSetId] || new Set()).add(r.unit); });
        rowsOf(F("troopsSetNested.json")).forEach(r => { if (r && r.troopsSetId) (sets[r.troopsSetId] = sets[r.troopsSetId] || new Set()).add(r.troopsId); });
        const inSet = (set, key) => !!(sets[set] && sets[set].has(key));
        // a unit's abilities by key prefix ("necromancer_summon_3" → necromancer)
        const owner = (abilityKey) => { const k = String(abilityKey).replace(/_\d+$/, "").split("_")[0]; return byKey.has(k) ? k : null; };
        const ownersOf = (fileList, test) => {
            const out = new Set();
            fileList.forEach(f => Object.entries(F(f)).forEach(([k, r]) => { if (r && typeof r === "object" && !/^boss/i.test(k) && test(r)) { const o = owner(k); if (o) out.add(o); } }));
            return out;
        };
        const skeletonMakers = ownersOf(SUMMON_FILES, r => ["summonedTroopId", "summonTroopId", "troopId"].some(f => r[f] && inSet("Skeleton", r[f])));
        const fearMakers = ownersOf(FEAR_FILES, r => !!(r.fearTargetEffectId || r.fearRadius));
        const debuffers = ownersOf(DEBUFF_FILES, () => true);

        // every hero's talent at level 10: { hero, name, desc, units, group, file, row }
        const abilityRow = {};
        TALENT_FILES.forEach(f => Object.entries(F(f)).forEach(([k, r]) => { abilityRow[k] = { file: f, row: r }; }));
        const text = (key) => {
            const loc = F("localization.json"), en = F("en.json");
            const e = loc[key] || rowsOf(loc).find(r => r && r.key === key);
            let t = e ? en[e.value] : "";
            if (typeof t !== "string") return "";
            let b; do { b = t; t = t.replace(/<[^<>]*>/g, ""); } while (t !== b);
            return t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
        };
        const talents = {};
        rowsOf(F("heroTalent.json")).forEach(t => {
            if (!t || !byKey.has(t.heroId) || talents[t.heroId]) return;
            const lv = rowsOf(F("heroTalentLevel.json")).filter(x => x.heroTalentId === t.key).sort((a, b) => b.level - a.level)[0];
            const a = lv && abilityRow[lv.abilityId];
            if (!a) return;
            talents[t.heroId] = { hero: t.heroId, name: text(t.title_Localized), desc: text(t.description_Localized), from: t.requiredLevel || 1,
                units: a.row.units || null, group: a.row.group || "ally", file: a.file, row: a.row };
        });

        const item = (u, why) => ({ key: u.key, type: u.type, why });
        const tName = (T) => `⭐ ${T.name}`;
        const SET_WORD = { Human: "Human units", Mage: "Mage units", Undead: "Undead units", Tank: "Tank troops", Skeleton: "summoned skeletons" };
        const byCount = (list) => list.slice().sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
        const squadDmg = (u) => (Number(top(u).attack) || 0) * count(u);
        // the biggest squads in the game (9 units at max level, today)
        const most = Math.max(1, ...troops.map(count)), biggest = () => troops.filter(u => count(u) === most);
        // a talent: the troops it's made for (sorted), and a line for each
        function talentTroops(T) {
            const S = T.units;
            if (T.group === "ally" && S === "Skeleton") return troops.filter(u => skeletonMakers.has(u.key)).map(u => item(u, `summons skeletons — ${tName(T)} makes them stronger`));
            if (T.group === "ally" && S) return byCount(troops.filter(u => inSet(S, u.key))).map(u => item(u, `${SET_WORD[S] || S} — ${tName(T)}`));
            if (T.file === "abilityTroopCountAttackModifier.json") return biggest().sort((a, b) => a.name.localeCompare(b.name)).map(u => item(u, `${count(u)} units, the most a squad has — ${tName(T)}: more damage the bigger the squad`));
            if (T.file === "abilityAddUnitModifierOnHasStat.json" && T.row.stat === "fear") return troops.filter(u => fearMakers.has(u.key)).map(u => item(u, `puts fear on enemies — ${tName(T)}: feared enemies take more damage`));
            if (T.file === "abilityAddUnitModifierOnStat.json" && T.row.stat === "negativeDebuff") return troops.filter(u => debuffers.has(u.key)).map(u => item(u, `poisons, bleeds or weakens enemies — ${tName(T)}: each debuff cuts their damage`));
            return null; // reaches every unit (or the enemy's): no troop in particular
        }

        // 🛡️ a troop: the heroes whose talent is made for it, then the ones that buff every unit
        function forTroop(key) {
            const u = byKey.get(key);
            if (!u || u.type !== "troop") return [];
            const made = [], all = [];
            heroes.forEach(h => {
                const T = talents[h.key];
                if (T) {
                    const list = talentTroops(T), squad = T.file === "abilityTroopCountAttackModifier.json";
                    if (list && list.some(x => x.key === key)) made.push(item(h, `${tName(T)} (talent): ${T.desc}${squad ? ` This troop has ${count(u)} units — the most a squad has.` : ""}`));
                    else if (squad) all.push(item(h, `${tName(T)} (talent): ${T.desc} This troop has ${count(u)} unit${count(u) === 1 ? "" : "s"} (the biggest squads have ${most}).`));
                    else if (!list && T.group === "ally") all.push(item(h, `${tName(T)} (talent): ${T.desc}`));
                }
                const A = ALLY_ABILITIES[h.key];
                if (A) all.push(item(h, `⚡ ${A.what}`));
            });
            const groups = [];
            if (made.length) groups.push({ title: "Heroes made for it", note: "Their talent is for this troop's faction, role or kind (talents open at hero level 5).", items: made });
            if (all.length) groups.push({ title: "Heroes that buff every unit", items: merge(all) });
            return groups;
        }
        // one entry per hero (a talent and an ability: both lines)
        function merge(list) {
            const out = [];
            list.forEach(x => { const o = out.find(y => y.key === x.key); if (o) o.why += " · " + x.why; else out.push({ ...x }); });
            return out;
        }

        // ⭐ a hero: the troops its talent is made for, then the ones its ability suits
        function forHero(key) {
            const h = byKey.get(key);
            if (!h || h.type !== "hero") return [];
            const groups = [], T = talents[key], A = ALLY_ABILITIES[key];
            if (T) {
                const list = talentTroops(T);
                if (list && list.length) groups.push({ title: `For its talent: ${T.name}`, note: T.desc, items: list });
                else if (key === "elevateSupport" || key === "demonFat") groups.push({ title: `For its talent: ${T.name}`, note: `${T.desc} Every troop gets it — most of all the Tank troops that take the hits.`, items: byCount(troops.filter(u => inSet("Tank", u.key))).map(u => item(u, `a Tank — takes the hits ${tName(T)} softens`)) });
                else if (key === "elevateTank" || key === "elevateArcher") groups.push({ title: `For its talent: ${T.name}`, note: `${T.desc} It works on every troop's regular attacks — most of all the hardest-hitting squads (attack × units, at max level).`, items: troops.slice().sort((a, b) => squadDmg(b) - squadDmg(a)).slice(0, 8).map(u => item(u, `${(Number(top(u).attack) || 0).toLocaleString("en-US")} attack × ${count(u)} units`)) });
                else groups.push({ title: `For its talent: ${T.name}`, note: `${T.desc} It works for every troop, so no troop in particular.`, items: [] });
            }
            if (A) {
                let list;
                if (A.kind === "squad") list = biggest().sort((a, b) => a.name.localeCompare(b.name)).map(u => item(u, `${count(u)} units — each one gets the bonus`));
                else if (A.kind === "hp") list = byCount(troops.filter(u => inSet("Tank", u.key))).map(u => item(u, "a Tank — a % heal is most on the most HP"));
                else if (key === "druid") list = biggest().filter(u => inSet("Melee", u.key)).sort((a, b) => a.name.localeCompare(b.name)).map(u => item(u, `melee, ${count(u)} units — they fight beside him`));
                else list = [];
                groups.push({ title: "For its ability", note: `⚡ ${A.what}.${list.length ? "" : " Every troop near it gains."}`, items: list });
            }
            return groups.filter(g => g.items.length || g.note);
        }
        return { forTroop, forHero, talents, skeletonMakers, fearMakers, debuffers };
    }
    /* The 🤝 box, the same in the app and the guide: html(groups, { name(key), img(key), open(item) → the tile's
       attributes (an onclick in the app, an href on a guide page) }). "Heroes that buff every unit" (the same for every
       troop) is folded under a ▸ so the ones made for this troop come first. */
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    function html(groups, o) {
        if (!groups || !groups.length) return "";
        const tile = (it) => `<a class="pair-item" ${o.open(it)}><img src="${esc(o.img(it.key))}" alt="" loading="lazy" decoding="async" width="44" height="44"><span><b>${esc(o.name(it.key))}</b><small>${esc(it.why)}</small></span></a>`;
        const body = (g) => `${g.note ? `<p class="pair-note">${esc(g.note)}</p>` : ""}${g.items.length ? `<div class="pair-list">${g.items.map(tile).join("")}</div>` : ""}`;
        return `<div class="pair-box"><h4 class="pair-head">🤝 Good pairings</h4>${groups.map(g => g.title === "Heroes that buff every unit"
            ? `<details class="pair-group"><summary class="pair-title">${esc(g.title)} (${g.items.length})</summary>${body(g)}</details>`
            : `<div class="pair-group"><div class="pair-title">${esc(g.title)}</div>${body(g)}</div>`).join("")}</div>`;
    }
    return { build, html, ALLY_ABILITIES, TALENT_FILES, SUMMON_FILES, FEAR_FILES, DEBUFF_FILES };
});
