# Design

## Context

See `proposal.md` for motivation and the decisions already taken.

État observé sur `release/v0.5.76` avant apply :

- Deux projets Capacitor 7 distincts, chacun avec son `node_modules`.
- Jeu : `android/`, `capacitor.config.json` racine, `appId` `fr.cognet.velovirtuel`. Scripts racine `android:sync` (build Vite, suppression de `dist/pornichet-croisic.gpx`, `cap sync android`), `android:open`, `android:apk`.
- Companion : `companion/android/`, `companion/capacitor.config.json`, `appId` `fr.cognet.velovirtuel.companion`, version `0.6.2`. Scripts dans `companion/package.json` : `android:add`, `android:sync`, `android:open`, `android:apk`, `android:run`. Service Android de premier plan (`ForegroundService`) propre au companion.
- Le jeu web importe encore Capacitor (`main.js`, `sensors.js`, `export.js`, `erg-mode.js`) pour des branches natives. Sur le web, `Capacitor.isNativePlatform()` est faux : le cycliste utilise Web Bluetooth, le companion et le relais.
- APK jeu versionnés dans le dépôt (~5 Mo chacun) et publiés sur les releases GitHub, dont `v0.5.76`. APK companion publié : `velo-virtuel-companion-v0.6.2.apk`. Un APK companion ancien est aussi dans `release-artifacts/`.

## Goals / Non-Goals

**Goals:**

- Retirer le build Android du jeu sans toucher au projet Android du companion.
- Garder le jeu web, le companion et le relais utilisables.
- Appliquer les six décisions de `proposal.md`.

**Non-Goals:**

- Réécrire le companion ou le relais.
- Changer le gameplay, les parcours ou l’UI web.
- Dépublier les APK GitHub.
- Réécrire les docs d’archive.
- Retirer le runtime Capacitor du jeu web.

## Decisions

### Deux projets Android, un seul à retirer

Le build jeu vit à la racine (`android/`). Le build companion vit sous `companion/android/` et résout Capacitor via `companion/node_modules`. Retirer `android/` et les scripts racine n’enlève pas le companion.

Alternative écartée : un script racine unique qui builderait les deux APK. Il n’existe pas aujourd’hui ; le companion a déjà ses propres commandes.

### Specs centrées sur le comportement, pas sur Capacitor

Les exigences disent : jeu web, plus d’APK jeu fourni par le dépôt, companion Android encore construisible et utilisable. Elles ne nomment pas Gradle ni Capacitor. Le « comment » reste ici.

### APK GitHub laissés, APK dépôt retirés

Les releases GitHub restent telles quelles, y compris les APK jeu historiques. Dans le dépôt, seuls les fichiers `*.apk` du jeu sortent du suivi git. L’APK companion de `release-artifacts/` et les PNG de ce dossier restent.

### Runtime Capacitor web conservé

Les imports `@capacitor/core`, `@capacitor-community/bluetooth-le`, `@capacitor/filesystem` et `@capacitor/share` restent, ainsi que les paquets dont `npm run build` a besoin. `@capacitor/cli` et `@capacitor/android` ne partent que si un essai montre qu’ils ne servent qu’au packaging Android du jeu et que `npm run build` passe encore.

### Vérification companion sans téléphone

Le scénario « relais companion vers le jeu web » demande un téléphone et un trainer. Sans appareil, la tâche se déclare non vérifiée sur le matériel réel. On vérifie au minimum que `companion/` et `companion/android/` sont intacts et que les scripts companion `android:*` existent encore. Le build APK companion n’est lancé que si le SDK Android est disponible.

## Risks / Trade-offs

- [Supprimer `android/` en laissant les imports Capacitor] → Le jeu web continue de builder si les paquets npm restent. Le runtime natif devient du code mort côté APK, toujours chargé par Vite. Mitigation : décision 3, laisser le runtime.
- [Retirer `@capacitor/core` ou les plugins importés] → `npm run build` casse. Mitigation : ne retirer que CLI / Android après essai de build, et seulement s’ils ne servent qu’au packaging.
- [Confondre `android:*` racine et `companion` `android:*`] → On casserait le companion. Mitigation : ne modifier que le `package.json` racine ; laisser `companion/package.json` intact.
- [Retirer `release-artifacts/` en bloc] → On supprimerait aussi l’APK companion v0.5.0 et des captures. Mitigation : ne retirer que les APK jeu.
- [Dépublier les releases GitHub] → Hors scope. Mitigation : ne toucher à aucun asset GitHub.

## Migration Plan

1. Les décisions sont écrites dans `proposal.md`.
2. Apply : retirer `android/`, les scripts racine de packaging, `capacitor.config.json` racine ; retirer les APK jeu du dépôt ; mettre à jour le README courant et `openspec/config.yaml`.
3. Tester le retrait éventuel de `@capacitor/cli` et `@capacitor/android` ; les laisser si le build web en dépend ou s’ils ne sont pas uniquement du packaging.
4. Vérifier le jeu web dans le navigateur ; vérifier que les scripts companion `android:*` existent encore.
5. Rollback : restaurer depuis `release/v0.5.76` tant que le changement n’est pas fusionné.

## Open Questions

Aucune. Les six points sont tranchés dans `proposal.md`.
