# SPACEEE — 15 Material Profiles / AI Prompt Architecture (Draft)

Status: **research draft**. Contains 15 current candidate Material IDs: 16 previous drafts minus deleted White PVC. Current runtime Registry has not been rechecked. No Qwen call or runtime mutation performed.

## Quality boundaries

1. Material identity must be mapped by `materialId`, not inferred from image similarity. `cork-01` is a proposed ID, not a verified runtime ID.
2. Image observations and maker-certified facts are different evidence classes. Do not fabricate precise RGB, physical/fire/acoustic performance, or installation permissions.
3. Gray photographed **Stone** remains tentatively mapped to `split-marble-gray`, but the previous simulated-metal photo mapping to `koeido-al-03` is revoked until physical substrate is verified. Silver-metallic **acrylic** remains acrylic, not aluminum.
4. `wool-felt-01` has two photos, which are one product, not two. Sample photo backgrounds must not become texture (no fake pale wood background, incidental lint or red marking).
5. No default photo upload to image API is required for this text-first mode. Real sample photos are offline evidence for human-reviewed structured profiles.

## Workflow/Agent routing (product decision)

- `describe.trim() === ''`: deterministic material-to-surface workflow, within compatibility constraints.
- `describe.trim() !== ''`: bounded LangGraph spatial planning agent, providing intent and surface assignments. Tool calls bounded, one validated SpatialPlan returned. No agent-controlled image retries.
- BOTH paths: load EXACT selected 3 profiles -> verify permitted uses -> compile concise image prompt -> exactly **one** image-generation request -> save/history. In both paths, honor user describe; fallback after 429 must preserve the description and all three materials.

## A. Material-profile creation instruction (offline, one-time, not every generation)

```text
You are a material evidence analyst building a reusable SPACEEE Material Profile. Use ONLY:
(1) a user-identified physical sample photo; (2) documented vendor/spec evidence; (3) existing verified Registry fields.
Extract visually grounded features: base hue, pattern, grain/weave/fleck geometry, apparent texture scale, finish/reflectivity, distinctive features, and negative substitutions.
Assign provenance to EACH fact: observed_photo | vendor_verified | user_confirmed | hypothesis | unknown. Never invent precise color values, dimensions, performance, or application certifications. Distinguish actual sample surface from shadows, glare, background, incidental marks and compression artifacts.
Output JSON conforming to V2 fields; mark unclear values null and applications as candidates pending approval. Avoid marketing style adjectives.
```

## B. Bounded agent planner instruction (ONLY when describe exists)

```text
SYSTEM: You are SPACEEE Spatial Planner. Given a user scene description and EXACTLY 3 immutable selected materials, create a practical interior SpatialPlan. Material profiles are ground truth. You may select space type, layout, surface location and camera emphasis; you may not rename, recolor, invent, substitute or omit any selected material. Never assert an unsupported installation use. If no verified application fits, mark needs_application_review rather than silently forcing a use. Use allowed applications and dimensional/functional constraints when known. Return strict JSON only. Do not call image generation.

JSON OUTPUT:
{
  "spaceType": "...",
  "intent": "...",
  "placements": [
    {"materialId":"...","surface":"...","visible":"clearly visible","reason":"...","evidenceStatus":"verified|candidate_needs_review"},
    {"materialId":"...","surface":"...","visible":"clearly visible","reason":"...","evidenceStatus":"verified|candidate_needs_review"},
    {"materialId":"...","surface":"...","visible":"clearly visible","reason":"...","evidenceStatus":"verified|candidate_needs_review"}
  ],
  "cameraAndComposition":"...",
  "unresolvedConstraints":[]
}
```

Validate JSON, all 3 IDs exactly once, allowed surfaces and scene compliance server-side. On model 429/timeout use rule fallback with same user text; do not turn material visual facts into generic substitute.

## C. Compact image prompt builder

Build the text by deterministic code (no extra text-LLM call). **Send only 3 selected profiles**, not entire 15-item dataset. Main visual prompt format:

```text
Create a believable {spaceType} interior responding to: {userDescribe OR defaultSpaceIntent}.
Use the supplied base-room image as spatial composition reference and preserve believable geometry, openings and lighting.

MANDATORY PHYSICAL MATERIALS (preserve EXACT photographed sample appearance):
1. {materialId}: {sample-specific baseHue}, {distinctive texture / grain and scale}, {finish}. Apply to {approved placement}, visible on {prominent view surface}. NOT {top 1-2 common substitutions}.
2. {materialId}: ...
3. {materialId}: ...

COMPOSITION: Show all three surfaces clearly, avoid occlusion, preserve plausible perspective, realistic reflections and scale. Distribute visual attention so the largest wood surface does not dominate and conceal the other materials.
Fidelity: colors and patterns should resemble the verified descriptions; do not synthesize generic category stereotypes. Materials should be physically plausible and use only approved locations. Keep the result photorealistic.
```

Do not put huge JSON/raw photo analysis or all 15 prompts into every image request. At this stage prioritize fidelity evaluation over building new Agent tools. A text-only prompt can constrain but **cannot guarantee literal 1:1 texture reproduction**. If tests show poor similarity, A/B test image references in a single image request without extra Vision-analysis calls.

## D. Concrete sample for the 3 user-tested materials (unapproved surface examples)

```text
A contemporary cafe with welcoming seating, a service counter and soft natural light.
Jute [jute]: very dark charcoal/near-black coarse woven natural-fiber textile with an obvious square interlaced thread grid, matte, distinctly NOT natural-beige jute. Show on a clearly visible approved textile application, not generic black paint.
Oak Knotty E190 [oak-knotty-e190]: muted warm tan/light-medium brown oak with fine mostly parallel natural grain, sparse modest knots, low sheen. Use on a floor finish compatible with this flooring product, not generic smooth beige wood and not extreme rustic knots.
Wool Felt [wool-felt-01]: warm ivory/off-white, dense fine nonwoven fibrous face, fuzzy edge cues, dry soft matte finish, not plaster or white paint; choose an approved prominently visible soft panel/surface where supported.
Framing must show material details as part of a coherent actual cafe, not a collage or sample board.
```

**Do not use placements labeled hypothetical as verified construction recommendations.**

## E. Minimum evaluation per generation

Record selected material IDs, profile version, branch (workflow/agent), planner source/fallback, final prompt SHA, reference-mode, image provider request count, image fidelity score per material (0..3), visibility per material (0/1), user accepted (0/1), and total provider bill. Compare cost **per accepted image** rather than nominal model calls only.


## 2026-10-27 user corrections (binding for this draft)

- **Deleted:** White PVC (`koeido-eb-02`). Exactly **15** materials remain; do not send or offer White PVC in generated prompts.
- **Acrylic (`acrylic-sheet-01`):** The previously shared **four-finish 2×2 physical acrylic photo** has been recovered at `sample_photos/photo_6226773462269759778_y.jpg`. Four finishes are variants of one material, not four material IDs. Bottom-right silver-metallic visual finish is still **acrylic**, not Aluminum. The planner must explicitly select the intended finish(s); do not mix all four visual styles indiscriminately.
- **Suiren Tile (`suiren-sq-su1010-20`):** User confirms sample photo was shared earlier; exact matching image filename has NOT been recovered, so `sampleReferenceImage` stays null. Existing product model points to cream SU1010-20; do not use a different colored tile or Prague photo.
- **Shoji Paper (`daiso-shoji-paper-01`):** DAISO origin confirmed, exact package/technical properties not confirmed.
- **Bamboo (`bamboo-slat-01`, legacy ID):** Actual DAISO **bamboo chopsticks**, not wall slats. Depict narrow individual chopstick rods, not thick bamboo trunks or generic slat panel; avoid structural-use claims.
- **Aluminum (`koeido-al-03`, legacy):** Identity/photo mapping unresolved. Do not claim the acrylic metal-look image is actual Aluminum.

**No paid calls or runtime registry edits were performed.** Do not rely on an unapproved draft to assert 1:1 material accuracy.

- **Bamboo original photo recovered:** `sample_photos/photo_6226773462269759774_y.jpg` (DAISO chopsticks package, pale natural thin rods).
