/* ⚔️ Warband in 3D (2026-12-12): the fight played back on a real 3D board — every troop and hero a low-poly
   model built here from simple shapes (no pictures, no outside library): its body from what it is (a knight, a
   mage in robes, a golem, a dragon, a spider, a catapult…), its weapon from how it fights (sword, shield, bow,
   staff, spear, axe, hammer, daggers, bombs), its colours from its faction. They walk, swing, shoot, cast, get
   hit and fall — and each ability has its own effect: meteors, lightning, frost, shockwaves, shields, healing
   light, war cries, portals. Drawn with WebGL by the small engine below.
   The fight itself isn't worked out here: warband-core.js fight() records it, and this only shows it. */
(function (root) {
    "use strict";

    /* ---------------- 4×4 matrices (column-major, like WebGL) ---------------- */
    const ID = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const cp = (m) => new Float32Array(m);
    function mul(a, b) {
        const o = new Float32Array(16);
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        return o;
    }
    // (each of these changes m in place: m = m × that)
    function tr(m, x, y, z) { for (let i = 0; i < 4; i++) m[12 + i] += m[i] * x + m[4 + i] * y + m[8 + i] * z; return m; }
    function rx(m, a) { if (!a) return m; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const p = m[4 + i], q = m[8 + i]; m[4 + i] = c * p + s * q; m[8 + i] = -s * p + c * q; } return m; }
    function ry(m, a) { if (!a) return m; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const p = m[i], q = m[8 + i]; m[i] = c * p - s * q; m[8 + i] = s * p + c * q; } return m; }
    function rz(m, a) { if (!a) return m; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const p = m[i], q = m[4 + i]; m[i] = c * p + s * q; m[4 + i] = -s * p + c * q; } return m; }
    function sc(m, x, y, z) { for (let i = 0; i < 4; i++) { m[i] *= x; m[4 + i] *= y; m[8 + i] *= z; } return m; }
    const at = (x, y, z) => tr(ID(), x, y, z);
    function persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); }
    function lookAt(e, c, u) {
        let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; z = nrm(z);
        let x = nrm(cross(u, z)); const y = cross(z, x);
        return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const xf = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    const lerp = (a, b, k) => a + (b - a) * k;
    const clamp01 = (k) => Math.max(0, Math.min(1, k));
    const ease = (k) => k * k * (3 - 2 * k);
    const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

    /* ---------------- shapes: triangles — boxes and fins flat, round things lit round ---------------- */
    // each triangle's normal points away from `ctr` (a point inside the shape), its corners turned to face that way too
    // (the shader lights a triangle's back as its front, mirrored — so a face wound inward would light like the inside)
    function Geo() { this.p = []; this.n = []; }
    Geo.prototype.tri = function (a, b, c, m, ctr) {
        if (m) { a = xf(m, a); b = xf(m, b); c = xf(m, c); }
        let n = nrm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
        if (ctr) { const q = m ? xf(m, ctr) : ctr, mid = [(a[0] + b[0] + c[0]) / 3 - q[0], (a[1] + b[1] + c[1]) / 3 - q[1], (a[2] + b[2] + c[2]) / 3 - q[2]]; if (dot(n, mid) < 0) { n = [-n[0], -n[1], -n[2]]; [b, c] = [c, b]; } }
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        for (let i = 0; i < 3; i++) this.n.push(n[0], n[1], n[2]);
        return this;
    };
    Geo.prototype.quad = function (a, b, c, d, m, ctr) { return this.tri(a, b, c, m, ctr).tri(a, c, d, m, ctr); };
    // round shapes are lit round: a normal at each corner (turned as m turns them — through m's inverse-transpose,
    // so a stretched ball still lights right), and the corners in the order that faces the way those normals do
    function normalMat(m) {
        const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
        const C = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
        const sg = a * C[0] + b * C[1] + c * C[2] < 0 ? -1 : 1;
        return (n) => nrm([sg * (C[0] * n[0] + C[1] * n[1] + C[2] * n[2]), sg * (C[3] * n[0] + C[4] * n[1] + C[5] * n[2]), sg * (C[6] * n[0] + C[7] * n[1] + C[8] * n[2])]);
    }
    Geo.prototype.triS = function (a, b, c, na, nb, nc, m) {
        if (m) { const N = normalMat(m); a = xf(m, a); b = xf(m, b); c = xf(m, c); na = N(na); nb = N(nb); nc = N(nc); }
        else { na = nrm(na); nb = nrm(nb); nc = nrm(nc); }
        const f = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
        if (dot(f, [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        this.n.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
        return this;
    };
    Geo.prototype.quadS = function (a, b, c, d, na, nb, nc, nd, m) { return this.triS(a, b, c, na, nb, nc, m).triS(a, c, d, na, nc, nd, m); };
    // a box w × h × d, centred
    Geo.prototype.box = function (w, h, d, m) {
        const x = w / 2, y = h / 2, z = d / 2, C = [0, 0, 0];
        const v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
        [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]].forEach(f => this.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], m, C));
        return this;
    };
    // a cylinder (or a cone: rt 0) from y −h/2 to h/2
    Geo.prototype.cyl = function (rt, rb, h, seg, m) {
        const y = h / 2;
        for (let i = 0; i < seg; i++) {
            const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
            const s = rb - rt, na = [ca * h, s, sa * h], nb = [cb * h, s, sb * h];
            if (rt > 0) this.quadS([rb * ca, -y, rb * sa], [rb * cb, -y, rb * sb], [rt * cb, y, rt * sb], [rt * ca, y, rt * sa], na, nb, nb, na, m);
            else { const mid = (a + b) / 2; this.triS([rb * ca, -y, rb * sa], [rb * cb, -y, rb * sb], [0, y, 0], na, nb, [Math.cos(mid) * h, s, Math.sin(mid) * h], m); }
            this.tri([0, -y, 0], [rb * ca, -y, rb * sa], [rb * cb, -y, rb * sb], m, [0, 1, 0]);
            if (rt > 0) this.tri([0, y, 0], [rt * ca, y, rt * sa], [rt * cb, y, rt * sb], m, [0, -1, 0]);
        }
        return this;
    };
    // a ball (a low-poly one: seg around, rings down)
    Geo.prototype.ball = function (r, seg, rings, m) {
        const P = (i, j) => { const th = (j / rings) * Math.PI, ph = (i / seg) * Math.PI * 2; return [r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)]; };
        for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
            const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
            if (j === 0) this.triS(a, c, d, a, c, d, m); else if (j === rings - 1) this.triS(a, b, c, a, b, c, m); else this.quadS(a, b, c, d, a, b, c, d, m);
        }
        return this;
    };
    // a ring lying flat (in x–z), of radius R and thickness r — `arc` of it (a whole one: 2π)
    Geo.prototype.ring = function (R, r, seg, sides, m, arc) {
        arc = arc || Math.PI * 2;
        for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) {
            const p = (ii, jj) => { const u = (ii / seg) * arc, v = (jj / sides) * Math.PI * 2; return [(R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)]; };
            const q = (ii, jj) => { const u = (ii / seg) * arc, v = (jj / sides) * Math.PI * 2; return [Math.cos(v) * Math.cos(u), Math.sin(v), Math.cos(v) * Math.sin(u)]; };
            this.quadS(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1), m);
        }
        return this;
    };
    // a flat disc facing up
    Geo.prototype.disc = function (r, seg, m) {
        for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2; this.tri([0, 0, 0], [r * Math.cos(a), 0, r * Math.sin(a)], [r * Math.cos(b), 0, r * Math.sin(b)], m, [0, -1, 0]); }
        return this;
    };
    // a flat triangle (a wing, a fin), both faces lit
    Geo.prototype.fin = function (a, b, c, m) { return this.tri(a, b, c, m, null); };

    /* ---------------- the engine: one shader, meshes, a list of things to draw each frame ---------------- */
    const VS = `attribute vec3 p;attribute vec3 n;uniform mat4 vp;uniform mat4 md;varying vec3 vn;varying vec3 wp;
void main(){vec4 w=md*vec4(p,1.);wp=w.xyz;vn=(md*vec4(n,0.)).xyz;gl_Position=vp*w;}`;
    const FS = `precision mediump float;uniform vec4 col;uniform float em;uniform vec4 fl;uniform vec3 eye;uniform vec3 fogc;uniform float glow;
varying vec3 vn;varying vec3 wp;
void main(){vec3 N=normalize(vn);if(!gl_FrontFacing)N=-N;vec3 L=normalize(vec3(-.45,.85,.38));
float d=max(dot(N,L),0.);float h=.5+.5*N.y;vec3 V=normalize(eye-wp);
vec3 lit=col.rgb*(mix(vec3(.3,.26,.4),vec3(.72,.76,.95),h)*.72+d*vec3(1.,.94,.84)*.95+glow);
float rim=pow(1.-max(dot(N,V),0.),3.)*.22;
vec3 c=mix(lit+rim*vec3(.7,.75,1.),col.rgb*1.15,em);c=mix(c,fl.rgb,fl.a);
float f=clamp((length(wp-eye)-16.)/26.,0.,1.);gl_FragColor=vec4(mix(c,fogc,f*.85),col.a);}`;
    function Engine(canvas, o) {
        const keep = !!(o && o.keep), clear = keep || !!(o && o.alpha); // (alpha: a see-through background, drawn live — 🏠 the home's hero)
        const gl = canvas.getContext("webgl", { antialias: true, alpha: clear, premultipliedAlpha: false, preserveDrawingBuffer: keep });
        if (!gl) throw new Error("no WebGL");
        this.gl = gl; this.canvas = canvas;
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        gl.useProgram(pr);
        this.a = { p: gl.getAttribLocation(pr, "p"), n: gl.getAttribLocation(pr, "n") };
        this.u = {}; ["vp", "md", "col", "em", "fl", "eye", "fogc", "glow"].forEach(k => { this.u[k] = gl.getUniformLocation(pr, k); });
        gl.enableVertexAttribArray(this.a.p); gl.enableVertexAttribArray(this.a.n);
        gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
        this.list = []; this.meshes = [];
        this.bg = hex("#120e22");
    }
    Engine.prototype.mesh = function (g) {
        const gl = this.gl, vb = gl.createBuffer(), nb = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.p), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.n), gl.STATIC_DRAW);
        const m = { vb, nb, count: g.p.length / 3 };
        this.meshes.push(m);
        return m;
    };
    // queue one thing: blend 0 solid, 1 see-through, 2 glowing (added light)
    Engine.prototype.draw = function (mesh, m, col, em, alpha, blend, flash, glow) {
        this.list.push({ mesh, m, col, em: em || 0, a: alpha == null ? 1 : alpha, blend: blend || 0, fl: flash || null, glow: glow || 0 });
    };
    Engine.prototype.frame = function (vp, eye) {
        const gl = this.gl, u = this.u;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(this.bg[0], this.bg[1], this.bg[2], this.clearA == null ? 1 : this.clearA); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.fogc, this.bg);
        const NOFL = [0, 0, 0, 0];
        let n = 0;
        for (const pass of [0, 1, 2]) {
            if (pass === 0) { gl.disable(gl.BLEND); gl.depthMask(true); }
            else { gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, pass === 1 ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE); }
            for (const d of this.list) {
                if (d.blend !== pass || d.a <= 0.01) continue;
                gl.bindBuffer(gl.ARRAY_BUFFER, d.mesh.vb); gl.vertexAttribPointer(this.a.p, 3, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, d.mesh.nb); gl.vertexAttribPointer(this.a.n, 3, gl.FLOAT, false, 0, 0);
                gl.uniformMatrix4fv(u.md, false, d.m);
                gl.uniform4f(u.col, d.col[0], d.col[1], d.col[2], d.a);
                gl.uniform1f(u.em, d.em); gl.uniform4fv(u.fl, d.fl || NOFL); gl.uniform1f(u.glow, d.glow);
                gl.drawArrays(gl.TRIANGLES, 0, d.mesh.count); n++;
            }
        }
        gl.depthMask(true);
        this.list = [];
        return n;
    };
    Engine.prototype.free = function () {
        const gl = this.gl;
        this.meshes.forEach(m => { gl.deleteBuffer(m.vb); gl.deleteBuffer(m.nb); });
        this.meshes = [];
        const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    };

    /* ---------------- the models ---------------- */
    const FACTION = {
        Human: { skin: "#e2b48a", cloth: "#3f6fd6", metal: "#b4bccb", trim: "#f0c75a", eye: null },
        Undead: { skin: "#ddd6ba", cloth: "#4a3866", metal: "#77827a", trim: "#7cff9a", eye: "#7cff9a" },
        Mage: { skin: "#e8c09a", cloth: "#6b47cc", metal: "#cdb47a", trim: "#7fe3ff", eye: null },
        Demon: { skin: "#bb3328", cloth: "#2c1b1f", metal: "#3d2c2c", trim: "#ff8a2a", eye: "#ffb83a" },
        Elevate: { skin: "#f2dabd", cloth: "#f5f1e4", metal: "#e9b94b", trim: "#fff0a8", eye: null }
    };
    // a name that says fire, ice, storm…: those colours instead
    const TINTS = [
        [/fire|flame|lava|pyro|blaz|harkon|xana|phoenix|anavin/i, { cloth: "#c9421f", trim: "#ffb02e", magic: "#ff7a1a" }],
        [/ice|water|keyra|sigurd|frost|seas/i, { cloth: "#2f86d0", trim: "#c4f2ff", magic: "#6fd8ff" }],
        [/storm|lightning|air|zeirath|zaheer/i, { cloth: "#4655d6", trim: "#eaf6ff", magic: "#a8e6ff" }],
        [/forest|druid|edelina|bjorn|shaman/i, { cloth: "#3e8a3a", trim: "#d2f57a", magic: "#8cff6a" }],
        [/plague|corruption|malium|morgrane/i, { cloth: "#5a6b28", trim: "#c8ff5a", magic: "#b8ff4a" }],
        [/dark|night|morgana|damned|revenant|vengar|charon/i, { cloth: "#2a2238", trim: "#b46bff", magic: "#b46bff" }],
        [/royal|baron|general|isabella|paladin|inquisitor|tiberius|cleric|lirael|merida/i, { trim: "#ffd24a" }]
    ];
    const SQUAD = /^(archers|assassins|axe throwers|bombers|iron guards|storm mistresses|infantry)$/i;
    // what it fights with: from its picture in the game first, then from its name and how it fights
    const WEAPON_OF = {
        elevateArcher: "bow", demonMage: "spell", demonFat: "spell", mountainsChampion: "claws", ringleaderHero: "hammer", clericHero: "spell",
        general: "mace", hunter: "musket", infantry: "sword", drunkTank: "mug", eliteWarrior: "sword", doubleShield: "shields", butcher: "cleaver",
        fireMage: "spell", waterMage: "spell", bardHero: "violin", charmer: "spell", iceMage: "spell", stormSpearman: "pike", airMage: "spell",
        lightningElemental: "spell", undeadWarrior: "mace", undeadPirate: "sword", gravedigger: "claws", undeadHeadless: "sword", imp: "spell", flyingMonster: "claws"
    };
    function weaponOf(c) {
        if (WEAPON_OF[c.key]) return WEAPON_OF[c.key];
        const n = c.name, k = c.ability.kind, ranged = c.attack === "Ranged";
        const R = [[/arbalist/i, "crossbow"], [/archer|huntress|merida|magic archer/i, "bow"], [/axe thrower/i, "throwaxe"], [/spearthrower/i, "spear"], [/lancer/i, "lance"],
            [/bomber|pyrotechnic|alchemist/i, "bomb"], [/assassin/i, "daggers"], [/monk/i, "fists"], [/butcher|bonebreaker|chieftain|headless|brutallus/i, "axe"],
            [/paladin|tiberius|dark knight|inquisitor|gravedigger/i, "hammer"], [/royal guard|iron guard|baron|a\.d\.e\.p\.t|remus|infantry|bone warrior/i, "swordShield"]];
        for (const [re, w] of R) if (re.test(n)) return w;
        if (ranged) return /Mage|Undead|Elevate|Demon/.test(c.faction) || ["heal", "summon", "blast", "stun", "guard", "shield", "fear"].includes(k) ? "staff" : "bow";
        if (k === "guard" || k === "shield") return "swordShield";
        if (k === "stun") return "hammer";
        return "sword";
    }
    // what it is
    function bodyOf(c) {
        if (c.type === "dummy") return "dummy"; // 🎯 (Warband's Training Dummies)
        const n = c.name;
        if (c.key === "undeadPirate") return "biped";   // Drake, Terror of the Seas: a pirate captain, not a dragon
        if (/dragon|drake/i.test(n)) return "dragon";
        if (/phoenix/i.test(n)) return "bird";
        if (/golem/i.test(n)) return "golem";
        if (/spider/i.test(n)) return "spider";
        if (/toad/i.test(n)) return "toad";
        if (/catapult/i.test(n)) return "siege";
        if (/elemental/i.test(n) && c.key !== "lightningElemental") return "elemental";
        return "biped";
    }
    const PROJ = { bow: "arrow", crossbow: "bolt", musket: "bolt", throwaxe: "axe", spear: "spear", bomb: "bomb", mug: "bomb", staff: "orb", spell: "orb" };

    // a model: its parts grouped by bone and colour (each group: one mesh), and where each bone turns
    function Model(eng) { this.eng = eng; this.g = {}; this.piv = { root: [0, 0, 0] }; this.parent = {}; this.height = 1; }
    Model.prototype.bone = function (name, parent, pivot) { this.parent[name] = parent; this.piv[name] = pivot; return this; };
    Model.prototype.add = function (bone, color, em, fn, blend, alpha) {
        const key = bone + "|" + color + "|" + (em || 0) + "|" + (blend || 0);
        if (!this.g[key]) this.g[key] = { bone, col: hex(color), em: em || 0, geo: new Geo(), blend: blend || 0, alpha: alpha == null ? 1 : alpha };
        fn(this.g[key].geo);
        return this;
    };
    Model.prototype.done = function () {
        // a person's head drawn a little bigger than life (it's the face you tell them apart by)
        if (this.headK) Object.values(this.g).forEach(x => { if (x.bone === "head") for (let i = 0; i < x.geo.p.length; i++) x.geo.p[i] *= this.headK; });
        // 📐 its shape: each bone's corners, once each (glows left out) — the troop book poses them
        // to fit the model in its frame
        const corner = new Set(), bonePts = {};
        Object.values(this.g).forEach(x => {
            if (x.blend === 2) return;
            const q = x.geo.p, list = bonePts[x.bone] = bonePts[x.bone] || [];
            for (let i = 0; i < q.length; i += 3) {
                const v = [q[i], q[i + 1], q[i + 2]], key = x.bone + ":" + v.map(n => Math.round(n * 100)).join(",");
                if (!corner.has(key)) { corner.add(key); list.push(v); }
            }
        });
        this.bonePts = Object.keys(bonePts).length ? bonePts : { root: [[0, 0, 0], [0, this.height, 0]] };
        this.groups = Object.values(this.g).filter(x => x.geo.p.length).map(x => ({ bone: x.bone, col: x.col, em: x.em, blend: x.blend, alpha: x.alpha, mesh: this.eng.mesh(x.geo) }));
        delete this.g;
        // the bones in an order where each comes after its parent
        const order = [], seen = { root: 1 };
        const visit = (b) => { if (seen[b]) return; visit(this.parent[b]); seen[b] = 1; order.push(b); };
        Object.keys(this.parent).forEach(visit);
        this.order = order;
        return this;
    };

    /* ---- 🧍 people: each one's look, from its picture in the game ----
       b: build — W wide, A arms, G legs, belly, fem, skel (bones) · sk skin · hr hair [style, colour] · bd beard [style, colour]
       hd what's on its head (and its colours hc, hc2) · fc face (skull, beast…) · eye glowing eyes
       top chest · arm sleeves · fore forearms · glove hands · leg legs · boot feet · robe / coat (to the ground / the knee)
       tabard, plate (over the chest) · sh shoulders (and pad colour) · cape · back (quiver, barrel, wings…) · tail
       wc weapon colour · scale */
    const STEEL = "#b4bccb", GOLD = "#e0b445", DARK = "#2b2230", LEATHER = "#6a4a2e", WOOD = "#7a5232", BONE = "#e6dfc6";
    const LOOKS = {
        // 😈 Demon
        demonTank: { b: { W: 1.3, A: 1.45, G: 1.3 }, sk: "#b02a22", hd: "hornsBig", hc: "#2a1a1a", eye: "#ffb83a", top: "skin", leg: "#2c1b1f", boot: "#1c1214", sh: "spikes", pad: "#3d2c2c", back: "bat", tail: 1, wc: "#4a4048", scale: 1.2 },
        demonMage: { b: { fem: 1 }, sk: "#c23a2e", hr: ["long", "#1a1214"], hd: "hornsBack", hc: "#2a1a1a", eye: "#ffb83a", top: "#1c1214", arm: "skin", leg: "#2c1b1f", tail: 1, magic: "#ff7a1a" },
        demonFat: { b: { W: 1.3, A: 1.35, G: 1.2, belly: 1 }, sk: "#b02a22", hd: "hornsRam", hc: "#3a2a22", eye: "#ffb83a", top: "skin", leg: "#2c1b1f", sh: "chains", pad: "#6a6a72", cracks: "#ff8a2a", magic: "#ff7a1a", scale: 1.15 },
        // 😇 Elevate
        elevateArcher: { b: { fem: 1 }, hr: ["bun", "#e8c87a"], hd: "tiara", hc: GOLD, top: GOLD, arm: "#f5f1e4", leg: "#f5f1e4", boot: GOLD, sh: "pads", pad: GOLD, back: "angel", wc: GOLD },
        elevateSupport: { b: { fem: 1 }, hr: ["long", "#f4f4f4"], hd: "haloSpikes", hc: "#fff0a8", eye: "#fffbe0", top: "#c9a040", robe: "#f5f1e4", arm: "#f5f1e4", sh: "pads", pad: GOLD, back: "angel", wc: GOLD, magic: "#fff0a8" },
        elevateTank: { b: { W: 1.2, A: 1.25, G: 1.15 }, hd: "full", hc: GOLD, hc2: "#fff0a8", plume: "#f5f1e4", top: GOLD, arm: GOLD, leg: "#c9a040", boot: GOLD, sh: "big", pad: GOLD, cape: "#f5f1e4", back: "angel", wc: GOLD },
        // 🛡️ Human
        humanAdept: { b: { W: 1.45, A: 1.6, G: 1.45 }, hr: ["short", "#d8c8b0"], bd: ["huge", "#d8c8b0"], hd: "goggles", hc: "#c98a3a", top: "#3f6fd6", arm: "#3f6fd6", fore: STEEL, glove: STEEL, leg: "#3f6fd6", boot: STEEL, sh: "big", pad: STEEL, furnace: "#ff8a2a", wc: WOOD, scale: 1.1 },
        alchemist: { b: { fem: 1 }, hr: ["ponytail", "#2a1f1c"], top: "#2f6f5a", leg: "#3a3030", boot: LEATHER, sh: "scarf", pad: "#2f8a7a", wc: "#7cff9a" },
        archer: { hd: "hood", hc: "#2f5aa8", top: LEATHER, arm: "#2f5aa8", fore: LEATHER, leg: "#3a3a48", boot: LEATHER, back: "quiver" },
        assasin: { hd: "hoodMask", hc: "#2f4a8a", top: "#2a3a6a", arm: "#2a3a6a", fore: DARK, leg: "#23284a", boot: DARK, belt: LEATHER },
        axeThrowers: { b: { fem: 1 }, hr: ["long", "#c8401e"], hd: "foxHood", hc: "#e0702a", top: "#3a5ab8", arm: "skin", leg: LEATHER, boot: "#4a3020" },
        baronBenua: { b: { W: 1.15, A: 1.1, belly: 0.6 }, hr: ["short", "#5a3a22"], bd: ["short", "#5a3a22"], top: "#2f6a3a", coat: "#2f6a3a", arm: "#2f6a3a", leg: "#3a2a22", sh: "ruff", pad: "#f4f0e8", belt: GOLD, wc: STEEL },
        bomber: { hd: "morion", hc: STEEL, top: "#d8dce4", arm: "stripes", leg: "#3a3a48", boot: DARK, back: "bombs" },
        mountainsChampion: { b: { W: 1.3, A: 1.4, G: 1.25 }, sk: "#6a4a32", fc: "bear", top: "skin", leg: "#5a3e2a", boot: "#4a3222", sh: "fur", pad: "#5a3e2a", scale: 1.1 },
        butcher: { b: { W: 1.3, A: 1.35, G: 1.15, belly: 1 }, hr: ["bald", "#3a2a1a"], bd: ["mustache", "#3a2a1a"], top: "#e8e4dc", overalls: "#3a5ab8", arm: "skin", leg: "#3a5ab8", boot: DARK, scale: 1.1 },
        ringleaderHero: { b: { W: 1.2, A: 1.3, G: 1.15 }, sk: "#7a5034", hr: ["dreads", "#2a1f1c"], bd: ["short", "#2a1f1c"], top: "skin", leg: "#6a4a32", boot: LEATHER, sh: "collar", pad: GOLD, wc: "#6a6a72" },
        clericHero: { hr: ["short", "#8a5a32"], top: "#f0f0f0", robe: "#2f5aa8", arm: "#2f5aa8", sh: "collar", pad: GOLD, magic: "#ffe27a" },
        general: { hr: ["short", "#eeeeee"], bd: ["long", "#eeeeee"], hd: "crown", hc: GOLD, top: STEEL, arm: STEEL, leg: "#6a6a78", boot: DARK, sh: "big", pad: GOLD, cape: "#8a1f2a", scarf: "#a8263a", wc: GOLD },
        hunter: { b: { fem: 1 }, hr: ["short", "#d8d8e0"], top: "#c8a888", coat: "#c8a888", arm: "#c8a888", leg: "#5a4a3a", boot: LEATHER, sh: "fur", pad: "#f0f0f4" },
        infantry: { hd: "kettle", hc: STEEL, top: STEEL, tabard: "#3f6fd6", arm: "#3f6fd6", fore: STEEL, leg: "#3a3a48", boot: DARK },
        lordInquisitor: { hd: "inquisitor", hc: "#7a1f1f", hc2: GOLD, top: "#7a1f1f", robe: "#5a1616", arm: "#7a1f1f", glove: DARK, wc: GOLD },
        ironGuards: { hd: "full", hc: STEEL, top: STEEL, arm: STEEL, leg: "#7a8290", boot: DARK, tabard: "#3f6fd6", sh: "pads", pad: STEEL, tower: 1 },
        nun: { b: { fem: 1 }, hd: "plumeHood", hc: "#3a4a8a", hc2: GOLD, top: "#f0f0f0", tabard: "#3a4a8a", arm: "#3a4a8a", leg: "#3a4a8a", sh: "pad1", pad: GOLD },
        lancer: { hd: "full", hc: STEEL, hc2: DARK, top: STEEL, arm: STEEL, leg: STEEL, boot: "#7a8290", sh: "big", pad: STEEL, scarf: "#3f6fd6" },
        accurateMerida: { b: { fem: 1 }, hr: ["ponytail", "#c8401e"], top: "#7a4a2a", arm: "skin", leg: "#5a3a22", boot: LEATHER, back: "quiver", wc: "#3e8a3a" },
        monk: { hd: "hood", hc: "#3a4a9a", top: "skin", arm: "skin", fore: "#e8e4dc", leg: "#3a4a9a", boot: LEATHER, belt: "#3a4a9a" },
        drunkTank: { b: { W: 1.3, A: 1.3, G: 1.15, belly: 1 }, hr: ["short", "#c8601e"], bd: ["huge", "#c8601e"], top: "#f0ece0", vest: "#3a4a6a", arm: "#f0ece0", leg: "#4a3a2a", boot: LEATHER, back: "barrel", scale: 1.1 },
        paladin: { hd: "winged", hc: GOLD, top: GOLD, arm: GOLD, leg: "#c9a040", boot: GOLD, sh: "big", pad: GOLD, cape: "#2f5aa8", wc: GOLD },
        pyrotechnician: { hr: ["spiky", "#a83a1e"], hd: "goggles", hc: "#c98a3a", top: "#a8322a", arm: "#a8322a", glove: DARK, leg: "#3a3a48", boot: DARK, back: "bombs" },
        eliteWarrior: { hd: "full", hc: STEEL, plume: "#8a1f2a", top: STEEL, arm: STEEL, leg: STEEL, boot: "#7a8290", sh: "big", pad: STEEL, cape: "#5a3a8a" },
        swordmasterHero: { hr: ["long", "#1a1a22"], top: "#4a4038", plate: GOLD, arm: "#4a4038", leg: "#3a3028", boot: DARK, sh: "pads", pad: "#6a6058" },
        doubleShield: { b: { W: 1.25, A: 1.35, G: 1.2 }, hd: "wideHelm", hc: GOLD, bd: ["short", "#6a3a22"], top: "skin", plate: GOLD, arm: "skin", fore: GOLD, leg: "#6a4a32", boot: GOLD, sh: "big", pad: GOLD, wc: GOLD },
        // 🔮 Mage
        druid: { b: { W: 1.2, A: 1.25, G: 1.15 }, hd: "bearHood", hc: "#e8e8ec", bd: ["long", "#4a2a1a"], top: "#5a4a3a", arm: "skin", leg: "#4a3a2a", boot: "#3a2a1a", sh: "fur", pad: "#e8e8ec", wc: WOOD },
        sandMage: { b: { W: 1.2, belly: 1 }, hd: "hood", hc: "#c8a060", bd: ["long", "#f0f0f0"], top: "#c8a060", robe: "#b08a4a", arm: "#c8a060", magic: "#7fe3ff" },
        forestQueen: { b: { fem: 1 }, hr: ["braids", "#a8602a"], hd: "leafCrown", hc: "#6aa83a", top: "#3e6a2a", robe: "#2f5a22", arm: "#3e6a2a", wc: "#5a3a22", magic: "#8cff6a" },
        fireMage: { b: { fem: 1 }, hr: ["long", "#d0441e"], hd: "tiara", hc: GOLD, top: "#f0e8dc", robe: "#f0e8dc", arm: "#f0e8dc", sh: "pads", pad: "#ff8a2a", magic: "#ff7a1a" },
        waterMage: { b: { fem: 1 }, hr: ["ponytail", "#2a6a8a"], top: "#5a6a8a", arm: "skin", leg: "#2a3040", boot: DARK, magic: "#6fd8ff" },
        bardHero: { b: { fem: 1 }, hr: ["short", "#e8e8e0"], flower: "#ff7aa8", top: "#3a6a3a", arm: "#3a6a3a", leg: "#2f4a2a", boot: LEATHER, magic: "#c8ff5a" },
        magicArcher: { b: { fem: 1 }, hr: ["long", "#e8c87a"], feather: "#ff8a3a", top: "#3a5ab8", arm: "#3a5ab8", leg: "#2a3a6a", boot: LEATHER, back: "quiver", wc: "#7fe3ff" },
        charmer: { b: { fem: 1 }, hd: "hood", hc: "#6a4a2a", hr: ["braids", "#8a3a9a"], top: "#5a2a6a", arm: "skin", leg: "#3a2a3a", boot: LEATHER, magic: "#c060ff" },
        shaman: { sk: "#7a5034", hd: "skullMask", hc: BONE, hr: ["dreads", "#2a1f1c"], top: "#3a3a7a", arm: "skin", leg: "#3a3a5a", boot: LEATHER, wc: WOOD, magic: "#7fe3ff" },
        iceMage: { sk: "#c8e0f0", hr: ["spiky", "#a8e8ff"], bd: ["long", "#a8e8ff"], top: "#2f6aa8", arm: "#2f6aa8", leg: "#24406a", boot: "#c4f2ff", sh: "ice", pad: "#c4f2ff", magic: "#6fd8ff" },
        mageStudent: { hr: ["short", "#6a4a2a"], hd: "wizard", hc: "#2a3a6a", top: "#2a3a8a", robe: "#2a3a8a", arm: "#2a3a8a", sh: "ruff", pad: "#f0f0f0", magic: "#7fe3ff" },
        stormSpearman: { b: { fem: 1 }, hd: "hood", hc: "#3a4050", top: "#4a5060", arm: "#4a5060", leg: "#30343e", boot: DARK, wc: "#c4f2ff" },
        airMage: { hr: ["huge", "#f4f4f4"], bd: ["huge", "#f4f4f4"], top: "#5a3a8a", robe: "#4a2a7a", arm: "#5a3a8a", sh: "beads", pad: "#8a5a32", magic: "#a8e6ff" },
        lightningElemental: { b: { W: 1.2, A: 1.25, G: 1.15 }, hd: "hornedHelm", hc: GOLD, eye: "#a8e6ff", top: "#3a3a4a", plate: GOLD, arm: GOLD, leg: "#3a3a4a", boot: GOLD, sh: "big", pad: GOLD, aura: "#a8e6ff", magic: "#a8e6ff" },
        // 💀 Undead
        undeadJavelin: { b: { skel: 1 }, hd: "kettle", hc: STEEL, top: STEEL, tabard: "#3a4a8a", eye: "#7cff9a" },
        undeadInfantry: { b: { skel: 1 }, hd: "openHelm", hc: STEEL, top: STEEL, tabard: "#3a4a8a", eye: "#7cff9a", sh: "pads", pad: STEEL },
        undeadWarrior: { sk: "#c8c8b8", hd: "hood", hc: "#1c1c24", eye: "#7cff9a", top: "#2a2a34", robe: "#1c1c24", arm: "#2a2a34", wc: GOLD },
        darkKnight: { b: { W: 1.2, A: 1.25, G: 1.15 }, hd: "hood", hc: "#5a1e1e", fc: "dark", eye: "#7cff9a", top: "#3a3028", plate: "#8a6a2a", arm: "#3a3028", leg: "#2a2420", boot: DARK, sh: "big", pad: "#4a3a2a", gem: "#3aff8a", cape: "#5a1e1e" },
        undeadPirate: { fc: "skull", eye: "#7cff9a", hd: "tricorn", hc: "#1a1a22", feather: "#c8282a", bd: ["long", "#f0f0e8"], top: "#2a2a3a", coat: "#2a2a3a", arm: "#2a2a3a", leg: "#3a3028", boot: DARK, belt: GOLD, back: "tentacles", wc: STEEL },
        gravedigger: { b: { W: 1.15, A: 1.2 }, sk: "#5a5070", fc: "ghoul", hc: "#c8b060", eye: "#ffe27a", top: "skin", leg: "#3a3448", boot: "#3a3448", spines: "#c8b060" },
        undeadHeadless: { top: "#3a4a8a", plate: GOLD, arm: GOLD, leg: "#3a4a8a", boot: GOLD, sh: "big", pad: GOLD, wc: "#7cfff0" },
        skeletonWarrior: { b: { skel: 1, W: 1.15 }, top: "#3a3a40", arm: "#3a3a40", sh: "spikes", pad: "#3a3a40", eye: "#3aff8a", aura: "#3aff8a", wc: "#6a6a72" },
        imp: { sk: "#6a5aa8", hd: "horns", hc: "#2a1f3a", eye: "#ffb83a", top: "skin", arm: "skin", leg: "skin", boot: "#4a3a7a", back: "bat", tail: 1, magic: "#ff7a1a" },
        debafferOnMaunt: { b: { skel: 1 }, hd: "hood", hc: "#5a3a8a", eye: "#c060ff", top: "#3a2a4a", robe: "#2a1e3a", sh: "big", pad: "#4a3a5a", magic: "#c060ff" },
        darknessMage: { b: { fem: 1 }, hr: ["long", "#1a3a3a"], eye: "#3aff8a", top: "#5a2a5a", robe: "#3a1a3a", arm: "skin", glove: "#3a1a3a", magic: "#3aff8a" },
        cursedGiant: { b: { W: 1.35, A: 1.45, G: 1.35 }, hd: "spikeHelm", hc: "#1e1e26", eye: "#c060ff", top: "#2a2a32", arm: "#2a2a32", leg: "#2a2a32", boot: "#1e1e26", sh: "spikes", pad: "#1e1e26", gem: "#c060ff", aura: "#c060ff", wc: "#3a3a48", scale: 1.25 },
        necromancer: { sk: "#c0c0b8", hd: "hood", hc: "#3a4a6a", top: "#5a5a62", robe: "#3a4a6a", arm: "#5a5a62", book: "#4a2a1a", magic: "#7cff9a" },
        flyingMonster: { b: { W: 1.15, A: 1.2 }, sk: "#4a4a5a", fc: "wolf", eye: "#ffe27a", top: "skin", leg: "#3a3a48", boot: "#3a3a48", back: "bat", wingCol: "#2a2a3a" },
        undeadPestilence: { hr: ["wild", "#5a3a22"], bd: ["short", "#5a3a22"], top: "#4a3a2a", coat: "#3a2a1a", arm: "#3a2a1a", leg: "#2a2a2a", boot: DARK, sh: "fur", pad: "#3a2a1a", ruff: 1, rat: 1, wc: STEEL },
        cactus: { b: { W: 1.3, A: 1.4, G: 1.3 }, hd: "hornedHelm", hc: "#6a4a32", eye: "#c060ff", top: "#6a4a32", arm: "#6a4a32", leg: "#5a3e2a", boot: "#4a3222", sh: "spikes", pad: "#5a3e2a", gem: "#c060ff", wc: "#5a3e2a", scale: 1.15 },
        undeadMage: { hd: "woodMask", hc: "#5a4430", hc2: "#1c1c1c", eye: "#ff8a2a", top: "#3a3a3a", robe: "#2a2a2a", arm: "#3a3a3a", wc: WOOD, magic: "#ff8a2a" },
        undeadGunner: { b: { skel: 1 }, hd: "hood", hc: "#3a4aa8", hr: ["long", "#a8a8b8"], eye: "#7cff9a", top: "#3a4aa8", plate: GOLD, arm: "#3a4aa8", sh: "pads", pad: GOLD, wc: GOLD }
    };
    /* 👑 the commanders (warband.html's 👑 Commanders page): each their own look, built like a unit (a biped from LOOKS,
       its weapon from WEAPON_OF) and a little bigger. cmdDef(k): the unit-like definition the models are built from. */
    const CMD_LOOKS = {
        rowan: { name: "Captain Rowan", faction: "Human", attack: "Melee", kind: "rally", w: "swordShield",
            L: { b: { W: 1.1, A: 1.1 }, hr: ["short", "#6a4028"], bd: ["short", "#6a4028"], top: STEEL, tabard: "#3f6fd6", arm: "#3f6fd6", fore: STEEL, leg: "#3a3a48", boot: LEATHER, sh: "big", pad: GOLD, belt: GOLD, cape: "#2f5aa8", wc: STEEL, scale: 1.12 } },
        elowen: { name: "Ranger Elowen", faction: "Human", attack: "Ranged", kind: "volley", w: "bow",
            L: { lip: "#a04a4a", b: { fem: 1 }, hd: "hood", hc: "#2f6a3a", hr: ["long", "#f0dca0"], top: "#3e6a2a", arm: LEATHER, fore: LEATHER, leg: "#2f4a2a", boot: LEATHER, back: "quiver", cape: "#2f5a22", belt: LEATHER, wc: WOOD, scale: 1.12 } },
        veyla: { name: "Archmage Veyla", faction: "Mage", attack: "Ranged", kind: "blast", w: "staff",
            L: { lip: "#a04a5a", b: { fem: 1 }, hr: ["long", "#e8e8f4"], hd: "wizard", hc: "#4a2a9a", top: "#6b47cc", robe: "#4a2a9a", arm: "#6b47cc", sh: "collar", pad: GOLD, gem: "#c08aff", magic: "#c08aff", wc: GOLD, scale: 1.12 } },
        brannoc: { name: "Lord Brannoc", faction: "Human", attack: "Melee", kind: "guard", w: "swordShield",
            L: { b: { W: 1.25, A: 1.3, G: 1.2 }, hd: "full", hc: STEEL, hc2: GOLD, plume: "#3f6fd6", top: STEEL, plate: GOLD, arm: STEEL, leg: STEEL, boot: DARK, sh: "big", pad: GOLD, cape: "#1f3a8a", tower: 1, wc: GOLD, scale: 1.22 } },
        kazrek: { name: "Warlord Kazrek", faction: "Demon", attack: "Melee", kind: "strike", w: "axe",
            L: { fierce: 1, b: { W: 1.3, A: 1.45, G: 1.3 }, sk: "#9a2a22", hd: "hornsBig", hc: "#1a1010", eye: "#ffb83a", bd: ["short", "#1a1010"], top: "skin", plate: "#5a2a1a", leg: "#2c1b1f", boot: "#1c1214", sh: "spikes", pad: "#3d2c2c", cape: "#5a1414", tail: 1, cracks: "#ff8a2a", wc: "#4a4048", scale: 1.24 } },
        abbess: { name: "The Pale Abbess", faction: "Undead", attack: "Ranged", kind: "shield", w: "staff",
            L: { lip: "#5a5a66", brow: "#c8c8d0", b: { fem: 1 }, sk: "#e8e4dc", hd: "plumeHood", hc: "#1c1c24", hc2: "#c8c8d0", eye: "#7cff9a", top: "#2a2a34", robe: "#14141a", arm: "#2a2a34", glove: "#14141a", sh: "collar", pad: "#c8c8d0", aura: "#7cff9a", magic: "#7cff9a", wc: "#c8c8d0", scale: 1.12 } },
        ilun: { name: "Seraph Ilun", faction: "Elevate", attack: "Melee", kind: "heal", w: "sword",
            L: { hr: ["long", "#fff4c8"], hd: "haloSpikes", hc: "#fff0a8", eye: "#fffbe0", top: GOLD, robe: "#f5f1e4", arm: "#f5f1e4", fore: GOLD, sh: "pads", pad: GOLD, back: "angel", wc: GOLD, magic: "#fff0a8", aura: "#fff0a8", scale: 1.16 } },
        brakka: { name: "Brakka the Unbroken", faction: "Human", attack: "Melee", kind: "strike", w: "fists",
            L: { fierce: 1, b: { W: 1.35, A: 1.5, G: 1.3 }, sk: "#7a5034", hr: ["bald", "#2a1f1c"], bd: ["huge", "#2a1f1c"], top: "skin", arm: "skin", glove: "#6a4a32", leg: "#5a3e2a", boot: LEATHER, sh: "chains", pad: "#6a6a72", belt: GOLD, scale: 1.2 } },
        nyx: { name: "Nyx Shadowstep", faction: "Human", attack: "Melee", kind: "leap", w: "daggers",
            L: { fierce: 1, b: { fem: 1 }, hd: "hoodMask", hc: "#2a2238", top: "#1c1828", arm: "#1c1828", fore: DARK, leg: "#1c1828", boot: DARK, belt: "#b46bff", scarf: "#b46bff", cape: "#2a2238", wc: "#d8d0ff", scale: 1.1 } },
        sefa: { name: "Oracle Sefa", faction: "Mage", attack: "Ranged", kind: "stun", w: "spell",
            L: { lip: "#6a2a2a", b: { fem: 1 }, sk: "#8a5a3a", hr: ["braids", "#1a1214"], hd: "tiara", hc: "#7fe3ff", top: "#2f86d0", robe: "#1f5a9a", arm: "skin", sh: "beads", pad: GOLD, gem: "#7fe3ff", magic: "#7fe3ff", scale: 1.12 } },
        thessaly: { name: "Mother Thessaly", faction: "Human", attack: "Ranged", kind: "heal", w: "staff",
            L: { lip: "#9a5a58", b: { fem: 1 }, hr: ["bun", "#dcdcdc"], top: "#f0f0f0", robe: "#3e8a3a", arm: "#3e8a3a", sh: "collar", pad: GOLD, book: "#4a2a1a", magic: "#6fe39a", wc: WOOD, scale: 1.12 } },
        // ⚔️ the fight powers
        pyra: { name: "Pyra the Flamecaller", faction: "Mage", attack: "Ranged", kind: "blast", w: "spell",
            L: { lip: "#b0402a", b: { fem: 1 }, hr: ["wild", "#d8432a"], hd: "tiara", hc: "#ffb02e", top: "#a8321e", robe: "#5a1a10", arm: "skin", sh: "collar", pad: "#ffb02e", gem: "#ff7a1a", aura: "#ff7a1a", magic: "#ff7a1a", scale: 1.12 } },
        hild: { name: "Warden Hild", faction: "Human", attack: "Melee", kind: "guard", w: "swordShield",
            L: { lip: "#a05a4a", b: { fem: 1, W: 1.1 }, hd: "winged", hc: STEEL, hr: ["braids", "#e8c878"], top: STEEL, plate: "#b8bcc8", arm: STEEL, leg: "#4a4a58", boot: DARK, sh: "big", pad: STEEL, cape: "#7a2a2a", tower: 1, wc: STEEL, scale: 1.14 } },
        maelis: { name: "Sister Maelis", faction: "Human", attack: "Ranged", kind: "heal", w: "staff",
            L: { lip: "#b05a6a", b: { fem: 1 }, hd: "hood", hc: "#f4eef4", hr: ["long", "#8a5a3a"], top: "#f4eef4", robe: "#d86aa8", arm: "#f4eef4", sh: "beads", pad: "#ff8ac8", gem: "#ff8ac8", magic: "#ff8ac8", wc: "#f0e0c0", scale: 1.1 } },
        morth: { name: "Gravecaller Morth", faction: "Undead", attack: "Ranged", kind: "summon", w: "staff",
            L: { b: { skel: 1 }, hd: "skullMask", hc: "#e8e4dc", eye: "#7cff9a", top: "#24242c", robe: "#121218", arm: "#24242c", sh: "spikes", pad: "#3a3a44", aura: "#7cff9a", magic: "#7cff9a", wc: "#5a5a62", scale: 1.14 } },
        orin: { name: "Beastmaster Orin", faction: "Human", attack: "Melee", kind: "rally", w: "axe",
            L: { fierce: 1, b: { W: 1.25, A: 1.35, G: 1.2 }, hd: "bearHood", hc: "#5a3e2a", bd: ["huge", "#6a4028"], top: "#6a4a32", arm: "skin", leg: "#4a3a2a", boot: LEATHER, sh: "fur", pad: "#8c8f96", belt: LEATHER, wc: STEEL, scale: 1.18 } },
        zeph: { name: "Stormcaller Zeph", faction: "Mage", attack: "Ranged", kind: "stun", w: "staff",
            L: { hr: ["spiky", "#e8f4ff"], bd: ["short", "#e8f4ff"], top: "#2a3a8a", robe: "#1a2460", arm: "#2a3a8a", sh: "collar", pad: "#9fe6ff", gem: "#9fe6ff", aura: "#9fe6ff", magic: "#9fe6ff", wc: "#4a5aa8", scale: 1.12 } },
        isra: { name: "Frost Queen Isra", faction: "Mage", attack: "Ranged", kind: "stun", w: "spell",
            L: { lip: "#7a8aa8", b: { fem: 1 }, sk: "#e8f0f8", hd: "crown", hc: "#bff0ff", hr: ["long", "#f0f8ff"], top: "#5ab0e0", robe: "#2a6a9a", arm: "#5ab0e0", sh: "ice", pad: "#bff0ff", gem: "#bff0ff", magic: "#bff0ff", scale: 1.14 } },
        pell: { name: "Magus Pell", faction: "Mage", attack: "Ranged", kind: "fear", w: "spell",
            L: { hd: "hoodMask", hc: "#3a2252", eye: "#c08aff", top: "#4a2a6a", robe: "#2a1640", arm: "#4a2a6a", glove: DARK, sh: "chains", pad: "#8a8a92", magic: "#c08aff", scale: 1.1 } },
        cass: { name: "Herald Cass", faction: "Human", attack: "Melee", kind: "rally", w: "mace",
            L: { lip: "#a05050", b: { fem: 1 }, hd: "openHelm", hc: GOLD, plume: "#d8432a", hr: ["ponytail", "#2a1a14"], top: STEEL, tabard: "#d8a02a", arm: "#d8a02a", fore: STEEL, leg: "#3a3a48", boot: LEATHER, sh: "pads", pad: GOLD, cape: "#d8432a", wc: GOLD, scale: 1.12 } },
        // 💰 shop and gold
        tobb: { name: "Merchant Tobb", faction: "Human", attack: "Ranged", kind: "volley", w: "mug",
            L: { b: { W: 1.25, A: 1.1, G: 1.3 }, hr: ["bald", "#5a3a22"], bd: ["mustache", "#5a3a22"], top: "#e8dcc0", coat: "#7a4a1a", arm: "#7a4a1a", leg: "#4a3a2a", boot: LEATHER, belt: GOLD, back: "barrel", scale: 1.1 } },
        wick: { name: "Lucky Wick", faction: "Human", attack: "Ranged", kind: "volley", w: "throwaxe",
            L: { hd: "tricorn", hc: "#1a3a2a", feather: "#2fa86a", hr: ["ponytail", "#c8a060"], top: "#f0e6d0", coat: "#2a6a4a", arm: "#2a6a4a", leg: "#2a2a34", boot: DARK, sh: "scarf", pad: "#2fa86a", belt: GOLD, scale: 1.08 } },
        oswin: { name: "Banker Oswin", faction: "Human", attack: "Ranged", kind: "shield", w: "staff",
            L: { hd: "kettle", hc: "#1a1a22", hr: ["short", "#d8d8d8"], bd: ["mustache", "#d8d8d8"], top: "#f0f0f0", coat: "#2a2a3a", arm: "#2a2a3a", leg: "#2a2a3a", boot: DARK, belt: GOLD, gem: GOLD, magic: GOLD, wc: GOLD, scale: 1.08 } },
        bess: { name: "Recruiter Bess", faction: "Human", attack: "Melee", kind: "rally", w: "lance",
            L: { lip: "#a05a4a", b: { fem: 1 }, hd: "openHelm", hc: STEEL, hr: ["ponytail", "#c8482a"], top: STEEL, tabard: "#3fa85a", arm: "#3fa85a", fore: LEATHER, leg: "#3a3a48", boot: LEATHER, sh: "pads", pad: "#3fa85a", belt: LEATHER, scale: 1.1 } },
        durra: { name: "Smith Durra", faction: "Human", attack: "Melee", kind: "stun", w: "hammer",
            L: { fierce: 1, b: { fem: 1, W: 1.3, A: 1.4, G: 1.2 }, hr: ["braids", "#c86a2a"], top: LEATHER, arm: "skin", glove: DARK, leg: "#4a3a2a", boot: DARK, sh: "chains", pad: "#6a6a72", belt: GOLD, wc: "#55575f", scale: 1.06 } },
        amsel: { name: "Tutor Amsel", faction: "Mage", attack: "Ranged", kind: "rally", w: "spell",
            L: { hr: ["bald", "#e8e8e8"], bd: ["long", "#e8e8e8"], top: "#8a6a3a", robe: "#5a3a1a", arm: "#8a6a3a", sh: "collar", pad: "#c8a060", book: "#3a2a6a", magic: "#ffe27a", scale: 1.06 } },
        // 📜 rule-benders
        twins: { name: "The Twins, Ash & Ember", faction: "Human", attack: "Melee", kind: "leap", w: "daggers",
            L: { fierce: 1, hr: ["short", "#1a1a1a"], top: "#d84a2a", tabard: "#2a6ad8", arm: "#d84a2a", fore: "#2a6ad8", leg: "#1c1828", boot: DARK, scarf: "#2a6ad8", belt: "#d84a2a", wc: "#d8d0ff", scale: 1.08 } },
        gerrit: { name: "Marshal Gerrit", faction: "Human", attack: "Melee", kind: "guard", w: "pike",
            L: { b: { W: 1.15, A: 1.15 }, hd: "full", hc: STEEL, hc2: "#d8a02a", plume: "#d8a02a", top: STEEL, plate: "#d8a02a", arm: STEEL, leg: STEEL, boot: DARK, sh: "big", pad: "#d8a02a", cape: "#8a2a2a", wc: STEEL, scale: 1.18 } },
        vane: { name: "Duelist Vane", faction: "Human", attack: "Melee", kind: "strike", w: "sword",
            L: { fierce: 1, hr: ["ponytail", "#2a1a14"], bd: ["short", "#2a1a14"], top: "#f0e6d0", coat: "#8a1a2a", arm: "#8a1a2a", leg: "#1c1c24", boot: DARK, sh: "ruff", pad: "#f0e6d0", cape: "#5a0a14", belt: GOLD, wc: "#e8eef8", scale: 1.1 } }
    };
    Object.keys(CMD_LOOKS).forEach(k => { LOOKS["cmd_" + k] = { face: 1, ...CMD_LOOKS[k].L }; WEAPON_OF["cmd_" + k] = CMD_LOOKS[k].w; });
    /* 🎨 a commander in a skin (warband-core.js SKINS — 2026-12-29): its own look, every colour but its skin, hair and
       lips pulled toward the skin's tint (as light or dark as it was), its glows (magic, aura, gem, eyes) the skin's glow,
       and an aura of it round them. Made once, kept under its own key ("cmd_rowan~ember"). */
    const SKIN_TINT = { ember: ["#ff5a1f", "#ffb02e"], frost: ["#4aa8ff", "#bff0ff"], verdant: ["#3fbf5a", "#a8ff8a"], gilded: ["#e8b030", "#fff0a8"], shadow: ["#6a3ab8", "#c08aff"] };
    const SKIN_KEEP = new Set(["sk", "lip", "brow"]), SKIN_GLOW = new Set(["magic", "aura", "gem", "eye"]);
    const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const hexOf = (c) => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
    function skinLook(L, sk) {
        const T = SKIN_TINT[sk]; if (!T) return L;
        const t = rgbOf(T[0]), out = {};
        Object.keys(L).forEach(key => {
            const v = L[key];
            if (SKIN_KEEP.has(key) || typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) { out[key] = v; return; } // (hair: ["short", "#…"] — kept)
            if (SKIN_GLOW.has(key)) { out[key] = T[1]; return; }
            const c = rgbOf(v), lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, k = 0.35 + lum * 1.05;
            out[key] = hexOf(c.map((x, i) => x * 0.35 + t[i] * k * 0.65));
        });
        out.aura = T[1];
        return out;
    }
    const SKIN_KEYS3 = Object.keys(SKIN_TINT);
    // a commander as a unit-like definition (sk: 🎨 its skin, or none)
    const cmdDef = (k, sk) => {
        const x = CMD_LOOKS[k]; if (!x) return null;
        const key = "cmd_" + k + (SKIN_TINT[sk] ? "~" + sk : "");
        if (!LOOKS[key]) { LOOKS[key] = skinLook(LOOKS["cmd_" + k], sk); WEAPON_OF[key] = x.w; }
        return { key, name: x.name, faction: x.faction, attack: x.attack, ability: { kind: x.kind } };
    };
    // a bent cone: n pieces from m, each turned a little further (cx forward/back, cz to the side), thinner and thinner
    function chain(g, m, len, r, n, cx, cz) {
        for (let i = 0; i < n; i++) {
            g.cyl(r * (1 - (i + 1) / (n + 0.3)), r * (1 - i / (n + 0.3)), len, 6, tr(cp(m), 0, len / 2, 0));
            tr(m, 0, len, 0); rx(m, cx); rz(m, cz);
        }
        return g;
    }
    // a horn: from (x, y, z), leaning out to the side, curling (curl) as it goes
    const horn = (g, side, x, y, z, len, r, lean, curl) => chain(g, rz(at(x, y, z), -side * lean), len, r, 3, curl, -side * 0.15);
    // a person: legs, body, head, arms, what they wear and what they hold
    function biped(M, c, P, w, L) {
        L = L || {};
        const B = L.b || {}, W = (B.W || 1) * (B.fem ? 0.9 : 1), A = (B.A || 1) * (B.fem ? 0.88 : 1), G = (B.G || 1) * (B.fem ? 0.92 : 1), skel = !!B.skel, fem = !!B.fem;
        const headless = c.key === "undeadHeadless", fac = c.faction;
        const sk = L.sk || (skel ? BONE : P.skin), col = (x, d) => (x === "skin" ? sk : x || d);
        const top = col(L.top, fac === "Human" ? P.metal : P.cloth), arm = L.arm === "stripes" ? "#f0f0f0" : col(L.arm, top), fore = col(L.fore, L.arm === "stripes" ? "#c8282a" : arm);
        const leg = col(L.leg, P.cloth), boot = col(L.boot, "#3a2a22"), glove = col(L.glove, sk);
        const robe = L.robe, hip = 0.42, sh = 0.2 * W, add = (b, c2, fn, em, blend, alpha) => M.add(b, c2, em || 0, fn, blend || 0, alpha);
        M.bone("legL", "root", [-0.085 * W, hip, 0]).bone("legR", "root", [0.085 * W, hip, 0]).bone("body", "root", [0, hip, 0])
            .bone("head", "body", [0, 0.78, 0]).bone("armL", "body", [-sh - 0.03, 0.75, 0]).bone("armR", "body", [sh + 0.03, 0.75, 0])
            .bone("wL", "armL", [-sh - 0.03, 0.41, 0]).bone("wR", "armR", [sh + 0.03, 0.41, 0]);
        // legs: thigh, shin, boot (bones, for a skeleton)
        ["legL", "legR"].forEach(b => {
            if (skel) add(b, sk, g => g.cyl(0.024, 0.022, 0.17, 5, at(0, -0.09, 0)).ball(0.036, 5, 4, at(0, -0.19, 0)).cyl(0.022, 0.02, 0.15, 5, at(0, -0.28, 0)).box(0.09, 0.04, 0.15, at(0, -0.39, 0.03)));
            else {
                add(b, leg, g => g.cyl(0.07 * G, 0.058 * G, 0.2, 10, at(0, -0.1, 0)).ball(0.057 * G, 8, 5, at(0, -0.19, 0)).cyl(0.056 * G, 0.048 * G, 0.14, 10, at(0, -0.26, 0)));
                add(b, boot, g => g.cyl(0.058 * G, 0.06 * G, 0.1, 10, at(0, -0.34, 0)).box(0.11 * G, 0.06, 0.19, at(0, -0.39, 0.03)));
            }
        });
        // body: hips, chest (wide at the shoulders), a belly, the neck
        const chest = col(L.top, top);
        if (skel) {
            add("body", sk, g => { g.cyl(0.025, 0.025, 0.3, 5, at(0, 0.2, -0.02)).cyl(0.11 * W, 0.09 * W, 0.06, 7, sc(at(0, 0.02, 0), 1, 1, 0.7)); for (let i = 0; i < 4; i++) g.ring(0.1 * W - i * 0.008, 0.014, 10, 3, sc(at(0, 0.17 + i * 0.055, 0), 1, 1, 0.75)); });
            if (L.top) add("body", chest, g => g.cyl(0.19 * W, 0.15 * W, 0.16, 8, sc(at(0, 0.3, 0), 1, 1, 0.72)));
        } else {
            add("body", col(L.overalls, leg), g => g.cyl(0.15 * W * (fem ? 1.05 : 1), 0.14 * W * (fem ? 1.08 : 1), 0.13, 14, sc(at(0, 0.03, 0), 1, 1, 0.76)));
            add("body", chest, g => g.cyl(0.2 * W, (fem ? 0.13 : 0.15) * W, 0.3, 14, sc(at(0, 0.23, 0), 1, 1, 0.68)).ball(0.2 * W, 14, 5, sc(at(0, 0.38, 0), 1, 0.28, 0.68)));
            if (B.belly) add("body", col(L.overalls || L.vest, chest), g => g.ball(0.17 * W, 12, 8, sc(at(0, 0.15, 0.045 * B.belly), 1, 0.95, 0.88)));
            add("body", sk, g => g.cyl(0.045, 0.05, 0.07, 6, at(0, 0.39, 0)));
        }
        const front = (y) => (0.15 + 0.05 * (y - 0.08) / 0.3) * W * 0.68 + 0.006 + (B.belly && y < 0.3 ? 0.06 * B.belly : 0);
        if (L.plate) add("body", L.plate, g => g.box(0.26 * W, 0.18, 0.03, at(0, 0.27, front(0.27))).box(0.3 * W, 0.04, 0.2 * W * 0.68 * 2 + 0.02, at(0, 0.37, 0)));
        if (L.tabard) add("body", L.tabard, g => g.box(0.18 * W, 0.42, 0.02, at(0, 0.12, front(0.2) + 0.006)).box(0.2 * W, 0.42, 0.02, at(0, 0.12, -front(0.2) - 0.006)));
        if (L.vest && !B.belly) add("body", L.vest, g => g.box(0.09 * W, 0.28, 0.02, at(-0.08 * W, 0.24, front(0.24) + 0.01)).box(0.09 * W, 0.28, 0.02, at(0.08 * W, 0.24, front(0.24) + 0.01)));
        if (L.overalls) add("body", L.overalls, g => [-1, 1].forEach(x => g.box(0.035, 0.16, 0.03, rx(at(x * 0.09 * W, 0.33, front(0.33) + 0.004), -0.25)).box(0.035, 0.2, 0.03, rx(at(x * 0.09 * W, 0.3, -front(0.3) - 0.004), 0.1))));
        if (L.belt !== null && !skel) add("body", L.belt || LEATHER, g => g.cyl(0.152 * W, 0.152 * W, 0.04, 14, sc(at(0, 0.095, 0), 1, 1, B.belly ? 1.05 : 0.78)).box(0.05, 0.045, 0.02, at(0, 0.095, 0.152 * W * (B.belly ? 1.05 : 0.78) + 0.005)));
        if (L.robe) add("body", L.robe, g => g.cyl(0.16 * W, 0.3 * W, 0.42, 16, at(0, -0.2, 0)).cyl(0.31 * W, 0.31 * W, 0.03, 16, at(0, -0.405, 0)));
        if (L.coat) add("body", L.coat, g => g.cyl(0.17 * W, 0.24 * W, 0.3, 16, at(0, -0.1, 0)));
        if (L.furnace) add("body", L.furnace, g => g.box(0.16, 0.1, 0.02, at(0, 0.2, front(0.2) + 0.01)), 1);
        if (L.gem) add("body", L.gem, g => g.ball(0.04, 6, 4, at(0, 0.26, front(0.26) + 0.03)), 1);
        if (L.cracks) add("body", L.cracks, g => g.box(0.02, 0.18, 0.02, rz(at(-0.06, 0.16, front(0.16) + 0.05), 0.4)).box(0.02, 0.14, 0.02, rz(at(0.07, 0.2, front(0.2) + 0.04), -0.5)), 1);
        if (L.aura) add("body", L.aura, g => g.ring(0.26 * W, 0.012, 14, 3, at(0, 0.02, 0)).ring(0.22 * W, 0.01, 12, 3, rx(at(0, 0.3, 0), 0.25)), 1, 2, 0.8);
        if (L.spines) add("body", L.spines, g => { for (let i = 0; i < 4; i++) g.cyl(0, 0.035, 0.12, 5, rx(at(0, 0.12 + i * 0.08, -0.12 * W), -0.9)); });
        // shoulders
        const shL = [-sh - 0.03, 0.34], pad = L.pad || P.metal;
        if (L.sh === "pads" || L.sh === "big" || L.sh === "spikes" || L.sh === "ice") {
            const r = L.sh === "pads" ? 0.075 : 0.1;
            add("body", pad, g => [-1, 1].forEach(s => g.ball(r * W, 7, 5, sc(at(s * -shL[0], shL[1], 0), 1.15, 0.75, 1.1))));
            if (L.sh === "big") add("body", L.hc2 || GOLD, g => [-1, 1].forEach(s => g.ring(r * W * 1.1, 0.012, 10, 3, sc(at(s * -shL[0], shL[1] - 0.02, 0), 1, 1, 1))));
            if (L.sh === "spikes" || L.sh === "ice") add("body", L.sh === "ice" ? "#c4f2ff" : "#d8d0c0", g => [-1, 1].forEach(s => { g.cyl(0, 0.035, 0.16, 5, rz(at(s * (-shL[0] + 0.02), shL[1] + 0.09, 0), -s * 0.5)); g.cyl(0, 0.03, 0.12, 5, rz(at(s * (-shL[0] - 0.03), shL[1] + 0.06, -0.04), -s * 0.9)); }), L.sh === "ice" ? 0.4 : 0);
        }
        if (L.sh === "pad1") add("body", pad, g => g.ball(0.09 * W, 7, 5, sc(at(-shL[0], shL[1], 0), 1.2, 0.8, 1.15)));
        if (L.sh === "fur") add("body", pad, g => g.ring(0.14 * W, 0.06, 12, 5, sc(at(0, 0.37, 0), 1, 1, 0.8)));
        if (L.sh === "ruff" || L.ruff) add("body", L.ruff ? "#f4f0e8" : pad, g => g.ring(0.075, 0.035, 12, 4, at(0, 0.405, 0)));
        if (L.sh === "collar") add("body", pad, g => g.ring(0.13 * W, 0.03, 12, 4, sc(at(0, 0.37, 0), 1, 0.7, 0.8)));
        if (L.sh === "scarf" || L.scarf) add("body", L.scarf || pad, g => g.ring(0.075, 0.04, 12, 5, at(0, 0.385, 0)).box(0.07, 0.2, 0.03, rz(at(0.04, 0.26, front(0.26) + 0.03), 0.15)));
        if (L.sh === "chains") add("body", pad, g => { [-1, 1].forEach(s => g.box(0.05, 0.07, 0.02, rz(at(s * 0.05, 0.3, front(0.3) + 0.02), s * 0.8))); g.ring(0.14 * W, 0.04, 12, 4, sc(at(0, 0.38, 0), 1, 0.8, 0.85)); });
        if (L.sh === "beads") add("body", pad, g => { for (let i = 0; i < 9; i++) { const a = Math.PI * (0.15 + 0.7 * i / 8); g.ball(0.025, 5, 3, at(Math.cos(a) * 0.1, 0.36 - Math.sin(a) * 0.1, front(0.3) + 0.01)); } });
        if (L.cape) add("body", L.cape, g => g.box(0.34 * W, 0.6, 0.02, rx(at(0, 0.03, -0.15 * W - 0.01), 0.12)).box(0.3 * W, 0.04, 0.12 * W, at(0, 0.335, -0.09 * W)));
        // what's on its back
        if (L.back === "quiver") add("body", LEATHER, g => g.cyl(0.04, 0.04, 0.3, 6, rz(at(0.06, 0.27, -0.16 * W), 0.45))).add("body", "#f0f0f0", 0, g => { for (let i = 0; i < 3; i++) g.fin([0, 0, 0], [0.03, 0.06, 0], [-0.01, 0.06, 0], at(0.14 + i * 0.015, 0.45 - i * 0.01, -0.16 * W - 0.01 * i)); });
        if (L.back === "barrel") add("body", WOOD, g => g.cyl(0.14, 0.14, 0.32, 10, rz(at(0, 0.3, -0.24 * W), Math.PI / 2))).add("body", "#55575f", 0, g => g.ring(0.142, 0.012, 12, 3, rz(at(-0.1, 0.3, -0.24 * W), Math.PI / 2)).ring(0.142, 0.012, 12, 3, rz(at(0.1, 0.3, -0.24 * W), Math.PI / 2)));
        if (L.back === "bombs") add("body", DARK, g => { [-1, 1].forEach(s => g.ball(0.055, 6, 4, at(s * 0.11 * W, 0.06, 0.1 * W))); });
        if (L.back === "tentacles") add("body", "#7a5a7c", g => { for (let i = 0; i < 5; i++) { const a = -1.1 + i * 0.55; chain(g, rz(rx(at(Math.sin(a) * 0.1, 0.24, -0.14 * W), -1.6), a * 1.1), 0.1, 0.075, 6, 0.42, 0); } });
        if (L.rat) add("body", "#4a4a4a", g => g.ball(0.05, 6, 4, sc(at(-shL[0] + 0.02, shL[1] + 0.07, -0.02), 1, 0.8, 1.5)).cyl(0, 0.02, 0.09, 4, rx(at(-shL[0] + 0.02, shL[1] + 0.08, 0.08), Math.PI / 2)).cyl(0.005, 0.012, 0.16, 4, rx(at(-shL[0] + 0.02, shL[1] + 0.03, -0.12), -1.2)));
        if (L.back === "angel" || L.back === "bat") {
            M.bone("wingL", "body", [-0.07, 0.72, -0.13 * W]).bone("wingR", "body", [0.07, 0.72, -0.13 * W]);
            [["wingL", -1], ["wingR", 1]].forEach(([b, s]) => {
                if (L.back === "angel") {
                    const bar = (t) => [s * 0.52 * t, 0.3 * t, -0.1 * t];
                    add(b, "#fffaf0", g => { for (let i = 0; i < 9; i++) { const t = 0.12 + i * 0.11, r = bar(t), tip = [s * (0.1 + 0.62 * t), -0.34 + 0.5 * t * t, -0.06 - 0.06 * t]; g.fin(r, [r[0] + s * 0.09, r[1] + 0.04, r[2]], tip).fin(r, tip, [tip[0] - s * 0.1, tip[1] + 0.07, tip[2]]); } }, 0.45);
                    add(b, "#efe2bd", g => { for (let i = 0; i < 5; i++) { const t = 0.3 + i * 0.16, r = bar(t); g.fin(r, [r[0] + s * 0.06, r[1] + 0.02, r[2] + 0.01], [s * (0.05 + 0.5 * t), r[1] - 0.17, r[2] + 0.015]); } }, 0.35);
                    add(b, L.pad || GOLD, g => g.cyl(0.018, 0.026, 0.6, 6, rz(at(s * 0.26, 0.15, -0.05), -s * 1.05)), 0.2);
                } else {
                    const wc = L.wingCol || "#3a1c22";
                    add(b, wc, g => g.fin([0, 0, 0], [s * 0.58, 0.32, -0.12], [s * 0.46, -0.08, -0.1]).fin([0, 0, 0], [s * 0.46, -0.08, -0.1], [s * 0.36, -0.3, -0.06]).fin([0, 0, 0], [s * 0.36, -0.3, -0.06], [s * 0.1, -0.28, -0.04]));
                    add(b, sk, g => g.box(0.6, 0.03, 0.03, rz(at(s * 0.28, 0.15, -0.06), s * 0.5)).box(0.03, 0.4, 0.03, rz(at(s * 0.5, -0.02, -0.08), s * 0.2)));
                }
            });
        }
        if (L.tail) { M.bone("tail", "body", [0, 0.5, -0.12 * W]); add("tail", sk, g => chain(g, rx(at(0, 0, 0), -2.2), 0.12, 0.035, 4, 0.4, 0)); }
        // head
        const H = L.hc || P.metal, H2 = L.hc2 || DARK, eye = L.eye || (fac === "Undead" && !L.hr ? P.eye : null);
        if (headless) add("head", P.trim === "#7cff9a" ? "#7cfff0" : P.trim, g => g.cyl(0.02, 0.09, 0.22, 7, at(0, 0.1, 0)).cyl(0.01, 0.05, 0.14, 5, at(0.03, 0.2, -0.02)), 1, 2, 0.9);
        else if (skel || L.fc === "skull") {
            add("head", BONE, g => g.ball(0.112, 8, 6, sc(at(0, 0.13, 0), 0.92, 1, 1)).box(0.11, 0.05, 0.09, at(0, 0.045, 0.04)));
            add("head", "#1a1420", g => g.box(0.04, 0.035, 0.02, at(-0.042, 0.13, 0.1)).box(0.04, 0.035, 0.02, at(0.042, 0.13, 0.1)).box(0.025, 0.03, 0.02, at(0, 0.09, 0.105)));
        } else if (L.fc === "bear" || L.fc === "wolf") {
            const wolf = L.fc === "wolf";
            add("head", sk, g => g.ball(0.13, 8, 6, sc(at(0, 0.12, 0), 1, 0.95, 1)).box(0.1, 0.08, 0.14, at(0, 0.08, wolf ? 0.16 : 0.12)));
            add("head", wolf ? "#d88a9a" : sk, g => wolf ? [-1, 1].forEach(s => g.cyl(0, 0.06, 0.22, 4, rz(at(s * 0.09, 0.3, -0.02), -s * 0.35))) : [-1, 1].forEach(s => g.ball(0.045, 6, 4, at(s * 0.09, 0.24, -0.01))));
            add("head", DARK, g => g.box(0.04, 0.03, 0.03, at(0, 0.11, wolf ? 0.235 : 0.195)));
            add("head", "#f0f0e8", g => [-1, 1].forEach(s => g.cyl(0, 0.012, 0.04, 4, at(s * 0.03, 0.03, wolf ? 0.2 : 0.17))));
        } else if (L.fc === "ghoul") {
            add("head", sk, g => g.ball(0.12, 8, 6, sc(at(0, 0.1, 0.05), 0.85, 0.75, 1.4)).box(0.1, 0.04, 0.12, at(0, 0.02, 0.12)));
            add("head", H, g => { for (let i = 0; i < 3; i++) g.cyl(0, 0.03, 0.12, 5, rx(at(0, 0.18, -0.02 - i * 0.07), -0.5 - i * 0.3)); [-1, 1].forEach(s => g.cyl(0, 0.03, 0.12, 5, rz(at(s * 0.1, 0.14, 0), -s * 1.1))); });
            add("head", "#f0f0e8", g => { for (let i = -2; i <= 2; i++) g.cyl(0, 0.008, 0.03, 3, rx(at(i * 0.018, 0.035, 0.18), Math.PI)); });
        } else {
            add("head", sk, g => g.ball(0.112, 9, 7, sc(at(0, 0.12, 0), 0.94, 1.05, 1)).box(0.028, 0.045, 0.04, at(0, 0.105, 0.112)));
            if (!eye && L.face) add("head", "#f4efe6", g => g.box(0.038, 0.026, 0.014, at(-0.042, 0.13, 0.103)).box(0.038, 0.026, 0.014, at(0.042, 0.13, 0.103))); // 👑 (whites)
            if (!eye) add("head", L.fc === "dark" ? "#120c10" : "#1a1420", g => L.face ? g.box(0.017, 0.022, 0.014, at(-0.038, 0.129, 0.107)).box(0.017, 0.022, 0.014, at(0.046, 0.129, 0.107)) : g.box(0.026, 0.028, 0.02, at(-0.042, 0.13, 0.102)).box(0.026, 0.028, 0.02, at(0.042, 0.13, 0.102)));
            // 👑 a fuller face (the commanders): brows (cross ones if fierce) and a mouth
            if (L.face) {
                const br = L.brow || (L.hr && L.hr[0] !== "bald" ? L.hr[1] : L.bd ? L.bd[1] : "#3a2a1a"), tilt = L.fierce ? 0.3 : -0.1;
                add("head", br, g => g.box(0.044, 0.012, 0.016, rz(at(-0.044, 0.16, 0.101), -tilt)).box(0.044, 0.012, 0.016, rz(at(0.044, 0.16, 0.101), tilt)));
                add("head", L.lip || "#7a3a34", g => g.box(L.fierce ? 0.05 : 0.04, 0.01, 0.014, at(0, 0.068, 0.099)));
            }
        }
        if (eye && !headless && L.face) add("head", L.brow || "#1a1214", g => { const tilt = L.fierce ? 0.3 : -0.1; g.box(0.044, 0.012, 0.016, rz(at(-0.044, 0.157, 0.101), -tilt)).box(0.044, 0.012, 0.016, rz(at(0.044, 0.157, 0.101), tilt)).box(0.045, 0.01, 0.014, at(0, 0.068, 0.099)); });
        if (eye && !headless) add("head", eye, g => g.box(0.034, 0.022, 0.02, at(-0.042, 0.13, L.fc === "bear" || L.fc === "wolf" ? 0.122 : L.fc === "ghoul" ? 0.14 : 0.106)).box(0.034, 0.022, 0.02, at(0.042, 0.13, L.fc === "bear" || L.fc === "wolf" ? 0.122 : L.fc === "ghoul" ? 0.14 : 0.106)), 1);
        // hair and beard
        const [hs, hcol] = L.hr || [], [bs, bcol] = L.bd || [];
        if (hs && hs !== "bald") {
            add("head", hcol, g => {
                if (hs !== "huge") g.ball(0.121, 9, 5, sc(at(0, 0.148, -0.018), 1, 0.86, 1));
                if (hs === "long") g.box(0.2, 0.32, 0.06, at(0, -0.01, -0.08)).box(0.05, 0.22, 0.05, at(-0.095, 0.05, -0.01)).box(0.05, 0.22, 0.05, at(0.095, 0.05, -0.01));
                if (hs === "ponytail") g.ball(0.04, 6, 4, at(0, 0.2, -0.1)).cyl(0.02, 0.045, 0.3, 6, rx(at(0, 0.06, -0.16), 0.3));
                if (hs === "braids") [-1, 1].forEach(s => g.cyl(0.022, 0.032, 0.32, 5, at(s * 0.1, -0.04, 0.03)));
                if (hs === "bun") g.ball(0.06, 7, 5, at(0, 0.21, -0.09));
                if (hs === "wild") g.ball(0.16, 9, 6, sc(at(0, 0.16, -0.085), 1.15, 0.95, 1.0));
                if (hs === "huge") g.ball(0.2, 9, 6, sc(at(0, 0.2, -0.06), 1.45, 0.85, 1)).ball(0.12, 7, 5, sc(at(-0.2, 0.12, -0.04), 1, 0.7, 1)).ball(0.12, 7, 5, sc(at(0.2, 0.12, -0.04), 1, 0.7, 1));
                if (hs === "spiky") for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 2.2; g.cyl(0, 0.035, 0.14, 4, rz(rx(at(Math.sin(a) * 0.08, 0.22, -0.02), -0.25), -a * 0.6)); }
                if (hs === "dreads") { g.ball(0.07, 6, 4, at(0, 0.24, -0.02)); for (let i = 0; i < 7; i++) { const a = Math.PI * (0.1 + 0.8 * i / 6); g.cyl(0.015, 0.02, 0.24, 4, at(Math.cos(a) * 0.11, 0.02, -Math.sin(a) * 0.1)); } }
            }, hs === "spiky" && hcol === "#a8e8ff" ? 0.35 : 0);
        }
        if (bs) add("head", bcol, g => {
            if (bs === "mustache") g.box(0.12, 0.025, 0.03, at(0, 0.075, 0.11));
            else { g.ball(0.072, 7, 5, sc(at(0, 0.045, 0.07), 1.15, 0.95, 0.8)); g.box(0.12, 0.025, 0.03, at(0, 0.08, 0.11)); }
            if (bs === "long") g.cyl(0.065, 0.015, 0.2, 6, at(0, -0.06, 0.08));
            if (bs === "huge") g.cyl(0.1, 0.02, 0.3, 7, at(0, -0.08, 0.08)).ball(0.09, 7, 5, sc(at(0, 0.03, 0.07), 1.3, 0.9, 0.9));
        });
        if (L.flower) add("head", L.flower, g => g.ball(0.035, 6, 4, at(0.09, 0.2, 0.04)), 0.3);
        if (L.feather && L.hd !== "tricorn") add("head", L.feather, g => g.fin([0, 0, 0], [0.02, 0.18, -0.06], [0.05, 0.02, -0.02], at(0.1, 0.18, -0.02)));
        // what's on its head
        const hd = L.hd;
        if (hd === "kettle") add("head", H, g => g.cyl(0.2, 0.2, 0.015, 12, at(0, 0.2, 0)).ball(0.13, 9, 5, sc(at(0, 0.2, 0), 1, 0.72, 1)));
        if (hd === "full" || hd === "winged" || hd === "spikeHelm" || hd === "openHelm") {
            const open = hd === "openHelm";
            add("head", H, g => g.cyl(0.132, 0.125, open ? 0.12 : 0.22, 9, at(0, open ? 0.19 : 0.13, 0)).ball(0.132, 9, 4, sc(at(0, 0.24, 0), 1, 0.55, 1)));
            if (!open) add("head", H2 === DARK && hd !== "full" ? DARK : "#14101a", g => g.box(0.18, 0.022, 0.02, at(0, 0.15, 0.128)).box(0.022, 0.09, 0.02, at(0, 0.11, 0.128)));
            if (L.plume) add("head", L.plume, g => g.box(0.035, 0.1, 0.26, at(0, 0.32, -0.03)));
            if (hd === "winged") add("head", L.hc2 || "#fff0a8", g => [-1, 1].forEach(s => g.fin([0, 0, 0], [s * 0.04, 0.22, -0.1], [s * 0.02, 0.02, -0.16], at(s * 0.135, 0.16, 0)).fin([0, 0, 0], [s * 0.05, 0.16, -0.02], [s * 0.04, 0.22, -0.1], at(s * 0.135, 0.16, 0))), 0.2);
            if (hd === "spikeHelm") add("head", H, g => { for (let i = -2; i <= 2; i++) g.cyl(0, 0.03, 0.14, 4, rz(at(i * 0.05, 0.3, -0.01), -i * 0.25)); });
        }
        if (hd === "hornedHelm") add("head", H, g => horn(horn(g.cyl(0.132, 0.125, 0.2, 9, at(0, 0.14, 0)).ball(0.132, 9, 4, sc(at(0, 0.24, 0), 1, 0.55, 1)), -1, -0.12, 0.2, 0, 0.12, 0.045, 1.0, -0.45), 1, 0.12, 0.2, 0, 0.12, 0.045, 1.0, -0.45));
        if (hd === "hood" || hd === "hoodMask" || hd === "inquisitor" || hd === "plumeHood") {
            add("head", H, g => g.ball(0.15, 10, 7, sc(at(0, 0.14, -0.07), 1.02, 1.06, 1.05)).ring(0.105, 0.025, 12, 4, sc(rx(at(0, 0.13, 0.055), Math.PI / 2), 1, 1, 1.2)).cyl(0, 0.07, 0.14, 6, rx(at(0, 0.12, -0.22), -1.3)).cyl(0.12, 0.16, 0.08, 10, sc(at(0, 0.0, -0.03), 1, 1, 0.7)));
            if (hd === "hoodMask") add("head", "#1a1a2a", g => g.box(0.17, 0.07, 0.03, at(0, 0.065, 0.1)));
            if (hd === "inquisitor") add("head", H2, g => g.box(0.16, 0.2, 0.03, at(0, 0.11, 0.108)).cyl(0, 0.04, 0.08, 4, at(0, 0.24, 0.1)), 0.15).add("head", "#14101a", 0, g => g.box(0.12, 0.02, 0.02, at(0, 0.14, 0.125)));
            if (hd === "plumeHood") add("head", H2, g => g.ball(0.13, 9, 5, sc(at(0, 0.18, 0), 1, 0.6, 1)).fin([0, 0, 0], [0, 0.15, -0.08], [0, 0.01, -0.17], at(0, 0.23, 0.05)).fin([0, 0, 0], [0.02, 0.13, 0.04], [0, 0.15, -0.08], at(0, 0.23, 0.05)), 0.15);
        }
        if (hd === "wizard") add("head", H, g => g.cyl(0.25, 0.25, 0.015, 12, at(0, 0.2, 0)).cyl(0, 0.13, 0.36, 9, rx(at(0, 0.38, -0.04), -0.3)));
        if (hd === "crown") add("head", H, g => { g.ring(0.112, 0.018, 12, 4, at(0, 0.21, 0)); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.cyl(0, 0.022, 0.07, 4, at(Math.cos(a) * 0.112, 0.25, Math.sin(a) * 0.112)); } }, 0.15);
        if (hd === "tiara") add("head", H, g => g.ring(0.118, 0.01, 14, 3, rx(at(0, 0.19, 0.0), 0.15)).cyl(0, 0.022, 0.08, 4, at(0, 0.25, 0.1)), 0.2);
        if (hd === "leafCrown") add("head", H, g => { g.ring(0.118, 0.012, 14, 3, at(0, 0.2, 0)); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.fin([0, 0, 0], [0.03, 0.08, 0], [-0.03, 0.08, 0], ry(at(Math.cos(a) * 0.118, 0.2, Math.sin(a) * 0.118), -a)); } });
        if (hd === "tricorn") add("head", H, g => g.cyl(0.21, 0.21, 0.05, 3, ry(at(0, 0.22, -0.01), Math.PI / 2)).ball(0.125, 9, 5, sc(at(0, 0.22, 0), 1, 0.7, 1))).add("head", L.feather || "#c8282a", 0, g => g.fin([0, 0, 0], [0.04, 0.18, -0.1], [0.06, 0.02, -0.04], at(0.1, 0.26, -0.03)));
        if (hd === "morion" || hd === "wideHelm") add("head", H, g => g.ball(0.13, 9, 5, sc(at(0, 0.19, 0), 1, 0.85, 1)).cyl(0.17, 0.2, 0.03, 12, sc(at(0, 0.16, 0), 0.8, 1, 1.15)).box(0.025, 0.09, 0.26, at(0, 0.27, 0)), hd === "wideHelm" ? 0.1 : 0);
        if (hd === "goggles") add("head", H, g => [-1, 1].forEach(s => g.ring(0.03, 0.01, 10, 3, rx(at(s * 0.045, 0.165, 0.1), Math.PI / 2)))).add("head", "#bfe8ff", 0.4, g => [-1, 1].forEach(s => g.cyl(0.03, 0.03, 0.01, 8, rx(at(s * 0.045, 0.165, 0.1), Math.PI / 2))));
        if (hd === "hornsBig") add("head", H, g => [-1, 1].forEach(s => horn(g, s, s * 0.09, 0.2, -0.02, 0.11, 0.05, 1.5, 0.5)));
        if (hd === "hornsBack" || hd === "horns") add("head", H, g => [-1, 1].forEach(s => horn(g, s, s * 0.07, 0.2, 0, hd === "horns" ? 0.07 : 0.09, 0.035, 0.4, -0.55)));
        if (hd === "hornsRam") add("head", H, g => [-1, 1].forEach(s => { horn(g, s, s * 0.1, 0.17, -0.02, 0.08, 0.05, 2.2, 0.75); })).add("head", "#6a6a72", 0, g => g.ring(0.118, 0.02, 12, 4, at(0, 0.18, 0)));
        if (hd === "foxHood") add("head", H, g => g.ball(0.135, 9, 5, sc(at(0, 0.2, -0.03), 1, 0.65, 1.1)).box(0.08, 0.06, 0.1, at(0, 0.22, 0.12)).box(0.22, 0.34, 0.04, at(0, 0.0, -0.13)).cyl(0, 0.04, 0.09, 4, at(-0.08, 0.3, -0.02)).cyl(0, 0.04, 0.09, 4, at(0.08, 0.3, -0.02)));
        if (hd === "bearHood") add("head", H, g => g.ball(0.15, 9, 5, sc(at(0, 0.21, -0.03), 1, 0.65, 1.1)).box(0.1, 0.07, 0.1, at(0, 0.22, 0.13)).ball(0.04, 6, 4, at(-0.1, 0.29, -0.04)).ball(0.04, 6, 4, at(0.1, 0.29, -0.04)).box(0.28, 0.42, 0.05, at(0, -0.05, -0.14))).add("head", DARK, 0, g => g.box(0.04, 0.03, 0.02, at(0, 0.24, 0.18)));
        if (hd === "haloSpikes") add("head", H, g => { g.ring(0.15, 0.012, 16, 3, rx(at(0, 0.22, -0.1), -1.2)); for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.4; g.cyl(0, 0.018, 0.2, 4, rz(at(Math.sin(a) * 0.13, 0.22 + Math.cos(a) * 0.1, -0.12), -a)); } }, 1, 2, 0.9);
        if (hd === "skullMask") add("head", H, g => { g.ball(0.12, 8, 5, sc(at(0, 0.16, 0.05), 1, 0.9, 1.05)).box(0.08, 0.06, 0.08, at(0, 0.08, 0.13)); [-1, 1].forEach(s => horn(g, s, s * 0.08, 0.24, 0.02, 0.08, 0.035, 1.3, 0.4)); })
            .add("head", "#1a1420", 0, g => g.box(0.035, 0.03, 0.02, at(-0.04, 0.17, 0.165)).box(0.035, 0.03, 0.02, at(0.04, 0.17, 0.165)));
        if (hd === "woodMask") add("head", H, g => g.box(0.2, 0.28, 0.07, at(0, 0.12, 0.08))).add("head", H2, 0, g => [-1, 1].forEach(s => horn(g, s, s * 0.08, 0.25, 0.06, 0.09, 0.04, 0.5, -0.2)));
        // arms (bones, for a skeleton) and hands
        ["armL", "armR"].forEach(b => {
            if (skel) { add(b, sk, g => g.cyl(0.022, 0.02, 0.17, 5, at(0, -0.09, 0)).ball(0.03, 5, 4, at(0, -0.18, 0)).cyl(0.02, 0.018, 0.15, 5, at(0, -0.26, 0)).ball(0.04, 6, 4, at(0, -0.34, 0))); if (L.arm) add(b, arm, g => g.ball(0.06, 6, 4, sc(at(0, -0.02, 0), 1.1, 0.8, 1.1))); return; }
            add(b, arm, g => g.ball(0.058 * A, 9, 6, at(0, -0.01, 0)).cyl(0.056 * A, 0.048 * A, 0.18, 10, at(0, -0.09, 0)));
            add(b, fore, g => g.ball(0.049 * A, 8, 5, at(0, -0.18, 0)).cyl(0.05 * A, 0.042 * A, 0.15, 10, at(0, -0.255, 0)));
            add(b, glove, g => g.ball(w === "fists" || w === "claws" ? 0.062 * A : 0.048 * A, 7, 5, sc(at(0, -0.345, 0), 1, 1.1, 1)));
        });
        weapon(M, w, P, L);
        M.height = 0.95;
        M.kind = "biped";
        M.headK = 1.14;
        if (L.scale) M.scale = L.scale;
    }
    // what's in its hands: the right hand's on bone wR, the left's on wL (both at the hand)
    function weapon(M, w, P, L) {
        L = L || {};
        const steel = "#d8dde8", wood = WOOD, dark = DARK, wc = L.wc, trim = L.pad || P.trim, magic = P.magic || P.trim;
        if (w === "sword" || w === "swordShield") M.add("wR", wc || steel, wc && /^#7c/.test(wc) ? 0.8 : 0, g => g.box(0.05, 0.012, 0.52, at(0, 0, 0.32)).cyl(0, 0.025, 0.06, 4, rx(at(0, 0, 0.61), Math.PI / 2)))
            .add("wR", trim, 0, g => g.box(0.18, 0.035, 0.035, at(0, 0, 0.05)).box(0.03, 0.03, 0.1, at(0, 0, -0.02)).ball(0.025, 5, 3, at(0, 0, -0.08)));
        if (w === "swordShield") {
            const sh = L.wc === WOOD ? WOOD : P.metal;
            if (L.tower) M.add("wL", sh, 0, g => g.box(0.3, 0.5, 0.04, at(0, 0.02, 0.1))).add("wL", L.hc2 || "#3f6fd6", 0, g => g.box(0.2, 0.36, 0.05, at(0, 0.02, 0.11)));
            else M.add("wL", sh, 0, g => g.cyl(0.18, 0.18, 0.04, 12, rx(at(0, 0.03, 0.1), Math.PI / 2))).add("wL", trim, 0, g => g.ring(0.18, 0.018, 14, 3, rx(at(0, 0.03, 0.1), Math.PI / 2)).ball(0.04, 6, 4, at(0, 0.03, 0.13)));
        }
        if (w === "shields") ["wL", "wR"].forEach(b => M.add(b, wc || GOLD, 0.1, g => g.cyl(0.17, 0.17, 0.04, 12, rx(at(0, 0.03, 0.1), Math.PI / 2))).add(b, "#8a6a2a", 0, g => g.ring(0.17, 0.018, 14, 3, rx(at(0, 0.03, 0.1), Math.PI / 2)).cyl(0, 0.05, 0.08, 6, rx(at(0, 0.03, 0.15), Math.PI / 2))));
        if (w === "axe") M.add("wR", wood, 0, g => g.box(0.04, 0.04, 0.62, at(0, 0, 0.22))).add("wR", wc || steel, 0, g => g.box(0.03, 0.26, 0.17, at(0, 0.08, 0.46)).box(0.03, 0.14, 0.1, at(0, -0.06, 0.46)));
        if (w === "cleaver") M.add("wR", wood, 0, g => g.box(0.04, 0.04, 0.2, at(0, 0, 0.06))).add("wR", steel, 0, g => g.box(0.02, 0.2, 0.34, at(0, 0.06, 0.32)));
        if (w === "hammer") M.add("wR", wood, 0, g => g.box(0.04, 0.04, 0.62, at(0, 0, 0.22))).add("wR", wc || P.metal, 0, g => g.box(0.26, 0.17, 0.17, at(0, 0, 0.5)).box(0.04, 0.04, 0.06, at(0, 0, 0.62)));
        if (w === "mace") M.add("wR", wc || GOLD, 0.1, g => g.cyl(0.02, 0.025, 0.6, 6, rx(at(0, 0, 0.22), Math.PI / 2)).ball(0.08, 7, 5, at(0, 0, 0.52))).add("wR", "#f0f0f0", 0, g => { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.cyl(0, 0.025, 0.07, 4, rx(ry(at(0, 0, 0.52), a), Math.PI / 2 - 0.0)); } });
        if (w === "lance") M.add("wR", wc || P.metal, 0, g => g.cyl(0.01, 0.05, 1.0, 6, rx(at(0, 0, 0.45), Math.PI / 2))).add("wR", trim, 0, g => g.cyl(0.08, 0.08, 0.06, 7, rx(at(0, 0, 0.02), Math.PI / 2)));
        if (w === "pike") M.add("wR", "#3a3a48", 0, g => g.box(0.03, 0.03, 0.9, at(0, 0, 0.2))).add("wR", wc || steel, 0.5, g => g.cyl(0, 0.05, 0.2, 4, rx(at(0, 0, 0.74), Math.PI / 2)));
        if (w === "spear") M.add("wR", wood, 0, g => g.box(0.03, 0.03, 0.8, at(0, 0, 0.2))).add("wR", steel, 0, g => g.cyl(0, 0.04, 0.14, 4, rx(at(0, 0, 0.66), Math.PI / 2)));
        if (w === "daggers") ["wR", "wL"].forEach(b => M.add(b, steel, 0, g => g.box(0.03, 0.01, 0.16, at(0, 0, 0.1)).box(0.03, 0.01, 0.1, rx(at(0, 0.03, 0.21), -0.6))).add(b, dark, 0, g => g.box(0.06, 0.02, 0.02, at(0, 0, 0.02))));
        if (w === "claws") ["wR", "wL"].forEach(b => M.add(b, "#e8e2d0", 0, g => { for (let i = -1; i <= 1; i++) g.cyl(0, 0.014, 0.12, 4, rx(at(i * 0.03, -0.02, 0.07), Math.PI / 2 + 0.3)); }));
        if (w === "throwaxe") M.add("wR", wood, 0, g => g.box(0.03, 0.03, 0.3, at(0, 0, 0.1))).add("wR", steel, 0, g => g.box(0.02, 0.14, 0.1, at(0, 0.05, 0.22)));
        if (w === "bomb") M.add("wR", wc || dark, wc ? 0.4 : 0, g => g.ball(0.075, 7, 5, at(0, 0, 0.04)).cyl(0.02, 0.025, 0.05, 6, at(0, 0.08, 0.04))).add("wR", "#ffb02e", 1, g => g.box(0.02, 0.05, 0.02, at(0, 0.12, 0.04)));
        if (w === "mug") M.add("wR", "#e8a23a", 0.3, g => g.cyl(0.065, 0.06, 0.15, 9, at(0, 0.04, 0.06))).add("wR", "#f8f4e8", 0, g => g.cyl(0.07, 0.07, 0.035, 9, at(0, 0.13, 0.06)).ring(0.04, 0.01, 8, 3, rz(at(-0.07, 0.04, 0.06), Math.PI / 2)));
        if (w === "violin") M.add("wL", "#9a4a1a", 0, g => g.ball(0.1, 8, 5, sc(at(0, 0.06, 0.12), 0.75, 1.1, 0.35)).box(0.03, 0.2, 0.02, at(0, 0.24, 0.12))).add("wR", "#d8c8a8", 0, g => g.box(0.008, 0.008, 0.5, at(0, 0, 0.22))).add("wL", L.magic || "#c8ff5a", 0.6, g => g.ring(0.13, 0.008, 12, 3, rx(at(0, 0.08, 0.12), 1.2)), 2, 0.7);
        if (L.book) M.add("wL", L.book, 0, g => g.box(0.2, 0.24, 0.05, at(0, 0.04, 0.09))).add("wL", "#f0ead8", 0, g => g.box(0.18, 0.22, 0.03, at(0, 0.04, 0.12)));
        // held up straight (the bone keeps them upright): staff, bow, crossbow, musket
        if (w === "staff") M.add("wR", wc || wood, 0, g => g.cyl(0.022, 0.028, 1.0, 6, at(0, 0.18, 0.02)).ring(0.05, 0.012, 8, 3, at(0, 0.64, 0.02))).add("wR", magic, 1, g => g.ball(0.07, 7, 5, at(0, 0.73, 0.02)));
        if (w === "spell") M.add("wR", magic, 1, g => g.ball(0.07, 7, 5, at(0, 0, 0.06))).add("wR", magic, 1, g => g.ring(0.1, 0.008, 12, 3, rx(at(0, 0, 0.06), 0.7)).ring(0.09, 0.008, 12, 3, rz(at(0, 0, 0.06), 0.9)), 2, 0.6);
        if (w === "bow") M.add("wL", wc || wood, 0, g => g.ring(0.32, 0.02, 9, 4, rz(at(0, 0, -0.3), Math.PI / 2), Math.PI).box(0.004, 0.64, 0.004, at(0, 0, -0.3)));
        if (w === "crossbow") M.add("wR", wc === GOLD ? "#5a3a22" : wood, 0, g => g.box(0.06, 0.06, 0.45, at(0, 0, 0.15))).add("wR", wc || steel, 0, g => g.box(0.5, 0.03, 0.03, at(0, 0, 0.3)).ring(0.24, 0.012, 10, 3, sc(at(0, 0, 0.22), 1, 1, 0.4), Math.PI));
        if (w === "musket") M.add("wR", wood, 0, g => g.box(0.05, 0.07, 0.32, at(0, -0.01, 0.06))).add("wR", "#55575f", 0, g => g.cyl(0.018, 0.018, 0.5, 6, rx(at(0, 0.02, 0.44), Math.PI / 2)));
    }
    // a golem: huge and slow — the battle golem armour with a sword, the stone one a heap of boulders with blue crystals,
    // the lava one dark rock split by glowing cracks
    function golem(M, c, P) {
        const lava = /lava/i.test(c.name), battle = /battle/i.test(c.name);
        const stone = lava ? "#3b2b26" : battle ? "#9aa3b2" : "#7d8290", deep = lava ? "#271b17" : battle ? "#5c6472" : "#5d626e", glow = lava ? "#ff7a1a" : "#4ac0ff";
        M.bone("legL", "root", [-0.17, 0.34, 0]).bone("legR", "root", [0.17, 0.34, 0]).bone("body", "root", [0, 0.34, 0])
            .bone("head", "body", [0, 0.86, 0.04]).bone("armL", "body", [-0.42, 0.78, 0]).bone("armR", "body", [0.42, 0.78, 0]).bone("wL", "armL", [-0.42, 0.3, 0]).bone("wR", "armR", [0.42, 0.3, 0]);
        if (battle) {
            ["legL", "legR"].forEach(b => { M.add(b, stone, 0, g => g.cyl(0.11, 0.09, 0.2, 8, at(0, -0.1, 0)).box(0.18, 0.1, 0.26, at(0, -0.29, 0.03))); M.add(b, deep, 0, g => g.ball(0.07, 6, 4, at(0, -0.2, 0.04))); });
            M.add("body", stone, 0, g => g.cyl(0.3, 0.22, 0.42, 9, sc(at(0, 0.3, 0), 1, 1, 0.72)).cyl(0.2, 0.2, 0.14, 9, sc(at(0, 0.04, 0), 1, 1, 0.75)));
            M.add("body", deep, 0, g => g.box(0.36, 0.05, 0.36, at(0, 0.12, 0)).ball(0.15, 8, 5, sc(at(-0.36, 0.48, 0), 1.2, 0.8, 1.1)).ball(0.15, 8, 5, sc(at(0.36, 0.48, 0), 1.2, 0.8, 1.1)));
            M.add("body", glow, 1, g => g.cyl(0, 0.05, 0.1, 4, rx(at(0, 0.34, 0.22), Math.PI / 2)));
            M.add("head", stone, 0, g => g.cyl(0.13, 0.12, 0.2, 9, at(0, 0.1, 0.02)).ball(0.13, 9, 4, sc(at(0, 0.2, 0.02), 1, 0.5, 1)));
            M.add("head", glow, 1, g => g.box(0.16, 0.025, 0.02, at(0, 0.12, 0.15)));
            ["armL", "armR"].forEach(b => M.add(b, stone, 0, g => g.cyl(0.09, 0.08, 0.24, 8, at(0, -0.12, 0)).cyl(0.1, 0.09, 0.2, 8, at(0, -0.34, 0)).ball(0.09, 7, 5, at(0, -0.47, 0.02))));
            weapon(M, "sword", P, { pad: deep });
        } else {
            ["legL", "legR"].forEach(b => M.add(b, stone, 0, g => g.ball(0.15, 7, 5, sc(at(0, -0.12, 0), 1, 1.2, 1)).box(0.24, 0.12, 0.28, at(0, -0.28, 0.03))));
            M.add("body", stone, 0, g => g.ball(0.38, 9, 7, sc(at(0, 0.3, 0), 1, 0.85, 0.82)).ball(0.18, 7, 5, at(-0.36, 0.5, -0.02)).ball(0.18, 7, 5, at(0.36, 0.5, -0.02)));
            M.add("body", deep, 0, g => g.ball(0.16, 7, 5, at(-0.2, 0.06, -0.12)).ball(0.14, 7, 5, at(0.22, 0.1, -0.14)).ball(0.13, 7, 5, at(0, 0.5, -0.2)));
            if (lava) M.add("body", glow, 1, g => { g.ball(0.1, 7, 5, at(0, 0.3, 0.27)); [[-0.12, 0.42, 0.6], [0.14, 0.2, -0.7], [-0.16, 0.14, 0.9], [0.18, 0.44, -0.3]].forEach(([x, y, a]) => g.box(0.025, 0.2, 0.02, rz(at(x, y, 0.29), a))); });
            else M.add("body", glow, 0.9, g => { g.cyl(0, 0.07, 0.16, 5, rx(at(0, 0.3, 0.3), Math.PI / 2)); [[-0.36, 0.66, 0.3], [0.38, 0.66, -0.3], [-0.12, 0.62, 0.5], [0.16, 0.6, -0.5]].forEach(([x, y, a]) => g.cyl(0, 0.05, 0.18, 5, rz(at(x, y, -0.06), a))); });
            M.add("head", stone, 0, g => g.ball(0.14, 8, 5, sc(at(0, 0.06, 0.04), 1.1, 0.85, 1)));
            M.add("head", glow, 1, g => g.box(0.04, 0.03, 0.02, at(-0.05, 0.08, 0.17)).box(0.04, 0.03, 0.02, at(0.05, 0.08, 0.17)));
            ["armL", "armR"].forEach(b => M.add(b, stone, 0, g => g.ball(0.12, 7, 5, sc(at(0, -0.14, 0), 1, 1.3, 1)).ball(0.17, 8, 5, at(0, -0.44, 0.03))));
            if (lava) ["armL", "armR"].forEach(b => M.add(b, glow, 1, g => g.box(0.02, 0.16, 0.02, rz(at(0.05, -0.42, 0.17), 0.5))));
        }
        M.height = 1.1; M.kind = "biped"; M.scale = 0.95;
    }
    // a dragon (and a rider on it): body, neck and head, four legs, wings, a tail
    function dragon(M, c, P) {
        const bone = /bone/i.test(c.name), sea = /seas|drake/i.test(c.name), rider = /rider/i.test(c.name);
        const skin = bone ? "#ddd6ba" : sea ? "#2f7f78" : "#a8322a", belly = bone ? "#b8b09a" : sea ? "#9fd9c6" : "#e8a24a", eye = bone ? "#7cff9a" : "#ffd24a";
        M.bone("body", "root", [0, 0.4, 0]).bone("head", "body", [0, 0.7, 0.42]).bone("tail", "body", [0, 0.38, -0.4])
            .bone("wingL", "body", [-0.18, 0.56, 0.05]).bone("wingR", "body", [0.18, 0.56, 0.05]);
        [[-0.19, 0.25], [0.19, 0.25], [-0.19, -0.22], [0.19, -0.22]].forEach(([x, z], i) => { M.bone("leg" + i, "root", [x, 0.32, z]); M.add("leg" + i, skin, 0, g => g.box(0.12, 0.3, 0.13, rx(at(0, -0.14, 0.02), i < 2 ? -0.25 : 0.25)).box(0.15, 0.05, 0.18, at(0, -0.3, 0.05))); });
        M.add("body", skin, 0, g => g.ball(0.3, 8, 5, sc(at(0, 0.05, 0), 0.9, 0.75, 1.5)).box(0.12, 0.45, 0.14, rx(at(0, 0.22, 0.34), 0.5)));
        M.add("body", belly, 0, g => g.ball(0.22, 7, 4, sc(at(0, -0.04, 0.05), 0.85, 0.55, 1.35)));
        if (bone) M.add("body", "#2a2433", 0, g => { for (let i = 0; i < 4; i++) g.box(0.5, 0.03, 0.03, at(0, 0.02, -0.2 + i * 0.13)); });
        M.add("head", skin, 0, g => g.box(0.2, 0.16, 0.24, at(0, 0.02, 0.06)).box(0.14, 0.09, 0.2, at(0, -0.02, 0.24)).cyl(0, 0.035, 0.16, 5, rx(at(-0.07, 0.14, -0.04), -0.7)).cyl(0, 0.035, 0.16, 5, rx(at(0.07, 0.14, -0.04), -0.7)));
        M.add("head", eye, 1, g => g.box(0.04, 0.03, 0.03, at(-0.085, 0.06, 0.13)).box(0.04, 0.03, 0.03, at(0.085, 0.06, 0.13)));
        M.add("tail", skin, 0, g => g.cyl(0.02, 0.1, 0.6, 6, rx(at(0, -0.08, -0.26), -1.25)).cyl(0, 0.07, 0.12, 4, rx(at(0, -0.2, -0.58), -1.25)));
        const memb = bone ? "#5a5a66" : sea ? "#1f5c58" : "#6a1f1c";
        M.add("wingL", memb, 0, g => g.fin([0, 0, 0], [-0.9, 0.35, -0.2], [-0.75, 0, -0.5]).fin([0, 0, 0], [-0.75, 0, -0.5], [-0.25, 0, -0.45]));
        M.add("wingR", memb, 0, g => g.fin([0, 0, 0], [0.9, 0.35, -0.2], [0.75, 0, -0.5]).fin([0, 0, 0], [0.75, 0, -0.5], [0.25, 0, -0.45]));
        M.add("wingL", skin, 0, g => g.box(0.9, 0.03, 0.03, rz(at(-0.45, 0.17, -0.1), -0.37)));
        M.add("wingR", skin, 0, g => g.box(0.9, 0.03, 0.03, rz(at(0.45, 0.17, -0.1), 0.37)));
        if (rider) {
            M.add("body", P.metal, 0, g => g.box(0.2, 0.26, 0.16, at(0, 0.42, 0.02)));
            M.add("body", P.skin, 0, g => g.ball(0.09, 6, 4, at(0, 0.62, 0.03)));
            M.add("body", P.metal, 0, g => g.ball(0.1, 6, 3, at(0, 0.65, 0.03)));
            M.add("body", P.cloth, 0, g => g.box(0.24, 0.32, 0.02, rx(at(0, 0.38, -0.1), 0.25)));
        }
        M.height = 0.95; M.kind = "quad"; M.scale = 1.05; M.mouth = [0, 0.72, 0.62]; M.wide = true;
    }
    function bird(M, c, P) {
        const body = "#ff6a1a", glow = "#ffd24a";
        M.bone("body", "root", [0, 0.6, 0]).bone("head", "body", [0, 0.82, 0.18]).bone("tail", "body", [0, 0.58, -0.2])
            .bone("wingL", "body", [-0.1, 0.68, 0]).bone("wingR", "body", [0.1, 0.68, 0]);
        M.add("body", body, 0.45, g => g.ball(0.18, 7, 5, sc(at(0, 0.02, 0), 0.9, 1, 1.3)));
        M.add("head", body, 0.45, g => g.ball(0.11, 6, 4, at(0, 0.04, 0.04))).add("head", glow, 1, g => g.cyl(0, 0.04, 0.12, 4, rx(at(0, 0.02, 0.17), Math.PI / 2)).cyl(0, 0.03, 0.2, 4, rx(at(0, 0.16, -0.04), -0.5)));
        M.add("wingL", glow, 0.8, g => g.fin([0, 0, 0], [-0.8, 0.25, -0.1], [-0.6, -0.05, -0.35]).fin([0, 0, 0], [-0.6, -0.05, -0.35], [-0.15, -0.05, -0.3]));
        M.add("wingR", glow, 0.8, g => g.fin([0, 0, 0], [0.8, 0.25, -0.1], [0.6, -0.05, -0.35]).fin([0, 0, 0], [0.6, -0.05, -0.35], [0.15, -0.05, -0.3]));
        M.add("tail", "#ff3a1a", 0.9, g => g.fin([0, 0, 0], [-0.15, -0.1, -0.5], [0.15, -0.1, -0.5]).fin([0, 0, 0], [0, 0.12, -0.45], [0, -0.2, -0.45]));
        M.height = 0.95; M.kind = "quad"; M.fly = 0.35; M.mouth = [0, 0.86, 0.38]; M.legs = 0; M.wide = true;
    }
    function spider(M, c, P) {
        const body = "#2a1f2e", glow = "#4ae0ff";
        M.bone("body", "root", [0, 0.28, 0]).bone("head", "body", [0, 0.3, 0.2]);
        M.add("body", body, 0, g => g.ball(0.14, 7, 5, sc(at(0, 0.02, 0.02), 1, 0.8, 1.1)));
        M.add("body", glow, 0.55, g => g.ball(0.3, 9, 7, sc(at(0, 0.2, -0.26), 1.05, 0.9, 1.1)));
        M.add("body", "#2a7a9a", 0, g => { for (let i = 0; i < 4; i++) g.ring(0.31 - Math.abs(i - 1.5) * 0.05, 0.012, 12, 3, rx(at(0, 0.2, -0.26 - 0.12 + i * 0.08), Math.PI / 2)); });
        M.add("body", "#ffffff", 1, g => g.box(0.02, 0.2, 0.02, rz(at(0.08, 0.4, -0.2), 0.4)).box(0.02, 0.16, 0.02, rz(at(-0.1, 0.36, -0.3), -0.5)), 2, 0.8);
        M.add("head", body, 0, g => g.ball(0.13, 6, 4, at(0, 0, 0.04))).add("head", "#ff3030", 1, g => g.box(0.03, 0.03, 0.02, at(-0.04, 0.03, 0.15)).box(0.03, 0.03, 0.02, at(0.04, 0.03, 0.15)));
        for (let i = 0; i < 8; i++) {
            const side = i < 4 ? -1 : 1, z = 0.12 - (i % 4) * 0.1;
            M.bone("leg" + i, "root", [side * 0.12, 0.3, z]);
            // (up and out to the knee, then down and out to the ground)
            // (fanned out: the front pair forward, the back pair back)
            const fan = ry(ID(), side * (1.5 - (i % 4)) * -0.38);
            M.add("leg" + i, body, 0, g => g.box(0.32, 0.035, 0.035, rz(mul(fan, at(side * 0.14, 0.09, 0)), side * 0.62)).box(0.035, 0.5, 0.035, rz(mul(fan, at(side * 0.42, -0.04, 0)), side * 0.62)));
        }
        M.height = 0.6; M.kind = "spider"; M.legs = 8;
    }
    function toad(M, c, P) {
        const skin = "#5a6a8e", belly = "#c8c0a0";
        M.bone("body", "root", [0, 0.3, 0]).bone("head", "body", [0, 0.42, 0.2]);
        [[-0.22, 0.18], [0.22, 0.18], [-0.26, -0.15], [0.26, -0.15]].forEach(([x, z], i) => { M.bone("leg" + i, "root", [x, 0.26, z]); M.add("leg" + i, skin, 0, g => g.box(0.13, 0.26, 0.16, at(0, -0.13, 0.02))); });
        M.add("body", skin, 0, g => g.ball(0.36, 8, 5, sc(at(0, 0.1, -0.05), 1.1, 0.8, 1.1)));
        M.add("body", belly, 0, g => g.ball(0.28, 7, 4, sc(at(0, 0.02, 0.08), 1.05, 0.7, 1)));
        M.add("body", "#3a4462", 0, g => { for (let i = 0; i < 5; i++) [-1, 1].forEach(s => g.cyl(0, 0.04, 0.12, 4, rz(rx(at(s * (0.08 + i * 0.03), 0.34 - i * 0.03, -0.05 - i * 0.07), -0.4), -s * 0.4))); });
        M.add("body", "#7d8db0", 0, g => { for (let i = 0; i < 7; i++) { const a = i * 2.4; g.ball(0.035, 5, 3, at(Math.cos(a) * 0.3, 0.16 + (i % 3) * 0.06, Math.sin(a) * 0.25 - 0.05)); } });
        M.add("head", skin, 0, g => g.ball(0.22, 7, 4, sc(at(0, 0, 0.06), 1.2, 0.7, 1))).add("head", "#ffe27a", 0.5, g => g.ball(0.07, 6, 4, at(-0.13, 0.12, 0.08)).ball(0.07, 6, 4, at(0.13, 0.12, 0.08)))
            .add("head", "#101010", 0, g => g.box(0.03, 0.05, 0.02, at(-0.13, 0.13, 0.15)).box(0.03, 0.05, 0.02, at(0.13, 0.13, 0.15)))
            .add("head", "#c8282a", 0, g => g.ring(0.045, 0.012, 10, 3, rx(at(0, -0.03, 0.24), Math.PI / 2 - 0.3)));
        M.height = 0.75; M.kind = "quad"; M.scale = 1.15; M.hop = true; M.mouth = [0, 0.7, 0.45];
    }
    function siege(M, c, P) {
        const cursed = /cursed/i.test(c.name), wood = cursed ? "#3a2c34" : "#8a5a32", metal = "#55575f";
        M.bone("body", "root", [0, 0.16, 0]).bone("arm", "body", [0, 0.34, -0.05]);
        M.add("body", wood, 0, g => g.box(0.5, 0.1, 0.8, at(0, 0.02, 0)).box(0.06, 0.32, 0.06, at(-0.2, 0.2, -0.05)).box(0.06, 0.32, 0.06, at(0.2, 0.2, -0.05)).box(0.46, 0.05, 0.05, at(0, 0.34, -0.05)));
        [[-0.27, 0.26], [0.27, 0.26], [-0.27, -0.26], [0.27, -0.26]].forEach(([x, z]) => M.add("body", metal, 0, g => g.cyl(0.12, 0.12, 0.05, 9, rz(at(x, -0.04, z), Math.PI / 2))));
        M.add("arm", wood, 0, g => g.box(0.06, 0.06, 0.8, at(0, 0, -0.25)));
        M.add("arm", metal, 0, g => g.cyl(0.1, 0.07, 0.08, 7, at(0, 0.04, -0.62)));
        if (cursed) M.add("arm", "#7cff9a", 1, g => g.ball(0.07, 6, 4, at(0, 0.09, -0.62)));
        else M.add("arm", "#8a8a92", 0, g => g.ball(0.07, 6, 4, at(0, 0.09, -0.62)));
        M.height = 0.7; M.kind = "siege"; M.legs = 0;
    }
    function elemental(M, c, P) {
        const col = "#bfe8ff";
        M.bone("body", "root", [0, 0.35, 0]).bone("spin", "body", [0, 0.35, 0]).bone("head", "body", [0, 0.72, 0])
            .bone("armL", "body", [-0.28, 0.6, 0]).bone("armR", "body", [0.28, 0.6, 0]);
        M.add("body", col, 0.4, g => g.cyl(0.2, 0.03, 0.55, 9, at(0, 0.08, 0)).cyl(0.3, 0.2, 0.16, 10, at(0, 0.43, 0)), 1, 0.85);
        M.add("spin", "#ffffff", 0.9, g => { for (let i = 0; i < 5; i++) g.ring(0.07 + i * 0.06, 0.016, 14, 3, rz(at(0, -0.32 + i * 0.16, 0), (i % 2 ? 0.25 : -0.25))); }, 2, 0.8);
        M.add("head", col, 0.5, g => g.ball(0.15, 7, 5, at(0, 0.06, 0)), 1, 0.9).add("head", "#ffffff", 1, g => g.box(0.04, 0.03, 0.02, at(-0.05, 0.08, 0.14)).box(0.04, 0.03, 0.02, at(0.05, 0.08, 0.14)));
        ["armL", "armR"].forEach(b => M.add(b, col, 0.5, g => g.ball(0.08, 6, 4, at(0, -0.2, 0)).ball(0.06, 6, 4, at(0, -0.06, 0)), 1, 0.85));
        M.height = 0.95; M.kind = "float"; M.fly = 0.15; M.legs = 0;
    }

    // a unit's model (made once per unit, then reused)
    // 🎯 a training dummy (Warband's 🎯 Training Dummies mode): a straw sack with a target on a post, and a stub of an arm that punches
    const DUMMY_SASH = { Human: "#4a7fd4", Undead: "#6fbf73", Mage: "#8a5cf0", Demon: "#d23b3b", Elevate: "#ffd24a", Guardian: "#7d8aa0", Brawler: "#e07a2a", Assassin: "#3a3550", Marksman: "#3fa34d", Caster: "#29b6d6", Support: "#e85aa8" };
    function dummy(M, c) {
        const wood = "#8a5a32", straw = "#d9b35a", sack = "#c9a878", red = "#d8433a", white = "#f3efe4", sash = DUMMY_SASH[c.dummy] || "#ffd24a";
        M.bone("body", "root", [0, 0, 0]).bone("head", "body", [0, 0.84, 0]).bone("arm", "body", [0, 0.6, 0.12]);
        M.add("body", wood, 0, g => g.cyl(0.28, 0.32, 0.07, 10, at(0, 0.035, 0)).cyl(0.045, 0.05, 0.6, 7, at(0, 0.36, 0)));
        M.add("body", sack, 0, g => g.ball(0.22, 9, 7, sc(at(0, 0.6, 0), 1, 1.15, 0.85)));
        M.add("body", red, 0.15, g => g.cyl(0.13, 0.13, 0.02, 12, rx(at(0, 0.6, 0.185), Math.PI / 2)).cyl(0.045, 0.045, 0.04, 10, rx(at(0, 0.6, 0.2), Math.PI / 2)));
        M.add("body", white, 0, g => g.cyl(0.09, 0.09, 0.03, 12, rx(at(0, 0.6, 0.19), Math.PI / 2)));
        M.add("body", sash, 0.1, g => g.box(0.06, 0.5, 0.05, rz(at(0, 0.62, 0.17), 0.7))); // (the bonus it counts for: its sash)
        if (c.pair && DUMMY_SASH[c.pair[1]]) M.add("body", DUMMY_SASH[c.pair[1]], 0.1, g => g.box(0.06, 0.5, 0.05, rz(at(0, 0.62, 0.175), -0.7))); // (🎯 2 bonuses: its class's sash, across the faction's)
        M.add("head", sack, 0, g => g.ball(0.13, 8, 6, at(0, 0.04, 0)));
        M.add("head", straw, 0, g => g.cyl(0, 0.11, 0.09, 7, at(0, 0.17, 0)));
        M.add("arm", wood, 0, g => g.cyl(0.03, 0.03, 0.34, 6, rx(at(0, 0, 0.14), Math.PI / 2)));
        M.add("arm", straw, 0, g => g.ball(0.07, 6, 4, at(0, 0, 0.33)));
        M.height = 0.98; M.kind = "siege"; M.legs = 0;
    }
    function buildModel(eng, c) {
        if (c.type === "dummy") { const D = new Model(eng); D.weapon = "fists"; D.proj = null; D.magic = "#ffd24a"; D.trim = "#d8433a"; dummy(D, c); D.body = "dummy"; D.squad = false; D.ranged = false; return D.done(); }
        const P = { ...FACTION[c.faction] || FACTION.Human }, look = LOOKS[c.key];
        TINTS.forEach(([re, t]) => { if (re.test(c.name)) Object.assign(P, t); });
        if (look && look.magic) P.magic = look.magic;
        if (!P.magic) P.magic = P.trim;
        const M = new Model(eng), body = bodyOf(c), w = weaponOf(c);
        M.weapon = w; M.proj = PROJ[w] || null; M.magic = P.magic; M.trim = P.trim;
        if (body === "golem") golem(M, c, P);
        else if (body === "dragon") dragon(M, c, P);
        else if (body === "bird") bird(M, c, P);
        else if (body === "spider") spider(M, c, P);
        else if (body === "toad") toad(M, c, P);
        else if (body === "siege") siege(M, c, P);
        else if (body === "elemental") elemental(M, c, P);
        else biped(M, c, P, w, look);
        if (body === "dragon" || body === "bird") M.proj = "fire";
        if (body === "siege") M.proj = /cursed/i.test(c.name) ? "skull" : "rock";
        M.body = body;
        M.squad = SQUAD.test(c.name);
        if (/imp/i.test(c.name)) M.scale = 0.75;
        M.ranged = c.attack === "Ranged";
        return M.done();
    }
    // the pose: how far each bone's turned (x: forward and back, z: out to the side)
    const IDLE = { sword: [-0.25, 0], swordShield: [-0.25, -0.5], axe: [-0.3, 0], hammer: [-0.3, 0], lance: [-0.15, 0], spear: [-0.25, 0], daggers: [-0.4, -0.4], fists: [-0.5, -0.5], throwaxe: [-0.2, 0], bomb: [-0.3, 0], staff: [-0.35, 0], bow: [-0.1, -1.05], crossbow: [-1.1, -0.9],
        mace: [-0.3, 0], cleaver: [-0.3, 0], pike: [-0.15, 0], claws: [-0.45, -0.45], shields: [-0.45, -0.45], violin: [-0.9, -1.2], musket: [-1.1, -0.9], mug: [-0.7, 0], spell: [-0.5, 0] };
    function poseOf(u, now) {
        const M = u.model, w = M.weapon, P = { lean: 0, sway: 0, nod: 0, look: 0, aLx: 0, aLz: 0.07, aRx: 0, aRz: -0.07, legs: 0, flap: 0, tail: 0, arm: -0.9, lunge: 0, lift: 0, spin: now * 2.5 };
        const idle = IDLE[w] || [-0.2, 0];
        P.aRx = idle[0]; P.aLx = idle[1];
        const ph = u.walk, amt = u.walkAmt;
        P.legs = Math.sin(ph) * 0.75 * amt;
        P.aRx += -Math.sin(ph) * 0.35 * amt; P.aLx += Math.sin(ph) * 0.35 * amt;
        P.lift = Math.abs(Math.sin(ph)) * 0.04 * amt + Math.sin(now * 2.2 + u.seed) * 0.012;
        P.flap = Math.sin(now * (M.fly ? 7 : 3) + u.seed) * (M.fly ? 0.55 : 0.12);
        P.tail = Math.sin(now * 1.8 + u.seed) * 0.3;
        if (M.hop) P.lift += Math.abs(Math.sin(ph * 0.5)) * 0.25 * amt;
        // ⚔️ attacking
        const ka = (now - u.atkAt) / 0.36;
        if (ka >= 0 && ka < 1) {
            if (M.kind === "biped" && !M.ranged) {
                if (w === "lance" || w === "spear" || w === "pike") { const s = ka < 0.4 ? ease(ka / 0.4) : 1 - ease((ka - 0.4) / 0.6); P.aRx = lerp(idle[0], -1.45, s); P.lunge = 0.32 * s; P.lean = 0.2 * s; }
                else if (w === "daggers" || w === "fists" || w === "claws" || w === "shields") { const s = Math.sin(ka * Math.PI); const alt = Math.sin(ka * Math.PI * 2) > 0; P.aRx = lerp(idle[0], -1.5, alt ? s : 0); P.aLx = lerp(idle[1], -1.5, alt ? 0 : s); P.lunge = 0.18 * s; }
                else {
                    if (ka < 0.35) { const e = ease(ka / 0.35); P.aRx = lerp(idle[0], -2.6, e); P.lean = -0.12 * e; }
                    else if (ka < 0.6) { const e = ease((ka - 0.35) / 0.25); P.aRx = lerp(-2.6, -0.15, e); P.lean = lerp(-0.12, 0.32, e); P.lunge = 0.2 * e; }
                    else { const e = ease((ka - 0.6) / 0.4); P.aRx = lerp(-0.15, idle[0], e); P.lean = 0.32 * (1 - e); P.lunge = 0.2 * (1 - e); }
                }
            } else if (M.kind === "biped") {
                const s = Math.sin(ka * Math.PI);
                if (w === "bow") { P.aLx = -1.55; P.aRx = lerp(-1.5, -1.2, ka); P.aRz = -0.3 * s; }
                else if (w === "crossbow" || w === "musket") { P.aLx = -1.4; P.aRx = -1.4; P.lean = -0.1 * s; }
                else if (w === "staff" || w === "spell") { P.aRx = lerp(idle[0], -1.5, s); P.lean = 0.12 * s; }
                else { P.aRx = ka < 0.4 ? lerp(idle[0], -2.9, ease(ka / 0.4)) : lerp(-2.9, -0.4, ease((ka - 0.4) / 0.6)); P.lean = 0.2 * s; }
            } else if (M.kind === "siege") { P.arm = ka < 0.3 ? lerp(-0.9, 1.1, ease(ka / 0.3)) : lerp(1.1, -0.9, ease((ka - 0.3) / 0.7)); }
            else { const s = Math.sin(ka * Math.PI); P.nod = M.ranged ? -0.45 * s : 0.5 * s; P.lunge = (M.ranged ? 0.05 : 0.22) * s; P.lean = 0.15 * s; P.aRx = -1.2 * s; P.aLx = -1.2 * s; }
        }
        // ✨ casting its ability: arms up, a glow
        const kc = (now - u.castAt) / 0.62;
        if (kc >= 0 && kc < 1) {
            const s = Math.sin(kc * Math.PI);
            P.aLx = lerp(P.aLx, -2.7, s); P.aRx = lerp(P.aRx, -2.7, s); P.aLz = lerp(P.aLz, 0.45, s); P.aRz = lerp(P.aRz, -0.45, s); P.lean -= 0.15 * s; P.nod -= 0.25 * s;
            P.flap *= 1 + s; P.arm = lerp(P.arm, 1.1, s); P.spin += s * 3;
        }
        // 💥 hit: knocked back a little
        const kh = (now - u.hitAt) / 0.28;
        if (kh >= 0 && kh < 1) { P.lean -= 0.32 * (1 - kh); P.nod -= 0.2 * (1 - kh); }
        // 💫 stunned / 😱 scared
        if (u.stunned) { P.sway = Math.sin(now * 5) * 0.14; P.nod += 0.3; P.aRx = 0.1; P.aLx = 0.1; }
        if (u.feared) { P.lean -= 0.2; P.sway += Math.sin(now * 38) * 0.04; P.aLx = -1.6; P.aRx = -1.6; P.aLz = 0.6; P.aRz = -0.6; }
        return P;
    }
    // each bone's turn, from the pose
    function boneTurn(M, b, P, i) {
        const m = ID();
        if (b === "body") { rx(m, P.lean); rz(m, P.sway); if (M.kind === "float") ry(m, Math.sin(P.spin * 0.5) * 0.2); }
        else if (b === "head") { rx(m, P.nod); ry(m, P.look); }
        else if (b === "armL") { rx(m, P.aLx); rz(m, P.aLz); }
        else if (b === "armR") { rx(m, P.aRx); rz(m, P.aRz); }
        else if (b === "wL") { if (M.weapon === "bow" || M.weapon === "swordShield" || M.weapon === "shields") rx(m, -P.aLx * (M.weapon === "bow" ? 1 : 0.8)); }
        else if (b === "wR") { if (M.weapon === "staff") rx(m, -P.aRx * 0.85); if (M.weapon === "crossbow" || M.weapon === "musket") rx(m, -P.aRx); if (M.weapon === "shields") rx(m, -P.aRx * 0.8); }
        else if (b === "legL") rx(m, P.legs);
        else if (b === "legR") rx(m, -P.legs);
        else if (b === "wingL") rz(m, P.flap);
        else if (b === "wingR") rz(m, -P.flap);
        else if (b === "tail") ry(m, P.tail);
        else if (b === "arm") rx(m, P.arm);
        else if (b === "spin") ry(m, P.spin);
        else if (b.startsWith("leg")) { const n = +b.slice(3), odd = (n + (n >= 4 ? 1 : 0)) % 2; if (M.kind === "spider") ry(m, (odd ? 1 : -1) * P.legs * 0.6); else rx(m, (odd ? 1 : -1) * P.legs * 0.8); }
        return m;
    }

    /* ---------------- shared meshes: the board, effects ---------------- */
    function sharedMeshes(eng) {
        const S = {};
        S.cube = eng.mesh(new Geo().box(1, 1, 1));
        S.ball = eng.mesh(new Geo().ball(1, 8, 6));
        S.ball4 = eng.mesh(new Geo().ball(1, 6, 4));
        S.ring = eng.mesh(new Geo().ring(1, 0.06, 28, 4));
        S.thinRing = eng.mesh(new Geo().ring(1, 0.025, 28, 3));
        S.disc = eng.mesh(new Geo().disc(1, 20));
        S.cylinder = eng.mesh(new Geo().cyl(1, 1, 1, 12));
        S.cone = eng.mesh(new Geo().cyl(0, 1, 1, 8));
        S.slash = eng.mesh(new Geo().ring(1, 0.05, 12, 3, null, Math.PI));
        S.arrow = eng.mesh(new Geo().box(0.025, 0.025, 0.42).cyl(0, 0.035, 0.08, 4, rx(at(0, 0, 0.24), Math.PI / 2)));
        S.spear = eng.mesh(new Geo().box(0.03, 0.03, 0.8).cyl(0, 0.045, 0.14, 4, rx(at(0, 0, 0.46), Math.PI / 2)));
        S.axe = eng.mesh(new Geo().box(0.03, 0.03, 0.3).box(0.02, 0.15, 0.11, at(0, 0.06, 0.12)));
        S.shadow = eng.mesh(new Geo().disc(1, 16));
        S.star = eng.mesh(new Geo().cyl(0, 1, 0.5, 4, at(0, 0.25, 0)).cyl(0, 1, 0.5, 4, rx(at(0, -0.25, 0), Math.PI)));
        return S;
    }
    function boardMeshes(eng) {
        const B = [];
        const add = (color, em, fn, blend, alpha) => { const g = new Geo(); fn(g); B.push({ mesh: eng.mesh(g), col: hex(color), em: em || 0, blend: blend || 0, alpha: alpha == null ? 1 : alpha }); };
        add("#1a1530", 0, g => g.disc(26, 40, at(0, -0.36, 0)));
        add("#2c2442", 0, g => g.box(7.7, 0.34, 8.7, at(0, -0.19, 0)));
        add("#6b5532", 0, g => g.box(7.9, 0.06, 0.12, at(0, -0.02, 4.38)).box(7.9, 0.06, 0.12, at(0, -0.02, -4.38)).box(0.12, 0.06, 8.86, at(3.89, -0.02, 0)).box(0.12, 0.06, 8.86, at(-3.89, -0.02, 0)));
        const tiles = [["#3d4f92", "#344482"], ["#73365a", "#653050"]];
        for (let side = 0; side < 2; side++) for (let k = 0; k < 2; k++) add(tiles[side][k], 0, g => {
            for (let y = side ? 0 : 4; y < (side ? 4 : 8); y++) for (let x = 0; x < 7; x++) if ((x + y) % 2 === k) g.box(0.95, 0.05, 0.95, at(x - 3, 0, y - 3.5));
        });
        add("#ffffff", 1, g => g.box(7.3, 0.02, 0.04, at(0, 0.035, 0)), 2, 0.35);
        // four braziers at the corners
        add("#4a4258", 0, g => { [[-4.5, -4.9], [4.5, -4.9], [-4.5, 4.9], [4.5, 4.9]].forEach(([x, z]) => g.cyl(0.18, 0.24, 1.0, 7, at(x, 0.15, z)).cyl(0.34, 0.2, 0.18, 8, at(x, 0.72, z))); });
        return B;
    }

    /* ---------------- the fight view ---------------- */
    function supported() {
        try { const c = document.createElement("canvas"); const gl = c.getContext("webgl"); if (!gl) return false; const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext(); return true; }
        catch (e) { return false; }
    }
    const UNIT_SCALE = 1.4;
    const KIND_COL = { blast: "#ff8a2a", strike: "#ffe27a", stun: "#9fe6ff", fear: "#b46bff", heal: "#6fe39a", shield: "#7cc4ff", guard: "#7cc4ff", rally: "#ff9f43", summon: "#c08aff", leap: "#ffffff", volley: "#ffe27a" };

    /* ---------------- what ⚔️ fight() and the 🏯 Gatekeepers view (td) share: the effects — sparks, shots, rings, a
       meteor, lightning — and a unit drawn standing, walking, attacking, casting and falling ---------------- */
    function kit(eng, S, env) {
        const count = env.count || (() => { }), speedOf = env.speed, tickOf = env.tick, SIZE = env.scale || 1;
        const K = { shake: 0 };
        const parts = K.parts = [], fxs = K.fxs = [];
        function particle(p, v, life, size, col, glow, grav) {
            if (parts.length > 320) parts.shift();
            parts.push({ p: p.slice(), v: v.slice(), life, max: life, size, col: hex(col), glow: glow !== false, grav: grav == null ? -4 : grav });
        }
        function burst(p, col, n, spd, size, up) {
            for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random() * 0.6); particle(p, [Math.cos(a) * s, (up || 1.5) * (0.5 + Math.random()), Math.sin(a) * s], 0.4 + Math.random() * 0.4, size * (0.6 + Math.random() * 0.6), col); }
        }
        const fxAdd = (o) => { o.t = 0; fxs.push(o); return o; };
        const ringFx = (p, col, R, dur, y) => fxAdd({ dur: dur || 0.5, draw(k) { eng.draw(S.ring, sc(at(p[0], (y || 0.06), p[2]), R * (0.2 + 0.8 * ease(k)), 1, R * (0.2 + 0.8 * ease(k))), hex(col), 1, 1 - k, 2); } });
        const flashFx = (p, col, R) => fxAdd({ dur: 0.3, draw(k) { eng.draw(S.ball, sc(at(p[0], p[1], p[2]), R * (0.5 + k), R * (0.5 + k), R * (0.5 + k)), hex(col), 1, (1 - k) * 0.7, 2); } });
        const pillarFx = (p, col, h, r) => fxAdd({ dur: 0.7, draw(k) { const a = Math.sin(k * Math.PI); eng.draw(S.cylinder, sc(at(p[0], h / 2, p[2]), r * (1 - 0.3 * k), h, r * (1 - 0.3 * k)), hex(col), 1, a * 0.45, 2); } });
        // a shot flying from a to b (an arc for arrows and rocks), and what happens when it lands
        function shot(kind, a, b, col, onHit, big) {
            const d = Math.hypot(b[0] - a[0], b[2] - a[2]), dur = Math.max(0.16, Math.min(0.55, d * 0.09)) * (kind === "rock" || kind === "bomb" || kind === "skull" ? 1.6 : 1);
            const arc = kind === "rock" || kind === "bomb" || kind === "skull" ? 1.2 + d * 0.15 : kind === "arrow" || kind === "bolt" || kind === "spear" || kind === "axe" ? 0.3 + d * 0.04 : 0.1;
            count("shot:" + kind);
            const C = hex(col || "#ffe27a");
            fxAdd({
                dur, draw(k) {
                    const at2 = (kk) => [lerp(a[0], b[0], kk), lerp(a[1], b[1], kk) + Math.sin(kk * Math.PI) * arc, lerp(a[2], b[2], kk)];
                    const [x, y, z] = at2(k), q = at2(k + 0.03), dx = q[0] - x, dy = q[1] - y, dz = q[2] - z;
                    const yawA = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz) || 1e-4);
                    if (kind === "arrow" || kind === "bolt" || kind === "spear") eng.draw(kind === "spear" ? S.spear : S.arrow, rx(ry(at(x, y, z), yawA), pitch), hex(kind === "bolt" ? "#c9c9d6" : "#caa36a"), 0.2);
                    else if (kind === "axe") eng.draw(S.axe, rx(ry(at(x, y, z), yawA), k * 22), hex("#d8dde8"), 0.1);
                    else if (kind === "rock" || kind === "bomb" || kind === "skull") { eng.draw(S.ball4, sc(at(x, y, z), 0.13, 0.13, 0.13), hex(kind === "bomb" ? "#2b2230" : kind === "skull" ? "#ddd6ba" : "#8a8a92"), kind === "skull" ? 0.3 : 0); if (kind !== "rock" && Math.random() < 0.6) particle([x, y, z], [0, 0.4, 0], 0.3, 0.06, kind === "skull" ? "#7cff9a" : "#ffb02e"); }
                    else { const r = (big ? 0.2 : 0.11) * (kind === "fire" ? 1.3 : 1); eng.draw(S.ball, sc(at(x, y, z), r, r, r), C, 1, 1, 0); eng.draw(S.ball, sc(at(x, y, z), r * 1.8, r * 1.8, r * 1.8), C, 1, 0.35, 2); if (Math.random() < 0.8) particle([x, y, z], [(Math.random() - 0.5) * 0.5, 0.3, (Math.random() - 0.5) * 0.5], 0.3, r * 0.7, col || "#ffe27a"); }
                },
                end() { if (onHit) onHit(); }
            });
            return dur;
        }
        const meteor = (b, col, onHit) => {
            count("meteor");
            const a = [b[0] - 1.8, 7.5, b[2] - 2.4];
            fxAdd({
                dur: 0.5, draw(k) {
                    const e = k * k, p = [lerp(a[0], b[0], e), lerp(a[1], 0.2, e), lerp(a[2], b[2], e)];
                    eng.draw(S.ball, sc(at(p[0], p[1], p[2]), 0.32, 0.32, 0.32), hex(col), 1); eng.draw(S.ball, sc(at(p[0], p[1], p[2]), 0.6, 0.6, 0.6), hex(col), 1, 0.4, 2);
                    for (let i = 0; i < 2; i++) particle(p, [(Math.random() - 0.5), 0.8, (Math.random() - 0.5)], 0.45, 0.16, i ? "#ffe27a" : col);
                },
                end() { burst([b[0], 0.3, b[2]], col, 26, 3.2, 0.13, 3); burst([b[0], 0.2, b[2]], "#ffe27a", 12, 2, 0.1, 2); ringFx(b, col, 1.6, 0.55); flashFx([b[0], 0.4, b[2]], col, 0.9); K.shake = Math.max(K.shake, 0.18); if (onHit) onHit(); }
            });
            return 0.5;
        };
        const lightning = (b, col, onHit) => {
            count("lightning");
            const pts = [[b[0], 0.2, b[2]]]; for (let i = 1; i < 7; i++) pts.push([b[0] + (Math.random() - 0.5) * 0.5, i * 1.1, b[2] + (Math.random() - 0.5) * 0.5]);
            fxAdd({
                dur: 0.32, draw(k) {
                    const a = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
                    for (let i = 0; i < pts.length - 1; i++) {
                        const p = pts[i], q = pts[i + 1], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, mz = (p[2] + q[2]) / 2, len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
                        const m = at(mx, my, mz); ry(m, Math.atan2(q[0] - p[0], q[2] - p[2])); rx(m, Math.acos(Math.max(-1, Math.min(1, (q[1] - p[1]) / len))) - 0); sc(m, 0.06, len, 0.06);
                        eng.draw(S.cube, m, hex("#ffffff"), 1, a, 2); eng.draw(S.cube, sc(cp(m), 3, 1, 3), hex(col), 1, a * 0.5, 2);
                    }
                }
            });
            ringFx(b, col, 1.4, 0.45); flashFx([b[0], 0.5, b[2]], col, 0.8); burst([b[0], 0.3, b[2]], col, 16, 2.5, 0.1, 2.5); K.shake = Math.max(K.shake, 0.1);
            if (onHit) onHit();
            return 0;
        };
        const slash = (u, col, big) => {
            count("slash");
            const p = [u.x + Math.sin(u.face) * 0.3, 0.55, u.z + Math.cos(u.face) * 0.3], f = u.face;
            fxAdd({ dur: 0.26, draw(k) { const m = at(p[0], p[1], p[2]); ry(m, f + Math.PI / 2 + Math.PI); rz(m, -0.35); const r = (big ? 0.75 : 0.5) * (0.7 + 0.3 * k); sc(m, r, r, r); eng.draw(S.slash, m, hex(col), 1, 1 - k, 2); } });
        };
        const posOf = (u, h) => [u.x, (h == null ? 0.55 : h) * scaleOf(u) + (u.model.fly || 0), u.z];
        // (bigger than a square — they stand out on the board, like figures on a table)
        const scaleOf = (u) => SIZE * UNIT_SCALE * (u.model.scale || 1) * (1 + (u.s - 1) * 0.13) * (u.summoned ? 0.8 : 1);
        const handOf = (u) => { const M = u.model; if (M.mouth) return [u.x + Math.sin(u.face) * M.mouth[2] * scaleOf(u), (M.mouth[1] + (M.fly || 0)) * scaleOf(u), u.z + Math.cos(u.face) * M.mouth[2] * scaleOf(u)]; return [u.x + Math.sin(u.face) * 0.25, 0.75 * scaleOf(u) + (M.fly || 0), u.z + Math.cos(u.face) * 0.25]; };
        function drawUnit(u, now) {
            const speed = speedOf(), tick = tickOf();
            const M = u.model;
            // where it is: walking (or leaping) between squares
            const km = clamp01((now - u.mvAt) / u.mvDur);
            if (km < 1) { const e = ease(km); u.x = lerp(u.fx, u.tx, e); u.z = lerp(u.fz, u.tz, e); u.walkAmt = Math.min(1, u.walkAmt + 0.2); u.walk += 0.32 * speed; }
            else { u.x = u.tx; u.z = u.tz; u.walkAmt *= 0.85; }
            const leapY = u.leap && km < 1 ? Math.sin(km * Math.PI) * 1.6 : 0;
            // turning to face what it's after
            let d = u.faceTo - u.face; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
            u.face += d * Math.min(1, 0.25 * speed);
            const P = poseOf(u, now), S0 = scaleOf(u);
            let y = (M.fly || 0) + P.lift + leapY, tilt = 0, alpha = u.summoned ? 0.78 : 1, grow = 1;
            if (u.bornAt > 0) grow = ease(clamp01((now - u.bornAt) / 0.5));
            if (u.deadAt != null && u.fell) { // 🕳️ down into the pit
                u.sunk = true; // (drawn going down — stats())
                const kd = now - u.deadAt;
                y = -1.6 * ease(clamp01(kd / 0.55)); alpha *= 1 - clamp01((kd - 0.25) / 0.35);
                if (alpha <= 0.01) return;
            } else if (u.deadAt != null) {
                const kd = now - u.deadAt;
                tilt = -1.45 * ease(clamp01(kd / 0.45));
                y = (M.fly || 0) * (1 - clamp01(kd / 0.45)) - Math.max(0, kd - 0.9) * 0.5;
                alpha *= 1 - clamp01((kd - 1.1) / 0.7);
                if (alpha <= 0.01) return;
            }
            const fear = u.feared ? Math.sin(now * 40) * 0.025 : 0;
            const root = at(u.x + fear, y, u.z); ry(root, u.face); tr(root, 0, 0, P.lunge); rx(root, tilt);
            const s = S0 * grow; sc(root, s, s, s);
            u.drawn = { y, s }; // (where it was last drawn — for the tests: a real place, a real size)
            const kf = (now - u.flashAt) / 0.14;
            let flash = kf >= 0 && kf < 1 && u.flashCol ? [u.flashCol[0], u.flashCol[1], u.flashCol[2], 0.45 * (1 - kf)] : null;
            if (u.stunned) flash = [0.65, 0.88, 1, 0.35];
            else if (u.feared) flash = [0.55, 0.3, 0.85, 0.3];
            else if (u.summoned && !flash) flash = [0.7, 0.5, 1, 0.3];
            const glow = (now - u.castAt) < 0.6 ? Math.sin(clamp01((now - u.castAt) / 0.6) * Math.PI) * 0.7 : u.rallyUntil > tick ? 0.18 : 0;
            const roots = M.squad ? [[-0.2, 0.12], [0.2, 0.12], [0, -0.18]].map(([ox, oz]) => sc(tr(cp(root), ox / 0.62, 0, oz / 0.62), 0.62, 0.62, 0.62)) : [root];
            roots.forEach((R, ri) => {
                const mats = { root: R };
                M.order.forEach(b => { const par = M.parent[b], pv = M.piv[b], pp = M.piv[par] || [0, 0, 0]; mats[b] = mul(tr(cp(mats[par]), pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]), boneTurn(M, b, ri ? { ...P, legs: -P.legs } : P)); });
                M.groups.forEach(g => eng.draw(g.mesh, mats[g.bone], g.col, g.em, g.alpha * alpha, g.blend || (alpha < 1 ? 1 : 0), flash, glow));
            });
            // its shadow, its ring (blue: yours, red: theirs)
            const sh = Math.min(0.48, 0.28 * S0 * (M.squad ? 1.3 : 1));
            eng.draw(S.shadow, sc(at(u.x, 0.04, u.z), sh, 1, sh), [0, 0, 0], 0, 0.4 * alpha, 1);
            if (u.deadAt == null) eng.draw(S.thinRing, sc(at(u.x, 0.05, u.z), 0.44, 1, 0.44), hex(u.mine ? "#5aa8ff" : "#ff5a6a"), 1, 0.85, 2);
            if (u.s >= 3 && u.deadAt == null) eng.draw(S.ring, sc(at(u.x, 0.06, u.z), 0.5, 1, 0.5), hex("#ffd24a"), 1, 0.5 + 0.3 * Math.sin(now * 4), 2);
            // what's on it: a shield, stars (stunned), a war cry's fire
            if (u.deadAt != null) return;
            const top = M.height * S0 + (M.fly || 0);
            if (u.shieldUntil > tick) { const r = 0.55 * S0 * (M.squad ? 1.25 : 1), pulse = 1 + 0.04 * Math.sin(now * 6); eng.draw(S.ball, sc(at(u.x, top * 0.5, u.z), r * pulse, top * 0.62 * pulse, r * pulse), hex("#7cc4ff"), 0.6, 0.22, 1); eng.draw(S.ball, sc(at(u.x, top * 0.5, u.z), r * 1.02, top * 0.64, r * 1.02), hex("#bfe4ff"), 1, 0.12, 2); }
            if (u.stunned) for (let i = 0; i < 3; i++) { const a = now * 5 + (i * Math.PI * 2) / 3; eng.draw(S.star, ry(sc(at(u.x + Math.cos(a) * 0.22, top + 0.08, u.z + Math.sin(a) * 0.22), 0.06, 0.06, 0.06), a * 2), hex("#ffe27a"), 1, 1, 2); }
            if (u.rallyUntil > tick) { eng.draw(S.ring, ry(sc(at(u.x, 0.08, u.z), 0.5, 1, 0.5), now * 3), hex("#ff9f43"), 1, 0.6, 2); if (Math.random() < 0.25 * speed) particle([u.x + (Math.random() - 0.5) * 0.5, 0.1, u.z + (Math.random() - 0.5) * 0.5], [0, 1.2, 0], 0.5, 0.06, "#ffb02e", true, 0); }
            if (u.feared && Math.random() < 0.25 * speed) particle([u.x + (Math.random() - 0.5) * 0.4, top, u.z + (Math.random() - 0.5) * 0.4], [0, 0.6, 0], 0.6, 0.06, "#b46bff", true, 0);
        }
        function stepFx(dt) {
            const speed = speedOf();
            for (let i = fxs.length - 1; i >= 0; i--) { const o = fxs[i]; o.t += dt * speed; const k = Math.min(1, o.t / o.dur); o.draw(k); if (k >= 1) { fxs.splice(i, 1); if (o.end) o.end(); } }
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i]; p.life -= dt * speed; if (p.life <= 0) { parts.splice(i, 1); continue; }
                p.v[1] += p.grav * dt * speed; p.p[0] += p.v[0] * dt * speed; p.p[1] += p.v[1] * dt * speed; p.p[2] += p.v[2] * dt * speed;
                if (p.p[1] < 0.03) { p.p[1] = 0.03; p.v[1] *= -0.3; p.v[0] *= 0.7; p.v[2] *= 0.7; }
                const k = p.life / p.max, s = p.size * (0.4 + 0.6 * k);
                eng.draw(S.cube, ry(sc(at(p.p[0], p.p[1], p.p[2]), s, s, s), p.life * 6), p.col, 1, k, p.glow ? 2 : 1);
            }
        }
        Object.assign(K, { particle, burst, fxAdd, ringFx, flashFx, pillarFx, shot, meteor, lightning, slash, posOf, scaleOf, handOf, drawUnit, stepFx });
        return K;
    }

    function fight(host, opts) {
        const cat = opts.cat, flip = !!opts.flip;
        host.innerHTML = "";
        host.classList.add("w3-host");
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas";
        const ov = document.createElement("div"); ov.className = "w3-ov";
        host.appendChild(canvas); host.appendChild(ov);
        const eng = new Engine(canvas), S = sharedMeshes(eng), BOARD = boardMeshes(eng);
        const models = {};
        const modelOf = (k) => models[k] || (models[k] = cat[k] ? buildModel(eng, cat[k]) : buildMonster(eng, { key: k })); // (🐺 a wolf: not a shop unit — a beast)
        const stats = { frames: 0, draws: 0, fx: {}, models: 0 };
        const count = (k) => { stats.fx[k] = (stats.fx[k] || 0) + 1; };
        let speed = opts.speed || 1, clock = 0, last = performance.now(), raf = 0, alive = true, tick = 0, quiet = false;
        let yaw = 0, W = 1, H = 1, vp = ID(), eye = [0, 10, 8];
        const units = {};
        const wpos = (x, y) => (flip ? [3 - x, 3.5 - y] : [x - 3, y - 3.5]);
        // 🕳️ 🌌 the match's tiles (opts.tiles: [{ k: "pit" | "portal", x, y }] on the fight's board)
        const TILES = (opts.tiles || []).map(q => ({ k: q.k, p: wpos(q.x, q.y) }));
        let tileDraws = 0; // (how often a 🕳️ 🌌 tile's been drawn — for stats())
        // ---- the units
        function addUnit(s, summoned) {
            const M = modelOf(s.k), p = wpos(s.x, s.y), mine = (s.side === 0) !== flip;
            const bar = document.createElement("div"); bar.className = "w3-bar" + (mine ? "" : " foe") + (summoned ? " sum" : "");
            // over its bar: its ability countdown — or, with opts.badge, a fixed badge (Warband: its faction and role, 🧑🗡️)
            bar.innerHTML = `<i class="w3-sh"></i><b></b>${summoned ? "" : `<span class="w3-cd${opts.badge ? " tr" : ""}"></span>`}`;
            if (opts.badge && !summoned) bar.querySelector(".w3-cd").textContent = opts.badge(s.k);
            ov.appendChild(bar);
            units[s.id] = {
                id: s.id, k: s.k, s: Math.max(1, s.s || 1), side: s.side, mine, model: M, summoned, hp: s.hp, max: s.hp,
                x: p[0], z: p[1], fx: p[0], fz: p[1], tx: p[0], tz: p[1], mvAt: -9, mvDur: 0.3, leap: false,
                face: mine ? Math.PI : 0, faceTo: mine ? Math.PI : 0, walk: 0, walkAmt: 0, seed: s.id * 1.7,
                atkAt: -9, castAt: -9, hitAt: -9, deadAt: null, bornAt: summoned ? clock : -9, flashCol: null, flashAt: -9,
                stunUntil: 0, fearUntil: 0, shieldUntil: 0, rallyUntil: 0, stunned: false, feared: false,
                cdLeft: s.cdLeft, cdMax: s.cdMax, icon: opts.abilityIcon ? opts.abilityIcon(s.k) : "⏱",
                bar, fill: bar.querySelector("b"), shBar: bar.querySelector(".w3-sh"), cdEl: bar.querySelector(".w3-cd"), target: null, shield: 0
            };
            stats.models = Object.keys(models).length;
        }
        opts.start.forEach(s => addUnit(s, false));
        // ---- particles and effects
        const K = kit(eng, S, { count, speed: () => speed, tick: () => tick });
        const { parts, fxs, particle, burst, fxAdd, ringFx, flashFx, pillarFx, shot, meteor, lightning, slash } = K;
        // ---- what the fight's events look like
        const { posOf, scaleOf, handOf, drawUnit } = K;
        const faceAt = (u, v) => { if (!v || v === u) return; u.faceTo = Math.atan2(v.x - u.x, v.z - u.z); u.target = v.id; };
        function num(u, text, cls) {
            if (quiet || !u) return;
            const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.2, u.z]); if (!p) return;
            const d = document.createElement("div"); d.className = "w3-num " + (cls || ""); d.textContent = text;
            d.style.left = (p[0] + (Math.random() - 0.5) * 22) + "px"; d.style.top = p[1] + "px";
            ov.appendChild(d); setTimeout(() => d.remove(), 900);
        }
        function label(u, text, cls) {
            if (quiet || !u) return;
            const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.45, u.z]); if (!p) return;
            const d = document.createElement("div"); d.className = "w3-label " + (cls || ""); d.textContent = text;
            d.style.left = p[0] + "px"; d.style.top = p[1] + "px";
            ov.appendChild(d); setTimeout(() => d.remove(), 1300);
        }
        const setBar = (u) => { u.fill.style.width = Math.max(0, 100 * u.hp / u.max) + "%"; };
        function hurt(u, dmg, hpLeft, how, n) {
            if (!u) return;
            if (n == null || n > (u.hpSeq || 0)) { u.hp = hpLeft; u.hpSeq = n || 0; setBar(u); }
            if (quiet) return;
            u.hitAt = clock; u.flashAt = clock; u.flashCol = how === "s" ? [1, 0.9, 0.5] : [1, 0.35, 0.3];
            num(u, dmg > 0 ? String(dmg) : "🛡️", how === "s" ? "big" : how === "r" ? "thorns" : ""); // (0: all of it soaked up by a shield)
            burst(posOf(u), how === "r" ? "#ff9f43" : "#ffd6d6", how === "s" ? 8 : 4, 1.4, 0.06, 1.2);
        }
        // the shot each unit last fired lands before the hit's shown (so the number comes with the arrow) — and
        // a blow that lands late never undoes a newer one (each change of HP has its number: seq), a unit hit by a
        // shot still flying falls when it lands, and ⏩ skipping cancels everything still on its way (gen)
        const impact = {};
        let gen = 0, seq = 0;
        const later = (fn) => { const g = gen; return () => { if (g === gen && alive) fn(); }; };
        const wait = (u, sec, fn) => { if (u) u.pending = (u.pending || 0) + 1; const done = () => { fn(); if (u && --u.pending <= 0) { u.pending = 0; if (u.dieQueued) { u.dieQueued = false; die(u); } } }; return sec > 0 ? (setTimeout(later(done), sec * 1000 / speed), sec) : (done(), 0); };
        function die(u) { u.deadAt = clock; u.hp = 0; setBar(u); count("die"); burst(posOf(u, 0.4), "#c9c3e6", 10, 1.2, 0.08, 1.4); }
        function onEvent(e) {
            const kind = e[1];
            if (kind === "move") {
                const u = units[e[2]]; if (!u) return;
                const p = wpos(e[3], e[4]);
                if (quiet) { u.x = u.tx = u.fx = p[0]; u.z = u.tz = u.fz = p[1]; return; }
                u.fx = u.x; u.fz = u.z; u.tx = p[0]; u.tz = p[1]; u.mvAt = clock; u.leap = !!e[5]; u.mvDur = u.leap ? 0.42 : 0.22;
                u.faceTo = Math.atan2(u.tx - u.fx, u.tz - u.fz);
                if (u.leap) count("leap");
            } else if (kind === "hit") {
                const a = units[e[2]], b = units[e[3]]; if (!b) return;
                const dmg = e[4], left = e[5], how = e[6], n = ++seq;
                if (quiet || !a) return hurt(b, dmg, left, how, n);
                faceAt(a, b);
                if (how === "a") {
                    a.atkAt = clock;
                    const M = a.model;
                    if (M.ranged) {
                        const kindP = M.proj || "orb";
                        b.pending = (b.pending || 0) + 1;
                        shot(kindP, handOf(a), posOf(b), kindP === "orb" ? M.magic : kindP === "fire" ? "#ff7a1a" : null, later(() => {
                            b.pending--; hurt(b, dmg, left, how, n);
                            if (b.pending <= 0 && b.dieQueued) { b.dieQueued = false; die(b); }
                            if (kindP === "bomb" || kindP === "rock" || kindP === "skull") { burst(posOf(b, 0.3), kindP === "skull" ? "#7cff9a" : "#ffb02e", 12, 2.2, 0.09, 2); ringFx([b.x, 0, b.z], kindP === "skull" ? "#7cff9a" : "#ff9f43", 0.9, 0.4); }
                        }));
                    } else {
                        wait(b, 0.11, () => hurt(b, dmg, left, how, n));
                        if (!quiet && Math.random() < 0.5) slash(a, "#ffffff", false);
                    }
                } else if (how === "s") {
                    const d = impact[a.id];
                    if (d && d.shots) { d.shots--; b.pending = (b.pending || 0) + 1; d.delay = shot(d.kind, handOf(a), posOf(b), d.col, later(() => { b.pending--; hurt(b, dmg, left, how, n); if (b.pending <= 0 && b.dieQueued) { b.dieQueued = false; die(b); } }), true); }
                    else if (d && d.delay > 0) wait(b, d.delay, () => hurt(b, dmg, left, how, n));
                    else hurt(b, dmg, left, how, n);
                } else hurt(b, dmg, left, how, n);
            } else if (kind === "miss") {
                const a = units[e[2]], b = units[e[3]]; if (!b) return;
                if (a && !quiet) { faceAt(a, b); a.atkAt = clock; if (a.model.ranged) shot(a.model.proj || "orb", handOf(a), [b.x + 0.4, 0.6, b.z + 0.3], a.model.magic); }
                num(b, "miss", "miss");
            } else if (kind === "die") {
                const u = units[e[2]]; if (!u) return;
                if (quiet) { u.deadAt = clock - 5; u.hp = 0; u.pending = 0; setBar(u); return; }
                if (u.pending > 0) u.dieQueued = true; else die(u);
            } else if (kind === "skill") skill(e);
            else if (kind === "heal") {
                const u = units[e[2]]; if (!u) return;
                const n = ++seq; if (n > (u.hpSeq || 0)) { u.hp = e[4]; u.hpSeq = n; setBar(u); }
                if (quiet) return;
                if (e[3] > 0) { num(u, "+" + e[3], "heal"); count("heal"); for (let i = 0; i < 10; i++) particle([u.x + (Math.random() - 0.5) * 0.5, 0.1 + Math.random() * 0.4, u.z + (Math.random() - 0.5) * 0.5], [0, 1.2 + Math.random(), 0], 0.8, 0.07, "#8cff9c", true, 0); pillarFx([u.x, 0, u.z], "#6fe39a", 1.4, 0.4); }
            } else if (kind === "shield") { const u = units[e[2]]; if (u) { u.shieldUntil = tick + 40; u.shield = e[3]; u.shAt = clock; count("shield"); } }
            else if (kind === "stun") { const u = units[e[2]]; if (u) { u.stunUntil = e[3]; count("stun"); if (!quiet) { burst(posOf(u, 1), "#bff0ff", 8, 1, 0.06, 1); } } }
            else if (kind === "fear") { const u = units[e[2]]; if (u) { u.fearUntil = e[3]; count("fear"); } }
            else if (kind === "rally") { const u = units[e[2]]; if (u) { u.rallyUntil = e[3]; count("rally"); if (!quiet) ringFx([u.x, 0, u.z], "#ff9f43", 0.6, 0.5); } }
            // 👑 a commander's power ([t, "cmd", side, perk, ids]): where it lands (its hits, heals, shields… follow as usual)
            else if (kind === "cmd") {
                count("cmd:" + e[3]); if (quiet) return;
                const ts = (e[4] || []).map(id => units[id]).filter(u => u && !u.deadAt);
                if (e[3] === "fireball" && ts.length) meteor([ts.reduce((a, u) => a + u.x, 0) / ts.length, 0, ts.reduce((a, u) => a + u.z, 0) / ts.length], "#ff7a1a");
                else if (e[3] === "storm") ts.forEach(u => lightning([u.x, 0, u.z], "#9fe6ff"));
                else if (e[3] === "frost") ts.forEach(u => { ringFx([u.x, 0, u.z], "#bff0ff", 0.9, 0.6); burst(posOf(u, 0.5), "#bff0ff", 14, 1.4, 0.08, 1.5); });
                else if (e[3] === "aegis") ts.forEach(u => flashFx(posOf(u), "#7cc4ff", 0.6));
                else if (e[3] === "mercy") ts.forEach(u => pillarFx([u.x, 0, u.z], "#ff8ac8", 2, 0.5));
                else if (e[3] === "pull") ts.forEach(u => { ringFx([u.x, 0, u.z], "#c08aff", 1, 0.5); burst(posOf(u, 0.4), "#c08aff", 12, 1.4, 0.08, 1.4); });
                else if (e[3] === "warcry") ts.forEach(u => ringFx([u.x, 0, u.z], "#ffb02e", 0.7, 0.5));
            }
            // 🎲 the modes: ☠️ the mist's hurt, 🔥 the last one standing, 🌀 a blink (the move that follows is a leap)
            else if (kind === "poison") {
                const u = units[e[2]]; if (!u) return;
                const n = ++seq; if (n > (u.hpSeq || 0)) { u.hp = e[4]; u.hpSeq = n; setBar(u); }
                count("poison"); if (quiet) return;
                num(u, String(e[3]), "poison"); u.flashAt = clock; u.flashCol = [0.6, 1, 0.3];
                for (let i = 0; i < 4; i++) particle([u.x + (Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 0.3, u.z + (Math.random() - 0.5) * 0.5], [0, 0.7 + Math.random() * 0.5, 0], 0.9, 0.08, "#9cff4a", true, 0);
            }
            else if (kind === "mist") { count("mist"); if (!quiet) for (let i = 0; i < 40; i++) particle([(Math.random() - 0.5) * 7, 0.1 + Math.random() * 0.4, (Math.random() - 0.5) * 8], [(Math.random() - 0.5) * 0.4, 0.15, (Math.random() - 0.5) * 0.4], 2.4, 0.22, "#7fdc3a", true, 0); }
            else if (kind === "stand") {
                const u = units[e[2]]; if (!u) return;
                count("stand"); if (quiet) return;
                label(u, "🔥 Last Stand", "talent"); pillarFx([u.x, 0, u.z], "#ff7a1a", 2.2, 0.6); ringFx([u.x, 0, u.z], "#ffb02e", 1.4, 0.7); burst(posOf(u, 0.5), "#ff9f43", 18, 2, 0.09, 2);
            }
            else if (kind === "fall") { // 🕳️ (its "die" follows: it sinks rather than falls over)
                const u = units[e[2]]; if (!u) return;
                u.fell = true; count("fall"); if (quiet) return;
                label(u, "🕳️ Fell in"); burst(posOf(u, 0.1), "#2a1f3a", 14, 1.2, 0.09, 0.8);
            }
            else if (kind === "portal") { // 🌌 (the "move" that follows is a leap to the other end)
                const u = units[e[2]]; if (!u) return;
                count("portal"); if (quiet) return;
                ringFx([u.x, 0, u.z], "#c79bff", 1, 0.45); burst(posOf(u, 0.4), "#a57bff", 14, 1.6, 0.08, 1.6); label(u, "🌌 Portal");
            }
            else if (kind === "blink") {
                const u = units[e[2]]; if (!u) return;
                count("blink"); if (quiet) return;
                ringFx([u.x, 0, u.z], "#c08aff", 1, 0.45); burst(posOf(u, 0.4), "#c08aff", 14, 1.6, 0.08, 1.6); label(u, "🌀 Blink");
            }
            else if (kind === "summon") {
                addUnit({ id: e[2], k: e[3], s: 1, side: e[7], x: e[4], y: e[5], hp: e[6], cdLeft: 0, cdMax: 0 }, true);
                const u = units[e[2]]; count("summon");
                if (!quiet) { ringFx([u.x, 0, u.z], "#c08aff", 0.8, 0.7); pillarFx([u.x, 0, u.z], "#b46bff", 1.6, 0.35); burst([u.x, 0.2, u.z], "#c08aff", 16, 1.2, 0.08, 2.5); } else u.bornAt = -9;
            }
        }
        // ✨ an ability: the caster casts, and its own effect
        function skill(e) {
            const u = units[e[2]], k = e[3], v = e[4] != null ? units[e[4]] : null;
            if (!u) return;
            u.cdLeft = u.cdMax;
            if (quiet) return;
            count("skill:" + k);
            const st = opts.start.find(s => s.id === u.id), col = KIND_COL[k] || "#ffe27a", M = u.model;
            if (v) faceAt(u, v);
            u.castAt = clock;
            label(u, `${opts.abilityIconOf ? opts.abilityIconOf(k) : "✨"} ${st && st.abName ? st.abName : "Ability"}`);
            ringFx([u.x, 0, u.z], col, 0.75, 0.6);
            impact[u.id] = null;
            const tgt = v ? posOf(v) : posOf(u);
            if (k === "blast") { const c2 = /Demon|Human/.test(cat[u.k].faction) || /fire|flame|lava|pyro|harkon|xana|phoenix|anavin|dragon/i.test(cat[u.k].name) ? "#ff7a1a" : M.magic; impact[u.id] = { delay: meteor([tgt[0], 0, tgt[2]], c2) }; }
            else if (k === "stun") { if (M.ranged) { const ice = /ice|snow|sigurd|frost|water/i.test(cat[u.k].name) || /snowball/i.test(st && st.abName || ""); if (ice) impact[u.id] = { shots: 1, kind: "orb", col: "#bff0ff" }; else { lightning([tgt[0], 0, tgt[2]], "#9fe6ff"); impact[u.id] = { delay: 0 }; } } else { impact[u.id] = { delay: 0.18 }; setTimeout(later(() => { ringFx([tgt[0], 0, tgt[2]], "#9fe6ff", 1.5, 0.45); burst([tgt[0], 0.15, tgt[2]], "#c8b89a", 14, 2.4, 0.08, 1.5); K.shake = Math.max(K.shake, 0.12); }), 180 / speed); } }
            else if (k === "strike") { if (M.ranged) impact[u.id] = { shots: 1, kind: M.proj === "arrow" || M.proj === "bolt" || M.proj === "spear" ? M.proj : "orb", col: M.magic }; else { impact[u.id] = { delay: 0.16 }; u.atkAt = clock + 0.1; setTimeout(later(() => { slash(u, "#ffe27a", true); flashFx([tgt[0], tgt[1], tgt[2]], "#ffe27a", 0.5); }), 160 / speed); } }
            else if (k === "volley") impact[u.id] = { shots: 3, kind: M.proj && M.proj !== "orb" ? M.proj : "orb", col: M.magic };
            else if (k === "leap") { impact[u.id] = { delay: 0.42 }; setTimeout(later(() => { ringFx([u.tx, 0, u.tz], "#ffffff", 1.0, 0.4); burst([u.tx, 0.1, u.tz], "#c8b89a", 12, 2, 0.08, 1.4); }), 420 / speed); }
            else if (k === "fear") { ringFx([u.x, 0, u.z], "#b46bff", 2.4, 0.7); for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; particle([u.x, 0.4, u.z], [Math.cos(a) * 2.5, 0.5, Math.sin(a) * 2.5], 0.7, 0.1, "#b46bff"); } }
            else if (k === "heal") { pillarFx([u.x, 0, u.z], "#6fe39a", 2, 0.5); ringFx([u.x, 0, u.z], "#6fe39a", 2.2, 0.7); }
            else if (k === "shield" || k === "guard") { ringFx([u.x, 0, u.z], "#7cc4ff", k === "guard" ? 0.8 : 2.2, 0.6); flashFx(posOf(u), "#7cc4ff", 0.5); }
            else if (k === "rally") { ringFx([u.x, 0, u.z], "#ff9f43", 2.2, 0.7); for (let i = 0; i < 12; i++) particle([u.x + (Math.random() - 0.5) * 0.6, 0.2, u.z + (Math.random() - 0.5) * 0.6], [0, 1.6, 0], 0.6, 0.08, "#ffb02e", true, 0); }
            else if (k === "summon") ringFx([u.x, 0, u.z], "#c08aff", 1.2, 0.6);
        }
        // ⏱ the fight's clock (a tick): countdowns, and what wears off
        function setTick(t) {
            tick = t;
            Object.values(units).forEach(u => {
                u.stunned = u.stunUntil > t && !u.deadAt; u.feared = u.fearUntil > t && !u.deadAt;
                if (u.shieldUntil && t >= u.shieldUntil) u.shieldUntil = 0;
                if (u.summoned || !u.cdEl || u.deadAt || opts.badge) return;
                if (!u.stunned) u.cdLeft--;
                const secs = Math.max(0, Math.ceil(u.cdLeft / 10)), txt = u.cdLeft <= 5 ? "⚡" : u.icon + secs;
                if (u.cdEl.textContent !== txt) { u.cdEl.textContent = txt; u.cdEl.classList.toggle("ready", u.cdLeft <= 5); }
            });
        }
        // ---- the camera: behind your side, looking down at the board; drag to turn it
        function fit() {
            const r = host.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = Math.max(1, r.width); H = Math.max(1, r.height);
            canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
            canvas.style.width = W + "px"; canvas.style.height = H + "px";
        }
        let dist = 12;
        function camera() {
            // (a tall phone: looking down more, so the board fills its width; a wide screen: a lower, more 3D view)
            const asp = W / H, pitch = asp < 0.8 ? 1.06 : asp < 1.3 ? 0.95 : 0.84, fov = 0.62, P = persp(fov, asp, 0.1, 80);
            const tgt = [0, 0, 0.35];
            const eyeAt = (d) => [tgt[0] + Math.sin(yaw) * Math.cos(pitch) * d, tgt[1] + Math.sin(pitch) * d, tgt[2] + Math.cos(yaw) * Math.cos(pitch) * d];
            // as close as it can be with the whole board (and the units at the back) on the screen
            const pts = [[-3.55, 0, -4.05], [3.55, 0, -4.05], [-3.55, 0, 4.05], [3.55, 0, 4.05], [-3.3, 2.1, -3.6], [3.3, 2.1, -3.6], [0, 2.1, -3.6]]; // (the far row's heads, and their bars over them)
            const fits = (d) => { const m = mul(P, lookAt(eyeAt(d), tgt, [0, 1, 0])); return pts.every(p => { const q = xf(m, p); return q[3] > 0 && Math.abs(q[0] / q[3]) < 0.985 && Math.abs(q[1] / q[3]) < 0.96; }); };
            let lo = 5, hi = 40; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
            dist = hi;
            eye = eyeAt(dist);
            if (K.shake > 0) { eye = [eye[0] + (Math.random() - 0.5) * K.shake, eye[1] + (Math.random() - 0.5) * K.shake, eye[2]]; }
            vp = mul(P, lookAt(eye, tgt, [0, 1, 0]));
        }
        function project(p) { const q = xf(vp, p); if (q[3] <= 0) return null; return [(q[0] / q[3] * 0.5 + 0.5) * W, (1 - (q[1] / q[3] * 0.5 + 0.5)) * H]; }
        // drag to turn the board (a little); tap a unit to see it
        let drag = null;
        canvas.addEventListener("pointerdown", (ev) => { drag = { x: ev.clientX, y: ev.clientY, yaw, moved: false }; try { canvas.setPointerCapture(ev.pointerId); } catch (e) { } });
        canvas.addEventListener("pointermove", (ev) => { if (!drag) return; const dx = ev.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true; yaw = Math.max(-0.75, Math.min(0.75, drag.yaw - dx / 220)); });
        canvas.addEventListener("pointerup", (ev) => {
            if (!drag) return; const was = drag; drag = null;
            if (was.moved) return;
            const r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
            let best = null, bd = 46;
            Object.values(units).forEach(u => { if (u.deadAt) return; const p = project(posOf(u, 0.5)); if (!p) return; const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = u; } });
            showCard(best);
        });
        canvas.addEventListener("dblclick", () => { yaw = 0; });
        // a unit tapped: its card (what the page says about it), over the board
        let card = null, cardFor = null;
        function showCard(u) {
            if (card) { card.remove(); card = null; }
            if (!u || cardFor === u.id) { cardFor = null; return; }
            cardFor = u.id;
            const html = opts.describe ? opts.describe(u.k, u.s, { hp: Math.max(0, Math.round(u.hp)), max: u.max, mine: u.mine, summoned: u.summoned }) : null;
            if (!html) return;
            card = document.createElement("div"); card.className = "w3-card"; card.innerHTML = html;
            card.addEventListener("click", () => { card.remove(); card = null; cardFor = null; });
            ov.appendChild(card);
        }
        // ---- drawing a frame
        function placeBars() {
            Object.values(units).forEach(u => {
                const gone = u.deadAt != null && clock - u.deadAt > 0.6;
                if (gone) { if (u.bar.style.display !== "none") u.bar.style.display = "none"; return; }
                const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.22, u.z]);
                if (!p) return;
                u.bar.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
                const sh = u.shieldUntil > tick ? Math.min(100, 100 * u.shield / u.max) : 0;
                const w = sh.toFixed(0) + "%"; if (u.shBar.style.width !== w) u.shBar.style.width = w;
            });
        }
        function frame(ms) {
            if (!alive) return;
            const dt = Math.min(0.05, (ms - last) / 1000); last = ms; clock += dt * speed;
            const now = clock;
            camera();
            K.shake = Math.max(0, K.shake - dt * 0.8);
            // the board, and the fire in the braziers
            BOARD.forEach(b => eng.draw(b.mesh, ID(), b.col, b.em, b.alpha, b.blend));
            TILES.forEach(({ k, p }, i) => {
                tileDraws++;
                if (k === "pit") { eng.draw(S.disc, sc(at(p[0], 0.032, p[1]), 0.44, 1, 0.44), hex("#040208"), 0, 1, 0); eng.draw(S.thinRing, sc(at(p[0], 0.04, p[1]), 0.46, 1, 0.46), hex("#3a2a52"), 0, 1, 0); return; }
                const f = 0.5 + 0.5 * Math.sin(now * 3 + i);
                eng.draw(S.disc, sc(at(p[0], 0.034, p[1]), 0.42, 1, 0.42), hex("#6a3cff"), 1, 0.35 + 0.2 * f, 2);
                eng.draw(S.ring, ry(sc(at(p[0], 0.045, p[1]), 0.3 + 0.12 * f, 1, 0.3 + 0.12 * f), now * 2), hex("#c79bff"), 1, 0.8, 2);
            });
            [[-4.5, -4.9], [4.5, -4.9], [-4.5, 4.9], [4.5, 4.9]].forEach(([x, z], i) => {
                const f = 1 + 0.15 * Math.sin(now * 9 + i * 2);
                eng.draw(S.cone, sc(at(x, 1.0, z), 0.22 * f, 0.5 * f, 0.22 * f), hex("#ff9f43"), 1, 0.9, 2);
                eng.draw(S.cone, sc(at(x, 0.95, z), 0.13, 0.35 * f, 0.13), hex("#ffe27a"), 1, 1, 2);
                if (Math.random() < 0.3) particle([x + (Math.random() - 0.5) * 0.2, 1.1, z + (Math.random() - 0.5) * 0.2], [0, 1, 0], 0.7, 0.04, "#ffb02e", true, 0);
            });
            Object.values(units).forEach(u => drawUnit(u, now));
            // effects
            K.stepFx(dt);
            stats.draws = eng.frame(vp, eye); stats.frames++;
            placeBars();
            raf = requestAnimationFrame(frame);
        }
        fit(); camera();
        Object.values(units).forEach(u => setBar(u));
        const onResize = () => fit();
        window.addEventListener("resize", onResize);
        // (the graphics card took it back — not us letting it go, at the end)
        canvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); if (!alive) return; alive = false; if (opts.onLost) opts.onLost(); });
        raf = requestAnimationFrame(frame);
        return {
            event(e, q) { quiet = !!q; if (quiet) gen++; try { onEvent(e); } finally { quiet = false; } },
            tick: setTick,
            setSpeed(s) { speed = s; },
            stats: () => ({ ...stats, tiles: TILES.map(t => t.k), tileDraws, sunk: Object.values(units).filter(u => u.sunk).length, units: Object.keys(units).length, alive: Object.values(units).filter(u => u.deadAt == null).length, fxNow: fxs.length, parts: parts.length, w: W, h: H }),
            project: (id) => { const u = units[id]; return u ? project(posOf(u, 0.5)) : null; },
            unit: (id) => { const u = units[id]; return u ? { x: u.x, z: u.z, hp: u.hp, dead: u.deadAt != null, body: u.model.body, weapon: u.model.weapon, squad: u.model.squad, shield: u.shieldUntil > tick, stunned: u.stunned } : null; },
            resize: fit,
            destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); eng.free(); host.innerHTML = ""; host.classList.remove("w3-host"); }
        };
    }

    /* ---------------- 🏯 Gatekeepers (2026-12-15): a map — grass, the road, stone pads, trees, the enemies' portal
       and the castle gate — with your units on the pads and the enemies walking the road. Like fight(), it only
       shows: gatekeepers-core.js step() plays the level; the page hands this its state (sync) and what happened
       (event) each tick. ---------------- */
    // a little random from a number (the map's trees and stones: the same each time)
    const seeded = (n) => { let a = n >>> 0 || 1; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; };
    // 🎨 each land's ground: 🌲 green woods, 🌋 ash and embers, ❄️ snow, 🏜️ sand (few trees, more rocks), 🍄 a glowing
    // fen, 🌌 a night of crystals (trees: how many; ember: little glowing bits on the ground)
    const TD_THEMES = {
        green: { bg: "#0f1716", base: "#121a14", dirt: "#2a2218", grass: [["#3f6b35", "#38612f"], ["#2f5228", "#2b4a25"]], road: "#8a6a43", speck: "#a58457", edge: "#7b7d86", trunk: "#5a3d24", leaf: ["#24502a", "#2f6634"], rock: "#6c6a74" },
        ash: { bg: "#170f0d", base: "#1a1210", dirt: "#2a1a14", grass: [["#4a3b34", "#43352e"], ["#33261f", "#2e221c"]], road: "#5c4a40", speck: "#7d5c48", edge: "#57505c", trunk: "#2e2420", leaf: ["#3a2e2a", "#4a3a34"], rock: "#3e3842", ember: "#ff6a2a" },
        frost: { bg: "#121a24", base: "#1d2733", dirt: "#4a5a6c", grass: [["#dfe8f2", "#d3deea"], ["#b4c2d3", "#aab9cb"]], road: "#8e98a8", speck: "#b0bac8", edge: "#7c8796", trunk: "#4a3a2c", leaf: ["#2c4a44", "#eef4fa"], rock: "#8a94a4" },
        sand: { bg: "#1f170e", base: "#2a1f12", dirt: "#5a4630", grass: [["#d9b877", "#d0ae6b"], ["#b8965a", "#ad8c51"]], road: "#9c7a4c", speck: "#b89464", edge: "#8a7458", trunk: "#6b4f2e", leaf: ["#4f7a3a", "#6a8f45"], rock: "#a08060", trees: 0.12, rocks: 0.22 },
        swamp: { bg: "#0b120e", base: "#101812", dirt: "#26281a", grass: [["#3d4a2e", "#37432a"], ["#2a3420", "#26301d"]], road: "#4a3f2c", speck: "#5f5238", edge: "#4a5048", trunk: "#3a2e22", leaf: ["#2f3d26", "#46552e"], rock: "#4a4e48", ember: "#9cff6a" },
        void: { bg: "#0b0918", base: "#130f28", dirt: "#2a2244", grass: [["#3a3466", "#35305e"], ["#272248", "#231f42"]], road: "#5c5488", speck: "#8a80c0", edge: "#6a62a0", trunk: "#2a2440", leaf: ["#5a4aa8", "#7a6ad0"], rock: "#4a4470", ember: "#c8a8ff", trees: 0.3 }
    };
    function tdMeshes(eng, map, themeName) {
        const TH = TD_THEMES[themeName] || TD_THEMES.green;
        const B = [], X0 = (map.cols - 1) / 2, Z0 = (map.rows - 1) / 2;
        const add = (color, fn, em, blend, alpha) => { const g = new Geo(); fn(g); if (g.p.length) B.push({ mesh: eng.mesh(g), col: hex(color), em: em || 0, blend: blend || 0, alpha: alpha == null ? 1 : alpha }); };
        // (🛣️ every road: a map can have more — each comes in from the top or the bottom, down one column)
        const tiles = map.tiles || map.path, sides = (map.roads || []).slice(1);
        // (🏯 Gatekeepers 2 — map.blocks: no pads; on the map, trees and rocks only where nothing can be built)
        const v3 = Array.isArray(map.blocks), pads = v3 ? [] : map.pads;
        const road = new Set(tiles.map(([c, r]) => c + "," + r)), pad = new Set(pads.map(([c, r]) => c + "," + r));
        const first = map.path[0], last = map.path[map.path.length - 1];
        const offEdge = (c, rr) => sides.some(w => c === w.col && (w.from === "top" ? rr < 0 : rr >= map.rows)); // (a road's way in, off the map)
        const r = seeded(map.path.reduce((h, [c, rr]) => (h * 31 + c * 7 + rr) >>> 0, 17));
        // the ground under it all, and the grass (a checkerboard of two greens) around the road
        add(TH.base, g => g.disc(30, 40, at(0, -0.5, 0)));
        add(TH.dirt, g => g.box(map.cols + 5, 0.5, map.rows + 3, at(0, -0.27, 0)));
        const grass = TH.grass;
        for (let k = 0; k < 2; k++) {
            add(grass[0][k], g => { for (let c = 0; c < map.cols; c++) for (let rr = 0; rr < map.rows; rr++) if (!road.has(c + "," + rr) && (c + rr) % 2 === k) g.box(1, 0.06, 1, at(c - X0, 0, rr - Z0)); });
            // (the edges beyond the map: darker)
            add(grass[1][k], g => { for (let c = -2; c < map.cols + 2; c++) for (let rr = -1; rr < map.rows + 1; rr++) { if (c >= 0 && c < map.cols && rr >= 0 && rr < map.rows) continue; if ((c + rr) % 2 !== k) continue; if (rr === first[1] && c < 0) continue; if (rr === last[1] && c >= map.cols) continue; if (offEdge(c, rr)) continue; g.box(1, 0.06, 1, at(c - X0, -0.01, rr - Z0)); } });
        }
        // the road: packed earth, a little lower, with stones along its edges
        add(TH.road, g => {
            tiles.forEach(([c, rr]) => g.box(1, 0.05, 1, at(c - X0, -0.012, rr - Z0)));
            for (let c = -2; c < 0; c++) g.box(1, 0.05, 1, at(c - X0, -0.012, first[1] - Z0));
            sides.forEach(w => { for (let i = 1; i <= 2; i++) g.box(1, 0.05, 1, at(w.col - X0, -0.012, (w.from === "top" ? -i : map.rows - 1 + i) - Z0)); });
            for (let c = map.cols; c < map.cols + 2; c++) g.box(1, 0.05, 1, at(c - X0, -0.012, last[1] - Z0));
        });
        add(TH.speck, g => tiles.forEach(([c, rr]) => { for (let i = 0; i < 3; i++) g.box(0.12 + r() * 0.1, 0.03, 0.1 + r() * 0.1, at(c - X0 + (r() - 0.5) * 0.7, 0.02, rr - Z0 + (r() - 0.5) * 0.7)); }));
        add(TH.edge, g => tiles.forEach(([c, rr]) => {
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz]) => {
                if (road.has((c + dx) + "," + (rr + dz)) || offEdge(c + dx, rr + dz)) return;
                for (let i = 0; i < 2; i++) { const t = (r() - 0.5) * 0.8; g.ball(0.07 + r() * 0.04, 5, 3, sc(at(c - X0 + dx * 0.48 + (dz ? t : 0), 0.03, rr - Z0 + dz * 0.48 + (dx ? t : 0)), 1, 0.6, 1)); }
            });
        }));
        // the pads: round stone platforms, a rim of lighter stone
        add("#6f6a78", g => pads.forEach(([c, rr]) => g.cyl(0.42, 0.46, 0.14, 16, at(c - X0, 0.07, rr - Z0))));
        add("#9c96a8", g => pads.forEach(([c, rr]) => g.ring(0.42, 0.035, 20, 3, at(c - X0, 0.145, rr - Z0))));
        // trees and rocks: on the grass away from the road (and around the edges)
        const free = [], bigRocks = [];
        for (let c = -2; c < map.cols + 2; c++) for (let rr = -1; rr < map.rows + 1; rr++) {
            const k = c + "," + rr;
            if (road.has(k) || pad.has(k)) continue;
            if (v3 && c >= 0 && c < map.cols && rr >= 0 && rr < map.rows) continue; // (on the map: map.blocks, below)
            if (tiles.some(([pc, pr]) => Math.abs(pc - c) <= 1 && Math.abs(pr - rr) <= 1)) continue;
            if ((rr === first[1] && c < 1) || (rr === last[1] && c > map.cols - 2)) continue;
            if (sides.some(w => Math.abs(c - w.col) <= 1 && (w.from === "top" ? rr < 1 : rr > map.rows - 2))) continue; // (a road's portal)
            if (Math.abs(rr - first[1]) <= 1 && c < 0) continue; if (Math.abs(rr - last[1]) <= 1.5 && c >= map.cols) continue; // (the portal and the gate)
            free.push([c, rr]);
        }
        const trees = free.filter(() => r() < (TH.trees || 0.45)), rocks = free.filter(() => r() < (TH.rocks || 0.12));
        // 🌳 🪨 the map's own: a tree on most, a big rock on every third — right in the middle of its tile (nothing builds there)
        if (v3) map.blocks.forEach(([c, rr]) => { if ((c * 7 + rr * 3) % 3) trees.push([c, rr]); else bigRocks.push([c, rr]); });
        const T = trees.map(([c, rr]) => [c - X0 + (r() - 0.5) * 0.4, rr - Z0 + (r() - 0.5) * 0.4, 0.75 + r() * 0.5]);
        add(TH.trunk, g => T.forEach(([x, z, s]) => g.cyl(0.06 * s, 0.09 * s, 0.5 * s, 6, at(x, 0.25 * s, z))));
        add(TH.leaf[0], g => T.forEach(([x, z, s]) => g.cyl(0, 0.42 * s, 0.7 * s, 7, at(x, 0.72 * s, z)).cyl(0, 0.32 * s, 0.55 * s, 7, at(x, 1.08 * s, z))));
        add(TH.leaf[1], g => T.forEach(([x, z, s]) => g.cyl(0, 0.22 * s, 0.4 * s, 7, at(x, 1.38 * s, z))));
        if (TH.ember) add(TH.ember, g => rocks.concat(free.filter(() => r() < 0.08)).forEach(([c, rr]) => g.box(0.18 + r() * 0.2, 0.02, 0.04, ry(at(c - X0 + (r() - 0.5) * 0.6, 0.04, rr - Z0 + (r() - 0.5) * 0.6), r() * 3))), 1);
        add(TH.rock, g => rocks.forEach(([c, rr]) => g.ball(0.16 + r() * 0.12, 6, 4, sc(at(c - X0 + (r() - 0.5) * 0.5, 0.05, rr - Z0 + (r() - 0.5) * 0.5), 1.2, 0.7, 1))));
        add(TH.rock, g => bigRocks.forEach(([c, rr]) => g.ball(0.3, 7, 5, sc(at(c - X0, 0.1, rr - Z0), 1.15, 0.85, 1)).ball(0.17, 6, 4, sc(at(c - X0 + 0.24, 0.06, rr - Z0 + 0.16), 1.2, 0.7, 1))));
        // 🌀 the portal the enemies come out of (on the left): two dark stones and a lintel
        const px = -1.75 - X0, pz = first[1] - Z0, gx = map.cols + 0.55 - X0, gz = last[1] - Z0;
        add("#3a3346", g => g.box(0.26, 1.5, 0.3, at(px, 0.75, pz - 0.62)).box(0.26, 1.5, 0.3, at(px, 0.75, pz + 0.62)).box(0.34, 0.26, 1.6, at(px, 1.55, pz)));
        add("#c08aff", g => g.box(0.06, 0.06, 1.0, at(px + 0.15, 1.5, pz)), 1);
        // … and one at the top or bottom for each more road (turned to face the map)
        const portals = [{ x: px, z: pz, dir: "left" }, ...sides.map(w => ({ x: w.col - X0, z: (w.from === "top" ? -1.75 : map.rows + 0.75) - Z0, dir: w.from }))];
        portals.slice(1).forEach(P => {
            const s2 = P.dir === "top" ? 1 : -1;
            add("#3a3346", g => g.box(0.3, 1.5, 0.26, at(P.x - 0.62, 0.75, P.z)).box(0.3, 1.5, 0.26, at(P.x + 0.62, 0.75, P.z)).box(1.6, 0.26, 0.34, at(P.x, 1.55, P.z)));
            add("#c08aff", g => g.box(1.0, 0.06, 0.06, at(P.x, 1.5, P.z + 0.15 * s2)), 1);
        });
        // 🏰 the gate you're keeping (on the right): a wall across the road's end, two towers, the arch
        add("#8d8798", g => g.box(0.6, 1.25, 1.2, at(gx + 0.25, 0.62, gz - 1.25)).box(0.6, 1.25, 1.2, at(gx + 0.25, 0.62, gz + 1.25)).box(0.6, 0.35, 1.4, at(gx + 0.25, 1.32, gz))
            .cyl(0.42, 0.46, 1.9, 10, at(gx + 0.25, 0.95, gz - 1.95)).cyl(0.42, 0.46, 1.9, 10, at(gx + 0.25, 0.95, gz + 1.95)));
        add("#a39dae", g => { for (let i = -2; i <= 2; i++) if (i) g.box(0.62, 0.16, 0.22, at(gx + 0.25, 1.33, gz + i * 0.48)); g.box(0.66, 0.12, 0.22, at(gx + 0.25, 1.56, gz)); });
        add("#b3412f", g => g.cyl(0, 0.55, 0.7, 10, at(gx + 0.25, 2.25, gz - 1.95)).cyl(0, 0.55, 0.7, 10, at(gx + 0.25, 2.25, gz + 1.95)));
        add("#2a1c12", g => g.box(0.08, 1.0, 1.0, at(gx + 0.5, 0.5, gz)));
        add("#3f6fd6", g => g.box(0.04, 0.55, 0.3, at(gx - 0.08, 0.85, gz - 1.25)).box(0.04, 0.55, 0.3, at(gx - 0.08, 0.85, gz + 1.25)));
        add("#f0c75a", g => g.box(0.05, 0.08, 0.3, at(gx - 0.09, 0.62, gz - 1.25)).box(0.05, 0.08, 0.3, at(gx - 0.09, 0.62, gz + 1.25)), 0.4);
        return { B, portal: [px, pz], portals, gate: [gx, gz], bg: TH.bg };
    }
    // a hut's other soldiers, beside the first (2 at ▲2, 3 at ▲3)
    const SOLDIER_AT = { 2: [[0.26, 0.16]], 3: [[0.26, 0.16], [-0.24, 0.2]] };
    function td(host, opts) {
        const cat = opts.cat, map = opts.map;
        host.innerHTML = "";
        host.classList.add("w3-host");
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas";
        const ov = document.createElement("div"); ov.className = "w3-ov";
        host.appendChild(canvas); host.appendChild(ov);
        const eng = new Engine(canvas), S = sharedMeshes(eng), MAP = tdMeshes(eng, map, opts.theme);
        eng.bg = hex(MAP.bg);
        const models = {}, MONS = opts.monsters || {};
        const modelOf = (k) => models[k] || (models[k] = cat[k] ? buildModel(eng, cat[k]) : buildMonster(eng, MONS[k] || { key: k }));
        const stats = { frames: 0, draws: 0, fx: {}, models: 0 };
        // 💎 drops lying on the road: a button each (tap: opts.onGrab(id))
        const drops = {};
        let roadAt = null;
        const count = (k) => { stats.fx[k] = (stats.fx[k] || 0) + 1; };
        let speed = 1, clock = 0, last = performance.now(), raf = 0, alive = true, tick = 0, W = 1, H = 1, vp = ID(), eye = [0, 10, 8];
        let inset = { top: 0, bottom: 0, left: 0, right: 0 }, glowPads = null, selPad = null, rangeOf = null, selAt = null, flagR = null;
        const K = kit(eng, S, { count, speed: () => speed, tick: () => tick, scale: 0.92 });
        const { particle, burst, fxAdd, ringFx, flashFx, pillarFx, shot, meteor, lightning, slash, posOf, scaleOf, handOf, drawUnit } = K;
        const X0 = (map.cols - 1) / 2, Z0 = (map.rows - 1) / 2;
        const wp = (p) => [p[0] - X0, p[1] - Z0];
        // 🗺️ a big map (wider than 13 tiles): the camera shows a 13 × 7 piece of it — drag to slide it, it starts at the gate;
        // an arrow at the edge for the monsters out of sight (tap: go to them)
        const bigMap = map.cols > 13, VIEW = { c: 13, r: 7 };
        const panMax = [Math.max(0, (map.cols - VIEW.c) / 2), Math.max(0, (map.rows - VIEW.r) / 2)];
        const clampPan = (p) => [Math.max(-panMax[0], Math.min(panMax[0], p[0])), Math.max(-panMax[1], Math.min(panMax[1], p[1]))];
        let pan = bigMap ? clampPan(MAP.gate) : [0, 0], panGoal = null;
        const edges = {};
        if (bigMap) ["left", "right", "top", "bottom"].forEach(side => {
            const el = document.createElement("button"); el.type = "button"; el.className = "w3-edge " + side; el.hidden = true; el.dataset.edge = side;
            el.innerHTML = `<i>${{ left: "◀", right: "▶", top: "▲", bottom: "▼" }[side]}</i><b></b>`;
            el.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); });
            el.addEventListener("click", (ev) => { ev.stopPropagation(); const e = edges[side]; if (e.to) panGoal = clampPan(e.to); });
            ov.appendChild(el); edges[side] = { el, n: 0, to: null };
        });
        const units = {};
        // 🏯 Gatekeepers 2 (opts.v3): buildings (🛖 huts, ⚙️ machines) by id, the 🟩/🟥 grid while placing, what's picked
        const v3 = !!opts.v3, blds = {};
        let grid = null, sel3 = null;
        // ---- a unit (yours on a pad, an enemy on the road, a helper)
        function addUnit(id, k, p, side, extra) {
            const M = modelOf(k), mine = side !== "foe";
            const bar = document.createElement("div"), vb = extra && extra.v3bar; // (🏯 v3: a health bar for each of yours too — "hero" or "small")
            bar.className = "w3-bar" + (vb ? " v3 " + vb : mine ? " tw" : " foe") + ((side === "helper" && !vb) || (extra && extra.noBar) ? " sum" : "") + (extra && extra.boss ? " boss" : "");
            bar.innerHTML = vb === "hero" ? `<span class="w3-cd"></span><em class="w3-st"></em><i class="w3-up" hidden></i><b></b>` : vb ? `<b></b>` : mine ? (side === "helper" ? "" : `<span class="w3-cd"></span><em class="w3-st"></em><i class="w3-up" hidden></i>`) : `<b></b>`;
            ov.appendChild(bar);
            const face = mine ? -Math.PI / 2 : Math.PI / 2;
            const u = units[id] = {
                id, k, s: 1, side, mine, model: M, summoned: side === "helper", hp: 1, max: 1, x: p[0], z: p[1], fx: p[0], fz: p[1], tx: p[0], tz: p[1], mvAt: -9, mvDur: 0.1, leap: false,
                face, faceTo: face, walk: 0, walkAmt: 0, seed: Number(String(id).replace(/[^0-9]/g, "")) * 1.7 || 1, atkAt: -9, castAt: -9, hitAt: -9, deadAt: null, bornAt: clock, flashCol: null, flashAt: -9,
                stunUntil: 0, fearUntil: 0, shieldUntil: 0, rallyUntil: 0, blessUntil: 0, stunned: false, feared: false, bar, fill: bar.querySelector("b"), cdEl: bar.querySelector(".w3-cd"), stEl: bar.querySelector(".w3-st"), upEl: bar.querySelector(".w3-up"), pending: 0, gone: false, ...(extra || {})
            };
            stats.models = Object.keys(models).length;
            return u;
        }
        function drop(u) { if (u.bar) u.bar.remove(); delete units[u.id]; }
        const setBar = (u) => { if (u.fill) u.fill.style.width = Math.max(0, 100 * u.hp / u.max) + "%"; };
        function num(u, text, cls) {
            if (!u || ov.childElementCount > 90) return;
            const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.15, u.z]); if (!p) return;
            const d = document.createElement("div"); d.className = "w3-num " + (cls || ""); d.textContent = text;
            d.style.left = (p[0] + (Math.random() - 0.5) * 18) + "px"; d.style.top = p[1] + "px";
            ov.appendChild(d); setTimeout(() => d.remove(), 900);
        }
        function label(u, text, cls) {
            if (!u) return;
            const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.4, u.z]); if (!p) return;
            const d = document.createElement("div"); d.className = "w3-label " + (cls || ""); d.textContent = text;
            d.style.left = p[0] + "px"; d.style.top = p[1] + "px";
            ov.appendChild(d); setTimeout(() => d.remove(), 1300);
        }
        function die(u) { if (u.deadAt != null) return; u.deadAt = clock; u.hp = 0; setBar(u); count("die"); burst(posOf(u, 0.4), "#c9c3e6", 10, 1.2, 0.08, 1.4); }
        // a blow lands: its number, a flash, the bar (a newer blow already shown is never undone)
        function hurt(u, dmg, hpLeft, how, n) {
            if (!u || u.deadAt != null) return;
            if (n > (u.hpSeq || 0)) { u.hp = hpLeft; u.hpSeq = n; setBar(u); }
            u.hitAt = clock; u.flashAt = clock; u.flashCol = how === "s" ? [1, 0.9, 0.5] : [1, 0.35, 0.3];
            if (how === "s" || u.boss || dmg >= 60) num(u, String(dmg), how === "s" ? "big" : "");
            burst(posOf(u), "#ffd6d6", how === "s" ? 6 : 3, 1.3, 0.05, 1.1);
        }
        const settle = (u) => { if (u && --u.pending <= 0) { u.pending = 0; if (u.dieQueued) { u.dieQueued = false; die(u); } } };
        let seq = 0;
        const faceAt = (u, v) => { if (u && v && u !== v) u.faceTo = Math.atan2(v.x - u.x, v.z - u.z); };
        const later = (fn) => () => { if (alive) fn(); };
        // ---- what the level's state says: units placed, upgraded or sold; enemies walking; helpers
        function sync(st, posAt) {
            if (st.v === 3) return sync3(st, posAt);
            tick = st.tick; roadAt = posAt;
            const seen = new Set();
            st.towers.forEach(t => {
                const id = "u" + t.id; seen.add(id);
                let u = units[id];
                if (!u) {
                    u = addUnit(id, t.k, wp(map.pads[t.pad]), "mine", { pad: t.pad, kind: cat[t.k].ability.kind });
                    count("place"); ringFx([u.x, 0, u.z], "#ffe27a", 0.7, 0.5); pillarFx([u.x, 0, u.z], "#ffe27a", 1.4, 0.3); burst([u.x, 0.2, u.z], "#ffe27a", 14, 1.4, 0.07, 2);
                }
                if (u.s !== t.star) {
                    if (u.s && t.star > u.s) { count("upgrade"); ringFx([u.x, 0, u.z], "#ffd24a", 0.9, 0.6); pillarFx([u.x, 0, u.z], "#fff1a8", 1.8, 0.35); burst([u.x, 0.4, u.z], "#ffd24a", 18, 1.6, 0.08, 2.4); label(u, "▲".repeat(t.star)); }
                    u.s = t.star; if (u.stEl) u.stEl.textContent = "▲".repeat(t.star);
                }
                // 🦸 a hero walking where it was sent · 🚩 a hut's soldiers at their flag (the hut stays on its pad)
                const home = wp(map.pads[t.pad]), spot = t.at ? wp(t.at) : home;
                u.pad = t.pad; u.hut = !!(opts.hasFlag && opts.hasFlag(t)); u.walker = !!(opts.canWalk && opts.canWalk(t));
                u.soldiers = u.hut ? Math.max(1, Math.min(3, t.star)) : 1; u.home = home;
                u.away = Math.abs(spot[0] - home[0]) > 1e-3 || Math.abs(spot[1] - home[1]) > 1e-3 || !!t.to;
                u.dest = t.to ? wp(t.to) : null; u.flag = u.hut && (t.to || t.at) ? wp(t.to || t.at) : null;
                if (Math.abs(spot[0] - u.tx) > 1e-4 || Math.abs(spot[1] - u.tz) > 1e-4) {
                    u.fx = u.x; u.fz = u.z; u.tx = spot[0]; u.tz = spot[1]; u.mvAt = clock; u.mvDur = 0.1;
                    u.faceTo = Math.atan2(u.tx - u.fx, u.tz - u.fz);
                }
                u.rallyUntil = t.hasteT > 0 ? tick + t.hasteT : 0; u.blessUntil = t.blessT > 0 ? tick + t.blessT : 0;
                const ready = t.ab <= 0, tap = ready && t.auto === false, txt = tap ? "✋ TAP" : ready ? "⚡" : String(Math.ceil(t.ab / 10));
                if (u.cdEl && u.cdEl.textContent !== txt) { u.cdEl.textContent = txt; u.cdEl.classList.toggle("ready", ready); u.cdEl.classList.toggle("tap", tap); }
                // ⬆ enough gold to upgrade it (the page says: opts.canUp) — tap it for its panel
                const canUp = !!(opts.canUp && opts.canUp(t)); if (u.upEl && u.upEl.hidden === canUp) u.upEl.hidden = !canUp;
                if (t.face != null && units["u" + t.face]) faceAt(u, units["u" + t.face]);
            });
            syncFoes(st, posAt, seen);
            st.helpers.forEach(h => {
                const id = "u" + h.id; seen.add(id);
                if (!units[id]) {
                    const u = addUnit(id, h.k, wp(h.pos || posAt(h.d)), "helper");
                    count("helper"); ringFx([u.x, 0, u.z], "#c08aff", 0.8, 0.7); pillarFx([u.x, 0, u.z], "#b46bff", 1.6, 0.35); burst([u.x, 0.2, u.z], "#c08aff", 16, 1.2, 0.08, 2.5);
                    faceAt(u, { x: u.x - 1, z: u.z }); // (facing the way the enemies come)
                }
            });
            // gone from the level: sold (a puff), or an enemy that fell / got through (its own event shows that)
            Object.values(units).forEach(u => {
                if (seen.has(u.id) || u.deadAt != null || u.gone) return;
                if (u.side === "mine") { count("sell"); burst([u.x, 0.4, u.z], "#ffd24a", 16, 1.4, 0.07, 2); ringFx([u.x, 0, u.z], "#ffd24a", 0.6, 0.4); drop(u); }
                else if (u.side === "helper") die(u);
            });
        }
        // the monsters on the road
        function syncFoes(st, posAt, seen) {
            st.enemies.forEach(e => {
                const id = "u" + e.id; seen.add(id);
                let u = units[id];
                const p = wp(e.pos || posAt(e.d));
                if (!u) { u = addUnit(id, e.k, p, "foe", { boss: e.boss }); u.hp = e.hp; u.max = e.max; u.s = e.boss ? 5 : 1; setBar(u); }
                if (Math.abs(p[0] - u.tx) > 1e-4 || Math.abs(p[1] - u.tz) > 1e-4) {
                    u.fx = u.x; u.fz = u.z; u.tx = p[0]; u.tz = p[1]; u.mvAt = clock; u.mvDur = 0.1;
                    const back = e.backT > 0;
                    if (!back) u.faceTo = Math.atan2(u.tx - u.fx, u.tz - u.fz);
                } else if (e.holdBy && units["u" + e.holdBy]) faceAt(u, units["u" + e.holdBy]);
                else if (e.blk != null && units["u" + e.blk]) faceAt(u, units["u" + e.blk]); // (🏯 v3: the unit it's fighting)
                else if (e.siege != null && blds[e.siege]) faceAt(u, blds[e.siege]); // (… the building it's hitting)
                u.stunned = e.stunT > 0; u.feared = e.backT > 0; u.slowed = e.slowT > 0;
                const bur = e.burT > 0; if (bur !== !!u.burrowed) { u.burrowed = bur; burst([u.x, 0.1, u.z], "#c8a46a", 12, 1.4, 0.07, 1.6); }
            });
        }
        // 🏯 Gatekeepers 2: buildings (with health; a ruin), your units and heroes walking where they're sent
        const setBBar = (B) => { if (B.fill) B.fill.style.width = (B.dead ? 0 : Math.max(0, 100 * B.hp / B.max)) + "%"; };
        function sync3(st, posAt) {
            tick = st.tick; roadAt = posAt;
            const seen = new Set(), bseen = new Set();
            st.buildings.forEach(b => {
                bseen.add(b.id);
                let B = blds[b.id];
                const p = wp(b.pos), c = cat[b.k];
                if (!B) {
                    const bar = document.createElement("div"); bar.className = "w3-bar v3 bld";
                    bar.innerHTML = `<span class="w3-cd"></span><em class="w3-st"></em><i class="w3-up" hidden></i><b></b>`; ov.appendChild(bar);
                    B = blds[b.id] = { id: b.id, k: b.k, kind: b.kind, x: p[0], z: p[1], tiles: b.tiles.map(wp), s: 0, hp: b.hp, max: b.max, dead: false, bar, fill: bar.querySelector("b"), cdEl: bar.querySelector(".w3-cd"), stEl: bar.querySelector(".w3-st"), upEl: bar.querySelector(".w3-up"), bornAt: clock, hitAt: -9,
                        roof: c.attack !== "Melee" ? "#4f7fc9" : c.ability.kind === "heal" ? "#4fae6a" : "#c9a25a" };
                    count("build"); ringFx([B.x, 0, B.z], "#ffe27a", b.kind === "machine" ? 1.1 : 0.7, 0.5); pillarFx([B.x, 0, B.z], "#ffe27a", 1.4, 0.3); burst([B.x, 0.2, B.z], "#ffe27a", 14, 1.4, 0.07, 2);
                }
                B.hp = b.hp; B.max = b.max;
                if (B.s !== b.star) {
                    if (B.s && b.star > B.s) { count("upgrade"); ringFx([B.x, 0, B.z], "#ffd24a", 0.9, 0.6); pillarFx([B.x, 0, B.z], "#fff1a8", 1.8, 0.35); burst([B.x, 0.4, B.z], "#ffd24a", 18, 1.6, 0.08, 2.4); }
                    B.s = b.star; B.stEl.textContent = "▲".repeat(b.star);
                }
                if (B.dead !== b.dead) {
                    B.dead = b.dead;
                    if (b.dead) { count("ruin"); burst([B.x, 0.4, B.z], "#8a8494", 22, 1.8, 0.1, 2.2); burst([B.x, 0.3, B.z], "#ffb02e", 10, 2.2, 0.07, 1.4); K.shake = Math.max(K.shake, 0.12); }
                    else { count("rebuild"); ringFx([B.x, 0, B.z], "#6fe39a", 0.9, 0.6); burst([B.x, 0.4, B.z], "#8cff9c", 16, 1.5, 0.07, 2); }
                    B.bar.classList.toggle("ruin", b.dead);
                }
                setBBar(B);
                const ready = b.ab <= 0, tap = ready && b.auto === false && !b.dead, txt = b.dead ? "💥" : tap ? "✋ TAP" : ready ? "⚡" : String(Math.ceil(b.ab / 10));
                if (B.cdEl.textContent !== txt) { B.cdEl.textContent = txt; B.cdEl.classList.toggle("ready", ready && !b.dead); B.cdEl.classList.toggle("tap", tap); }
                const canUp = !b.dead && !!(opts.canUp && opts.canUp(b)); if (B.upEl.hidden === canUp) B.upEl.hidden = !canUp;
                // ⚙️ a machine: its own model on its tiles (a ruin: none)
                if (b.kind === "machine") {
                    const id = "u" + b.id; let u = units[id];
                    if (!b.dead) {
                        seen.add(id);
                        if (u && u.deadAt != null) { drop(u); u = null; }
                        if (!u) u = addUnit(id, b.k, p, "mine", { noBar: true, machine: b.id });
                        u.s = b.star;
                        if (b.face != null && units["u" + b.face]) faceAt(u, units["u" + b.face]);
                    } else if (u) { seen.add(id); if (u.deadAt == null) die(u); }
                }
            });
            Object.values(blds).forEach(B => { if (bseen.has(B.id)) return; count("sell"); burst([B.x, 0.4, B.z], "#ffd24a", 16, 1.4, 0.07, 2); ringFx([B.x, 0, B.z], "#ffd24a", 0.6, 0.4); B.bar.remove(); delete blds[B.id]; });
            st.units.forEach(x => {
                const id = "u" + x.id;
                let u = units[id];
                if (x.dead) { if (u) { seen.add(id); if (u.deadAt == null) die(u); } return; } // (🦸 down — up again later)
                seen.add(id);
                if (u && u.deadAt != null) { drop(u); u = null; }
                const p = wp(x.pos);
                if (!u) {
                    u = addUnit(id, x.k, p, x.summoned ? "helper" : "mine", { v3bar: x.hero ? "hero" : "small", hero: !!x.hero, from: x.from });
                    if (x.summoned) { count("helper"); ringFx([u.x, 0, u.z], "#c08aff", 0.8, 0.7); pillarFx([u.x, 0, u.z], "#b46bff", 1.6, 0.35); burst([u.x, 0.2, u.z], "#c08aff", 16, 1.2, 0.08, 2.5); }
                    else if (x.hero) { count("place"); ringFx([u.x, 0, u.z], "#ffe27a", 0.7, 0.5); pillarFx([u.x, 0, u.z], "#ffe27a", 1.4, 0.3); }
                    else burst([u.x, 0.2, u.z], "#ffe27a", 5, 0.9, 0.05, 1);
                }
                u.hp = x.hp; u.max = x.max; setBar(u);
                if (Math.abs(p[0] - u.tx) > 1e-4 || Math.abs(p[1] - u.tz) > 1e-4) {
                    u.fx = u.x; u.fz = u.z; u.tx = p[0]; u.tz = p[1]; u.mvAt = clock; u.mvDur = 0.1;
                    u.faceTo = Math.atan2(u.tx - u.fx, u.tz - u.fz);
                } else if (x.tgt != null && units["u" + x.tgt]) faceAt(u, units["u" + x.tgt]);
                u.blessUntil = x.blessT > 0 ? tick + x.blessT : 0; u.rallyUntil = x.hasteT > 0 ? tick + x.hasteT : 0;
                if (x.hero) {
                    if (u.s !== x.star) { if (u.s && x.star > u.s) { count("upgrade"); ringFx([u.x, 0, u.z], "#ffd24a", 0.9, 0.6); burst([u.x, 0.4, u.z], "#ffd24a", 18, 1.6, 0.08, 2.4); label(u, "▲".repeat(x.star)); } u.s = x.star; if (u.stEl) u.stEl.textContent = "▲".repeat(x.star); }
                    const ready = x.ab <= 0, tap = ready && x.auto === false, txt = tap ? "✋ TAP" : ready ? "⚡" : String(Math.ceil(x.ab / 10));
                    if (u.cdEl && u.cdEl.textContent !== txt) { u.cdEl.textContent = txt; u.cdEl.classList.toggle("ready", ready); u.cdEl.classList.toggle("tap", tap); }
                    const canUp = !!(opts.canUp && opts.canUp(x)); if (u.upEl && u.upEl.hidden === canUp) u.upEl.hidden = !canUp;
                    u.dest = Math.hypot(x.post[0] - x.pos[0], x.post[1] - x.pos[1]) > 0.05 ? wp(x.post) : null;
                }
            });
            syncFoes(st, posAt, seen);
            // gone from the level: a unit that fell, went with its hut, or a helper whose time was up
            Object.values(units).forEach(u => { if (seen.has(u.id) || u.deadAt != null || u.gone || u.side === "foe") return; die(u); });
        }
        // 🏯 Gatekeepers 2's own events (true: done here)
        function event3(e) {
            const kind = e[0];
            if (kind === "hurt") { const a = units["u" + e[1]], b = units["u" + e[2]]; if (a && b) { faceAt(a, b); a.atkAt = clock; } if (b) { count("hurt"); hurt(b, e[3], e[4], "a", ++seq); } return true; }
            if (kind === "bhurt") {
                const a = units["u" + e[1]], B = blds[e[2]]; if (!B) return true;
                if (a) { faceAt(a, B); a.atkAt = clock; }
                count("bhurt"); B.hp = e[4]; B.hitAt = clock; setBBar(B); burst([B.x, 0.45, B.z], "#d8b07a", 4, 1.2, 0.05, 1.2);
                const m = units["u" + B.id]; if (m && m.deadAt == null) { m.flashAt = clock; m.flashCol = [1, 0.35, 0.3]; }
                return true;
            }
            if (kind === "fall" || kind === "gone") { const u = units["u" + e[1]]; if (u) { count(kind); if (u.pending > 0) u.dieQueued = true; else die(u); } return true; }
            if (kind === "spawnu") { const B = blds[e[2]]; if (B) { count("spawnu"); burst([B.x, 0.3, B.z], "#ffe27a", 6, 1, 0.05, 1.2); } return true; }
            if (kind === "fixed" || kind === "rebuilt") { const B = blds[e[1]]; if (B) { count(kind); ringFx([B.x, 0, B.z], "#6fe39a", 0.8, 0.5); burst([B.x, 0.5, B.z], "#8cff9c", 14, 1.4, 0.07, 2); } return true; }
            if (kind === "move" || kind === "walk") { const p = wp([e[2], e[3]]); count(kind); ringFx([p[0], 0, p[1]], "#7cc4ff", 0.6, 0.6); return true; }
            if (kind === "gather") { const u = units["u" + e[1]]; count("gather"); if (u) { label(u, e[2] ? "📯" : "🏠"); ringFx([u.x, 0, u.z], "#ffd24a", 1.4, 0.6); } return true; }
            if (kind === "up-again") { count("upagain"); return true; }
            if (kind === "build" || kind === "hero" || kind === "sold" || kind === "up" || kind === "ruin") return true; // (sync shows those)
            if (kind === "skill" && e[5] && e[5].mend) e[5].mend.forEach(([t, id, hp]) => { if (t === "u") { const o = units["u" + id]; if (o && o.deadAt == null) { o.hp = hp; setBar(o); } } else { const B = blds[id]; if (B) { B.hp = hp; setBBar(B); } } });
            return false;
        }
        // ---- what happened this tick
        function event(e) {
            let kind = e[0];
            if (v3 && event3(e)) return;
            if (v3 && kind === "hit" && typeof e[1] === "string" && e[1][0] === "b") e = [kind, Number(e[1].slice(1)), ...e.slice(2)]; // (⚙️ a machine's shot: from its model)
            if (kind === "spawn" && e[5] != null) { const u = units["u" + e[1]], from = units["u" + e[5]]; if (u) u.bornAt = clock; const q = from || u; if (q) { count("split"); burst([q.x, 0.3, q.z], "#d8ffb0", 10, 1.4, 0.06, 1.6); ringFx([q.x, 0, q.z], "#d8ffb0", 0.6, 0.4); } return; }
            if (kind === "revive") { const u = units["u" + e[1]]; if (!u) return; count("revive"); u.hp = e[2]; setBar(u); u.dieQueued = false; u.bornAt = clock; burst([u.x, 0.3, u.z], "#e6dfc8", 14, 1.4, 0.06, 1.8); label(u, "♻️"); return; }
            if (kind === "heal") { const u = units["u" + e[1]]; count("heal"); if (u) ringFx([u.x, 0, u.z], "#6fe39a", 1.5, 0.6); (e[2] || []).forEach(id => { const o = units["u" + id]; if (o) for (let i = 0; i < 4; i++) particle([o.x + (Math.random() - 0.5) * 0.3, 0.2, o.z + (Math.random() - 0.5) * 0.3], [0, 1.2, 0], 0.6, 0.05, "#8cff9c", true, 0); }); return; }
            if (kind === "mend") { (e[1] || []).forEach(([id, hp]) => { const o = units["u" + id]; if (o && o.deadAt == null) { o.hp = hp; setBar(o); } }); return; }
            if (kind === "call") { const u = units["u" + e[1]]; count("call"); if (u) { ringFx([u.x, 0, u.z], "#ffd24a", 1.4, 0.6); label(u, "📯"); } return; }
            if (kind === "burrow") return;
            if (kind === "drop") { addDrop(e[1], e[2], e[3], e[4], e[6]); return; }
            if (kind === "grab") { takeDrop(e[1], true); return; }
            if (kind === "undrop") { takeDrop(e[1], false); return; }
            if (kind === "spawn") { const u = units["u" + e[1]]; if (u) { u.bornAt = clock; } const P = u ? MAP.portals.reduce((a, b) => (Math.hypot(b.x - u.x, b.z - u.z) < Math.hypot(a.x - u.x, a.z - u.z) ? b : a)) : MAP.portals[0], p = [P.x, P.z]; count("spawn"); burst([p[0] + 0.2, 0.8, p[1]], "#c08aff", 8, 1, 0.06, 1); if (e[3]) { count("boss"); ringFx([p[0] + 0.4, 0, p[1]], "#ff5a6a", 1.6, 0.8); K.shake = Math.max(K.shake, 0.15); } }
            else if (kind === "hit") {
                const a = units["u" + e[1]], b = units["u" + e[2]], n = ++seq; if (!b) return;
                const dmg = e[3], left = e[4], how = e[5];
                if (how === "p") { hurt(b, dmg, left, how, n); return; }
                if (!a) { hurt(b, dmg, left, how, n); return; }
                faceAt(a, b); a.atkAt = clock;
                const M = a.model;
                if (M.ranged && how === "a") {
                    const kindP = M.proj || "orb";
                    b.pending++;
                    shot(kindP, handOf(a), posOf(b), kindP === "orb" ? M.magic : kindP === "fire" ? "#ff7a1a" : null, later(() => {
                        hurt(b, dmg, left, how, n); settle(b);
                        if (kindP === "bomb" || kindP === "rock" || kindP === "skull") { burst(posOf(b, 0.3), kindP === "skull" ? "#7cff9a" : "#ffb02e", 10, 2, 0.08, 2); ringFx([b.x, 0, b.z], kindP === "skull" ? "#7cff9a" : "#ff9f43", 0.8, 0.4); }
                    }));
                } else {
                    b.pending++;
                    setTimeout(later(() => { hurt(b, dmg, left, how, n); settle(b); }), 110 / speed);
                    if (Math.random() < 0.5) slash(a, "#ffffff", false);
                }
            } else if (kind === "skill") skill(e);
            else if (kind === "hold") { const a = units["u" + e[1]], b = units["u" + e[2]]; if (a && b) { count("hold"); faceAt(b, a); faceAt(a, b); burst([(a.x + b.x) / 2, 0.5, (a.z + b.z) / 2], "#ffffff", 6, 1.2, 0.05, 1); } }
            else if (kind === "die") {
                const u = units["u" + e[1]]; if (!u) return;
                if (u.pending > 0) u.dieQueued = true; else die(u);
                num(u, "+" + e[2], "gold");
            } else if (kind === "leak") {
                const u = units["u" + e[1]]; if (!u) return;
                count("leak"); u.gone = true;
                flashFx([u.x, 0.6, u.z], "#ff5a6a", 0.7); burst([u.x, 0.6, u.z], "#ff5a6a", 14, 1.6, 0.08, 1.6); K.shake = Math.max(K.shake, 0.12);
                num(u, "−" + e[2] + " ❤️", "leak");
                drop(u);
            } else if (kind === "unhelp") { const u = units["u" + e[1]]; if (u) die(u); }
        }
        // ✨ an ability: the caster casts, then its own effect; the hits land with it
        function skill(e) {
            const u = units["u" + e[1]], k = e[2], v = e[3] != null ? units["u" + e[3]] : null, hits = e[4] || [];
            if (!u) return;
            count("skill:" + k);
            const col = KIND_COL[k] || "#ffe27a", M = u.model, c = cat[u.k];
            if (v) faceAt(u, v);
            u.castAt = clock;
            label(u, `${opts.abilityIconOf ? opts.abilityIconOf(k) : "✨"} ${c.ability.name}`);
            ringFx([u.x, 0, u.z], col, 0.7, 0.6);
            const tgt = v ? posOf(v) : posOf(u);
            const land = () => hits.forEach(([id, dmg, left]) => { const b = units["u" + id]; if (b) { hurt(b, dmg, left, "s", ++seq); settle(b); } });
            hits.forEach(([id]) => { const b = units["u" + id]; if (b) b.pending++; });
            if (k === "blast") { const c2 = /Demon/.test(c.faction) || /fire|flame|lava|pyro|harkon|xana|phoenix|anavin|dragon/i.test(c.name) ? "#ff7a1a" : M.magic || col; meteor([tgt[0], 0, tgt[2]], c2, later(land)); return; }
            if (k === "stun") {
                if (M.ranged) { const ice = /ice|snow|sigurd|frost|water|keyra/i.test(c.name) || /snowball/i.test(c.ability.name); if (ice) { shot("orb", handOf(u), tgt, "#bff0ff", later(() => { land(); burst([tgt[0], 0.4, tgt[2]], "#bff0ff", 16, 2, 0.08, 1.5); ringFx([tgt[0], 0, tgt[2]], "#bff0ff", 1.1, 0.45); }), true); return; } lightning([tgt[0], 0, tgt[2]], "#9fe6ff", later(land)); return; }
                setTimeout(later(() => { ringFx([tgt[0], 0, tgt[2]], "#9fe6ff", 1.2, 0.45); burst([tgt[0], 0.15, tgt[2]], "#c8b89a", 14, 2.4, 0.08, 1.5); K.shake = Math.max(K.shake, 0.1); land(); }), 180 / speed); return;
            }
            if (k === "strike" || k === "leap") {
                if (M.ranged) { shot(M.proj === "arrow" || M.proj === "bolt" || M.proj === "spear" ? M.proj : "orb", handOf(u), tgt, M.magic || col, later(() => { land(); flashFx(tgt, "#ffe27a", 0.45); }), true); return; }
                u.atkAt = clock + 0.1;
                if (k === "leap") { u.leap = true; u.fx = u.x; u.fz = u.z; u.tx = u.x; u.tz = u.z; u.mvAt = clock; u.mvDur = 0.42; count("leap"); }
                setTimeout(later(() => { slash(u, "#ffe27a", true); flashFx(tgt, "#ffe27a", 0.5); land(); u.leap = false; }), (k === "leap" ? 420 : 160) / speed); return;
            }
            if (k === "volley") {
                hits.forEach(([id], i) => { const b = units["u" + id]; if (!b) return; setTimeout(later(() => shot(M.proj && M.proj !== "orb" ? M.proj : "orb", handOf(u), posOf(b), M.magic || col, later(() => { const h = hits[i]; hurt(b, h[1], h[2], "s", ++seq); settle(b); }), true)), i * 90 / speed); });
                return;
            }
            if (k === "guard") { setTimeout(later(() => { ringFx([u.x, 0, u.z], "#7cc4ff", 1.6, 0.5); burst([u.x, 0.15, u.z], "#c8b89a", 16, 2.6, 0.08, 1.5); K.shake = Math.max(K.shake, 0.08); land(); }), 160 / speed); return; }
            if (k === "fear") { ringFx([u.x, 0, u.z], "#b46bff", 2.4, 0.7); for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; particle([u.x, 0.4, u.z], [Math.cos(a) * 2.5, 0.5, Math.sin(a) * 2.5], 0.7, 0.1, "#b46bff"); } land(); return; }
            const allies = (e[6] || []).map(id => units["u" + id]).filter(Boolean);
            if (k === "heal" && e[5] && e[5].mend) e[5].mend.forEach(([t, id]) => { const o = t === "u" ? units["u" + id] : blds[id]; if (o) allies.push(o); });
            if (k === "heal") { pillarFx([u.x, 0, u.z], "#6fe39a", 2, 0.5); ringFx([u.x, 0, u.z], "#6fe39a", 2.2, 0.7); allies.forEach(o => { for (let i = 0; i < 6; i++) particle([o.x + (Math.random() - 0.5) * 0.4, 0.1, o.z + (Math.random() - 0.5) * 0.4], [0, 1.4, 0], 0.7, 0.06, "#8cff9c", true, 0); }); if (e[5] != null && !(e[5].back === 0)) { label(u, "+1 ❤️", "heal"); count("life"); } land(); return; }
            if (k === "shield") { ringFx([u.x, 0, u.z], "#ffe27a", 2.2, 0.6); allies.forEach(o => { flashFx(posOf(o), "#ffe27a", 0.4); }); land(); return; }
            if (k === "rally") { ringFx([u.x, 0, u.z], "#ff9f43", 2.2, 0.7); allies.forEach(o => { for (let i = 0; i < 6; i++) particle([o.x + (Math.random() - 0.5) * 0.5, 0.2, o.z + (Math.random() - 0.5) * 0.5], [0, 1.6, 0], 0.6, 0.07, "#ffb02e", true, 0); }); land(); return; }
            if (k === "summon") { ringFx([u.x, 0, u.z], "#c08aff", 1.2, 0.6); land(); return; }
            land();
        }
        // ---- the camera: above the map, a little in front of it; the whole map (the portal and the gate too)
        // in what's left of the screen between the page's bars (inset)
        function fit() {
            const r = host.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = Math.max(1, r.width); H = Math.max(1, r.height);
            canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
            canvas.style.width = W + "px"; canvas.style.height = H + "px";
        }
        let dist = 12, fitPts = [];
        function camera() {
            const asp = W / H, pitch = asp < 1.2 ? 1.12 : 0.98, fov = 0.6, P = persp(fov, asp, 0.1, 90);
            const tgt = [0.25 + pan[0], 0, 0.3 + pan[1]];
            const eyeAt = (d) => [tgt[0], tgt[1] + Math.sin(pitch) * d, tgt[2] + Math.cos(pitch) * d];
            // (🗺️ a big map: the 13 × 7 piece round where the camera is, not all of it)
            const vx = bigMap ? pan[0] - (VIEW.c - 1) / 2 : -X0, vz = bigMap ? pan[1] - (VIEW.r - 1) / 2 : -Z0, vc = bigMap ? VIEW.c : map.cols, vr = bigMap ? VIEW.r : map.rows;
            const x0 = vx - 2.2, x1 = vx + vc + 1.1, z0 = vz - 0.6, z1 = vz + vr - 0.4;
            const pts = fitPts = [[x0, 0, z0], [x1, 0, z0], [x0, 0, z1], [x1, 0, z1], [x0, 1.3, z0], [x1, 1.3, z0], [(x0 + x1) / 2, 1.3, z0],
                ...(bigMap ? [] : [[MAP.gate[0] + 0.25, 2.6, MAP.gate[1] - 1.95], ...MAP.portals.slice(1).map(P => [P.x, 1.7, P.z])])]; // (🛣️ a road's portal at the top or bottom: in sight too)
            // the band between the bars, in screen units (−1 … 1)
            const yTop = 1 - 2 * inset.top / H, yBot = -1 + 2 * inset.bottom / H, xL = -1 + 2 * inset.left / W, xR = 1 - 2 * inset.right / W;
            const hw = Math.max(0.2, (xR - xL) / 2), hh = Math.max(0.2, (yTop - yBot) / 2);
            // the map's own box on the screen from a distance (null if a corner is behind the camera)
            const boxAt = (d) => { const m = mul(P, lookAt(eyeAt(d), tgt, [0, 1, 0])); let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity; for (const p of pts) { const q = xf(m, p); if (q[3] <= 0) return null; const x = q[0] / q[3], y = q[1] / q[3]; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); } return [a, b, c, e]; };
            const fits = (d) => { const b = boxAt(d); return !!b && (b[1] - b[0]) / 2 < hw * 0.98 && (b[3] - b[2]) / 2 < hh * 0.97; };
            let lo = 4, hi = 60; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
            dist = hi;
            // slide the picture so the map's box sits in the middle of the band
            const bx = boxAt(dist) || [0, 0, 0, 0], dx = (xL + xR) / 2 - (bx[0] + bx[1]) / 2, dy = (yTop + yBot) / 2 - (bx[2] + bx[3]) / 2;
            const shift = (m) => { const o = cp(m); for (let i = 0; i < 4; i++) { o[4 * i] = m[4 * i] + dx * m[4 * i + 3]; o[4 * i + 1] = m[4 * i + 1] + dy * m[4 * i + 3]; } return o; };
            eye = eyeAt(dist);
            if (K.shake > 0) eye = [eye[0] + (Math.random() - 0.5) * K.shake, eye[1] + (Math.random() - 0.5) * K.shake, eye[2]];
            vp = shift(mul(P, lookAt(eye, tgt, [0, 1, 0])));
        }
        function project(p) { const q = xf(vp, p); if (q[3] <= 0) return null; return [(q[0] / q[3] * 0.5 + 0.5) * W, (1 - (q[1] / q[3] * 0.5 + 0.5)) * H]; }
        // a tap: the pad there (or the unit standing on it)
        function padAt(x, y) {
            if (v3) return null;
            let best = null, bd = Infinity;
            const p0 = project([0, 0, 0]), p1 = project([1, 0, 0]), tile = p0 && p1 ? Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) : 40;
            map.pads.forEach(([c, rr], i) => {
                const q = project([c - X0, 0.15, rr - Z0]), q2 = project([c - X0, 0.9, rr - Z0]); if (!q) return;
                // (the pad, or the unit on it: anywhere from its foot to its chest)
                const d = Math.min(Math.hypot(q[0] - x, q[1] - y), q2 ? Math.hypot(q2[0] - x, q2[1] - y) : Infinity);
                if (d < bd) { bd = d; best = i; }
            });
            // (🦸 🚩 one that walked off its pad: tapping it is tapping its pad)
            Object.values(units).forEach(u => {
                if (u.side !== "mine" || !u.away || u.deadAt != null) return;
                const q = project([u.x, 0.15, u.z]), q2 = project([u.x, 0.9, u.z]); if (!q) return;
                const d = Math.min(Math.hypot(q[0] - x, q[1] - y), q2 ? Math.hypot(q2[0] - x, q2[1] - y) : Infinity);
                if (d < bd) { bd = d; best = u.pad; }
            });
            return bd <= Math.max(26, tile * 0.62) ? best : null;
        }
        // a tap on the ground: where on the map that is, in tiles ([column, row]; null: off it)
        function groundAt(x, y) {
            let best = null, bd = Infinity;
            const look = (c, rr) => { const q = project([c - X0, 0, rr - Z0]); if (!q) return; const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = [c, rr]; } };
            for (let c = -1; c <= map.cols; c += 0.25) for (let rr = -1; rr <= map.rows; rr += 0.25) look(c, rr);
            if (!best) return null;
            const [c0, r0] = best;
            for (let c = c0 - 0.25; c <= c0 + 0.25; c += 0.02) for (let rr = r0 - 0.25; rr <= r0 + 0.25; rr += 0.02) look(c, rr);
            return bd <= 40 && best[0] >= -0.5 && best[0] <= map.cols - 0.5 && best[1] >= -0.5 && best[1] <= map.rows - 0.5 ? best : null;
        }
        // 🏯 v3: the unit of yours tapped (a hero, a soldier): its id — from its feet to its head on the screen
        function mineAt(x, y) {
            let best = null, bd = Infinity;
            Object.values(units).forEach(u => {
                if (u.side !== "mine" || u.machine || u.deadAt != null) return;
                const q = project([u.x, 0.1, u.z]), q2 = project([u.x, u.model.height * scaleOf(u) * 0.8, u.z]); if (!q || !q2) return;
                const d = Math.min(Math.hypot(q[0] - x, q[1] - y), Math.hypot(q2[0] - x, q2[1] - y), Math.hypot((q[0] + q2[0]) / 2 - x, (q[1] + q2[1]) / 2 - y));
                const w = u.hero ? 0 : 6; // (a hero first, if they're on top of each other)
                if (d + w < bd) { bd = d + w; best = Number(u.id.slice(1)); }
            });
            return bd <= 24 ? best : null;
        }
        let down = null;
        canvas.addEventListener("pointerdown", (ev) => {
            down = { x: ev.clientX, y: ev.clientY };
            if (bigMap && canvas.setPointerCapture) { try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* (a finger already gone) */ } }
        });
        // 🗺️ a big map: dragging slides the camera (the ground follows the finger)
        canvas.addEventListener("pointermove", (ev) => {
            if (!down || !bigMap) return;
            const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
            if (!down.pan) {
                if (Math.hypot(dx, dy) <= 12) return;
                const o = project([pan[0], 0, pan[1]]), ox = project([pan[0] + 1, 0, pan[1]]), oz = project([pan[0], 0, pan[1] + 1]);
                down.pan = pan.slice(); down.sx = o && ox ? Math.max(8, ox[0] - o[0]) : 40; down.sz = o && oz ? Math.max(8, oz[1] - o[1]) : 30;
                panGoal = null;
            }
            pan = clampPan([down.pan[0] - dx / down.sx, down.pan[1] - dy / down.sz]);
        });
        canvas.addEventListener("pointercancel", () => { down = null; });
        canvas.addEventListener("pointerup", (ev) => {
            if (!down) return; const d = down; down = null;
            if (d.pan || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 12) return;
            const r = canvas.getBoundingClientRect();
            const tx = ev.clientX - r.left, ty = ev.clientY - r.top;
            if (opts.onTap) opts.onTap(padAt(tx, ty), groundAt(tx, ty), v3 ? mineAt(tx, ty) : null);
        });
        function addDrop(id, kind, n, d, pos) {
            if (!roadAt && !pos) return;
            const q = pos || roadAt(d), p = wp(q), el = document.createElement("button"); // (pos: where it fell — on whichever road)
            el.type = "button"; el.className = "w3-drop k-" + kind; el.dataset.drop = id;
            el.innerHTML = `<i>${opts.dropIcon ? opts.dropIcon(kind) : "💎"}</i>${n > 1 ? `<b>${n}</b>` : ""}`;
            el.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); });
            el.addEventListener("click", (ev) => { ev.stopPropagation(); if (opts.onGrab) opts.onGrab(id); });
            ov.appendChild(el);
            drops[id] = { el, x: p[0] + (Math.random() - 0.5) * 0.3, z: p[1] + (Math.random() - 0.5) * 0.3, at: clock };
            count("drop"); burst([drops[id].x, 0.4, drops[id].z], kind === "tokens" || kind === "crowns" ? "#ffd24a" : kind === "hearts" ? "#ff7ab0" : kind === "stardust" ? "#8ad8ff" : "#ffb02e", 12, 1.6, 0.07, 2.2);
        }
        function takeDrop(id, got) {
            const x = drops[id]; if (!x) return;
            delete drops[id];
            x.el.classList.add(got ? "got" : "gone"); x.el.disabled = true;
            setTimeout(() => x.el.remove(), 700);
        }
        // ---- a frame
        function placeBars() {
            Object.values(drops).forEach(x => { const p = project([x.x, 0.35, x.z]); if (p) x.el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; });
            Object.values(blds).forEach(B => { const p = project([B.x, B.dead ? 0.45 : B.kind === "machine" ? 1.05 : 1.0, B.z]); if (p) B.bar.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; });
            Object.values(units).forEach(u => {
                const gone = u.deadAt != null && clock - u.deadAt > 0.5;
                if (gone) { if (u.bar.style.display !== "none") u.bar.style.display = "none"; if (clock - u.deadAt > 2) drop(u); return; }
                const p = project([u.x, u.model.height * scaleOf(u) + (u.model.fly || 0) + 0.18, u.z]);
                if (!p) return;
                u.bar.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
            });
            if (bigMap) placeEdges();
        }
        // 🗺️ the monsters out of sight: how many past each edge of the band, and the nearest one (an arrow's tap goes there)
        function placeEdges() {
            const L = inset.left, R = W - inset.right, T = inset.top, Bm = H - inset.bottom, cx = (L + R) / 2, cy = (T + Bm) / 2;
            const got = { left: [], right: [], top: [], bottom: [] };
            Object.values(units).forEach(u => {
                if (u.side !== "foe" || u.deadAt != null || u.gone || u.burrowed) return;
                const p = project([u.x, 0.3, u.z]); if (!p) return;
                if (p[0] >= L && p[0] <= R && p[1] >= T && p[1] <= Bm) return;
                // (the edge it's furthest past, for the band's shape)
                const ex = (p[0] - cx) / Math.max(1, (R - L) / 2), ey = (p[1] - cy) / Math.max(1, (Bm - T) / 2);
                const side = Math.abs(ex) >= Math.abs(ey) ? (ex < 0 ? "left" : "right") : ey < 0 ? "top" : "bottom";
                got[side].push({ u, d: Math.hypot(u.x - pan[0], u.z - pan[1]), p });
            });
            Object.keys(edges).forEach(side => {
                const e = edges[side], list = got[side];
                e.n = list.length; e.to = null;
                if (!list.length) { if (!e.el.hidden) e.el.hidden = true; return; }
                list.sort((a, b) => a.d - b.d);
                const n = list[0]; e.to = [n.u.x, n.u.z];
                if (e.el.hidden) e.el.hidden = false;
                const b = e.el.lastChild, t = String(list.length); if (b.textContent !== t) b.textContent = t;
                // (along its edge, level with the nearest one — kept inside the band)
                const x = side === "left" ? L + 24 : side === "right" ? R - 24 : Math.max(L + 30, Math.min(R - 30, n.p[0]));
                const y = side === "top" ? T + 24 : side === "bottom" ? Bm - 24 : Math.max(T + 30, Math.min(Bm - 30, n.p[1]));
                e.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
            });
        }
        function frame(ms) {
            if (!alive) return;
            const dt = Math.min(0.05, (ms - last) / 1000); last = ms; clock += dt * speed;
            const now = clock;
            if (panGoal) { const k = Math.min(1, dt * 9); pan = [pan[0] + (panGoal[0] - pan[0]) * k, pan[1] + (panGoal[1] - pan[1]) * k]; if (Math.hypot(panGoal[0] - pan[0], panGoal[1] - pan[1]) < 0.02) { pan = panGoal; panGoal = null; } }
            camera();
            K.shake = Math.max(0, K.shake - dt * 0.8);
            MAP.B.forEach(b => eng.draw(b.mesh, ID(), b.col, b.em, b.alpha, b.blend));
            // the portal's swirl; the pads you can place on (glowing), the one picked, and its reach
            MAP.portals.forEach(P => {
                const side = P.dir !== "left", s2 = P.dir === "top" ? 1 : -1, turn = (m) => (side ? rx(m, -Math.PI / 2 * s2) : rz(m, Math.PI / 2));
                const ox = side ? 0 : 0.05, oz = side ? 0.05 * s2 : 0;
                for (let i = 0; i < 3; i++) eng.draw(S.ring, turn(ry(sc(at(P.x + ox, 0.78, P.z + oz), 0.5 - i * 0.13, 1, 0.5 - i * 0.13), now * (2 + i))), hex(i ? "#b46bff" : "#e2c8ff"), 1, 0.75, 2);
                eng.draw(S.disc, turn(sc(at(P.x + ox * 1.6, 0.78, P.z + oz * 1.6), 0.55, 1, 0.55)), hex("#3b1d5c"), 1, 0.85, 1);
                if (Math.random() < 0.3) particle(side ? [P.x + (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.8, P.z + 0.1 * s2] : [P.x + 0.1, 0.4 + Math.random() * 0.8, P.z + (Math.random() - 0.5) * 0.8], side ? [0, 0.3, 0.6 * s2] : [0.6, 0.3, 0], 0.6, 0.05, "#c08aff", true, 0);
            });
            if (glowPads) glowPads.forEach(i => { const [c, rr] = map.pads[i]; eng.draw(S.ring, sc(at(c - X0, 0.17, rr - Z0), 0.4, 1, 0.4), hex("#6fe39a"), 1, 0.55 + 0.35 * Math.sin(now * 5), 2); });
            if (selPad != null && map.pads[selPad]) {
                const [c, rr] = map.pads[selPad], [ax, az] = selAt ? [selAt[0] - X0, selAt[1] - Z0] : [c - X0, rr - Z0];
                eng.draw(S.ring, sc(at(c - X0, 0.18, rr - Z0), 0.46, 1, 0.46), hex("#ffd24a"), 1, 0.95, 2);
                if (selAt) eng.draw(S.ring, sc(at(ax, 0.18, az), 0.4, 1, 0.4), hex("#ffd24a"), 1, 0.8, 2);
                if (rangeOf) { eng.draw(S.disc, sc(at(ax, 0.035, az), rangeOf, 1, rangeOf), hex("#ffe27a"), 1, 0.1, 1); eng.draw(S.thinRing, sc(at(ax, 0.05, az), rangeOf, 1, rangeOf), hex("#ffe27a"), 1, 0.7, 2); }
                // 🚩 where its flag can go: this far round its hut
                if (flagR) eng.draw(S.thinRing, sc(at(c - X0, 0.06, rr - Z0), flagR, 1, flagR), hex("#ff6b5a"), 1, 0.55 + 0.25 * Math.sin(now * 4), 2);
            }
            // 🏯 Gatekeepers 2: 🟩/🟥 where the picked one can go; 🛖 huts, ⚙️ machines' platforms, 🏚️ ruins; what's picked
            if (v3) {
                if (grid) grid.forEach(([c, rr, ok]) => eng.draw(S.cube, sc(at(c - X0, 0.045, rr - Z0), 0.9, 0.012, 0.9), hex(ok ? "#5fe08a" : "#ff5a5a"), 1, ok ? 0.42 + 0.12 * Math.sin(now * 5) : 0.3, 1));
                Object.values(blds).forEach(B => {
                    const flash = clock - B.hitAt < 0.15 ? 0.6 : 0, born = Math.min(1, (clock - B.bornAt) / 0.25);
                    if (B.dead) {
                        // (a ruin: broken walls, rubble, a little smoke)
                        eng.draw(S.cylinder, sc(at(B.x - 0.12, 0.08, B.z), 0.14, 0.16, 0.14), hex("#4a4048"), 0, 1, 0);
                        eng.draw(S.cylinder, sc(at(B.x + 0.16, 0.05, B.z + 0.08), 0.1, 0.1, 0.1), hex("#4a4048"), 0, 1, 0);
                        eng.draw(S.cube, ry(sc(at(B.x + 0.05, 0.04, B.z - 0.18), 0.34, 0.06, 0.08), 0.6), hex("#3a2a1c"), 0, 1, 0);
                        if (B.kind === "machine") eng.draw(S.cube, sc(at(B.x, 0.03, B.z), 1.6, 0.05, 0.7), hex("#3a2a1c"), 0, 1, 0);
                        if (Math.random() < 0.15 * speed) particle([B.x + (Math.random() - 0.5) * 0.3, 0.2, B.z + (Math.random() - 0.5) * 0.3], [0, 0.5, 0], 1.2, 0.08, "#5a5560", false, 0);
                        return;
                    }
                    if (B.kind === "machine") { eng.draw(S.cube, sc(at(B.x, 0.05, B.z), 1.7 * born, 0.1, 0.78 * born), hex("#7a5232"), flash, 1, 0); eng.draw(S.cube, sc(at(B.x, 0.11, B.z), 1.5 * born, 0.03, 0.6 * born), hex("#9a6c42"), flash, 1, 0); return; }
                    const k = 0.9 + 0.1 * born;
                    eng.draw(S.cylinder, sc(at(B.x, 0.2 * k, B.z), 0.3 * k, 0.4 * k, 0.3 * k), hex("#8a6038"), flash, 1, 0);
                    eng.draw(S.cone, sc(at(B.x, 0.58 * k, B.z), 0.42 * k, 0.36 * k, 0.42 * k), hex(B.roof), flash, 1, 0);
                    eng.draw(S.cube, sc(at(B.x, 0.14, B.z + 0.29), 0.13, 0.22, 0.02), hex("#3a2412"), 0, 1, 0);
                });
                if (sel3) {
                    const pulse = 0.85 + 0.15 * Math.sin(now * 6);
                    if (sel3.bld != null && blds[sel3.bld]) { const B = blds[sel3.bld], w = B.kind === "machine" ? 1.05 : 0.55; eng.draw(S.ring, sc(at(B.x, 0.07, B.z), w, 1, B.kind === "machine" ? 0.6 : 0.55), hex("#ffd24a"), 1, pulse, 2); }
                    (sel3.ids || []).forEach(id => { const u = units["u" + id]; if (u && u.deadAt == null) eng.draw(S.ring, sc(at(u.x, 0.06, u.z), 0.24, 1, 0.24), hex("#ffd24a"), 1, pulse, 2); });
                    if (sel3.at) { const p = wp(sel3.at); eng.draw(S.thinRing, sc(at(p[0], 0.06, p[1]), sel3.r || 1, 1, sel3.r || 1), hex("#ffd24a"), 1, 0.6, 2); eng.draw(S.disc, sc(at(p[0], 0.03, p[1]), sel3.r || 1, 1, sel3.r || 1), hex("#ffe27a"), 1, 0.08, 1); }
                    if (sel3.reach && sel3.reachAt) { const p = wp(sel3.reachAt); eng.draw(S.disc, sc(at(p[0], 0.035, p[1]), sel3.reach, 1, sel3.reach), hex("#ffe27a"), 1, 0.08, 1); eng.draw(S.thinRing, sc(at(p[0], 0.05, p[1]), sel3.reach, 1, sel3.reach), hex("#ffe27a"), 1, 0.55, 2); }
                }
                Object.values(units).forEach(u => { if (u.hero && u.dest && u.deadAt == null) eng.draw(S.ring, sc(at(u.dest[0], 0.08, u.dest[1]), 0.28 + 0.05 * Math.sin(now * 6), 1, 0.28 + 0.05 * Math.sin(now * 6)), hex("#7cc4ff"), 1, 0.8, 2); });
            }
            // 🛖 a hut on its pad (its soldiers by it, or at their 🚩 flag) · 🦸 a hero's empty pad (a faint ring) and where it's going
            Object.values(units).forEach(u => {
                if (u.side !== "mine" || u.deadAt != null || !u.home) return;
                const [hx, hz] = u.home;
                if (u.hut) {
                    eng.draw(S.cylinder, sc(at(hx, 0.17, hz), 0.24, 0.3, 0.24), hex("#8a6038"), 0, 1, 0);
                    eng.draw(S.cone, sc(at(hx, 0.47, hz), 0.32, 0.3, 0.32), hex("#c9a25a"), 0, 1, 0);
                    eng.draw(S.cube, sc(at(hx + 0.12, 0.25, hz + 0.22), 0.1, 0.16, 0.02), hex("#3a2412"), 0, 1, 0);
                } else if (u.away) eng.draw(S.ring, sc(at(hx, 0.17, hz), 0.34, 1, 0.34), hex("#ffe27a"), 1, 0.35, 2);
                if (u.flag) {
                    const [fx, fz] = u.flag;
                    // (behind them and to the side: never hidden by its own soldiers)
                    eng.draw(S.disc, sc(at(fx - 0.42, 0.03, fz - 0.32), 0.09, 1, 0.09), hex("#3a2412"), 0, 0.6, 1);
                    eng.draw(S.cube, sc(at(fx - 0.42, 0.6, fz - 0.32), 0.04, 1.2, 0.04), hex("#5a3a1e"), 0, 1, 0);
                    eng.draw(S.cube, sc(at(fx - 0.26, 1.05, fz - 0.32), 0.32, 0.22, 0.03), hex("#ff4b3a"), 0.5, 1, 0);
                }
                if (u.dest && !u.hut) eng.draw(S.ring, sc(at(u.dest[0], 0.08, u.dest[1]), 0.28 + 0.05 * Math.sin(now * 6), 1, 0.28 + 0.05 * Math.sin(now * 6)), hex("#7cc4ff"), 1, 0.8, 2);
            });
            Object.values(units).forEach(u => {
                if (u.burrowed && u.deadAt == null) { eng.draw(S.ball, sc(at(u.x, 0.02, u.z), 0.3, 0.1, 0.3), hex("#a8864a"), 0, 1, 0); if (Math.random() < 0.3 * speed) particle([u.x + (Math.random() - 0.5) * 0.3, 0.08, u.z + (Math.random() - 0.5) * 0.3], [0, 0.6, 0], 0.4, 0.05, "#d8b878", false, 1); if (u.bar.style.visibility !== "hidden") u.bar.style.visibility = "hidden"; return; }
                if (u.bar && u.bar.style.visibility === "hidden") u.bar.style.visibility = "";
                drawUnit(u, now);
                // (a hut's other soldiers: two at ▲2, three at ▲3 — beside the first)
                if (u.hut && u.soldiers > 1 && u.deadAt == null) SOLDIER_AT[u.soldiers].forEach(([dx, dz]) => { const v = Object.assign({}, u, { tx: u.tx + dx, tz: u.tz + dz, fx: u.fx + dx, fz: u.fz + dz, x: u.x + dx, z: u.z + dz, seed: u.seed + dx * 7 }); drawUnit(v, now); });
                if (u.deadAt == null && u.blessUntil > tick) eng.draw(S.ring, ry(sc(at(u.x, 0.1, u.z), 0.36, 1, 0.36), -now * 3), hex("#ffe27a"), 1, 0.6, 2);
                if (u.deadAt == null && u.slowed) eng.draw(S.ring, sc(at(u.x, 0.06, u.z), 0.3, 1, 0.3), hex("#7cc4ff"), 1, 0.5, 2);
            });
            K.stepFx(dt);
            stats.draws = eng.frame(vp, eye); stats.frames++;
            placeBars();
            raf = requestAnimationFrame(frame);
        }
        fit(); camera();
        const onResize = () => fit();
        window.addEventListener("resize", onResize);
        canvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); if (!alive) return; alive = false; if (opts.onLost) opts.onLost(); });
        raf = requestAnimationFrame(frame);
        return {
            sync, event,
            setSpeed(s) { speed = s; },
            setInset(o) { inset = { top: 0, bottom: 0, left: 0, right: 0, ...(o || {}) }; },
            // the pads to glow (where a unit can go), the one picked, and the reach to show round it (tiles)
            // (o.at: where it stands now, if it walked off its pad — the reach round that; o.flagR: 🚩 how far its flag can go)
            setPads(list, sel, range, o) { glowPads = list && list.length ? list.slice() : null; selPad = sel == null ? null : sel; rangeOf = range || null; selAt = (o && o.at) || null; flagR = (o && o.flagR) || null; },
            groundAt,
            padAt,
            mineAt,
            // 🏯 v3: the 🟩/🟥 tiles while placing ([[c, r, ok]] or null); what's picked ({ bld, ids, at, r, reach, reachAt } or null)
            setGrid(cells) { grid = cells && cells.length ? cells.slice() : null; },
            setSel(o) { sel3 = o || null; },
            bld: (id) => { const B = blds[id]; return B ? { dead: B.dead, hp: B.hp, max: B.max, stars: B.s, kind: B.kind, screen: project([B.x, 0.3, B.z]), bar: B.bar.getBoundingClientRect() } : null; },
            grid: () => (grid ? grid.slice() : null),
            sel: () => sel3,
            // the map on the screen (its corners, the trees at the back, the gate's towers): { left, right, top, bottom }
            mapBox: () => { const q = fitPts.map(project).filter(Boolean); return { left: Math.min(...q.map(p => p[0])), right: Math.max(...q.map(p => p[0])), top: Math.min(...q.map(p => p[1])), bottom: Math.max(...q.map(p => p[1])) }; },
            padScreen: (i) => { const p = map.pads[i]; return p ? project([p[0] - X0, 0.15, p[1] - Z0]) : null; },
            stats: () => ({ ...stats, units: Object.keys(units).length, fxNow: K.fxs.length, parts: K.parts.length, w: W, h: H }),
            drops: () => Object.keys(drops).map(id => { const x = drops[id], p = project([x.x, 0.35, x.z]); return { id: +id, screen: p }; }),
            // 🛣️ where the monsters come in (the left one, and a road's at the top or bottom), on the screen
            portals: () => MAP.portals.map(P => ({ dir: P.dir, x: P.x, z: P.z, screen: project([P.x, 0.8, P.z]) })),
            unit: (id) => { const u = units["u" + id]; return u ? { hpBar: !!(u.fill && u.bar.classList.contains("v3")), barW: u.fill ? u.fill.style.width : null, burrowed: !!u.burrowed, monster: u.model.monster || null, height: u.model.height, fly: u.model.fly || 0, x: u.x, z: u.z, hp: u.hp, dead: u.deadAt != null, drawn: u.drawn || null, walk: u.walk, walkAmt: u.walkAmt, atkAt: u.atkAt, castAt: u.castAt, now: clock, face: u.face, stars: u.s, stunned: u.stunned, body: u.model.body, weapon: u.model.weapon, screen: project(posOf(u, 0.5)), hut: !!u.hut, soldiers: u.soldiers || 0, away: !!u.away, flag: u.flag || null, dest: u.dest || null } : null; },
            // a spot on the map (in tiles) on the screen
            tileScreen: (c, rr) => project([c - X0, 0, rr - Z0]),
            // 🗺️ a big map: where the camera is (in tiles), sliding it there, the arrows at the edges
            big: bigMap,
            pan: () => [pan[0] + X0, pan[1] + Z0],
            panTo(c, rr, now) { const g = clampPan([c - X0, rr - Z0]); if (now) { pan = g; panGoal = null; camera(); } else panGoal = g; }, // (now: there at once — the screen spots too)
            edges: () => Object.fromEntries(Object.keys(edges).map(k => [k, { n: edges[k].n, shown: !edges[k].el.hidden, to: edges[k].to && [edges[k].to[0] + X0, edges[k].to[1] + Z0], screen: edges[k].el.hidden ? null : edges[k].el.getBoundingClientRect() }])),
            resize: fit,
            destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); eng.free(); host.innerHTML = ""; host.classList.remove("w3-host"); }
        };
    }

    /* ---------------- 👹 Gatekeepers' monsters: their own models (never a troop's or a hero's) ---------------- */
    // a few kinds of body — two legs, four legs, a bug's six, a blob, a floating wraith, a golem, a dragon, a worm, a bat —
    // each monster with its own colours and parts (MON_LOOKS)
    function mHumanoid(M, L) {
        const W = L.wide || 1, skin = L.skin, cloth = L.cloth || skin, dark = L.dark || "#2a2430", eye = L.eye || "#ffe27a", arms = L.arms || 1, hd = L.head || 1, hunch = L.hunch || 0;
        const hip = 0.34 * (L.legs || 1), sh = hip + 0.36 * (L.torso || 1), bone = L.bones, robe = L.robe;
        const hy = sh + 0.1 - hunch * 0.05, hz = 0.02 + hunch * 0.12;
        M.bone("legL", "root", [-0.09 * W, hip, 0]).bone("legR", "root", [0.09 * W, hip, 0]).bone("body", "root", [0, hip, 0])
            .bone("head", "body", [0, hy, hz]).bone("armL", "body", [-0.2 * W, sh - 0.03, hunch * 0.06]).bone("armR", "body", [0.2 * W, sh - 0.03, hunch * 0.06])
            .bone("wR", "armR", [0.2 * W, sh - 0.03 - 0.36 * arms, hunch * 0.06 + 0.03]);
        const legCol = L.legCol || (robe ? cloth : bone ? skin : L.pants || dark);
        ["legL", "legR"].forEach(b => {
            if (bone) M.add(b, skin, 0, g => g.cyl(0.022, 0.022, hip - 0.05, 5, at(0, -(hip - 0.05) / 2, 0)).ball(0.04, 5, 4, at(0, -hip / 2, 0.01)).box(0.07, 0.03, 0.12, at(0, -hip + 0.02, 0.03)));
            else M.add(b, legCol, 0, g => g.cyl(0.055 * W, 0.045 * W, hip - 0.04, 7, at(0, -(hip - 0.04) / 2, 0)).box(0.1 * W, 0.05, 0.15, at(0, -hip + 0.025, 0.04)));
            if (L.wraps) M.add(b, L.wraps, 0, g => { for (let i = 0; i < 3; i++) g.ring(0.055 * W, 0.012, 8, 3, rz(at(0, -0.06 - i * 0.09, 0), 0.25)); });
        });
        const tH = sh - hip;
        if (bone) {
            M.add("body", skin, 0, g => { g.cyl(0.025, 0.025, tH, 5, at(0, tH / 2, -0.02)); for (let i = 0; i < 4; i++) g.ring(0.1 - i * 0.012, 0.014, 10, 3, sc(at(0, tH * 0.45 + i * 0.065, 0.01), 1, 1, 0.75)); g.ball(0.07, 6, 4, sc(at(0, 0.02, 0), 1.3, 0.6, 0.9)); });
        } else {
            M.add("body", cloth, 0, g => g.ball(0.19, 9, 6, sc(rx(at(0, tH * 0.55, 0), hunch * 0.5), W, tH / 0.36, 0.74)));
            if (L.belly) M.add("body", L.belly, 0, g => g.ball(0.15, 8, 5, sc(at(0, tH * 0.42, 0.06), W, tH / 0.42, 0.7)));
            if (robe) M.add("body", cloth, 0, g => g.cyl(0.15 * W, 0.24 * W, hip + 0.1, 10, at(0, -hip / 2 + 0.06, 0)));
            if (L.wraps) M.add("body", L.wraps, 0, g => { for (let i = 0; i < 4; i++) g.ring(0.17 * W, 0.014, 10, 3, sc(rz(at(0, tH * 0.2 + i * 0.08, 0), (i % 2 ? 0.18 : -0.18)), 1, 1, 0.78)); });
            if (L.plate) M.add("body", L.plate, 0, g => g.box(0.3 * W, tH * 0.55, 0.06, at(0, tH * 0.55, 0.13)).ball(0.09, 6, 4, sc(at(-0.2 * W, tH - 0.02, 0), 1.2, 0.8, 1.1)).ball(0.09, 6, 4, sc(at(0.2 * W, tH - 0.02, 0), 1.2, 0.8, 1.1)));
            if (L.cape) M.add("body", L.cape, 0, g => g.box(0.34 * W, tH + 0.1, 0.02, rx(at(0, tH * 0.4, -0.15), 0.12)));
            if (L.fur) M.add("body", L.fur, 0, g => { for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.4; g.cyl(0, 0.05, 0.12, 4, rz(at(Math.sin(a) * 0.18 * W, tH - 0.02, Math.cos(a) * 0.05 - 0.04), -a * 0.6)); } });
            if (L.glowBody) M.add("body", L.glowBody, 1, g => { [[-0.07, 0.4], [0.06, -0.5], [0, 0.1]].forEach(([x, a], i) => g.box(0.02, 0.12, 0.02, rz(at(x, tH * (0.35 + i * 0.15), 0.135), a))); });
            if (L.spikes) M.add("body", L.spikes, 0.3, g => { [-1, 1].forEach(sd => { for (let i = 0; i < 3; i++) g.cyl(0, 0.035, 0.16, 4, rz(at(sd * (0.16 + i * 0.03) * W, tH + 0.02 - i * 0.02, -0.02 - i * 0.03), -sd * (0.5 + i * 0.3))); }); });
        }
        // the head
        M.add("head", L.headCol || skin, 0, g => g.ball(0.12 * hd, 8, 6, sc(at(0, 0.03, 0), 1, L.tallHead ? 1.15 : 1, 1)));
        if (bone) M.add("head", "#1a1620", 0, g => g.box(0.04, 0.035, 0.02, at(-0.045, 0.04, 0.105 * hd)).box(0.04, 0.035, 0.02, at(0.045, 0.04, 0.105 * hd)).box(0.07, 0.02, 0.02, at(0, -0.04, 0.1 * hd)));
        M.add("head", eye, 1, g => g.box(0.03, 0.022, 0.02, at(-0.042 * hd, 0.045 * hd, 0.11 * hd)).box(0.03, 0.022, 0.02, at(0.042 * hd, 0.045 * hd, 0.11 * hd)));
        if (L.ears) M.add("head", L.headCol || skin, 0, g => [-1, 1].forEach(sd => g.cyl(0, 0.035 * hd, 0.17 * hd, 4, rz(at(sd * 0.15 * hd, 0.06 * hd, -0.01), -sd * 1.25))));
        if (L.snout) M.add("head", L.headCol || skin, 0, g => g.ball(0.06 * hd, 6, 4, sc(at(0, -0.01, 0.11 * hd), 1.2, 0.8, 0.8)));
        if (L.tusks) M.add("head", "#f2ead2", 0, g => [-1, 1].forEach(sd => g.cyl(0, 0.016, 0.07, 4, rz(at(sd * 0.045 * hd, -0.03, 0.1 * hd), -sd * 0.25))));
        if (L.horns) M.add("head", L.horns, 0.15, g => [-1, 1].forEach(sd => g.cyl(0, 0.03 * hd, 0.18 * hd, 5, rz(at(sd * 0.08 * hd, 0.16 * hd, -0.01), -sd * 0.45))));
        if (L.beard) M.add("head", L.beard, 0, g => g.cyl(0.07 * hd, 0, 0.2 * hd, 6, at(0, -0.12 * hd, 0.07 * hd)));
        if (L.hat === "pointy") M.add("head", L.hatCol || cloth, 0, g => g.cyl(0.15 * hd, 0.15 * hd, 0.02, 10, at(0, 0.1 * hd, 0)).cyl(0, 0.1 * hd, 0.26 * hd, 8, rx(at(0, 0.23 * hd, -0.03), -0.25)));
        if (L.hat === "hood") M.add("head", L.hatCol || cloth, 0, g => g.ball(0.14 * hd, 8, 5, sc(at(0, 0.05, -0.02), 1, 1.05, 1.05)));
        if (L.hat === "feathers") M.add("head", L.hatCol || "#d8453a", 0.2, g => { for (let i = 0; i < 5; i++) g.box(0.025, 0.16, 0.012, rz(at((i - 2) * 0.04, 0.17 * hd, -0.03), (i - 2) * 0.3)); });
        if (L.hat === "crown") M.add("head", "#ffd24a", 0.4, g => { g.cyl(0.09 * hd, 0.09 * hd, 0.04, 10, at(0, 0.13 * hd, 0)); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.cyl(0, 0.02, 0.06, 4, at(Math.cos(a) * 0.085 * hd, 0.18 * hd, Math.sin(a) * 0.085 * hd)); } });
        if (L.hat === "helm") M.add("head", L.hatCol || "#3a3a46", 0, g => g.box(0.25 * hd, 0.22 * hd, 0.25 * hd, at(0, 0.03, 0)).cyl(0, 0.03, 0.12, 4, at(0, 0.2 * hd, 0)));
        if (L.hat === "helm") M.add("head", eye, 1, g => g.box(0.18 * hd, 0.025, 0.02, at(0, 0.05, 0.13 * hd)));
        if (L.hat === "branches") M.add("head", L.hatCol || "#5a3a22", 0, g => { for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 2; g.cyl(0.008, 0.03, 0.3, 4, rz(at(Math.sin(a) * 0.1, 0.22, 0), -a * 0.6)); } });
        if (L.hat === "branches" && L.moss) M.add("head", L.moss, 0, g => { g.ball(0.07, 6, 4, at(-0.12, 0.3, 0)); g.ball(0.06, 6, 4, at(0.13, 0.3, 0.02)); g.ball(0.05, 6, 4, at(0, 0.34, -0.02)); });
        if (L.flameHair) M.add("head", L.flameHair, 1, g => { for (let i = 0; i < 5; i++) g.cyl(0, 0.04, 0.16 + (i % 2) * 0.06, 4, rz(at((i - 2) * 0.04, 0.17 * hd, -0.03), (i - 2) * 0.2)); }, 2, 0.9);
        // the arms (and a hand)
        ["armL", "armR"].forEach(b => {
            if (bone) M.add(b, skin, 0, g => g.cyl(0.02, 0.02, 0.32 * arms, 5, at(0, -0.16 * arms, 0)).ball(0.035, 5, 4, at(0, -0.34 * arms, 0.01)));
            else {
                M.add(b, L.armCol || (L.sleeves ? cloth : skin), 0, g => g.cyl(0.05 * W, 0.042 * W, 0.32 * arms, 7, at(0, -0.16 * arms, 0)));
                M.add(b, skin, 0, g => g.ball(0.05 * W * (L.fists || 1), 6, 4, at(0, -0.35 * arms, 0.01)));
                if (L.wraps) M.add(b, L.wraps, 0, g => { for (let i = 0; i < 3; i++) g.ring(0.048 * W, 0.01, 8, 3, rz(at(0, -0.06 - i * 0.09, 0), 0.3)); });
                if (L.claws) M.add(b, L.claws, 0, g => { for (let i = 0; i < 3; i++) g.cyl(0, 0.012, 0.07, 3, rx(at((i - 1) * 0.025, -0.39 * arms, 0.04), 0.6)); });
            }
        });
        // what it carries
        const w = L.weapon;
        if (w === "club") M.add("wR", L.wpnCol || "#7a4f2a", 0, g => g.cyl(0.03, 0.065, 0.42, 7, at(0, 0.14, 0.04)).ball(0.055, 6, 4, at(0, 0.34, 0.04)));
        if (w === "axe") M.add("wR", "#5a3a22", 0, g => g.cyl(0.02, 0.02, 0.6, 6, at(0, 0.18, 0.03))).add("wR", L.wpnCol || "#8f96a3", 0, g => g.box(0.03, 0.18, 0.16, at(0, 0.42, 0.1)));
        if (w === "staff") M.add("wR", L.wpnCol || "#5a3a22", 0, g => g.cyl(0.02, 0.026, 0.95, 6, at(0, 0.18, 0.03))).add("wR", L.magic || "#8cff6a", 1, g => g.ball(0.06, 6, 4, at(0, 0.68, 0.03)));
        if (w === "sword") M.add("wR", L.wpnCol || "#9aa3b2", 0, g => g.box(0.035, 0.58, 0.012, at(0, 0.3, 0.05))).add("wR", dark, 0, g => g.box(0.14, 0.025, 0.04, at(0, 0.02, 0.05)));
        if (L.shield) M.add("armL", L.shield, 0, g => g.box(0.04, 0.3, 0.24, at(-0.05, -0.28, 0.04)));
        M.weapon = w === "staff" ? "staff" : w === "club" ? "mace" : w === "axe" ? "axe" : w === "sword" ? "sword" : "claws";
        M.height = hy + 0.15 * hd + (L.hat ? 0.12 : 0); M.kind = "biped"; M.scale = L.scale || 1;
    }
    function mBeast(M, L) {
        const len = L.len || 1, ht = L.ht || 1, fur = L.fur, belly = L.belly || fur, dark = L.dark || "#1d1820", eye = L.eye || "#ffd24a", W = L.wide || 1;
        const legH = 0.24 * ht, by = legH + 0.11 * ht;
        M.bone("body", "root", [0, by, 0]).bone("head", "body", [0, by + 0.08 * ht, 0.3 * len]).bone("tail", "body", [0, by + 0.03, -0.29 * len]);
        [[-0.1 * W, 0.19 * len], [0.1 * W, 0.19 * len], [-0.1 * W, -0.19 * len], [0.1 * W, -0.19 * len]].forEach(([x, z], i) => {
            M.bone("leg" + i, "root", [x, legH, z]);
            M.add("leg" + i, L.legCol || fur, 0, g => g.cyl(0.042 * W, 0.032 * W, legH, 6, at(0, -legH / 2, 0)).ball(0.04 * W, 5, 4, sc(at(0, -legH + 0.02, 0.02), 1, 0.6, 1.3)));
        });
        M.add("body", fur, 0, g => g.ball(0.2, 9, 6, sc(at(0, 0, 0), 0.72 * W, 0.62 * ht, 1.5 * len)));
        M.add("body", belly, 0, g => g.ball(0.16, 8, 5, sc(at(0, -0.05 * ht, 0.02), 0.62 * W, 0.45 * ht, 1.3 * len)));
        if (L.ridge) M.add("body", L.ridge, 0, g => { for (let i = 0; i < 6; i++) g.cyl(0, 0.028, 0.09, 4, rx(at(0, 0.12 * ht, 0.2 * len - i * 0.08 * len), -0.3)); });
        if (L.flames) M.add("body", L.flames, 1, g => { for (let i = 0; i < 6; i++) g.cyl(0, 0.04, 0.12 + (i % 2) * 0.05, 4, rx(at(0, 0.12 * ht, 0.22 * len - i * 0.08 * len), -0.35)); }, 2, 0.9);
        if (L.stripes) M.add("body", L.stripes, 0, g => { for (let i = 0; i < 4; i++) g.ring(0.13, 0.012, 10, 3, sc(rx(at(0, 0.01, 0.12 * len - i * 0.08 * len), Math.PI / 2), 0.75 * W, 0.68 * ht, 1)); });
        // the head: skull, snout, nose, eyes, ears
        const sn = L.snout || 1;
        M.add("head", fur, 0, g => g.ball(0.11, 8, 5, sc(at(0, 0.02, 0.02), 1, 0.9, 1.05)).box(0.09, 0.07, 0.13 * sn, at(0, -0.02, 0.1 + 0.05 * sn)));
        M.add("head", dark, 0, g => g.ball(0.025, 5, 3, at(0, 0.0, 0.17 + 0.1 * sn)));
        M.add("head", eye, 1, g => g.box(0.025, 0.02, 0.02, at(-0.045, 0.05, 0.1)).box(0.025, 0.02, 0.02, at(0.045, 0.05, 0.1)));
        if (L.ears === "pointy") M.add("head", fur, 0, g => [-1, 1].forEach(sd => g.cyl(0, 0.035, 0.1, 4, rz(at(sd * 0.055, 0.12, -0.02), -sd * 0.3))));
        if (L.ears === "round") M.add("head", L.earCol || fur, 0, g => [-1, 1].forEach(sd => g.ball(0.04, 6, 4, sc(at(sd * 0.07, 0.1, -0.01), 1, 1, 0.35))));
        if (L.tusks) M.add("head", "#f4ecd6", 0, g => [-1, 1].forEach(sd => g.cyl(0, 0.017, 0.09, 4, rz(rx(at(sd * 0.05, 0.0, 0.17 + 0.06 * sn), -0.6), -sd * 0.4))));
        if (L.mane) M.add("head", L.mane, L.maneGlow ? 1 : 0, g => { for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 2.6; g.cyl(0, 0.04, 0.12, 4, rz(rx(at(Math.sin(a) * 0.08, 0.06 + Math.cos(a) * 0.05, -0.06), -0.6), -a * 0.5)); } }, L.maneGlow ? 2 : 0, L.maneGlow ? 0.85 : 1);
        // the tail
        const tl = L.tail || "brush";
        if (tl === "brush") M.add("tail", L.tailCol || fur, 0, g => g.ball(0.06, 6, 4, sc(rx(at(0, 0.03, -0.12), -0.7), 0.8, 0.8, 2.4)));
        if (tl === "thin") M.add("tail", L.tailCol || "#d8a0a0", 0, g => g.cyl(0.006, 0.02, 0.36, 5, rx(at(0, -0.02, -0.17), -1.35)));
        if (tl === "curl") M.add("tail", L.tailCol || fur, 0, g => g.ring(0.035, 0.012, 8, 3, ry(at(0, 0.03, -0.04), Math.PI / 2)));
        if (tl === "fire") M.add("tail", L.flames || "#ff7a1a", 1, g => g.cyl(0, 0.04, 0.24, 5, rx(at(0, 0.05, -0.1), -0.9)), 2, 0.9);
        M.height = by + 0.25 * ht; M.kind = "quad"; M.scale = L.scale || 1; M.mouth = [0, by + 0.08 * ht, 0.3 * len + 0.2];
    }
    function mBug(M, L) {
        const shell = L.shell, dark = L.dark || "#1a1410", eye = L.eye || "#ff4a3a";
        M.bone("body", "root", [0, 0.2, 0]).bone("head", "body", [0, 0.2, 0.2]).bone("tail", "body", [0, 0.26, -0.18]);
        M.add("body", shell, 0.1, g => g.ball(0.2, 9, 6, sc(at(0, 0.02, -0.02), 0.9, 0.55, 1.15)));
        M.add("body", dark, 0, g => g.box(0.012, 0.1, 0.42, at(0, 0.11, -0.02)));
        if (L.gleam) M.add("body", L.gleam, 0.8, g => g.ball(0.07, 6, 4, sc(at(0.06, 0.1, 0.02), 1, 0.4, 1.6)), 2, 0.5);
        M.add("head", dark, 0, g => g.ball(0.08, 7, 4, sc(at(0, 0, 0.03), 1.1, 0.75, 1))).add("head", eye, 1, g => g.box(0.025, 0.02, 0.02, at(-0.04, 0.03, 0.1)).box(0.025, 0.02, 0.02, at(0.04, 0.03, 0.1)));
        if (L.horn) M.add("head", dark, 0, g => g.cyl(0, 0.025, 0.14, 4, rx(at(0, 0.06, 0.1), 0.9)));
        for (let i = 0; i < 6; i++) {
            const side = i < 3 ? -1 : 1, z = 0.1 - (i % 3) * 0.1;
            M.bone("leg" + i, "root", [side * 0.12, 0.2, z]);
            const fan = ry(ID(), side * (1 - (i % 3)) * -0.4);
            M.add("leg" + i, dark, 0, g => g.box(0.2, 0.028, 0.028, rz(mul(fan, at(side * 0.09, 0.04, 0)), side * 0.5)).box(0.028, 0.24, 0.028, rz(mul(fan, at(side * 0.22, -0.08, 0)), side * 0.4)));
        }
        if (L.claws) {
            [-1, 1].forEach(sd => M.add("head", shell, 0, g => g.box(0.04, 0.04, 0.22, rx(ry(at(sd * 0.12, -0.02, 0.12), sd * -0.4), 0)).ball(0.06, 6, 4, sc(at(sd * 0.17, -0.02, 0.24), 1, 0.6, 1.3)).box(0.03, 0.03, 0.1, ry(at(sd * 0.21, -0.02, 0.3), sd * 0.3))));
        }
        if (L.stinger) {
            M.add("tail", shell, 0.1, g => { for (let i = 0; i < 5; i++) { const a = i / 4 * 2.3; g.ball(0.05 - i * 0.004, 6, 4, at(0, 0.02 + Math.sin(a) * 0.26, -0.04 - Math.sin(a * 0.55) * 0.18 + (i > 2 ? (i - 2) * 0.07 : 0))); } });
            M.add("tail", L.sting || "#ffd24a", 1, g => g.cyl(0, 0.025, 0.1, 4, rx(at(0, 0.24, 0.16), 2.2)));
        }
        if (L.crown) M.add("head", "#ffd24a", 0.4, g => { g.cyl(0.06, 0.06, 0.03, 8, at(0, 0.08, 0.02)); for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; g.cyl(0, 0.015, 0.05, 4, at(Math.cos(a) * 0.055, 0.12, 0.02 + Math.sin(a) * 0.055)); } });
        M.height = L.stinger ? 0.62 : 0.42; M.kind = "spider"; M.legs = 6; M.scale = L.scale || 1;
    }
    function mSpider(M, L) {
        const body = L.body, glow = L.glow;
        M.bone("body", "root", [0, 0.26, 0]).bone("head", "body", [0, 0.28, 0.18]);
        M.add("body", body, 0, g => g.ball(0.13, 7, 5, sc(at(0, 0.02, 0.02), 1, 0.8, 1.1)));
        M.add("body", L.abdomen || body, 0.2, g => g.ball(0.24, 9, 6, sc(at(0, 0.14, -0.22), 1, 0.85, 1.1)));
        M.add("body", glow, 1, g => { g.ball(0.05, 5, 4, sc(at(0, 0.32, -0.22), 1.6, 0.5, 1.6)); g.box(0.02, 0.02, 0.2, at(0, 0.34, -0.26)); }, 2, 0.8);
        if (L.young) M.add("body", body, 0, g => { g.ball(0.05, 5, 4, at(-0.08, 0.34, -0.18)); g.ball(0.045, 5, 4, at(0.09, 0.33, -0.28)); });
        M.add("head", body, 0, g => g.ball(0.11, 6, 4, at(0, 0, 0.04))).add("head", L.eye || "#ff3030", 1, g => g.box(0.03, 0.03, 0.02, at(-0.04, 0.03, 0.13)).box(0.03, 0.03, 0.02, at(0.04, 0.03, 0.13)).box(0.02, 0.02, 0.02, at(-0.02, 0.07, 0.12)).box(0.02, 0.02, 0.02, at(0.02, 0.07, 0.12)));
        for (let i = 0; i < 8; i++) {
            const side = i < 4 ? -1 : 1, z = 0.12 - (i % 4) * 0.09;
            M.bone("leg" + i, "root", [side * 0.11, 0.28, z]);
            const fan = ry(ID(), side * (1.5 - (i % 4)) * -0.38);
            M.add("leg" + i, L.legCol || body, 0, g => g.box(0.28, 0.03, 0.03, rz(mul(fan, at(side * 0.12, 0.08, 0)), side * 0.62)).box(0.03, 0.44, 0.03, rz(mul(fan, at(side * 0.37, -0.04, 0)), side * 0.62)));
        }
        M.height = 0.55; M.kind = "spider"; M.legs = 8; M.scale = L.scale || 1;
    }
    function mBlob(M, L) {
        const col = L.col, eye = L.eye || "#101010";
        M.bone("body", "root", [0, 0.0, 0]).bone("head", "body", [0, 0.2, 0.1]);
        if (L.shroom) {
            M.add("body", L.stem || "#efe3c8", 0, g => g.cyl(0.11, 0.14, 0.34, 9, at(0, 0.17, 0)));
            M.add("body", col, 0.1, g => g.ball(0.26, 10, 6, sc(at(0, 0.38, 0), 1, 0.55, 1)));
            M.add("body", L.dots || "#fff4e0", 0, g => { for (let i = 0; i < 7; i++) { const a = i * 2.4; g.ball(0.035, 5, 3, at(Math.cos(a) * 0.17, 0.45 + (i % 2) * 0.03, Math.sin(a) * 0.17)); } });
            M.add("head", eye, 0, g => g.box(0.03, 0.04, 0.02, at(-0.045, 0.02, 0.06)).box(0.03, 0.04, 0.02, at(0.045, 0.02, 0.06)));
            if (L.arms) M.add("body", L.stem || "#efe3c8", 0, g => [-1, 1].forEach(sd => g.cyl(0.04, 0.03, 0.22, 6, rz(at(sd * 0.16, 0.18, 0.02), -sd * 0.6))));
            M.height = 0.6;
        } else {
            M.add("body", col, L.em || 0.15, g => g.ball(0.24, 10, 7, sc(at(0, 0.19, 0), 1, 0.8, 1)), 1, L.alpha || 0.82);
            M.add("body", L.core || col, L.em ? 1 : 0.2, g => g.ball(0.1, 7, 5, at(0.02, 0.17, -0.02)));
            M.add("head", "#ffffff", 0.3, g => g.ball(0.05, 6, 4, at(-0.07, 0.02, 0.1)).ball(0.05, 6, 4, at(0.07, 0.02, 0.1)));
            M.add("head", eye, 0, g => g.ball(0.025, 5, 3, at(-0.07, 0.02, 0.145)).ball(0.025, 5, 3, at(0.07, 0.02, 0.145)));
            if (L.tentacles) M.add("body", L.tentacles, 0, g => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.cyl(0.012, 0.045, 0.3, 5, rz(rx(at(Math.cos(a) * 0.22, 0.06, Math.sin(a) * 0.22), Math.sin(a) * 1.1), -Math.cos(a) * 1.1)); } });
            if (L.bigEye) M.add("head", L.bigEye, 1, g => g.ball(0.07, 7, 5, at(0, 0.08, 0.14)));
            M.height = 0.5;
        }
        M.kind = "quad"; M.legs = 0; M.hop = true; M.scale = L.scale || 1;
    }
    function mWraith(M, L) {
        const col = L.col, eye = L.eye || "#bff0ff";
        M.bone("body", "root", [0, 0.35, 0]).bone("spin", "body", [0, 0.35, 0]).bone("head", "body", [0, 0.68, 0.02]).bone("armL", "body", [-0.2, 0.58, 0]).bone("armR", "body", [0.2, 0.58, 0]);
        if (L.wisp) {
            M.add("body", col, 1, g => g.ball(0.16, 8, 6, at(0, 0.2, 0)), 1, 0.9);
            M.add("spin", L.ring || "#ffffff", 1, g => { g.ring(0.26, 0.012, 16, 3, rx(at(0, -0.15, 0), 0.6)); g.ring(0.22, 0.01, 16, 3, rz(at(0, -0.15, 0), 0.8)); }, 2, 0.8);
            M.add("head", "#ffffff", 1, g => g.box(0.03, 0.03, 0.02, at(-0.04, -0.46, 0.15)).box(0.03, 0.03, 0.02, at(0.04, -0.46, 0.15)));
            M.height = 0.7;
        } else if (L.storm) {
            M.add("body", col, 0.3, g => g.cyl(0.22, 0.04, 0.6, 9, at(0, 0.05, 0)), 1, 0.7);
            M.add("spin", L.ring || "#f0d9a0", 0.6, g => { for (let i = 0; i < 5; i++) g.ring(0.06 + i * 0.05, 0.014, 14, 3, rz(at(0, -0.3 + i * 0.14, 0), (i % 2 ? 0.3 : -0.3))); }, 2, 0.7);
            M.add("head", col, 0.3, g => g.ball(0.13, 7, 5, at(0, 0.04, 0)), 1, 0.85).add("head", eye, 1, g => g.box(0.035, 0.025, 0.02, at(-0.045, 0.05, 0.12)).box(0.035, 0.025, 0.02, at(0.045, 0.05, 0.12)));
            M.height = 0.9;
        } else {
            M.add("body", col, L.em || 0.15, g => g.cyl(0.2, 0.03, 0.62, 10, at(0, 0.02, 0)).ball(0.17, 8, 5, sc(at(0, 0.3, 0), 1, 0.55, 0.8)), 1, L.alpha || 0.78);
            if (L.tatters) M.add("body", L.tatters, 0, g => { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.fin([Math.cos(a) * 0.12, -0.12, Math.sin(a) * 0.12], [Math.cos(a + 0.4) * 0.12, -0.12, Math.sin(a + 0.4) * 0.12], [Math.cos(a + 0.2) * 0.06, -0.36, Math.sin(a + 0.2) * 0.06]); } }, 1, 0.7);
            M.add("head", L.hood || col, 0, g => g.ball(0.14, 8, 5, sc(at(0, 0.04, -0.02), 1, 1.1, 1.05)), 1, 0.9);
            M.add("head", "#05040a", 0, g => g.ball(0.1, 7, 4, sc(at(0, 0.02, 0.05), 0.9, 0.95, 0.7)));
            M.add("head", eye, 1, g => g.box(0.035, 0.022, 0.02, at(-0.04, 0.04, 0.11)).box(0.035, 0.022, 0.02, at(0.04, 0.04, 0.11)));
            ["armL", "armR"].forEach(b => M.add(b, col, L.em || 0.15, g => g.cyl(0.05, 0.015, 0.32, 6, at(0, -0.16, 0.02)), 1, 0.7));
            M.height = 0.95;
        }
        M.kind = "float"; M.fly = L.fly || 0.22; M.legs = 0; M.scale = L.scale || 1; M.weapon = "claws";
    }
    function mGolem(M, L) {
        const stone = L.stone, deep = L.deep, glow = L.glow;
        M.bone("legL", "root", [-0.17, 0.32, 0]).bone("legR", "root", [0.17, 0.32, 0]).bone("body", "root", [0, 0.32, 0])
            .bone("head", "body", [0, 0.84, 0.04]).bone("armL", "body", [-0.42, 0.76, 0]).bone("armR", "body", [0.42, 0.76, 0]);
        ["legL", "legR"].forEach(b => M.add(b, stone, 0, g => g.ball(0.15, 7, 5, sc(at(0, -0.12, 0), 1, 1.2, 1)).box(0.24, 0.12, 0.28, at(0, -0.27, 0.03))));
        M.add("body", stone, L.em || 0, g => g.ball(0.37, 9, 7, sc(at(0, 0.3, 0), 1, 0.85, 0.82)).ball(0.18, 7, 5, at(-0.36, 0.5, -0.02)).ball(0.18, 7, 5, at(0.36, 0.5, -0.02)));
        M.add("body", deep, 0, g => g.ball(0.16, 7, 5, at(-0.2, 0.06, -0.12)).ball(0.14, 7, 5, at(0.22, 0.1, -0.14)).ball(0.13, 7, 5, at(0, 0.5, -0.2)));
        M.add("body", glow, 1, g => { g.cyl(0, 0.07, 0.16, 5, rx(at(0, 0.3, 0.3), Math.PI / 2)); if (L.crystals) [[-0.36, 0.68, 0.3], [0.38, 0.68, -0.3], [-0.12, 0.64, 0.5], [0.16, 0.62, -0.5], [0, 0.7, 0]].forEach(([x, y, a]) => g.cyl(0, 0.06, 0.22, 5, rz(at(x, y, -0.06), a))); });
        if (L.cracks) M.add("body", L.cracks, 1, g => [[-0.12, 0.42, 0.6], [0.14, 0.2, -0.7], [-0.16, 0.14, 0.9], [0.18, 0.44, -0.3]].forEach(([x, y, a]) => g.box(0.025, 0.2, 0.02, rz(at(x, y, 0.29), a))));
        if (L.frost) M.add("body", L.frost, 0.3, g => { g.ball(0.22, 8, 5, sc(at(0, 0.62, -0.02), 1.5, 0.35, 0.9)); }, 1, 0.75);
        M.add("head", stone, 0, g => g.ball(0.14, 8, 5, sc(at(0, 0.06, 0.04), 1.1, 0.85, 1)));
        M.add("head", glow, 1, g => g.box(0.04, 0.03, 0.02, at(-0.05, 0.08, 0.17)).box(0.04, 0.03, 0.02, at(0.05, 0.08, 0.17)));
        if (L.headdress) M.add("head", L.headdress, 0.2, g => g.box(0.36, 0.2, 0.06, at(0, 0.12, -0.08)).box(0.08, 0.34, 0.05, at(-0.14, -0.06, -0.06)).box(0.08, 0.34, 0.05, at(0.14, -0.06, -0.06)));
        ["armL", "armR"].forEach(b => M.add(b, stone, 0, g => g.ball(0.12, 7, 5, sc(at(0, -0.14, 0), 1, 1.3, 1)).ball(0.17, 8, 5, at(0, -0.44, 0.03))));
        M.height = 1.1; M.kind = "biped"; M.scale = L.scale || 0.95; M.weapon = "claws";
    }
    function mDragon(M, L) {
        const skin = L.skin, belly = L.belly, eye = L.eye || "#ffd24a", memb = L.memb;
        M.bone("body", "root", [0, 0.4, 0]).bone("head", "body", [0, 0.7, 0.42]).bone("tail", "body", [0, 0.38, -0.4])
            .bone("wingL", "body", [-0.18, 0.56, 0.05]).bone("wingR", "body", [0.18, 0.56, 0.05]);
        [[-0.19, 0.25], [0.19, 0.25], [-0.19, -0.22], [0.19, -0.22]].forEach(([x, z], i) => { M.bone("leg" + i, "root", [x, 0.32, z]); M.add("leg" + i, skin, 0, g => g.box(0.12, 0.3, 0.13, rx(at(0, -0.14, 0.02), i < 2 ? -0.25 : 0.25)).box(0.15, 0.05, 0.18, at(0, -0.3, 0.05))); });
        M.add("body", skin, L.em || 0, g => g.ball(0.3, 8, 5, sc(at(0, 0.05, 0), 0.9, 0.75, 1.5)).box(0.12, 0.45, 0.14, rx(at(0, 0.22, 0.34), 0.5)));
        M.add("body", belly, L.bellyGlow ? 0.6 : 0, g => g.ball(0.22, 7, 4, sc(at(0, -0.04, 0.05), 0.85, 0.55, 1.35)));
        if (L.spines) M.add("body", L.spines, 0.5, g => { for (let i = 0; i < 6; i++) g.cyl(0, 0.035, 0.12, 4, rx(at(0, 0.27, 0.3 - i * 0.12), -0.3)); });
        M.add("head", skin, L.em || 0, g => g.box(0.2, 0.16, 0.24, at(0, 0.02, 0.06)).box(0.14, 0.09, 0.2, at(0, -0.02, 0.24)).cyl(0, 0.035, 0.16, 5, rx(at(-0.07, 0.14, -0.04), -0.7)).cyl(0, 0.035, 0.16, 5, rx(at(0.07, 0.14, -0.04), -0.7)));
        M.add("head", eye, 1, g => g.box(0.04, 0.03, 0.03, at(-0.085, 0.06, 0.13)).box(0.04, 0.03, 0.03, at(0.085, 0.06, 0.13)));
        M.add("tail", skin, L.em || 0, g => g.cyl(0.02, 0.1, 0.6, 6, rx(at(0, -0.08, -0.26), -1.25)).cyl(0, 0.07, 0.12, 4, rx(at(0, -0.2, -0.58), -1.25)));
        M.add("wingL", memb, L.wingGlow ? 0.5 : 0, g => g.fin([0, 0, 0], [-0.9, 0.35, -0.2], [-0.75, 0, -0.5]).fin([0, 0, 0], [-0.75, 0, -0.5], [-0.25, 0, -0.45]));
        M.add("wingR", memb, L.wingGlow ? 0.5 : 0, g => g.fin([0, 0, 0], [0.9, 0.35, -0.2], [0.75, 0, -0.5]).fin([0, 0, 0], [0.75, 0, -0.5], [0.25, 0, -0.45]));
        M.add("wingL", skin, 0, g => g.box(0.9, 0.03, 0.03, rz(at(-0.45, 0.17, -0.1), -0.37)));
        M.add("wingR", skin, 0, g => g.box(0.9, 0.03, 0.03, rz(at(0.45, 0.17, -0.1), 0.37)));
        if (L.stars) M.add("body", L.stars, 1, g => { for (let i = 0; i < 9; i++) { const a = i * 2.3; g.ball(0.018, 4, 3, at(Math.cos(a) * 0.22, 0.12 + (i % 3) * 0.05, Math.sin(a) * 0.36)); } });
        M.height = 0.95; M.kind = "quad"; M.scale = L.scale || 1.05; M.mouth = [0, 0.72, 0.62]; M.wide = true; M.fly = L.fly || 0;
    }
    function mWorm(M, L) {
        const col = L.col, belly = L.belly || col, eye = L.eye || "#ffd24a";
        M.bone("body", "root", [0, 0.05, 0]).bone("head", "body", [0, L.serpent ? 0.14 : 0.56, L.serpent ? 0.42 : 0.18]).bone("tail", "body", [0, 0.06, -0.1]);
        if (L.serpent) {
            M.add("body", col, 0, g => { for (let i = 0; i < 5; i++) g.ball(0.09 - i * 0.004, 7, 5, sc(at(Math.sin(i * 1.1) * 0.05, 0.08, 0.3 - i * 0.1), 1, 0.85, 1.25)); });
            M.add("tail", col, 0, g => { for (let i = 0; i < 4; i++) g.ball(0.07 - i * 0.012, 6, 4, sc(at(Math.sin(i * 1.3 + 1) * 0.05, 0.02, -0.05 - i * 0.09), 1, 0.85, 1.25)); });
            if (L.stars) M.add("body", L.stars, 1, g => { for (let i = 0; i < 6; i++) g.ball(0.015, 4, 3, at(Math.sin(i * 1.1) * 0.05, 0.16, 0.32 - i * 0.08)); });
            M.add("head", col, 0, g => g.ball(0.085, 7, 5, sc(at(0, 0, 0.02), 1, 0.7, 1.35)));
            M.add("head", eye, 1, g => g.box(0.02, 0.02, 0.02, at(-0.04, 0.03, 0.06)).box(0.02, 0.02, 0.02, at(0.04, 0.03, 0.06)));
            M.add("head", "#ff3a5a", 0.5, g => g.box(0.01, 0.005, 0.08, at(0, -0.02, 0.15)));
            M.height = 0.3;
        } else {
            M.add("body", col, 0, g => { for (let i = 0; i < 6; i++) { const a = i / 5 * 1.3; g.ball(0.15 - i * 0.008, 8, 5, at(0, 0.06 + Math.sin(a) * 0.48, -0.08 + (1 - Math.cos(a)) * 0.2)); } });
            M.add("body", belly, 0, g => { for (let i = 0; i < 6; i++) { const a = i / 5 * 1.3; g.ring(0.15 - i * 0.008, 0.015, 10, 3, rx(at(0, 0.06 + Math.sin(a) * 0.48, -0.08 + (1 - Math.cos(a)) * 0.2), a)); } });
            M.add("body", L.sand || "#d8b878", 0, g => g.cyl(0.32, 0.38, 0.06, 12, at(0, 0, -0.05)));
            M.add("head", col, 0, g => g.ball(0.15, 8, 5, sc(at(0, 0.04, 0.04), 1, 0.9, 1.1)));
            M.add("head", "#3a0f12", 0, g => g.disc(0.1, 10, rx(at(0, 0.04, 0.2), Math.PI / 2)));
            M.add("head", "#f4ecd6", 0, g => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.cyl(0, 0.015, 0.05, 3, rx(at(Math.cos(a) * 0.08, 0.04 + Math.sin(a) * 0.08, 0.19), Math.PI / 2)); } });
            M.height = 0.8;
        }
        M.kind = "quad"; M.legs = 0; M.scale = L.scale || 1; M.mouth = [0, 0.5, 0.3];
    }
    function mBat(M, L) {
        const col = L.col, wing = L.wing || col, eye = L.eye || "#ff3a3a";
        M.bone("body", "root", [0, 0.5, 0]).bone("head", "body", [0, 0.62, 0.08]).bone("wingL", "body", [-0.08, 0.56, 0]).bone("wingR", "body", [0.08, 0.56, 0]);
        M.add("body", col, 0, g => g.ball(0.1, 7, 5, sc(at(0, 0, 0), 0.9, 1.1, 0.9)));
        M.add("head", col, 0, g => g.ball(0.075, 7, 5, at(0, 0, 0.02)).cyl(0, 0.03, 0.1, 4, rz(at(-0.05, 0.08, 0), 0.35)).cyl(0, 0.03, 0.1, 4, rz(at(0.05, 0.08, 0), -0.35)));
        M.add("head", eye, 1, g => g.box(0.02, 0.02, 0.02, at(-0.03, 0.01, 0.07)).box(0.02, 0.02, 0.02, at(0.03, 0.01, 0.07)));
        M.add("head", "#f4ecd6", 0, g => g.cyl(0, 0.008, 0.03, 3, rx(at(-0.015, -0.04, 0.07), Math.PI)).cyl(0, 0.008, 0.03, 3, rx(at(0.015, -0.04, 0.07), Math.PI)));
        M.add("wingL", wing, 0, g => g.fin([0, 0, 0], [-0.45, 0.12, -0.02], [-0.38, -0.1, -0.06]).fin([0, 0, 0], [-0.38, -0.1, -0.06], [-0.18, -0.14, -0.04]));
        M.add("wingR", wing, 0, g => g.fin([0, 0, 0], [0.45, 0.12, -0.02], [0.38, -0.1, -0.06]).fin([0, 0, 0], [0.38, -0.1, -0.06], [0.18, -0.14, -0.04]));
        M.height = 0.75; M.kind = "quad"; M.legs = 0; M.fly = 0.35; M.scale = L.scale || 1; M.wide = true;
    }
    // each monster's look (a body and its colours and parts)
    const MON_LOOKS = {
        goblin: { b: mHumanoid, skin: "#6fae3a", cloth: "#7a5634", pants: "#4a3220", ears: 1, snout: 1, weapon: "club", scale: 0.72, head: 1.25, hunch: 0.4, eye: "#ffe23a" },
        wolf: { b: mBeast, fur: "#8c8f96", belly: "#c8c8c8", ears: "pointy", snout: 1.2, eye: "#ffd24a", scale: 0.9 },
        boar: { b: mBeast, fur: "#6a4a32", belly: "#8a6a4a", ears: "round", tusks: 1, ridge: "#2a1a10", tail: "curl", snout: 0.9, ht: 0.95, wide: 1.2, scale: 0.95, eye: "#ff6a3a" },
        duskBat: { b: mBat, col: "#4a3a2a", wing: "#6a4a30", eye: "#ffd24a", scale: 1.05 },
        goblinShaman: { b: mHumanoid, skin: "#7cb84a", cloth: "#6a3a8a", robe: 1, ears: 1, snout: 1, hat: "feathers", hatCol: "#e0503a", weapon: "staff", magic: "#8cff6a", scale: 0.74, head: 1.25, hunch: 0.3, eye: "#ffe23a" },
        forestSpider: { b: mSpider, body: "#3a2a1e", abdomen: "#4a6a2a", glow: "#a8ff4a", young: 1, eye: "#ffb03a", scale: 1.0 },
        troll: { b: mHumanoid, skin: "#5f8a5a", cloth: "#4a5a3a", pants: "#3a3222", arms: 1.35, wide: 1.25, hunch: 0.6, fists: 1.5, tusks: 1, snout: 1, weapon: "club", wpnCol: "#5a4a3a", scale: 1.15, eye: "#ffd24a", fur: "#7a9a5a" },
        goblinKing: { b: mHumanoid, skin: "#6fae3a", cloth: "#b8862a", belly: "#d8a84a", pants: "#4a3220", cape: "#9a1f2a", ears: 1, snout: 1, hat: "crown", weapon: "club", wpnCol: "#c8a040", scale: 0.95, head: 1.2, wide: 1.25, eye: "#ffe23a" },
        fireImp: { b: mHumanoid, skin: "#d8442a", cloth: "#7a1a12", horns: "#2a1210", flameHair: "#ffb02e", claws: "#2a1210", scale: 0.62, head: 1.3, eye: "#ffe27a" },
        skeleton: { b: mHumanoid, skin: "#e6dfc8", bones: 1, eye: "#7cff9a", weapon: "sword", wpnCol: "#8a8f86", scale: 0.88 },
        hellhound: { b: mBeast, fur: "#3a1a18", belly: "#5a2a22", ears: "pointy", flames: "#ff7a1a", tail: "fire", eye: "#ffb02e", snout: 1.1, scale: 0.95 },
        lavaSlime: { b: mBlob, col: "#ff6a1a", core: "#ffd24a", em: 0.6, alpha: 0.9, eye: "#2a0a04", scale: 0.95 },
        orc: { b: mHumanoid, skin: "#6a7a52", cloth: "#5a4a3a", plate: "#7d8290", pants: "#3a2e22", tusks: 1, weapon: "axe", wide: 1.2, arms: 1.1, scale: 1.0, eye: "#ff5a3a" },
        ashGolem: { b: mGolem, stone: "#3b2b26", deep: "#271b17", glow: "#ff7a1a", cracks: "#ff7a1a", scale: 0.95 },
        emberDrake: { b: mDragon, skin: "#b8402a", belly: "#ffb02e", memb: "#6a1f1c", spines: "#ffd24a", eye: "#ffe27a", scale: 0.9 },
        emberLord: { b: mHumanoid, skin: "#a8281e", cloth: "#2a1210", belly: "#3a1a14", horns: "#1a0c08", flameHair: "#ff7a1a", glowBody: "#ffb02e", claws: "#1a0c08", wide: 1.3, arms: 1.15, weapon: "axe", wpnCol: "#ff7a1a", scale: 1.05, eye: "#ffe27a" },
        frostWolf: { b: mBeast, fur: "#dfe9f2", belly: "#ffffff", ears: "pointy", snout: 1.2, mane: "#bfe8ff", maneGlow: 1, eye: "#6fd8ff", scale: 0.9 },
        snowGoblin: { b: mHumanoid, skin: "#8ab8c8", cloth: "#e8e8e8", pants: "#9aa8b8", hat: "hood", hatCol: "#f2f2f2", ears: 1, snout: 1, weapon: "club", wpnCol: "#c8e8ff", scale: 0.74, head: 1.25, hunch: 0.35, eye: "#ffe23a" },
        iceSkeleton: { b: mHumanoid, skin: "#cfe8f5", bones: 1, eye: "#6fd8ff", weapon: "sword", wpnCol: "#bff0ff", scale: 0.9, horns: "#9fd8ff" },
        frostWraith: { b: mWraith, col: "#bfe8ff", hood: "#9fd0ee", eye: "#ffffff", em: 0.35, tatters: "#e8f6ff", scale: 1.0 },
        yeti: { b: mHumanoid, skin: "#9ab0c8", cloth: "#f2f4f8", headCol: "#f2f4f8", armCol: "#f2f4f8", legCol: "#f2f4f8", fur: "#ffffff", wide: 1.45, arms: 1.3, fists: 1.6, hunch: 0.4, snout: 1, scale: 1.15, eye: "#3a7aff", claws: "#3a4a5a" },
        iceTroll: { b: mHumanoid, skin: "#7aa8c0", cloth: "#5a7a90", pants: "#3a4a5a", arms: 1.35, wide: 1.25, hunch: 0.6, fists: 1.5, tusks: 1, snout: 1, spikes: "#cfeeff", weapon: "club", wpnCol: "#bff0ff", scale: 1.15, eye: "#6fd8ff" },
        glacierGolem: { b: mGolem, stone: "#a8d8f0", deep: "#6aa8d0", glow: "#ffffff", crystals: 1, frost: "#e8f8ff", scale: 1.0, em: 0.2 },
        frostGiant: { b: mHumanoid, skin: "#7fb2d6", cloth: "#4a6a8a", belly: "#5a7a9a", pants: "#2a3a4a", beard: "#f2f8ff", spikes: "#cfeeff", wide: 1.4, arms: 1.2, weapon: "club", wpnCol: "#bff0ff", scale: 1.1, eye: "#ffffff" },
        scarab: { b: mBug, shell: "#2a7a6a", gleam: "#8affd8", dark: "#102a24", eye: "#ffd24a", horn: 1, scale: 0.85 },
        jackal: { b: mBeast, fur: "#c89a5a", belly: "#e8c89a", ears: "pointy", snout: 1.35, len: 0.95, eye: "#ffd24a", stripes: "#8a6a3a", scale: 0.85 },
        mummy: { b: mHumanoid, skin: "#d8c8a0", cloth: "#cbbb92", pants: "#bfae86", wraps: "#a89a74", eye: "#ffd24a", arms: 1.05, hunch: 0.25, scale: 0.92 },
        scorpion: { b: mBug, shell: "#8a3a1e", dark: "#2a0f08", claws: 1, stinger: 1, sting: "#ffd24a", eye: "#ff3a3a", scale: 1.0 },
        dustWraith: { b: mWraith, col: "#d8b878", storm: 1, ring: "#f0d9a0", eye: "#ffb03a", scale: 1.0 },
        duneWyvern: { b: mDragon, skin: "#c8964a", belly: "#f0d9a0", memb: "#8a5a2a", spines: "#6a3a1a", eye: "#ff5a3a", scale: 0.75 },
        sandWorm: { b: mWorm, col: "#b8865a", belly: "#e0b88a", sand: "#d8b878", eye: "#ff5a3a", scale: 1.0 },
        sandGolem: { b: mGolem, stone: "#c8a46a", deep: "#9a7a4a", glow: "#4ae0ff", headdress: "#2a6ab8", scale: 1.0 },
        scorpionQueen: { b: mBug, shell: "#5a1a3a", dark: "#1a0610", claws: 1, stinger: 1, sting: "#ff4aff", crown: 1, gleam: "#ff8af0", eye: "#ffd24a", scale: 1.15 },
        bogSlime: { b: mBlob, col: "#6ab83a", core: "#3a7a2a", scale: 0.95 },
        bat: { b: mBat, col: "#3a2a3a", wing: "#5a3a5a", eye: "#ff3a3a", scale: 1.0 },
        rat: { b: mBeast, fur: "#6a6058", belly: "#9a8a7a", ears: "round", earCol: "#d8a0a0", tail: "thin", snout: 1.3, len: 0.9, ht: 0.8, eye: "#ff3a3a", scale: 0.8 },
        bogHag: { b: mHumanoid, skin: "#8aa070", cloth: "#3a4a32", robe: 1, hat: "pointy", hatCol: "#2a3022", weapon: "staff", magic: "#b8ff4a", wpnCol: "#3a2a1a", hunch: 0.5, snout: 1, scale: 0.9, eye: "#b8ff4a" },
        swampTroll: { b: mHumanoid, skin: "#4a6a3a", cloth: "#3a4a2a", pants: "#2a3220", arms: 1.35, wide: 1.25, hunch: 0.6, fists: 1.5, snout: 1, fur: "#6a8a3a", weapon: "club", wpnCol: "#3a2a1a", scale: 1.15, eye: "#ffd24a" },
        shroom: { b: mBlob, shroom: 1, col: "#c8283a", dots: "#fff4e0", stem: "#efe3c8", arms: 1, scale: 1.15 },
        bogHorror: { b: mBlob, col: "#2a4a3a", core: "#1a2a22", tentacles: "#3a5a42", bigEye: "#ffd24a", alpha: 0.95, scale: 1.2 },
        rotwood: { b: mHumanoid, skin: "#5a3e26", cloth: "#4a3220", pants: "#3a2818", hat: "branches", hatCol: "#4a3018", moss: "#5a8a3a", fur: "#5a8a3a", arms: 1.4, wide: 1.35, fists: 1.4, tallHead: 1, scale: 1.1, eye: "#b8ff4a", glowBody: "#8cff6a" },
        voidWisp: { b: mWraith, wisp: 1, col: "#b46bff", ring: "#e8d8ff", scale: 0.9, fly: 0.3 },
        shade: { b: mWraith, col: "#1a1626", hood: "#120e1c", eye: "#b46bff", alpha: 0.7, tatters: "#2a2238", scale: 0.95 },
        voidSpider: { b: mSpider, body: "#1a1430", abdomen: "#2a1a4a", glow: "#b46bff", eye: "#e8a0ff", legCol: "#2a2040", scale: 0.95 },
        // 🗺️ the big maps' own
        ironWarden: { b: mHumanoid, skin: "#9a7a5a", cloth: "#3a4a5e", plate: "#a4aebb", pants: "#2a303c", hat: "helm", hatCol: "#8a94a4", weapon: "sword", wpnCol: "#c0c6cc", shield: "#c8a040", wide: 1.2, scale: 0.98, eye: "#ffd24a", sleeves: 1 },
        boneReaver: { b: mHumanoid, skin: "#ddd4b6", bones: 1, cloth: "#5a2424", horns: "#efe6cc", weapon: "axe", wpnCol: "#9aa2aa", wide: 1.15, arms: 1.25, scale: 1.08, eye: "#ff3a3a" },
        shadowKnight: { b: mHumanoid, skin: "#2a2a34", cloth: "#1c1c26", plate: "#3a3a4a", pants: "#1c1c26", cape: "#3a1a4a", hat: "helm", hatCol: "#2a2a36", weapon: "sword", wpnCol: "#6a5a8a", shield: "#2a2a36", eye: "#b46bff", wide: 1.1, scale: 1.0, sleeves: 1 },
        starSerpent: { b: mWorm, serpent: 1, col: "#2a3a8a", stars: "#ffffff", eye: "#ffd24a", scale: 1.1 },
        crystalGolem: { b: mGolem, stone: "#6a4aa8", deep: "#4a2a7a", glow: "#e8a0ff", crystals: 1, scale: 1.0, em: 0.15 },
        voidDrake: { b: mDragon, skin: "#3a2a6a", belly: "#6a4aa8", memb: "#2a1a4a", spines: "#e8a0ff", eye: "#ffffff", stars: "#ffffff", scale: 0.9 },
        voidDragon: { b: mDragon, skin: "#241a4a", belly: "#5a3a9a", memb: "#3a1a6a", spines: "#e8a0ff", eye: "#ffffff", stars: "#ffffff", wingGlow: 1, bellyGlow: 1, scale: 1.05 },
        spiderling: { b: mSpider, body: "#2a2018", abdomen: "#3a3a2a", glow: "#c8ff6a", scale: 0.55 },
        slimeling: { b: mBlob, col: "#7ac84a", core: "#4a8a3a", scale: 0.6 },
        emberling: { b: mBlob, col: "#ff7a2a", core: "#ffd24a", em: 0.6, alpha: 0.9, scale: 0.6 },
        sporeling: { b: mBlob, shroom: 1, col: "#d84a3a", scale: 0.6 }
    };
    // a monster's model: m — { key, name, boss } (gatekeepers-core's MONSTERS)
    function buildMonster(eng, m) {
        const L = MON_LOOKS[m && m.key] || MON_LOOKS.goblin, M = new Model(eng);
        L.b(M, L);
        // 🪽 one that flies: up off the ground (over your melee units' heads — they can't reach it)
        if (m && Array.isArray(m.traits) && m.traits.includes("flying")) M.fly = Math.max(M.fly || 0, 0.55);
        M.weapon = M.weapon || "claws"; M.proj = null; M.magic = L.magic || L.eye || "#ffe27a"; M.trim = L.eye || "#ff5a6a";
        M.body = "monster"; M.monster = m && m.key; M.squad = false; M.ranged = false;
        return M.done();
    }
    // 🖼️ a still picture of a monster (or a unit): a PNG, made once, in its idle pose, turned three-quarters to you
    let snapEng = null, snapCanvas = null;
    // the engine pictures are drawn with — made again if the browser took its context away (it drops the oldest when a
    // page has too many open: after that every new picture came out blank, a 🎨 skin's face too)
    function snapReady() {
        if (snapEng && snapEng.gl && snapEng.gl.isContextLost && snapEng.gl.isContextLost()) snapEng = null;
        if (!snapEng) { snapCanvas = document.createElement("canvas"); snapEng = new Engine(snapCanvas, { keep: true }); snapEng.models = {}; }
    }
    const snapLost = () => !!(snapEng && snapEng.gl && snapEng.gl.isContextLost && snapEng.gl.isContextLost());
    const snapCache = {};
    function snapshot(def, w, h, isMonster) {
        const key = (isMonster ? "m:" : "u:") + (def && def.key) + ":" + w + "x" + h;
        if (snapCache[key]) return snapCache[key];
        try {
            snapReady();
            snapCanvas.width = w; snapCanvas.height = h;
            const mk = (isMonster ? "m:" : "u:") + def.key;
            const M = snapEng.models[mk] || (snapEng.models[mk] = isMonster ? buildMonster(snapEng, def) : buildModel(snapEng, def));
            const s = M.scale || 1, asp = w / h, fit = previewFit(M, s, asp, previewRings(M, s));
            const P = persp(PV_FOV, asp, 0.1, 80), eye = previewCam(fit.d * 0.92, fit.ty, 0.55), vp = mul(P, lookAt(eye, [0, fit.ty, 0], [0, 1, 0]));
            const u = { model: M, walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false };
            snapEng.bg = hex("#000000"); snapEng.clearA = 0;
            previewMats(M, s, poseOf(u, 0.4)).forEach(mats => M.groups.forEach(g => snapEng.draw(g.mesh, mats[g.bone], g.col, g.em, g.alpha, g.blend)));
            snapEng.frame(vp, eye);
            if (snapLost()) return null; // (lost while drawing: no blank picture kept)
            return (snapCache[key] = snapCanvas.toDataURL("image/png"));
        } catch (e) { return null; }
    }

    /* 🖼️ a face: head and shoulders, a little turned, on a clear background (cached, as a picture) — the 👑 commanders'
       portraits. Framed by where its head actually is in this pose (a helmet, horns or a halo included). */
    function portrait(def, w, h) {
        const key = "p:" + (def && def.key) + ":" + w + "x" + h;
        if (snapCache[key]) return snapCache[key];
        try {
            snapReady();
            snapCanvas.width = w; snapCanvas.height = h;
            const mk = "u:" + def.key, M = snapEng.models[mk] || (snapEng.models[mk] = buildModel(snapEng, def));
            const s = M.scale || 1, u = { model: M, walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false };
            const mats = previewMats(M, s, poseOf(u, 0.4))[0], hm = mats.head, pts = (M.bonePts.head || []).map(p => [hm[0] * p[0] + hm[4] * p[1] + hm[8] * p[2] + hm[12], hm[1] * p[0] + hm[5] * p[1] + hm[9] * p[2] + hm[13], hm[2] * p[0] + hm[6] * p[1] + hm[10] * p[2] + hm[14]]);
            // from the neck up (long hair, a hood's cape hang from the head too: left out), a tall hat cut a little
            const nx = hm[12], ny = hm[13], nz = hm[14], up = pts.filter(q => q[1] > ny + 0.02 * s);
            if (!up.length) return null;
            const top = Math.min(ny + 0.42 * s, Math.max(...up.map(q => q[1]))) + 0.02 * s, bottom = ny - 0.15 * s;
            const xs = up.filter(q => q[1] <= top).map(q => q[0] - nx), wide = xs.length ? Math.max(...xs.map(Math.abs)) * 2 : 0;
            const span = Math.max(top - bottom, wide * 1.1) * 1.14, cy = (top + bottom) / 2, cx = nx, cz = nz;
            const asp = w / h, d = (span / 2) / Math.tan(PV_FOV / 2) * (asp < 1 ? 1 / asp : 1), yaw = 0.38;
            const eye = [cx + Math.sin(yaw) * d, cy + d * 0.1, cz + Math.cos(yaw) * d], vp = mul(persp(PV_FOV, asp, 0.05, 40), lookAt(eye, [cx, cy, cz], [0, 1, 0]));
            snapEng.bg = hex("#000000"); snapEng.clearA = 0;
            M.groups.forEach(g => snapEng.draw(g.mesh, mats[g.bone], g.col, g.em, g.alpha, g.blend));
            snapEng.frame(vp, eye);
            if (snapLost()) return null; // (lost while drawing: no blank picture kept)
            return (snapCache[key] = snapCanvas.toDataURL("image/png"));
        } catch (e) { return null; }
    }
    // 👑 a commander: their face (a picture), or turning on a stand (the 👑 sheet)
    const cmdPortrait = (k, w, h, sk) => { const d = cmdDef(k, sk); return d ? portrait(d, w, h || w) : null; };
    const previewCmd = (host, k, sk) => { const d = cmdDef(k, sk); return d ? preview(host, d, 1) : null; };
    // a turning monster on its stand (📖 the codex): like the troop book's, with its own model
    function previewMonster(host, m) { return preview(host, m, 1, true); }
    /* ---------------- one unit, turning on a stand (📖 the troop book) ---------------- */
    /* 📐 the troop book's camera: as close as it can be with the whole model, on its stand, inside
       the frame — at every turn, and in every move it makes there (standing, every stage of its
       attack and of its ability, wings up and down) — and centred top to bottom. */
    const PV_FOV = 0.6, PV_PITCH = 0.3, PV_EDGE = 0.9, PV_TURNS = 32, PV_LUNGE = 0.3, SQUAD_AT = [[-0.2, 0.12], [0.2, 0.12], [0, -0.18]], SQUAD_K = 0.62;
    // each bone's matrix in this pose, as the book draws it (one set per squad member)
    function previewMats(M, s, pose) {
        const root = at(0, (M.fly || 0) + pose.lift, 0); sc(root, s, s, s); tr(root, 0, 0, pose.lunge * PV_LUNGE);
        const roots = M.squad ? SQUAD_AT.map(([ox, oz]) => sc(tr(cp(root), ox / SQUAD_K, 0, oz / SQUAD_K), SQUAD_K, SQUAD_K, SQUAD_K)) : [root];
        return roots.map(Rt => { const mats = { root: Rt }; M.order.forEach(b => { const par = M.parent[b], pv = M.piv[b], pp = M.piv[par] || [0, 0, 0]; mats[b] = mul(tr(cp(mats[par]), pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]), boneTurn(M, b, pose)); }); return mats; });
    }
    // every corner of the model in this pose
    function posedPoints(M, s, pose) {
        const out = [];
        previewMats(M, s, pose).forEach(mats => Object.keys(M.bonePts).forEach(b => { const m = mats[b]; if (m) M.bonePts[b].forEach(p => out.push([m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]])); }));
        return out;
    }
    // the moves it makes in the book: standing, its wings and tail at each point of their swing; each
    // stage of its attack and of its ability, with its wings all the way up and all the way down
    function previewPoses(M) {
        const u = { model: M, walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false }, out = [];
        const peaks = [(Math.PI / 2 - 1) / 7, (3 * Math.PI / 2 - 1) / 7, (Math.PI / 2 - 1) / 3, (3 * Math.PI / 2 - 1) / 3];
        peaks.forEach(now => out.push(poseOf(u, now)));
        for (let k = 0; k < 12; k++) out.push(poseOf(u, k * 0.3));
        peaks.forEach(now => {
            [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9].forEach(ka => out.push(poseOf({ ...u, atkAt: now - ka * 0.36 }, now)));
            [0.2, 0.35, 0.5, 0.65, 0.8].forEach(kc => out.push(poseOf({ ...u, castAt: now - kc * 0.62 }, now)));
        });
        return out;
    }
    // As it turns, a point sweeps a ring round the middle: all that matters is how high it is and how
    // far out. So: the farthest out at each height (every 2 cm), over every pose, and the stand's rim.
    // (A point between two heights counts at both, so a sharp tip is never cut short.)
    function previewRings(M, s) {
        const far = new Map(), put = (k, r) => { if (!(far.get(k) >= r)) far.set(k, r); };
        const add = (r, y) => { put(Math.floor(y * 50), r); put(Math.ceil(y * 50), r); };
        previewPoses(M).forEach(pose => posedPoints(M, s, pose).forEach(p => add(Math.hypot(p[0], p[2]), p[1])));
        add(0.56, 0); add(0.5, -0.14);
        return [...far].map(([k, r]) => [r * 1.02, k / 50]);
    }
    function previewCam(d, ty, yaw) { return [Math.sin(yaw) * Math.cos(PV_PITCH) * d, ty + Math.sin(PV_PITCH) * d, Math.cos(yaw) * Math.cos(PV_PITCH) * d]; }
    // where a point lands on screen (-1…1 each way), or null if it's behind the camera
    function ndcOf(m, p) {
        const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
        if (w < 0.05) return null;
        return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w];
    }
    function previewFit(M, s, aspect, rings) {
        const P = persp(PV_FOV, aspect, 0.1, 80), rr = rings || previewRings(M, s);
        const xyz = new Float64Array(PV_TURNS * rr.length * 3);
        for (let t = 0, k = 0; t < PV_TURNS; t++) { const a = t / PV_TURNS * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); for (const [r, y] of rr) { xyz[k++] = c * r; xyz[k++] = y; xyz[k++] = n * r; } }
        const span = (d, ty) => {
            const m = mul(P, lookAt(previewCam(d, ty, 0), [0, ty, 0], [0, 1, 0]));
            let x = 0, lo = Infinity, hi = -Infinity;
            for (let i = 0; i < xyz.length; i += 3) {
                const X = xyz[i], Y = xyz[i + 1], Z = xyz[i + 2], w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
                if (w < 0.05) return null;
                const sx = Math.abs((m[0] * X + m[4] * Y + m[8] * Z + m[12]) / w), sy = (m[1] * X + m[5] * Y + m[9] * Z + m[13]) / w;
                if (sx > x) x = sx; if (sy < lo) lo = sy; if (sy > hi) hi = sy;
            }
            return { x, lo, hi };
        };
        const fits = (d, ty) => { const q = span(d, ty); return !!q && q.x <= PV_EDGE && q.lo >= -PV_EDGE && q.hi <= PV_EDGE; };
        let y0 = Infinity, y1 = -Infinity; rr.forEach(([, y]) => { y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
        let ty = (y0 + y1) / 2, d = 3;
        for (let pass = 0; pass < 3; pass++) {
            let a = 0.3, b = 60;
            for (let i = 0; i < 22; i++) { const mid = (a + b) / 2; if (fits(mid, ty)) b = mid; else a = mid; }
            d = b;
            const q = span(d, ty);
            ty += (q.hi + q.lo) / 2 * d * Math.tan(PV_FOV / 2);   // centre it top to bottom
        }
        while (!fits(d, ty)) d *= 1.02;
        return { d, ty };
    }
    function preview(host, c, stars, isMonster) {
        host.innerHTML = "";
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas"; host.appendChild(canvas);
        const eng = new Engine(canvas), S = sharedMeshes(eng), M = isMonster ? buildMonster(eng, c) : buildModel(eng, c);
        let alive = true, raf = 0, t0 = performance.now(), yaw = 0.6, drag = null, fit = null, rings = null;
        const stand = new Geo().cyl(0.5, 0.56, 0.14, 16, at(0, -0.07, 0)); const standM = eng.mesh(stand);
        canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, yaw }; });
        const up = () => { drag = null; }; window.addEventListener("pointerup", up);
        canvas.addEventListener("pointermove", (e) => { if (drag) yaw = drag.yaw + (e.clientX - drag.x) / 80; });
        const u = { model: M, walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false };
        function frame(ms) {
            if (!alive) return;
            const now = (ms - t0) / 1000;
            const r = host.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (canvas.width !== Math.round(r.width * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); canvas.style.width = r.width + "px"; canvas.style.height = r.height + "px"; }
            if (!drag) yaw += 0.008;
            // now and then: an attack, or its ability
            const cyc = now % 4.5; if (cyc < 0.02) u.atkAt = now; if (Math.abs(cyc - 2.4) < 0.02) u.castAt = now;
            const s = (M.scale || 1) * (1 + ((stars || 1) - 1) * 0.13), asp = r.width / Math.max(1, r.height);
            if (!fit || fit.asp !== asp) { rings = rings || previewRings(M, s); fit = { asp, ...previewFit(M, s, asp, rings) }; }
            const P = persp(PV_FOV, asp, 0.1, 80), eye = previewCam(fit.d, fit.ty, yaw), vp = mul(P, lookAt(eye, [0, fit.ty, 0], [0, 1, 0]));
            eng.bg = hex("#1c1836");
            eng.draw(standM, ID(), hex("#3a3258"), 0);
            eng.draw(S.thinRing, sc(at(0, 0.01, 0), 0.52, 1, 0.52), hex(M.trim), 1, 0.9, 2);
            previewMats(M, s, poseOf(u, now)).forEach(mats => M.groups.forEach(g => eng.draw(g.mesh, mats[g.bone], g.col, g.em, g.alpha, g.blend)));
            eng.frame(vp, eye);
            raf = requestAnimationFrame(frame);
        }
        raf = requestAnimationFrame(frame);
        return { model: { key: c.key, body: M.body, weapon: M.weapon, squad: M.squad }, fit: () => fit && { d: fit.d, ty: fit.ty, asp: fit.asp }, destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener("pointerup", up); eng.free(); host.innerHTML = ""; } };
    }

    /* 🏠 a commander on Warband's home: on a see-through canvas (the page's picture behind), a little turned to you and
       swaying, attacking over and over — a swing, a shot or a spell — and its ability now and then. Framed so all of it
       (its weapon at the top of a swing too) stays inside. */
    function hero(host, k, opts) {
        const o = opts || {}, every = o.every || 1.5;
        const c = cmdDef(k, o.sk); if (!c) return null; // (🎨 o.sk: its skin)
        host.innerHTML = "";
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas w3-hero"; host.appendChild(canvas);
        const eng = new Engine(canvas, { alpha: true }), M = buildModel(eng, c);
        let alive = true, raf = 0, fit = null, rings = null, n = -1;
        const t0 = performance.now(), u = { model: M, walk: 0, walkAmt: 0, seed: 1, atkAt: -9, castAt: -9, hitAt: -9, stunned: false, feared: false };
        function frame(ms) {
            if (!alive) return;
            const now = (ms - t0) / 1000;
            const box = canvas.parentElement; // (the page can move the canvas to a new box when it redraws)
            const r = box ? box.getBoundingClientRect() : { width: 0, height: 0 }, dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (r.width < 2 || r.height < 2) { raf = requestAnimationFrame(frame); return; }
            if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); canvas.style.width = r.width + "px"; canvas.style.height = r.height + "px"; }
            const m = Math.floor(now / every);
            if (m !== n) { n = m; if (m % 4 === 3) u.castAt = now; else u.atkAt = now; } // (every 4th: its ability)
            const s = M.scale || 1, asp = r.width / Math.max(1, r.height);
            if (!fit || fit.asp !== asp) { rings = rings || previewRings(M, s); fit = { asp, ...previewFit(M, s, asp, rings) }; }
            const yaw = 0.5 + Math.sin(now * 0.6) * 0.18;
            const P = persp(PV_FOV, asp, 0.1, 80), eye = previewCam(fit.d, fit.ty, yaw), vp = mul(P, lookAt(eye, [0, fit.ty, 0], [0, 1, 0]));
            eng.bg = hex("#000000"); eng.clearA = 0;
            previewMats(M, s, poseOf(u, now)).forEach(mats => M.groups.forEach(g => eng.draw(g.mesh, mats[g.bone], g.col, g.em, g.alpha, g.blend)));
            eng.frame(vp, eye);
            raf = requestAnimationFrame(frame);
        }
        raf = requestAnimationFrame(frame);
        return { canvas, attacks: () => n + 1, fit: () => fit && { d: fit.d, ty: fit.ty, asp: fit.asp }, destroy() { alive = false; cancelAnimationFrame(raf); eng.free(); host.innerHTML = ""; } };
    }

    // BUILD: which update of this file it is (gatekeepers.html needs 12: 🏯 Gatekeepers 2 — buildings with health, units that walk, 🟩/🟥 tiles; warband.html needs 10: 👑 faces, 🎯 dummies and the modes, ⚔️ commanders' powers and 🐺 wolves, 🏠 the home's live hero, 🎨 skins, 🕳️ 🌌 tiles)
    const api = { BUILD: 13, SKIN_TINT, SKIN_KEYS: SKIN_KEYS3, skinLook, supported, fight, td, preview, previewMonster, snapshot, portrait, cmdDef, cmdPortrait, previewCmd, hero, CMD_LOOKS, weaponOf, bodyOf, MON_LOOKS, _m: { tdMeshes, kit, mul, lookAt, persp, xf, ID, tr, rx, ry, rz, sc, at, Geo, LOOKS, buildModel, buildMonster, Model, poseOf, previewFit, previewRings, previewPoses, posedPoints, previewCam, ndcOf, PV_FOV, PV_EDGE, PV_TURNS } };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.Warband3D = api;
})(typeof window !== "undefined" ? window : this);
