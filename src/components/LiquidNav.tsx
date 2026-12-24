import React, { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Bookmark, Home, Settings } from 'lucide-react';
import type { NavStyle, NavTab } from '../types';
import { haptics } from '../lib/haptics';

interface NavItemDef {
  id: NavTab;
  label: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'stats', label: 'Stats', Icon: BarChart3 },
  { id: 'saved', label: 'Saved', Icon: Bookmark },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

interface LiquidNavProps {
  activeTab: NavTab;
  navStyle: NavStyle;
  onChange: (tab: NavTab) => void;
  savedCount?: number;
}

export const LiquidNav: React.FC<LiquidNavProps> = ({
  activeTab,
  navStyle,
  onChange,
  savedCount = 0,
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState(360);
  const activeIdx = Math.max(0, NAV_ITEMS.findIndex((i) => i.id === activeTab));

  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w >= 200) setBarWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [navStyle]);

  const handleSelect = (tab: NavTab) => {
    if (tab !== activeTab) haptics.tick();
    onChange(tab);
  };

  // Use px-0 in liquid-notch so every button center is strictly ((idx + 0.5) / 4) * barWidth
  const cellWidth = barWidth / NAV_ITEMS.length;
  const notchCenterX = (activeIdx + 0.5) * cellWidth;
  const barHeight = 66;
  const cornerR = 16;
  const notchHalf = 30;
  const notchDepth = 28;
  const orbSize = 46;
  const ActiveIcon = NAV_ITEMS[activeIdx].Icon;

  const buildNotchPath = (cx: number, w: number, h: number) => {
    const minL = cornerR;
    const maxR = w - cornerR;
    const l = Math.max(minL, cx - notchHalf);
    const r = Math.min(maxR, cx + notchHalf);
    const leftCtrl1 = l + (cx - l) * 0.42;
    const leftCtrl2 = cx - (cx - l) * 0.55;
    const rightCtrl1 = cx + (r - cx) * 0.55;
    const rightCtrl2 = r - (r - cx) * 0.42;
    return [
      `M ${cornerR} 0`,
      `L ${l.toFixed(1)} 0`,
      `C ${leftCtrl1.toFixed(1)} 0, ${leftCtrl2.toFixed(1)} ${notchDepth}, ${cx.toFixed(1)} ${notchDepth}`,
      `C ${rightCtrl1.toFixed(1)} ${notchDepth}, ${rightCtrl2.toFixed(1)} 0, ${r.toFixed(1)} 0`,
      `L ${w - cornerR} 0`,
      `Q ${w} 0 ${w} ${cornerR}`,
      `L ${w} ${h - cornerR}`,
      `Q ${w} ${h} ${w - cornerR} ${h}`,
      `L ${cornerR} ${h}`,
      `Q 0 ${h} 0 ${h - cornerR}`,
      `L 0 ${cornerR}`,
      `Q 0 0 ${cornerR} 0`,
      'Z',
    ].join(' ');
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3"
      style={{ paddingBottom: 'max(10px, var(--safe-bottom))' }}
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto relative w-full max-w-[436px]"
      >
        <div
          ref={barRef}
          className={`relative h-[66px] w-full ${
            navStyle === 'liquid-notch'
              ? ''
              : 'rounded-[26px] border border-[var(--glass-border-strong)] bg-[var(--dock-bg)] backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.42),inset_0_1px_0_var(--glass-highlight)]'
          }`}
        >
          {/* Curved SVG Dock Background for Liquid Notch mode */}
          {navStyle === 'liquid-notch' && (
            <>
              <svg
                width={barWidth}
                height={barHeight}
                viewBox={`0 0 ${barWidth} ${barHeight}`}
                className="pointer-events-none absolute inset-0 block w-full h-full overflow-visible drop-shadow-[0_10px_28px_rgba(0,0,0,0.32)]"
                aria-hidden="true"
              >
                <motion.path
                  initial={false}
                  animate={{ d: buildNotchPath(notchCenterX, barWidth, barHeight) }}
                  transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.65 }}
                  fill="var(--dock-solid)"
                  stroke="var(--glass-border-strong)"
                  strokeWidth="1.25"
                />
              </svg>

              {/* Floating orb cradling the active icon directly inside for exact centering */}
              <motion.div
                aria-hidden="true"
                initial={false}
                animate={{ x: notchCenterX - orbSize / 2 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.65 }}
                style={{ width: orbSize, height: orbSize }}
                className="pointer-events-none absolute -top-[21px] left-0 z-20 flex items-center justify-center rounded-full bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950 shadow-[0_8px_22px_rgba(6,182,212,0.48),inset_0_1px_0_rgba(255,255,255,0.55)] border border-white/30"
              >
                <ActiveIcon aria-hidden={true} className="h-[20px] w-[20px] stroke-[2.3]" />
              </motion.div>
            </>
          )}

          {/* Sliding Glass Lens indicator */}
          {navStyle === 'glass-lens' && (
            <motion.div
              aria-hidden="true"
              initial={false}
              animate={{ x: `${activeIdx * 100}%` }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="pointer-events-none absolute inset-y-2 left-2 rounded-2xl border border-[var(--glass-border-strong)] bg-gradient-to-b from-white/18 to-white/5 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_22px_rgba(6,182,212,0.2)] backdrop-blur-xl"
              style={{ width: `calc((100% - 16px) / ${NAV_ITEMS.length})` }}
            />
          )}

          {/* Nav Buttons */}
          <div
            className={`relative z-10 grid h-full grid-cols-4 items-center ${
              navStyle === 'liquid-notch' ? 'px-0' : 'px-2'
            }`}
          >
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const isActive = id === activeTab;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelect(id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={label}
                  className="relative flex h-full flex-col items-center justify-center rounded-2xl min-h-[48px] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] focus-visible:outline-offset-[-4px]"
                >
                  {/* Mode 1: Name Pill (Default) */}
                  {navStyle === 'name-pill' && (
                    <span className="relative flex items-center justify-center">
                      {isActive && (
                        <motion.span
                          layoutId="liquid-nav-name-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                          className="absolute inset-0 -mx-3 -my-2 rounded-full border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_18px_rgba(6,182,212,0.22)]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1.5 px-1">
                        <Icon
                          aria-hidden={true}
                          className={`h-[19px] w-[19px] transition-colors ${
                            isActive ? 'text-[var(--accent-today)]' : 'text-[var(--text-secondary)]'
                          }`}
                        />
                        {isActive && (
                          <motion.span
                            initial={{ opacity: 0, width: 0 }}
                            animate={{ opacity: 1, width: 'auto' }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden whitespace-nowrap text-xs font-semibold text-[var(--text-primary)]"
                          >
                            {label}
                          </motion.span>
                        )}
                      </span>
                    </span>
                  )}

                  {/* Mode 2: Glass Lens */}
                  {navStyle === 'glass-lens' && (
                    <span className="flex flex-col items-center gap-0.5">
                      <Icon
                        aria-hidden={true}
                        className={`h-[19px] w-[19px] transition-transform duration-200 ${
                          isActive
                            ? 'text-[var(--accent-today)] scale-110'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      />
                      <span
                        className={`text-[10px] font-medium transition-colors ${
                          isActive ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {label}
                      </span>
                    </span>
                  )}

                  {/* Mode 3: Hop */}
                  {navStyle === 'hop' && (
                    <span className="flex flex-col items-center justify-center">
                      <motion.span
                        animate={{
                          y: isActive ? -12 : 0,
                          scale: isActive ? 1.12 : 1,
                        }}
                        transition={{ type: 'spring', stiffness: 460, damping: 18, mass: 0.7 }}
                        className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                          isActive
                            ? 'bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950 shadow-[0_8px_18px_rgba(6,182,212,0.42)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <Icon aria-hidden={true} className="h-[18px] w-[18px]" />
                      </motion.span>
                      <span
                        className={`-mt-1 text-[10px] font-medium transition-opacity ${
                          isActive ? 'opacity-100 text-[var(--text-primary)] font-semibold' : 'opacity-65 text-[var(--text-muted)]'
                        }`}
                      >
                        {label}
                      </span>
                    </span>
                  )}

                  {/* Mode 4: Liquid Notch (active icon renders inside orb above) */}
                  {navStyle === 'liquid-notch' && (
                    <span className="flex h-full w-full flex-col items-center justify-end pb-2.5">
                      {!isActive && (
                        <Icon
                          aria-hidden={true}
                          className="h-[19px] w-[19px] mb-0.5 text-[var(--text-secondary)]"
                        />
                      )}
                      <span
                        className={`text-[10.5px] leading-none transition-colors ${
                          isActive
                            ? 'text-[var(--accent-today)] font-semibold'
                            : 'text-[var(--text-muted)] font-medium'
                        }`}
                      >
                        {label}
                      </span>
                    </span>
                  )}

                  {/* Subtle saved dot badge */}
                  {id === 'saved' && savedCount > 0 && !isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-3 right-[28%] h-2 w-2 rounded-full bg-[var(--accent-upcoming)] shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
};
