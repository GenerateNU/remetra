import { ClerkProvider } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { useNetInfo } from '@react-native-community/netinfo';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { RootNavigator } from './src/navigation/RootNavigator';
import { ClerkSessionBridge } from './src/auth/ClerkSessionBridge';
import { clerkKeyProblem } from './src/auth/clerkKey';
import { NoConnectionScreen } from './src/screens/NoConnectionScreen';
import { configureNotifications } from './src/notifications/notificationSetup';
import { CheckInResponder } from './src/notifications/useCheckInResponses';
import { NotGreatSheet } from './src/components/checkIn/NotGreatSheet';
import { AiConsentGate } from './src/components/consent/AiConsentGate';
import { AppMessageScreen } from './src/components/AppMessageScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import "./global.css";

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const keyProblem = clerkKeyProblem(publishableKey, {
  isDev: __DEV__,
  allowTestKey: process.env.EXPO_PUBLIC_ALLOW_CLERK_TEST_KEY === 'true',
});
if (keyProblem) {
  console.error(keyProblem);
}

configureNotifications().catch((e) => console.warn('Notification setup failed', e));

export default function App() {
  const netInfo = useNetInfo();

  if (keyProblem || !publishableKey) {
    return (
      <SafeAreaProvider>
        <AppMessageScreen
          title="Remetra can't start"
          message={__DEV__ ? keyProblem ?? '' : "This version of the app isn't set up correctly. Please update to the latest version."}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <KeyboardProvider>
          <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
            <ClerkSessionBridge />
            <CheckInResponder />
            {netInfo.isConnected === false ? <NoConnectionScreen /> : <RootNavigator />}
            <NotGreatSheet />
            <AiConsentGate />
          </ClerkProvider>
        </KeyboardProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
