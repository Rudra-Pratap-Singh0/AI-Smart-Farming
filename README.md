# AI Smart Farming

A starter full-stack dashboard that helps farmers make clearer crop and irrigation decisions from soil and weather inputs.

## Features

- Crop recommendation based on soil nutrients, temperature, humidity, pH, and rainfall
- Irrigation guidance with a simple water requirement estimate
- Farm dashboard with current soil-health indicators and actionable tips
- REST API designed to be replaced by a trained ML model later

## Stack

- Frontend: React, Vite, CSS
- Backend: Node.js, Express, CORS

## Run locally

```bash
npm install
npm run install:all
npm run dev
```

Open `http://localhost:5173`. The API runs on `http://localhost:5000`.

## API

- `GET /api/health`
- `POST /api/recommendation`
- `POST /api/irrigation`

## Phase 2 connected features

- Farmer account registration and login with hashed passwords and JWT sessions
- Persistent local data store for farmer accounts and image-screening requests
- Live seven-day weather data from Open-Meteo, with a safe fallback when unavailable
- Field- and season-based profitability records comparing planned and actual yield, price, cost, break-even, and profit using farmer-entered values, with an optional recent AGMARKNET modal-price reference to manually fill planned selling price
- Community pest watch that shares district-level aggregated reports only after three distinct farmers report the same crop issue; reports are unverified
- Input-plan comparison for field-level seed, fertilizer, irrigation water, and entered costs, with transparent relative resource-use calculations and up to 20 named per-field comparison snapshots saved per signed-in account on the current device
- Field-season post-harvest plans for harvest quantities, storage capacity, moisture checks, farmer-assessed risk, and transport pickup
- QR-linked harvest lots with per-field buyer consent, public read-only records, and revocable sharing links
- Agronomist collaboration with email-bound invitations, selected field/data sharing, advisor notes, farmer follow-up tasks, revocation, expired-invite renewal, and a farmer-visible activity trail
- Field-season harvest feedback with yield/quality entries and comparison against recorded planned yield and costs
- Season-wise observed marketable yield history and range by field, clearly separated from yield prediction
- Authenticated leaf-image intake with JPG/PNG/WEBP preview, 5 MB and supported-browser dimension checks, optional farmer-owned field and symptom context, searchable paged metadata-only submission history with expandable notes, CSV export, and owner-only deletion, plus explicit pending-model status; image bytes are not persisted and no diagnosis is generated
- Farmer-managed field sensors with per-device keys and timestamped moisture, temperature, humidity, and pH readings
- Farmer field coordinate maps with optional boundary polygons
- Field-specific irrigation estimates using crop stage, field area, recent sensor readings, and forecast weather
- Expandable explanations for crop selection, irrigation contributors, and disease-risk score thresholds
- FR-33 disease-vision readiness gate covering dataset rights/labels, leakage-safe evaluation, confidence abstention, and release safeguards ([details](docs/disease-model-readiness.md)); image intake still does not diagnose disease
- Field-linked soil-test history with NPK/pH trend charts
- Soil-test CSV template download, row preview/validation, and batch import with duplicate detection
- In-app task reminders for due-tomorrow, due-today, and overdue tasks, with account-level category and timing preferences
- Optional browser desktop notifications for new unread alerts while the app is open or refreshed, with per-account on-device opt-in and deduplication
- Field-specific crop-stage calendar with action-date rainfall review and farmer-approved dry-window task suggestions for spray checks
- Crop calendar weather-change review history, recording accepted suggested dates or keeping the original schedule with rationale and forecast source
- GPS-field forecast watches for heat, frost, heavy rain, strong wind, and dry spells
- Deduplicated live-forecast weather watches in the in-app Alert Center, with forecast-date expiry and visible prototype-threshold limits
- Farm Copilot voice input in Hindi or Indian English with transcript correction and optional spoken Hindi/English replies where supported by the browser
- Offline app-shell support, per-farmer cached field/task snapshots, idempotently queued field/task creation, editable unsynced field/task drafts, queued task title/type/due-date/completion/deletion edits, and queued field detail/location/boundary edits with server-revision conflict review, manual/reconnect sync, and explicit keep-local/use-server choices
- Mandi price search by state, district, market, and commodity from the Government of India AGMARKNET dataset, with source attribution, arrival dates, stale/unavailable states, a reported daily modal-price history for a selected mandi, signed-in farmer threshold alerts, and private per-device notes for buyer quotes and follow-up status

Before deploying, copy `backend/.env.example` to `backend/.env`, set a strong `JWT_SECRET`, and add a server-side `DATA_GOV_IN_API_KEY` from data.gov.in for live mandi prices. Without the API key, the price panel clearly reports that live data is unavailable. The local JSON store is useful for development; switch it to a managed database before a multi-user production deployment.

The current recommendation engine is deterministic demo logic. Replace it with a trained prediction service when field data is available.

Sensor devices can submit readings to `POST /api/sensors/:sensorId/readings` using the one-time device key as a bearer token and a JSON body such as `{"readingId":"node-7-seq-1842","readings":{"moisture":34,"temperature":26,"humidity":68,"ph":6.5}}`. Reuse the same `readingId` when retrying a device event; the API returns the original result rather than storing a duplicate. For reconnect after buffering, send `{"batch":[{"readingId":"node-7-seq-1842","recordedAt":"2026-04-12T09:00:00Z","readings":{"moisture":34}},{"readingId":"node-7-seq-1843","recordedAt":"2026-04-12T09:05:00Z","readings":{"moisture":33}}]}`; batches allow up to 100 items and are validated as a whole before saving. Dashboard freshness follows each reading's `recordedAt`; last device contact is shown separately. Hardware-specific adapters and calibration still need to be configured and validated for the target devices.

Field boundary coordinates can be entered in the field form as one `latitude, longitude` pair per line (3–50 points). The current map is a coordinate preview, not a street or satellite basemap.

Registered farmers can request a crop-aware irrigation estimate with `POST /api/irrigation-plan` and `{ "fieldId": "...", "manualMoisture": 45 }`. The endpoint uses a sensor moisture reading from the last 24 hours when available and retrieves weather for the saved field coordinates. Its crop/stage coefficients are prototype assumptions and need regional agronomic validation before practical deployment.

Soil tests are stored per field using `POST /api/fields/:fieldId/soil-tests`; `GET` on the same route returns chronological results. The authenticated `POST /api/fields/:fieldId/soil-tests/import` accepts up to 100 validated CSV rows at a time. Use the in-app template and keep NPK units consistent (mg/kg); PDF/image extraction and automatic unit conversion are not included.

The alert center creates in-app reminders when an enabled task is due tomorrow, today, or overdue. Farmers can change task categories and timing windows in the alert center. Push, SMS, email, and background delivery are not included yet.

Set a field's sowing date in Farm & Field Management to generate its crop-stage calendar. If rain is forecast on a spray check, the calendar can propose a lower-rainfall day and let the farmer add that reviewed date to tasks. Suggestions do not change existing tasks automatically and need local agronomic validation.

Weather watches are available for fields with GPS coordinates. Current prototype thresholds are illustrative and are not official severe-weather alerts; verify forecasts and precautions with local authorities.
