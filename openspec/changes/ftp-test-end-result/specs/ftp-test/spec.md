# Spec Delta

## Purpose

Décrit le test FTP du jeu web : à la fin du test, le cycliste se voit proposer une FTP, choisit de l’enregistrer ou de garder la sienne, puis voit le résumé de sortie.

## ADDED Requirements

### Requirement: La fin du test ouvre l’écran de résultat
Le jeu web SHALL ouvrir le même écran de résultat du test FTP lorsque le test se termine naturellement, lorsque le cycliste arrête le test, ou lorsqu’il confirme l’arrêt après une chute de puissance. Surface : web.

#### Scenario: Fin naturelle
- **WHEN** le test FTP arrive au bout de sa durée
- **THEN** l’écran de résultat du test s’ouvre

#### Scenario: Arrêt du test
- **WHEN** le cycliste arrête le test FTP en cours
- **THEN** le même écran de résultat s’ouvre

#### Scenario: Confirmation après une chute de puissance
- **WHEN** le cycliste confirme l’arrêt du test après une chute de puissance
- **THEN** le même écran de résultat s’ouvre

#### Scenario: Reprise après une chute de puissance
- **WHEN** le cycliste choisit de continuer le test après une chute de puissance
- **THEN** le test reprend et l’écran de résultat ne s’ouvre pas

### Requirement: L’écran propose une FTP sans l’enregistrer
L’écran de résultat SHALL proposer une FTP sans l’enregistrer tant que le cycliste n’a pas choisi de l’enregistrer. Surface : web.

#### Scenario: Ouverture sans écriture
- **WHEN** l’écran de résultat s’ouvre avec une FTP proposée
- **THEN** la FTP actuelle du cycliste reste inchangée

### Requirement: L’écran montre la proposition, la FTP actuelle et l’écart
Lorsqu’une FTP peut être proposée, l’écran de résultat SHALL afficher la FTP proposée, la FTP actuelle et l’écart entre les deux, en watts entiers. Surface : web.

#### Scenario: Trois valeurs visibles
- **WHEN** l’écran de résultat s’ouvre après au moins une minute complète de test
- **THEN** la FTP proposée, la FTP actuelle et l’écart sont visibles

### Requirement: La FTP proposée vaut 75 % de la meilleure vraie minute
La FTP proposée SHALL être 75 % de la meilleure moyenne de puissance sur une vraie minute du test, calculée à partir d’échantillons de la puissance réelle pris environ une fois par seconde sur tout le test. Surface : web.

#### Scenario: Meilleure minute sur tout le test
- **WHEN** le test a duré au moins une minute et que la meilleure minute n’est pas la dernière minute du test
- **THEN** la FTP proposée correspond à 75 % de cette meilleure minute, et non à la seule fin du test

#### Scenario: Indépendance de la cadence d’images
- **WHEN** le test a duré au moins une minute alors que l’affichage a produit nettement plus ou nettement moins d’une image par seconde
- **THEN** une FTP proposée est tout de même calculée à partir d’environ un échantillon de puissance par seconde

### Requirement: Un test trop court ne propose aucun chiffre
Si le test s’arrête avant une minute complète, l’écran de résultat SHALL ne proposer aucun chiffre de FTP. Surface : web.

#### Scenario: Arrêt avant une minute
- **WHEN** le cycliste arrête le test FTP avant qu’une minute complète se soit écoulée
- **THEN** l’écran de résultat n’affiche aucune FTP proposée, indique que le test est trop court, et ne permet que de garder la FTP actuelle

#### Scenario: Aucune écriture d’une valeur absente
- **WHEN** le test s’est arrêté avant une minute complète
- **THEN** la FTP actuelle reste inchangée et aucune valeur vide ou invalide n’est enregistrée

### Requirement: Le cycliste enregistre ou garde sa FTP
L’écran de résultat SHALL laisser le cycliste enregistrer la FTP proposée ou garder la FTP actuelle. Surface : web.

#### Scenario: Enregistrer la proposition
- **WHEN** une FTP est proposée et le cycliste choisit de l’enregistrer
- **THEN** cette FTP devient la FTP actuelle du cycliste

#### Scenario: Garder la FTP actuelle
- **WHEN** le cycliste choisit de garder la FTP actuelle
- **THEN** la FTP actuelle reste inchangée

### Requirement: Après le choix, le résumé de sortie s’ouvre
Après Enregistrer ou Garder, le jeu web SHALL ouvrir le résumé de sortie. Surface : web.

#### Scenario: Résumé après enregistrement
- **WHEN** le cycliste enregistre la FTP proposée
- **THEN** l’écran de résultat se ferme et le résumé de sortie s’ouvre

#### Scenario: Résumé après conservation
- **WHEN** le cycliste garde la FTP actuelle
- **THEN** l’écran de résultat se ferme et le résumé de sortie s’ouvre

### Requirement: End ride ramène à l’accueil
Depuis le résumé ouvert après le test FTP, End ride SHALL ramener le cycliste à l’écran d’accueil. Surface : web.

#### Scenario: Retour à l’accueil
- **WHEN** le résumé de sortie est ouvert après le choix de fin de test et le cycliste choisit End ride
- **THEN** l’écran d’accueil s’affiche
