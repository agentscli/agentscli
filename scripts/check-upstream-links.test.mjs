import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function run(t, status) {
  const root = mkdtempSync(join(tmpdir(), 'upstream-links-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const docs = join(root, 'src/content/docs/foundations');
  mkdirSync(docs, { recursive: true });
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL('./check-upstream-links.mjs', import.meta.url), join(root, 'scripts/check.mjs'));

  for (const [file, urls] of [
    ['one.mdx', ['https://example.org/doc#intro', 'https://example.org/doc#details']],
    ['two.mdx', ['https://example.org/doc#intro', 'https://example.org/doc?v=2']],
  ]) {
    const refs = urls.map((url) => `{ url: '${url}' }`).join(', ');
    writeFileSync(join(docs, file), `<UpstreamRefs checkedAt="2026-01-01" refs={[${refs}]} />`);
  }

  writeFileSync(join(root, 'mock.mjs'), `
    globalThis.fetch = async (url, { method }) => {
      console.log(method, url);
      return { status: url.endsWith('?v=2') ? 200 : ${status} };
    };
  `);
  return spawnSync(process.execPath, ['--import', './mock.mjs', 'scripts/check.mjs', '--network'],
    { cwd: root, encoding: 'utf8' });
}

test('probes each target once, preserving query strings and the full reference count', (t) => {
  const { status, stdout, stderr } = run(t, 200);
  assert.equal(status, 0, stderr);
  assert.deepEqual(stdout.trim().split('\n').sort(), [
    'Checked 4 upstream URLs across 2 Foundations pages (network).',
    'HEAD https://example.org/doc',
    'HEAD https://example.org/doc?v=2',
  ]);
});

test('retries a failed HEAD once and reports every original reference', (t) => {
  const { status, stdout, stderr } = run(t, 404);
  assert.equal(status, 1, stderr);
  assert.deepEqual(stdout.trim().split('\n').sort(), [
    'GET https://example.org/doc',
    'HEAD https://example.org/doc',
    'HEAD https://example.org/doc?v=2',
  ]);
  assert.deepEqual(stderr.trim().split('\n').sort(), [
    'Found 3 upstream link problem(s):',
    '✗ one.mdx: https://example.org/doc#details (404)',
    '✗ one.mdx: https://example.org/doc#intro (404)',
    '✗ two.mdx: https://example.org/doc#intro (404)',
  ]);
});
