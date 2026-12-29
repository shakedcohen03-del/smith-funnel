// POST /api/bmi: "דוח תקיעות" (bmi.yachadsmith.com). stage=lead creates the lead in the CRM (source "מתנה חינמית BMI") from the
// details at the start and hands back the personal token; stage=finish saves the answers and returns the numbers and where
// they are stuck; stage=report gets the personal report; stage=status reads everything by token (the calculator saved on the
// home screen); stage=food sends one photo of a plate and gets back what is in it; stage=coach is the one-tap coaching request.
// demo is the owner's preview link: the CRM checks the key, and then nothing is saved.
// Server to server like /api/gift (./_lib.js):
// the browser never sees the CRM address or key, and only known fields come back.
import { readJson, send, clip, param, metaId, normalizeIsraeliMobile, rateLimited, clientIp, honeypotFilled, forward } from './_lib.js';

const TOKEN_RE = /^[a-z0-9]{10}$/;
const TRACKING_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'ttclid', 'ttp', 'ref', 'lead_event_id'];
const ACTIVITY = ['sit', 'light', 'train', 'active'];
const KEYS = ['year', 'tried', 'fell', 'way', 'stop', 'chance', 'invest'];
const DOORS = ['call', 'self', 'later'], STUCK = ['want', 'decide', 'start', 'keep'];
const one = (v, list) => (list.includes(v) ? v : null);

function pickReport(r) {
  if (!r || typeof r !== 'object') return null;
  const step = r.step && typeof r.step === 'object' ? r.step : {};
  return {
    headline: clip(r.headline, 160), identified: clip(r.identified, 1200), cost: clip(r.cost, 1200), stuck_why: clip(r.stuck_why, 200), care: r.care === true,
    step: { title: clip(step.title, 80), body: (Array.isArray(step.body) ? step.body : []).slice(0, 4).map((x) => clip(x, 700)).filter(Boolean) },
  };
}
// minor: under 18 (owner 26.12). They get the report, the page hides every coaching button
const verdict = (b) => ({ result: pickResult(b.result), door: one(b.door, DOORS), stuck: one(b.stuck, STUCK), ...(b.minor === true ? { minor: true } : {}) });

// the answers go up as keys and a few open lines; the CRM checks them again
function pickQuiz(raw) {
  const q = raw && typeof raw === 'object' ? raw : {};
  const a = q.answers && typeof q.answers === 'object' ? q.answers : {};
  const answers = { problems: (Array.isArray(a.problems) ? a.problems : []).slice(0, 2).map((x) => clip(x, 20)), pain: clip(a.pain, 300), dream: clip(a.dream, 300), detail: clip(a.detail, 80) };
  for (const k of KEYS) { const v = clip(a[k], 20); if (v) answers[k] = v; }
  for (const [k, max] of [['year_more', 300], ['work', 80]]) { const v = clip(a[k], max); if (v) answers[k] = v; }
  const quiz = {
    gender: gender(q.gender), age: n(q.age, 10, 90), height: n(q.height, 130, 230), weight: n(q.weight, 35, 300),
    activity: ACTIVITY.includes(q.activity) ? q.activity : '', answers,
  };
  return quiz.gender && quiz.age && quiz.height && quiz.weight && quiz.activity && answers.problems.length ? quiz : null;
}
const gender = (v) => (v === 'אישה' || v === 'גבר' ? v : '');
const PASS = new Set(['invalid_name', 'invalid_phone', 'invalid_quiz', 'invalid_token', 'invalid_image', 'quota', 'ai_failed', 'minor']);
const IMAGE_BODY = 3 * 1024 * 1024;

const n = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };

function pickResult(r) {
  if (!r || typeof r !== 'object') return null;
  const healthy = Array.isArray(r.healthy) ? r.healthy.slice(0, 2).map((x) => n(x, 0, 400)) : [null, null];
  return {
    bmi: n(r.bmi, 5, 120), level: clip(r.level, 10), label: clip(r.label, 30), healthy,
    over: n(r.over, 0, 300), fat: n(r.fat, 0, 80), tdee: n(r.tdee, 0, 10000), cut: n(r.cut, 0, 10000),
    per_week: n(r.per_week, 0, 5), weeks: n(r.weeks, 0, 2000), goal: one(r.goal, ['lose', 'gain', 'shape']) || 'lose', target: n(r.target, 0, 10000),
  };
}

function pickFood(f) {
  if (!f || typeof f !== 'object') return { is_food: false, items: [] };
  const items = (Array.isArray(f.items) ? f.items : []).slice(0, 14).map((i) => ({
    name: clip(i?.name, 60), amount: clip(i?.amount, 40), kcal: n(i?.kcal, 0, 10000) ?? 0,
    protein: n(i?.protein, 0, 1000) ?? 0, carbs: n(i?.carbs, 0, 1000) ?? 0, fat: n(i?.fat, 0, 1000) ?? 0,
  })).filter((i) => i.name);
  const t = f.total || {};
  return {
    is_food: f.is_food === true && items.length > 0, items,
    total: { kcal: n(t.kcal, 0, 50000) ?? 0, protein: n(t.protein, 0, 5000) ?? 0, carbs: n(t.carbs, 0, 5000) ?? 0, fat: n(t.fat, 0, 5000) ?? 0 },
  };
}

function tracking(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const k of TRACKING_KEYS) { const v = k === 'utm_content' || k === 'utm_campaign' ? (metaId(src[k]) || param(src[k], 300)) : param(src[k], 300); if (v) out[k] = v; }
  return out;
}

async function upstream(res, payload, timeoutMs, shape) {
  let result;
  try { result = await forward('/api/landing/bmi', payload, timeoutMs); } catch (err) {
    console.error(`[bmi] upstream unreachable: ${err?.name || 'Error'}`);
    return send(res, 502, { error: 'upstream_unavailable' });
  }
  const { status, body } = result;
  if (status >= 200 && status < 300 && body?.ok === true) return send(res, 200, { ok: true, ...shape(body) });
  if (PASS.has(body?.error)) return send(res, status === 429 ? 429 : 400, { error: body.error });
  console.error(`[bmi] upstream answered ${status}`);
  return send(res, 502, { error: 'upstream_unavailable' });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  let body;
  try { body = await readJson(req, IMAGE_BODY); } catch (err) { return send(res, err?.status || 400, { error: err?.code || 'invalid_body' }); }
  const ip = clientIp(req);
  const token = clip(body.token, 10);
  const demo = clip(body.demo, 20) ? { demo: clip(body.demo, 20) } : {};

  if (body.stage === 'lead') {
    if (honeypotFilled(body)) return send(res, 200, { ok: true, token: null, result: null });
    if (rateLimited('bmi-lead:' + ip, 8)) return send(res, 429, { error: 'rate_limited' });
    const name = clip(body.name, 80);
    if (name.length < 2) return send(res, 400, { error: 'invalid_name' });
    const phone = normalizeIsraeliMobile(body.phone);
    if (!phone) return send(res, 400, { error: 'invalid_phone' });
    const g = gender(body.gender);
    if (!g) return send(res, 400, { error: 'invalid_quiz' });
    const age = n(body.age, 10, 90); // from the details step, so a child never reaches the reps as a new lead
    return upstream(res, { stage: 'lead', name, phone, gender: g, ...(age ? { age } : {}), tracking: tracking(body.tracking), ...demo }, 12000,
      (b) => ({ token: TOKEN_RE.test(b.token) ? b.token : null }));
  }

  if (body.stage === 'finish') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-finish:' + ip, 10)) return send(res, 429, { error: 'rate_limited' });
    const quiz = pickQuiz(body.quiz);
    if (!quiz) return send(res, 400, { error: 'invalid_quiz' });
    return upstream(res, { stage: 'finish', token, quiz, ...demo }, 12000, verdict);
  }

  if (body.stage === 'status') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-status:' + ip, 30)) return send(res, 429, { error: 'rate_limited' });
    return upstream(res, { stage: 'status', token }, 8000, (b) => ({
      ...verdict(b), gender: clip(b.gender, 10), name: clip(b.name, 40), report: pickReport(b.report),
      scans: n(b.scans, 0, 100000) ?? 0, coached: b.coached === true,
    }));
  }

  // the personal report, ready-made texts by the answers. The CRM keeps it
  if (body.stage === 'report') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-report:' + ip, 6)) return send(res, 429, { error: 'rate_limited' });
    // the demo keeps nothing in the CRM, so its answers go up again
    const extra = demo.demo ? { ...demo, name: clip(body.name, 80), quiz: pickQuiz(body.quiz) } : {};
    return upstream(res, { stage: 'report', token, ...extra }, 20000, (b) => ({ ...verdict(b), report: pickReport(b.report) }));
  }

  // one tap on a coaching button: the CRM moves the lead to "מתנה חינמית BMI תוכנית ליווי" and back to ליד חדש
  if (body.stage === 'coach') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-coach:' + ip, 6)) return send(res, 429, { error: 'rate_limited' });
    return upstream(res, { stage: 'coach', token, from: clip(body.from, 20), ...demo }, 10000, () => ({}));
  }

  if (body.stage === 'food') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-food:' + ip, 10)) return send(res, 429, { error: 'rate_limited' });
    const image = typeof body.image === 'string' ? body.image.replace(/^data:image\/\w+;base64,/, '') : '';
    if (!image || image.length > IMAGE_BODY) return send(res, 400, { error: 'invalid_image' });
    return upstream(res, { stage: 'food', token, image, mime: 'image/jpeg', ...demo }, 55000,
      (b) => ({ food: pickFood(b.food), scans: n(b.scans, 0, 100000) ?? 0, target: n(b.target, 0, 10000) }));
  }

  return send(res, 400, { error: 'invalid_stage' });
}
