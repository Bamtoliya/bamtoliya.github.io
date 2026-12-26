(() => {
  const article = document.querySelector(".post-body .article_box");
  if (!article) return;

  // 1. Top reading progress bar.
  const bar = document.createElement("div");
  bar.className = "reading-progress";
  bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);

  let rafPending = false;
  function updateProgress() {
    rafPending = false;
    const rect = article.getBoundingClientRect();
    const total = article.offsetHeight - window.innerHeight;
    if (total <= 0) {
      bar.style.width = "100%";
      return;
    }
    const scrolled = Math.min(Math.max(-rect.top, 0), total);
    bar.style.width = ((scrolled / total) * 100).toFixed(2) + "%";
  }
  function scheduleProgress() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(updateProgress);
  }
  window.addEventListener("scroll", scheduleProgress, { passive: true });
  window.addEventListener("resize", scheduleProgress, { passive: true });
  updateProgress();

  // 2. Desktop TOC ScrollSpy.
  const tocLinks = Array.from(document.querySelectorAll(".desktop-toc .section-nav a[href^='#']"));
  if (tocLinks.length) {
    const entries = tocLinks
      .map(link => {
        const id = decodeURIComponent(link.getAttribute("href").slice(1));
        const target = document.getElementById(id);
        return target ? { link, target } : null;
      })
      .filter(Boolean);

    let activeLink = null;
    function setActive(link) {
      if (activeLink === link) return;
      if (activeLink) activeLink.classList.remove("is-active");
      activeLink = link;
      if (activeLink) activeLink.classList.add("is-active");
    }

    function syncTocByScroll() {
      const offset = 110;
      let current = entries[0]?.link || null;
      for (const item of entries) {
        if (item.target.getBoundingClientRect().top <= offset) current = item.link;
        else break;
      }
      setActive(current);
    }

    let tocRaf = false;
    window.addEventListener("scroll", () => {
      if (tocRaf) return;
      tocRaf = true;
      window.requestAnimationFrame(() => {
        tocRaf = false;
        syncTocByScroll();
      });
    }, { passive: true });
    syncTocByScroll();
  }

  // 3. Series navigation bar styling (left / center / right flex layout).
  const firstQuote = article.querySelector(":scope > blockquote");
  if (firstQuote) {
    const firstP = firstQuote.querySelector(":scope > p");
    if (firstP && firstP.textContent.includes("🗺️") && firstP.querySelector("a")) {
      const parts = firstP.innerHTML
        .replace(/^\s*🗺️\s*/, "")
        .split(/\s*·\s*/)
        .map(s => s.trim())
        .filter(Boolean);
      if (parts.length >= 2 && parts.length <= 4) {
        firstQuote.classList.add("series-nav-bar");
        const row = document.createElement("div");
        row.className = "series-nav-row";
        parts.forEach((html, idx) => {
          const span = document.createElement("span");
          span.className = "series-nav-item";
          span.innerHTML = idx === 0 && parts.length === 2 ? "🗺️ " + html : html;
          row.append(span);
        });
        firstP.replaceWith(row);
      }
    }
  }

  // 4. Copy button on fenced code blocks (skip Mermaid source blocks).
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    const codeWrappers = article.querySelectorAll("div.highlighter-rouge");
    codeWrappers.forEach(wrapper => {
      if (wrapper.classList.contains("language-mermaid")) return;
      const code = wrapper.querySelector("pre > code");
      if (!code || code.classList.contains("language-mermaid")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "code-copy-btn";
      btn.textContent = "복사";
      btn.setAttribute("aria-label", "코드 복사");
      let timer = null;
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(code.textContent);
          btn.textContent = "복사됨 ✓";
          btn.classList.add("is-copied");
          clearTimeout(timer);
          timer = setTimeout(() => {
            btn.textContent = "복사";
            btn.classList.remove("is-copied");
          }, 1500);
        } catch {
          btn.textContent = "복사 실패";
          clearTimeout(timer);
          timer = setTimeout(() => { btn.textContent = "복사"; }, 1500);
        }
      });
      wrapper.append(btn);
    });
  }

  // 5. Click-to-zoom modal for Mermaid diagrams.
  if (typeof HTMLDialogElement !== "undefined") {
    let dialog = null;
    let stage = null;
    let zoomBtn = null;
    let opener = null;

    function ensureMermaidDialog() {
      if (dialog) return;
      dialog = document.createElement("dialog");
      dialog.className = "post-image-dialog";
      dialog.setAttribute("aria-label", "다이어그램 확대 보기");
      dialog.innerHTML = '<div class="post-image-toolbar">' +
        '<button type="button" class="gallery-zoom" aria-pressed="false">원본 크기</button>' +
        '<button type="button" class="gallery-close" aria-label="다이어그램 확대 닫기">✕ 닫기</button>' +
        '</div><div class="post-image-stage mermaid-dialog-stage" tabindex="0" aria-label="확대 다이어그램"></div>' +
        '<p class="post-image-caption">Mermaid 다이어그램</p>';
      document.body.append(dialog);
      stage = dialog.querySelector(".mermaid-dialog-stage");
      zoomBtn = dialog.querySelector(".gallery-zoom");

      zoomBtn.addEventListener("click", () => {
        const zoomed = !stage.classList.contains("is-zoomed");
        stage.classList.toggle("is-zoomed", zoomed);
        zoomBtn.setAttribute("aria-pressed", String(zoomed));
        zoomBtn.textContent = zoomed ? "화면 맞춤" : "원본 크기";
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
      });
      dialog.querySelector(".gallery-close").addEventListener("click", () => dialog.close());
      dialog.addEventListener("close", () => {
        stage.innerHTML = "";
        opener?.focus();
      });
    }

    function attachMermaidZoom(figure) {
      if (figure.dataset.zoomAttached) return;
      const svg = figure.querySelector("svg");
      if (!svg) return;
      figure.dataset.zoomAttached = "1";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mermaid-zoom-btn";
      btn.textContent = "확대";
      btn.setAttribute("aria-label", "다이어그램 확대 보기");
      btn.addEventListener("click", () => {
        ensureMermaidDialog();
        opener = btn;
        stage.classList.remove("is-zoomed");
        zoomBtn.setAttribute("aria-pressed", "false");
        zoomBtn.textContent = "원본 크기";
        const clone = svg.cloneNode(true);
        clone.style.removeProperty("max-width");
        if (clone.id) clone.id += "-zoom";
        const vb = clone.getAttribute("viewBox");
        if (vb) {
          const parts = vb.trim().split(/\s+/).map(Number);
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            clone.setAttribute("width", String(parts[2]));
            clone.setAttribute("height", String(parts[3]));
          }
        }
        stage.innerHTML = "";
        stage.append(clone);
        dialog.showModal();
        dialog.querySelector(".gallery-close").focus();
      });
      figure.append(btn);
    }

    article.querySelectorAll("figure.mermaid-diagram").forEach(attachMermaidZoom);
    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        m.addedNodes.forEach(node => {
          if (node.nodeType !== 1) return;
          if (node.matches("figure.mermaid-diagram")) attachMermaidZoom(node);
          else node.querySelectorAll?.("figure.mermaid-diagram").forEach(attachMermaidZoom);
        });
      }
    });
    observer.observe(article, { childList: true, subtree: true });
  }
})();
