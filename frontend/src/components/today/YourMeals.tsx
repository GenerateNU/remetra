import { Pressable, ScrollView, Text, View } from 'react-native';
import type { FoodItem } from '../../types/logs';
import { InfoNote, SectionTitle, SmallButton } from './TodayParts';

interface Props {
  foods: FoodItem[];
  /** Log starts a food log with that meal selected. */
  onLog: (food: FoodItem) => void;
  /** Add extras does the same, ready for a note on what was added this time. */
  onAddExtras: (food: FoodItem) => void;
  /** See all opens the food log's full list of saved meals. */
  onSeeAll: () => void;
}

/** How many saved meals the row shows; See all opens the full list. */
export const MAX_MEALS = 10;

/** Saved meals (the user's foods), newest first: the order GET /food/ returns and addFood keeps. */
export function YourMeals({ foods, onLog, onAddExtras, onSeeAll }: Props) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <SectionTitle>Your meals</SectionTitle>
        {foods.length > 0 && (
          <Pressable accessibilityRole="button" accessibilityLabel="See all meals" onPress={onSeeAll} hitSlop={8}>
            <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">
              See all
            </Text>
          </Pressable>
        )}
      </View>
      {foods.length === 0 ? (
        <InfoNote>Save meals you eat often, then log them again in one tap.</InfoNote>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
          {foods.slice(0, MAX_MEALS).map((food) => (
            <View
              key={food.id}
              className="w-[220px] gap-2 rounded-meal border-[0.5px] border-remetra-line-subtle bg-white p-4"
            >
              <Text numberOfLines={1} className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
                {food.name}
              </Text>
              <Text numberOfLines={1} className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
                {food.ingredients.join(', ')}
              </Text>
              <View className="flex-row gap-2 pt-1">
                <SmallButton
                  type="text"
                  label="Add extras"
                  accessibilityLabel={`Log ${food.name} with extras`}
                  onPress={() => onAddExtras(food)}
                  className="flex-1 px-0"
                />
                <SmallButton
                  type="primary"
                  label="Log"
                  accessibilityLabel={`Log ${food.name} again`}
                  onPress={() => onLog(food)}
                  className="flex-1"
                />
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
