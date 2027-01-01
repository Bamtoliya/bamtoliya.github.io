const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { makeVideoTransformer, MAX_VIDEO_BYTES } = require("./notion-video");

const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const upload = { id, video: { type: "file", file: { url: "https://example.com/video.mp4?secret=temporary" } } };
const mock = (headers, bytes = Buffer.from("video bytes")) => ({
    ok: true, headers: { get: key => headers[key] }, buffer: async () => bytes
});

test("hosted video becomes a persistent local asset without leaking the signed URL", async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bamowl-video-test-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const bytes = Buffer.from("video bytes");
    const convert = makeVideoTransformer({ root, download: async (url, options) => {
        assert.equal(url, upload.video.file.url);
        assert.equal(options.size, MAX_VIDEO_BYTES);
        return mock({ "content-type": "application/mp4" }, bytes);
    }});
    const html = await convert(upload);
    assert.match(html, /<video controls/);
    assert.match(html, /assets\/video\/notion\/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee\.mp4/);
    assert.doesNotMatch(html, /secret|example\.com/);
    assert.match(html, /\?v=[0-9a-f]{12}/);
    assert.deepEqual(await fs.readFile(path.join(root, "assets/video/notion", id + ".mp4")), bytes);
});

test("keeps external YouTube embedding and links other external videos", async () => {
    const convert = makeVideoTransformer({ download: async () => assert.fail("external must not download") });
    assert.equal(await convert({ id, video: { type: "external", external: { url: "https://youtu.be/abc" } } }),
        '{% youtube "https://youtu.be/abc" %}');
    assert.match(await convert({ id, video: { type: "external", external: { url: "https://example.com/demo" } } }), /<a href=/);
});

test("refuses unsupported and oversized files before saving and does not expose URL", async () => {
    await assert.rejects(makeVideoTransformer({ download: async () => mock({ "content-type": "text/html" }) })(upload),
        /unsupported video format/);
    await assert.rejects(makeVideoTransformer({ download: async () => mock({ "content-length": String(MAX_VIDEO_BYTES + 1) }) })(upload),
        /exceeds 95 MiB/);
    await assert.rejects(makeVideoTransformer({ download: async () => { throw Error(upload.video.file.url); } })(upload),
        e => /download failed/.test(e.message) && !e.message.includes("secret"));
});

test("hosted images are saved persistently with escaped alt text; external images are unchanged", async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bamowl-image-test-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const { makeImageTransformer } = require("./notion-video");
    const bytes = Buffer.from("image bytes");
    const convert = makeImageTransformer({ root, download: async () => mock({ "content-type": "image/png" }, bytes) });
    const image = { id, image: { type: "file", file: { url: "https://example.com/capture.png?secret=temporary" },
        caption: [{ plain_text: 'Before & "after"' }] } };
    const html = await convert(image);
    assert.match(html, /<img /);
    assert.match(html, /alt="Before &amp; &quot;after&quot;"/);
    assert.match(html, /assets\/img\/notion\/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee\.png/);
    assert.doesNotMatch(html, /secret|example\.com/);
    assert.match(html, /\?v=[0-9a-f]{12}/);
    assert.deepEqual(await fs.readFile(path.join(root, "assets/img/notion", id + ".png")), bytes);
    assert.equal(await convert({ id, image: { type: "external", external: { url: "https://example.com/remote.png" } } }), undefined);
});

test("Notion table rows do not produce the literal undefined after a table", () => {
    const { NotionToMarkdown } = require("notion-to-md");
    const { removeRenderedTableChildren } = require("./notion-format");
    const n2m = new NotionToMarkdown({ notionClient: {} });
    const blocks = [{ type: "table", parent: "| A | B |\n| - | - |\n| 1 | 2 |", children: [
        { type: "table_row", parent: "", children: [] }
    ] }, { type: "paragraph", parent: "after", children: [] }];
    assert.match(n2m.toMarkdownString(structuredClone(blocks)).parent, /undefined/);
    const result = n2m.toMarkdownString(removeRenderedTableChildren(blocks)).parent;
    assert.doesNotMatch(result, /undefined/);
    assert.match(result, /\| 1 \| 2 \|/);
    assert.match(result, /after/);
});

test("post file name is one safe filename even when title has Undo/Redo or a question mark", () => {
    const { postFileName } = require("./notion-format");
    assert.equal(postFileName("2026-12-22", "Undo/Redo?"), "2026-12-22-Undo-Redo-.md");
    assert.equal(postFileName("2026-12-22", "Reflection - 01. Purpose"), "2026-12-22-Reflection---01.-Purpose.md");
});

test("uploaded SVG diagrams are rasterized rather than hosted as active SVG documents", async t => {
    const { makeImageTransformer } = require("./notion-video");
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bamowl-svg-test-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    const png = Buffer.from([137,80,78,71,13,10,26,10]);
    const convert = makeImageTransformer({ root, download: async () => mock({ "content-type": "image/svg+xml" }, svg),
        rasterize: input => { assert.deepEqual(input, svg); return png; } });
    const html = await convert({ id, image: { type: "file", file: { url: "https://example.com/diagram.svg" }, caption: [] } });
    assert.match(html, /\.png/);
    assert.doesNotMatch(html, /\.svg/);
    assert.deepEqual(await fs.readFile(path.join(root, "assets/img/notion", id+".png")), png);
});

test("fixDetailsMarkdown enables Kramdown parsing inside Notion toggle blocks without touching fenced code", () => {
    const { NotionToMarkdown } = require("notion-to-md");
    const { fixDetailsMarkdown } = require("./notion-format");
    const n2m = new NotionToMarkdown({ notionClient: {} });
    const blocks = [{ type: "toggle", parent: "배경지식", children: [
        { type: "paragraph", parent: "**볼드**와 `코드`", children: [] }
    ] }];
    const raw = n2m.toMarkdownString(blocks).parent + "\n```html\n<details>\n  <summary>literal</summary>\n  </details>\n```\n";
    const fixed = fixDetailsMarkdown(raw);
    assert.match(fixed, /<details markdown="1">\r?\n<summary>배경지식<\/summary>/);
    assert.match(fixed, /\r?\n<\/details>\r?\n/);
    assert.match(fixed, /```html\n<details>\n  <summary>literal<\/summary>\n  <\/details>\n```/);
});

test("removeRenderedTableChildren clears duplicate children on table and callout blocks", () => {
    const { removeRenderedTableChildren } = require("./notion-format");
    const blocks = [
        { type: "table", children: [{ type: "table_row", children: [] }] },
        { type: "callout", children: [{ type: "bulleted_list_item", children: [] }] },
        { type: "toggle", children: [{ type: "paragraph", children: [] }] }
    ];
    removeRenderedTableChildren(blocks);
    assert.deepEqual(blocks[0].children, []);
    assert.deepEqual(blocks[1].children, []);
    assert.equal(blocks[2].children.length, 1);
});