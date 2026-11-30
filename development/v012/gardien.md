# Zangbéto · export mobile préparé

Le GLB Hunyuan V3.1 Pro a été reconstitué et vérifié contre le manifeste fourni. L’original de 59 393 520 octets reste parmi les sources de travail. Il contient un maillage de 499 984 triangles, trois textures 4 096 × 4 096 et une matière PBR. Le lien direct reste bloqué dans le Cloud et le domaine nécessaire est `v3b.fal.media`. [Source fal](https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb) · [Manifeste](originals-manifest.json)

L’export de revue mesure 2,18 unités du jeu. Il contient 42 498 triangles et pèse 1 139 052 octets. Le raphia conserve ses couleurs et sa silhouette. La matière est mate, les textures sont en WebP à 1 024 × 1 024 et le maillage est compressé avec Meshopt. La boucle `Raphia` déplace discrètement les mèches du manteau par deux morph targets. Le couvre-chef et la base conservent leurs appuis.

Dans Chromium au format iPhone, GLTFLoader a chargé le GLB et AnimationMixer a fait évoluer les poids du manteau. `gl.getError()` est resté à zéro. Le GLB est prêt pour une revue de placement et d’éclairage dans le jeu. La version jouable conserve le raphia procédural animé et ses deux variantes. [Export GLB](zangbeto-mobile.glb) · [Comparatif visuel](../evidence/v012/zangbeto-comparatif.jpg) · [Résultat navigateur](../evidence/v012/zangbeto.json)

## Reproduire l’export

Les deux étapes Blender sont exécutées sur l’original vérifié puis sur le maillage déjà simplifié. Les fichiers intermédiaires restent dans un dossier de travail.

```sh
blender -b --python-exit-code 1 --python development/v012/prepare_guardian.py -- zangbeto.glb --staged gardien-studio.glb
gltf-transform simplify gardien-studio.glb gardien-lite.glb --ratio .085 --error .005 --lock-border true
gltf-transform resize gardien-lite.glb gardien-1k.glb --width 1024 --height 1024
blender -b --python-exit-code 1 --python development/v012/prepare_guardian.py -- gardien-1k.glb --animated gardien-fibres.glb
gltf-transform webp gardien-fibres.glb gardien-webp.glb --quality 92 --effort 85
gltf-transform meshopt gardien-webp.glb zangbeto-mobile.glb --level high --quantization-volume scene
```

Les points de placement sont les appels à `guard3` dans `v012/forest.js`. Le chargement glTF, l’animation et la caméra partagée sont déjà utilisés par `v012/hero.js`.
