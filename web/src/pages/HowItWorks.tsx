import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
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

const h2 = 'font-heading text-2xl font-semibold sm:text-3xl';

function useActiveSection() {
  const [active, setActive] = useState('store');
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: '-96px 0px -60% 0px' },
    );
    for (const item of JUMPS) {
      const node = document.getElementById(item.id);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, []);
  return active;
}

export default function HowItWorks() {
  const active = useActiveSection();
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
        <p>One Relate store holds the UK ownership register, GLEIF parents and the OFAC, UK, EU and UN lists. A memo is a set of read-only Cypher statements over that store.</p>
      </PageHeader>
      <div className="mx-auto grid max-w-6xl gap-x-12 overflow-x-clip px-4 py-8 sm:px-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="sticky top-16 z-20 w-full min-w-0 max-w-full overflow-x-auto border-b border-border bg-background/90 backdrop-blur-md lg:top-24 lg:self-start lg:overflow-visible lg:border-0 lg:bg-transparent lg:backdrop-blur-none">
          <ul className="flex gap-1 py-1 lg:flex-col lg:py-0">
            {JUMPS.map((item) => (
              <li key={item.id} className="shrink-0">
                <a
                  href={`#${item.id}`}
                  aria-current={active === item.id ? 'location' : undefined}
                  className={cn(
                    buttonVariants({ variant: 'ghost' }),
                    'w-full justify-start rounded-none border-y-0 border-r-0 border-l-2 border-transparent px-3 text-muted-foreground',
                    active === item.id && 'border-foreground bg-muted font-semibold text-foreground hover:bg-muted',
                  )}
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 min-w-0 max-w-4xl space-y-14 lg:mt-0">
          <section id="store" aria-labelledby="store-title" className="scroll-mt-24">
            <h2 id="store-title" className={h2}>The store: one file in the repository</h2>
            <p className="prose-measure mt-2 text-muted-foreground">{storeFacts.note}</p>
            <Card className="mt-4">
              <CardContent>
                <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  {facts.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
            <p className="mt-2 text-xs text-muted-foreground">sha256 <span className="font-mono [overflow-wrap:anywhere]">{storeFacts.sha256}</span></p>
          </section>

          <section id="schema" aria-labelledby="schema-title" className="scroll-mt-24">
            <h2 id="schema-title" className={h2}>The graph: what it holds</h2>
            <p className="prose-measure mt-2 mb-4 text-muted-foreground">The browser loads one company&apos;s upstream slice of this graph, never the whole file.</p>
            <SchemaDiagram />
            <div role="region" aria-label="Node and relationship counts, scrolls sideways on small screens" tabIndex={0} className="mt-6 overflow-x-auto rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <table className="w-full min-w-[36rem] caption-bottom text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="px-3 text-muted-foreground">Name</TableHead>
                    <TableHead scope="col" className="px-3 text-muted-foreground">Kind</TableHead>
                    <TableHead scope="col" className="px-3 text-right text-muted-foreground">Count</TableHead>
                    <TableHead scope="col" className="px-3 text-muted-foreground">What it is</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {schemaCounts.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell className="px-3 align-top font-mono text-[0.85rem] font-medium">{row.name}</TableCell>
                      <TableCell className="px-3 align-top text-muted-foreground">{row.kind === 'node' ? 'Node' : 'Relationship'}</TableCell>
                      <TableCell className="num px-3 text-right align-top">{formatCount(row.count)}</TableCell>
                      <TableCell className="px-3 align-top whitespace-normal text-muted-foreground">{row.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
            </div>
          </section>

          <section id="memo" aria-labelledby="memo-title" className="scroll-mt-24">
            <h2 id="memo-title" className={h2}>From register to memo</h2>
            <ol className="mt-6 border-l border-border">
              {howItWorks.map((section, index) => (
                <li key={section.id} id={section.id} className="relative scroll-mt-24 pb-8 pl-10 last:pb-0 sm:pl-12">
                  <span aria-hidden="true" className="num absolute top-0.5 -left-3.5 flex size-7 items-center justify-center rounded-full border border-border bg-background font-mono text-sm text-foreground">{index + 1}</span>
                  <h3 className="font-heading text-xl leading-8 font-semibold"><span className="sr-only">Step {index + 1}. </span>{section.title}</h3>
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
            <p className="prose-measure mt-2 text-muted-foreground">The CLI, the browser build, MCP and Bolt open the same store. LinkMap also uses Relate's full-text and vector indexes and its extension system.</p>
            <Tabs defaultValue={relateUsage[0]?.id} className="mt-4">
              <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto p-1 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] sm:[mask-image:none]">
                {relateUsage.map((surface) => (
                  <TabsTrigger key={surface.id} value={surface.id} className="h-11 min-w-11 flex-none px-3">{SURFACE_LABELS[surface.id] ?? surface.id}</TabsTrigger>
                ))}
              </TabsList>
              {relateUsage.map((surface) => (
                <TabsContent key={surface.id} value={surface.id} keepMounted className="space-y-3 pt-5">
                  <h3 className="font-heading text-xl font-semibold">{surface.title}</h3>
                  <p className="prose-measure leading-relaxed text-muted-foreground">{surface.why}</p>
                  <CodeBlock code={surface.code} label={surface.title} />
                </TabsContent>
              ))}
            </Tabs>
          </section>

          <OpenInBlock />

          <section id="sources" aria-labelledby="sources-title" className="scroll-mt-24">
            <h2 id="sources-title" className={h2}>Data sources</h2>
            <div role="region" aria-label="Data sources, scrolls sideways on small screens" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <table className="w-full min-w-[40rem] caption-bottom text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="px-3 text-muted-foreground">Source</TableHead>
                    <TableHead scope="col" className="px-3 text-muted-foreground">Used for</TableHead>
                    <TableHead scope="col" className="px-3 text-muted-foreground">Snapshot</TableHead>
                    <TableHead scope="col" className="px-3 text-muted-foreground">Licence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dataSources.map((source) => (
                    <TableRow key={source.id}>
                      <TableCell className="px-3 align-top whitespace-normal">
                        <a href={source.url} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">{source.name}</a>
                        <p className="text-xs text-muted-foreground">{source.publisher}</p>
                      </TableCell>
                      <TableCell className="px-3 align-top text-sm whitespace-normal text-muted-foreground">{source.usedFor}</TableCell>
                      <TableCell className="num px-3 align-top text-sm whitespace-normal">{source.snapshot}</TableCell>
                      <TableCell className="px-3 align-top text-sm whitespace-normal"><a href={source.licenceUrl} className="inline-flex min-h-11 items-center text-foreground underline underline-offset-4">{source.licence}</a></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
            </div>
          </section>

          <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24">
            <h2 id="faq-title" className={h2}>Questions</h2>
            <Accordion className="mt-4 rounded-lg border border-border bg-card px-4">
              {faq.map((item) => (
                <AccordionItem key={item.question} value={item.question}>
                  <AccordionTrigger className="py-4 font-heading text-lg font-semibold">{item.question}</AccordionTrigger>
                  <AccordionContent className="text-[0.98rem] leading-relaxed text-muted-foreground">{item.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            <p className="mt-6">
              <Link to="/screen" className={buttonVariants({ size: 'lg' })}>Screen a company</Link>
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
