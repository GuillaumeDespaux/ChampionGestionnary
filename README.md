# Championnat Gestionship

Application Android (tablettes et téléphones) pour gérer un concours **en direct** :
création du concours, jury (un seul jury ou plusieurs tables de **2 juges**), suivi des participants
(inscrits → arrivés → en cours → terminés), écran speaker, saisie des notes par les juges et classement live.

## Installer l'app (Android)

<img src="docs/install-qr.png" alt="QR code pour télécharger l'APK" width="240">

<https://github.com/GuillaumeDespaux/ChampionGestionnary/releases/latest/download/championnat.apk>

1. Scanner le QR code avec l'appareil photo de la tablette ou du téléphone.
2. Se connecter à GitHub avec un compte **qui a accès à ce dépôt privé** (sinon la page affiche une erreur 404).
3. Télécharger `championnat.apk`.
4. Autoriser *Installer des applis inconnues* quand Android le demande.
5. Ouvrir le fichier téléchargé et toucher *Installer*.

**Publier une nouvelle version** : sur GitHub, *Releases → Draft a new release*, choisir un tag, joindre l'APK nommé
exactement `championnat.apk`, ne **pas** cocher *Set as a pre-release* (sinon le lien « latest » ne le trouve pas),
puis *Publish release*. Le QR code reste toujours le même. Il ne fonctionne qu'à partir de la première release publiée.

## Stack choisie (et pourquoi)

| Choix | Pourquoi |
|---|---|
| **Expo SDK 58 / React Native / TypeScript** | Un seul code pour téléphones et tablettes, APK généré sans Android Studio (EAS Build) |
| **Expo Router** | Navigation par fichiers dans `src/app/` |
| **Firebase Firestore** | Synchro temps réel (`onSnapshot`) entre tous les appareils, gratuit pour un événement, reprend tout seul après une coupure Wi-Fi |
| **Connexion anonyme Firebase** | Pas de compte à créer pour les juges, mais la base n'est pas ouverte à tout Internet |
| **Mode démo local** | L'APK fonctionne sans aucune config (données sur l'appareil seulement) pour tester l'interface |

La config Firebase se saisit **dans l'app** (écran *Synchronisation*) : le même APK marche avec n'importe quel projet Firebase, sans recompiler.

## Accès par rôle (codes personnels / QR code)

Chaque personne reçoit de l'organisation **son propre code** (6 caractères) ou le **QR code** correspondant
(écran *Codes d'accès* du concours). Elle le saisit ou le scanne une fois sur sa tablette (*Rejoindre avec un code*),
et ne voit que les écrans de son rôle :

| Rôle | Écrans | Notes |
|---|---|---|
| Organisateur | Tout (gestion, codes, participants, juge, speaker, public, classement) | Lit toutes les notes |
| Accueil | Participants (arrivées, passages, import) | Aucune note |
| Juge | Notation de **son** siège seulement (un code par siège et par table) | Ne lit que ses propres notes |
| Speaker | Écran speaker | Aucune note ; voit le classement figé quand l'organisateur le publie |
| Affichage public | Ordre de passage et horaires estimés | Aucune note |

Le créateur d'un concours devient organisateur. Un code peut être changé à tout moment (l'ancien ne marche plus).
Ces droits sont **imposés par le serveur** (`firestore.rules`), pas seulement par l'écran : testés avec l'émulateur
Firestore (`npm run test:rules`, 30 cas, JDK 25 requis par firebase-tools).

## Les écrans

| Écran | Pour qui | Ce qu'il fait |
|---|---|---|
| Accueil | Régie | Créer un concours à partir d'une grille (Pizza 1000 pts ou simple), 1 table ou plus |
| Gestion | Régie | Types de jury (ex. J Fab, J Pizza, J Cuisine) et leur grille (catégorie, critère, points max), composition d'une table (ex. 1 Fab + 1 Pizza + 2 Cuisine), noms des juges par table |
| Participants | Régie / accueil | Numéro, nom, prénom + **champs au choix de l'organisateur** (texte, nombre, liste, choix, oui/non), correction d'une fiche (crayon), ajout à la main ou **import Excel (.xlsx) / CSV**, Arrivé → Démarrer → Terminer, forfait, changement de table, message au speaker, suivi des juges ayant noté |
| Juge | Chaque juge | Lié à son siège par son code. Voit le candidat en piste sur sa table, note chaque critère de **sa** grille **sur 100** ou en **Oui / Non**. Ne voit jamais de points ni les notes des autres. Peut corriger |
| Speaker | Speaker | En piste et à suivre par table, message de la régie, derniers passages. **Aucune note** ; le classement n'apparaît que si la régie le publie (bouton *Publier*) |
| Affichage public | Écran de salle | En piste, prochains passages avec **horaire estimé** (durée moyenne mesurée). Aucun score ni classement |
| Classement | Régie | Classement live, filtre par champ (ville, catégorie…), détail par type de jury et par juge |

**Calcul** (d'après la grille « Résultats Bdx ») : le juge saisit une note sur 100 par critère, ou Oui / Non
(Oui = 100, Non = 0, ex. les 5 éléments de Tenue à 6 pts), convertie en points
(`points = % × points max / 100`, ex. 80 % de Rondeur sur 30 = 24). Total d'un juge = somme de ses critères.
Si plusieurs juges ont le même type (ex. 2 juges Cuisine), on prend leur moyenne. Note finale = somme des types
(Fab 250 + Pizza 450 + Cuisine 300 = 1000). Ex-aequo = même rang.

**Champs des participants** : écran *Participants* → *Champs des participants* (organisateur). Chaque champ peut être
obligatoire, visible par le speaker, visible par le juge. L'affichage public ne montre que le numéro et le nom.
« Visible » règle l'affichage seulement : les fiches restent lisibles par tous les membres du concours (`firestore.rules`),
donc pas de donnée confidentielle dans ces champs.

**Import des inscriptions** : 1re feuille du fichier, 1re ligne = en-têtes. *Dossard*, *Nom* et *Prénom* sont reconnus,
les autres colonnes vont dans le champ du même nom (accents et majuscules ignorés). Une colonne inconnue crée un champ
texte si c'est l'organisateur qui importe ; à l'accueil elle est ignorée et signalée. Champ liste : valeurs séparées par « , » ou « ; ».
CSV en UTF-8 ou Windows-1252 (export Excel FR).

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
contests/{contestId}/participants/{id}       dossard, nom, prénom, champs, statut, table, horodatages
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

- Les accès se font par code, pas par compte e-mail.
- Pas d'export PDF/CSV des résultats.
