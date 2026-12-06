import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { toDayKey } from '../utils/dayKey';

/** Milliseconds from `now` until the next local midnight. */
export function msUntilMidnight(now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}

/**
 * Today's day key, which changes at local midnight. Timers don't run while the app is in the
 * background, so it's also rechecked whenever the app comes back to the foreground.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => toDayKey(new Date()));

  useEffect(() => {
    const timer = setTimeout(() => setToday(toDayKey(new Date())), msUntilMidnight(new Date()) + 1000);
    return () => clearTimeout(timer);
  }, [today]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') setToday(toDayKey(new Date()));
    });
    return () => sub.remove();
  }, []);

  return today;
}
