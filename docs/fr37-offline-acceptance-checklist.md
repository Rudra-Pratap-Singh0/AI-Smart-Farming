# FR-37 — Offline workflow acceptance checklist

Day 2 review artifact for the SRS 30-day plan. This checklist distinguishes source-level review from runtime evidence; a successful frontend build does not prove that a browser actually reconnects or resolves a conflict correctly.

## Build evidence

| Check | Result | Evidence |
|---|---|---|
| Frontend production build | **PASS** | `npm run build --prefix frontend` completed with Vite 6.4.3; 75 modules transformed. |
| Build blockers fixed | **PASS** | Fixed a missing JSX expression brace in `frontend/src/PostHarvestPlanner.jsx` and an extra closing parenthesis in `frontend/src/Traceability.jsx`. Both prevented the application bundle from compiling. |
| Existing offline-specific automated tests | **NOT AVAILABLE** | Root, frontend, and backend package scripts expose no test command; no test/spec files for offline sync were found. |

## Acceptance cases

“Source reviewed” means the implementation path is present in code. “Runtime pending” means no simulated browser/network/server scenario was executed for that case yet.

| ID | Acceptance case | Day 2 result | Evidence / follow-up |
|---|---|---|---|
| O1 | Previously fetched fields and tasks remain readable after the browser reports offline. | **Source reviewed; runtime pending** | Per-account cached `fields` and `tasks` are read in `FieldManager.jsx` and `TaskManager.jsx` offline branches. |
| O2 | A new field/task created offline appears as a queued local draft. | **Source reviewed; runtime pending** | `pendingFields` and `pendingTasks` store drafts with a generated `clientMutationId`. |
| O3 | Reconnect/manual refresh retries queued creates. | **Source reviewed; runtime pending** | Field and task managers retry queues after online events and manual refresh. Permanent client errors move to `needs-review`; transient/network errors remain queued. |
| O4 | A create request that reached the server but lost its response does not create a duplicate on retry. | **Source reviewed; runtime pending** | Both create routes accept UUID `clientMutationId` and return the existing owner-scoped record on retry. Failure injection was not run. |
| O5 | Unsynced field/task drafts can be edited before retry. | **Source reviewed; runtime pending** | Draft updates replace queued field input or task fields while retaining the mutation ID. |
| O6 | Existing field/task edits carry the base revision and surface a server-side concurrent edit. | **Source reviewed; runtime pending** | PATCH endpoints return `409` with the remote version when `baseRevision` differs; clients retain local and remote versions for review. |
| O7 | Farmer can keep the local version or restore the server version after a conflict. | **Source reviewed; runtime pending** | Field and task conflict actions are present; “keep local” rebases to the returned server revision before retry. |
| O8 | Offline task completion, title/type/date edits, and deletion queue as mutations. | **Source reviewed; runtime pending** | `taskMutations` queues update/edit/delete operations; server mutations use revision checks and the UI provides review/undo paths. |
| O9 | Queued field/task creations can be retried or discarded after validation errors. | **Source reviewed; runtime pending** | `needs-review` entries expose retry/discard controls; drafts can be edited before retry. |
| O10 | Offline caches and queues are separated by signed-in farmer. | **Source reviewed; runtime pending** | `offlineStorageKey` derives the local-storage namespace from the token user ID. Browser storage isolation/security behavior was not runtime-tested. |

## Day 2 findings

- No specific offline queue defect was proven by the source review.
- The production build initially failed on two JSX syntax defects in unrelated feature components. Both were fixed, and the production build now passes.
- The browser/network fault scenarios, concurrent edits, storage quota failures, and multi-device behavior still need runtime acceptance checks on Days 2–3. Until then, O1–O10 are not marked fully passed.

