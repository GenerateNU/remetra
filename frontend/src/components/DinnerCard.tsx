import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight } from 'lucide-react-native';
import { dinnerService, TonightsDinner } from '../api/dinner_service';
import { clock, forkKnife, glassArch, sun } from '../assets/dinner/markup';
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

const PREVIEW_GLOW_SIZE = 44;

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

function SkyPlaceholder() {
  return (
    <View className="h-[147px] overflow-hidden" pointerEvents="none">
      <LinearGradient
        colors={['#fce6c4', 'rgba(254,242,224,0.8)', 'rgba(254,242,224,0.8)', 'rgba(254,242,224,0)']}
        locations={[0, 0.55, 0.88, 1]}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <Svg
        width="100%"
        height="147"
        viewBox="0 0 360 147"
        preserveAspectRatio="none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      >
        <Defs>
          <RadialGradient
            id="dinnerSkyGlow"
            cx="0"
            cy="0"
            r="10"
            gradientUnits="userSpaceOnUse"
            gradientTransform="matrix(21.6 0 0 16.66 180 64)"
          >
            <Stop offset="0" stopColor="#FFD98A" stopOpacity={0.9} />
            <Stop offset="0.4" stopColor="#FFD98A" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#FFD98A" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="360" height="147" fill="url(#dinnerSkyGlow)" />
      </Svg>
      <View style={{ position: 'absolute', top: 22, left: '50%', marginLeft: -67.5 }}>
        <SvgXml xml={sun} />
      </View>
      <View style={{ position: 'absolute', top: 88, left: '50%', marginLeft: -440 }}>
        <SvgXml xml={glassArch} />
      </View>
    </View>
  );
}

function MetaItem({ icon, label }: { icon: string; label: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <SvgXml xml={icon} />
      <Text className="font-figtree text-[12px] leading-4 text-remetra-text-secondary">{label}</Text>
    </View>
  );
}

export function DinnerCard({
  dinner,
  onMakeThis,
  onSwap,
  onNotTonight,
}: {
  dinner: TonightsDinner;
  onMakeThis: () => void;
  onSwap: () => void;
  onNotTonight: () => void;
}) {
  const ingredientLine = dinner.ingredients.map((ingredient) => ingredient.name).join(', ');
  const servingsLabel =
    dinner.servings == null
      ? null
      : `${dinner.servings} ${dinner.servings === 1 ? 'serving' : 'servings'}`;

  return (
    <View className="h-[519px] rounded-3xl bg-white" style={CARD_SHADOW}>
      <View className="flex-1 overflow-hidden rounded-3xl border-[0.5px] border-remetra-line-subtle">
        <SkyPlaceholder />

        <View className="flex-1 gap-3 px-6 pb-6">
          <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-text-primary">
            Tonight’s dinner
          </Text>
          <Text numberOfLines={2} className="font-prata text-[20px] leading-7 text-remetra-text-primary">
            {dinner.recipe.title}
          </Text>

          {dinner.minutes != null || servingsLabel ? (
            <View className="flex-row gap-4">
              {dinner.minutes != null ? <MetaItem icon={clock} label={`${dinner.minutes} min`} /> : null}
              {servingsLabel ? <MetaItem icon={forkKnife} label={servingsLabel} /> : null}
            </View>
          ) : null}

          <Text numberOfLines={1} className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            {ingredientLine}
          </Text>

          <View className="flex-1" />

          <View className="gap-[10px] py-1">
            <PillButton label="Make this" size="small" onPress={onMakeThis} className="w-full" />
            <View className="flex-row gap-2">
              <PillButton label="Swap something" size="small" variant="secondary" onPress={onSwap} className="flex-1" />
              <PillButton label="Not tonight" size="small" variant="secondary" onPress={onNotTonight} className="flex-1" />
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
