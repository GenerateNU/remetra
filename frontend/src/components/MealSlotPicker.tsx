import { Pressable, Text, View } from 'react-native';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner';

const SLOTS: { key: MealSlot; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
];

/** Default slot for a time of day. */
export function slotForDate(date: Date): MealSlot {
  const h = date.getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  return 'dinner';
}

export function MealSlotPicker({ value, onChange }: { value: MealSlot; onChange: (slot: MealSlot) => void }) {
  return (
    <View className="flex-row rounded-full bg-remetra-line-subtle p-1" accessibilityRole="radiogroup">
      {SLOTS.map(({ key, label }) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            className={`flex-1 items-center rounded-full py-3 ${selected ? 'bg-white' : ''}`}
            style={selected ? { shadowColor: '#3b2a24', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : undefined}
          >
            <Text
              className={`font-figtree-semibold text-[16px] ${selected ? 'text-remetra-text-primary' : 'text-remetra-text-secondary'}`}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}