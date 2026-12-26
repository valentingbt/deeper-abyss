import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const theme = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const lite = await readFile(new URL('../styles/abyss-lite.css', import.meta.url), 'utf8');

test('global inherited properties do not match every element', () => {
  assert.doesNotMatch(theme, /\*\s*{\s*scrollbar-color:/);
  assert.doesNotMatch(theme, /\*\s*{\s*accent-color:/);
});

test('drawer motion stays on compositor-friendly properties', () => {
  const drawer = theme.match(/\.mainDrawer\s*{\s*transition:([^}]+)}/)?.[1] || '';
  assert.match(drawer, /transform/);
  assert.doesNotMatch(drawer, /\bleft\b|\bwidth\b/);
});

test('theme exposes rendering-cost controls and reduced motion', () => {
  assert.match(theme, /--abyss-backdrop-blur:/);
  assert.match(theme, /--abyss-glass-blur:/);
  assert.match(theme, /prefers-reduced-motion/);
});

test('Jellyfin 12 modern UI uses stable MUI hooks and theme tokens', () => {
  assert.match(theme, /html\[data-theme=["']dark["']\]/);
  assert.match(theme, /--jf-palette-primary-main:/);
  assert.match(theme, /--jf-palette-primary-mainChannel:/);
  assert.match(theme, /--jf-palette-AppBar-defaultBg:/);
  assert.match(theme, /--jf-card-borderRadius:/);
  for (const className of [
    'MuiAppBar-root',
    'MuiToolbar-root',
    'MuiButton-root',
    'MuiIconButton-root',
    'MuiDrawer-paper',
    'MuiMenu-paper',
    'MuiDialog-paper'
  ]) {
    assert.match(theme, new RegExp(`\\.${className}`));
  }
  assert.doesNotMatch(theme, /\.css-[a-z0-9]+/i);
});

test('Jellyfin 12 app bar overlays an active Spotlight', () => {
  assert.match(theme, /\.MuiAppBar-root\.MuiAppBar-colorTransparent:has\(/);
  assert.match(theme, /\.MuiAppBar-root\s*\+\s*div\[aria-hidden=["']true["']\]/);
  assert.match(theme, /height:\s*0\s*!important/);
  assert.match(theme, /background-image:\s*none\s*!important/);
});

test('the tabs of the top bar leave the page of a film or a series', () => {
  const open = 'html\\[data-theme="dark"\\]:has\\(#itemDetailPage:not\\(\\.hide\\)\\) header\\.MuiAppBar-root';
  const [, rule] = theme.match(new RegExp(`${open}[^{]*:first-of-type>:not\\(:first-child\\),\\s*${open}[^{]*::before \\{([^}]*)\\}`)) || [];
  assert.ok(rule, 'rule for the tabs and their pill');
  assert.match(rule, /opacity: 0;/);
  assert.match(rule, /visibility: hidden;/); // out of the reach of the mouse and the keyboard too
});

test('Jellyfin 12 modern display settings keep Abyss theme locked', () => {
  assert.match(theme, /#displayPreferencesPage[^\n]*input\[name=["']theme["']\]/);
  assert.match(theme, /#displayPreferencesPage[^\n]*input\[name=["']dashboardTheme["']\]/);
  assert.match(theme, /pointer-events:\s*none\s*!important/);
});

test('Jellyfin 12 modern display settings use an Abyss submit button', () => {
  assert.match(theme, /#displayPreferencesPage\s+form\s+button\[type=["']submit["']\]\.MuiButton-root/);
  assert.match(theme, /background(?:-color)?:\s*rgb\(var\(--abyss-accent\)\)\s*!important/);
});

test('lite override lowers rendering cost without replacing the theme', () => {
  assert.match(lite, /--abyss-backdrop-blur:/);
  assert.match(lite, /--abyss-glass-blur:/);
  assert.match(lite, /animation:\s*none/);
  assert.ok(lite.length < 3000, 'lite mode should remain a small override');
});

test('detail pages with a backdrop never fall back to the classic layout', async () => {
  const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
  // Two layouts share every screen: narrow portrait, and all the others
  assert.match(theme, /@media \(max-width: 760px\) and \(orientation: portrait\) {/);
  assert.match(theme, /@media \(min-width: 760\.02px\), \(orientation: landscape\) {/);
  assert.doesNotMatch(theme, /@media \(min-width: 1000px\) {/);
  // Below 1000 px Jellyfin loads no backdrop on desktop: the script does
  assert.match(loader, /var WIDE = 1000;/);
  assert.match(loader, /querySelector\("#itemBackdrop"\)/);
  // The fixes of the classic page must not reach the others
  const classic = theme.match(/\/\* Desktop layout in a narrow window:[\s\S]*?\/\* =====/)[0];
  assert.doesNotMatch(classic, /\.layout-desktop(?!:not\(\.abyss-details-image\))/);
});

test('modern top bar: name on the left, libraries in a centred pill', async () => {
  const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
  // Equal outer columns centre the pill; they shrink to their content when room is short
  assert.match(theme, /grid-template-columns: minmax\(max-content, 1fr\) repeat\(var\(--abyss-nav-count\), minmax\(3\.5rem, max-content\)\) minmax\(max-content, 1fr\);/);
  // Jellyfin shows up to 11 entries after the name: "Favorites", 9 libraries, or 8 and "More"
  for (let n = 2; n <= 11; n += 1) {
    assert.ok(theme.includes(`:nth-child(${n + 1}):last-child) {\n    --abyss-nav-count: ${n};`), `${n} entries`);
  }
  // The button of the apps and the menu of phones are never doubled
  assert.match(loader, /bar\.querySelector\(":scope > \.MuiIconButton-root"\)\) return;/);
  assert.match(theme, /\.abyss-back {\s*display: none;/);
});

test('pages without a picture: the portrait never slides under the bar', () => {
  // The space above the name follows the height of the portrait at every width.
  const heights = [...theme.matchAll(/\.layout-mobile:not\(\.abyss-details-image\)\.abyss-details-ready #itemDetailPage #itemBackdrop \{\s*height: ([^;]+);/g)].map(m => m[1]);
  assert.equal(heights.length, 2);
  for (const h of heights) assert.match(h, /^max\(12\.4rem, var\(--abyss-portrait\) \* 1\.5/);
});

test('people pages: same names in the script and the theme, nothing shown without the theme', async () => {
  const loader = await readFile(new URL('../scripts/spotlight/spotlight-loader.js', import.meta.url), 'utf8');
  for (const name of ['abyss-portrait', 'abyss-person-facts', 'abyss-row-buttons']) {
    assert.ok(loader.includes(`extra("${name}")`), `${name} is hidden unless the theme lays it out`);
    assert.ok(theme.includes(`.abyss-person #itemDetailPage .${name}`) || theme.includes(`> .${name}`), name);
  }
  for (const name of ['abyss-row-fits', 'abyss-row-end', 'abyss-portrait-shown', 'abyss-person-plain']) {
    assert.ok(theme.includes(`.${name}`), name);
  }
  // On TVs too, with room in the rows for the poster in use and no buttons made for a mouse
  assert.doesNotMatch(loader, /classList\.toggle\(PERSON, [^;]*layout-tv/);
  assert.match(theme, /\.layout-tv\.abyss-person #itemDetailPage :is\(#childrenContent \.itemsContainer[^{]*{\s*margin-top: -1\.4rem !important;\s*padding-block: 2rem/);
  assert.match(theme, /\.layout-tv\.abyss-person #itemDetailPage \.abyss-row-buttons {\s*display: none !important/);
  // display: none would make Jellyfin Enhanced load its whole list
  assert.doesNotMatch(theme, /je-scroll-sentinel {\s*display: none/);
});

test('TV film pages: the space above Play stays short, and the credits come after it', () => {
  const start = theme.indexOf('/* TVs: Jellyfin brings the button in use to the middle of the screen');
  const tv = theme.slice(start, theme.indexOf('/* Below 1000 px, and on tablets', start));
  assert.ok(start > 0 && tv.length > 0);
  assert.match(tv, /#itemBackdrop#itemBackdrop {\s*height: var\(--abyss-top\) !important/);
  assert.match(tv, /\.abyss-key {\s*order: 42/);
  // Only TVs
  for (const line of tv.split('\n')) if (/#itemDetailPage/.test(line)) assert.match(line, /^\s*\.layout-tv:is\(/);
});

test('phone film pages: the quality badges stay clear of the age rating above them', () => {
  const [, block] = theme.match(/@media \(max-width: 760px\) and \(orientation: portrait\) \{\s*:is\(\.layout-mobile, \.layout-desktop\) #itemDetailPage[^{]* \.abyss-quality \{([^}]*)\}/);
  assert.match(block, /margin-top: 0\.\d+em/);
});

test('Safari can read the rank of the Top 10 cards', () => {
  // Jellyfin puts "contain: style" on these three, and Safari shows 0 for a counter read inside it
  for (const [selector, value] of [['> .card', 'layout'], ['.cardBox', 'none'], ['.cardScalable', 'layout']]) {
    const rule = theme.split(`\n.abyss-top-ten ${selector} {`)[1]?.split('}')[0] || '';
    assert.match(rule, new RegExp(`\\bcontain: ${value};`), selector);
  }
});
