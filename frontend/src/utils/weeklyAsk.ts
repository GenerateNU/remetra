import type { WeeklyLabel, WeeklyLabelItem, WeeklyResultsResponse } from '../api/weekly_results_service';
import type { ReplyBlock } from '../types/chat';
import { weeklyUpdateInfo } from './weeklyUpdate';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_RESULTS_DAY = 7;
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const WALKTHROUGH = ['Walk me through it', 'Not now'];

const EARLY_MESSAGE =
  'Your first results are on the way. Keep logging each evening. Results only appear once they’re settled.';

export interface WeeklyOpening {
  at: Date;
  blocks: ReplyBlock[];
}

function countWord(count: number): string {
  return count >= 0 && count < COUNT_WORDS.length ? COUNT_WORDS[count] : String(count);
}

function groupsPhrase(count: number): string {
  return count === 1 ? 'one food group looks fine' : `${countWord(count)} food groups look fine`;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function labelItem(id: string, displayName: string, label: WeeklyLabel, isGroup = false): WeeklyLabelItem {
  return { id, display_name: displayName, is_group: isGroup, member_slugs: [], members: [], label };
}

/** Demo week used when the chat mock is on, so the opening matches the Ask frame without the network. */
export function mockWeeklyResults(now = new Date()): WeeklyResultsResponse {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const update = new Date(today);
  update.setDate(today.getDate() - today.getDay());
  const firstMeal = new Date(update);
  firstMeal.setDate(update.getDate() - 14);
  return {
    likely_trigger: [labelItem('onion-garlic', 'Onion & garlic family', 'likely_trigger', true)],
    looks_fine: Array.from({ length: 6 }, (_, index) => labelItem(`fine-${index}`, `Group ${index + 1}`, 'looks_fine')),
    still_learning: [],
    no_clear_pattern: false,
    groups_checked: 7,
    groups_total: 26,
    first_meal_at: firstMeal.toISOString(),
  };
}

function readyCopy(results: WeeklyResultsResponse, week: number): { text: string; suggestions: string[] } {
  const names = results.likely_trigger.map((item) => item.display_name).filter(Boolean);
  const finePhrase = results.looks_fine.length > 0 ? groupsPhrase(results.looks_fine.length) : null;

  let detail: string | null = null;
  if (names.length === 1) {
    detail = finePhrase ? `${names[0]} is now a likely trigger, and ${finePhrase}` : `${names[0]} is now a likely trigger`;
  } else if (names.length > 1) {
    const list = joinNames(names);
    detail = finePhrase ? `${list} are now likely triggers, and ${finePhrase}` : `${list} are now likely triggers`;
  } else if (results.no_clear_pattern) {
    detail = 'No clear food pattern so far';
  } else if (finePhrase) {
    detail = finePhrase.charAt(0).toUpperCase() + finePhrase.slice(1);
  }

  if (!detail) {
    return {
      text: `Your week ${week} update is ready. Keep logging your meals and symptoms, and food groups will show up once you’ve eaten them a few times.`,
      suggestions: [],
    };
  }
  return {
    text: `Your week ${week} update is ready. ${detail}. Want me to walk you through it?`,
    suggestions: WALKTHROUGH,
  };
}

/** The Sunday message shown when Ask opens from a weekly update. */
export function weeklyAskOpening(results: WeeklyResultsResponse, now = new Date()): WeeklyOpening {
  const firstMeal = results.first_meal_at ? new Date(results.first_meal_at) : null;
  const settled = firstMeal != null && now.getTime() - firstMeal.getTime() >= FIRST_RESULTS_DAY * DAY_MS;
  if (!firstMeal || !settled) {
    return { at: now, blocks: [{ type: 'text', text: EARLY_MESSAGE }] };
  }

  const info = weeklyUpdateInfo(firstMeal, now);
  const at = new Date(info.updateDate);
  at.setHours(9, 0, 0, 0);
  const copy = readyCopy(results, info.week);
  const blocks: ReplyBlock[] = [{ type: 'text', text: copy.text }];
  if (copy.suggestions.length > 0) blocks.push({ type: 'suggestions', items: copy.suggestions });
  return { at, blocks };
}
