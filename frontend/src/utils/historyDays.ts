import type { TimelineEntry } from '../types/timeline';
import { addDays, parseDayKey, toDayKey } from './dayKey';

export interface HistoryDay {
  day: string; // YYYY-MM-DD, local
  title: string; // "Today · 5 entries"
  entries: TimelineEntry[]; // newest first
}

/** "Today", "Yesterday", "Tue, Oct 22", or with the year once it's a different year. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const date = parseDayKey(day);
  const sameYear = date.getFullYear() === parseDayKey(today).getFullYear();
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Groups logs by the local day they happened, newest day first and newest log first within a day. */
export function groupByDay(entries: TimelineEntry[], today: string): HistoryDay[] {
  const byDay = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    const day = toDayKey(entry.timestamp);
    const list = byDay.get(day);
    if (list) list.push(entry);
    else byDay.set(day, [entry]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, list]) => {
      const sorted = [...list].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
      const count = `${sorted.length} ${sorted.length === 1 ? 'entry' : 'entries'}`;
      return { day, title: `${dayLabel(day, today)} · ${count}`, entries: sorted };
    });
}
