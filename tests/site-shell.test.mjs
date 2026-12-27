import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const cache = new Map();
let pathname = '/';

function load(file, dependencies = {}) {
  if (cache.has(file)) return cache.get(file);

  const compiled = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const loadedModule = { exports: {} };

  function resolve(id) {
    if (Object.hasOwn(dependencies, id)) return dependencies[id];
    if (id === 'next/navigation') return { usePathname: () => pathname };
    if (id === 'next/link') {
      return { __esModule: true, default: ({ children, ...props }) => React.createElement('a', props, children) };
    }
    if (id === 'next/image') {
      return { __esModule: true, default: ({ src, alt, width, height }) => React.createElement('img', { src, alt, width, height }) };
    }
    if (id.endsWith('.module.css')) {
      return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
    }
    if (id.startsWith('@/') || id.startsWith('.')) {
      const base = id.startsWith('@/') ? id.slice(2) : path.join(path.dirname(file), id);
      if (base.endsWith('.json')) return require(path.join(root, base));
      const target = ['.ts', '.tsx'].map(extension => base + extension)
        .find(candidate => fs.existsSync(path.join(root, candidate)));
      assert.ok(target, 'Resolve component dependency: ' + id);
      return load(target);
    }
    return require(id);
  }

  new Function('require', 'module', 'exports', compiled)(resolve, loadedModule, loadedModule.exports);
  cache.set(file, loadedModule.exports);
  return loadedModule.exports;
}

const Navbar = load('components/Navbar.tsx').default;
const Footer = load('components/Footer.tsx').default;
const atlasMock = { getDisciplineAtlas: async () => ({ total: 0, fields: [] }) };
const Home = load('app/page.tsx', {'@/lib/discipline-atlas': atlasMock}).default;
const render = component => renderToStaticMarkup(React.createElement(component));
const destinations = ['/blog', '/studies', '/download', '/research', '/community', '/account'];

test('public navigation preserves every existing destination on desktop and mobile', () => {
  for (pathname of ['/', '/blog', '/forum', '/studies', '/account', '/download', '/research', '/community']) {
    const html = render(Navbar);
    assert.match(html, /aria-label="Main navigation"/);
    assert.match(html, /href="\/"/);
    for (const href of destinations) {
      assert.equal(html.split(`href="${href}"`).length - 1, 2, href + ' has desktop and mobile entries');
    }
    assert.match(html, /<details[^>]*>.*<summary/s);
    assert.doesNotMatch(html, /<details[^>]*\sopen(?:\s|>)/);
    assert.doesNotMatch(html, /href="\/forum"/, 'the Forum is reached from Community, not the nav');
  }
});

test('the navbar offers a light/dark switch and the site starts dark', () => {
  pathname = '/';
  assert.match(render(Navbar), /<button[^>]*aria-label="Switch to light mode"/);
  const layout = fs.readFileSync(path.join(root, 'app/layout.tsx'), 'utf8');
  assert.match(layout, /localStorage\.getItem\("hs-site-theme"\)==="light"/);
  const css = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8');
  assert.match(css, /:root \{\n  color-scheme: dark;/);
  assert.match(css, /html\[data-site-theme="light"\] \{\n  color-scheme: light;/);
});

test('the Community tab stays current on Forum pages', () => {
  for (pathname of ['/forum', '/forum/beyond-human-likeness-preserving-the-human-trace', '/community']) {
    assert.match(render(Navbar), /href="\/community"[^>]*aria-current="page"/, pathname);
  }
  pathname = '/forums';
  assert.doesNotMatch(render(Navbar), /aria-current="page"/);
});

test('active navigation identifies the current section without matching similar route names', () => {
  pathname = '/studies/study_005';
  const html = render(Navbar);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 2);
  assert.match(html, /href="\/studies"[^>]*aria-current="page"/);
  pathname = '/studies-unrelated';
  assert.doesNotMatch(render(Navbar), /aria-current="page"/);
});

test('workspace pages retain their own navigation and footer', () => {
  for (pathname of ['/build', '/build/projects', '/build/design', '/build/example', '/build/workspace-123']) {
    assert.equal(render(Navbar), '', pathname);
    assert.equal(render(Footer), '', pathname);
  }
  pathname = '/';
  assert.match(render(Footer), /All rights reserved/);
});

test('the homepage introduces the project with one main heading', async () => {
  const html = renderToStaticMarkup(await Home());
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.doesNotMatch(html, /<main\b/);
  assert.match(html.replace(/<[^>]+>/g, ''), /Open infrastructure for/);
  assert.match(html.replace(/<[^>]+>/g, ''), /human-study research/);
  assert.match(html, /Turn human studies into programs you and others can run, reuse and build on<\/p>/);
});

test('Forum introduces the community before its two original featured posts', async () => {
  const ForumPage = load('app/forum/page.tsx').default;
  const html = render(ForumPage);
  assert.match(html, /<h1[^>]*>Community forum<\/h1>/);
  assert.ok(html.indexOf('Community forum') < html.indexOf('Featured posts'));
  assert.equal((html.match(/<article\b/g) || []).length, 2);
  const posts = load('lib/forum-posts.ts');
  const Article = load('app/forum/[slug]/page.tsx', {
    '@/lib/forum-posts': { ...posts, readForumPost: async () => '## Original heading\n\nOriginal paragraph.' },
  }).default;
  for (const post of posts.forumPosts) {
    assert.ok(html.includes(`href="/forum/${post.slug}"`));
    const article = renderToStaticMarkup(await Article({ params: Promise.resolve({ slug: post.slug }) }));
    assert.ok(article.includes(post.author));
    assert.ok(article.includes(posts.forumPostUrl(post)));
    assert.match(article, /<h2>Original heading<\/h2>/);
    assert.match(article, /href="\/forum"/);
  }
  assert.doesNotMatch(html, /implicit-agent-behavior/);
  assert.ok(html.includes('href="https://forum.humanstudy-hub.com/"'));
  assert.ok(html.includes('/exhibit/starfields/consensus.webp'));
});

test('Blog lists the team posts newest first and renders each with contents when it has sections', async () => {
  const posts = load('lib/blog-posts.ts', { 'server-only': {} });
  const html = render(load('app/blog/page.tsx').default);
  assert.match(html, /<h1[^>]*>Notes from our research<\/h1>/);
  assert.equal((html.match(/<article\b/g) || []).length, posts.blogPosts.length);
  const dates = posts.blogPosts.map(post => post.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.ok(posts.blogPosts.some(post => post.authors.includes('Yuanjun Feng')));
  assert.equal(posts.blogPosts.filter(post => /CoBRA|Calibrating|Implicit/i.test(post.title)).length, 1);
  assert.doesNotMatch(html, /href="\/forum"/, 'the Forum lives on Community');
  const Article = load('app/blog/[slug]/page.tsx').default;
  for (const post of posts.blogPosts) {
    assert.ok(html.includes(`href="/blog/${post.slug}"`));
    const markdown = fs.readFileSync(path.join(root, 'content/blog', `${post.slug}.md`), 'utf8');
    for (const [, src] of markdown.matchAll(/!\[[^\]]*\]\((\/[^ )]+)/g)) {
      assert.ok(fs.existsSync(path.join(root, 'public', src)), `${post.slug} image ${src}`);
    }
    if (post.cover) assert.ok(fs.existsSync(path.join(root, 'public', post.cover.src)), post.cover.src);
    const article = renderToStaticMarkup(await Article({ params: Promise.resolve({ slug: post.slug }) }));
    assert.ok(article.includes(post.title) && article.includes(post.authors));
    assert.match(article, /<h2 id="references">References<\/h2>/);
    const sections = posts.blogSections(markdown);
    assert.equal(article.includes('aria-label="Contents"'), sections.length >= 3, post.slug);
    for (const section of sections) assert.ok(article.includes(`id="${section.id}"`), section.id);
    if (post.authors.includes('Xuan Liu')) assert.match(post.source?.links[0].href ?? '', /^https:\/\/xuanl17\.github\.io\/blog\//, post.slug);
    for (const link of post.source?.links ?? []) assert.ok(article.includes(`href="${link.href}"`), link.href);
  }
  const cobra = posts.blogSections(fs.readFileSync(path.join(root, 'content/blog/calibrating-agent-behavior.md'), 'utf8'));
  assert.ok(cobra.length >= 3);
});

test('Research cards list every arXiv version, newest first, with the latest marked', () => {
  const { papers } = load('app/research/papers.ts');
  const html = render(load('app/research/page.tsx').default);
  for (const paper of papers) {
    const dates = paper.versions.map(entry => entry.date);
    assert.deepEqual(dates, [...dates].sort().reverse(), paper.slug);
    for (const entry of paper.versions) {
      assert.ok(html.includes(`href="https://arxiv.org/abs/${paper.arxivId}${entry.version}"`), paper.slug + entry.version);
    }
    assert.ok(html.includes(`${paper.status} · ${paper.versions[0].version}`), paper.slug);
  }
  assert.equal((html.match(/>Latest</g) || []).length, papers.length);
  assert.ok(papers.find(paper => paper.slug === 'humanstudy-bench').versions.length >= 2);
});

test('every Blog post has enough sections for a contents list', () => {
  const posts = load('lib/blog-posts.ts', { 'server-only': {} });
  for (const post of posts.blogPosts) {
    const markdown = fs.readFileSync(path.join(root, 'content/blog', `${post.slug}.md`), 'utf8');
    assert.ok(posts.blogSections(markdown).length >= 3, post.slug);
  }
  // Posts written without headings keep them out of the text: they only label the contents list.
  assert.deepEqual(posts.blogPosts.filter(post => post.contentsOnly).map(post => post.slug).sort(),
    ['beyond-human-likeness-preserving-the-human-trace', 'hallucination-social-intelligence', 'reproducible-human-studies']);
  assert.match(fs.readFileSync(path.join(root, 'app/blog/blog.module.css'), 'utf8'), /\.contentsOnly \.body h2:not\(\[id="references"\]\)/);
});

test('featured post relay returns the original Markdown and rejects drafts and mismatched IDs', async () => {
  const { forumPosts, readForumPost } = load('lib/forum-posts.ts');
  const post = forumPosts[0];
  const original = '## Heading\n\nExact source.\n';
  const record = { _id: post.id, slug: post.slug, status: 2, contents: { markdown: original } };
  const response = result => async (url, init) => {
    assert.equal(url, 'https://forum.humanstudy-hub.com/graphql');
    assert.equal(JSON.parse(init.body).variables.id, post.id);
    return Response.json({ data: { post: { result } } });
  };
  assert.equal(await readForumPost(post, response(record)), original);
  assert.equal(await readForumPost(post, response({ ...record, draft: true })), null);
  assert.equal(await readForumPost(post, response({ ...record, _id: 'different' })), null);
});

test('contributor profiles show an unavailable state during storage errors', async () => {
  const Profile = load('app/contributors/[id]/page.tsx', {
    '@/lib/community-credit': {
      UUID: /^[a-f0-9-]+$/,
      creditPage: () => 1,
      getContributor: async () => { throw Error('storage unavailable'); },
      listCredits: async () => [],
    },
  }).default;
  const html = renderToStaticMarkup(await Profile({
    params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }),
    searchParams: Promise.resolve({}),
  }));
  assert.match(html, /Contributor profile/);
  assert.match(html, /This contributor profile is temporarily unavailable/);
  assert.match(html, /href="\/studies"/);
});

test('the homepage pairs the experimental timeline with the Desktop preview and partner institutions', async () => {
  const html = renderToStaticMarkup(await Home());
  assert.match(html, /aria-label="Explore the study collection"/);
  const catalog = new Map(require('../data/research_index.json').papers.map(paper => [paper.id,paper]));
  const exhibits = require('../data/exhibit-timeline.json');
  assert.equal(new Set(exhibits.map(record=>record.paperId)).size, exhibits.length);
  for (const record of exhibits) {
    assert.equal(record.year, catalog.get(record.paperId)?.year);
    assert.ok(html.includes(`data-paper="${record.paperId}"`));
  }
  assert.doesNotMatch(html, /data-topic=|study-topics|Original paper ↗|Study figure ↗|Do models anchor/);
  assert.ok(html.includes('href="/download"'));
  // Research lives in the navbar; the homepage has no Research section of its own.
  assert.doesNotMatch(html, /id="research"|Explore our research|href="\/research\/humanstudy-(program|bench)"/);
  assert.doesNotMatch(html, /collaboration-map-title/);
  assert.match(html, /From paper to protocol/);
  assert.match(html, /Used by researchers at/);
  assert.match(html, /aria-label="Institutions of researchers who use HumanStudy-Hub"/);
  assert.match(html, /alt="University of Lausanne"/);
});

const { libraryFilters, libraryAvailability, researchContributorNames, validateResearchQuery } = load('lib/research.ts');
const libraryCalls = [];
let libraryResult;
let libraryError;
const Studies = load('app/studies/page.tsx', {
  '@/lib/discipline-atlas': atlasMock,
  '@/lib/research': {
    validateResearchQuery, libraryFilters, libraryAvailability, researchContributorNames,
    searchLibrary: async (input, pool, validatedOnly) => {
      libraryCalls.push({ input, pool, validatedOnly });
      if (libraryError) throw libraryError;
      return libraryResult;
    },
  },
}).default;

async function renderStudies(params, result, error) {
  libraryCalls.length = 0;
  libraryResult = result;
  libraryError = error;
  return renderToStaticMarkup(await Studies({ searchParams: Promise.resolve(params) }));
}

const paper = {
  id: 'paper_0123456789abcdef01234567',
  title: 'Published study',
  discipline: { id: 'social-psychology', label: 'Social psychology' },
  authors: ['Original author'],
  year: 2024,
  currentRevision: null,
  legacyStudyId: 'study_005',
  aliases: [],
};
const results = { items: [paper], total: 1, disciplines: [{ ...paper.discipline, count: 1 }], counts: { all: 336, program: 34, runnable: 9, protocol: 0, development: 20, indexed: 282 }, offset: 0, limit: 30, nextOffset: null };

test('the styled study library uses the real search contract and retains paper metadata', async () => {
  const html = await renderStudies({ q: 'knobe' }, results);
  assert.equal(libraryCalls.length, 1);
  assert.equal(libraryCalls[0].pool, 'all');
  assert.equal(libraryCalls[0].input.query, 'knobe');
  assert.match(html, /href="\/studies\/paper_0123456789abcdef01234567"/);
  assert.match(html, /Published study/);
  assert.match(html, /Original author/);
  assert.match(html, /2024/);
  assert.match(html, />View paper /);
  assert.doesNotMatch(html, />Run experiment</);
  assert.match(html, /<h1>Study Library<\/h1>/);
  assert.match(html, /1 paper\b/);
  assert.doesNotMatch(html, /Paper views|Interactive papers|Search all papers/);
  assert.match(html, /name="validated"[^>]*>Validated protocols only/);
  assert.doesNotMatch(html, /Awaiting extraction|In development|Runnable experiments|Human Study Programs/);
  assert.doesNotMatch(html, /Study collections|name="pool"/);
});

test('the old pending link opens the awaiting-extraction filter', async () => {
  const html = await renderStudies({ q: 'knobe', pool: 'pending' }, {
    ...results, items: [{ ...paper, legacyStudyId: null }], other: 0,
  });
  assert.equal(libraryCalls[0].pool, 'indexed');
  assert.match(html, /<h1>Study Library<\/h1>/);
  assert.match(html, /name="status" value="indexed"/);
  assert.match(html, /href="\/studies\?q=knobe&amp;status=all"[^>]*>Search all papers/);
  assert.doesNotMatch(html, /more indexed/);
});

test('library pagination preserves the search, author, discipline, and selected pool', async () => {
  const html = await renderStudies({ q: 'choice & risk', author: 'Original', discipline: 'social-psychology', status: 'all', validated: '1', offset: '30' }, {
    ...results, total: 90, offset: 30, nextOffset: 60,
  });
  assert.equal(libraryCalls[0].pool, 'all');
  assert.equal(libraryCalls[0].input.query, 'choice & risk');
  assert.equal(libraryCalls[0].input.offset, 30);
  assert.equal(libraryCalls[0].validatedOnly, true);
  assert.match(html, /<h1>Study Library<\/h1>/);
  assert.match(html, /name="status" value="all"/);
  const links = [...html.matchAll(/href="([^"]+)"/g)]
    .map(match => new URL(match[1].replaceAll('&amp;', '&'), 'http://local.test'));
  for (const offset of ['0', '60']) {
    const url = links.find(link => link.searchParams.get('offset') === offset);
    assert.ok(url, 'Pagination exposes offset ' + offset);
    assert.equal(url.searchParams.get('q'), 'choice & risk');
    assert.equal(url.searchParams.get('author'), 'Original');
    assert.equal(url.searchParams.get('discipline'), 'social-psychology');
    assert.equal(url.searchParams.get('status'), 'all');
    assert.equal(url.searchParams.get('validated'), '1');
  }
});

test('program cards open the interactive document and a separate run setup without implying validation', async () => {
  const html = await renderStudies({ status: 'program' }, {
    ...results, items: [{ ...paper, aliases: ['bench:study_005'], currentRevision: 'a'.repeat(64), assetFiles: [{ path: 'program.json' }], contributors: [{ github: 'assassin808' }] }],
  });
  assert.match(html, /href="\/try\?paper=paper_0123456789abcdef01234567&amp;revision=a{64}&amp;intent=read"[^>]*>Interact with paper/);
  assert.match(html, /href="\/studies\/paper_0123456789abcdef01234567#run-experiment"[^>]*>Run experiment/);
  assert.match(html, /Run experiment<\/a><p[^>]*>Contributed by HumanStudy Hub Team<\/p>/);
  assert.doesNotMatch(html, /HumanStudy-Bench|>Validated protocol<|>Runnable draft</);
});

test('user-submitted protocol cards hide self-declared review quality', async () => {
  const revision = 'a'.repeat(64);
  const html = await renderStudies({}, {
    ...results, items: [{ ...paper, currentRevision: revision, assetFiles: [{ path: 'program.json' }, { path: 'protocol.json' }],
      publication: { kind: 'user-submitted', revision },
      protocol: { slug: 'submitted', schemaVersion: '1', revision, arms: [{ id: 'main', runnable: true }],
        fidelity: { verdict: 'high fidelity', signedBy: ['Uploader'] } } }],
  });
  assert.match(html, />User submitted</);
  assert.match(html, />Run experiment</);
  assert.doesNotMatch(html, />Validated protocol<|>High fidelity</);
});

test('invalid study queries display an error without querying the catalog', async () => {
  const html = await renderStudies({ offset: '-1' }, results);
  assert.equal(libraryCalls.length, 0);
  assert.match(html, /role="alert"/);
  assert.match(html, /Invalid offset/);
});

test('empty studies and catalog outages retain accessible recovery states', async () => {
  const empty = await renderStudies({ q: 'no match' }, { ...results, items: [], total: 0 });
  assert.match(empty, /No papers match this view\./);
  const unavailable = await renderStudies({}, undefined, new Error('Unavailable'));
  assert.match(unavailable, /role="alert"/);
  assert.match(unavailable, /The research library could not be loaded/);
  assert.match(unavailable, /role="search"/);
});

const desktop = load('lib/desktop-release.ts');
let release = desktop.NO_RELEASE;
const Download = load('app/download/page.tsx', {
  '@/lib/desktop-release': { ...desktop, getDesktopRelease: async () => release },
}).default;

test('the redesigned download page retains actual platform assets and release notes', async () => {
  release = {
    version: 'v1.2.3', publishedAt: '2026-10-01T12:00:00Z', prerelease: true,
    pageUrl: 'https://github.com/HumanStudy-Hub/humanstudy-desktop/releases/tag/v1.2.3',
    macArm64: { name: 'app-mac-arm64.dmg', url: 'https://example.test/app-mac-arm64.dmg', size: 1000 },
    macX64: { name: 'app-mac-x64.dmg', url: 'https://example.test/app-mac-x64.dmg', size: 2000 },
    windows: { name: 'App-Setup-1.2.3.exe', url: 'https://example.test/App-Setup-1.2.3.exe', size: 3000 },
  };
  const html = renderToStaticMarkup(await Download());
  for (const asset of [release.macArm64, release.macX64, release.windows]) {
    assert.equal(html.split(`href="${asset.url}"`).length - 1, 2);
  }
  assert.match(html, /Version 1\.2\.3 \(beta\)/);
  assert.match(html, /<span class="whitespace-nowrap">Windows \(preview\)<\/span>/);
  assert.doesNotMatch(html, /From paper to experiment|Turn a paper into a study you can inspect|>Requirements<\/h2>/);
  assert.match(html, />Getting access<\/h2>/);
  assert.ok(html.includes(`href="${release.pageUrl}"`));
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.doesNotMatch(html, /<main\b/);
  assert.match(html, /src="\/desktop\/study-and-paper\.webp"/);
});

test('unavailable desktop releases retain the release-page fallback', async () => {
  release = desktop.NO_RELEASE;
  const html = renderToStaticMarkup(await Download());
  assert.ok(html.includes(`href="${desktop.DESKTOP_RELEASES_URL}"`));
  assert.match(html, /Windows: coming soon/);
  assert.doesNotMatch(html, /href="(?:null|undefined)"/);
});

let publishedProgram = null;
const PaperDetail = load('components/ResearchPaperDetail.tsx', {
  '@/lib/published-program': { ...load('lib/published-program.ts'), getPublishedProgram: async () => publishedProgram },
}).default;

test('the published Overview preserves study scope, evidence, results and recorded flow', () => {
  const PublishedProgram = load('components/PublishedProgram.tsx').default;
  const field = (id, value, options = {}) => ({
    id, label: id, value, origin: 'reported', state: 'confirmed', evidenceIds: [], ...options,
  });
  const node = (kind, fields, studyIds = [], evidenceIds = []) => ({
    id: kind, kind, title: kind, fields, studyIds, evidenceIds,
  });
  const study = id => ({ id, title: `Experiment ${id}` });
  const program = {
    studies: ['A', 'B', 'C'].map(study),
    nodes: [
      node('background', [field('motivation', 'What prompted the research?')]),
      node('overview', [field('summary', 'A short published summary.')]),
      node('hypothesis', [
        field('hypothesis', 'A shared prediction.', { evidenceIds: ['quote'] }),
        field('prediction', 'A scoped prediction.', { studyIds: ['B'] }),
      ], ['A', 'B'], ['quote', 'node-quote']),
      node('finding', [field('finding', 'The primary finding.')]),
      node('condition', [field('condition', 'A condition.')], ['A']),
      node('result', [field('result', 'An experiment result.')], ['A']),
      node('limitation', [field('limitation', null, { state: 'missing' })], ['A']),
    ],
    evidence: [
      { id: 'quote', locator: { page: 2 }, url: 'https://example.test/paper', quote: 'Original excerpt' },
      { id: 'node-quote', locator: { page: 3 }, url: 'https://example.test/paper', quote: 'Additional node-level excerpt' },
    ],
    steps: [{ id: 'step', studyId: 'A', title: 'Present question', actorIds: [], inputIds: [], outputIds: [], visibleIds: [], children: [], next: [], evidenceIds: [] }],
  };
  const html = renderToStaticMarkup(React.createElement(PublishedProgram, { paper, program }));
  assert.match(html, /aria-label="Study contents"/);
  assert.match(html, /href="#paper-overview-0"[^>]*>Research question and motivation/);
  assert.match(html, /href="#paper-experiment-1"[^>]*>Experiment B/);
  assert.match(html, /<details id="paper-experiment-1"/);
  const [overview, experiments] = html.slice(html.indexOf('<h2>Overview</h2>')).split('<h2>Experiments and analyses</h2>');
  assert.match(overview, /Overview.*Research question and motivation.*What prompted the research.*Paper summary.*Hypotheses.*Applies to Experiment A, Experiment B.*A shared prediction.*Source evidence.*Original excerpt.*Additional node-level excerpt.*Main findings.*The primary finding/s);
  assert.equal((overview.match(/Original excerpt/g) || []).length, 1, "Shared field and note evidence is rendered once");
  assert.doesNotMatch(overview, /A scoped prediction/);
  assert.doesNotMatch(experiments, /A shared prediction/);
  assert.match(experiments, /Experiment A.*Experiment flow.*Present question.*Design and conditions.*A condition.*Reported results.*An experiment result.*Limitations.*Not reported in the available source.*Experiment B.*A scoped prediction.*Experiment C/s);
});

test('published Programs show original source credit and safe reuse links', () => {
  const PublishedProgram = load('components/PublishedProgram.tsx').default;
  const original = {
    sourceId: 'paper',
    title: 'Do good actions inspire good actions in others?',
    url: 'https://doi.org/10.1038/srep07470',
    attribution: 'Valerio Capraro and Alessandra Marcelletti; Do good actions inspire good actions in others?; DOI 10.1038/srep07470',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    changes: 'HumanStudy Hub Team summarized the paper into a reading Program. Original source unchanged; summaries and study organization are new.',
  };
  const view = extensions => renderToStaticMarkup(React.createElement(PublishedProgram, {
    paper, program: { studies: [], nodes: [], evidence: [], steps: [], extensions },
  }));
  assert.doesNotMatch(view(undefined), /Sources and reuse/);
  assert.doesNotMatch(view({ communityExport: { sources: [null, {}, 'bad'] } }), /Sources and reuse/);
  const html = view({
    publication: { sources: [original] },
    communityExport: { sources: [
      { evidenceIds: ['paper-quote'], ...original, title: undefined, changes: 'Published excerpts were reformatted.' },
      { ...original, attribution: 'Independent archive authors', license: 'Archive terms', licenseUrl: 'https://example.test/archive-terms' },
      { evidenceIds: ['survey-quote'], url: 'http://example.test/survey', attribution: 'Survey authors',
        license: 'Reuse terms apply', licenseUrl: 'javascript:alert(1)', changes: 'Selected questions reformatted.' },
      { url: 'javascript:alert(1)', licenseUrl: 'data:text/html,example', attribution: 'Original source authors' },
    ] },
  });
  assert.ok(html.includes('<h3>Sources and reuse</h3>'));
  assert.equal(html.split('href="https://doi.org/10.1038/srep07470"').length, 3);
  assert.match(html, /Independent archive authors.*Archive terms/s);
  assert.match(html, /Published excerpts were reformatted/);
  assert.match(html, /Valerio Capraro and Alessandra Marcelletti/);
  assert.ok(html.includes('href="https://creativecommons.org/licenses/by/4.0/"'));
  assert.match(html, /CC-BY-4.0/);
  assert.match(html, /Original source unchanged; summaries and study organization are new/);
  assert.ok(html.includes('href="http://example.test/survey"'));
  assert.match(html, /Survey authors.*Reuse terms apply.*Selected questions reformatted/s);
  assert.match(html, /Original source authors/);
  assert.doesNotMatch(html, /href="(?:javascript|data):/i);
});

test('published evidence explains only marked omissions and links to the matching original source', () => {
  const PublishedProgram = load('components/PublishedProgram.tsx').default;
  const program = {
    source: { filename: 'paper.pdf' }, studies: [], steps: [],
    extensions: { communityExport: { withheldEvidenceQuotes: {
      ids: ['supplement', 'paper', 'unlinked', 'present'], reason: 'redistribution-unverified',
    } } },
    evidence: [
      { id: 'supplement', sourceId: 'supplement', locator: { page: 2 }, url: 'https://example.test/supplement' },
      { id: 'paper', sourceId: 'paper', locator: { page: 3 } },
      { id: 'unlinked', sourceId: 'other', locator: { page: 4 }, url: 'javascript:alert(1)' },
      { id: 'locator', sourceId: 'paper', locator: { page: 5 } },
      { id: 'present', sourceId: 'paper', locator: { page: 6 }, quote: 'Published excerpt' },
    ],
    nodes: [{ id: 'finding', kind: 'finding', title: 'Finding', fields: [], studyIds: [],
      evidenceIds: ['supplement', 'paper', 'unlinked', 'locator', 'present'] }],
  };
  const render = (extensions, assets) => renderToStaticMarkup(React.createElement(PublishedProgram, {
    paper: { ...paper, resources: [{ kind: 'original-paper', url: 'https://example.test/publisher' }], ...assets },
    program: { ...program, extensions },
  }));
  const html = render(program.extensions);
  assert.match(html, /href="https:\/\/example.test\/supplement"[^>]*>Open original source · Page 2/);
  assert.match(html, /href="https:\/\/example.test\/publisher"[^>]*>Open original source · Page 3/);
  assert.match(html, /<span>Page 4<\/span>.*?excerpt is withheld/);
  assert.match(html, /<span>Page 5<\/span><\/li>/);
  assert.match(html, /Published excerpt/);
  assert.equal((html.match(/redistribution permission hasn’t been verified/g) || []).length, 3);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(render(undefined), /excerpt is withheld/);
  const revision = 'a'.repeat(64);
  const assetRoot = `community/${paper.id}/revisions/${revision}`;
  assert.ok(render(program.extensions, { currentRevision: revision, assetRoot, assetFiles: [{ path: 'paper.pdf' }] })
    .includes(`/${assetRoot}/paper.pdf#page=3`));
});

test('paper details preserve research links, capability caveats and safe resource URLs', async () => {
  const html = renderToStaticMarkup(await PaperDetail({ paper: {
    ...paper,
    description: 'Original research description.',
    assetRoot: 'studies/study_005',
    studyCapabilities: { run: { status: 'partial', reason: 'Some materials are missing.' } },
    resources: [
      { id: 'safe', kind: 'original-data-link', url: 'https://example.test/data', access: 'unverified' },
      { id: 'unsafe', kind: 'metadata', url: 'javascript:alert(1)', access: 'unverified' },
    ],
  } }));
  assert.match(html, /Published study/);
  assert.match(html, /Original author · 2024/);
  assert.match(html, /Some materials are missing/);
  assert.match(html, /Availability not checked/);
  assert.match(html, /href="https:\/\/example\.test\/data"/);
  assert.doesNotMatch(html, /Research files/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /<main\b/);
});

test('published paper details provide a single experiment action and use the contents for study names', async () => {
  const revision = 'b'.repeat(64);
  const studies = [{ id: 'first', title: 'First experiment' }, { id: 'second', title: 'Second experiment' }];
  publishedProgram = { studies, nodes: [], steps: [], evidence: [], source: { filename: 'sources/open/paper.pdf' } };
  try {
    const publishedPaper = {
      ...paper, currentRevision: revision, assetRoot: `community/${paper.id}/revisions/${revision}`,
      assetFiles: [{ path: 'program.json' }, { path: 'sources/open/paper.pdf' }],
      contributors: [{ name: 'Public Contributor' }], studies,
      description: '2 studies: First experiment; Second experiment',
    };
    const html = renderToStaticMarkup(await PaperDetail({ paper: publishedPaper }));
    assert.equal((html.match(/>Run experiment<\//g) || []).length, 1);
    assert.match(html, /<a id="run-experiment"[^>]*href="\/try\?paper=paper_0123456789abcdef01234567&amp;revision=b{64}&amp;intent=run"[^>]*>Run experiment<\/a>/);
    assert.match(html, /<summary[^>]*>Second experiment<\/summary>/);
    assert.match(html, /Contributed by Public Contributor/);
    assert.match(html, /Sources<\/h2>.*href="https:\/\/raw\.githubusercontent\.com\/[^"]+\/sources\/open\/paper\.pdf"[^>]*>Original paper ↗/s);
    assert.doesNotMatch(html, /2 studies:|Human Study Program|Interact with paper|Research files ↗|Open experiment workspace|Use the desktop app|Prepare and review an experiment/);

    const withSummary = renderToStaticMarkup(await PaperDetail({ paper: {
      ...publishedPaper, description: 'A summary of the original paper.',
      resources: [{ id: 'paper', kind: 'original-paper', url: 'https://example.test/original', access: 'open' }],
    } }));
    assert.match(withSummary, /A summary of the original paper/);
    assert.match(withSummary, /href="https:\/\/example\.test\/original"/);
    assert.doesNotMatch(withSummary, /sources\/open\/paper\.pdf/);
  } finally {
    publishedProgram = null;
  }
});

test('paper details without a published program invite the first reconstruction', async () => {
  const html = renderToStaticMarkup(await PaperDetail({ paper: {
    ...paper, contributors: [{ name: 'Public Contributor', github: 'example' }, { hub: { id: 'private-account-id' } }],
  } }));
  assert.match(html, /Original author · 2024/);
  assert.match(html, /href="\/contribute\?paper=paper_0123456789abcdef01234567">Be the first to contribute a reconstruction<\/a>/);
  assert.doesNotMatch(html, /href="\/pipeline"/);
  assert.doesNotMatch(html, /private-account-id|href="\/contributors\//);
});

test('contributor attribution distinguishes team, named collaborators and unknown provenance', () => {
  const currentRevision = 'a'.repeat(64);
  const curated = { ...paper, currentRevision, assetRoot: 'studies/study_005' };
  const community = { ...curated, assetRoot: `community/${paper.id}/revisions/${currentRevision}` };
  assert.deepEqual(researchContributorNames(curated), ['HumanStudy Hub Team']);
  assert.deepEqual(researchContributorNames(community), []);
  assert.deepEqual(researchContributorNames({ ...curated, aliases: ['community:doi:unknown'] }), []);
  assert.deepEqual(researchContributorNames({ ...community, contributors: [
    { name: 'Named Collaborator', github: 'https://github.com/example' },
    { github: 'assassin808' }, { github: 'another-user' }, { hub: { id: 'private' } },
  ] }, ['Named Collaborator', 'Verified Hub contributor']), [
    'Named Collaborator', 'HumanStudy Hub Team', '@another-user', 'Verified Hub contributor',
  ]);
});

test('user-submitted protocol details show conditions and suppress uploader fidelity claims', async () => {
  const revision = 'a'.repeat(64);
  const html = renderToStaticMarkup(await PaperDetail({ paper: {
    ...paper, currentRevision: revision, assetFiles: [{ path: 'protocol.json' }],
    publication: { kind: 'user-submitted', revision },
    protocol: { slug: 'submitted', schemaVersion: '1', revision, arms: [{ id: 'main', label: 'Test condition', runnable: true }],
      fidelity: { verdict: 'high fidelity', signedBy: ['Uploader'] } },
  } }));
  assert.match(html, />User submitted</);
  assert.match(html, /Test condition/);
  assert.doesNotMatch(html, /High fidelity|signed by Uploader|Validated protocol/);
});

test('protocol-only run setup opens the exact online paper, retains Desktop and shows blockers', () => {
  const RunExperiment = load('components/RunExperiment.tsx').default;
  const html = renderToStaticMarkup(React.createElement(RunExperiment, {
    paper: { ...paper, currentRevision: 'b'.repeat(64) }, hasProgram: false,
    protocol: { schemaRunnable: true, arms: [{ runnable: true, label: 'Main condition' }], runExcluded: [
      { what: 'Missing scenario wording', reason: 'The available paper only summarizes the prompt.' },
    ] }, validated: false,
  }));
  assert.match(html, /id="run-experiment"/);
  assert.match(html, /Open the study workspace to review its supported conditions/);
  assert.match(html, /href="\/try\?paper=paper_0123456789abcdef01234567&amp;revision=b{64}&amp;intent=run"/);
  assert.match(html, /Use the desktop app/);
  assert.match(html, /Fork to my projects/);
  assert.match(html, /Build the study first/);
  assert.match(html, /Check readiness/);
  assert.match(html, /Run simulation/);
  assert.match(html, /paper_0123456789abcdef01234567/);
  assert.match(html, /Missing scenario wording/);
  assert.doesNotMatch(html, />Validated protocol/);
});

let documentContent;
const Docs = load('app/docs/[slug]/page.tsx', {
  fs: { promises: { readFile: async () => {
    if (documentContent === undefined) throw new Error('Missing document');
    return documentContent;
  } } },
  'next/navigation': { notFound: () => { throw new Error('Not found'); } },
}).default;

test('the guide template preserves Markdown, source callouts and document navigation', async () => {
  documentContent = '# Source heading\n\nOriginal instructions.\n\n[Next guide](extract_from_paper.md#materials)\n\n!!! warning "Check the source"\n    Keep this qualification.\n';
  const html = renderToStaticMarkup(await Docs({ params: Promise.resolve({ slug: 'what_to_submit' }) }));
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /What Should I Submit\?/);
  assert.match(html, /Original instructions/);
  assert.match(html, /href="\/docs\/extract_from_paper#materials"/);
  assert.match(html, /Check the source/);
  assert.match(html, /Keep this qualification/);
  assert.match(html, /aria-label="Contributor guides"/);
  assert.match(html, /aria-current="page"/);
  assert.match(html, /aria-label="Guide pages"/);
  assert.doesNotMatch(html, /<main\b|Source heading/);
});

test('missing guide content and unknown document slugs retain the not-found response', async () => {
  documentContent = undefined;
  await assert.rejects(Docs({ params: Promise.resolve({ slug: 'what_to_submit' }) }), /Not found/);
  await assert.rejects(Docs({ params: Promise.resolve({ slug: 'unknown-guide' }) }), /Not found/);
});

test('shared loading, error and not-found views retain clear recovery actions', () => {
  const Loading = load('components/PageLoading.tsx').default;
  const ErrorPage = load('app/error.tsx').default;
  const NotFound = load('app/not-found.tsx').default;
  assert.match(render(Loading), /role="status"/);
  assert.match(renderToStaticMarkup(React.createElement(ErrorPage, { reset: () => {} })), /Try again/);
  const html = render(NotFound);
  assert.match(html, /href="\/studies"/);
  assert.match(html, /href="\/"/);
  assert.doesNotMatch(html, /<main\b/);
});

test('the community page renders the Forum, its map and contact details before JavaScript loads', () => {
  const bytes = fs.readFileSync(path.join(root, 'public/data/maps/world_110m.json'));
  const topology = JSON.parse(bytes);
  const source = JSON.parse(fs.readFileSync(path.join(root, 'public/data/maps/source.json'), 'utf8'));
  assert.equal(topology.type, 'Topology');
  assert.ok(topology.objects.countries);
  assert.ok(topology.objects.land);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
  const Community = load('app/community/page.tsx').default;
  const html = render(Community);
  assert.match(html, /<h1>Community<\/h1>/);
  const forum = html.match(/<section[^>]*aria-labelledby="forum-title">(.*?)<\/section>/s)?.[1];
  assert.ok(forum && forum.includes('href="/forum"'));
  assert.ok(html.indexOf('forum-title') < html.indexOf('team-title'));
  const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1];
  assert.ok(header);
  assert.match(header, /AI tools for social science/);
  assert.match(header, /href="mailto:xul049@ucsd.edu"/);
  const team = html.match(/<section aria-labelledby="team-title">(.*?)<\/section>/s)?.[1];
  assert.ok(team);
  for (const email of ['xul049@ucsd.edu', 'hs5533@nyu.edu', 'yuanjun.feng@unil.ch']) {
    assert.ok(team.includes(`href="mailto:${email}"`));
  }
  assert.doesNotMatch(team, />Personal website<\/a>/);
  assert.equal((team.match(/<a\b[^>]*href="https:[^"]+"[^>]*aria-label="[^"]+ — Personal website"[^>]*><img\b/g) || []).length, 3);
  assert.doesNotMatch(team, /Google Scholar|University of Lausanne|UC San Diego|University of British Columbia/);
  assert.equal((html.match(/<img\b[^>]*\bsrc="\/images\/team\//g) || []).length, 3);
  assert.doesNotMatch(html, /Work with HumanStudy-Hub/);
  assert.doesNotMatch(team, /Portraits open websites|Names open email/);
  assert.match(html, /<figure\b[^>]*role="img"/);
  assert.match(html, /World map of HumanStudy-Hub partnerships/);
  for (const id of ['ucsd', 'ubc', 'uoft', 'stanford', 'cmu', 'mit', 'unil', 'hku', 'irides']) {
    assert.ok(html.includes(`data-campus="${id}"`));
  }
  assert.equal((html.match(/<circle\b/g) || []).length, 18);
  assert.match(html, /University of California San Diego/);
  assert.match(html, /University of Lausanne/);
  assert.match(html, /The University of British Columbia, Vancouver, Canada/);
  assert.match(html, /University of Toronto, Toronto, Canada/);
  assert.match(html, /<h2 id="collaborators-title">Collaborators<\/h2>/);
  assert.doesNotMatch(html, /id="partner-logo-list"/);
  assert.doesNotMatch(html, /Pause and show all universities/);
  assert.doesNotMatch(html, /(?:NaN|Infinity|undefined)/);
  for (const [, pathData] of html.matchAll(/\bd="([^"]+)"/g)) {
    for (const [ring] of pathData.matchAll(/M[^MZ]+Z/g)) {
      const longitudes = [...ring.matchAll(/[ML](-?[\d.]+),/g)].map(match => Number(match[1]));
      for (let index = 1; index < longitudes.length; index++) {
        assert.ok(Math.abs(longitudes[index] - longitudes[index - 1]) <= 500, 'Country borders do not cross the entire map at the date line');
      }
    }
  }
});

 test('single experiment entry preserves validated scope and missing-material caveats', () => {
  const RunExperiment = load('components/RunExperiment.tsx').default;
  const html = renderToStaticMarkup(React.createElement(RunExperiment, {
    paper: {...paper, currentRevision: 'b'.repeat(64)}, hasProgram: true, validated: true,
    protocol: {schemaRunnable: true, arms: [{runnable: true, label: 'Supported arm'}], runExcluded: [{what: 'Follow-up', reason: 'Source not available'}]},
  }));
  assert.match(html, /Validated protocol.*Supported arm/);
  assert.match(html, /Follow-up — Source not available/);
  assert.equal((html.match(/>Run experiment</g) || []).length, 1);
 });

test('the full atlas counts unique records once and retains unmatched papers', () => {
  const { buildDisciplineAtlas } = load('lib/discipline-atlas.ts');
  const { includeDevelopment } = load('lib/research.ts');
  const all = includeDevelopment(require('../data/research_index.json')).papers;
  const newPaper = { id: 'new-indexed-record', title: 'New paper', year: null };
  const atlas = buildDisciplineAtlas([...all, ...all, newPaper]);
  assert.equal(atlas.total, new Set(all.map(p => p.id)).size + 1);
  const counted = atlas.fields.flatMap(field => {
    const papers = field.branches.flatMap(branch => branch.papers);
    assert.equal(papers.length, field.count);
    return papers;
  });
  assert.equal(new Set(counted.map(p => p.id)).size, atlas.total);
  const unassigned = atlas.fields.find(f => f.id === 'pending');
  assert.deepEqual(unassigned.branches[0].papers.map(p => p.id), [newPaper.id]);
  assert.ok(atlas.fields.filter(f => f.id !== 'pending').some(f => f.branches.length > 1));
});
