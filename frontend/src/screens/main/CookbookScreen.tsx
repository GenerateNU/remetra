import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Check, ChevronLeft, Heart, Search, X } from 'lucide-react-native';
import { RecipeSummary, recipeService } from '../../api/recipe_service';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const weekPlan = useWeekPlan();
  const [planningDate, setPlanningDate] = useState<string | null>(null);

  const query = search.trim();
  const searching = query.length > 0;
  const maxMinutes = !searching && tab === 'library' ? chip.max_minutes : undefined;
  const mealType = !searching && tab === 'library' ? chip.meal_type : undefined;
  const favoritesOnly = !searching && tab === 'favorites' ? true : undefined;

  // State is only set once the request settles, like HistoryScreen
  useEffect(() => {
    let cancelled = false;
    recipeService
      .listRecipes({
        search: searching ? query : undefined,
        max_minutes: maxMinutes,
        meal_type: mealType,
        favorites_only: favoritesOnly,
      })
      .then(
        (data) => {
          if (cancelled) return;
          setRecipes(data);
          setError(null);
          setLoading(false);
        },
        (e) => {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : 'Failed to load recipes.');
          setLoading(false);
        }
      );
    return () => {
      cancelled = true;
    };
  }, [searching, query, maxMinutes, mealType, favoritesOnly, reloadKey]);

  const retry = () => {
    setError(null);
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  const toggleFavorite = async (recipe: RecipeSummary) => {
    try {
      if (recipe.is_favorite) {
        await recipeService.removeFavorite(recipe.id);
      } else {
        await recipeService.addFavorite(recipe.id);
      }
      setReloadKey((key) => key + 1);
    } catch {
      setError('Failed to update favorite.');
    }
  };

  const renderBody = () => {
    if (loading && recipes.length === 0) {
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
    if (recipes.length === 0) {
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
            <TouchableOpacity onPress={() => setTab('library')} style={ui.smallButton}>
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
    }
    return (
      <View style={{ gap: 12 }}>
        {recipes.map((recipe) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
            onToggleFavorite={() => toggleFavorite(recipe)}
          />
        ))}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <CookbookSky />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                {/* Temporary: the Cookbook opens from History until the nav bar's Cookbook tab lands. Remove with the History button. */}
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityLabel="Back"
          style={[ui.backButton, styles.back]}
        >
          <ChevronLeft size={20} color={colors.textPrimary} />
        </TouchableOpacity>

        {/* Top bar */}
        <View style={styles.topBar}>
          <Text style={type.overline}>Recipes that fit your profile</Text>
          <Text style={type.titleLarge}>Cookbook</Text>
        </View>

        {/* Search */}
        <View style={styles.search}>
          <Search size={20} color={colors.textTertiary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search recipes or ingredients"
            placeholderTextColor={colors.textTertiary}
            style={[type.bodyLarge, styles.searchInput]}
            returnKeyType="search"
          />
          {searching ? (
            <TouchableOpacity onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={8}>
              <X size={18} color={colors.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Library / Favorites and filters, hidden while searching as in the Figma */}
        {!searching ? (
          <View style={styles.segmented}>
            {(['library', 'favorites'] as Tab[]).map((value) => {
              const selected = tab === value;
              return (
                <TouchableOpacity
                  key={value}
                  onPress={() => setTab(value)}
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
                  onPress={() => setChip(option)}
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
            onPressDay={(day) => {
              if (day.recipe) navigation.navigate('RecipeDetail', { recipeId: day.recipe.id });
              else setPlanningDate(day.date);
            }}
          />
        ) : null}

        {renderBody()}
      </ScrollView>

      {planningDate ? (
        <PlanDaySheet
          date={planningDate}
          onClose={() => {
            setPlanningDate(null);
            setReloadKey((key) => key + 1); // favorites may have changed in the sheet
          }}
          onPlanned={() => {
            setPlanningDate(null);
            setReloadKey((key) => key + 1);
            weekPlan.reload();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingTop: 54, paddingHorizontal: 16, paddingBottom: 140, gap: 16 },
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