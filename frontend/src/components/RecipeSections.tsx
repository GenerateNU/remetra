import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, Clock, Utensils } from 'lucide-react-native';
import { RecipeIngredient } from '../api/recipe_service';
import ArrowsLeftRight from '../assets/dinner/arrows-left-right.svg';
import { colors, type, ui } from './cookbookTheme';

export function RecipeMeta({
  totalMinutes,
  servings,
}: {
  totalMinutes: number | null;
  servings: number | null;
}) {
  if (totalMinutes == null && servings == null) return null;
  return (
    <View style={styles.meta}>
      {totalMinutes != null ? (
        <View style={styles.metaItem}>
          <Clock size={18} color={colors.textSecondary} />
          <Text style={[type.body, { color: colors.textSecondary }]}>{totalMinutes} min</Text>
        </View>
      ) : null}
      {servings != null ? (
        <View style={styles.metaItem}>
          <Utensils size={18} color={colors.textSecondary} />
          <Text style={[type.body, { color: colors.textSecondary }]}>
            {servings} {servings === 1 ? 'serving' : 'servings'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Ingredients with quantities; tapping a row checks it off and crosses it out. `action` puts a text button
 * beside the heading, and `swaps` (ingredient name → "Swap: garlic-infused oil") shows an applied kitchen
 * swap under that ingredient, as in Figma's "Ingredient row".
 */
export function IngredientChecklist({
  ingredients,
  children,
  action,
  swaps,
}: {
  ingredients: RecipeIngredient[];
  children?: React.ReactNode;
  action?: { label: string; onPress: () => void };
  swaps?: Record<string, string>;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  return (
    <View style={{ gap: 4 }}>
      <View style={styles.header}>
        <Text style={type.titleSmall}>Ingredients</Text>
        {action ? (
          <TouchableOpacity onPress={action.onPress} accessibilityRole="button" hitSlop={8}>
            <Text style={type.label}>{action.label}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
      {ingredients.map((ingredient) => {
        const isChecked = checked[ingredient.name] ?? false;
        const swap = swaps?.[ingredient.name];
        return (
          <TouchableOpacity
            key={ingredient.name}
            onPress={() => setChecked((prev) => ({ ...prev, [ingredient.name]: !isChecked }))}
            style={styles.ingredientRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChecked }}
          >
            <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
              {isChecked ? <Check size={14} color={colors.white} /> : null}
            </View>
            <View style={styles.ingredientText}>
              <Text style={[type.bodyBold, isChecked && styles.struck]}>{ingredient.name}</Text>
              {swap ? (
                <View style={styles.swap}>
                  <ArrowsLeftRight width={14} height={14} />
                  <Text style={[type.bodySmall, { color: colors.textPrimary }]}>{swap}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[type.body, { color: colors.textSecondary }, isChecked && styles.struck]}>
              {ingredient.quantity}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function StepList({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={type.titleSmall}>Steps</Text>
      {steps.map((step, index) => (
        <View key={step} style={styles.stepRow}>
          <View style={styles.stepNumber}>
            <Text style={type.label}>{index + 1}</Text>
          </View>
          <Text style={[type.body, { flex: 1 }]}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={ui.centered}>
      <Text style={[type.body, { textAlign: 'center' }]}>{message}</Text>
      <TouchableOpacity onPress={onRetry} style={ui.smallButton}>
        <Text style={type.label}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ingredientText: { flex: 1, gap: 2 },
  swap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexDirection: 'row', gap: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.borderSubtle,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 0.5,
    borderColor: colors.borderDefault,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  struck: { textDecorationLine: 'line-through', color: colors.textTertiary },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 12 },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 9999,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});