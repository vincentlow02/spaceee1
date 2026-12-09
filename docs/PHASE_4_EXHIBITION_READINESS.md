# Phase 4 exhibition readiness

## Status

The V3 production prompt, furniture targets, references and Qwen settings were not changed. The committed checkpoint is `e5d5058` on `feature/exhibition-experience`. Build caches and historical artifacts remain untracked; no automatic commit, push, deployment, paid request or production data mutation was performed in this phase.

One local fix allows owner-visible cloud history versions to retain their generation ID and saved status when restored, so their existing QR action can request a signed download. Local-only history and invalid IDs do not gain cloud download status. The original saved-image endpoint and owner RLS still control access. Two offline tests exercise these cases.

## Environment checklist

- Deploy the application at a publicly reachable HTTPS origin; validate proxy headers, certificates, route reachability and provider timeout. Local `localhost:3000` is not a phone-accessible deployment.
- Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `QWEN_API_KEY` and `SPACEEE_SERVER_IMAGE_PERSISTENCE=1` in the intended deployment. Keep service and Qwen keys server-only. Confirm anonymous guest authentication, private `space-images` bucket and owner RLS are in place.
- Confirm generation job schema, service credentials, reservation and owner-specific status access. `SPACEEE_PERSISTENT_GENERATION_JOBS` controls additional trace event writes; the direct route separately requires a lifecycle job reservation. Test staff status recovery in the target deployment.
- The local environment resolves server image persistence to 1, optional job event tracing to 0 and local mock provider to 0. This is local configuration evidence only; actual deployment settings are unverified. Conflicting duplicate entries exist in the local env file, so review effective values without exposing credentials.
- The QR endpoint signs the RLS-visible stored object for 300 seconds. Anyone possessing the URL can download until expiry; test phone reachability to the actual HTTPS Supabase host and reopen the QR to request a new URL. A QR retry must not call `/api/generate-space`.
- The legacy table drop is in `docs/manual-migrations`, outside `supabase/migrations`. External deployment automation still needs review.

## Evidence and gaps

Offline suite covers six-space V3 prompts and reference hashes, request parameters, mocked persistence, duplicate prevention, error/recovery contracts and QR endpoint authorization/signing. Offline tests are not live evidence. Real saved-image UI, signed URL downloads, expiry, unauthenticated phone access and waiting-to-reveal have not been tested against an authorized saved record in a deployed browser. The current session lacks access to an authenticated exhibition browser and phone. Exhibition device and external camera remain unverified.

Current offline checks: 275 passed, 0 failed, 1 skipped; TypeScript passed; lint passed on a sequential retry with the same three preview image warnings. The first lint run failed while checks were running concurrently with a JavaScript heap allocation error. The default Turbopack production build failed in a PostCSS subprocess: the concurrent run logged a memory allocation failure and the sequential retry exited with Windows stack overflow `0xc00000fd`. A sequential Webpack production build compiled with the existing optional `encoding` warning but its build worker later exited after a memory allocation failure. A production build passed in the prior Phase 3B baseline; this phase's modified snapshot has not passed a complete production build. Re-run a clean production build when sufficient memory and page file capacity are available before deployment.

## One controlled live E2E scenario

After explicit authorization for exactly one paid generation and appropriate staging/production permissions: choose Tea Room with `bamboo-slat-01`, `jute`, and `daiso-shoji-paper-01`; confirm approved references and budget. Record timestamp, space, material IDs and generation ID without credentials or signed URLs. Submit once. Check disabled duplicate/exit actions, waiting light effect, single provider request, persisted job and image, image load and reveal. Open QR on a phone without the exhibition account, compare download dimensions/hash with the saved image, observe expiry, reopen for a new link, and verify QR failure/retry causes no additional generation request. Reset for the next visitor. Record elapsed times for request, saved result, reveal and download; collect sanitized failure codes. For timeout or unknown state keep the lock and generation ID and use staff verification; never auto-retry.

## Six-space matrix

| Space | Offline V3 tests | Deployed saved-image / QR | Paid live generation | Hardware |
| --- | --- | --- | --- | --- |
| Living Room | Covered | Not verified | Not verified | Not verified |
| Personal Lounge | Covered | Not verified | Not verified | Not verified |
| Tea Room | Covered | Not verified | Not verified | Not verified |
| Bedroom | Covered | Not verified | Not verified | Not verified |
| Bathroom | Covered | Not verified | Not verified | Not verified |
| Studio | Covered | Not verified | Not verified | Not verified |

Past generation receipts are historical evidence, not verification of the current deployed end-to-end experience. Repeat the same controls and record actual timings per space; do not imply physical material performance from generated images.

## Device acceptance

On the actual exhibition device check material input source and any external camera connection; six-space navigation; rapid clicks, lock and browser back; smooth waiting/reveal and reduced motion; image rendering; QR size, phone scan and download; return/reset; and staff handling of timeout, unknown status and confirmed failure. Record device/browser, viewport, network and timestamps. Do not mark hardware ready until exercised on that device.
