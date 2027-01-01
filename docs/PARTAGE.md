# Partage web

Une note s'envoie par un lien : celui qui le reçoit l'ouvre dans son navigateur, sans compte ni application. Il lit la
note telle qu'elle est aujourd'hui, et ses modifications suivantes en rechargeant la page.

```
 App ── 1. envoie la note à GitHub ──► GitHub ◄── 3. va la chercher ── notes-server ──► GET /p/<jeton> ──► navigateur
  └──── 2. « partage cette note » (jeton du serveur) ──────────────────────►┘
```

## Décisions

- **Il faut le serveur.** Sans lui, l'app ne montre ni bouton ni menu de partage ; le raccourci et une phrase dans
  *Réglages › Serveur* disent ce qu'il apporte. Relié par une adresse en `http://`, celle de la maison, l'app prévient que
  le lien n'ira pas plus loin.
- **Les partages vivent sur le serveur** (`shares.db`, à côté du journal), pas dans le dépôt : arrêter un partage vaut à la
  seconde, sans attendre de synchro. C'est la seule donnée du serveur qu'on ne peut pas reconstruire ; la perdre coupe les
  liens, rien d'autre.
- **Un lien par note.** Demander deux fois le partage rend le même lien. Pour en changer : arrêter, puis partager.
- **Lecture seule**, et le lien suit la note. Une version figée demanderait une copie ; une page modifiable, des comptes.
- **Échéance** : 7 jours d'office, ou 1 jour, 30 jours, jamais. La changer repart d'aujourd'hui et rouvre un lien expiré.
- **Mot de passe** facultatif, d'au moins 8 caractères, gardé sous forme Argon2id : personne ne peut le relire.
- **Ce que voit le destinataire** : le titre, le texte, les images citées, la date de modification, les échéances et les
  priorités des todos. **Ce qu'il ne voit pas** : carnet, profil, tags de la note, rappels, répétitions, date de fin des
  todos, commentaires HTML, identifiants, et le contenu des autres notes, dont le lien devient un simple texte.
- **Les photos partent sans leurs métadonnées** : une photo de téléphone dit où elle a été prise. Le serveur les retire des
  JPEG, PNG et WebP. Il ne sait pas le faire d'un AVIF : s'il en porte, l'image n'est pas montrée.
- **Pas de JavaScript sur la page**, et une politique de sécurité qui l'interdit : une note ne peut rien exécuter.
- **Hors des moteurs de recherche**, toujours. L'aperçu d'une messagerie montre le titre et le début du texte ; avec un mot
  de passe, seulement qu'une note est protégée.
- **Le jeton du serveur publie** : qui l'a peut lister, créer et arrêter des partages. Il reste sur les PC de l'auteur.
- **Langue** : le français ou l'anglais, selon le navigateur du destinataire.
- **Une note à la corbeille n'est plus lisible** ; restaurée, son lien remarche. Effacée, son partage disparaît.

## Critères d'acceptation

### Auteur

1. Depuis une note ouverte, un bouton, le clic droit, `Ctrl+K` ou un raccourci ouvrent la fenêtre « Partager ».
2. Deux gestes suffisent : ouvrir, puis « Créer le lien ». Le lien est alors déjà dans le presse-papiers.
3. Ce qui vient d'être tapé est envoyé avant que le lien n'existe : il ne montre jamais une version d'avant.
4. La fenêtre prévient que la suite sera visible aussi, et signale un texte qui ressemble à un mot de passe.
5. Échéance et mot de passe se règlent avant comme après. Le partage s'arrête d'un bouton, avec confirmation.
6. Une note partagée se reconnaît dans la liste et dans son en-tête ; « Partagées » les réunit dans la barre latérale.
7. Serveur injoignable, trop ancien, jeton refusé, GitHub injoignable, note vide : chaque cas dit quoi faire, et rien n'est
   partagé à moitié.
8. Un double clic, ou deux PC en même temps, ne créent qu'un lien.

### Destinataire

9. Un navigateur vierge ouvre le lien et montre tout : titres, listes, todos, tableaux, code, citations, liens, images.
10. Une modification synchronisée apparaît au rechargement.
11. Note vide, lien inconnu, lien expiré, serveur qui démarre, mot de passe faux, trop d'essais : une page claire pour
    chacun, avec le bon code HTTP.
12. La page est lisible sur un téléphone et sur un grand écran, en clair et en sombre, au clavier et au lecteur d'écran.
13. Une très longue note s'ouvre vite ; un tableau ou une ligne de code trop larges défilent sans élargir la page.
14. Le lien collé dans une messagerie donne un aperçu propre.

### Sécurité

15. Le lien porte 128 bits tirés au hasard, sans rapport avec la note.
16. Chaque accès, images comprises, est vérifié par le serveur : existence, échéance, mot de passe, corbeille.
17. Créer, lister, changer et arrêter un partage demandent le jeton du serveur.
18. Arrêté, un lien répond tout de suite comme un lien qui n'a jamais existé.
19. Une image non citée par la note, ou un autre fichier du dépôt, ne s'obtient pas par le lien.
20. HTML, scripts, liens `javascript:` et caractères spéciaux d'une note s'affichent comme du texte.
21. Dix mots de passe faux bloquent les essais un quart d'heure. Changer le mot de passe ferme les pages déjà ouvertes.
22. La page n'est gardée par aucun cache, n'est réécrite par aucun proxy, n'envoie son adresse à aucun site, et ne
    s'affiche pas dans le cadre d'un autre.
