import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tryItThreeWays } from '@/content';
import { CodeBlock } from './CodeBlock';

export function TryItTabs() {
  const first = tryItThreeWays[0];
  if (!first) return null;
  return (
    <Tabs defaultValue={first.id}>
      <TabsList variant="line" className="h-auto w-full flex-wrap justify-start gap-x-6 border-b border-rule p-0">
        {tryItThreeWays.map((way) => (
          <TabsTrigger key={way.id} value={way.id} className="h-11 flex-none px-0 text-sm">{way.title}</TabsTrigger>
        ))}
      </TabsList>
      {tryItThreeWays.map((way) => (
        <TabsContent key={way.id} value={way.id} className="pt-6">
          <p className="prose-measure text-base text-ink-soft">{way.summary}</p>
          <ol className="mt-6 divide-y divide-rule border-y border-rule">
            {way.steps.map((step, index) => (
              <li key={step.text} className="grid gap-2 py-4 sm:grid-cols-[3rem_1fr]">
                <span className="num font-mono text-sm text-ink-soft">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0 space-y-2">
                  <p>{step.text}</p>
                  {step.command ? <CodeBlock code={step.command} label={way.title} /> : null}
                </div>
              </li>
            ))}
          </ol>
        </TabsContent>
      ))}
    </Tabs>
  );
}
