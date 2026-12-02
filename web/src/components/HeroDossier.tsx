import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { Stamp } from '@/components/Stamp';
import { heroCase } from '@/content/hero-case';

export function HeroDossier() {
  const [owner, holding] = heroCase.chain;
  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-md border border-rule bg-sheet shadow-[6px_6px_0_0_color-mix(in_oklab,var(--teal)_14%,transparent)]">
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5 text-sm">
          <span className="font-medium">Real screening memo</span>
          <span className="num text-ink-soft">{heroCase.number}</span>
        </div>
        <div className="space-y-4 p-4">
          <h2 className="font-heading text-2xl leading-tight font-semibold">{heroCase.name}</h2>
          <ol className="space-y-0 text-sm" aria-label="Ownership chain, owner first">
            {[owner, holding].map((link, index) => (
              <li key={link.name}>
                <div className={`rounded-md border-2 px-3 py-2 ${index === 1 ? 'border-stamp bg-stamp-tint' : 'border-ink-soft bg-sheet'}`}>
                  <p className="font-semibold">{link.name}</p>
                  <p className="text-ink-soft">{link.kind}, {link.note}</p>
                </div>
                <p className="num my-1.5 ml-4 border-l-2 border-teal pl-3 font-semibold text-teal">holds {link.stake} of the next</p>
              </li>
            ))}
            <li>
              <div className="rounded-md border-2 border-teal-deep bg-teal-deep px-3 py-2 text-white">
                <p className="font-semibold">{heroCase.name}</p>
                <p className="num text-[#b4cbc5]">Effective share of the owner: {heroCase.effective}</p>
              </div>
            </li>
          </ol>
          <div className="grid gap-4 border-t border-rule pt-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm text-ink-soft">United States, OFAC</p>
              <Stamp tone="blocked" size="lg" animate>{heroCase.ofac.word}</Stamp>
            </div>
            <div>
              <p className="mb-2 text-sm text-ink-soft">United Kingdom, OFSI</p>
              <Stamp tone="clear" size="lg" animate>{heroCase.uk.word}</Stamp>
            </div>
          </div>
          <Link to={`/screen/${heroCase.number}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal underline underline-offset-4">
            Open the full memo <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-ink-soft">{heroCase.caption}</figcaption>
    </figure>
  );
}
