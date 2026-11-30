# BENIN RUN V0.13

La V0.13 part du commit V0.12 `38f4230`. La version d’essai est installée dans `v013/`. Le travail porte sur les mouvements de la mère, la lisibilité des obstacles et la poursuite du Zangbéto dans la forêt d’origine.

## Observation du test iPhone V0.12

La vidéo utilisateur dure 5,72 s et couvre environ 5 à 23 m. Les foulées et le balancement des bras se lisent mal depuis l’arrière. La distance apparente du gardien varie peu dans ce passage. De grandes feuilles entrent dans la voie droite au milieu de la vidéo. Les silhouettes d’arbres se répètent et le premier tronc a des contours très réguliers. L’extrait montre la course et l’approche du premier tronc. Les comparatifs rejouent aussi le saut, la glissade et le franchissement du ravin. L’enregistrement de l’utilisateur reste dans les fichiers de travail.

## Mouvements et poursuite

- La course exploite les articulations du cycle CMU 111_24, images 113 à 226, transposées dans la hiérarchie Meshy à 28 os. La morphologie, la texture et le motif wax proviennent du modèle établi. Les appuis repérés dans la capture ont été raccourcis afin de ménager deux phases aériennes à la cadence du jeu. La position du terrain et la phase de course utilisent la même distance parcourue, sur un cycle de 2,85 m. La cinématique inverse maintient l’appui dans les courbes et libère le pied lors des grands écarts de voie. [Capture source et droits](../motion/README.md) · [Modèle Blender](mere-v013.blend)
- L’audit du clip mesure une flexion maximale des genoux de 71° et 72°, une inclinaison du torse de 20° environ et des excursions avant-arrière des poignets de 0,93 m et 1,16 m. La dérive du point d’appui du clip sur une ligne droite est inférieure au millimètre à pleine charge. Ce calcul porte sur le clip avant export. Le jeu applique aussi une correction d’appui à chaque image. [Mesures de l’armature](../evidence/v013/audit-motion.json)
- Le saut a une mise en charge, une trajectoire aérienne parabolique culminant à 1,02 m et une réception fléchie. En milieu de glissade, les deux chevilles précèdent le bassin de 1,02 m et 1,07 m. Les transitions de saut et de glissade sont animées et interpolées avec la course. Le pivot latéral de la caméra pendant la glissade donne davantage de place aux jambes. Leur silhouette reste peu lisible à certains instants vus de dos. [Vidéo course et gestes](../evidence/v013/course-et-gestes.mp4)
- La doublure, le wax et l’ourlet partagent les poids aux coutures. Vingt-cinq formes correctives écartent le tissu des cuisses et des mollets aux poses principales. La hauteur et les déplacements avant-arrière du pagne restent contrôlés par les os du tissu. Ces poses interpolées laissent la validation des cas extrêmes de pagne et de changement de voie à la revue visuelle sur appareil.
- Le Zangbéto fal fourni devient le poursuivant. Son déplacement suit l’historique des voies dans le décor, avec une vitesse et un écart propres. Il se décale sur un côté et se rapproche après un choc. Le clip `Raphia` du GLB suit sa distance parcourue. La course de validation a mesuré des écarts de 2,39 à 3,35 m à trois points du parcours. [Provenance du modèle](../v012/gardien.md) · [Vidéo poursuite et ravin](../evidence/v013/poursuite-et-ravin.mp4)

## Décor et rendu

La caméra de Three.js et le décor utilisent la même projection. La piste courbe en coordonnées du monde. Les ravins ont des lèvres irrégulières, des parois à plusieurs niveaux, des racines visibles et un fond à 4,12 m sous la piste. Les textures d’origine restent en place sur la latérite, les troncs et les plantes. Les éléments de forêt sont regroupés en segments avec des clairières et des orientations variées. Les plantes basses et les racines proches sont tenues hors des voies. Les ombres des troncs sont projetées sur la piste. La brume, les ombres de contact et le raccord entre la terre et l’humus améliorent la profondeur. Le premier rondin est fuselé avec des sections et une fourche. Les cauris sont des volumes rotatifs avec une fente et un reflet.

Three.js, GLTFLoader et Meshopt sont servis localement. La mère a 56 500 triangles, 28 os et un GLB de 2,04 Mo. Le GLB animé du Zangbéto compte 42 498 triangles pour 1,14 Mo. Les maillages du décor sont mis en mémoire par segment et dessinés du premier plan vers l’arrière afin de réduire le recouvrement. La densité du rendu s’ajuste aux temps d’image. Le bouton **FPS** ouvre le 95ᵉ percentile du temps d’image et la densité active.

## Vérification

Le scénario tactile Chromium utilise le profil iPhone 13. Il a atteint **100,13 m et 17 cauris**, franchi les deux ravins et les branches basses et validé les quatre gestes, la protection, la pause, la reprise, le redémarrage, la chute et la capture par le Zangbéto. L’injection d’une texture absente et la perte de contexte WebGL présentent un message et permettent le rétablissement au rechargement. WebKitGTK 2.54.3 a chargé les deux modèles, lancé la partie et franchi 5 m. Les parties de test ont remonté zéro erreur JavaScript ou WebGL. [Chromium](../evidence/v013/tests-chromium.json) · [WebKitGTK](../evidence/v013/tests-webkitgtk.json) · [Capture à 100 m](../evidence/v013/100-metres.png)

| Mesure du navigateur | V0.12 | V0.13 |
| --- | ---: | ---: |
| Images/s | 1,94 | 3,66 |
| Temps médian d’une image | 517 ms | 283 ms |
| 95ᵉ percentile | 1 033 ms | 517 ms |
| Ressources chargées | 3,18 Mo | 4,77 Mo |
| Fin du chargement des ressources | 806 ms | 981 ms |

Trois séries par version dans Chromium 156, sur SwiftShader logiciel et avec un canevas identique de 471 × 837 px. Chaque série mesure les intervalles réels de `requestAnimationFrame` pendant 6,5 s après le départ. La simulation plafonne le temps intégré par image et les deux versions avancent à des vitesses différentes. La distance couverte pendant chaque mesure figure dans les données brutes. Les comparatifs visuels relèvent une image toutes les 100 ms de jeu, aux mêmes repères et avec les commandes adaptées à la position des obstacles. La glissade V0.12 est rejouée au même endroit que la nouvelle branche V0.13. Le 10 FPS visible dans la capture du scénario de 100 m vient de l’horloge de test. Les performances et le toucher sur iPhone physique restent à mesurer. [Mesures brutes](../evidence/v013/performance.json) · [Planche du ravin](../evidence/v013/comparatif-ravin.jpg)

L’archive envoyée au site privé a été extraite et servie pour un second essai en 402 × 874. La partie a franchi 6 m et les deux vidéos H.264 se sont lues. Le contrôle de publication confirme un accès limité au propriétaire. Le proxy Cloud bloque l’accès direct au domaine du site depuis l’environnement de test. [Test de l’archive](../evidence/v013/tests-preview-package.json)

La branche garde le moteur WebGL et Three.js pour conserver le parcours, le contenu et la prévisualisation Safari. Unity permettrait de réutiliser le squelette, les textures et les clips via un importateur glTF ou un export FBX de Blender. Il faudrait transférer la logique du parcours, des gestes, des collisions et du rendu du décor en C#, puis comparer un export iOS natif avec la V0.13 sur le même appareil. Les mesures SwiftShader seules ne permettent pas de détecter un plafond de performance sur iPhone. La migration n’a pas été lancée.

## Reproduire

Exécuter les commandes à la racine du dépôt. Les outils requis sont Python avec NumPy, SciPy, Playwright et Pillow, Chromium, Blender 4.3+, FFmpeg et glTF Transform 4.1.3. La préparation de la mère utilise le fichier Meshy original fourni. Les sources des autres ressources restent répertoriées dans la documentation V0.12. [Inventaire original](../v012/sources.md)

```sh
python3 -m http.server 3003
# Dans un autre terminal
PYTHONDONTWRITEBYTECODE=1 python3 development/v013/test_browser.py /tmp/benin-v013-tests
PYTHONDONTWRITEBYTECODE=1 python3 development/v013/verify.py benchmark /tmp/benin-v013-mesures
PYTHONDONTWRITEBYTECODE=1 python3 development/v013/verify.py capture /tmp/benin-v013-planches
PYTHONDONTWRITEBYTECODE=1 python3 development/v013/compare_video.py /tmp/benin-v013-planches /tmp/benin-v013-films
bash development/v013/build.sh /tmp/benin-v013-blender /chemin/node_modules /chemin/vers/mere-meshy.glb
PYTHONDONTWRITEBYTECODE=1 python3 development/v013/audit_motion.py /tmp/benin-v013-blender/mother.npz
python3 development/v013/make_preview.py /tmp/benin-v013-site --comparatifs /tmp/benin-v013-films
```

Le jeu local se trouve à l’adresse `http://127.0.0.1:3003/v013/`. L’option `?fixed` fige la densité du rendu pour des mesures comparables. Dans Blender, les trois actions se trouvent dans l’éditeur NLA et les correctifs du pagne dans les clés de forme. Sur le site d’essai, les vidéos se trouvent dans `/comparatifs/`.
