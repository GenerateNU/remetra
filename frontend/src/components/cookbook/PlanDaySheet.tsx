import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { DayMeals, MEAL_LABELS, MEAL_TYPES, MealType, PlannedDay, mealPlanService } from '../../api/meal_plan_service';
import { RECIPE_PAGE_SIZE, RecipeSummary, recipeService } from '../../api/recipe_service';
import { colors, shadow, type, ui } from '../cookbookTheme';
import { RecipeCard } from '../RecipeCard';
import { weekdayName } from './WeekDays';

/** Favorites first, then recipes for this meal, then everything else, each in the API's order. */
export function sortForMeal(recipes: RecipeSummary[], meal: MealType): RecipeSummary[] {
  const rank = (r: RecipeSummary) => (r.is_favorite ? 0 : r.meal_type?.toLowerCase() === meal ? 1 : 2);
  return recipes
    .map((recipe, index) => ({ recipe, index }))
    .sort((a, b) => rank(a.recipe) - rank(b.recipe) || a.index - b.index)
    .map(({ recipe }) => recipe);
}

/** The first open meal of the day, or breakfast if all three are planned. */
export function firstOpenMeal(meals: DayMeals): MealType {
  return MEAL_TYPES.find((meal) => meals[meal] === null) ?? 'breakfast';
}

interface PlanDaySheetProps {
  day: PlannedDay;
  today: string; // past days are read-only
  onClose: () => void;
  onChanged: () => void; // a meal was planned or cleared, so the week should reload
  onOpenRecipe: (recipeId: string) => void;
  onFavoriteChange?: (recipeId: string, isFavorite: boolean) => void;
}

/** "Plan Tuesday": pick a recipe for breakfast, lunch, and dinner on one day. */
export function PlanDaySheet({ day, today, onClose, onChanged, onOpenRecipe, onFavoriteChange }: PlanDaySheetProps) {
  const dayName = weekdayName(day.date);
  const readOnly = day.date < today;
  const [meals, setMeals] = useState<DayMeals>(day.meals);
  const [meal, setMeal] = useState<MealType>(() => firstOpenMeal(day.meals));
  const [recipes, setRecipes] = useState<RecipeSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    if (readOnly) return;
    const id = ++request.current;
    recipeService.listRecipes({ prefer_meal: meal, offset: 0, limit: RECIPE_PAGE_SIZE }).then(
      (page) => {
        if (request.current !== id) return;
        setRecipes(page.items);
        setTotal(page.total);
        setLoadError(null);
      },
      (e) => {
        if (request.current === id) setLoadError(e instanceof Error ? e.message : 'Failed to load recipes.');
      }
    );
  }, [readOnly, reloadKey, meal]);

  const loadMore = async () => {
    if (!recipes || loadingMore || recipes.length >= total) return;
    const id = request.current;
    const offset = recipes.length;
    setLoadingMore(true);
    try {
      const page = await recipeService.listRecipes({ prefer_meal: meal, offset, limit: RECIPE_PAGE_SIZE });
      if (request.current !== id) return;
      setRecipes((current) => {
        const seen = new Set((current ?? []).map((recipe) => recipe.id));
        return [...(current ?? []), ...page.items.filter((recipe) => !seen.has(recipe.id))];
      });
      setTotal(page.total);
    } catch (e) {
      if (request.current === id) setSaveError(e instanceof Error ? e.message : 'Failed to load recipes.');
    } finally {
      if (request.current === id) setLoadingMore(false);
    }
  };

  const selectMeal = (next: MealType) => {
    if (next === meal) return;
    setMeal(next);
    setRecipes(null);
    setTotal(0);
    setLoadError(null);
    setSaveError(null);
  };

  const plan = async (recipe: RecipeSummary) => {
    if (savingId) return;
    setSavingId(recipe.id);
    setSaveError(null);
    try {
      const planned = await mealPlanService.planMeal(day.date, meal, recipe.id);
      const next = { ...meals, [meal]: planned.recipe };
      setMeals(next);
      onChanged();
      // Move on to the next open meal so planning a whole day is three taps
      const open = MEAL_TYPES.find((m) => next[m] === null);
      if (open) setMeal(open);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Couldn't plan that meal.");
    } finally {
      setSavingId(null);
    }
  };

  const clear = async () => {
    setSaveError(null);
    try {
      await mealPlanService.clearMeal(day.date, meal);
      setMeals({ ...meals, [meal]: null });
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Couldn't clear that meal.");
    }
  };

  // Flip the heart on the list and on the planned card. They are separate copies of the recipe.
  const applyFavorite = (recipeId: string, value: boolean) => {
    setRecipes((list) => list?.map((r) => (r.id === recipeId ? { ...r, is_favorite: value } : r)) ?? null);
    setMeals((current) => {
      const next = { ...current };
      for (const key of MEAL_TYPES) {
        const plannedRecipe = next[key];
        if (plannedRecipe?.id === recipeId) next[key] = { ...plannedRecipe, is_favorite: value };
      }
      return next;
    });
  };

  const toggleFavorite = async (recipe: RecipeSummary) => {
    const next = !recipe.is_favorite;
    applyFavorite(recipe.id, next);
    onFavoriteChange?.(recipe.id, next);
    try {
      if (recipe.is_favorite) await recipeService.removeFavorite(recipe.id);
      else await recipeService.addFavorite(recipe.id);
    } catch {
      applyFavorite(recipe.id, recipe.is_favorite);
      onFavoriteChange?.(recipe.id, recipe.is_favorite);
    }
  };

  const planned = meals[meal];
  const label = MEAL_LABELS[meal];

  const renderPlanned = () => {
    if (!planned) {
      return readOnly ? <Text style={[type.body, styles.secondary]}>Nothing was planned for {label.toLowerCase()}.</Text> : null;
    }
    return (
      <View style={styles.plannedBlock}>
        <RecipeCard
          recipe={planned}
          onPress={() => onOpenRecipe(planned.id)}
          onToggleFavorite={() => toggleFavorite(planned)}
        />
        {!readOnly ? (
          <TouchableOpacity onPress={clear} hitSlop={8} accessibilityRole="button" style={styles.clear}>
            <Text style={[type.label, styles.secondary]}>Clear {label.toLowerCase()}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const renderList = () => {
    if (readOnly) return null;
    if (loadError) {
      return (
        <View style={styles.message}>
          <Text style={[type.body, { textAlign: 'center' }]}>{loadError}</Text>
          <TouchableOpacity
            onPress={() => {
              setRecipes(null);
              setLoadError(null);
              setReloadKey((key) => key + 1);
            }}
            style={ui.smallButton}
          >
            <Text style={type.label}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!recipes) {
      return <ActivityIndicator color={colors.textTertiary} style={styles.message} />;
    }
    const choices = recipes.filter((r) => r.id !== planned?.id);
    if (choices.length === 0 && recipes.length >= total) {
      return (
        <View style={styles.message}>
          <Text style={[type.body, styles.secondary, { textAlign: 'center' }]}>No recipes fit your profile yet.</Text>
        </View>
      );
    }
    const more = recipes.length < total;
    return (
      <>
        {planned ? <Text style={type.overline}>Swap for another</Text> : null}
        <FlatList
          data={choices}
          keyExtractor={(recipe) => recipe.id}
          style={styles.list}
          contentContainerStyle={{ gap: 10 }}
          initialNumToRender={8}
          windowSize={5}
          onEndReached={more ? loadMore : undefined}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <View style={savingId && savingId !== item.id ? styles.dimmed : undefined}>
              <RecipeCard recipe={item} onPress={() => plan(item)} onToggleFavorite={() => toggleFavorite(item)} />
            </View>
          )}
          ListFooterComponent={
            more ? (
              <TouchableOpacity onPress={loadMore} disabled={loadingMore} style={styles.more} accessibilityRole="button">
                {loadingMore ? (
                  <ActivityIndicator color={colors.textTertiary} />
                ) : (
                  <Text style={type.label}>{`Show more (${recipes.length} of ${total})`}</Text>
                )}
              </TouchableOpacity>
            ) : undefined
          }
        />
      </>
    );
  };

  const anyPlanned = MEAL_TYPES.some((m) => meals[m] !== null);
  const closeLabel = readOnly || anyPlanned ? 'Done' : `Leave ${dayName} open`;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, readOnly ? null : styles.sheetTall]}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            <Text style={type.titleLarge}>{readOnly ? dayName : `Plan ${dayName}`}</Text>
            <Text style={[type.body, styles.secondary]}>
              {readOnly ? 'What you planned for this day.' : 'Pick a recipe for each meal. You can change it any time.'}
            </Text>
          </View>

          <View style={styles.chips}>
            {MEAL_TYPES.map((option) => {
              const selected = option === meal;
              return (
                <TouchableOpacity
                  key={option}
                  onPress={() => selectMeal(option)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${MEAL_LABELS[option]}${meals[option] ? ', planned' : ''}`}
                  style={[styles.chip, selected ? styles.chipSelected : styles.chipDefault]}
                >
                  {meals[option] ? <Check size={16} color={colors.textPrimary} /> : null}
                  <Text style={selected ? type.label : type.body}>{MEAL_LABELS[option]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {saveError ? <Text style={[type.bodySmall, { color: colors.triggerText }]}>{saveError}</Text> : null}

          {renderPlanned()}
          {renderList()}

          <TouchableOpacity onPress={onClose} style={styles.textButton} accessibilityRole="button">
            <Text style={type.label}>{closeLabel}</Text>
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
  sheetTall: { height: '78%' },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 9999, backgroundColor: colors.borderSubtle },
  head: { gap: 4 },
  secondary: { color: colors.textSecondary },
  chips: { flexDirection: 'row', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 0.5,
  },
  chipDefault: { backgroundColor: colors.white, borderColor: colors.borderSubtle, ...shadow },
  chipSelected: { backgroundColor: colors.muted, borderColor: colors.borderSubtle },
  plannedBlock: { gap: 8 },
  clear: { alignSelf: 'flex-start' },
  list: { flexGrow: 1, flexShrink: 1 },
  more: { alignItems: 'center', paddingVertical: 12 },
  message: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  dimmed: { opacity: 0.5 },
  textButton: { height: 36, alignItems: 'center', justifyContent: 'center' },
});
