import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { MEAL_LABELS, MEAL_TYPES, MealType, PlannedDay, mealPlanService } from '../../api/meal_plan_service';
import type { RecipeSummary } from '../../api/recipe_service';
import { colors, type } from '../cookbookTheme';
import { useWeekPlan } from './useWeekPlan';
import { WeekDaysRow, weekdayName } from './WeekDays';

/** The meal to suggest for a recipe: its own meal type if it has one, else the first open meal. */
export function suggestedMeal(recipe: RecipeSummary, day: PlannedDay): MealType {
  const own = recipe.meal_type?.toLowerCase();
  if (MEAL_TYPES.includes(own as MealType)) return own as MealType;
  return MEAL_TYPES.find((meal) => day.meals[meal] === null) ?? 'dinner';
}

interface MealPickerSheetProps {
  recipe: RecipeSummary;
  day: PlannedDay;
  onClose: () => void;
  onChanged: (message: string) => void;
}

/** "Add to Tuesday": choose which meal this recipe is for. Shows what each meal already has. */
function MealPickerSheet({ recipe, day, onClose, onChanged }: MealPickerSheetProps) {
  const dayName = weekdayName(day.date);
  const suggested = suggestedMeal(recipe, day);
  const [busy, setBusy] = useState<MealType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (meal: MealType) => {
    if (busy) return;
    setBusy(meal);
    setError(null);
    const isThisRecipe = day.meals[meal]?.id === recipe.id;
    try {
      if (isThisRecipe) {
        await mealPlanService.clearMeal(day.date, meal);
        onChanged(`Removed from ${dayName}'s ${meal}.`);
      } else {
        await mealPlanService.planMeal(day.date, meal, recipe.id);
        onChanged(`Added to ${dayName}'s ${meal}.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't plan that meal.");
      setBusy(null);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={{ gap: 4 }}>
            <Text style={type.titleLarge}>Add to {dayName}</Text>
            <Text style={[type.body, styles.secondary]}>Which meal is this for?</Text>
          </View>

          {error ? <Text style={[type.bodySmall, { color: colors.triggerText }]}>{error}</Text> : null}

          <View style={{ gap: 8 }}>
            {MEAL_TYPES.map((meal) => {
              const current = day.meals[meal];
              const isThisRecipe = current?.id === recipe.id;
              const detail = isThisRecipe
                ? 'Planned. Tap to remove.'
                : current
                  ? `Replaces ${current.title}`
                  : meal === suggested
                    ? 'Open, suggested'
                    : 'Open';
              return (
                <TouchableOpacity
                  key={meal}
                  onPress={() => choose(meal)}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`${MEAL_LABELS[meal]}, ${detail}`}
                  style={[styles.option, isThisRecipe && styles.optionSelected]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.bodyBold}>{MEAL_LABELS[meal]}</Text>
                    <Text style={type.bodySmall} numberOfLines={1}>
                      {detail}
                    </Text>
                  </View>
                  {busy === meal ? (
                    <ActivityIndicator color={colors.textTertiary} />
                  ) : isThisRecipe ? (
                    <Check size={20} color={colors.textPrimary} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity onPress={onClose} style={styles.textButton} accessibilityRole="button">
            <Text style={type.label}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** "Add to this week" on recipe detail: tap a day, pick a meal, and this recipe is planned for it. */
export function AddToWeekSection({ recipe }: { recipe: RecipeSummary }) {
  const { week, error, reload } = useWeekPlan();
  const [picking, setPicking] = useState<PlannedDay | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const renderBody = () => {
    if (error) {
      return (
        <View style={styles.inline}>
          <Text style={type.bodySmall}>{error}</Text>
          <TouchableOpacity onPress={reload} hitSlop={8} accessibilityRole="button">
            <Text style={[type.label, { fontSize: 12, lineHeight: 16 }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!week) return <ActivityIndicator color={colors.textTertiary} style={{ paddingVertical: 22 }} />;
    return (
      <WeekDaysRow
        days={week.days}
        today={week.today}
        plannableOnly
        onPressDay={(day) => {
          setMessage(null);
          setPicking(day);
        }}
      />
    );
  };

  return (
    <View style={{ gap: 12 }}>
      <Text style={type.titleSmall}>Add to this week</Text>
      {renderBody()}
      {message ? <Text style={type.bodySmall}>{message}</Text> : null}

      {picking ? (
        <MealPickerSheet
          recipe={recipe}
          day={picking}
          onClose={() => setPicking(null)}
          onChanged={(text) => {
            setPicking(null);
            setMessage(text);
            reload();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: 12,
    paddingHorizontal: 24,
    paddingBottom: 40,
    gap: 16,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 9999, backgroundColor: colors.borderSubtle },
  secondary: { color: colors.textSecondary },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.borderDefault,
    backgroundColor: colors.white,
  },
  optionSelected: { backgroundColor: colors.muted, borderColor: colors.borderSubtle },
  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  textButton: { height: 36, alignItems: 'center', justifyContent: 'center' },
});
