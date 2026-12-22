const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

test("Mermaid renderer replaces valid diagrams and preserves invalid source", async () => {
    const files = [
        { textContent: "flowchart TD\nA --> B", parentElement: { replaceWith(node) { this.rendered = node; } } },
        { textContent: "bad diagram", parentElement: { replaceWith() { assert.fail("invalid source replaced"); } } }
    ];
    const warnings = [];
    const source = fs.readFileSync(path.join(__dirname, "../assets/js/render-mermaid.js"), "utf8");
    await vm.runInNewContext(source, {
        window: { mermaid: {
            initialize(options) { assert.equal(options.securityLevel, "strict"); assert.equal(options.startOnLoad, false); },
            async render(id, text) { if (text === "bad diagram") throw Error("invalid"); return { svg: "<svg></svg>" }; }
        }},
        document: {
            querySelectorAll: () => files,
            createElement: () => ({ setAttribute() {} })
        },
        console: { warn(...args) { warnings.push(args); } }
    });
    assert.equal(files[0].parentElement.rendered.innerHTML, "<svg></svg>");
    assert.equal(files[0].parentElement.rendered.className, "mermaid-diagram");
    assert.equal(warnings.length, 1);
});
