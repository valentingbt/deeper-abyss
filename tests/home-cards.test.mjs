import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const banner = await readFile(new URL('../scripts/spotlight/spotlight.html', import.meta.url), 'utf8');
const source = loader.slice(loader.indexOf('\n// Home cards.'), loader.indexOf('\n// Sign-in page.'));

// The block runs with just enough of a page; `inside` gives access to its functions
function block(lists = []) {
  const element = () => ({ attributes: {}, children: [], setAttribute(name, value) { this.attributes[name] = value; }, appendChild(child) { this.children.push(child); }, click() { this.clicked = true; }, remove() { this.removed = true; } });
  const document = { documentElement: { lang: 'en', classList: { contains: () => true } }, addEventListener() {}, querySelectorAll: () => lists, createElement: element };
  const window = { addEventListener() {}, ApiClient: { serverId: () => 'server' } };
  const body = source.replace('  // ---- Play ----', '  window.inside = { place: place, duration: duration, needsLogo: needsLogo, cardAt: cardAt };\n');
  vm.runInNewContext(body, { window, document, navigator: {}, MutationObserver: class { observe() {} }, Intl, Date, Promise });
  return window;
}

test('the larger card is centred on the poster and stays in the window', () => {
  const { place } = block().inside;
  const view = { width: 1600, height: 900 }, size = { width: 340, height: 320 };
  assert.deepEqual({ ...place({ left: 700, top: 300, width: 160, height: 240 }, size, view) }, { left: 610, top: 260 });
  assert.deepEqual({ ...place({ left: 10, top: 20, width: 160, height: 240 }, size, view) }, { left: 16, top: 16 });
  assert.deepEqual({ ...place({ left: 1500, top: 800, width: 160, height: 240 }, size, view) }, { left: 1244, top: 564 });
});

test('the time left reads in the language of the page', () => {
  const { duration } = block().inside;
  const minutes = n => n * 600000000;
  assert.match(duration(minutes(8), 'fr'), /^8\smin$/);
  assert.match(duration(minutes(72), 'fr'), /^1\sh 12\smin$/);
  assert.match(duration(minutes(60), 'fr'), /^1\sh$/);
  assert.match(duration(1, 'fr'), /^1\smin$/);
});

test('a logo is not drawn over a picture that already has the title', () => {
  const { needsLogo } = block().inside;
  assert.equal(needsLogo('Movie', 'http://jf/Items/1/Images/Backdrop?tag=a'), true);
  assert.equal(needsLogo('Movie', 'http://jf/Items/1/Images/Thumb?tag=a'), false);
  assert.equal(needsLogo('Movie', 'http://jf/Items/1/Images/Primary?tag=a'), false);
  assert.equal(needsLogo('Episode', 'url("http://jf/Items/1/Images/Primary?tag=a")'), true);
});

test('any title can be played, as long as the page has a list of cards', () => {
  const list = { querySelector: () => ({}), appendChild(card) { this.card = card; } };
  const item = { Id: 'film', Type: 'Movie', MediaType: 'Video', UserData: { PlaybackPositionTicks: 42 } };
  assert.equal(block([list]).abyssPlay(item), true);
  assert.equal(list.card.attributes['data-id'], 'film');
  assert.equal(list.card.attributes['data-positionticks'], '42');
  assert.equal(list.card.children[0].clicked, true);
  assert.equal(list.card.removed, true);
  assert.equal(block([]).abyssPlay(item), false);
  assert.match(banner, /window\.parent\.abyssPlay\?\.\(item\)\) return;[\s\S]{0,200}navigateTo\(route\)/);
});

test('the larger card only opens on titles of the library, and not on the large pictures', () => {
  const { cardAt } = block().inside;
  const card = (type, { className = 'card', gems = false } = {}) => {
    const self = { className, getAttribute: () => type, querySelector: () => null, closest: selector => selector === '.HiddenGems' ? (gems ? {} : null) : self };
    return self;
  };
  for (const type of ['Movie', 'Series', 'Season', 'Episode']) assert.ok(cardAt(card(type)), type);
  assert.equal(cardAt(card('CollectionFolder')), null);
  assert.equal(cardAt(card('Movie', { className: 'card upcomingMovieCard' })), null);
  assert.equal(cardAt(card('Movie', { gems: true })), null);
});

test('titles stay under the pictures that do not show them', () => {
  const [rule] = css.match(/:is\(\.homeSectionsContainer, \.abyss-library-grid\) \.card:is\(\.overflowPortraitCard[^{]+\{\s*display: none;/);
  assert.match(rule, /\[data-type="Movie"\], \[data-type="Series"\]/);
  assert.match(rule, /:not\(\.upcomingShowCard, \.upcomingMovieCard/);
  assert.match(rule, /:not\(:has\(\.cardImageContainer \.cardText\)\)/); // no poster: Jellyfin writes the title there
});

test('the banner and the page keep the same room for the first row', async () => {
  const bannerCss = await readFile(new URL('../scripts/spotlight/spotlight.css', import.meta.url), 'utf8');
  const kept = [...bannerCss.matchAll(/--foot: (?:calc\()?([\d.]+vw \+ \d+px|\d+px)/g)].map(match => match[1]);
  const moved = [...loader.matchAll(/margin-top:(?:calc\()?-([\d.]+vw - \d+px|\d+px)/g)].map(match => match[1].replace(' - ', ' + '));
  assert.equal(kept.length, 3);
  assert.deepEqual(moved, kept);
});
