import cors from "cors";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readStore, updateStore } from "./data/store.js";

const app = express();
const port = process.env.PORT || 5000;
const jwtSecret = process.env.JWT_SECRET || "development-only-change-this-secret";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, callback) => callback(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)) });

app.use(cors());
app.use(express.json());

function createToken(user) { return jwt.sign({ id: user.id, name: user.name, role: user.role }, jwtSecret, { expiresIn: "7d" }); }
function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try { req.user = jwt.verify(token, jwtSecret); next(); }
  catch { res.status(401).json({ error: "Invalid or expired session" }); }
}
function sensorKeyHash(key) { return createHash("sha256").update(key).digest("hex"); }
async function requireSensor(req, res, next) {
  const key = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!key) return res.status(401).json({ error: "Sensor authorization required" });
  const store = await readStore();
  const sensor = (store.sensors || []).find((item) => item.id === req.params.sensorId && !item.revokedAt);
  const expected = sensor?.keyHash ? Buffer.from(sensor.keyHash, "hex") : null;
  const provided = Buffer.from(sensorKeyHash(key), "hex");
  if (!expected || expected.length !== provided.length || !timingSafeEqual(expected, provided)) return res.status(401).json({ error: "Invalid or revoked sensor key" });
  req.sensor = sensor;
  next();
}

const crops = [
  { name: "Rice", icon: "🌾", minRain: 120, maxPh: 7.2, note: "Keep the soil consistently moist during early growth." },
  { name: "Maize", icon: "🌽", minRain: 50, maxPh: 7.5, note: "Add organic matter before sowing for stronger roots." },
  { name: "Cotton", icon: "☁️", minRain: 35, maxPh: 8.0, note: "Avoid over-irrigation once flowering begins." },
  { name: "Millet", icon: "🌿", minRain: 20, maxPh: 8.4, note: "A drought-tolerant option for lower-rainfall conditions." }
];

const farmSnapshot = {
  farm: { name: "Green Valley Farm", location: "Lucknow, Uttar Pradesh", totalArea: 12.5, fields: 3 },
  fields: [
    { id: "north-01", name: "North Field", area: 5.2, crop: "Maize", stage: "Vegetative", health: 82, moisture: 42 },
    { id: "east-02", name: "East Field", area: 4.1, crop: "Rice", stage: "Tillering", health: 76, moisture: 51 },
    { id: "orchard-03", name: "Orchard Block", area: 3.2, crop: "Mango", stage: "Fruit set", health: 88, moisture: 47 }
  ],
  alerts: [
    { id: "soil-moisture", level: "Warning", title: "North Field moisture is falling", detail: "Check irrigation within the next 12 hours." },
    { id: "weather", level: "Normal", title: "Light rainfall expected", detail: "Forecast rainfall may reduce tomorrow's irrigation need." }
  ],
  tasks: [
    { id: "task-1", title: "Inspect maize leaves for pest damage", field: "North Field", due: "Today", done: false },
    { id: "task-2", title: "Record soil-moisture reading", field: "East Field", due: "Tomorrow", done: false },
    { id: "task-3", title: "Apply planned compost", field: "Orchard Block", due: "24 Sep", done: true }
  ]
};

function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function validDateOnly(value, allowFuture = false) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return false;
  return allowFuture || time <= Date.now() + 24 * 60 * 60 * 1000;
}

function recommendCrop(input) {
  const rainfall = number(input.rainfall, 60);
  const ph = number(input.ph, 6.5);
  const temperature = number(input.temperature, 27);
  const nitrogen = number(input.nitrogen, 45);
  const phosphorus = number(input.phosphorus, 35);
  const potassium = number(input.potassium, 35);

  let crop = crops.find((item) => rainfall >= item.minRain && ph <= item.maxPh) || crops[3];
  let selectionRule = `Rainfall and pH eligibility selected ${crop.name} as the base option.`;
  const riceRule = rainfall >= 110 && ph >= 5.2 && ph <= 7.2;
  const cottonRule = !riceRule && rainfall < 45 && temperature > 25;
  const maizeRule = !riceRule && !cottonRule && rainfall >= 45 && nitrogen >= 35;
  if (riceRule) {
    crop = crops[0];
    selectionRule = `Rainfall of at least 110 mm and pH between 5.2 and 7.2 selected Rice.`;
  }
  else if (cottonRule) {
    crop = crops[2];
    selectionRule = `Rainfall below 45 mm and temperature above 25°C selected Cotton.`;
  }
  else if (maizeRule) {
    crop = crops[1];
    selectionRule = `Rainfall of at least 45 mm and nitrogen of at least 35 mg/kg selected Maize.`;
  }

  const nutrientAverage = (nitrogen + phosphorus + potassium) / 3;
  const confidence = Math.max(72, Math.min(96, Math.round(78 + nutrientAverage / 8 - Math.abs(ph - 6.5) * 3)));
  const soilStatus = nutrientAverage >= 45 ? "Balanced" : nutrientAverage >= 30 ? "Needs nutrition" : "Low nutrients";

  const explanation = {
    method: "Deterministic demo rules",
    selectionRule,
    factors: [
      { name: "Rainfall", value: `${rainfall} mm`, effect: riceRule ? "Triggered the high-rainfall Rice rule." : cottonRule ? "Triggered the low-rainfall Cotton rule." : maizeRule ? "Met the rainfall condition for the Maize rule." : "No crop override matched; base rainfall and pH eligibility applied." },
      { name: "Soil pH", value: ph, effect: riceRule ? "Met the pH range for the Rice rule." : "Compared with the base crop eligibility rules; it also affects the demo match score." },
      { name: "Temperature", value: `${temperature}°C`, effect: cottonRule ? "Triggered the above-25°C condition for low-rainfall Cotton." : rainfall < 45 ? "Did not meet the above-25°C condition for low-rainfall Cotton." : "Does not change crop selection under the active rainfall rules." },
      { name: "Nitrogen", value: `${nitrogen} mg/kg`, effect: maizeRule ? "Met the 35 mg/kg threshold for the Maize rule." : riceRule ? "The Rice rule took priority, so the Maize override was not evaluated." : rainfall >= 45 ? "Did not meet the nitrogen threshold for the Maize rule." : "Does not change crop selection under the active low-rainfall rule." },
      { name: "Phosphorus and potassium", value: `${phosphorus} / ${potassium} mg/kg`, effect: "Contribute to the nutrient average, soil status, and demo match score; they do not select the crop." },
      { name: "Humidity", value: Number.isFinite(Number(input.humidity)) ? `${number(input.humidity, 0)}%` : "Not provided", effect: "Not used for crop selection or match score; it is used by irrigation and disease-risk calculations." }
    ],
    scoreNote: "The match score is a rule-based demo score, not a calibrated probability of success."
  };

  return { crop, confidence, soilStatus, explanation };
}

function fieldIntelligence(input) {
  const nitrogen = number(input.nitrogen, 45);
  const phosphorus = number(input.phosphorus, 35);
  const potassium = number(input.potassium, 35);
  const ph = number(input.ph, 6.5);
  const rainfall = number(input.rainfall, 60);
  const moisture = number(input.moisture, 45);
  const { crop, confidence } = recommendCrop(input);
  const soilScore = Math.max(35, Math.min(96, Math.round(70 + (nitrogen + phosphorus + potassium) / 10 - Math.abs(ph - 6.6) * 7)));
  const deficiencies = [nitrogen < 40 && "Nitrogen", phosphorus < 30 && "Phosphorus", potassium < 30 && "Potassium"].filter(Boolean);
  const fertilizer = deficiencies.length
    ? `Apply a balanced NPK blend, prioritising ${deficiencies.join(" and ")}.`
    : "Nutrient levels are broadly balanced; use compost or organic manure for maintenance.";
  const yieldTons = Math.max(1.5, Number((2.1 + confidence / 32 + moisture / 100 + rainfall / 220).toFixed(1)));
  const revenue = Math.round(yieldTons * 1000 * (crop.name === "Cotton" ? 69 : crop.name === "Rice" ? 23.5 : 21.8));
  const cost = Math.round(revenue * 0.56);
  return {
    soilHealth: { score: soilScore, label: soilScore >= 75 ? "Healthy" : soilScore >= 55 ? "Needs attention" : "At risk", deficiencies, recommendation: fertilizer },
    fertilizerPlan: { product: deficiencies.length ? "Balanced NPK + micronutrient mix" : "Organic compost + maintenance NPK", quantity: `${Math.max(35, 80 - Math.round((nitrogen + phosphorus + potassium) / 4))} kg / acre`, schedule: "Split into two applications, 14 days apart", estimatedCost: Math.max(950, deficiencies.length * 620 + 980) },
    yieldForecast: { crop: crop.name, tonsPerAcre: yieldTons, confidence, harvestWindow: crop.name === "Rice" ? "105-120 days" : crop.name === "Maize" ? "90-110 days" : "100-130 days" },
    economics: { estimatedRevenue: revenue, estimatedCost: cost, estimatedProfit: revenue - cost, roi: Math.round(((revenue - cost) / cost) * 100) }
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "AI Smart Farming API" });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, language = "en", location = "Lucknow, Uttar Pradesh" } = req.body || {};
  if (!name || !email || !password || password.length < 8) return res.status(400).json({ error: "Name, email, and an 8-character password are required" });
  const store = await readStore();
  if (store.users.some((user) => user.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ error: "An account already exists for this email" });
  const user = { id: crypto.randomUUID(), name, email: email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12), language, location, role: "farmer", createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, users: [...data.users, user] }));
  res.status(201).json({ token: createToken(user), user: { id: user.id, name, email: user.email, language, location, role: user.role } });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const store = await readStore();
  const user = store.users.find((item) => item.email === String(email).toLowerCase());
  if (!user || !await bcrypt.compare(password || "", user.passwordHash)) return res.status(401).json({ error: "Incorrect email or password" });
  res.json({ token: createToken(user), user: { id: user.id, name: user.name, email: user.email, language: user.language, location: user.location, role: user.role } });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  const store = await readStore();
  const user = store.users.find((item) => item.id === req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ id: user.id, name: user.name, email: user.email, language: user.language, location: user.location, role: user.role });
});

async function fetchWeatherForecast(latitude = 26.8467, longitude = 80.9462) {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({ latitude, longitude, current: "temperature_2m,relative_humidity_2m,precipitation,weather_code", daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max", timezone: "auto", forecast_days: "7" });
    const response = await fetch(url);
    if (!response.ok) throw new Error("Weather provider unavailable");
    const data = await response.json();
    return { source: "Open-Meteo", live: true, current: data.current, daily: data.daily };
  } catch {
    return { source: "Cached demo", live: false, current: { temperature_2m: 29, relative_humidity_2m: 61, precipitation: 0 }, daily: { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [], wind_speed_10m_max: [] } };
  }
}

app.get("/api/weather", async (req, res) => {
  const requestedLatitude = req.query.latitude === undefined ? 26.8467 : Number(req.query.latitude);
  const requestedLongitude = req.query.longitude === undefined ? 80.9462 : Number(req.query.longitude);
  const latitude = Number.isFinite(requestedLatitude) && requestedLatitude >= -90 && requestedLatitude <= 90 ? requestedLatitude : 26.8467;
  const longitude = Number.isFinite(requestedLongitude) && requestedLongitude >= -180 && requestedLongitude <= 180 ? requestedLongitude : 80.9462;
  res.json(await fetchWeatherForecast(latitude, longitude));
});

app.post("/api/disease-screening", requireAuth, upload.single("leafImage"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Upload a JPG, PNG, or WEBP leaf image (max 5 MB)" });
  const suppliedCrop = typeof req.body?.crop === "string" ? req.body.crop.trim() : "";
  const fieldId = typeof req.body?.fieldId === "string" ? req.body.fieldId : "";
  const store = await readStore();
  const field = fieldId ? (store.fields || []).find((item) => item.id === fieldId && item.userId === req.user.id) : null;
  if (fieldId && !field) return res.status(400).json({ error: "Choose a field that belongs to your account" });
  const crop = typeof field?.crop === "string" && field.crop.trim() ? field.crop.trim() : suppliedCrop;
  if (!crop || crop.length > 50) return res.status(400).json({ error: "Enter a crop label (50 characters maximum)" });
  const symptoms = typeof req.body?.symptoms === "string" ? req.body.symptoms.trim() : "";
  if (symptoms.length > 500) return res.status(400).json({ error: "Symptom notes must be 500 characters or fewer" });
  const item = { id: crypto.randomUUID(), userId: req.user.id, fileName: req.file.originalname.slice(0, 200), mimeType: req.file.mimetype, bytes: req.file.size, crop, fieldId: field?.id || null, fieldName: field?.name || null, symptoms, status: "pending-model-analysis", createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, uploads: [item, ...data.uploads].slice(0, 50) }));
  res.status(202).json({ upload: item, message: "Image received. This prototype stores the screening request; attach a trained disease-vision model before using it for diagnosis or treatment decisions." });
});

app.get("/api/disease-screening", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json(store.uploads.filter((item) => item.userId === req.user.id));
});

app.delete("/api/disease-screening/:uploadId", requireAuth, async (req, res) => {
  let deleted = false;
  await updateStore((data) => ({ ...data, uploads: (data.uploads || []).filter((item) => {
    if (item.id === req.params.uploadId && item.userId === req.user.id) { deleted = true; return false; }
    return true;
  }) }));
  if (!deleted) return res.status(404).json({ error: "Image screening record not found" });
  res.json({ success: true, message: "Image screening metadata deleted" });
});

app.get("/api/inventory", requireAuth, async (req, res) => {
  const store = await readStore();
  const items = store.inventory.filter((item) => item.userId === req.user.id);
  res.json(items);
});

app.post("/api/inventory", requireAuth, async (req, res) => {
  const { name, category = "Farm input", quantity, unit = "kg", reorderAt = 0, cost = 0 } = req.body || {};
  if (!name || !Number.isFinite(Number(quantity))) return res.status(400).json({ error: "Item name and quantity are required" });
  const item = { id: crypto.randomUUID(), userId: req.user.id, name, category, quantity: Number(quantity), unit, reorderAt: Number(reorderAt), cost: Number(cost), createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, inventory: [item, ...(data.inventory || [])] }));
  res.status(201).json(item);
});

app.patch("/api/inventory/:itemId", requireAuth, async (req, res) => {
  let changed;
  await updateStore((data) => ({ ...data, inventory: (data.inventory || []).map((item) => {
    if (item.id !== req.params.itemId || item.userId !== req.user.id) return item;
    changed = { ...item, quantity: Number(req.body?.quantity ?? item.quantity), updatedAt: new Date().toISOString() };
    return changed;
  }) }));
  if (!changed) return res.status(404).json({ error: "Inventory item not found" });
  res.json(changed);
});

app.get("/api/economics", requireAuth, async (req, res) => {
  const store = await readStore();
  const expenses = (store.expenses || []).filter((item) => item.userId === req.user.id);
  const spent = expenses.reduce((sum, item) => sum + item.amount, 0);
  res.json({ expenses, spent, categories: { seed: expenses.filter((item) => item.category === "Seed").reduce((sum, item) => sum + item.amount, 0), fertilizer: expenses.filter((item) => item.category === "Fertilizer").reduce((sum, item) => sum + item.amount, 0), labour: expenses.filter((item) => item.category === "Labour").reduce((sum, item) => sum + item.amount, 0) } });
});

app.post("/api/economics/expenses", requireAuth, async (req, res) => {
  const { title, category = "Other", amount } = req.body || {};
  if (!title || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return res.status(400).json({ error: "Expense title and a positive amount are required" });
  const expense = { id: crypto.randomUUID(), userId: req.user.id, title, category, amount: Number(amount), date: new Date().toISOString() };
  await updateStore((data) => ({ ...data, expenses: [expense, ...(data.expenses || [])] }));
  res.status(201).json(expense);
});

app.get("/api/community/outbreaks", async (_req, res) => {
  const store = await readStore();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const grouped = new Map();
  for (const report of store.outbreakReports || []) {
    if (Date.parse(`${report.observedOn}T00:00:00Z`) < cutoff) continue;
    const key = `${report.regionKey}|${report.cropKey}|${report.pestKey}`;
    const current = grouped.get(key) || { region: report.region, crop: report.crop, pest: report.pest, farmers: new Set(), reports: 0, latestObservedOn: report.observedOn };
    current.farmers.add(report.userId);
    current.reports += 1;
    if (report.observedOn > current.latestObservedOn) current.latestObservedOn = report.observedOn;
    grouped.set(key, current);
  }
  const signals = [...grouped.values()].filter((item) => item.farmers.size >= 3).map(({ farmers, ...item }) => ({ ...item, farmerCount: farmers.size, status: "Community reports · unverified" }));
  res.json({ windowDays: 30, minimumDistinctFarmers: 3, signals: signals.sort((a, b) => b.latestObservedOn.localeCompare(a.latestObservedOn)) });
});

app.post("/api/community/outbreak-reports", requireAuth, async (req, res) => {
  const clean = (value, max) => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  const region = clean(req.body?.region, 80);
  const crop = clean(req.body?.crop, 50);
  const pest = clean(req.body?.pest, 80);
  const observedOn = req.body?.observedOn;
  if (!region || region.length > 80 || !/^[\p{L}\p{N} .,'()-]+$/u.test(region)) return res.status(400).json({ error: "Enter a district or broader region (up to 80 characters)" });
  if (!crop || crop.length > 50 || !pest || pest.length > 80) return res.status(400).json({ error: "Crop and pest/disease names are required" });
  const observedTime = typeof observedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(observedOn) ? Date.parse(`${observedOn}T00:00:00Z`) : NaN;
  if (!Number.isFinite(observedTime) || new Date(observedTime).toISOString().slice(0, 10) !== observedOn || observedTime > Date.now() || observedTime < Date.now() - 30 * 86400000) return res.status(400).json({ error: "Observation date must be within the last 30 days" });
  const report = { id: crypto.randomUUID(), userId: req.user.id, region, regionKey: region.toLocaleLowerCase(), crop, cropKey: crop.toLocaleLowerCase(), pest, pestKey: pest.toLocaleLowerCase(), observedOn, createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, outbreakReports: [report, ...(data.outbreakReports || [])] }));
  res.status(201).json({ accepted: true, message: "Report received. It contributes to a regional signal only after reports from at least three distinct farmers." });
});

app.get("/api/fields", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json((store.fields || []).filter((field) => field.userId === req.user.id));
});

function summarizeProfitability(field, record) {
  const summarize = (entry) => {
    if (entry.yieldKgPerAcre == null || entry.pricePerQuintal == null || entry.costPerAcre == null) return null;
    const totalYieldKg = entry.yieldKgPerAcre * field.area;
    const revenue = totalYieldKg / 100 * entry.pricePerQuintal;
    const cost = entry.costPerAcre * field.area;
    const profit = revenue - cost;
    return { totalYieldKg, revenue: Math.round(revenue), cost: Math.round(cost), profit: Math.round(profit), breakEvenPricePerQuintal: totalYieldKg ? Number((cost / (totalYieldKg / 100)).toFixed(2)) : null, roiPercent: cost ? Number((profit / cost * 100).toFixed(1)) : null };
  };
  return { ...record, field: { id: field.id, name: field.name, crop: field.crop, area: field.area, areaUnit: "acre" }, plannedSummary: summarize(record.planned), actualSummary: summarize(record.actual) };
}

app.get("/api/fields/:fieldId/profitability", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const season = Number(req.query.season);
  const records = (store.profitabilityPlans || []).filter((item) => item.fieldId === field.id && item.userId === req.user.id && (!Number.isInteger(season) || item.season === season));
  res.json(records.map((record) => summarizeProfitability(field, record)));
});

app.put("/api/fields/:fieldId/profitability", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const season = Number(req.body?.season);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) return res.status(400).json({ error: "Season must be a year between 2000 and 2100" });
  const parseEntry = (entry) => {
    const result = {};
    for (const key of ["yieldKgPerAcre", "pricePerQuintal", "costPerAcre"]) {
      const value = entry?.[key];
      if (value === "" || value === null || value === undefined) { result[key] = null; continue; }
      if (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1_000_000_000) throw new Error("Yield, price, and cost must be valid non-negative numbers");
      result[key] = Number(value);
    }
    if (Object.values(result).every((value) => value === null)) return result;
    if (Object.values(result).some((value) => value === null)) throw new Error("For each estimate, enter yield, selling price, and cost together");
    return result;
  };
  let planned, actual;
  try { planned = parseEntry(req.body?.planned); actual = parseEntry(req.body?.actual); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  if (Object.values(planned).every((value) => value === null) && Object.values(actual).every((value) => value === null)) return res.status(400).json({ error: "Enter planned or actual yield, price, and cost" });
  let saved;
  await updateStore((data) => {
    const all = data.profitabilityPlans || [];
    const existing = all.find((item) => item.userId === req.user.id && item.fieldId === field.id && item.season === season);
    saved = { ...(existing || {}), id: existing?.id || crypto.randomUUID(), userId: req.user.id, fieldId: field.id, season, planned, actual, updatedAt: new Date().toISOString() };
    return { ...data, profitabilityPlans: existing ? all.map((item) => item.id === existing.id ? saved : item) : [saved, ...all] };
  });
  res.json(summarizeProfitability(field, saved));
});

function harvestFeedbackSummary(field, feedback, store) {
  const plan = (store.profitabilityPlans || []).find((item) => item.userId === feedback.userId && item.fieldId === field.id && item.season === feedback.season);
  const plannedYieldKg = plan?.planned?.yieldKgPerAcre == null ? null : plan.planned.yieldKgPerAcre * field.area;
  const plannedCost = plan?.planned?.costPerAcre == null ? null : plan.planned.costPerAcre * field.area;
  const actualCost = plan?.actual?.costPerAcre == null ? null : plan.actual.costPerAcre * field.area;
  const yieldDifferenceKg = plannedYieldKg === null ? null : feedback.harvestedQuantityKg - plannedYieldKg;
  const costDifference = plannedCost === null || actualCost === null ? null : actualCost - plannedCost;
  return {
    ...feedback,
    field: { id: field.id, name: field.name, crop: field.crop, area: field.area },
    comparison: {
      plannedYieldKg: plannedYieldKg === null ? null : Number(plannedYieldKg.toFixed(2)),
      actualYieldKg: feedback.harvestedQuantityKg,
      yieldDifferenceKg: yieldDifferenceKg === null ? null : Number(yieldDifferenceKg.toFixed(2)),
      yieldDifferencePercent: plannedYieldKg ? Number((yieldDifferenceKg / plannedYieldKg * 100).toFixed(1)) : null,
      plannedCost: plannedCost === null ? null : Math.round(plannedCost),
      actualCost: actualCost === null ? null : Math.round(actualCost),
      costDifference: costDifference === null ? null : Math.round(costDifference),
      costDifferencePercent: plannedCost ? Number((costDifference / plannedCost * 100).toFixed(1)) : null
    },
    provenance: "Farmer-entered harvest feedback and recorded profitability plan; not independently verified."
  };
}

app.get("/api/fields/:fieldId/harvest-feedback", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const season = Number(req.query.season);
  const feedback = (store.harvestFeedback || []).find((item) => item.fieldId === field.id && item.userId === req.user.id && (!Number.isInteger(season) || item.season === season));
  if (!feedback) return res.status(404).json({ error: "No harvest feedback saved for this field and season" });
  res.json(harvestFeedbackSummary(field, feedback, store));
});

app.get("/api/fields/:fieldId/yield-history", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const plans = store.profitabilityPlans || [];
  const records = (store.harvestFeedback || [])
    .filter((item) => item.userId === req.user.id && item.fieldId === field.id)
    .sort((a, b) => a.season - b.season)
    .map((item) => {
      const marketableKg = Math.max(0, item.harvestedQuantityKg - (item.rejectedKg || 0));
      const plan = plans.find((entry) => entry.userId === req.user.id && entry.fieldId === field.id && entry.season === item.season);
      return {
        season: item.season,
        harvestedOn: item.harvestedOn,
        harvestedQuantityKg: item.harvestedQuantityKg,
        rejectedKg: item.rejectedKg || 0,
        marketableYieldKgPerAcre: Number((marketableKg / Number(field.area)).toFixed(2)),
        marketableYieldTonsPerAcre: Number((marketableKg / Number(field.area) / 1000).toFixed(2)),
        plannedYieldKgPerAcre: plan?.planned?.yieldKgPerAcre ?? null,
        qualityGrade: item.qualityGrade || "",
        updatedAt: item.updatedAt
      };
    });
  const yields = records.map((item) => item.marketableYieldTonsPerAcre);
  const summary = yields.length ? {
    seasons: yields.length,
    minTonsPerAcre: Math.min(...yields),
    maxTonsPerAcre: Math.max(...yields),
    averageTonsPerAcre: Number((yields.reduce((sum, value) => sum + value, 0) / yields.length).toFixed(2))
  } : null;
  res.json({ field: { id: field.id, name: field.name, crop: field.crop, area: field.area }, summary, records, source: "Farmer-entered harvest feedback; not independently verified.", forecast: false });
});

app.put("/api/fields/:fieldId/harvest-feedback", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const body = req.body || {};
  const season = Number(body.season);
  const harvestedQuantityKg = Number(body.harvestedQuantityKg);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) return res.status(400).json({ error: "Season must be a year between 2000 and 2100" });
  if (!Number.isFinite(harvestedQuantityKg) || harvestedQuantityKg <= 0 || harvestedQuantityKg > 1_000_000_000) return res.status(400).json({ error: "Enter actual harvested quantity in kilograms" });
  const moisturePercent = body.moisturePercent === "" || body.moisturePercent === null || body.moisturePercent === undefined ? null : Number(body.moisturePercent);
  if (moisturePercent !== null && (!Number.isFinite(moisturePercent) || moisturePercent < 0 || moisturePercent > 100)) return res.status(400).json({ error: "Moisture must be between 0 and 100 percent" });
  const rejectedKg = body.rejectedKg === "" || body.rejectedKg === null || body.rejectedKg === undefined ? null : Number(body.rejectedKg);
  if (rejectedKg !== null && (!Number.isFinite(rejectedKg) || rejectedKg < 0 || rejectedKg > harvestedQuantityKg)) return res.status(400).json({ error: "Rejected quantity must be between zero and total harvested quantity" });
  const harvestedOn = typeof body.harvestedOn === "string" ? body.harvestedOn : "";
  if (!validDateOnly(harvestedOn) || Date.parse(`${harvestedOn}T00:00:00Z`) > Date.now()) return res.status(400).json({ error: "Enter a valid harvest date that is not in the future" });
  const qualityGrade = typeof body.qualityGrade === "string" ? body.qualityGrade.trim().slice(0, 80) : "";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "";
  if (!qualityGrade && moisturePercent === null && rejectedKg === null && !notes) return res.status(400).json({ error: "Enter at least one quality detail: grade, moisture, rejected quantity, or notes" });
  let saved;
  await updateStore((data) => {
    const records = data.harvestFeedback || [];
    const existing = records.find((item) => item.userId === req.user.id && item.fieldId === field.id && item.season === season);
    saved = { id: existing?.id || crypto.randomUUID(), userId: req.user.id, fieldId: field.id, season, harvestedQuantityKg, qualityGrade, moisturePercent, rejectedKg, harvestedOn, notes, updatedAt: new Date().toISOString() };
    return { ...data, harvestFeedback: existing ? records.map((item) => item.id === existing.id ? saved : item) : [saved, ...records] };
  });
  res.json(harvestFeedbackSummary(field, saved, { ...store, profitabilityPlans: store.profitabilityPlans || [] }));
});

app.get("/api/fields/:fieldId/post-harvest", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const season = Number(req.query.season);
  const plans = (store.postHarvestPlans || []).filter((item) => item.fieldId === field.id && item.userId === req.user.id && (!Number.isInteger(season) || item.season === season));
  res.json(plans.sort((a, b) => b.season - a.season).map((plan) => {
    const quantityForCapacity = plan.harvestedQuantityKg ?? plan.expectedQuantityKg;
    return { ...plan, field: { id: field.id, name: field.name, crop: field.crop, area: field.area }, readiness: { quantityRecorded: quantityForCapacity !== null, storageSelected: plan.storageType !== "Not selected", capacityKnown: plan.storageCapacityKg !== null, capacityShortfall: plan.storageCapacityKg !== null && quantityForCapacity !== null && quantityForCapacity > plan.storageCapacityKg, moistureChecked: plan.moistureChecked, transportPlanned: plan.transportMethod !== "Not planned" && Boolean(plan.pickupDate) } };
  }));
});

app.put("/api/fields/:fieldId/post-harvest", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const body = req.body || {};
  const season = Number(body.season);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) return res.status(400).json({ error: "Season must be a year between 2000 and 2100" });
  const parseQuantity = (value, label) => {
    if (value === "" || value === null || value === undefined) return null;
    if (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1_000_000_000) throw new Error(`${label} must be a valid non-negative number`);
    return Number(value);
  };
  const parseDate = (value, label, futureAllowed) => {
    if (!value) return null;
    if (!validDateOnly(value, true)) throw new Error(`${label} must be a valid date`);
    if (!futureAllowed && Date.parse(`${value}T00:00:00Z`) > Date.now()) throw new Error(`${label} cannot be in the future`);
    return value;
  };
  const storageOptions = ["Not selected", "Dry on-farm store", "Warehouse", "Cold storage", "Other"];
  const riskOptions = ["Not assessed", "Low", "Medium", "High"];
  const transportOptions = ["Not planned", "Tractor/trolley", "Truck", "Other"];
  let expectedQuantityKg, harvestedQuantityKg, storageCapacityKg, plannedHarvestDate, actualHarvestDate, pickupDate;
  try {
    expectedQuantityKg = parseQuantity(body.expectedQuantityKg, "Expected quantity");
    harvestedQuantityKg = parseQuantity(body.harvestedQuantityKg, "Harvested quantity");
    storageCapacityKg = parseQuantity(body.storageCapacityKg, "Storage capacity");
    plannedHarvestDate = parseDate(body.plannedHarvestDate, "Planned harvest date", true);
    actualHarvestDate = parseDate(body.actualHarvestDate, "Actual harvest date", false);
    pickupDate = parseDate(body.pickupDate, "Transport pickup date", true);
  } catch (error) { return res.status(400).json({ error: error.message }); }
  const storageType = storageOptions.includes(body.storageType) ? body.storageType : "Not selected";
  const spoilageRisk = riskOptions.includes(body.spoilageRisk) ? body.spoilageRisk : "Not assessed";
  const transportMethod = transportOptions.includes(body.transportMethod) ? body.transportMethod : "Not planned";
  const destination = typeof body.destination === "string" ? body.destination.trim().slice(0, 120) : "";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "";
  if (!plannedHarvestDate && !actualHarvestDate && expectedQuantityKg === null && harvestedQuantityKg === null && storageType === "Not selected" && transportMethod === "Not planned" && !notes) return res.status(400).json({ error: "Add a harvest date, quantity, storage, transport, or planning note before saving" });
  let saved;
  await updateStore((data) => {
    const all = data.postHarvestPlans || [];
    const existing = all.find((item) => item.userId === req.user.id && item.fieldId === field.id && item.season === season);
    saved = { id: existing?.id || crypto.randomUUID(), userId: req.user.id, fieldId: field.id, season, plannedHarvestDate, actualHarvestDate, expectedQuantityKg, harvestedQuantityKg, storageType, storageCapacityKg, moistureChecked: body.moistureChecked === true, spoilageRisk, transportMethod, pickupDate, destination, notes, updatedAt: new Date().toISOString() };
    return { ...data, postHarvestPlans: existing ? all.map((item) => item.id === existing.id ? saved : item) : [saved, ...all] };
  });
  const quantityForCapacity = harvestedQuantityKg ?? expectedQuantityKg;
  res.json({ ...saved, field: { id: field.id, name: field.name, crop: field.crop, area: field.area }, readiness: { quantityRecorded: quantityForCapacity !== null, storageSelected: storageType !== "Not selected", capacityKnown: storageCapacityKg !== null, capacityShortfall: storageCapacityKg !== null && quantityForCapacity !== null && quantityForCapacity > storageCapacityKg, moistureChecked: saved.moistureChecked, transportPlanned: transportMethod !== "Not planned" && Boolean(pickupDate) } });
});

const traceabilityFields = ["crop", "season", "harvestDate", "quantityKg", "grade", "cropHistory", "inputRecords"];
function publicTraceabilityLot(lot) {
  const visible = {};
  for (const key of traceabilityFields) if (lot.sharedFields?.[key]) visible[key] = lot.details[key];
  return { lotCode: lot.lotCode, recordedAt: lot.createdAt, verified: false, provenance: "Farmer-entered information; not independently verified", details: visible };
}

app.get("/api/traceability/lots", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json((store.traceabilityLots || []).filter((lot) => lot.userId === req.user.id).map((lot) => ({ ...lot, publicPath: `/traceability/${lot.publicId}` })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.post("/api/traceability/lots", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.body?.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const season = Number(req.body?.season);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) return res.status(400).json({ error: "Season must be a year between 2000 and 2100" });
  const harvestDate = req.body?.harvestDate;
  if (!validDateOnly(harvestDate) || Date.parse(`${harvestDate}T00:00:00Z`) > Date.now()) return res.status(400).json({ error: "Enter a valid harvest date that is not in the future" });
  const quantityKg = Number(req.body?.quantityKg);
  if (!Number.isFinite(quantityKg) || quantityKg <= 0 || quantityKg > 1_000_000_000) return res.status(400).json({ error: "Harvest quantity must be a positive value in kilograms" });
  const grade = typeof req.body?.grade === "string" ? req.body.grade.trim().slice(0, 80) : "";
  const cropHistory = typeof req.body?.cropHistory === "string" ? req.body.cropHistory.trim().slice(0, 500) : "";
  const inputRecords = typeof req.body?.inputRecords === "string" ? req.body.inputRecords.trim().slice(0, 500) : "";
  const lotName = typeof req.body?.lotName === "string" ? req.body.lotName.trim().slice(0, 80) : "";
  const requestedShares = req.body?.sharedFields || {};
  const sharedFields = Object.fromEntries(traceabilityFields.map((key) => [key, requestedShares[key] === true]));
  const lot = { id: crypto.randomUUID(), publicId: randomBytes(24).toString("hex"), lotCode: `LOT-${randomBytes(6).toString("hex").toUpperCase()}`, userId: req.user.id, fieldId: field.id, lotName, active: true, sharedFields, details: { crop: field.crop, season, harvestDate, quantityKg, grade, cropHistory, inputRecords }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, traceabilityLots: [lot, ...(data.traceabilityLots || [])] }));
  res.status(201).json({ ...lot, publicPath: `/traceability/${lot.publicId}` });
});

app.patch("/api/traceability/lots/:lotId", requireAuth, async (req, res) => {
  const store = await readStore();
  const lot = (store.traceabilityLots || []).find((item) => item.id === req.params.lotId && item.userId === req.user.id);
  if (!lot) return res.status(404).json({ error: "Traceability lot not found" });
  let updated = lot;
  if (req.body?.sharedFields !== undefined) {
    if (!req.body.sharedFields || typeof req.body.sharedFields !== "object" || Array.isArray(req.body.sharedFields)) return res.status(400).json({ error: "Shared fields must be an object of consent choices" });
    updated = { ...updated, sharedFields: Object.fromEntries(traceabilityFields.map((key) => [key, req.body.sharedFields[key] === true])) };
  }
  if (typeof req.body?.active === "boolean") updated = { ...updated, active: req.body.active };
  updated = { ...updated, updatedAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, traceabilityLots: (data.traceabilityLots || []).map((item) => item.id === lot.id ? updated : item) }));
  res.json({ ...updated, publicPath: `/traceability/${updated.publicId}` });
});

app.get("/api/traceability/lots/:publicId", async (req, res) => {
  const store = await readStore();
  const lot = (store.traceabilityLots || []).find((item) => item.publicId === req.params.publicId && item.active);
  if (!lot) return res.status(404).json({ error: "This harvest lot link is unavailable or has been revoked" });
  res.json(publicTraceabilityLot(lot));
});

app.post("/api/fields", requireAuth, async (req, res) => {
  const { area, crop, stage = "Planning", sowingDate = "" } = req.body || {};
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const clientMutationId = req.body?.clientMutationId;
  if (!name || name.length > 100 || !Number.isFinite(Number(area)) || Number(area) <= 0) return res.status(400).json({ error: "Field name (up to 100 characters) and a positive area are required" });
  if (clientMutationId !== undefined && (typeof clientMutationId !== "string" || !/^[0-9a-f-]{36}$/i.test(clientMutationId))) return res.status(400).json({ error: "Field creation mutation ID must be a UUID" });
  const parseCoordinate = (value, min, max) => value === undefined || value === null || value === "" ? null : Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max ? Number(value) : NaN;
  let latitude = parseCoordinate(req.body?.latitude, -90, 90);
  let longitude = parseCoordinate(req.body?.longitude, -180, 180);
  if (Number.isNaN(latitude) || Number.isNaN(longitude) || ((latitude === null) !== (longitude === null))) return res.status(400).json({ error: "Provide a valid latitude and longitude pair" });
  let boundaryPoints = [];
  if (req.body?.boundaryPoints !== undefined) {
    if (!Array.isArray(req.body.boundaryPoints) || (req.body.boundaryPoints.length !== 0 && (req.body.boundaryPoints.length < 3 || req.body.boundaryPoints.length > 50))) return res.status(400).json({ error: "A field boundary must contain 3 to 50 coordinate points" });
    boundaryPoints = req.body.boundaryPoints.map((point) => ({ latitude: parseCoordinate(point?.latitude, -90, 90), longitude: parseCoordinate(point?.longitude, -180, 180) }));
    if (boundaryPoints.some((point) => !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude))) return res.status(400).json({ error: "Every boundary point must have a valid latitude and longitude" });
    if (boundaryPoints.length && new Set(boundaryPoints.map((point) => `${point.latitude},${point.longitude}`)).size < 3) return res.status(400).json({ error: "A field boundary must have at least 3 distinct points" });
    if (boundaryPoints.length && latitude === null) {
      latitude = boundaryPoints.reduce((total, point) => total + point.latitude, 0) / boundaryPoints.length;
      longitude = boundaryPoints.reduce((total, point) => total + point.longitude, 0) / boundaryPoints.length;
    }
  }
  if (sowingDate && !validDateOnly(sowingDate)) return res.status(400).json({ error: "Sowing date must be a valid date that is not in the future" });
  const newField = { id: crypto.randomUUID(), userId: req.user.id, ...(clientMutationId ? { clientMutationId } : {}), name, area: Number(area), crop: crop || "Not selected", stage, sowingDate: sowingDate || null, latitude, longitude, boundaryPoints, revision: 0, createdAt: new Date().toISOString() };
  let field;
  let created = false;
  await updateStore((data) => {
    const existing = clientMutationId ? (data.fields || []).find((item) => item.userId === req.user.id && item.clientMutationId === clientMutationId) : null;
    if (existing) { field = existing; return data; }
    field = newField;
    created = true;
    return { ...data, fields: [field, ...(data.fields || [])] };
  });
  res.status(created ? 201 : 200).json(field);
});

app.get("/api/fields/:fieldId/soil-tests", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const results = (store.soilTests || []).filter((item) => item.fieldId === field.id && item.userId === req.user.id).sort((a, b) => a.sampledOn.localeCompare(b.sampledOn));
  res.json(results);
});

function createSoilTestRecord(input, field, userId) {
  const { nitrogen, phosphorus, potassium, ph, organicMatter, sampledOn } = input || {};
  const numeric = { nitrogen, phosphorus, potassium, ph };
  if (Object.entries(numeric).some(([, value]) => value === undefined || value === null || value === "" || !Number.isFinite(Number(value)))) throw new Error("Enter numeric N, P, K, and pH lab results");
  if ([nitrogen, phosphorus, potassium].some((value) => Number(value) < 0 || Number(value) > 10000) || Number(ph) < 0 || Number(ph) > 14) throw new Error("NPK values must be 0–10000 mg/kg and pH must be 0–14");
  if (organicMatter !== undefined && organicMatter !== "" && (!Number.isFinite(Number(organicMatter)) || Number(organicMatter) < 0 || Number(organicMatter) > 100)) throw new Error("Organic matter must be between 0 and 100%");
  if (typeof sampledOn !== "string" || !validDateOnly(sampledOn)) throw new Error("Enter a valid sample date that is not in the future");
  const labName = typeof input?.labName === "string" ? input.labName.trim().slice(0, 120) : "";
  return {
    id: crypto.randomUUID(), userId, fieldId: field.id,
    nitrogen: Number(nitrogen), phosphorus: Number(phosphorus), potassium: Number(potassium), ph: Number(ph),
    ...(organicMatter !== undefined && organicMatter !== "" ? { organicMatter: Number(organicMatter) } : {}),
    sampledOn, labName, createdAt: new Date().toISOString()
  };
}

function soilTestSignature(test) {
  return JSON.stringify([test.sampledOn, (test.labName || "").trim().toLowerCase(), test.nitrogen, test.phosphorus, test.potassium, test.ph, test.organicMatter ?? null]);
}

app.post("/api/fields/:fieldId/soil-tests", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  let result;
  try { result = createSoilTestRecord(req.body, field, req.user.id); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  await updateStore((data) => ({ ...data, soilTests: [result, ...(data.soilTests || [])] }));
  res.status(201).json(result);
});

app.post("/api/fields/:fieldId/soil-tests/import", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const rows = req.body?.records;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) return res.status(400).json({ error: "Import between 1 and 100 CSV rows at a time" });
  const prepared = [];
  for (const [index, row] of rows.entries()) {
    try { prepared.push(createSoilTestRecord(row, field, req.user.id)); }
    catch (error) { return res.status(400).json({ error: `CSV row ${index + 2}: ${error.message}` }); }
  }
  const known = new Set((store.soilTests || []).filter((test) => test.userId === req.user.id && test.fieldId === field.id).map(soilTestSignature));
  const created = [];
  let duplicatesSkipped = 0;
  for (const test of prepared) {
    const signature = soilTestSignature(test);
    if (known.has(signature)) { duplicatesSkipped += 1; continue; }
    known.add(signature); created.push(test);
  }
  if (created.length) await updateStore((data) => ({ ...data, soilTests: [...created, ...(data.soilTests || [])] }));
  res.status(201).json({ imported: created.length, duplicatesSkipped, tests: created });
});

app.get("/api/fields/:fieldId/calendar", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  if (!field.sowingDate || !validDateOnly(field.sowingDate, true)) return res.status(400).json({ error: "Add a valid sowing date to this field to create its crop calendar" });

  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const sowingUtc = Date.parse(`${field.sowingDate}T00:00:00Z`);
  const daysAfterSowing = Math.max(0, Math.floor((todayUtc - sowingUtc) / 86400000));
  const weather = await fetchWeatherForecast(field.latitude ?? 26.8467, field.longitude ?? 80.9462);
  const forecastDays = (weather.daily?.time || []).map((date, index) => ({ date, rainfallMm: number(weather.daily?.precipitation_sum?.[index], 0) }));
  const stageActions = {
    Planning: [{ offset: 0, type: "Sowing", title: "Review seed, field preparation, and sowing readiness" }, { offset: 4, type: "Sowing", title: "Confirm sowing date and record seed details" }],
    Sowing: [{ offset: 0, type: "Sowing", title: "Check planting depth and record the sown area" }, { offset: 4, type: "Irrigation", title: "Check emergence and root-zone moisture" }],
    Vegetative: [{ offset: 0, type: "Irrigation", title: "Check root-zone moisture in the field" }, { offset: 3, type: "General", title: "Scout for weeds and early pest signs" }, { offset: 6, type: "Fertilizer", title: "Review crop growth and planned nutrient application" }],
    Flowering: [{ offset: 0, type: "General", title: "Inspect flowering and scout for crop stress" }, { offset: 3, type: "Irrigation", title: "Check root-zone moisture and water availability" }, { offset: 6, type: "Spray", title: "Scout for pests before considering any treatment" }],
    "Harvest ready": [{ offset: 0, type: "Harvest", title: "Check crop maturity and harvest conditions" }, { offset: 3, type: "Harvest", title: "Prepare storage and transport arrangements" }, { offset: 6, type: "Harvest", title: "Record harvest quantity and quality" }]
  };
  const actions = stageActions[field.stage] || stageActions.Vegetative;
  const calendar = actions.map((action) => {
    const originalDate = new Date(todayUtc + action.offset * 86400000).toISOString().slice(0, 10);
    const scheduledRain = forecastDays.find((day) => day.date === originalDate)?.rainfallMm ?? 0;
    const weatherChange = action.type === "Spray" && scheduledRain >= 10
      ? forecastDays.find((day) => day.date > originalDate && day.rainfallMm < 10)
      : null;
    const date = weatherChange?.date || originalDate;
    const weatherNote = weatherChange
      ? `Rain of about ${scheduledRain} mm is forecast for the original date. Review moving this spray check to ${date}, the next forecast day below 10 mm rain.`
      : scheduledRain >= 10 && ["Irrigation", "Spray"].includes(action.type)
        ? `About ${scheduledRain} mm rain is forecast for this date; review soil moisture or choose a dry work window before acting.`
        : "Review the field before acting; this is a suggested check, not an automatic instruction.";
    return { ...action, date, originalDate, forecastRainfallMm: scheduledRain, weatherChange: weatherChange ? { reason: "Rain is forecast on the original spray date; a lower-rainfall forecast window is available.", fromDate: originalDate, toDate: date, rainfallMm: scheduledRain } : null, weatherNote };
  });
  res.json({
    field: { id: field.id, name: field.name, crop: field.crop, stage: field.stage, sowingDate: field.sowingDate, area: field.area },
    daysAfterSowing,
    forecast: { source: weather.source, live: weather.live, rainfallMm: forecastDays[0]?.rainfallMm ?? number(weather.current?.precipitation, 0), dailyRainfall: forecastDays },
    calendar,
    limitation: "Demo crop-stage schedule. Timing is not locally calibrated and should be reviewed against crop variety, local extension guidance, field observations, and weather. Calendar suggestions do not change saved tasks automatically."
  });
});

app.get("/api/fields/:fieldId/weather-alerts", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const hasLocation = field.latitude !== null && field.latitude !== undefined && field.longitude !== null && field.longitude !== undefined && Number.isFinite(Number(field.latitude)) && Number.isFinite(Number(field.longitude));
  if (!hasLocation) return res.status(400).json({ error: "Add GPS coordinates to this field for location-specific weather alerts" });
  const weather = await fetchWeatherForecast(Number(field.latitude), Number(field.longitude));
  const daily = weather.daily || {};
  const alerts = [];
  const days = (daily.time || []).map((date, index) => ({
    date,
    maxTemp: number(daily.temperature_2m_max?.[index], NaN),
    minTemp: number(daily.temperature_2m_min?.[index], NaN),
    rain: number(daily.precipitation_sum?.[index], 0),
    wind: number(daily.wind_speed_10m_max?.[index], 0)
  }));
  for (const day of days) {
    const add = (hazard, detail) => alerts.push({ id: `${field.id}-${day.date}-${hazard}`, date: day.date, hazard, level: "Watch", detail });
    if (day.maxTemp >= 40) add("Extreme heat", `Forecast high is ${day.maxTemp}°C. Check crop water stress early and follow locally approved heat precautions.`);
    if (day.minTemp <= 2) add("Possible frost", `Forecast low is ${day.minTemp}°C. Check local frost guidance and protect sensitive crops where appropriate.`);
    if (day.rain >= 50) add("Heavy rain", `${day.rain} mm of rain is forecast. Review field drainage and reassess irrigation after rainfall.`);
    if (day.wind >= 40) add("Strong wind", `Wind may reach ${day.wind} km/h. Review field work and avoid spraying in unsuitable wind conditions.`);
  }
  let dryStart = -1;
  for (let index = 0; index <= days.length; index += 1) {
    if (index < days.length && days[index].rain < 1) {
      if (dryStart < 0) dryStart = index;
      continue;
    }
    if (dryStart >= 0 && index - dryStart >= 5) alerts.push({
      id: `${field.id}-${days[dryStart].date}-dry-spell`,
      date: days[dryStart].date,
      hazard: "Extended dry spell",
      level: "Watch",
      detail: `The forecast shows ${index - dryStart} consecutive days with under 1 mm rain per day. Monitor root-zone moisture and review the crop-aware water plan.`
    });
    dryStart = -1;
  }
  let notificationsCreated = 0;
  if (weather.live && alerts.length) {
    const existingKeys = new Set((store.notifications || []).filter((item) => item.userId === req.user.id).map((item) => item.sourceWeatherKey).filter(Boolean));
    const created = alerts.filter((alert) => !existingKeys.has(`${field.id}:${alert.date}:${alert.hazard}`)).map((alert) => {
      const sourceWeatherKey = `${field.id}:${alert.date}:${alert.hazard}`;
      return { id: crypto.randomUUID(), userId: req.user.id, sourceWeatherKey, expiresAt: new Date(Date.parse(`${alert.date}T23:59:59Z`) + 86400000).toISOString(), level: "Warning", title: `${alert.hazard} watch · ${field.name}`, detail: `${alert.date}: ${alert.detail} Forecast threshold watch, not an official warning.`, read: false, createdAt: new Date().toISOString() };
    });
    notificationsCreated = created.length;
    if (created.length) await updateStore((data) => ({ ...data, notifications: [...created, ...(data.notifications || [])] }));
  }
  res.json({ field: { id: field.id, name: field.name, crop: field.crop }, source: weather.source, live: weather.live, alerts, notificationsCreated, thresholds: { heatC: 40, frostC: 2, heavyRainMmPerDay: 50, windKmh: 40, drySpellDays: 5 }, limitation: "Thresholds are illustrative watches, not official warnings. Forecasts can change; confirm conditions with local authorities and field observations." });
});

const collaborationSections = ["fieldProfile", "soilTests", "sensorReadings", "postHarvestPlans", "profitabilityPlans", "tasks"];
const collaborationAuditRecord = (collaboration, actorId, action, details = {}) => ({ id: crypto.randomUUID(), collaborationId: collaboration.id, actorId, action, details, createdAt: new Date().toISOString() });

app.post("/api/collaborations", requireAuth, async (req, res) => {
  if (req.user.role !== "farmer") return res.status(403).json({ error: "Only a farmer can invite a field advisor" });
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid advisor email address" });
  const fieldIds = Array.isArray(req.body?.fieldIds) ? [...new Set(req.body.fieldIds)] : [];
  const sections = Array.isArray(req.body?.sections) ? [...new Set(req.body.sections)] : [];
  const store = await readStore();
  const farmer = store.users.find((item) => item.id === req.user.id);
  if (farmer?.email === email) return res.status(400).json({ error: "You cannot invite your own account" });
  const ownedFields = (store.fields || []).filter((field) => field.userId === req.user.id && fieldIds.includes(field.id));
  if (!fieldIds.length || fieldIds.length > 20 || ownedFields.length !== fieldIds.length) return res.status(400).json({ error: "Select 1 to 20 fields that belong to your account" });
  if (!sections.length || sections.some((section) => !collaborationSections.includes(section))) return res.status(400).json({ error: "Choose at least one valid data section to share" });
  const now = Date.now();
  const existing = (store.collaborations || []).find((item) => item.farmerId === req.user.id && item.invitedEmail === email && item.status !== "revoked" && (item.status !== "pending" || Date.parse(item.expiresAt) > now));
  if (existing) return res.status(409).json({ error: "An active or pending invite already exists for this advisor email" });
  const fieldRefs = ownedFields.map((field) => ({ ref: randomBytes(12).toString("hex"), fieldId: field.id }));
  const invitation = { id: crypto.randomUUID(), inviteCode: randomBytes(32).toString("hex"), farmerId: req.user.id, invitedEmail: email, fieldIds, fieldRefs, sections, status: "pending", expiresAt: new Date(now + 14 * 86400000).toISOString(), createdAt: new Date().toISOString(), advisorId: null };
  const audit = collaborationAuditRecord(invitation, req.user.id, "invite_created", { fieldIds, sections });
  await updateStore((data) => ({ ...data, collaborations: [invitation, ...(data.collaborations || [])], collaborationAudit: [audit, ...(data.collaborationAudit || [])].slice(0, 10000) }));
  res.status(201).json({ ...invitation, fieldNames: ownedFields.map((field) => field.name), invitePath: `/advisor-invite/${invitation.inviteCode}` });
});

app.get("/api/collaborations", requireAuth, async (req, res) => {
  const store = await readStore();
  const fields = store.fields || [];
  const users = store.users || [];
  const records = (store.collaborations || []).filter((item) => item.farmerId === req.user.id).map((item) => ({ ...item, status: item.status === "pending" && Date.parse(item.expiresAt) <= Date.now() ? "expired" : item.status, advisorName: users.find((user) => user.id === item.advisorId)?.name || null, fieldNames: fields.filter((field) => item.fieldIds.includes(field.id)).map((field) => field.name), followUps: (store.farmTasks || []).filter((task) => task.collaborationId === item.id) }));
  res.json(records);
});

app.get("/api/collaborations/:collaborationId/audit", requireAuth, async (req, res) => {
  const store = await readStore();
  const collaboration = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && (item.farmerId === req.user.id || (item.advisorId === req.user.id && item.status === "accepted")));
  if (!collaboration) return res.status(404).json({ error: "Collaboration not found" });
  const users = store.users || [];
  const fields = store.fields || [];
  const entries = (store.collaborationAudit || []).filter((item) => item.collaborationId === collaboration.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 100).map((item) => ({
    id: item.id,
    action: item.action,
    actorName: users.find((user) => user.id === item.actorId)?.name || (item.actorId === collaboration.farmerId ? "Farmer" : "Advisor"),
    fieldNames: (item.details?.fieldIds || []).map((fieldId) => fields.find((field) => field.id === fieldId)?.name || "Removed field"),
    sections: item.details?.sections || [],
    createdAt: item.createdAt
  }));
  res.json(entries);
});

app.get("/api/advisor/collaborations", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json((store.collaborations || []).filter((item) => item.advisorId === req.user.id && item.status === "accepted").map((item) => ({ id: item.id, sections: item.sections, fields: (item.fieldRefs || []).map((entry, index) => ({ id: entry.ref, name: item.sections.includes("fieldProfile") ? (store.fields || []).find((field) => field.id === entry.fieldId)?.name || "Shared field" : `Shared field ${index + 1}` })), acceptedAt: item.acceptedAt })));
});

app.post("/api/collaborations/invites/:inviteCode/accept", requireAuth, async (req, res) => {
  const store = await readStore();
  const invite = (store.collaborations || []).find((item) => item.inviteCode === req.params.inviteCode);
  const user = (store.users || []).find((item) => item.id === req.user.id);
  if (!invite || invite.status !== "pending") return res.status(404).json({ error: "Invite is unavailable or already used" });
  if (Date.parse(invite.expiresAt) <= Date.now()) return res.status(410).json({ error: "This invite has expired; ask the farmer to send a new one" });
  if (!user || user.email.toLowerCase() !== invite.invitedEmail || user.id === invite.farmerId) return res.status(403).json({ error: "Sign in with the invited email address to accept this invite" });
  const acceptedAt = new Date().toISOString();
  const updated = { ...invite, status: "accepted", advisorId: user.id, acceptedAt };
  const audit = collaborationAuditRecord(updated, user.id, "invite_accepted");
  await updateStore((data) => ({ ...data, collaborations: (data.collaborations || []).map((item) => item.id === invite.id ? updated : item), collaborationAudit: [audit, ...(data.collaborationAudit || [])].slice(0, 10000) }));
  res.json({ id: updated.id, status: updated.status, sections: updated.sections });
});

app.get("/api/advisor/collaborations/:collaborationId/shared-data", requireAuth, async (req, res) => {
  const store = await readStore();
  const collaboration = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && item.advisorId === req.user.id && item.status === "accepted");
  if (!collaboration) return res.status(404).json({ error: "Active advisor access not found" });
  const fields = (store.fields || []).filter((field) => field.userId === collaboration.farmerId && collaboration.fieldIds.includes(field.id));
  const fieldIds = fields.map((field) => field.id);
  const refFor = (fieldId) => (collaboration.fieldRefs || []).find((entry) => entry.fieldId === fieldId)?.ref || null;
  const scopedRows = (rows) => rows.map(({ userId, fieldId, sensorId, createdBy, collaborationId, ...row }) => ({ ...row, ...(fieldId && refFor(fieldId) ? { fieldRef: refFor(fieldId) } : {}) }));
  const data = {};
  if (collaboration.sections.includes("fieldProfile")) data.fields = fields.map(({ id, name, area, crop, stage, sowingDate }) => ({ fieldRef: refFor(id), name, area, crop, stage, sowingDate }));
  if (collaboration.sections.includes("soilTests")) data.soilTests = scopedRows((store.soilTests || []).filter((item) => item.userId === collaboration.farmerId && fieldIds.includes(item.fieldId)));
  if (collaboration.sections.includes("sensorReadings")) {
    const sensors = (store.sensors || []).filter((item) => item.userId === collaboration.farmerId && fieldIds.includes(item.fieldId));
    const fieldRefBySensorId = Object.fromEntries(sensors.map((item) => [item.id, refFor(item.fieldId)]));
    data.sensorReadings = (store.sensorReadings || []).filter((item) => Object.hasOwn(fieldRefBySensorId, item.sensorId)).slice(0, 100).map(({ sensorId, ...reading }) => ({ ...reading, fieldRef: fieldRefBySensorId[sensorId] }));
  }
  if (collaboration.sections.includes("postHarvestPlans")) data.postHarvestPlans = scopedRows((store.postHarvestPlans || []).filter((item) => item.userId === collaboration.farmerId && fieldIds.includes(item.fieldId)));
  if (collaboration.sections.includes("profitabilityPlans")) data.profitabilityPlans = scopedRows((store.profitabilityPlans || []).filter((item) => item.userId === collaboration.farmerId && fieldIds.includes(item.fieldId)));
  if (collaboration.sections.includes("tasks")) data.tasks = scopedRows((store.farmTasks || []).filter((item) => item.userId === collaboration.farmerId && fieldIds.includes(item.fieldId)));
  const advisorFields = (collaboration.fieldRefs || []).map((entry, index) => ({ id: entry.ref, name: collaboration.sections.includes("fieldProfile") ? fields.find((field) => field.id === entry.fieldId)?.name || "Shared field" : `Shared field ${index + 1}` }));
  res.json({ collaborationId: collaboration.id, fields: advisorFields, data });
});

app.get("/api/collaborations/:collaborationId/notes", requireAuth, async (req, res) => {
  const store = await readStore();
  const collaboration = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && (item.farmerId === req.user.id || (item.advisorId === req.user.id && item.status === "accepted")));
  if (!collaboration) return res.status(404).json({ error: "Collaboration not found" });
  const notes = (store.collaborationNotes || []).filter((item) => item.collaborationId === collaboration.id).map((item) => {
    const field = (store.fields || []).find((entry) => entry.id === item.fieldId);
    return item.advisorId === req.user.id ? { ...item, fieldRef: (collaboration.fieldRefs || []).find((entry) => entry.fieldId === item.fieldId)?.ref || null, fieldId: undefined } : { ...item, fieldName: field?.name || null };
  });
  res.json(notes);
});

app.post("/api/collaborations/:collaborationId/notes", requireAuth, async (req, res) => {
  const store = await readStore();
  const collaboration = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && item.advisorId === req.user.id && item.status === "accepted");
  if (!collaboration) return res.status(404).json({ error: "Active advisor access not found" });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const fieldRef = req.body?.fieldRef || null;
  const fieldId = fieldRef ? (collaboration.fieldRefs || []).find((entry) => entry.ref === fieldRef)?.fieldId : null;
  if (text.length < 3 || text.length > 1500) return res.status(400).json({ error: "Advisor note must contain 3 to 1500 characters" });
  if (fieldRef && !fieldId) return res.status(403).json({ error: "That field is outside the shared access scope" });
  const note = { id: crypto.randomUUID(), collaborationId: collaboration.id, advisorId: req.user.id, fieldId, text, createdAt: new Date().toISOString() };
  const audit = collaborationAuditRecord(collaboration, req.user.id, "note_shared", { fieldIds: fieldId ? [fieldId] : [] });
  await updateStore((data) => ({ ...data, collaborationNotes: [note, ...(data.collaborationNotes || [])], collaborationAudit: [audit, ...(data.collaborationAudit || [])].slice(0, 10000) }));
  res.status(201).json({ ...note, fieldRef, fieldId: undefined });
});

app.post("/api/collaborations/:collaborationId/tasks", requireAuth, async (req, res) => {
  const store = await readStore();
  const collaboration = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && item.advisorId === req.user.id && item.status === "accepted");
  if (!collaboration) return res.status(404).json({ error: "Active advisor access not found" });
  if (!collaboration.sections.includes("tasks")) return res.status(403).json({ error: "The farmer did not share the field-tasks section" });
  const fieldId = (collaboration.fieldRefs || []).find((item) => item.ref === req.body?.fieldRef)?.fieldId;
  const field = (store.fields || []).find((item) => item.userId === collaboration.farmerId && collaboration.fieldIds.includes(item.id) && item.id === fieldId);
  if (!field) return res.status(403).json({ error: "Choose a field included in the shared access" });
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const type = req.body?.type || "Harvest";
  const due = req.body?.due || "";
  if (!title || title.length > 120) return res.status(400).json({ error: "Follow-up title must contain 1 to 120 characters" });
  if (!["Irrigation", "Fertilizer", "Spray", "Sowing", "Harvest"].includes(type)) return res.status(400).json({ error: "Choose a valid follow-up type" });
  if (due && !validDateOnly(due, true)) return res.status(400).json({ error: "Enter a valid follow-up due date" });
  const task = { id: crypto.randomUUID(), userId: collaboration.farmerId, createdBy: req.user.id, collaborationId: collaboration.id, fieldId: field.id, field: field.name, title, type, due, done: false, createdAt: new Date().toISOString() };
  const audit = collaborationAuditRecord(collaboration, req.user.id, "follow_up_created", { fieldIds: [field.id] });
  await updateStore((data) => ({ ...data, farmTasks: [task, ...(data.farmTasks || [])], collaborationAudit: [audit, ...(data.collaborationAudit || [])].slice(0, 10000) }));
  res.status(201).json(task);
});

app.delete("/api/collaborations/:collaborationId", requireAuth, async (req, res) => {
  let revoked = false;
  let audit;
  await updateStore((data) => ({ ...data, collaborations: (data.collaborations || []).map((item) => {
    if (item.id !== req.params.collaborationId || item.farmerId !== req.user.id || item.status === "revoked") return item;
    revoked = true; const updated = { ...item, status: "revoked", revokedAt: new Date().toISOString() }; audit = collaborationAuditRecord(updated, req.user.id, "access_revoked"); return updated;
  }), collaborationAudit: audit ? [audit, ...(data.collaborationAudit || [])].slice(0, 10000) : data.collaborationAudit || [] }));
  if (!revoked) return res.status(404).json({ error: "Active collaboration not found" });
  res.status(204).end();
});

app.post("/api/collaborations/:collaborationId/renew", requireAuth, async (req, res) => {
  const store = await readStore();
  const invitation = (store.collaborations || []).find((item) => item.id === req.params.collaborationId && item.farmerId === req.user.id);
  if (!invitation) return res.status(404).json({ error: "Invitation not found" });
  if (invitation.status !== "pending" || Date.parse(invitation.expiresAt) > Date.now()) return res.status(409).json({ error: "Only an expired pending invitation can be renewed" });
  const ownedFields = (store.fields || []).filter((field) => field.userId === req.user.id && invitation.fieldIds.includes(field.id));
  if (!ownedFields.length) return res.status(409).json({ error: "The invitation has no remaining fields owned by your account" });
  const now = Date.now();
  const renewed = {
    ...invitation,
    inviteCode: randomBytes(32).toString("hex"),
    fieldIds: ownedFields.map((field) => field.id),
    fieldRefs: ownedFields.map((field) => ({ ref: randomBytes(12).toString("hex"), fieldId: field.id })),
    advisorId: null,
    expiresAt: new Date(now + 14 * 86400000).toISOString(),
    renewedAt: new Date(now).toISOString()
  };
  const audit = collaborationAuditRecord(renewed, req.user.id, "invite_renewed", { fieldIds: renewed.fieldIds, sections: renewed.sections });
  await updateStore((data) => ({
    ...data,
    collaborations: (data.collaborations || []).map((item) => item.id === renewed.id ? renewed : item),
    collaborationAudit: [audit, ...(data.collaborationAudit || [])].slice(0, 10000)
  }));
  res.json({ ...renewed, fieldNames: ownedFields.map((field) => field.name), invitePath: `/advisor-invite/${renewed.inviteCode}` });
});

const taskTypes = ["Irrigation", "Fertilizer", "Spray", "Sowing", "Harvest"];
app.get("/api/farm-tasks", requireAuth, async (req, res) => {
  const store = await readStore(); res.json((store.farmTasks || []).filter((task) => task.userId === req.user.id));
});
app.post("/api/farm-tasks", requireAuth, async (req, res) => {
  const { title, type = "Irrigation", due = "" } = req.body || {};
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const validDue = typeof due === "string" && (!due || (/^\d{4}-\d{2}-\d{2}$/.test(due) && !Number.isNaN(Date.parse(`${due}T00:00:00Z`)) && new Date(`${due}T00:00:00Z`).toISOString().slice(0, 10) === due));
  if (!cleanTitle) return res.status(400).json({ error: "Task title is required" });
  if (cleanTitle.length > 120) return res.status(400).json({ error: "Task title must be 120 characters or fewer" });
  if (!taskTypes.includes(type)) return res.status(400).json({ error: "Choose a valid task type" });
  if (!validDue) return res.status(400).json({ error: "Due date must be a valid calendar date" });
  const clientMutationId = typeof req.body?.clientMutationId === "string" && /^[0-9a-f-]{36}$/i.test(req.body.clientMutationId) ? req.body.clientMutationId : null;
  const existing = clientMutationId ? (await readStore()).farmTasks?.find((item) => item.userId === req.user.id && item.clientMutationId === clientMutationId) : null;
  if (existing) return res.json(existing);
  const task = { id: crypto.randomUUID(), userId: req.user.id, ...(clientMutationId ? { clientMutationId } : {}), title: cleanTitle, type, due, done: false, revision: 0, createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, farmTasks: [task, ...(data.farmTasks || [])] })); res.status(201).json(task);
});
app.patch("/api/farm-tasks/:taskId", requireAuth, async (req, res) => {
  const { baseRevision, ...requestedChanges } = req.body || {};
  const changes = {};
  if (requestedChanges.done !== undefined) {
    if (typeof requestedChanges.done !== "boolean") return res.status(400).json({ error: "Task done status must be true or false" });
    changes.done = requestedChanges.done;
  }
  if (requestedChanges.title !== undefined) {
    const title = typeof requestedChanges.title === "string" ? requestedChanges.title.trim() : "";
    if (!title || title.length > 120) return res.status(400).json({ error: "Task title must contain 1 to 120 characters" });
    changes.title = title;
  }
  if (requestedChanges.type !== undefined) {
    if (!taskTypes.includes(requestedChanges.type)) return res.status(400).json({ error: "Choose a valid task type" });
    changes.type = requestedChanges.type;
  }
  if (requestedChanges.due !== undefined) {
    const due = requestedChanges.due || "";
    if (due && !validDateOnly(due, true)) return res.status(400).json({ error: "Task due date must be a valid calendar date" });
    changes.due = due;
  }
  if (!Object.keys(changes).length) return res.status(400).json({ error: "Provide at least one task change" });
  let changed; let conflictTask; await updateStore((data) => {
    const farmTasks = (data.farmTasks || []).map((task) => {
      if (task.id !== req.params.taskId || task.userId !== req.user.id) return task;
      if (baseRevision !== undefined && Number(baseRevision) !== Number(task.revision || 0)) { conflictTask = task; return task; }
      changed = { ...task, ...changes, revision: Number(task.revision || 0) + 1, updatedAt: new Date().toISOString() };
      return changed;
    });
    const notifications = changed && changes.done === true ? (data.notifications || []).map((item) => item.userId === req.user.id && item.sourceTaskId === req.params.taskId ? { ...item, read: true } : item) : data.notifications || [];
    return { ...data, farmTasks, notifications };
  });
  if (conflictTask) return res.status(409).json({ error: "This task changed on the server. Review both versions before applying your update.", task: conflictTask });
  if (!changed) return res.status(404).json({ error: "Task not found" }); res.json(changed);
});
app.delete("/api/farm-tasks/:taskId", requireAuth, async (req, res) => {
  let removed = false; let conflictTask;
  await updateStore((data) => ({ ...data, farmTasks: (data.farmTasks || []).filter((task) => {
    if (task.id !== req.params.taskId || task.userId !== req.user.id) return true;
    if (req.body?.baseRevision !== undefined && Number(req.body.baseRevision) !== Number(task.revision || 0)) { conflictTask = task; return true; }
    removed = true; return false;
  }) }));
  if (conflictTask) return res.status(409).json({ error: "This task changed on the server. Review it before confirming deletion.", task: conflictTask });
  if (!removed) return res.status(404).json({ error: "Task not found" });
  res.status(204).end();
});

const fieldStages = ["Planning", "Sowing", "Vegetative", "Flowering", "Harvest ready"];
app.patch("/api/fields/:fieldId", requireAuth, async (req, res) => {
  const { baseUpdatedAt, baseRevision, ...changes } = req.body || {};
  const allowedChanges = new Set(["name", "area", "crop", "stage", "sowingDate", "latitude", "longitude", "boundaryPoints"]);
  if (Object.keys(changes).some((key) => !allowedChanges.has(key)) || !Object.keys(changes).length) return res.status(400).json({ error: "Provide valid field details to update" });
  const store = await readStore();
  const original = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!original) return res.status(404).json({ error: "Field not found" });
  if (changes.name !== undefined) {
    changes.name = typeof changes.name === "string" ? changes.name.trim() : "";
    if (!changes.name || changes.name.length > 100) return res.status(400).json({ error: "Field name must contain 1 to 100 characters" });
  }
  if (changes.area !== undefined) {
    if (!Number.isFinite(Number(changes.area)) || Number(changes.area) <= 0) return res.status(400).json({ error: "Field area must be a positive number" });
    changes.area = Number(changes.area);
  }
  if (changes.crop !== undefined) {
    changes.crop = typeof changes.crop === "string" ? changes.crop.trim() : "";
    if (!changes.crop || changes.crop.length > 50) return res.status(400).json({ error: "Crop must contain 1 to 50 characters" });
  }
  if (changes.stage !== undefined && !fieldStages.includes(changes.stage)) return res.status(400).json({ error: "Choose a valid crop stage" });
  if (changes.sowingDate !== undefined) {
    if (changes.sowingDate && !validDateOnly(changes.sowingDate)) return res.status(400).json({ error: "Sowing date must be a valid date that is not in the future" });
    changes.sowingDate = changes.sowingDate || null;
  }
  const parseFieldCoordinate = (value, min, max) => value === undefined || value === null || value === "" ? null : Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max ? Number(value) : NaN;
  if (changes.latitude !== undefined || changes.longitude !== undefined) {
    const latitude = parseFieldCoordinate(changes.latitude === undefined ? original.latitude : changes.latitude, -90, 90);
    const longitude = parseFieldCoordinate(changes.longitude === undefined ? original.longitude : changes.longitude, -180, 180);
    if (Number.isNaN(latitude) || Number.isNaN(longitude) || ((latitude === null) !== (longitude === null))) return res.status(400).json({ error: "Provide a valid latitude and longitude pair" });
    changes.latitude = latitude; changes.longitude = longitude;
  }
  if (changes.boundaryPoints !== undefined) {
    if (!Array.isArray(changes.boundaryPoints) || (changes.boundaryPoints.length !== 0 && (changes.boundaryPoints.length < 3 || changes.boundaryPoints.length > 50))) return res.status(400).json({ error: "A field boundary must contain 3 to 50 coordinate points" });
    const points = changes.boundaryPoints.map((point) => ({ latitude: parseFieldCoordinate(point?.latitude, -90, 90), longitude: parseFieldCoordinate(point?.longitude, -180, 180) }));
    if (points.some((point) => !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude))) return res.status(400).json({ error: "Every boundary point must have a valid latitude and longitude" });
    if (points.length && new Set(points.map((point) => `${point.latitude},${point.longitude}`)).size < 3) return res.status(400).json({ error: "A field boundary must have at least 3 distinct points" });
    changes.boundaryPoints = points;
    const latitude = changes.latitude === undefined ? original.latitude : changes.latitude;
    const longitude = changes.longitude === undefined ? original.longitude : changes.longitude;
    if (points.length && latitude === null && longitude === null) {
      changes.latitude = points.reduce((sum, point) => sum + point.latitude, 0) / points.length;
      changes.longitude = points.reduce((sum, point) => sum + point.longitude, 0) / points.length;
    }
  }
  let changed;
  let conflictField;
  await updateStore((data) => ({ ...data, fields: (data.fields || []).map((field) => {
    if (field.id !== req.params.fieldId || field.userId !== req.user.id) return field;
    if (baseRevision !== undefined ? Number(baseRevision) !== Number(field.revision || 0) : baseUpdatedAt !== undefined && baseUpdatedAt !== (field.updatedAt || field.createdAt)) { conflictField = field; return field; }
    changed = { ...field, ...changes, id: field.id, userId: field.userId, revision: Number(field.revision || 0) + 1, updatedAt: new Date().toISOString() };
    return changed;
  }) }));
  if (conflictField) return res.status(409).json({ error: "This field changed on the server after your edit. Review both versions before syncing.", field: conflictField });
  if (!changed) return res.status(404).json({ error: "Field not found" });
  res.json(changed);
});

app.get("/api/sensors", requireAuth, async (req, res) => {
  const store = await readStore();
  const readings = store.sensorReadings || [];
  const sensors = (store.sensors || []).filter((sensor) => sensor.userId === req.user.id && !sensor.revokedAt).map((sensor) => ({
    id: sensor.id,
    name: sensor.name,
    fieldId: sensor.fieldId,
    createdAt: sensor.createdAt,
    lastSeenAt: sensor.lastSeenAt || null,
    lastReading: readings.filter((reading) => reading.sensorId === sensor.id).sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0] || null
  }));
  res.json(sensors);
});

app.post("/api/sensors", requireAuth, async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const fieldId = req.body?.fieldId;
  if (!name || name.length > 80) return res.status(400).json({ error: "Sensor name is required (80 characters maximum)" });
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === fieldId && item.userId === req.user.id);
  if (!field) return res.status(400).json({ error: "Choose a field belonging to your account" });
  const deviceKey = randomBytes(32).toString("base64url");
  const sensor = { id: crypto.randomUUID(), userId: req.user.id, fieldId, name, keyHash: sensorKeyHash(deviceKey), createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, sensors: [sensor, ...(data.sensors || [])] }));
  res.status(201).json({ sensor: { id: sensor.id, name: sensor.name, fieldId: sensor.fieldId, createdAt: sensor.createdAt }, deviceKey });
});

app.post("/api/sensors/:sensorId/readings", requireSensor, async (req, res) => {
  const isBatch = Array.isArray(req.body?.batch);
  const inputs = isBatch ? req.body.batch : [req.body];
  if (!inputs.length || inputs.length > 100) return res.status(400).json({ error: "Submit between 1 and 100 readings per request" });
  const ranges = { moisture: [0, 100], temperature: [-50, 65], humidity: [0, 100], ph: [0, 14] };
  const prepared = [];
  for (const input of inputs) {
    const source = input?.readings;
    if (!source || typeof source !== "object" || Array.isArray(source)) return res.status(400).json({ error: "Every item must provide a readings object" });
    const entries = Object.entries(source);
    if (!entries.length || entries.some(([key, value]) => !ranges[key] || typeof value !== "number" || !Number.isFinite(value) || value < ranges[key][0] || value > ranges[key][1])) {
      return res.status(400).json({ error: "Readings must contain supported values: moisture (0–100%), temperature (-50–65°C), humidity (0–100%), or pH (0–14)" });
    }
    const readingId = input.readingId;
    if ((isBatch && (typeof readingId !== "string" || !readingId.trim())) || (readingId !== undefined && (typeof readingId !== "string" || !readingId.trim() || readingId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(readingId)))) {
      return res.status(400).json({ error: "readingId must be 1 to 128 letters, numbers, dots, underscores, colons, or hyphens; it is required for batch items" });
    }
    const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
    if (Number.isNaN(recordedAt.getTime())) return res.status(400).json({ error: "recordedAt must be a valid date and time" });
    prepared.push({
      id: crypto.randomUUID(), sensorId: req.sensor.id, userId: req.sensor.userId, fieldId: req.sensor.fieldId,
      ...(readingId ? { readingId: readingId.trim() } : {}),
      readings: Object.fromEntries(entries), recordedAt: recordedAt.toISOString(), receivedAt: new Date().toISOString()
    });
  }
  const results = [];
  const accepted = [];
  await updateStore((data) => {
    const stored = data.sensorReadings || [];
    for (const reading of prepared) {
      const duplicate = reading.readingId && (stored.find((item) => item.sensorId === req.sensor.id && item.readingId === reading.readingId) || accepted.find((item) => item.readingId === reading.readingId));
      if (duplicate) results.push({ reading: duplicate, duplicate: true });
      else { accepted.push(reading); results.push({ reading, duplicate: false }); }
    }
    if (!accepted.length) return data;
    return {
      ...data,
      sensors: (data.sensors || []).map((sensor) => sensor.id === req.sensor.id ? { ...sensor, lastSeenAt: accepted[accepted.length - 1].receivedAt } : sensor),
      sensorReadings: [...accepted.reverse(), ...stored].slice(0, 10000)
    };
  });
  const formatResult = ({ reading, duplicate }) => ({ id: reading.id, readingId: reading.readingId || null, fieldId: reading.fieldId, readings: reading.readings, recordedAt: reading.recordedAt, duplicate });
  if (isBatch) return res.status(accepted.length ? 201 : 200).json({ results: results.map(formatResult), accepted: accepted.length, duplicates: results.filter((item) => item.duplicate).length });
  const result = formatResult(results[0]);
  res.status(result.duplicate ? 200 : 201).json({ id: result.id, fieldId: result.fieldId, readings: result.readings, recordedAt: result.recordedAt, ...(result.duplicate ? { duplicate: true } : {}) });
});

app.get("/api/sensors/:sensorId/readings", requireAuth, async (req, res) => {
  const store = await readStore();
  const sensor = (store.sensors || []).find((item) => item.id === req.params.sensorId && item.userId === req.user.id && !item.revokedAt);
  if (!sensor) return res.status(404).json({ error: "Sensor not found" });
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const readings = (store.sensorReadings || []).filter((item) => item.sensorId === sensor.id).sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)).slice(0, limit);
  res.json(readings);
});

app.delete("/api/sensors/:sensorId", requireAuth, async (req, res) => {
  let revoked = false;
  await updateStore((data) => ({ ...data, sensors: (data.sensors || []).map((sensor) => {
    if (sensor.id !== req.params.sensorId || sensor.userId !== req.user.id || sensor.revokedAt) return sensor;
    revoked = true;
    return { ...sensor, revokedAt: new Date().toISOString() };
  }) }));
  if (!revoked) return res.status(404).json({ error: "Sensor not found" });
  res.status(204).end();
});

const reminderTaskTypes = ["Irrigation", "Sowing", "Fertilizer", "Spray", "Harvest"];
const reminderStatuses = ["tomorrow", "today", "overdue"];
function defaultReminderPreferences() {
  return { taskTypes: Object.fromEntries(reminderTaskTypes.map((type) => [type, true])), timing: Object.fromEntries(reminderStatuses.map((status) => [status, true])) };
}

app.get("/api/reminder-preferences", requireAuth, async (req, res) => {
  const store = await readStore();
  const saved = (store.notificationPreferences || []).find((item) => item.userId === req.user.id);
  res.json(saved?.preferences || defaultReminderPreferences());
});

app.put("/api/reminder-preferences", requireAuth, async (req, res) => {
  const input = req.body?.preferences;
  const validMap = (value, keys) => value && typeof value === "object" && !Array.isArray(value) && keys.every((key) => typeof value[key] === "boolean");
  if (!validMap(input?.taskTypes, reminderTaskTypes) || !validMap(input?.timing, reminderStatuses)) return res.status(400).json({ error: "Choose on or off for every reminder type and timing option" });
  const preferences = { taskTypes: Object.fromEntries(reminderTaskTypes.map((key) => [key, input.taskTypes[key]])), timing: Object.fromEntries(reminderStatuses.map((key) => [key, input.timing[key]])) };
  await updateStore((data) => ({
    ...data,
    notificationPreferences: [
      { userId: req.user.id, preferences, updatedAt: new Date().toISOString() },
      ...(data.notificationPreferences || []).filter((item) => item.userId !== req.user.id)
    ],
    notifications: (data.notifications || []).map((item) => {
      if (item.userId !== req.user.id || !item.reminderKey) return item;
      const typeEnabled = item.reminderType ? preferences.taskTypes[item.reminderType] : true;
      const timingEnabled = item.reminderStatus ? preferences.timing[item.reminderStatus] : true;
      return typeEnabled && timingEnabled ? item : { ...item, read: true };
    })
  }));
  res.json(preferences);
});

app.get("/api/notifications", requireAuth, async (req, res) => {
  const store = await readStore();
  const savedPreferences = (store.notificationPreferences || []).find((item) => item.userId === req.user.id)?.preferences || defaultReminderPreferences();
  const saved = (store.notifications || []).filter((item) => item.userId === req.user.id);
  const system = saved.length ? [] : [
    { id: "welcome-alert", userId: req.user.id, level: "Normal", title: "Farm alert center is active", detail: "You will see field, inventory, and weather warnings here.", read: false, createdAt: new Date().toISOString() },
    { id: "water-alert", userId: req.user.id, level: "Warning", title: "Review North Field soil moisture", detail: "A current moisture reading of 42% may require irrigation planning.", read: false, createdAt: new Date().toISOString() }
  ];
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const existingKeys = new Set(saved.map((item) => item.reminderKey).filter(Boolean));
  const taskReminders = (store.farmTasks || []).filter((task) => task.userId === req.user.id && !task.done && savedPreferences.taskTypes[task.type] !== false && /^\d{4}-\d{2}-\d{2}$/.test(task.due || "")).flatMap((task) => {
    const due = Date.parse(`${task.due}T00:00:00Z`);
    const days = Math.round((due - today) / 86400000);
    if (days < -30 || days > 1) return [];
    const status = days < 0 ? "overdue" : days === 0 ? "today" : "tomorrow";
    if (savedPreferences.timing[status] === false) return [];
    const reminderKey = `${task.id}:${task.due}:${status}`;
    if (existingKeys.has(reminderKey)) return [];
    const title = status === "overdue" ? `Farm task overdue: ${task.title}` : status === "today" ? `Farm task due today: ${task.title}` : `Farm task due tomorrow: ${task.title}`;
    const detail = `${task.type} task · due ${task.due}. Open Farm Task Manager to update its status.`;
    return [{ id: crypto.randomUUID(), userId: req.user.id, sourceTaskId: task.id, reminderKey, reminderType: task.type, reminderStatus: status, level: status === "tomorrow" ? "Normal" : "Warning", title, detail, read: false, createdAt: new Date().toISOString() }];
  });
  const created = [...system, ...taskReminders];
  if (created.length) await updateStore((data) => ({ ...data, notifications: [...created, ...(data.notifications || [])] }));
  const refreshed = created.length ? await readStore() : store;
  res.json((refreshed.notifications || []).filter((item) => item.userId === req.user.id && (!item.expiresAt || Date.parse(item.expiresAt) >= Date.now())).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
});

app.patch("/api/notifications/:notificationId", requireAuth, async (req, res) => {
  if (typeof req.body?.read !== "boolean") return res.status(400).json({ error: "Notification read status must be true or false" });
  let changed;
  await updateStore((data) => ({ ...data, notifications: (data.notifications || []).map((item) => {
    if (item.id !== req.params.notificationId || item.userId !== req.user.id) return item;
    changed = { ...item, read: Boolean(req.body?.read) };
    return changed;
  }) }));
  if (!changed) return res.status(404).json({ error: "Notification not found" });
  res.json(changed);
});

app.post("/api/farm-performance", requireAuth, (req, res) => {
  const soil = number(req.body?.soilScore, 78);
  const moisture = number(req.body?.moisture, 45);
  const rainfall = number(req.body?.rainfall, 55);
  const nutrientScore = number(req.body?.nutrientScore, 75);
  const waterScore = Math.max(45, Math.min(96, Math.round(78 + moisture / 4 - Math.abs(rainfall - 60) / 8)));
  const sustainability = Math.max(40, Math.min(96, Math.round((soil + nutrientScore + waterScore) / 3)));
  const performance = Math.round((soil * 0.4) + (nutrientScore * 0.35) + (waterScore * 0.25));
  res.json({ performance, sustainability, scores: { soil, nutrient: nutrientScore, water: waterScore }, tips: [waterScore < 70 ? "Schedule irrigation using soil moisture, not a fixed calendar." : "Water use is within a healthy range.", soil < 70 ? "Add compost to strengthen organic matter and soil resilience." : "Maintain soil health with seasonal testing.", "Record input use to keep the sustainability score accurate."] });
});

app.get("/api/knowledge", (req, res) => {
  const guides = [
    { id: "maize-water", crop: "Maize", category: "Water", title: "Protect maize during the vegetative stage", summary: "Irrigate only when root-zone moisture declines; avoid standing water and inspect the whorl weekly.", season: "Kharif" },
    { id: "rice-nutrition", crop: "Rice", category: "Nutrition", title: "Split nitrogen application for rice", summary: "Apply nitrogen in planned splits rather than one dose to reduce loss and support tillering.", season: "Kharif" },
    { id: "cotton-pest", crop: "Cotton", category: "Pest prevention", title: "Scout cotton before spraying", summary: "Check the underside of leaves twice a week and use threshold-based treatment decisions.", season: "Kharif" },
    { id: "millet-soil", crop: "Millet", category: "Soil", title: "Build resilience with organic matter", summary: "Compost and crop residue help millet retain moisture during dry periods.", season: "Summer" },
    { id: "general-weather", crop: "All crops", category: "Weather", title: "Plan field work around rain windows", summary: "Use short forecasts to avoid spraying before rain and to schedule irrigation efficiently.", season: "All seasons" }
  ];
  const query = String(req.query.q || "").toLowerCase();
  res.json(query ? guides.filter((guide) => Object.values(guide).some((value) => String(value).toLowerCase().includes(query))) : guides);
});

app.post("/api/copilot", (req, res) => {
  const question = String(req.body?.question || "").trim();
  if (!question) return res.status(400).json({ error: "Ask a farming question" });
  const text = question.toLowerCase();
  const hindi = req.body?.language === "hi-IN";
  const field = req.body?.field || {};
  const moisture = number(field.moisture, NaN);
  const rainfall = number(field.rainfall, NaN);
  const humidity = number(field.humidity, NaN);
  const nutrients = [field.nitrogen, field.phosphorus, field.potassium].map((value) => number(value, NaN));
  const hasNutrients = nutrients.every(Number.isFinite);
  const nutrientAverage = hasNutrients ? nutrients.reduce((total, value) => total + value, 0) / nutrients.length : NaN;
  let answer = hindi ? "बेहतर सलाह के लिए फसल, खेत, मिट्टी की नमी और हाल का मौसम दर्ज करें। डैशबोर्ड में खेत का विश्लेषण शुरू करें।" : "For the best advice, record your crop, field, soil moisture, and recent weather first. Start with a field analysis in the dashboard.";
  let topic = hindi ? "खेती की योजना" : "Farm planning";
  if (/water|irrig|paani|पानी|सिंचाई/.test(text)) {
    topic = hindi ? "सिंचाई" : "Irrigation";
    answer = hindi ? "पानी देने से पहले जड़ क्षेत्र की नमी जाँचें। सुबह जल्दी या सूर्यास्त के बाद सिंचाई करें; अधिक नमी में पत्तों को भिगोने से बचें।" : "Check root-zone moisture before watering. Irrigate early morning or after sunset and avoid wetting leaves in humid conditions.";
    if (Number.isFinite(moisture)) answer += hindi ? (moisture < 35 ? ` अभी की नमी ${moisture}% है, जो कम है। जड़ क्षेत्र जाँचें और फसल की ज़रूरत हो तभी सिंचाई करें।` : moisture > 65 ? ` अभी की नमी ${moisture}% है, जो अधिक है। पानी रोकें और खेत की निगरानी करें।` : ` अभी की नमी ${moisture}% है। फैसला करने से पहले जड़ क्षेत्र फिर जाँचें।`) : (moisture < 35 ? ` Your current reading (${moisture}%) is low, so check the root zone and plan irrigation if the crop needs it.` : moisture > 65 ? ` Your current reading (${moisture}%) is high; hold off watering and monitor the field.` : ` Your current reading is ${moisture}%, so recheck the root zone before deciding.`);
    if (Number.isFinite(rainfall) && rainfall >= 15) answer += hindi ? ` दर्ज ${rainfall} mm बारिश से निकट अवधि में पानी की ज़रूरत कम हो सकती है।` : ` The entered rainfall (${rainfall} mm) may also reduce near-term water need.`;
  }
  else if (/disease|pest|leaf|कीट|रोग|पत्ती/.test(text)) { topic = hindi ? "फसल का स्वास्थ्य" : "Crop health"; answer = hindi ? "पहले नीचे की पत्तियों की जाँच करें। साफ पत्ती की तस्वीर स्क्रीनिंग मॉड्यूल में डालें और उपचार से पहले कृषि विशेषज्ञ से सलाह लें।" : "Inspect leaves from the lower canopy first. Upload a clear leaf photo in the screening module, then consult an agronomist before applying treatment."; }
  else if (/fertili|npk|soil|fertilizer|खाद|मिट्टी|उर्वरक/.test(text)) {
    topic = hindi ? "मिट्टी के पोषक तत्व" : "Soil nutrition";
    answer = hindi ? "पोषक तत्वों की मात्रा तय करने के लिए मिट्टी की जाँच देखें। खाद को हिस्सों में दें और मिट्टी में जैविक पदार्थ बनाए रखने के लिए कम्पोस्ट का उपयोग करें।" : "Use a soil test to guide nutrient rates. Split fertilizer applications and use compost to support organic matter and water retention.";
    if (hasNutrients) answer += hindi ? ` दर्ज NPK मान ${nutrients.join("/")} mg/kg हैं (औसत ${nutrientAverage.toFixed(0)}); खाद की मात्रा बदलने से पहले नई लैब जाँच से पुष्टि करें।` : ` The entered NPK readings are ${nutrients.join("/")} mg/kg (average ${nutrientAverage.toFixed(0)}); confirm them against a recent lab test before changing rates.`;
    if (Number.isFinite(field.ph)) answer += hindi ? ` दर्ज pH ${number(field.ph, 0)} है।` : ` The entered pH is ${number(field.ph, 0)}.`;
  }
  else if (/weather|rain|forecast|mausam|मौसम|बारिश|वर्षा/.test(text)) { topic = hindi ? "मौसम" : "Weather"; answer = hindi ? "सिंचाई, छिड़काव या कटाई से पहले ताज़ा मौसम देखें। बारिश से पहले छिड़काव न करें और सूखे मौसम में खेत का काम रखें।" : "Review live weather before irrigation, spraying, or harvesting. Avoid spraying ahead of rain and plan field work in dry forecast windows."; }
  else if (/market|price|mandi|profit|बाजार|मंडी|भाव|कीमत/.test(text)) { topic = hindi ? "खेती का बाज़ार" : "Farm economics"; answer = hindi ? "बेचने से पहले मंडी के भाव की तुलना अपनी लागत और अनुमानित उपज से करें। बीज, खाद, मज़दूरी और ढुलाई का खर्च दर्ज रखें।" : "Compare market rates with your cost and expected yield before selling. Keep seed, fertilizer, labour, and transport expenses updated in Farm Operations."; }
  if (Number.isFinite(humidity) && /disease|pest|leaf|कीट|रोग|पत्ती/.test(text)) answer += hindi ? ` दर्ज नमी ${humidity}% है; पत्ते देर तक गीले रहें तो फसल की निगरानी करें।` : ` The entered humidity is ${humidity}%; monitor closely when foliage stays damp.`;
  res.json({ topic, answer, disclaimer: "This is rule-based farm guidance, not a substitute for a local agronomist or official treatment label." });
});

app.post("/api/simulate", (req, res) => {
  const irrigation = number(req.body?.irrigation, 70);
  const fertilizer = number(req.body?.fertilizer, 70);
  const weatherReadiness = number(req.body?.weatherReadiness, 70);
  const base = (irrigation * 0.35) + (fertilizer * 0.35) + (weatherReadiness * 0.3);
  const yieldTons = Math.max(1.2, Number((1.6 + base / 28).toFixed(1)));
  const cost = Math.round(13500 + fertilizer * 48 + irrigation * 32);
  const revenue = Math.round(yieldTons * 1000 * 22.8);
  const risk = Math.max(5, Math.min(90, Math.round(100 - base)));
  res.json({ yieldTons, cost, revenue, profit: revenue - cost, risk, recommendation: risk > 40 ? "Increase weather readiness or refine irrigation scheduling to reduce risk." : "This scenario is reasonably balanced; monitor field readings weekly." });
});

app.post("/api/crop-rotation", (req, res) => {
  const previous = String(req.body?.previousCrop || "Maize");
  const objective = String(req.body?.objective || "Soil health");
  const rotations = {
    Rice: ["Millet", "Maize"], Maize: ["Millet", "Rice"], Cotton: ["Millet", "Maize"], Millet: ["Rice", "Maize"]
  };
  const suggestions = rotations[previous] || ["Millet", "Maize"];
  const reason = objective === "Soil health" ? "Alternating crop families can help diversify nutrient demand and break common pest cycles." : objective === "Water saving" ? "Choose a lower-water crop after a water-intensive season and improve residue cover." : "Compare expected market price, input cost, and water availability before finalizing.";
  res.json({ previous, objective, suggestions, reason, checklist: ["Review soil test and last season input records", "Check water availability before sowing", "Update the field crop history after planting"] });
});

app.get("/api/dashboard", (_req, res) => res.json(farmSnapshot));

app.patch("/api/tasks/:taskId", (req, res) => {
  const task = farmSnapshot.tasks.find((item) => item.id === req.params.taskId);
  if (!task) return res.status(404).json({ error: "Task not found" });
  task.done = Boolean(req.body?.done);
  res.json(task);
});

app.post("/api/recommendation", (req, res) => {
  const { crop, confidence, soilStatus, explanation } = recommendCrop(req.body || {});
  res.json({
    recommendation: crop.name,
    icon: crop.icon,
    confidence,
    soilStatus,
    explanation,
    advice: crop.note,
    nextSteps: ["Check soil moisture before irrigation.", "Record this result with your field observations.", "Use local weather forecasts before sowing."]
  });
});

app.post("/api/field-intelligence", (req, res) => res.json(fieldIntelligence(req.body || {})));

app.post("/api/irrigation", (req, res) => {
  const temperature = number(req.body?.temperature, 28);
  const humidity = number(req.body?.humidity, 60);
  const rainfall = number(req.body?.rainfall, 20);
  const moisture = number(req.body?.moisture, 45);
  const rawDemand = 55 + (temperature - 25) * 2 - humidity / 5 - rainfall / 8 - moisture / 3;
  const demand = Math.max(0, Math.round(rawDemand));
  const urgency = demand > 35 ? "High" : demand > 18 ? "Medium" : "Low";
  res.json({ litersPerAcre: demand * 100, urgency, message: demand > 18 ? "Irrigate early morning or after sunset to reduce evaporation." : "Soil moisture is adequate; monitor again tomorrow.", explanation: { rawScore: Number(rawDemand.toFixed(2)), factors: [
    { name: "Temperature", value: `${temperature}°C`, contribution: Number(((temperature - 25) * 2).toFixed(2)), effect: "Higher temperature raises the demo demand score relative to 25°C." },
    { name: "Humidity", value: `${humidity}%`, contribution: Number((-humidity / 5).toFixed(2)), effect: "Humidity subtracts from the demo demand score." },
    { name: "Rainfall", value: `${rainfall} mm`, contribution: Number((-rainfall / 8).toFixed(2)), effect: "Rainfall subtracts from the demo demand score." },
    { name: "Soil moisture", value: `${moisture}%`, contribution: Number((-moisture / 3).toFixed(2)), effect: "Higher soil moisture subtracts from the demo demand score." }
  ], rule: "The score starts at 55; contributions are added, rounded, and floored at zero. Litres per acre equal the resulting score × 100. This is illustrative demo arithmetic, not a calibrated water recommendation." } });
});

app.post("/api/irrigation-plan", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.body?.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const requestedMoisture = req.body?.manualMoisture;
  if (requestedMoisture !== undefined && !Number.isFinite(Number(requestedMoisture))) return res.status(400).json({ error: "Manual soil moisture must be a number" });
  const manualMoisture = number(requestedMoisture, 45);
  if (manualMoisture < 0 || manualMoisture > 100) return res.status(400).json({ error: "Manual soil moisture must be between 0 and 100%" });

  const now = Date.now();
  const activeSensorIds = new Set((store.sensors || []).filter((sensor) => sensor.fieldId === field.id && sensor.userId === req.user.id && !sensor.revokedAt).map((sensor) => sensor.id));
  const recentReading = (store.sensorReadings || []).filter((reading) => reading.fieldId === field.id && activeSensorIds.has(reading.sensorId) && now - Date.parse(reading.receivedAt) >= 0 && now - Date.parse(reading.receivedAt) <= 24 * 60 * 60 * 1000).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0] || null;
  const hasFieldLocation = field.latitude !== null && field.latitude !== undefined && field.longitude !== null && field.longitude !== undefined && Number.isFinite(Number(field.latitude)) && Number.isFinite(Number(field.longitude));
  const weather = await fetchWeatherForecast(hasFieldLocation ? Number(field.latitude) : 26.8467, hasFieldLocation ? Number(field.longitude) : 80.9462);
  const moisture = Number.isFinite(recentReading?.readings?.moisture) ? recentReading.readings.moisture : manualMoisture;
  const moistureSource = Number.isFinite(recentReading?.readings?.moisture) ? "Sensor reading" : "Farmer-entered estimate";
  const temperature = Number.isFinite(recentReading?.readings?.temperature) ? recentReading.readings.temperature : number(weather.current?.temperature_2m, 29);
  const humidity = Number.isFinite(recentReading?.readings?.humidity) ? recentReading.readings.humidity : number(weather.current?.relative_humidity_2m, 61);
  const rainfall = number(weather.daily?.precipitation_sum?.[0], number(weather.current?.precipitation, 0));
  const crop = String(field.crop || "Other").toLowerCase();
  const cropFactor = ({ rice: 1.15, cotton: 1.1, maize: 1, millet: 0.75 })[crop] || 1;
  const stage = String(field.stage || "Planning");
  const stageFactor = ({ Planning: 0.7, Sowing: 1, Vegetative: 1, Flowering: 1.15, "Harvest ready": 0.75 })[stage] || 1;
  const moistureDemand = Math.max(0, 55 - moisture) * 16;
  const heatAdjustment = Math.max(0, temperature - 30) * 25;
  const humidityRelief = Math.max(0, humidity - 65) * 5;
  const rainRelief = Math.max(0, rainfall) * 25;
  const baseDemand = Math.max(0, moistureDemand + heatAdjustment - humidityRelief - rainRelief);
  const litersPerAcre = Math.round((baseDemand * cropFactor * stageFactor) / 10) * 10;
  const totalLiters = Math.round(litersPerAcre * Number(field.area));
  const urgency = litersPerAcre >= 900 ? "High" : litersPerAcre >= 300 ? "Moderate" : "Low";
  const recommendedWindow = rainfall >= 10 && litersPerAcre > 0 ? "Recheck root-zone moisture after the forecast rain before irrigating." : temperature >= 35 ? "If irrigation is needed, prefer early morning or evening to reduce evaporation." : litersPerAcre > 0 ? "Check the root zone and plan irrigation within the next 24 hours." : "No irrigation is indicated by this estimate; recheck soil moisture tomorrow.";

  res.json({
    field: { id: field.id, name: field.name, area: Number(field.area), crop: field.crop, stage },
    urgency,
    litersPerAcre,
    totalLiters,
    recommendedWindow,
    dataSources: { moisture: moistureSource, temperature: recentReading?.readings?.temperature !== undefined ? "Sensor reading" : weather.live ? "Live weather" : "Weather fallback", humidity: recentReading?.readings?.humidity !== undefined ? "Sensor reading" : weather.live ? "Live weather" : "Weather fallback", forecast: weather.source, sensorRecordedAt: recentReading?.recordedAt || null },
    inputs: { moisturePercent: moisture, temperatureC: temperature, humidityPercent: humidity, forecastRainfallMm: rainfall, cropFactor, cropStageFactor: stageFactor },
    calculation: { moistureDemandLitersPerAcre: Math.round(moistureDemand), heatAdjustmentLitersPerAcre: Math.round(heatAdjustment), humidityReliefLitersPerAcre: Math.round(humidityRelief), rainfallReliefLitersPerAcre: Math.round(rainRelief) },
    explanation: { baseDemandLitersPerAcre: Math.round(baseDemand), cropStageMultiplier: Number((cropFactor * stageFactor).toFixed(3)), factors: [
      { name: "Soil moisture", value: `${moisture}%`, baseComponentLitersPerAcre: Math.round(moistureDemand), scaledContributionLitersPerAcre: Math.round(moistureDemand * cropFactor * stageFactor), effect: "Below 55% increases estimated demand; higher moisture reduces this component." },
      { name: "Temperature", value: `${temperature}°C`, baseComponentLitersPerAcre: Math.round(heatAdjustment), scaledContributionLitersPerAcre: Math.round(heatAdjustment * cropFactor * stageFactor), effect: "Temperature above 30°C adds estimated demand." },
      { name: "Humidity", value: `${humidity}%`, baseComponentLitersPerAcre: -Math.round(humidityRelief), scaledContributionLitersPerAcre: -Math.round(humidityRelief * cropFactor * stageFactor), effect: "Humidity above 65% reduces estimated demand." },
      { name: "Forecast rainfall", value: `${rainfall} mm`, baseComponentLitersPerAcre: -Math.round(rainRelief), scaledContributionLitersPerAcre: -Math.round(rainRelief * cropFactor * stageFactor), effect: "Forecast rain reduces estimated demand in this prototype formula." },
      { name: "Crop and stage", value: `${field.crop} · ${stage}`, multiplier: Number((cropFactor * stageFactor).toFixed(3)), effect: `Crop factor ${cropFactor} multiplied by stage factor ${stageFactor} scales the base demand.` }
    ], limitation: "These contributions explain the prototype arithmetic. They are not measured crop water requirements or a calibrated agronomic model." },
    limitation: "Prototype planning estimate with illustrative crop/stage factors. It is not calibrated to local soil texture, crop coefficients, irrigation system efficiency, or field trials; check soil and local agronomy guidance before applying water."
  });
});

app.post("/api/disease-risk", (req, res) => {
  const temperature = number(req.body?.temperature, 28);
  const humidity = number(req.body?.humidity, 60);
  const moisture = number(req.body?.moisture, 45);
  const humidityContribution = (humidity - 42) * 1.2;
  const moistureContribution = (moisture - 25) * 0.55;
  const temperatureContribution = temperature > 31 ? 9 : 0;
  const rawRiskScore = Math.round(humidityContribution + moistureContribution + temperatureContribution);
  const riskScore = Math.max(8, Math.min(92, rawRiskScore));
  const level = riskScore >= 65 ? "High" : riskScore >= 35 ? "Medium" : "Low";
  const disease = humidity > 75 ? "Fungal leaf spot" : temperature > 33 ? "Heat stress" : "No dominant risk";
  const action = level === "High"
    ? "Inspect lower leaves today, improve airflow, and consult a local agronomist before treatment."
    : level === "Medium"
      ? "Check leaves every two days and avoid wetting foliage during irrigation."
      : "Current conditions are stable. Continue weekly crop scouting.";
  res.json({ level, score: riskScore, disease, action, scannedAt: new Date().toISOString(), explanation: { rawScore: rawRiskScore, appliedScore: riskScore, factors: [
    { name: "Humidity", value: `${humidity}%`, contribution: Number(humidityContribution.toFixed(1)), effect: "The demo score changes by 1.2 points per humidity percentage point from a 42% reference." },
    { name: "Soil moisture", value: `${moisture}%`, contribution: Number(moistureContribution.toFixed(1)), effect: "The demo score changes by 0.55 points per moisture percentage point from a 25% reference." },
    { name: "Temperature", value: `${temperature}°C`, contribution: temperatureContribution, effect: "Adds 9 points only when temperature is above 31°C." }
  ], levelRule: "Low < 35, Medium 35–64, High ≥ 65 after the score is clamped to 8–92.", labelRule: "The displayed disease label uses separate demo rules: humidity > 75% selects Fungal leaf spot; otherwise temperature > 33°C selects Heat stress; otherwise No dominant risk.", limitation: "A rule-based screening score, not a diagnosis or calibrated probability. Confirm with field scouting or an agronomist." } });
});

app.get("/api/market-prices", async (req, res) => {
  const source = "data.gov.in · AGMARKNET (Ministry of Agriculture & Farmers Welfare)";
  const apiKey = process.env.DATA_GOV_IN_API_KEY;
  if (!apiKey) return res.status(503).json({ source, live: false, status: "unavailable", message: "Live mandi prices are not configured. Add a data.gov.in API key on the server." });

  const filters = ["state", "district", "market", "commodity"];
  const query = new URLSearchParams({ "api-key": apiKey, format: "json", limit: "100", offset: "0" });
  query.set("sort[arrival_date]", "desc");
  for (const field of filters) {
    const value = typeof req.query[field] === "string" ? req.query[field].trim().slice(0, 80) : "";
    if (value) query.set(`filters[${field}]`, value);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?${query}`, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) return res.status(502).json({ source, live: false, status: "unavailable", message: `The market price source returned HTTP ${response.status}.` });
    const payload = await response.json();
    const parseMarketDate = (value) => {
      const text = String(value || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T00:00:00Z`);
      const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      return match ? Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : NaN;
    };
    const prices = (Array.isArray(payload.records) ? payload.records : []).map((row) => ({
      state: row.state || "", district: row.district || "", market: row.market || "", commodity: row.commodity || "", variety: row.variety || "", arrivalDate: row.arrival_date || "",
      minPrice: Number(row.min_price), maxPrice: Number(row.max_price), modalPrice: Number(row.modal_price), unit: "₹ / quintal"
    })).filter((row) => row.commodity && [row.minPrice, row.maxPrice, row.modalPrice].every((price) => Number.isFinite(price) && price > 0));
    prices.sort((a, b) => parseMarketDate(b.arrivalDate) - parseMarketDate(a.arrivalDate));
    const latestDate = prices[0]?.arrivalDate || null;
    const latestTimestamp = latestDate ? parseMarketDate(latestDate) : NaN;
    const stale = Number.isFinite(latestTimestamp) ? Date.now() - latestTimestamp > 3 * 86400000 : Boolean(prices.length);
    res.json({ source, license: "Government Open Data License - India", live: true, status: prices.length ? (stale ? "stale" : "current") : "unavailable", stale, latestDate, fetchedAt: new Date().toISOString(), filters: Object.fromEntries(filters.map((field) => [field, req.query[field] || ""])), prices, message: prices.length ? "Wholesale reference prices reported by participating markets; confirm the final sale price with your mandi." : "No matching price records are currently available from the source." });
  } catch (error) {
    res.status(502).json({ source, live: false, status: "unavailable", message: error.name === "AbortError" ? "The market price source did not respond in time." : "Could not reach the market price source." });
  } finally { clearTimeout(timeout); }
});

app.post("/api/crop-plan", (req, res) => {
  const { crop } = recommendCrop(req.body || {});
  const plans = {
    Rice: ["Prepare seedbed and test water source", "Transplant seedlings; keep shallow water", "Scout for pests and record tillering"],
    Maize: ["Prepare rows and apply compost", "Sow seeds and check emergence", "Monitor moisture at root zone"],
    Cotton: ["Prepare well-drained rows", "Sow after stable warm weather", "Monitor early pest pressure"],
    Millet: ["Prepare seedbed with minimal tillage", "Sow before expected rainfall", "Thin seedlings and monitor weeds"]
  };
  res.json({ crop: crop.name, weekPlan: plans[crop.name], seasonTip: crop.note });
});

app.listen(port, () => console.log(`AI Smart Farming API listening on ${port}`));
