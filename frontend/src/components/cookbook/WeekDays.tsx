import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ForkKnife, Plus } from 'lucide-react-native';
import { MEAL_TYPES, PlannedDay, plannedMealCount } from '../../api/meal_plan_service';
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
  plannableOnly?: boolean; // disable every past day, even ones with meals
}

/**
 * One day in the week row. Days with a meal planned show a fork and knife on a muted fill, open
 * days a plus on a dashed outline, and today gets a dark outline. Three dots under the icon fill
 * in for breakfast, lunch, and dinner. Past days can't be planned, so they fade unless they have
 * meals to look back at (or always, with plannableOnly).
 */
export function PlanDayTile({ day, today, onPress, plannableOnly = false }: PlanDayTileProps) {
  const count = plannedMealCount(day.meals);
  const planned = count > 0;
  const isToday = day.date === today;
  const isPast = day.date < today;
  const disabled = isPast && (plannableOnly || !planned);
  const Icon = planned ? ForkKnife : Plus;

  const status = planned
    ? `${count} of 3 meals planned`
    : isPast
      ? 'nothing planned'
      : 'nothing planned, tap to plan';
  const label = `${weekdayName(day.date)}${isToday ? ', today' : ''}, ${status}`;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.tile, planned ? styles.planned : styles.open, isToday && styles.today, disabled && styles.past]}
    >
      <Text style={styles.label}>{SHORT_DAYS[parseDayKey(day.date).getDay()]}</Text>
      <Icon size={16} color={colors.textTertiary} />
      <View style={styles.dots}>
        {MEAL_TYPES.map((meal) => (
          <View key={meal} style={[styles.dot, day.meals[meal] && styles.dotFilled]} />
        ))}
      </View>
    </TouchableOpacity>
  );
}

interface WeekDaysRowProps {
  days: PlannedDay[];
  today: string;
  onPressDay: (day: PlannedDay) => void;
  plannableOnly?: boolean;
}

export function WeekDaysRow({ days, today, onPressDay, plannableOnly }: WeekDaysRowProps) {
  return (
    <View style={styles.row}>
      {days.map((day) => (
        <PlanDayTile
          key={day.date}
          day={day}
          today={today}
          onPress={() => onPressDay(day)}
          plannableOnly={plannableOnly}
        />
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
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.borderDefault },
  dotFilled: { backgroundColor: colors.textSecondary },
});
