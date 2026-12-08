import { registerRootComponent } from 'expo';

import App from './App';
// Defines the Android background task for check-in answers; it has to exist before the app starts
import './src/notifications/backgroundTask';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
