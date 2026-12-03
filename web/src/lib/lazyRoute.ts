import { lazy, type ComponentType } from 'react';

const reloadKey = 'linkmap:chunk-reload';

const reloadedPath = (): string | null => {
  try {
    return sessionStorage.getItem(reloadKey);
  } catch {
    return location.pathname;
  }
};

const rememberReload = (path: string | null): boolean => {
  try {
    if (path == null) sessionStorage.removeItem(reloadKey);
    else sessionStorage.setItem(reloadKey, path);
    return true;
  } catch {
    return false;
  }
};

export function lazyRoute<T extends ComponentType<unknown>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const loaded = await load();
      rememberReload(null);
      return loaded;
    } catch (error) {
      if (reloadedPath() !== location.pathname && rememberReload(location.pathname)) {
        location.reload();
        return new Promise<never>(() => undefined);
      }
      throw error;
    }
  });
}
