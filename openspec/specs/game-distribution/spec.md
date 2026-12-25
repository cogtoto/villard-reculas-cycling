# game-distribution Specification

## Purpose

Décrit comment le jeu Virtual Bike est fourni au cycliste : une application web, sans build Android du jeu.

## Requirements

### Requirement: Le jeu se joue dans le navigateur
Le jeu SHALL être utilisable comme application web. Surface : web.

#### Scenario: Ouverture du jeu web
- **WHEN** le cycliste ouvre le jeu dans un navigateur pris en charge
- **THEN** l’écran de choix de parcours s’affiche et les trois parcours restent proposés

#### Scenario: Chrome sur Android n’est pas l’APK jeu
- **WHEN** le cycliste ouvre le jeu dans Chrome sur un téléphone Android
- **THEN** il utilise l’application web, pas une application Android du jeu

### Requirement: Le dépôt ne produit plus d’APK jeu
Le dépôt SHALL ne plus fournir de projet ni de commande pour construire une application Android du jeu. Surface : APK jeu.

#### Scenario: Absence de build Android du jeu
- **WHEN** un développeur cherche comment construire l’APK du jeu depuis la racine du dépôt
- **THEN** aucun projet Android du jeu ni script de packaging Android du jeu n’est disponible

#### Scenario: La doc courante n’installe plus l’APK jeu
- **WHEN** un lecteur consulte le README courant du dépôt
- **THEN** le jeu n’y est plus présenté comme une APK Android à télécharger et installer
