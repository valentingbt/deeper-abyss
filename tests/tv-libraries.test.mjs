import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const source = loader.slice(loader.indexOf('\n// Libraries in the tabs of the TV home page.'), loader.indexOf('\n// Episode list on the series page'));

// Just enough of a page: the bar of Jellyfin with its own two tabs
class Node {
  constructor(cls = '', text = '') {
    const classes = new Set(cls.split(' ').filter(Boolean));
    Object.assign(this, { children: [], parentNode: null, attributes: {}, listeners: {}, textContent: text });
    this.classList = { add: (...names) => names.forEach(name => classes.add(name)), contains: name => classes.has(name) };
  }
  get nextSibling() { return this.parentNode.children[this.parentNode.children.indexOf(this) + 1] || null; }
  get firstChild() { return this.children[0]; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(type, action) { this.listeners[type] = action; }
  insertBefore(node, before) { node.parentNode = this; this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, node); }
  appendChild(node) { this.insertBefore(node, null); }
  remove() { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); }
  querySelectorAll(selector) { return this.children.filter(child => child.classList.contains(selector.slice(1))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() { focused = this; }
}
let focused = null;

function home({ libraries, layout = 'layout-tv', page = 'home' }) {
  const bar = new Node('emby-tabs-slider');
  bar.appendChild(new Node('emby-tab-button', 'Home'));
  bar.appendChild(new Node('emby-tab-button', 'Favorites'));
  const state = { libraries, page, opened: [], user: 'u1', bar };
  const listeners = {};
  const window = {
    ApiClient: { serverId: () => 's', getCurrentUserId: () => state.user, getUserViews: async () => { if (state.libraries instanceof Error) throw state.libraries; return { Items: state.libraries }; } },
    Emby: { Page: { getRouteUrl: item => '#/' + (item.CollectionType || 'list') + '?id=' + item.Id, show: url => state.opened.push(url) } }
  };
  const document = {
    get activeElement() { return focused; },
    documentElement: { classList: { contains: name => name === layout } },
    addEventListener: (type, action) => { listeners[type] = action; },
    querySelector: selector => selector.startsWith('#indexPage') ? (state.page === 'home' ? {} : null) : selector.endsWith('slider') ? state.bar : null,
    createElement: (tag, type) => new Node(type || '')
  };
  vm.runInNewContext(source, { window, document, location: {}, MutationObserver: class { observe() {} }, getComputedStyle: () => ({ getPropertyValue: () => ' 1' }), setTimeout() {}, Promise, console });
  const names = () => state.bar.children.map(child => child.firstChild?.textContent ?? child.textContent);
  const show = async () => { listeners.viewshow({ target: {} }); for (let i = 0; i < 10; i++) await null; };
  return { state, names, show };
}
const library = (Name, CollectionType) => ({ Id: Name, Name, CollectionType });

test('TVs: the tabs of the home page are the libraries of the server, with their own names, in their order', async () => {
  const { names, show, state } = home({ libraries: [library('Dessins animés', 'tvshows'), library('Musique', 'music'), library('<b>4K</b>', 'movies'), library('Divers')] });
  await show();
  assert.deepEqual(names(), ['Home', 'Dessins animés', 'Musique', '<b>4K</b>', 'Divers', 'Favorites']);
  // Jellyfin finds its own tabs by their rank among .emby-tab-button: the libraries must not count
  assert.equal(state.bar.querySelectorAll('.emby-tab-button').length, 2);
  state.bar.children[2].listeners.click();
  state.bar.children[4].listeners.click();
  assert.deepEqual(state.opened, ['#/music?id=Musique', '#/list?id=Divers']);
});

test('TVs: coming back does not add the libraries twice, and follows a change on the server', async () => {
  const { names, show, state } = home({ libraries: [library('A'), library('B')] });
  await show(); await show();
  assert.deepEqual(names(), ['Home', 'A', 'B', 'Favorites']);
  state.bar.children[2].focus();
  state.libraries = [library('B'), library('C')];
  await show();
  assert.deepEqual(names(), ['Home', 'B', 'C', 'Favorites']);
  assert.equal(focused, state.bar.children[1]); // the remote stays on the same library
});

test('the tabs stay as they are elsewhere: other layouts, other pages, no library, no answer', async () => {
  const libraries = [library('A')];
  for (const more of [{ layout: 'layout-desktop' }, { layout: 'layout-mobile' }, { page: 'movies' }, { libraries: [] }, { libraries: new Error('network') }]) {
    const { names, show } = home({ libraries, ...more });
    await show();
    assert.deepEqual(names(), ['Home', 'Favorites'], JSON.stringify(more));
  }
});

test('leaving the home page takes the libraries out of a bar that another page would keep', async () => {
  const { names, show, state } = home({ libraries: [library('A')] });
  await show();
  state.page = 'movies';
  await show();
  assert.deepEqual(names(), ['Home', 'Favorites']);
});

test('one user does not see the libraries of another, even for an instant', async () => {
  const { names, show, state } = home({ libraries: [library('Parents')] });
  await show();
  state.user = 'u2';
  state.libraries = new Error('network');
  await show();
  assert.deepEqual(names(), ['Home', 'Favorites']);
});

test('the theme styles the libraries like the tabs, on TVs', () => {
  assert.match(css, /\n\.layout-tv \.abyss-tab-library \{/);
  assert.match(css, /\n\.layout-tv \.emby-button\.abyss-tab-library\.show-focus:focus \{/);
});

test('TVs: the bar may be wider than the 55% of Jellyfin, and the banner keeps its first line below it', async () => {
  const banner = await readFile(new URL('../scripts/spotlight/spotlight.css', import.meta.url), 'utf8');
  assert.match(css, /\nhtml\.layout-tv body \.headerTabs\.sectionTabs \{\s*max-width: 92vw;\s*padding-top: 0;/);
  assert.match(banner, /\.tv-mode #content \{\s*padding: 20vh 4\.3vw 6vh;/);
  assert.match(banner, /\.tv-mode #logo \{\s*max-width: 60vw;\s*max-height: 160px;\s*margin-bottom: 28px;/);
});
