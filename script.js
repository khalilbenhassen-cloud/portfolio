(() => {
  const FRAME_COUNT = 111;
  const DAMPING = 10;

  const canvas = document.getElementById('frame-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const header = document.querySelector('.site-header');

  const frames = new Array(FRAME_COUNT).fill(null);

  let width = 0;
  let height = 0;
  let targetFrame = 0;
  let currentFrame = 0;
  let lastRenderedIndex = -1;
  let rafId = null;
  let lastTime = 0;

  function getFrameSrc(index) {
    const num = String(index + 1).padStart(3, '0');
    return `Frames_HQ/frame-${num}.jpg`;
  }

  function getTargetFrameFromScroll() {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) return 0;
    const progress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    return progress * (FRAME_COUNT - 1);
  }

  function findNearestLoadedFrame(index) {
    if (frames[index]) return frames[index];
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      if (index - offset >= 0 && frames[index - offset]) {
        return frames[index - offset];
      }
      if (index + offset < FRAME_COUNT && frames[index + offset]) {
        return frames[index + offset];
      }
    }
    return null;
  }

  function drawImageCover(source) {
    const imgWidth = source.width || source.naturalWidth;
    const imgHeight = source.height || source.naturalHeight;
    if (!imgWidth || !imgHeight || !width || !height) return;

    const scale = Math.max(width / imgWidth, height / imgHeight);
    const drawWidth = imgWidth * scale;
    const drawHeight = imgHeight * scale;
    const dx = (width - drawWidth) * 0.5;
    const dy = (height - drawHeight) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, dx, dy, drawWidth, drawHeight);
  }

  function render(force = false) {
    const frameIndex = Math.min(
      FRAME_COUNT - 1,
      Math.max(0, Math.round(currentFrame))
    );

    if (!force && frameIndex === lastRenderedIndex) return;

    const source = findNearestLoadedFrame(frameIndex);
    if (!source) return;

    drawImageCover(source);
    lastRenderedIndex = frames[frameIndex] ? frameIndex : -1;
  }

  function tick(now) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 1 / 60;
    lastTime = now;

    const diff = targetFrame - currentFrame;
    if (Math.abs(diff) < 0.001) {
      currentFrame = targetFrame;
      render();
      rafId = null;
      lastTime = 0;
      return;
    }

    const ease = 1 - Math.exp(-DAMPING * dt);
    currentFrame += diff * ease;
    render();

    rafId = requestAnimationFrame(tick);
  }

  function scheduleRender() {
    if (rafId === null) {
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function updateHeaderState() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 40);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    targetFrame = getTargetFrameFromScroll();
    render(true);
  }

  function preloadFrames() {
    for (let i = 0; i < FRAME_COUNT; i++) {
      const img = new Image();
      img.decoding = 'async';
      img.src = getFrameSrc(i);

      img.onload = async () => {
        try {
          frames[i] = typeof createImageBitmap === 'function'
            ? await createImageBitmap(img)
            : img;
        } catch {
          frames[i] = img;
        }

        if (i === Math.round(currentFrame) || lastRenderedIndex === -1) {
          render(true);
        }
      };
    }
  }

  window.addEventListener(
    'scroll',
    () => {
      targetFrame = getTargetFrameFromScroll();
      updateHeaderState();
      scheduleRender();
    },
    { passive: true }
  );

  window.addEventListener('resize', resize, { passive: true });

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      targetFrame = getTargetFrameFromScroll();
      scheduleRender();
    });
    ro.observe(document.body);
  }

  // Reveal sections gracefully on scroll
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // Contact modal interactions
  const modal = document.getElementById('contact-modal');
  const openTriggers = document.querySelectorAll('[data-open-contact]');
  const closeTrigger = document.querySelector('[data-close-contact]');
  const form = document.getElementById('contact-form');
  const statusEl = document.getElementById('form-status');

  function openModal() {
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    if (statusEl) statusEl.textContent = '';
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }

  openTriggers.forEach((btn) => btn.addEventListener('click', openModal));
  if (closeTrigger) closeTrigger.addEventListener('click', closeModal);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  if (form) {
    const submitBtn = document.getElementById('contact-submit');
    const submitLabel = submitBtn ? submitBtn.querySelector('.btn-label') : null;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      if (statusEl) {
        statusEl.classList.remove('is-error');
        statusEl.textContent = 'Envoi en cours...';
      }
      if (submitBtn) submitBtn.disabled = true;
      if (submitLabel) submitLabel.textContent = 'Envoi...';

      try {
        const formData = new FormData(form);
        const response = await fetch('https://formsubmit.co/ajax/khalilbenhassen27@gmail.com', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData,
        });

        const data = await response.json().catch(() => ({}));
        const ok = response.ok && (data.success === 'true' || data.success === true || !('success' in data));

        if (!ok) {
          throw new Error(data.message || 'Erreur lors de l’envoi');
        }

        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = 'Merci ! Votre message a bien été envoyé.';
        }
        form.reset();
      } catch {
        if (statusEl) {
          statusEl.classList.add('is-error');
          statusEl.textContent = "Impossible d'envoyer le message pour le moment. Écrivez-moi directement à khalilbenhassen27@gmail.com.";
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = 'Envoyer le message';
      }
    });
  }

  resize();
  updateHeaderState();
  targetFrame = getTargetFrameFromScroll();
  currentFrame = targetFrame;
  preloadFrames();
})();
