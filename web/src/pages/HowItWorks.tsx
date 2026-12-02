import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { Link } from 'react-router-dom';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CodeBlock } from '@/components/CodeBlock';
import { OpenInBlock } from '@/components/OpenInBlock';
import { PageHeader } from '@/components/PageHeader';
import { SchemaDiagram } from '@/components/SchemaDiagram';
import { dataSources, faq, howItWorks, relateUsage, schemaCounts, storeFacts } from '@/content';
import { formatCount } from '@/lib/format';

const SURFACE_LABELS: Record<string, string> = {
  cli: 'CLI',
  wasm: 'Browser (WASM)',
  mcp: 'MCP',
  fulltext: 'Full-text',
  vector: 'Vector',
  extension: 'Extension',
  clone: 'Clone',
  bolt: 'Bolt',
};

const JUMPS = [
  { id: 'store', title: 'The store' },
  { id: 'schema', title: 'The graph' },
  { id: 'memo', title: 'From register to memo' },
  { id: 'relate', title: 'Relate features' },
  { id: 'open-in', title: 'Neo4j and MCP' },
  { id: 'sources', title: 'Sources' },
  { id: 'faq', title: 'Questions' },
];

const h2 = 'font-heading text-2xl font-semibold';

export default function HowItWorks() {
  const facts = [
    ['File', storeFacts.file],
    ['Mode', storeFacts.mode],
    ['Size', `${storeFacts.sizeLabel} (${formatCount(storeFacts.bytes)} bytes)`],
    ['Where', storeFacts.committedAt],
    ['Snapshot', storeFacts.snapshot],
    ['Engine', storeFacts.relateVersion],
  ];
  return (
    <>
      <Seo route={ROUTES.howItWorks} />
      <PageHeader title="How LinkMap works">
        <p>A graph database holds the UK ownership register and both sanctions lists. A memo is a set of read-only Cypher statements over it.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <nav aria-label="On this page">
          <ul className="flex flex-wrap gap-x-6 border-b border-rule">
            {JUMPS.map((item) => (
              <li key={item.id}><a href={`#${item.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-ink-soft hover:text-teal hover:underline">{item.title}</a></li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 max-w-4xl space-y-14">
          <section id="store" aria-labelledby="store-title" className="scroll-mt-24">
            <h2 id="store-title" className={h2}>The store: one file in the repository</h2>
            <p className="prose-measure mt-2 text-ink-soft">{storeFacts.note}</p>
            <dl className="mt-4 grid border-y border-ink sm:grid-cols-2 lg:grid-cols-3">
              {facts.map(([label, value]) => (
                <div key={label} className="border-b border-rule py-3 sm:pr-4 [&:nth-last-child(-n+2)]:border-b-0 lg:[&:nth-last-child(-n+3)]:border-b-0">
                  <dt className="text-sm text-ink-soft">{label}</dt>
                  <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-ink-soft">sha256 <span className="font-mono [overflow-wrap:anywhere]">{storeFacts.sha256}</span></p>
          </section>

          <section id="schema" aria-labelledby="schema-title" className="scroll-mt-24">
            <h2 id="schema-title" className={h2}>The graph: what it holds</h2>
            <p className="prose-measure mt-2 mb-4 text-ink-soft">The browser loads one company&apos;s upstream slice of this graph, never the whole file.</p>
            <SchemaDiagram />
            <div role="region" aria-label="Node and relationship counts, scrolls sideways on small screens" tabIndex={0} className="mt-6 overflow-x-auto border-y border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              <table className="w-full min-w-[36rem] caption-bottom text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="px-3 text-ink-soft">Name</TableHead>
                    <TableHead scope="col" className="px-3 text-ink-soft">Kind</TableHead>
                    <TableHead scope="col" className="px-3 text-right text-ink-soft">Count</TableHead>
                    <TableHead scope="col" className="px-3 text-ink-soft">What it is</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {schemaCounts.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell className="px-3 align-top font-mono text-[0.85rem] font-medium">{row.name}</TableCell>
                      <TableCell className="px-3 align-top text-ink-soft">{row.kind === 'node' ? 'Node' : 'Relationship'}</TableCell>
                      <TableCell className="num px-3 text-right align-top">{formatCount(row.count)}</TableCell>
                      <TableCell className="px-3 align-top whitespace-normal text-ink-soft">{row.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
            </div>
          </section>

          <section id="memo" aria-labelledby="memo-title" className="scroll-mt-24">
            <h2 id="memo-title" className={h2}>From register to memo</h2>
            <ol className="mt-4 ml-3.5 border-l border-rule">
              {howItWorks.map((section, index) => (
                <li key={section.id} id={section.id} className="relative scroll-mt-24 pb-10 pl-8 last:pb-0">
                  <span aria-hidden="true" className="num absolute top-0 -left-px flex h-7 w-7 -translate-x-1/2 items-center justify-center border border-ink bg-paper text-xs font-semibold">{index + 1}</span>
                  <h3 className="font-heading text-xl leading-7 font-semibold"><span className="sr-only">Step {index + 1}. </span>{section.title}</h3>
                  <div className="prose-measure mt-2 space-y-3 leading-relaxed">
                    {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                    {section.bullets ? (
                      <ul className="list-disc space-y-1 pl-5">
                        {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                      </ul>
                    ) : null}
                  </div>
                  {section.code ? <div className="mt-3 max-w-3xl"><CodeBlock code={section.code} label={section.title} /></div> : null}
                </li>
              ))}
            </ol>
          </section>

          <section id="relate" aria-labelledby="relate-title" className="scroll-mt-24">
            <h2 id="relate-title" className={h2}>How it uses Relate</h2>
            <p className="prose-measure mt-2 text-ink-soft">One store, opened by every Relate surface: the CLI, the browser build, MCP, Bolt, its indexes and its extension system.</p>
            <Tabs defaultValue={relateUsage[0]?.id} className="mt-4">
              <TabsList variant="line" className="h-auto w-full flex-wrap justify-start gap-x-5 border-b border-rule p-0">
                {relateUsage.map((surface) => (
                  <TabsTrigger key={surface.id} value={surface.id} className="h-11 min-w-11 flex-none px-1">{SURFACE_LABELS[surface.id] ?? surface.id}</TabsTrigger>
                ))}
              </TabsList>
              {relateUsage.map((surface) => (
                <TabsContent key={surface.id} value={surface.id} keepMounted className="space-y-3 pt-5">
                  <h3 className="font-heading text-xl font-semibold">{surface.title}</h3>
                  <p className="prose-measure leading-relaxed text-ink-soft">{surface.why}</p>
                  <CodeBlock code={surface.code} label={surface.title} />
                </TabsContent>
              ))}
            </Tabs>
          </section>

          <OpenInBlock />

          <section id="sources" aria-labelledby="sources-title" className="scroll-mt-24">
            <h2 id="sources-title" className={h2}>Data sources</h2>
            <div role="region" aria-label="Data sources, scrolls sideways on small screens" tabIndex={0} className="mt-3 overflow-x-auto border-y border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              <table className="w-full min-w-[40rem] caption-bottom text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="px-3 text-ink-soft">Source</TableHead>
                    <TableHead scope="col" className="px-3 text-ink-soft">Used for</TableHead>
                    <TableHead scope="col" className="px-3 text-ink-soft">Snapshot</TableHead>
                    <TableHead scope="col" className="px-3 text-ink-soft">Licence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dataSources.map((source) => (
                    <TableRow key={source.id}>
                      <TableCell className="px-3 align-top whitespace-normal">
                        <a href={source.url} className="inline-flex min-h-11 items-center font-medium text-teal underline underline-offset-4">{source.name}</a>
                        <p className="text-xs text-ink-soft">{source.publisher}</p>
                      </TableCell>
                      <TableCell className="px-3 align-top text-sm whitespace-normal text-ink-soft">{source.usedFor}</TableCell>
                      <TableCell className="num px-3 align-top text-sm whitespace-normal">{source.snapshot}</TableCell>
                      <TableCell className="px-3 align-top text-sm whitespace-normal"><a href={source.licenceUrl} className="inline-flex min-h-11 items-center text-teal underline underline-offset-4">{source.licence}</a></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
            </div>
          </section>

          <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24">
            <h2 id="faq-title" className={h2}>Questions</h2>
            <Accordion className="mt-3 border-y border-ink">
              {faq.map((item) => (
                <AccordionItem key={item.question} value={item.question}>
                  <AccordionTrigger className="py-4 font-heading text-lg font-semibold">{item.question}</AccordionTrigger>
                  <AccordionContent className="text-[0.98rem] leading-relaxed text-ink-soft">{item.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            <p className="mt-4">
              <Link to="/screen" className="inline-flex min-h-11 items-center font-medium text-teal underline underline-offset-4">Screen a company</Link>
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
