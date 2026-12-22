// Notion-to-MD 2.x renders a table's rows into its parent Markdown, then
// erroneously treats those same empty table_row blocks as nested content.
function removeRenderedTableChildren(blocks) {
    for (const block of blocks) {
        if (block.type === "table") block.children = [];
        else if (block.children?.length) removeRenderedTableChildren(block.children);
    }
    return blocks;
}

function postFileName(date, title) {
    // A slash in a title must not become a directory; keep existing safe slugs.
    const slug = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
        .replaceAll(" ", "-");
    return date + "-" + slug + ".md";
}

module.exports = { removeRenderedTableChildren, postFileName };
