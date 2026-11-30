// SmithFit accessibility menu, on every gym page (the page itself is built to IS 5568 / WCAG 2.0 AA; this adds user controls).
// Settings live only in memory for the current page view: no browser storage (owner's rule), so they reset on reload.
(() => {
  const root = document.documentElement;
  const ZOOMS = [1, 1.15, 1.3, 1.5];
  const state = { zoom: 0, contrast: false, links: false, font: false, still: false };

  const box = document.createElement('div');
  box.className = 'a11y';
  box.innerHTML = `
    <button class="a11y__btn" type="button" aria-expanded="false" aria-controls="a11yPanel" aria-label="תפריט נגישות" title="תפריט נגישות">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.2" r="2" class="fill"/><path d="M5 8.2l7 1.6 7-1.6M12 9.8v5.2m0 0l-3.4 6M12 15l3.4 6"/></svg>
    </button>
    <div class="a11y__panel" id="a11yPanel" role="dialog" aria-label="תפריט נגישות" hidden>
      <p class="a11y__title">תפריט נגישות</p>
      <div class="a11y__zoom" role="group" aria-label="גודל הטקסט">
        <button type="button" data-zoom="-1" aria-label="הקטנת הטקסט">א-</button>
        <span data-zoom-label aria-live="polite">100%</span>
        <button type="button" data-zoom="1" aria-label="הגדלת הטקסט">א+</button>
      </div>
      <button type="button" data-toggle="contrast" aria-pressed="false">ניגודיות גבוהה</button>
      <button type="button" data-toggle="links" aria-pressed="false">הדגשת קישורים</button>
      <button type="button" data-toggle="font" aria-pressed="false">גופן קריא</button>
      <button type="button" data-toggle="still" aria-pressed="false">עצירת אנימציות</button>
      <button type="button" data-reset>איפוס ההגדרות</button>
      <a href="/gym/accessibility">הצהרת נגישות</a>
    </div>`;
  document.body.appendChild(box);

  const btn = box.querySelector('.a11y__btn');
  const panel = box.querySelector('.a11y__panel');
  const label = box.querySelector('[data-zoom-label]');

  function paint() {
    const z = ZOOMS[state.zoom];
    root.style.setProperty('--a11y-z', String(z));
    root.classList.toggle('a11y-zoomed', z !== 1);
    label.textContent = `${Math.round(z * 100)}%`;
    for (const k of ['contrast', 'links', 'font', 'still']) {
      root.classList.toggle(`a11y-${k}`, state[k]);
      box.querySelector(`[data-toggle="${k}"]`).setAttribute('aria-pressed', String(state[k]));
    }
  }
  const open = (on) => {
    panel.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) panel.querySelector('button').focus();
  };

  btn.addEventListener('click', () => open(panel.hidden));
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.zoom) state.zoom = Math.min(ZOOMS.length - 1, Math.max(0, state.zoom + Number(t.dataset.zoom)));
    if (t.dataset.toggle) state[t.dataset.toggle] = !state[t.dataset.toggle];
    if ('reset' in t.dataset) Object.assign(state, { zoom: 0, contrast: false, links: false, font: false, still: false });
    paint();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); }
  });
  document.addEventListener('click', (e) => { if (!panel.hidden && !box.contains(e.target)) open(false); });

  // skip link: to the main area that is showing now (the gym page has two: home and the thank-you view)
  document.querySelectorAll('.skip').forEach((a) => a.addEventListener('click', (e) => {
    const main = [...document.querySelectorAll('main')].find((m) => !m.hidden);
    if (!main) return;
    e.preventDefault();
    main.focus();
  }));
})();
