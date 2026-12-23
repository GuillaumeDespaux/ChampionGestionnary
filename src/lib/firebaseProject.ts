import type { FirebaseSettings } from './firebase';

/**
 * Projet Firebase du concours, prérempli dans l'app. Ces valeurs sont publiques (présentes dans toute app Firebase) :
 * ce sont les règles `firestore.rules` qui protègent les données. Ne jamais mettre ici une clé de compte de service.
 */
export const FIREBASE_PROJECT: FirebaseSettings = {
  apiKey: 'AIzaSyDo8h0NFtNv6uM1-Wki5_vVYEXjfD4vJus',
  projectId: 'championgestionnary',
  appId: '1:928483406667:web:d8e323821395ea683d6ece',
  authDomain: 'championgestionnary.firebaseapp.com',
};
