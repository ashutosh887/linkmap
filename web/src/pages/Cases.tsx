import { Link, useParams } from 'react-router-dom';
import { ChainSteps } from '@/components/ChainSteps';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { CONTAINER } from '@/components/Section';
import { Seo } from '@/components/Seo';
import { Cite } from '@/components/SourceLine';
import { Stamp } from '@/components/Pill';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowRightIcon } from 'lucide-react';
import { caseBySlug, caseMeta, caseStudies, type CaseStudy } from '@/content/cases';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import NotFound from './NotFound';

function CaseList() {
  return (
    <>
      <Seo route={ROUTES.cases} />
      <PageHeader title="Cases from the register">
        In each of these {caseStudies.length} real companies, following the ownership chain changes the sanctions answer. Each case opens the memo that found it.
      </PageHeader>
      <div className={cn(CONTAINER, 'pt-12 pb-16 sm:pt-16 sm:pb-24')}>
        <ol className="grid gap-4 md:grid-cols-2">
          {caseStudies.map((study) => (
            <li key={study.slug} className="min-w-0">
              <Link to={`/cases/${study.slug}`} className="group block h-full rounded-xl border bg-card p-6 transition-colors hover:bg-muted/40">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="secondary" className="h-6 px-2.5">{study.topic}</Badge>
                  <span className="num text-xs text-muted-foreground">{study.subject.idLabel} {study.subject.id}</span>
                </span>
                <h2 className="mt-4 text-lg font-semibold tracking-tight group-hover:underline group-hover:underline-offset-4">{study.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{study.summary}</p>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function CaseChain({ study }: { study: CaseStudy }) {
  if (!study.chain.path.length) return null;
  const listed = new Set(study.chain.listed);
  return (
    <figure className="rounded-xl border p-5">
      <figcaption className="text-sm font-medium text-muted-foreground">{study.chain.closesLoop ? 'The loop' : 'The chain'}</figcaption>
      <ChainSteps
        className="pt-4"
        path={study.chain.path}
        lo={study.chain.lo}
        hi={study.chain.hi}
        tagsOf={(name) => (listed.has(name) ? [study.chain.listedOn ?? ''] : [])}
        firstIsPerson={study.chain.firstIsPerson}
        lastLabel={study.chain.closesLoop ? 'back to the start' : 'the company screened'}
      />
      {study.chainCaption ? <p className="mt-3 text-sm text-muted-foreground">{study.chainCaption}</p> : null}
    </figure>
  );
}

function CaseRulings({ study }: { study: CaseStudy }) {
  if (!study.rulings.length) return null;
  return (
    <dl className="divide-y rounded-xl border *:px-4 sm:*:px-5" aria-label="Rulings">
      {study.rulings.map((ruling) => (
        <div key={ruling.regime} className="flex min-h-12 items-center justify-between gap-4 py-2.5">
          <dt className="text-sm font-semibold">{ruling.regime}</dt>
          <dd><Stamp tone={ruling.tone === 'blocked' ? 'blocked' : ruling.tone === 'clear' ? 'clear' : 'neutral'}>{ruling.word}</Stamp></dd>
        </div>
      ))}
    </dl>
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
      <div className={cn(CONTAINER, 'grid gap-12 pt-12 pb-12 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-16')}>
        <article className="min-w-0 space-y-8">
          <p className="text-sm text-muted-foreground">
            {study.subject.idLabel} <span className="num font-semibold text-foreground">{study.subject.id}</span>
          </p>
          {study.chain.path.length || study.rulings.length ? (
            <div className="grid max-w-[44rem] gap-8 md:grid-cols-[minmax(0,1fr)_14rem]">
              <CaseChain study={study} />
              <CaseRulings study={study} />
            </div>
          ) : null}
          <div className="max-w-[66ch] space-y-5 text-lg leading-relaxed">
            {study.body.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
          </div>
          <Link to={study.memo.to} className={buttonVariants()}>{study.memo.label}</Link>
          <div className="max-w-[64ch]">
            <p className="mb-2 text-sm text-muted-foreground">Or run it on the store from the repository</p>
            <CodeBlock code={study.command} label="command" />
          </div>
        </article>
        <aside className="min-w-0" aria-label="Numbers in this case">
          <dl className="divide-y rounded-xl border">
            {study.facts.map((fact) => (
              <div key={fact.label} className="p-5">
                <dd className="num text-2xl font-semibold tracking-tight">{fact.value}</dd>
                <dt className="mt-1 text-sm">{fact.label}</dt>
                <dd><Cite file={fact.file} /></dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      {next && next !== study ? (
        <div className={cn(CONTAINER, 'pb-16 sm:pb-24')}>
          <Link to={`/cases/${next.slug}`} className="group flex items-center justify-between gap-6 rounded-xl border bg-muted/30 p-6 transition-colors hover:bg-muted/60">
            <span>
              <span className="block text-sm text-muted-foreground">Next case</span>
              <span className="mt-1 block text-lg font-semibold tracking-tight group-hover:underline group-hover:underline-offset-4">{next.title}</span>
            </span>
            <ArrowRightIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          </Link>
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
