# Tasks

Relire `proposal.md`, `specs/ftp-test/spec.md` et `design.md` avant l’apply. Ne pas implémenter tant que cette proposition n’est pas acceptée.

## 1. Historique et calcul de la FTP proposée

- [x] 1.1 Au début de chaque test FTP, repartir d’un historique de puissance vide, et vérifier dans le navigateur qu’un second test sur la même page ne réutilise pas la puissance du test précédent
- [x] 1.2 Enregistrer la puissance réelle environ une fois par seconde pendant tout le test, sans tronquer aux 60 dernières images, et vérifier par lecture que l’historique de calcul n’est plus limité à 60 échantillons d’image
- [x] 1.3 Calculer la FTP proposée comme 75 % de la meilleure vraie minute de cet historique, arrondie au watt, et vérifier par un calcul sur une série connue où la meilleure minute n’est pas la dernière que le résultat est 75 % de cette minute
- [x] 1.4 Si le test dure moins d’une minute complète, ne produire aucun chiffre, et vérifier par ce même calcul qu’une série de moins de 60 secondes ne renvoie pas de FTP
- [x] 1.5 Laisser la détection de chute de puissance sur sa fenêtre récente, et vérifier dans le navigateur, si la confirmation peut être provoquée, que **Continue** reprend le test sans ouvrir l’écran de résultat ; sinon déclarer la chute de puissance non vue en mock

## 2. Écran de résultat et choix

- [x] 2.1 Faire ouvrir le même écran de résultat à la fin naturelle, à **Stop Test**, et à **End Test** après chute de puissance, et vérifier dans le navigateur que **Stop Test** après plus d’une minute ouvre cet écran
- [x] 2.2 Afficher la FTP proposée, la FTP actuelle et l’écart, sans écrire la FTP à l’ouverture, et vérifier dans le navigateur que les trois valeurs sont visibles et que la FTP affichée dans le jeu n’a pas changé
- [x] 2.3 Si le test s’arrête avant une minute, n’afficher aucun chiffre, dire que le test est trop court, et ne laisser que Garder ; vérifier dans le navigateur par **Stop Test** avant une minute qu’aucun `nullW` ni chiffre n’apparaît et que la FTP reste inchangée
- [x] 2.4 Enregistrer seulement le nombre proposé, jamais une valeur lue comme texte vide ou `nullW`, et vérifier dans le navigateur qu’Enregistrer met à jour la FTP actuelle avec la proposition, puis qu’un essai trop court ne peut pas enregistrer
- [x] 2.5 Garder laisse la FTP actuelle inchangée ; vérifier dans le navigateur après Garder que la FTP du jeu est la même qu’avant le test

## 3. Résumé de sortie et retour à l’accueil

- [x] 3.1 Après Enregistrer ou Garder, fermer l’écran de résultat, mettre la sortie en pause et ouvrir le résumé de sortie existant ; vérifier dans le navigateur les deux choix
- [x] 3.2 Depuis ce résumé, **End ride** ramène à l’accueil ; vérifier dans le navigateur que l’écran d’accueil réapparaît
- [x] 3.3 Vérifier dans le navigateur, sur Villard-Reculas, la fin naturelle du test : l’écran de résultat s’ouvre au lieu de laisser la route continuer. Si les 33 minutes ne peuvent pas être attendues et qu’aucun moyen existant n’avance le temps de séance, déclarer la fin naturelle non observée
- [x] 3.4 Si la confirmation **Power Dropped** peut être provoquée, vérifier dans le navigateur que **End Test** ouvre le même écran de résultat ; sinon déclarer cette fin non vue en mock
- [x] 3.5 Si aucun home trainer n’est branché, déclarer le trainer réel et l’ERG non vérifiés

## Workflow follow-up

- Archiver le changement seulement si le comportement livré correspond aux specs.
- Ne pas fusionner, ne pas déployer.
