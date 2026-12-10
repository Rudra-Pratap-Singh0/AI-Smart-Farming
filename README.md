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
- Authenticated leaf image intake for JPG, PNG, and WEBP files up to 5 MB
- Farmer-managed field sensors with per-device keys and timestamped moisture, temperature, humidity, and pH readings
- Farmer field coordinate maps with optional boundary polygons
- Field-specific irrigation estimates using crop stage, field area, recent sensor readings, and forecast weather
- Field-linked soil-test history with NPK/pH trend charts
- In-app reminders for due-today, due-tomorrow, and overdue farm tasks
- Field-specific seven-day crop action calendar with forecast-rain review notes

Before deploying, copy `backend/.env.example` to `backend/.env` and set a strong `JWT_SECRET`. The local JSON store is useful for development; switch it to a managed database before a multi-user production deployment.

The current recommendation engine is deterministic demo logic. Replace it with a trained prediction service when field data is available.

Sensor devices can submit readings to `POST /api/sensors/:sensorId/readings` using the one-time device key as a bearer token and a JSON body such as `{"readings":{"moisture":34,"temperature":26,"humidity":68,"ph":6.5}}`. Hardware-specific adapters and calibration still need to be configured and validated for the target devices.

Field boundary coordinates can be entered in the field form as one `latitude, longitude` pair per line (3–50 points). The current map is a coordinate preview, not a street or satellite basemap.

Registered farmers can request a crop-aware irrigation estimate with `POST /api/irrigation-plan` and `{ "fieldId": "...", "manualMoisture": 45 }`. The endpoint uses a sensor moisture reading from the last 24 hours when available and retrieves weather for the saved field coordinates. Its crop/stage coefficients are prototype assumptions and need regional agronomic validation before practical deployment.

Soil tests are stored per field using `POST /api/fields/:fieldId/soil-tests`; `GET` on the same route returns chronological results. Enter lab values with consistent units to make the trend comparison meaningful. The prototype does not yet parse uploaded lab-report files.

The alert center creates in-app reminders when a task is due today, tomorrow, or overdue. Push, SMS, and email delivery and reminder preferences are not included yet.

Set a field's sowing date in Farm & Field Management to generate its seven-day crop-stage calendar. Calendar actions and rainfall adjustments are prototype suggestions; they do not automatically modify saved tasks and need local agronomic validation.
