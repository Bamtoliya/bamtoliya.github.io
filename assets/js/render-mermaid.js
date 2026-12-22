(async function renderPostDiagrams() {
    const blocks = Array.from(document.querySelectorAll(".article_box pre > code.language-mermaid"));
    if (!blocks.length || !window.mermaid) return;

    const mermaid = window.mermaid;
    mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "dark",
        fontFamily: 'system-ui, "Malgun Gothic", sans-serif',
        flowchart: { useMaxWidth: false }
    });

    for (const [index, code] of blocks.entries()) {
        const source = code.textContent.trim();
        const pre = code.parentElement;
        try {
            const { svg } = await mermaid.render("bamowl-mermaid-" + index, source);
            const diagram = document.createElement("figure");
            diagram.className = "mermaid-diagram";
            diagram.tabIndex = 0;
            diagram.setAttribute("aria-label", "Mermaid flowchart");
            diagram.innerHTML = svg;
            pre.replaceWith(diagram);
        } catch (error) {
            // Keep the original diagram source readable if this one cannot render.
            console.warn("BamOwl: diagram could not render", error);
        }
    }
})();
