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

    /* ---------------- shapes: flat-shaded triangles (the low-poly look) ---------------- */
    // each triangle's normal points away from `ctr` (a point inside the shape), so the winding never matters
    function Geo() { this.p = []; this.n = []; }
    Geo.prototype.tri = function (a, b, c, m, ctr) {
        if (m) { a = xf(m, a); b = xf(m, b); c = xf(m, c); }
        let n = nrm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
        if (ctr) { const q = m ? xf(m, ctr) : ctr, mid = [(a[0] + b[0] + c[0]) / 3 - q[0], (a[1] + b[1] + c[1]) / 3 - q[1], (a[2] + b[2] + c[2]) / 3 - q[2]]; if (dot(n, mid) < 0) n = [-n[0], -n[1], -n[2]]; }
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        for (let i = 0; i < 3; i++) this.n.push(n[0], n[1], n[2]);
        return this;
    };
    Geo.prototype.quad = function (a, b, c, d, m, ctr) { return this.tri(a, b, c, m, ctr).tri(a, c, d, m, ctr); };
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
            const C = [0, 0, 0];
            if (rt > 0) this.quad([rb * ca, -y, rb * sa], [rb * cb, -y, rb * sb], [rt * cb, y, rt * sb], [rt * ca, y, rt * sa], m, C);
            else this.tri([rb * ca, -y, rb * sa], [rb * cb, -y, rb * sb], [0, y, 0], m, C);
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
            if (j === 0) this.tri(a, c, d, m, [0, 0, 0]); else if (j === rings - 1) this.tri(a, b, c, m, [0, 0, 0]); else this.quad(a, b, c, d, m, [0, 0, 0]);
        }
        return this;
    };
    // a ring lying flat (in x–z), of radius R and thickness r — `arc` of it (a whole one: 2π)
    Geo.prototype.ring = function (R, r, seg, sides, m, arc) {
        arc = arc || Math.PI * 2;
        for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) {
            const p = (ii, jj) => { const u = (ii / seg) * arc, v = (jj / sides) * Math.PI * 2; return [(R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)]; };
            const u = ((i + 0.5) / seg) * arc;
            this.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), m, [R * Math.cos(u), 0, R * Math.sin(u)]);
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
    function Engine(canvas) {
        const gl = canvas.getContext("webgl", { antialias: true, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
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
        gl.clearColor(this.bg[0], this.bg[1], this.bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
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
    // what it fights with
    function weaponOf(c) {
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
        const n = c.name;
        if (/dragon|drake/i.test(n)) return "dragon";
        if (/phoenix/i.test(n)) return "bird";
        if (/golem/i.test(n)) return "golem";
        if (/spider/i.test(n)) return "spider";
        if (/toad/i.test(n)) return "toad";
        if (/catapult/i.test(n)) return "siege";
        if (/elemental/i.test(n)) return "elemental";
        return "biped";
    }
    const PROJ = { bow: "arrow", crossbow: "bolt", throwaxe: "axe", spear: "spear", bomb: "bomb", staff: "orb" };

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

    // a person: legs, body, head, arms, and what they hold
    function biped(M, c, P, w, opt) {
        opt = opt || {};
        const big = opt.big || 1, robe = w === "staff" || opt.robe, headless = /headless/i.test(c.name), fac = c.faction;
        const hip = 0.42, sh = 0.22 * big;
        M.bone("legL", "root", [-0.09 * big, hip, 0]).bone("legR", "root", [0.09 * big, hip, 0]).bone("body", "root", [0, hip, 0])
            .bone("head", "body", [0, 0.78, 0]).bone("armL", "body", [-sh - 0.02, 0.72, 0]).bone("armR", "body", [sh + 0.02, 0.72, 0])
            .bone("wL", "armL", [-sh - 0.02, 0.38, 0]).bone("wR", "armR", [sh + 0.02, 0.38, 0]);
        // legs (under a robe: the robe instead, and short legs that hardly show)
        if (robe) M.add("body", P.cloth, 0, g => g.cyl(0.17 * big, 0.3 * big, 0.42, 8, at(0, -0.2, 0)).cyl(0.31 * big, 0.31 * big, 0.04, 8, at(0, -0.4, 0)), 0);
        ["legL", "legR"].forEach(b => {
            M.add(b, robe ? P.cloth : fac === "Human" ? P.metal : P.cloth, 0, g => g.box(0.13 * big, 0.36, 0.14, at(0, -0.18, 0)));
            M.add(b, fac === "Undead" ? P.skin : "#3a2a22", 0, g => g.box(0.15 * big, 0.08, 0.2, at(0, -0.38, 0.02)));
        });
        // body
        M.add("body", fac === "Human" && !robe ? P.metal : P.cloth, 0, g => g.box(0.36 * big, 0.34, 0.22 * big, at(0, 0.2, 0)));
        M.add("body", P.trim, 0, g => g.box(0.38 * big, 0.05, 0.24 * big, at(0, 0.04, 0)));
        if (fac === "Human" && !robe) M.add("body", P.cloth, 0, g => g.box(0.2 * big, 0.3, 0.02, at(0, 0.17, 0.115 * big)));
        if (fac === "Undead") M.add("body", P.skin, 0, g => { for (let i = 0; i < 3; i++) g.box(0.3 * big, 0.025, 0.02, at(0, 0.12 + i * 0.07, 0.115 * big)); });
        if (fac === "Demon" || opt.spikes) M.add("body", P.metal, 0, g => g.cyl(0, 0.06, 0.16, 5, rz(at(-sh, 0.36, 0), 0.6)).cyl(0, 0.06, 0.16, 5, rz(at(sh, 0.36, 0), -0.6)));
        // a cape for heroes (legendary and mythic)
        if (/legendary|mythic/.test(c.rarity) && !robe) M.add("body", P.cloth, 0, g => g.box(0.32 * big, 0.5, 0.02, rx(at(0, 0.08, -0.13 * big), 0.12)));
        // head
        if (headless) M.add("head", P.trim, 1, g => g.cyl(0.02, 0.09, 0.2, 6, at(0, 0.1, 0)), 2, 0.9);
        else {
            M.add("head", P.skin, 0, g => g.ball(0.125, 7, 5, at(0, 0.12, 0)));
            if (P.eye) M.add("head", P.eye, 1, g => g.box(0.035, 0.025, 0.02, at(-0.045, 0.13, 0.115)).box(0.035, 0.025, 0.02, at(0.045, 0.13, 0.115)));
            else M.add("head", "#1a1420", 0, g => g.box(0.025, 0.03, 0.02, at(-0.045, 0.13, 0.115)).box(0.025, 0.03, 0.02, at(0.045, 0.13, 0.115)));
            if (robe && fac !== "Undead") M.add("head", P.cloth, 0, g => g.cyl(0, 0.16, 0.3, 7, rx(at(0, 0.32, -0.02), -0.15)).cyl(0.2, 0.2, 0.02, 9, at(0, 0.2, 0)));
            else if (robe) M.add("head", P.cloth, 0, g => g.ball(0.15, 7, 4, sc(at(0, 0.15, -0.02), 1, 1.05, 1.05)));
            else if (fac === "Human") M.add("head", P.metal, 0, g => g.ball(0.135, 7, 3, at(0, 0.15, 0)).box(0.03, 0.09, 0.02, at(0, 0.11, 0.13)));
            else if (fac === "Demon") M.add("head", "#1c1214", 0, g => g.cyl(0, 0.04, 0.18, 5, rz(at(-0.1, 0.27, 0), 0.5)).cyl(0, 0.04, 0.18, 5, rz(at(0.1, 0.27, 0), -0.5)));
            else if (fac === "Elevate") M.add("head", P.metal, 1, g => g.ring(0.13, 0.018, 12, 4, at(0, 0.34, 0)), 2, 0.95);
            else if (fac === "Mage") M.add("head", "#5a3a26", 0, g => g.ball(0.135, 7, 3, at(0, 0.16, -0.01)));
        }
        if (fac === "Elevate" || opt.wings) {
            M.bone("wingL", "body", [-0.08, 0.3, -0.12]).bone("wingR", "body", [0.08, 0.3, -0.12]);
            const wc = fac === "Demon" || opt.wings === "bat" ? "#3a1c22" : "#fffaf0";
            M.add("wingL", wc, fac === "Elevate" ? 0.35 : 0, g => g.fin([0, 0, 0], [-0.55, 0.3, -0.12], [-0.4, -0.25, -0.08]).fin([0, 0, 0], [-0.4, -0.25, -0.08], [-0.15, -0.3, -0.04]));
            M.add("wingR", wc, fac === "Elevate" ? 0.35 : 0, g => g.fin([0, 0, 0], [0.55, 0.3, -0.12], [0.4, -0.25, -0.08]).fin([0, 0, 0], [0.4, -0.25, -0.08], [0.15, -0.3, -0.04]));
        }
        // arms and hands
        ["armL", "armR"].forEach(b => {
            M.add(b, fac === "Human" && !robe ? P.metal : P.cloth, 0, g => g.box(0.1 * big, 0.3, 0.11 * big, at(0, -0.15, 0)));
            M.add(b, w === "fists" ? P.metal : P.skin, 0, g => g.ball(w === "fists" ? 0.07 : 0.055, 6, 4, at(0, -0.33, 0)));
        });
        weapon(M, w, P);
        M.height = 0.95;
        M.kind = "biped";
    }
    // what's in its hands: the right hand's on bone wR, the left's on wL (both at the hand)
    function weapon(M, w, P) {
        const steel = "#d8dde8", wood = "#7a5232", dark = "#2b2230";
        if (w === "sword" || w === "swordShield") M.add("wR", steel, 0, g => g.box(0.05, 0.012, 0.5, at(0, 0, 0.3)).box(0.012, 0.012, 0.012, at(0, 0, 0)))
            .add("wR", P.trim, 0, g => g.box(0.18, 0.035, 0.035, at(0, 0, 0.05)).box(0.03, 0.03, 0.1, at(0, 0, -0.02)));
        if (w === "swordShield") M.add("wL", P.metal, 0, g => g.box(0.3, 0.36, 0.04, at(0, 0.05, 0.1))).add("wL", P.trim, 0, g => g.box(0.08, 0.2, 0.05, at(0, 0.05, 0.11)));
        if (w === "axe") M.add("wR", wood, 0, g => g.box(0.04, 0.04, 0.6, at(0, 0, 0.22))).add("wR", steel, 0, g => g.box(0.03, 0.24, 0.16, at(0, 0.08, 0.46)));
        if (w === "hammer") M.add("wR", wood, 0, g => g.box(0.04, 0.04, 0.6, at(0, 0, 0.22))).add("wR", P.metal, 0, g => g.box(0.24, 0.16, 0.16, at(0, 0, 0.5)));
        if (w === "lance") M.add("wR", P.metal, 0, g => g.cyl(0.01, 0.05, 1.0, 6, rx(at(0, 0, 0.45), Math.PI / 2))).add("wR", P.trim, 0, g => g.cyl(0.08, 0.08, 0.06, 7, rx(at(0, 0, 0.02), Math.PI / 2)));
        if (w === "spear") M.add("wR", wood, 0, g => g.box(0.03, 0.03, 0.8, at(0, 0, 0.2))).add("wR", steel, 0, g => g.cyl(0, 0.04, 0.14, 4, rx(at(0, 0, 0.66), Math.PI / 2)));
        if (w === "daggers") ["wR", "wL"].forEach(b => M.add(b, steel, 0, g => g.box(0.03, 0.01, 0.22, at(0, 0, 0.13))).add(b, dark, 0, g => g.box(0.06, 0.02, 0.02, at(0, 0, 0.02))));
        if (w === "throwaxe") M.add("wR", wood, 0, g => g.box(0.03, 0.03, 0.3, at(0, 0, 0.1))).add("wR", steel, 0, g => g.box(0.02, 0.14, 0.1, at(0, 0.05, 0.22)));
        if (w === "bomb") M.add("wR", dark, 0, g => g.ball(0.08, 6, 4, at(0, 0, 0.04))).add("wR", "#ffb02e", 1, g => g.box(0.02, 0.06, 0.02, at(0, 0.09, 0.04)));
        // held up straight (the bone keeps them upright): staff, bow, crossbow
        if (w === "staff") M.add("wR", wood, 0, g => g.cyl(0.022, 0.028, 1.0, 6, at(0, 0.18, 0.02))).add("wR", P.magic || P.trim, 1, g => g.ball(0.07, 6, 4, at(0, 0.72, 0.02)));
        if (w === "bow") M.add("wL", wood, 0, g => g.ring(0.32, 0.02, 9, 4, rz(at(0, 0, -0.3), Math.PI / 2), Math.PI).box(0.004, 0.64, 0.004, at(0, 0, -0.3)));
        if (w === "crossbow") M.add("wR", wood, 0, g => g.box(0.06, 0.06, 0.45, at(0, 0, 0.15))).add("wR", steel, 0, g => g.box(0.5, 0.03, 0.03, at(0, 0, 0.3)));
    }
    // a golem: huge, blocky, slow
    function golem(M, c, P) {
        const lava = /lava/i.test(c.name), stone = lava ? "#3b2b26" : /battle/i.test(c.name) ? "#8f7148" : "#8a8a92", glow = lava ? "#ff7a1a" : "#7fe3ff";
        M.bone("legL", "root", [-0.16, 0.34, 0]).bone("legR", "root", [0.16, 0.34, 0]).bone("body", "root", [0, 0.34, 0])
            .bone("head", "body", [0, 0.86, 0.04]).bone("armL", "body", [-0.4, 0.78, 0]).bone("armR", "body", [0.4, 0.78, 0]).bone("wL", "armL", [-0.4, 0.3, 0]).bone("wR", "armR", [0.4, 0.3, 0]);
        ["legL", "legR"].forEach(b => M.add(b, stone, 0, g => g.box(0.2, 0.34, 0.24, at(0, -0.17, 0))));
        M.add("body", stone, 0, g => g.box(0.62, 0.5, 0.42, at(0, 0.3, 0)).box(0.4, 0.2, 0.34, at(0, 0.02, 0)));
        M.add("body", glow, 1, g => g.box(0.12, 0.12, 0.02, at(0, 0.32, 0.215)).box(0.4, 0.02, 0.02, at(0, 0.12, 0.215)));
        M.add("head", stone, 0, g => g.box(0.24, 0.2, 0.24, at(0, 0.08, 0.02)));
        M.add("head", glow, 1, g => g.box(0.15, 0.03, 0.02, at(0, 0.1, 0.145)));
        ["armL", "armR"].forEach(b => M.add(b, stone, 0, g => g.box(0.18, 0.42, 0.2, at(0, -0.2, 0)).box(0.24, 0.2, 0.26, at(0, -0.48, 0.02))));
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
        const body = "#2a1f2e", glow = "#ff5a2a";
        M.bone("body", "root", [0, 0.28, 0]).bone("head", "body", [0, 0.3, 0.2]);
        M.add("body", body, 0, g => g.ball(0.24, 7, 5, sc(at(0, 0.04, -0.14), 1, 0.85, 1.2)));
        M.add("body", glow, 1, g => g.ball(0.12, 6, 4, at(0, 0.18, -0.2)));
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
        const skin = "#4f8a3a", belly = "#d8d08a";
        M.bone("body", "root", [0, 0.3, 0]).bone("head", "body", [0, 0.42, 0.2]);
        [[-0.22, 0.18], [0.22, 0.18], [-0.26, -0.15], [0.26, -0.15]].forEach(([x, z], i) => { M.bone("leg" + i, "root", [x, 0.26, z]); M.add("leg" + i, skin, 0, g => g.box(0.13, 0.26, 0.16, at(0, -0.13, 0.02))); });
        M.add("body", skin, 0, g => g.ball(0.36, 8, 5, sc(at(0, 0.1, -0.05), 1.1, 0.8, 1.1)));
        M.add("body", belly, 0, g => g.ball(0.28, 7, 4, sc(at(0, 0.02, 0.08), 1.05, 0.7, 1)));
        M.add("head", skin, 0, g => g.ball(0.22, 7, 4, sc(at(0, 0, 0.06), 1.2, 0.7, 1))).add("head", "#ffe27a", 0.5, g => g.ball(0.07, 6, 4, at(-0.13, 0.12, 0.08)).ball(0.07, 6, 4, at(0.13, 0.12, 0.08)))
            .add("head", "#101010", 0, g => g.box(0.03, 0.05, 0.02, at(-0.13, 0.13, 0.15)).box(0.03, 0.05, 0.02, at(0.13, 0.13, 0.15)));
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
        M.add("body", col, 0.4, g => g.cyl(0.18, 0.03, 0.5, 7, at(0, 0.1, 0)), 1, 0.85);
        M.add("spin", "#ffffff", 0.9, g => g.ring(0.3, 0.02, 14, 3, at(0, -0.05, 0)).ring(0.22, 0.02, 12, 3, rx(at(0, 0.15, 0), 0.4)), 2, 0.8);
        M.add("head", col, 0.5, g => g.ball(0.15, 7, 5, at(0, 0.06, 0)), 1, 0.9).add("head", "#ffffff", 1, g => g.box(0.04, 0.03, 0.02, at(-0.05, 0.08, 0.14)).box(0.04, 0.03, 0.02, at(0.05, 0.08, 0.14)));
        ["armL", "armR"].forEach(b => M.add(b, col, 0.5, g => g.ball(0.08, 6, 4, at(0, -0.2, 0)).ball(0.06, 6, 4, at(0, -0.06, 0)), 1, 0.85));
        M.height = 0.95; M.kind = "float"; M.fly = 0.15; M.legs = 0;
    }

    // a unit's model (made once per unit, then reused)
    function buildModel(eng, c) {
        const P = { ...FACTION[c.faction] || FACTION.Human };
        TINTS.forEach(([re, t]) => { if (re.test(c.name)) Object.assign(P, t); });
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
        else biped(M, c, P, w, { big: /brutallus|butcher|bonebreaker|tiberius|chieftain/i.test(c.name) ? 1.25 : 1, wings: /imp/i.test(c.name) ? "bat" : /brutallus/i.test(c.name) ? "bat" : null });
        if (body === "dragon" || body === "bird") M.proj = "fire";
        if (body === "siege") M.proj = /cursed/i.test(c.name) ? "skull" : "rock";
        M.body = body;
        M.squad = SQUAD.test(c.name);
        if (/imp/i.test(c.name)) M.scale = 0.75;
        M.ranged = c.attack === "Ranged";
        return M.done();
    }
    // the pose: how far each bone's turned (x: forward and back, z: out to the side)
    const IDLE = { sword: [-0.25, 0], swordShield: [-0.25, -0.5], axe: [-0.3, 0], hammer: [-0.3, 0], lance: [-0.15, 0], spear: [-0.25, 0], daggers: [-0.4, -0.4], fists: [-0.5, -0.5], throwaxe: [-0.2, 0], bomb: [-0.3, 0], staff: [-0.35, 0], bow: [-0.1, -1.05], crossbow: [-1.1, -0.9] };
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
                if (w === "lance" || w === "spear") { const s = ka < 0.4 ? ease(ka / 0.4) : 1 - ease((ka - 0.4) / 0.6); P.aRx = lerp(idle[0], -1.45, s); P.lunge = 0.32 * s; P.lean = 0.2 * s; }
                else if (w === "daggers" || w === "fists") { const s = Math.sin(ka * Math.PI); const alt = Math.sin(ka * Math.PI * 2) > 0; P.aRx = lerp(idle[0], -1.5, alt ? s : 0); P.aLx = lerp(idle[1], -1.5, alt ? 0 : s); P.lunge = 0.18 * s; }
                else {
                    if (ka < 0.35) { const e = ease(ka / 0.35); P.aRx = lerp(idle[0], -2.6, e); P.lean = -0.12 * e; }
                    else if (ka < 0.6) { const e = ease((ka - 0.35) / 0.25); P.aRx = lerp(-2.6, -0.15, e); P.lean = lerp(-0.12, 0.32, e); P.lunge = 0.2 * e; }
                    else { const e = ease((ka - 0.6) / 0.4); P.aRx = lerp(-0.15, idle[0], e); P.lean = 0.32 * (1 - e); P.lunge = 0.2 * (1 - e); }
                }
            } else if (M.kind === "biped") {
                const s = Math.sin(ka * Math.PI);
                if (w === "bow") { P.aLx = -1.55; P.aRx = lerp(-1.5, -1.2, ka); P.aRz = -0.3 * s; }
                else if (w === "crossbow") { P.aLx = -1.4; P.aRx = -1.4; P.lean = -0.1 * s; }
                else if (w === "staff") { P.aRx = lerp(idle[0], -1.5, s); P.lean = 0.12 * s; }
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
        else if (b === "wL") { if (M.weapon === "bow" || M.weapon === "swordShield") rx(m, -P.aLx * (M.weapon === "bow" ? 1 : 0.8)); }
        else if (b === "wR") { if (M.weapon === "staff") rx(m, -P.aRx * 0.85); if (M.weapon === "crossbow") rx(m, -P.aRx); }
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

    function fight(host, opts) {
        const cat = opts.cat, flip = !!opts.flip;
        host.innerHTML = "";
        host.classList.add("w3-host");
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas";
        const ov = document.createElement("div"); ov.className = "w3-ov";
        host.appendChild(canvas); host.appendChild(ov);
        const eng = new Engine(canvas), S = sharedMeshes(eng), BOARD = boardMeshes(eng);
        const models = {};
        const modelOf = (k) => models[k] || (models[k] = buildModel(eng, cat[k]));
        const stats = { frames: 0, draws: 0, fx: {}, models: 0 };
        const count = (k) => { stats.fx[k] = (stats.fx[k] || 0) + 1; };
        let speed = opts.speed || 1, clock = 0, last = performance.now(), raf = 0, alive = true, tick = 0, quiet = false;
        let yaw = 0, shake = 0, W = 1, H = 1, vp = ID(), eye = [0, 10, 8];
        const units = {};
        const wpos = (x, y) => (flip ? [3 - x, 3.5 - y] : [x - 3, y - 3.5]);
        // ---- the units
        function addUnit(s, summoned) {
            const M = modelOf(s.k), p = wpos(s.x, s.y), mine = (s.side === 0) !== flip;
            const bar = document.createElement("div"); bar.className = "w3-bar" + (mine ? "" : " foe") + (summoned ? " sum" : "");
            bar.innerHTML = `<i class="w3-sh"></i><b></b>${summoned ? "" : `<span class="w3-cd"></span>`}`;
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
        const parts = [], fxs = [];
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
                end() { burst([b[0], 0.3, b[2]], col, 26, 3.2, 0.13, 3); burst([b[0], 0.2, b[2]], "#ffe27a", 12, 2, 0.1, 2); ringFx(b, col, 1.6, 0.55); flashFx([b[0], 0.4, b[2]], col, 0.9); shake = Math.max(shake, 0.18); if (onHit) onHit(); }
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
            ringFx(b, col, 1.4, 0.45); flashFx([b[0], 0.5, b[2]], col, 0.8); burst([b[0], 0.3, b[2]], col, 16, 2.5, 0.1, 2.5); shake = Math.max(shake, 0.1);
            if (onHit) onHit();
            return 0;
        };
        const slash = (u, col, big) => {
            count("slash");
            const p = [u.x + Math.sin(u.face) * 0.3, 0.55, u.z + Math.cos(u.face) * 0.3], f = u.face;
            fxAdd({ dur: 0.26, draw(k) { const m = at(p[0], p[1], p[2]); ry(m, f + Math.PI / 2 + Math.PI); rz(m, -0.35); const r = (big ? 0.75 : 0.5) * (0.7 + 0.3 * k); sc(m, r, r, r); eng.draw(S.slash, m, hex(col), 1, 1 - k, 2); } });
        };
        // ---- what the fight's events look like
        const posOf = (u, h) => [u.x, (h == null ? 0.55 : h) * scaleOf(u) + (u.model.fly || 0), u.z];
        // (bigger than a square — they stand out on the board, like figures on a table)
        const scaleOf = (u) => UNIT_SCALE * (u.model.scale || 1) * (1 + (u.s - 1) * 0.13) * (u.summoned ? 0.8 : 1);
        const handOf = (u) => { const M = u.model; if (M.mouth) return [u.x + Math.sin(u.face) * M.mouth[2] * scaleOf(u), (M.mouth[1] + (M.fly || 0)) * scaleOf(u), u.z + Math.cos(u.face) * M.mouth[2] * scaleOf(u)]; return [u.x + Math.sin(u.face) * 0.25, 0.75 * scaleOf(u) + (M.fly || 0), u.z + Math.cos(u.face) * 0.25]; };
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
            else if (k === "stun") { if (M.ranged) { const ice = /ice|snow|sigurd|frost|water/i.test(cat[u.k].name) || /snowball/i.test(st && st.abName || ""); if (ice) impact[u.id] = { shots: 1, kind: "orb", col: "#bff0ff" }; else { lightning([tgt[0], 0, tgt[2]], "#9fe6ff"); impact[u.id] = { delay: 0 }; } } else { impact[u.id] = { delay: 0.18 }; setTimeout(later(() => { ringFx([tgt[0], 0, tgt[2]], "#9fe6ff", 1.5, 0.45); burst([tgt[0], 0.15, tgt[2]], "#c8b89a", 14, 2.4, 0.08, 1.5); shake = Math.max(shake, 0.12); }), 180 / speed); } }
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
                if (u.summoned || !u.cdEl || u.deadAt) return;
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
            if (shake > 0) { eye = [eye[0] + (Math.random() - 0.5) * shake, eye[1] + (Math.random() - 0.5) * shake, eye[2]]; }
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
        function drawUnit(u, now) {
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
            if (u.deadAt != null) {
                const kd = now - u.deadAt;
                tilt = -1.45 * ease(clamp01(kd / 0.45));
                y = (M.fly || 0) * (1 - clamp01(kd / 0.45)) - Math.max(0, kd - 0.9) * 0.5;
                alpha *= 1 - clamp01((kd - 1.1) / 0.7);
                if (alpha <= 0.01) return;
            }
            const fear = u.feared ? Math.sin(now * 40) * 0.025 : 0;
            const root = at(u.x + fear, y, u.z); ry(root, u.face); tr(root, 0, 0, P.lunge); rx(root, tilt);
            const s = S0 * grow; sc(root, s, s, s);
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
            shake = Math.max(0, shake - dt * 0.8);
            // the board, and the fire in the braziers
            BOARD.forEach(b => eng.draw(b.mesh, ID(), b.col, b.em, b.alpha, b.blend));
            [[-4.5, -4.9], [4.5, -4.9], [-4.5, 4.9], [4.5, 4.9]].forEach(([x, z], i) => {
                const f = 1 + 0.15 * Math.sin(now * 9 + i * 2);
                eng.draw(S.cone, sc(at(x, 1.0, z), 0.22 * f, 0.5 * f, 0.22 * f), hex("#ff9f43"), 1, 0.9, 2);
                eng.draw(S.cone, sc(at(x, 0.95, z), 0.13, 0.35 * f, 0.13), hex("#ffe27a"), 1, 1, 2);
                if (Math.random() < 0.3) particle([x + (Math.random() - 0.5) * 0.2, 1.1, z + (Math.random() - 0.5) * 0.2], [0, 1, 0], 0.7, 0.04, "#ffb02e", true, 0);
            });
            Object.values(units).forEach(u => drawUnit(u, now));
            // effects
            for (let i = fxs.length - 1; i >= 0; i--) { const o = fxs[i]; o.t += dt * speed; const k = Math.min(1, o.t / o.dur); o.draw(k); if (k >= 1) { fxs.splice(i, 1); if (o.end) o.end(); } }
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i]; p.life -= dt * speed; if (p.life <= 0) { parts.splice(i, 1); continue; }
                p.v[1] += p.grav * dt * speed; p.p[0] += p.v[0] * dt * speed; p.p[1] += p.v[1] * dt * speed; p.p[2] += p.v[2] * dt * speed;
                if (p.p[1] < 0.03) { p.p[1] = 0.03; p.v[1] *= -0.3; p.v[0] *= 0.7; p.v[2] *= 0.7; }
                const k = p.life / p.max, s = p.size * (0.4 + 0.6 * k);
                eng.draw(S.cube, ry(sc(at(p.p[0], p.p[1], p.p[2]), s, s, s), p.life * 6), p.col, 1, k, p.glow ? 2 : 1);
            }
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
            stats: () => ({ ...stats, units: Object.keys(units).length, alive: Object.values(units).filter(u => u.deadAt == null).length, fxNow: fxs.length, parts: parts.length, w: W, h: H }),
            project: (id) => { const u = units[id]; return u ? project(posOf(u, 0.5)) : null; },
            unit: (id) => { const u = units[id]; return u ? { x: u.x, z: u.z, hp: u.hp, dead: u.deadAt != null, body: u.model.body, weapon: u.model.weapon, squad: u.model.squad, shield: u.shieldUntil > tick, stunned: u.stunned } : null; },
            resize: fit,
            destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); eng.free(); host.innerHTML = ""; host.classList.remove("w3-host"); }
        };
    }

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
    function previewRings(M, s) {
        const far = new Map();
        const add = (r, y) => { const k = Math.round(y * 50); if (!(far.get(k) >= r)) far.set(k, r); };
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
    function preview(host, c, stars) {
        host.innerHTML = "";
        const canvas = document.createElement("canvas"); canvas.className = "w3-canvas"; host.appendChild(canvas);
        const eng = new Engine(canvas), S = sharedMeshes(eng), M = buildModel(eng, c);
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
        return { model: { body: M.body, weapon: M.weapon, squad: M.squad }, fit: () => fit && { d: fit.d, ty: fit.ty, asp: fit.asp }, destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener("pointerup", up); eng.free(); host.innerHTML = ""; } };
    }

    const api = { supported, fight, preview, weaponOf, bodyOf, _m: { mul, lookAt, persp, xf, ID, tr, rx, ry, rz, sc, buildModel, poseOf, previewFit, previewRings, previewPoses, posedPoints, previewCam, ndcOf, PV_FOV, PV_EDGE, PV_TURNS } };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.Warband3D = api;
})(typeof window !== "undefined" ? window : this);
