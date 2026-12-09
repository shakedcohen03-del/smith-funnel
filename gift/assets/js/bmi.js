// BMI gift (bmi.yachadsmith.com, 9.12): 5-step quiz -> name + phone (creates the lead, source "מתנה חינמית BMI") -> the result
// report -> the AI calorie calculator. One page, 3 views. The personal token lives in the link (?t=), so the result and the
// calculator open again from WhatsApp or from the home screen; nothing is kept in the browser. Every coaching button is one tap
// (owner 9.12: the details are already in the CRM): the lead moves to "מתנה חינמית BMI תוכנית ליווי" and back to ליד חדש.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TOKEN = /^[a-z0-9]{10}$/;
  const PHONE = /^(05\d{8}|9725\d{8})$/;
  const digits = s => s.replace(/\D/g, '');
  const num = n => Number(n).toLocaleString('he-IL');
  const params = new URLSearchParams(location.search);
  let token = TOKEN.test(params.get('t') || '') ? params.get('t') : '';

  // the ad (utm_*, fbclid, ttclid, ref) travels with the lead, like on /gift
  const tracking = {};
  params.forEach((v, k) => { if (/^(utm_[a-z]+|fbclid|ttclid|ref)$/.test(k)) tracking[k] = v.slice(0, 300); });
  const ttp = () => { const c = document.cookie.split('; ').find(x => x.startsWith('_ttp=')); return c ? decodeURIComponent(c.slice(5)).slice(0, 300) : ''; };

  const ERRORS = {
    invalid_phone: 'מספר הטלפון לא תקין. בדוק ונסה שוב.', invalid_name: 'צריך למלא שם.', rate_limited: 'יותר מדי ניסיונות. נסה שוב בעוד דקה.',
    quota: 'הגעת למספר הצילומים להיום. נתראה מחר!', invalid_image: 'התמונה לא נקלטה. נסה לצלם שוב.', invalid_token: 'הקישור האישי לא תקין.',
  };
  async function api(payload) {
    try {
      const r = await fetch('/api/bmi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, website: '' }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return j;
      return { ok: false, error: j.error, message: ERRORS[j.error] || 'משהו השתבש. נסה שוב בעוד רגע.' };
    } catch {
      return { ok: false, message: 'אין חיבור לאינטרנט כרגע. נסה שוב בעוד רגע.' };
    }
  }

  /* ---------- coaching: one tap ---------- */
  let coached = false;
  const modal = $('#coach-modal');
  const openDone = () => { modal.hidden = false; document.body.classList.add('modal-open'); };
  const closeDone = () => { modal.hidden = true; document.body.classList.remove('modal-open'); };
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeDone(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeDone(); });
  // after the request every button says so (and opens the confirmation again instead of sending twice)
  function markCoached() {
    coached = true;
    $$('[data-coach]').forEach(b => {
      b.classList.add('is-asked');
      const s = b.querySelector('span');
      if (b.classList.contains('banner')) s.innerHTML = '<strong>ביקשת ליווי אישי</strong>יועץ מהצוות של סמית\' יחזור אליך בקרוב';
      else s.innerHTML = 'ביקשת ליווי אישי<small>יועץ מהצוות יחזור אליך בקרוב</small>';
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-coach]');
    if (!b) return;
    if (coached) return openDone();
    if (!token) return show('quiz', true);
    b.classList.add('is-off');
    const r = await api({ stage: 'coach', token, from: b.dataset.coach });
    b.classList.remove('is-off');
    if (!r.ok) {
      let p = b.parentElement.querySelector('.form-err');
      if (!p) { p = document.createElement('p'); p.className = 'form-err'; p.setAttribute('role', 'alert'); b.after(p); }
      p.textContent = r.message;
      return;
    }
    markCoached(); openDone();
  });

  /* ---------- views ---------- */
  const PATHS = { quiz: '/bmi', result: '/bmi/result', calc: '/bmi/calc' };
  const VIEWS = { '/bmi': 'quiz', '/bmi/result': 'result', '/bmi/calc': 'calc' };
  function show(name, push) {
    $$('[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
    document.title = $(`[data-view="${name}"]`).dataset.title;
    $('#dock').hidden = name === 'quiz';
    $('#foot').hidden = name === 'calc';
    if (push) history.pushState({ view: name }, '', PATHS[name] + (name !== 'quiz' && token ? '?t=' + token : ''));
    window.scrollTo(0, 0);
    if (name === 'result') loadResult();
    if (name === 'calc') loadCalc();
  }
  window.addEventListener('popstate', () => show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz'));

  /* ---------- quiz ---------- */
  const form = $('#quiz-form');
  const steps = $$('[data-step]', form);
  const next = $('#q-next'), submit = $('#q-submit'), back = $('#q-back');
  const progress = $('#q-progress');
  progress.innerHTML = steps.map(() => '<span></span>').join('');
  let cur = 0;

  function valid(i = cur) {
    const step = steps[i];
    const radios = $$('input[type=radio]', step);
    if (radios.length) return radios.some(r => r.checked);
    if (step.dataset.step === 'contact') {
      return $('#q-name').value.trim().length > 1 && PHONE.test(digits($('#q-phone').value)) && $('#q-terms').checked && $('#q-consent').checked;
    }
    return true;
  }
  function sync() {
    const last = cur === steps.length - 1;
    next.hidden = last; submit.hidden = !last;
    (last ? submit : next).classList.toggle('is-off', !valid());
    back.hidden = cur === 0;
    $$('span', progress).forEach((s, i) => s.classList.toggle('on', i <= cur));
  }
  function go(i) {
    steps[cur].hidden = true;
    cur = Math.max(0, Math.min(steps.length - 1, i));
    steps[cur].hidden = false;
    sync();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  next.addEventListener('click', () => { if (valid()) go(cur + 1); });
  back.addEventListener('click', () => go(cur - 1));
  form.addEventListener('change', e => {
    if (e.target.matches('[data-auto]') && e.target.checked) setTimeout(() => go(cur + 1), 260);
    sync();
  });
  form.addEventListener('input', sync);
  $('#q-phone').addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 13); });

  function slider(id, unit) {
    const el = $('#' + id), out = $('#' + id + '-val');
    const paint = () => {
      el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
      out.innerHTML = el.value + (unit ? '<small>' + unit + '</small>' : '');
    };
    el.addEventListener('input', paint); paint();
  }
  slider('age', ''); slider('height', 'ס״מ'); slider('weight', 'ק״ג');

  function failed(btn, label, message) {
    btn.classList.remove('is-off'); btn.textContent = label;
    let p = btn.parentElement.querySelector('.form-err');
    if (!p) { p = document.createElement('p'); p.className = 'form-err'; p.setAttribute('role', 'alert'); btn.after(p); }
    p.textContent = message;
  }

  let result = null;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!valid()) return;
    const label = submit.textContent;
    submit.classList.add('is-off'); submit.textContent = 'מחשב את התוצאה...';
    const f = new FormData(form);
    const lead = { name: f.get('name').trim(), phone: digits(f.get('phone')) };
    const quiz = { gender: f.get('gender'), age: Number(f.get('age')), height: Number(f.get('height')), weight: Number(f.get('weight')), activity: f.get('activity') };
    const ev = window.Px ? window.Px.uuid() : '';
    const t = { ...tracking, ...(ttp() ? { ttp: ttp() } : {}), ...(ev ? { lead_event_id: ev } : {}) };
    const r = await api({ stage: 'lead', ...lead, quiz, tracking: t });
    if (!r.ok || !TOKEN.test(r.token || '')) return failed(submit, label, r.message || 'משהו השתבש. נסה שוב בעוד רגע.');
    if (window.Px) window.Px.track('Lead', lead, ev);
    token = r.token; result = r.result;
    show('result', true);
  });

  /* ---------- result ---------- */
  const LEVELS = {
    under: { color: '#8dc7ef', text: 'ה-BMI שלך מתחת לטווח התקין. זה אומר שהגוף צריך יותר אוכל איכותי ואימוני כוח, כדי לבנות מסה בריאה.' },
    ok: { color: '#9fd6b2', text: 'ה-BMI שלך בטווח התקין, וזה מעולה. עכשיו זה בדיוק הזמן לחטב, לחזק ולבנות את הגוף שתמיד רצית.' },
    over: { color: '#e9c46a', text: 'ה-BMI שלך בטווח של עודף משקל. בשלב הזה עוד קל יחסית לחזור לטווח התקין, עם תפריט נכון ושגרה שמתאימה לחיים שלך.' },
    obese: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה. בטווח הזה עולה הסיכון ללחץ דם גבוה, לסוכרת מסוג 2 ולמחלות לב. החדשות הטובות: כל קילו שיורד מוריד את הסיכון.' },
    severe: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה חמורה, שבו הסיכון ללחץ דם גבוה, לסוכרת ולמחלות לב גבוה במיוחד. זה הזמן להתחיל, עם ליווי צמוד ובקצב שמתאים לך.' },
  };
  function months(weeks) {
    if (weeks <= 8) return `${weeks} שבועות`;
    const m = Math.round(weeks / 4.345);
    return m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  }
  function renderResult(r) {
    const lv = LEVELS[r.level] || LEVELS.ok;
    $('#r-title').innerHTML = r.over > 0 ? `אתה <u>${r.over} ק״ג</u> מעל הטווח התקין` : r.level === 'under' ? 'אתה <u>מתחת</u> לטווח התקין' : 'אתה בטווח <u>התקין</u>';
    $('#r-bmi').textContent = r.bmi.toFixed(1);
    $('#r-bmi').style.color = lv.color;
    $('#r-status span').textContent = r.label;
    $('#r-status').style.color = lv.color;
    $('#r-msg').textContent = lv.text;
    $('#r-pin').style.left = Math.max(2, Math.min(98, (r.bmi - 15) / 25 * 100)) + '%';
    $('#r-range').textContent = `${r.healthy[0]}-${r.healthy[1]}`;
    $('#r-fat').textContent = r.fat + '%';
    $('#r-tdee').textContent = num(r.tdee);
    $('#r-cut').textContent = num(r.cut);
    const goal = r.over > 0 && r.weeks > 0;
    $('#r-goal').hidden = !goal;
    if (goal) {
      $('#r-goal-t').textContent = `בקצב בריא, תגיע לטווח התקין בעוד כ-${months(r.weeks)}`;
      $('#r-goal-p').textContent = `ב-${num(r.cut)} קלוריות ביום יורדים כ-${r.per_week} ק״ג בשבוע. כל שבוע שמחכים מוסיף עוד שבוע לדרך.`;
    }
    $('#r-cta-h').textContent = r.over > 0 ? 'רוצה להגיע לטווח התקין, עם סמית\' לצידך?' : 'רוצה להגיע לגוף שתמיד רצית, עם סמית\' לצידך?';
    $('#r-calc').href = '/bmi/calc?t=' + token;
  }
  async function loadResult() {
    if (result) return renderResult(result);
    if (!token) return show('quiz', true);
    const r = await api({ stage: 'status', token });
    if (!r.ok || !r.result) return show('quiz', true);
    result = r.result; renderResult(result);
    if (r.coached) markCoached();
  }

  /* ---------- calculator ---------- */
  let target = null, scans = 0;
  async function loadCalc() {
    $('#c-nologin').hidden = !!token; $('#c-shoot').hidden = !token; $('#c-home').hidden = !token || standalone();
    if (!token) return;
    const r = await api({ stage: 'status', token });
    if (!r.ok) { $('#c-nologin').hidden = false; $('#c-shoot').hidden = true; $('#c-home').hidden = true; return; }
    $('[data-coach="calc-top"]').hidden = false;
    if (r.coached) markCoached();
    result = r.result || result; scans = r.scans || 0;
    target = result && result.cut;
    if (target) { $('#c-target').hidden = false; $('#c-target').innerHTML = `<svg class="ico"><use href="#i-flame"/></svg>היעד היומי שלך לירידה: <b>${num(target)} קק״ל</b>`; }
  }

  // the photo is made small in the browser (long side 1280, JPEG), so it uploads fast and fits the server limit
  async function shrink(file) {
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const w = img.width, h = img.height, k = Math.min(1, 1280 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  }

  function renderFood(food) {
    const out = $('#c-out');
    if (!food.is_food) { out.innerHTML = '<p class="form-err">לא זיהינו אוכל בתמונה. נסה לצלם את הצלחת מלמעלה, באור טוב.</p>'; return; }
    const t = food.total;
    const share = target ? Math.round(t.kcal / target * 100) : null;
    out.innerHTML = `<div class="meal-card">
      <div class="meal-card__total"><b>${num(t.kcal)}</b><span>קלוריות בצלחת</span></div>
      <div class="macros"><div><b>${t.protein}</b><span>גרם חלבון</span></div><div><b>${t.carbs}</b><span>גרם פחמימות</span></div><div><b>${t.fat}</b><span>גרם שומן</span></div></div>
      <ul class="items">${food.items.map(i => `<li><span>${esc(i.name)}<small>${esc(i.amount)}</small></span><b>${num(i.kcal)}</b></li>`).join('')}</ul>
      ${share !== null ? `<p class="share-of">זה ${share}% מהיעד היומי שלך (${num(target)} קק״ל)</p>` : ''}
      <p class="legal">הערכה לפי התמונה. הכמויות האמיתיות יכולות להיות שונות.</p>
    </div>`;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function onPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('#c-out').innerHTML = ''; $('#c-nudge').hidden = true;
    let data;
    try { data = await shrink(file); } catch { $('#c-out').innerHTML = `<p class="form-err">${ERRORS.invalid_image}</p>`; return; }
    $('#c-img').src = data; $('#c-plate').hidden = false; $('#c-wait').hidden = false;
    $('#c-plate').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const r = await api({ stage: 'food', token, image: data, mime: 'image/jpeg' });
    $('#c-wait').hidden = true;
    if (!r.ok) { $('#c-out').innerHTML = `<p class="form-err">${esc(r.message)}</p>`; return; }
    renderFood(r.food);
    if (r.target) target = r.target;
    scans = r.scans || scans + 1;
    // from the third plate on, a bigger offer under the result
    if (r.food.is_food && scans >= 3) {
      $('#c-nudge-t').textContent = `כבר צילמת ${scans} צלחות. רוצה שסמית' יבנה לך תפריט שמתאים בדיוק לך?`;
      $('#c-nudge').hidden = false;
    }
  }
  $('#c-cam').addEventListener('change', onPhoto);
  $('#c-gal').addEventListener('change', onPhoto);

  /* ---------- save to the home screen ---------- */
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function pickOS(os) {
    $$('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.os === os)));
    $$('[data-how]').forEach(l => { l.hidden = l.dataset.how !== os; });
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => pickOS(b.dataset.os)));
  pickOS(isIOS ? 'ios' : 'android');
  // Android Chrome offers a one-tap install once the page qualifies
  let installEv = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; $('#c-install').hidden = false; });
  $('#c-install').addEventListener('click', async () => {
    if (!installEv) return;
    installEv.prompt();
    await installEv.userChoice.catch(() => null);
    installEv = null; $('#c-install').hidden = true;
  });

  /* ---------- cookie note (closes for this visit only) ---------- */
  $('#cookie-x').addEventListener('click', () => { $('#cookie').hidden = true; });

  // boot
  show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz', false);
  sync();
})();
