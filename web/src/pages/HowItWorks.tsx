import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { Link } from 'react-router-dom';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { TryItTabs } from '@/components/TryItTabs';
import { dataSources, faq, howItWorks, relateUsage, schemaCounts, storeFacts } from '@/content';
import { formatCount } from '@/lib/format';

export default function HowItWorks() {
  const nodes = schemaCounts.filter((entry) => entry.kind === 'node');
  const relationships = schemaCounts.filter((entry) => entry.kind === 'relationship');
  const toc = [
    { id: 'store', title: 'Where the database is' },
    { id: 'relate', title: 'How it uses Relate' },
    ...howItWorks.map((section) => ({ id: section.id, title: section.title })),
    { id: 'schema', title: 'What the graph holds' },
    { id: 'sources', title: 'Data sources' },
    { id: 'try', title: 'Try it three ways' },
    { id: 'faq', title: 'Questions' },
  ];
  return (
    <>
      <Seo route={ROUTES.howItWorks} />
      <PageHeader title="How LinkMap works">
        <p>A graph database holds the UK ownership register and both sanctions lists. A memo is a set of read-only Cypher statements over it.</p>
      </PageHeader>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="hidden lg:block">
          <ul className="sticky top-24 space-y-2 border-l border-rule pl-4 text-sm">
            {toc.map((item) => (
              <li key={item.id}><a href={`#${item.id}`} className="text-ink-soft hover:text-teal hover:underline">{item.title}</a></li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-16">
          <section id="store" aria-labelledby="store-title" className="scroll-mt-24">
            <h2 id="store-title" className="font-heading text-3xl font-semibold">Where the database is</h2>
            <p className="prose-measure mt-4 text-[1.02rem] leading-relaxed">{storeFacts.note}</p>
            <dl className="mt-5 grid max-w-3xl gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-2">
              {[
                ['File', storeFacts.file],
                ['Mode', storeFacts.mode],
                ['Size', `${storeFacts.sizeLabel} (${formatCount(storeFacts.bytes)} bytes)`],
                ['Where', storeFacts.committedAt],
                ['Snapshot', storeFacts.snapshot],
                ['Engine', storeFacts.relateVersion],
              ].map(([label, value]) => (
                <div key={label} className="bg-sheet p-4">
                  <dt className="text-sm text-ink-soft">{label}</dt>
                  <dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
              <div className="bg-sheet p-4 sm:col-span-2">
                <dt className="text-sm text-ink-soft">sha256</dt>
                <dd className="mt-0.5 font-mono text-xs [overflow-wrap:anywhere]">{storeFacts.sha256}</dd>
              </div>
            </dl>
          </section>

          <section id="relate" aria-labelledby="relate-title" className="scroll-mt-24">
            <h2 id="relate-title" className="font-heading text-3xl font-semibold">How it uses Relate</h2>
            <p className="prose-measure mt-3 text-ink-soft">One store, opened by every Relate surface: the CLI, the browser build, MCP, Bolt for Neo4j tools, and its indexes and extension system.</p>
            <ul className="mt-6 space-y-8">
              {relateUsage.map((surface) => (
                <li key={surface.id} id={`relate-${surface.id}`} className="grid gap-3 border-t border-rule pt-5">
                  <div>
                    <h3 className="font-heading text-xl">{surface.title}</h3>
                    <p className="prose-measure mt-1.5 text-[0.95rem] leading-relaxed text-ink-soft">{surface.why}</p>
                  </div>
                  <div className="min-w-0"><CodeBlock code={surface.code} label={surface.title} /></div>
                </li>
              ))}
            </ul>
          </section>

          {howItWorks.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-24">
              <h2 id={`${section.id}-title`} className="font-heading text-3xl font-semibold">{section.title}</h2>
              <div className="prose-measure mt-4 space-y-4 text-[1.02rem] leading-relaxed">
                {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.bullets ? (
                  <ul className="list-disc space-y-1.5 pl-5">
                    {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                  </ul>
                ) : null}
              </div>
              {section.code ? <div className="mt-4 max-w-3xl"><CodeBlock code={section.code} /></div> : null}
            </section>
          ))}

          <section id="schema" aria-labelledby="schema-title" className="scroll-mt-24">
            <h2 id="schema-title" className="font-heading text-3xl font-semibold">What the graph holds</h2>
            <p className="mt-3 max-w-prose text-ink-soft">Counts come from the committed store. The browser loads one company&apos;s upstream slice of it, never the whole file.</p>
            <div className="mt-5 grid gap-6 xl:grid-cols-2">
              {[{ title: 'Nodes', rows: nodes }, { title: 'Relationships', rows: relationships }].map((group) => (
                <div key={group.title} className="overflow-hidden rounded-md border border-rule bg-sheet">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/70 hover:bg-muted/70">
                        <TableHead className="px-3">{group.title}</TableHead>
                        <TableHead className="text-right">Count</TableHead>
                        <TableHead className="hidden pr-3 sm:table-cell">What it is</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.rows.map((row) => (
                        <TableRow key={row.name}>
                          <TableCell className="px-3 font-mono text-[0.85rem] font-medium">{row.name}</TableCell>
                          <TableCell className="num text-right">{formatCount(row.count)}</TableCell>
                          <TableCell className="hidden whitespace-normal pr-3 text-ink-soft sm:table-cell">{row.description}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
            </div>
          </section>

          <section id="sources" aria-labelledby="sources-title" className="scroll-mt-24">
            <h2 id="sources-title" className="font-heading text-3xl font-semibold">Data sources</h2>
            <ul className="mt-5 divide-y divide-rule border-y border-rule">
              {dataSources.map((source) => (
                <li key={source.id} className="grid gap-1 py-4 sm:grid-cols-[1.4fr_1fr] sm:gap-6">
                  <div>
                    <a href={source.url} className="font-heading text-lg font-semibold text-teal underline underline-offset-4">{source.name}</a>
                    <p className="text-sm text-ink-soft">{source.publisher}. {source.usedFor}.</p>
                  </div>
                  <div className="text-sm">
                    <Badge variant="outline" className="num">Snapshot {source.snapshot}</Badge>
                    <p className="mt-1"><a href={source.licenceUrl} className="text-teal underline underline-offset-4">{source.licence}</a></p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section id="try" aria-labelledby="try-title" className="scroll-mt-24">
            <h2 id="try-title" className="font-heading text-3xl font-semibold">Try it three ways</h2>
            <div className="mt-5 max-w-3xl"><TryItTabs /></div>
          </section>

          <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24">
            <h2 id="faq-title" className="font-heading text-3xl font-semibold">Questions</h2>
            <Accordion className="mt-4 max-w-3xl border-y border-rule">
              {faq.map((item) => (
                <AccordionItem key={item.question} value={item.question}>
                  <AccordionTrigger className="py-4 font-heading text-lg font-semibold">{item.question}</AccordionTrigger>
                  <AccordionContent className="text-[0.98rem] leading-relaxed text-ink-soft">{item.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            <p className="mt-6 text-sm text-ink-soft">
              Ready to read one? <Link to="/screen" className="font-medium text-teal underline underline-offset-4">Screen a company</Link>.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
