# Tasks

Les décisions de `proposal.md` sont prises. Apply peut retirer le build Android du jeu.

## 1. Retrait du build Android du jeu

- [x] 1.1 Noter les six décisions dans `proposal.md` et vérifier par lecture que GitHub, APK dépôt, Capacitor web, paquets CLI/Android, docs d’archive et `openspec/config.yaml` y sont tranchés
- [x] 1.2 Supprimer le projet Android du jeu `android/` et vérifier que `companion/android/` est toujours présent, avec `applicationId` `fr.cognet.velovirtuel.companion`
- [x] 1.3 Retirer de `package.json` racine les scripts `android:sync`, `android:open` et `android:apk` et vérifier que `npm run` ne les liste plus, tandis que `companion/package.json` conserve `android:sync`, `android:apk` et `android:run`
- [x] 1.4 Supprimer `capacitor.config.json` à la racine et vérifier que `companion/capacitor.config.json` est inchangé
- [x] 1.5 Mettre à jour `README.md` pour que le jeu n’y soit plus présenté comme une APK Android à installer, et vérifier par lecture que les commandes racine `android:sync` / `android:apk` n’y figurent plus, et que le companion n’y est pas décrit comme retiré
- [x] 1.6 Retirer du suivi git les APK jeu de la racine et de `release-artifacts/`, conserver `release-artifacts/velo-virtuel-companion-v0.5.0.apk` et les PNG, et vérifier avec `git ls-files '*.apk'` qu’il ne reste que l’APK companion
- [x] 1.7 Remplacer dans `openspec/config.yaml` « web et Android » par « web, plus le companion Android », et vérifier par lecture
- [x] 1.8 Laisser publiés les APK jeu GitHub et vérifier que la release `v0.5.76` porte encore `velo-virtuel-v0.5.76.apk` et `velo-virtuel-companion-v0.6.2.apk`
- [x] 1.9 Laisser le runtime Capacitor du jeu web (imports et paquets nécessaires au build) et vérifier que `main.js`, `sensors.js` et `export.js` importent encore Capacitor
- [x] 1.10 Ne pas réécrire les docs d’archive et vérifier par lecture que `BUILD_INSTRUCTIONS.md` est inchangé
- [x] 1.11 Retirer `@capacitor/cli` et `@capacitor/android` du `package.json` racine seulement s’ils ne servent qu’au packaging Android du jeu ; vérifier ensuite `npm run build`. S’ils sont encore requis, les laisser et vérifier `npm run build`

## 2. Vérification du jeu web et du companion

- [x] 2.1 Lancer `npm run build` et vérifier que le build web réussit
- [x] 2.2 Lancer le jeu web et vérifier dans le navigateur que l’écran de choix propose toujours Villard-Reculas, Normandie Grand-Camp et Pornichet – Le Croisic, et qu’un parcours se charge
- [x] 2.3 Vérifier que `companion/android/`, `companion/package.json` et `companion/capacitor.config.json` sont intacts et que les scripts companion `android:*` existent encore ; si le SDK Android est disponible, lancer `npm run android:apk` dans `companion/` ; sinon déclarer le build companion non exécuté
- [x] 2.4 Si un téléphone companion et un trainer sont disponibles, vérifier que le jeu web reçoit la télémétrie companion ; sinon déclarer le home trainer réel et l’appareil non vérifiés

## Workflow follow-up

- Archiver le changement seulement si le comportement livré correspond aux specs.
- Ne pas fusionner, ne pas déployer, ne dépublier aucun asset GitHub.
