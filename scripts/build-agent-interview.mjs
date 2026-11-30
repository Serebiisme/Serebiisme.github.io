// SPDX-License-Identifier: GPL-3.0-only
// Rebuild from the unmodified, pinned Markdown and images in the published album.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import katex from 'katex';
import { zipSync, strToU8 } from 'fflate';
import { buildManifest } from './generate-offline-manifest.mjs';

const root = fileURLToPath(new URL('../learn/ai-agent-interview/', import.meta.url));
const commit = '275fdf1eeb65e3b233081d3b8e74ff5d8eeb2e03';
const repository = 'https://github.com/WeThinkIn/AIGC-Interview-Book';
const upstream = `${repository}/blob/${commit}/`;
const sourceDir = 'AI Agent基础';
const practiceDir = '热门AI学习核心课程与教程';
const practiceFile = practiceDir + '/16_AI_Agent工程实战：基础80问学习AI Agent.md';
const practiceMarkdown = 'practice-source/practice.md';
const examplePath = 'practice-source/examples/agent_course_assistant.py';
const route = '/learn/ai-agent-interview/';
const zipName = `ai-agent-interview-${commit.slice(0, 7)}.zip`;
const title = 'AI Agent 基础 · 面试手册';
const chapterTitles = [
  'AI Agent 基础', '编码 Agent 与 AgentOS 工程', '设计模式与工作流编排',
  'MCP 与 A2A 协议', '记忆与上下文工程', '安全评测与 AgentOps',
  '企业级 Agent 平台与产品落地', 'Agent Harness Engineering',
  '自进化 Agent 与多平台运行时', 'Agent RAG 与混合检索工程',
];

const md = new MarkdownIt({ html: false });
const escape = md.utils.escapeHtml;
const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');
const sourceLink = (file) => upstream + encodePath(sourceDir + '/' + file);

async function listFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      for (const child of await listFiles(join(directory, entry.name))) {
        files.push(entry.name + '/' + child);
      }
    } else if (entry.isFile()) {
      files.push(entry.name);
    }
  }
  return files.sort();
}

const originals = await listFiles(join(root, 'original'));
const originalSet = new Set(originals);
const chapters = [];
for (const file of originals.filter((path) => /^\d\d_.+\.md$/.test(path))) {
  const number = file.slice(0, 2);
  const source = await readFile(join(root, 'original', file), 'utf8');
  const headings = [...source.matchAll(/^<h([12]) id="(q-\d+)">([^\n]+?)<\/h\1>[ \t]*$/gm)];
  if (number !== String(chapters.length + 1).padStart(2, '0') || !headings.length) {
    throw new Error('Unexpected chapter structure: ' + file);
  }
  const sections = headings.map((match, i) => ({
    level: Number(match[1]),
    id: match[2],
    title: match[3],
    body: source.slice(match.index + match[0].length, headings[i + 1]?.index ?? source.length),
  }));
  chapters.push({
    file, number, title: chapterTitles[Number(number) - 1], path: 'chapters/' + number + '.html',
    sections, count: sections.filter((section) => section.level === 2).length,
  });
}
if (chapters.length !== chapterTitles.length) throw new Error('Incomplete source directory');
const guide = await readFile(join(root, 'original/readme.md'), 'utf8');
const practice = await readFile(join(root, practiceMarkdown), 'utf8');
const pageByFile = new Map(chapters.map((c) => [sourceDir + '/' + c.file, c.path]));
pageByFile.set(sourceDir + '/readme.md', 'guide.html');
pageByFile.set(practiceFile, 'practice.html');
pageByFile.set(practiceDir + '/examples/agent_course_assistant.py', examplePath);
const illustrations = originals.filter((path) => ['.png', '.gif'].includes(extname(path)));

md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const href = token.attrGet('href');
  if (href && !href.startsWith('#') && !/^https?:\/\//i.test(href)) {
    const [encoded, fragment] = href.split('#');
    const path = posix.join(env.sourceDirectory, decodeURIComponent(encoded));
    const original = path.startsWith(sourceDir + '/') && path.slice(sourceDir.length + 1);
    let target = pageByFile.get(path);
    if (target) target = env.prefix + target;
    else if (originalSet.has(original)) target = env.prefix + 'original/' + encodePath(original);
    else if (path === practiceDir + '/README.md') target = upstream + encodePath(path);
    else throw new Error('Unresolved source link: ' + href);
    token.attrSet('href', target + (fragment ? '#' + fragment : ''));
  }
  return renderer.renderToken(tokens, index, options);
};
const renderImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const path = decodeURIComponent(token.attrGet('src'));
  if (!originalSet.has(path) || !path.startsWith('imgs/')) throw new Error('Missing image: ' + path);
  token.attrSet('src', env.prefix + 'original/' + encodePath(path));
  token.attrSet('loading', 'lazy');
  return renderImage(tokens, index, options, env, renderer);
};
const renderFence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  if (env.sourceDirectory === practiceDir && tokens[index].info.trim() === 'mermaid') {
    return '<figure class="practice-diagram"><a href="practice-flow.svg"><img src="practice-flow.svg" alt="课程预约助手架构，从请求进入运行时，经记忆与检索、模型提案和授权，到业务查询或确认后提交，再核验结果。"></a><figcaption>课程预约助手的执行流程 · 点击查看大图</figcaption></figure>\n';
  }
  if (tokens[index].info.trim() !== 'math') return renderFence(tokens, index, options, env, renderer);
  const formula = katex.renderToString(tokens[index].content.trim(), {
    displayMode: true, output: 'mathml', throwOnError: true, trust: false,
  });
  return `<div class="equation">${formula}</div>\n`;
};
md.renderer.rules.table_open = () => '<div class="table-scroll"><table>\n';
md.renderer.rules.table_close = () => '</table></div>\n';

function renderText(text, prefix, sourceDirectory = sourceDir) {
  const normalized = text
    .replace(/^[ \t]*(?:<div align="center">|<\/div>)[ \t]*$/gm, '')
    .replace(/^\$\$\s*\n([\s\S]*?)^\$\$[ \t]*$/gm, (_, formula) => '~~~math\n' + formula + '~~~');
  return md.render(normalized, { prefix, sourceDirectory });
}

const questionTotal = chapters.reduce((sum, chapter) => sum + chapter.count, 0);
function frame({ name, prefix, portable, body, saveScript = false }) {
  const library = portable ? '' : '<a href="/learn/">AI 学习</a>';
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f4f1ea">
  <title>${escape(name)} · Serebii Labs</title>
  <link rel="stylesheet" href="${prefix}reader.css">
</head>
<body>
  <a class="skip" href="#main">跳至正文</a>
  <div class="shell">
    <header class="mast"><a class="brand" href="${portable ? prefix + 'index.html' : '/'}"><i aria-hidden="true"></i>Serebii Labs</a>
      <nav aria-label="课程导航">${library}<a href="${prefix}index.html#chapters">专辑目录</a></nav>
    </header>
    <main id="main">${body}</main>
    <footer><span>WeThinkIn · 《三年面试五年模拟》</span>
      <span><a href="${prefix}index.html#sources">来源与版本</a> · <a href="${prefix}LICENSE.txt">GPLv3</a></span>
    </footer>
  </div>${saveScript && !portable ? '\n  <script type="module" src="save.js"></script>' : ''}
</body>
</html>\n`;
}

function album(portable, zipBytes) {
  const chapterLinks = chapters.map((c) => `<li><a href="${c.path}">
    <span class="number">${c.number}</span><strong>${escape(c.title)}</strong><span class="count">${c.count} 问</span></a></li>`).join('\n');
  const extras = illustrations.filter((path) => posix.dirname(path) === 'imgs');
  const figures = extras.map((file) => {
    const path = 'original/' + encodePath(file);
    const name = escape(posix.basename(file, extname(file)));
    return `<figure><a href="${path}"><img src="${path}" alt="${name}" loading="lazy"></a><figcaption>${name}</figcaption></figure>`;
  }).join('\n');
  const saveActions = portable ? '' : `<section class="save-bar" aria-label="离线阅读">
    <button type="button" id="save" hidden>保存到此浏览器</button>
    <a class="button" href="${zipName}" download>下载离线包 <small>ZIP · ${(zipBytes / 1048576).toFixed(1)} MiB</small></a>
    <p id="save-status" role="status">离线包解压后，打开 index.html 即可阅读。</p>
  </section>`;
  return frame({ name: title, prefix: '', portable, saveScript: true, body: `
    <section class="album-intro">
      <div><p class="byline">WeThinkIn · 三年面试五年模拟</p>
        <h1>AI Agent 基础<br><em>面试手册</em></h1>
        <p class="lede">从一次工具调用，到能检索、协作和接受评测的 Agent 系统。按专题复习原书的中文面试问答。</p>
        <div class="intro-links"><a class="primary button" href="${chapters[0].path}">从第一章开始 →</a><a class="button" href="practice.html">基础 80 问实战 →</a><a href="guide.html">原版导读</a></div>
      </div>
      <aside class="fact-sheet" aria-label="收录内容"><p>面试问题</p><strong>${questionTotal}</strong>
        <div><span>${chapters.length} 章</span><span>12 节实战</span></div></aside>
    </section>
    ${saveActions}
    <section id="chapters"><h2 class="section-title">章节目录</h2><ol class="catalog">${chapterLinks}</ol></section>
    <details class="supplement"><summary>补充插图 <span>${extras.length} 幅</span></summary><div class="gallery">${figures}</div></details>
    <section id="sources" class="sources"><h2>来源与版本</h2>
      <p>本专辑收录 WeThinkIn《AIGC-Interview-Book》的「AI Agent基础」目录，固定于 <a href="${repository}/tree/${commit}/${encodePath(sourceDir)}">${commit.slice(0, 7)} ↗</a>。
      正文、插图、基础 80 问实战及配套代码随离线版提供。外部参考资料需联网访问。</p>
      <a href="SOURCE.md">整理说明</a> · <a href="original/readme.md">目录原稿</a> · <a href="LICENSE.txt">许可证全文</a>
    </section>` });
}

function chapterPage(chapter, index, portable) {
  const sections = chapter.sections;
  const contents = sections.map((s) => `<li class="depth-${s.level}"><a href="#${s.id}">${escape(s.title.replace(/^面试问题：/, ''))}</a></li>`).join('\n');
  const text = sections.map((s) => {
    const level = s.level + 1;
    return `<h${level} id="${s.id}">${escape(s.title)}</h${level}>\n${renderText(s.body, '../')}`;
  }).join('\n');
  const previous = chapters[index - 1];
  const next = chapters[index + 1];
  return frame({ name: chapter.title, prefix: '../', portable, body: `
    <header class="chapter-head"><p class="byline"><a href="../index.html">AI Agent 基础 · 面试手册</a> / 第 ${chapter.number} 章</p>
      <h1>${escape(chapter.title)}</h1>
      <p class="chapter-meta">WeThinkIn · ${chapter.count} 道面试问题 · <a href="../original/${encodePath(chapter.file)}">Markdown 原稿</a></p>
    </header>
    <div class="reading-grid">
      <aside class="toc-panel"><details id="contents"><summary>本章目录 <span>${chapter.count} 问</span></summary><ul>${contents}</ul></details></aside>
      <article class="prose">${text}
        <nav class="turn-page" aria-label="翻章">
          <a href="${previous ? previous.number + '.html' : '../index.html'}">← ${previous ? escape(previous.title) : '专辑首页'}</a>
          <a href="${next ? next.number + '.html' : '../index.html#chapters'}">${next ? escape(next.title) : '返回专辑目录'} →</a>
        </nav>
      </article>
    </div>` });
}

function practicePage(portable) {
  const body = practice.slice(practice.indexOf('\n') + 1)
    .replaceAll('[返回课程总览]', '[上游课程总览（联网）]')
    .replace('从仓库根目录执行：', '从离线包解压后的目录执行（Python 3.10+）：')
    .replace('"' + practiceDir + '/examples/agent_course_assistant.py"', examplePath);
  const env = { prefix: '', sourceDirectory: practiceDir };
  const tokens = md.parse(body, env);
  const contents = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.type !== 'heading_open' || token.tag !== 'h2') continue;
    const name = tokens[index + 1].content;
    const lesson = /^第 (\d+) 课：/.exec(name);
    const id = lesson ? 'lesson-' + lesson[1] : name.startsWith('80 问') ? 'questions' : '';
    if (!id) continue;
    token.attrSet('id', id);
    contents.push(`<li><a href="#${id}">${escape(name)}</a></li>`);
  }
  return frame({ name: '基础 80 问实战', prefix: '', portable, body: `
    <header class="chapter-head">
      <p class="byline"><a href="index.html">AI Agent 基础 · 面试手册</a> / 配套实战</p>
      <h1>基础 80 问实战</h1>
      <p class="chapter-meta">WeThinkIn · 12 节实验 · <a href="${practiceMarkdown}">Markdown 原稿</a></p>
      <div class="intro-links practice-actions"><a class="primary button" href="#lesson-1">开始第 1 课</a><a class="button" href="#questions">跳至 80 问索引</a></div>
    </header>
    <div class="reading-grid">
      <aside class="toc-panel"><details open><summary>实战目录</summary><ul>${contents.join('\n')}</ul></details></aside>
      <article class="prose">${md.renderer.render(tokens, md.options, env)}</article>
    </div>` });
}

function pages(portable, zipBytes = 0) {
  const guideBody = guide.slice(guide.indexOf('\n') + 1).replace(/^- :[a-z_]+: /gm, '- ');
  return new Map([
    ['index.html', album(portable, zipBytes)],
    ['practice.html', practicePage(portable)],
    ['guide.html', frame({ name: '原版导读', prefix: '', portable, body: `<div class="chapter-head">
      <p class="byline">WeThinkIn · AI Agent 基础</p><h1>原版导读</h1></div>
      <article class="prose guide">${renderText(guideBody, '')}</article>` })],
    ...chapters.map((chapter, i) => [chapter.path, chapterPage(chapter, i, portable)]),
  ]);
}

// The portable edition has only relative reading links and no script or service worker.
const entries = {};
for (const file of ['reader.css', 'LICENSE.txt', 'SOURCE.md', 'practice-flow.svg', practiceMarkdown, examplePath, ...originals.map((path) => 'original/' + path)]) {
  entries[file] = new Uint8Array(await readFile(join(root, file)));
}
for (const [path, html] of pages(true)) entries[path] = strToU8(html);
const archive = zipSync(entries, { level: 6, mtime: new Date(2026, 9, 16, 16, 6, 46) });
await mkdir(join(root, 'chapters'), { recursive: true });
await writeFile(join(root, zipName), archive);
for (const [path, html] of pages(false, archive.length)) await writeFile(join(root, path), html);
const manifest = await buildManifest(root, route, commit);
await writeFile(join(root, 'offline-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${chapters.length} chapters, ${questionTotal} interview questions, ${illustrations.length} images, ${manifest.assets.length} offline assets, ZIP ${archive.length} bytes`);
