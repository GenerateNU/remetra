import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { ChevronLeft, Utensils } from 'lucide-react-native';
import { RecipeDetail, RecipeIngredient, recipeService } from '../../api/recipe_service';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { colors, type, ui } from '../../components/cookbookTheme';
import { MadeItSheet } from '../../components/MadeItSheet';
import { IngredientChecklist, LoadError, RecipeMeta, StepList } from '../../components/RecipeSections';
import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { logRecipeAsEaten } from '../../utils/logRecipe';
import { useTonightsDinner } from '../../hooks/useTonightsDinner';
import { useDinnerStore } from '../../store/dinnerStore';
import { ingredientsAsEaten, swapLines } from '../../utils/dinner';

export function CookScreen() {
  useAskFonts();
  const params = useRoute<RouteProp<MainStackParamList, 'Cook'>>().params;
  if (params?.tonight) return <CookTonight />;
  return params?.recipeId ? <CookRecipe recipeId={params.recipeId} /> : <CookEmpty />;
}

/** Tonight's dinner from Today, with the kitchen swaps the user switched on. */
function CookTonight() {
  const { dinner, loading, day } = useTonightsDinner();
  const markMade = useDinnerStore((s) => s.markMade);

  if (loading) {
    return (
      <View style={ui.centered}>
        <ActivityIndicator size="large" color={colors.textTertiary} />
      </View>
    );
  }
  if (!dinner) return <CookEmpty />;
  const { recipe } = dinner;

  const handleSave = async (timestamp: Date) => {
    await logRecipeAsEaten({ title: recipe.title, ingredients: ingredientsAsEaten(recipe, day.swapsOn) }, timestamp);
    markMade(timestamp);
  };

  return (
    <CookView
      title={recipe.title}
      totalMinutes={recipe.total_minutes ?? null}
      servings={recipe.servings}
      ingredients={recipe.ingredients}
      steps={recipe.steps}
      swaps={swapLines(recipe, day.swapsOn)}
      onSave={handleSave}
    />
  );
}

function CookEmpty() {
  const navigation = useAppNavigation();
  return (
    <View style={ui.centered}>
      <View style={ui.emptyIcon}>
        <Utensils size={22} color={colors.textSecondary} />
      </View>
      <Text style={[type.titleMedium, { textAlign: 'center' }]}>Nothing to cook right now.</Text>
      <TouchableOpacity onPress={() => navigation.navigate('Tabs')} style={ui.smallButton}>
        <Text style={type.label}>Back to Today</Text>
      </TouchableOpacity>
    </View>
  );
}

function CookRecipe({ recipeId }: { recipeId: string }) {
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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

  const handleSave = (timestamp: Date) => logRecipeAsEaten(recipe, timestamp);

  return (
    <CookView
      title={recipe.title}
      totalMinutes={recipe.total_minutes}
      servings={recipe.servings}
      ingredients={recipe.ingredients}
      steps={recipe.steps}
      onSave={handleSave}
    />
  );
}

function CookView({
  title,
  totalMinutes,
  servings,
  ingredients,
  steps,
  swaps,
  onSave,
}: {
  title: string;
  totalMinutes: number | null;
  servings: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  swaps?: Record<string, string>;
  onSave: (timestamp: Date) => Promise<void>;
}) {
  const navigation = useAppNavigation();
  const [showMadeIt, setShowMadeIt] = useState(false);

  // A failed save throws, so the sheet stays open and says so
  const handleSave = async (timestamp: Date) => {
    await onSave(timestamp);
    setShowMadeIt(false);
    // Spec: Save → Today
    navigation.navigate('Tabs');
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityLabel="Back"
          style={[ui.backButton, styles.back]}
        >
          <ChevronLeft size={20} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={{ gap: 12 }}>
          <Text style={type.titleLarge}>{title}</Text>
          <RecipeMeta totalMinutes={totalMinutes} servings={servings} />
        </View>

        <IngredientChecklist ingredients={ingredients} swaps={swaps} />
        <StepList steps={steps} />
      </ScrollView>

      <View style={ui.actionBar}>
        <TouchableOpacity onPress={() => setShowMadeIt(true)} style={ui.primaryButton}>
          <Text style={type.button}>I made it</Text>
        </TouchableOpacity>
      </View>

      {showMadeIt ? <MadeItSheet onClose={() => setShowMadeIt(false)} onSave={handleSave} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingTop: 62, paddingHorizontal: 24, paddingBottom: 140, gap: 28 },
  back: { alignSelf: 'flex-start' },
});