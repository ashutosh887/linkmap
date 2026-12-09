import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { buttonVariants } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Callout } from '@/components/Callout';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { SchemaDiagram } from '@/components/SchemaDiagram';
import { Section } from '@/components/Section';
import { SourceLine, Cite, repoFile } from '@/components/SourceLine';
import { dataSources, faq, howItWorks, relateUsage, schemaCounts, storeFacts } from '@/content';
import { openInMcp, openInNeo4j } from '@/content/open-in';
import { tryItThreeWays } from '@/content/try-it';
import { howItWorksChecks } from '@/content/how-it-works';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';

const JUMPS = [
  { id: 'memo', title: 'Steps' },
  { id: 'checks', title: 'Checks' },
  { id: 'store', title: 'The store' },
  { id: 'relate', title: 'Relate' },
  { id: 'try', title: 'Run it' },
  { id: 'open-in', title: 'Neo4j and MCP' },
  { id: 'sources', title: 'Sources' },
  { id: 'faq', title: 'Questions' },
];

const linkClass = 'link inline-flex min-h-11 items-center';

const snapshotLine = (value: string) => (/^(\d|January|February|March|April|May|June|July|August|September|October|November|December)/.test(value) ? `Snapshot ${value}` : value);

const ANSWERED_ELSEWHERE = new Set(['What is LinkMap?', 'Can I screen a whole portfolio?', 'What does the what-if page show?', 'Can I open the store in Neo4j or from my own agent?', 'What are the limits?']);

function Steps<T>({ items, render }: { items: T[]; render: (item: T, index: number) => React.ReactNode }) {
  return (
    <ol className="divide-y rounded-xl border *:px-4 sm:*:px-5">
      {items.map((item, index) => (
        <li key={index} className="grid gap-x-5 gap-y-3 py-5 sm:grid-cols-[2rem_minmax(0,1fr)]">
          <span aria-hidden="true" className="num flex size-8 items-center justify-center rounded-full border bg-muted/50 text-sm font-medium">{index + 1}</span>
          <div className="min-w-0 max-w-3xl space-y-3">{render(item, index)}</div>
        </li>
      ))}
    </ol>
  );
}

export default function HowItWorks() {
  const facts = [
    ['File', storeFacts.name],
    ['Mode', storeFacts.mode],
    ['Size', `${storeFacts.sizeLabel} (${formatCount(storeFacts.bytes)} bytes)`],
    ['Where', storeFacts.where],
    ['Snapshot', storeFacts.snapshot],
    ['Relate version', storeFacts.relateVersion],
  ];
  const cli = tryItThreeWays.find((way) => way.id === 'cli');
  return (
    <>
      <Seo route={ROUTES.howItWorks} />
      <PageHeader
        title="How LinkMap works"
        actions={(
          <nav aria-label="On this page" className="flex flex-wrap gap-2 text-sm">
            {JUMPS.map((item) => <a key={item.id} href={`#${item.id}`} className={cn(buttonVariants({ variant: 'outline' }), 'rounded-full')}>{item.title}</a>)}
          </nav>
        )}
      >
        <p>LinkMap follows each company&apos;s owners up the register, multiplies the stakes along every chain, and tests the result against the OFAC, UK and EU rules. It all runs as read-only Cypher on one Relate file.</p>
      </PageHeader>

      <Section id="memo" title="From register to memo" lede="The steps every memo goes through, in order.">
        <Steps
          items={howItWorks}
          render={(section) => (
            <>
              <h3 id={section.id} className="scroll-mt-24 text-lg font-semibold tracking-tight">{section.title}</h3>
              {section.paragraphs.map((paragraph) => <p key={paragraph} className="leading-relaxed">{paragraph}</p>)}
              {section.bullets ? (
                <ul className="list-disc space-y-1 pl-5">
                  {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                </ul>
              ) : null}
              {section.code ? <CodeBlock code={section.code} label={section.title} /> : null}
            </>
          )}
        />
      </Section>

      <Section id="checks" title="How the answer is checked" lede="Besides the browser and CLI parity checks, the same rule runs in SQL, against a mutation test, against cases written blind from the published guidance, and as a gate for a CI pipeline.">
        <div className="divide-y rounded-xl border">
          {howItWorksChecks.map((section) => (
            <div key={section.id} className="max-w-3xl space-y-3 px-4 py-5 sm:px-5">
              <h3 id={section.id} className="scroll-mt-24 text-lg font-semibold tracking-tight">{section.title}</h3>
              {section.paragraphs.map((paragraph) => <p key={paragraph} className="leading-relaxed">{paragraph}</p>)}
              {section.bullets ? (
                <ul className="list-disc space-y-1 pl-5">
                  {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      </Section>

      <Section id="store" title="The store, one Relate file" lede={storeFacts.note}>
        <dl className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="bg-card p-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-muted-foreground">sha256 <span className="num [overflow-wrap:anywhere]">{storeFacts.sha256}</span></p>
        <h3 className="mt-10 text-lg font-semibold">What the graph holds</h3>
        <p className="mt-1 mb-4 text-muted-foreground">For each company, the browser loads only the part of this graph above it, never the whole file.</p>
        <SchemaDiagram />
        <ul className="mt-6 divide-y rounded-xl border *:px-4 sm:*:px-5" aria-label="Node and relationship counts">
          {schemaCounts.map((row) => (
            <li key={row.name} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[11rem_7rem_minmax(0,1fr)]">
              <p className="flex items-baseline justify-between gap-4 sm:block">
                <span className="font-mono text-sm font-semibold">{row.name}</span>
                <span className="text-sm text-muted-foreground sm:block">{row.kind === 'node' ? 'Node' : 'Relationship'}</span>
              </p>
              <p className="num sm:text-right">{formatCount(row.count)}</p>
              <p className="text-sm text-muted-foreground">{row.description}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="relate" title="How it uses Relate" lede="The CLI, the browser build, MCP and Bolt open the same store. LinkMap also uses Relate's full-text and vector indexes and its extension system.">
        <ul className="divide-y rounded-xl border *:px-4 sm:*:px-5">
          {relateUsage.map((surface) => (
            <li key={surface.id} className="max-w-3xl space-y-3 py-5">
              <h3 className="text-lg font-semibold">{surface.title}</h3>
              <p className="leading-relaxed text-muted-foreground">{surface.why}</p>
              <CodeBlock code={surface.code} label={surface.title} />
            </li>
          ))}
        </ul>
      </Section>

      {cli ? (
        <Section id="try" title="Run it yourself" lede={`${cli.summary} The command line reads the same store as the page, so it prints the same memo.`}>
          <Steps
            items={cli.steps}
            render={(step) => (
              <>
                <p>{step.text}</p>
                {step.command ? <CodeBlock code={step.command} label={step.text} /> : null}
              </>
            )}
          />
        </Section>
      ) : null}

      <Section id="open-in" title="Open the store in Neo4j or an agent" lede="The same linkmap.rl opens in Neo4j Browser and the official drivers over Bolt, and in any MCP client. We ran every step, and each output is in results/.">
        <h3 className="text-lg font-semibold">Neo4j Browser over Bolt</h3>
        <div className="mt-4">
          <Steps
            items={openInNeo4j.steps}
            render={(step) => (
              <>
                <p>{step.text}</p>
                {step.command ? <CodeBlock code={step.command} label={step.text} /> : null}
              </>
            )}
          />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Saved queries: <a href={repoFile('scripts/bolt/linkmap_saved_queries.csv')} className={linkClass}>linkmap_saved_queries.csv</a>. Walk-through: <a href={repoFile('README.md#neo4j-browser')} className={linkClass}>Neo4j Browser guide</a>.
        </p>
        <dl className="mt-6 divide-y rounded-xl border *:px-4 sm:*:px-5">
          {openInNeo4j.facts.map((fact) => (
            <div key={fact.value} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_12rem] sm:items-baseline">
              <dd className="num text-xl leading-tight font-semibold">{fact.value}</dd>
              <dt className="text-sm">{fact.label}</dt>
              <dd><Cite file={fact.source} /></dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {openInNeo4j.shots.map((shot) => (
            <a key={shot.src} href={shot.src} aria-label={`Open full size: ${shot.alt}`} className="block overflow-hidden rounded-xl border">
              <img src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} loading="lazy" decoding="async" className="h-auto w-full" />
            </a>
          ))}
        </div>
        <Callout tone="caution" title="What we did not test" className="mt-6 max-w-3xl">
          <ul className="list-disc space-y-1 pl-4">
            {openInNeo4j.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}
          </ul>
        </Callout>
        <div className="mt-3"><SourceLine {...openInNeo4j.source} /></div>

        <h3 className="mt-12 text-lg font-semibold">MCP, read-only</h3>
        <div className="mt-3 max-w-3xl space-y-3">
          <p className="text-muted-foreground">Point an MCP client at the store. The client gets two tools, and the server refuses any statement that writes data or changes the schema.</p>
          <CodeBlock code={openInMcp.command} label="MCP server command" />
          <ul className="space-y-1">
            {openInMcp.tools.map((tool) => (
              <li key={tool.name}><code className="font-mono text-sm font-semibold">{tool.name}</code> {tool.what}.</li>
            ))}
          </ul>
        </div>
        <h4 className="mt-8 font-semibold">Recorded questions and answers</h4>
        <ol className="mt-3 divide-y rounded-xl border *:px-4 sm:*:px-5">
          {openInMcp.questions.map((item) => (
            <li key={item.question} className="grid gap-1 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:gap-8">
              <div>
                <p className="font-medium">{item.question}</p>
                <p className="num mt-1 text-sm text-muted-foreground">{item.calls} tool calls</p>
              </div>
              <p className="leading-relaxed">{item.answer}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 max-w-3xl text-sm text-muted-foreground">{openInMcp.writeAttempt} Every matched person or company in these answers is a lead for an analyst to review, not an identity.</p>
        <div className="mt-2"><SourceLine {...openInMcp.source} /></div>
        <h4 className="mt-8 font-semibold">Install the Relate skill</h4>
        <div className="mt-2 max-w-3xl space-y-3">
          <p className="text-muted-foreground">{openInMcp.skill.note}</p>
          <CodeBlock code={openInMcp.skill.command} label="skill install command" />
        </div>
      </Section>

      <Section id="sources" title="Data sources and licences">
        <ul className="divide-y rounded-xl border *:px-4 sm:*:px-5">
          {dataSources.map((source) => (
            <li key={source.id} className="grid gap-x-8 gap-y-1 py-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(0,14rem)]">
              <div>
                <a href={source.url} className={`${linkClass} font-semibold`}>{source.name}</a>
                <p className="text-sm text-muted-foreground">{source.publisher}</p>
              </div>
              <p className="text-muted-foreground">{source.usedFor}</p>
              <div className="text-sm">
                <p className="num">{snapshotLine(source.snapshot)}</p>
                <a href={source.licenceUrl} className={linkClass}>{source.licence}</a>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="faq" title="Questions" className="pb-6">
        <Accordion className="rounded-xl border px-5">
          {faq.filter((item) => !ANSWERED_ELSEWHERE.has(item.question)).map((item) => (
            <AccordionItem key={item.question} value={item.question}>
              <AccordionTrigger className="py-4 text-base font-medium">{item.question}</AccordionTrigger>
              <AccordionContent className="max-w-3xl leading-relaxed text-muted-foreground">{item.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <p className="mt-8">
          <Link to="/screen" className={buttonVariants({ size: 'lg' })}>Screen a company</Link>
        </p>
      </Section>
    </>
  );
}
