import { useCallback, useEffect, useState } from 'react';

export function usePanelRoute<T extends string>(
  validRoutes: readonly T[],
  defaultRoute: T
): [T, (next: T) => void] {
  const resolveFromLocation = useCallback((): T => {
    if (typeof window === 'undefined') return defaultRoute;
    const raw = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
    return (validRoutes as readonly string[]).includes(raw) ? (raw as T) : defaultRoute;
  }, [defaultRoute, validRoutes]);

  const [route, setRoute] = useState<T>(() => resolveFromLocation());

  useEffect(() => {
    const syncPath = () => setRoute(resolveFromLocation());
    window.addEventListener('popstate', syncPath);
    if (typeof window !== 'undefined') {
      const currentSlug = window.location.pathname.replace(/^\/+|\/+$/g, '');
      if (!(validRoutes as readonly string[]).includes(currentSlug)) {
        window.history.replaceState(null, '', `/${defaultRoute}${window.location.search}`);
      }
    }
    return () => window.removeEventListener('popstate', syncPath);
  }, [defaultRoute, resolveFromLocation, validRoutes]);

  const navigate = useCallback((next: T) => {
    setRoute(next);
    if (typeof window !== 'undefined' && window.location.pathname !== `/${next}`) {
      window.history.pushState(null, '', `/${next}`);
    }
  }, []);

  return [route, navigate];
}
