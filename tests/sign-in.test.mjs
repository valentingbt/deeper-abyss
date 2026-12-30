import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const source = loader.slice(loader.indexOf('\n// Sign-in page.'));

// The block runs with just enough of a page; `inside` gives access to its functions
function run(more = {}) {
  const timers = [];
  const window = { ...more };
  vm.runInNewContext(source.replace('  // ---- The page ----', '  window.inside = { qrMatrix, spaced, phoneAddress, follow };\n'), {
    window, document: { hidden: false, documentElement: { lang: 'fr' }, addEventListener() {}, querySelector: () => null }, location: { hash: '#/login' }, localStorage: { getItem: () => null },
    setTimeout: (action, delay) => { timers.push({ action, delay }); return timers.length; }, Date: more.Date || Date, Promise, TextEncoder, Uint8Array, console
  });
  const settle = async () => { for (let i = 0; i < 10; i++) await null; };
  return { ...window.inside, timers, settle, next: async () => { await settle(); timers.shift()?.action(); await settle(); } };
}
const drawn = matrix => matrix.map(row => Array.from(row, dark => (dark ? '#' : '.')).join('')).join('\n');

test('the QR code has the size and the fixed marks of its version', () => {
  const { qrMatrix } = run();
  for (const [length, size] of [[10, 21], [25, 25], [60, 33], [100, 41], [200, 57]]) {
    const matrix = qrMatrix('a'.repeat(length));
    assert.equal(matrix.length, size, `${length} characters`);
    const rows = drawn(matrix).split('\n');
    for (const row of [rows[0], rows[6]]) assert.ok(row.startsWith('#######.') && row.endsWith('.#######'));
    assert.ok(rows[size - 1].startsWith('#######.'));
    assert.equal(rows[size - 8][8], '#'); // the module that is always dark
  }
  assert.equal(qrMatrix('a'.repeat(400)), null); // too long: the code alone is shown
});

test('the QR code of a known address does not change', () => {
  const { qrMatrix } = run();
  const print = createHash('sha256').update(drawn(qrMatrix('http://192.168.1.10:8096/web/#/quickconnect?code=482915'))).digest('hex').slice(0, 16);
  assert.equal(print, '78cfed478cecc5ec'); // read back by a QR reader when it was written
});

test('the code is easy to read out, and the phone gets an address it can open', () => {
  const { spaced, phoneAddress } = run();
  assert.equal(spaced('482915'), '482 915');
  assert.equal(phoneAddress('http://192.168.1.10:8096', '482915'), 'http://192.168.1.10:8096/web/#/quickconnect?code=482915');
  assert.equal(phoneAddress('https://example.org/jellyfin/', '1'), 'https://example.org/jellyfin/web/#/quickconnect?code=1');
  for (const own of ['http://localhost:8096', 'http://127.0.0.1:8096', 'http://[::1]:8096', 'file:///usr']) assert.equal(phoneAddress(own, '1'), null, own);
});

function server(answers) {
  const calls = [];
  let codes = 0;
  return {
    calls,
    getUrl: path => path,
    ajax: async ({ url }) => { calls.push(url); codes++; return { json: async () => ({ Code: '00000' + codes, Secret: 's' + codes }) }; },
    getJSON: async url => { calls.push(url); const answer = answers.shift(); if (answer instanceof Error || answer?.status) throw answer; return { Authenticated: !!answer }; },
    quickConnect: async secret => { calls.push('sign in ' + secret); return { User: { Id: 'u' }, AccessToken: 't' }; }
  };
}

test('the code signs in once it is approved', async () => {
  const { follow, next, settle } = run();
  const api = server([false, true]), shown = [], done = [];
  follow(api, () => true, { code: code => shown.push(code), done: result => done.push(result.AccessToken), pause() {}, lost() {} });
  await next(); await next(); await settle();
  assert.deepEqual(shown, ['000001']);
  assert.deepEqual(done, ['t']);
  assert.equal(api.calls.at(-1), 'sign in s1');
});

test('an expired code is replaced, a short network failure is not', async () => {
  const { follow, next } = run();
  const shown = [];
  follow(server([new Error('network'), false, { status: 404 }, false]), () => true, { code: code => shown.push(code), done() {}, pause() {}, lost() {} });
  await next(); await next();
  assert.deepEqual(shown, ['000001']);
  await next(); await next();
  assert.deepEqual(shown, ['000001', '000002']);
});

test('nothing is asked any more once the page is left, or after half an hour', async () => {
  let here = true, now = 0;
  const left = run();
  const api = server([false, false, false]);
  left.follow(api, () => here, { code() {}, done() {}, pause() {}, lost() {} });
  await left.next();
  const before = api.calls.length;
  here = false;
  await left.next();
  assert.equal(api.calls.length, before);
  assert.equal(left.timers.length, 0);

  const long = run({ Date: { now: () => now } });
  const paused = [];
  long.follow(server([false, false, false]), () => true, { code() {}, done() {}, pause: () => paused.push(1), lost() {} });
  await long.next();
  now = 31 * 60000;
  await long.next();
  assert.deepEqual(paused, [1]);
  assert.equal(long.timers.length, 0);
});

test('a server that gives no code leaves the button of Jellyfin', async () => {
  const { follow, settle } = run();
  const api = server([]), lost = [];
  api.ajax = async () => { throw new Error('off'); };
  follow(api, () => true, { code() {}, done() {}, pause() {}, lost: () => lost.push(1) });
  await settle();
  assert.deepEqual(lost, [1]);
});

test('the sign-in page keeps everything Jellyfin puts there', () => {
  const section = css.slice(css.indexOf('/* 11. LOGIN PAGE */'), css.indexOf('/* 12. '));
  assert.match(section, /--abyss-login: 1/);
  for (const name of ['btnForgotPassword', 'btnSelectServer', 'btnManual', 'btnCancel', 'checkboxContainer', 'loginDisclaimer']) {
    assert.doesNotMatch(section, new RegExp(`\\.${name}[^{}]*\\{[^}]*display: none`), name);
  }
});
