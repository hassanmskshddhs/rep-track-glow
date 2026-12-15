import { registerRootComponent } from 'expo';

import App from './App';
import { installCrashHandler } from './src/crash';

// Before anything renders: a release build closes on an uncaught JS error, and
// that is exactly what "it just quits when I tap" looked like.
installCrashHandler();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
