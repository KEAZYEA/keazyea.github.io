// 🛡️ Admin → Secret Giveaways → ✉️ Resend: a winner's name (their own profile
// name) goes into the button's inline onclick. The browser undoes HTML escaping
// before it runs an onclick, so escaping alone let a name like  ');alert(1);//
// out of its string. Each value must be a real JS string (JSON) first.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ADMIN = fs.readFileSync(path.join(__dirname, "..", "admin.html"), "utf8");

// the page's own helpers
function helper(name) {
    const m = ADMIN.match(new RegExp(`(?:function ${name}\\(str\\) \\{[\\s\\S]*?\\n\\s*\\}|const ${name} = [^\\n]+;)`));
    assert.ok(m, `${name} is in admin.html`);
    return m[0];
}
const escapeHtml = new Function(helper("escapeHtml") + "; return escapeHtml;")();
const jsArg = new Function("escapeHtml", helper("jsArg") + "; return jsArg;")(escapeHtml);

// what the browser does with onclick="…": undo the HTML escaping, then run it
const unescapeAttr = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

test("the Resend button builds every value with jsArg — none pasted into a quoted string", () => {
    const btn = ADMIN.match(/<button onclick="handleResendSecretCode\(([^"]*)\)"/);
    assert.ok(btn, "the Resend button is there");
    assert.strictEqual(btn[1], "${jsArg(g.id)}, ${jsArg(w.uid)}, ${jsArg(w.name)}, ${jsArg(w.platform)}");
    assert.doesNotMatch(ADMIN, /escapeHtml\(w\.name\)\.replace\(\/'\/g/, "the old escape-then-replace is gone");
});

test("any name comes out of the onclick exactly as it went in, and runs nothing", () => {
    const names = ["');globalThis.__pwned=1;//", "O'Brien", "back\\slash\\", '"><img src=x onerror=alert(1)>', "&#39;);globalThis.__pwned=2;//", "line\nbreak", "</button><script>x</script>", "😀 Zoë"];
    for (const name of names) {
        const attr = `handleResendSecretCode(${jsArg("g1")}, ${jsArg("u1")}, ${jsArg(name)}, ${jsArg("ios")})`;
        assert.doesNotMatch(attr, /["<>]/, "nothing that ends the attribute or makes a tag: " + attr);
        let got = null;
        new Function("handleResendSecretCode", unescapeAttr(attr))((...a) => { got = a; });
        assert.deepStrictEqual(got, ["g1", "u1", name, "ios"], name);
        assert.strictEqual(globalThis.__pwned, undefined, "ran nothing: " + name);
    }
});
