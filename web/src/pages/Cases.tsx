import { Link, useParams } from 'react-router-dom';
import { ChainSteps } from '@/components/ChainSteps';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { CONTAINER } from '@/components/Section';
import { Seo } from '@/components/Seo';
import { Cite } from '@/components/SourceLine';
import { Stamp } from '@/components/Pill';
import { buttonVariants } from '@/components/ui/button';
import { caseBySlug, caseMeta, caseStudies, type CaseStudy } from '@/content/cases';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import NotFound from './NotFound';

function CaseList() {
  return (
    <>
      <Seo route={ROUTES.cases} />
      <PageHeader title="Six cases from the register">
        Each is a real company in the register snapshot, with the memo that found it. Every number on these pages is read from a results file in the repository.
      </PageHeader>
      <div className={cn(CONTAINER, 'py-12 sm:py-16')}>
        <ol className="divide-y divide-border border-t border-foreground border-b border-b-border">
          {caseStudies.map((study) => (
            <li key={study.slug}>
              <Link to={`/cases/${study.slug}`} className="group grid gap-x-10 gap-y-1 py-6 sm:grid-cols-[11rem_1fr_auto] sm:items-baseline">
                <span className="text-sm text-muted-foreground">{study.topic}</span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-[-0.012em] group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{study.title}</h2>
                  <p className="mt-1 max-w-[64ch] text-muted-foreground">{study.summary}</p>
                </div>
                <span className="num hidden text-sm text-muted-foreground sm:block">{study.subject.id}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function CaseChainPanel({ study }: { study: CaseStudy }) {
  if (!study.chain.path.length) return null;
  const listed = new Set(study.chain.listed);
  return (
    <figure className="rounded-md border border-border bg-card">
      <div className="border-b border-foreground px-5 py-3">
        <p className="text-sm font-bold">{study.chain.closesLoop ? 'The loop' : 'The chain'}</p>
      </div>
      <div className="p-5">
        <ChainSteps
          path={study.chain.path}
          lo={study.chain.lo}
          hi={study.chain.hi}
          tagsOf={(name) => (listed.has(name) ? [study.chain.listedOn ?? ''] : [])}
          firstIsPerson={study.chain.firstIsPerson}
          lastLabel={study.chain.closesLoop ? 'back to the start' : 'the company screened'}
        />
        {study.chainCaption ? <figcaption className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">{study.chainCaption}</figcaption> : null}
      </div>
      {study.rulings.length ? (
        <dl className="grid grid-cols-3 border-t border-border">
          {study.rulings.map((ruling) => (
            <div key={ruling.regime} className="border-r border-border px-4 py-3 last:border-r-0">
              <dt className="text-xs text-muted-foreground">{ruling.regime}</dt>
              <dd className="mt-1"><Stamp tone={ruling.tone === 'blocked' ? 'blocked' : ruling.tone === 'clear' ? 'clear' : 'neutral'} className="text-xs leading-tight py-0.5">{ruling.word}</Stamp></dd>
            </div>
          ))}
        </dl>
      ) : null}
    </figure>
  );
}

function CaseDetail({ study }: { study: CaseStudy }) {
  const index = caseStudies.indexOf(study);
  const next = caseStudies[(index + 1) % caseStudies.length];
  return (
    <>
      <Seo route={caseMeta(study.slug)} />
      <PageHeader crumb={<Link to="/cases" className="link inline-flex min-h-11 items-center text-muted-foreground">All cases</Link>} title={study.title}>
        {study.summary}
      </PageHeader>
      <div className={cn(CONTAINER, 'grid gap-12 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16')}>
        <article className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {study.subject.idLabel} <span className="num font-semibold text-foreground">{study.subject.id}</span>
          </p>
          <div className="mt-4 max-w-[66ch] space-y-5 text-lg leading-relaxed">
            {study.body.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to={study.memo.to} className={cn(buttonVariants({ size: 'lg' }), 'h-11 px-5')}>{study.memo.label}</Link>
          </div>
          <div className="mt-10 max-w-[64ch]">
            <p className="mb-2 text-sm text-muted-foreground">Or run it on the store from the repository</p>
            <CodeBlock code={study.command} label="command" />
          </div>
        </article>
        <aside className="min-w-0 space-y-6">
          <CaseChainPanel study={study} />
          <dl className="divide-y divide-border border-t border-foreground">
            {study.facts.map((fact) => (
              <div key={fact.label} className="py-4">
                <dd className="num text-2xl font-bold tracking-[-0.02em]">{fact.value}</dd>
                <dt className="mt-1 text-sm">{fact.label}</dt>
                <dd><Cite file={fact.file} /></dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      {next && next !== study ? (
        <div className="border-t border-border">
          <div className={cn(CONTAINER, 'py-10')}>
            <p className="text-sm text-muted-foreground">Next case</p>
            <Link to={`/cases/${next.slug}`} className="link mt-1 inline-flex min-h-11 items-center text-xl font-bold tracking-[-0.012em]">{next.title}</Link>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function Cases() {
  const { slug } = useParams();
  if (!slug) return <CaseList />;
  const study = caseBySlug(slug);
  return study ? <CaseDetail study={study} /> : <NotFound />;
}

