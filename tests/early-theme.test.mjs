import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const source = loader.match(/\/\/ --- Early theme ---\n([\s\S]*?)\/\/ --- End of early theme ---/)?.[1] || '';
const CSS = "@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.3/abyss.css');";

// A page reduced to what the script touches: styles, storage, one request, a clock.
function page({ css = CSS, status = 200, type = 'text/css; charset=utf-8', storage = {}, src = 'http://tv.lan/jellyfin/web/ui/spotlight-loader.js?v=1.1.3', hash = '#/home' } = {}) {
  const styles = [], asked = [], timers = [];
  let now = 0;
  const add = (textContent, loaded = true) => {
    const style = { textContent, sheet: { cssRules: [{ type: 3, styleSheet: loaded ? {} : null }] }, remove() { styles.splice(styles.indexOf(style), 1); } };
    styles.push(style);
    return style;
  };
  const document = {
    currentScript: { src },
    createElement: () => add('', true),
    querySelectorAll: () => [...styles],
    body: { insertBefore() {} }
  };
  class XMLHttpRequest {
    open(method, url) { asked.push(url); }
    getResponseHeader() { return type; }
    send() { this.status = status; this.responseText = css; this.onload(); }
  }
  const window = {}, location = { hash };
  const setInterval = (run, every) => timers.push({ run, every, next: every });
  const clearInterval = id => { timers[id - 1] = null; };
  new Function('window', 'document', 'localStorage', 'XMLHttpRequest', 'setInterval', 'clearInterval', 'Date', 'location', source)(
    window, document, { getItem: key => storage[key] ?? null }, XMLHttpRequest, setInterval, clearInterval, { now: () => now }, location);
  return {
    styles, asked, window, add, location,
    wait(seconds) {
      for (const end = now + seconds * 1000; now < end;) {
        now += 100;
        for (const timer of timers) if (timer && now >= timer.next) { timer.next += timer.every; timer.run(); }
      }
    }
  };
}
const signedIn = more => ({ jellyfin_credentials: JSON.stringify({ Servers: [{ UserId: 'old', DateLastAccessed: 1 }, { UserId: 'me', DateLastAccessed: 2 }] }), ...more });

test('the theme is asked for at once, next to the web client, without waiting for Jellyfin', () => {
  const { styles, asked } = page();
  assert.deepEqual(asked, ['http://tv.lan/jellyfin/Branding/Css']);
  assert.deepEqual(styles.map(style => style.textContent), [CSS]);
});

test('it gives way once the copy of Jellyfin is ready, and not before', () => {
  const p = page(), early = p.styles[0];
  p.window.ApiClient = {};
  p.wait(5);
  assert.ok(p.styles.includes(early), 'Jellyfin has not put its own copy yet');
  const own = p.add(CSS, false);
  p.wait(5);
  assert.ok(p.styles.includes(early), 'the copy of Jellyfin is still downloading');
  own.sheet.cssRules[0].styleSheet = {};
  p.wait(3);
  assert.deepEqual(p.styles, [own]);
});

test('an older copy remembered by Jellyfin does not make it leave early', () => {
  const p = page(), early = p.styles[0];
  p.window.ApiClient = {};
  p.add(CSS.replace('1.1.3', '1.1.2'));
  p.wait(10);
  assert.ok(p.styles.includes(early));
});

test('it never stays for good when Jellyfin shows something else', () => {
  const p = page();
  p.wait(120);
  assert.equal(p.styles.length, 1, 'a slow device is still starting');
  p.window.ApiClient = {};
  p.wait(35);
  assert.equal(p.styles.length, 0);
});

test('a device where the user turned the server theme off is left alone', () => {
  assert.deepEqual(page({ storage: signedIn({ 'me-disableCustomCss': 'true' }) }).asked, []);
  assert.equal(page({ storage: signedIn({ 'me-disableCustomCss': 'false' }) }).asked.length, 1);
  assert.equal(page({ storage: signedIn({ 'old-disableCustomCss': 'true' }) }).asked.length, 1);
  assert.equal(page({ storage: { jellyfin_credentials: 'broken' } }).asked.length, 1);
});

test('an empty theme, an error or a web page in its place adds nothing', () => {
  assert.equal(page({ css: '' }).styles.length, 0);
  assert.equal(page({ status: 404 }).styles.length, 0);
  assert.equal(page({ type: 'text/html' }).styles.length, 0);
});

test('the administration keeps the look of Jellyfin, which puts no custom CSS there', () => {
  for (const hash of ['#/dashboard', '#/dashboard/plugins/6d0b?name=Deeper%20Abyss', '#/metadata', '#/configurationpage?name=Deeper%20Abyss']) {
    assert.equal(page({ hash }).styles[0].media, 'not all', hash);
  }
  for (const hash of ['', '#/home', '#/details?id=1&from=/dashboard', '#/mypreferencesmenu']) {
    assert.notEqual(page({ hash }).styles[0].media, 'not all', hash);
  }
});

test('opened on the dashboard, the theme waits there for the next page', () => {
  const p = page({ hash: '#/dashboard' }), early = p.styles[0];
  p.window.ApiClient = {};
  p.wait(120);
  assert.equal(early.media, 'not all');
  p.location.hash = '#/home';
  p.wait(1);
  assert.equal(early.media, '');
  const own = p.add(CSS);
  p.wait(3);
  assert.deepEqual(p.styles, [own]);
});
