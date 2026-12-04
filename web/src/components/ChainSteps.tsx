import { formatCompanyName } from '@/lib/companyName';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';

interface ChainStepsProps {
  path: string[];
  lo: number[];
  hi: number[];
  tagsOf?: (name: string) => string[];
  firstIsPerson?: boolean;
  lastLabel?: string;
  product?: { lo: number; hi: number } | null;
  className?: string;
}

const linkText = (lo: number | undefined, hi: number | undefined) => (lo == null || Number.isNaN(lo) ? null : band(lo, hi ?? lo));

export function ChainSteps({ path, lo, hi, tagsOf, firstIsPerson = false, lastLabel, product, className }: ChainStepsProps) {
  const last = path.length - 1;
  const firstListed = path.findIndex((name) => (tagsOf?.(name) ?? []).length > 0);
  const marked = (index: number) => firstListed >= 0 && firstListed < last && index >= firstListed;
  return (
    <div className={cn('min-w-0', className)}>
      <ol aria-label={path.map(formatCompanyName).join(', owns ')}>
        {path.map((name, index) => {
          const tags = tagsOf?.(name) ?? [];
          const isEnd = index === 0 || index === last;
          const stake = linkText(lo[index], hi[index]);
          return (
            <li key={`${name}-${index}`} className="relative pl-6" data-marked={marked(index) || undefined}>
              {marked(index) ? <span aria-hidden="true" className={cn('absolute -left-[1px] w-[13px] bg-danger/15', index === firstListed ? 'top-[12px] bottom-0' : index === last ? 'top-0 h-[13px]' : 'inset-y-0')} /> : null}
              {index < last ? <span aria-hidden="true" className="absolute top-3 bottom-0 left-[5px] w-px bg-foreground/25" /> : null}
              {index > 0 ? <span aria-hidden="true" className="absolute top-0 left-[5px] h-3 w-px bg-foreground/25" /> : null}
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-[7px] left-0 z-10 size-[11px] border-2',
                  index === 0 && firstIsPerson ? 'rounded-full' : 'rounded-[2px]',
                  tags.length ? 'border-danger bg-card' : index === last ? 'border-foreground bg-foreground' : 'border-foreground/60 bg-card',
                )}
              />
              <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] leading-6">
                <span className={cn('min-w-0 break-words', isEnd && 'font-semibold')}>{formatCompanyName(name)}</span>
                {tags.length ? <span className="text-xs font-semibold text-danger">{tags.join(', ')} match</span> : null}
                {index === last && lastLabel ? <span className="text-sm text-muted-foreground">{lastLabel}</span> : null}
              </p>
              {index < last ? (
                <p className="num pt-0.5 pb-2.5 text-sm text-muted-foreground">
                  {stake ? <>holds <span className="font-medium text-foreground">{stake}</span> of</> : 'consolidates, no percentage given'}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {product && path.length > 2 ? (
        <p className="num mt-2 pl-6 text-sm text-muted-foreground">
          {lo.map((value, index) => band(value, hi[index] ?? value)).join(' × ')} = <span className="font-semibold text-foreground">{band(product.lo, product.hi)}</span>
        </p>
      ) : null}
    </div>
  );
}
