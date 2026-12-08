/** Lets code outside screens (like notification taps) move around the app. */
import { createNavigationContainerRef, StackActions } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

// Long enough for the native stack's back animation to finish
const BACK_ANIMATION_MS = 450;

/**
 * Go back to the main tabs, then run. The log sheet lives on the tabs, and iOS won't show a sheet
 * from a screen that's covered by another (like Profile → Notifications).
 */
export function backToTabsThen(run: () => void): void {
  const state = navigationRef.isReady() ? navigationRef.getRootState() : undefined;
  const onTabs = state?.routes[state.index]?.name === 'Tabs';
  const tabsInStack = state?.routes.some((route) => route.name === 'Tabs') ?? false;
  if (onTabs || !tabsInStack) {
    // Already there, or not signed in/onboarded yet (the sheet shows once the tabs appear)
    run();
    return;
  }
  navigationRef.dispatch(StackActions.popTo('Tabs'));
  setTimeout(run, BACK_ANIMATION_MS);
}
