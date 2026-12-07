import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Heart, TriangleAlert } from 'lucide-react-native';
import { RecipeSummary } from '../api/recipe_service';
import { colors, type } from './cookbookTheme';
import { MealArt } from './MealArt';

export function formatTimeAndServings(recipe: RecipeSummary): string {
  const parts: string[] = [];
  if (recipe.total_minutes != null) parts.push(`${recipe.total_minutes} min`);
  if (recipe.servings != null) {
    parts.push(`${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'}`);
  }
  return parts.join(', ');
}

export function RecipeCard({
  recipe,
  onPress,
  onToggleFavorite,
}: {
  recipe: RecipeSummary;
  onPress: () => void;
  onToggleFavorite: () => void;
}) {
  const flagged = recipe.flagged_ingredients.length > 0;
  const meta = formatTimeAndServings(recipe);

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={styles.card}>
      <MealArt mealType={recipe.meal_type} width={76} height={76} radius={14} />
      <View style={styles.text}>
        <Text style={type.bodyBold} numberOfLines={2}>{recipe.title}</Text>
        {meta ? <Text style={type.bodySmall}>{meta}</Text> : null}
        {flagged ? (
          <View style={styles.flag}>
            <TriangleAlert size={14} color={colors.triggerText} />
            <Text style={[type.bodySmall, { color: colors.triggerText }]}>
                Has {recipe.flagged_ingredients.map((ingredient) => ingredient.name).join(', ').toLowerCase()}
            </Text>
          </View>
        ) : null}
      </View>
      <TouchableOpacity
        onPress={onToggleFavorite}
        hitSlop={8}
        accessibilityLabel={recipe.is_favorite ? `Remove ${recipe.title} from favorites` : `Add ${recipe.title} to favorites`}
      >
        <Heart size={22} color={colors.textPrimary} fill={recipe.is_favorite ? colors.textPrimary : 'none'} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
  },
  text: { flex: 1, gap: 4 },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});