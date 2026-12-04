import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { BackgroundGradient } from '../../components/BackgroundGradient';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { useTabBarInset } from '../../navigation/FloatingTabBar';

/** Placeholder for the Cookbook tab until the cookbook itself is built. */
export function CookbookScreen() {
  const fontsReady = useAskFonts();
  const tabBarInset = useTabBarInset();

  if (!fontsReady) {
    return (
      <View className="flex-1 bg-white">
        <ActivityIndicator testID="cookbook-loading" color="#b2939b" style={{ marginTop: 120 }} />
      </View>
    );
  }

  return (
    <View testID="cookbook-screen" className="flex-1">
      <BackgroundGradient />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 64, paddingBottom: tabBarInset }}>
        <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">Cookbook</Text>
        <View className="mt-[24px] w-full gap-[8px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[20px]">
          <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">Coming soon</Text>
          <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
            Recipes and meal ideas that fit what you’ve learned about your triggers will live here.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
