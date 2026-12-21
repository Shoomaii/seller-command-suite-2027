import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('free preview has a search description of a usable length', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const match = html.match(/<meta name="description" content="([^"]+)"\/>/);
  assert.ok(match, 'meta description missing');
  assert.ok(match[1].length >= 70 && match[1].length <= 160, `length ${match[1].length}`);
});
