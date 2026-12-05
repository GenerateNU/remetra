/** "How strong was it?": a 1 to 10 slider from Mild to Strong. Drag or tap the track. */
import { useState } from 'react';
import { GestureResponderEvent, Text, View } from 'react-native';

const MIN = 1;
const MAX = 10;
const THUMB = 28;

export function valueAt(x: number, width: number): number {
  if (width <= 0) return MIN;
  const ratio = Math.min(1, Math.max(0, x / width));
  return Math.round(MIN + ratio * (MAX - MIN));
}

export function IntensitySlider({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const [width, setWidth] = useState(0);
  const ratio = (value - MIN) / (MAX - MIN);

  // The fill and thumb ignore touches, so locationX is always measured from the track's left edge
  const update = (event: GestureResponderEvent) => {
    const next = valueAt(event.nativeEvent.locationX, width);
    if (next !== value) onChange(next);
  };

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">How strong was it?</Text>
        <View className="rounded-full bg-remetra-line-subtle px-2.5 py-0.5">
          <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{value}</Text>
        </View>
      </View>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="How strong was it?"
        accessibilityValue={{ min: MIN, max: MAX, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') onChange(Math.min(MAX, value + 1));
          if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(MIN, value - 1));
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={update}
        onResponderMove={update}
        onResponderTerminationRequest={() => false}
        className="h-8 justify-center"
      >
        <View pointerEvents="none" className="h-1.5 w-full rounded-full bg-remetra-line-subtle" />
        <View pointerEvents="none" className="absolute h-1.5 rounded-full bg-remetra-text-primary" style={{ width: `${ratio * 100}%` }} />
        <View
          pointerEvents="none"
          className="absolute rounded-full border-[0.5px] border-remetra-chip-line bg-white"
          style={{
            width: THUMB,
            height: THUMB,
            left: `${ratio * 100}%`,
            marginLeft: -THUMB * ratio,
            shadowColor: '#3B2924',
            shadowOpacity: 0.12,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          }}
        />
      </View>
      <View className="flex-row justify-between">
        <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">Mild</Text>
        <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">Strong</Text>
      </View>
    </View>
  );
}
