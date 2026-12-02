import { useEffect } from 'react';
import { applyHead } from '@/lib/head';
import type { RouteMeta } from '@/lib/routes';

export function Seo({ route }: { route: RouteMeta }) {
  const { path, title, description } = route;
  useEffect(() => {
    applyHead({ path, title, description });
  }, [path, title, description]);
  return null;
}
