import { useEffect } from 'react';
import { dayFor, useDinnerStore } from '../store/dinnerStore';
import { useToday } from './useToday';

/** Tonight's dinner and today's choices about it, loading the dinner once per day. */
export function useTonightsDinner() {
  const today = useToday();
  const dinner = useDinnerStore((s) => s.dinner);
  const loadedFor = useDinnerStore((s) => s.loadedFor);
  const status = useDinnerStore((s) => s.status);
  const error = useDinnerStore((s) => s.error);
  const savedDay = useDinnerStore((s) => s.day);
  const loadDinner = useDinnerStore((s) => s.loadDinner);

  // Errors wait for Try again rather than retrying on every render
  useEffect(() => {
    if (status === 'loading' || status === 'error') return;
    if (loadedFor !== today) loadDinner();
  }, [status, loadedFor, today, loadDinner]);

  const current = loadedFor === today;
  return {
    dinner: current ? dinner : null,
    loading: !current && status !== 'error',
    error: status === 'error' ? error : null,
    day: dayFor(savedDay, today),
    reload: loadDinner,
  };
}
