# Proposal

## Why

Le build Android du jeu (`fr.cognet.velovirtuel`, dossier `android/`, scripts racine `android:*`) n’est plus utilisé. Le seul build Android encore utile est celui du companion (`fr.cognet.velovirtuel.companion`). Garder le projet Capacitor du jeu, ses APK versionnés et ses consignes d’installation entretient une surface morte, dont un écart déjà connu (`android:sync` retire `pornichet-croisic.gpx`).

## What Changes

- **BREAKING** (surface APK jeu) : le dépôt ne fournit plus de build Android du jeu. Plus de projet `android/` à la racine, plus de scripts racine `android:sync`, `android:open`, `android:apk`, plus de `capacitor.config.json` racine.
- Le jeu reste une application web (navigateur, y compris Chrome sur Android). Les trois parcours, le Bluetooth navigateur, le companion et le relais ne changent pas.
- Le companion Android reste construisible et utilisable depuis `companion/` (`companion/android/`, scripts `android:*` de `companion/package.json`).
- Le `README.md` courant cesse de présenter l’APK jeu comme un moyen d’installer le jeu. Les docs d’archive ne sont pas réécrites.
- Les APK jeu versionnés dans le dépôt (racine et `release-artifacts/`) sortent du suivi git. `release-artifacts/velo-virtuel-companion-v0.5.0.apk` et tout artefact qui n’est pas un APK jeu restent.
- Les APK jeu déjà publiés sur GitHub restent publiés. Aucun asset n’est dépublié. L’APK companion des mêmes releases reste.
- Le runtime Capacitor du jeu web reste : imports, branches natives et paquets nécessaires à `npm run build`.
- `@capacitor/cli` et `@capacitor/android` racine ne sont retirés que s’ils ne servent qu’au packaging Android du jeu et que `npm run build` continue de passer. Sinon ils restent.
- `openspec/config.yaml` : « web et Android » devient « web, plus le companion Android ».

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
- Dépublier les APK jeu des releases GitHub.
- Réécrire `BUILD_INSTRUCTIONS.md`, `RELEASE_NOTES_*`, `V0*_REPORT.md`, `MERGE_REPORT.md`.
- Retirer les imports Capacitor du code jeu, ou les paquets dont `npm run build` a besoin.
- `main` : la vérité produit reste `release/v0.5.76`.
- Déploiement, fusion de la PR, dépublication GitHub.

## Décisions

Tranchées par l’utilisateur le 25 décembre 2026 :

1. **APK jeu GitHub** : les laisser publiés. Ne rien dépublier. L’APK companion reste.
2. **APK jeu dans le dépôt** : les retirer du suivi git (racine et `release-artifacts/`). Conserver `release-artifacts/velo-virtuel-companion-v0.5.0.apk` et tout artefact qui n’est pas un APK jeu.
3. **Runtime Capacitor du jeu web** : le laisser. Ne pas retirer les imports ni les paquets dont le jeu web a besoin pour builder.
4. **`@capacitor/cli` et `@capacitor/android` racine** : ne les retirer que s’ils ne servent qu’au packaging Android du jeu et que `npm run build` continue de passer. Sinon les laisser.
5. **Docs d’archive** : ne pas les réécrire. Mettre à jour seulement le README courant.
6. **`openspec/config.yaml`** : remplacer « web et Android » par « web, plus le companion Android ».
