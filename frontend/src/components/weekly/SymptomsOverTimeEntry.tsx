import { Pressable, Text, View } from 'react-native';
import { ChartColumn } from 'lucide-react-native';
import CaretRightEntry from '../../assets/insights/caret-right-entry.svg';

/** Opens Figma spec "05 Symptoms over time". No Figma icon for it yet, so a matching line icon stands in. */
export function SymptomsOverTimeEntry({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      testID="symptoms-over-time-entry"
      onPress={onPress}
      accessibilityRole="button"
      className="w-full flex-row items-center gap-[12px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[16px]"
    >
      <View className="rounded-full bg-remetra-line-subtle p-[12px]">
        <ChartColumn size={20} color="#3b2a24" strokeWidth={1.5} />
      </View>
      <View className="flex-1 gap-[2px]">
        <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">Symptoms over time</Text>
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
          Each week’s symptoms, with counts and average severity
        </Text>
      </View>
      <CaretRightEntry width={16} height={16} />
    </Pressable>
  );
}
