/** Figma "Intensity slider": 1–10, dark fill, white thumb, Mild/Strong scale, value badge. */
import { useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Text, View } from 'react-native';
import { FieldLabel } from './SheetKit';

const MIN = 1;
const MAX = 10;
const THUMB = 28;

const THUMB_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 24,
  elevation: 4,
};

export function IntensitySlider({
  value,
  onChange,
  label = 'How strong was it?',
}: {
  value: number;
  onChange: (value: number) => void;
  label?: string;
}) {
  const [width, setWidth] = useState(0);

  const pick = (e: GestureResponderEvent) => {
    const usable = Math.max(1, width - THUMB);
    const ratio = Math.min(1, Math.max(0, (e.nativeEvent.locationX - THUMB / 2) / usable));
    const next = Math.round(MIN + ratio * (MAX - MIN));
    if (next !== value) onChange(next);
  };

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const thumbLeft = ((value - MIN) / (MAX - MIN)) * Math.max(0, width - THUMB);

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <FieldLabel>{label}</FieldLabel>
        <View className="rounded-full bg-remetra-line-subtle px-3 py-1">
          <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
            {value}
          </Text>
        </View>
      </View>

      <View
        className="h-7 justify-center"
        onLayout={onLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: MIN, max: MAX, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') onChange(Math.min(MAX, value + 1));
          if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(MIN, value - 1));
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        // Keep the drag when the sheet's scroll view would otherwise take it
        onResponderTerminationRequest={() => false}
        onResponderGrant={pick}
        onResponderMove={pick}
      >
        <View pointerEvents="none" className="h-2 rounded-full bg-remetra-line-subtle" />
        <View
          pointerEvents="none"
          className="absolute left-0 h-2 rounded-full bg-remetra-ink"
          style={{ width: thumbLeft + THUMB / 2 }}
        />
        <View
          pointerEvents="none"
          className="absolute h-7 w-7 rounded-full border-[0.5px] border-remetra-text-primary bg-white"
          style={{ left: thumbLeft, ...THUMB_SHADOW }}
        />
      </View>

      <View className="flex-row justify-between">
        <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">Mild</Text>
        <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">Strong</Text>
      </View>
    </View>
  );
}
