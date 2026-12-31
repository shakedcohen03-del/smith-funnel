// The landing page kit of Smith. One line in a page, on any domain:
//   <script src="https://www.yachadsmith.com/kit/v1.js" data-page="PAGE" defer></script>
// and it switches on whatever the page marks:
//   <form data-smith-lead>         a lead form. Fields name and phone; every other field is written in the lead's notes
//   <div data-smith-calendar>      the free times of the coming two weeks, read live, and booking one of them
//   <a data-smith-call>            the phone number that is active right now, with [data-smith-number] and [data-smith-hours]
// ?preview=KEY (a draft) or data-test on the script: everything works and nothing is saved. ?t=TOKEN: the calendar of someone who already left details.
// A thank-you page after another form (Rav Messer: "the form details pass with GET to the next page"): name, phone and email arrive in the
// address of the one who registered, fill the calendar, and leave the address right away. Nothing is stored and nobody is looked up.
// Everything goes to /api/kit of the site this file came from, and only there.
(function () {
  if (window.SmithKit) return;
  const me = document.currentScript || document.querySelector('script[src*="/kit/v1.js"]');
  if (!me) return;
  const BASE = new URL(me.src, location.href).origin;
  const query = new URLSearchParams(location.search);
  const local = location.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0|192\.168\.)/.test(location.hostname);
  const page = (me.dataset.page || '').trim().toLowerCase().slice(0, 40);
  const preview = /^[a-f0-9]{12}$/.test(query.get('preview') || '') ? query.get('preview') : '';
  const test = me.hasAttribute('data-test') || local;
  const quiet = !!preview || test;
  const PRIVACY = 'https://www.yachadsmith.com/privacy';
  const TOKEN = /^[a-z0-9]{10}$/;

  /* the details that the previous form put in the address of this visitor (owner 31.12). Only the address of this browser is read,
     so two people who register in the same second each get their own */
  const AD = /^(utm_[a-z]+|fbclid|gclid|ttclid|ref|t|preview)$/;
  const mobile = (v, tel) => {
    if (!/^[\d\s+().-]{9,20}$/.test(v)) return '';
    const d = v.replace(/\D/g, '').replace(/^0{0,2}972/, '0').replace(/^0+/, '0');
    return /^05\d{8}$/.test(d) ? d : tel && /^5\d{8}$/.test(d) ? '0' + d : ''; // nine digits can also be an ID number
  };
  function arrive() {
    const got = { name: '', phone: '', email: '' }, first = [], last = [], whole = [];
    query.forEach((raw, key) => {
      const v = raw.replace(/\s+/g, ' ').trim();
      if (!v || AD.test(key)) return;
      const tel = mobile(v, /phone|tel|mobile|cell|sms|טלפון|נייד/i.test(key));
      if (!got.phone && tel) got.phone = tel;
      else if (!got.email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) got.email = v.slice(0, 120);
      else if (/name|fname|lname|שם/i.test(key) && !/user|form|page|list|file|site|company|business|campaign|adset|\bad/i.test(key) && /\p{L}{2}/u.test(v) && !/[\d@/<>{}]/.test(v))
        (/last|lname|family|משפחה/i.test(key) ? last : /first|fname|פרטי/i.test(key) ? first : whole).push(v);
    });
    got.name = (whole[0] || [first[0], last[0]].filter(Boolean).join(' ')).slice(0, 80);
    if (!got.name && !got.phone && !got.email) return got;
    const keep = new URLSearchParams();
    query.forEach((v, k) => { if (AD.test(k)) keep.append(k, v); });
    try { history.replaceState(history.state, '', location.pathname + (keep.size ? '?' + keep : '') + location.hash); } catch { /* a page opened as a file */ }
    return got;
  }
  const guest = arrive();
  // closed = the details were saved but no call is booked from the page (under 18)
  const s = { closed: false, token: TOKEN.test(query.get('t') || '') ? query.get('t') : '', phone: '', pending: null };
  const fire = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(16) + Math.random().toString(16).slice(2));

  /* where the visitor came from */
  const tracking = {};
  query.forEach((v, k) => { if (/^(utm_[a-z]+|fbclid|ttclid|ref)$/.test(k)) tracking[k] = v.slice(0, 300); });
  let from = '';
  try { from = new URL(document.referrer).hostname; } catch { /* opened directly */ }
  if (from && from !== location.hostname) tracking.referrer = from;
  tracking.page = location.hostname + location.pathname.replace(/^\/page\/?$/, '').replace(/\/$/, '');
  const ttp = () => { const c = document.cookie.split('; ').find((x) => x.startsWith('_ttp=')); return c ? decodeURIComponent(c.slice(5)).slice(0, 300) : ''; };

  /* the server */
  const ERRORS = {
    invalid_name: 'צריך למלא שם.', invalid_phone: 'מספר הטלפון לא תקין. צריך נייד ישראלי.', rate_limited: 'יותר מדי ניסיונות. אפשר לנסות שוב בעוד דקה.',
    offline: 'אין חיבור לאינטרנט כרגע. אפשר לנסות שוב בעוד רגע.',
  };
  const messageOf = (code) => ERRORS[code] || 'משהו השתבש בשליחה. אפשר לנסות שוב בעוד רגע.';
  async function api(stage, payload) {
    try {
      // text/plain keeps the browser from asking permission first, so it also works inside page builders
      const r = await fetch(BASE + '/api/kit', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ ...payload, stage, page, ...(preview ? { preview } : {}), ...(test ? { test: true } : {}) }) });
      const j = await r.json().catch(() => ({}));
      return r.ok && j.ok ? j : { ok: false, error: j.error || 'upstream_unavailable', days: j.days };
    } catch { return { ok: false, error: 'offline' }; }
  }

  /* Meta and TikTok pixels: PageView on load, Lead after the lead was saved. Off in a test, and with data-pixels="off" */
  const META = '1368937164234363', TIKTOK = 'DC6R56JC77U0CTGD1IG0', pixels = !quiet && me.dataset.pixels !== 'off';
  function loadPixels() {
    if (!window.fbq) {
      const n = (window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); });
      if (!window._fbq) window._fbq = n;
      n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []; n.disablePushState = true;
      const el = document.createElement('script');
      el.async = true; el.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(el);
    }
    window.fbq('set', 'autoConfig', false, META);
    window.fbq('init', META);
    window.fbq('trackSingle', META, 'PageView');
    if (window.ttq) return;
    const q = (window.ttq = []), methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
    window.TiktokAnalyticsObject = 'ttq';
    q.methods = methods;
    q.setAndDefer = (t, e) => { t[e] = function () { t.push([e].concat([].slice.call(arguments))); }; };
    methods.forEach((m) => q.setAndDefer(q, m));
    q.instance = (id) => { const e = q._i[id] || []; methods.forEach((m) => q.setAndDefer(e, m)); return e; };
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    q._i = { [TIKTOK]: [] }; q._i[TIKTOK]._u = url; q._t = { [TIKTOK]: +new Date() }; q._o = { [TIKTOK]: {} };
    const el = document.createElement('script');
    el.async = true; el.src = `${url}?sdkid=${TIKTOK}&lib=ttq`;
    document.head.appendChild(el);
    q.page();
  }
  const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function trackLead(user, eventID) {
    if (!pixels) return;
    const digits = '972' + String(user.phone).replace(/\D/g, '').replace(/^0{0,2}972/, '').replace(/^0+/, ''), email = String(user.email || '').trim().toLowerCase();
    if (window.fbq) {
      const [fn, ...rest] = String(user.name).trim().toLowerCase().split(/\s+/);
      window.fbq('init', META, { country: 'il', ph: digits, fn, ...(rest.length ? { ln: rest.join(' ') } : {}), ...(email ? { em: email } : {}) });
      window.fbq('trackSingle', META, 'Lead', {}, { eventID });
    }
    if (window.ttq) {
      try { window.ttq.identify({ phone_number: await sha256('+' + digits), ...(email ? { email: await sha256(email) } : {}) }); } catch { /* no matching, the event still goes */ }
      window.ttq.track('Lead', {}, { event_id: eventID });
    }
  }

  async function lead(d) {
    const eventID = uuid(), t = { ...tracking, lead_event_id: eventID, ...(ttp() ? { ttp: ttp() } : {}) };
    const r = await api('lead', { name: d.name, phone: d.phone, email: d.email, age: d.age, message: d.message, consent: d.consent, answers: d.answers, website: d.website || '', tracking: t });
    if (!r.ok) return { ok: false, error: r.error, message: messageOf(r.error) };
    s.token = r.token || ''; s.phone = d.phone; s.closed = !r.token && !quiet;
    if (!d.passed) trackLead(d, eventID); // passed = already counted where the form was filled
    fire('smith:lead', { page, test: quiet });
    return { ok: true, token: s.token };
  }

  /* the look. Everything of the kit starts with sk-, and the page sets the colours with --smith-* */
  const CSS = `
[data-smith-call][hidden],[data-smith-hours][hidden],[data-smith-done][hidden],[data-smith-error][hidden],[data-smith-calendar][hidden],form[data-smith-lead][hidden]{display:none!important}
.sk-trap{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.sk{--a:var(--smith-accent,#d3b038);--on:var(--smith-on-accent,#021c42);--c:var(--smith-card,#fff);--t:var(--smith-text,#0b1a33);--r:var(--smith-radius,14px);--l:color-mix(in srgb,var(--t) 20%,transparent);direction:rtl;text-align:right;color:var(--t);font:inherit;line-height:1.45}
.sk *{box-sizing:border-box}
.sk-card{display:grid;gap:14px;padding:18px;border-radius:calc(var(--r) + 6px);background:var(--c)}
:where(.sk) p{margin:0}.sk-h{font-size:22px;font-weight:800;line-height:1.2}.sk-k{font-size:17px;font-weight:700}.sk-s{font-size:15px;opacity:.8}
/* :where keeps these below the classes that follow */
:where(.sk) button,:where(.sk) input{font:inherit;color:inherit}
:where(.sk) button{cursor:pointer;touch-action:manipulation}
.sk-weeks{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:var(--r);background:color-mix(in srgb,var(--t) 7%,transparent)}
.sk-weeks button{min-height:52px;padding:4px;border:0;border-radius:calc(var(--r) - 4px);background:none;font-size:16px;font-weight:700}
.sk-weeks button[aria-pressed=true]{background:var(--c);box-shadow:0 1px 4px rgba(0,0,0,.2)}
.sk-days,.sk-times{display:grid;gap:8px;grid-template-columns:repeat(3,1fr)}.sk-times{grid-template-columns:repeat(4,1fr)}
.sk-slot{display:grid;place-content:center;justify-items:center;min-height:48px;padding:4px 2px;border:1px solid var(--l);border-radius:var(--r);background:none;font-size:17px;font-weight:700;line-height:1.2;font-variant-numeric:tabular-nums}
.sk-days .sk-slot{min-height:58px}
.sk small{display:block;font-size:14px;font-weight:500;opacity:.8}
.sk-slot[aria-pressed=true]{border-color:var(--a);background:var(--a);color:var(--on)}
.sk button[disabled]{opacity:.4;cursor:not-allowed}
.sk-go{min-height:54px;padding:10px 16px;border:0;border-radius:var(--r);background:var(--a);color:var(--on);font-size:19px;font-weight:800;line-height:1.2}
.sk-go.sk-on{position:sticky;bottom:calc(12px + var(--sk-bar,0px) + env(safe-area-inset-bottom,0px));z-index:2;box-shadow:0 0 0 6px var(--c)}
.sk-who{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;font-size:17px}.sk-who .sk-link{padding:0}
.sk-link{min-height:44px;border:0;background:none;text-decoration:underline;text-underline-offset:4px;font-size:16px}
.sk-field{display:grid;gap:5px;font-size:16px;font-weight:600}
.sk-field input{width:100%;min-height:50px;padding:10px 12px;border:1px solid var(--l);border-radius:var(--r);background:transparent;font-size:17px;font-weight:500}
.sk-err{font-size:16px;font-weight:700;color:var(--smith-error,#b3261e)}
.sk a{color:inherit}
.sk :focus-visible{outline:2px solid var(--a);outline-offset:2px}
.sk-ok{justify-items:center;text-align:center}
.sk-test{position:fixed;inset-inline:0;bottom:0;z-index:2147483000;padding:8px 12px;background:#111;color:#fff;font:600 14px/1.4 system-ui,sans-serif;text-align:center;direction:rtl;pointer-events:none}`;

  const h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'on') el.addEventListener('click', v); else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
    return el;
  };

  /* days and hours are Israel's, wherever the visitor is */
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const ahead = (ymd) => Math.round((Date.parse(ymd) - Date.parse(today())) / 864e5);
  const date = (ymd) => `${+ymd.slice(8)}.${+ymd.slice(5, 7)}`;
  const short = (ymd) => ['היום', 'מחר'][ahead(ymd)] || 'יום ' + DAYS[new Date(ymd + 'T12:00:00Z').getUTCDay()];
  const full = (ymd, time) => `${short(ymd)} (${date(ymd)}) בשעה ${time}`;

  /* the calendar */
  const calendars = [];
  function calendar(root) {
    const c = { days: [], day: '', time: '', booked: null, note: '', busy: false, name: guest.name, phone: guest.phone, ready: guest.name.length > 1 && !!guest.phone };
    // someone who left details books right away. In a page without a form the calendar asks for name and phone itself
    const known = () => !!s.token || (quiet && c.known);
    const hasForm = () => !!document.querySelector('form[data-smith-lead]');
    const choose = (ymd) => { const d = c.days.find((x) => x.ymd === ymd && x.times.length) || c.days.find((x) => x.times.length); c.day = d ? d.ymd : ''; c.time = ''; };
    const week = (i) => c.days.filter((d) => Math.floor(ahead(d.ymd) / 7) === i);

    function paint(focus) {
      root.hidden = false;
      root.replaceChildren(h('div', { class: 'sk' }, c.booked ? doneCard() : pickCard()));
      if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
    }
    const doneCard = () => h('div', { class: 'sk-card sk-ok', role: 'status' },
      h('p', { class: 'sk-h' }, 'השיחה נקבעה'), h('p', { class: 'sk-h' }, full(c.booked.ymd, c.booked.time)),
      h('p', {}, "סמית' או מישהו מהצוות יתקשר אליך, לשיחה קצרה של 10 דקות. נשלח לך תזכורת בוואטסאפ לפני."),
      h('p', {}, h('b', {}, 'השיחה היא חד פעמית, אז חשוב לענות: במקום שקט, ולא בנסיעה.')),
      h('button', { class: 'sk-link', type: 'button', on: again }, 'לשנות את השעה'));
    function pickCard() {
      const at = Math.floor(ahead(c.day) / 7), day = c.days.find((d) => d.ymd === c.day);
      const passed = !known() && !hasForm() && c.ready, ask = !known() && !hasForm() && !passed;
      const field = (key, label, extra) => { const i = h('input', { name: key, value: c[key], ...extra }); i.addEventListener('input', () => { c[key] = i.value; }); return h('label', { class: 'sk-field' }, label, i); };
      return h('div', { class: 'sk-card' },
        h('p', { class: 'sk-h' }, root.dataset.title || 'מתי נוח לך שנתקשר?'),
        h('p', { class: 'sk-s' }, "שיחת טלפון קצרה של 10 דקות, עם סמית' או מישהו מהצוות. בלי עלות."),
        h('p', { class: 'sk-k' }, 'באיזה יום?'),
        h('div', { class: 'sk-weeks', role: 'group', 'aria-label': 'שבוע' }, ['השבוע הקרוב', 'השבוע הבא'].map((name, i) => {
          const w = week(i), first = w.find((d) => d.times.length);
          return h('button', { type: 'button', 'data-w': i, 'aria-pressed': String(i === at), disabled: !first, on: () => { choose(first.ymd); paint(`[data-w="${i}"]`); } }, name, w.length ? h('small', {}, `${date(w[0].ymd)} עד ${date(w[w.length - 1].ymd)}`) : '');
        })),
        h('div', { class: 'sk-days', role: 'group', 'aria-label': 'יום' }, week(at).map((d) => h('button', { class: 'sk-slot', type: 'button', 'data-d': d.ymd, 'aria-pressed': String(d.ymd === c.day), disabled: !d.times.length, on: () => { choose(d.ymd); c.note = ''; paint(`[data-d="${d.ymd}"]`); } }, short(d.ymd), h('small', {}, d.times.length ? date(d.ymd) : 'מלא')))),
        h('p', { class: 'sk-k' }, 'באיזו שעה?'),
        h('div', { class: 'sk-times', role: 'group', 'aria-label': 'שעה' }, day.times.map((t) => h('button', { class: 'sk-slot', type: 'button', 'data-h': t, 'aria-pressed': String(t === c.time), on: () => { c.time = t; c.note = ''; paint(`[data-h="${t}"]`); } }, t))),
        ask ? [field('name', 'שם', { autocomplete: 'name', maxlength: 80 }), field('phone', 'טלפון', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', maxlength: 20 })] : [],
        passed ? h('p', { class: 'sk-who' }, 'קובעים עבור: ', h('b', {}, c.name), ' · ', h('bdi', { dir: 'ltr' }, `${c.phone.slice(0, 3)}-${c.phone.slice(3)}`), h('button', { class: 'sk-link', type: 'button', on: () => { c.ready = false; paint('[name="name"]'); } }, 'לשנות')) : '',
        h('p', { class: 'sk-err', role: 'alert', hidden: !c.note }, c.note),
        h('button', { class: `sk-go${c.time && !ask ? ' sk-on' : ''}`, type: 'button', disabled: !c.time || c.busy, on: go }, c.busy ? 'רגע...' : c.time ? `לקבוע ל${full(c.day, c.time)}` : 'לקבוע את השיחה'),
        ask || passed ? h('p', { class: 'sk-s' }, 'בלחיצה על הכפתור מאשרים את ', h('a', { href: PRIVACY, target: '_blank', rel: 'noopener' }, 'מדיניות הפרטיות'), '.') : '',
        known() && !quiet ? h('p', { class: 'sk-s' }, 'אין שעה שמתאימה? שלחנו לך הודעה בוואטסאפ, ואפשר לענות עליה ולתאם שם.') : '');
    }
    const say = (note) => { c.busy = false; c.note = note; paint(); };

    async function go() {
      if (c.busy || !c.time) return;
      if (!known() && hasForm()) {
        // the form comes after the choice: the hour is booked together with the lead
        s.pending = { date: c.day, time: c.time };
        c.note = `נבחר ${full(c.day, c.time)}. נשאר למלא את הפרטים, ואז השיחה נקבעת.`;
        paint();
        const form = document.querySelector('form[data-smith-lead]');
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return form.querySelector('[name="name"]')?.focus({ preventScroll: true });
      }
      c.busy = true; c.note = ''; paint();
      if (!known()) {
        const r = await lead({ name: c.name, phone: c.phone, answers: [], ...(guest.phone && mobile(c.phone) === guest.phone ? { email: guest.email, passed: true } : {}) });
        if (!r.ok) { if (/^invalid_/.test(r.error)) c.ready = false; return say(r.message); }
        if (s.closed) return void (root.hidden = true);
        c.known = true;
      }
      return book(c.day, c.time);
    }
    async function book(ymd, time) {
      c.busy = true;
      const r = await api('book', { token: s.token, date: ymd, time });
      c.busy = false; s.pending = null;
      if (r.ok && r.booked) { c.booked = r.booked; c.note = ''; paint(); fire('smith:booked', { ...r.booked, page, test: quiet }); return root.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      if (r.error === 'slot_taken' && r.days) { c.days = r.days; choose(ymd); return c.day ? say('השעה הזו נתפסה ממש עכשיו. אלה השעות שנשארו:') : void (root.hidden = true); }
      // under 18, or already a client: no call is booked here
      if (r.error === 'invalid_token') return void (root.hidden = true);
      say('השיחה לא נקבעה. אפשר לנסות שוב בעוד רגע.');
    }
    async function again() {
      const r = await api('slots', { token: s.token });
      if (!r.ok) return;
      c.days = r.days; c.booked = null; choose(c.day);
      if (c.day) paint();
    }
    async function open() {
      if (s.closed) { root.hidden = true; return; }
      if (quiet && s.phone) c.known = true;
      const r = await api('slots', { token: s.token });
      if (!r.ok) { root.hidden = true; return; }
      c.days = r.days; c.booked = r.booked; choose();
      if (s.pending && known() && !c.booked) { c.day = s.pending.date; c.time = s.pending.time; return book(c.day, c.time); }
      if (c.booked || c.day) paint(); else root.hidden = true;
    }
    /* the free times are read again while the calendar is on the screen: an hour that someone else took disappears by itself.
       The visitor's choice stays, unless it is the hour that was taken */
    async function refresh() {
      if (root.hidden || c.booked || c.busy || !c.day) return;
      const was = JSON.stringify(c.days), r = await api('slots', { token: s.token });
      if (!r.ok || !Array.isArray(r.days) || root.hidden || c.booked || c.busy || JSON.stringify(r.days) === was) return;
      const { day, time } = c, el = document.activeElement, mine = root.contains(el);
      if (mine && el.name) return; // in the middle of typing name or phone: next round, and the booking checks again anyway
      c.days = r.days; choose(day);
      if (!c.day) return void (root.hidden = true);
      if (time && c.day === day && c.days.find((d) => d.ymd === day).times.includes(time)) c.time = time;
      else if (time) c.note = 'השעה שבחרת נתפסה ממש עכשיו. אלה השעות שנשארו:';
      const at = mine && ['data-h', 'data-d', 'data-w'].find((k) => el.hasAttribute(k));
      paint(at ? `[${at}="${el.getAttribute(at)}"]` : '');
    }
    root.hidden = true;
    return { open, refresh, wait: () => !s.token && hasForm() && root.dataset.open !== 'now' };
  }

  /* the form */
  const clean = (el) => { const c = el.cloneNode(true); c.querySelectorAll('input,select,textarea,button,script,style').forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, ' ').replace(/[\s*:]+$/, '').trim(); };
  const labelOf = (el) => (el.labels && el.labels[0] ? clean(el.labels[0]) : '') || el.getAttribute('aria-label') || el.placeholder || el.name || '';
  function questionOf(el, group) {
    if (el.dataset.q) return el.dataset.q;
    const box = el.closest('fieldset,[data-q]');
    if (box && box.dataset.q) return box.dataset.q;
    const legend = box && box.querySelector('legend');
    return legend && group ? clean(legend) : group ? el.name : labelOf(el);
  }
  const OWN = new Set(['name', 'phone', 'email', 'age', 'message', 'consent', 'terms', 'website']);
  function read(form) {
    const out = { answers: [], website: '' }, rows = new Map(), els = [...form.elements].filter((el) => el.name && !el.disabled && !/^(submit|button|reset|file|password|image)$/.test(el.type) && el.tagName !== 'FIELDSET');
    for (const el of els) {
      const box = el.type === 'checkbox' || el.type === 'radio';
      if (box && !el.checked) continue;
      if (el.name === 'consent') { out.consent = el.dataset.q || labelOf(el); continue; }
      if (el.name === 'terms') continue;
      const alone = el.type === 'checkbox' && els.filter((x) => x.name === el.name).length === 1;
      const value = alone && el.value === 'on' ? 'כן' : box ? (el.value !== 'on' ? el.value : labelOf(el)) : el.tagName === 'SELECT' ? [...el.selectedOptions].filter((o) => o.value !== '').map((o) => o.text.trim()).join(', ') : el.value.trim();
      if (!value) continue;
      if (OWN.has(el.name)) { out[el.name] = value; continue; }
      const q = questionOf(el, box && !alone), key = el.name + '|' + q;
      rows.set(key, { q, a: rows.has(key) ? `${rows.get(key).a}, ${value}` : value });
    }
    out.answers = [...rows.values()];
    return out;
  }
  function problem(form) {
    const el = [...form.elements].find((x) => x.willValidate && !x.checkValidity());
    if (!el) return null;
    const label = el.type === 'radio' ? questionOf(el, true) : labelOf(el);
    const text = el.name === 'terms' ? 'צריך לאשר את מדיניות הפרטיות.' : el.validity.valueMissing ? `צריך למלא: ${label}.` : el.type === 'email' ? 'כתובת המייל לא תקינה.' : `לא תקין: ${label}.`;
    return { el, text };
  }
  function bind(form) {
    if (form.smithBound) return;
    form.smithBound = true;
    form.noValidate = true;
    if (!form.querySelector('[name="website"]')) form.append(h('span', { class: 'sk-trap', 'aria-hidden': 'true' }, h('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })));
    const box = form.querySelector('[data-smith-error]') || form.appendChild(h('p', { 'data-smith-error': true, role: 'alert', class: 'sk-err' }));
    const say = (t) => { box.textContent = t; box.hidden = !t; };
    say('');
    for (const k of ['name', 'phone', 'email']) { const el = form.elements[k]; if (el && 'value' in el && !el.value && guest[k]) el.value = guest[k]; }
    let busy = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const bad = problem(form);
      if (bad) { say(bad.text); return bad.el.focus(); }
      const button = e.submitter || form.querySelector('[type="submit"],button:not([type])'), was = button ? button.innerHTML : '';
      busy = true; say('');
      if (button) { button.disabled = true; button.textContent = 'רגע...'; }
      const r = await lead(read(form));
      busy = false;
      if (button) { button.disabled = false; button.innerHTML = was; }
      if (!r.ok) return say(r.message);
      if (form.dataset.next) {
        const next = new URL(form.dataset.next, location.href);
        if (r.token) next.searchParams.set('t', r.token);
        if (preview && next.origin === location.origin) next.searchParams.set('preview', preview);
        return location.assign(next.href);
      }
      form.hidden = true;
      const done = [...document.querySelectorAll('[data-smith-done]')];
      done.forEach((el) => { el.hidden = false; });
      (done[0] || calendars[0]?.root)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      calendars.forEach((x) => x.cal.open());
    });
  }

  /* the call button */
  async function phone() {
    const r = await api('phone', {}), n = r.ok ? r.phone : '';
    document.querySelectorAll('[data-smith-call]').forEach((a) => { a.hidden = !n; if (n) a.setAttribute('href', 'tel:+' + n); });
    document.querySelectorAll('[data-smith-number]').forEach((el) => { el.dir = 'ltr'; el.style.unicodeBidi = 'isolate'; el.textContent = n ? ('0' + n.slice(3)).replace(/^(\d+)(\d{3})(\d{4})$/, '$1-$2-$3') : ''; });
    document.querySelectorAll('[data-smith-hours]').forEach((el) => { el.hidden = !(n && r.hours); el.textContent = r.hours ? `עכשיו אין מי שיענה. עונים לשיחות ${r.hours}.` : ''; });
    return { phone: n, hours: r.hours || '' };
  }

  function scan() {
    document.querySelectorAll('form[data-smith-lead]').forEach(bind);
    document.querySelectorAll('[data-smith-calendar]').forEach((root) => {
      if (calendars.some((x) => x.root === root)) return;
      const cal = calendar(root);
      calendars.push({ root, cal });
      if (!cal.wait()) cal.open();
    });
    if (document.querySelector('[data-smith-call],[data-smith-number],[data-smith-hours]')) phone();
  }

  function start() {
    document.head.append(h('style', {}, CSS));
    document.querySelectorAll('[data-smith-call],[data-smith-hours]').forEach((el) => { el.hidden = true; });
    if (quiet) document.documentElement.style.setProperty('--sk-bar', '40px');
    if (quiet) document.body.append(h('div', { class: 'sk-test' }, 'מצב בדיקה: הטופס והיומן עובדים, ושום דבר לא נשמר'));
    if (pixels) loadPixels();
    window.SmithKit = {
      page, test: quiet, scan, phone, lead,
      slots: () => api('slots', { token: s.token }),
      book: (d) => api('book', { token: s.token, date: d.date, time: d.time }),
    };
    scan();
    const again = () => { if (document.visibilityState === 'visible') calendars.forEach((x) => x.cal.refresh()); };
    setInterval(again, 30000);
    document.addEventListener('visibilitychange', again);
    fire('smith:ready', { page, test: quiet });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
