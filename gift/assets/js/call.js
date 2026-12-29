// The booking calendar on the done page of /lp and /join (Katy 29.12, owner's OK): whoever just left details picks when the team
// calls. The page says 10 minutes, the calendar keeps half an hour for each call (owner 29.12). It can start every 15 minutes; the CRM returns only the free times and checks again when booking
// (src/lib/landing-call.ts). The short token that came back with the details is in the link (?t=), so the page can be reopened.
// No token, or the CRM did not answer: the page stays as it was, with the WhatsApp text.
// ?demo=KEY is the owner's preview: the real free times, and nothing is saved.
(function () {
  const root = document.querySelector('#call');
  if (!root) return;
  const params = new URLSearchParams(location.search);
  const demo = (params.get('demo') || '').slice(0, 20);
  const TOKEN = /^[a-z0-9]{10}$/;
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const PARTS = [['בוקר', 0, 12], ['צהריים', 12, 16], ['ערב', 16, 24]];
  const s = { token: '', phone: '', days: [], day: '', part: -1, time: '', booked: null, note: '' };

  async function api(payload) {
    try {
      const r = await fetch('/api/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, token: s.token, ...(demo ? { demo } : {}) }) });
      const j = await r.json().catch(() => ({}));
      return r.ok && j.ok ? j : { ok: false, error: j.error, days: j.days };
    } catch { return { ok: false }; }
  }

  // the days are Israel's, wherever the visitor is
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();
  const date = ymd => `${+ymd.slice(8)}.${+ymd.slice(5, 7)}`;
  const ahead = ymd => Math.round((Date.parse(ymd) - Date.parse(today())) / 864e5);
  const short = ymd => ['היום', 'מחר'][ahead(ymd)] || 'יום ' + DAYS[dow(ymd)];
  const full = (ymd, time) => `${short(ymd)} (${date(ymd)}) בשעה ${time}`;
  const timesIn = (day, i) => day.times.filter(t => parseInt(t, 10) >= PARTS[i][1] && parseInt(t, 10) < PARTS[i][2]);

  function choose(ymd) {
    const day = s.days.find(d => d.ymd === ymd && d.times.length) || s.days.find(d => d.times.length);
    s.day = day ? day.ymd : ''; s.time = '';
    if (day && (s.part < 0 || !timesIn(day, s.part).length)) s.part = PARTS.findIndex((_, i) => timesIn(day, i).length);
  }

  function paint(focus) {
    document.querySelectorAll('[data-nocall]').forEach(el => { el.hidden = true; });
    root.hidden = false;
    if (s.booked) {
      root.innerHTML = `<h1 class="h1">השיחה שלך <u>נקבעה</u></h1>
        <div class="formcard cal__done" role="status"><svg class="ico"><use href="#i-check"/></svg><strong>${full(s.booked.ymd, s.booked.time)}</strong>
          <p>סמית' או מישהו מהצוות יתקשר אליך ${s.phone ? `למספר <bdi dir="ltr">${s.phone}</bdi>` : 'למספר שהשארת'}, לשיחה קצרה של 10 דקות. נשלח לך תזכורת בוואטסאפ לפני.</p>
          <p><b>השיחה היא חד פעמית, אז חשוב לענות: במקום שקט, ולא בנסיעה.</b></p>
          <button class="cal__link" type="button" data-again>לשנות את השעה</button></div>${demoLine()}`;
      return;
    }
    const day = s.days.find(d => d.ymd === s.day);
    root.innerHTML = `<h1 class="h1">נשאר רק לקבוע: <u>מתי נוח לך שנתקשר?</u></h1>
      <p class="lead">שיחת טלפון קצרה של 10 דקות, עם סמית' או מישהו מהצוות. בלי עלות.</p>
      <p class="lead"><b>השיחה היא חד פעמית, אז חשוב להגיע אליה: במקום שקט, ולא בנסיעה.</b></p>
      <div class="formcard cal">
        <p class="cal__k" id="cal-d">באיזה יום?</p>
        <div class="cal__days" role="group" aria-labelledby="cal-d">${s.days.map(d => `<button class="slot" type="button" data-day="${d.ymd}" aria-pressed="${d.ymd === s.day}"${d.times.length ? '' : ' disabled'}>${short(d.ymd)}<small>${d.times.length ? date(d.ymd) : 'מלא'}</small></button>`).join('')}</div>
        <p class="cal__k" id="cal-t">באיזו שעה?</p>
        <div class="cal__parts" role="group" aria-label="חלק היום">${PARTS.map(([name], i) => `<button type="button" data-part="${i}" aria-pressed="${i === s.part}"${timesIn(day, i).length ? '' : ' disabled'}>${name}</button>`).join('')}</div>
        <div class="cal__times" role="group" aria-labelledby="cal-t">${timesIn(day, s.part).map(t => `<button class="slot" type="button" data-time="${t}" aria-pressed="${t === s.time}">${t}</button>`).join('')}</div>
        <p class="form-err" role="alert"${s.note ? '' : ' hidden'}>${s.note}</p>
        <button class="btn${s.time ? '' : ' is-off'}" type="button" data-book>${s.time ? `לקבוע ל${full(s.day, s.time)}` : 'לקבוע את השיחה'}</button>
      </div>
      <p class="cal__alt">לא מצאת שעה שמתאימה? שלחנו לך הודעה בוואטסאפ, ואפשר לענות עליה ולתאם שם.</p>${demoLine()}`;
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
  }
  const demoLine = () => (demo ? '<p class="cal__alt"><b>תצוגה מקדימה, שום דבר לא נשמר</b></p>' : '');

  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    s.note = '';
    if (b.dataset.day) { choose(b.dataset.day); return paint(`[data-day="${s.day}"]`); }
    if (b.dataset.part) { s.part = +b.dataset.part; s.time = ''; return paint(`[data-part="${s.part}"]`); }
    if (b.dataset.time) {
      s.time = b.dataset.time;
      paint(`[data-time="${s.time}"]`);
      const go = root.querySelector('[data-book]').getBoundingClientRect();
      if (go.bottom > innerHeight) scrollBy({ top: go.bottom - innerHeight + 20, behavior: 'smooth' });
      return;
    }
    if (b.hasAttribute('data-again')) {
      const r = await api({ stage: 'slots' });
      if (!r.ok) return;
      s.days = r.days; s.booked = null; choose(s.day);
      return s.day ? paint() : undefined;
    }
    if (b.hasAttribute('data-book') && s.time) {
      b.classList.add('is-off'); b.textContent = 'רגע...';
      const r = await api({ stage: 'book', date: s.day, time: s.time });
      if (r.ok && r.booked) { s.booked = r.booked; paint(); return scrollTo({ top: 0, behavior: 'smooth' }); }
      if (r.error === 'slot_taken' && r.days) { s.days = r.days; choose(s.day); s.note = 'השעה הזו נתפסה ממש עכשיו. יש עוד שעות פנויות:'; if (!s.day) return location.reload(); }
      else s.note = 'השיחה לא נקבעה. אפשר לנסות שוב בעוד רגע, או לענות להודעה בוואטסאפ.';
      paint();
    }
  });

  // called by lp.js whenever the done page opens
  async function open(token, phone) {
    if (!demo && !TOKEN.test(token || '')) return;
    s.token = token || ''; s.phone = phone || s.phone;
    const r = await api({ stage: 'slots' });
    if (!r.ok) return;
    s.days = r.days; s.booked = r.booked; choose();
    if (s.booked || s.day) paint();
  }
  window.CallCal = { open, token: TOKEN.test(params.get('t') || '') ? params.get('t') : '' };
})();
