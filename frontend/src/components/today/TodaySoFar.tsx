import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Droplet, Sun, Utensils } from 'lucide-react-native';
import type { TimelineEntry } from '../../types/timeline';
import { mealOfDay, type HubState } from '../../utils/todayHub';
import { formatClockTime } from '../../utils/time';
import { CHECK_IN_TITLES, type CheckIn } from './CheckInCard';
import { InfoNote, SectionTitle, TODAY_COLORS } from './TodayParts';

const EMPTY_COPY: Partial<Record<HubState, string>> = {
  day_one: 'Your first day. Log anything to start, even a calm day counts.',
  empty: 'Nothing logged yet today. A meal, a symptom or a calm day all count.',
};

/**
 * Figma's Log entry row: food is oat with a fork and knife under its meal (Breakfast, Lunch...), a symptom is plum
 * with a drop and its intensity. Also used by History.
 */
export function EntryRow({ entry, onPress }: { entry: TimelineEntry; onPress?: () => void }) {
  const isFood = entry.type === 'food';
  const Icon = isFood ? Utensils : Droplet;
  const subtitle = isFood ? mealOfDay(entry.timestamp) : entry.location;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${entry.name}, ${formatClockTime(entry.timestamp)}`}
      className="flex-row items-center gap-4 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-4"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View className={`rounded-full p-2 ${isFood ? 'bg-remetra-oat' : 'bg-remetra-plum-wash'}`}>
        <Icon size={18} color={isFood ? TODAY_COLORS.textPrimary : TODAY_COLORS.plum} strokeWidth={1.5} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text numberOfLines={1} className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
          {entry.name}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
            {subtitle}
          </Text>
        )}
      </View>
      <View className="items-end gap-1">
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-secondary">
          {formatClockTime(entry.timestamp)}
        </Text>
        {entry.type === 'symptom' && (
          <View className="rounded-full bg-remetra-plum-wash px-2 py-0.5">
            <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-plum">
              Intensity {entry.intensity}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Figma's check-in entry: a sun on a pale yellow wash. Not saved, so it only lasts while the app is open. */
function CheckInRow({ checkIn }: { checkIn: CheckIn }) {
  return (
    <View className="flex-row items-center gap-4 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-4">
      <View className="rounded-full bg-remetra-highlight-wash p-2">
        <Sun size={18} color={TODAY_COLORS.highlightIcon} strokeWidth={1.5} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text numberOfLines={1} className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
          {CHECK_IN_TITLES[checkIn.choice]}
        </Text>
        <Text numberOfLines={1} className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
          Quick check-in
        </Text>
      </View>
      <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-secondary">
        {formatClockTime(checkIn.at)}
      </Text>
    </View>
  );
}

type Row = { kind: 'log'; entry: TimelineEntry; at: Date } | { kind: 'check_in'; checkIn: CheckIn; at: Date };

interface Props {
  state: HubState | null; // null while today's logs load
  entries: TimelineEntry[];
  /** Today's check-in, listed with the logs in time order. */
  checkIn?: CheckIn | null;
  /** Tapping a log opens it to edit, delete or just view. */
  onSelect?: (entry: TimelineEntry) => void;
}

export function TodaySoFar({ state, entries, checkIn, onSelect }: Props) {
  const rows: Row[] = entries.map((entry) => ({ kind: 'log' as const, entry, at: entry.timestamp }));
  if (checkIn) rows.push({ kind: 'check_in', checkIn, at: checkIn.at });
  rows.sort((a, b) => a.at.getTime() - b.at.getTime());

  // A check-in on its own is enough to replace the empty note
  const emptyCopy = state && !checkIn ? EMPTY_COPY[state] : undefined;

  return (
    <View className="gap-3">
      <SectionTitle>Today so far</SectionTitle>

      {state === null ? (
        <ActivityIndicator size="small" color={TODAY_COLORS.textTertiary} />
      ) : emptyCopy ? (
        <InfoNote>{emptyCopy}</InfoNote>
      ) : (
        <View className="gap-2">
          {rows.map((row) =>
            row.kind === 'log' ? (
              <EntryRow key={row.entry.id} entry={row.entry} onPress={onSelect && (() => onSelect(row.entry))} />
            ) : (
              <CheckInRow key="check-in" checkIn={row.checkIn} />
            )
          )}
        </View>
      )}

    </View>
  );
}
