# Gardien en raphia · préparation d’intégration

Les deux gardiens texturés de V0.11 restent disponibles en jeu. En V0.12, les gardiens éloignés utilisent moins de fibres géométriques. La silhouette et les fibres animées du gardien au premier plan sont conservées.

Fichier de référence Hunyuan V3.1 Pro, 59 393 520 octets selon la passation. Le téléchargement depuis le Cloud renvoie HTTP 403. Le domaine à autoriser pour la lecture est exactement `v3b.fal.media`. Si le lien a expiré, il faut le fichier GLB brut d’origine ou un lien actualisé. [GLB brut](https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb) · [Aperçu](https://v3b.fal.media/files/b/0ab485f9/W7lE-ypURCU-_R48cX4Y3_preview.png)

Conserver l’original hors du dossier servi. Le script Blender donne les dimensions, triangles, matériaux et tailles de texture. Avec `--staged`, il aligne le sol, centre le modèle, règle sa hauteur à 2,18 unités du jeu et prépare un matériau mat. Le résultat intermédiaire sert à la revue de topologie et d’éclairage.

```sh
blender -b --python-exit-code 1 --python development/v012/prepare_guardian.py -- gardien-brut.glb --staged gardien-studio.glb
```

Une fois l’export revu de face, de profil et de dos, préparer la variante mobile avec la même chaîne de simplification et de compression Meshopt que la mère. Dans `v012/forest.js`, les points d’intégration sont les deux appels de `guard3`. Le loader et la caméra Three.js sont dans `v012/hero.js`. Valider d’abord une occurrence mobile avec le shader de raphia actuel en secours. L’animation de fibres issue du jeu reste la référence de mouvement avant le travail sur le GLB.
