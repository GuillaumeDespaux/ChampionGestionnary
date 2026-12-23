<img src="assets/logo/icon.png" alt="Logo ChampionGest" width="96">

# ChampionGest

Application Android (tablettes et téléphones) pour gérer un concours **en direct** :
création du concours, jury (un seul jury ou plusieurs tables de **2 juges**), suivi des participants
(inscrits → arrivés → étapes au choix de l’organisateur → terminés), écran speaker, saisie des notes par les juges et classement live.

## Installer l'app (Android)

<img src="docs/install-qr.png" alt="QR code pour télécharger l'APK" width="240">

<https://github.com/GuillaumeDespaux/ChampionGestionnary/releases/latest/download/championnat.apk>

1. Scanner le QR code avec l'appareil photo de la tablette ou du téléphone.
2. Se connecter à GitHub avec un compte **qui a accès à ce dépôt privé** (sinon la page affiche une erreur 404).
3. Télécharger `championnat.apk`.
4. Autoriser *Installer des applis inconnues* quand Android le demande.
5. Ouvrir le fichier téléchargé et toucher *Installer*.

**Avant chaque nouvel APK** : dans `app.json`, augmenter `version` (ex. `1.2.0`) et ajouter 1 à `versionCode`. L'accueil, *Synchronisation* et
*Appareils* affichent la version ; dans *Appareils*, l'organisateur voit les tablettes en retard et peut demander une version minimale.

**Publier une nouvelle version** : sur GitHub, *Releases → Draft a new release*, choisir un tag, joindre l'APK nommé
exactement `championnat.apk`, ne **pas** cocher *Set as a pre-release* (sinon le lien « latest » ne le trouve pas),
puis *Publish release*. Le QR code reste toujours le même. Il ne fonctionne qu'à partir de la première release publiée.

**Nom et logo** : l'app s'appelle *ChampionGest*. Les sources du logo sont dans `assets/logo/` (bleu `#1D4ED8`, or `#FFC24B`).
Les identifiants techniques gardent l'ancien nom et ne doivent **pas** changer, sinon les tablettes perdent les mises à jour ou leurs données :
package `com.championnat.gestionship`, `championnat.apk`, clé de signature, projet Firebase, clés de stockage `championnat.*` et QR codes.

## Stack choisie (et pourquoi)

| Choix | Pourquoi |
|---|---|
| **Expo SDK 58 / React Native / TypeScript** | Un seul code pour téléphones et tablettes, APK généré sans Android Studio (EAS Build) |
| **Expo Router** | Navigation par fichiers dans `src/app/` |
| **Firebase Firestore** | Synchro temps réel (`onSnapshot`) entre tous les appareils, gratuit pour un événement, reprend tout seul après une coupure Wi-Fi |
| **Connexion anonyme Firebase** | Pas de compte à créer pour les juges, mais la base n'est pas ouverte à tout Internet |
| **Mode démo local** | L'APK fonctionne sans aucune config (données sur l'appareil seulement) pour tester l'interface |

L'app est **déjà reliée au projet Firebase `championgestionnary`** (`src/lib/firebaseProject.ts`) : rien à saisir sur les tablettes.
L'écran *Synchronisation* permet de passer en mode démo ou de coller la config d'un autre projet, sans recompiler.
Il s'ouvre par un **appui long sur le numéro de version**, en bas de l'accueil. Ses champs Firebase sont vides tant qu'on utilise le projet de l'app. L'accueil n'affiche une carte de synchro qu'en mode démo ou en cas de problème.

## Accès par rôle (codes personnels / QR code)

Chaque personne reçoit de l'organisation **son propre code** (6 caractères) ou le **QR code** correspondant
(écran *Codes d'accès* du concours). Elle le saisit ou le scanne une fois sur sa tablette (*Rejoindre avec un code*),
et ne voit que les écrans de son rôle :

| Rôle | Écrans | Notes |
|---|---|---|
| Organisateur | Tout (gestion, juges, codes, appareils, participants, notation, speaker, public, classement) | Lit toutes les notes |
| Accueil | Participants : marquer l'arrivée (et l'annuler avant le passage), corriger les infos, ajouter un retardataire. Ni chrono, ni forfait, ni import | Aucune note |
| Juge | Notation du siège où l'organisateur l'a placé (**un badge par juge**) | Ne lit que ses propres notes |
| Speaker | Écran speaker | Aucune note ; voit le classement figé quand l'organisateur le publie |
| Affichage public | Ordre de passage et horaires estimés | Aucune note |

**Appeler l'organisation** : l'accueil, les juges et le speaker ont un bouton (en haut de l'écran, à côté de la cloche pour un juge), avec un message
facultatif. L'appel dit tout seul qui, le rôle, la table et la tablette. Il s'affiche avec un son en bas de tous les écrans de l'organisateur (sauf l'affichage
public) jusqu'à ce que quelqu'un touche *Je m'en occupe* ; celui qui appelle voit *Envoyé*, puis *Pris en charge*. Un seul appel ouvert par tablette.
Sans réseau, il part au retour de la connexion. L'app de l'organisateur doit être ouverte : il n'y a pas de notification écran éteint (`src/lib/calls.ts`).

Le créateur d'un concours devient organisateur. Un code peut être changé à tout moment (l'ancien ne marche plus).
Ces droits sont **imposés par le serveur** (`firestore.rules`), pas seulement par l'écran : testés avec l'émulateur
Firestore (`npm run test:rules`, 74 cas, JDK 25 requis par firebase-tools).

## Qui peut créer un concours

Il faut un **code créateur**, demandé une seule fois par appareil. Sans lui, l'app permet seulement de rejoindre un concours.
Le code n'est jamais lisible par l'app : il s'écrit dans la console Firebase, avec le compte du propriétaire.

- **Créer le code** : console Firebase → *Firestore → Données* → collection `creatorCodes` → *Ajouter un document*.
  **ID du document = le code** (8 à 64 caractères : lettres sans accent, chiffres, `-` ou `_`, difficile à deviner),
  avec un champ quelconque, ex. `note` = « équipe 2027 ».
- **Le changer** : ajouter un nouveau document, puis supprimer l'ancien. Les appareils qui avaient l'ancien code ne peuvent
  plus créer de concours ; ceux déjà créés continuent normalement.

## Juges, remplaçants et tablettes

- **Liste des juges** (écran *Juges*) : nom, prénom, une ou plusieurs spécialités (types de jury), remplaçants compris.
  Ajout à la main ou import Excel / CSV (*Nom*, *Prénom*, *Spécialité*). Un juge qui n'est assis nulle part est **en réserve**.
- **Badge personnel** : un code / QR code par juge, valable tout le concours, sur n'importe quelle tablette.
  Une tablette n'a qu'un juge à la fois ; scanner un autre badge change de juge.
- **Placement** : l'organisateur place, remplace, échange deux juges ou libère un siège. L'écran du juge suit tout seul ;
  sans siège il affiche « En attente d'une table ». L'app prévient s'il reste des candidats que le juge qui part n'a pas notés.
- **Notes déjà envoyées** : elles restent au nom de leur auteur. Le remplaçant ne les voit pas et ne peut pas les modifier ;
  il ne note que les candidats que ce siège n'a pas encore notés.
- **Historique** : heure, siège, ancien et nouveau juge, raison (facultative). Visible par l'organisateur.
- **Appareils** : quelle tablette (numéro choisi dans *Synchronisation*) est utilisée par qui, et sa dernière activité.
  *Déconnecter* retire l'accès à distance, le badge reste valable. *Bloquer* empêche aussi la tablette de revenir
  (perdue ou volée). Une tablette hors ligne n'est déconnectée qu'à son retour en ligne.
- **Publication** : un candidat noté par au moins un juge de chaque type peut être publié, après confirmation.
  S'il manque toutes les notes d'un type, il n'est pas publié.

Les anciens concours gardent leurs codes par siège. Tant qu'aucune note n'est enregistrée, l'écran *Juges* propose
de les passer aux badges personnels.

**Après une mise à jour de l'app, publier aussi les nouvelles règles** `firestore.rules` dans la console Firebase
(*Firestore → Règles*), sinon les notes des juges seront refusées.

## Les écrans

| Écran | Pour qui | Ce qu'il fait |
|---|---|---|
| Accueil | Régie | Créer un concours, quel que soit le métier : nom, discipline (texte libre), nombre de tables (− / +, de 1 à 50) |
| Gestion | Régie | Types de jury (ex. Technique, Présentation) et leur grille en arbre (catégories et sous-critères, en points ou en pourcentages), composition d'une table (ex. 1 Technique + 2 Présentation) |
| Juges | Régie | Liste rangée par type de jury (placés, puis réserve), badges, placement aux tables, remplacements, historique |
| Appareils | Régie | Tablettes connectées, déconnexion et blocage à distance |
| Participants | Régie (tout) / accueil (seulement *Marquer arrivé*, corriger une fiche et ajouter un retardataire) | Numéro, nom, prénom + **champs au choix de l'organisateur** (texte, nombre, liste, liste avec quantités, choix, oui/non, icône), correction d'une fiche (crayon), ajout à la main ou **import Excel (.xlsx) / CSV**, Démarrer → Terminer, forfait, annulation, **ordre de passage** modifiable, pénalités (organisateur), changement de table, message au speaker, suivi des juges ayant noté |
| Juge | Chaque juge | Placé par l'organisateur. Voit le candidat en piste sur sa table, note chaque critère de **sa** grille **sur 100** ou en **Oui / Non**. Ne voit jamais de points ni les notes des autres. Peut corriger. Chrono du candidat, son et vibration à l'arrivée du suivant, écran toujours allumé |
| Speaker | Speaker | Deux vues : **Liste** (en piste, à suivre, derniers passages) et **En piste** (une grande fiche par candidat en piste, dans l'ordre des numéros, qu'on fait glisser ; les suivants n'y sont jamais). Message de la régie en haut. **Aucune note** ; le classement n'apparaît que si la régie le publie (bouton *Publier*) |
| Affichage public | Écran de salle | En piste, prochains passages avec **horaire estimé** (durée moyenne mesurée). Aucun score ni classement |
| Appels | Régie | Appels de l'équipe à traiter, historique, son coupé ou non |
| Classement | Régie | Classement live, filtre par champ (ville, catégorie…), détail par type de jury et par juge, **export Excel et PDF** (classement, pénalités et motifs + chaque note de chaque juge) |

**Calcul** : le juge saisit une note sur 100 par critère, ou Oui / Non
(Oui = 100, Non = 0, ex. un équipement de sécurité à 6 pts), convertie en points
(`points = % × points max / 100`, ex. 80 % de Précision sur 30 = 24). Total d'un juge = somme de ses critères.
Si plusieurs juges ont le même type (ex. 2 juges Présentation), on prend leur moyenne. Note finale = somme des types
(ex. Technique 600 + Présentation 400 = 1000), moins les pénalités. À égalité, l'organisateur choisit l'ordre des types de jury ou des critères
qui départagent (*Gestion → Notation → Égalités, écarts et repères*) ; sinon, ex-aequo = même rang.

**Repères du juge** : en notant, chaque juge revoit ses propres dernières notes (5 par défaut, nombre réglable au même endroit, 0 = aucune) : leur moyenne
sous chaque critère, et le détail par candidat dans *Mes dernières notes*. Tout est sur 100 ou Oui / Non, jamais en points, et il ne voit jamais les notes des autres.

**Gestion** est rangée en quatre onglets : *Concours* (nom, champs des participants), *Notation* (grille, égalités, écarts), *Parcours* (étapes, chrono,
pénalités) et *Tables* (composition, tables, juges itinérants). On passe de l'un à l'autre sans rien perdre, et *Enregistrer* enregistre les quatre à la fois.
Un point rouge signale l'onglet où il reste quelque chose à corriger.

**Temps et pénalités** (*Gestion → Parcours → Temps et pénalités*) : **l'organisateur choisit le ou les sièges qui lancent et arrêtent le
chrono** (ex. le juge Technique de chaque table, ou un juge itinérant). Ce juge a les boutons sur son écran, pour ses tables ; un remplaçant prend le relais.
Sans choix, seul l'organisateur le fait, dans *Participants*. Le chrono est calculé sur
chaque tablette à partir de l'heure de départ, donc il continue sans réseau.
Une tablette mal réglée est corrigée avec l'heure du serveur (`src/lib/clock.ts`).

**Attribution des tables** (*Gestion → Tables*, à partir de 2 tables) : **l'organisateur choisit le ou les sièges de jury qui donnent
sa table à chaque candidat**. Ce juge a sur son écran les candidats arrivés sans table, dans l'ordre de passage, la table la moins chargée en premier.
Il peut changer une table tant que le passage n'a pas commencé. Sans choix, seul l'organisateur le fait. L'accueil ne choisit jamais la table.
Un candidat sans table ne peut pas démarrer. Si un juge attribue les tables, un import les laisse vides ; sinon il les répartit.
Temps limite dépassé : points retirés du total, une fois ou par minute commencée. Autres pénalités (retard, règle non respectée…) et
disqualification : dans *Participants* ou *Classement*, toujours avec un motif. La régie, l'accueil, les juges et le speaker voient le temps ;
**les points retirés ne s'affichent que chez l'organisateur**. Pour chaque type de pénalité, la disqualification et la confirmation d'un
dépassement, l'organisateur choisit aussi les sièges de juge qui peuvent la donner : ils voient son nom, jamais les points, et n'annulent que les leurs. Le jury de table voit aussi le chrono du candidat suivant, pendant qu'il note le précédent.

**Parcours du candidat** (*Gestion → Parcours → Parcours du candidat*) : l'organisateur range lui-même les étapes. Il peut en ajouter, les renommer, les monter,
les descendre ou les supprimer. L'écran d'un jury s'ouvre quand le candidat arrive à son étape, pas avant.
- **Qui note** : les jurys d'une même étape notent en même temps ; dans deux étapes, l'un après l'autre (ex. *Technique*, puis *Présentation*). Un type de jury n'est que dans une étape. Une étape sans jury ni chrono est sautée.
- **Le chrono principal** : une étape, et une seule, le porte. *Mettre le chrono principal ici* le déplace sur une autre étape ; changer le nom d'une étape ne le déplace pas. Avant elle, les juges notent sans table ; celui de la première étape fait entrer les candidats arrivés.
- **Plusieurs chronos** : chaque étape peut avoir ses propres chronos, l'un après l'autre, chacun avec son nom, son temps limite, ses points retirés en cas de dépassement
  et les sièges de jury qui le lancent et l'arrêtent. Ex. à *Passage* : *Installation* (3 min), puis le chrono principal une fois le candidat prêt ; à *Contrôle*, un autre chrono tenu par un autre juge.
  À l'étape du chrono principal, ils passent avant lui et ne bloquent rien (*Passer directement à…*). Aux autres étapes, la suite s'ouvre quand ils sont tous arrêtés. Un seul tourne à la fois pour un candidat.
  Le chrono principal reste celui du passage : lui seul compte pour les horaires estimés et met le candidat *En piste*. Les autres s'affichent avec leur nom chez les juges, l'organisateur et le speaker (`src/lib/timers.ts`).
- **Où**, après le chrono : à la table du passage (poste 1 → table 1), ou à une **table à part**. Les tables à part sont communes à toutes les étapes qui en utilisent.
  S'il y en a plusieurs, celui qui attribue les tables choisit le poste et la table à part en même temps. Elle peut changer jusqu'à la première note qu'on y donne.
- **La suite** : dès la dernière note de l'étape, ou quand un juge choisi le décide. Avant et après l'étape du chrono, c'est son départ et son arrêt qui comptent.
  L'organisateur peut toujours faire avancer un candidat, dans *Participants* (menu « … »).

**Nouveau concours** : il démarre vide, sans grille, sans champ en plus et avec une seule étape, *Passage*, qui porte le chrono. *Gestion* s'ouvre sur *Notation* : on ajoute ses
types de jury (chacun reçoit un juge par table, à changer dans *Tables*), puis ses étapes et ses champs. Le concours ne peut pas être lancé sans grille. Les concours créés avant la 1.7.0 gardent leur grille, leurs étapes et leurs noms.
Si la tablette du dernier juge est hors ligne, l'étape suivante s'ouvre quand elle se reconnecte, ou quand l'organisateur fait avancer le candidat.
Un candidat est *Terminé* quand toutes les notes attendues sont arrivées. Le classement reste masqué jusqu'à ce que l'organisateur le publie.
Les anciens concours gardent leur fonctionnement tant qu'on ne change pas ces réglages. L'ordre, les jurys, les lieux et la liste des chronos ne changent plus une fois des notes données.

**Supprimer un participant** : menu « … » de sa fiche, organisateur seulement, avec son numéro à retaper. Ses notes, ses pénalités et son chrono partent avec lui ;
le tout reste dans *Participants supprimés*, en bas de la liste. Impossible quand le classement est publié, ou hors ligne.
Dans cette liste, la corbeille d'une ligne ou « Tout effacer » efface l'historique pour de bon (avec confirmation, organisateur seulement, avec le réseau).

**Fin d'un passage** : *Terminer*, ou toute seule quand tous les juges attendus ont noté (réglable). Dans ce deuxième cas, l'heure de fin est
celle de la dernière note : si le temps limite est dépassé, rien n'est retiré tant que l'organisateur n'a pas décidé.
*Annuler la fin* et *Annuler le forfait* marchent tant que le classement n'est pas publié ; le chrono reprend depuis le vrai départ.

**Notes verrouillées** : concours *Terminé* **et** classement publié, plus aucune note ne change, ni dans l'app ni sur le serveur.
L'organisateur peut rouvrir une note dans *Classement*. Chaque correction garde l'heure, l'auteur, l'ancienne et la nouvelle valeur.
Changer la grille quand des notes existent demande deux confirmations.

**Réinitialiser les notes** : dans *Participants* (menu « … ») ou *Classement*, l'organisateur efface toutes les notes d'un candidat pour le faire renoter,
avec un motif et son numéro à retaper. Il peut aussi effacer ses pénalités, ou faire refaire le passage (chrono à zéro). Les notes effacées restent
dans l'historique. Impossible quand le classement est publié, ou hors ligne. Une ancienne note restée sur une tablette ne revient pas.

**Écart entre juges** : l'organisateur, et lui seul, est prévenu quand un juge est loin des autres du même type sur un candidat (25 sur 100 par défaut).

**Juges itinérants** : un type de jury peut ne pas être assis à une table (ex. Hygiène). Dans *Gestion*, on choisit le nombre de juges,
plus petit ou plus grand que le nombre de tables, et les tables que chacun suit. *Un seul juge* : ils se partagent les candidats.
*Tous* : chaque candidat reçoit la note de tous les juges itinérants qui suivent sa table, puis on fait la moyenne.
Il faut la version 1.5.0 sur toutes les tablettes (après une remise à zéro, les notes d'une version plus ancienne sont refusées pour ce candidat).

**Grille en arbre** : type de jury → catégories → sous-critères (jusqu'à 4 niveaux).
Une catégorie qui a des sous-critères est un simple titre ; sans sous-critère, elle est notée elle-même (sur 100 ou Oui / Non).
Deux façons de répartir, au choix dans *Gestion* :
- **Points max** : chaque critère a ses points.
- **Pourcentages** : chaque pourcentage est une part du niveau juste au-dessus. Concours 100 % → Technique 45 % → Finition 20 % →
  Bords 40 % = 0,45 × 0,20 × 0,40 = 3,6 % du concours. Chaque niveau doit faire 100 %, sinon le concours ne peut pas être lancé.
  Le total du classement est au choix (100, 1000…).

Changer un poids recalcule les notes déjà données ; un classement déjà publié au speaker ne bouge pas.
**Liste avec quantités** (ex. *Matériel* : colle 80 g) : pour le juge et pour le speaker, l'organisateur choisit *Rien*,
*Noms* ou *Noms et quantités*. Par défaut, le juge voit tout et le speaker seulement les noms. Un champ *Liste* se convertit sans
rien perdre. C'est un réglage d'affichage : les quantités sont dans la fiche du participant, que tous les appareils du concours lisent.

**Numéro en double** : deux tablettes qui ajoutent un participant en même temps ou hors ligne peuvent donner le même numéro.
L'écran *Participants* le signale en rouge ; on corrige un des deux avec le crayon.

**Champs des participants** : écran *Participants* → *Champs des participants* (organisateur). Chaque champ peut être
obligatoire, visible par le speaker, visible par le juge. Le type **Icône** (ex. *Interview* avec un micro) affiche l'icône
en évidence si c'est oui et rien sinon ; un champ *Oui / Non* existant peut être transformé en icône, les réponses sont gardées. L'affichage public ne montre que le numéro et le nom.
« Visible » règle l'affichage seulement : les fiches restent lisibles par tous les membres du concours (`firestore.rules`),
donc pas de donnée confidentielle dans ces champs.

**Import des inscriptions** : 1re feuille du fichier, 1re ligne = en-têtes. *Dossard*, *Nom* et *Prénom* sont reconnus,
les autres colonnes vont dans le champ du même nom (accents et majuscules ignorés). Une colonne inconnue crée un champ
texte. Champ liste : valeurs séparées par « , » ou « ; ».
Liste avec quantités : `Vis:12; Colle:80 g; Chiffon` dans une seule colonne (`Colle:0,5 kg` pour une autre unité).
CSV en UTF-8 ou Windows-1252 (export Excel FR).

## Coupure Wi-Fi / Internet

Chaque écriture (note d'un juge, arrivée, départ, fin de passage…) est **d'abord enregistrée sur la tablette**
(AsyncStorage, qui est une base SQLite sur Android), puis envoyée à Firestore. Elle n'est **supprimée de la
tablette qu'une fois confirmée par le serveur**. Si le réseau tombe ou si la tablette redémarre, rien n'est perdu :
les écritures repartent toutes seules, dans l'ordre, au retour du réseau ou au prochain lancement.
L'en-tête affiche `● Synchronisé`, `N en attente` ou `Hors ligne` (Wi-Fi coupé, ou serveur qui ne répond plus).
L'heure est affichée juste à côté, sur tous les écrans, pour les tablettes verrouillées sur l'app : c'est l'heure commune du chrono, la même partout.
Code : `src/lib/firebase.ts` (outbox, état de la connexion).

- **Redémarrage sans réseau** : la tablette garde la dernière version du concours, des participants et des notes qu'elle a le
  droit de lire (`src/lib/offline.ts`). Le juge peut continuer. Cette copie est effacée quand l'accès est retiré.
- **Note commencée** : gardée sur la tablette, candidat par candidat, jusqu'à la validation. Le départ du candidat suivant
  ne change pas l'écran d'un juge qui n'a pas validé.
- **Changement de table** : impossible dès qu'un juge de la table a noté le candidat, sinon la note sortirait du classement.

Limite : pendant la coupure, chaque tablette ne voit que ses propres modifications (pas celles des autres).

## Données (Firestore)

```
contests/{contestId}                         concours + types de jury/grilles + sièges + tables + juges + placements + message speaker
contests/{contestId}/participants/{id}       dossard, nom, prénom, champs, statut, table, horodatages
contests/{contestId}/scores/{pid_table_seat} une note par juge et par participant (% par critère + points)
contests/{contestId}/scored/{pid_table_seat} « ce siège a déjà noté », sans la note
contests/{contestId}/members/{uid}           appareils connectés : rôle, juge, numéro de tablette, dernière activité
contests/{contestId}/blocked/{uid}           appareils bloqués
contests/{contestId}/calls/{uid}             appel à l'organisation, un seul par appareil
contests/{contestId}/callLog/{uid_heure}     appels terminés (organisateur seulement)
contests/{contestId}/penalties/{id}          pénalités et disqualifications (organisateur seulement)
contests/{contestId}/scoreLog/{id}           historique des corrections de notes (organisateur seulement)
contests/{contestId}/resets/{id}             remises à zéro, avec les notes effacées (organisateur seulement)
contests/{contestId}/placementLog/{id}       historique des changements de juge
```

## Lancer en développement

```bash
npm install
npx expo start          # puis "a" pour un émulateur/appareil Android
npm run typecheck
npm test                 # calcul des points, classement, versions
```

Pour essayer la synchronisation sans toucher au vrai projet Firebase (émulateurs sur le PC, JDK requis) :

```bash
cd tests && npx firebase emulators:start --project demo-champ --config ../firebase.json
EXPO_PUBLIC_FIREBASE_EMULATOR=10.0.2.2 npx expo start   # dans un autre terminal
```
Puis dans l'app, *Synchronisation → Plusieurs appareils* avec `projectId` = `demo-champ` et n'importe quelles autres valeurs.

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

### Clé de signature

Android n'accepte une mise à jour que si elle est signée avec **la même clé**. La clé de release est gardée hors du dépôt,
dans `~/.championnat/` sur le Mac de l'organisateur (`championnat-release.keystore` et `signing.properties`), et
`plugins/withReleaseSigning.js` la branche dans le build local.

- **Garder une copie des deux fichiers** (gestionnaire de mots de passe). Perdus = désinstaller l'app sur chaque tablette.
- Sans ces fichiers, le build marche mais prévient : l'APK est signé avec la clé de test, ne pas le distribuer.
- Vérifier un APK : `$ANDROID_HOME/build-tools/<version>/apksigner verify --print-certs app-release.apk` doit afficher `CN=Championnat Gestionship`.
- Avec EAS (option A), envoyer d'abord cette même clé : `npx eas-cli@latest credentials`.
- Premier passage de l'ancienne clé de test à celle-ci : **désinstaller l'ancienne app une fois** sur chaque tablette
  (après avoir vérifié que l'en-tête affiche `● Synchronisé`), installer la nouvelle, rescanner les badges.

## Brancher un autre projet Firebase

Inutile pour `championgestionnary`, déjà configuré dans l'app. Pour publier une nouvelle version des règles sur ce projet :
`npx firebase-tools@15 deploy --only firestore:rules --project championgestionnary`.

1. <https://console.firebase.google.com> → *Ajouter un projet*.
2. *Build → Firestore Database* → *Créer* (mode production), région `eur3`.
3. *Build → Authentication* → *Commencer* → activer **Anonyme**.
4. *Firestore → Règles* : coller le contenu de [`firestore.rules`](firestore.rules) → *Publier*.
5. *Paramètres du projet → Vos applications* → ajouter une app **Web** (</>), copier le bloc `firebaseConfig`.
6. Dans l'app, sur chaque appareil : bandeau du haut → *Direct multi-appareils (Firebase)* → coller le bloc → *Enregistrer*.

## Limites du prototype

- Les accès se font par code, pas par compte e-mail.
