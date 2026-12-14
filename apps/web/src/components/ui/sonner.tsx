'use client';

import { useTheme } from 'next-themes';
import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

// Toasts: bottom-center, auto-dismiss in 4s (DESIGN.md States). Fire them with `toast()` from 'sonner'.
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      position="bottom-center"
      duration={4000}
      // Inverted bar as in the design: ink background, page-colored text.
      toastOptions={{
        classNames: {
          toast:
            '!rounded-(--radius-button) !border-0 !bg-(--text-primary) !px-[18px] !py-3 !text-[14px] !text-(--background) !shadow-high',
          actionButton:
            '!bg-transparent !p-0 !text-[14px] !font-semibold !text-(--background) !underline pointer-coarse:!min-h-11 pointer-coarse:!min-w-11',
        },
      }}
      style={{ fontFamily: 'var(--font-ui)' } as CSSProperties}
      {...props}
    />
  );
}
