import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Check, ChevronLeft, Heart, Search, X } from 'lucide-react-native';
import type { PlannedDay } from '../../api/meal_plan_service';
import { RECIPE_PAGE_SIZE, RecipeSummary, recipeService } from '../../api/recipe_service';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { colors, shadow, type, ui } from '../../components/cookbookTheme';
import { CookbookSky } from '../../components/MealArt';
import { PlanDaySheet } from '../../components/cookbook/PlanDaySheet';
import { WeekMealsCard } from '../../components/cookbook/WeekMealsCard';
import { useWeekPlan } from '../../components/cookbook/useWeekPlan';
import { RecipeCard } from '../../components/RecipeCard';
import { useAppNavigation } from '../../navigation/hooks';

type Tab = 'library' | 'favorites';

interface Chip {
  label: string;
  max_minutes?: number;
  meal_type?: string;
}

const CHIPS: Chip[] = [
  { label: 'All' },
  { label: '20 min or less', max_minutes: 20 },
  { label: 'Breakfast', meal_type: 'breakfast' },
  { label: 'Lunch', meal_type: 'lunch' },
  { label: 'Dinner', meal_type: 'dinner' },
];

export function CookbookScreen() {
  useAskFonts();
  const navigation = useAppNavigation();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('library');
  const [chip, setChip] = useState<Chip>(CHIPS[0]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const request = useRef(0);
  const weekPlan = useWeekPlan();
  const [planningDay, setPlanningDay] = useState<PlannedDay | null>(null);

  const query = search.trim();
  const searching = query.length > 0;
  const maxMinutes = !searching && tab === 'library' ? chip.max_minutes : undefined;
  const mealType = !searching && tab === 'library' ? chip.meal_type : undefined;
  const favoritesOnly = !searching && tab === 'favorites' ? true : undefined;

  const listFilters = useMemo(
    () => ({
      search: searching ? query : undefined,
      max_minutes: maxMinutes,
      meal_type: mealType,
      favorites_only: favoritesOnly || undefined,
      limit: RECIPE_PAGE_SIZE,
    }),
    [searching, query, maxMinutes, mealType, favoritesOnly]
  );

  const resetList = () => {
    setLoading(true);
    setRecipes([]);
    setTotal(0);
    setError(null);
  };

  // State is only set once the request settles, like HistoryScreen
  useEffect(() => {
    const id = ++request.current;
    recipeService.listRecipes({ ...listFilters, offset: 0 }).then(
      (page) => {
        if (request.current !== id) return;
        setRecipes(page.items);
        setTotal(page.total);
        setError(null);
        setLoading(false);
        setLoadingMore(false);
      },
      (e) => {
        if (request.current !== id) return;
        setError(e instanceof Error ? e.message : 'Failed to load recipes.');
        setLoading(false);
      }
    );
  }, [listFilters, reloadKey]);

  const loadMore = () => {
    if (loading || loadingMore || recipes.length >= total) return;
    const id = request.current;
    const offset = recipes.length;
    setLoadingMore(true);
    recipeService.listRecipes({ ...listFilters, offset }).then(
      (page) => {
        if (request.current !== id) return;
        setRecipes((current) => {
          const seen = new Set(current.map((recipe) => recipe.id));
          return [...current, ...page.items.filter((recipe) => !seen.has(recipe.id))];
        });
        setTotal(page.total);
        setLoadingMore(false);
      },
      () => {
        if (request.current === id) setLoadingMore(false);
      }
    );
  };

  const retry = () => {
    resetList();
    setReloadKey((key) => key + 1);
  };

  const toggleFavorite = async (recipe: RecipeSummary) => {
    const next = !recipe.is_favorite;
    try {
      if (recipe.is_favorite) await recipeService.removeFavorite(recipe.id);
      else await recipeService.addFavorite(recipe.id);
      setRecipes((list) => {
        if (favoritesOnly && !next) return list.filter((item) => item.id !== recipe.id);
        return list.map((item) => (item.id === recipe.id ? { ...item, is_favorite: next } : item));
      });
      if (favoritesOnly && !next) setTotal((count) => Math.max(0, count - 1));
    } catch {
      setError('Failed to update favorite.');
    }
  };

  const patchFavorite = (recipeId: string, isFavorite: boolean) => {
    setRecipes((list) => list.map((item) => (item.id === recipeId ? { ...item, is_favorite: isFavorite } : item)));
  };

  const renderEmpty = () => {
    if (loading) {
      return <ActivityIndicator size="large" color={colors.textTertiary} style={{ marginTop: 40 }} />;
    }
    if (error) {
      return (
        <View style={styles.empty}>
          <Text style={[type.body, { textAlign: 'center' }]}>{error}</Text>
          <TouchableOpacity onPress={retry} style={ui.smallButton}>
            <Text style={type.label}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (searching) {
      return (
        <View style={styles.empty}>
          <Text style={[type.titleMedium, { textAlign: 'center' }]}>Nothing for “{query}”</Text>
          <Text style={[type.body, styles.emptyText]}>
            Nothing that fits your profile matches. Try an ingredient instead.
          </Text>
        </View>
      );
    }
    if (tab === 'favorites') {
      return (
        <View style={styles.empty}>
          <View style={ui.emptyIcon}>
            <Heart size={22} color={colors.textSecondary} />
          </View>
          <Text style={[type.titleMedium, { textAlign: 'center' }]}>No favorites yet</Text>
          <Text style={[type.body, styles.emptyText]}>Tap the heart on any recipe to keep it here.</Text>
          <TouchableOpacity
            onPress={() => {
              resetList();
              setTab('library');
            }}
            style={ui.smallButton}
          >
            <Text style={type.label}>Browse recipes</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.empty}>
        <Text style={[type.body, styles.emptyText]}>No recipes match these filters.</Text>
      </View>
    );
  };

  const more = recipes.length < total;

  return (
    <View style={styles.screen}>
      <CookbookSky />
      <View style={styles.header}>
        {/* Temporary: the Cookbook opens from History until the nav bar's Cookbook tab lands. Remove with the History button. */}
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityLabel="Back"
          style={[ui.backButton, styles.back]}
        >
          <ChevronLeft size={20} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.topBar}>
          <Text style={type.overline}>Recipes that fit your profile</Text>
          <Text style={type.titleLarge}>Cookbook</Text>
        </View>

        <View style={styles.search}>
          <Search size={20} color={colors.textTertiary} />
          <TextInput
            value={search}
                onChangeText={(value) => {
                  resetList();
                  setSearch(value);
                }}
            placeholder="Search recipes or ingredients"
            placeholderTextColor={colors.textTertiary}
            style={[type.bodyLarge, styles.searchInput]}
            returnKeyType="search"
          />
          {searching ? (
            <TouchableOpacity
              onPress={() => {
                resetList();
                setSearch('');
              }}
              accessibilityLabel="Clear search"
              hitSlop={8}
            >
              <X size={18} color={colors.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {!searching ? (
          <View style={styles.segmented}>
            {(['library', 'favorites'] as Tab[]).map((value) => {
              const selected = tab === value;
              return (
                <TouchableOpacity
                  key={value}
                  onPress={() => {
                    resetList();
                    setTab(value);
                  }}
                  style={[styles.segment, selected && styles.segmentSelected]}
                >
                  <Text style={[type.label, { color: selected ? colors.textPrimary : colors.textSecondary }]}>
                    {value === 'library' ? 'Library' : 'Favorites'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {!searching && tab === 'library' ? (
          <View style={styles.chips}>
            {CHIPS.map((option) => {
              const selected = chip.label === option.label;
              return (
                <TouchableOpacity
                  key={option.label}
                  onPress={() => {
                    resetList();
                    setChip(option);
                  }}
                  style={[styles.chip, selected ? styles.chipSelected : styles.chipDefault]}
                >
                  {selected ? <Check size={16} color={colors.textPrimary} /> : null}
                  <Text style={selected ? type.label : type.body}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {!searching && tab === 'library' ? (
          <WeekMealsCard
            week={weekPlan.week}
            error={weekPlan.error}
            onRetry={weekPlan.reload}
            onPressDay={setPlanningDay}
          />
        ) : null}

        {error && recipes.length > 0 ? <Text style={[type.bodySmall, { textAlign: 'center' }]}>{error}</Text> : null}
      </View>
      <FlatList
        data={loading && recipes.length === 0 ? [] : recipes}
        keyExtractor={(recipe) => recipe.id}
        style={styles.list}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        windowSize={5}
        onEndReached={more ? loadMore : undefined}
        onEndReachedThreshold={0.4}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListEmptyComponent={renderEmpty}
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
        renderItem={({ item }) => (
          <RecipeCard
            recipe={item}
            onPress={() => navigation.navigate('RecipeDetail', { recipeId: item.id })}
            onToggleFavorite={() => toggleFavorite(item)}
          />
        )}
      />

      {planningDay && weekPlan.week ? (
        <PlanDaySheet
          day={planningDay}
          today={weekPlan.week.today}
          onClose={() => setPlanningDay(null)}
          onChanged={weekPlan.reload}
          onFavoriteChange={patchFavorite}
          onOpenRecipe={(recipeId) => {
            setPlanningDay(null);
            navigation.navigate('RecipeDetail', { recipeId });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  list: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 140 },
  header: { paddingTop: 54, paddingHorizontal: 16, gap: 16, marginBottom: 16 },
  more: { alignItems: 'center', paddingTop: 16 },
  topBar: { paddingHorizontal: 8, paddingVertical: 12, gap: 4 },
  back: { alignSelf: 'flex-start', marginLeft: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 9999,
    borderWidth: 0.5,
    borderColor: colors.glassStroke,
    backgroundColor: colors.glass,
    ...shadow,
  },
  searchInput: { flex: 1, paddingVertical: 0 },
  segmented: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 9999, backgroundColor: colors.muted },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 9999 },
  segmentSelected: {
    backgroundColor: colors.white,
    shadowColor: '#3B2924',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 0.5,
  },
  chipDefault: { backgroundColor: 'rgba(255,255,255,0.68)', borderColor: colors.white, ...shadow },
  chipSelected: { backgroundColor: colors.muted, borderColor: colors.glassStroke },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 32, gap: 8 },
  emptyText: { color: colors.textSecondary, textAlign: 'center' },
});