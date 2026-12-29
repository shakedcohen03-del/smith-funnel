// Main landing page (/lp, a copy of Niro Levy's /lp): long sales page, every button opens the name+phone popup
// (creates the lead, and the CRM sends Smith's verification message on WhatsApp) -> done page (/lp/video) with the booking calendar (call.js).
// No quiz and no free plan here, those are only on the gift site (/gift, owner 24.12). One page with 2 views.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const lead = {};
  const PHONE = /^(05\d{8}|9725\d{8})$/;
  const digits = s => s.replace(/\D/g, '');

  // Shows the server's answer under the button and gives the button back
  function failed(btn, label, message) {
    btn.classList.remove('is-off'); btn.textContent = label;
    let p = btn.parentElement.querySelector('.form-err');
    if (!p) { p = document.createElement('p'); p.className = 'form-err'; p.setAttribute('role', 'alert'); btn.after(p); }
    p.textContent = message;
  }

  /* ---------- views ---------- */
  // the same page also runs at /join (join.yachadsmith.com, 15.11): no 3-free-months offer, and the CRM is told so
  const BASE = document.body.dataset.base || '/lp';
  const OFFER = document.body.dataset.offer === 'off' ? { no_offer: true } : {};
  // /thanks was the quiz until 24.12, the address still opens
  const VIEWS = { [BASE]: 'sales', [BASE + '/thanks']: 'done', [BASE + '/video']: 'done' };
  const PATHS = { sales: BASE, done: BASE + '/video' };
  let callToken = window.CallCal ? window.CallCal.token : '';
  const search = () => { const q = new URLSearchParams(location.search); if (callToken) q.set('t', callToken); return q.size ? '?' + q : ''; };
  function show(name, push) {
    $$('[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
    const view = $(`[data-view="${name}"]`);
    document.title = view.dataset.title;
    if (push) history.pushState({ view: name }, '', PATHS[name] + (name === 'done' ? search() : location.search));
    window.Proof && window.Proof.render(view);
    window.scrollTo(0, 0);
    if (name === 'done' && window.CallCal) window.CallCal.open(callToken, lead.phone);
  }
  window.addEventListener('popstate', () => show(VIEWS[location.pathname.replace(/\/$/, '')] || 'sales'));

  /* ---------- popup ---------- */
  const modal = $('#lead-modal'), mForm = $('#lp-form'), mSubmit = $('#m-submit');
  function open() {
    modal.hidden = false; document.body.classList.add('modal-open');
    window.Proof && window.Proof.render(modal);
    setTimeout(() => $('#m-name').focus(), 60);
  }
  function close() { modal.hidden = true; document.body.classList.remove('modal-open'); }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-open]')) open();
    else if (e.target.closest('[data-close]') || e.target === modal) close();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
  const mOk = () => $('#m-name').value.trim().length > 1 && PHONE.test(digits($('#m-phone').value)) && $('#m-terms').checked;
  const mSync = () => mSubmit.classList.toggle('is-off', !mOk());
  mForm.addEventListener('input', mSync); mForm.addEventListener('change', mSync);
  $('#m-phone').addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 13); });
  mForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!mOk()) return;
    const label = mSubmit.textContent;
    mSubmit.classList.add('is-off'); mSubmit.textContent = 'רגע...';
    Object.assign(lead, { name: $('#m-name').value.trim(), phone: digits($('#m-phone').value) });
    const ev = window.Px.uuid();
    const r = await window.GiftApi.send({ stage: 'lp', name: lead.name, phone: lead.phone, ...OFFER }, ev);
    if (!r.ok) return failed(mSubmit, label, r.message);
    window.Px.track('Lead', lead, ev);
    mSubmit.textContent = label;
    callToken = r.token || '';
    close();
    show('done', true);
  });

  /* ---------- VSL: no controls, so the length and the time left never show (owner 26.10, like Niro's player) ---------- */
  $$('[data-vsl]').forEach(box => {
    const v = $('video', box), btn = $('.play', box);
    box.addEventListener('click', () => (v.paused ? v.play() : v.pause()));
    box.addEventListener('contextmenu', e => e.preventDefault());
    v.addEventListener('play', () => { btn.hidden = true; });
    v.addEventListener('pause', () => { btn.hidden = false; });
  });

  /* ---------- cookie note (closes for this visit only) ---------- */
  $('#cookie-x').addEventListener('click', () => { $('#cookie').hidden = true; });

  // boot
  show(VIEWS[location.pathname.replace(/\/$/, '')] || 'sales', false);
})();
