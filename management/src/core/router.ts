import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const RouteBasePathContext = createContext<string>('');

export function RouteBasePathProvider({
  basePath,
  children,
}: {
  basePath: string;
  children: React.ReactNode;
}) {
  const normalized = basePath ? `/${basePath.replace(/^\/+|\/+$/g, '')}` : '';
  return React.createElement(RouteBasePathContext.Provider, { value: normalized }, children);
}

function extractRouteSlug(pathname: string, basePath: string): string {
  const normalizedPath = pathname.replace(/\/+$/g, '') || '/';
  if (basePath && (normalizedPath === basePath || normalizedPath.startsWith(`${basePath}/`))) {
    const rest = normalizedPath.slice(basePath.length);
    return rest.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
  }
  return normalizedPath.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
}

function buildRoutePath(basePath: string, slug: string): string {
  return basePath ? `${basePath}/${slug}` : `/${slug}`;
}

export function usePanelRoute<T extends string>(
  validRoutes: readonly T[],
  defaultRoute: T
): [T, (next: T) => void] {
  const basePath = useContext(RouteBasePathContext);

  const resolveFromLocation = useCallback((): T => {
    if (typeof window === 'undefined') return defaultRoute;
    const raw = extractRouteSlug(window.location.pathname, basePath);
    return (validRoutes as readonly string[]).includes(raw) ? (raw as T) : defaultRoute;
  }, [basePath, defaultRoute, validRoutes]);

  const [route, setRoute] = useState<T>(() => resolveFromLocation());

  useEffect(() => {
    const syncPath = () => setRoute(resolveFromLocation());
    setRoute(resolveFromLocation());
    window.addEventListener('popstate', syncPath);
    if (typeof window !== 'undefined') {
      const targetSlug = resolveFromLocation();
      const expectedPath = buildRoutePath(basePath, targetSlug);
      const currentPath = window.location.pathname.replace(/\/+$/g, '') || '/';
      if (currentPath !== expectedPath) {
        window.history.replaceState(null, '', expectedPath);
      }
    }
    return () => window.removeEventListener('popstate', syncPath);
  }, [basePath, resolveFromLocation]);

  const navigate = useCallback((next: T) => {
    setRoute(next);
    if (typeof window !== 'undefined') {
      const nextPath = buildRoutePath(basePath, next);
      if (window.location.pathname !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
    }
  }, [basePath]);

  return [route, navigate];
}
