import { site } from '@/content';

export const repoFile = (path: string) => `${site.repoUrl}/blob/main/${path}`;

const linkClass = 'inline-flex min-h-11 items-center font-mono text-foreground [overflow-wrap:anywhere] underline-offset-2 hover:underline';

export function SourceLine({ script, file }: { script: string; file: string }) {
  return (
    <div className="text-xs text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-2">Script <a href={repoFile(script)} className={linkClass}>{script}</a></p>
      <p className="flex flex-wrap items-center gap-x-2">Output <a href={repoFile(file)} className={linkClass}>{file}</a></p>
    </div>
  );
}
