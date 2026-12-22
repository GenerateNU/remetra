import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CaretLeft from '../../assets/dinner/caret-left.svg';
import Clock from '../../assets/dinner/clock-18.svg';
import ForkKnife from '../../assets/dinner/fork-knife-18.svg';
import Info from '../../assets/dinner/info.svg';
import Leaf from '../../assets/dinner/leaf.svg';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { colors, type, ui } from '../../components/cookbookTheme';
import { MealArt } from '../../components/MealArt';
import { IngredientChecklist, LoadError, StepList } from '../../components/RecipeSections';
import { DinnerSwapSheet } from '../../components/today/DinnerSwapSheet';
import { LargeButton } from '../../components/today/TodayParts';
import { useTonightsDinner } from '../../hooks/useTonightsDinner';
import { useAppNavigation } from '../../navigation/hooks';
import { useAiConsentStore } from '../../store/aiConsentStore';
import { useDinnerStore } from '../../store/dinnerStore';
import { colors as palette } from '../../theme/palette';
import { swapLines } from '../../utils/dinner';


function MetaItem({ icon: Icon, label }: { icon: typeof Clock; label: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon width={18} height={18} />
      <Text style={[type.body, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

/**
 * Figma "07 Meal details": tonight's dinner in full, with quantities, applied kitchen swaps and steps.
 * Opened from the dinner card on Today, and straight after onboarding ("See tonight's dinner").
 */
export function TonightsDinnerScreen() {
  useAskFonts();
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { dinner, reason, loading, error, day, reload } = useTonightsDinner();
  const setSwap = useDinnerStore((s) => s.setSwap);
  const openAiConsent = useAiConsentStore((s) => s.open);
  const [swapping, setSwapping] = useState(false);

  // Straight after onboarding there's nothing underneath, so leaving opens the tabs
  const leave = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('Tabs');
  };

  const back = (
    <TouchableOpacity
      onPress={leave}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={[ui.backButton, styles.back, { top: insets.top + 8 }]}
    >
      <CaretLeft width={20} height={20} />
    </TouchableOpacity>
  );

  if (error && !dinner) {
    return (
      <View style={{ flex: 1 }}>
        <LoadError message={error} onRetry={reload} />
        {back}
      </View>
    );
  }

  if (loading) {
    return (
      <View style={ui.centered}>
        <ActivityIndicator size="large" color={colors.textTertiary} accessibilityLabel="Loading tonight’s dinner" />
        {back}
      </View>
    );
  }

  if (!dinner && reason === 'no_ai_consent') {
    return (
      <View style={ui.centered}>
        <Text style={[type.titleMedium, { textAlign: 'center' }]}>Dinner ideas use AI</Text>
        <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center' }]}>
          Turn on AI features and we’ll put together an idea for tonight.
        </Text>
        <LargeButton label="Turn on AI features" type="ghost" className="mt-2" onPress={openAiConsent} />
        {back}
      </View>
    );
  }

  if (!dinner && reason !== 'excluded') {
    // A new user arrives here straight from onboarding, often before their first dinner is written
    return (
      <View style={ui.centered}>
        <Text style={[type.titleMedium, { textAlign: 'center' }]}>Tonight’s dinner is on its way</Text>
        <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center' }]}>
          We’re putting together today’s idea. It should be ready soon.
        </Text>
        <LargeButton label="Check again" type="ghost" className="mt-2" onPress={reload} />
        {back}
      </View>
    );
  }

  if (!dinner) {
    return (
      <View style={ui.centered}>
        <Text style={[type.titleMedium, { textAlign: 'center' }]}>No ideas fit today</Text>
        <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center' }]}>
          Every idea for today includes something you’ve excluded. Eat whatever you like and add it to tonight’s log.
        </Text>
        <LargeButton
          label="Review what you’ve excluded"
          type="ghost"
          className="mt-2"
          onPress={() => navigation.navigate('EditFoods', { kind: 'avoid' })}
        />
        {back}
      </View>
    );
  }

  const { recipe } = dinner;
  const servings = recipe.servings == null ? null : `${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'}`;
  const openSwaps = () => setSwapping(true);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <MealArt mealType="dinner" width={width} height={320} layout="hero" />

        <View style={styles.body}>
          <View style={{ gap: 12 }}>
            <Text style={type.overline}>Tonight’s dinner</Text>
            <Text style={type.titleLarge}>{recipe.title}</Text>
            <View style={styles.meta}>
              {recipe.total_minutes != null ? <MetaItem icon={Clock} label={`${recipe.total_minutes} min`} /> : null}
              {servings ? <MetaItem icon={ForkKnife} label={servings} /> : null}
              {recipe.effort ? <MetaItem icon={Leaf} label={recipe.effort} /> : null}
            </View>
            {recipe.fit_note ? (
              <View style={styles.note}>
                <Info width={18} height={18} />
                <Text style={[type.bodySmall, { flex: 1, color: colors.textSecondary }]}>{recipe.fit_note}</Text>
              </View>
            ) : null}
          </View>

          <IngredientChecklist
            ingredients={recipe.ingredients}
            action={{ label: 'Swap something', onPress: openSwaps }}
            swaps={swapLines(recipe, day.swapsOn)}
          />

          <StepList steps={recipe.steps} />
        </View>
      </ScrollView>

      {back}

      <View style={[ui.actionBar, styles.actions]}>
        <LargeButton label="Swap something" type="secondary" onPress={openSwaps} className="flex-1" />
        <LargeButton label="Make this" onPress={() => navigation.navigate('Cook', { tonight: true })} className="flex-1" />
      </View>

      <DinnerSwapSheet
        visible={swapping}
        swaps={recipe.swaps ?? []}
        swapsOn={day.swapsOn}
        onChange={setSwap}
        onClose={() => setSwapping(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { marginTop: -70, paddingHorizontal: 24, paddingTop: 4, gap: 28 },
  back: { position: 'absolute', left: 24 },
  meta: { flexDirection: 'row', gap: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: palette['remetra-highlight-note'], // Figma highlight/background
  },
  actions: { flexDirection: 'row', gap: 12 },
});
