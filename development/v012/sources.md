# Sources du personnage et du décor

## Matériaux disponibles localement

Le maillage de jeu vient des six surfaces du cache `v011/assets/course.bin.gz`. La première pose a fourni les sommets d’origine, leurs UV et leurs normales. Les autres poses ont permis d’estimer les transformations des articulations et de corriger les poids près des raccords. Le visage et le wax reprennent la texture du projet `v011/assets/mere.jpg`. Le fichier Blender contient l’atlas JPEG d’origine et la version mobile utilise le même atlas en WebP à pleine résolution.

Le ZIP de passation contient `reference/V02.html`, trois vues en A-pose et quatre vues de la mère, ainsi que les planches des gardiens. La V0.2 a servi de référence à la terre rouge, à la lumière chaude et à la composition de la forêt. Aucun GLB, FBX ni fichier Blender original de la mère n’a été trouvé dans les versions présentes ou dans le ZIP.

La séquence de course récupère des poses du cache historique attribué à CMU 35_17. Le cycle extrait de `CMU_111_24_run.bvh` fournit des variations mesurées pour le bassin, le torse et les bras. La base CMU est libre d’usage en recherche et pour le commerce. Elle a été obtenue sur mocap.cs.cmu.edu et financée par la NSF via EIA-0196217. La conversion BVH est créditée à Bruce Hahne. [Licence et provenance CMU](../motion/README.md)

## Exports originaux fal

Les liens directs répondent HTTP 403 dans le Cloud. Le domaine exact à autoriser est `v3b.fal.media`. La configuration réseau publiée utilisée par ce chat refuse actuellement d’ajouter ce domaine. Les deux GLB légers ont ensuite été fournis en pièces jointes et inspectés dans Blender. Les deux GLB lourds ont été reconstitués depuis les fragments. Chaque fragment et les deux fichiers finaux correspondent aux tailles et SHA-256 du [manifeste](originals-manifest.json).

| Source | Fichier | État |
| --- | --- | --- |
| Meshy, mère riggée | `HUyaMlOF8DnS-x-807C5P_rigged_character.glb` | Inspecté dans Blender. Armature de 24 os, un maillage et une piste d’une seule pose. [Export](https://v3b.fal.media/files/b/0ab478fc/HUyaMlOF8DnS-x-807C5P_rigged_character.glb) |
| Tripo, mère originale | `pRrjIKJHs2kyqWC192v9j_model.glb` | Inspecté dans Blender. 24 468 triangles et aucun squelette. Meshy a le même nombre de triangles et les trois mêmes images intégrées, octet pour octet. [Export](https://v3b.fal.media/files/b/0ab478f4/pRrjIKJHs2kyqWC192v9j_model.glb) |
| Hunyuan, mère HD | `PR0B0YJf_4XV4TpBGDC0O_model.glb` | Inspectée dans Blender et rendue dans le navigateur. Pose en A, 499 994 triangles, textures 4 096 × 4 096 et aucun squelette. Le visage et le wax concordent avec le maillage déjà présent en jeu. [Export](https://v3b.fal.media/files/b/0ab47975/PR0B0YJf_4XV4TpBGDC0O_model.glb) |
| Hunyuan, gardien | `HZSB9qb7Ie6HOj7fO-YQe_model.glb` | Inspecté dans Blender. 499 984 triangles et trois images 4 096 × 4 096. Un export mobile a été préparé. [Rapport du gardien](gardien.md) [Export](https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb) |
| Terre rouge | `qvh_n-FTo2SMVhoW92lPC.jpg` | Illustration visible dans le chat. Le fichier JPEG n’est pas monté dans l’exécuteur. Le jeu utilise toujours la texture de latérite du projet. [Export](https://v3b.fal.media/files/b/0ab47b0b/qvh_n-FTo2SMVhoW92lPC.jpg) |

La comparaison de face des exports Meshy et Tripo confirme le même personnage et le même wax. Le Hunyuan HD est visuellement le plus proche du visage et des motifs présents en jeu. La V0.12 reprend les surfaces corrigées du cache existant, en conservant cette direction artistique et les raccords du vêtement. Une première application des clips à la peau Meshy brute a créé de forts pincements du tissu et des déformations des épaules. Sur la V0.12, le script `bind_meshy.py` replace les 24 os de la hiérarchie Meshy sur les surfaces corrigées déjà présentes dans le jeu. Il reprend les proportions mesurées du cou, des clavicules, du rachis et des deux avant-pieds. Le roulement des orteils utilise leurs propres poids sur les sandales, avec un retour progressif après la poussée. Les quatre os dédiés au wax complètent la hiérarchie. Le cache historique reste la base du mouvement et des raccords de peau.

[Comparaison des trois modèles et du personnage en jeu](../evidence/v012/meres-comparatif.jpg) · [Essai de déformation Meshy et résultat retenu](../evidence/v012/retargeting-comparatif.jpg)

Le [rapport de hiérarchie glTF](../evidence/v012/rig-meshy.json) vérifie les 24 os Meshy et leur parenté dans l’export de jeu. Le script Blender `prepare_guardian.py` liste les maillages, les os, les clips, les matériaux et les textures d’un GLB local. Réserver l’option `--staged` à la préparation du gardien.
