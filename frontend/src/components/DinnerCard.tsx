import { Pressable, Text, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import type { DinnerRecipe } from '../api/dinner_service';
import Clock from '../assets/dinner/clock.svg';
import ForkKnife from '../assets/dinner/fork-knife.svg';
import { glassArch, sun } from '../assets/dinner/markup';
import { CARD_SHADOW, SmallButton, TODAY_COLORS } from './today/TodayParts';

// Figma "Dinner card": a fixed 429 tall, with the actions pinned to the bottom. It fills the section's width:
// Figma's 321 leaves room to peek at a second idea when swiping, and there's only one idea for now.
const CARD_HEIGHT = 429;
const SKY_HEIGHT = 147;

/** The midday sky placeholder (until food photography): sky gradient, glow, sun and the glass arch. */
function SkyPlaceholder() {
  return (
    <View style={{ height: SKY_HEIGHT, overflow: 'hidden' }} pointerEvents="none">
      <LinearGradient
        colors={[TODAY_COLORS.skyTop, 'rgba(254,242,224,0.8)', 'rgba(254,242,224,0.8)', 'rgba(254,242,224,0)']}
        locations={[0, 0.55, 0.88, 1]}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <Svg width="100%" height={SKY_HEIGHT} viewBox="0 0 320 147" preserveAspectRatio="none" style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient
            id="dinnerSkyGlow"
            cx="0"
            cy="0"
            r="10"
            gradientUnits="userSpaceOnUse"
            gradientTransform="matrix(19.2 0 0 16.66 160 64)"
          >
            <Stop offset="0" stopColor={TODAY_COLORS.skyGlow} stopOpacity={0.9} />
            <Stop offset="0.4" stopColor={TODAY_COLORS.skyGlow} stopOpacity={0.35} />
            <Stop offset="1" stopColor={TODAY_COLORS.skyGlow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="320" height="147" fill="url(#dinnerSkyGlow)" />
      </Svg>
      {/* The 56pt sun sits in a 96pt export (room for its glow), centred, 36pt from the top */}
      <View style={{ position: 'absolute', top: 22, left: '50%', marginLeft: -48 }}>
        <SvgXml xml={sun} />
      </View>
      <View style={{ position: 'absolute', top: 88, left: '50%', marginLeft: -420.5 }}>
        <SvgXml xml={glassArch} />
      </View>
    </View>
  );
}

function MetaItem({ icon, label }: { icon: 'time' | 'servings'; label: string }) {
  const Icon = icon === 'time' ? Clock : ForkKnife;
  return (
    <View className="flex-row items-center gap-2">
      <Icon width={16} height={16} />
      <Text className="font-figtree text-[12px] leading-4 text-remetra-text-secondary">{label}</Text>
    </View>
  );
}

/** Today's proposed dinner. Never says which component the dinner is testing. */
export function DinnerCard({
  recipe,
  onOpen,
  onMakeThis,
  onSwap,
  onNotTonight,
}: {
  recipe: DinnerRecipe;
  onOpen: () => void;
  onMakeThis: () => void;
  onSwap: () => void;
  onNotTonight: () => void;
}) {
  const ingredientLine = recipe.ingredients.map((ingredient) => ingredient.name).join(', ');
  const servings =
    recipe.servings == null ? null : `${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'}`;
  const minutes = recipe.total_minutes == null ? null : `${recipe.total_minutes} min`;

  return (
    <View style={[{ height: CARD_HEIGHT, borderRadius: 24 }, CARD_SHADOW]} className="w-full bg-white">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Tonight’s dinner: ${recipe.title}`}
        onPress={onOpen}
        className="flex-1 overflow-hidden rounded-card border-[0.5px] border-remetra-line-subtle"
      >
        <SkyPlaceholder />

        <View className="flex-1 gap-3 px-6 pb-6">
          <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-text-primary">
            Tonight’s dinner
          </Text>
          <Text numberOfLines={2} className="font-prata text-[20px] leading-7 text-remetra-text-primary">
            {recipe.title}
          </Text>

          {minutes || servings ? (
            <View className="flex-row gap-4">
              {minutes ? <MetaItem icon="time" label={minutes} /> : null}
              {servings ? <MetaItem icon="servings" label={servings} /> : null}
            </View>
          ) : null}

          <Text numberOfLines={1} className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            {ingredientLine}
          </Text>

          <View className="flex-1" />

          <View className="gap-[10px] py-1">
            <SmallButton label="Make this" type="primary" onPress={onMakeThis} className="w-full" />
            <View className="flex-row gap-2">
              <SmallButton label="Swap something" onPress={onSwap} className="flex-1" />
              <SmallButton label="Not tonight" onPress={onNotTonight} className="flex-1" />
            </View>
          </View>
        </View>
      </Pressable>
    </View>
  );
}
