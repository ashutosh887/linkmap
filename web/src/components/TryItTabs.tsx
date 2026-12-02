import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tryItThreeWays } from '@/content';
import { CodeBlock } from './CodeBlock';

export function TryItTabs() {
  const first = tryItThreeWays[0];
  if (!first) return null;
  return (
    <Tabs defaultValue={first.id}>
      <TabsList variant="line" className="h-auto w-full flex-wrap justify-start gap-x-2 border-b border-rule">
        {tryItThreeWays.map((way) => (
          <TabsTrigger key={way.id} value={way.id} className="h-10 px-4 text-base">{way.title}</TabsTrigger>
        ))}
      </TabsList>
      {tryItThreeWays.map((way) => (
        <TabsContent key={way.id} value={way.id} className="pt-4">
          <p className="font-medium">{way.summary}</p>
          <ol className="mt-4 space-y-4">
            {way.steps.map((step, index) => (
              <li key={step.text} className="grid gap-2 sm:grid-cols-[2rem_1fr]">
                <span className="num flex size-7 items-center justify-center rounded-full border border-teal text-sm font-semibold text-teal">{index + 1}</span>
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
