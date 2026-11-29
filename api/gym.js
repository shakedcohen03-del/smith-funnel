// POST /api/gym: the SmithFit gym page (/gym). stage "gym" = the free intro training popup, stage "coaching" = the
// thank-you page form for Smith's online coaching. Forwards server to server to the CRM (/api/landing/gym).
import { proxy, clip, param, normalizeIsraeliMobile } from './_lib.js';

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
  const src = body.tracking && typeof body.tracking === 'object' && !Array.isArray(body.tracking) ? body.tracking : {};
  const tracking = {};
  for (const key of TRACKING_KEYS) {
    const v = param(src[key], 300);
    if (v) tracking[key] = v;
  }
  if (Object.keys(tracking).length) payload.tracking = tracking;
  return { payload };
}

export default async function handler(req, res) {
  return proxy(req, res, { name: 'gym', path: '/api/landing/gym', honeypot: true, build: buildGym });
}
