import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

const read = (path) =>
  readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const repositoryRoot = resolve(new URL('..', import.meta.url).pathname);
const courseRoot = join(repositoryRoot, 'learn', 'ai-agent-book');

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

test('root page exposes the course library, visual notes, and prototypes', async () => {
  const html = await read('index.html');
  assert.match(html, /<a href="\/learn\/">AI 学习<\/a>/);
  assert.match(html, /<a href="\/notes\/">图解笔记<\/a>/);
  assert.match(html, /<a href="\/prototypes\/">产品原型<\/a>/);
  assert.match(html, /<a class="card card-large" href="\/learn\/">/);
  assert.match(html, /<a class="card card-mid" href="\/notes\/">/);
  assert.match(html, /<a class="card card-small" href="\/prototypes\/">/);
  assert.match(html, /<a class="card card-small" href="\/playground\/">/);
  assert.match(html, /05 \/ 已发布/);
  assert.match(html, /<strong>05<\/strong>/);
  assert.match(html, /最新更新：按北京时间排列的灵感日志。/);
  assert.match(html, /href="\/world-clock\/"/);
  assert.doesNotMatch(html, /aria-disabled="true"/);
});

test('prototypes shelf connects Credit Keeper simulator and flowchart', async () => {
  const shelf = await read('prototypes/index.html');
  const detail = await read('prototypes/credit-keeper/index.html');
  const simulator = await read('prototypes/credit-keeper/simulator.html');
  const flowchart = await read('prototypes/credit-keeper/flowchart.html');
  assert.match(shelf, /href="\/prototypes\/credit-keeper\/simulator\.html"/);
  assert.match(shelf, /href="\/prototypes\/credit-keeper\/flowchart\.html"/);
  assert.match(detail, /分期管家/);
  assert.match(simulator, /分期管家/);
  assert.match(flowchart, /分期管家/);
});

test('visual notes shelf connects both normalization explainers', async () => {
  const shelf = await read('notes/index.html');
  const minMax = await read('notes/normalization/index.html');
  const sigmoid = await read('notes/sigmoid/index.html');
  assert.match(shelf, /href="\/notes\/normalization\/"/);
  assert.match(shelf, /href="\/notes\/sigmoid\/"/);
  assert.match(minMax, /href="\/notes\/sigmoid\/"/);
  assert.match(sigmoid, /href="\/notes\/normalization\/"/);
});

test('MMR visual note is reachable from the shelf and has described diagrams', async () => {
  const shelf = await read('notes/index.html');
  const mmr = await read('notes/mmr/index.html');
  assert.match(shelf, /href="\/notes\/mmr\/"/);
  assert.match(mmr, /href="\/notes\/"/);
  assert.match(mmr, /MMR/);
  assert.equal((mmr.match(/<svg\b[^>]*role="img"[^>]*aria-labelledby="[^"]+"/g) ?? []).length, 3);
  assert.equal((mmr.match(/<desc\b/g) ?? []).length, 3);
});

test('Jaccard visual note is reachable and crosslinks the MMR example', async () => {
  const shelf = await read('notes/index.html');
  const mmr = await read('notes/mmr/index.html');
  const jaccard = await read('notes/jaccard/index.html');
  assert.match(shelf, /href="\/notes\/jaccard\/"/);
  assert.match(mmr, /href="\/notes\/jaccard\/"/);
  assert.match(jaccard, /href="\/notes\/mmr\/"/);
  assert.equal((jaccard.match(/<svg\b[^>]*role="img"[^>]*aria-labelledby="[^"]+"/g) ?? []).length, 3);
  assert.equal((jaccard.match(/<desc\b/g) ?? []).length, 3);
});

test('GitHub Pages bypasses Jekyll so generated _astro assets are published', async () => {
  await access(join(repositoryRoot, '.nojekyll'));
});

test('course library has accessible PWA and rendering hooks', async () => {
  const html = await read('learn/index.html');
  assert.match(html, /<title>AI 学习 · Serebii Labs<\/title>/);
  const navigation = html.match(/<nav aria-label="课程库导航">([\s\S]*?)<\/nav>/);
  assert.ok(navigation, 'course library navigation exists');
  assert.match(navigation[1], /<a href="\/notes\/">图解笔记<\/a>/);
  assert.match(
    html,
    /rel="manifest" href="\/learn\/manifest\.webmanifest"/,
  );
  assert.match(html, /id="course-grid"/);
  assert.match(html, /id="course-card-template"/);
  assert.match(html, /src="\/learn\/app\.js"/);
  assert.match(html, /课程版权归原作者/);
});

test('generated course includes the complete Chinese reading sequence', async () => {
  const required = [
    'index.html',
    'introduction/index.html',
    ...Array.from({ length: 10 }, (_, index) =>
      `book/chapter${index + 1}/index.html`),
    'afterword/index.html',
    'reference-answers/index.html',
    'LICENSE.txt',
    'SOURCE.md',
    'offline-manifest.json',
  ];
  for (const path of required) {
    await readFile(join(courseRoot, path));
  }
});

test('generated course contains only Simplified Chinese edition assets', async () => {
  const topLevel = await readdir(courseRoot);
  assert.deepEqual(
    topLevel.filter((entry) => entry.startsWith('book-')),
    [],
  );
  const themedEditions = await readdir(
    join(courseRoot, 'figures', 'book'),
  );
  assert.deepEqual(themedEditions, ['book']);
  await assert.rejects(access(join(courseRoot, 'figures', 'chapter2-en')));
});

test('offline manifest includes every generated course file exactly once', async () => {
  const files = (await walk(courseRoot))
    .map((path) => relative(courseRoot, path).split(sep).join('/'))
    .filter((path) => path !== 'offline-manifest.json')
    .map((path) => `/learn/ai-agent-book/${path}`)
    .sort();
  const manifest = JSON.parse(
    await readFile(join(courseRoot, 'offline-manifest.json'), 'utf8'),
  );
  assert.deepEqual([...manifest.assets].sort(), files);
  assert.equal(new Set(manifest.assets).size, manifest.assets.length);
});

test('generated runtime assets stay under the same course origin', async () => {
  const files = await walk(courseRoot);
  const generated = files.filter((path) => /\.(?:html|css)$/.test(path));

  for (const path of generated) {
    const contents = await readFile(path, 'utf8');
    for (const [tag] of contents.matchAll(/<(?:script|img|source)\b[^>]*>/gi)) {
      assert.doesNotMatch(
        tag,
        /\b(?:src|srcset)="https?:\/\//i,
        relative(courseRoot, path),
      );
    }
    for (const [tag] of contents.matchAll(/<link\b[^>]*>/gi)) {
      if (!/\brel="[^"]*(?:stylesheet|icon|preload|modulepreload|manifest)[^"]*"/i.test(tag)) continue;
      assert.doesNotMatch(
        tag,
        /\bhref="https?:\/\//i,
        relative(courseRoot, path),
      );
    }
    assert.doesNotMatch(contents, /url\(["']?https?:\/\//i, relative(courseRoot, path));
  }
});
