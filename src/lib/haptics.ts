let hapticsEnabledRef = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabledRef = enabled;
}

function vibrate(pattern: number | number[]): void {
  if (!hapticsEnabledRef) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or restricted vibration calls
  }
}

export const haptics = {
  tick: () => vibrate(10),
  light: () => vibrate(16),
  select: () => vibrate([8, 22, 8]),
  success: () => vibrate([18, 36, 26]),
  warning: () => vibrate([24, 30, 24]),
  holdStep: (progress: number) => {
    const ms = Math.round(6 + progress * 24);
    vibrate(ms);
  },
  holdComplete: () => vibrate([40, 28, 60]),
};
