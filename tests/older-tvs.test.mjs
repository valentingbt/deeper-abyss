import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const theme = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const source = loader.match(/\/\/ --- Older TVs ---\n([\s\S]*?)\/\/ --- End of older TVs ---/)?.[1] || '';

function block({ has = false } = {}) {
  const window = {}, seen = { observers: 0 };
  const document = { documentElement: { classList: { contains: () => false } }, addEventListener() {} };
  class MutationObserver { observe() { seen.observers++; } }
  const body = source.replace('  // ---- On the page ----', '  window.inside = { translate: translate };\n');
  new Function('window', 'document', 'CSS', 'MutationObserver', 'URL', body)(window, document, { supports: () => has }, MutationObserver, URL);
  return { ...window.inside, seen };
}
const { translate } = block();
const one = css => { const { css: text, watched } = translate(css, 'http://tv/DeeperAbyss/theme.css'); return [text, watched.map(({ subject, parts }) => [subject, ...parts.map(part => part.join(''))])]; };

test('nothing runs in browsers that know :has()', () => {
  assert.equal(block({ has: true }).seen.observers, 0);
  assert.equal(block().seen.observers, 1);
});

test('a condition on the content becomes a mark on the element', () => {
  assert.deepEqual(one('.card:has(.bar) .logo { a: b }'), ['.card[abyss-has-0] .logo { a: b }', [['.card', ' .bar']]]);
  assert.deepEqual(one('#page:has(> .x, + .y):hover { a: b }')[1], [['#page', '>.x', '+.y']]);
  // Twice the same condition, one mark
  assert.deepEqual(one('.card:has(.bar) i, .card:has(.bar) b { a: b }'), ['.card[abyss-has-0] i, .card[abyss-has-0] b { a: b }', [['.card', ' .bar']]]);
});

test('the element is found behind :not(), :is() and another :has()', () => {
  assert.deepEqual(one('.a .more:not(:has(.b:not(.hide))) { a: b }')[1], [['.more', ' .b:not(.hide)']]);
  assert.deepEqual(one('form :is(.c, .d):is(:not(:has(~ .e)), :has(+ .f)) { a: b }')[1], [[':is(.c, .d)', '~.e'], [':is(.c, .d)', '+.f']]);
  assert.deepEqual(one('#p:has(.g):has(.h) { a: b }')[1], [['#p', ' .g'], ['#p', ' .h']]);
});

test('the order between rules stays: a mark weighs as much as the condition', () => {
  assert.equal(one('.a:has(.b.c) { a: b }')[0], '.a[abyss-has-0][abyss-has-0] { a: b }');
  assert.equal(one('html:has(#p:not(.hide)) .b { a: b }')[0], 'html[abyss-has-0]:not(#_) .b { a: b }');
  assert.equal(one('.a:has(select:disabled) { a: b }')[0], '.a[abyss-has-0]:not(_) { a: b }');
});

test('rules for computers and phones are not watched', () => {
  assert.deepEqual(one('.layout-desktop .a:has(.b) { a: b }'), ['.layout-desktop .a:not(*) { a: b }', []]);
  assert.equal(one(':is(.layout-desktop, .layout-tv):has(.b) .a { a: b }')[1].length, 1);
});

test('addresses still lead to the files of the theme', () => {
  assert.equal(one("@import url('fonts/a.css'); .b { mask: url(data:x) url(/y) }")[0], "@import url('http://tv/DeeperAbyss/fonts/a.css'); .b { mask: url(data:x) url(/y) }");
});

test('the whole theme can be translated', () => {
  const { css, watched } = translate(theme, 'http://tv/DeeperAbyss/theme.css');
  assert.doesNotMatch(css, /:has\(/);
  const count = (text, sign) => text.split(sign).length;
  const bare = theme.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(count(css, '{'), count(bare, '{'));
  assert.equal(count(css, '('), count(css, ')'));
  assert.ok(watched.length > 20 && watched.length < 110, String(watched.length));
  assert.ok(watched.every(({ subject }) => /[\w#.\[]/.test(subject) && subject !== '*'), 'a rule would look at the whole page');
});
