// Run with `npm test` in worker/. Google and GitHub Pages are mocked.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { API_PATH, SECURITY_HEADERS } from '../src/index.js';

const env = {
  RECAPTCHA_SECRET: 'test-secret',
  CONTACT_EMAIL: 'someone@example.com',
  ALLOWED_ORIGINS: 'https://cameronchase.net,https://www.cs.brandeis.edu',
  ALLOWED_HOSTNAMES: 'cameronchase.net,www.cs.brandeis.edu',
};
const TOKEN = 'x'.repeat(400);
const API = 'https://cameronchase.net' + API_PATH;

let calls;
let verdict;
beforeEach(() => {
  calls = [];
  verdict = { success: true, hostname: 'cameronchase.net' };
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push({ url, init });
    if (url.startsWith('https://www.google.com/recaptcha/api/siteverify')) {
      return new Response(JSON.stringify(verdict), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('<html>page</html>', {
      headers: { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' },
    });
  };
});

const post = (body, origin = 'https://cameronchase.net', extra = {}) =>
  new Request(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...extra },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const assertSecurityHeaders = (res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(res.headers.get(k), v, k);
};

test('valid token from the main site returns the email', async () => {
  const res = await worker.fetch(post({ token: TOKEN }, 'https://cameronchase.net', { 'CF-Connecting-IP': '203.0.113.7' }), env);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { email: 'someone@example.com' });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://cameronchase.net');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assertSecurityHeaders(res);
  // secret, token and visitor IP went to Google
  const sent = new URLSearchParams(String(calls[0].init.body));
  assert.equal(sent.get('secret'), 'test-secret');
  assert.equal(sent.get('response'), TOKEN);
  assert.equal(sent.get('remoteip'), '203.0.113.7');
});

test('Brandeis mirror is an allowed cross-origin caller', async () => {
  verdict.hostname = 'www.cs.brandeis.edu';
  const res = await worker.fetch(post({ token: TOKEN }, 'https://www.cs.brandeis.edu'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://www.cs.brandeis.edu');
});

test('CORS preflight from an allowed origin', async () => {
  const req = new Request(API, { method: 'OPTIONS', headers: { Origin: 'https://www.cs.brandeis.edu' } });
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://www.cs.brandeis.edu');
  assert.equal(res.headers.get('Access-Control-Allow-Methods'), 'POST');
  assertSecurityHeaders(res);
  assert.equal(calls.length, 0);
});

test('failed captcha does not reveal the email', async () => {
  verdict = { success: false, 'error-codes': ['invalid-input-response'] };
  const res = await worker.fetch(post({ token: TOKEN }), env);
  assert.equal(res.status, 403);
  assert.ok(!(await res.text()).includes('someone@example.com'));
});

test('token solved on another hostname is refused', async () => {
  verdict = { success: true, hostname: 'evil.example' };
  const res = await worker.fetch(post({ token: TOKEN }), env);
  assert.equal(res.status, 403);
});

test('unknown or missing Origin is refused before calling Google', async () => {
  for (const origin of ['https://evil.example', null]) {
    const res = await worker.fetch(post({ token: TOKEN }, origin), env);
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  }
  assert.equal(calls.length, 0);
});

test('malformed bodies and tokens are rejected before calling Google', async () => {
  for (const body of ['not json', {}, { token: 42 }, { token: 'short' }, { token: 'x'.repeat(5000) }]) {
    const res = await worker.fetch(post(body), env);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(calls.length, 0);
});

test('GET on the API path is not allowed', async () => {
  const res = await worker.fetch(new Request(API, { headers: { Origin: 'https://cameronchase.net' } }), env);
  assert.equal(res.status, 405);
});

test('Google outage returns 502, not the email', async () => {
  globalThis.fetch = async () => { throw new Error('network down'); };
  const res = await worker.fetch(post({ token: TOKEN }), env);
  assert.equal(res.status, 502);
});

test('pages are proxied with security headers added', async () => {
  const res = await worker.fetch(new Request('https://cameronchase.net/research.html'), env);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '<html>page</html>');
  assert.equal(calls[0].url, 'https://cameronchase.net/research.html');
  assertSecurityHeaders(res);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

test('only the group project path gets the looser CSP', async () => {
  const { CSP, PROJECT_CSP } = await import('../src/index.js');
  const project = await worker.fetch(new Request('https://cameronchase.net/COSI116A-Group2-Final-Project/'), env);
  assert.equal(project.headers.get('Content-Security-Policy'), PROJECT_CSP);
  assert.equal(project.headers.get('X-Frame-Options'), 'DENY');
  for (const p of ['/research.html', '/COSI116A-Group2-Final-Project-evil/', '/x/COSI116A-Group2-Final-Project/']) {
    const res = await worker.fetch(new Request('https://cameronchase.net' + p), env);
    assert.equal(res.headers.get('Content-Security-Policy'), CSP, p);
  }
  assert.ok(!CSP.includes('unsafe'));
});

test('plain HTTP is redirected to HTTPS, path and query kept, origin never called', async () => {
  for (const u of ['http://cameronchase.net/research.html?x=1', 'http://cameronchase.net' + API_PATH]) {
    const res = await worker.fetch(new Request(u, { method: 'GET' }), env);
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('Location'), u.replace('http:', 'https:'));
  }
  assert.equal(calls.length, 0);
});
