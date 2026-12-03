import { site } from '@/content';
import { cn } from '@/lib/utils';

export const repoFile = (path: string) => `${site.repoUrl}/blob/main/${path}`;

const shortName = (path: string) => path.replace(/^results\//, '').replace(/^scripts\//, '');

export function Cite({ file, label = 'Source', className }: { file: string; label?: string; className?: string }) {
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1.5 text-sm text-muted-foreground', className)}>
      <span>{label}</span>
      <a href={repoFile(file)} title={file} className="link inline-flex min-h-11 items-center text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground lg:min-h-0">{shortName(file)}</a>
    </span>
  );
}

export function SourceLine({ script, file }: { script: string; file: string }) {
  return (
    <span className="flex flex-col">
      <Cite file={file} label="Output" />
      <Cite file={script} label="Script" />
    </span>
  );
}
