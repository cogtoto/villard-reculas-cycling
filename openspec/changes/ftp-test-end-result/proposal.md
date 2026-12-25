# Proposal

## Why

La FTP sert ensuite aux zones et aux séances. Aujourd’hui, la fin naturelle du test FTP n’ouvre aucun résultat, et les fins anticipées peuvent proposer un chiffre calculé sur une poignée d’images, voire `null`. Un enregistrement silencieux ou un chiffre faux fausserait tout le reste. Vincent a validé le 25 décembre 2026 qu’à la fin du test le cycliste doit voir une proposition, choisir, puis le résumé de sortie.

## What Changes

- À la fin du test FTP, le jeu web ouvre un écran de résultat qui propose une FTP, sans l’enregistrer tout seul.
- L’écran affiche la FTP proposée, la FTP actuelle et l’écart. Le cycliste choisit Enregistrer ou Garder.
- Ensuite s’ouvre le résumé de sortie déjà utilisé ailleurs. **End ride** ramène à l’accueil.
- La FTP proposée est 75 % de la meilleure vraie minute du test, à partir d’échantillons pris environ une fois par seconde, sur tout le test.
- Si le test s’arrête avant une minute complète, aucun chiffre n’est proposé.
- Le même écran s’ouvre pour la fin naturelle, **Stop Test**, et la confirmation d’arrêt après une chute de puissance.

Écarts observés sur `release/v0.5.76`, pas des exigences à conserver :

- Fin naturelle des 33 minutes : le HUD de test disparaît, la sortie continue, rien n’est proposé.
- **Stop Test** et **End Test** après chute de puissance ouvrent déjà un écran, mais le calcul ne garde que les 60 dernières images, le pic affiché est le maximum d’un échantillon, et un test trop court peut afficher `nullW`.
- Après Enregistrer ou Garder, la sortie continue sans résumé.

## Capabilities

### New Capabilities

- `ftp-test` : déroulé et fin du test FTP dans le jeu web, y compris la proposition de FTP, le choix d’enregistrer ou de garder, et le passage au résumé de sortie.

### Modified Capabilities

- Aucune. Les specs existantes `game-distribution` et `companion-android` ne décrivent pas le test FTP.

## Impact

Surface concernée : **web**.

Code probablement touché à l’apply : `main.js`, `workouts.js`, `index.html`. Pas de nouvelle dépendance.

Hors scope :

- Companion Android, relais, et build APK (déjà retiré).
- Protocole de la rampe, messages de coaching, détection de chute de puissance, et le choix **Continue** qui reprend le test.
- Autres séances (Sweet Spot, Varied Threshold, Explosive Power) et la sortie libre.
- Le bouton général **Stop** de la sortie, distinct de **Stop Test**.
- Langue de l’interface, export TCX, photos, vidéo highlight.
- Refonte du résumé de sortie, y compris **Resume ride**.
- Afficher la meilleure minute elle-même, au-delà de la FTP proposée, de la FTP actuelle et de l’écart.
- `main`, déploiement, fusion.

## Décisions

Recommandation validée par Vincent le 25 décembre 2026. Hypothèses retenues pour les détails non tranchés, à relire avec cette proposition :

1. Test trop court : dire que le test est trop court, ne montrer aucun chiffre, et laisser seulement Garder la FTP actuelle.
2. Enregistrer écrit la FTP proposée comme FTP locale du cycliste, celle déjà confirmée à l’accueil (50 à 600 W). Garder laisse cette FTP inchangée.
3. Les chiffres affichés sont des watts entiers. L’écart est la FTP proposée moins la FTP actuelle.
4. Le résumé ouvert après le choix est le résumé de sortie existant. **End ride** ramène à l’accueil comme aujourd’hui.
5. Les échantillons de calcul sont la puissance réelle du cycliste, environ une fois par seconde, indépendamment de la cadence d’images.
6. Une « vraie minute » est une fenêtre continue de 60 secondes d’échantillons. La meilleure est le maximum de ces moyennes sur tout le test, échauffement compris.
