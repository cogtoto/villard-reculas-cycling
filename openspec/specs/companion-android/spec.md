# companion-android Specification

## Purpose

Décrit l’application companion Android, seul build Android encore fourni, qui relaie les capteurs du téléphone vers le jeu.

## Requirements

### Requirement: Le companion Android reste construisible
Le dépôt SHALL permettre de construire l’application Android companion depuis le projet companion. Surface : compagnon.

#### Scenario: Build debug du companion
- **WHEN** un développeur lance la commande de build Android du companion, avec le SDK Android disponible
- **THEN** un APK companion debug est produit

#### Scenario: Le projet Android companion reste distinct du jeu
- **WHEN** on inspecte le projet Android companion
- **THEN** il porte l’identifiant d’application du companion, distinct de celui de l’ancien APK jeu

### Requirement: Le companion Android reste utilisable comme relais
Le companion Android SHALL rester l’application téléphone qui connecte le home trainer et relaie la télémétrie vers le jeu. Surface : compagnon.

#### Scenario: Relais companion vers le jeu web
- **WHEN** le companion Android est installé, connecté au trainer, et appairé au jeu web
- **THEN** le jeu web reçoit la télémétrie companion

#### Scenario: Le retrait du build jeu n’empêche pas le companion
- **WHEN** le build Android du jeu a été retiré du dépôt
- **THEN** le companion Android peut encore être construit et installé
