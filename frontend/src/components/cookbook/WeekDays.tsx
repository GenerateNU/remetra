import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ForkKnife, Plus } from 'lucide-react-native';
import type { PlannedDay } from '../../api/meal_plan_service';
import { parseDayKey } from '../../utils/dayKey';
import { colors } from '../cookbookTheme';

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Tuesday" for a YYYY-MM-DD day key. */
export function weekdayName(day: string): string {
  return LONG_DAYS[parseDayKey(day).getDay()];
}

interface PlanDayTileProps {
  day: PlannedDay;
  today: string;
  onPress: () => void;
}

/**
 * One day in the week row. Planned days show a fork and knife on a muted fill, open days a plus on
 * a dashed outline, and today gets a dark outline. Past open days can't be planned, so they fade.
 */
export function PlanDayTile({ day, today, onPress }: PlanDayTileProps) {
  const planned = day.recipe !== null;
  const isToday = day.date === today;
  const isPast = day.date < today;
  const disabled = isPast && !planned;
  const Icon = planned ? ForkKnife : Plus;

  const name = weekdayName(day.date);
  const status = planned ? day.recipe!.title : isPast ? 'not planned' : 'nothing planned, tap to plan';
  const label = `${name}${isToday ? ', today' : ''}, ${status}`;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[
        styles.tile,
        planned ? styles.planned : styles.open,
        isToday && styles.today,
        disabled && styles.past,
      ]}
    >
      <Text style={styles.label}>{SHORT_DAYS[parseDayKey(day.date).getDay()]}</Text>
      <Icon size={16} color={colors.textTertiary} />
    </TouchableOpacity>
  );
}

interface WeekDaysRowProps {
  days: PlannedDay[];
  today: string;
  onPressDay: (day: PlannedDay) => void;
}

export function WeekDaysRow({ days, today, onPressDay }: WeekDaysRowProps) {
  return (
    <View style={styles.row}>
      {days.map((day) => (
        <PlanDayTile key={day.date} day={day} today={today} onPress={() => onPressDay(day)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  tile: {
    width: 44,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 0.5,
    alignItems: 'center',
    gap: 6,
  },
  open: { backgroundColor: colors.white, borderColor: colors.borderSubtle, borderStyle: 'dashed' },
  planned: { backgroundColor: colors.muted, borderColor: colors.borderSubtle, borderStyle: 'solid' },
  today: { borderColor: colors.textPrimary, borderStyle: 'solid' },
  past: { opacity: 0.5 },
  label: {
    fontFamily: 'Figtree_600SemiBold',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.12,
    color: colors.textTertiary,
  },
});
