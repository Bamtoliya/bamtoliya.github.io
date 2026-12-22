const fs = require("node:fs/promises");
const path = require("node:path");
const fetch = require("node-fetch");

const MAX_VIDEO_BYTES = 95 * 1024 * 1024; // GitHub rejects individual files > 100 MiB.
const extensions = {
    "video/mp4": "mp4",
    "application/mp4": "mp4",
    "video/webm": "webm",
    "video/ogg": "ogv",
    "video/quicktime": "mov",
};
const allowedExtensions = Object.values(extensions);

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
}

function makeVideoTransformer({ root = process.cwd(), download = fetch } = {}) {
    return async block => {
        const { id, video } = block;
        const fail = reason => new Error("Notion video " + id + ": " + reason);
        if (video?.type === "external") {
            const url = new URL(video.external.url);
            if (url.protocol !== "https:" && url.protocol !== "http:") throw fail("invalid external URL");
            const host = url.hostname.toLowerCase();
            if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
                return '{% youtube "' + url.href + '" %}';
            }
            return '<a href="' + escapeHtml(url.href) + '">영상 보기</a>';
        }
        if (video?.type !== "file" || !video.file?.url) throw fail("missing or unsupported video source");
        if (!/^[a-f0-9-]{36}$/i.test(id)) throw fail("invalid block ID");

        // Download signed Notion URLs only during import; never copy them into the public Markdown.
        let url;
        try { url = new URL(video.file.url); } catch { throw fail("invalid file URL"); }
        if (url.protocol !== "https:") throw fail("file URL must be HTTPS");
        let response;
        try {
            response = await download(url.href, { size: MAX_VIDEO_BYTES, timeout: 120000 });
        } catch {
            throw fail("download failed");
        }
        if (!response.ok) throw fail("download returned HTTP " + response.status);
        if (Number(response.headers.get("content-length")) > MAX_VIDEO_BYTES) {
            throw fail("file exceeds 95 MiB; compress it or use YouTube");
        }
        const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const urlExtension = path.extname(url.pathname).slice(1).toLowerCase();
        const extension = extensions[mime] ||
            ((mime === "application/octet-stream" || !mime) && allowedExtensions.includes(urlExtension) ? urlExtension : "");
        if (!extension) throw fail("unsupported video format: " + (mime || "unknown"));

        let bytes;
        try { bytes = await response.buffer(); }
        catch { throw fail("file download failed or exceeded 95 MiB"); }
        if (!bytes.length || bytes.length > MAX_VIDEO_BYTES) throw fail("empty or oversized video");

        const relative = "assets/video/notion/" + id + "." + extension;
        const finalPath = path.join(root, relative);
        await fs.mkdir(path.dirname(finalPath), { recursive: true });
        await fs.writeFile(finalPath, bytes);
        console.log("Saved Notion video " + id + " (" + bytes.length + " bytes)");
        return '<video controls playsinline preload="metadata" style="max-width:100%;height:auto" src="{{ \'' +
            "/" + relative + "' | relative_url }}\"></video>";
    };
}

module.exports = { makeVideoTransformer, MAX_VIDEO_BYTES };
