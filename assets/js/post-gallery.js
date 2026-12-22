(() => {
  const images = Array.from(document.querySelectorAll('.article_box img'))
    .filter(img => !img.closest('a, button'));
  if (!images.length || typeof HTMLDialogElement === 'undefined') return;

  const dialog = document.createElement('dialog');
  dialog.className = 'post-image-dialog';
  dialog.setAttribute('aria-label', '이미지 확대 보기');
  dialog.innerHTML = '<div class="post-image-toolbar">' +
    '<button type="button" class="gallery-prev" aria-label="이전 이미지">← 이전</button>' +
    '<span class="post-image-counter" aria-live="polite"></span>' +
    '<button type="button" class="gallery-next" aria-label="다음 이미지">다음 →</button>' +
    '<button type="button" class="gallery-zoom" aria-pressed="false">원본 크기</button>' +
    '<button type="button" class="gallery-close" aria-label="이미지 확대 닫기">✕ 닫기</button>' +
    '</div><div class="post-image-stage" tabindex="0" aria-label="확대 이미지"><img alt=""></div>' +
    '<p class="post-image-caption"></p>';
  document.body.append(dialog);

  const stage = dialog.querySelector('.post-image-stage');
  const preview = stage.querySelector('img');
  const caption = dialog.querySelector('.post-image-caption');
  const counter = dialog.querySelector('.post-image-counter');
  const zoom = dialog.querySelector('.gallery-zoom');
  const previous = dialog.querySelector('.gallery-prev');
  const next = dialog.querySelector('.gallery-next');
  let index = 0;
  let opener = null;

  function setZoom(enabled) {
    stage.classList.toggle('is-zoomed', enabled);
    zoom.setAttribute('aria-pressed', String(enabled));
    zoom.textContent = enabled ? '화면 맞춤' : '원본 크기';
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }
  function show(i) {
    index = (i + images.length) % images.length;
    const image = images[index];
    setZoom(false);
    preview.src = image.currentSrc || image.src;
    preview.alt = image.alt || '';
    caption.textContent = image.closest('figure')?.querySelector('figcaption')?.textContent || image.alt || '';
    counter.textContent = (index + 1) + ' / ' + images.length;
    previous.disabled = next.disabled = images.length === 1;
  }
  images.forEach((image, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'post-image-open';
    button.setAttribute('aria-label', '이미지 ' + (i + 1) + ' 확대 보기' + (image.alt ? ': ' + image.alt : ''));
    image.before(button);
    button.append(image);
    button.addEventListener('click', () => {
      opener = button;
      show(i);
      dialog.showModal();
      dialog.querySelector('.gallery-close').focus();
    });
  });
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  zoom.addEventListener('click', () => setZoom(!stage.classList.contains('is-zoomed')));
  dialog.querySelector('.gallery-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { preview.removeAttribute('src'); opener?.focus(); });
  dialog.addEventListener('keydown', event => {
    if (stage.classList.contains('is-zoomed')) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
  });
})();
