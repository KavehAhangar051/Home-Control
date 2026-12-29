/**
 * Framework-agnostic lazy icon registry with O(1) Map/Set lookup, cached resolved
 * promises, in-flight deduplication, and subscription notifications for `useSyncExternalStore`.
 */
export type IconLoader<T> = () => Promise<T>;

export interface LazyIconRegistry<T> {
  hasIcon: (name?: string) => boolean;
  getResolved: (name: string) => T | null;
  getFallback: () => T;
  loadIcon: (name: string) => Promise<T>;
  preloadIcons: (names: readonly string[]) => void;
  subscribe: (listener: () => void) => () => void;
  getAvailableNames: () => string[];
}

export function createLazyIconRegistry<T>(
  staticIcons: Record<string, T>,
  loaders: Record<string, IconLoader<T>>,
  fallbackKey: string,
): LazyIconRegistry<T> {
  const fallback = staticIcons[fallbackKey]!;
  const fallbackPromise = Promise.resolve(fallback);
  const resolved = new Map<string, T>();
  const resolvedPromises = new Map<string, Promise<T>>();
  const loaderMap = new Map<string, IconLoader<T>>();
  const knownNames = new Set<string>();
  const availableNames: string[] = [];

  for (const key in staticIcons) {
    if (Object.hasOwn(staticIcons, key)) {
      const icon = staticIcons[key]!;
      resolved.set(key, icon);
      knownNames.add(key);
      availableNames.push(key);
    }
  }

  for (const key in loaders) {
    if (Object.hasOwn(loaders, key)) {
      const loader = loaders[key];
      if (!loader) continue;
      loaderMap.set(key, loader);

      if (!knownNames.has(key)) {
        knownNames.add(key);
        availableNames.push(key);
      }
    }
  }

  const inFlight = new Map<string, Promise<T>>();
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const hasIcon = (name?: string): boolean => (name ? knownNames.has(name) : false);

  const getResolved = (name: string): T | null => resolved.get(name) ?? null;

  const getFallback = (): T => fallback;

  const loadIcon = (name: string): Promise<T> => {
    const cachedPromise = resolvedPromises.get(name);

    if (cachedPromise !== undefined) {
      return cachedPromise;
    }

    const cached = resolved.get(name);

    if (cached !== undefined) {
      const nextPromise = Promise.resolve(cached);
      resolvedPromises.set(name, nextPromise);

      return nextPromise;
    }

    const loader = loaderMap.get(name);

    if (loader === undefined) {
      return fallbackPromise;
    }

    const existingPromise = inFlight.get(name);

    if (existingPromise !== undefined) {
      return existingPromise;
    }

    const promise = loader()
      .then((icon) => {
        resolved.set(name, icon);
        resolvedPromises.set(name, Promise.resolve(icon));
        notify();

        return icon;
      })
      .catch(() => {
        resolved.set(name, fallback);
        resolvedPromises.set(name, fallbackPromise);
        notify();

        return fallback;
      })
      .finally(() => {
        inFlight.delete(name);
      });

    inFlight.set(name, promise);

    return promise;
  };

  const preloadIcons = (names: readonly string[]) => {
    for (let i = 0; i < names.length; i++) {
      const name = names[i];

      if (name && loaderMap.has(name) && !resolved.has(name) && !inFlight.has(name)) {
        void loadIcon(name);
      }
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  };

  const getAvailableNames = () => availableNames;

  return {
    hasIcon,
    getResolved,
    getFallback,
    loadIcon,
    preloadIcons,
    subscribe,
    getAvailableNames,
  };
}
