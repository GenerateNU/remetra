import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { ChevronLeft, TriangleAlert } from 'lucide-react-native';
import { FlaggedIngredient, RecipeDetail, recipeService } from '../../api/recipe_service';import { useAskFonts } from '../../components/ask/useAskFonts';
import { AddToWeekSection } from '../../components/cookbook/AddToWeekSection';
import { colors, type, ui } from '../../components/cookbookTheme';
import { MadeItSheet } from '../../components/MadeItSheet';
import { MealArt } from '../../components/MealArt';
import { IngredientChecklist, LoadError, RecipeMeta, StepList } from '../../components/RecipeSections';
import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { logRecipeAsEaten } from '../../utils/logRecipe';

export function RecipeDetailScreen() {
  useAskFonts();
  const navigation = useAppNavigation();
  const { width } = useWindowDimensions();
  const { recipeId } = useRoute<RouteProp<MainStackParamList, 'RecipeDetail'>>().params;
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [showMadeIt, setShowMadeIt] = useState(false);
  const [logged, setLogged] = useState(false);

  // State is only set once the request settles, like HistoryScreen
  useEffect(() => {
    let cancelled = false;
    recipeService.getRecipe(recipeId).then(
      (data) => {
        if (cancelled) return;
        setRecipe(data);
        setError(null);
      },
      (e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Failed to load recipe.');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [recipeId, reloadKey]);

  if (error) {
    return (
      <LoadError
        message={error}
        onRetry={() => {
          setError(null);
          setReloadKey((key) => key + 1);
        }}
      />
    );
  }

  if (!recipe) {
    return (
      <View style={ui.centered}>
        <ActivityIndicator size="large" color={colors.textTertiary} />
      </View>
    );
  }

  const flagged = recipe.flagged_ingredients;
  const triggerMessage = (ingredient: FlaggedIngredient) =>
    ingredient.family
      ? `${ingredient.name} is in the ${ingredient.family} family. Do you want to replace it?`
      : `Do you want to replace ${ingredient.name.toLowerCase()}?`;

  const handleSave = async (timestamp: Date) => {
    await logRecipeAsEaten(recipe, timestamp);
    setShowMadeIt(false);
    setLogged(true);
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <MealArt mealType={recipe.meal_type} width={width} height={320} layout="hero" />

        <View style={styles.body}>
          <View style={{ gap: 12 }}>
            <Text style={type.overline}>From your cookbook</Text>
            <Text style={type.titleLarge}>{recipe.title}</Text>
            <RecipeMeta totalMinutes={recipe.total_minutes} servings={recipe.servings} />
          </View>

          <AddToWeekSection recipe={recipe} />

          <IngredientChecklist ingredients={recipe.ingredients}>
            {flagged.map((ingredient) => (
              <View key={ingredient.name} style={styles.triggerNote}>
                <TriangleAlert size={18} color={colors.triggerText} />
                <Text style={[type.body, { flex: 1 }]}>{triggerMessage(ingredient)}</Text>
              </View>
            ))}
          </IngredientChecklist>

          <StepList steps={recipe.steps} />
        </View>
      </ScrollView>

      <TouchableOpacity
        onPress={() => navigation.goBack()}
        accessibilityLabel="Back"
        style={[ui.backButton, styles.back]}
      >
        <ChevronLeft size={20} color={colors.textPrimary} />
      </TouchableOpacity>

      <View style={ui.actionBar}>
        <TouchableOpacity onPress={() => setShowMadeIt(true)} style={ui.primaryButton}>
          <Text style={type.button}>{logged ? 'Logged ✓' : 'Log as eaten'}</Text>
        </TouchableOpacity>
      </View>

      {showMadeIt ? <MadeItSheet onClose={() => setShowMadeIt(false)} onSave={handleSave} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { marginTop: -70, paddingHorizontal: 24, paddingTop: 4, gap: 28 },
  back: { position: 'absolute', top: 62, left: 24 },
  triggerNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 0.5,
    borderColor: colors.triggerBorder,
    backgroundColor: colors.triggerBackground,
    marginVertical: 6,
  },
});