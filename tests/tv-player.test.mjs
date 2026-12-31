import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../abyss.css', import.meta.url), 'utf8');
const rule = selector => {
  const at = css.indexOf(`\n${selector} {`);
  assert.notEqual(at, -1, `missing rule: ${selector}`);
  return css.slice(at, css.indexOf('}', at));
};

test('the seek preview of the TV player grows upwards, away from the slider', () => {
  const preview = rule('.layout-tv .chapterThumbContainer');
  assert.match(preview, /transform: scale\(1\.5\) !important/);
  assert.match(preview, /transform-origin: 50% 100%/);
  assert.doesNotMatch(preview, /\btop:/);
});

test('the control bar of the TV player stays below two lines of subtitles', () => {
  assert.match(rule('.layout-tv .videoOsdBottom'), /margin-bottom: 16px !important/);
  assert.match(rule('.layout-tv .videoOsdBottom .osdControls'), /padding: 8px 12px/);
  assert.match(rule('.layout-tv .videoOsdBottom .sliderContainer'), /margin-top: 4px !important/);
  assert.ok(css.indexOf('\n.layout-tv .videoOsdBottom {') > css.indexOf('\n.videoOsdBottom {'));
});

test('the time in the seek preview stays on screen at the very start of a film', () => {
  const text = rule('.layout-tv .chapterThumbTextContainer');
  assert.match(text, /left: 0;\s*right: 0;/);
  assert.match(text, /text-align: center/);
});
