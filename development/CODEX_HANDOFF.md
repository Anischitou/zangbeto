# BENIN RUN — reprise du développement avec Codex

## Objectif
Créer un endless runner mobile original en véritable 3D, inspiré du rythme de Temple Run, dans une forêt béninoise. La direction artistique des premières maquettes (terre rouge, végétation tropicale dense, lumière dorée, pagne wax de la mère, cauris, objets royaux, deux Zangbéto) est prioritaire. Ne pas copier le code ou les assets propriétaires de Temple Run.

## État vérifié
- `index.html` à la racine : V0.3 ancienne, graphismes 2.5D ; à préserver.
- `index (1).html` : sauvegarde V0.2 historique, si présente.
- `v04/` : atelier Three.js.
- `v09/index.html` : fichier présent sur GitHub, test iPhone déjà effectué par le propriétaire.
- V0.11 : fichier HTML autonome local plus récent (à fournir dans Codex en pièce jointe ou via un upload GitHub séparé). Ne pas prétendre qu'il est déjà dans le dépôt.
- `development/motion/CMU_111_24_run.bvh` : capture réelle de course, provenance dans son README. Une autre capture CMU 35_17 a servi au cycle expérimental ultérieur.
- Nouveau Zangbéto Hunyuan V3.1 Pro : https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb (59 393 520 octets), aperçu https://v3b.fal.media/files/b/0ab485f9/W7lE-ypURCU-_R48cX4Y3_preview.png . Génération statique réussie ; seul l'aperçu a été inspecté, le maillage reste à vérifier et les matériaux sont trop brillants. URL susceptible d'expirer.

## Mission
1. Inspecter V0.9 et V0.11 si fournie. Décomposer le code monolithique en modules gameplay, rendu, assets, animation, interface et tests. Conserver les versions précédentes, travailler sur une branche distincte.
2. Reproduire la composition des maquettes originales, pas un décor de primitives simplifiées. Utiliser des ressources tropicales 3D texturées adaptées au mobile, sous licence commerciale vérifiée (p. ex. Poly Haven CC0 : fern_02, island_tree_02, dead_tree_trunk_02). Documenter licences et provenance. Prévoir des téléchargements autorisés par l'environnement ; ne jamais contourner un blocage réseau.
3. Examiner le vrai GLB animé de la mère et corriger la course à partir de mocap, avec contact au sol, cadence et vitesse synchronisés, hanches naturelles, pagne sans traversées. Préserver visage, morphologie et tenue. Créer de vrais clips de saut et glissade. Aucun remplacement par une image 2D.
4. Inspecter le nouveau GLB Zangbéto, corriger métallicité et rugosité, optimiser maillage et textures puis ajouter une animation de fibres crédible. Ne pas utiliser de rig humanoïde sans justification.
5. Garder le gameplay : 3 voies, swipes, obstacles, cauris, artefacts, poursuite, pause/reprise, collisions, score, mission. Caméra troisième personne proche et stable, héroïne toujours visible.
6. Tests : chargement sans erreur, collisions, sauts/glissades, commandes tactiles, caméra sur 3 voies, perf mobile, capture d'écran et vidéo réelles dans Chromium/WebKit si possible. Vérifier visuellement avant publication. Ne pas annoncer un test non exécuté. Ouvrir une PR pour revue, ne pas écraser main.

## Contraintes
Priorité à la qualité. Fal peut être utilisé quand pertinent, mais pas de relances à l'aveugle : annoncer le coût et obtenir accord avant nouvelles générations payantes. Ne pas mettre de clés API dans GitHub. Si un accès ou un fichier manque, l'indiquer précisément.
