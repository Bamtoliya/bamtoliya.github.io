// Notion-to-MD 2.x renders table and callout children into their parent Markdown,
// then erroneously treats those same child blocks as nested content.
function removeRenderedTableChildren(blocks) {
    for (const block of blocks) {
        if (block.type === "table" || block.type === "callout") block.children = [];
        else if (block.children?.length) removeRenderedTableChildren(block.children);
    }
    return blocks;
}

// Kramdown skips Markdown parsing inside raw <details> unless markdown="1" is set.
function fixDetailsMarkdown(markdown) {
    const codeBlocks = [];
    const masked = markdown.replace(/```[\s\S]*?```/g, (match) => {
        codeBlocks.push(match);
        return `%%BAMOWL_CODE_BLOCK_${codeBlocks.length - 1}%%`;
    });
    const fixed = masked
        .replace(/<details>/g, '<details markdown="1">')
        .replace(/^[ \t]+(<summary>)/gm, "$1")
        .replace(/^[ \t]+<\/details>/gm, "</details>");
    return fixed.replace(/%%BAMOWL_CODE_BLOCK_(\d+)%%/g, (_, idx) => codeBlocks[Number(idx)]);
}

function postFileName(date, title) {
    // A slash in a title must not become a directory; keep existing safe slugs.
    const slug = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
        .replaceAll(" ", "-");
    return date + "-" + slug + ".md";
}

module.exports = { removeRenderedTableChildren, fixDetailsMarkdown, postFileName };
