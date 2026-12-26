import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const banner = await readFile(new URL('../scripts/spotlight/spotlight.html', import.meta.url), 'utf8');
const source = loader.slice(loader.indexOf('\n// Library pages.'), loader.indexOf('\n// Home rows.'));

// The block runs with just enough of a page; `inside` gives access to its functions
const stored = {};
const window = { addEventListener() {}, localStorage: { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } } };
vm.runInNewContext(source.replace('  // ---- What the server knows ----', '  window.inside = { genreKeys, grouped, chance, arrange, read, remembered, remember };\n'), {
  window, document: { documentElement: { lang: 'fr' }, addEventListener() {} }, navigator: {}, MutationObserver: class { observe() {} }, URLSearchParams, Math, Date, Promise, console
});
const { genreKeys, grouped, chance, arrange, read, remembered, remember } = window.inside;
const plain = value => JSON.parse(JSON.stringify(value));

const title = (name, more = {}) => ({ Id: name, Name: name, ProductionYear: 2020, CommunityRating: 6, Genres: [], BackdropImageTags: ['x'], UserData: {}, ...more });
const many = (count, name, more) => Array.from({ length: count }, (_, index) => title(name + index, more));
const everywhere = page => [...page.banner, ...page.rows.flatMap(row => row.items)].map(item => item.Name);

test('the same genre in two languages makes one', () => {
  assert.deepEqual(plain(genreKeys('Science Fiction')), ['scifi']);
  assert.deepEqual(plain(genreKeys('Science-Fiction')), ['scifi']);
  assert.deepEqual(plain(genreKeys('Sci-Fi & Fantasy')), ['scifi', 'fantasy']);
  const groups = plain(grouped(['Comedy', 'Comédie', 'Crime', 'Kaiju', 'Кино'], 'fr'));
  assert.deepEqual(groups.comedy, { title: 'Comédie', names: ['Comedy', 'Comédie'] });
  assert.equal(groups.crime.title, 'Policier');
  assert.deepEqual(groups.kaiju, { title: 'Kaiju', names: ['Kaiju'] }); // unknown: its own name
  assert.equal(groups['Кино'].title, 'Кино');
  assert.equal(plain(grouped(['Comédie'], 'en')).comedy.title, 'Comedy');
});

test('the address says which library and which view, and links keep the rest of it', () => {
  assert.deepEqual(plain(read('#/movies?topParentId=a1&collectionType=movies&abyss=genre-action')), { library: 'a1', view: 'genre-action', page: 'moviesPage', type: 'Movie', base: '#/movies?topParentId=a1&collectionType=movies' });
  assert.equal(read('#/tv?topParentId=b2').type, 'Series');
  assert.equal(read('#/tv?topParentId=b2').view, '');
  for (const other of ['#/home', '#/details?id=1', '#/movies', '#/music?topParentId=a1', '']) assert.equal(read(other), null, other);
});

test('each title is on the page once, whatever its genres', () => {
  const latest = [...many(30, 'a', { Genres: ['Action', 'Comedy'] }), ...many(30, 'c', { Genres: ['Comédie', 'Action'] }), ...many(12, 'h', { Genres: ['Horror'], CommunityRating: 8 })];
  const page = arrange('Movie', latest, latest.filter(item => item.CommunityRating > 7), 'today');
  const names = everywhere(page);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(plain(page.rows.map(row => row.key)), ['new', 'top', 'genre-action', 'genre-comedy']);
  assert.equal(page.rows[0].items[0].Name, 'a0'); // the last added comes first
  assert.equal(page.banner.length, 6);
  assert.ok(page.rows.every(row => row.items.length >= 6 && row.items.length <= 20));
});

test('a title seen already comes after the others, and one with three votes is not the best', () => {
  const latest = [...many(20, 'n'), ...many(10, 'seen', { Genres: ['Drama'], CommunityRating: 8.9, UserData: { Played: true } }), ...many(20, 'd', { Genres: ['Drama'] }), title('ten', { CommunityRating: 10 })];
  const page = arrange('Movie', latest, [title('ten', { CommunityRating: 10 }), ...many(8, 'best', { CommunityRating: 8 })], 'today');
  assert.ok(page.banner.every(item => !item.UserData.Played));
  assert.deepEqual(plain(page.rows[1].items.map(item => item.Name)), [0, 1, 2, 3, 4, 5, 6, 7].map(n => 'best' + n));
  const drama = page.rows.find(row => row.key === 'genre-drama').items;
  assert.ok(drama.slice(0, 10).every(item => !item.UserData.Played));
});

test('small libraries: no row with three posters, and nothing without a picture in the banner', () => {
  const few = arrange('Series', [...many(3, 's'), title('bare', { BackdropImageTags: [] })], [], 'today');
  assert.equal(few.small, true);
  assert.deepEqual(plain(few.banner.map(item => item.Name)).sort(), ['s0', 's1', 's2']);
  const medium = arrange('Movie', many(22, 'm', { Genres: ['Western'] }), [], 'today');
  assert.equal(medium.banner.length, 4);
  assert.deepEqual(plain(medium.rows.map(row => [row.key, row.items.length])), [['new', 9], ['genre-western', 9]]);
  assert.deepEqual(plain(arrange('Movie', [], [], 'today')), { banner: [], rows: [], small: true });
});

test('the choice is the same all day and changes the next', () => {
  assert.equal(chance('id', 'monday'), chance('id', 'monday'));
  assert.notEqual(chance('id', 'monday'), chance('id', 'tuesday'));
  const values = Array.from({ length: 500 }, (_, index) => chance('title' + index, 'day'));
  assert.ok(values.every(value => value >= 0 && value < 1));
  assert.ok(Math.abs(values.reduce((sum, value) => sum + value) / 500 - 0.5) < 0.06);
});

test('TVs, the classic layout and those who turn it off keep the page of Jellyfin', () => {
  assert.match(css, /--abyss-library: 1;/);
  assert.match(source, /classList\.contains\("layout-tv"\)/);
  assert.match(source, /:scope > \.MuiBox-root/);
  assert.match(source, /getPropertyValue\(MARKER\)\.trim\(\) !== "1"/);
});

test('the banner of a library shows the titles chosen for it', () => {
  assert.match(source, /setAttribute\("data-featured"/);
  assert.match(loader, /featured \? "&ids=" \+ featured : ""/);
  assert.match(banner, /if \(LIBRARY_IDS\.length\)/);
});

test('the banner is there before the library: its titles are remembered from one visit to the next', () => {
  const day = 86400000, now = 1000 * day;
  assert.deepEqual(plain(remembered('lib', now)), []);
  remember('lib', ['a', 'b'], now);
  assert.deepEqual(plain(remembered('lib', now + 2 * day)), ['a', 'b']);
  assert.deepEqual(plain(remembered('other', now)), []);
  assert.deepEqual(plain(remembered('lib', now + 8 * day)), []); // too old to be shown again
  remember('other', ['c'], now + 8 * day);
  assert.equal(JSON.parse(stored['abyss-banners']).lib, undefined); // and forgotten
  stored['abyss-banners'] = 'broken';
  assert.deepEqual(plain(remembered('lib', now)), []);
});

test('the rows leave out the titles of the banner that is already on screen', () => {
  const latest = [...many(30, 'a', { Genres: ['Action'] }), ...many(60, 'c', { Genres: ['Comedy'] })];
  const page = arrange('Movie', latest, [], 'today', ['c40', 'gone', 'c50']);
  assert.deepEqual(plain(page.banner.map(item => item.Name)), ['c40', 'c50']);
  const rows = page.rows.flatMap(row => row.items).map(item => item.Name);
  assert.ok(!rows.includes('c40') && !rows.includes('c50'));
  assert.equal(arrange('Movie', latest, [], 'today', ['gone']).banner.length, 6); // none left: chosen again
});
