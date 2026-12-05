import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { useAuth } from '@clerk/expo';
import { useAuthStore } from '../store/useAuthStore';
import { AuthStack } from './stacks/AuthStack';
import { OnboardingStack } from './stacks/OnboardingStack';
import { MainStack } from './stacks/MainStack';
import { navigationRef } from './navigationRef';

export const RootNavigator = () => {
  const { isLoaded, isSignedIn } = useAuth();
  const hasCompletedOnboarding = useAuthStore((s) => s.hasCompletedOnboarding);
  const [hydrated, setHydrated] = useState(() => useAuthStore.persist.hasHydrated());

  useEffect(() => {
    if (hydrated) return;
    return useAuthStore.persist.onFinishHydration(() => setHydrated(true));
  }, [hydrated]);

  // Only block on the very first load. If Clerk briefly reports !isLoaded later (e.g. while it signs
  // out a leftover session), swapping in the spinner would unmount the navigator and send the user
  // back to the first screen, losing the form they were filling in.
  const [hasLoaded, setHasLoaded] = useState(false);
  if (hydrated && isLoaded && !hasLoaded) setHasLoaded(true);

  if (!hasLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color="#b2939b" />
      </View>
    );
  }

  const renderStack = () => {
    if (!isSignedIn) return <AuthStack />;
    if (!hasCompletedOnboarding) return <OnboardingStack />;
    return <MainStack />;
  };

  return (
    <NavigationContainer ref={navigationRef}>
      {renderStack()}
    </NavigationContainer>
  );
};
