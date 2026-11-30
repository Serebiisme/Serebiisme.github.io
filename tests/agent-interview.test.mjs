import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { buildManifest } from '../scripts/generate-offline-manifest.mjs';

const root = fileURLToPath(new URL('../learn/ai-agent-interview/', import.meta.url));
const prefix = '/learn/ai-agent-interview/';
const commit = '275fdf1eeb65e3b233081d3b8e74ff5d8eeb2e03';
const sourceTree = 'c03fe67eeefc55651f63dec66775b3fd0009f71d';
const zipName = 'ai-agent-interview-275fdf1.zip';
const practiceMarkdown = 'practice-source/practice.md';
const practiceExample = 'practice-source/examples/agent_course_assistant.py';

function gitHash(type, data) {
  return createHash('sha1').update(`${type} ${data.length}\0`).update(data).digest();
}

// Git sorts trees by the byte name, comparing directory names with a trailing slash.
async function gitTree(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const key = (entry) => Buffer.from(entry.name + (entry.isDirectory() ? '/' : ''));
  const records = [];
  for (const entry of entries.sort((a, b) => key(a).compare(key(b)))) {
    const path = join(directory, entry.name);
    const dir = entry.isDirectory();
    records.push(Buffer.from(`${dir ? '40000' : '100644'} ${entry.name}\0`));
    records.push(dir ? await gitTree(path) : gitHash('blob', await readFile(path)));
  }
  return gitHash('tree', Buffer.concat(records));
}

test('the album contains the exact tree and license from the requested Git commit', async () => {
  assert.equal((await gitTree(join(root, 'original'))).toString('hex'), sourceTree);
  assert.equal(gitHash('blob', await readFile(join(root, 'LICENSE.txt'))).toString('hex'),
    'f288702d2fa16d3cdf0035b15a9fcbc552cd88e7');
  const courses = JSON.parse(await readFile(join(root, '../courses.json')));
  const course = courses.find((c) => c.route === prefix);
  assert.equal(course.sourceCommit, commit);
  assert.equal(course.chapterCount, 10);
  assert.equal(course.autoCache, false);
  const manifest = JSON.parse(await readFile(join(root, 'offline-manifest.json')));
  assert.deepEqual(manifest, await buildManifest(root, prefix, commit));
});

test('all original question anchors and source files survive both offline editions', async () => {
  const archive = unzipSync(await readFile(join(root, zipName)));
  const originals = await readdir(join(root, 'original'), { recursive: true, withFileTypes: true });
  let questions = 0;
  for (const entry of originals.filter((e) => e.isFile())) {
    const file = join(entry.parentPath, entry.name);
    const byteSource = await readFile(file);
    assert.deepEqual(Buffer.from(archive[file.slice(root.length)]), byteSource);
    if (!/^\d\d_.*\.md$/.test(entry.name)) continue;
    const anchors = [...byteSource.toString().matchAll(/<h([12]) id="(q-\d+)">/g)];
    questions += anchors.filter((s) => s[1] === '2').length;
    const path = 'chapters/' + entry.name.slice(0, 2) + '.html';
    for (const html of [await readFile(join(root, path), 'utf8'), new TextDecoder().decode(archive[path])]) {
      assert.deepEqual([...html.matchAll(/<h[23] id="(q-\d+)">/g)].map((m) => m[1]), anchors.map((m) => m[2]));
      for (const [, , id] of anchors) assert.ok(html.includes(`href="#${id}"`));
    }
  }
  assert.equal(questions, 283);
  assert.equal(Object.keys(archive).filter((name) => name.endsWith('.html')).length, 13);
  for (const [name, bytes] of Object.entries(archive).filter(([name]) => name.endsWith('.html'))) {
    assert.doesNotMatch(new TextDecoder().decode(bytes), /<script\b|(?:href|src)="\/|href="[^"]+\.zip"/, name);
  }
});

test('all 80 numbered practice answers reach the original chapter anchor in both editions', async () => {
  const archive = unzipSync(await readFile(join(root, zipName)));
  const markdown = await readFile(join(root, practiceMarkdown));
  const example = await readFile(join(root, practiceExample));
  assert.equal(gitHash('blob', markdown).toString('hex'), '705bc710c636eee210e19ce78ed7fa97605835da');
  assert.equal(gitHash('blob', example).toString('hex'), '115b6f0de4ab6a0e2666d9b07c908ed04938437d');
  for (const path of [practiceMarkdown, practiceExample, 'practice-flow.svg']) {
    assert.deepEqual(Buffer.from(archive[path]), await readFile(join(root, path)));
  }

  const expected = [...markdown.toString().matchAll(/^\| (\d+) \| \[.+?\]\(\.\.\/AI%20Agent基础\/(\d\d)_[^#]+#(q-\d+)\) \|$/gm)]
    .map(([, number, chapter, anchor]) => [Number(number), `chapters/${chapter}.html`, anchor]);
  assert.deepEqual(expected.map(([number]) => number), Array.from({length: 80}, (_, i) => i + 1));
  const chapterPaths = [...new Set(expected.map(([, path]) => path))];
  const decode = (path) => new TextDecoder().decode(archive[path]);
  for (const read of [(path) => readFile(join(root, path), 'utf8'), decode]) {
    const html = await read('practice.html');
    const actual = [...html.matchAll(/<td>(\d+)<\/td>\n<td><a href="(chapters\/\d\d\.html)#(q-\d+)"/g)]
      .map(([, number, chapter, anchor]) => [Number(number), chapter, anchor]);
    assert.deepEqual(actual, expected);
    assert.deepEqual([...html.matchAll(/<h2 id="lesson-(\d+)">/g)].map(([, n]) => Number(n)),
      Array.from({length: 12}, (_, i) => i + 1));
    const chapters = new Map(await Promise.all(chapterPaths.map(async (path) => [path, await read(path)])));
    for (const [, path, anchor] of expected) assert.ok(chapters.get(path).includes(`id="${anchor}"`), path + '#' + anchor);
    assert.match(await read('index.html'), /href="practice.html"/);
    assert.match(await read('guide.html'), /href="practice.html"/);
    assert.match(await read('chapters/10.html'), /href="\.\.\/practice.html"/);
  }
});
