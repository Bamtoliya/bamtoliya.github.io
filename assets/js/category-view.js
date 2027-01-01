(() => {
  const root = document.querySelector('.cat-page');
  if (!root) return;

  const format = root.dataset.format || 'default';
  const defaultView = root.dataset.defaultView || 'grid';
  const storageKey = `bamowl:view:${format}`;

  const itemsContainer = document.getElementById('cat-items');
  const cards = itemsContainer ? Array.from(itemsContainer.querySelectorAll('.post-card')) : [];
  const searchInput = document.getElementById('cat-search');
  const countEl = document.getElementById('cat-count');
  const emptyEl = document.getElementById('cat-empty');
  const tagButtons = Array.from(document.querySelectorAll('#cat-tags .tag-chip'));
  const viewButtons = Array.from(root.querySelectorAll('.cat-view-toggle button'));

  let activeTag = '';

  function setView(mode) {
    if (!itemsContainer) return;
    const next = mode === 'list' ? 'list' : 'grid';
    itemsContainer.classList.toggle('is-list', next === 'list');
    itemsContainer.classList.toggle('is-grid', next === 'grid');
    viewButtons.forEach((btn) => {
      const selected = btn.dataset.view === next;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Ignore storage quota/privacy mode errors.
    }
  }

  function applyFilter() {
    const query = (searchInput?.value || '').trim().toLowerCase();
    let visible = 0;

    cards.forEach((card) => {
      const title = card.dataset.title || '';
      const rawTags = card.dataset.tags || '';
      const tags = rawTags ? rawTags.split('||') : [];
      const matchesTag = !activeTag || tags.includes(activeTag);
      const matchesQuery = !query || title.includes(query) || tags.some((t) => t.includes(query));
      const show = matchesTag && matchesQuery;
      card.hidden = !show;
      if (show) visible += 1;
    });

    if (countEl) {
      countEl.textContent = `${visible}개의 글`;
    }
    if (emptyEl) {
      if (cards.length === 0) {
        emptyEl.textContent = '아직 등록된 글이 없습니다.';
        emptyEl.hidden = false;
      } else {
        emptyEl.textContent = '조건에 맞는 글이 없습니다.';
        emptyEl.hidden = visible > 0;
      }
    }
  }

  let initialView = defaultView;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'list' || saved === 'grid') initialView = saved;
  } catch {
    // Use defaultView when storage is unavailable.
  }
  setView(initialView);

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  tagButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag || '';
      activeTag = tag && activeTag === tag ? '' : tag;
      tagButtons.forEach((b) => {
        const isCurrent = (b.dataset.tag || '') === activeTag;
        b.classList.toggle('is-active', isCurrent);
      });
      applyFilter();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', applyFilter);
  }
})();
