import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'ruling', label: 'Ruling' },
  { id: 'graph', label: 'Ownership graph' },
  { id: 'owners', label: 'Owners' },
  { id: 'control', label: 'Control paths' },
  { id: 'loops', label: 'Loops' },
  { id: 'one-away', label: 'One designation away' },
  { id: 'run-cypher', label: 'Cypher console' },
] as const;

function useSections() {
  const [present, setPresent] = useState<string[]>(SECTIONS.map((section) => section.id));
  const [active, setActive] = useState<string>('ruling');
  useEffect(() => {
    const found = SECTIONS.filter((section) => document.getElementById(section.id));
    setPresent(found.map((section) => section.id));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: '-110px 0px -60% 0px' },
    );
    for (const section of found) {
      const node = document.getElementById(section.id);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, []);
  return { sections: SECTIONS.filter((section) => present.includes(section.id)), active };
}

export function SectionList() {
  const { sections, active } = useSections();
  return (
    <nav aria-label="Memo sections" className="hidden lg:sticky lg:top-24 lg:mt-8 lg:block">
      <p className="mb-2 text-sm font-medium">On this page</p>
      <ul className="space-y-0.5">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? 'location' : undefined}
              className={cn(
                'flex min-h-11 items-center rounded-md px-3 text-sm transition-colors',
                active === section.id ? 'bg-accent font-semibold text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SectionSelect() {
  const { sections, active } = useSections();
  return (
    <div className="sticky top-16 z-20 -mx-4 border-b border-border bg-background/80 px-4 py-2 backdrop-blur-md lg:hidden">
      <label htmlFor="section-select" className="sr-only">Jump to a section</label>
      <select
        id="section-select"
        value={active}
        onChange={(event) => document.getElementById(event.target.value)?.scrollIntoView()}
        className="h-11 w-full rounded-lg border border-input bg-card px-3 text-sm"
      >
        {sections.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}
      </select>
    </div>
  );
}
