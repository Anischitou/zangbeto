# BENIN RUN · V0.11 mobile

## Jouer depuis la branche

Depuis un dépôt cloné :

```sh
git fetch origin
git switch codex/benin-run-v011-mobile
python3 -m http.server 8000
```

Depuis une archive ZIP de la branche, extraire le dossier puis lancer seulement la commande Python à sa racine. Ouvrir [la V0.11 locale](http://localhost:8000/v011/). Glisser à gauche ou à droite pour changer de voie, vers le haut pour sauter et vers le bas pour glisser. Sur ordinateur, les flèches fonctionnent également. Les ressources sont servies depuis le dossier V0.11.

## Inventaire

| Version | État observé et ressources réutilisables |
| --- | --- |
| V0.2 · racine, `index (1).html`, `classic/`, ZIP | Fichiers identiques octet par octet. Menu chargé dans Chromium. Référence pour la mère, le wax, la terre rouge et la forêt. Le ZIP contient aussi trois vues en A-pose de la mère et des planches de la mère et des deux gardiens. |
| V0.3 · `archive/v03/` | Menu chargé dans Chromium. Référence pour le trajet courbe et la course articulée en 2.5D. |
| V0.4.2 · `v04/`, `prototype-3d.html` | Ateliers Three.js 0.170.0, décor procédural, caméra et exemple GLTFLoader. Le navigateur de test a rejeté le certificat du CDN dans cet environnement. |
| V0.5 · `v05/` | Variante hybride reprenant l'art de la V0.2. Même erreur de certificat pour Three.js. Le fichier de secours `benin-mere-mocap.glb` est absent du dépôt et du ZIP. |
| Laboratoire · `test-animation.html` | Références de clips externes et interface de revue sous plusieurs angles. Le module Model Viewer n'a pas chargé dans le navigateur de test. |
| V0.9 · `v09/` | Prototype WebGL autonome chargé dans Chromium. Les 56 images, la texture de la mère et le cache de course encodés ont les mêmes empreintes que dans le ZIP. |
| V0.10 · `v010/` | Applique des substitutions textuelles à la V0.9 à l'ouverture. Le document patché s'affiche. Les réglages de caméra sont déjà repris dans le moteur V0.11. |
| V0.11 · dépôt et ZIP | Même moteur à trois alias de ressources près. Le ZIP livre le JavaScript et les données intégrées. La variante du dépôt extrayait les données du HTML V0.9 au démarrage. |

Le BVH `CMU_111_24_run.bvh` est une ressource de retargeting distincte du cache livré. Le cache de production du prototype est attribué dans le moteur au sujet CMU 35, essai 17. Aucun nouveau mouvement tiers n'a été introduit. Voir le [README de provenance CMU](motion/README.md). Les textures et références proviennent du projet. Le GLB brut du gardien a renvoyé HTTP 403 et n'a pas été intégré.

## Corrections

- Chargement local des WebP, de la texture JPEG de la mère et de son cache de course gzip. L'extracteur Node recrée les fichiers à partir de la V0.9 conservée. Les textures sont décodées une fois avant envoi au GPU. Le lancement reste désactivé jusqu'à la fin de l'initialisation.
- Un fichier absent ou illisible, une erreur d'initialisation WebGL ou une perte du contexte affiche un message dans le jeu. Le canvas n'est plus redessiné en boucle depuis le menu ou la pause. Le jeu se met en pause s'il passe à l'arrière-plan.
- La densité des arbres et plantes secondaires dépend de la section du parcours, ce qui supprime le basculement de leur présence aux changements de section. Les gardiens gardent leur orientation et les fibres restent animées. Chaque ravin ou branche basse déclenche son propre avertissement.
- Les gestes suivent le pointeur principal et annulent correctement une capture interrompue. La caméra amortie et le personnage texturé de la V0.11 sont conservés.

## Validation et limites

Les ressources de jeu totalisent 12 690 636 octets, dont 10 773 706 pour le cache de course gzip, 1 058 936 pour la texture de la mère 857 568 pour les WebP de scène et 426 pour leur manifeste.

Le script `development/v011-mobile.py` utilise Chromium et l'émulation iPhone 13 dans Playwright. L'option `--video` demande l'enregistreur FFmpeg de Playwright.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium ffmpeg
python3 development/v011-mobile.py --evidence /tmp/benin-run --video
```

Le parcours instrumenté a atteint **100,30 m, 20 cauris et 500 points** dans Chromium 156, avec zéro erreur JavaScript, zéro échec réseau pendant le jeu et `gl.getError() = 0`. Les gestes des trois voies, le saut et la glissade ont été testés par de vrais événements tactiles Playwright/CDP. Les entrées du parcours intégral sont déclenchées aux distances voulues afin de vérifier les fenêtres de collision malgré la latence du rendu logiciel. Le test couvre le saut au-dessus d'un tronc et de deux ravins, l'artefact, la pause avec distance figée, la reprise, la chute, le retour à l'accueil et la relance. Une texture a ensuite été volontairement servie en 404, puis une perte de contexte a été simulée via `WEBGL_lose_context`. Les deux erreurs ont désactivé le lancement et produit le message attendu. Le test de base du ZIP a également chargé et exécuté le jeu dans Chromium.

[Départ](evidence/v011/01-course.png) · [Ravin](evidence/v011/02-ravin.png) · [100 m](evidence/v011/03-100-metres.png) · [Gameplay MP4](evidence/v011/gameplay.mp4) · [Résultats JSON](evidence/v011/resultats.json)

La V0.11 a conservé le rendu WebGL existant pour préserver le jeu et sa direction artistique. Le personnage disponible est un cache de sommets de 20 poses de course et six maillages totalisant 146 115 triangles. Le ZIP ne contient pas de squelette modifiable, de poids de pagne ni de clips de saut ou de glissade. Ces mouvements restent procéduraux. Le contact des pieds et la déformation du pagne restent à revoir à partir d'un rig source. Three.js reste présent dans les ateliers historiques. Aucune nouvelle scène ni aucun nouvel asset tiers n'a été ajouté.

Le téléchargement de WebKit par Playwright a été bloqué par des réponses HTTP 403. La fluidité sur GPU mobile et la compatibilité iPhone Safari exigent encore un essai sur téléphone. Le rendu Chromium ici utilise SwiftShader. Aucun appel de génération payant ni déploiement n'a été effectué.
