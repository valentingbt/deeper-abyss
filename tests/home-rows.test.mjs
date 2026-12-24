import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const banner = await readFile(new URL('../scripts/spotlight/spotlight.html', import.meta.url), 'utf8');
const source = loader.slice(loader.indexOf('\n// Home rows.'));

const id = n => String(n).padStart(32, '0');
const clone = value => JSON.parse(JSON.stringify(value));

// A page with just enough in it: `answers` maps a part of an address to the data it returns
function page({ answers = {}, lang = 'en', items = {}, stored = {} } = {}) {
  const asked = [];
  const reply = async request => {
    const url = request.url || request;
    asked.push(url);
    const key = Object.keys(answers).find(part => url.includes(part));
    if (!key) return new Response('{}', { status: 404 });
    const data = typeof answers[key] === 'function' ? answers[key](url) : answers[key];
    return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const window = { fetch: reply, Response };
  window.ApiClient = {
    serverId: () => 'server',
    getCurrentUserId: () => 'user',
    getUrl: (path, query) => `http://jf/${path}?${new URLSearchParams(query)}`,
    getScaledImageUrl: (item, { type }) => `http://jf/Items/${item}/Images/${type}`,
    getJSON: async url => {
      const response = await reply(url);
      if (!response.ok) throw response;
      return response.json();
    },
    getItems: async (user, query) => ({ Items: query.Ids.split(',').map(key => items[key]).filter(Boolean).map(clone).reverse() })
  };
  const localStorage = { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } };
  const document = { documentElement: { lang }, addEventListener() {}, querySelectorAll: () => [] };
  vm.runInNewContext(source, { window, document, localStorage, navigator: { language: lang }, console: { warn() {} }, Response, Intl, Date, JSON, Promise });
  const get = async path => (await window.fetch(`http://jf/${path}`)).json();
  return { window, asked, stored, get };
}

function pure(name) {
  const body = source.replace('  window.fetch = function', `  window.inside = ${name};\n  window.fetch = function`);
  const window = { fetch() {}, Response };
  vm.runInNewContext(body, { window, document: { documentElement: { lang: 'en' }, addEventListener() {} }, navigator: {}, Intl, Date });
  return window.inside;
}

test('dates read as words, then as a date', () => {
  const when = pure('when');
  const now = new Date(2026, 11, 24, 10);
  const day = (n, month = 11, year = 2026) => new Date(Date.UTC(year, month, n)).toISOString();
  assert.equal(when(day(24), now, 'en'), 'Today');
  assert.equal(when(day(25), now, 'fr'), 'Demain');
  assert.equal(when(day(29), now, 'fr'), 'Dans 5 jours');
  assert.equal(when(day(31), now, 'fr'), '31 décembre');
  assert.match(when(day(2, 3, 2027), now, 'fr'), /^2 avril 2027$/);
  assert.equal(when(new Date(2026, 11, 25, 1).toISOString(), now, 'en'), 'Tomorrow');
  assert.equal(when('nonsense', now, 'en'), null);
});

test('a date already gone is not "today"', () => {
  const when = pure('when');
  const now = new Date(2026, 11, 24, 10);
  assert.equal(when('2026-11-18T00:00:00.0000000Z', now, 'fr'), 'Sorti le 18 nov.');
  assert.equal(when('2026-11-18T00:00:00.0000000Z', now, 'en-US'), 'Released Nov 18');
  assert.doesNotMatch(when('2026-11-18T00:00:00.0000000Z', now, 'it'), /null|undefined/);
});

test('episodes of the same day share a card, others do not', () => {
  const upcoming = pure('upcoming');
  const episode = (series, info, date) => ({ ParentIndexNumber: 1, PremiereDate: date, ProviderIds: { SonarrSeriesId: series, EpisodeInfo: info, FormattedDate: 'x' } });
  const shown = upcoming([
    episode('9', 'S01E01 - One', '2026-12-25T12:00:00Z'), episode('9', 'S01E02 - Two', '2026-12-25T13:00:00Z'),
    episode('9', 'S01E03 - TBA', '2026-12-29T12:00:00Z'), episode('4', 'S02E13 - TBA', '2026-12-25T12:00:00Z'), { Name: 'plain' }
  ], new Date(2026, 11, 24, 10), 'en');
  assert.deepEqual([...shown].map(item => item.ProviderIds?.EpisodeInfo), ['S01E01 - E02', 'S01E03', 'S02E13', undefined]);
});

test('a film in two libraries is shown once, in its sharpest copy', async () => {
  const film = (n, name, year, width, tmdb) => ({ Id: id(n), Type: 'Movie', Name: name, ProductionYear: year, Width: width, ProviderIds: { Tmdb: tmdb } });
  const films = [film(1, 'A', 2026, 1920, '1'), film(2, 'B', 2026, 1920, '2'), film(3, 'A', 2026, 3840, '1'), film(4, 'C', 2000, 1920, '4'), film(5, 'C', 2000, 1920, '5')];
  const { get } = page({
    items: Object.fromEntries(films.map(item => [item.Id, item])),
    answers: { 'HomeScreen/Section/RecentlyAddedMovies': { Items: films.map(({ Width, ProviderIds, ...item }) => item), TotalRecordCount: 5 } }
  });
  const data = await get('HomeScreen/Section/RecentlyAddedMovies?UserId=user');
  assert.deepEqual(data.Items.map(item => item.Id), [3, 2, 4, 5].map(id));
  assert.equal(data.TotalRecordCount, 4);
});

test('the Top 10 comes after the personal rows, once, in the language of the rows', async () => {
  const rows = () => ({
    TotalRecordCount: 4,
    Items: [['ContinueWatching', 'Continuer à regarder', 1], ['NextUp', 'À suivre', 2], ['HiddenGems', 'Hidden Gems', 4], ['Decade', 'Best of the 1990s', 5]]
      .map(([Section, DisplayText, OrderIndex]) => ({ Section, DisplayText, OrderIndex, ViewMode: 'Portrait' }))
  });
  const { get } = page({ answers: { 'HomeScreen/Sections': rows }, lang: 'en-US' });
  const first = await get('HomeScreen/Sections?UserId=user&Page=1&NumResultsPerPage=5');
  assert.deepEqual(first.Items.map(row => row.DisplayText), ['Continuer à regarder', 'À suivre', 'Top 10 du moment', 'Pépites à découvrir', 'Le meilleur des années 1990']);
  assert.equal(first.TotalRecordCount, 5);
  assert.equal(first.Items[2].OrderIndex, 4);
  assert.equal(first.Items[3].ViewMode, 'Landscape');
  const second = await get('HomeScreen/Sections?UserId=user&Page=2');
  assert.equal(second.Items.length, 4);
});

test('the Top 10 keeps the order of the trends and only what is in the library', async () => {
  const items = Object.fromEntries(Array.from({ length: 12 }, (_, n) => [id(n), { Id: id(n), Name: `T${n}` }]));
  const trends = url => ({ totalPages: 9, results: Array.from({ length: 5 }, (_, n) => {
    const number = (Number(/page=(\d+)/.exec(url)[1]) - 1) * 5 + n;
    return number === 1 ? { title: 'not in the library' } : { mediaInfo: { jellyfinMediaId: id(number) } };
  }) });
  const { get, asked, stored } = page({ items, answers: { 'discover/trending': trends } });
  const data = await get('HomeScreen/Section/AbyssTopTen?UserId=user');
  assert.deepEqual(data.Items.map(item => item.Name), ['T0', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10']);
  assert.equal(Object.keys(stored).length, 1);
  const before = asked.length;
  await get('HomeScreen/Section/AbyssTopTen?UserId=user');
  assert.equal(asked.length, before, 'the trends are kept for a few hours');
});

test('without Jellyseerr there is no Top 10, and the failure is remembered', async () => {
  const { get, asked } = page();
  assert.deepEqual((await get('HomeScreen/Section/AbyssTopTen')).Items, []);
  assert.deepEqual((await get('HomeScreen/Section/AbyssTopTen')).Items, []);
  assert.equal(asked.length, 1);
});

test('everything else goes through untouched', async () => {
  const { window, get } = page({ answers: { 'Items/Latest': { Items: [1] }, 'HomeScreen/Meta': { Enabled: true } } });
  assert.deepEqual(await get('Items/Latest'), { Items: [1] });
  assert.deepEqual(await get('HomeScreen/Meta'), { Enabled: true });
  assert.equal((await window.fetch('http://jf/HomeScreen/Sections')).status, 404);
  assert.equal((await window.fetch(new Request('http://jf/HomeScreen/Section/NextUp'))).status, 404);
});

test('black logos are recognised', () => {
  const isDark = pure('isDark');
  assert.equal(isDark([0, 0, 0, 255, 20, 20, 20, 255, 255, 255, 255, 0]), true);
  assert.equal(isDark([200, 20, 20, 255, 255, 255, 255, 255]), false);
  assert.equal(isDark([0, 0, 0, 0]), false);
});

test('the theme draws what the script adds', () => {
  for (const part of ['.abyss-top-ten', '.abyss-card-logo', '.abyss-dark-logo', '.HiddenGems']) assert.ok(css.includes(part), part);
  assert.match(css, /\.upcomingMovieCard::before[^{]*\{\s*content: none/);
  assert.match(banner, /const addRecent = /);
});

test('a logo stays above the progress bar of a title already started', () => {
  const [, bottom] = css.match(/\.card:has\(\.itemProgressBar\) \.abyss-card-logo \{\s*bottom: ([^;]+);/);
  assert.match(bottom, /7px/); // the height of the bar
  assert.match(css, /\.itemProgressBar \{\s*height: 7px;/);
});
