import { Pressable, Text, View } from 'react-native';
import type { KitchenSwap } from '../../api/dinner_service';
import ToggleOff from '../../assets/dinner/toggle-off.svg';
import ToggleOn from '../../assets/dinner/toggle-on.svg';
import { BottomSheet } from '../sheet/SheetKit';
import { LargeButton } from './TodayParts';

/** Figma "Toggle": on/off switch, near-black when on. */
function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  const Art = on ? ToggleOn : ToggleOff;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => onChange(!on)}
    >
      <Art width={44} height={27} />
    </Pressable>
  );
}

/** Figma "06 Swap sheet": common kitchen swaps for tonight's dinner, each with a toggle. */
export function DinnerSwapSheet({
  visible,
  swaps,
  swapsOn,
  onChange,
  onClose,
}: {
  visible: boolean;
  swaps: KitchenSwap[];
  swapsOn: string[];
  onChange: (ingredient: string, on: boolean) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {/* BottomSheet leaves 12pt under the grabber; Figma's sheet has 20 */}
      <View className="mt-2 gap-5 pb-4">
        <View className="gap-1.5">
          <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">Swap something</Text>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            {swaps.length > 0
              ? 'Common kitchen swaps. Use whichever suits you.'
              : 'There are no common kitchen swaps for tonight’s dinner.'}
          </Text>
        </View>

        {swaps.length > 0 ? (
          <View className="overflow-hidden rounded-[20px] border-[0.5px] border-remetra-line-subtle bg-white px-4">
            {swaps.map((swap, index) => {
              const on = swapsOn.includes(swap.ingredient);
              const title = `${swap.ingredient} → ${swap.swap}`;
              return (
                <View
                  key={swap.ingredient}
                  className={`flex-row items-center gap-3 py-3.5 ${
                    index < swaps.length - 1 ? 'border-b-[0.5px] border-remetra-line-subtle' : ''
                  }`}
                >
                  <View className="flex-1 gap-0.5">
                    <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{title}</Text>
                    <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">{swap.note}</Text>
                  </View>
                  <Toggle on={on} label={title} onChange={(next) => onChange(swap.ingredient, next)} />
                </View>
              );
            })}
          </View>
        ) : null}

        <LargeButton label="Done" type="accent" onPress={onClose} className="w-full" />
      </View>
    </BottomSheet>
  );
}
