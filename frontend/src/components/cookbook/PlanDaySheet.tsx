import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { mealPlanService } from '../../api/meal_plan_service';
import { RecipeSummary, recipeService } from '../../api/recipe_service';
import { colors, type, ui } from '../cookbookTheme';
import { RecipeCard } from '../RecipeCard';
import { weekdayName } from './WeekDays';

/** Favorites first, then dinners, then everything else, each alphabetical as the API sends them. */
export function sortForDinner(recipes: RecipeSummary[]): RecipeSummary[] {
  const rank = (r: RecipeSummary) => (r.is_favorite ? 0 : r.meal_type?.toLowerCase() === 'dinner' ? 1 : 2);
  return recipes
    .map((recipe, index) => ({ recipe, index }))
    .sort((a, b) => rank(a.recipe) - rank(b.recipe) || a.index - b.index)
    .map(({ recipe }) => recipe);
}

interface PlanDaySheetProps {
  date: string; // YYYY-MM-DD
  onClose: () => void;
  onPlanned: () => void;
}

/** "Plan Tuesday": pick a recipe for that day's dinner. Opened from an open day in the week row. */
export function PlanDaySheet({ date, onClose, onPlanned }: PlanDaySheetProps) {
  const day = weekdayName(date);
  const [recipes, setRecipes] = useState<RecipeSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    recipeService.listRecipes().then(
      (data) => {
        if (cancelled) return;
        setRecipes(sortForDinner(data));
        setLoadError(null);
      },
      (e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Failed to load recipes.');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const plan = async (recipe: RecipeSummary) => {
    if (savingId) return;
    setSavingId(recipe.id);
    setSaveError(null);
    try {
      await mealPlanService.planDay(date, recipe.id);
      onPlanned();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Couldn't plan that day.");
      setSavingId(null);
    }
  };

  // Flip the heart right away, and put it back if the request fails
  const toggleFavorite = async (recipe: RecipeSummary) => {
    const flip = (value: boolean) =>
      setRecipes((list) => list?.map((r) => (r.id === recipe.id ? { ...r, is_favorite: value } : r)) ?? null);
    flip(!recipe.is_favorite);
    try {
      if (recipe.is_favorite) await recipeService.removeFavorite(recipe.id);
      else await recipeService.addFavorite(recipe.id);
    } catch {
      flip(recipe.is_favorite);
    }
  };

  const renderList = () => {
    if (loadError) {
      return (
        <View style={styles.message}>
          <Text style={[type.body, { textAlign: 'center' }]}>{loadError}</Text>
          <TouchableOpacity onPress={() => setReloadKey((key) => key + 1)} style={ui.smallButton}>
            <Text style={type.label}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!recipes) {
      return <ActivityIndicator color={colors.textTertiary} style={styles.message} />;
    }
    if (recipes.length === 0) {
      return (
        <View style={styles.message}>
          <Text style={[type.body, styles.secondary, { textAlign: 'center' }]}>
            No recipes fit your profile yet.
          </Text>
        </View>
      );
    }
    return (
      <FlatList
        data={recipes}
        keyExtractor={(recipe) => recipe.id}
        style={styles.list}
        contentContainerStyle={{ gap: 10 }}
        renderItem={({ item }) => (
          <View style={savingId && savingId !== item.id ? styles.dimmed : undefined}>
            <RecipeCard recipe={item} onPress={() => plan(item)} onToggleFavorite={() => toggleFavorite(item)} />
          </View>
        )}
      />
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={`Leave ${day} open`} />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            <Text style={type.titleLarge}>Plan {day}</Text>
            <Text style={[type.body, styles.secondary]}>Pick a recipe for dinner. You can change it any time.</Text>
          </View>

          {saveError ? <Text style={[type.bodySmall, { color: colors.triggerText }]}>{saveError}</Text> : null}

          {renderList()}

          <TouchableOpacity onPress={onClose} style={styles.textButton} accessibilityRole="button">
            <Text style={type.label}>Leave {day} open</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: 12,
    paddingHorizontal: 24,
    paddingBottom: 40,
    gap: 16,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 9999, backgroundColor: colors.borderSubtle },
  head: { gap: 4 },
  secondary: { color: colors.textSecondary },
  list: { flexGrow: 0 },
  message: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  dimmed: { opacity: 0.5 },
  textButton: { height: 36, alignItems: 'center', justifyContent: 'center' },
});
