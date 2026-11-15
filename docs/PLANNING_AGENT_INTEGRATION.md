# SPACEEE Planning Agent Integration — P4

## Scope and status

P4 connects the P3 LangGraph spatial planner to `POST /api/generate-space` behind a **server-only, opt-in** environment switch. `SPACEEE_PLANNER_MODE` defaults to `legacy`; only the exact string `agent` selects the Agent. Missing, misspelled, or unknown values select Legacy. The checked-in application does not enable Agent mode by default.

No database, Auth, quota, image-model, prompt compiler, frontend, storage, history, or deployment change is part of P4. The Agent creates only a spatial plan and has no Image API tool or provider dependency.

## Architecture and boundaries

```mermaid
flowchart TD
  Request[Existing validated request + generation_id] --> Adapter[Planning adapter]
  Adapter -->|legacy or unknown mode| Legacy[Existing planMaterialApplications]
  Adapter -->|agent mode| Reuse{Validated previous plan and no reassignment?}
  Reuse -->|yes| Convert[Convert previous plan to canonical, then legacy shape]
  Reuse -->|no| Context[P1 MaterialContext from server Registry]
  Context --> Graph[P3 StateGraph / ToolNode / Qwen text model]
  Graph --> Limits[5 model calls / 8 tool calls / 1 repair / 15s]
  Limits -->|completed agent or P3 validated fallback| Gate[P1 final SpatialPlan validation]
  Gate --> Convert
  Legacy --> Prompt[Existing Prompt Builder]
  Convert --> Prompt
  Prompt --> Image[Existing single Image API call]
```

`features/exploration/planningAdapter.js` normalizes mode selection and the planner result while keeping the Prompt Builder's existing legacy names (`visualCue`, `composition`). The Legacy branch calls the existing `planMaterialApplications()` unchanged and returns its plan/source without passing through Agent validation or changing Legacy fallback behavior. In Agent mode, only a `completed` P3 result is eligible; the adapter independently revalidates its canonical SpatialPlan with the P1 validator, then converts it via `toLegacySpatialPlan()`. A failed Agent/fallback or failed final validation stops generation before prompt compilation and the image call; it does not run a second Legacy fallback.

Agent mode builds `MaterialContext` from the request's server-validated snapshot and canonical Registry. It reuses the P3 restricted tools, StateGraph, budget, deadline and deterministic fallback. The existing P2 `generation_id` is passed to the graph. Each Agent completion, tool, validation, budget, fallback, and error event uses the P2 trace schema and its metadata allowlist. Trace records contain no API key, raw prompt, user request, material image data, or refinement image data.

After a successful `validate_spatial_plan` ToolNode result, the graph routes directly to independent final P1 validation rather than paying for another model turn to restate the same plan. A rejected candidate still returns its structured issues to the model for autonomous correction. `get_material_context` without arguments batches all three selected Registry records into one compact result; optional spatial guidelines can be requested once per run to prevent repeated variants from consuming the tool/token budget.

The Agent receives an existing `previousSpatialPlan` only after P1 validation against the current snapshot. When the validated plan is available and the request does not ask for a material reassignment, the adapter reuses it in the legacy response format without an Agent call, matching the existing refinement optimization. Otherwise, it passes the validated legacy plan to the Agent; P3 includes it as planning context and its deterministic fallback preserves it. Invalid or stale previous plans are not trusted and cause a fresh plan.

## Runtime switch

Set this **on the server runtime only**:

```text
SPACEEE_PLANNER_MODE=legacy
```

This is the default when unset. To opt into Agent planning in a controlled environment:

```text
SPACEEE_PLANNER_MODE=agent
QWEN_API_KEY=<server-side key>
QWEN_AGENT_MODEL=qwen-plus
```

`QWEN_AGENT_MODEL` remains optional and defaults to `qwen-plus`. Do not use a `NEXT_PUBLIC_` variable for any of these settings. A restart/redeployment may be required by the host to apply server environment changes. Roll back by unsetting the variable or setting it to `legacy`; no data migration or frontend release is needed.

P4 does not edit `.env.example` because the existing working-tree deletion of that file is preserved.

## Limits and fallback behavior

The P3 ceilings remain hard limits: at most 5 Qwen model calls, 8 ToolNode executions, 1 final repair and 60 seconds of Agent planning. Experiment/test overrides still cannot raise those caps. Unknown tools, invalid calls, repeated work, provider errors, timeout, budget exhaustion and invalid output enter the P3 deterministic fallback. That fallback itself must pass P1 validation. If it fails, the route returns its existing safe generic generation error before image generation.

The synchronous `POST /api/generate-space` route has a separate 190-second maximum to accommodate the 60-second planning deadline, the unchanged 120-second image request timeout, and response overhead. Hosting-platform limits may be lower. There is one image call after a valid plan, through the existing `generateQwenImage()` boundary. Agent mode never calls or retries the Image API itself. Auth and quota remain ahead of planning.

## Tests and manual Qwen tool-calling smoke test

Mock coverage is in `features/exploration/planningAdapter.test.mjs`, `features/exploration/agent/spatialPlanningAgent.test.mjs`, and `features/exploration/legacyGenerationExecution.test.mjs`. It covers default/unknown/explicit mode selection, Legacy shape preservation, P1 validation and canonical-to-legacy conversion, Agent fallback without a second fallback, timeout/budget behavior, trace correlation and safe metadata, previous-plan reuse/refinement input, and one image call per request. All test doubles avoid provider calls.

`scripts/smoke-planning-agent.mjs` is a manual, real-Qwen **text-only** Tool Calling check. It calls no Auth/quota, Image API, storage, or database. It is intentionally gated and was not run as part of P4:

```powershell
$env:QWEN_API_KEY = '<server-side Qwen key>'
$env:SPACEEE_RUN_QWEN_PLANNING_SMOKE = '1'
node scripts/smoke-planning-agent.mjs
```

It exits successfully only when the Agent returns a validated plan from the Agent path with at least one actual tool execution. It prints a redacted event summary, not the plan, request, credentials, or image data. The Qwen text requests may be billable; run this only with explicit authorization and a suitable key/account. Unset the gate and key when done.

## Risks and P4.5 verification

P4 does not prove live Qwen function-call compatibility, provider billing, real-world creative quality, production latency, cancellation at the provider, or deployment environment wiring. The 60-second deadline bounds the application wait; cancellation cannot guarantee the provider did not process an already-submitted request. Trace logging is best-effort and not a durable billing ledger. Existing client-supplied refinement plans are still not owner-bound; that pre-existing ownership limitation is not changed here.

Recommended P4.5 sequence, in a non-production environment:

1. Confirm deployment/runtime configuration is `legacy` or unset; verify a normal generation remains Legacy and image calls remain single.
2. Run the gated text-only smoke script above with approval; verify model tool calls, P1 validation, usage metadata when returned, and no prompt/key/image fields in trace output.
3. Enable `SPACEEE_PLANNER_MODE=agent` only for a limited staging test account. Exercise first generation, refinement with plan reuse, reassignment refinement, provider timeout, and fallback.
4. Inspect traces for the same `generation_id`, planner `mode`, Agent/tool counts and durations, validation/fallback source, usage status, and safe error codes. Verify Auth/quota order, exactly one Image API call, and unchanged response/history data.
5. Compare latency, success/fallback rates, output quality, and provider usage against Legacy before considering broader rollout. Restore `legacy` after the test; do not enable Agent by default without a separate approval.

P4 itself stopped here: no P5 work, paid provider smoke test, production enablement, deployment, or database modification was performed in that phase.

## P4.6 convergence regression

The one authorized P4.5 run used 5 model calls and 4 successful tool executions in this order: `get_material_context`, then `get_spatial_guidelines` three times; the fifth model call timed out at the 15-second deadline. The four completed model calls took 2,599 / 1,625 / 1,546 / 1,580 ms and reported 697/99, 1,616/68, 1,893/63, and 2,163/60 input/output tokens respectively. The fifth call took 7,520 ms before timeout; usage was unknown. Tool executions took 7 / 3 / 1 / 2 ms. The safe P2 trace did not contain tool arguments or tool result bodies, so the reason the model selected different guideline calls and their exact values/results are unknown; any semantic explanation would be a hypothesis.

P4.6 keeps the same hard budgets and fixes the observed control-flow inefficiency: material lookup explicitly batches all selected materials, the result omits duplicated Registry/context structures, guidelines are a one-time optional tool, and a successful validator tool call is now the Agent's terminal submission followed by independent final validation. The model still chooses tools and constructs the candidate plan; it is not replaced by a fixed tool sequence. New trace metadata records only allowlisted argument key shapes, counts, and fixed result summaries—never argument values, plan text, or tool result bodies. The P4.5 mock regression covers multiple guideline attempts followed by validation on the fifth model call, and verifies no sixth model call is required.

### Next real Smoke Test acceptance

- Exactly one explicitly authorized text-only run; no Image API, Auth/quota, database, storage, or deployment.
- Agent returns `status: completed`, `source: agent`; the submitted plan passes the tool P1 validation and independent final P1 validation. No fallback is triggered.
- Total duration is at most 15,000 ms; model calls ≤5 and tool attempts ≤8. No budget ceiling is raised.
- Trace is schema-valid and correlated; model/tool start/completion/failure events reconcile with run counters. It includes per-call duration, reported usage when supplied by Qwen, and safe argument/result summaries.
- If the model again fails to submit a valid candidate before deadline, preserve the Trace and classify the run as failed convergence; do not automatically retry a paid request.

Compare total latency and token usage with P4.5's 15,049 ms / 6,369 input / 290 output tokens. A faster fallback is not a successful Agent-convergence result.
