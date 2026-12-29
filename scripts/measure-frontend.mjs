// Run after pnpm build. Counts production artifacts, independent of traffic,
// cache state or whether a reader scrolls far enough to hydrate each island.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';

const dist = process.argv[2] ?? 'dist';
const source = process.argv[3] ?? 'src';
const artifacts = {};
let inlineScriptBytes = 0;
let islands = 0;

for (const [kind, pattern] of Object.entries({
  js: '_astro/**/*.js',
  css: '_astro/**/*.css',
  fonts: '_astro/**/*.woff*',
  html: '**/*.html',
  favicon: 'favicon.svg',
})) {
  const files = globSync(pattern, { cwd: dist });
  if (!files.length) throw new Error(`Missing ${kind} output in ${dist}. Run pnpm build first.`);
  let bytes = 0;
  let gzipBytes = 0;
  for (const file of files) {
    const data = readFileSync(join(dist, file));
    bytes += data.length;
    gzipBytes += gzipSync(data).length;
    if (kind !== 'html') continue;
    const html = data.toString();
    islands += html.match(/<astro-island\s/g)?.length ?? 0;
    // Inline scripts already count towards the HTML totals.
    for (const [, attrs, script] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (!/\bsrc=|application\/(?:ld\+)?json/i.test(attrs)) {
        inlineScriptBytes += Buffer.byteLength(script);
      }
    }
  }
  artifacts[kind] = { files: files.length, bytes, gzipBytes };
}

// Count call sites, including generic calls, without matching imports or comments.
const hooks = { useState: 0, useReducer: 0, useEffect: 0, useRef: 0, useMemo: 0, useCallback: 0 };
function visit(node) {
  if (ts.isCallExpression(node)) {
    const name = node.expression.getText().replace(/^React\./, '');
    if (Object.hasOwn(hooks, name)) hooks[name]++;
  }
  ts.forEachChild(node, visit);
}

let lines = 0;
for (const file of globSync('{components,layouts,lib,pages,styles}/**/*.{astro,tsx,ts,mjs,css}', { cwd: source })) {
  const code = readFileSync(join(source, file), 'utf8');
  lines += code.split('\n').length - Number(code.endsWith('\n'));
  if (/\.tsx?$/.test(file)) visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true));
}
if (!lines) throw new Error(`No frontend source in ${source}`);
console.log(JSON.stringify({ artifacts, inlineScriptBytes, islands, hooks, lines }, null, 2));
