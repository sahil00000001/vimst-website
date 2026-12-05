'use client';

import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Fades each page in. Keyed on the pathname so each navigation mounts a fresh
 * subtree and the fade plays again; kept short so it never delays reading the
 * new page.
 *
 * A CSS animation (`mg-enter`, globals.css), not framer-motion: framer could
 * only start once the site's scripts had run, so on first load the server's
 * HTML arrived with the whole page at opacity 0 and stayed that way for two to
 * three seconds on a phone. This starts with the first paint.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div
      key={pathname}
      className="mg-enter"
      style={{ '--enter-y': '8px', '--enter-duration': '0.45s' } as CSSProperties}
    >
      {children}
    </div>
  );
}
