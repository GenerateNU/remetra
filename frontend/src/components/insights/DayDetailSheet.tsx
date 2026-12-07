import type { FC } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import ForkKnife from '../../assets/insights/fork-knife.svg';
import Drop from '../../assets/insights/drop.svg';
import type { FoodLogResponse } from '../../api/food_log_service';
import type { SymptomLogResponse } from '../../api/symptom_log_service';
import { parseDayKey, toDayKey } from '../../utils/dayKey';
import { weekdayDate } from '../../utils/weeklyUpdate';
import type { HeatmapDay, SymptomLevel } from '../../utils/earlyInsights';

// Figma "Insights / Day detail, logged" (node 7304:1191) and "Day detail, not logged" (node 7304:1315).

const LEVEL_SUMMARY: Record<Exclude<SymptomLevel, 'not_logged'>, string> = {
  none: 'No symptoms',
  mild: 'Mild symptoms',
  moderate: 'Moderate symptoms',
  strong: 'Strong symptoms',
};

export interface DayEntry {
  id: string;
  kind: 'food' | 'symptom';
  title: string;
  subtitle: string | null;
  time: Date;
  intensity?: number;
}

/** The day's food and symptom logs as rows, earliest first. */
export function dayEntries(
  day: string,
  symptomLogs: SymptomLogResponse[],
  foodLogs: FoodLogResponse[],
  foodNames: Record<string, string>,
  symptomInfo: Record<string, { name: string; location: string }>,
): DayEntry[] {
  const onDay = (timestamp: string) => toDayKey(new Date(timestamp)) === day;
  const foods: DayEntry[] = foodLogs.filter((log) => onDay(log.timestamp)).map((log) => ({
    id: log.id,
    kind: 'food',
    title: foodNames[log.food_id] ?? 'Food',
    subtitle: log.quantity || null,
    time: new Date(log.timestamp),
  }));
  const symptoms: DayEntry[] = symptomLogs.filter((log) => onDay(log.timestamp)).map((log) => ({
    id: log.id,
    kind: 'symptom',
    title: symptomInfo[log.symptom_id]?.name ?? 'Symptom',
    subtitle: symptomInfo[log.symptom_id]?.location || null,
    time: new Date(log.timestamp),
    intensity: log.intensity,
  }));
  return [...foods, ...symptoms].sort((a, b) => a.time.getTime() - b.time.getTime());
}

/** "8:10 AM" */
function clockTime(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const ROW_ICON: Record<DayEntry['kind'], { Icon: FC<SvgProps>; bg: string }> = {
  food: { Icon: ForkKnife, bg: 'bg-remetra-line-subtle' },
  symptom: { Icon: Drop, bg: 'bg-remetra-plum-wash' },
};

/** Figma "Log entry row": food rows get the fork and knife, symptom rows the drop and an intensity tag. */
function LogEntryRow({ entry }: { entry: DayEntry }) {
  const { Icon, bg } = ROW_ICON[entry.kind];
  return (
    <View className="w-full flex-row items-center gap-[16px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[16px]">
      <View className={`rounded-full p-[8px] ${bg}`}>
        <Icon width={18} height={18} />
      </View>
      <View className="flex-1 gap-[2px]">
        <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">{entry.title}</Text>
        {entry.subtitle ? (
          <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">{entry.subtitle}</Text>
        ) : null}
      </View>
      <View className="items-end gap-[4px]">
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-secondary">{clockTime(entry.time)}</Text>
        {entry.intensity != null ? (
          <View className="rounded-full bg-remetra-plum-wash px-[8px] py-[2px]">
            <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-plum">
              {`Intensity ${entry.intensity}`}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Figma "Button" Large: Secondary is a frosted pill, Text has no fill. */
function SheetButton({ label, variant, onPress }: { label: string; variant: 'secondary' | 'text'; onPress: () => void }) {
  const secondary = variant === 'secondary';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`h-[52px] w-full items-center justify-center rounded-full ${
        secondary ? 'border-[0.5px] border-white bg-remetra-sheet px-[24px]' : 'px-[8px]'
      }`}
      style={({ pressed }) => ({
        opacity: pressed ? 0.6 : 1,
        ...(secondary && {
          shadowColor: '#63311f',
          shadowOpacity: 0.06,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 2 },
          elevation: 1,
        }),
      })}
    >
      <Text className="font-figtree-semibold text-[16px] leading-[20px] tracking-[0.16px] text-remetra-text-primary">
        {label}
      </Text>
    </Pressable>
  );
}

/** Bottom sheet for a tapped heatmap day: what was logged, or a prompt to log a missed day. */
export function DayDetailSheet({
  day,
  entries,
  onClose,
  onLogDay,
}: {
  day: HeatmapDay | null;
  entries: DayEntry[];
  onClose: () => void;
  onLogDay: (day: string) => void;
}) {
  return (
    <Modal visible={day !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable
          testID="day-sheet-scrim"
          accessibilityLabel="Close"
          onPress={onClose}
          className="absolute inset-0"
          style={{ backgroundColor: 'rgba(31,26,23,0.32)' }}
        />
        {day && (
          <View
            testID="day-sheet"
            className="max-h-[85%] w-full gap-[14px] rounded-t-[32px] bg-white px-[24px] pb-[40px] pt-[12px]"
          >
            <View className="w-full items-center">
              <View className="h-[5px] w-[40px] rounded-full bg-remetra-line-subtle" />
            </View>
            <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">
              {weekdayDate(parseDayKey(day.day))}
            </Text>
            {day.level === 'not_logged' ? (
              <>
                <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
                  Not logged. Missed days don’t count either way.
                </Text>
                <SheetButton label="Log this day now" variant="secondary" onPress={() => onLogDay(day.day)} />
              </>
            ) : (
              <>
                <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
                  {`${LEVEL_SUMMARY[day.level]}. Here’s what you logged.`}
                </Text>
                <ScrollView className="w-full" contentContainerStyle={{ gap: 14 }}>
                  {entries.map((entry) => (
                    <LogEntryRow key={entry.id} entry={entry} />
                  ))}
                </ScrollView>
              </>
            )}
            <SheetButton label="Close" variant="text" onPress={onClose} />
          </View>
        )}
      </View>
    </Modal>
  );
}
