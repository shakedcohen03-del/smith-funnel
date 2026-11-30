// SmithFit gym page: monthly deals name, menu, gallery, lead popup, thank-you view with the online coaching offer.
// Name and phone from the first form live only in memory (no storage), so a reload of /gym/thanks shows empty fields.
(() => {
  const SUPPORT_EMAIL = 'support@smithfit.company'; // Cloudflare Email Routing forwards it to the owner's inbox
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const mem = { name: '', phone: '' };

  // ---- deals of the month: from the 28th the next month's name shows (the deals stay the same every month)
  const now = new Date();
  const ilDay = +new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'Asia/Jerusalem' }).format(now);
  const ref = new Date(now.getTime() + (ilDay >= 28 ? 5 : 0) * 864e5);
  const month = new Intl.DateTimeFormat('he-IL', { month: 'long', timeZone: 'Asia/Jerusalem' }).format(ref);
  $$('[data-month]').forEach((el) => { el.textContent = month; });
  $$('[data-year]').forEach((el) => { el.textContent = String(now.getFullYear()); });
  $$('[data-support-email]').forEach((el) => { el.href = `mailto:${SUPPORT_EMAIL}`; el.textContent = SUPPORT_EMAIL; });

  // ---- mobile menu
  const menuBtn = $('.menu-btn');
  const nav = $('#nav');
  const closeMenu = () => { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); };
  menuBtn.addEventListener('click', () => {
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  $$('#nav a').forEach((a) => a.addEventListener('click', closeMenu));

  // in-page links also work from the thank-you view
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', () => { if (!$('#home').hidden) return; showHome(false); }));

  // ---- gallery
  const track = $('.gallery__track');
  if (track) {
    const slides = $$('img', track);
    const dots = $('.gallery__dots');
    dots.innerHTML = slides.map(() => '<i></i>').join('');
    const idx = () => Math.round(track.scrollLeft / track.clientWidth);
    const paint = () => { const i = idx(); $$('i', dots).forEach((d, k) => d.classList.toggle('on', k === i)); };
    track.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true });
    $$('.gallery__btn').forEach((b) => b.addEventListener('click', () => {
      const n = slides.length;
      const next = (idx() + Number(b.dataset.dir) + n) % n;
      track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' });
    }));
    paint();
  }

  // ---- tracking from the ad link
  const tracking = (() => {
    const p = new URLSearchParams(location.search);
    const out = {};
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ref']) {
      const v = (p.get(k) || '').trim();
      if (v && !/^\{\{.*\}\}$/.test(v)) out[k] = v.slice(0, 300);
    }
    out.landing_url = (location.origin + location.pathname).slice(0, 300);
    return out;
  })();

  // ---- phone: same rules as the CRM (05X, +972 5X, 00972)
  const mobile = (raw) => {
    let d = String(raw || '').replace(/\D/g, '').replace(/^0{0,2}972/, '972');
    if (d.startsWith('972')) d = '0' + d.slice(3).replace(/^0+/, '');
    return /^05\d{8}$/.test(d) ? d : null;
  };

  const ERRORS = {
    invalid_name: 'נא למלא שם (לפחות 2 אותיות)',
    invalid_phone: 'מספר הטלפון לא תקין. נא לרשום מספר נייד, למשל 050-1234567',
    rate_limited: 'יותר מדי ניסיונות. נסו שוב בעוד דקה',
  };
  const showErr = (form, code) => {
    const box = $('.form__err', form);
    if (!code) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    if (ERRORS[code]) { box.textContent = ERRORS[code]; return; }
    box.textContent = 'משהו השתבש בשליחה. נסו שוב בעוד רגע';
  };

  async function send(form, stage, extra = {}) {
    const name = form.name.value.trim();
    const phone = mobile(form.phone.value);
    $$('.field', form).forEach((f) => { f.classList.remove('bad'); $('input, textarea', f).removeAttribute('aria-invalid'); });
    if (name.length < 2) { form.name.closest('.field').classList.add('bad'); form.name.setAttribute('aria-invalid', 'true'); showErr(form, 'invalid_name'); form.name.focus(); return null; }
    if (!phone) { form.phone.closest('.field').classList.add('bad'); form.phone.setAttribute('aria-invalid', 'true'); showErr(form, 'invalid_phone'); form.phone.focus(); return null; }
    showErr(form, null);
    const btn = $('button[type="submit"]', form);
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'שולח...';
    try {
      const res = await fetch('/api/gym', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stage, name, phone, website: form.website.value, tracking, ...extra }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) return { name, phone };
      showErr(form, res.status === 429 ? 'rate_limited' : body.error || 'failed');
    } catch {
      showErr(form, 'failed');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
    return null;
  }

  // ---- popup
  const modal = $('#leadModal');
  const leadForm = $('#leadForm');
  let lastFocus = null;
  function openModal(msg) {
    lastFocus = document.activeElement;
    if (typeof msg === 'string') leadForm.message.value = msg;
    showErr(leadForm, null);
    modal.hidden = false;
    document.body.classList.add('locked');
    setTimeout(() => leadForm.name.focus({ preventScroll: true }), 60);
  }
  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove('locked');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-open-form]');
    if (opener) { e.preventDefault(); closeMenu(); openModal(opener.dataset.msg || ''); return; }
    if (e.target.closest('[data-close]')) closeModal();
  });
  // keyboard: Esc closes the menu and the popup, Tab stays inside the open popup
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) { closeMenu(); menuBtn.focus(); }
    if (modal.hidden) return;
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.key !== 'Tab') return;
    const items = $$('button, input:not(.hp), textarea, a[href]', modal).filter((el) => !el.disabled && el.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  leadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await send(leadForm, 'gym', { message: leadForm.message.value.trim().slice(0, 600) });
    if (!ok) return;
    mem.name = ok.name;
    mem.phone = ok.phone;
    leadForm.reset();
    closeModal();
    showThanks(true);
  });

  // ---- thank-you view (/gym/thanks)
  const home = $('#home');
  const thanks = $('#thanks');
  const coachForm = $('#coachForm');
  const base = location.pathname.replace(/\/thanks\/?$/, '').replace(/\/$/, '') || '/gym';
  const mobileCta = $('.mobile-cta');

  function showThanks(push) {
    home.hidden = true;
    thanks.hidden = false;
    mobileCta.hidden = true;
    const first = mem.name.split(/\s+/)[0];
    $('[data-thanks-name]').textContent = first ? ` ${first}` : '';
    coachForm.name.value = mem.name;
    coachForm.phone.value = mem.phone;
    if (push) history.pushState({ v: 'thanks' }, '', `${base}/thanks${location.search}`);
    scrollTo({ top: 0, behavior: 'instant' });
    if (push) $('#thanks h1').focus({ preventScroll: true });
    document.title = 'תודה! | SmithFit';
  }
  function showHome(push) {
    thanks.hidden = true;
    home.hidden = false;
    mobileCta.hidden = false;
    if (push) history.pushState({ v: 'home' }, '', `${base}${location.search}`);
    document.title = 'SmithFit | מועדון לאימונים פונקציונליים ברמת גן, הרצל 73';
  }
  $$('[data-home]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showHome(true); scrollTo({ top: 0, behavior: 'instant' }); }));
  addEventListener('popstate', () => (/\/thanks\/?$/.test(location.pathname) ? showThanks(false) : showHome(false)));
  if (/\/thanks\/?$/.test(location.pathname)) showThanks(false);

  coachForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await send(coachForm, 'coaching');
    if (!ok) return;
    coachForm.hidden = true;
    $('#coachDone').hidden = false;
  });

  // ---- mobile sticky CTA hides near the footer and while a form is open
  if ('IntersectionObserver' in window) {
    const seen = new Set();
    const io = new IntersectionObserver((ents) => {
      ents.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target)));
      mobileCta.classList.toggle('away', seen.size > 0);
    });
    io.observe($('.foot'));
    io.observe($('.hero__ctas'));
  }
})();
