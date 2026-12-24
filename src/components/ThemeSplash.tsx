import React from 'react';
import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';
import { haptics } from '../lib/haptics';

let activeFallbackOverlay: HTMLDivElement | null = null;

function applyThemeToDOM(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.setAttribute('content', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F17' : '#F2F6FB');
}

export function triggerThemeSplash(
  nextTheme: ThemeMode,
  origin: { x: number; y: number },
  onCommitTheme: (t: ThemeMode) => void
): void {
  haptics.light();
  const x = origin.x;
  const y = origin.y;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (typeof document.startViewTransition === 'function' && !reduced) {
    try {
      const transition = document.startViewTransition(() => {
        applyThemeToDOM(nextTheme);
        onCommitTheme(nextTheme);
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 540,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // Safe ignore if transition interrupted
        });
      return;
    } catch {
      // Fall through to clip-path ink overlay fallback
    }
  }

  // Animated clip-path ink splash fallback
  if (!reduced) {
    if (activeFallbackOverlay) {
      activeFallbackOverlay.remove();
      activeFallbackOverlay = null;
    }
    const overlay = document.createElement('div');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.zIndex = '9999';
    overlay.style.pointerEvents = 'none';
    overlay.style.backgroundColor = nextTheme === 'dark' ? '#0B0F17' : '#F2F6FB';
    overlay.style.clipPath = `circle(0px at ${x}px ${y}px)`;
    document.body.appendChild(overlay);
    activeFallbackOverlay = overlay;

    const anim = overlay.animate(
      [
        { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 0.96 },
        { clipPath: `circle(${endRadius}px at ${x}px ${y}px)`, opacity: 0.92 },
      ],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    window.setTimeout(() => {
      applyThemeToDOM(nextTheme);
      onCommitTheme(nextTheme);
    }, 200);

    anim.finished
      .catch(() => undefined)
      .finally(() => {
        const fade = overlay.animate([{ opacity: 0.9 }, { opacity: 0 }], {
          duration: 160,
          easing: 'ease-out',
          fill: 'forwards',
        });
        fade.finished.finally(() => {
          overlay.remove();
          if (activeFallbackOverlay === overlay) activeFallbackOverlay = null;
        });
      });
    return;
  }

  applyThemeToDOM(nextTheme);
  onCommitTheme(nextTheme);
}

interface ThemeSplashProps {
  theme: ThemeMode;
  onChange: (nextTheme: ThemeMode) => void;
}

export const ThemeSplash: React.FC<ThemeSplashProps> = ({ theme, onChange }) => {
  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const originX = e.clientX || rect.left + rect.width / 2;
    const originY = e.clientY || rect.top + rect.height / 2;
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    triggerThemeSplash(next, { x: originX, y: originY }, onChange);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)] transition-colors active:scale-95"
    >
      <motion.span
        key={theme}
        initial={{ rotate: -45, opacity: 0, scale: 0.65 }}
        animate={{ rotate: 0, opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 460, damping: 24 }}
        className="flex items-center justify-center"
      >
        {theme === 'dark' ? (
          <Sun className="h-[18px] w-[18px] text-amber-300" aria-hidden="true" />
        ) : (
          <Moon className="h-[18px] w-[18px] text-indigo-600" aria-hidden="true" />
        )}
      </motion.span>
    </button>
  );
};
