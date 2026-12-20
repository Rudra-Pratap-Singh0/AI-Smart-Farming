# Software Requirements Specification

## AI Smart Farming Web Application

**Version:** 1.0
**Date:** 10 December 2026
**Status:** Prototype baseline
**Source:** Current project README and application/API implementation

## 1. Introduction

### 1.1 Purpose

This SRS describes the functional and quality requirements for the AI Smart Farming web application. It is intended for the project owner, developers, reviewers, and testers. It records the capabilities present in the prototype and distinguishes them from capabilities that still require a production service or field validation.

### 1.2 Scope

The application provides farmers with a browser-based dashboard for crop and irrigation decision support. A farmer can enter soil and weather readings, receive deterministic demo recommendations, review weather and crop-planning information, and manage account-linked farm records such as fields, inventory, expenses, alerts, and tasks.

The application is a decision-support prototype. It does not control irrigation equipment, provide a trained machine-learning prediction, diagnose crop disease from uploaded images, or guarantee agricultural outcomes.

### 1.3 Definitions

- **Field readings:** Nitrogen, phosphorus, potassium, temperature, humidity, pH, rainfall, and soil moisture values supplied to the analysis tools.
- **Farm task:** A user-owned activity with a title, type, optional due date, and completion state.
- **Demo recommendation:** A result produced by deterministic rules in the backend, rather than a trained model.
- **Local store:** A JSON file used by the backend for prototype persistence.

### 1.4 References

- Project `README.md`
- Backend routes in `backend/server.js`
- Frontend modules in `frontend/src/`
- Example backend configuration in `backend/.env.example`

## 2. Overall Description

### 2.1 Product perspective

The product is a single-page React application served by Vite and backed by a Node.js/Express REST API. The frontend and API communicate over HTTP using JSON, except for leaf image uploads, which use multipart form data. Account-linked records are stored in a local JSON file by the backend. Current weather is requested from Open-Meteo; the API returns a demo fallback when the provider cannot be reached.

### 2.2 User classes

| User class | Description | Access |
|---|---|---|
| Visitor | A person using public decision-support and learning tools without an account | Dashboard, field analysis, weather, knowledge hub, copilot, simulator, rotation planning |
| Registered farmer | A farmer with an account and valid session token | Visitor tools plus saved fields, inventory, expenses, alerts, image intake, and farm tasks |
| Administrator | No separate administrative role or administrative interface is defined in this prototype | Not specified |

### 2.3 Operating environment

- Modern desktop or mobile browser with JavaScript enabled.
- Frontend development server: `http://localhost:5173`.
- Backend development server: `http://localhost:5000` by default.
- Node.js runtime for the backend and Vite development/build tooling for the frontend.
- Network access is required for live Open-Meteo weather data; a fallback response is provided when unavailable.

### 2.4 Constraints

- The recommendation and risk calculations are deterministic prototype logic.
- Persistence uses a local JSON file and is not suitable for concurrent multi-user production deployment.
- JWT authentication is used for protected API routes. A deployment must configure `JWT_SECRET`.
- The public dashboard contains sample farm and crop-calendar records.
- Prices and several planning outputs are indicative/demo values, not verified market data or agronomic prescriptions.

### 2.5 Assumptions and dependencies

- Users can provide reasonably accurate soil readings and understand the units shown by the interface.
- Open-Meteo is reachable for live weather; otherwise the application may show fallback values.
- The current weather endpoint defaults to Lucknow coordinates unless latitude and longitude are supplied.
- The farmer is responsible for checking recommendations against local conditions, soil tests, product labels, and qualified agricultural advice.

## 3. System Features and Functional Requirements

Requirements below describe the current prototype baseline. “Implemented” means the capability is represented in the current source; it does not imply production validation.

### 3.1 Field analysis and crop recommendation

- **FR-01 — Field input:** The system shall let a visitor enter nitrogen, phosphorus, potassium, temperature, humidity, soil pH, rainfall, and soil moisture values using the dashboard controls. **Status: Implemented.**
- **FR-02 — Crop recommendation:** On request, the system shall return a recommended crop, an indicative match score, soil status, and advice based on the submitted values. **Status: Implemented using deterministic demo rules.**
- **FR-03 — Recommendation transparency:** The interface shall identify the output as a recommendation and display the soil status and guidance returned by the API. **Status: Implemented.**
- **FR-04 — Weather-prefill:** When weather data is returned, the system shall update the temperature, humidity, and rainfall analysis inputs from that response, within the input control ranges. The farmer shall remain able to adjust the readings manually. **Status: Implemented in the current working tree.**
- **FR-05 — Field intelligence:** The system shall provide indicative soil-health, fertilizer, yield/economics, and disease-risk outputs based on submitted readings. **Status: Implemented using demo calculations.**
- **FR-06 — Irrigation guidance:** The system shall return an indicative water requirement in litres per acre, an urgency label, and a short irrigation message. **Status: Implemented using demo calculations.**

### 3.2 Dashboard and planning

- **FR-07 — Farm dashboard:** The system shall display a farm summary, sample fields, alerts, and a crop calendar. **Status: Implemented with sample dashboard data.**
- **FR-08 — Dashboard task status:** A visitor shall be able to toggle the completion state of sample crop-calendar tasks. **Status: Implemented; these sample tasks are separate from authenticated farm tasks.**
- **FR-09 — Crop plan:** The system shall generate an indicative seven-day action plan for a selected/recommended crop. **Status: Implemented using deterministic rules.**
- **FR-10 — Scenario simulator:** A visitor shall be able to adjust scenario values and request estimated yield, profit, risk, and a recommendation. **Status: Implemented as a planning simulation.**
- **FR-11 — Rotation planner:** A visitor shall be able to select a previous crop and objective and receive suggested next crops and a checklist. **Status: Implemented using deterministic rules.**
- **FR-12 — Crop lifecycle:** A registered farmer shall be able to view saved fields and their crop stage progress. **Status: Implemented; lifecycle guidance is rule-based.**
- **FR-13 — Seven-day forecast:** The system shall display daily weather outlook values returned by the weather service. **Status: Implemented.**

### 3.3 Accounts and farmer data

- **FR-14 — Registration:** A visitor shall be able to create a farmer account. The backend shall hash the password and return a signed session token on success. **Status: Implemented.**
- **FR-15 — Login/logout:** A registered farmer shall be able to sign in and sign out. The frontend stores the session token in browser local storage. **Status: Implemented.**
- **FR-16 — Protected data:** The backend shall require a valid bearer token for account-specific fields, inventory, expenses, notifications, and image-screening records. **Status: Implemented.**
- **FR-17 — Field records:** A registered farmer shall be able to create and view fields with a name, area, crop, stage, optional sowing date, and optional coordinates/boundary, and update a saved field. **Status: Implemented.**
- **FR-18 — Inventory:** A registered farmer shall be able to add inventory items, adjust quantities, and see low-stock status relative to a reorder threshold. **Status: Implemented.**
- **FR-19 — Expenses:** A registered farmer shall be able to record categorized expenses and view recorded expense totals and recent entries. **Status: Implemented.**
- **FR-20 — Farm performance and alerts:** A registered farmer shall be able to view an indicative performance/sustainability report, receive account-linked alerts, and mark unread alerts as read. **Status: Implemented using demo scoring and alert data.**

### 3.4 Farm tasks

- **FR-21 — Create task:** A registered farmer shall be able to create a task with a non-empty title, one of the supported types (Irrigation, Fertilizer, Spray, Sowing, or Harvest), and an optional valid calendar date. **Status: Implemented.**
- **FR-22 — List tasks:** A registered farmer shall see only tasks belonging to that account. **Status: Implemented.**
- **FR-23 — Complete task:** A registered farmer shall be able to mark an owned task complete or incomplete. **Status: Implemented.**
- **FR-24 — Delete task:** A registered farmer shall be able to delete an owned task. **Status: Implemented.**
- **FR-25 — Due-date overview:** The task view shall sort open tasks by due date and show overdue and next-seven-day counts. **Status: Implemented in the current working tree.**

### 3.5 Weather, learning, copilot, and image intake

- **FR-26 — Weather data:** The system shall request current weather and a seven-day forecast from Open-Meteo and return a fallback response if the provider is unavailable. **Status: Implemented.**
- **FR-27 — Knowledge hub:** A visitor shall be able to search the available farming guides by query. **Status: Implemented with local guide content.**
- **FR-28 — Farm copilot:** A visitor shall be able to submit a farming question and receive a rule-based response. Where available, the response shall use the current field inputs for irrigation, soil-nutrition, or crop-health context. **Status: Implemented; this is not a generative AI service.**
- **FR-29 — Leaf image intake:** A registered farmer shall be able to submit JPG, PNG, or WEBP images up to 5 MB with a crop label, optionally link a farmer-owned field, and add up to 500 characters of symptom notes. The browser shall preview the selected image and, where image-dimension APIs are supported, reject images smaller than 256 × 256 pixels before submission. The API shall validate the crop label, note length, and ownership of a linked field, then store request metadata with a pending-model-analysis status. The farmer shall be able to search metadata by crop, field, file, or symptom notes; expand notes while reviewing submissions five at a time (up to the 50 most recent records); export filtered records to CSV; and delete their own records. Spreadsheet formula-like text shall be escaped in the CSV export. The uploaded image bytes are held in memory for request handling and are not persisted. **Status: Implemented; no vision model diagnosis or treatment recommendation is generated.**

### 3.6 Advanced features requested for the roadmap

The following features have been requested for future development. They are **planned**, not implemented in the current prototype. Their detailed designs, data sources, and acceptance thresholds must be agreed before release.

- **FR-30 — IoT sensor integration:** The system shall be able to ingest authorized field sensor readings for soil moisture, temperature, humidity, and pH, associate readings with a saved field and timestamp, display connection/data freshness status, and allow a farmer to apply the latest readings to field analysis. **Status: Generic sensor registration, key-based ingestion API, and dashboard are implemented; ingestion accepts stable per-device `readingId` values for retry deduplication and batches of up to 100 buffered readings with all-or-nothing validation. Reading freshness uses the device's recorded time, while last contact is shown separately. Vendor/hardware adapters and physical-device validation remain planned.**
- **FR-31 — Field maps:** The system shall display saved field boundaries and locations on a map and associate relevant records and sensor readings with each field. **Status: Coordinate-based field map and boundary capture are implemented; geographic basemap and interactive GPS boundary drawing remain planned.**
- **FR-32 — Crop-aware irrigation planning:** The system shall estimate irrigation timing and water amount using crop, crop stage, soil/field characteristics, recent sensor readings, and forecast data, with the calculation assumptions shown to the farmer. **Status: Prototype planner implemented with stored crop/stage, field area, sensor readings from the last 24 hours, and field-location weather; coefficients and thresholds are illustrative and require agronomic validation.**
- **FR-33 — Crop disease image analysis:** The system shall analyze an uploaded crop image and return likely disease/pest classes, confidence, and safe next steps. Low-confidence results shall ask for a clearer image or expert review. **Status: Planned; a [model-readiness and evaluation gate](docs/disease-model-readiness.md) now defines dataset admission, leakage-safe splits, evaluation evidence, abstention, and release safeguards. Model training/inference remain blocked because no representative, rights-cleared, expert-labeled dataset or approved class taxonomy is present.**
- **FR-34 — Explainable recommendations:** The system shall identify which field inputs most influenced each crop, irrigation, or risk recommendation and allow the farmer to inspect those factors. **Status: Crop-selection rules, field-specific irrigation components/multipliers, generic irrigation score contributions, and disease-risk score contributions/thresholds are exposed in expandable explanations. These explain the current demo formulas; agronomic calibration and empirical feature-importance remain out of scope.**
- **FR-35 — Yield prediction:** The system shall estimate crop yield for a field using historical outcomes, crop details, soil, and weather, and show uncertainty or a range rather than presenting an unqualified guarantee. **Status: Prediction remains planned because multi-season verified data is unavailable. A field-specific history endpoint and UI now show farmer-entered marketable yield per acre, season count, and observed min/average/max as a non-predictive reference; the dashboard's rule-based yield scenario is explicitly labeled illustrative.**
- **FR-36 — Local-language voice assistant:** The system shall accept spoken farmer questions and provide spoken responses in supported local languages, with text equivalents and an option to correct speech recognition. **Status: Partial browser prototype supports Hindi and Indian English voice input, editable transcripts, Hindi/English text answers, and optional browser speech output. Browser support and installed language voices vary; recognition may send audio to a browser service and may not work offline. Regional language coverage, pronunciation/accessibility review, and validated agronomic answers remain planned.**
- **FR-37 — Offline operation:** The system shall allow selected field records and tasks to be read and entered without connectivity, then synchronize them when connectivity returns. It shall identify unsynced changes and handle conflicts without silently overwriting farmer data. **Status: Partial prototype implemented: PWA shell caching, per-farmer local field/task snapshots, idempotent offline field/task creation, queued task title/type/due-date/completion/deletion and field name/area/crop/stage/sowing-date/location/boundary edits with server revision checks, reconnect/manual sync, and explicit keep-local/use-server conflict choices. Unsynced field and task creation drafts can be edited before retrying; broader offline workflows and multi-device sync remain planned.**
- **FR-38 — Verified market prices:** The system shall show current crop prices from an identified, timestamped source for a farmer-selected market/region, and clearly mark stale or unavailable data. **Status: Partial prototype implemented: state/district/market/commodity filters query the Government of India data.gov.in AGMARKNET resource; minimum, modal, and maximum wholesale prices are shown with arrival date, source, and a stale-data label. When a specific mandi is selected, the view summarizes up to ten reported arrival dates as daily mean modal prices across matching source rows; it is descriptive history, not a forecast. Signed-in farmers can save per-device modal-price thresholds for the selected commodity and optional location filters. Alerts are checked only when current source data is fetched, shown once per matching arrival date, and do not trigger from stale/unavailable responses. Farmers can privately record buyer quotes, quantity, and follow-up status on the current device, then compare a quote with a matching source report when available; these notes do not verify a buyer, grade, or transaction. A server-side API key is required and not configured in this repository; availability depends on source reporting. Background delivery, cross-device sync, retail prices, and a verified buyer marketplace remain planned.**
- **FR-39 — Automated reminders:** The system shall notify a farmer about scheduled irrigation, sowing, input application, spray, and harvest tasks through configured channels. Farmers shall be able to manage reminder preferences. **Status: In-app due-tomorrow, due-today, and overdue reminders are persisted when the alert center loads; farmers can enable/disable task categories and timing windows, and task completion marks reminders read. After browser permission, new unread alerts can also appear as deduplicated desktop notifications while the app is open or refreshed; this opt-in is saved per account on the device and can be disabled in the app. Service-worker push, SMS, email, and background delivery remain planned.**
- **FR-40 — Adaptive crop calendar:** The system shall create a field-specific calendar from crop, sowing date, and crop stage, and revise future tasks when relevant weather or field conditions change. It shall explain changes and allow the farmer to review them. **Status: Prototype stage schedule now uses rainfall on each action's forecast date; when rain is forecast on a spray date it proposes the next lower-rainfall forecast day with the reason and original/proposed dates. Farmers can accept a suggested date to add a task or keep the original schedule; either decision is saved in a per-account, per-device field history with its rationale and live/fallback forecast source. Existing tasks are not silently changed; regional crop calendars, broader field-condition adaptation, and cross-device history remain planned.**
- **FR-41 — Extreme-weather alerts:** The system shall detect configured local hazards such as heat, frost, strong wind, heavy rain, or extended dry periods and provide advance notice with crop/field-relevant precautions. **Status: Prototype seven-day GPS-field watches using illustrative thresholds are persisted to the in-app Alert Center when a live forecast is checked; records are deduplicated per field/date/hazard and expire after the forecast date. Fallback forecasts remain visible in the weather panel but do not create notifications. Threshold calibration, push/SMS/email/background delivery, and official warning feeds remain planned.**
- **FR-42 — Soil-test history:** The system shall allow farmers to store or import soil laboratory reports, associate results with a field and date, and view nutrient/pH trends over time. **Status: Manual entry and reviewed CSV import (up to 100 rows) are implemented with field/date association, validation, duplicate skipping, and NPK/pH trend display. PDF/image extraction, automatic unit conversion, and direct lab integrations remain planned.**
- **FR-43 — Profitability planner:** The system shall compare planned and actual crop costs, revenue, break-even price, and profit by field and season. Estimates shall distinguish entered facts from assumptions. **Status: Field/season records and arithmetic summaries are implemented using farmer-entered yield, price, cost, and field area. Farmers can optionally fetch recent crop-level AGMARKNET prices and explicitly copy a selected modal price into the planned selling-price field; source date and current/stale state remain visible. This is a wholesale reference and is not treated as a verified farm-gate price or forecast. Regional/grade matching and forecast assumptions remain planned.**
- **FR-44 — Community pest outbreak map:** The system shall aggregate farmer or authorized advisor reports into regional pest/outbreak signals while withholding individual farm identity and exact location unless explicitly shared. **Status: Prototype regional report intake and aggregation implemented; public signals require three distinct farmer accounts and use a 30-day window. Reports are explicitly unverified; moderation, advisor roles, verification, and geographic map basemap remain planned.**
- **FR-45 — Input-use optimizer:** The system shall compare feasible seed, fertilizer, and water-use plans by cost and estimated agronomic/environmental impact, while showing input assumptions and requiring local validation before application. **Status: Interactive comparison implemented for up to four farmer-entered alternatives on a saved field. It calculates listed input cost and relative seed/fertilizer/water quantities; signed-in farmers can save up to 20 named comparison snapshots per field on the current device, reload, and delete them. Agronomic feasibility, impact modeling, cloud sync, and local validation remain planned.**
- **FR-46 — Post-harvest planning:** The system shall help estimate harvest windows and record storage, spoilage-risk, and transport requirements for each crop/field. **Status: Field/season records implemented for planned/actual harvest dates and quantity, storage type/capacity, moisture check, farmer-assessed spoilage risk, and transport/pickup details. A readiness checklist flags missing details and storage capacity shortfall; modeled harvest windows and spoilage forecasts remain planned.**
- **FR-47 — Produce traceability:** The system shall create a QR-linked harvest lot record containing farmer-approved crop history, input records, and harvest details, with controls over which data is visible to a buyer. **Status: Harvest lots, random public links/QR display, explicit per-field buyer sharing, public read-only pages, and link revocation are implemented. Records are farmer-entered and not independently verified; QR images use an external QR service, while provenance verification and advisor/buyer accounts remain planned.**
- **FR-48 — Agronomist collaboration:** A farmer shall be able to share selected field data and reports with an invited advisor, receive notes/follow-up tasks, and revoke access. **Status: Invites match the invitee's account email, expire after 14 days while pending, support selected fields/data sections, advisor notes, farmer tasks, revocation, and one-click renewal after expiry with a rotated link and new 14-day validity. A farmer-visible audit trail records invite creation/renewal/acceptance, access revocation, advisor notes, and follow-up task creation without copying note/task text into the audit. The app does not verify email ownership; invite delivery is manual and access is scoped by accepted invite membership rather than a global advisor role. Verified email, dedicated agronomist onboarding, and production email remain planned.**
- **FR-49 — Harvest feedback loop:** A farmer shall be able to record actual harvest quantity and quality and compare them with earlier yield and cost estimates. The system shall use this feedback to evaluate future recommendations only through a documented, validated model update process. **Status: Field-season actual harvest quantity, date, grade, moisture, rejected quantity, and notes are stored; entered yield is compared with planned yield, and cost variance is shown when planned/actual costs exist in FR-43. Feedback is not used to update models. Independent verification, longitudinal model evaluation, and governed model updates remain planned.**

## 4. External Interface Requirements

### 4.1 User interface

- The frontend shall present the dashboard and feature modules as a responsive single-page interface.
- Forms shall label their inputs and show validation or service errors where implemented.
- Decision outputs shall be presented as estimates or guidance, with demo/limitation messaging where appropriate.

### 4.2 Software interfaces

The backend exposes REST endpoints under `/api`. Principal route groups include:

| Route group | Purpose | Access |
|---|---|---|
| `/api/health` | Service health | Public |
| `/api/auth/*` | Registration, login, current account | Public for register/login; token required for current account |
| `/api/weather` | Current weather and forecast | Public |
| `/api/market-prices` | Filtered AGMARKNET wholesale prices with source and freshness metadata; requires server-side data.gov.in API key | Public |
| `/api/recommendation`, `/api/irrigation`, `/api/field-intelligence`, `/api/disease-risk`, `/api/crop-plan` | Field decision-support calculations | Public |
| `/api/irrigation-plan` | Crop-aware, field-specific irrigation estimate using saved field and recent sensor/weather data | Token required |
| `/api/dashboard`, `/api/tasks/*` | Sample dashboard data | Public |
| `/api/fields/*`, `/api/farm-tasks/*` | Farmer fields (including validated boundary coordinates) and tasks | Token required |
| `/api/fields/:fieldId/soil-tests` | Store and retrieve field-specific lab results | Token required |
| `/api/fields/:fieldId/yield-history` | Return owner-only season-wise farmer-entered harvest yields and observed summary range; not a prediction | Token required |
| `POST /api/fields/:fieldId/soil-tests/import` | Validate and import up to 100 CSV-normalized soil test rows with duplicate detection | Token required |
| `/api/fields/:fieldId/calendar` | Generate a field-stage crop calendar with weather review notes | Token required |
| `/api/fields/:fieldId/weather-alerts` | Return field-specific watches and persist deduplicated live-forecast events to the in-app Alert Center | Token required |
| `GET/PUT /api/fields/:fieldId/profitability` | Read or save field/season planned and actual entries and calculated summaries | Token required |
| `GET/PUT /api/fields/:fieldId/post-harvest` | Read or save field/season harvest, storage, handling, and transport details | Token required |
| `GET/PUT /api/fields/:fieldId/harvest-feedback` | Read or save actual harvest outcome and compare with saved profitability estimates | Token required |
| `/api/traceability/lots` | List owner lots or create a harvest lot with sharing consent | Token required |
| `PATCH /api/traceability/lots/:lotId` | Update buyer-visible fields or revoke a lot link | Owner token required |
| `GET /api/traceability/lots/:publicId` | Read only fields the farmer explicitly shared for an active lot | Public opaque link |
| `/api/collaborations` | Create a field-scoped advisor invitation or list farmer-owned invitations and follow-ups | Token required |
| `/api/collaborations/:collaborationId/audit` | Read the collaboration activity trail | Farmer owner or active advisor token required |
| `POST /api/collaborations/:collaborationId/renew` | Renew an expired pending advisor invitation | Farmer owner token required |
| `/api/collaborations/invites/:inviteCode/accept` | Accept an invite after signing in with the invited email | Token required; email matched |
| `/api/advisor/collaborations/*` | List accepted advisor scopes and read only farmer-selected data | Accepted advisor token required |
| `/api/collaborations/:collaborationId/notes` and `/tasks` | Share advisor notes and create scoped farmer follow-up tasks | Active collaboration; advisor writes |
| `DELETE /api/collaborations/:collaborationId` | Revoke advisor access | Farmer owner token required |
| `GET /api/community/outbreaks` | Return regional signals from recent reports meeting the distinct-farmer threshold | Public; aggregated only |
| `POST /api/community/outbreak-reports` | Submit a district-or-broader crop pest/disease observation | Token required |
| `/api/sensors` | Register/list/revoke farmer-owned sensors; submit device readings at `/api/sensors/:sensorId/readings` | Farmer token for management/history; per-device key for reading ingestion |
| `/api/inventory/*`, `/api/economics/*` | Farmer inventory and expenses | Token required |
| `/api/notifications/*`, `/api/farm-performance` | Farmer alerts and performance | Token required |
| `/api/reminder-preferences` | Read and update account-level task reminder categories and timing windows | Token required |
| `/api/disease-screening` | Leaf-image intake metadata | Token required |
| `DELETE /api/disease-screening/:uploadId` | Delete an owned leaf-image intake metadata record | Owner token required |
| `/api/knowledge`, `/api/copilot`, `/api/simulate`, `/api/crop-rotation` | Guides and planning tools | Public |

Requests and responses use JSON unless the request uploads a leaf image. Protected endpoints use the `Authorization: Bearer <token>` header.

### 4.3 External services

- **Open-Meteo Forecast API:** Supplies current and daily weather data. The application shall continue with fallback data if the provider request fails.
- No other external service is required by the current prototype baseline.

## 5. Data Requirements

### 5.1 Data entities

- **Profitability plan:** Farmer-owned record keyed by field and season year. Planned and actual entries store yield (kg/acre), selling price (₹/quintal), and cost (₹/acre). Totals use saved field area in acres. Summaries are arithmetic over entered values; they do not use indicative dashboard prices or market assumptions.
- **Community outbreak report:** Stores farmer account ID, farmer-entered district-or-broader region, crop, pest/disease label, observation date, and submission timestamp. Public aggregation exposes only region/crop/issue, report count, distinct farmer count, and latest observation; exact field coordinates, field IDs, and account identity are withheld. Only reports from the last 30 days and groups with at least three distinct accounts are returned. Reports remain unverified.
- **Post-harvest plan:** Farmer-owned record keyed by field and season, with expected/harvested quantity, planned/actual harvest date, storage type and capacity, moisture-check flag, farmer-assessed spoilage risk, transport method/pickup date, destination, and notes. The readiness summary is derived from recorded values; it does not predict spoilage or estimate yield.
- **Traceability lot:** Owner-linked lot code with a random public identifier, source field, harvest season/date/quantity, grade, and farmer-entered crop-history/input summaries. Public responses contain only fields selected in the owner's consent settings and a clear unverified provenance notice. Owners can update sharing or deactivate the public identifier.
- **Agronomist collaboration:** Invite links are bound to the invited email, pending for up to 14 days, and contain owner-approved field IDs and data-section permissions. Advisors access only accepted active assignments; notes and follow-up tasks are linked to the assignment. The farmer can revoke access, which immediately removes advisor data/notes/task write access while retaining farmer records.
- **Harvest feedback:** Farmer-owned field-season record of actual harvest date and quantity, grade/quality note, optional moisture and rejected quantity, and notes. Arithmetic comparison uses an available FR-43 planned yield/cost and actual cost entered by the farmer. No model training or recommendation updates occur automatically.

- **Farmer account:** Identifier, name, email, location/language/role where provided, and password hash.
- **Field:** Owner identifier, optional client creation mutation ID, name, area, crop, crop stage, optional sowing date, center coordinates and boundary coordinate points, revision number, and timestamps.
- **Soil test:** Owner and field identifiers, sample date, NPK values, pH, optional organic matter/lab name, and creation time.
- **Farm task:** Owner identifier, title, type, optional due date, completion status, revision number, and creation time.
- **Inventory item:** Owner identifier, name/category, quantity/unit, reorder threshold, cost, and timestamps.
- **Expense:** Owner identifier, title/category, amount, and creation time.
- **Notification:** Owner identifier, level, title/detail, read status, and creation time.
- **Image intake:** Owner identifier, original filename, MIME type, byte size, crop, pending status, and creation time. The prototype stores metadata, not a reusable analyzed image asset.

### 5.2 Persistence

Account-linked records are written to a local JSON file under `backend/data/`. This is prototype persistence only. Production deployment requires a managed database, migration strategy, backups, and concurrency-safe writes.

## 6. Non-Functional Requirements

- **NFR-01 — Usability:** A farmer shall be able to submit field readings and find the resulting crop and irrigation guidance from the main dashboard without navigating away.
- **NFR-02 — Accessibility:** Interactive controls shall have usable labels and keyboard-operable native form behavior. Full WCAG conformance has not been established.
- **NFR-03 — Security:** Passwords shall be hashed before storage. Protected API routes shall validate signed bearer tokens and restrict account data by owner identifier.
- **NFR-04 — Data validation:** Task creation shall reject blank/overlong titles, unsupported types, and malformed calendar dates; task completion updates shall require a boolean value.
- **NFR-05 — Upload constraints:** Image intake shall accept only JPG/JPEG, PNG, and WEBP MIME types and enforce a 5 MB upload limit.
- **NFR-06 — Resilience:** Weather failure shall not prevent the rest of the dashboard from operating; fallback data shall be returned.
- **NFR-07 — Maintainability:** Frontend and backend responsibilities shall remain separated, with the REST API serving as the boundary for future replacement of demo calculations.
- **NFR-08 — Performance:** The interface should remain usable on common mobile and desktop browsers. A numeric response-time target has not yet been specified or measured.
- **NFR-09 — Privacy:** Farmer-specific records shall only be returned or changed by the authenticated owner. Data retention, export, and deletion policies remain to be defined for production.

## 7. Business Rules and Limitations

- Crop recommendation, disease risk, soil scoring, fertilizer estimates, yield/economics, simulator outputs, rotation advice, crop plans, and farm copilot responses are prototype calculations or rule-based guidance.
- Market prices are indicative sample values and shall not be presented as guaranteed current prices.
- Leaf uploads are intake requests only; they do not provide a crop-disease diagnosis.
- Weather values may be live or fallback/demo data. The interface should identify live status where available.
- The dashboard’s sample farm fields and crop-calendar tasks are separate from account-owned field and task records.
- Recommendations must not be treated as a substitute for local soil testing, agronomist advice, or official pesticide/fertilizer labels.

## 8. Advanced Roadmap and Remaining Out of Scope

Requirements FR-30 through FR-49 form the requested advanced-feature roadmap. FR-30, FR-31, FR-32, FR-34, FR-36, FR-39, FR-40, FR-41, FR-42, FR-43, FR-44, FR-45, FR-46, FR-47, FR-48, and FR-49 have initial implementations as described in their status notes; other capabilities are planned and are not claims about the current prototype. Implementation should be phased according to data availability, regional validation, privacy, and external-service readiness.

### 8.1 Thirty-day implementation plan

This is a relative schedule: Day 1 begins when the implementation phase is formally started. It sequences all advanced requirements FR-30 through FR-49, including verification of existing prototypes. A day target is a reviewable deliverable, not a promise that a data-, hardware-, provider-, or expert-dependent feature can be released without its prerequisite. If a prerequisite is unavailable, finish the integration contract, readiness evidence, and safe fallback, then continue with the next unblocked item. Do not label a blocked model, feed, or verification feature complete.

| Day(s) | SRS scope | Work and reviewable deliverable |
|---|---|---|
| 1 | FR-30–FR-49 | Confirm the current SRS/status inventory, agree acceptance evidence and owner for external prerequisites (sensor hardware, data.gov.in key, map tile provider, disease/yield datasets, agronomy reviewers, notification/email provider), and capture a clean baseline. **Deliverable:** [Day 1 baseline/readiness inventory](docs/day-01-baseline-readiness.md); named human owners still need kickoff assignment. |
| 2–3 | FR-37 | Review offline field/task flows end to end; close remaining queued-edit, reconnect retry, duplicate submission, and conflict recovery gaps. Deliver a documented pass/fail acceptance matrix and fixes for reproducible defects. **Day 2 evidence:** [offline acceptance checklist](docs/fr37-offline-acceptance-checklist.md); production build passes after two JSX syntax fixes. Browser/network runtime cases remain pending. |
| 4 | FR-30 | Verify sensor reading validation, retry idempotency, batch limits, timestamps, and stale-device status; deliver a vendor adapter interface and hardware test checklist. Physical-device support is gated on access to supported hardware. |
| 5 | FR-31 | Select and document the map provider/licensing and privacy approach; implement the basemap or, if credentials are unavailable, deliver the provider-ready integration and boundary interaction prototype without exposing exact coordinates publicly. |
| 6 | FR-32 | Review irrigation inputs, units, assumptions, and sensor/forecast fallbacks with an agronomy reviewer; deliver calibrated changes only where evidence is approved, otherwise publish the validation gap and retain prototype labels. |
| 7–8 | FR-33 | Finalize disease dataset admission, class taxonomy, consent/license checks, annotation protocol, and leakage-safe split. Start training only if a representative expert-labeled dataset passes the FR-33 readiness gate; otherwise deliver the signed-off blocked-readiness report and no diagnosis. |
| 9 | FR-34 | Add explanation coverage for all active crop, irrigation, and disease-risk outputs; review that displayed factors match actual rules, and record known limits. |
| 10–11 | FR-35 | Define yield outcome schema, season/field linkage, data quality checks, leakage-safe evaluation, and uncertainty metrics. Train/evaluate a baseline only if verified multi-season data is available; otherwise deliver a data readiness report and keep predictions disabled. |
| 12 | FR-36 | Review Hindi and Indian-English voice flows for transcript correction, accessible controls, browser failure, and agronomic answer safety; deliver fixes and a regional-language expansion plan with reviewed terminology. |
| 13–14 | FR-38 | Configure the server-side market API key, verify source status/freshness/error handling and licensing, and review price-alert/history behavior against source records. Without a key/source access, deliver an operational setup guide and keep data unavailable rather than inventing prices. |
| 15 | FR-39 | Choose and configure a push/email/SMS provider, consent, unsubscribe, and delivery-failure policy; implement a provider-backed channel if credentials exist, otherwise deliver a reviewed integration contract. Keep foreground browser alerts distinct from background delivery. |
| 16–17 | FR-40 | Extend the calendar’s current rainfall rule with only approved additional field/weather conditions; review accepted/declined decision history, stale forecast behavior, and task duplication. Record agronomy review and keep recommendations reviewable. |
| 18 | FR-41 | Validate hazard definitions and thresholds against official/local warning guidance; integrate an official feed only where access is available, and verify that fallback forecasts cannot create official-warning claims. |
| 19–20 | FR-42 | Specify soil report units, date/field association, extraction confidence, and correction flow; implement reviewed PDF/image extraction only with representative documents, otherwise deliver the lab-integration format and clearly retain manual/CSV entry. |
| 21 | FR-43 | Verify the AGMARKNET reference path into planned profitability price, source-date display, stale-data behavior, units, and planned-versus-actual separation; close identified correctness/accessibility defects. |
| 22 | FR-44 | Add report ownership/retraction and a moderation workflow; deliver a regional map presentation using only aggregated areas that meet the minimum distinct-farmer threshold, with explicit unverified labels. |
| 23 | FR-45 | Validate saved input-plan persistence and snapshot limits; have an agronomy reviewer define feasibility/impact inputs and safe warnings. Implement only evidence-backed checks; keep unsupported impact claims out of the comparison. |
| 24–25 | FR-46 | Review harvest-window inputs and local crop-duration evidence; add a range estimate only for crops with approved duration data, and review spoilage-risk guidance against capacity/moisture/transport records. Otherwise deliver the data schema and documented readiness gaps. |
| 26 | FR-47 | Review QR/public-link privacy, revocation, and provenance claims; select a verification source and record chain-of-custody fields. Implement provenance verification only when source evidence can be checked independently. |
| 27 | FR-48 | Select verified-email and invitation delivery approach; implement verified identity/onboarding only with a configured provider. Recheck field scope, invite expiry/renewal, revoke access, and audit events. |
| 28 | FR-49 | Define a governed harvest-feedback evaluation protocol, cohort/season checks, data quality, and approval roles. Keep feedback excluded from model updates until the documented evaluation and approval gates pass. |
| 29 | FR-30–FR-49 | Run the agreed regression, authorization/privacy, accessibility, responsive UI, and dependency/service failure review across completed changes; fix release-blocking defects and update feature statuses from evidence. |
| 30 | FR-30–FR-49 | Perform final acceptance against the SRS, record shipped/partial/blocked items and outstanding provider/data prerequisites, update operator setup instructions, and publish the approved release or a go/no-go report. |

**Completion rule:** “Complete” means the acceptance evidence for that row exists and its external prerequisites are satisfied. Provider setup, dataset readiness, expert validation, and hardware availability are tracked separately; a prototype or integration scaffold does not satisfy a production requirement by itself.

### 8.2 Delivery order by estimated remaining scope

The initial sequence below prioritizes larger cross-cutting work before smaller follow-ups. This is an engineering-size estimate, not a ranking of farmer impact. Dataset, hardware, provider, or policy prerequisites may delay a feature; blocked work should move to the next unblocked item without representing the blocked capability as complete.

1. **FR-37** — Complete remaining conflict-safe offline field/task workflow gaps and acceptance review.
2. **FR-33** — Crop disease image analysis (requires a representative labeled dataset and evaluation criteria).
3. **FR-35** — Yield prediction (requires verified multi-season outcomes).
4. **FR-30** — Sensor hardware adapters and physical-device validation.
5. **FR-48** — Verified advisor identity, onboarding, email delivery, and audit support.
6. **FR-38** — Configure and harden live market-price service, then add the planned price features.
7. **FR-47** — Provenance verification beyond farmer-entered traceability records.
8. **FR-42** — Soil-report extraction and lab integrations.
9. **FR-39** — Push, SMS, email, and background reminder delivery.
10. **FR-41** — Calibrated hazard thresholds and official warning feeds.
11. **FR-40** — Broader condition-adaptive crop calendars and change history.
12. **FR-44** — Report moderation, verification, and geographic map presentation.
13. **FR-46** — Modeled harvest windows and spoilage forecasts.
14. **FR-45** — Agronomic feasibility and impact models for input plans.
15. **FR-36** — Regional language coverage and voice accessibility validation.
16. **FR-31** — Geographic basemap and interactive GPS boundary drawing.
17. **FR-34** — Empirical explanation/feature-importance validation.
18. **FR-32** — Regional validation and calibration of irrigation coefficients.
19. **FR-49** — Independent outcome verification and governed model-evaluation workflow.

The following production capabilities remain outside the current approved feature detail and require separate requirements before implementation:

- Automated irrigation hardware control (sensor reading and irrigation advice do not authorize equipment actuation).
- Satellite imagery, vegetation indices, and remote-sensing analysis beyond the planned field-map capability.
- Managed production database, data migration, backup, and account recovery workflows.
- Formal security review, accessibility certification, performance targets, and production service-level objectives.

## 9. Acceptance Criteria

The prototype baseline is acceptable for demonstration when:

1. A visitor can enter field values and receive crop, soil, irrigation, risk, and planning outputs without an application crash.
2. Weather information loads from Open-Meteo or the fallback path, and available weather values populate the analysis inputs.
3. A farmer can register/sign in and use protected field, inventory, expense, alert, image-intake, and task functions.
4. Account-owned API responses do not expose another farmer’s records.
5. Farm tasks can be created, listed, completed, and deleted, with overdue and upcoming tasks clearly distinguished.
6. The UI communicates that demo recommendations, market data, and image-intake status are not validated professional diagnoses or guarantees.
7. Crop recommendations include a visible explanation of the active selection rule, relevant input factors, and the demo score limitation.
8. A farmer can save a field location or three-to-fifty boundary points and see the field on the coordinate map; fields without coordinates are identified as unmapped.
9. A registered farmer can generate a field-specific irrigation estimate that identifies its data sources, uses a recent sensor reading when available, and shows the calculation assumptions and prototype limitation.
10. A registered farmer can save dated NPK/pH results to an owned field and view chronological trends without seeing another farmer's results.
11. A farmer can preview a supported CSV, resolve invalid rows before import, and see duplicate rows skipped without partial saves.
12. Opening the alert center creates at most one reminder for each task/due-date state, shows due-today/tomorrow/overdue reminders, and completing the task marks its reminder read.
13. A farmer can save a sowing date, generate a calendar for an owned field, review weather-driven date suggestions with reasons, and explicitly add an accepted suggestion to the farm task list.
14. A farmer can view GPS-field weather watches for the supported hazard thresholds, including the forecast source and a visible note that the prototype thresholds are not official warnings.
15. Checking a live field forecast creates at most one Alert Center entry per field, forecast date, and hazard; entries expire after the forecast date and fallback forecasts do not create entries.
16. A farmer can speak a Hindi or Indian English question, edit the recognized transcript, read the equivalent text answer, and optionally hear it spoken; typed chat remains available when speech APIs are unsupported.
17. A farmer can review season-wise observed net yields and their range for an owned field, with a clear note that these farmer-entered values are not a forecast or independently verified.
18. A farmer can create and edit a field offline, and create/edit/complete/delete a saved task offline; each queued change is visible and syncs on reconnect or manually. Unsynced field and task creation drafts can be corrected before retrying without creating second records. Duplicate field/task creation retries do not create duplicate server records, and changed server revisions require an explicit farmer choice.
19. A device can retry a sensor reading request with the same per-device `readingId` and receive the original reading without adding another history record; malformed IDs and out-of-range readings are rejected.
20. A device can submit up to 100 buffered sensor readings in one request; every batch item has a `readingId`, retries do not duplicate records, and one invalid item rejects the entire batch.
21. Uploading an old buffered batch does not make the sensor appear to have a recent reading; reading freshness is based on `recordedAt` and device contact time is displayed separately.
22. A farmer can renew an expired pending advisor invitation; the previous link stops working, the selected scope is retained for still-owned fields, a new link expires after 14 days, and renewal appears in the audit trail.

For the planned advanced roadmap, each feature shall have its own acceptance tests, data-source checks, privacy review where applicable, and regional validation before it is enabled for farmer decision-making.

## 10. Open Questions for the Next SRS Revision

- Which countries, crops, languages, and regional agronomic standards are in the intended first release?
- Which sensor hardware/protocols, calibration process, sampling interval, and device provisioning approach should be supported first?
- Should accounts manage multiple farms and multiple users per farm?
- Which soil units, sensor integrations, and field-size units are authoritative?
- What validation dataset and accuracy targets will govern a future trained model?
- What are the required production database, hosting, privacy, retention, and backup policies?
- Should task reminders be local-only or delivered through a server-side notification channel?
