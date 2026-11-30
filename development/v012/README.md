# BENIN RUN · V0.12

La V0.12 est disponible dans `v012/` sur la branche `codex/benin-run-v012-visual`. La branche V0.11, la production et leurs fichiers de jeu conservent leur état d’origine.

## Jouer et revoir

Depuis la racine du dépôt :

```sh
python3 -m http.server 3000
```

Ouvrir [la V0.12 locale](http://127.0.0.1:3000/v012/). Glisser à gauche ou à droite pour changer de voie. Glisser vers le haut pour sauter et vers le bas pour glisser. Les flèches fonctionnent aussi au clavier.

La version de prévisualisation privée a été publiée à partir du même paquet statique. La [capture du déploiement](../evidence/v012/preview-hebergee.jpg) montre l’écran d’accueil avec le modèle chargé. Pour préparer un paquet autonome et le servir sur un réseau Wi-Fi local, créer un dossier vide et y lancer le serveur. Depuis l’iPhone connecté au même Wi-Fi, ouvrir l’adresse IP locale de cet ordinateur sur le port 3000.

```sh
python3 development/v012/make_preview.py /tmp/benin-run-preview
python3 -m http.server 3000 --bind 0.0.0.0 --directory /tmp/benin-run-preview
```

## Personnage et éclairage

- L’armature comprend les 24 os de la hiérarchie Meshy adaptée à la mère du jeu et quatre os pour les panneaux du pagne et l’ourlet. Elle déforme le maillage, la silhouette et les UV récupérés du cache V0.11. Le visage et le wax reprennent l’atlas original du projet. Le [fichier Blender éditable](mere.blend) inclut l’atlas JPEG original et les actions.
- La course combine les transformations estimées des poses CMU déjà présentes dans le cache et des courbes de bassin, de torse et de bras extraites de CMU 111_24. La phase suit les mètres parcourus. Le solveur IK maintient chaque cheville à une position fixe du sol pendant la fenêtre d’appui. Dans les fenêtres mesurées, le déplacement avant-arrière des chevilles passe de 28 à 0 mm et de 39,5 à 0 mm en unités du jeu. Cette mesure porte sur les chevilles et les poses générées. Les articulations d’avant-pied mesurées sur le rig Meshy ajoutent un déroulé des orteils de 10° en fin d’appui, vérifié dans le fichier Blender exporté.
- Le saut et la glissade ont chacun un clip squelettique. Le premier comprend l’impulsion, le repli des jambes et la réception. La glissade abaisse le bassin, fléchit une jambe et étend l’autre. `AnimationMixer` mélange chaque clip avec la course à l’entrée et à la sortie. Le pagne suit des os de tissu pondérés avec une amplitude amortie. Une revue des contacts entre le tissu et les jambes reste à faire aux poses extrêmes.
- Three.js 0.172.0, GLTFLoader et le décodeur Meshopt sont servis localement. Le rendu de la mère utilise un GLB compressé, six maillages skinnés et un atlas WebP de 2 048 × 2 048 px. Le GLB pèse 1 614 536 octets. Les textures du décor viennent des ressources d’origine.
- Le décor conserve le rendu WebGL de la V0.11 en partageant le tampon de profondeur avec Three.js. La V0.12 maintient en mémoire des sections de végétation texturée, renforce la couleur de la latérite, ajoute les ombres directionnelles des troncs et une brume chaude derrière plusieurs couches de végétation. Les cauris et les gardiens éloignés utilisent des maillages plus légers.

[Inventaire des sources et des exports fal](sources.md) · [Préparation du nouveau gardien](gardien.md)

## Vérification

Playwright, Chromium 156, profil iPhone 13. **100,41 m, 20 cauris, 501 points**, aucune erreur JavaScript ni WebGL. Les assertions V0.11 ont été reprises pour les trois voies, le saut, la glissade, le tronc, les ravins, l’artefact, la pause, la reprise, la chute, la relance et le retour à l’accueil. Le test a aussi vérifié le message produit par une texture absente et une perte de contexte WebGL. Les assertions V0.12 valident la présence du squelette et l’activation des clips de saut et de glissade. [Résultat Chromium](../evidence/v012/chromium.json) · [Capture à 100 m](../evidence/v012/100-metres.png)

WebKitGTK 2.54.3 a chargé le même build et parcouru **5,26 m** sans erreur JavaScript ni WebGL, en fenêtre 390 × 664 avec agent utilisateur iPhone. Le téléchargement officiel WebKit de Playwright reste bloqué par la politique réseau du Cloud. Safari sur iPhone physique et son débit GPU restent à mesurer. [Résultat WebKitGTK](../evidence/v012/webkitgtk.json) · [Capture WebKitGTK](../evidence/v012/webkitgtk.png)

### Comparaison V0.11 / V0.12

[Vidéo avant/après](../evidence/v012/avant-apres.mp4) · [Course](../evidence/v012/course-comparatif.jpg) · [Saut](../evidence/v012/saut-comparatif.jpg) · [Glissade](../evidence/v012/glissade-comparatif.jpg) · [Comparaison des trois mères](../evidence/v012/meres-comparatif.jpg)

Trois passages locaux par version dans Chromium et le même profil iPhone 13. Le tableau donne la médiane des passages. Les intervalles d’image ont été mesurés sur 6,5 secondes à partir de 2 m. SwiftShader rend le jeu en logiciel dans cet environnement. Les images par seconde et les intervalles ci-dessous décrivent ce banc.

| Indicateur | V0.11 | V0.12 |
| --- | ---: | ---: |
| Ressources transférées | 12,72 Mo | 3,18 Mo |
| Dernière ressource reçue après navigation | 992 ms | 622 ms |
| Triangles de la mère | 146 115 | 56 500 |
| Images par seconde | 1,73 | 1,77 |
| Intervalle d’image médian | 583 ms | 567 ms |
| Intervalle d’image au 95ᵉ percentile | 633 ms | 1 000 ms |

Le poids chargé baisse de 75 %. La fréquence médiane remonte légèrement et les images les plus lentes restent plus longues sur ce banc. [Mesures brutes](../evidence/v012/performance.json) · [Audit des appuis et des poses](../evidence/v012/appuis.json)

## Reproduire les tests et les exports

```sh
python3 development/v011-mobile.py --version v012 --url http://127.0.0.1:3000 --evidence /tmp/benin-v012-test
python3 development/v012/compare.py benchmark /tmp/benin-bench
python3 development/v012/compare.py capture /tmp/benin-comparaison
```

Le script de comparaison utilise Playwright et Chromium. Le mode `capture` déroule la même séquence de touches dans les deux navigateurs avec une horloge de jeu synchronisée. Le mode `benchmark` utilise l’horloge réelle. `webkit_smoke.py` utilise Python GI, GTK 3, WebKitGTK 4.1 et un affichage X11 ou Xvfb.

Pour reconstruire l’armature et le GLB, utiliser Blender 4.3, NumPy et SciPy. Le script écrit les exports dans le dossier de travail, avec le GLB brut, le GLB simplifié et le fichier Blender. Le troisième argument fournit la hiérarchie Meshy. Sans cet argument, le script recrée le rig à 20 os de la première V0.12.

```sh
npm --prefix /tmp/benin-npm install three@0.172.0 meshoptimizer@0.23.0 esbuild@0.25.0 @gltf-transform/cli@4.1.3
bash development/v012/build.sh /tmp/benin-blender /tmp/benin-npm/node_modules /chemin/vers/HUyaMlOF8DnS-x-807C5P_rigged_character.glb
cp development/v012/three-entry.js /tmp/benin-npm/three-entry.js
/tmp/benin-npm/node_modules/.bin/esbuild /tmp/benin-npm/three-entry.js --bundle --format=esm --minify --target=safari16 --outfile=v012/vendor/three.js
```

Les licences MIT de Three.js et de Meshopt sont dans `v012/vendor/`. Blender et les outils de compression s’exécutent localement. Aucune génération ni aucun achat n’a été effectué.
