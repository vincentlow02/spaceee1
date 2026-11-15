# SPACEEE LangGraph Spatial Planning Agent — P3

**Status:** Standalone P3 implementation. The existing `POST /api/generate-space` still calls `planMaterialApplications()` from the legacy pipeline. P3 does not generate images, claim quota, write Supabase records, or deploy an Agent endpoint.

## Architecture and source boundaries

```mermaid
flowchart TD
  Input[Captured three-material snapshot + user request + generation_id] --> Context[P1 createMaterialContext: trusted Registry]
  Context --> Agent[LangGraph agent node: Qwen bindTools]
  Agent --> Route{Tool calls returned?}
  Route -->|Yes| Guard[Atomic batch budget + scope + repetition checks]
  Guard -->|Allowed| Tools[ToolNode: execute calls sequentially]
  Tools -->|ToolMessages with matching IDs| Agent
  Guard -->|Limit or no progress| Fallback[Legacy deterministic fallback]
  Route -->|No| Final[P1 final SpatialPlan validation + required-tool check]
  Final -->|Valid| Done[Canonical backend-validated SpatialPlan]
  Final -->|One repair allowed| Agent
  Final -->|Invalid or budget exhausted| Fallback
  Fallback -->|P1 validation passes| Done
  Fallback -->|P1 validation fails| Fail[Explicit failure; no image request]
```

`runSpatialPlanningAgent()` in `features/exploration/agent/spatialPlanningAgent.js` owns this graph. The model chooses which of the three allowlisted tools to call and in what order. A `MessagesValue` reducer preserves each AI tool call and its matching `ToolMessage`; a conditional edge routes model output to the tool node or final validation. The tool node wrapper uses LangGraph's official `ToolNode` **one call at a time**, because `ToolNode` otherwise runs a multi-call response in parallel. The backend reserves the entire batch's budget before executing its first call.

The P1 `MaterialSnapshot`, `MaterialContext`, `SpatialPlan`, and `SpatialPlanValidationResult` schemas remain the sole material/plan trust boundary. The canonical Agent plan uses `visibleCue` and `compositionGuidance`; the existing legacy `visualCue`/`composition` shape is accepted only through P1's adapter and then revalidated. The P2 `GenerationTraceEventSchema` is extended with Agent stages rather than replaced.

The implementation follows the current [LangGraph StateGraph and MessagesValue guide](https://docs.langchain.com/oss/javascript/langgraph/quickstart), the official [ToolNode API](https://reference.langchain.com/javascript/langchain-langgraph/prebuilt/ToolNode), and [ChatOpenAI's custom base URL configuration](https://docs.langchain.com/oss/javascript/integrations/chat/openai).

## Planning state and graph edges

`PlanningState` is a LangGraph `StateSchema`. Its principal fields are:

| Field | Meaning |
|---|---|
| `generationId` | Existing P2 UUID, passed into every Agent trace event |
| `materialSnapshot` | P1-validated captured snapshot with ordered positions 1–3 |
| `materialContext` | Server-created P1 context from the canonical Material Registry |
| `userRequest` | User text, limited to 1,000 characters, kept server-side |
| `messages` | `MessagesValue`: user, AI and Tool messages with call/result ID linkage |
| `spatialPlan` | Canonical P1 plan or `null`; only a validated candidate is stored |
| `validationErrors` | P1 structured issues plus any required-tool issues |
| `modelCallCount`, `toolCallCount`, `repairCount` | Exact run counters |
| `status` | `running`, `repair_pending`, `fallback_pending`, `completed`, `failed` |
| `source` | `agent`, `fallback`, or `null` |
| `contextRead`, `guidelinesRead`, `validationToolPassed`, `validatedToolPlanHash`, `seenToolCalls` | Backend required-tool, one-time guidance, exact final-plan and repeated-call guards |
| `fallbackReason`, `lastErrorCode` | Safe diagnostic outcomes |

API keys, image bytes, provider URLs, Auth tokens and owner identity are not in graph state. State is server-only; the Qwen request receives a small system instruction and the message history, not the whole state or the entire Registry. Tool responses provide only selected material facts. Neither a tool's claim of success nor the model's final prose bypasses final backend validation.

Graph nodes and routes:

1. `START → agent`: check the wall-clock/model budget, then invoke the tool-bound model. A provider failure routes to fallback.
2. `agent → tools` when the actual `AIMessage.tool_calls` array is nonempty; otherwise `agent → final_validation`.
3. `tools → agent`: preflight the complete batch, reject duplicate IDs/repeated calls, execute allowed calls sequentially through `ToolNode`, and append all `ToolMessage` results. A successful `validate_spatial_plan` submission routes directly to independent final validation; rejected submissions return their issues to the model for correction. Other tool results let the model decide again. A guard failure routes to fallback.
4. `final_validation → END` only when the candidate passes P1 validation, `get_material_context` was used, and `validate_spatial_plan` checked that same final plan. One backend-requested repair can route back to `agent`; otherwise route to fallback.
5. `fallback → END`: convert the legacy deterministic fallback through P1's adapter and validate it with the same final validator. If invalid, return `failed` with structured issues.

The `recursionLimit` of 40 is only a secondary graph safety net. Exact call counters and the 60-second deadline are checked in code before any further model/tool work.

## Tool registry and least privilege

Each tool is created in `planningTools.js` for one validated snapshot. Its Zod arguments are checked before `ToolNode` executes it. Submitted calls, including invalid ones, count toward the tool budget; a single argument object is limited to 16 KB.

| Tool | Input | Return / authority |
|---|---|---|
| `get_material_context` | Optional 1–3 selected `materialIds`; no arguments returns all three | Compact Registry-derived names, visual characteristics, and complete allowed/unsuitable application lists. Duplicate or unselected IDs are rejected. No arbitrary Registry browse. |
| `get_spatial_guidelines` | Optional selected `materialId`, `spaceType`, `application` | Optional fixed spatial instructions. It is available once per run; application allowlists already come from the batched material context. |
| `validate_spatial_plan` | Candidate `plan`, `format: canonical\|legacy` | Submission tool: P1 `SpatialPlanValidationResult`; a successful candidate terminates model/tool iteration and is independently validated again by the backend final node. A rejected candidate returns structured issue codes/paths for repair. |

Unknown tools receive a safe `UNKNOWN_TOOL` result. Invalid Zod input receives `INVALID_TOOL_ARGUMENTS`; unselected material queries receive `MATERIAL_NOT_SELECTED`. The model can correct those calls on a later turn within budget. A snapshot containing an unknown material fails before any model invocation.

## Qwen adapter

`qwenPlanningModel.js` uses `ChatOpenAI` against the same regional Qwen OpenAI-compatible host already used by the legacy text planner. It reads the existing server-only `QWEN_API_KEY`. `QWEN_AGENT_MODEL` selects the Agent model; its P3 default is `qwen-plus`, which Alibaba lists for function calling. The legacy `QWEN_PLANNER_MODEL` remains untouched. The adapter binds only the three tools with `tool_choice: "auto"`, zero SDK retries, and a 1,200-token output cap. The backend enforces required operations because [Qwen does not guarantee `tool_choice: "required"`](https://help.aliyun.com/en/model-studio/qwen-function-calling).

The model response's actual `usage_metadata` and provider request ID are recorded when available; missing token usage is marked `unknown`. The provider HTTP status is not exposed by the LangChain response and is not fabricated. An injected Mock model implements the same `.bindTools()` / `.invoke()` interface and is the default in tests and the demo. No real Qwen text smoke test was authorized or performed.

The installed packages for this stage are `@langchain/langgraph` 1.5.2, `@langchain/core` 1.3.0 and `@langchain/openai` 1.7.0. The project uses Zod 4.6.7; this patch-level update removes a high-severity advisory affecting its previous 4.6.5 version. P1 contract behavior remains covered by the full test suite.

## Budget, timeout and fallback

`planningBudget.js` centralizes P3 hard ceilings. Test/experiment overrides may lower, but cannot raise them:

| Limit | P3 ceiling | Enforcement |
|---|---:|---|
| LLM calls | 5 | Checked before every Agent model invocation; SDK auto-retry disabled |
| Tool executions/attempts | 8 | Entire multi-call batch checked before the first call; calls run sequentially |
| Final plan repair | 1 | Incremented only after final backend validation rejects a proposal |
| Wall-clock run | 60 seconds | Run timer plus abort and deadline race around model/tool calls |
| LangGraph recursion | 40 steps | Secondary protection only |

Repeated tool calls with the same name and arguments are identified by a SHA-256 fingerprint and stop the loop as `no_progress`. Duplicate/missing provider tool-call IDs are rejected before execution. An aborted request, provider error, invalid final answer, missed required tool, exhausted budget, or repeated call routes to fallback. The fallback is never assumed valid: P1 validates it before any result can be marked `completed`. Invalid fallback returns `failed` and no image request. This is a local synchronous planning experiment; it does not add a queue or billing ledger.

## P2 trace event mapping

All Agent events use the caller's `generation_id`, plus an independent `agent_run_id` in safe metadata. Tool events include safe `tool_call_id` and tool name where available. The existing P2 event schema and logger still enforce metadata allowlists; no raw prompts, tool payloads or user text are logged.

| P2 stage | Events / information |
|---|---|
| `agent` | `agent.run` started/completed/failed, total duration, source and counters |
| `agent_model` | `agent_model.call` started/completed/failed, model, provider, request count/ID and actual or unknown token usage |
| `agent_tool` | `agent_tool.call` started/completed/failed, tool name/ID; `agent_tool.repeated` |
| `agent_validation` | Snapshot, tool and final validation status/issue count |
| `agent_repair` | `agent_repair.requested`, repair count |
| `agent_budget` | `agent_budget.exceeded`, which budget stopped work |
| `agent_fallback` | `agent_fallback.run`, reason, validation result and duration |

In Mock runs the trace provider is `mock`, not `qwen`, so a test trace cannot be mistaken for a paid call. `agent_run_id` identifies a planning execution and is distinct from the P2 `generation_id`; neither is an Auth credential. Existing history version IDs are not used as Agent state identity.

## Complete Mock walkthrough

Run `node scripts/demo-planning-agent.mjs` for a local, **Mock-only** JSON result. The committed [complete conversation, canonical plan and 19 trace events](examples/p3-agent-run.mock.json) are schema-checked by an automated test. The demo's canned candidate plan was constructed from the existing deterministic fallback solely to provide a valid fixture; it does not establish real Qwen creative quality.

1. **User input:** Three captured positions hold `natural-rubber-01`, `bamboo-slat-01`, and `wool-felt-01`; request: “A quiet reading room with all three textures visible.”
2. **Agent tool call:** `get_material_context({})`. **Tool result:** Three selected Registry profiles and their exact application allowlists; no other material is accessible.
3. **Agent tool call:** `get_spatial_guidelines({spaceType: "reading room"})`. **Tool result:** Existing fixed room instructions plus selected-material application constraints.
4. **Agent tool call:** `validate_spatial_plan({plan: <canonical candidate>})`. **Tool result:** `{status: "validated", provenance: "backend-validated", issues: []}` with the validated plan.
5. **SpatialPlan:** The sample assigns Natural Rubber to `floor inset`, Bamboo Slat to `screen`, and Wool Felt to `upholstery`; it includes all three roles, visible cues and composition guidance. These exact applications come from the Registry.
6. **Final validation:** The independent P1 validator checks the model's final plan again. **Final result:** `status: "completed"`, `source: "agent"`, `model_calls: 4`, `tool_calls: 3`, `repair_count: 0`; no image generation or Supabase write.

An excerpt of the same mock run's Trace shows correlation and the tool decision:

```json
{
  "generation_id": "<same UUID across all Agent events>",
  "scope": "backend",
  "stage": "agent_tool",
  "event_type": "agent_tool.call",
  "status": "completed",
  "metadata": {
    "agent_run_id": "<planning-run UUID>",
    "tool_call_id": "demo-materials",
    "tool_name": "get_material_context",
    "tool_call_count": 1
  }
}
```

This excerpt omits the required common event fields for readability; the linked JSON contains the complete schema-valid events.

## Tests, limits, and P4 integration

P3 dedicated Mock tests cover: successful planning; different model-selected tool orders; ToolMessage feedback; missing materials and corrected plans; one final repair; unknown snapshot IDs; scope and Zod argument failures; duplicate IDs and repeated calls; multi-call budget protection and sequential execution; model ceiling; timeout/provider failure; invalid/no-tool final output; fallback success/failure; P2 correlation and usage; legacy-plan conversion; and the complete walkthrough fixture. They instantiate the Qwen adapter with a dummy key only to inspect configuration; no provider request is sent.

Final local verification on 2026-10-26: `node --test features/exploration/agent/*.test.mjs` passed **21/21**; `npm test` passed **181/181**; `npm run lint`, `npm run build`, and `git diff --check` passed. Dependency installation still reports two high and six low npm audit findings outside the P3 Agent/Zod change. The high findings are in `node-fetch` through the existing Teachable Machine/TensorFlow tree and `source-map-js` through Next/PostCSS/Tailwind; P3 does not run an unrelated automatic dependency upgrade.

The current test suite does **not** prove Qwen's live function-calling behavior, model quality, production latency, billing, or real distributed cancellation. The 60-second deadline aborts the configured provider request; an external provider that completes after cancellation may still have processed it, so P4 needs a provider-call ledger and reconciliation before any billing guarantees. Current trace retention remains the P2 best-effort logs and tab-local storage. The Agent has no durable checkpoint or worker in P3.

P4 can add a reviewed Legacy/Agent switch around planning without changing the current default. It must supply a server-validated snapshot and existing `generation_id`, then accept only a `completed` P1-validated canonical plan; convert it to the legacy field names before the current prompt compiler or migrate that compiler deliberately in P4. Auth, quota, image generation, response and persistence remain in their current order until separately reviewed. The new module can be removed from the planning call site (or left unused) to roll back; P3 itself has no production call site to revert.

**What is autonomous?** The model decides whether, when and in which order to request material context, spatial guidelines and validation; Tool Results influence later calls and its final proposal. **What is enforced?** Backend-selected material scope, argument schemas, required tools, budgets, deadlines, independent P1 validation and fallback. Compared with the legacy one-shot text planner, a successful Agent run can make several tool-informed revisions and up to five text-model calls. The existing production path still makes its original optional single planner call, because P3 is not wired into it.
