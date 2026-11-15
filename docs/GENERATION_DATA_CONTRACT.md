# SPACEEE Generation Data Contract — P1

**Contract version:** 1
**Scope:** Pure validation and conversion foundation. The live `/api/generate-space` request, planner, prompt, Qwen image call, authentication, quota, and Supabase writes are unchanged.
**Source of truth:** `features/exploration/generationDataContract.js`, the current `features/recognition/positionRecognition.js`, `features/exploration/generationRequest.js`, `features/exploration/spatialPlanning.js`, and `lib/materials/materials.js`.

## 1. Data flow and ownership

```mermaid
flowchart LR
  R[Camera or Library selection] --> S[MaterialSnapshot]
  S --> V[Server snapshot validator]
  V --> C[MaterialContext from canonical Registry]
  C --> P[Candidate SpatialPlan from future Agent or legacy adapter]
  P --> F[Final SpatialPlan validator]
  F -->|validated| T[Validated plan for future prompt compiler]
  F -->|rejected, structured issues| A[Future Agent repair or fallback]
```

| Contract | Producer | Consumer | Trust boundary |
|---|---|---|---|
| `MaterialSnapshot` | Existing `createExplorationSnapshot()` after camera/Library selection | Existing `prepareGenerationRequest()`; P1 `validateMaterialSnapshot()` | Client-owned IDs and recognition evidence; server validation required |
| `MaterialContext` | P1 `createMaterialContext()` on server from the snapshot and `getMaterialById()` / `getMaterialProfiles()` | Future LangGraph material and validation nodes | Server Registry-derived; never accept a client-supplied profile |
| `SpatialPlan` | Future planner candidate, or `fromLegacySpatialPlan()` | P1 `validateSpatialPlanCandidate()`; future prompt compiler | Candidate is untrusted until final backend validation |
| `SpatialPlanValidationResult` | P1 final validator | Future Agent repair/fallback and generation orchestration | Only `status: "validated"` carries a backend-validated plan |

P1 does not call a model and does not insert these functions into the current production route. The schemas are exported for reuse; **schema parsing alone is not the trust boundary**. Call the domain validators and build `MaterialContext` through `createMaterialContext()`.

## 2. Contract shapes

### MaterialSnapshot

`MaterialSnapshotSchema` matches the existing captured snapshot wire shape. It is also the phase plan's `CapturedSnapshot`:

```js
{
  sessionId: 'exp_...',           // existing string; blank/missing -> 'unspecified-session'
  createdAt: '2026-...Z',        // existing string or null
  status: 'captured',
  materials: [                   // exactly three; input order is preserved
    { position: 1, priority: 1, materialId: 'natural-rubber-01', confidence: 0.92 },
    { position: 2, priority: 2, materialId: 'bamboo-slat-01', confidence: 0.84 },
    { position: 3, priority: 3, materialId: 'wool-felt-01', confidence: 0.76 },
  ],
}
```

Positions and priorities must each be 1, 2, 3 exactly once; each priority must equal its physical position. IDs must be distinct, syntactically valid, and present in the canonical Material Registry. Missing/non-finite confidence becomes `0`, as in the legacy server validator. Confidence is evidence, not an application or priority rule. Extra client fields (including names, profiles, applications, prompts, or a `source` flag) are discarded. No sorting changes the captured order.

### MaterialContext

`createMaterialContext(snapshot)` returns `{ok, context, issues}`. A successful `context` has `contractVersion: 1`, `source: "server-registry"`, the validated snapshot, ordered `selectedMaterialIds`, and three entries:

```js
{
  position, priority, materialId, confidence,
  profile: {
    id, name, category, dataStatus,
    visualCharacteristics, physicalProperties,
    possibleApplications, unsuitableApplications, materialGuidance,
  },
  applicationRule: {
    mode: 'registry-allowlist' | 'unverified-conservative',
    allowedApplications: ['...'],
    unsuitableApplications: ['...'],
  },
}
```

Profiles use the current `getMaterialProfiles()` projection of real Registry records. The context schema verifies the profile, IDs, positions, confidence, and application rules against the Registry and captured snapshot; a forged context with the correct source marker still fails. `dataStatus` is retained, so an unverified sample is not mislabeled as verified.

When a Registry record has `possibleApplications`, the allowlist is exactly that list. When it is empty, the Registry has **no verified application list**. The contract therefore permits one conservative, non-structural fallback phrase selected from the existing legacy fallback rule by technical category. This is a safe planning placeholder, not a newly asserted material property.

### SpatialPlan

`SpatialPlanSchema` is the future Agent-facing canonical shape. It uses `visibleCue` and `compositionGuidance` explicitly; the live route still uses its original names:

```js
{
  spaceType: 'reading lounge',
  designDirection: 'A cohesive room with three visible materials.',
  materialAssignments: [
    {
      materialId: 'natural-rubber-01',
      role: 'accent',               // primary | secondary | accent, each once
      application: 'floor inset',   // Registry allowlist or conservative fallback
      location: 'foreground',
      visibleCue: 'fine matte grain',
      visibility: 'clearly_visible', // prominent | clearly_visible
    },
    // one assignment each for the other two selected IDs
  ],
  compositionGuidance: {
    camera: 'wide eye-level view',
    lighting: 'soft daylight',
    requirements: ['Keep all three surfaces visible.'],
  },
}
```

The plan schema requires nonempty bounded text, exactly three assignments, and no unknown canonical fields. The final validator additionally checks material identity, coverage, unique roles, and application rules. A structurally valid AI JSON object is still an **untrusted candidate** until `validateSpatialPlanCandidate()` succeeds.

### SpatialPlanValidationResult

`SpatialPlanValidationResultSchema` is a discriminated union:

```js
{ status: 'validated', provenance: 'backend-validated', plan: SpatialPlan, issues: [] }
{ status: 'rejected', provenance: 'untrusted-candidate', plan: null,
  issues: [{ code: 'INVALID_APPLICATION', path: ['materialAssignments', 1, 'application'], message: '...' }] }
```

Stable issue codes currently include `INVALID_STRUCTURE`, `INVALID_POSITION`, `INVALID_PRIORITY`, `DUPLICATE_MATERIAL_ID`, `UNKNOWN_MATERIAL_ID`, `UNSELECTED_MATERIAL`, `MISSING_MATERIAL`, `DUPLICATE_ROLE`, `INVALID_APPLICATION`, `FORBIDDEN_APPLICATION`, and `INVALID_FORMAT`. `path` identifies the field for future Agent feedback; no raw prompt, secret, or owner identity is included.

## 3. Validation rules and limits

1. Snapshot: exactly three entries, unique registered IDs, positions 1–3, priorities matching positions. Client-provided material details are ignored.
2. Context: material profiles and rules must match server Registry records exactly. This is checked when constructing or parsing context.
3. Plan structure: required space type, direction, three complete assignments, camera, lighting, and at least one composition requirement; no unknown canonical fields.
4. Plan coverage: each selected ID appears exactly once; no unknown or unselected material is accepted. Roles `primary`, `secondary`, `accent` appear exactly once.
5. Applications: case/space-normalized exact match to a Registry `possibleApplications` entry. Explicit `unsuitableApplications` are rejected; currently the explicit load-bearing and wet-area restrictions also reject those terms within a candidate phrase. If no possible list is verified, only the conservative fallback is accepted.
6. Text validation is intentionally syntactic. P1 does not claim semantic understanding of every physical installation detail, synonyms, building codes, or real-world load capacity.

## 4. Legacy API, history, and refinement compatibility

The active API remains `POST /api/generate-space` with `snapshot`, `userRequest`, `refinementImageUrl`, and optional `previousSpatialPlan`. Its input/output shape and existing validator are **not changed** in P1. Current saved history keeps the legacy plan fields.

`fromLegacySpatialPlan()` converts `materialAssignments[].visualCue` to `visibleCue` and `composition` to `compositionGuidance`; `toLegacySpatialPlan()` reverses this without changing assignment order or IDs. The adapter strips unknown legacy-only fields and checks structure; it does **not** mark a plan trusted. Call `validateSpatialPlanCandidate(legacy, snapshot, {format:'legacy'})` before future reuse. An old structurally readable plan whose application violates current Registry rules remains readable in history but is rejected for new execution and must be replanned. The live refinement behavior is untouched.

`validateRefinementParentOwnership()` is a pure future interface boundary for a parent generation record already loaded by the backend. It compares authenticated owner ID and parent generation ID with that record. It does not query Supabase, check image existence, or make the current route's client-supplied `previousSpatialPlan` owner-verified. A future endpoint must load the parent under Auth/RLS and verify its private image before using the plan.

## 5. Future LangGraph StateGraph integration

P2 and later can place the validated `MaterialSnapshot` and server-created `MaterialContext` into graph state. A planner node may write `candidatePlan`; a deterministic final-validation node calls `validateSpatialPlanCandidate()` and writes either `validatedPlan` or `validationIssues`. Only `validatedPlan` should reach prompt compilation and persistence. A repair node can consume issue codes/paths with a bounded retry budget. Do not send the entire context, owner identity, secrets, or full Graph State to Qwen; choose the material fields the planning tool actually needs.

This document defines data boundaries only. P1 adds no Graph, worker, generation ID, event trace, API route, migration, provider call, or deployment change.

## 6. P1 files and verification

| File | Purpose |
|---|---|
| `features/exploration/generationDataContract.js` | Zod schemas, Registry-backed context, final validator, legacy adapters, parent ownership boundary |
| `features/exploration/generationDataContract.test.mjs` | Real-material positive/negative, legacy, serialization, and ownership tests |
| `package.json`, `package-lock.json` | Declare the already-installed Zod 4.6.5 as a direct runtime dependency |
| `docs/GENERATION_DATA_CONTRACT.md` | This data contract and P1 review record |

| Verification command | Result |
|---|---|
| `node --test features/exploration/generationDataContract.test.mjs features/exploration/generationRequest.test.mjs features/exploration/spatialPlanning.test.mjs features/exploration/promptGeneration.test.mjs` | 45 passed, 0 failed |
| `npm test` | 144 passed, 0 failed |
| `node node_modules/eslint/bin/eslint.js features/exploration/generationDataContract.js features/exploration/generationDataContract.test.mjs` | Passed |
| `npm run build` | Code compiled and 14/14 static pages generated; Next.js 16.4.0 then exited with `SecurityFatalError` because its installed version triggers a security-upgrade gate. A successful build exit is not claimed. |

No paid Qwen call, production database write, migration, or deployment was made. The prior working tree was already dirty; P1 changed only the files listed above. The current live pipeline does not call the new validator, so P1 does not silently tighten its accepted request or plan behavior. The remaining integration and security-upgrade decisions belong to a reviewed later step.
