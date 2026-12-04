import { site } from '@/content';
import { cn } from '@/lib/utils';

export const repoFile = (path: string) => `${site.repoUrl}/blob/main/${path}`;

const shortName = (path: string) => path.replace(/^results\//, '').replace(/^scripts\//, '');

export function Cite({ file, label = 'Source', className }: { file: string; label?: string; className?: string }) {
  return (
    <span className={cn('text-sm leading-7 text-muted-foreground', className)}>
      {label}{' '}
      <a href={repoFile(file)} title={file} className="link text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground">{shortName(file)}</a>
    </span>
  );
}

export function SourceLine({ script, file }: { script: string; file: string }) {
  return (
    <ul className="flex flex-col">
      <li><Cite file={file} label="Output" /></li>
      <li><Cite file={script} label="Script" /></li>
    </ul>
  );
}
