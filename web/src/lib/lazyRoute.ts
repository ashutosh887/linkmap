import { lazy, type ComponentType } from 'react';

const reloadKey = 'linkmap:chunk-reload';

export function lazyRoute<T extends ComponentType<unknown>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const loaded = await load();
      sessionStorage.removeItem(reloadKey);
      return loaded;
    } catch (error) {
      if (sessionStorage.getItem(reloadKey) !== location.pathname) {
        sessionStorage.setItem(reloadKey, location.pathname);
        location.reload();
        return new Promise<never>(() => undefined);
      }
      throw error;
    }
  });
}
