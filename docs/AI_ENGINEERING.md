# SPACEEE AI tracking and evaluation

The inline generation route keeps its existing reservation and Generation ID. The Qwen adapter records one span per provider request, with a separate attempt ID. The prompt compiler records hashes of the ordered input images and configuration. Supabase save and reconciliation emit their own events. The result page emits timing milestones under the original Generation ID and sends them to the existing owner-scoped events endpoint. A storage retry has its own attempt ID under the same generation.

## Timing and evidence

| Measurement | Start and finish |
| --- | --- |
| Provider | Server monotonic clock around the Qwen HTTP request and response parsing |
| Preview received | Browser request start to accepted streamed preview message |
| First image visible | Browser request start to the first observed frame with a loaded image and at least 10% opacity in a visible document |
| Persistence | Server span covering image retrieval, storage verification and history write. Retry attempts and status reconciliation are separate |
| Saved result received | Browser request start to confirmed saved result, including recovery when the original page is still open |
| Download and QR available | Browser request start to saved image and completed reveal with actions enabled |

The browser records each milestone once per generation in its tab trace and resends original event IDs on later milestones. The report picks the first measured duration for each milestone. A reload starts a new clock. Recovered milestones can still be recorded, but durations are null if the start clock is unavailable. An interrupted request can leave gaps. The database job status is authoritative for saved outcomes when supplied to the report.

Backend events use the existing sanitized logger. Browser events are stored in session storage and have a development console copy. Optional Supabase event writes require the existing server flag `SPACEEE_PERSISTENT_GENERATION_JOBS=1`. Reservation and saved status use their existing durable path. The trace sink and bounded database writes are best effort. No logging service is needed.

## Tracking and cost reports

```powershell
node scripts/generation-report.mjs server.log
node scripts/generation-report.mjs --jobs jobs.json events.json browser-events.json
```

Input can contain `spaceee.trace` log lines, browser trace arrays, or ordinary JSON exports from `generation_events`. For database exports choose event fields plus `safe_metadata`, and optionally export only `generation_id,status,error_code,abandoned_at` from `generation_jobs`. Use an authorized read-only export and keep it outside the repository. For a tab-local export use `sessionStorage.getItem('spaceee-generation-traces-v1')`. The JSON report joins sources by Generation ID and deduplicates events by event ID.

The pricing catalog stores model, region, unit, currency, rate version and the application effective date. Alibaba lists Singapore International Qwen Image 2.1 Turbo at **USD 0.016 per output image**. Its synchronous 2.1 API reports output count as `usage.image_count`. The catalog starts on 2026-11-18, the date this rate was verified for SPACEEE. Historical events before that date are left unpriced. [Model pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing) · [Qwen Image API reference](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)

The report multiplies an explicitly reported output count by the matching list rate. Returned image count, provider-reported image count and any explicitly reported token categories are separate. A count discrepancy, unsupported rate, timed-out response without usage, or absent metadata gives an unknown estimate. Report coverage includes unpriced attempts and generations with missing provider evidence. Spend over known attempts is a partial subtotal when evidence is incomplete. The full-sample cost per saved generation requires complete evidence. Actual invoice amounts remain null because discounts, free quotas, taxes and provider reconciliation are outside these records.

## Human evaluation

The versioned [18-case dataset](examples/spaceee-evaluation-v1.json) covers all six spaces and all 15 registered production materials. Each input identifies the real furnished base room and three registered references. Prepare the manifest from the repository revision under evaluation. Keep the same dataset and files when preparing another revision for comparison.

```powershell
node scripts/spaceee-benchmark.mjs prepare > manifest.json
node scripts/spaceee-benchmark.mjs template manifest.json > observations.json
node scripts/spaceee-benchmark.mjs report manifest.json observations.json generations.json > benchmark.json
node scripts/spaceee-benchmark.mjs compare baseline.json benchmark.json > comparison.json
```

1. Store the manifest with the Git revision and the run date. The manifest hashes the source images, prompt, model and request parameters. Create a second manifest from the other revision for a prompt or model comparison.
2. Run the application manually only with authorization for paid generation. Select the fixture's space and materials, then associate the observed Generation ID with its case in the template. An empty observations template and a generation report with no generations can exercise the workflow offline. The automated tests also exercise comparisons using synthetic measurements.
3. Inspect the furnished base, the three references and the saved result together. Prefer blind reviews with the same viewport and scoring protocol. Record `method` (for example `human-v1`), `evaluatedAt` and scores. Keep screenshots and notes privately. Leave a dimension null if evidence is missing. Score reliability separately even when the result image is unavailable.
4. Score each dimension on a scale from 1 to 5. Use 2 or 4 when the evidence falls between the anchors.

| Dimension | 1 | 3 | 5 |
| --- | --- | --- | --- |
| Material fidelity | Materials absent or indistinguishable | Recognizable overall, with one weak or ambiguous match | All three references are visually distinct and identifiable on separate intended targets |
| Spatial consistency | Camera, geometry or furniture moved substantially | Minor changes around edges or furnishings | Camera, layout, furniture outlines and architecture match the furnished base |
| Rule adherence | Materials spread beyond targets or repeat on other targets | Mostly scoped with one limited spill or omission | One material per target, original surroundings preserved and no unsupported performance assumptions |
| Visual quality | Major artifacts, incoherence or visible compositing | Usable result with minor texture or lighting artifacts | Natural lighting, coherent texture scale and clean boundaries |
| Reliability | No saved result or recovery failed | Same Generation ID needed a successful recovery | Preview, saving and download/QR availability all worked without recovery |

Compare uses identical case IDs and input hashes, and checks observed configuration hashes before computing paired changes. Scores are compared only when the recorded evaluation method matches. The default review triggers are any lower score, a confirmed saved-to-failed outcome, a latency increase above both 250 ms and 10%, or a higher list-rate estimate. These are review triggers for measured pairs and do not establish statistical significance. Add more independent observations before drawing conclusions about variable provider latency or visual quality.

## Database rollout and rollback

Apply the existing P0-A migration `202611180001_generation_trace_metadata.sql` and then `202611180002_generation_usage_metadata.sql` in an isolated environment. The second migration only replaces the metadata validator to admit the new bounded fields. After checking the target's actual grants and policies, review enabled tracing with mocked or already authorized test traffic and confirm the expected rows. The standalone verifier accepts the local entry module of `@electric-sql/pglite@0.3.14` and runs the checked-in schema and migrations in a memory-only PostgreSQL instance. It installs nothing into this project's dependency tree.

```powershell
node scripts/verify-generation-trace-postgres.mjs PATH_TO_PGLITE_DIST_INDEX_JS
```

For an application rollback, revert the telemetry changes and leave the additive database validator in place so historical rows remain readable. Disable optional event persistence with the existing flag if needed. Before narrowing the validator again, check for rows that use the newly accepted keys and plan a forward migration that preserves their validity.

## Files in this change

| Area | Files |
| --- | --- |
| Provider and inline tracing | `lib/qwenImageCore.js`, `features/exploration/directMaterialGenerationExecution.js`, `directMaterialGenerationPipeline.js`, `generationFingerprints.js`, `generationTrace.js`, `persistGenerationTrace.js` |
| Browser and recovery | `components/ExhibitionGenerationResult.jsx`, `features/exploration/useSpaceGeneration.js`, `generationMilestones.js`, `generationJobsClient.js`, `app/api/generation-jobs/retry-save/route.js`, `app/api/generation-jobs/status/route.js` |
| Costs, evaluation and benchmark | `scripts/generation-pricing.json`, `generation-report.mjs`, `spaceee-benchmark.mjs`, `docs/examples/spaceee-evaluation-v1.json` |
| Database | `supabase/migrations/202611180002_generation_usage_metadata.sql`, `scripts/verify-generation-trace-postgres.mjs` |
| Regression checks | `lib/qwenImageCore.test.mjs`, `features/exploration/automaticGenerationRecovery.test.mjs`, `generationTrace.test.mjs`, `generationMilestones.test.mjs`, `scripts/generation-report.test.mjs`, `spaceee-benchmark.test.mjs`, `verify-progressive-preview-browser.mjs` |
| Guidance | `docs/AI_ENGINEERING.md`, `docs/PROGRESSIVE_IMAGE_REVEAL.md` |
