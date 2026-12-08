import { useContext } from 'react';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AuthStackParamList } from './stacks/AuthStack';
import type { OnboardingStackParamList } from './stacks/OnboardingStack';
import type { MainStackParamList } from './stacks/MainStack';

export type AppParamList = AuthStackParamList & OnboardingStackParamList & MainStackParamList;

export const useAppNavigation = () =>
  useNavigation<NativeStackNavigationProp<AppParamList>>();

/**
 * Height of the floating tab bar, which tab screens draw behind and must leave room for at the bottom of their
 * scroll content. 0 outside a tab navigator (e.g. a screen rendered on its own in a test).
 */
export const useTabBarClearance = () => useContext(BottomTabBarHeightContext) ?? 0;
