import { useState } from 'react';
import { Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Mic, Plus, ScanBarcode, Search } from 'lucide-react-native';
import type { FoodItem } from '../../types/logs';
import { SectionTitle, SmallButton, TODAY_COLORS, TodayCard } from './TodayParts';

const MAX_RESULTS = 5;

interface Props {
  foods: FoodItem[];
  onSelectFood: (food: FoodItem) => void;
  onNewMeal: (name: string) => void;
  onScan: () => void;
}

function Tile({ label, Icon, onPress, disabled }: { label: string; Icon: typeof Mic; onPress?: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={disabled ? `${label}, coming soon` : label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      className="flex-1 items-center justify-center gap-1.5 rounded-tile bg-remetra-oat px-2 py-3"
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Icon size={22} color={TODAY_COLORS.textPrimary} strokeWidth={1.5} />
      <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">{label}</Text>
    </TouchableOpacity>
  );
}

/** Search saved foods, scan a barcode, or start a new one. Say it waits on voice logging. */
export function LogMealCard({ foods, onSelectFood, onNewMeal, onScan }: Props) {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const results = trimmed
    ? foods.filter((f) => f.name.toLowerCase().includes(trimmed.toLowerCase())).slice(0, MAX_RESULTS)
    : [];

  const pick = (food: FoodItem) => {
    setQuery('');
    onSelectFood(food);
  };
  const startNew = () => {
    setQuery('');
    onNewMeal(trimmed);
  };

  return (
    <TodayCard shadow>
      <SectionTitle>Log a meal</SectionTitle>

      <View className="h-12 flex-row items-center gap-2.5 rounded-full border-[0.5px] border-remetra-oat-line bg-white px-4">
        <Search size={20} color={TODAY_COLORS.textTertiary} strokeWidth={1.5} />
        <TextInput
          className="flex-1 font-figtree text-[16px] text-remetra-text-primary"
          placeholder="Search foods or dishes"
          placeholderTextColor={TODAY_COLORS.textTertiary}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          accessibilityLabel="Search foods or dishes"
        />
      </View>

      {trimmed.length > 0 && (
        <View>
          {results.map((food) => (
            <Pressable
              key={food.id}
              accessibilityRole="button"
              accessibilityLabel={`Log ${food.name}`}
              onPress={() => pick(food)}
              className="border-b-[0.5px] border-remetra-line-subtle py-3"
            >
              <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">{food.name}</Text>
              {food.ingredients.length > 0 && (
                <Text numberOfLines={1} className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
                  {food.ingredients.join(', ')}
                </Text>
              )}
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={startNew} className="flex-row items-center gap-2 py-3">
            <Plus size={16} color={TODAY_COLORS.textPrimary} />
            <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-primary">
              {results.length === 0 ? 'No matches. ' : ''}Save “{trimmed}” as a new meal
            </Text>
          </Pressable>
        </View>
      )}

      <View className="flex-row gap-2">
        <Tile label="Say it" Icon={Mic} disabled />
        <Tile label="Scan" Icon={ScanBarcode} onPress={onScan} />
      </View>

      <SmallButton type="ghost" label="Save a new meal" onPress={() => onNewMeal('')} className="self-start" />
    </TodayCard>
  );
}
