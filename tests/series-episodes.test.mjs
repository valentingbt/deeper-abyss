import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const from = loader.indexOf('(function () {', loader.indexOf('// (.abyss-episodes-ready); without the theme'));
const source = loader.slice(from, loader.indexOf('\n})();', from) + 6);

// Jellyfin gives its buttons their classes as soon as they are created, "show-focus" on TVs only
function button(tv) {
  const node = () => {
    const classes = new Set();
    return {
      classList: { add: (...names) => names.forEach(name => classes.add(name)) },
      get className() { return [...classes].join(' '); },
      set className(value) { classes.clear(); value.split(' ').forEach(name => classes.add(name)); },
      setAttribute() {}, appendChild() {}
    };
  };
  const document = {
    documentElement: { lang: 'en' }, addEventListener() {}, querySelector: () => null,
    createElement(tag, type) {
      const made = node();
      if (type) made.classList.add(type, ...(tv ? ['show-focus'] : []));
      return made;
    }
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(source.replace(/\n\}\)\(\);$/, '\n  window.inside = actionButton;\n})();'), { window, document, location: { hash: '' }, setTimeout() {} });
  return window.inside('listItemButton', 'link', 'Details', 'info_outline').className.split(' ').sort();
}

test('the buttons of an episode keep the focus style Jellyfin gives them on TVs', () => {
  const plain = ['itemAction', 'listItemButton', 'paper-icon-button-light'];
  assert.deepEqual(button(true), [...plain, 'show-focus']);
  assert.deepEqual(button(false), plain);
});

test('TVs: the episode in use has a frame, and nothing moves around it', () => {
  const rule = selector => css.split(`\n${selector} {`)[1]?.split('}')[0] || '';
  const frame = rule('.layout-tv .abyss-episodes .listItemImage:focus-within');
  assert.match(frame, /outline: 4px solid #fff;/);
  assert.match(frame, /outline-offset: 4px;/);
  // The theme shrinks the padding of these buttons in use, and Jellyfin enlarges them
  const buttons = rule('.layout-tv .abyss-episodes .paper-icon-button-light.show-focus:focus');
  assert.match(buttons, /padding: 0\.556em !important;/);
  assert.match(buttons, /transform: none;/);
});

test('TVs: the season buttons and "Show all" have a whole white ring', () => {
  // !important: the theme dims the outline of everything that has the focus
  assert.match(css, /\n\.layout-tv \.abyss-season-tab:focus,\n\.layout-tv \.abyss-episodes-more:focus \{\s*outline: 4px solid #fff !important;\s*outline-offset: 4px;/);
  // The strip scrolls, so it cuts the ring unless it has room for it
  assert.match(css, /\n\.layout-tv \.abyss-season-tabs \{\s*margin: -0\.3em -0\.5em 1em;\s*padding: 0\.5em;/);
  assert.match(css, /\n\.layout-tv \.abyss-season-tab-active:focus \{\s*background: rgb\(var\(--abyss-accent\)\);/);
});

test('TVs: left and right stay on the line of the episode', () => {
  // Jellyfin goes to the nearest button in a straight line, "Request more" or an actor rather than
  // "Details" at the far end of the line, unless a parent carries this class
  const row = loader.slice(loader.indexOf('function episodeRow('), loader.indexOf('function selectTab('));
  assert.match(row, /var row = el\("div", "[^"]*\bfocuscontainer-x\b[^"]*"\);/);
});
