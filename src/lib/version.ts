import Constants from 'expo-constants';

/** Version de l'app (app.json → expo.version). À augmenter avant chaque APK distribué. */
export const APP_VERSION = Constants.expoConfig?.version ?? '';
