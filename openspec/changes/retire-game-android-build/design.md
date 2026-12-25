# Design

## Context

See `proposal.md` for motivation and the unresolved choices.

État observé sur `release/v0.5.76` :

- Deux projets Capacitor 7 distincts, chacun avec son `node_modules`.
- Jeu : `android/`, `capacitor.config.json` racine, `appId` `fr.cognet.velovirtuel`. Scripts racine `android:sync` (build Vite, suppression de `dist/pornichet-croisic.gpx`, `cap sync android`), `android:open`, `android:apk`.
- Companion : `companion/android/`, `companion/capacitor.config.json`, `appId` `fr.cognet.velovirtuel.companion`, version `0.6.2`. Scripts dans `companion/package.json` : `android:add`, `android:sync`, `android:open`, `android:apk`, `android:run`. Service Android de premier plan (`ForegroundService`) propre au companion.
- Le jeu web importe encore Capacitor (`main.js`, `sensors.js`, `export.js`, `erg-mode.js`) pour des branches natives. Sur le web, `Capacitor.isNativePlatform()` est faux : le cycliste utilise Web Bluetooth, le companion et le relais.
- APK jeu versionnés dans le dépôt (~5 Mo chacun) et publiés sur les releases GitHub, dont `v0.5.76`. APK companion publié : `velo-virtuel-companion-v0.6.2.apk`. Un APK companion ancien est aussi dans `release-artifacts/`.

Contrainte de cette passe : proposition seulement. Aucune suppression.

## Goals / Non-Goals

**Goals:**

- Retirer le build Android du jeu sans toucher au projet Android du companion.
- Garder le jeu web, le companion et le relais utilisables.
- Rendre explicites les retraits optionnels (APK, Capacitor, docs d’archive) avant apply.

**Non-Goals:**

- Réécrire le companion ou le relais.
- Changer le gameplay, les parcours ou l’UI web.
- Décider à la place de l’utilisateur du sort des APK publiés, des APK versionnés, du runtime Capacitor web, ou des docs d’archive.

## Decisions

### Deux projets Android, un seul à retirer

Le build jeu vit à la racine (`android/`). Le build companion vit sous `companion/android/` et résout Capacitor via `companion/node_modules`. Retirer `android/` et les scripts racine n’enlève pas le companion.

Alternative écartée : un script racine unique qui builderait les deux APK. Il n’existe pas aujourd’hui ; le companion a déjà ses propres commandes.

### Specs centrées sur le comportement, pas sur Capacitor

Les exigences disent : jeu web, plus d’APK jeu fourni par le dépôt, companion Android encore construisible et utilisable. Elles ne nomment pas Gradle ni Capacitor. Le « comment » reste ici.

### Apply attend les points ouverts

Les six points de `proposal.md` changent la liste des fichiers à supprimer. Apply ne commence qu’après relecture de la proposition et arbitrage de ces points. Les tâches de retrait optionnel restent bloquées tant que le choix n’est pas écrit.

### Vérification companion sans téléphone si besoin

Le scénario « relais companion vers le jeu web » demande un téléphone et un trainer. S’ils ne sont pas branchés, la tâche se déclare non vérifiée sur le matériel réel, et l’on vérifie au minimum que `companion/` et `companion/android/` sont intacts et que les scripts companion `android:*` existent encore.

## Risks / Trade-offs

- [Supprimer `android/` en laissant les imports Capacitor] → Le jeu web continue de builder si les paquets npm restent. Le runtime natif devient du code mort. Mitigation : ne pas retirer les paquets tant que le point Capacitor n’est pas tranché.
- [Retirer `@capacitor/*` du `package.json` racine alors que le jeu les importe] → `npm run build` casse. Mitigation : tout retrait de dépendance accompagne une modification du code jeu, hors du retrait minimal du dossier Android.
- [Confondre `android:*` racine et `companion` `android:*`] → On casserait le companion. Mitigation : ne modifier que le `package.json` racine ; laisser `companion/package.json` intact.
- [Retirer `release-artifacts/` en bloc] → On supprimerait aussi l’APK companion v0.5.0 et des captures. Mitigation : ne jamais traiter `release-artifacts/` comme un dossier uniquement jeu.
- [Dépublier les releases GitHub] → Hors du dépôt git ; irréversible pour les téléchargements. Mitigation : ne le faire que sur décision explicite, et jamais pour l’APK companion.

## Migration Plan

1. Relire et accepter cette proposition, y compris les points à trancher.
2. Apply : retirer le projet Android du jeu, les scripts racine de packaging, et la config Capacitor racine ; mettre à jour le README courant.
3. Apply : n’exécuter les retraits optionnels (APK dépôt, APK GitHub, Capacitor, docs d’archive, `openspec/config.yaml`) que selon les décisions écrites.
4. Vérifier le jeu web dans le navigateur ; vérifier que le companion peut encore être préparé pour un build Android.
5. Rollback : restaurer `android/`, `capacitor.config.json` et les scripts racine depuis `release/v0.5.76` tant que le changement n’est pas fusionné.

## Open Questions

Les points 1 à 6 de `proposal.md` restent ouverts. Ils ne sont pas reportables après apply : chacun change la liste des fichiers retirés.
