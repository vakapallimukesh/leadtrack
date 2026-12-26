import { useCallback, useEffect, useState } from 'react';

export interface NavigateOptions {
  readonly replace?: boolean;
}

function normalizePath(path: string): string {
  if (!path || path === '/') return '/';
  const cleaned = path.replace(/\/+$/, '');
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function useRouter() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window === 'undefined'
      ? '/login'
      : normalizePath(window.location.pathname)
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback(
    (to: string, options?: NavigateOptions) => {
      const target = normalizePath(to);
      if (target === window.location.pathname && !options?.replace) {
        setPathname(target);
        return;
      }

      if (options?.replace) {
        window.history.replaceState(null, '', target);
      } else {
        window.history.pushState(null, '', target);
      }
      setPathname(target);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  return { pathname, navigate };
}
