import { Pressable, Text, View, type ViewStyle } from 'react-native';

const GLASS_SHADOW: ViewStyle = {
  backgroundColor: 'rgba(255,255,255,0.68)',
  borderColor: 'rgba(255,255,255,0.75)',
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 4,
  elevation: 2,
};

export function SuggestionChips({
  items,
  onSelect,
  disabled = false,
  surface = 'solid',
}: {
  items: string[];
  onSelect: (item: string) => void;
  disabled?: boolean;
  surface?: 'glass' | 'solid';
}) {
  const glass = surface === 'glass';
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => onSelect(item)}
          className={`items-center justify-center rounded-full border px-4 py-2 ${
            glass ? '' : 'border-remetra-chip-line bg-white'
          }`}
          style={({ pressed }) => ({
            ...(glass ? GLASS_SHADOW : null),
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-primary">{item}</Text>
        </Pressable>
      ))}
    </View>
  );
}
