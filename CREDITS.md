# CREDITS — جولة في أهرامات الجيزة

All geometry in `giza.js` is generated in code for this project. The only third-party images are the
two credited photographs below; no third-party models, audio or environment maps are used, and nothing is
fetched from a remote asset service at runtime.

- three.js r160 — MIT licence, vendored in `lib/three.module.js` (already used by the Sada build).
- Procedural textures (limestone, coursed masonry, granite, sand, block joints) are drawn on canvas
  at load time inside `giza.js`.
## Photographs shipped as textures

- `assets/giza/pyramid-face.jpg` — derived from **File:Kheops-Pyramid.jpg**, Wikimedia Commons,
  author: Nina (user "Nina-no"), licence **CC BY 2.5**
  (https://creativecommons.org/licenses/by/2.5/), source
  https://commons.wikimedia.org/wiki/File:Kheops-Pyramid.jpg
  Derivative: the sunlit face cropped, perspective-rectified and colour-trimmed so the real courses
  land level on the modelled face. Changes: crop, rectification, slight contrast lift.
- `assets/giza/sphinx-side.jpg` — derived from **File:Side photo of Sphinx.jpg**, Wikimedia Commons,
  author: Przemyslaw "Blueshade" Idzkiewicz, licence **CC BY-SA 3.0**
  (https://creativecommons.org/licenses/by-sa/3.0/), source
  https://commons.wikimedia.org/wiki/File:Side_photo_of_Sphinx.jpg
  Derivative: sky replaced with a stone tone, mild brightening, used as the colour and bump map of
  the extruded silhouette. Changes: sky removal, tone lift.

Both are attribution-share-alike uses; the derived files stay under the same licences and this file
carries the credit.

- Other reference photographs and survey drawings named in REFERENCES.md were used as research leads
  only; no image from them is shipped.
