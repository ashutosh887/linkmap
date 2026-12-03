import { useEffect } from 'react';
import { applyHead } from '@/lib/head';
import type { RouteMeta } from '@/lib/routes';

export function Seo({ route }: { route: RouteMeta }) {
  const { path, title, description, image } = route;
  useEffect(() => {
    applyHead({ path, title, description, image });
  }, [path, title, description, image]);
  return null;
}
