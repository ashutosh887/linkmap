import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tryItThreeWays } from '@/content';
import { CodeBlock } from './CodeBlock';

export function TryItTabs() {
  const first = tryItThreeWays[0];
  if (!first) return null;
  return (
    <Tabs defaultValue={first.id}>
      <TabsList className="h-auto w-full flex-wrap justify-start">
        {tryItThreeWays.map((way) => (
          <TabsTrigger key={way.id} value={way.id} className="h-11 flex-1 px-4 text-sm sm:flex-none">{way.title}</TabsTrigger>
        ))}
      </TabsList>
      {tryItThreeWays.map((way) => (
        <TabsContent key={way.id} value={way.id} className="pt-6">
          <p className="prose-measure text-base text-muted-foreground">{way.summary}</p>
          <ol className="mt-6 space-y-5">
            {way.steps.map((step, index) => (
              <li key={step.text} className="grid gap-2 sm:grid-cols-[2rem_1fr]">
                <span className="num flex size-6 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">{index + 1}</span>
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
