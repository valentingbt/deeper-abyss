import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const html = await readFile(new URL('../scripts/spotlight/spotlight.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../scripts/spotlight/spotlight.css', import.meta.url), 'utf8');
const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];

test('spotlight inline script parses', () => {
  assert.ok(script, 'inline script should exist');
  assert.doesNotThrow(() => new vm.Script(script));
});

test('carousel renders are cancellable and self-scheduled', () => {
  assert.doesNotMatch(script, /setInterval\s*\(/);
  assert.match(script, /AbortController/);
  assert.match(script, /renderSequence/);
});

test('spotlight lifecycle pauses hidden work', () => {
  assert.match(script, /visibilitychange/);
  assert.match(script, /pagehide/);
  assert.match(script, /action === 'pause'/);
  assert.match(loader, /postMessage/);
  assert.match(loader, /indexPage/);
  assert.match(loader, /isRouteVisible/);
  assert.match(loader, /favoritesActive/);
  assert.match(loader, /isConnected/);
  assert.match(loader, /abyss-spotlight-visible/);
  assert.match(loader, /if \(!iframe \|\| !iframe\.isConnected\) \{\s*clearSpotlightLifecycle\(\)/);
  assert.match(loader, /var ancestor = indexPage\.parentElement/);
  assert.match(loader, /function clearSpotlightLifecycle\(\)/);
  assert.match(loader, /if \(!indexPage\) \{\s*clearSpotlightLifecycle\(\)/);
});

test('spotlight does not override Jellyfin theme storage', () => {
  assert.doesNotMatch(loader, /Storage\.prototype\.setItem/);
  assert.doesNotMatch(loader, /forceDarkTheme/);
});

test('image requests are bounded and cached', () => {
  assert.match(script, /maxWidth=/);
  assert.match(script, /maxHeight=/);
  assert.match(script, /imageCache/);
});

test('spotlight avoids known paint and accessibility regressions', () => {
  assert.doesNotMatch(css, /transition:\s*all/);
  assert.doesNotMatch(css, /--webkit-backdrop-filter/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /id="clickzone"[^>]*aria-label=/);
});

test('the facts under the logo read as text, in the order of the details pages', () => {
  const section = script.slice(script.indexOf("const meta = $('meta')"), script.indexOf('meta section failed'));
  const order = ['item.ProductionYear', 'formatRuntime(item.RunTimeTicks)', 'item.OfficialRating', 'item.CommunityRating'].map(field => section.indexOf(field));
  assert.ok(order.every(position => position > 0), 'a fact is missing');
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(css, /\.meta-pill/);
  assert.doesNotMatch(css.match(/\.meta-fact \{[^}]*\}/)[0], /background|border/);
  assert.match(css, /\.meta-age \{[^}]*border: 1px solid/);
});

test('TVs: the banner knows it is on a TV and lets the remote in and out', () => {
  // Jellyfin puts the layout class on <html>.
  assert.match(script, /documentElement\.classList\.contains\('layout-tv'\)/);
  assert.match(script, /window\.addEventListener\('blur'/);
  assert.match(script, /document\.hasFocus\(\)\) enterTvFocus/);
  // Leaving for another page must not pull the focus away from it.
  const pause = script.slice(script.indexOf('function pause()'), script.indexOf('async function resume()'));
  assert.doesNotMatch(pause, /leaveWidget/);
  assert.match(loader, /if \(!document\.documentElement\.classList\.contains\("layout-tv"\)\) return;/);
  assert.match(loader, /FOCUSABLE_SELECTOR = \["input", "textarea", "select", "button", "a"\]/);
});

test('TVs: down and up reach the closest row, then its closest element', () => {
  const source = loader.slice(loader.indexOf('  function isPast('), loader.indexOf('  // The banner lies under'));
  const nearest = new Function(`${source}; return nearestFocusable;`)();
  const box = (name, left, top, width, height) => ({
    name,
    getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height })
  });
  const pool = [box('search', 1650, 30, 55, 55), box('home', 819, 114, 120, 46), box('favorites', 948, 114, 152, 46),
    box('row 1', 70, 825, 450, 320), box('row 2, card 1', 70, 1300, 300, 480), box('row 2, card 3', 669, 1300, 300, 480)];
  const dot = box('dot', 895, 700, 28, 9).getBoundingClientRect();
  assert.equal(nearest(dot, 'down', pool).name, 'row 1');
  assert.equal(nearest(dot, 'up', pool).name, 'home');
  assert.equal(nearest(pool[3].getBoundingClientRect(), 'down', pool).name, 'row 2, card 1');
  assert.equal(nearest(pool[0].getBoundingClientRect(), 'up', pool), null);
});

test('the update notice: from the plugin only a restart is asked for, and GitHub is not contacted', async () => {
  const source = script.slice(script.indexOf('async function checkForUpdate'), script.indexOf('Updates are optional')) + '*/ } }';
  async function run(pathname, replies) {
    const asked = [], nodes = {};
    const $ = id => nodes[id] ??= { style: {}, classList: { add() {}, remove() {} }, addEventListener() {} };
    const store = { getItem: () => null, setItem() {} };
    const fetch = async url => { asked.push(url); return { ok: true, json: async () => replies }; };
    const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
    const check = new Function('$', 't', 'fetch', 'window', 'sessionStorage', 'localStorage', 'isAdminUser', 'authHeaders', 'semverGt', 'ABYSS_SPOTLIGHT_VERSION', 'requestAnimationFrame', `${source}; return checkForUpdate;`)(
      $, (key, value) => `${key} ${value}`, fetch, { location: { pathname } }, store, store, async () => true, () => ({}), newer, '1.2.0', run => run());
    await check('http://tv.lan', 'token', 'me');
    return { asked, text: nodes['update-text']?.textContent };
  }
  assert.deepEqual(await run('/DeeperAbyss/ui/spotlight.html', { Pending: '1.3.0' }), { asked: ['http://tv.lan/DeeperAbyss/Update'], text: 'updateReady 1.3.0' });
  assert.equal((await run('/jellyfin/DeeperAbyss/ui/spotlight.html', {})).text, undefined);
  assert.deepEqual(await run('/web/ui/spotlight.html', { tag_name: 'v1.3.0' }), { asked: ['https://api.github.com/repos/valentingbt/deeper-abyss/releases/latest'], text: 'updateAvailable 1.3.0' });
});
