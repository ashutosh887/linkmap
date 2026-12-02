import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { SourceLine } from '@/components/SourceLine';
import { limits, results, site, type ResultGroup } from '@/content';
import { repoFile } from '@/components/SourceLine';

const GROUPS: { id: ResultGroup; title: string; lede: string }[] = [
  { id: 'headline', title: 'What it finds', lede: 'The cases a list lookup misses.' },
  { id: 'coverage', title: 'How far it reaches', lede: 'Coverage of the register and the lists.' },
  { id: 'performance', title: 'How fast it answers', lede: 'Timings on the committed store.' },
  { id: 'parity', title: 'Whether the page agrees with the CLI', lede: 'The browser memo against the command-line memo.' },
];

export default function Results() {
  return (
    <>
      <Seo route={ROUTES.results} />
      <PageHeader title="Results">
        <p>Every number on this site comes from a script in the repository, with its output committed under <code className="font-mono text-[0.9em]">results/</code>. Re-run the script and compare.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6">
        {GROUPS.map((group) => {
          const rows = results.filter((result) => result.group === group.id);
          if (!rows.length) return null;
          return (
            <section key={group.id} aria-labelledby={`${group.id}-title`}>
              <h2 id={`${group.id}-title`} className="font-heading text-3xl font-semibold">{group.title}</h2>
              <p className="mt-1 text-ink-soft">{group.lede}</p>
              <ul className="mt-5 divide-y divide-rule border-y border-rule">
                {rows.map((result) => (
                  <li key={result.id} data-testid="result" className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[13rem_1fr_minmax(0,22rem)]">
                    <p className="num font-heading text-3xl leading-none font-semibold">{result.value}</p>
                    <div>
                      <p className="font-medium">{result.label}</p>
                      <p className="mt-1 text-[0.95rem] text-ink-soft">{result.detail}</p>
                    </div>
                    <div className="break-words"><SourceLine {...result.source} /></div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <section aria-labelledby="limits-title">
          <h2 id="limits-title" className="font-heading text-3xl font-semibold">Limits</h2>
          <p className="mt-1 text-ink-soft">What the numbers above do not show.</p>
          <ul className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2">
            {limits.map((limit) => (
              <li key={limit.title} className="border-l-2 border-review pl-4">
                <h3 className="font-heading text-lg">{limit.title}</h3>
                <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-soft">{limit.body}</p>
                {limit.source ? <a href={repoFile(limit.source)} className="mt-1 inline-block font-mono text-xs text-teal underline underline-offset-2">{limit.source}</a> : null}
              </li>
            ))}
          </ul>
        </section>
        <p className="max-w-prose text-sm text-ink-soft">
          {site.disclaimer} Person-to-list matches are leads, never identities. See <Link to="/how-it-works" className="text-teal underline underline-offset-4">how it works</Link>.
        </p>
      </div>
    </>
  );
}
