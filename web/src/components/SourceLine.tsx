import { site } from '@/content';

export const repoFile = (path: string) => `${site.repoUrl}/blob/main/${path}`;

export function SourceLine({ script, file }: { script: string; file: string }) {
  return (
    <p className="text-xs text-ink-soft">
      Script <a href={repoFile(script)} className="font-mono text-teal underline underline-offset-2">{script}</a>
      , output <a href={repoFile(file)} className="font-mono text-teal underline underline-offset-2">{file}</a>
    </p>
  );
}
