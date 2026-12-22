const fs = require("node:fs/promises");
const { createHash } = require("node:crypto");
const path = require("node:path");
const fetch = require("node-fetch");
const { execFileSync } = require("node:child_process");

const MAX_VIDEO_BYTES = 95 * 1024 * 1024; // Stay below GitHub's per-file limit.
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const videoTypes = {
    "video/mp4": "mp4", "application/mp4": "mp4",
    "video/webm": "webm", "video/ogg": "ogv", "video/quicktime": "mov"
};
const imageTypes = {
    "image/png": "png", "application/png": "png",
    "image/jpeg": "jpg", "application/jpeg": "jpg",
    "image/gif": "gif", "application/gif": "gif",
    "image/webp": "webp", "application/webp": "webp",
    "image/avif": "avif", "image/svg+xml": "svg"
};

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
}

async function saveMedia(block, kind, { root, download, rasterize }, types, limit, directory) {
    const { id } = block;
    const media = block[kind];
    const fail = reason => new Error("Notion " + kind + " " + id + ": " + reason);
    if (media?.type !== "file" || !media.file?.url) throw fail("missing or unsupported source");
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw fail("invalid block ID");

    // Signed Notion URLs are used during import only, not copied to public Markdown.
    let url;
    try { url = new URL(media.file.url); } catch { throw fail("invalid file URL"); }
    if (url.protocol !== "https:") throw fail("file URL must be HTTPS");
    let response;
    try { response = await download(url.href, { size: limit, timeout: 120000 }); }
    catch { throw fail("download failed"); }
    if (!response.ok) throw fail("download returned HTTP " + response.status);
    if (Number(response.headers.get("content-length")) > limit) {
        throw fail("file exceeds " + (limit / 1024 / 1024) + " MiB; compress it or use external hosting");
    }
    const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    let urlExtension = path.extname(url.pathname).slice(1).toLowerCase();
    if (urlExtension === "jpeg") urlExtension = "jpg";
    let extension = types[mime] ||
        ((mime === "application/octet-stream" || !mime) && Object.values(types).includes(urlExtension) ? urlExtension : "");
    if (!extension) throw fail("unsupported " + kind + " format: " + (mime || "unknown"));

    let bytes;
    try { bytes = await response.buffer(); }
    catch { throw fail("file download failed or exceeded size limit"); }
    if (!bytes.length || bytes.length > limit) throw fail("empty or oversized file");

    if (extension === "svg") {
        // Static PNG avoids hosting an active SVG document on the blog's origin.
        try { bytes = rasterize(bytes); } catch { throw fail("SVG rasterization failed"); }
        if (!bytes.length || bytes.length > limit) throw fail("rasterized SVG exceeds size limit");
        extension = "png";
    }
    const relative = directory + "/" + id + "." + extension;
    const finalPath = path.join(root, relative);
    await fs.mkdir(path.dirname(finalPath), { recursive: true });
    await fs.writeFile(finalPath, bytes);
    console.log("Saved Notion " + kind + " " + id + " (" + bytes.length + " bytes)");
    // Immutable content versions avoid stale CDN objects if the bytes were replaced.
    const version = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    return "{{ '/" + relative + "' | relative_url }}?v=" + version;
}

function makeVideoTransformer({ root = process.cwd(), download = fetch } = {}) {
    return async block => {
        const { id, video } = block;
        if (video?.type === "external") {
            const url = new URL(video.external.url);
            if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Notion video " + id + ": invalid external URL");
            if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(url.hostname.toLowerCase())) {
                return '{% youtube "' + url.href + '" %}';
            }
            return '<a href="' + escapeHtml(url.href) + '">영상 보기</a>';
        }
        const src = await saveMedia(block, "video", { root, download }, videoTypes, MAX_VIDEO_BYTES, "assets/video/notion");
        return '<video controls playsinline preload="metadata" style="max-width:100%;height:auto" src="' + src + '"></video>';
    };
}

function rasterizeSvg(bytes) {
    return execFileSync("rsvg-convert", ["--format=png", "--width=1920", "--height=1920", "--keep-aspect-ratio"],
        { input: bytes, maxBuffer: MAX_IMAGE_BYTES, timeout: 30000 });
}

function makeImageTransformer({ root = process.cwd(), download = fetch, rasterize = rasterizeSvg } = {}) {
    return async block => {
        if (block.image?.type === "external") return undefined; // Preserve Notion-to-MD's external image conversion.
        const src = await saveMedia(block, "image", { root, download, rasterize }, imageTypes, MAX_IMAGE_BYTES, "assets/img/notion");
        const caption = (block.image.caption || []).map(part => part.plain_text || "").join("");
        const img = '<img loading="lazy" style="max-width:100%;height:auto" alt="' + escapeHtml(caption) + '" src="' + src + '">';
        return caption ? '<figure>' + img + '<figcaption>' + escapeHtml(caption) + '</figcaption></figure>' : img;
    };
}

module.exports = { makeVideoTransformer, makeImageTransformer, MAX_VIDEO_BYTES };
