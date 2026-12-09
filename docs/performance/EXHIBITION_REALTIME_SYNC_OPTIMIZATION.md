# Exhibition real-time synchronization

## Current paths

```mermaid
flowchart LR
  Input[iPad pointer or wheel] --> Local[Bounded local transform]
  Local --> Stream[Latest camera sample]
  Stream --> Relay[Authenticated pan POST]
  Relay --> Read[Read active owner session]
  Read --> WS[Supabase Broadcast pan]
  WS --> Display[Paired computer checks view and sequence]
  Display --> Frame[Motion batches transform for display frame]
  Local -->|after gesture ends| Write[Revision-checked session PUT]
  Controls[Room, materials, navigation] --> Write
  Write --> DB[Durable exhibition session]
  Write --> Signal[Broadcast changed]
  Gen[Existing generation and preview publication] --> Signal
  Signal --> Fetch[Display fetches current snapshot]
  Poll[Recovery poll and reconnect] --> Fetch
  DB --> Fetch
  Fetch -->|newer final camera| Display
  Fetch -->|valid result metadata| Image[Fetch and decode original result]
```

| Interaction | Authoritative route and rendering |
| --- | --- |
| Material add, removal and replacement | The controller updates the local selection and writes the latest ordered IDs through the revision-checked session `PUT`. The display receives a change notification, reads the snapshot and updates the material tray. |
| Gallery focus, room selection and navigation | The same session `PUT` synchronizes the room and stage. The existing card expansion plays on the display. Opening and closing the iPad Materials Library remains local to the controller. |
| 2D camera | Normalized x/y and the existing wheel zoom use the authenticated pan endpoint and Realtime independently of material writes. The server reads the active session to confirm ownership, pairing and view scope. |
| Generation start and completion | The existing generation hook publishes the stage through the session route. Preview availability signals the display through Broadcast, with the existing 2 s snapshot polling as recovery. The display fetches and decodes the existing image before revealing it. |
| Next visitor | The session returns to selection. The next room uses the original room image and starts with its own camera scope. |

## Diagnosis and changes

The previous sender waited 100 ms before the first request. It allowed one request in flight and waited another 100 ms after every response before sending the newest position. Longer relay responses reduced update frequency and could leave the computer displaying an older pose while the iPad continued moving. The computer also used React state for each sample and applied it to a damped spring. The first offline benchmark measured the first dispatch at about 101 ms and the computer's first changed frame at a median of 48 ms after receipt. Live positions traveled over Broadcast. The 2 s fallback fetched the session snapshot for state and result recovery. The contribution of network and hosted services to the reported 1–2 s incident still needs a live trace.

- Dispatch the first movement immediately. Limit subsequent movement to 20 Hz, allow at most three movement requests in flight and reserve a fourth slot for release. The sender retains one unsent sample and replaces it with newer input. The relay retains its owner, origin, session and paired-display checks.
- Apply bounded positions directly to Motion values on both exhibition devices. Motion batches style updates for the next frame. Transient samples do not update React state, reload the image or restart a spring. The hint still hides on movement and returns after 5 s of inactivity. The standalone viewer retains its existing spring behavior.
- The final pose broadcasts immediately on release and writes through the existing revision-checked session path after a 180 ms quiet period. Wheel zoom uses its existing range of 1–1.2 and emits its final pose after a 120 ms wheel-idle interval. Wheel input is the existing zoom control.
- Each entry to a 2D view has a distinct scope, including re-entry to the same room or exploration result. The display accepts newer sequence IDs only within its active scope and active pairing topic. A saved camera cannot overwrite a newer accepted position. On a refresh, each device can restore the saved final pose. During an outage, the controller coalesces durable writes and retries on `online` or the existing 3 s retry interval. A snapshot or Realtime reconnect restores the display.
- A single display snapshot request now runs at a time. Change notifications during a read schedule one follow-up. Subscription and reconnect request an immediate snapshot. The normal 2 s poll still covers missed notifications and result discovery.

The final camera and its scope are optional fields in the existing session JSON. Each accepted movement request verifies the owner and reads the active session before asking Supabase to broadcast. Only the final pose goes through the session writer. Legacy sessions acquire a scope on their next controller visit. Deployment uses the existing database schema and RLS policies.

## Measurement protocol

The Playwright benchmark runs both interfaces on the same host, with mocked HTTP, database outcomes and Realtime delivery. Node and browser events use `performance.timeOrigin + performance.now()` on that single host. Camera sequence IDs pair dispatch, relay, receipt and application. A `requestAnimationFrame` observer records the first transform change of at least 1 px, which estimates the first visible browser frame. Use the camera procedure below to measure the devices' physical displays. The test simulates an HTTP relay delay before Broadcast and a separate response tail.

```powershell
npm run test:browser -- exhibition-pan-benchmark.spec.js --browser=chromium --workers=1
```

Set `SPACEEE_PAN_RELAY_MS` to change the simulated relay delay. The test attaches its per-gesture JSON report, including frame intervals, counts, ordering and Chromium renderer task time and heap. The receiver applies the latest valid position. Dropped samples during intentional outages are expected, and the test verifies final recovery. The baseline test uses the previous relay and spring, with the audit marks added for camera receipt and application.

### Offline comparison

Chromium, one Windows host, 120 ms simulated relay before Broadcast, 15 ms response tail and 65 ms durable-write delay. Six first-visible responses per version contribute to the percentiles. With six samples the nearest-rank P95 is the maximum, so the P95 is indicative. Action-to-observed checks for materials and room entry include Playwright observation and UI timing.

| Metric | Previous preview | Optimized |
| --- | ---: | ---: |
| Input to first visible computer frame, P50 | 283.9 ms | 152.6 ms |
| Input to first visible computer frame, P95 | 353.2 ms | 217.0 ms |
| Input to first request dispatch, range across sample | 101.8–113.6 ms | 0.1–1.0 ms |
| Computer receipt to first visible frame, P50 | 50.0 ms | 26.8 ms |
| Computer receipt to transform application, range | 4.3–8.3 ms | 0.0–0.5 ms |
| Computer frame interval, P50 / P95 | 20.0 / 29.1 ms | 16.7 / 18.2 ms |
| Movement request rate during slow and long drags | 4.2–4.6 Hz | 19.6 Hz |
| Mean application request body | 181.1 bytes | 238.8 bytes |
| Most concurrent pan requests | 1 | 4 |
| Total pan requests / intentionally rejected during outage | 36 / 6 | 119 / 10 |
| Durable writes during seven drag scenarios | 0 | 7 final positions, plus 1 legacy scope initialization |
| Computer renderer main-thread task time | 657.0 ms | 324.1 ms |
| Computer JavaScript heap at the end of gesture observation | 33.8 MiB | 27.8 MiB |
| Computer long tasks logged by the browser | 3 | 3 |
| Add three materials, action to observed | 725.9 / 351.1 / 286.5 ms | 698.5 / 387.0 / 245.8 ms |
| Remove material, action to observed | 239.9 ms | 225.5 ms |
| Open the next room, action to visible viewer | 1490.3 ms | 1499.0 ms |

| First visible computer response | Previous preview | Optimized |
| --- | ---: | ---: |
| Slow continuous drag | 317.4 ms | 143.0 ms |
| Rapid swipe | 277.1 ms | 166.0 ms |
| Direction reversal | 311.9 ms | 152.6 ms |
| Long drag | 353.2 ms | 217.0 ms |
| Rapid short drag after previous activity | 283.9 ms | 150.9 ms |
| First drag following reconnect | 283.4 ms | 168.0 ms |

The optimized release dispatched in 0.2–0.4 ms in the connected scenarios. Both runs observed zero out-of-order packets under ordinary delivery. Separate tests deliver stale packets deliberately. The offline benchmark also restored the final pose after both writes and relay were unavailable, and restored the zoom after browser reload. Wheel zoom appeared on the computer in 185.5 ms as observed by the test. The previous preview zoomed locally. Renderer task time and heap are single-run Chromium diagnostics with the observer active. Whole-device CPU and memory require hardware monitoring. Two earlier runs gave P50 of 283.5 ms before and 153.1 ms after the first optimization.

The 120 ms mock relay accounted for approximately 120 ms of the optimized response. Under this profile P50 ranged from 149.9 to 165.5 ms and P95 ranged from 199.7 to 217.0 ms across three optimized runs. The 150 ms P50 target was met in one of those runs. All three were below 400 ms at P95. Reducing the simulated relay to 85 ms yielded P50 116.7 ms and P95 165.6 ms. The observed median frame interval was consistent with about 60 FPS on the test host, with fresh camera samples arriving at up to about 20 Hz. Material and room timings varied between runs. The room observation includes the existing 860 ms card expansion. The remaining delay is concentrated in the authenticated relay and frame scheduling. The 1–2 s reported at the exhibition and the physical-device target need the real-device measurement below.

## Files changed and validation

| Area | Files |
| --- | --- |
| Controller, display and view wiring | `components/exhibition/RemoteControl.jsx`, `components/exhibition/RemoteDisplay.jsx`, `components/workspace/ImmersiveRoomViewer.jsx`, `components/SpaceeHome.jsx`, `components/ExhibitionGenerationResult.jsx` |
| Transport, audit and session validation | `features/exhibition/panSender.js`, `features/exhibition/panAudit.js`, `features/exhibition/panState.js`, `features/exhibition/sessionState.js`, `app/api/exhibition/pan/route.js` |
| Tests and reproducible benchmark | `features/exhibition/panSender.test.mjs`, `features/exhibition/panState.test.mjs`, `features/exhibition/sessionState.test.mjs`, `app/api/exhibition/pan/route.test.mjs`, `tests/browser/exhibition-pan-benchmark.spec.js` |

The full offline suite passed 368 tests with one skipped. TypeScript, production build and ESLint passed. ESLint reported three existing `<img>` warnings in `GenerationAnimationPreview.jsx`. All 10 targeted WebKit tests passed, covering held result assets, reduced motion, saved and temporary previews, display pairing, generated image and material synchronization, staff recovery, QR saving and 2D bounds. The Chromium benchmark also verified six consecutive short gestures coalescing into a single final write, rejected delayed packets from both the current scope and a previous visit to the same room, and confirmed that a synthesized browser touch gesture moves the computer viewport. All generation responses in browser validation are fixtures.

## Exhibition device check

1. Use an approved test deployment of this revision. Pair iPad Safari or the installed PWA with the computer using the normal owner and display flow. Use the exhibition Wi-Fi and place both screens in view of one 120 or 240 FPS camera. Use the same camera recording for all elapsed-time measurements.
2. In a furnished room, record at least 40 movements across slow drags, flicks, reversals and long drags. For each movement, count frames from the first visible movement of the finger while in contact, then to the first matching motion of the computer image. Use the iPad image motion as a second local marker. Convert frames to milliseconds and report median and P95 with camera frame-rate resolution. Record Safari and PWA, the computer model, display refresh rate and the network path.
3. Repeat after room changes and during temporary loss of Wi-Fi. Release during the outage, reconnect and check that the computer and iPad recover the last pose after the session accepts it. Refresh both devices, then re-enter the same room and check that an earlier pose is absent. Add, replace and remove several materials and verify the camera stays in place. Exercise the existing wheel zoom if the iPad is using a mouse or trackpad.
4. If diagnosing a delay, add `?panAudit=1` to `/control` and `/display`. Inspect `window.spaceeePanAuditEvents` on each device. Compare dispatch, server timing and acknowledgments locally on the controller. Compare receipt and transform application locally on the display. Use sequence numbers to pair events, and use the single camera to supply end-to-end time. The pan route supplies auth, session lookup and Broadcast acknowledgment durations in `Server-Timing` for opted-in requests. Acknowledgment is distinct from the display receiving the WebSocket event.
5. Verify result and QR behavior with authorized fixtures or existing saved results. On the display, use the browser performance timeline to watch for missed frames, long tasks and repeated image fetches. Classify the targets as met only from the measured device results. If the relay dominates, first measure the network path to the app and Supabase in the deployment region. A direct private Broadcast design would require separate authorization and RLS work for anonymous paired displays.
