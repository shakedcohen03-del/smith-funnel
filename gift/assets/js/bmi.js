// "דוח תקיעות" (bmi.yachadsmith.com, owner 22.12; before that a BMI quiz): an opening, the details (creates the lead, source
// "מתנה חינמית BMI"), questions that branch by the answers, and then the personal report: where they are stuck, what every
// month costs, the one right step. The BMI numbers and the AI calorie calculator come with it. One page, 3 views. The personal
// token lives in the link (?t=), so the report and the calculator open again from WhatsApp or from the home screen; nothing is
// kept in the browser. Every coaching button is one tap (owner 9.12: the details are already in the CRM).
// ?demo=KEY is the owner's preview (and localhost behaves the same): everything is real except that no lead is saved.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TOKEN = /^[a-z0-9]{10}$/;
  const PHONE = /^(05\d{8}|9725\d{8})$/;
  const digits = s => s.replace(/\D/g, '');
  const num = n => Number(n).toLocaleString('he-IL');
  const params = new URLSearchParams(location.search);
  let token = TOKEN.test(params.get('t') || '') ? params.get('t') : '';
  const demoKey = (params.get('demo') || '').slice(0, 20);
  const demo = !!demoKey || /^(localhost|127\.)/.test(location.hostname);

  // the ad (utm_*, fbclid, ttclid, ref) travels with the lead, like on /gift
  const tracking = {};
  params.forEach((v, k) => { if (/^(utm_[a-z]+|fbclid|ttclid|ref)$/.test(k)) tracking[k] = v.slice(0, 300); });
  const ttp = () => { const c = document.cookie.split('; ').find(x => x.startsWith('_ttp=')); return c ? decodeURIComponent(c.slice(5)).slice(0, 300) : ''; };

  const ERRORS = {
    invalid_phone: 'מספר הטלפון לא תקין. בדוק ונסה שוב.', invalid_name: 'צריך למלא שם.', rate_limited: 'יותר מדי ניסיונות. נסה שוב בעוד דקה.',
    invalid_quiz: 'חסרה תשובה באחת השאלות. אפשר לחזור אחורה ולהשלים.', quota: 'הגעת למספר הצילומים להיום. נתראה מחר!', invalid_image: 'התמונה לא נקלטה. נסה לצלם שוב.', invalid_token: 'הקישור האישי לא תקין.', minor: 'הליווי של סמית\' הוא מגיל 18.',
  };
  async function api(payload) {
    try {
      const r = await fetch('/api/bmi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, ...(demoKey ? { demo: demoKey } : {}), website: '' }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return j;
      return { ok: false, error: j.error, message: ERRORS[j.error] || 'משהו השתבש. נסה שוב בעוד רגע.' };
    } catch {
      return { ok: false, message: 'אין חיבור לאינטרנט כרגע. נסה שוב בעוד רגע.' };
    }
  }

  // under 18 (owner 26.12): the report, their calories and the calculator, with no coaching button anywhere and without the
  // BMI ranges of adults. bmi.css hides [data-coach] and [data-adult] while body.minor is on
  const setMinor = on => document.body.classList.toggle('minor', on);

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
  const query = withToken => { const q = [withToken && token ? 't=' + token : '', demoKey ? 'demo=' + encodeURIComponent(demoKey) : ''].filter(Boolean).join('&'); return q ? '?' + q : ''; };
  // the coaching button stays at the bottom, unless the report itself said "not now" or sent them to get help
  const paintDock = () => { $('#dock').hidden = !$('[data-view="quiz"]').hidden || state.door === 'later' || !!state.report?.care; };
  function show(name, push) {
    $$('[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
    document.title = $(`[data-view="${name}"]`).dataset.title;
    paintDock();
    $('#foot').hidden = name === 'calc';
    if (push) history.pushState({ view: name }, '', PATHS[name] + query(name !== 'quiz'));
    window.scrollTo(0, 0);
    if (name === 'result') loadResult();
    if (name === 'calc') loadCalc();
  }
  window.addEventListener('popstate', () => show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz'));

  /* ---------- quiz ---------- */
  // Every answer goes up as a key (the CRM knows the wording, src/lib/stuck-report.ts: change both together). [male, female]
  // where the wording differs. `if` is a branch: the question shows only for whoever it fits
  const track = () => (['thin', 'fat'].find(k => ans.problems.includes(k)) || ans.problems[0] || 'fat');
  const DETAIL = {
    fat: { q: 'כמה קילו היית רוצה להוריד?', opts: ['עד 5 קילו', '5 עד 10 קילו', '10 עד 20 קילו', 'יותר מ-20 קילו'] },
    thin: { q: 'כמה קילו היית רוצה לעלות?', opts: ['עד 5 קילו', '5 עד 10 קילו', 'יותר מ-10 קילו', 'לא משנה המספר, רק שיראו שרירים'] },
    body: { q: 'מה הכי מפריע לך בגוף היום?', opts: ['הבטן', ['החזה והידיים', 'הזרועות'], 'הרגליים והישבן', 'הכול ביחד'] },
    confidence: { q: 'איפה זה הכי פוגע בך?', opts: ['בים ובבריכה', 'בתמונות', 'בזוגיות ובהיכרויות', 'בעבודה ובין אנשים'] },
  };
  const Q = [
    { id: 'intro', kind: 'intro' },
    { id: 'details', kind: 'details', q: 'לפני שמתחילים, על מי הדוח?' },
    { id: 'problems', kind: 'multi', q: ['מה הבעיה שאתה מנסה לפתור היום?', 'מה הבעיה שאת מנסה לפתור היום?'], note: 'אפשר לבחור עד שתיים',
      opts: [['thin', 'אני רזה מדי'], ['fat', 'אני שמן מדי', 'אני שמנה מדי'], ['body', 'אני לא אוהב את הגוף שלי', 'אני לא אוהבת את הגוף שלי'],
        ['confidence', 'הביטחון העצמי שלי על הפנים בגלל המראה שלי']] },
    { id: 'pain', kind: 'text', q: ['תאר לי במשפט אחד: מה הכי כואב לך?', 'תארי לי במשפט אחד: מה הכי כואב לך?'],
      hint: () => (track() === 'thin' ? ['למשל: כל חולצה נראית עליי כמו על קולב', 'למשל: כולם אומרים לי שאני נראית חולה']
        : ['למשל: אני קם בבוקר, רואה את עצמי במראה ובא לי לבכות', 'למשל: אני קמה בבוקר, רואה את עצמי במראה ובא לי לבכות']) },
    { id: 'detail', kind: 'pick', words: true, q: () => DETAIL[track()].q, opts: () => DETAIL[track()].opts },
    // the free line under the answers is optional (Katy 29.12); the answer itself is required, the report and the ads read it
    { id: 'year', kind: 'pick', more: 'year_more', q: ['מה יקרה אם בעוד שנה תישאר באותו מצב?', 'מה יקרה אם בעוד שנה תישארי באותו מצב?'],
      opts: [['scared', 'אני מפחד לחשוב על זה', 'אני מפחדת לחשוב על זה'], ['hard', 'יהיה לי קשה, אבל לא אעשה כלום. איכשהו שרדתי ככה עד היום'], ['fine', 'אני אהיה סבבה עם זה']] },
    { id: 'dream', kind: 'text', q: ['אם לא היית יכול להיכשל והכול היה מצליח לך, איך החיים שלך היו נראים בעוד שנה?', 'אם לא היית יכולה להיכשל והכול היה מצליח לך, איך החיים שלך היו נראים בעוד שנה?'],
      hint: () => ['למשל: אני מתחיל עם בחורות בים', 'למשל: אני הולכת לים ולא חושבת על איך אני נראית'] },
    { id: 'tried', kind: 'pick', q: 'מה כבר ניסית לעשות כדי לשנות את המצב?',
      opts: [['none', 'עוד לא ניסיתי כלום'], ['ai', 'ניסיתי לבד, בעזרת AI'], ['course', 'לקחתי קורס או ליווי'], ['trainer', 'התאמנתי עם מאמן אישי']] },
    { id: 'fell', kind: 'pick', if: () => ans.tried && ans.tried !== 'none', q: 'ומתי זה נפל?',
      opts: [['days', 'אחרי כמה ימים'], ['weeks', 'אחרי כמה שבועות'], ['back', 'הגעתי לתוצאה וחזרתי אחורה'], ['nothing', 'לא ראיתי שינוי בכלל']] },
    { id: 'way', kind: 'pick', q: ['כדי לעשות שינוי משמעותי בחיים, איזו דרך היית מעדיף?', 'כדי לעשות שינוי משמעותי בחיים, איזו דרך היית מעדיפה?'],
      opts: [['coach', 'דרך משולבת, עם ליווי שיושב עליי 24/7'], ['alone', 'לנסות קודם לבד, בלי לקפוץ למים'],
        ['understand', 'קודם להבין מה אני באמת צריך, ואז להחליט', 'קודם להבין מה אני באמת צריכה, ואז להחליט']] },
    { id: 'stop', kind: 'pick', q: ['נגיד שאתה מתחיל עכשיו תהליך עמוק, ובוודאות הוא מוביל אותך לחיים שתמיד חלמת עליהם. יש עוד משהו שעוצר אותך?', 'נגיד שאת מתחילה עכשיו תהליך עמוק, ובוודאות הוא מוביל אותך לחיים שתמיד חלמת עליהם. יש עוד משהו שעוצר אותך?'],
      opts: () => [['none', 'כלום, הייתי מתחיל עכשיו', 'כלום, הייתי מתחילה עכשיו'], ['time', 'הזמן, אין לי מתי'],
        ans.tried === 'none' ? ['fear', 'הפחד שלא יצליח'] : ['fear', 'הפחד שזה שוב לא יצליח'],
        ['home', 'זו החלטה שצריך לקבל ביחד בבית'], ['notme', 'אני לא בנוי לזה', 'אני לא בנויה לזה']] },
    { id: 'chance', kind: 'pick', q: 'כשמגיעה אליך הזדמנות, מה עובר לך בראש?',
      opts: [['take', 'אני לוקח אותה', 'אני לוקחת אותה'], ['miss', 'אני מהסס ומפספס', 'אני מהססת ומפספסת'], ['notforme', 'אני בטוח שזה לא בשבילי', 'אני בטוחה שזה לא בשבילי'],
        ['blind', 'אני לא מזהה שזו הזדמנות'], ['none', 'אני לא מקבל הזדמנויות', 'אני לא מקבלת הזדמנויות']] },
    { id: 'body', kind: 'slider', q: 'ועכשיו המספרים: גובה ומשקל', note: 'בשביל ה-BMI והקלוריות שלך. אפשר גם ללחוץ על המספר ולהקליד',
      sliders: [['height', 'גובה', 140, 220, 'ס״מ'], ['weight', 'משקל', 40, 200, 'ק״ג']] },
    { id: 'activity', kind: 'pick', q: ['כמה אתה זז ביום רגיל?', 'כמה את זזה ביום רגיל?'],
      opts: [['sit', 'יושב רוב היום, כמעט בלי אימונים', 'יושבת רוב היום, כמעט בלי אימונים'], ['light', 'הולך קצת, אימון פה ושם', 'הולכת קצת, אימון פה ושם'],
        ['train', 'מתאמן 2-3 פעמים בשבוע', 'מתאמנת 2-3 פעמים בשבוע'], ['active', 'מתאמן 4 פעמים בשבוע ומעלה', 'מתאמנת 4 פעמים בשבוע ומעלה']] },
    // for the rep's card only (Katy 29.12), and never asked under 18
    { id: 'work', kind: 'text', short: true, if: () => !(Number(ans.age) < 18), q: ['במה אתה עובד?', 'במה את עובדת?'], hint: () => 'למשל: הייטק, נהג, מורה, עצמאי, סטודנט' },
    { id: 'invest', kind: 'pick', if: () => !(Number(ans.age) < 18), q: ['כמה אתה מוכן להשקיע בעצמך?', 'כמה את מוכנה להשקיע בעצמך?'], note: 'בשביל שינוי אמיתי בגוף ובחיים שלך',
      opts: [['low', 'עד 300 ש״ח בחודש'], ['mid', '300 עד 700 ש״ח בחודש'], ['high', '700 עד 1,500 ש״ח בחודש'], ['top', 'יותר מ-1,500 ש״ח בחודש'],
        ['none', 'כרגע אני לא יכול להשקיע כסף', 'כרגע אני לא יכולה להשקיע כסף']] },
    { id: 'wait', kind: 'wait' },
  ];
  const steps = () => Q.filter(s => !s.if || s.if());
  const ans = { name: '', phone: '', gender: '', problems: [], pain: '', dream: '', year_more: '', work: '', age: '', height: 175, weight: 85 };
  const she = () => ans.gender === 'אישה';
  // before and after of Smith's trainees, the same card as in proof.js. w = women
  const ba = ids => ids.split(' ').map(id => `<figure class="ba__card">
    <div class="ba__pics">${[['before', 'לפני'], ['after', 'אחרי']].map(([k, l]) => `<img src="/gift/assets/img/results/${id}-${k}.webp" loading="lazy" alt="${id[0] === 'w' ? 'מתאמנת' : 'מתאמן'} של סמית', ${l}">`).join('')}</div>
    <span class="ba__badge">SMITH<b>FIT</b></span>
    <figcaption class="ba__bar"><span>לפני</span><i class="ba__line"></i><span>אחרי</span></figcaption></figure>`).join('');
  const val = v => (typeof v === 'function' ? v() : v);
  const g = v => (Array.isArray(v) ? (she() ? v[1] ?? v[0] : v[0]) : v);
  // [what is stored, what is shown]: a pick stores its key, a words pick stores the sentence itself
  const optOf = (s, o) => (s.words ? [g(o), g(o)] : [o[0], g(o.slice(1))]);

  const form = $('#quiz-form'), box = $('#q-box');
  const next = $('#q-next'), back = $('#q-back');
  const progress = $('#q-progress');
  let cur = 0;

  function stepHtml(s) {
    if (s.kind === 'intro') return $('#q-intro').innerHTML.replace(/(<div class="ba" data-ba="([^"]+)">)/, (_, tag, ids) => tag + ba(ids));
    if (s.kind === 'wait') return $('#q-wait').innerHTML;
    const asked = steps().filter(x => !['intro', 'details', 'wait'].includes(x.kind));
    const eyebrow = s.kind === 'details' ? 'דוח תקיעות' : `שאלה ${asked.indexOf(s) + 1} מתוך ${asked.length}`;
    const head = `<p class="eyebrow">${eyebrow}</p><p class="q">${s === asked.at(-1) ? 'ושאלה אחרונה: ' : ''}${esc(g(val(s.q)))}</p>${s.note ? `<p class="lede">${s.note}</p>` : ''}`;
    if (s.kind === 'details') return head + `<p class="lede">השאלות והדוח מותאמים אישית, והוא נשמר בקישור משלך.</p><div class="fields">
      <div class="seg" role="radiogroup" aria-label="איך לפנות אליך?">${[['גבר', 'a-man', 'גבר'], ['אישה', 'a-woman', 'אישה']].map(([v, ic, l]) =>
        `<label class="seg__o"><input type="radio" name="gender" value="${v}"${ans.gender === v ? ' checked' : ''}><svg><use href="#${ic}"/></svg>${l}</label>`).join('')}</div>
      <input class="field" type="text" id="f-name" maxlength="40" autocomplete="given-name" placeholder="השם שלך" aria-label="השם שלך" value="${esc(ans.name)}">
      <input class="field" type="text" id="f-age" inputmode="numeric" maxlength="2" placeholder="הגיל שלך" aria-label="הגיל שלך" value="${esc(ans.age)}">
      <input class="field" type="tel" id="q-phone" inputmode="numeric" autocomplete="tel" placeholder="מספר הטלפון שלך" aria-label="מספר הטלפון שלך" value="${esc(ans.phone)}">
      <label class="check"><input type="checkbox" id="q-terms"${ans.terms ? ' checked' : ''}><span>אני מאשר/ת שקראתי ואני מסכים/ה <a href="/privacy" target="_blank">למדיניות הפרטיות</a></span></label>
      <label class="check"><input type="checkbox" id="q-consent"${ans.consent ? ' checked' : ''}><span>אני מאשר/ת לקבל תוכן בחינם שיעזור לי להגיע לגוף שאני רוצה</span></label></div>`;
    if (s.short) return head + `<input class="field" type="text" id="f-text" data-id="${s.id}" maxlength="80" aria-label="${esc(g(val(s.q)))}" placeholder="${esc(g(s.hint()))}" value="${esc(ans[s.id])}">`;
    if (s.kind === 'text') return head + `<textarea class="field" id="f-text" data-id="${s.id}" maxlength="300" rows="4" aria-label="${esc(g(val(s.q)))}" placeholder="${esc(g(s.hint()))}">${esc(ans[s.id])}</textarea>`;
    if (s.kind === 'multi') return head + `<div class="pills">${s.opts.map(o => { const [v, l] = optOf(s, o);
      return `<label class="pill pill--multi"><input type="checkbox" name="${s.id}" value="${v}"${ans[s.id].includes(v) ? ' checked' : ''}>${esc(l)}</label>`; }).join('')}</div>`;
    if (s.kind === 'pick') return head + `<div class="pills">${val(s.opts).map(o => { const [v, l] = optOf(s, o);
      return `<label class="pill"><input type="radio" name="${s.id}" value="${esc(v)}"${s.more ? '' : ' data-auto'}${ans[s.id] === v ? ' checked' : ''}>${esc(l)}</label>`; }).join('')}</div>`
      + (s.more ? `<label class="more">רוצה להוסיף משהו במילים שלך? <small>(לא חובה)</small><textarea class="field" id="f-text" data-id="${s.more}" maxlength="300" rows="3">${esc(ans[s.more])}</textarea></label>` : '');
    return head + s.sliders.map(([id, label, min, max, unit]) =>
      `<div class="slider"><div class="slider__top"><label for="${id}-num">${label}</label>
        <div class="stepper"><button type="button" data-step="${id}" data-by="-1" aria-label="${label}: פחות אחד">−</button>
          <span class="stepper__val"><input type="text" inputmode="numeric" id="${id}-num" data-num="${id}" maxlength="5" autocomplete="off" value="${ans[id]}"><small>${unit}</small></span>
          <button type="button" data-step="${id}" data-by="1" aria-label="${label}: עוד אחד">+</button></div></div>
      <input type="range" id="${id}" min="${min}" max="${max}" step="1" value="${ans[id]}" aria-label="${label}">
      <div class="slider__ends"><span>${min} ${unit}</span><span>${max} ${unit}</span></div></div>`).join('');
  }
  function paintSliders() {
    $$('input[type=range]', box).forEach(el => {
      el.value = ans[el.id];
      el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
      const typed = $('#' + el.id + '-num');
      if (typed !== document.activeElement) typed.value = ans[el.id];
    });
  }
  // what can be typed or stepped to is wider than the slider, and the same as the server accepts
  const LIMITS = { height: [130, 230, 'גובה'], weight: [35, 300, 'משקל'] };
  const fits = (id, v) => v >= LIMITS[id][0] && v <= LIMITS[id][1];
  // a typed number that is out of range blocks the button; an empty one keeps the previous number
  const wrongNum = () => $$('[data-num]', box).find(x => x.value && !fits(x.dataset.num, parseInt(x.value, 10)));
  const numErr = () => { const x = wrongNum(), [lo, hi, label] = x ? LIMITS[x.dataset.num] : []; err(x ? `${label} בין ${lo} ל-${hi}` : ''); if (x) $('#q-err').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  function nudge(b) {
    const id = b.dataset.step, v = ans[id] + Number(b.dataset.by);
    if (!fits(id, v)) return;
    ans[id] = v; $('#' + id + '-num').value = v;
    paintSliders(); numErr(); sync();
  }
  // plus and minus: a tap is one, holding keeps going
  let hold = 0, held = false;
  const release = () => { clearTimeout(hold); hold = 0; };
  box.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-step]');
    release(); held = false;
    if (b) hold = setTimeout(function again() { held = true; nudge(b); hold = setTimeout(again, 70); }, 420);
  });
  ['pointerup', 'pointercancel', 'blur'].forEach(ev => window.addEventListener(ev, release));
  box.addEventListener('contextmenu', e => { if (e.target.closest('[data-step]')) e.preventDefault(); });
  box.addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b && !held) nudge(b); held = false; });
  // a tap on the number clears it for typing (owner 29.12); leaving it empty brings the number back
  box.addEventListener('focusin', e => { if (e.target.dataset.num) { e.target.value = ''; err(''); sync(); } });
  box.addEventListener('focusout', e => { const x = e.target; if (x.dataset.num) { if (!x.value || fits(x.dataset.num, parseInt(x.value, 10))) x.value = ans[x.dataset.num]; numErr(); sync(); } });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.num) { e.preventDefault(); e.target.blur(); } });
  function valid() {
    const s = steps()[cur];
    if (s.kind === 'details') return !!ans.gender && ans.name.trim().length > 1 && Number(ans.age) >= 10 && Number(ans.age) <= 90 && PHONE.test(digits(ans.phone)) && ans.terms && ans.consent;
    if (s.kind === 'multi') return ans[s.id].length > 0;
    if (s.kind === 'text') return ans[s.id].trim().length > (s.short ? 1 : 2);
    if (s.kind === 'slider') return !wrongNum();
    if (s.kind === 'pick') return !!ans[s.id];
    return true;
  }
  function sync() {
    const list = steps(), s = list[cur], last = list[cur + 1]?.kind === 'wait';
    next.querySelector('span').textContent = s.kind === 'intro' ? 'בוא נתחיל' : s.kind === 'details' ? 'לשאלה הראשונה' : last ? 'לדוח שלי' : 'לשאלה הבאה';
    // a pick moves on by itself; its button shows only when coming back to an answered question
    next.hidden = s.kind === 'wait' || (s.kind === 'pick' && !s.more && !ans[s.id]);
    next.classList.toggle('is-off', !valid());
    back.hidden = cur === 0 || s.kind === 'wait';
    progress.hidden = cur === 0;
    $('#q-more').hidden = cur > 0;
    progress.innerHTML = list.slice(1).map((_, i) => `<span${i < cur ? ' class="on"' : ''}></span>`).join('');
  }
  function go(i) {
    const list = steps();
    cur = Math.max(0, Math.min(list.length - 1, i));
    err('');
    box.innerHTML = `<section class="step${list[cur].kind === 'intro' ? ' intro' : ''}">${stepHtml(list[cur])}</section>`;
    paintSliders();
    sync();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const f = $('#f-name, #f-text', box);
    if (f && matchMedia('(min-width: 700px)').matches) f.focus();
  }
  function err(message) {
    const p = $('#q-err');
    p.textContent = message; p.hidden = !message;
  }
  // the details create the lead before the first question, so whoever leaves in the middle is already in the CRM
  let sent = '';
  async function sendDetails() {
    const lead = { name: ans.name.trim(), phone: digits(ans.phone), gender: ans.gender, age: Number(ans.age) }, key = JSON.stringify(lead);
    if (sent === key) return go(cur + 1);
    next.classList.add('is-off');
    // the ad networks do not learn from a child
    const ev = window.Px && lead.age >= 18 ? window.Px.uuid() : '';
    const r = await api({ stage: 'lead', ...lead, tracking: { ...tracking, ...(ttp() ? { ttp: ttp() } : {}), ...(ev ? { lead_event_id: ev } : {}) } });
    next.classList.remove('is-off');
    if (!r.ok || !TOKEN.test(r.token || '')) return err(r.message || 'משהו השתבש. נסה שוב בעוד רגע.');
    if (ev && !demo) window.Px.track('Lead', { name: lead.name, phone: lead.phone }, ev);
    sent = key; token = r.token;
    go(cur + 1);
  }
  // only what was asked goes up: an answer that a later change hid (a branch, the age) stays out
  const asks = k => steps().some(s => s.id === k || s.more === k);
  const quizData = () => ({
    gender: ans.gender, age: Number(ans.age), height: ans.height, weight: ans.weight, activity: ans.activity,
    answers: Object.fromEntries(['problems', 'pain', 'detail', 'year', 'year_more', 'dream', 'tried', 'fell', 'way', 'stop', 'chance', 'work', 'invest'].filter(k => ans[k]?.length && asks(k)).map(k => [k, ans[k]])),
  });
  // the analysing screen: the answers are saved and the report comes right back, so the lines are here for a breath only
  const WAITING = ['קוראים שוב את מה שכתבת…', 'מחברים בין מה שכואב לבין מה שחלמת עליו…', 'בודקים איפה זה נתקע…'];
  const pause = ms => new Promise(done => setTimeout(done, ms));
  async function finish() {
    go(steps().length - 1);
    const line = $('#w-line', box), retry = $('#w-retry', box), spin = $('.spin', box);
    let i = 0;
    const timer = setInterval(() => { i = Math.min(i + 1, WAITING.length - 1); line.textContent = WAITING[i]; }, 1100);
    line.textContent = WAITING[0];
    const quiz = quizData();
    const least = pause(3000);
    const f = await api({ stage: 'finish', token, quiz });
    const r = f.ok ? await loadReport(quiz) : f;
    if (r.ok) await least;
    clearInterval(timer);
    if (f.ok) {
      setMinor(!!f.minor);
      Object.assign(state, { result: f.result, door: f.door, stuck: f.stuck, report: r.ok ? r.report : null, name: ans.name.trim().split(/\s+/)[0] });
      if (r.ok) { go(cur - 1); return show('result', true); } // the browser's back returns to the last question
    }
    line.textContent = r.message; spin.hidden = true; retry.hidden = false;
    retry.onclick = finish;
  }
  const loadReport = quiz => api({ stage: 'report', token, ...(demo ? { name: ans.name.trim(), quiz } : {}) });

  function advance() {
    if (!valid()) return;
    const s = steps()[cur];
    if (s.kind === 'details') return sendDetails();
    if (steps()[cur + 1]?.kind === 'wait') return finish();
    go(cur + 1);
  }
  next.addEventListener('click', advance);
  back.addEventListener('click', () => go(cur - 1));
  form.addEventListener('submit', e => { e.preventDefault(); advance(); });
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'problems') {
      // up to two; too thin and too heavy cannot both be true, the last one tapped stays
      const rest = ans.problems.filter(v => v !== t.value && !(t.checked && ['thin', 'fat'].includes(t.value) && ['thin', 'fat'].includes(v)));
      ans.problems = t.checked ? [...rest, t.value].slice(-2) : rest;
      ans.detail = '';
      $$('input[name=problems]', box).forEach(x => { x.checked = ans.problems.includes(x.value); });
    } else if (t.type === 'radio') {
      ans[t.name] = t.value;
      if (t.matches('[data-auto]')) setTimeout(() => { if (steps()[cur].id === t.name) advance(); }, 280);
    } else if (t.type === 'checkbox') ans[t.id === 'q-terms' ? 'terms' : 'consent'] = t.checked;
    sync();
  });
  box.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') ans.name = t.value;
    if (t.id === 'f-age') { t.value = digits(t.value).slice(0, 2); ans.age = t.value; }
    if (t.id === 'q-phone') { t.value = digits(t.value).slice(0, 13); ans.phone = t.value; }
    if (t.id === 'f-text') ans[t.dataset.id] = t.value;
    if (t.dataset.num) { // 91.5 counts as 91
      t.value = (t.value.match(/^\d{1,3}(?:[.,]\d?)?/) || [''])[0];
      const v = parseInt(t.value, 10);
      if (fits(t.dataset.num, v)) { ans[t.dataset.num] = v; paintSliders(); }
    }
    if (t.type === 'range') { ans[t.id] = Number(t.value); paintSliders(); numErr(); }
    sync();
  });

  $('#q-more .ba').innerHTML = ba($('#q-more .ba').dataset.ba);

  /* ---------- the report ---------- */
  const STAGES = [['want', 'רצון'], ['decide', 'החלטה'], ['start', 'התחלה'], ['keep', 'התמדה']];
  const stuckTitle = at => (at === 'want' ? 'זה עוד <u>לא בוער לך</u>' : `${she() ? 'את תקועה' : 'אתה תקוע'} <u>${{ decide: 'בהחלטה', start: 'בהתחלה', keep: 'בהתמדה' }[at]}</u>`);
  const COACH_BTN = (from, label, small) => `<button class="btn btn--gold" type="button" data-coach="${from}"><span>${label}<small>${small}</small></span><svg class="ico"><use href="#i-next"/></svg></button>`;
  const COACH_LINK = label => `<button class="alt" type="button" data-coach="report-alt"><span>${label}</span></button>`;
  const CALC_BTN = '<a class="btn btn--gold" data-calc href="/bmi/calc"><span>למחשבון הקלוריות שלי</span><svg class="ico"><use href="#i-camera"/></svg></a>';
  // the text of the step comes from the CRM with the conclusion; here only the button that fits it
  const ACTIONS = {
    call: () => COACH_BTN('report', 'אני רוצה שיחת התאמה', 'לחיצה אחת, ויועץ יחזור אליך') + '<a class="alt" data-calc href="/bmi/calc">עוד לא שם? אפשר להתחיל בצעד קטן, עם מחשבון הקלוריות</a>',
    self: () => CALC_BTN + COACH_LINK(`${she() ? 'מעדיפה' : 'מעדיף'} שנעשה את זה ביחד? שיחת התאמה בחינם`),
    later: () => CALC_BTN + '<a class="alt" href="https://www.instagram.com/mrsmith.fit/" target="_blank" rel="noopener">בינתיים, לעקוב אחרי סמית\' באינסטגרם</a>' + COACH_LINK('משהו השתנה? שיחת התאמה בחינם'),
    care: () => '<a class="btn btn--gold" href="tel:1201"><svg class="ico"><use href="#i-phone"/></svg><span>להתקשר לער״ן, 1201</span></a>',
  };
  // their own words stand out. A quote mark inside a word (ק"ג, ער"ן) is not a quotation
  const para = t => esc(t).replace(/(^|[\s(:,])&quot;(.{2,300}?)&quot;(?=[\s.,:;!?)]|$)/g, '$1<q>$2</q>');
  function renderReport() {
    const { report: r, door, stuck, name } = state, care = !!r?.care;
    $('#r-report').hidden = !r || !door;
    $('#r-numbers').hidden = care; $('#r-cta').hidden = care;
    $('#r-ba').innerHTML = ba(she() ? 'w2 w1' : 'p4 t7');
    if (!r || !door) return;
    $('#r-hello').textContent = name ? `דוח תקיעות · ${name}` : 'דוח תקיעות';
    $('#r-head').hidden = care;
    if (!care) {
      const at = STAGES.findIndex(x => x[0] === stuck);
      $('#r-stuck').innerHTML = stuckTitle(stuck);
      $('#r-map').innerHTML = STAGES.map(([, l], i) => `<li class="${i < at ? 'done' : i === at ? 'here' : ''}">${i < at ? '<svg class="ico"><use href="#i-check"/></svg>' : '<i></i>'}<span>${l}</span></li>`).join('');
      $('#r-why').textContent = r.stuck_why;
    }
    $('#r-headline').textContent = r.headline; $('#r-headline').hidden = !r.headline;
    $('#r-identified').innerHTML = para(r.identified);
    $('#r-id-h').textContent = care ? 'קראנו את מה שכתבת' : 'מה זיהינו אצלך';
    $('#r-cost').innerHTML = para(r.cost); $('#r-cost-box').hidden = !r.cost;
    $('#r-step-k').textContent = care ? 'הצעד הנכון' : 'הצעד הנכון בשבילך';
    $('#r-step-t').textContent = r.step.title;
    $('#r-step').innerHTML = r.step.body.map(t => `<p>${para(t)}</p>`).join('');
    $('#r-actions').innerHTML = ACTIONS[care ? 'care' : door]();
    $('#r-cta-h').textContent = door === 'later' ? 'כשזה יבער, אנחנו כאן' : 'רוצה לצאת מהתקיעות, עם סמית\' לצידך?';
  }

  const LEVELS = {
    under: { color: '#8dc7ef', text: 'ה-BMI שלך מתחת לטווח התקין. זה אומר שהגוף צריך יותר אוכל איכותי ואימוני כוח, כדי לבנות מסה בריאה.' },
    ok: { color: '#9fd6b2', text: 'ה-BMI שלך בטווח התקין, וזה מעולה. עכשיו זה בדיוק הזמן לחטב, לחזק ולבנות את הגוף שתמיד רצית.', gain: 'ה-BMI שלך בטווח התקין. כדי לעלות במסה ולא בשומן צריך יותר אוכל איכותי יחד עם אימוני כוח, ולא סתם לאכול יותר.' },
    over: { color: '#e9c46a', text: 'ה-BMI שלך בטווח של עודף משקל. בשלב הזה עוד קל יחסית לחזור לטווח התקין, עם תפריט נכון ושגרה שמתאימה לחיים שלך.' },
    obese: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה. בטווח הזה עולה הסיכון ללחץ דם גבוה, לסוכרת מסוג 2 ולמחלות לב. החדשות הטובות: כל קילו שיורד מוריד את הסיכון.' },
    severe: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה חמורה, שבו הסיכון ללחץ דם גבוה, לסוכרת ולמחלות לב גבוה במיוחד. זה הזמן להתחיל, עם ליווי צמוד ובקצב שמתאים לך.' },
  };
  const GOAL = { lose: ['כמה לאכול ביום כדי לרדת', 'לירידה'], gain: ['כמה לאכול ביום כדי לעלות', 'לעלייה'], shape: ['', 'לשמירה על המשקל'] };
  function months(weeks) {
    if (weeks <= 8) return `${weeks} שבועות`;
    const m = Math.round(weeks / 4.345);
    return m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  }
  function renderResult(r) {
    const lv = LEVELS[r.level] || LEVELS.ok, you = she() ? 'את' : 'אתה';
    $('#r-title').innerHTML = r.over > 0 ? `${you} <u>${r.over} ק״ג</u> מעל הטווח התקין` : r.level === 'under' ? `${you} <u>מתחת</u> לטווח התקין` : `${you} בטווח <u>התקין</u>`;
    $('#r-bmi').textContent = r.bmi.toFixed(1);
    $('#r-bmi').style.color = lv.color;
    $('#r-status span').textContent = r.label;
    $('#r-status').style.color = lv.color;
    $('#r-msg').textContent = (r.goal === 'gain' && lv.gain) || lv.text;
    $('#r-pin').style.left = Math.max(2, Math.min(98, (r.bmi - 15) / 25 * 100)) + '%';
    $('#r-range').textContent = `${r.healthy[0]}-${r.healthy[1]}`;
    $('#r-fat').textContent = r.fat + '%';
    $('#r-tdee').textContent = num(r.tdee);
    $('#r-cut').textContent = num(r.target);
    $('#r-cut-k').textContent = GOAL[r.goal][0]; $('#r-cut-box').hidden = !GOAL[r.goal][0];
    const goal = r.goal === 'lose' && r.over > 0 && r.weeks > 0;
    $('#r-goal').hidden = !goal;
    if (goal) {
      $('#r-goal-t').textContent = `בקצב בריא, ${she() ? 'תגיעי' : 'תגיע'} לטווח התקין בעוד כ-${months(r.weeks)}`;
      $('#r-goal-p').textContent = `ב-${num(r.cut)} קלוריות ביום יורדים כ-${r.per_week} ק״ג בשבוע. כל שבוע שמחכים מוסיף עוד שבוע לדרך.`;
    }
    if (document.body.classList.contains('minor')) {
      $('#r-title').innerHTML = 'כמה הגוף שלך <u>צריך ביום</u>';
      $('#r-tdee-k').textContent = 'קלוריות ביום בערך, בלי לרדת מהן';
      $('#r-msg').textContent = 'מתחת לגיל 18 ה-BMI לא נמדד לפי הטווחים של מבוגרים, אלא לפי גיל ומין. רופא המשפחה יכול להגיד לך איפה זה עומד.';
      $('#r-bmi').style.color = '';
    }
    $('#r-calc').href = '/bmi/calc' + query(true);
  }
  const state = { result: null, door: null, stuck: null, report: null, name: '' };
  async function loadStatus() {
    if (demo) return false; // nothing is saved in a preview, only what is already on the page
    const r = await api({ stage: 'status', token });
    if (!r.ok) return false;
    Object.assign(state, { result: r.result, door: r.door, stuck: r.stuck, report: r.report, name: r.name || '', scans: r.scans || 0 });
    ans.gender = r.gender || ans.gender;
    setMinor(!!r.minor);
    if (r.coached) markCoached();
    return true;
  }
  async function loadResult() {
    if (!state.result && !(token && await loadStatus() && state.result)) return show('quiz', true);
    // the page closed in the middle: the report is taken now
    if (!state.report && state.door) {
      $('#r-late').hidden = false; $('#r-report').hidden = true;
      const r = await loadReport(quizData());
      $('#r-late').hidden = true;
      if (r.ok) state.report = r.report;
    }
    renderReport();
    renderResult(state.result);
    if (coached) markCoached();
    paintDock();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-calc]')) { e.preventDefault(); show('calc', true); } });

  /* ---------- calculator ---------- */
  let target = null, scans = 0;
  async function loadCalc() {
    $('#c-nologin').hidden = !!token; $('#c-shoot').hidden = !token; $('#c-home').hidden = !token || standalone();
    if (!token) return;
    if (!await loadStatus() && !(demo && state.result)) { $('#c-nologin').hidden = false; $('#c-shoot').hidden = true; $('#c-home').hidden = true; return; }
    const { result, report } = state;
    paintDock();
    $('[data-coach="calc-top"]').hidden = !!report?.care;
    scans = state.scans || 0;
    target = result && !report?.care ? result.target || result.cut : null;
    if (target) { $('#c-target').hidden = false; $('#c-target').innerHTML = `<svg class="ico"><use href="#i-flame"/></svg>היעד היומי שלך ${GOAL[result.goal]?.[1] || ''}: <b>${num(target)} קק״ל</b>`; }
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
    state.scans = scans = r.scans || scans + 1;
    // from the third plate on, a bigger offer under the result
    if (r.food.is_food && scans >= 3 && !state.report?.care) {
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
  $('#demo').hidden = !demo;
  go(0);
  show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz', false);
})();
