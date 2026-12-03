import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'ruling', label: 'Ruling' },
  { id: 'graph', label: 'Ownership graph' },
  { id: 'owners', label: 'Owners' },
  { id: 'designation', label: 'Designation date' },
  { id: 'control', label: 'Control paths' },
  { id: 'parents', label: 'Declared parents' },
  { id: 'flags', label: 'Register flags' },
  { id: 'loops', label: 'Loops' },
  { id: 'checked', label: 'Checked, nothing found' },
  { id: 'one-away', label: 'One designation away' },
  { id: 'what-if-memo', label: 'What if' },
  { id: 'cypher', label: 'Cypher' },
  { id: 'run-cypher', label: 'Cypher console' },
  { id: 'badge', label: 'Embed' },
] as const;

function useSections() {
  const [present, setPresent] = useState<string[]>(SECTIONS.map((section) => section.id));
  const [active, setActive] = useState<string>('ruling');
  useEffect(() => {
    const found = SECTIONS.filter((section) => document.querySelector(`section[id="${section.id}"]`));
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
    <nav aria-label="Memo sections" className="hidden lg:block">
      <p className="mb-2 text-sm font-medium">On this page</p>
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? 'location' : undefined}
              className={cn(
                'flex min-h-9 items-center border-l-2 px-3 text-sm transition-colors',
                active === section.id ? 'border-foreground bg-muted font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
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

export function SectionStrip() {
  const { sections, active } = useSections();
  return (
    <nav aria-label="Jump to a section" className="sticky top-16 z-20 -mx-4 w-[calc(100%+2rem)] border-b border-border bg-background/90 backdrop-blur-md lg:hidden">
      <ul className="flex snap-x gap-1 overflow-x-auto px-4 py-1">
        {sections.map((section) => (
          <li key={section.id} className="shrink-0 snap-start">
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? 'location' : undefined}
              className={cn(
                'flex min-h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap',
                active === section.id ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground',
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
