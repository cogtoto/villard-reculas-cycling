# Tasks

Apply uniquement après acceptation de la proposition. Cette passe de planification ne coche aucune tâche et ne supprime rien.

Les tâches 3.x ne s’exécutent que si le point correspondant de `proposal.md` est tranché par écrit.

## 1. Retrait du build Android du jeu

- [ ] 1.1 Confirmer par écrit les points à trancher de `proposal.md` (APK GitHub, APK versionnés, Capacitor, scripts/paquets racine, docs, `openspec/config.yaml`) et vérifier que chaque décision est notée dans la PR d’implémentation avant toute suppression
- [ ] 1.2 Supprimer le projet Android du jeu `android/` et vérifier que `companion/android/` est toujours présent, avec `applicationId` `fr.cognet.velovirtuel.companion`
- [ ] 1.3 Retirer de `package.json` racine les scripts `android:sync`, `android:open` et `android:apk` et vérifier que `npm run` ne les liste plus, tandis que `companion/package.json` conserve `android:sync`, `android:apk` et `android:run`
- [ ] 1.4 Supprimer `capacitor.config.json` à la racine et vérifier que `companion/capacitor.config.json` est inchangé
- [ ] 1.5 Mettre à jour `README.md` pour que le jeu n’y soit plus présenté comme une APK Android à installer, et vérifier par lecture que les commandes racine `android:sync` / `android:apk` n’y figurent plus, et que le companion n’y est pas décrit comme retiré

## 2. Vérification du jeu web et du companion

- [ ] 2.1 Lancer le jeu web et vérifier dans le navigateur que l’écran de choix propose toujours Villard-Reculas, Normandie Grand-Camp et Pornichet – Le Croisic, et qu’un parcours se charge
- [ ] 2.2 Vérifier que `companion/android/`, `companion/package.json` et `companion/capacitor.config.json` sont intacts ; si le SDK Android est disponible, lancer `npm run android:apk` dans `companion/` et vérifier qu’un APK debug est produit ; sinon déclarer le build companion non exécuté
- [ ] 2.3 Si un téléphone companion et un trainer sont disponibles, vérifier que le jeu web reçoit la télémétrie companion ; sinon déclarer le home trainer réel non vérifié

## 3. Retraits optionnels, seulement après décision

- [ ] 3.1 Si le point 1 est « retirer les APK jeu GitHub » : retirer uniquement les assets APK jeu des releases, jamais les APK companion, et vérifier sur la release `v0.5.76` que `velo-virtuel-companion-v0.6.2.apk` est encore téléchargeable
- [ ] 3.2 Si le point 2 est « retirer les APK jeu du dépôt » : supprimer les APK jeu versionnés à la racine et dans `release-artifacts/`, conserver `release-artifacts/velo-virtuel-companion-v0.5.0.apk`, et vérifier avec `git ls-files '*.apk'` qu’il ne reste aucun APK jeu suivi
- [ ] 3.3 Si le point 3 est « retirer le runtime Capacitor du jeu » : retirer les imports et branches natives du code jeu, puis vérifier `npm run build` et, dans le navigateur, le chargement d’un parcours et l’export TCX web
- [ ] 3.4 Si le point 4 est « retirer aussi les paquets Capacitor racine » : ne le faire qu’après 3.3, retirer `@capacitor/android`, `@capacitor/cli` et les autres paquets Capacitor du `package.json` racine devenus inutiles, et vérifier `npm install` puis `npm run build`
- [ ] 3.5 Si le point 5 est « mettre à jour aussi les docs d’archive » : annoter ou retirer les consignes d’installation de l’APK jeu dans `BUILD_INSTRUCTIONS.md` et les notes historiques, sans les traiter comme des specs, et vérifier par lecture
- [ ] 3.6 Si le point 6 est « aligner la config OpenSpec » : remplacer dans `openspec/config.yaml` la mention « web et Android » par le jeu web plus le companion Android, et vérifier par lecture

## Workflow follow-up

- Archiver le changement seulement après fusion de la PR d’implémentation, ou selon la règle d’archivage retenue pour ce dépôt.
- Ne pas archiver tant que les specs de la PR ne correspondent pas à ce qui est livré.
