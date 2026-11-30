# BENIN RUN — production instructions for coding agents

## Goal
Mobile-first third-person 3D endless runner for iPhone Safari, with Beninese visual identity. Use the original V0.2 art direction as the target, not the polygonal experimental versions. The mother, her patterned wrap and silhouette, red laterite, dense tropical vegetation, royal artifacts, cowries, and fictional raffia guardians inspired by Zangbéto must remain recognizable. Avoid presenting real Vodun traditions as inherently evil.

## Repository and inputs
- Keep the live root index.html and previous versions intact until a new version is reviewed. Work on a feature branch.
- The latest local V0.11 prototype is supplied in the accompanying Codex handoff ZIP (v011/index.html, game.js, assets.js). Do not assume it exists in this repository until imported. The 17 MB asset script is intentional for the handoff only; migrate to independent compressed assets later.
- Existing motion reference: development/motion/CMU_111_24_run.bvh. CMU provides free research/commercial use; retain attribution and verify all third-party licenses. Prefer a properly retargeted run, foot-contact constraints, and separate garment weights over hand-invented cycles.
- New raw fal Zangbéto: https://v3b.fal.media/files/b/0ab485f8/HZSB9qb7Ie6HOj7fO-YQe_model.glb (59,393,520 bytes); preview: https://v3b.fal.media/files/b/0ab485f9/W7lE-ypURCU-_R48cX4Y3_preview.png . Raw export is unapproved: shiny materials, unknown topology, single-view generation, too heavy for mobile. Download if network is available, inspect, optimize and preserve the raw source separately. Do not ship it as-is.
- Reference textures and images in the ZIP are original project resources. Preserve them.

## Work order
1. Import and verify the supplied prototype, establish a reproducible local server and Playwright mobile-viewport smoke tests. Use the real browser console, WebGL error state, screenshots and recorded gameplay; never claim success from syntax alone.
2. Separate game logic from rendering and assets; prefer Three.js for the production renderer, with GLTFLoader, skeletal animations, instancing/LODs and compressed textures. Maintain a working baseline while migrating.
3. Correct running, foot placement, cloth deformation, camera framing and lane transitions. Preserve the original character. Add real jump/slide clips rather than scaling the character or translating a static illustration.
4. Replace temporary scenery and props with realistic licensed 3D resources (Poly Haven CC0, or approved fal assets). Match the original jungle composition, warm lighting and red earth. Test on mobile.
5. Only open a PR for a verified version. Supply visual evidence, test results, asset sizes, limitations and source licenses.

## Acceptance
Playable first 100 m, stable camera, natural movement, collectibles and obstacles, working touch controls/pause/restart, no runtime errors, no unapproved paid fal calls, no misleading quality claims. Do not publish over production automatically. The user's iPhone must still be tested; Chromium is not Safari.
