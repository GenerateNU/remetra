import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { ChevronLeft, Utensils } from 'lucide-react-native';
import { RecipeDetail, recipeService } from '../../api/recipe_service';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { colors, type, ui } from '../../components/cookbookTheme';
import { MadeItSheet } from '../../components/MadeItSheet';
import { IngredientChecklist, LoadError, RecipeMeta, StepList } from '../../components/RecipeSections';
import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { logRecipeAsEaten } from '../../utils/logRecipe';

export function CookScreen() {
  useAskFonts();
  const recipeId = useRoute<RouteProp<MainStackParamList, 'Cook'>>().params?.recipeId;
  return recipeId ? <CookRecipe recipeId={recipeId} /> : <CookEmpty />;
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
  const navigation = useAppNavigation();
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [showMadeIt, setShowMadeIt] = useState(false);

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

  const handleSave = async (timestamp: Date) => {
    await logRecipeAsEaten(recipe, timestamp);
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
          <Text style={type.titleLarge}>{recipe.title}</Text>
          <RecipeMeta totalMinutes={recipe.total_minutes} servings={recipe.servings} />
        </View>

        <IngredientChecklist ingredients={recipe.ingredients} />
        <StepList steps={recipe.steps} />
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