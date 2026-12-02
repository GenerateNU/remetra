import { Pressable, ScrollView, Text, View } from 'react-native';
import type { WeeklyResultsResponse } from '../../api/weekly_results_service';
import {
  allStillLearning,
  beforeDay7,
  empty,
  emptyAfterAWeek,
  noClearPattern,
  withGroupTrigger,
  withTrigger,
} from '../../api/__fixtures__/weeklyResults';

/**
 * Dev-only: swap the weekly results screen's API response for a sample, one per spec state.
 * WeeklyResultsScreen renders this only when __DEV__ is true, so it never shows in a release build.
 */
export const DEV_FIXTURES: { key: string; label: string; data: WeeklyResultsResponse }[] = [
  { key: 'trigger', label: 'Trigger', data: withTrigger },
  { key: 'group_trigger', label: 'Group trigger', data: withGroupTrigger },
  { key: 'before_day_7', label: 'Before day 7', data: beforeDay7 },
  { key: 'no_clear_pattern', label: 'No clear pattern', data: noClearPattern },
  { key: 'still_learning', label: 'Still learning', data: allStillLearning },
  { key: 'empty', label: 'Empty (day 7+)', data: emptyAfterAWeek },
  { key: 'no_meals', label: 'No meals', data: empty },
];

/** `null` means live data from the API. */
export function DevFixtureSwitcher({ selected, onSelect }: { selected: string | null; onSelect: (key: string | null) => void }) {
  const options = [{ key: null, label: 'Live' }, ...DEV_FIXTURES];
  return (
    <View testID="dev-fixture-switcher" className="mb-[8px] rounded-[16px] border border-dashed border-remetra-chip-line p-[8px]">
      <Text className="mb-[6px] font-figtree-semibold text-[11px] uppercase tracking-[0.88px] text-remetra-text-tertiary">
        Dev · sample data
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {options.map(({ key, label }) => {
          const active = key === selected;
          return (
            <Pressable
              key={label}
              onPress={() => onSelect(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className={`rounded-full px-[10px] py-[4px] ${active ? 'bg-remetra-text-primary' : 'bg-remetra-line-subtle'}`}
            >
              <Text className={`font-figtree-semibold text-[12px] ${active ? 'text-white' : 'text-remetra-text-primary'}`}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
