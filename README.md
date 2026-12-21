# Championnat Gestionship

Application Android (tablettes et téléphones) pour gérer un concours **en direct** :
création du concours, jury (un seul jury ou plusieurs tables de **2 juges**), suivi des participants
(inscrits → arrivés → en cours → terminés), écran speaker, saisie des notes par les juges et classement live.

## Stack choisie (et pourquoi)

| Choix | Pourquoi |
|---|---|
| **Expo SDK 58 / React Native / TypeScript** | Un seul code pour téléphones et tablettes, APK généré sans Android Studio (EAS Build) |
| **Expo Router** | Navigation par fichiers dans `src/app/` |
| **Firebase Firestore** | Synchro temps réel (`onSnapshot`) entre tous les appareils, gratuit pour un événement, reprend tout seul après une coupure Wi-Fi |
| **Connexion anonyme Firebase** | Pas de compte à créer pour les juges, mais la base n'est pas ouverte à tout Internet |
| **Mode démo local** | L'APK fonctionne sans aucune config (données sur l'appareil seulement) pour tester l'interface |

La config Firebase se saisit **dans l'app** (écran *Synchronisation*) : le même APK marche avec n'importe quel projet Firebase, sans recompiler.

## Les écrans

| Écran | Pour qui | Ce qu'il fait |
|---|---|---|
| Accueil | Régie | Créer un concours à partir d'une grille (Pizza 1000 pts ou simple), 1 table ou plus |
| Gestion | Régie | Types de jury (ex. J Fab, J Pizza, J Cuisine) et leur grille (catégorie, critère, points max), composition d'une table (ex. 1 Fab + 1 Pizza + 2 Cuisine), noms des juges par table |
| Participants | Régie / accueil | Ajout à la main ou **import Excel (.xlsx) / CSV**, Arrivé → Démarrer → Terminer, forfait, changement de table, message au speaker, suivi des juges ayant noté |
| Juge | Chaque juge | Choisit sa table et son siège (mémorisé). Voit le candidat en piste sur sa table, note chaque critère de **sa** grille **sur 100**, voit la conversion en points, valide. Peut corriger. Ne voit jamais les notes des autres |
| Speaker | Speaker | En piste et à suivre par table, message de la régie, derniers passages. **Aucune note** ; le classement n'apparaît que si la régie le publie (bouton *Publier*) |
| Affichage public | Écran de salle | En piste, prochains passages avec **horaire estimé** (durée moyenne mesurée). Aucun score ni classement |
| Classement | Régie | Classement live, filtre par catégorie, détail par type de jury et par juge |

**Calcul** (d'après la grille « Résultats Bdx ») : le juge saisit un % par critère, converti en points
(`points = % × points max / 100`, ex. 80 % de Rondeur sur 30 = 24). Total d'un juge = somme de ses critères.
Si plusieurs juges ont le même type (ex. 2 juges Cuisine), on prend leur moyenne. Note finale = somme des types
(Fab 250 + Pizza 450 + Cuisine 300 = 1000). Ex-aequo = même rang.

**Import des inscriptions** : 1re feuille du fichier, 1re ligne = en-têtes. Colonnes reconnues : *Dossard*, *Nom*,
*Prénom*, *Club / Établissement / Restaurant / Pizzeria*, *Catégorie*. CSV en UTF-8 ou Windows-1252 (export Excel FR).

## Coupure Wi-Fi / Internet

Chaque écriture (note d'un juge, arrivée, départ, fin de passage…) est **d'abord enregistrée sur la tablette**
(AsyncStorage, qui est une base SQLite sur Android), puis envoyée à Firestore. Elle n'est **supprimée de la
tablette qu'une fois confirmée par le serveur**. Si le réseau tombe ou si la tablette redémarre, rien n'est perdu :
les écritures repartent toutes seules, dans l'ordre, au retour du réseau ou au prochain lancement.
L'en-tête affiche `● Synchronisé` ou `⏳ N en attente d'envoi`. Code : `src/lib/firebase.ts` (outbox).

Limite : pendant la coupure, chaque tablette ne voit que ses propres modifications (pas celles des autres).

## Données (Firestore)

```
contests/{contestId}                         concours + types de jury/grilles + sièges + tables + message speaker
contests/{contestId}/participants/{id}       dossard, nom, club, catégorie, statut, table, horodatages
contests/{contestId}/scores/{pid_table_seat} une note par juge et par participant (% par critère + points)
```

## Lancer en développement

```bash
npm install
npx expo start          # puis "a" pour un émulateur/appareil Android
npm run typecheck
```

## Construire l'APK

**Option A – dans le cloud Expo (le plus simple, rien à installer)**

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile apk
```
À la fin, EAS donne un lien/QR code pour télécharger l'APK et l'installer sur les tablettes.

**Option B – en local** (Android Studio / SDK + JDK 17 installés)

```bash
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
# APK : android/app/build/outputs/apk/release/app-release.apk
```

## Brancher Firebase (synchro entre appareils)

1. <https://console.firebase.google.com> → *Ajouter un projet*.
2. *Build → Firestore Database* → *Créer* (mode production), région `eur3`.
3. *Build → Authentication* → *Commencer* → activer **Anonyme**.
4. *Firestore → Règles* : coller le contenu de [`firestore.rules`](firestore.rules) → *Publier*.
5. *Paramètres du projet → Vos applications* → ajouter une app **Web** (</>), copier le bloc `firebaseConfig`.
6. Dans l'app, sur chaque appareil : bandeau du haut → *Direct multi-appareils (Firebase)* → coller le bloc → *Enregistrer*.

## Limites du prototype

- Pas encore de rôles : tout appareil configuré peut tout faire. Le blocage des notes pour le speaker est fait à l'écran, pas encore dans les règles Firestore.
- Pas d'export PDF/CSV des résultats.
