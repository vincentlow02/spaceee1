# SPACEEE Generation Backend — P0 Baseline

**Audit date:** 2026-10-25 (Asia/Shanghai)<br>
**Scope:** Source-only P0 audit of the active workspace's generation path. No business code, environment variables, database, or deployment was changed. No paid AI endpoint or live Supabase endpoint was called.<br>
**Baseline revision:** branch `feature/shoji-feedback`, HEAD `0b847a8`. This is a dirty working tree, not a clean-HEAD baseline; the paths described below are the contents present in the workspace at audit time.

## 1. Executive summary

The live UI path is a synchronous browser request to `POST /api/generate-space`. The route validates a captured three-material snapshot, authenticates the current Supabase identity, consumes a daily request quota, optionally asks a DashScope Qwen text model to create a spatial plan, builds an image prompt, then calls Qwen image editing once. On success, it returns a temporary provider image URL to the browser.

The result is displayed before durable persistence finishes. A separate client effect downloads the provider image through an app route, writes a local IndexedDB copy, then orchestrates metadata preflight, direct upload to private Supabase Storage, and a finalize request that writes generation metadata. Thus “image generation succeeded”, “image displayed”, “saved locally”, and “saved to cloud” are distinct outcomes in the current implementation.

There is no durable generation/job ID, stage event ledger, model usage/cost ledger, or measured latency record. Planning and final prompt compilation are performed twice per API request, and material detail blocks are produced but not passed into the final composed image prompt. The hook/API contain refinement support, but the main workspace does not currently call the hook's refinement method.

## 2. Current end-to-end data flow

```mermaid
flowchart TD
  subgraph Recognition["Camera recognition / material selection"]
    CAM["Enable camera and obtain live video"]
    MODEL["loadModel(NEXT_PUBLIC_TEACHABLE_MODEL_URL)"]
    CROPS["Crop 3 fixed ROIs to 224×224<br/>sequential model.predict calls"]
    ADAPT["Choose highest class probability;<br/>threshold ≥ 0.75; map class to material ID"]
    LIVE["Live position state<br/>position, priority, materialId,<br/>confidence, status, observedAt"]
    LIB["Optional Materials Library slot override"]
    RESOLVE["Resolve each slot:<br/>Library override or recognized live camera slot"]
    ELIGIBLE{"All 3 positions recognized<br/>and material IDs distinct?"}
    CAM --> MODEL --> CROPS --> ADAPT --> LIVE --> RESOLVE
    LIB --> RESOLVE --> ELIGIBLE
  end
  subgraph Browser["Browser / Next.js client"]
    A["MaterialComposer form submit"]
    B["SpaceeHome.generateSpace"]
    C["createMaterialSelectionSnapshot(selection, liveState)"]
    D["useSpaceGeneration.generate / submitGeneration"]
    E["POST /api/generate-space<br/>snapshot, userRequest, refinementImageUrl, previousSpatialPlan"]
    F["Set generation.status = success<br/>retain temporary imageUrl"]
    G["Render result image from provider URL"]
    H["SpaceeHome success effect starts async persistence"]
    I["POST /api/download-space"]
    J["IndexedDB: spaceee-history<br/>spaces + generations"]
    K["POST /api/spaces preflight"]
    L["Browser uploads Blob to private space-images bucket"]
    M["POST /api/spaces finalize"]
    N["Refresh Spaces Library / Recent Spaces"]
  end

  subgraph Server["POST /api/generate-space"]
    O["Parse JSON and prepareGenerationRequest"]
    P["Validate snapshot, registered IDs, user text,<br/>refinement URL and optional prior plan"]
    Q["verifiedGuest: require a current Supabase user"]
    R["RPC claim_space_generation<br/>daily user/project quota"]
    S{"Valid previous plan and<br/>no material reassignment?"}
    T["Reuse previous plan"]
    U{"Planner eligible and QWEN_API_KEY present?"}
    V["DashScope Qwen chat completion<br/>one sequential optional planner request"]
    W{"Valid plan returned?"}
    X["Deterministic buildFallbackSpatialPlan"]
    Y["Build final image prompt"]
    Z["DashScope Qwen image edit<br/>fixed base room or refinement image"]
    AA["Return imageUrl, requestId, sessionId,<br/>spatialPlan; debug prompt only in development"]
  end

  ELIGIBLE -- "yes" --> A
  A --> B --> C --> D --> E --> O --> P --> Q --> R --> S
  S -- "yes" --> T --> Y
  S -- "no" --> U
  U -- "yes" --> V --> W
  U -- "no" --> X --> Y
  W -- "no, invalid, non-OK or error" --> X
  W -- "yes" --> Y
  Y --> Z --> AA --> F
  F --> G
  F -. "independent async effect; does not block display" .-> H
  H --> I --> J --> K --> L --> M --> N
```

Important sequencing details:

1. When camera recognition is enabled, `useLiveRecognition.onVideoReady()` loads the browser Teachable Machine model configured by `NEXT_PUBLIC_TEACHABLE_MODEL_URL`. The image/video handling stays in the browser.
2. `startRegionPredictionLoop()` evaluates three fixed regions one after another through the same model instance. Each crop is 224×224; all three results form one update set. This hook configures a 2.5-second interval between three-region passes. `RECOGNITION_INTERVAL_MS = 150` also exists in `recognitionRegions.js`, but the active hook passes `MATERIAL_RECHECK_INTERVAL_MS = 2500` instead.
3. `adaptTeachableMachinePredictions()` chooses the highest finite probability. Recognition requires confidence ≥ 0.75 and maps the class label to a canonical material ID. Unknown/unregistered labels cannot satisfy material-selection eligibility. Recognition confidence is carried as evidence but does not determine position priority or eligibility once the threshold has been passed.
4. `useMaterialSelection()` overlays per-position Materials Library choices over live camera results. Each resolved slot is checked against the registered materials. Generation is eligible only when positions 1–3 are populated with three distinct IDs.
5. `SpaceeHome.generateSpace()` moves the UI to the result view and calls the hook with an immutable captured snapshot.
6. The browser ensures a guest session and makes one fetch to `/api/generate-space`; only one in-flight request per hook instance is allowed. The hook supports abort on unmount and a user-triggered full retry.
7. Server request preparation validates input and **builds a preliminary prompt before** user verification/quota. That prompt is not sent to an AI provider.
8. The route verifies the session and claims quota before optional text planning.
9. The optional planner is awaited before image generation. If no valid plan is available, a deterministic fallback is used.
10. The route rebuilds the prompt with the resolved plan, then awaits exactly one image API request for that attempt.
11. The browser receives and displays the provider's temporary image URL. A separate React effect downloads and persists the result; image display is not a signal that cloud save completed.
12. The user-triggered generation retry runs the generation endpoint again and can incur new provider charges and another quota claim. `retryPendingHistory()` only retries persistence and does not call AI.

## 3. Data contracts: actual inputs and outputs

### 3.1 Recognition result and material selection

When camera recognition is active, `useLiveRecognition()` holds a live state shaped as:

```json
{
  "positions": [
    {
      "position": 1,
      "priority": 1,
      "materialId": "<canonical ID or null>",
      "className": "<top Teachable Machine class or null>",
      "confidence": 0.0,
      "status": "recognized | unknown",
      "observedAt": "<ISO timestamp>"
    }
  ]
}
```

There are three position entries. The classifier uses the configured model URL, a maximum-probability class and a 0.75 threshold. `materialIdFromRecognitionLabel()` maps exact registered display names and current aliases; unsupported labels remain unselectable. Each position can instead be manually overridden by a Materials Library ID. The eventual snapshot records the resolved ID and confidence; it does not retain the UI-only `"camera"`/`"library"` source flag.

Selection source functions: `features/recognition/useLiveRecognition.js:onVideoReady()`, `features/recognition/teachableMachineAdapter.js:adaptTeachableMachinePredictions()`, `lib/teachableMachine.js:loadModel()` / `startRegionPredictionLoop()`, `features/materials/materialSelectionState.js:resolveMaterialSelection()` / `getMaterialSelectionEligibility()` / `createMaterialSelectionSnapshot()`, and `lib/materials/materials.js:materialIdFromRecognitionLabel()`.

### 3.2 Captured snapshot

`features/recognition/positionRecognition.js:createExplorationSnapshot()` converts the current recognition state into an immutable snapshot. Current shape:

```json
{
  "sessionId": "exp_<timestamp>_<random-suffix>",
  "createdAt": "<ISO timestamp>",
  "materials": [
    {"position": 1, "priority": 1, "materialId": "<registered-id>", "confidence": 0.0},
    {"position": 2, "priority": 2, "materialId": "<registered-id>", "confidence": 0.0},
    {"position": 3, "priority": 3, "materialId": "<registered-id>", "confidence": 0.0}
  ],
  "status": "captured"
}
```

There must be exactly three distinct materials in positions/priorities 1, 2, and 3. The snapshot contains IDs rather than trusted client-provided material definitions. Library selection and camera recognition both resolve into the registered material IDs before capture.

### 3.3 Browser generation request

`useSpaceGeneration.submitGeneration()` sends:

```json
{
  "snapshot": "<captured snapshot above>",
  "userRequest": "<trimmed description/refinement text, up to 1000 chars>",
  "refinementImageUrl": null,
  "previousSpatialPlan": null
}
```

For hook-level refinement, `refinementImageUrl` is the current image source and `previousSpatialPlan` is sent if available. The actual request key is not sent; there is no server idempotency key.

### 3.4 Server-validated request

`prepareGenerationRequest()`:

- Requires `snapshot.status === "captured"` and exactly three materials.
- Requires positions and priorities to each cover 1, 2, and 3; requires `position === priority`.
- Checks material ID syntax, uniqueness, and registration in the canonical material registry.
- Converts non-finite/missing confidence to `0`; normalizes missing session ID to `"unspecified-session"` and missing creation date to `null`.
- Limits user request to 1,000 characters.
- Accepts a refinement source only if it is a trusted DashScope image URL or a PNG data URL that passes length/signature-format checks.
- Discards an invalid `previousSpatialPlan` by setting it to `null`.
- Ignores any client-supplied prompt; prompt generation is server-side.

Unknown additional snapshot fields do not enter the normalized server snapshot.
The route validates a supplied prior plan structurally against the current material IDs, but the plan is client-provided and is not loaded from an owner-verified parent generation. A structurally valid client-supplied plan can therefore be used for refinement; there is no parent-generation ownership contract in this request.

### 3.5 Material profile and SpatialPlan

`spatialPlanning.js:getMaterialProfiles()` resolves trusted registry data into:

```json
{
  "id": "<material-id>",
  "name": "<registered name>",
  "category": "<registered category>",
  "dataStatus": "<registry status>",
  "visualCharacteristics": ["<available visual/property facts>"],
  "physicalProperties": ["<available physical facts>"],
  "possibleApplications": ["<registered allowed application guidance>"],
  "unsuitableApplications": ["<registered unsuitable guidance>"],
  "materialGuidance": "<materialPrompt or cautious default>"
}
```

The actual validated legacy `SpatialPlan` shape is:

```json
{
  "spaceType": "<text>",
  "designDirection": "<text>",
  "materialAssignments": [
    {
      "materialId": "<one of the selected IDs>",
      "role": "primary | secondary | accent",
      "application": "<text>",
      "location": "<text>",
      "visualCue": "<text>",
      "visibility": "prominent | clearly_visible"
    }
  ],
  "composition": {
    "camera": "<text>",
    "lighting": "<text>",
    "requirements": ["<text>"]
  }
}
```

Validation requires precisely one assignment for each of the three selected IDs, three distinct roles, non-empty assignment fields, allowed visibility values, and non-empty composition fields. The code's field names are `visualCue` and `composition.camera/lighting/requirements`; these differ from some names used in the phased-plan prose (`visibleCue`, `compositionGuidance`) and must be mapped, not silently renamed, during future work.

Fallback planning assigns roles and visible surfaces deterministically using a stable hash of the request/material IDs, registered applications, and selected material facts. Explicit material/location instructions can override the relevant assignment when a matching supported application exists. A valid prior plan is reused for refinements unless the request is recognized as an explicit material reassignment.

### 3.6 Final image prompt and prompt result

`buildSpatialPrompt()` returns an object containing:

```text
prompt
materials
spatialPlan
promptVersion ("v3")
selectedMaterialIds
materialPromptBlocks
userDescriptionBlock
fixedRules
referenceImages (currently [])
sessionId
userRequest
```

The image prompt text is built from fixed geometry/camera rules, optional user description, validated plan text (space type, design direction, assignment applications/locations/visual cues, camera, lighting, composition), initial-generation or refinement instructions, and output constraints. Empty user text selects a furnished contemporary living-room default.

Although three `materialPromptBlocks` are generated for diagnostics, `composeFinalPrompt()` is passed `materialPromptBlocks: []`. Individual material photo references are also not sent; `referenceImages` is empty. The planner does receive material profiles and their material guidance.

### 3.7 AI request and API response

Text planner request:

```json
{
  "model": "<QWEN_PLANNER_MODEL or default qwen-turbo>",
  "messages": [
    {"role": "system", "content": "<planner rules and JSON output requirements>"},
    {"role": "user", "content": "<output schema, 3 profiles, request, prior plan>"}
  ],
  "temperature": 0.25,
  "max_tokens": 850,
  "response_format": {"type": "json_object"}
}
```

Image edit request:

```json
{
  "model": "qwen-image-2.1-turbo",
  "input": {
    "messages": [
      {"role": "user", "content": [
        {"image": "<fixed base-room PNG data URL OR validated refinement image>"},
        {"text": "<final server-built prompt>"}
      ]}
    ]
  },
  "parameters": {
    "n": 1,
    "size": "1280*960",
    "prompt_extend": false,
    "watermark": false
  }
}
```

Image API success is interpreted from `output.choices[0].message.content[]` by selecting the first item whose `image` is a string; `request_id` is returned if provided.

Production API response:

```json
{
  "imageUrl": "<temporary DashScope image URL>",
  "requestId": "<provider request id or null>",
  "sessionId": "<snapshot session id>",
  "spatialPlan": "<validated plan>"
}
```

Development adds a `debug` object containing prompt version, selected material IDs, material prompt blocks, user description block, fixed rules, and full prompt. That prompt can contain private user text; it is intentionally not returned in production.

### 3.8 Frontend generation state

`useSpaceGeneration()` holds one of:

```text
{ status: "idle" }
{ status: "generating", snapshot, initialRequest, imageUrl, version, spatialPlan }
{ status: "success", imageUrl, requestId, snapshot, initialRequest,
  userRequest, version, spatialPlan, persisted? }
{ status: "error", error, snapshot, initialRequest, imageUrl,
  version, spatialPlan }
```

The UI state does not distinguish `queued`, `planning`, `image generation`, and `saving` as server stages. Persistence notices live separately in `SpaceeHome`.

### 3.9 Persistence records

The client constructs a `space` record with:

```text
id, ownerId, materials (snapshot materials), title, createdAt, updatedAt, latestVersion
```

and a `record` (generation) with:

```text
id, ownerId, spaceId, version, createdAt, snapshot, materialIds,
spatialPlan, initialRequest, userRequest, requestId, sourceImageUrl, imageBlob
```

`imageBlob` is downloaded through the server proxy after the result is available. It is saved locally in IndexedDB database `spaceee-history`, object stores `spaces` and `generations`.

Cloud `spaces` columns used include `id`, `owner_id`, `title`, initial `description`, `selected_materials`, `created_at`, and `updated_at`. `space_generations` columns used include `id`, `space_id`, `generation_index`, `storage_path`, `snapshot`, `spatial_plan`, `refinement_instruction`, and `created_at`. Image bytes reside in the private `space-images` bucket at `{ownerId}/{spaceId}/{generationId}`.

The browser save sequence is metadata preflight → direct Storage upload → finalize request. Finalization checks the uploaded object and image signature before upserting generation metadata. Existing RLS restricts records and private images by the current Supabase user ID. The data tables do not store a generation status, prompt, prompt hash, model ID, provider usage, cost, or provider request ID.

## 4. Call graph and key modules

| Concern | Current source / function | Responsibility |
|---|---|---|
| Submit trigger | `components/workspace/MaterialComposer.jsx` — form `onSubmit` | Calls `onGenerate` only when three-slot eligibility allows it. |
| Camera/recognition | `features/recognition/useLiveRecognition.js`, `lib/teachableMachine.js` — `onVideoReady()`, `startRegionPredictionLoop()` | Loads configured browser model; makes sequential predictions for three ROI crops. |
| Prediction/selection mapping | `features/recognition/teachableMachineAdapter.js`, `features/materials/materialSelectionState.js` — `adaptTeachableMachinePredictions()`, `resolveMaterialSelection()` | Applies recognition threshold/class mapping and Library overrides before capture. |
| Snapshot and view | `components/SpaceeHome.jsx` — `generateSpace()` | Captures selection/live recognition; changes to result view. |
| Hook/request state | `features/exploration/useSpaceGeneration.js` — `generate()`, `submitGeneration()`, `retry()`, `refine()`, `restore()` | Auth initialization, POST, abort guard, response validation, result/error state. |
| Request validation | `features/exploration/generationRequest.js` — `prepareGenerationRequest()`, `validateGenerationSnapshot()` | Canonical server validation and preliminary prompt preparation. |
| Route orchestration | `app/api/generate-space/route.js` — `POST()` | Auth, quota, planner, final prompt, image API, response and safe error mapping. |
| Planner/profile/fallback | `features/exploration/spatialPlanning.js` — `getMaterialProfiles()`, `planMaterialApplications()`, `requestAiPlan()`, `buildFallbackSpatialPlan()` | Qwen text planner, plan validation, prior-plan reuse and deterministic fallback. |
| Prompt assembly | `features/exploration/promptGeneration.js` — `buildSpatialPrompt()`, `composeFinalPrompt()` | Builds image prompt and prompt metadata. |
| Fixed room input | `features/exploration/spatialTemplate.js` — `SPACE_BASE_IMAGE`, `SPATIAL_TEMPLATE_INSTRUCTIONS` | Source image path/dimensions, requested output size and room geometry instructions. |
| Image request | `lib/qwenImageRequest.js` — `buildQwenImageEditRequest()` | Validates model/source image and constructs one-image edit payload. |
| Image provider | `lib/qwenImage.js` — `generateQwenImage()` | Calls DashScope, parses URL/request ID, classifies provider failures. |
| Guest/client Supabase | `lib/supabase/browser.js` — `browserSupabase()`, `ensureGuest()` | Cookie-backed client and anonymous-session initialization. |
| Server Supabase | `lib/supabase/server.js` — `serverSupabase()`, `verifiedGuest()` | Request-cookie client and current-user verification. Despite its name, `verifiedGuest()` accepts any signed-in user, not only anonymous users. |
| UI display and save trigger | `components/refinement/LiveRefinementResult.jsx`, `components/SpaceeHome.jsx` — success `useEffect` | Displays URL; separately starts persistence. |
| Image download proxy | `app/api/download-space/route.js`, `lib/spaceImageDownload.js` — `createSpaceDownloadResponse()` | Fetches only trusted DashScope image hosts; verifies content type and caps response at 20 MiB. |
| History repository | `features/exploration/historyRepository.js` — `saveSpaceVersion()`, `retryPendingHistory()`, `historyPage()`, `listGenerations()` | Local/cloud reconciliation, upload orchestration and persistence-only retry. |
| Local history | `features/exploration/spaceHistory.js` — `openSpaceHistory()`, `saveSpaceVersion()` | IndexedDB schema and records. |
| Cloud metadata/storage | `app/api/spaces/route.js` — `GET()`, `POST()`, `PATCH()`, `DELETE()` | Owner-scoped metadata operations, preflight/finalize, and history queries. |
| Private image retrieval | `app/api/spaces/image/route.js` — `GET()` | Retrieves a saved private generation image or published image. |
| Schema, RLS and quota | `supabase/migrations/202610200001_space_history.sql` | Existing spaces/generations/shared rows, image bucket/policies, publish RPC and generation budget RPC. |

### 4.1 Provider and pricing facts

| Call | Source-configured provider/model | Purpose | Current call count |
|---|---|---|---|
| Optional spatial planner | DashScope compatible chat endpoint; `QWEN_PLANNER_MODEL`, fallback `qwen-turbo` | Produces structured spatial plan. | Zero or one per API attempt; skipped when a valid prior plan is reused without material reassignment. |
| Image edit | DashScope multimodal generation endpoint; `qwen-image-2.1-turbo` | Produces one image. | One per successful image attempt; no automatic retry loop. |

The text model's **effective runtime value is unknown** without inspecting the environment, which was deliberately not read. Prices, token usage, actual output dimensions, provider request latency, and provider-side idempotency are **unknown** from this source audit. The app does not extract usage or calculate a monetary cost. A request-level quota unit is not a dollar-cost measurement.

## 5. Duplicate work, unclear ownership and hard-to-follow information

1. **Prompt is built twice.** `prepareGenerationRequest()` calls `buildSpatialPrompt()` before session/quota checks. After planning, the route calls it again with the plan. The first prompt is unused for provider calls.
2. **Prompt parts are built but dropped.** `buildSpatialPrompt()` creates three `materialPromptBlocks`, but passes an empty list to `composeFinalPrompt()`. The returned result still exposes the blocks, so its diagnostics can imply material text was included when it was not.
3. **`referenceImages` does not represent sent images.** It is always empty. The image request sends exactly one fixed base image for initial generation or one prior generated image for refinement; no material photos are attached.
4. **Generation state has split ownership.** The hook owns AI request/result state, `SpaceeHome` owns history and saving state, and `historyRepository` owns upload retry/deduplication. There is no one durable run ID joining those state owners.
5. **Image result URL is temporary and exposed to the browser.** The browser displays it immediately and must fetch it before it expires; the provider URL's lifetime is not specified in source.
6. **Prompt/model/usage are not durable history.** They are not saved in `spaces` or `space_generations`; provider request ID is retained in client generation/local record construction but omitted from cloud upsert.
7. **Planner hidden fallback path.** Non-OK responses, malformed content, missing key, request exceptions/timeouts and invalid plans all converge to fallback. Some errors are swallowed, reducing diagnosability; only the final source (`ai`/`fallback`/`reused`) and assignment count are logged on successful route execution.
8. **Refinement is only partially wired.** The hook exposes `refine()` and the endpoint accepts a validated image and previous plan, but `SpaceeHome` does not destructure/call `refine()`, and the main result experience does not connect `RefinementInput`. Current main-page refinement is therefore not reachable through the inspected UI.
9. **Prior-plan trust is not ownership-bound.** A client-supplied plan is accepted based on shape/material-ID validation only; no persisted parent plan or owner is checked.
10. **Sequential latency is opaque.** Planning, image generation, image download, upload and finalization are serial within their respective stages, but stage timing is not recorded.
11. **Phase plan and legacy plan nomenclature differ.** The phased plan discusses `visibleCue`/`compositionGuidance`; current source emits `visualCue` and nested `composition`. P1 requires an explicit adapter and must preserve legacy wire/storage records.

## 6. Errors, status, auth, quota and history concerns

### 6.1 Error handling and UI status

- The hook transitions directly `idle → generating → success|error`; it does not receive server progress events.
- The route returns safe user-facing errors for missing/invalid Qwen configuration, auth/access/model failures, timeouts, malformed or missing image responses, and generic failures. It logs an error code, status, provider code and request ID, not the prompt or secret.
- Planner errors are intentionally non-fatal and fall back, but specific failure cause/latency is not surfaced in the API response or stored.
- On initial result, display is independent of persistence. Provider image download failure can still allow a local record without image bytes; cloud persistence then fails image validation. History save failures are converted into local/cloud notice states; several catches discard underlying error details.
- `GET /api/spaces/image` returns generic 404/503 responses, without detailed client leakage.

### 6.2 Auth and data ownership

- `ensureGuest()` reuses the current Supabase session or calls `signInAnonymously()`. A Web Lock serializes concurrent first-visit initialization when supported.
- `verifiedGuest()` uses server `auth.getUser()` and accepts the authenticated user whether anonymous or regular.
- Upgrading the current guest with email/password via `auth.updateUser()` preserves its Supabase user ID and therefore existing owned cloud history. Signing in to an already existing separate account changes identity; guest records are not merged automatically. The auth UI warns about this.
- A save without a resolved owner can remain local; cloud save also checks that the current ID equals the record's original `ownerId`, preventing attribution to a different user.
- Clearing browser site data can remove the browser's anonymous-session access to guest-owned private records.

### 6.3 Quota

The original SQL migration capped requests at 100 project-wide and 10 per identity per `date_trunc('day', now())` window. The follow-up `202610280001_remove_generation_quota_limits.sql` removes those count-based denials while retaining the counters for usage visibility. Failed planner/image requests and user retries still increment the counters. Auth and generation-ID idempotency checks remain in place. The follow-up migration must be applied to the target database for the caps to be removed there.

### 6.4 IndexedDB and Supabase persistence

- IndexedDB stores local `spaces` and `generations` records and is consulted as a local/offline cache.
- Cloud owner is fixed at record creation. `saveSpaceVersion()` writes local first, then metadata preflight, Storage upload, and finalize. It verifies the current session still matches the owner. Immutable IDs make upload retries idempotent for already-existing objects.
- The private Storage bucket accepts PNG/JPEG/WebP up to 20 MiB under current application checks. Finalize re-downloads and verifies the uploaded content before creating the generation metadata row.
- `spaces`/`space_generations` are owner-scoped with RLS; image storage paths include owner ID. Public history uses `shared_spaces` snapshots and a separate published-image RPC.
- Cloud rows do not record an explicit pending/failed/completed status. A space row may exist after preflight even if the Storage upload/finalize does not complete; ordinary listing filters out spaces without generations.

## 7. Cost and performance baseline

**Measured dollars, tokens and latency: none available in source or this audit.** No provider `usage` payload is parsed; no cost formula/table exists in the app. Do not interpret model token cap or quota count as actual tokens or dollars.

Source-visible request path:

```text
browser/session + route validation
  → server auth
  → quota RPC
  → [optional text call, timeout ≤ 9 s]
  → image call, timeout ≤ 120 s
  → response/display
  → [separate save path: provider image download, timeout ≤ 30 s,
     IndexedDB write, metadata preflight, Storage upload, finalize]
```

Potential bottlenecks (not measured):

- Optional planner latency is added serially before image generation.
- Image model latency dominates the configured request timeout.
- Provider image download and browser-to-Storage upload happen after response and can delay durable history.
- Prompt compilation has redundant local work.
- A fresh user generation retry repeats quota and provider calls; only save retry is AI-free.

## 8. Behaviors that any refactor must preserve

These are current product/data invariants, not a proposal to alter them:

1. The frontend can select exactly three different registered materials; positions and priorities remain aligned and ordered.
2. Server-side validation—not client-supplied prompts/material details—remains authoritative.
3. Fixed room shell geometry, central window and camera perspective are preserved; initial generation may furnish the shell; refinement preserves the completed room and changes only the requested aspects.
4. Every selected material remains represented in the plan, with readable/visible applications and the current role vocabulary unless an explicitly versioned adapter is introduced.
5. Existing default room behavior, language of the user description, and single photorealistic image output/no-board constraints are retained.
6. Image request defaults remain one output, 1280×960, current image-edit model, base-room source on initial generation and current generated image source on refinement, until a separate approved phase validates a change.
7. Guest-generated cloud history remains owned by the guest identity; upgrading that identity preserves it; switching to another account must not silently migrate/delete/overwrite it.
8. Existing `spaces`, `space_generations`, `shared_spaces`, private `space-images`, RLS, public publishing behavior, old history reads, and local IndexedDB records remain compatible.
9. A storage retry must not rerun image generation; a user-requested new generation may run a new paid attempt and consumes the current quota behavior until deliberately migrated.
10. Legacy `/api/generate-space` remains available as the rollback/default engine until explicit later-phase gates authorize a controlled change.
11. No image auto-regeneration is currently performed; failure/timeout is surfaced rather than silently billed repeatedly.

## 9. P1 recommendations — contracts only, no live behavior change

P1 should follow the phase plan's “Trusted Data Contracts + Material Rules” scope and stop at Gate 1:

1. **Define source-matching schemas** for `CapturedSnapshot`, `MaterialProfile`, and `SpatialPlan` from the shapes in §3. Preserve current exact field names and add explicit adapters for any new naming instead of altering the legacy route/storage shape.
2. **Validate only server-trusted material data.** Resolve IDs through the existing canonical registry; ignore extra client material fields; enforce exactly three unique registered IDs and position/priority invariants. Define behavior for missing/non-finite confidence to preserve today's normalization.
3. **Extract pure SpatialPlan validation and application rules** used consistently by legacy planning, fallback, prompt compilation and persistence-boundary tests. Do not add unsupported physical claims; treat absent or unverified material constraints as unknown.
4. **Add explicit legacy↔new plan conversion** for `visualCue` ↔ any chosen successor name and current `composition` object ↔ any normalized composition representation. Test round trips against actual plans and persisted legacy records.
5. **Add refinement-boundary checks** for the current three material IDs, validated prior plan and parent ownership expectations. Current route has no parent generation ID; P1 should validate the existing request boundary without pretending that ownership linkage already exists.
6. **Add tests using actual registry materials**, including three valid distinct IDs, duplicates, unknown IDs, order/priority mismatch, client-only extra data, invalid applications, malformed plan, invalid previous plan, and refinement source validation.
7. **Avoid changing live orchestration, prompts, provider calls, quotas or database.** Keep schemas/adapters unused or introduced behind pure validation/tests as permitted by the phase plan. Confirm the existing API's inputs and output remain unchanged.
8. **Dependency note:** current `package.json` does not list Zod. The plan explicitly calls for Zod; dependency availability/addition must be decided and reviewed as part of an authorized P1 implementation, not installed during this P0 audit.

P1 acceptance should confirm contract tests pass, exact legacy API behavior remains intact, and tests use mock/pure functions only (no Qwen Text or Image calls).

## 10. Unknowns and verification blockers

- Runtime `QWEN_PLANNER_MODEL`, presence/configuration of `QWEN_API_KEY`, and Supabase public project configuration were not read. Active deployed model/configuration is **UNKNOWN**.
- Provider tariffs, actual tokens, image pricing, actual latency, provider image URL lifetime, actual image dimensions/format, and whether the deployed provider returns usage fields are **UNKNOWN**.
- Production/staging Supabase schema, RLS policies, Storage policies, migration application state, database timezone, anonymous-auth provider settings, and current quota counter values are **UNKNOWN**; no live database query was run.
- Deployment platform, worker availability, route timeout ceiling and whether the 120-second HTTP request is supported end-to-end are **UNKNOWN**.
- Provider idempotency support and material-reference image support are **UNKNOWN**; current request source only sends one base/refinement image.
- Real provider success, real authentication, live upload/download, and cloud save were **not** exercised.
- The working tree contains many pre-existing modified and untracked files and a deleted `.env.example`; `.env.local` was not read. This audit reports workspace source state and must not be treated as a clean branch diff or a production deployment snapshot.

## 11. Baseline record and safe verification

- Branch: `feature/shoji-feedback`
- HEAD: `0b847a8`
- Worktree: already dirty before this document; many unrelated modified/untracked files exist. No attempt was made to clean or revert them.
- Package scripts inspected: `test: node --test`, `lint: eslint`, `build: next build`.
- Executed read-only/pure generation suite:

```powershell
node --test features/exploration/generationRequest.test.mjs features/exploration/promptGeneration.test.mjs features/exploration/spatialPlanning.test.mjs features/exploration/generationResponse.test.mjs features/exploration/cloudContract.test.mjs lib/qwenImageRequest.test.mjs
```

Result: **45 tests passed, 0 failed** (Node reported 705.2016 ms). These tests validate contracts, prompt/planning functions, response redaction and image request construction; they do not establish live provider, Supabase, or production behavior.

No full lint/build was required for the read-only baseline document. No generation endpoint was invoked. No paid AI calls were made. No environment secrets were inspected. No SQL was written or applied.

## 12. P0 Gate

The source-level request → plan/prompt → image response → browser display → IndexedDB/Supabase save path has been traced; the active input/output structures and unverified deployment facts are recorded above. The P0 document is the only intended deliverable in this phase. **Stop here for user review; do not proceed to P1 without explicit authorization.**
