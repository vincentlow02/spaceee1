# SPACEEE Phase 2C — Controlled Image Quality Evaluation preparation

2026-10-27. **Dry-run complete. No real Qwen request or result image.**
All artifacts are **EXPERIMENTAL / NOT PRODUCTION APPROVED**. Awaiting explicit
human confirmation before the two-image experiment.

## 1. Risks checked and experiment boundary

Reviewed the Phase 2B report, A/B/C/D/E outputs, current request builder,
`generateQwenImageCore`, base-image loader, download validator, and the Legacy
planner's validation/fallback code.

The existing Legacy fallback is a real experimental confound: if the planner
fails or returns an invalid plan, `buildFallbackSpatialPlan` picks applications
from legacy lists and may label a `coffee shop` as `contemporary living space`.
Independently planning A and B could therefore compare different placements or
scene intent instead of prompt quality. Legacy preflight can also construct a
temporary fallback before the final planner runs.

This phase does **not** change production fallback. The isolated evaluator:

- never invokes a planner, agent, route, preflight compiler, auth, quota or
  Supabase service; it cannot silently replan either arm;
- pins the Phase 2B C artifact's coffee-shop plan, strongly revalidates it using
  the existing `validateSpatialPlanCandidate`, and checks its canonical plan and
  exact ID/application/location/visibility mapping against Phase 2B evidence;
- uses real selection/snapshot helpers, the existing snapshot validator and
  current candidate checks; no selected-material validation is bypassed;
- supplies that same explicit plan to the unchanged Legacy compiler and the V2
  review compiler, with `allowFallback` left false;
- requires exact reproduction of the reviewed Phase 2B A and B prompt text;
- validates Phase 2B's model/settings, the actual fixed PNG's size/hash and all
  four original material-reference photo hashes;
- blocks missing evidence, changed scene, invalid use, unexpected fallback
  provenance, artifact drift, changed inputs and any non-prompt payload difference.

The fixed plan is a reviewed **offline model-reply fixture** from Phase 2B, not a
new model result or an installation certificate. This is a local developer
evaluation, not a call through the user-facing generation endpoint.

## 2. Controlled variables and complete payload difference

| Variable | Both A and B |
| --- | --- |
| Scene / user description | `coffee shop` |
| Selected IDs, in order | `jute`, `oak-knotty-e190`, `wool-felt-01` |
| Material placements | Jute framed wall insert beside counter; Oak open floor; Felt foreground seating-back face |
| SpatialPlan | Same revalidated Phase 2B plan |
| Base image | Same actual `/images/space-base.png` bytes, embedded as the same data URL |
| Model | `qwen-image-2.1-turbo`, through the existing builder/provider core |
| Parameters | `n:1`, `size:1280*960`, `prompt_extend:false`, `watermark:false` |
| Material-reference uploads | None; original photos support human scoring and text evidence only |
| Planner / automatic retries / optimization rounds | 0 / 0 / 0 |

The recursive-equivalent comparison removes only the text value and requires
everything else to be identical. The **sole payload difference** is:

```text
/input/messages/0/content/1/text
A = complete unchanged Legacy prompt (4,086 characters)
B = complete V2 material-aware prompt (5,187 characters)
```

The two complete request bodies include the real base-image data, not preview
placeholders. No API key, authorization header, experiment policy or profile JSON
is embedded in them. Policy/readiness metadata is in the separate manifest.

- [A — complete Legacy payload](../../artifacts/material-quality-evaluation/phase2c-coffee/A-legacy.payload.json)
- [B — complete V2 payload](../../artifacts/material-quality-evaluation/phase2c-coffee/B-v2.payload.json)
- [Complete difference, including both full prompt texts](../../artifacts/material-quality-evaluation/phase2c-coffee/payload-diff.json)
- [Fixed SpatialPlan](../../artifacts/material-quality-evaluation/phase2c-coffee/fixed-spatial-plan.json)
- [Policy, fingerprints, readiness and confirmation manifest](../../artifacts/material-quality-evaluation/phase2c-coffee/manifest.json)

Base-image SHA-256:
`af0c422f6ed12bcb66e83a54753f7a0fc3a05ef9fb64b8a8985be6d7d8cc06fa`.

Revalidated canonical plan SHA-256:
`5dcf13aa6fcb82c43746e35a2d45935eb6847df42b0fbce74f1360eebd7b86c3`.

The request builder currently has no seed field. No unsupported seed or model
parameter was invented. Provider sampling can still cause differences even
with identical non-prompt inputs.

## 3. Isolated readiness policy

The evaluator uses `phase2c-local-concept-evaluation-v1`. It requires adequate
sourced color/texture/finish evidence for these three fixed concept samples,
valid material IDs, a valid unchanged plan and explicit experimental consent.

`generationReady` remains false in every Registry record. The V2 compiler's
`sendable:false` and readiness diagnostics also remain unchanged. The evaluator
does not turn that review result into production approval: it has its own local
concept-evaluation authorization, bound to an exact reviewed bundle and two
requests. No production endpoint imports or activates this policy.

Physical application approval remains `not_approved` for all three placements.
Image evaluation does not establish construction suitability, fire/acoustic
performance or a manufacturer's certification. Normal production selection,
readiness and validation behavior is untouched. Production, Next server, Vercel
and CI execution contexts are rejected by the evaluator.

## 4. Independent harness and reproducible Dry-run

From the project root:

```powershell
Set-Location 'D:\dowload\spaceee1'
node scripts/material-quality-evaluation/cli.mjs --dry-run
```

Omitting `--dry-run` has the same behavior. No API key or `.env.local` load is
needed for preparation. The paid executor is not imported by this CLI branch.
To write another review directory, add `--out '<directory>'`; the experiment
content fingerprint does not depend on the output path.

The command writes the two full payloads, full text diff, plan, manifest and
human scoring forms under
`artifacts/material-quality-evaluation/phase2c-coffee/`.

The confirmation fingerprint covers payloads, profiles, plan, base image,
reference photos, Phase 2B artifacts and relevant implementation files. Live
execution rereads/rebuilds the review inputs before A and again before B. Any
change terminates rather than accepting unreviewed data.

## 5. Paid instruction — only after human approval

**This command has not been executed. Do not run it until the user approves the
two real images and the reviewed payloads.**

For the current prepared bundle, the exact confirmation token is:

```text
APPROVE_TWO_EXPERIMENTAL_IMAGES_1bf14de251434b252d3f
```

The future command, in a local developer shell at the project root, is:

```powershell
node --env-file=.env.local scripts/material-quality-evaluation/cli.mjs --execute --experimental --confirm 'APPROVE_TWO_EXPERIMENTAL_IMAGES_1bf14de251434b252d3f' --out 'artifacts/material-quality-evaluation/phase2c-coffee'
```

`--env-file` only loads local credentials into that child process; no file is
edited. An already-configured process `QWEN_API_KEY` can be used instead. Never
paste credentials into the confirmation argument or report. If the local
environment is marked production/cloud/CI, stop; do not force it past the guard.

If any input or implementation changes, this token becomes stale. Generate and
review a new Dry-run instead of automatically approving a fresh token.

Paid execution safety:

- requires `--execute`, `--experimental` and the exact reviewed token together;
- invokes the existing `generateQwenImageCore` once for A and once for B; no
  new image model, API endpoint implementation or AI framework is introduced;
- wraps its transport to permit only the exact reviewed image request for the
  active arm, once per arm, at the existing endpoint; redirects are errors;
- permits one validated image download per completed arm using the existing
  downloader, without auth headers; downloads are not image generations;
- reserves a workspace-wide content-addressed budget with exclusive file
  creation **before any request** and records each slot **before dispatch**;
- keeps that budget under `artifacts/material-quality-evaluation/budgets/`.
  Copying the output directory, a crash or an uncertain timeout does not reset
  it. The CLI offers no reset, resume, retry or budget-root override;
- stops on request failure/429, input drift, unexpected model/fallback/warnings,
  multiple images, redirects, invalid images or failed downloads. A failure in A
  prevents B; a failure in B never triggers a third generation;
- writes local result images and a separate `run-results.json`, with request
  latency, request ID and whitelisted numeric usage when available. API cost
  stays null/not reported unless a human obtains billing data; no price is
  estimated or fabricated. API keys, signed image URLs, error details and raw
  responses are not persisted;
- does not change production feature flags or write to Supabase/History/Storage.

The client can block changed requests and reported provider fallback/model
changes. If the API does not echo its model, results record
`providerModelVerification:not_reported`; hidden backend routing cannot be proven
from absent metadata. That limitation must remain visible in the evaluation.
Dispatched failures may still be charged, so the journal is never automatically
freed for retries.

## 6. Human scoring form

- [Human-readable scoring table](../../artifacts/material-quality-evaluation/phase2c-coffee/manual-evaluation.md)
- [Structured scoring form and original photo references](../../artifacts/material-quality-evaluation/phase2c-coffee/manual-evaluation.json)

For each image and each of Jute/Oak/Felt, score **Color Fidelity**, **Texture
Fidelity**, **Finish Fidelity**, and **Placement & Visibility** separately, 0–5.
Zero means absent/wrong and five means close to the qualitative sample evidence.
Also record overall space coherence, unwanted substitutions, missing materials,
reviewer/date, measured latency, actual cost/currency or available API usage.
All scores and measurements are currently blank/null because no images exist.

Use the four original sample photographs listed in the form. Colors/gloss are
uncalibrated. Do not confuse photo backgrounds, lint or red marks with materials.
No paid AI evaluator is used. A human can hide prompt labels when scoring to
reduce preference bias; that does not require another image request.

This compares the complete Legacy and V2 **prompt/compiler outputs**. Their
wording and instruction structure also differ, so any observed improvement
cannot be attributed solely to profile data. One stochastic image per arm,
with fixed A-then-B execution order, is not statistical evidence of improvement
or causation. No automatic second round is authorized or implemented.

## 7. Files and verification

Added only:

- `scripts/material-quality-evaluation/prepare.mjs`
- `scripts/material-quality-evaluation/execute.mjs`
- `scripts/material-quality-evaluation/cli.mjs`
- `scripts/material-quality-evaluation/evaluation.test.mjs`
- the seven Dry-run artifacts linked above
- this report

No existing production source, Registry/profile data, prompt routing, LangGraph,
Queue, Worker, Storage, History, Supabase, dependency or feature flag was changed.

Validation:

- New evaluator tests: **17 passed**.
- Full `npm test`: **302 passed**, no failures or skips, with real fetch/HTTP/
  socket networking disabled. Paid-path tests use fake credentials and a mock
  transport while exercising the real existing provider core; their temporary
  images/budget ledgers are confined to verified test directories and removed.
- `npm run lint`: **passed**.
- `npm run build` with `SPACEEE_BUILD_WORKERS=2`: **passed**.
- Default Dry-run: two complete payloads, one text-only difference, **0 paid calls**.
- No real run result, image, budget reservation or production change was created.

Coverage includes input equality, pinned plan/fallback rejection, material
validation, reviewed-bundle drift, model/resolution/image changes, local-context
and confirmation guards, unchanged readiness/feature flags, max-two dispatches,
timeouts/429/no retries, failed second arm, failed download, reported fallback,
copied-directory/crash budget persistence, usage redaction and manual forms.

Preparation stops here, awaiting confirmation for the two real image requests.
