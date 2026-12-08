import { Pressable, ScrollView, Text, View } from 'react-native';
import type { FoodItem } from '../../types/logs';
import { InfoNote, SectionTitle, SmallButton } from './TodayParts';

interface Props {
  foods: FoodItem[];
  /** Log starts a food log with that meal selected. */
  onLog: (food: FoodItem) => void;
  /** View History opens the list of everything logged so far. */
  onViewHistory: () => void;
}

/** How many saved meals the row shows. */
export const MAX_MEALS = 5;

/** Saved meals (the user's foods), newest first: the order GET /food/ returns and addFood keeps. */
export function YourMeals({ foods, onLog, onViewHistory }: Props) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <SectionTitle>Your meals</SectionTitle>
        {/* Shown even with no saved meals: history also has symptoms and one-off meals */}
        <Pressable accessibilityRole="button" accessibilityLabel="View History" onPress={onViewHistory} hitSlop={8}>
          <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">
            View History
          </Text>
        </Pressable>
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
