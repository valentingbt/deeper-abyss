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
  assert.match(loader, /if \(!place\) \{\s*clearSpotlightLifecycle\(\)/);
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

test('TV apps: the banner asks the page around it, not the app that page is shown in', () => {
  // The LG app shows Jellyfin in a frame of its own page, which the banner may not read.
  const cut = (from, to) => script.slice(script.indexOf(from), script.indexOf(to));
  const functions = cut('function isTvLayout()', 'const tvMode =') + cut('function normalizeAddress(', 'function getAuth(') + cut('function navigateTo(', '// Jellyfin prepares each size');
  const location = { protocol: 'http:', host: 'tv.test:8096', origin: 'http://tv.test:8096', pathname: '/jellyfin/web/', hash: '#/home' };
  const parent = { location, document: { documentElement: { classList: { contains: name => name === 'layout-tv' } } } };
  const window = { parent, location: { origin: location.origin, hash: '' }, get top() { throw new Error('another origin'); } };
  const banner = vm.runInNewContext(`${functions}; ({ isTvLayout, getBaseUrl, navigateTo })`, { window, URL, localStorage: { getItem: () => null } });
  assert.equal(banner.isTvLayout(), true);
  assert.equal(banner.getBaseUrl(), 'http://tv.test:8096/jellyfin');
  banner.navigateTo('#/details?id=1');
  assert.equal(location.hash, '#/details?id=1');
  assert.doesNotMatch(script, /window\.top\b/);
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

const chooseFeatured = new Function(`${script.slice(script.indexOf('function chooseFeatured'), script.indexOf('// Kept in the browser by'))}; return chooseFeatured;`)();
const NOW = Date.parse('2026-12-25T12:00:00Z');
const title = (name, more = {}) => ({ Id: name, Name: name, Type: 'Movie', ProductionYear: 2020, DateCreated: '2026-12-20T00:00:00Z', BackdropImageTags: ['x'], UserData: {}, ...more });
const names = items => items.map(item => item.Name);

test('banner: the Top 10 and the latest additions take turns, seven titles at most', () => {
  const top = 'ABCDEF'.split('').map(name => title(name));
  const recent = ['A', 'u', 'v', 'w', 'x', 'y'].map(name => title(name));
  const chosen = chooseFeatured({ top, recent }, NOW);
  assert.deepEqual(names(chosen), ['A', 'u', 'B', 'v', 'C', 'w', 'D']);
  assert.deepEqual(chosen.map(item => item._why), ['top', 'new', 'top', 'new', 'top', 'new', 'top']);
  assert.deepEqual(chosen.filter(item => item._rank).map(item => item._rank), [1, 2, 3, 4]);
});

test('banner: what is seen or started stays out, and the ranks do not move', () => {
  const top = [title('A', { UserData: { Played: true } }), title('B', { UserData: { PlaybackPositionTicks: 5 } }), title('C'), title('D'), title('E')];
  const series = title('S', { Type: 'Series', RecursiveItemCount: 10, UserData: { UnplayedItemCount: 9 } });
  const started = title('T', { Type: 'Series', RecursiveItemCount: 3, UserData: { UnplayedItemCount: 3 } });
  const chosen = chooseFeatured({ top, recent: [series, started, title('B', { Id: 'B in 4K', Width: 3840 }), title('n')], resume: [{ Id: 'e', SeriesId: 'T' }] }, NOW);
  assert.deepEqual(names(chosen.filter(item => item._why)), ['C', 'n', 'D', 'E']);
  assert.equal(chosen[0]._rank, 3);
});

test('banner: without a Top 10, the latest additions; "New" lasts thirty days', () => {
  const recent = [title('new'), title('old', { DateCreated: '2026-11-01T00:00:00Z' }), title('twice', { Id: 'hd', Width: 1920 }), title('twice', { Id: '4k', Width: 3840 }), title('no picture', { BackdropImageTags: [] })];
  const chosen = chooseFeatured({ top: [title('A')], recent, older: [title('older'), title('new')] }, NOW);
  assert.deepEqual(chosen.map(item => [item.Name, item._why]), [['new', 'new'], ['old', 'discover'], ['twice', 'new'], ['older', 'discover']]);
  assert.equal(chosen[2].Id, '4k');
});

test('banner: when everything has been seen it is not empty, and says nothing', () => {
  const recent = 'ABCDEFGH'.split('').map(name => title(name, { UserData: { Played: true } }));
  const chosen = chooseFeatured({ recent }, NOW);
  assert.equal(chosen.length, 5);
  assert.ok(chosen.every(item => item._why === null));
  assert.deepEqual(chooseFeatured({}, NOW), []);
});

test('backdrops come in a few sizes, so that the server has them ready for everyone', () => {
  const backdropWidth = new Function(`${script.match(/function backdropWidth[\s\S]*?\n\t\t\t}/)[0]}; return backdropWidth;`)();
  assert.equal(backdropWidth(1621, 911, 1), 1920);
  assert.equal(backdropWidth(1613, 907, 1), 1920);
  assert.equal(backdropWidth(1920, 1080, 1), 1920);
  assert.equal(backdropWidth(1280, 720, 1), 1280);
  assert.equal(backdropWidth(412, 720, 2), 2560); // a tall phone needs the height
  assert.equal(backdropWidth(3840, 1100, 2), 2560);
});
