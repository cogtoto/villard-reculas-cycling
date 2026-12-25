# Design

## Context

Voir `proposal.md` pour la motivation, et `specs/ftp-test/spec.md` pour le comportement voulu.

État observé sur `release/v0.5.76` :

- Le test FTP est une séance `isTest` dans le jeu web. Le HUD montre **Stop Test**. Une chute de puissance pendant la rampe ouvre **Power Dropped** avec **End Test** ou **Continue**.
- Chaque image de rendu ajoute la puissance à un historique, puis ne garde que les 60 derniers échantillons. La détection de chute lit ces derniers échantillons.
- `calculateEstimatedFTP` exige 60 échantillons et prend 75 % de la meilleure fenêtre de 60 échantillons. Comme l’historique est tronqué et calé sur les images, ce n’est ni une vraie minute ni tout le test. Moins de 60 images donne `null`, affiché `nullW`.
- Le pic affiché est le maximum d’un échantillon, pas une moyenne d’une minute.
- La fin naturelle (`getCurrentInterval` renvoie vide) arrête l’ERG, cache le HUD, et laisse la sortie continuer. Le commentaire du code demande encore un résumé avec estimation FTP.
- **Stop Test** et **End Test** appellent déjà l’écran de résultat existant. Enregistrer écrit `vv.ftp` ; Garder ne l’écrit pas. Ensuite la sortie continue, sans résumé.
- Le résumé de sortie existe déjà : **Stop** puis **Stop & see summary**, avec **Resume ride** et **End ride**. **End ride** recharge la page vers l’accueil.

## Goals / Non-Goals

**Goals:**

- Un seul chemin de fin de test : calcul, écran de résultat, choix, puis résumé.
- Un historique de puissance du test entier, échantillonné dans le temps, distinct de la fenêtre courte de détection de chute.
- Aucune écriture de FTP tant que le cycliste n’a pas choisi Enregistrer, et aucune écriture s’il n’y a pas de chiffre.

**Non-Goals:**

- Changer le protocole de rampe, le coaching, ou le seuil de détection de chute.
- Recalculer la détection de chute en secondes plutôt qu’en échantillons récents.
- Modifier le résumé de sortie, **Resume ride**, ou le bouton général **Stop**.
- Ajouter l’affichage de la meilleure minute. L’écran actuel peut garder d’autres champs ; s’il montre encore un pic, ce pic ne doit plus être le maximum d’un seul échantillon. Ce changement n’exige pas ce champ.

## Decisions

### Un historique de test, pas les 60 dernières images

Garder pour tout le test une série de puissance réelle, un point environ chaque seconde. La meilleure minute est la plus haute moyenne d’une fenêtre continue de 60 secondes de cette série, échauffement compris. La FTP proposée est cette moyenne multipliée par 0,75, arrondie au watt.

Alternative écartée : continuer à moyenner 60 images. À 30 ou 120 images par seconde, 60 images ne font pas une minute, et tronquer l’historique perd le meilleur effort du début.

### Séparer calcul FTP et détection de chute

La détection actuelle a besoin des derniers échantillons, pas de tout le test. La laisser sur une fenêtre récente. Ne pas réutiliser cette fenêtre pour proposer la FTP.

Alternative écartée : tout baser sur la série à 1 Hz. Cela changerait le moment où **Power Dropped** apparaît, hors scope.

### Trois fins, un seul affichage

Fin naturelle, **Stop Test**, et **End Test** après chute appellent le même calcul et le même écran. **Continue** reprend le test et n’ouvre pas l’écran. La fin naturelle n’enchaîne plus sur la route libre.

### Pas d’enregistrement à l’ouverture

L’écran lit la FTP actuelle, affiche proposition, actuelle et écart, et n’écrit `vv.ftp` qu’au choix Enregistrer. Si aucune minute complète n’existe, pas de proposition, message de test trop court, seulement Garder. Ne jamais écrire `null`, `NaN`, ni une valeur lue depuis un texte `nullW`.

### Ensuite le résumé existant

Après Enregistrer ou Garder, fermer l’écran de résultat et ouvrir le résumé de sortie déjà utilisé par **Stop**. Mettre la sortie en pause comme à l’ouverture de ce résumé, pour que **Resume ride** et **End ride** restent cohérents. **End ride** ramène à l’accueil comme aujourd’hui.

Alternative écartée dans la recommandation validée : rester sur la route en sortie libre après le choix.

### Vérification sans home trainer

Le mock suffit pour l’écran, le choix, le résumé et le test trop court. Un chiffre mock n’est pas une FTP d’athlète. Le home trainer réel et l’ERG se déclarent non vérifiés s’ils n’ont pas été branchés. La chute de puissance mock ne descend pas sous 20 W : **End Test** se vérifie en provoquant la confirmation, ou se déclare non vu en mock.

## Risks / Trade-offs

- [Oublier de vider l’historique au départ d’un nouveau test] → La proposition mélangerait deux sorties. Mitigation : repartir d’un historique vide au début de chaque test.
- [Échantillonner encore à chaque image] → Le chiffre resterait faux dès que le rendu n’est pas à 1 Hz. Mitigation : cadencer sur le temps écoulé du test.
- [Enregistrer en lisant le texte de l’écran] → Un `nullW` ou un tiret deviendrait la FTP. Mitigation : n’enregistrer que le nombre proposé, et seulement s’il existe.
- [Ouvrir le résumé sans pause] → **Resume ride** et le chrono divergeraient. Mitigation : le même état de pause que le résumé actuel.
- [Fin naturelle non attendue assez longtemps en vérification] → Le scénario le plus visible resterait non joué. Mitigation : une tâche navigateur dédiée, éventuellement en avançant le temps de séance si un moyen de test existe déjà ; sinon attendre la durée réelle ou déclarer la fin naturelle non observée.

## Migration Plan

1. Relire et accepter cette proposition. Pas d’apply avant cette relecture.
2. Apply sur une branche partie de `release/v0.5.76` : historique du test, calcul, trois fins, écran, choix, résumé.
3. Vérifier dans le navigateur les scénarios de `specs/ftp-test/spec.md`.
4. Rollback : revenir à `release/v0.5.76` tant que le changement n’est pas fusionné.
5. Archiver seulement si le comportement livré correspond aux specs. Ne pas fusionner ni déployer dans cette étape de planification.

## Open Questions

Aucune. Les hypothèses de `proposal.md` ferment les détails non tranchés par la recommandation validée.
