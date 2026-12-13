/**
 * Cloudflare Worker in front of cameronchase.net (GitHub Pages).
 *
 *  1. POST /api/contact-email
 *     Verifies a reCAPTCHA v2 token with Google and only then returns the
 *     contact address, so the address never appears in the site's HTML.
 *  2. Every other request
 *     Proxied to the GitHub Pages origin unchanged, with HTTP security
 *     headers added (GitHub Pages cannot set response headers itself).
 *
 * Secrets (set with `wrangler secret put`, never committed):
 *   RECAPTCHA_SECRET   reCAPTCHA v2 secret key
 *   CONTACT_EMAIL      the address to reveal
 * Vars (wrangler.toml):
 *   ALLOWED_ORIGINS    comma-separated origins allowed to call the API
 *   ALLOWED_HOSTNAMES  comma-separated hostnames reCAPTCHA must report
 *
 * The Brandeis mirror sets the same headers in its .htaccess
 * (deploy-brandeis.sh). Keep the two lists in sync. (Only this copy allows
 * Cloudflare's analytics beacon; the Brandeis mirror isn't behind Cloudflare.)
 */

export const API_PATH = '/api/contact-email';
const SITEVERIFY = 'https://www.google.com/recaptcha/api/siteverify';

export const CSP = [
  "default-src 'none'",
  // Cloudflare Web Analytics injects its beacon on every proxied page;
  // it reports to /cdn-cgi/rum on this origin, covered by connect-src 'self'
  "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://static.cloudflareinsights.com",
  "style-src 'self'",
  "img-src 'self'",
  // per Google's reCAPTCHA FAQ: script-src, frame-src and connect-src entries
  "connect-src 'self' https://www.google.com/recaptcha/",
  "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

// The COSI 116A group project (a separate GitHub Pages repo served under this
// domain) needs three things the site-wide policy forbids: d3.csv builds its
// row objects with new Function ('unsafe-eval'), the page has inline style=""
// attributes, and it embeds an MP4 demo video. Loosened for that path only.
export const PROJECT_PREFIX = '/COSI116A-Group2-Final-Project/';
export const PROJECT_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval' https://static.cloudflareinsights.com",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

function withSecurityHeaders(response, csp = CSP) {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

function json(body, status, cors) {
  return withSecurityHeaders(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
    }),
  );
}

async function handleContactEmail(request, env) {
  const origin = request.headers.get('Origin');
  const allowedOrigins = list(env.ALLOWED_ORIGINS);
  // Same-origin POSTs still carry Origin; requests without one (curl,
  // scripts) are refused outright.
  if (!origin || !allowedOrigins.includes(origin)) {
    return json({ error: 'forbidden' }, 403, {});
  }
  const cors = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (request.method === 'OPTIONS') return withSecurityHeaders(new Response(null, { status: 204, headers: cors }));
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, { ...cors, Allow: 'POST, OPTIONS' });

  let token;
  try {
    ({ token } = await request.json());
  } catch {
    return json({ error: 'bad request' }, 400, cors);
  }
  // v2 tokens are a few hundred characters; reject anything odd before
  // spending a request on Google.
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
    return json({ error: 'bad request' }, 400, cors);
  }

  const form = new URLSearchParams({ secret: env.RECAPTCHA_SECRET, response: token });
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) form.set('remoteip', ip);

  let verdict;
  try {
    const r = await fetch(SITEVERIFY, { method: 'POST', body: form });
    verdict = await r.json();
  } catch {
    return json({ error: 'verification unavailable' }, 502, cors);
  }

  // Tokens are single-use, so a replayed token fails here. The hostname
  // check stops tokens solved on some other site that uses this key.
  if (!verdict.success || !list(env.ALLOWED_HOSTNAMES).includes(verdict.hostname)) {
    return json({ error: 'verification failed' }, 403, cors);
  }
  return json({ email: env.CONTACT_EMAIL }, 200, cors);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Redirect plain HTTP to HTTPS here, so it doesn't depend on
    // Cloudflare's "Always Use HTTPS" setting.
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === API_PATH) return handleContactEmail(request, env);
    // Pass through to GitHub Pages (a Worker's fetch to its own route
    // goes to the origin, not back into the Worker).
    const csp = url.pathname.startsWith(PROJECT_PREFIX) ? PROJECT_CSP : CSP;
    const res = withSecurityHeaders(await fetch(request), csp);
    // GitHub Pages sends "Access-Control-Allow-Origin: *" on everything;
    // no page needs to be readable cross-origin.
    res.headers.delete('Access-Control-Allow-Origin');
    return res;
  },
};
