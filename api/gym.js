// POST /api/gym: the SmithFit gym page (/gym). stage "gym" = a booking in the calendar (visit_date + visit_time + kind, the CRM
// checks the opening hours and the places left) or the price/deal popup without a time. stage "coaching" = the
// thank-you page form for Smith's online coaching. Forwards server to server to the CRM (/api/landing/gym).
// GET /api/gym: the free and full hours of the next two weeks, {ok, days: [{ymd, free: [6,7], full: [18]}]}.
import { proxy, forward, send, rateLimited, clientIp, clip, param, normalizeIsraeliMobile } from './_lib.js';

const STAGES = new Set(['gym', 'coaching']);
const TRACKING_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ref', 'landing_url'];

function buildGym(body) {
  const stage = STAGES.has(body.stage) ? body.stage : '';
  if (!stage) return { error: 'invalid_stage' };
  const name = clip(body.name, 80);
  if (name.length < 2) return { error: 'invalid_name' };
  const phone = normalizeIsraeliMobile(body.phone);
  if (!phone) return { error: 'invalid_phone' };
  const payload = { stage, name, phone };
  const message = clip(body.message, 600);
  if (stage === 'gym' && message) payload.message = message;
  if (stage === 'gym' && (body.visit_date || body.visit_time)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.visit_date) || !/^\d{2}:00$/.test(body.visit_time)) return { error: 'invalid_slot' };
    // 'kind' came with the wartime calendar: an old open tab without it still offers the free trial, which is closed
    if (body.kind !== 'single' && body.kind !== 'member') return { error: 'invalid_slot' };
    payload.kind = body.kind;
    payload.visit_date = body.visit_date;
    payload.visit_time = body.visit_time;
  }
  const src = body.tracking && typeof body.tracking === 'object' && !Array.isArray(body.tracking) ? body.tracking : {};
  const tracking = {};
  for (const key of TRACKING_KEYS) {
    const v = param(src[key], 300);
    if (v) tracking[key] = v;
  }
  if (Object.keys(tracking).length) payload.tracking = tracking;
  return { payload };
}

async function slots(req, res) {
  if (rateLimited(`gym-slots:${clientIp(req)}`, 40)) return send(res, 429, { error: 'rate_limited' });
  try {
    const { status, body } = await forward('/api/landing/gym', { stage: 'slots' });
    const hours = (l) => (Array.isArray(l) ? l.filter((h) => Number.isInteger(h) && h >= 0 && h < 24) : []);
    if (status === 200 && Array.isArray(body?.days)) {
      const days = body.days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d?.ymd)).map((d) => ({ ymd: d.ymd, free: hours(d.free), full: hours(d.full) }));
      return send(res, 200, { ok: true, days });
    }
    console.error(`[gym] slots answered ${status}`);
  } catch (err) {
    console.error(`[gym] slots unreachable: ${err?.name || 'Error'}`);
  }
  return send(res, 502, { error: 'upstream_unavailable' });
}

export default async function handler(req, res) {
  if (req.method === 'GET') return slots(req, res);
  return proxy(req, res, { name: 'gym', path: '/api/landing/gym', honeypot: true, build: buildGym });
}
