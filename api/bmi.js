// POST /api/bmi: the BMI gift (bmi.yachadsmith.com). stage=lead creates the lead in the CRM (source "מתנה חינמית BMI") and
// hands back the personal token + the result; stage=status reads the result by token (the calculator saved on the home
// screen); stage=report gets the personal report the AI writes; stage=food sends one photo of a plate and gets back what is
// in it; stage=coach is the one-tap coaching request.
// Server to server like /api/gift (./_lib.js):
// the browser never sees the CRM address or key, and only known fields come back.
import { readJson, send, clip, param, metaId, normalizeIsraeliMobile, rateLimited, clientIp, honeypotFilled, forward } from './_lib.js';

const TOKEN_RE = /^[a-z0-9]{10}$/;
const TRACKING_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'ttclid', 'ttp', 'ref', 'lead_event_id'];
const ACTIVITY = ['sit', 'light', 'train', 'active'];
const WHEN = ['now', 'month', 'later', 'browse'];
const ANSWER_KEYS = ['dream', 'lose', 'pain', 'sleep', 'food', 'mirror', 'tried', 'why'];

function pickReport(r) {
  if (!r || typeof r !== 'object') return null;
  return {
    headline: clip(r.headline, 160), diagnosis: clip(r.diagnosis, 800), blocker: clip(r.blocker, 400),
    insights: (Array.isArray(r.insights) ? r.insights : []).slice(0, 3).map((i) => clip(i, 400)).filter(Boolean),
    first_step: clip(r.first_step, 500), next: clip(r.next, 400),
  };
}
const PASS = new Set(['invalid_name', 'invalid_phone', 'invalid_quiz', 'invalid_token', 'invalid_image', 'quota', 'ai_failed']);
const IMAGE_BODY = 3 * 1024 * 1024;

const n = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };

function pickResult(r) {
  if (!r || typeof r !== 'object') return null;
  const healthy = Array.isArray(r.healthy) ? r.healthy.slice(0, 2).map((x) => n(x, 0, 400)) : [null, null];
  return {
    bmi: n(r.bmi, 5, 120), level: clip(r.level, 10), label: clip(r.label, 30), healthy,
    over: n(r.over, 0, 300), fat: n(r.fat, 0, 80), tdee: n(r.tdee, 0, 10000), cut: n(r.cut, 0, 10000),
    per_week: n(r.per_week, 0, 5), weeks: n(r.weeks, 0, 2000),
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

  if (body.stage === 'lead') {
    if (honeypotFilled(body)) return send(res, 200, { ok: true, token: null, result: null });
    if (rateLimited('bmi-lead:' + ip, 8)) return send(res, 429, { error: 'rate_limited' });
    const name = clip(body.name, 80);
    if (name.length < 2) return send(res, 400, { error: 'invalid_name' });
    const phone = normalizeIsraeliMobile(body.phone);
    if (!phone) return send(res, 400, { error: 'invalid_phone' });
    const q = body.quiz && typeof body.quiz === 'object' ? body.quiz : {};
    const a = q.answers && typeof q.answers === 'object' ? q.answers : {};
    const answers = {};
    for (const k of ANSWER_KEYS) { const v = clip(a[k], 120); if (v) answers[k] = v; }
    const quiz = {
      gender: q.gender === 'אישה' ? 'אישה' : q.gender === 'גבר' ? 'גבר' : '',
      age: n(q.age, 14, 90), height: n(q.height, 130, 230), weight: n(q.weight, 35, 300),
      activity: ACTIVITY.includes(q.activity) ? q.activity : '',
      ...(WHEN.includes(q.when) ? { when: q.when } : {}), answers,
    };
    if (!quiz.gender || !quiz.age || !quiz.height || !quiz.weight || !quiz.activity) return send(res, 400, { error: 'invalid_quiz' });
    return upstream(res, { stage: 'lead', name, phone, quiz, tracking: tracking(body.tracking) }, 12000,
      (b) => ({ token: TOKEN_RE.test(b.token) ? b.token : null, result: pickResult(b.result) }));
  }

  if (body.stage === 'status') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-status:' + ip, 30)) return send(res, 429, { error: 'rate_limited' });
    return upstream(res, { stage: 'status', token }, 8000, (b) => ({
      result: pickResult(b.result), gender: clip(b.gender, 10), name: clip(b.name, 40), report: pickReport(b.report),
      scans: n(b.scans, 0, 100000) ?? 0, coached: b.coached === true,
    }));
  }

  // the personal report the AI writes (10-20 seconds the first time, then it is kept in the CRM)
  if (body.stage === 'report') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-report:' + ip, 6)) return send(res, 429, { error: 'rate_limited' });
    return upstream(res, { stage: 'report', token }, 55000, (b) => ({ report: pickReport(b.report) }));
  }

  // one tap on a coaching button: the CRM moves the lead to "מתנה חינמית BMI תוכנית ליווי" and back to ליד חדש
  if (body.stage === 'coach') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-coach:' + ip, 6)) return send(res, 429, { error: 'rate_limited' });
    return upstream(res, { stage: 'coach', token, from: clip(body.from, 20) }, 10000, () => ({}));
  }

  if (body.stage === 'food') {
    if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
    if (rateLimited('bmi-food:' + ip, 10)) return send(res, 429, { error: 'rate_limited' });
    const image = typeof body.image === 'string' ? body.image.replace(/^data:image\/\w+;base64,/, '') : '';
    if (!image || image.length > IMAGE_BODY) return send(res, 400, { error: 'invalid_image' });
    return upstream(res, { stage: 'food', token, image, mime: 'image/jpeg' }, 55000,
      (b) => ({ food: pickFood(b.food), scans: n(b.scans, 0, 100000) ?? 0, target: n(b.target, 0, 10000) }));
  }

  return send(res, 400, { error: 'invalid_stage' });
}
