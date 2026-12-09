// GET /api/bmi-manifest?t=<token>: the web app manifest of the personal calorie calculator. "Add to home screen" opens
// start_url, so the token goes in it: the calculator opens straight from the phone's home screen, already knowing who it is.
export default function handler(req, res) {
  const t = new URL(req.url, 'http://x').searchParams.get('t') || '';
  const token = /^[a-z0-9]{10}$/.test(t) ? t : '';
  res.statusCode = 200;
  res.setHeader('content-type', 'application/manifest+json; charset=utf-8');
  res.setHeader('cache-control', 'public, max-age=86400');
  res.end(JSON.stringify({
    name: 'מחשבון קלוריות SMITHFIT',
    short_name: 'מחשבון קלוריות',
    description: 'מצלמים את הצלחת ויודעים כמה קלוריות וחלבון יש בה',
    start_url: token ? `/bmi/calc?t=${token}` : '/bmi',
    scope: '/bmi',
    display: 'standalone',
    dir: 'rtl',
    lang: 'he',
    background_color: '#021c42',
    theme_color: '#021c42',
    icons: [
      { src: '/gift/assets/img/bmi/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/gift/assets/img/bmi/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/gift/assets/img/bmi/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }));
}
