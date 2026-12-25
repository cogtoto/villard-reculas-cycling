# Proposal

## Why

Le build Android du jeu (`fr.cognet.velovirtuel`, dossier `android/`, scripts racine `android:*`) n’est plus utilisé. Le seul build Android encore utile est celui du companion (`fr.cognet.velovirtuel.companion`). Garder le projet Capacitor du jeu, ses APK et ses consignes d’installation entretient une surface morte, dont un écart déjà connu (`android:sync` retire `pornichet-croisic.gpx`).

## What Changes

- **BREAKING** (surface APK jeu) : le dépôt ne fournit plus de build Android du jeu. Plus de projet `android/` à la racine, plus de scripts racine `android:sync`, `android:open`, `android:apk`.
- Le jeu reste une application web (navigateur, y compris Chrome sur Android). Les trois parcours, le Bluetooth navigateur, le companion et le relais ne changent pas.
- Le companion Android reste construisible et utilisable depuis `companion/` (`companion/android/`, scripts `android:*` de `companion/package.json`).
- La documentation courante du dépôt cesse de présenter l’APK jeu comme un moyen d’installer le jeu.
- Les APK jeu déjà publiés sur GitHub, les APK jeu versionnés dans le dépôt, et le runtime Capacitor encore importé par le jeu web **ne sont pas tranchés ici** : voir « Points à trancher ».

## Capabilities

### New Capabilities

- `game-distribution` : comment le jeu est fourni. Après ce changement, le jeu se joue dans le navigateur ; le dépôt ne produit plus d’APK jeu.
- `companion-android` : l’application companion Android reste le build Android du produit ; elle se construit depuis `companion/` et sert de relais capteurs.

### Modified Capabilities

- Aucune. `openspec/specs/` est vide : rien n’est encore archivé.

## Impact

Surfaces : **APK jeu** (retrait), **web** (inchangé pour le cycliste), **companion** (conservé), **relais** (inchangé).

Hors scope :

- Toute modification du companion (`companion/`, `companion/android/`, `companion/package.json`, `companion/capacitor.config.json`).
- Le relais Cloudflare et le serveur capteurs local.
- Le comportement de séance, des parcours, du HUD, de l’export TCX dans le navigateur.
- Chrome sur Android : ce n’est pas l’APK jeu.
- L’archivage de ce changement, et toute suppression, tant que cette proposition n’est pas acceptée.
- `main` : la vérité produit reste `release/v0.5.76`.

Fichiers et artefacts concernés si le plan est accepté (implémentation ultérieure) :

- Projet jeu : `android/` (Capacitor, `applicationId` `fr.cognet.velovirtuel`, versionName `0.5.76`, versionCode 49).
- `capacitor.config.json` à la racine.
- `package.json` : scripts `android:sync`, `android:open`, `android:apk`.
- `README.md` : section « Download & Install (Android) » et commandes `android:sync` / `android:apk`.
- Runtime Capacitor encore présent dans le jeu web : imports `@capacitor/core` et branches `Capacitor.isNativePlatform()` dans `main.js`, `sensors.js`, `export.js` ; `@capacitor-community/bluetooth-le` aussi utilisé via Web Bluetooth ; `@capacitor/filesystem` et `@capacitor/share` pour l’export natif.
- APK jeu versionnés à la racine (`velo-virtuel-v0.5.2-*.apk` … `velo-virtuel-v0.5.8.apk`) et dans `release-artifacts/` (`velo-virtuel-v0.4.2-*.apk` … `velo-virtuel-v0.5.1-*.apk`).
- APK companion versionné : `release-artifacts/velo-virtuel-companion-v0.5.0.apk` — à conserver si l’on retire des APK, car c’est un artefact companion.
- Release GitHub `v0.5.76` (publiée le 24 décembre 2026 à 12:02, heure de Paris) : `velo-virtuel-v0.5.76.apk` et `velo-virtuel-companion-v0.6.2.apk`. D’autres releases GitHub portent aussi un APK jeu.
- Docs d’archive (`BUILD_INSTRUCTIONS.md`, `RELEASE_NOTES_*`, `V0*_REPORT.md`, `MERGE_REPORT.md`) : historiques, pas des specs.
- `openspec/config.yaml` dit encore « web et Android » ; à aligner seulement si le plan est accepté.

## Points à trancher

Ces choix changent ce qui disparaît. Ils restent ouverts ; l’implémentation ne les décide pas à la place de l’utilisateur.

1. **APK jeu publiés sur GitHub.** Retirer seulement le build futur, ou aussi supprimer / dépublier les assets APK jeu des releases (dont `velo-virtuel-v0.5.76.apk`) ? L’APK companion des mêmes releases reste.
2. **APK jeu versionnés dans le dépôt.** Les retirer du suivi git (racine et `release-artifacts/`), ou les laisser comme archives ? `release-artifacts/velo-virtuel-companion-v0.5.0.apk` n’est pas un APK jeu.
3. **Runtime Capacitor du jeu.** Ne retirer que le projet Android et les scripts de packaging, ou aussi les dépendances Capacitor / branches natives du code jeu ? Le jeu web importe encore Capacitor ; le retirer touche le code du jeu, pas seulement `android/`.
4. **Scripts et config Capacitor racine.** Le retrait de `android:*` et de `capacitor.config.json` est le cœur du build jeu. Faut-il aussi retirer `@capacitor/cli` et `@capacitor/android` du `package.json` racine si le runtime web reste ?
5. **Documentation.** Mettre à jour seulement le `README.md` courant, ou aussi les fichiers d’archive qui décrivent l’installation de l’APK jeu ?
6. **Périmètre de `openspec/config.yaml`.** Faut-il remplacer « web et Android » par « web, plus le companion Android » après acceptation ?

Tant que ces points ne sont pas tranchés, le comportement convenu reste : plus de build Android du jeu ; companion Android utilisable.
