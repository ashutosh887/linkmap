import { CodeBlock } from '@/components/CodeBlock';
import { SourceLine, repoFile } from '@/components/SourceLine';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { openInMcp, openInNeo4j } from '@/content/open-in';

const linkClass = 'inline-flex min-h-11 items-center font-mono text-teal underline underline-offset-2';

export function OpenInBlock() {
  return (
    <section id="open-in" aria-labelledby="open-in-title" className="scroll-mt-24">
      <h2 id="open-in-title" className="font-heading text-2xl font-semibold">Open in Neo4j, or in your agent</h2>
      <p className="prose-measure mt-2 text-ink-soft">The same linkmap.rl opens in Neo4j Browser and the official drivers over Bolt, and in any MCP client. Every step was run, and its output is in results/.</p>

      <Tabs defaultValue="neo4j" className="mt-5">
        <TabsList variant="line" className="h-auto w-full justify-start gap-x-6 border-b border-rule p-0">
          <TabsTrigger value="neo4j" className="h-11 min-w-11 flex-none px-0">Neo4j Browser over Bolt</TabsTrigger>
          <TabsTrigger value="mcp" className="h-11 min-w-11 flex-none px-0">MCP, read-only</TabsTrigger>
        </TabsList>

        <TabsContent value="neo4j" keepMounted className="space-y-8 pt-6">
          <ol className="divide-y divide-rule border-y border-rule">
            {openInNeo4j.steps.map((step, index) => (
              <li key={step.text} className="grid gap-2 py-4 sm:grid-cols-[3rem_1fr]">
                <span className="num font-mono text-sm text-ink-soft" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0 max-w-3xl space-y-2">
                  <p><span className="sr-only">Step {index + 1}. </span>{step.text}</p>
                  {step.command ? <CodeBlock code={step.command} label={`step ${index + 1}`} /> : null}
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-ink-soft">
            Saved queries: <a href={repoFile('scripts/bolt/linkmap_saved_queries.csv')} className={linkClass}>scripts/bolt/linkmap_saved_queries.csv</a>. Walk-through: <a href={repoFile('scripts/bolt/browser_guide.md')} className={linkClass}>scripts/bolt/browser_guide.md</a>.
          </p>
          <ul className="grid divide-y divide-rule border-y border-ink md:grid-cols-3 md:divide-x md:divide-y-0">
            {openInNeo4j.facts.map((fact) => (
              <li key={fact.value} className="space-y-1 py-4 md:px-5 md:first:pl-0 md:last:pr-0">
                <p className="num font-heading text-2xl leading-tight font-semibold">{fact.value}</p>
                <p className="text-sm">{fact.label}</p>
                <p className="font-mono text-xs break-words text-ink-soft">{fact.source}</p>
              </li>
            ))}
          </ul>
          <div className="grid gap-4 md:grid-cols-2">
            {openInNeo4j.shots.map((shot) => (
              <a key={shot.src} href={shot.src} aria-label={`Open full size: ${shot.alt}`} className="block border border-rule bg-sheet p-1.5">
                <img src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} loading="lazy" decoding="async" className="h-auto w-full" />
              </a>
            ))}
          </div>
          <Alert className="border-review/40 bg-review-tint/50">
            <AlertTitle>What was not tested</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4">
                {openInNeo4j.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}
              </ul>
            </AlertDescription>
          </Alert>
          <SourceLine {...openInNeo4j.source} />
        </TabsContent>

        <TabsContent value="mcp" keepMounted className="space-y-8 pt-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-ink-soft">Point an MCP client at the store. It gets two tools, and write and schema statements are rejected.</p>
            <CodeBlock code={openInMcp.command} label="MCP server command" />
            <ul className="space-y-1 text-[0.95rem]">
              {openInMcp.tools.map((tool) => (
                <li key={tool.name}><code className="font-mono text-[0.9em] font-medium">{tool.name}</code> {tool.what}.</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-heading text-xl font-semibold">Three recorded questions</h3>
            <ol className="mt-3 divide-y divide-rule border-y border-rule">
              {openInMcp.questions.map((item) => (
                <li key={item.question} className="grid gap-1 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:gap-8">
                  <div>
                    <p className="font-medium">{item.question}</p>
                    <p className="num mt-1 text-sm text-ink-soft">{item.calls} tool calls</p>
                  </div>
                  <p className="text-[0.95rem] leading-relaxed">{item.answer}</p>
                </li>
              ))}
            </ol>
            <p className="mt-3 max-w-3xl text-sm text-ink-soft">{openInMcp.writeAttempt} Every matched person or company in these answers is a lead for an analyst to review, not an identity.</p>
            <div className="mt-2"><SourceLine {...openInMcp.source} /></div>
          </div>
          <div className="max-w-3xl space-y-3">
            <h3 className="font-heading text-xl font-semibold">Install the Relate skill</h3>
            <p className="text-ink-soft">{openInMcp.skill.note}</p>
            <CodeBlock code={openInMcp.skill.command} label="skill install command" />
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
