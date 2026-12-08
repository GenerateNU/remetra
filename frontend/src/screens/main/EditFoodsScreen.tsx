/**
 * Edit "Foods you avoid / suspect / eat" from Profile, with the same chips as onboarding.
 *
 * The backend saves all three lists in one call, so this loads the current groups for every list,
 * changes only the one being edited, and sends all three back.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lock } from 'lucide-react-native';
import { BackButton, PillButton, Sky } from '../../components/profile/ProfileKit';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { ChoiceChip } from '../onboarding/OnboardingChrome';
import { ingredientService, IngredientLabelsPayload } from '../../api/ingredient_service';
import { CELIAC, EXCLUSION_CATALOG, LOCKED_GLUTEN, REGULAR_OPTIONS, SUSPICION_OPTIONS } from '../../store/onboardingStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';

export type FoodListKind = keyof IngredientLabelsPayload;

const COPY: Record<FoodListKind, { title: string; subtitle: string; options: readonly string[]; removable: boolean }> = {
  avoid: {
    title: 'Foods you avoid',
    subtitle: 'We’ll never put these in a dinner.',
    options: EXCLUSION_CATALOG,
    removable: true,
  },
  suspect: {
    title: 'Foods you suspect',
    subtitle: 'These give us a starting nudge, not a verdict. Suspicions are often wrong, and that’s okay.',
    options: SUSPICION_OPTIONS,
    removable: true,
  },
  safe: {
    title: 'Foods you eat',
    subtitle: 'Tap the groups you already eat. Only these can show up in your dinners.',
    options: REGULAR_OPTIONS,
    removable: false,
  },
};

export function EditFoodsScreen() {
  const fontsReady = useAskFonts();
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const { kind } = useRoute<RouteProp<MainStackParamList, 'EditFoods'>>().params;
  const copy = COPY[kind];
  const disease = useAuthStore((s) => s.user.disease);
  const glutenLocked = kind === 'avoid' && disease.includes(CELIAC);

  const [saved, setSaved] = useState<IngredientLabelsPayload | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    ingredientService
      .getLabels()
      .then((labels) => {
        if (!active) return;
        setSaved(labels);
        setSelected(labels[kind]);
      })
      .catch(() => active && setLoadError(true));
    return () => {
      active = false;
    };
  }, [kind]);

  if (!fontsReady) return <View className="flex-1 bg-white" />;

  // Show any saved group that isn't one of this screen's usual chips, so saving never drops it
  const chips = [...copy.options, ...selected.filter((label) => !copy.options.includes(label))];
  const isOn = (label: string) => selected.includes(label) || (glutenLocked && label === LOCKED_GLUTEN);

  const toggle = (label: string) => {
    if (glutenLocked && label === LOCKED_GLUTEN) return;
    setSelected((current) => (current.includes(label) ? current.filter((l) => l !== label) : [...current, label]));
  };

  const save = async () => {
    if (!saved) return;
    setSaving(true);
    setSaveError('');
    const list = glutenLocked && !selected.includes(LOCKED_GLUTEN) ? [...selected, LOCKED_GLUTEN] : selected;
    try {
      await ingredientService.replaceLabels({ ...saved, [kind]: list });
      navigation.goBack();
    } catch {
      setSaveError('Couldn’t save your changes. Please try again.');
      setSaving(false);
    }
  };

  return (
    <View className="flex-1 bg-white">
      <Sky />
      <ScrollView
        contentContainerClassName="gap-5 px-6"
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="pb-5">
          <BackButton onPress={() => navigation.goBack()} />
        </View>
        <Text accessibilityRole="header" className="font-prata text-[32px] leading-[48px] text-remetra-text-primary">
          {copy.title}
        </Text>
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{copy.subtitle}</Text>

        {loadError ? (
          <Text className="font-figtree text-[14px] leading-5 text-remetra-rose">
            Couldn’t load your foods. Go back and try again.
          </Text>
        ) : !saved ? (
          <ActivityIndicator color="#3B2A24" />
        ) : (
          <>
            {glutenLocked ? (
              <View className="flex-row items-start gap-3 rounded-2xl bg-remetra-canvas px-4 py-3">
                <Lock size={18} color="#7a7068" strokeWidth={1.75} style={{ marginTop: 1 }} />
                <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">
                  Gluten stays off your plan because you have celiac disease.
                </Text>
              </View>
            ) : null}
            <View className="flex-row flex-wrap gap-3">
              {chips.map((label) => (
                <ChoiceChip
                  key={label}
                  label={label}
                  selected={isOn(label)}
                  removable={copy.removable && !(glutenLocked && label === LOCKED_GLUTEN)}
                  onPress={() => toggle(label)}
                />
              ))}
            </View>
            {saveError ? <Text className="font-figtree text-[14px] leading-5 text-remetra-rose">{saveError}</Text> : null}
            <PillButton label="Save" onPress={save} loading={saving} />
          </>
        )}
      </ScrollView>
    </View>
  );
}
