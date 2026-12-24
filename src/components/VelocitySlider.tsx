import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { formatDurationLabel } from '../lib/dates';
import { haptics } from '../lib/haptics';

// Comfortably paced stops from 15 min to 24 hrs (1440 min)
const STOPS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1080, 1440];

function indexToMinutes(idx: number): number {
  const clamped = Math.max(0, Math.min(STOPS.length - 1, idx));
  const lo = Math.floor(clamped);
  const hi = Math.min(STOPS.length - 1, Math.ceil(clamped));
  const t = clamped - lo;
  return Math.round(STOPS[lo] + (STOPS[hi] - STOPS[lo]) * t);
}

function minutesToIndex(mins: number): number {
  if (mins <= STOPS[0]) return 0;
  if (mins >= STOPS[STOPS.length - 1]) return STOPS.length - 1;
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (mins >= STOPS[i] && mins <= STOPS[i + 1]) {
      return i + (mins - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
    }
  }
  return 3;
}

interface VelocitySliderProps {
  valueMinutes: number;
  onChange: (minutes: number) => void;
}

export const VelocitySlider: React.FC<VelocitySliderProps> = ({
  valueMinutes,
  onChange,
}) => {
  const [dragging, setDragging] = useState(false);
  const lastRef = useRef<{ val: number; time: number }>({
    val: minutesToIndex(valueMinutes),
    time: performance.now(),
  });
  const resetTimerRef = useRef<number | null>(null);

  const rawTilt = useMotionValue(0);
  const tilt = useSpring(rawTilt, { stiffness: 320, damping: 18, mass: 0.45 });
  const rawBubbleScale = useMotionValue(1);
  const bubbleScale = useSpring(rawBubbleScale, { stiffness: 420, damping: 24 });

  const idx = minutesToIndex(valueMinutes);
  const pct = (idx / (STOPS.length - 1)) * 100;

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextIdx = parseFloat(e.target.value);
    const now = performance.now();
    const dt = Math.max(8, now - lastRef.current.time);
    const dv = nextIdx - lastRef.current.val;
    const velocity = (dv / dt) * 100; // units per 100ms

    // Tilt bubble opposite inertia feel: fast right drag leans top slightly right/left smoothly
    const targetDeg = Math.max(-22, Math.min(22, velocity * 14));
    rawTilt.set(targetDeg);
    rawBubbleScale.set(1.08);

    lastRef.current = { val: nextIdx, time: now };

    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => {
      rawTilt.set(0);
      rawBubbleScale.set(1);
    }, 110);

    const mins = indexToMinutes(nextIdx);
    const snapped =
      Math.abs(nextIdx - Math.round(nextIdx)) < 0.14 ? STOPS[Math.round(nextIdx)] : mins;
    if (snapped !== valueMinutes) {
      if (STOPS.includes(snapped)) haptics.tick();
      onChange(snapped);
    }
  };

  return (
    <div className="pt-12 pb-3 select-none">
      <div className="relative flex items-center">
        {/* Track base */}
        <div className="h-2.5 w-full rounded-full bg-[var(--glass-bg-subtle)] border border-[var(--glass-border)] overflow-hidden">
          <div
            className="h-full origin-left bg-gradient-to-r from-[#06B6D4] via-[#0EA5A4] to-[#10B981]"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Floating velocity-tilting bubble */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-3.5 right-3.5 h-full"
        >
          <div
            className="relative h-full"
            style={{ transform: `translateX(${pct}%)` }}
          >
            {/* Visual thumb knob */}
            <div
              className={`absolute top-1/2 -left-3.5 h-7 w-7 -translate-y-1/2 rounded-full bg-white border-2 border-[var(--accent-today)] shadow-[0_0_16px_rgba(6,182,212,0.55)] transition-transform duration-150 ${
                dragging ? 'scale-110' : 'scale-100'
              }`}
            />

            {/* Tilting callout bubble anchored above thumb */}
            <motion.div
              style={{
                rotate: tilt,
                scale: bubbleScale,
                transformOrigin: '50% 100%',
              }}
              className="absolute -top-12 -translate-x-1/2 left-0 will-change-transform"
            >
              <div className="whitespace-nowrap rounded-xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] px-2.5 py-1 text-xs font-bold text-slate-950 shadow-[0_6px_20px_rgba(6,182,212,0.4)]">
                +{formatDurationLabel(valueMinutes)}
              </div>
              <div className="mx-auto -mt-1 h-2 w-2 rotate-45 bg-[#10B981]" />
            </motion.div>
          </div>
        </div>

        {/* Native accessible range input layered on top */}
        <input
          type="range"
          min={0}
          max={STOPS.length - 1}
          step={0.05}
          value={idx}
          onChange={handleSliderChange}
          onPointerDown={() => {
            setDragging(true);
            rawBubbleScale.set(1.06);
          }}
          onPointerUp={() => {
            setDragging(false);
            rawTilt.set(0);
            rawBubbleScale.set(1);
          }}
          onPointerCancel={() => {
            setDragging(false);
            rawTilt.set(0);
            rawBubbleScale.set(1);
          }}
          aria-label="Custom snooze duration"
          aria-valuetext={`${formatDurationLabel(valueMinutes)} from now`}
          className="velocity-range absolute inset-0 z-10 h-10 -top-3.5 w-full focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] rounded-full"
        />
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
        <span>15 min</span>
        <span>1 hr</span>
        <span>3 hrs</span>
        <span>8 hrs</span>
        <span>24 hrs</span>
      </div>
    </div>
  );
};
