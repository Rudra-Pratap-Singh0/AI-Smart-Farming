# Day 1 — Baseline and Readiness Inventory

This record fulfills the Day 1 deliverable in [SRS section 8.1](../SRS.md): capture the repository baseline, summarize FR-30–FR-49 status, define acceptance evidence, and list external prerequisites. Day numbers are relative to the 30-day plan.

## Repository baseline

| Item | Recorded value |
|---|---|
| Branch | `main` |
| Baseline commit | `b8c303e` — add 30-day SRS implementation schedule |
| Working tree | Clean at inventory time (`git status --short` returned no changes) |
| API configuration template | `backend/.env.example` documents `DATA_GOV_IN_API_KEY`; its example value is blank. No local secret value was inspected. |
| Disease model gate | `docs/disease-model-readiness.md` states there is no representative, rights-cleared, expert-labeled dataset or approved class taxonomy in the repository. |

This is a source-control baseline only. Runtime, integration, accessibility, and acceptance checks are scheduled for later days and are not claimed as passed here.

## SRS status inventory

| Requirement | Day 1 inventory |
|---|---|
| FR-30 Sensors | Partial: generic registration, authenticated ingestion, retry deduplication, batch validation, freshness display. Hardware adapters and physical validation remain open. |
| FR-31 Field maps | Partial: coordinates and boundary capture; basemap and interactive GPS drawing remain open. |
| FR-32 Irrigation planning | Prototype: field, stage, recent sensor, and forecast inputs; agronomic calibration remains open. |
| FR-33 Disease image analysis | Blocked: intake only; dataset, taxonomy, rights, and evaluation gate are unmet. |
| FR-34 Explainability | Prototype explanations match current deterministic rules; empirical validation remains open. |
| FR-35 Yield prediction | Blocked: field-season history exists, but verified multi-season training/evaluation data is unavailable. |
| FR-36 Voice | Partial: Hindi and Indian English browser flow; regional coverage and accessibility/answer validation remain open. |
| FR-37 Offline operation | Partial: selected field/task cache, queued edits, reconnect/manual sync, and conflict choices; broader workflow acceptance remains open. |
| FR-38 Market prices | Partial: AGMARKNET search, history, local threshold alerts, and private offer notes; API key availability and verified marketplace remain open. |
| FR-39 Reminders | Partial: in-app reminders and opt-in foreground browser notifications; service-worker push/background and provider channels remain open. |
| FR-40 Crop calendar | Prototype: rainfall-based review suggestions and per-device decision history; broader validated adaptation remains open. |
| FR-41 Weather alerts | Prototype: live seven-day forecast watches; official warning feeds and calibrated thresholds remain open. |
| FR-42 Soil tests | Implemented for manual entry and reviewed CSV import; extraction and lab integrations remain open. |
| FR-43 Profitability | Implemented field-season arithmetic and optional AGMARKNET price reference; regional/grade matching and forecast assumptions remain open. |
| FR-44 Pest outbreak map | Partial: reports aggregate after three distinct farmers; moderation, verification, and map presentation remain open. |
| FR-45 Input optimizer | Implemented comparisons and up to 20 per-field on-device snapshots; cloud sync and evidence-backed feasibility/impact models remain open. |
| FR-46 Post-harvest | Partial: field-season storage, moisture, risk, transport, and readiness checklist; validated harvest-window/spoilage models remain open. |
| FR-47 Traceability | Partial: farmer-entered lots, QR/public links, sharing controls and revocation; independent provenance verification remains open. |
| FR-48 Advisor collaboration | Partial: scoped invites, notes/tasks, revocation, renewal and audit trail; verified identity and production email remain open. |
| FR-49 Harvest feedback | Implemented farmer-entered outcome records and arithmetic comparisons; governed longitudinal evaluation/model update remains open. |

## Proposed acceptance evidence and ownership

The repository and SRS do not identify named project owners. The role assignments below are proposed for kickoff and need a human name assigned before the related review; no stakeholder sign-off is implied by this inventory.

| Evidence needed | Proposed accountable role | Evidence to retain |
|---|---|---|
| Feature behavior and farmer-facing acceptance | Product owner / farmer representative | Acceptance checklist, observed results, and unresolved issues by FR |
| Code, access control, privacy, and service failure behavior | Engineering owner | Review record, relevant logs or screenshots, and defect disposition |
| Agronomic thresholds, disease/yield labels, and safety language | Qualified agronomy reviewer | Review date, scope, accepted assumptions, and written limitations |
| API, map, email, SMS/push provider credentials and terms | Service/infrastructure owner | Provider choice, configuration status, licensing/terms review, and failure fallback |
| Sensor hardware, soil lab, and independent provenance source | Integration/domain owner | Supported device/document/source list and repeatable validation procedure |

## External prerequisites

| Prerequisite | Day 1 finding | Owner status / next action |
|---|---|---|
| Sensor hardware and vendor protocol | No supported vendor/device is identified in the SRS or repository. | Owner and target hardware to assign; Day 4 can deliver adapter contract/checklist meanwhile. |
| data.gov.in API key | The env template includes the setting but leaves it blank; live service depends on configuration. | Infrastructure owner to assign and configure securely; do not commit credentials. |
| Map tile provider | No provider/licensing choice is recorded; current map scope is coordinate/boundary handling. | Product/infrastructure owner to select provider and review terms/privacy. |
| Disease dataset and approved taxonomy | Readiness document records the dataset/taxonomy blocker. | Agronomy/data owner to choose scope and obtain documented rights and expert-reviewed labels. |
| Verified yield outcomes | No verified multi-season evaluation dataset is recorded. | Data/product owner to identify sources, consent, and quality criteria. |
| Agronomy reviewers | No named reviewer is recorded. | Product owner to assign reviewer(s) and review areas. |
| Push/SMS/email provider | No background-notification provider or credentials are documented. | Infrastructure/product owner to select provider, consent flow, and operational policy. |
| Verified advisor email | Current invite flow is manual and does not verify email ownership. | Product/infrastructure owner to choose identity/email provider and policy. |
| Soil lab / provenance source | No direct lab integration or independent produce-provenance source is documented. | Domain owner to identify source, data format, access terms, and verification method. |

## Day 1 outcome

- Repository baseline and FR-30–FR-49 inventory recorded.
- Acceptance evidence and proposed role ownership documented; named owners still need kickoff assignment.
- External prerequisites and safe interim deliverables identified for the 30-day schedule.
- No code behavior or runtime acceptance is claimed as verified on Day 1.

