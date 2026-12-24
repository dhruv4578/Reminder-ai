import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { haptics } from '../lib/haptics';

interface LiquidProgressProps {
  completedToday: number;
  totalToday: number;
}

export const LiquidProgress: React.FC<LiquidProgressProps> = ({
  completedToday,
  totalToday,
}) => {
  const clipId = useId();
  const gradId = useId();
  const [showTip, setShowTip] = useState(false);

  const ratio = totalToday <= 0 ? (completedToday > 0 ? 1 : 0) : Math.min(1, completedToday / totalToday);
  const pct = Math.round(ratio * 100);
  const isFull = ratio >= 1 && (totalToday > 0 || completedToday > 0);
  // Translate Y inside 0..40 SVG viewBox (40 = empty, 2 = full)
  const waveTopY = 38 - ratio * 36;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          haptics.tick();
          setShowTip((v) => !v);
        }}
        onBlur={() => setShowTip(false)}
        aria-label={`Daily completion gauge: ${completedToday} of ${totalToday} done (${pct}%)`}
        className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition-transform active:scale-95 ${
          isFull
            ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] shadow-[0_0_16px_rgba(16,185,129,0.34)]'
            : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)]'
        }`}
      >
        <svg viewBox="0 0 40 40" className="h-7 w-7 overflow-visible" aria-hidden="true">
          <defs>
            {/* Rounded heart-like droplet vessel clip */}
            <clipPath id={clipId}>
              <path d="M20 35.5C18.8 34.4 5 24.6 5 14.8 5 9.8 8.9 6 13.7 6c2.7 0 5.1 1.3 6.3 3.4C21.2 7.3 23.6 6 26.3 6 31.1 6 35 9.8 35 14.8c0 9.8-13.8 19.6-15 20.7z" />
            </clipPath>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isFull ? '#34D399' : '#22D3EE'} />
              <stop offset="100%" stopColor={isFull ? '#059669' : '#10B981'} />
            </linearGradient>
          </defs>

          {/* Glass heart track */}
          <path
            d="M20 35.5C18.8 34.4 5 24.6 5 14.8 5 9.8 8.9 6 13.7 6c2.7 0 5.1 1.3 6.3 3.4C21.2 7.3 23.6 6 26.3 6 31.1 6 35 9.8 35 14.8c0 9.8-13.8 19.6-15 20.7z"
            fill="rgba(148,163,184,0.12)"
            stroke={isFull ? '#10B981' : 'rgba(148,163,184,0.38)'}
            strokeWidth="1.6"
          />

          {/* Sloshing liquid fill */}
          <g clipPath={`url(#${clipId})`}>
            <g
              style={{
                transform: `translateY(${waveTopY}px)`,
                transition: 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {isFull ? (
                <rect x="0" y="-6" width="40" height="52" fill={`url(#${gradId})`} />
              ) : (
                <>
                  {/* Back wave */}
                  <g className="liquid-wave-back" style={{ opacity: 0.45 }}>
                    <path
                      d="M0 3 Q10 -2 20 3 T40 3 T60 3 T80 3 V44 H0 Z"
                      fill="#06B6D4"
                    />
                  </g>
                  {/* Front wave */}
                  <g className="liquid-wave-front">
                    <path
                      d="M0 2 Q10 6 20 2 T40 2 T60 2 T80 2 V44 H0 Z"
                      fill={`url(#${gradId})`}
                    />
                  </g>
                </>
              )}
            </g>
          </g>
        </svg>

        {isFull ? (
          <Check
            className="absolute h-3.5 w-3.5 text-slate-950 stroke-[3.2]"
            aria-hidden="true"
          />
        ) : (
          <span className="absolute text-[8.5px] font-extrabold tabular-nums text-[var(--text-primary)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] light:drop-shadow-none translate-y-[-0.5px]">
            {pct}
          </span>
        )}
      </button>

      <AnimatePresence>
        {showTip && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.92 }}
            transition={{ duration: 0.16 }}
            role="status"
            className="glass-strong absolute right-0 top-12 z-40 w-44 rounded-xl px-3 py-2 text-xs shadow-xl"
          >
            <div className="font-semibold text-[var(--text-primary)]">
              {isFull ? 'All clear today!' : `${completedToday} of ${totalToday} done`}
            </div>
            <div className="text-[var(--text-secondary)] mt-0.5 tabular-nums">
              Daily pulse: {pct}% complete
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
