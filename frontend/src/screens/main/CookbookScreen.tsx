import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { useTabBarClearance } from '../../navigation/hooks';

/** Placeholder for the Cookbook tab until the cookbook itself is built. */
export function CookbookScreen() {
  useAskFonts();
  const insets = useSafeAreaInsets();
  const tabBarClearance = useTabBarClearance();

  return (
    <View testID="cookbook-screen" className="flex-1 bg-white">
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top,
          paddingHorizontal: 16,
          paddingBottom: tabBarClearance + 28,
          gap: 16,
        }}
      >
        <View className="px-2 py-3">
          <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">Cookbook</Text>
        </View>
        <View className="gap-2 rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-5">
          <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">Coming soon</Text>
          <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
            Recipes and meal ideas that fit what you’ve learned about your triggers will live here.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
