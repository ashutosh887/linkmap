import { CodeBlock } from '@/components/CodeBlock';
import { Cite, SourceLine, repoFile } from '@/components/SourceLine';
import { Callout } from '@/components/Callout';
import { openInMcp, openInNeo4j } from '@/content/open-in';

const linkClass = 'link inline-flex min-h-11 items-center';

export function OpenInBlock() {
  return (
    <section id="open-in" aria-labelledby="open-in-title" className="scroll-mt-24">
      <h2 id="open-in-title" className="text-2xl font-semibold tracking-[-0.018em] sm:text-title">Open in Neo4j, or in your agent</h2>
      <p className="prose-measure mt-2 text-muted-foreground">The same linkmap.rl opens in Neo4j Browser and the official drivers over Bolt, and in any MCP client. We ran every step, and each output is in results/.</p>

      <div className="mt-6 space-y-12">
        <div className="space-y-8">
          <h3 className="border-t pt-4 text-xl font-semibold">Neo4j Browser over Bolt</h3>
          <ol className="space-y-5">
            {openInNeo4j.steps.map((step, index) => (
              <li key={step.text} className="grid gap-2 sm:grid-cols-[2rem_1fr]">
                <span className="num text-base font-semibold text-foreground" aria-hidden="true">{index + 1}</span>
                <div className="min-w-0 max-w-3xl space-y-2">
                  <p><span className="sr-only">Step {index + 1}. </span>{step.text}</p>
                  {step.command ? <CodeBlock code={step.command} label={`step ${index + 1}`} /> : null}
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">
            Saved queries: <a href={repoFile('scripts/bolt/linkmap_saved_queries.csv')} className={linkClass}>linkmap_saved_queries.csv</a>. Walk-through: <a href={repoFile('README.md#neo4j-browser')} className={linkClass}>Neo4j Browser guide</a>.
          </p>
          <dl className="divide-y rounded-xl border *:px-4 sm:*:px-5">
            {openInNeo4j.facts.map((fact) => (
              <div key={fact.value} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_12rem] sm:items-baseline">
                <dd className="num text-xl leading-tight font-semibold">{fact.value}</dd>
                <dt className="text-sm">{fact.label}</dt>
                <dd><Cite file={fact.source} /></dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-4 md:grid-cols-2">
            {openInNeo4j.shots.map((shot) => (
              <a key={shot.src} href={shot.src} aria-label={`Open full size: ${shot.alt}`} className="block rounded-md border border-border bg-card p-1">
                <img src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} loading="lazy" decoding="async" className="h-auto w-full" />
              </a>
            ))}
          </div>
          <Callout tone="caution" title="What we did not test">
            <ul className="list-disc space-y-1 pl-4">
              {openInNeo4j.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}
            </ul>
          </Callout>
          <SourceLine {...openInNeo4j.source} />
        </div>

        <div className="space-y-8">
          <h3 className="border-t pt-4 text-xl font-semibold">MCP, read-only</h3>
          <div className="max-w-3xl space-y-3">
            <p className="text-muted-foreground">Point an MCP client at the store. The client gets two tools, and the server refuses any statement that writes data or changes the schema.</p>
            <CodeBlock code={openInMcp.command} label="MCP server command" />
            <ul className="space-y-1 text-base">
              {openInMcp.tools.map((tool) => (
                <li key={tool.name}><code className="text-sm font-semibold">{tool.name}</code> {tool.what}.</li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-lg font-semibold">Recorded questions and answers</h4>
            <ol className="mt-3 divide-y divide-border">
              {openInMcp.questions.map((item) => (
                <li key={item.question} className="grid gap-1 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:gap-8">
                  <div>
                    <p className="font-medium">{item.question}</p>
                    <p className="num mt-1 text-sm text-muted-foreground">{item.calls} tool calls</p>
                  </div>
                  <p className="text-base leading-relaxed">{item.answer}</p>
                </li>
              ))}
            </ol>
            <p className="mt-3 max-w-3xl text-sm text-muted-foreground">{openInMcp.writeAttempt} Every matched person or company in these answers is a lead for an analyst to review, not an identity.</p>
            <div className="mt-2"><SourceLine {...openInMcp.source} /></div>
          </div>
          <div className="max-w-3xl space-y-3">
            <h4 className="text-lg font-semibold">Install the Relate skill</h4>
            <p className="text-muted-foreground">{openInMcp.skill.note}</p>
            <CodeBlock code={openInMcp.skill.command} label="skill install command" />
          </div>
        </div>
      </div>
    </section>
  );
}
