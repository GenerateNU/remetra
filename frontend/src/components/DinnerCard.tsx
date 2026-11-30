import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { ChevronRight } from 'lucide-react-native';
import { dinnerService, TonightsDinner } from '../api/dinner_service';
import { PillButton } from './PillButton';

const CARD_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 24,
  elevation: 4,
};

const PREVIEW_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 3,
};

const GLOW_SIZE = 260;
const PREVIEW_GLOW_SIZE = 44;

// Stands in for a food photo until recipes come with one
function DinnerGlow() {
  return (
    <Svg width={GLOW_SIZE} height={GLOW_SIZE} viewBox="0 0 260 260" opacity={0.7}>
      <Defs>
        <RadialGradient id="dinnerGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#F26A5B" />
          <Stop offset="0.35" stopColor="#F7A35C" />
          <Stop offset="0.68" stopColor="#FFE3A6" stopOpacity={0.85} />
          <Stop offset="1" stopColor="#FFE3A6" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={130} cy={130} r={130} fill="url(#dinnerGlow)" />
    </Svg>
  );
}

function PreviewGlow() {
  return (
    <Svg width={PREVIEW_GLOW_SIZE} height={PREVIEW_GLOW_SIZE} viewBox="0 0 44 44">
      <Defs>
        <RadialGradient id="dinnerPreviewGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#F7A35C" stopOpacity={0.55} />
          <Stop offset="0.55" stopColor="#FFE3A6" stopOpacity={0.3} />
          <Stop offset="1" stopColor="#FFE3A6" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={22} cy={22} r={22} fill="url(#dinnerPreviewGlow)" />
    </Svg>
  );
}

export function DinnerCard({
  dinner,
  onMakeThis,
  onLogMeal,
  onNotTonight,
}: {
  dinner: TonightsDinner;
  onMakeThis: () => void;
  onLogMeal: () => void;
  onNotTonight: () => void;
}) {
  return (
    <View className="rounded-3xl bg-white" style={CARD_SHADOW}>
      <View className="overflow-hidden rounded-3xl">
        <View className="h-[200px] overflow-hidden bg-remetra-dawn" pointerEvents="none">
          <View style={{ position: 'absolute', top: -40, right: -49 }}>
            <DinnerGlow />
          </View>
        </View>

        <View className="gap-3 p-5">
          <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-primary">
            Tonight’s dinner
          </Text>
          <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">
            {dinner.recipe.title}
          </Text>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            {dinner.ingredients.map((ingredient) => ingredient.name).join(', ')}
          </Text>

          <View className="gap-2 py-1">
            <PillButton label="Make this" onPress={onMakeThis} className="w-full" />
            <View className="flex-row gap-2">
              <PillButton label="Log what I ate" variant="secondary" onPress={onLogMeal} />
              <PillButton label="Not tonight" variant="text" onPress={onNotTonight} className="flex-1" />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

export function TonightsDinnerPreview({ onPress }: { onPress: () => void }) {
  const [fontsLoaded, fontError] = useFonts({ Figtree_600SemiBold });
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dinnerService
      .getTonightsDinner()
      .then((dinner) => {
        if (active) setTitle(dinner?.recipe.title ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const label = title ?? 'See what’s for dinner';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tonight’s dinner: ${label}`}
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-3xl bg-white p-4"
      style={({ pressed }) => ({ ...PREVIEW_SHADOW, opacity: pressed ? 0.88 : 1 })}
    >
      <PreviewGlow />
      <View className="flex-1 gap-0.5">
        <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-primary">
          Tonight
        </Text>
        <Text numberOfLines={1} className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">
          {label}
        </Text>
      </View>
      <ChevronRight size={16} color="#7a7068" strokeWidth={2} />
    </Pressable>
  );
}
