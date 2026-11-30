import { ReactNode, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Prata_400Regular } from '@expo-google-fonts/prata';
import { Figtree_400Regular, Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../../api/client';
import { dinnerService, TonightsDinner } from '../../api/dinner_service';
import { DinnerCard } from '../../components/DinnerCard';
import { PillButton } from '../../components/PillButton';
import { useAppNavigation } from '../../navigation/hooks';
import { useBankStore } from '../../store/bankStore';

const LOAD_ERROR = 'Could not load tonight’s dinner. Please try again.';

function MessageCard({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl border border-remetra-line-subtle bg-white p-5">
      <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-primary">
        Tonight’s dinner
      </Text>
      <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">{title}</Text>
      <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{body}</Text>
      {children}
    </View>
  );
}

export function TonightsDinnerScreen() {
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const [fontsLoaded, fontError] = useFonts({
    Prata_400Regular,
    Figtree_400Regular,
    Figtree_600SemiBold,
  });
  const [dinner, setDinner] = useState<TonightsDinner | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // State is only set once the request settles, so the mount effect can call this directly
  const fetchDinner = useCallback(
    () =>
      dinnerService
        .getTonightsDinner()
        .then(
          (result) => {
            setDinner(result);
            setError(null);
          },
          (err) => setError(err instanceof ApiError ? err.message : LOAD_ERROR)
        )
        .finally(() => setLoading(false)),
    []
  );

  useEffect(() => {
    fetchDinner();
  }, [fetchDinner]);

  const retry = () => {
    setLoading(true);
    fetchDinner();
  };

  // Coming straight from onboarding there is nothing underneath, so the tabs replace this screen
  const leave = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('Tabs');
  };

  const openRecipe = (recipe: TonightsDinner['recipe']) => {
    Linking.openURL(recipe.source_url).catch(() => setError('Could not open the recipe.'));
  };

  // History opens the food log, pre-filled, when it sees a scanned food
  const logMeal = (meal: TonightsDinner) => {
    useBankStore.getState().setScannedFood({
      name: meal.recipe.title,
      ingredients: meal.ingredients.map((ingredient) => ingredient.name),
    });
    leave();
  };

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const renderBody = () => {
    if (loading) {
      return (
        <View className="items-center py-16">
          <ActivityIndicator color="#b5582f" accessibilityLabel="Loading tonight’s dinner" />
        </View>
      );
    }
    if (error && !dinner) {
      return (
        <MessageCard title="Something went wrong" body={error}>
          <PillButton label="Try again" onPress={retry} className="mt-1 w-full" />
        </MessageCard>
      );
    }
    if (!dinner) {
      return (
        <MessageCard
          title="No dinner yet"
          body="We’re still putting tonight’s dinner together. Check back a little later."
        >
          <PillButton label="Check again" variant="text" onPress={retry} className="w-full" />
        </MessageCard>
      );
    }
    return (
      <View className="gap-4">
        <DinnerCard
          dinner={dinner}
          onMakeThis={() => openRecipe(dinner.recipe)}
          onLogMeal={() => logMeal(dinner)}
          onNotTonight={leave}
        />
        {error ? (
          <Text className="text-center font-figtree text-[14px] leading-5 text-remetra-rose">{error}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-remetra-sheet">
      <StatusBar style="dark" />
      <LinearGradient
        colors={['#fdddcc', '#fef0e7', '#faf8f6']}
        locations={[0, 0.5, 1]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 340 }}
      />

      <View className="flex-row items-center gap-2 px-4 py-3" style={{ paddingTop: insets.top + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={leave}
          className="h-[38px] w-[38px] items-center justify-center rounded-full border border-remetra-line-subtle bg-white"
        >
          <ChevronLeft size={20} color="#3b2a24" strokeWidth={1.75} />
        </Pressable>
        <Text className="flex-1 text-center font-figtree-semibold text-[16px] leading-6 text-remetra-text-primary">
          Dinner
        </Text>
        <View className="h-[38px] w-[38px]" />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 24) }}
        showsVerticalScrollIndicator={false}
      >
        {renderBody()}
      </ScrollView>
    </View>
  );
}
