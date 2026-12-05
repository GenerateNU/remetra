import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { PlannedDay, WeekPlan } from '../../api/meal_plan_service';
import { colors, type } from '../cookbookTheme';
import { WeekDaysRow } from './WeekDays';

interface WeekMealsCardProps {
  week: WeekPlan | null;
  error: string | null;
  onRetry: () => void;
  onPressDay: (day: PlannedDay) => void;
}

export function plannedSummary(week: WeekPlan): string {
  const count = week.days.filter((day) => day.recipe !== null).length;
  if (count === 0) return 'Nothing planned yet. Tap a day to plan dinner.';
  return `${count} planned. Tap a day to open it or plan one.`;
}

/** "This week's meals": dinner for each day of the current week, on the Cookbook Library. */
export function WeekMealsCard({ week, error, onRetry, onPressDay }: WeekMealsCardProps) {
  const renderBody = () => {
    if (error) {
      return (
        <View style={styles.message}>
          <Text style={type.bodySmall}>{error}</Text>
          <TouchableOpacity onPress={onRetry} hitSlop={8} accessibilityRole="button">
            <Text style={[type.label, { fontSize: 12, lineHeight: 16 }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!week) {
      return <ActivityIndicator color={colors.textTertiary} style={styles.loading} />;
    }
    return (
      <>
        <WeekDaysRow days={week.days} today={week.today} onPressDay={onPressDay} />
        <Text style={type.bodySmall}>{plannedSummary(week)}</Text>
      </>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={type.titleSmall}>This week&apos;s meals</Text>
        <Text style={type.bodySmall}>Optional</Text>
      </View>
      {renderBody()}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.borderSubtle,
    borderRadius: 24,
    padding: 16,
    gap: 12,
    shadowColor: '#63311F',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  message: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  loading: { paddingVertical: 22 },
});
