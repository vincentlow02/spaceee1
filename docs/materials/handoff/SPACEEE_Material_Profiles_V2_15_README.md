# SPACEEE Material Profile V2 — Corrected 15-material handoff

Date: 2026-10-27. Research/data correction only. Not a runtime registry migration or approved final physical properties.

- Previous total 16, deleted White PVC `koeido-eb-02`; now **15**.
- Acrylic ID `acrylic-sheet-01`: recovered original 2×2 sample collage at `sample_photos/photo_6226773462269759778_y.jpg`. Four visual finishes, ONE acrylic material. Silvery textured panel is acrylic, not aluminum.
- Suiren `suiren-sq-su1010-20`: historic photo said to exist, but an exact original file has not been verified; no substituted image.
- Shoji `daiso-shoji-paper-01`: DAISO, exact model to verify.
- Bamboo `bamboo-slat-01` (legacy ID): DAISO bamboo **chopsticks** sample; original DAISO packaging photo recovered at `sample_photos/photo_6226773462269759774_y.jpg`, not a commercial bamboo slat product.
- Aluminum `koeido-al-03`: historic silver-photo attribution cleared; not enough evidence to claim aluminum.

Contents:
- `SPACEEE_Material_Profiles_V2_15_Corrected.json`: structured data
- `SPACEEE_Material_Profiles_V2_15_Prompt_Playbook.md`: generation plan
- `sample_photos/`: previously collected originals, plus recovered 2×2 acrylic sample photo.

Next verification before implementation: compare all IDs and official material SKUs to *latest local* `lib/materials/materials.js`. Confirm exact Suiren sample photo link. No API costs incurred.
