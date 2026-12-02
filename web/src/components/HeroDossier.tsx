import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { Stamp } from '@/components/Stamp';
import { heroCase } from '@/content/hero-case';

export function HeroDossier() {
  const [owner, holding] = heroCase.chain;
  const links = [owner, holding];
  return (
    <figure>
      <div className="rounded-md border border-rule bg-sheet">
        <div className="flex items-baseline justify-between gap-4 border-b border-rule px-6 py-4">
          <p className="eyebrow">Screening memo</p>
          <p className="num font-mono text-[0.8125rem] text-ink-soft">{heroCase.number}</p>
        </div>
        <div className="px-6 pt-6">
          <h2 className="font-heading text-2xl font-medium">{heroCase.name}</h2>
          <ol className="mt-6" aria-label="Ownership chain, owner first">
            {links.map((link, index) => (
              <li key={link.name} className="grid grid-cols-[1.5rem_1fr] gap-x-4">
                <span aria-hidden="true" className="flex flex-col items-center">
                  <span className={`mt-1.5 size-2.5 border ${index === 1 ? 'border-stamp bg-stamp' : 'border-ink bg-sheet'}`} />
                  <span className="w-px flex-1 bg-teal" />
                </span>
                <div className="pb-4">
                  <p className="text-sm font-semibold">{link.name}</p>
                  <p className="text-sm text-ink-soft">{link.kind}, {link.note}</p>
                  <p className="num mt-2 text-sm font-medium text-teal">holds {link.stake} of the next</p>
                </div>
              </li>
            ))}
            <li className="grid grid-cols-[1.5rem_1fr] gap-x-4">
              <span aria-hidden="true" className="flex justify-center"><span className="mt-1.5 size-2.5 bg-teal-deep" /></span>
              <div>
                <p className="text-sm font-semibold">{heroCase.name}</p>
                <p className="num text-sm text-ink-soft">Effective share of the owner: <span className="font-semibold text-ink">{heroCase.effective}</span></p>
              </div>
            </li>
          </ol>
        </div>
        <dl className="mt-6 grid grid-cols-2 divide-x divide-rule border-t border-rule">
          <div className="space-y-2 px-6 py-4">
            <dt className="eyebrow">United States, OFAC</dt>
            <dd><Stamp tone="blocked" size="md" animate>{heroCase.ofac.word}</Stamp></dd>
          </div>
          <div className="space-y-2 px-6 py-4">
            <dt className="eyebrow">United Kingdom, OFSI</dt>
            <dd><Stamp tone="clear" size="md" animate>{heroCase.uk.word}</Stamp></dd>
          </div>
        </dl>
        <div className="border-t border-rule px-6">
          <Link to={`/screen/${heroCase.number}`} className="link inline-flex min-h-11 items-center gap-2 text-sm font-medium">
            Open the full memo <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </div>
      <figcaption className="mt-4 text-sm text-ink-soft">From the 1 December 2026 register. The Willett Hotel is on the OFAC list, so the 50% rule blocks Robinbest. The UK test finds no designated person above 50% or in control.</figcaption>
    </figure>
  );
}
