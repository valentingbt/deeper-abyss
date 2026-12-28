import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const { version } = JSON.parse(await read('package.json'));
const files = ['setup.sh', 'setup.ps1', 'scripts/docker/abyss-spotlight.sh', 'scripts/spotlight/spotlight.html', 'README.md', 'SETUP.md'];

test('every file points to the same version', async () => {
  assert.match(await read('setup.sh'), new RegExp(`ABYSS_BRANCH:-v${version}\\}`));
  assert.match(await read('scripts/docker/abyss-spotlight.sh'), new RegExp(`ABYSS_BRANCH:-v${version}\\}`));
  assert.match(await read('setup.ps1'), new RegExp(`else \\{ "v${version}" \\}`));
  assert.match(await read('scripts/spotlight/spotlight.html'), new RegExp(`ABYSS_SPOTLIGHT_VERSION = '${version}'`));
  for (const path of ['SETUP.md']) {
    const found = [...(await read(path)).matchAll(/deeper-abyss[@/]v(\d+\.\d+\.\d+)/g)].map(match => match[1]);
    assert.ok(found.length > 0, path);
    assert.deepEqual([...new Set(found)], [version], path);
  }
});

test('the addresses of the banner files carry the version, so browsers do not mix two releases', async () => {
  const carriers = {
    'spotlight-loader.js': ['setup.sh', 'setup.ps1', 'SETUP.md', 'scripts/docker/abyss-spotlight.sh', 'scripts/spotlight/spotlight-install.bat'],
    'spotlight.html': ['scripts/spotlight/spotlight-loader.js'],
    'spotlight.css': ['scripts/spotlight/spotlight.html']
  };
  for (const [file, paths] of Object.entries(carriers)) {
    for (const path of paths) {
      const text = await read(path);
      assert.ok(text.includes(`${file}?v=${version}`), `${path} -> ${file}`);
      assert.doesNotMatch(text, new RegExp(`(?:src|href)=\\\\?"(?:ui/)?${file.replaceAll('.', '\\.')}\\\\?"`), path);
    }
  }
});

test('nothing is downloaded from the original project', async () => {
  for (const path of files) {
    assert.doesNotMatch(await read(path), /(?:cdn\.jsdelivr\.net\/gh|raw\.githubusercontent\.com|api\.github\.com\/repos)\/AumGupta/, path);
  }
});

test('nothing is loaded from another server than the one of the theme', async () => {
  const styles = ['abyss.css', 'styles/abyss-je.css', 'styles/abyss-mbe.css', 'styles/abyss-lite.css', 'scripts/spotlight/spotlight.css', 'fonts/google-sans.css'];
  for (const path of styles) assert.doesNotMatch(await read(path), /(?:url\(|@import)\s*['"]?(?:https?:)?\/\//, path);
  const page = await read('scripts/spotlight/spotlight.html');
  assert.doesNotMatch(page, /<(?:link|script|img)[^>]*(?:href|src)="(?:https?:)?\/\//);
  assert.doesNotMatch(page, /fonts\.g(?:oogleapis|static)\.com/);
});

test('every font has its file and its licence', async () => {
  const names = [...(await read('fonts/google-sans.css')).matchAll(/url\('([^']+)'\)/g)].map(match => match[1]);
  assert.ok(names.length > 5);
  for (const name of [...names, 'material-icons-round.woff2', 'google-sans-OFL.txt', 'material-icons-LICENSE.txt']) await access(new URL(`../fonts/${name}`, import.meta.url));
});

test('local files linked from the guides exist', async () => {
  for (const path of ['README.md', 'SETUP.md']) {
    const text = await read(path);
    const links = [...text.matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)|<img src="(?!https?:)([^"]+)"/g)].map(match => match[1] || match[2]);
    for (const link of links) await access(new URL(`../${link}`, import.meta.url));
  }
});

test('the original author stays credited', async () => {
  assert.match(await read('LICENSE'), /Copyright \(c\) 2026 Om Gupta/);
  assert.match(await read('README.md'), /github\.com\/AumGupta\/abyss-jellyfin/);
});

test('the plugin has one identity, and one catalogue address', async () => {
  const id = (await read('plugin/src/Plugin.cs')).match(/new\("([0-9a-f-]{36})"\)/)[1];
  assert.ok((await read('plugin/src/settings.html')).includes(`'${id}'`));
  const build = await read('scripts/plugin/build.sh');
  assert.ok(build.includes(`"${id}"`));
  assert.ok(build.includes('/releases/latest/download/manifest.json'));
  assert.ok((await read('README.md')).includes('https://github.com/valentingbt/deeper-abyss/releases/latest/download/manifest.json'));
});

test('the catalogue shows the logo, from the tag of the release', async () => {
  const build = await read('scripts/plugin/build.sh');
  const path = build.match(/"imageUrl": f"https:\/\/raw\.githubusercontent\.com\/valentingbt\/deeper-abyss\/v\{version\}\/([^"]+)"/)[1];
  await access(new URL(`../${path}`, import.meta.url));
});
