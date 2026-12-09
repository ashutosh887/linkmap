import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { content } from '../src/content';
import { openInMcp, openInNeo4j } from '../src/content/open-in';
import { comparisons, LANDING_FEATURES, steps, surfaces } from '../src/content/landing';
import { howItWorksChecks } from '../src/content/how-it-works';
import { heroExamples } from '../src/content/examples';
import { ESTONIA, LATVIA, SLOVAKIA } from '../src/country/countries';
import whatIf from '../src/data/what_if.json';
import { caseMeta, caseStudies, type CaseStudy } from '../src/content/cases';
import { rubric, walkthrough, type Evidence } from '../src/content/judges';
import { TOUR_PATH } from '../src/tour/path';
import { RELATE_WASM_VERSION } from '../src/lib/relateVersion';
import { portfolioCheck, store } from '../src/content/measured';
import { NOT_FOUND_DESCRIPTION, NOT_FOUND_TITLE, ORIGIN, ROUTES, companyMeta, type RouteMeta } from '../src/lib/routes';

const escape = (text: string | number) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const list = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const repoFile = (path: string) => `${content.site.repoUrl}/blob/main/${path}`;
const nav = `<nav><a href="/">LinkMap</a> <a href="/screen">Screen a company</a> <a href="/portfolio">Screen a portfolio</a> <a href="/what-if">What if</a> <a href="/cases">Cases</a> <a href="/how-it-works">How it works</a> <a href="/how-it-works#open-in">Open in Neo4j</a> <a href="${TOUR_PATH}">Tour</a> <a href="/results">Results</a> <a href="/judges">For judges</a> <a href="${content.site.repoUrl}">GitHub</a></nav>`;
const footer = `<footer><p>${escape(content.site.disclaimer)}</p><p>Register snapshot of ${escape(store.snapshot)}; every blocked chain rechecked against the live register on ${escape(store.liveChecked)} and the OFAC and UK lists fetched ${escape(store.listsFetched)}. ${escape(content.site.hackathon)} entry.</p><p>${escape(content.site.relateNote)} ${escape(content.site.licence)} licence.</p><nav aria-label="Footer"><a href="/screen">Screen a company</a> <a href="/portfolio">Screen a portfolio</a> <a href="/what-if">What if</a> <a href="/cases">Cases</a> <a href="/how-it-works">How it works</a> <a href="/results">Results</a> <a href="/judges">For judges</a> <a href="/how-it-works#sources">Data and licences</a> <a href="/llms.txt">llms.txt</a> <a href="/llms-full.txt">llms-full.txt</a> <a href="/sitemap.xml">Sitemap</a></nav>${list(content.dataSources.map((source) => `<a href="${source.url}">${escape(source.name)}</a>, ${escape(source.publisher)}, ${escape(source.licence)}`))}</footer>`;

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const LANDING_FAQ = ['What is LinkMap?', 'Is this legal advice?', 'How is this different from searching a sanctions list?', 'Why do the US and UK tests give different answers?', 'Does the browser send company names to a server?', 'How does LinkMap match people to sanctions lists?', 'Would SQL do the same?', 'What happens if one record is wrong?'];
const landingFaq = LANDING_FAQ.map((question) => content.faq.find((item) => item.question === question)).filter((item) => item !== undefined);

const faqLdOf = (items: typeof content.faq) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })),
});

const siteLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'LinkMap',
  url: ORIGIN,
  description: ROUTES.home.description,
  inLanguage: 'en-GB',
};

const codeLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareSourceCode',
  name: 'LinkMap',
  description: 'Source, Cypher queries and scripts for LinkMap, which screens company ownership against the OFAC, UK and EU sanctions rules for compliance analysts, and its Relate store linkmap.rl.',
  codeRepository: content.site.repoUrl,
  url: content.site.repoUrl,
  programmingLanguage: ['Cypher', 'Python', 'TypeScript'],
  runtimePlatform: `Relate ${RELATE_WASM_VERSION}`,
  license: `${content.site.repoUrl}/blob/main/LICENSE`,
  author: { '@type': 'Person', name: 'ashutosh887', url: 'https://github.com/ashutosh887' },
};

const crumbLd = (trail: RouteMeta[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [ROUTES.home, ...trail].map((route, index) => ({ '@type': 'ListItem', position: index + 1, name: route.crumb ?? route.title, item: `${ORIGIN}${route.path}` })),
});

const appLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'LinkMap',
  url: ORIGIN,
  image: `${ORIGIN}/icon-512.png`,
  publisher: { '@type': 'Organization', name: 'LinkMap', url: ORIGIN, logo: { '@type': 'ImageObject', url: `${ORIGIN}/icon-512.png`, width: 512, height: 512 } },
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any modern browser',
  description: ROUTES.home.description,
  isAccessibleForFree: true,
  license: `${content.site.repoUrl}/blob/main/LICENSE`,
  codeRepository: content.site.repoUrl,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
};

const datasetLd = {
  '@context': 'https://schema.org',
  '@type': 'Dataset',
  name: 'LinkMap ownership and sanctions graph (linkmap.rl)',
  description: `One Relate store with the UK People with Significant Control register, Companies House BasicCompanyData, the OFAC SDN list, the UK Sanctions List, the EU consolidated financial sanctions list and GLEIF parent records, snapshot ${content.storeFacts.snapshot}. ${content.storeFacts.note}`,
  url: `${ORIGIN}/how-it-works`,
  isBasedOn: content.dataSources.map((source) => source.url),
  temporalCoverage: content.storeFacts.snapshot,
  encodingFormat: 'application/x-relate',
  identifier: `sha256:${content.storeFacts.sha256}`,
  version: content.storeFacts.snapshot,
  license: `${content.site.repoUrl}/blob/main/LICENSE`,
  creator: { '@type': 'Person', name: 'ashutosh887', url: 'https://github.com/ashutosh887' },
  distribution: [
    {
      '@type': 'DataDownload',
      name: content.storeFacts.name,
      contentUrl: content.storeFacts.url,
      encodingFormat: 'application/x-relate',
      contentSize: `${content.storeFacts.bytes} B`,
      sha256: content.storeFacts.sha256,
    },
    { '@type': 'DataDownload', name: 'store-info.json', contentUrl: `${ORIGIN}/store-info.json`, encodingFormat: 'application/json' },
  ],
};

const companyLd = (number: string, route: RouteMeta, name: string) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  name: route.title,
  description: route.description,
  url: `${ORIGIN}${route.path}`,
  isPartOf: { '@type': 'WebSite', name: 'LinkMap', url: ORIGIN },
  about: { '@type': 'Organization', name, identifier: { '@type': 'PropertyValue', propertyID: 'Companies House company number', value: number } },
  isBasedOn: { '@type': 'Dataset', name: datasetLd.name, identifier: datasetLd.identifier },
});

const landingFeatures = LANDING_FEATURES.map((id) => content.features.find((feature) => feature.id === id)).filter((feature) => feature !== undefined);
const featureLine = (feature: (typeof content.features)[number]) => `${feature.measured ? `${feature.measured.value}: ${feature.measured.label}. ` : ''}${feature.body}`;
const featureHtml = (feature: (typeof content.features)[number]) => `<strong>${feature.to ? `<a href="${feature.to}">${escape(feature.title)}</a>` : escape(feature.title)}</strong>. ${escape(featureLine(feature))}${feature.source ? ` (<a href="${repoFile(feature.source.file)}">${escape(feature.source.file)}</a>)` : ''}`;
const featureMarkdown = (feature: (typeof content.features)[number]) => `- ${feature.to ? `[${feature.title}](${ORIGIN}${feature.to})` : feature.title}: ${featureLine(feature)}${feature.source ? ` (script ${feature.source.script}, output ${feature.source.file})` : ''}`;
const sectionHtml = (section: (typeof howItWorksChecks)[number]) => `<h3>${escape(section.title)}</h3>${section.paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('')}${section.bullets ? list(section.bullets.map(escape)) : ''}`;

const evidenceHtml = (evidence: Evidence) =>
  evidence.kind === 'file' ? `<a href="${repoFile(evidence.file)}">${escape(evidence.file)}</a>`
    : evidence.kind === 'page' ? `<a href="${evidence.to}">${escape(evidence.label)}</a>`
      : `<code>${escape(evidence.command)}</code>`;

const bodies: Record<keyof typeof ROUTES, () => string> = {
  home: () => `<h1>${escape(content.hero.title)}</h1><p>${escape(content.hero.lede)}</p><p><a href="/screen/${content.hero.demo.number}">${escape(content.hero.demo.name)}</a> ${escape(content.hero.demo.text)}</p><p>${escape(content.hero.headline)}</p><p>${escape(content.site.disclaimer)}</p>
<h2>What it does</h2>${list(landingFeatures.map(featureHtml))}
<h2>Try a real company</h2>${list(heroExamples.map((example) => `<a href="/screen/${example.number}">${escape(example.name)} (${example.number})</a>: ${escape(example.outcome)}`))}
<h2>What a list lookup misses</h2>${list(comparisons.map((row) => `<strong>${escape(row.question)}</strong>: list lookup ${escape(row.lookup)}; LinkMap ${escape(row.linkmap)}. Source: <a href="${repoFile(row.file)}">${escape(row.file)}</a>`))}
<h2>Open a memo for a real company</h2>${list(content.examples.map((example) => `<a href="/screen/${example.number}">${escape(example.name)} (${example.number})</a>: ${escape(example.chip)}. ${escape(example.story)}`))}
<h2>One Relate file, every way in</h2>${list(surfaces.map((surface) => `<strong>${escape(surface.title)}</strong>. ${escape(surface.body)} <code>${escape(surface.command)}</code> ${escape(surface.proof)} (<a href="${repoFile(surface.source)}">${escape(surface.source)}</a>)`))}
<h2>Try it in the browser, the terminal or your agent</h2>${list(content.tryItThreeWays.map((way) => `<strong>${escape(way.title)}</strong>. ${escape(way.summary)}`))}
<h2>Questions a compliance analyst asks</h2>${landingFaq.map((item) => `<h3>${escape(item.question)}</h3><p>${escape(item.answer)}</p>`).join('')}`,
  screen: () => `<h1>Screen a company</h1><p>Enter a UK company number or the start of its name. LinkMap loads its ownership chains into Relate in your browser tab and gives the OFAC, UK and EU answers. The page needs JavaScript and WebAssembly.</p>
<h2>Example companies to screen</h2>${list(content.examples.map((example) => `<a href="/screen/${example.number}">${escape(example.name)} (${example.number})</a>: ${escape(example.chip)}`))}
<h2>What the memo contains</h2>${list(content.features.map(featureHtml))}`,
  portfolio: () => `<h1>Screen a portfolio</h1><p>Paste or drop a list of UK company names or numbers, one per line or as CSV text with a name or number column. LinkMap matches each name to a UK company in the tab and shows the match to check. Each company gets the OFAC 50% rule and UK owned or controlled answers, register flags and ownership loops, with a link to its memo and a Markdown and CSV download. LinkMap uploads nothing. The list stays in the browser and every Cypher statement runs in Relate compiled to WebAssembly. The page needs JavaScript and WebAssembly.</p>
<h2>How LinkMap screens the list</h2><p>Each number runs the same Cypher as its memo. In a check of ${portfolioCheck.total} companies, the page's answers equalled the command-line memo for ${portfolioCheck.equal} (<a href="${repoFile('results/portfolio_check.txt')}">results/portfolio_check.txt</a>).</p>
<h2>Try a single company first</h2>${list(content.examples.map((example) => `<a href="/screen/${example.number}">${escape(example.name)} (${example.number})</a>: ${escape(example.chip)}`))}`,
  whatIf: () => `<h1>What if one party were designated?</h1><p>For each owner on the UK PSC register, the number of companies the OFAC 50% rule would newly block if that one party alone were designated. Each what-if runs in a Relate transaction on a copy of the store, then rolls back. The top of the list holds leads for an analyst, mostly large holding groups and nominee or corporate-services firms. LinkMap accuses no real party.</p>
<p>In the checks, the transaction matches the ranking for ${whatIf.transaction.agreed} of ${whatIf.transaction.of} top parties with a clean rollback, and ${whatIf.handCheck.standing} of ${whatIf.handCheck.of} sampled reached companies still show the designated party at its snapshot band on the live Companies House page.</p>
<h2>Top ${whatIf.rows.length} parties</h2>${list(whatIf.rows.map((row) => `${row.rank}. ${row.memo ? `<a href="/screen/${row.memo}">${escape(row.party)} (${row.memo})</a>` : escape(row.party)}: ${row.confirmed.toLocaleString('en-GB')} companies at a confirmed 50% or more`))}
<h2>Reproduce</h2><p><code>python scripts/designation_impact.py</code> then <code>python scripts/what_if.py 07343707</code></p>`,
  howItWorks: () => `<h1>How LinkMap works</h1>${content.howItWorks.map((section) => `<h2>${escape(section.title)}</h2>${section.paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('')}${section.bullets ? list(section.bullets.map(escape)) : ''}`).join('')}
<h2>How the answer is checked</h2>${howItWorksChecks.map(sectionHtml).join('')}
<h2>How it uses Relate</h2>${list(content.relateUsage.map((surface) => `<strong>${escape(surface.title)}</strong>. ${escape(surface.why)} <code>${escape(surface.code)}</code>`))}
<h2>Open in Neo4j, or in your agent</h2>${list(openInNeo4j.steps.map((step) => `${escape(step.text)}${step.command ? ` <code>${escape(step.command)}</code>` : ''}`))}${list(openInNeo4j.facts.map((fact) => `<strong>${escape(fact.value)}</strong> ${escape(fact.label)} (${escape(fact.source)})`))}
<h3>MCP, read-only</h3><p><code>${escape(openInMcp.command)}</code></p>${list(openInMcp.questions.map((item) => `<strong>${escape(item.question)}</strong> ${escape(item.answer)}`))}<p>${escape(openInMcp.skill.note)} <code>${escape(openInMcp.skill.command)}</code></p>
<h2>What the graph holds</h2>${list(content.schemaCounts.map((row) => `${escape(row.name)} (${row.kind}): ${row.count.toLocaleString('en-GB')}. ${escape(row.description)}`))}
<h2>Questions</h2>${content.faq.map((item) => `<h3>${escape(item.question)}</h3><p>${escape(item.answer)}</p>`).join('')}`,
  results: () => `<h1>Results</h1><p>A script in the repository prints each number, and its output sits under results/.</p>${list(content.results.map((result) => `<strong>${escape(result.value)}</strong> ${escape(result.label)}. ${escape(result.detail)} Script <a href="${repoFile(result.source.script)}">${escape(result.source.script)}</a>, output <a href="${repoFile(result.source.file)}">${escape(result.source.file)}</a>`))}
<h2>Limits</h2>${list(content.limits.map((limit) => `<strong>${escape(limit.title)}</strong>. ${escape(limit.body)}`))}`,
  judges: () => `<h1>For judges</h1><p>Each line of the rubric, what LinkMap offers for it and the file, page or command that shows it. The page reads every number from a committed results file.</p>
<h2>The rubric, line by line</h2>${rubric.map((line) => `<h3>${escape(line.criterion)}, ${line.points} points</h3>${list(line.claims.map((claim) => `${escape(claim.text)} ${evidenceHtml(claim.evidence)}`))}<p>One thing to run: <code>${escape(line.run)}</code></p>`).join('')}
<h2>A walkthrough in ${walkthrough.reduce((total, step) => total + step.seconds, 0)} seconds</h2><ol>${walkthrough.map((step) => `<li><strong>${step.start}, ${step.seconds} s: ${escape(step.title)}</strong>. ${escape(step.body)} ${evidenceHtml(step.evidence)}</li>`).join('')}</ol>`,
  cases: () => `<h1>${caseStudies.length} cases from the register</h1><p>Each is a real company in the register snapshot, with the memo that found it. These pages read every number from a results file in the repository.</p>${caseStudies.map((study) => `<h2><a href="/cases/${study.slug}">${escape(study.title)}</a></h2><p>${escape(study.summary)}</p>`).join('')}`,
};

const ldFor: Record<keyof typeof ROUTES, object[]> = {
  home: [siteLd, appLd, datasetLd, codeLd, faqLdOf(landingFaq)],
  screen: [appLd, crumbLd([ROUTES.screen])],
  portfolio: [appLd, crumbLd([ROUTES.portfolio])],
  whatIf: [datasetLd, crumbLd([ROUTES.whatIf])],
  howItWorks: [datasetLd, codeLd, faqLdOf(content.faq), crumbLd([ROUTES.howItWorks])],
  results: [datasetLd, codeLd, crumbLd([ROUTES.results])],
  cases: [datasetLd, crumbLd([ROUTES.cases])],
  judges: [codeLd, crumbLd([ROUTES.judges])],
};

const caseLd = (study: CaseStudy, route: RouteMeta) => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: study.title,
  description: route.description,
  url: `${ORIGIN}${route.path}`,
  inLanguage: 'en-GB',
  dateModified: BUILD_DATE,
  author: { '@type': 'Person', name: 'ashutosh887', url: 'https://github.com/ashutosh887' },
  isPartOf: { '@type': 'WebSite', name: 'LinkMap', url: ORIGIN },
  about: { '@type': 'Organization', name: study.subject.name, identifier: { '@type': 'PropertyValue', propertyID: study.subject.idLabel, value: study.subject.id } },
  isBasedOn: { '@type': 'Dataset', name: datasetLd.name, identifier: datasetLd.identifier },
});

function casePage(template: string, study: CaseStudy): string {
  const route = caseMeta(study.slug);
  const body = `<h1>${escape(study.title)}</h1><p>${escape(study.summary)}</p><p>${escape(study.subject.idLabel)} ${escape(study.subject.id)}</p>${study.body.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('')}
<h2>The figures</h2>${list(study.facts.map((fact) => `<strong>${escape(fact.value)}</strong> ${escape(fact.label)} (<a href="${repoFile(fact.file)}">${escape(fact.file)}</a>)`))}
<p><a href="${study.memo.to}">${escape(study.memo.label)}</a>. The memo needs JavaScript and WebAssembly.</p><p>Reproduce: <code>${escape(study.command)}</code></p>`;
  return render(template, route, body, [caseLd(study, route), crumbLd([ROUTES.cases, route])]);
}

const ldScript = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

function render(template: string, route: RouteMeta, body: string, lds: object[], indexable = true): string {
  const url = `${ORIGIN}${route.path}`;
  const image = `${ORIGIN}${route.image ?? '/og.png'}`;
  const head = [
    `<title>${escape(route.title)}</title>`,
    `<meta name="description" content="${escape(route.description)}" />`,
    indexable ? `<link rel="canonical" href="${url}" />` : '<meta name="robots" content="noindex" />',
    ...(indexable ? ['<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />'] : []),
    `<meta property="og:title" content="${escape(route.title)}" />`,
    `<meta property="og:description" content="${escape(route.description)}" />`,
    ...(indexable ? [`<meta property="og:url" content="${url}" />`] : []),
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:alt" content="${escape(route.title)}" />`,
    `<meta name="twitter:title" content="${escape(route.title)}" />`,
    `<meta name="twitter:description" content="${escape(route.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    ...lds.map(ldScript),
  ].join('\n    ');
  return template
    .replace(/<title>.*?<\/title>/s, head)
    .replace('<div id="root"></div>', `<div id="root"><div class="prerender">${nav}<main>${body}</main>${footer}</div></div>`);
}

const page = (template: string, key: keyof typeof ROUTES) => render(template, ROUTES[key], bodies[key](), ldFor[key]);

function companyPage(template: string, example: (typeof content.examples)[number]): string {
  const route = companyMeta(example.number);
  const body = `<h1>${escape(example.name)} (${example.number}): screening memo</h1><p>${escape(example.chip)}. ${escape(example.story)}</p><p><a href="/screen/${example.number}">Open the live memo</a> for the OFAC, UK and EU rulings, the declared parents, the ownership graph and the Cypher behind each figure. The memo needs JavaScript and WebAssembly.</p>`;
  return render(template, route, body, [companyLd(example.number, route, example.name), datasetLd, crumbLd([ROUTES.screen, route])]);
}

function notFoundPage(template: string): string {
  const route: RouteMeta = { path: '/404', title: NOT_FOUND_TITLE, description: NOT_FOUND_DESCRIPTION };
  const body = `<h1>This page is not in the register</h1><p>No page exists at this address. Company memos live at /screen/ followed by the company number.</p>${list(content.examples.map((example) => `<a href="/screen/${example.number}">${escape(example.name)} (${example.number})</a>`))}`;
  return render(template, route, body, [], false);
}

function llmsText(): string {
  const lines = [
    '# LinkMap',
    '',
    `> ${ROUTES.home.description}`,
    '',
    content.site.disclaimer,
    '',
    '## Pages',
    ...Object.values(ROUTES).map((route) => `- [${route.title}](${ORIGIN}${route.path}): ${route.description}`),
    `- [Source code and the store linkmap.rl](${content.site.repoUrl})`,
    `- [Full description with every number and the Cypher](${ORIGIN}/llms-full.txt)`,
    '',
    '## Example companies',
    ...content.examples.map((example) => `- [${example.name} (${example.number})](${ORIGIN}/screen/${example.number}): ${example.chip}. ${example.story}`),
    '',
    '## Cases',
    ...caseStudies.map((study) => `- [${study.title}](${ORIGIN}/cases/${study.slug}): ${study.summary}`),
    '',
    '## What it does',
    ...content.features.map(featureMarkdown),
    '',
    '## How the answer is checked',
    ...howItWorksChecks.map((section) => `- ${section.title}: ${[...section.paragraphs, ...(section.bullets ?? [])].join(' ')}`),
    '',
    '## Measured results',
    ...content.results.map((result) => `- ${result.value}: ${result.label}. ${result.detail} (script ${result.source.script}, output ${result.source.file})`),
    '',
    '## For judges, by rubric line',
    ...rubric.flatMap((line) => [`### ${line.criterion}, ${line.points} points`, ...line.claims.map((claim) => `- ${claim.text} (${claim.evidence.kind === 'file' ? claim.evidence.file : claim.evidence.kind === 'page' ? `${ORIGIN}${claim.evidence.to}` : claim.evidence.command})`), '']),
    '## Open in Neo4j or your agent',
    ...openInNeo4j.steps.map((step) => `- ${step.text}${step.command ? ` \`${step.command}\`` : ''}`),
    `- MCP, read-only: \`${openInMcp.command}\``,
    ...openInMcp.questions.map((item) => `- ${item.question} ${item.answer}`),
    `- Agent skill: \`${openInMcp.skill.command}\`. ${openInMcp.skill.note}`,
    '',
    '## How it uses Relate',
    ...content.relateUsage.map((surface) => `- ${surface.title}: ${surface.why}`),
    '',
    '## Questions',
    ...content.faq.flatMap((item) => [`### ${item.question}`, item.answer, '']),
    '## Data sources',
    ...content.dataSources.map((source) => `- [${source.name}](${source.url}), ${source.publisher}, snapshot ${source.snapshot}, ${source.licence}`),
    '',
  ];
  return lines.join('\n');
}

const QUERY_FILES = [
  ['Ownership chains up to the people', 'ownership_chains.cypher'],
  ['Effective stake per owner', 'effective_ownership.cypher'],
  ['Owners at 25% or more', 'threshold_25.cypher'],
  ['Control paths', 'control_paths.cypher'],
  ['OFAC 50 Percent Rule', 'ofac_50.cypher'],
  ['UK owned or controlled test', 'uk_owned_or_controlled.cypher'],
  ['EU owned or controlled test', 'eu_owned_or_controlled.cypher'],
  ['GLEIF declared parents', 'declared_parents.cypher'],
  ['INCOMPLETE branches', 'incomplete_branches.cypher'],
  ['One designation away', 'one_designation_away.cypher'],
  ['Owners on the designation date', 'owners_on_designation_date.cypher'],
  ['Register flags', 'psc_flags.cypher'],
  ['Ownership loops', 'ownership_rings.cypher'],
  ['Edge count behind each stake', 'witness.cypher'],
] as const;

function llmsFullText(): string {
  const queries = QUERY_FILES.flatMap(([title, file]) => {
    const path = join(repoRoot, 'queries', file);
    return existsSync(path) ? [`### ${title} (queries/${file})`, '', '```cypher', readFileSync(path, 'utf8').trim(), '```', ''] : [];
  });
  const lines = [
    '# LinkMap, full description',
    '',
    `> ${ROUTES.home.description}`,
    '',
    `${content.site.disclaimer} A person matched to a sanctions list is a lead or a match to review, never an identity.`,
    '',
    `Live site: ${ORIGIN}. Source and the store: ${content.site.repoUrl}. Built for the ${content.site.hackathon}. ${content.site.licence} licence.`,
    '',
    '## What it does',
    '',
    content.hero.lede,
    '',
    `[${content.hero.demo.name} (${content.hero.demo.number})](${ORIGIN}/screen/${content.hero.demo.number}) ${content.hero.demo.text}`,
    '',
    content.hero.headline,
    '',
    ...steps.flatMap((step, index) => [`${index + 1}. ${step.title}. ${step.body} \`${step.code}\``]),
    '',
    '## How it works',
    '',
    ...content.howItWorks.flatMap((section) => [`### ${section.title}`, '', ...section.paragraphs.flatMap((paragraph) => [paragraph, '']), ...(section.bullets ? [...section.bullets.map((bullet) => `- ${bullet}`), ''] : [])]),
    '## How the answer is checked',
    '',
    ...howItWorksChecks.flatMap((section) => [`### ${section.title}`, '', ...section.paragraphs.flatMap((paragraph) => [paragraph, '']), ...(section.bullets ? [...section.bullets.map((bullet) => `- ${bullet}`), ''] : [])]),
    '## Features, each with its measured result',
    '',
    ...content.features.map(featureMarkdown),
    '',
    '## The data',
    '',
    ...content.dataSources.map((source) => `- [${source.name}](${source.url}), ${source.publisher}, ${source.snapshot}, ${source.licence}. Used for: ${source.usedFor}`),
    '',
    `The store is ${content.storeFacts.name}, ${content.storeFacts.sizeLabel} (${content.storeFacts.bytes} bytes), sha256 ${content.storeFacts.sha256}, snapshot ${content.storeFacts.snapshot}, ${content.storeFacts.relateVersion}. ${content.storeFacts.note}`,
    '',
    '### What the graph holds',
    '',
    ...content.schemaCounts.map((row) => `- ${row.name} (${row.kind}): ${row.count.toLocaleString('en-GB')}. ${row.description}`),
    '',
    '## Measured results',
    '',
    'A script in the repository prints each number, and its output sits under results/.',
    '',
    ...content.results.map((result) => `- **${result.value}**: ${result.label}. ${result.detail} Script \`${result.source.script}\`, output \`${result.source.file}\`.`),
    '',
    '## For judges, by rubric line',
    '',
    ...rubric.flatMap((line) => [`### ${line.criterion}, ${line.points} points`, '', ...line.claims.map((claim) => `- ${claim.text} (${claim.evidence.kind === 'file' ? claim.evidence.file : claim.evidence.kind === 'page' ? `${ORIGIN}${claim.evidence.to}` : claim.evidence.command})`), '']),
    '## Example companies',
    '',
    ...content.examples.map((example) => `- [${example.name} (${example.number})](${ORIGIN}/screen/${example.number}): ${example.chip}. ${example.story}`),
    '',
    '## Cases',
    '',
    ...caseStudies.flatMap((study) => [`### ${study.title}`, '', `${ORIGIN}/cases/${study.slug}`, '', ...study.body.flatMap((paragraph) => [paragraph, '']), ...study.facts.map((fact) => `- ${fact.value}: ${fact.label} (${fact.file})`), '', `Reproduce: \`${study.command}\``, '']),
    '## How it uses Relate',
    '',
    ...content.relateUsage.flatMap((surface) => [`### ${surface.title}`, '', surface.why, '', `\`\`\`${surface.language}`, surface.code, '\`\`\`', '']),
    '## Open in Neo4j or your agent',
    '',
    ...openInNeo4j.steps.map((step) => `- ${step.text}${step.command ? ` \`${step.command}\`` : ''}`),
    `- MCP, read-only: \`${openInMcp.command}\``,
    ...openInMcp.questions.map((item) => `- ${item.question} ${item.answer}`),
    '',
    '## The Cypher behind the memo',
    '',
    ...queries,
    '## Limits',
    '',
    ...content.limits.map((limit) => `- ${limit.title}. ${limit.body}${limit.source ? ` (${limit.source})` : ''}`),
    '',
    '## Questions',
    '',
    ...content.faq.flatMap((item) => [`### ${item.question}`, '', item.answer, '']),
  ];
  return lines.join('\n');
}

const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'CCBot'];

const robotsText = () => [
  ...['*', ...AI_BOTS].flatMap((agent) => [`User-agent: ${agent}`, 'Allow: /', 'Disallow: /shards/', 'Disallow: /names/', '']),
  `Sitemap: ${ORIGIN}/sitemap.xml`,
  '',
].join('\n');

export function prerender(): Plugin {
  let outDir = 'dist';
  return {
    name: 'linkmap-prerender',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const template = readFileSync(join(outDir, 'index.html'), 'utf8');
      for (const key of Object.keys(ROUTES) as (keyof typeof ROUTES)[]) {
        const route = ROUTES[key];
        const dir = route.path === '/' ? outDir : join(outDir, route.path.slice(1));
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'index.html'), page(template, key));
      }
      for (const example of content.examples) {
        const dir = join(outDir, 'screen', example.number);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'index.html'), companyPage(template, example));
      }
      for (const study of caseStudies) {
        const dir = join(outDir, 'cases', study.slug);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'index.html'), casePage(template, study));
      }
      writeFileSync(join(outDir, '404.html'), notFoundPage(template));
      writeFileSync(join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
        ...Object.values(ROUTES).map((route) => route.path),
        ...content.examples.map((example) => `/screen/${example.number}`),
        ...caseStudies.map((study) => `/cases/${study.slug}`),
        ...[LATVIA, ESTONIA, SLOVAKIA].flatMap((country) => [country.path, ...country.examples.map((example) => `${country.path}/${example.number}`)]),
      ].map((path) => `  <url><loc>${ORIGIN}${path}</loc><lastmod>${BUILD_DATE}</lastmod></url>`).join('\n')}\n</urlset>\n`);
      writeFileSync(join(outDir, 'robots.txt'), robotsText());
      writeFileSync(join(outDir, 'llms.txt'), llmsText());
      writeFileSync(join(outDir, 'llms-full.txt'), llmsFullText());
    },
  };
}
