// SmithFit gym page: monthly deals name, menu, gallery, lead popup, booking calendar (/gym/book), thank-you view with
// the online coaching offer.
// Name and phone from the first form live only in memory (no storage), so a reload of /gym/thanks shows empty fields.
(() => {
  const SUPPORT_EMAIL = 'support@smithfit.company'; // Cloudflare Email Routing forwards it to the owner's inbox
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const mem = { name: '', phone: '', visit: '', kind: '' };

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
    invalid_slot: 'השעה הזו התמלאה או נסגרה. נא לבחור שעה אחרת',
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
      if (body.error === 'invalid_slot') {
        // the hour is released, so the step with the form closes: the message moves up, next to the days
        pick.hour = null;
        await loadSlots();
        paintDays();
        const box = $('#bookTaken');
        box.textContent = ERRORS.invalid_slot;
        box.hidden = false;
        box.scrollIntoView({ block: 'center' });
      }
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
    const booker = e.target.closest('[data-open-book]');
    if (booker) { e.preventDefault(); closeMenu(); pick.kind = booker.dataset.openBook || null; showBook(true); return; }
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
    mem.visit = '';
    leadForm.reset();
    closeModal();
    showThanks(true);
  });

  // ---- thank-you view (/gym/thanks)
  const home = $('#home');
  const thanks = $('#thanks');
  const coachForm = $('#coachForm');
  const base = location.pathname.replace(/\/(thanks|book)\/?$/, '').replace(/\/$/, '') || '/gym';
  const mobileCta = $('.mobile-cta');

  const book = $('#book');
  const show = (view) => { for (const v of [home, book, thanks]) v.hidden = v !== view; mobileCta.hidden = view !== home; };

  function showBook(push) {
    show(book);
    // gym.smithfit.company/members, the link the team sends to members, opens with the membership already chosen
    const asked = new URLSearchParams(location.search).get('kind');
    if (!pick.kind && (asked === 'member' || asked === 'single')) pick.kind = asked;
    paintDays();
    loadSlots();
    if (push) history.pushState({ v: 'book' }, '', `${base}/book${location.search}`);
    scrollTo({ top: 0, behavior: 'instant' });
    if (push) $('#book h1').focus({ preventScroll: true });
    document.title = 'קביעת אימון | SmithFit';
  }
  function showThanks(push) {
    show(thanks);
    $('#visitDone').hidden = !mem.visit;
    $('[data-visit-when]').textContent = mem.visit;
    $('[data-visit-single]').hidden = mem.kind === 'member'; // members filled the health form when they joined
    $('[data-thanks-lead]').textContent = mem.visit ? 'האימון שלך נקבע. האישור נשלח אליך בוואטסאפ' : 'קיבלנו את פנייתך, נחזור אליך בהקדם עם כל המידע';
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
    show(home);
    if (push) history.pushState({ v: 'home' }, '', `${base}${location.search}`);
    document.title = 'SmithFit | מועדון לאימונים פונקציונליים ברמת גן, הרצל 73';
  }
  $$('[data-home]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showHome(true); scrollTo({ top: 0, behavior: 'instant' }); }));

  // ---- booking calendar (/gym/book): members and single trainings book ahead (wartime, 2.1.2027). The free and full hours come
  // from the CRM, where the team closes hours and sets the places. Without its answer: every opening hour, the last one an hour
  // before closing, and the CRM refuses a full one. Same hours in src/lib/gym-visits-spec.ts and in the gym bot's prompt.
  const OPEN = [[6, 20], [6, 20], [6, 20], [6, 20], [6, 20], [7, 19], [9, 13]]; // first and last start hour, Sunday first
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const bookForm = $('#bookForm');
  const pick = { kind: null, day: null, hour: null };
  let live = null; // Map ymd -> { free, full }
  async function loadSlots() {
    try {
      const res = await fetch('/api/gym', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok || !body.days) return;
      live = new Map(body.days.map((d) => [d.ymd, d]));
      if (!book.hidden) paintDays();
    } catch { /* the fallback hours stay */ }
  }
  setInterval(() => { if (!book.hidden && !document.hidden) loadSlots(); }, 60_000);
  const hh = (h) => `${String(h).padStart(2, '0')}:00`;
  // the next 14 days in Israel, whatever the visitor's own time zone is
  function nextDays() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, +x.value]));
    const minNow = p.hour * 60 + p.minute;
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.UTC(p.year, p.month - 1, p.day + i));
      const [from, to] = OPEN[d.getUTCDay()];
      const hours = [];
      const ymd = d.toISOString().slice(0, 10), real = live?.get(ymd);
      for (let h = from; h <= to; h++) if ((i || h * 60 >= minNow + 30) && (!real || real.free.includes(h))) hours.push(h);
      const full = (real?.full || []).filter((h) => i || h * 60 >= minNow + 30);
      return { ymd, dow: d.getUTCDay(), date: d.getUTCDate(), month: d.getUTCMonth(), hours, full };
    });
  }
  const dayName = (d) => `יום ${DAYS[d.dow]} ${d.date}.${d.month + 1}`;
  function paintDays() {
    const days = nextDays();
    $$('[data-kind]', bookForm).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === pick.kind)));
    $('#bookDay').hidden = !pick.kind;
    $('#bookMember').hidden = pick.kind !== 'member';
    if (pick.day) pick.day = days.find((d) => d.ymd === pick.day.ymd && d.hours.length) || null;
    if (pick.day && !pick.day.hours.includes(pick.hour)) pick.hour = null; // filled up while the page was open
    $('[data-book-month]').textContent = [...new Set(days.map((d) => MONTHS[d.month]))].join(' / ');
    $('#bookDays').innerHTML = DAYS.map((d) => `<span class="cal__name" aria-hidden="true">${d === 'שבת' ? 'ש' : d === 'שישי' ? 'ו' : 'אבגדה'[DAYS.indexOf(d)]}'</span>`).join('')
      + '<i></i>'.repeat(days[0].dow)
      + days.map((d, i) => `<button class="slot slot--day" type="button" data-day="${i}" aria-label="${dayName(d)}${d.hours.length ? '' : ', אין מקום'}" aria-pressed="${pick.day?.ymd === d.ymd}"${d.hours.length ? '' : ' disabled'}>${d.date}${i ? '' : '<small>היום</small>'}</button>`).join('');
    $$('[data-day]', bookForm).forEach((b) => b.addEventListener('click', () => {
      pick.day = days[+b.dataset.day];
      if (!pick.day.hours.includes(pick.hour)) pick.hour = null;
      paintDays();
      $(`[data-day="${b.dataset.day}"]`, bookForm).focus({ preventScroll: true });
      reveal($('#bookHours'));
    }));
    paintHours();
  }
  $$('[data-kind]', bookForm).forEach((b) => b.addEventListener('click', () => { pick.kind = b.dataset.kind; paintDays(); reveal($('#bookDay')); }));
  function paintHours() {
    const d = pick.day;
    $('#bookHours').hidden = !d || !pick.kind;
    $('#bookDetails').hidden = !d || !pick.kind || pick.hour === null;
    $('button[type="submit"]', bookForm).textContent = d && pick.hour !== null ? `לקבוע ל${dayName(d)} בשעה ${hh(pick.hour)}` : 'לקבוע את האימון';
    if (!d) return;
    $('[data-book-day]').textContent = dayName(d);
    const parts = [['בוקר', 0, 11], ['צהריים', 12, 16], ['ערב', 17, 23]].map(([t, a, b]) => [t, [...d.hours, ...d.full].filter((h) => h >= a && h <= b).sort((x, y) => x - y)]).filter(([, l]) => l.length);
    $('#bookSlots').innerHTML = parts.map(([t, l]) => `<div class="hours"><span class="hours__part">${t}</span><div class="hours__list">${l.map((h) => `<button class="slot" type="button" data-hour="${h}" aria-pressed="${pick.hour === h}"${d.hours.includes(h) ? '' : ` disabled aria-label="${hh(h)}, אין מקום"`}>${hh(h)}</button>`).join('')}</div></div>`).join('');
    $('#bookFull').hidden = !d.full.length;
    $$('[data-hour]', bookForm).forEach((b) => b.addEventListener('click', () => {
      pick.hour = +b.dataset.hour;
      $('#bookTaken').hidden = true;
      showErr(bookForm, null);
      paintHours();
      $(`[data-hour="${pick.hour}"]`, bookForm).focus({ preventScroll: true });
      reveal($('#bookDetails'));
    }));
  }
  // the next step scrolls into view only when it is not already on screen
  const reveal = (el) => { const r = el.getBoundingClientRect(); if (r.bottom > innerHeight) scrollBy({ top: Math.min(r.bottom - innerHeight + 16, r.top - 90) }); };

  bookForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pick.kind || !pick.day || pick.hour === null) return;
    const kind = pick.kind;
    const label = `${dayName(pick.day)} בשעה ${hh(pick.hour)}`;
    const ok = await send(bookForm, 'gym', { kind, visit_date: pick.day.ymd, visit_time: hh(pick.hour) });
    if (!ok) return;
    Object.assign(mem, ok, { visit: label, kind });
    Object.assign(pick, { kind: null, day: null, hour: null });
    bookForm.reset();
    showThanks(true);
  });

  const route = () => (/\/thanks\/?$/.test(location.pathname) ? showThanks(false) : /\/book\/?$/.test(location.pathname) ? showBook(false) : showHome(false));
  addEventListener('popstate', route);
  if (/\/(thanks|book)\/?$/.test(location.pathname)) route();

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
