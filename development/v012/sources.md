# Sources du personnage et du décor

## Matériaux disponibles localement

Le maillage de jeu vient des six surfaces du cache `v011/assets/course.bin.gz`. La première pose a fourni les sommets d’origine, leurs UV et leurs normales. Les autres poses ont permis d’estimer les transformations des articulations et de corriger les poids près des raccords. Le visage et le wax reprennent la texture du projet `v011/assets/mere.jpg`. Le fichier Blender contient l’atlas JPEG d’origine et la version mobile utilise le même atlas en WebP à pleine résolution.

Le ZIP de passation contient `reference/V02.html`, trois vues en A-pose et quatre vues de la mère, ainsi que les planches des gardiens. La V0.2 a servi de référence à la terre rouge, à la lumière chaude et à la composition de la forêt. Aucun GLB, FBX ni fichier Blender original de la mère n’a été trouvé dans les versions présentes ou dans le ZIP.

La séquence de course récupère des poses du cache historique attribué à CMU 35_17. Le cycle extrait de `CMU_111_24_run.bvh` fournit des variations mesurées pour le bassin, le torse et les bras. La base CMU est libre d’usage en recherche et pour le commerce. Elle a été obtenue sur mocap.cs.cmu.edu et financée par la NSF via EIA-0196217. La conversion BVH est créditée à Bruce Hahne. [Licence et provenance CMU](../motion/README.md)

## Exports retrouvés dans l’historique fal

Les cinq requêtes GET ont reçu HTTP 403 dans le Cloud. Le domaine exact nécessaire est `v3b.fal.media`. Le service de configuration a refusé l’ajout pour la configuration publiée utilisée par ce chat.

| Source | Fichier | Inspection prévue dès réception |
| --- | --- | --- |
| Meshy, mère riggée | `HUyaMlOF8DnS-x-807C5P_rigged_character.glb` | Hiérarchie, pose de liaison, poids, continuité de la peau et du pagne. [Export](https://v3b.fal.media/files/b/0ab478fc/HUyaMlOF8DnS-x-807C5P_rigged_character.glb) |
| Tripo, mère originale | `pRrjIKJHs2kyqWC192v9j_model.glb` | Silhouette, visage, UV et comparaison avec la référence V0.2. [Export](https://v3b.fal.media/files/b/0ab478f4/pRrjIKJHs2kyqWC192v9j_model.glb) |
| Hunyuan, mère HD | `PR0B0YJf_4XV4TpBGDC0O_model.glb` | Fidélité du visage et de la tenue, topologie et aptitude à transférer des poids. [Export](https://v3b.fal.media/files/b/0ab47975/PR0B0YJf_4XV4TpBGDC0O_model.glb) |
| Hunyuan, gardien | `HZSB9qb7Ie6HOj7fO-YQe_model.glb` | Géométrie de raphia, matière, textures et poids sur mobile. [Export](https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb) |
| Terre rouge | `qvh_n-FTo2SMVhoW92lPC.jpg` | Résolution, teintes, raccord de répétition et coût de rendu. [Export](https://v3b.fal.media/files/b/0ab47b0b/qvh_n-FTo2SMVhoW92lPC.jpg) |

Le rapport JSON de `prepare_guardian.py` peut servir sur chaque GLB avec les options par défaut. Il liste les maillages skinnés, la hiérarchie des os, les éventuels clips, les matériaux, les dimensions et les textures. Réserver la normalisation `--staged` au gardien, car elle élève le modèle à la taille du gardien et modifie ses matériaux. Les exports sources et les références du ZIP restent séparés du dossier livré au navigateur.
