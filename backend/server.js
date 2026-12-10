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
    url.search = new URLSearchParams({ latitude, longitude, current: "temperature_2m,relative_humidity_2m,precipitation,weather_code", daily: "temperature_2m_max,temperature_2m_min,precipitation_sum", timezone: "auto", forecast_days: "7" });
    const response = await fetch(url);
    if (!response.ok) throw new Error("Weather provider unavailable");
    const data = await response.json();
    return { source: "Open-Meteo", live: true, current: data.current, daily: data.daily };
  } catch {
    return { source: "Cached demo", live: false, current: { temperature_2m: 29, relative_humidity_2m: 61, precipitation: 0 }, daily: { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [] } };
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
  const item = { id: crypto.randomUUID(), userId: req.user.id, fileName: req.file.originalname, mimeType: req.file.mimetype, bytes: req.file.size, crop: req.body.crop || "Unknown crop", status: "pending-model-analysis", createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, uploads: [item, ...data.uploads].slice(0, 50) }));
  res.status(202).json({ upload: item, message: "Image received. This prototype stores the screening request; attach a trained disease-vision model before using it for diagnosis or treatment decisions." });
});

app.get("/api/disease-screening", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json(store.uploads.filter((item) => item.userId === req.user.id));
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

app.get("/api/fields", requireAuth, async (req, res) => {
  const store = await readStore();
  res.json((store.fields || []).filter((field) => field.userId === req.user.id));
});

app.post("/api/fields", requireAuth, async (req, res) => {
  const { area, crop, stage = "Planning", sowingDate = "" } = req.body || {};
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 100 || !Number.isFinite(Number(area)) || Number(area) <= 0) return res.status(400).json({ error: "Field name (up to 100 characters) and a positive area are required" });
  const parseCoordinate = (value, min, max) => value === undefined || value === null || value === "" ? null : Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max ? Number(value) : NaN;
  let latitude = parseCoordinate(req.body?.latitude, -90, 90);
  let longitude = parseCoordinate(req.body?.longitude, -180, 180);
  if (Number.isNaN(latitude) || Number.isNaN(longitude) || ((latitude === null) !== (longitude === null))) return res.status(400).json({ error: "Provide a valid latitude and longitude pair" });
  let boundaryPoints = [];
  if (req.body?.boundaryPoints !== undefined) {
    if (!Array.isArray(req.body.boundaryPoints) || req.body.boundaryPoints.length < 3 || req.body.boundaryPoints.length > 50) return res.status(400).json({ error: "A field boundary must contain 3 to 50 coordinate points" });
    boundaryPoints = req.body.boundaryPoints.map((point) => ({ latitude: parseCoordinate(point?.latitude, -90, 90), longitude: parseCoordinate(point?.longitude, -180, 180) }));
    if (boundaryPoints.some((point) => !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude))) return res.status(400).json({ error: "Every boundary point must have a valid latitude and longitude" });
    if (new Set(boundaryPoints.map((point) => `${point.latitude},${point.longitude}`)).size < 3) return res.status(400).json({ error: "A field boundary must have at least 3 distinct points" });
    if (latitude === null) {
      latitude = boundaryPoints.reduce((total, point) => total + point.latitude, 0) / boundaryPoints.length;
      longitude = boundaryPoints.reduce((total, point) => total + point.longitude, 0) / boundaryPoints.length;
    }
  }
  if (sowingDate && !validDateOnly(sowingDate)) return res.status(400).json({ error: "Sowing date must be a valid date that is not in the future" });
  const field = { id: crypto.randomUUID(), userId: req.user.id, name, area: Number(area), crop: crop || "Not selected", stage, sowingDate: sowingDate || null, latitude, longitude, boundaryPoints, createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, fields: [field, ...(data.fields || [])] }));
  res.status(201).json(field);
});

app.get("/api/fields/:fieldId/soil-tests", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const results = (store.soilTests || []).filter((item) => item.fieldId === field.id && item.userId === req.user.id).sort((a, b) => a.sampledOn.localeCompare(b.sampledOn));
  res.json(results);
});

app.post("/api/fields/:fieldId/soil-tests", requireAuth, async (req, res) => {
  const store = await readStore();
  const field = (store.fields || []).find((item) => item.id === req.params.fieldId && item.userId === req.user.id);
  if (!field) return res.status(404).json({ error: "Field not found" });
  const { nitrogen, phosphorus, potassium, ph, organicMatter, sampledOn } = req.body || {};
  const numeric = { nitrogen, phosphorus, potassium, ph };
  if (Object.entries(numeric).some(([, value]) => value === undefined || value === null || value === "" || !Number.isFinite(Number(value)))) return res.status(400).json({ error: "Enter numeric N, P, K, and pH lab results" });
  if ([nitrogen, phosphorus, potassium].some((value) => Number(value) < 0 || Number(value) > 10000) || Number(ph) < 0 || Number(ph) > 14) return res.status(400).json({ error: "NPK values must be 0–10000 mg/kg and pH must be 0–14" });
  if (organicMatter !== undefined && organicMatter !== "" && (!Number.isFinite(Number(organicMatter)) || Number(organicMatter) < 0 || Number(organicMatter) > 100)) return res.status(400).json({ error: "Organic matter must be between 0 and 100%" });
  const sampledAt = typeof sampledOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sampledOn) ? Date.parse(`${sampledOn}T00:00:00Z`) : NaN;
  if (!Number.isFinite(sampledAt) || new Date(sampledAt).toISOString().slice(0, 10) !== sampledOn || sampledAt > Date.now() + 24 * 60 * 60 * 1000) return res.status(400).json({ error: "Enter a valid sample date that is not in the future" });
  const labName = typeof req.body?.labName === "string" ? req.body.labName.trim().slice(0, 120) : "";
  const result = {
    id: crypto.randomUUID(), userId: req.user.id, fieldId: field.id,
    nitrogen: Number(nitrogen), phosphorus: Number(phosphorus), potassium: Number(potassium), ph: Number(ph),
    ...(organicMatter !== undefined && organicMatter !== "" ? { organicMatter: Number(organicMatter) } : {}),
    sampledOn, labName, createdAt: new Date().toISOString()
  };
  await updateStore((data) => ({ ...data, soilTests: [result, ...(data.soilTests || [])] }));
  res.status(201).json(result);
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
  const rainfall = number(weather.daily?.precipitation_sum?.[0], number(weather.current?.precipitation, 0));
  const stageActions = {
    Planning: [{ offset: 0, type: "Sowing", title: "Review seed, field preparation, and sowing readiness" }, { offset: 4, type: "Sowing", title: "Confirm sowing date and record seed details" }],
    Sowing: [{ offset: 0, type: "Sowing", title: "Check planting depth and record the sown area" }, { offset: 4, type: "Irrigation", title: "Check emergence and root-zone moisture" }],
    Vegetative: [{ offset: 0, type: "Irrigation", title: "Check root-zone moisture in the field" }, { offset: 3, type: "General", title: "Scout for weeds and early pest signs" }, { offset: 6, type: "Fertilizer", title: "Review crop growth and planned nutrient application" }],
    Flowering: [{ offset: 0, type: "General", title: "Inspect flowering and scout for crop stress" }, { offset: 3, type: "Irrigation", title: "Check root-zone moisture and water availability" }, { offset: 6, type: "Spray", title: "Scout for pests before considering any treatment" }],
    "Harvest ready": [{ offset: 0, type: "Harvest", title: "Check crop maturity and harvest conditions" }, { offset: 3, type: "Harvest", title: "Prepare storage and transport arrangements" }, { offset: 6, type: "Harvest", title: "Record harvest quantity and quality" }]
  };
  const actions = stageActions[field.stage] || stageActions.Vegetative;
  const calendar = actions.map((action) => {
    const date = new Date(todayUtc + action.offset * 86400000).toISOString().slice(0, 10);
    const weatherNote = rainfall >= 10 && ["Irrigation", "Spray"].includes(action.type)
      ? "Rain is forecast; review soil moisture or choose a dry work window before acting."
      : "Review the field before acting; this is a suggested check, not an automatic instruction.";
    return { ...action, date, weatherNote };
  });
  res.json({
    field: { id: field.id, name: field.name, crop: field.crop, stage: field.stage, sowingDate: field.sowingDate, area: field.area },
    daysAfterSowing,
    forecast: { source: weather.source, live: weather.live, rainfallMm: rainfall },
    calendar,
    limitation: "Demo crop-stage schedule. Timing is not locally calibrated and should be reviewed against crop variety, local extension guidance, field observations, and weather. Calendar suggestions do not change saved tasks automatically."
  });
});

app.get("/api/farm-tasks", requireAuth, async (req, res) => {
  const store = await readStore(); res.json((store.farmTasks || []).filter((task) => task.userId === req.user.id));
});
app.post("/api/farm-tasks", requireAuth, async (req, res) => {
  const { title, type = "Irrigation", due = "" } = req.body || {};
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const taskTypes = ["Irrigation", "Fertilizer", "Spray", "Sowing", "Harvest"];
  const validDue = typeof due === "string" && (!due || (/^\d{4}-\d{2}-\d{2}$/.test(due) && !Number.isNaN(Date.parse(`${due}T00:00:00Z`)) && new Date(`${due}T00:00:00Z`).toISOString().slice(0, 10) === due));
  if (!cleanTitle) return res.status(400).json({ error: "Task title is required" });
  if (cleanTitle.length > 120) return res.status(400).json({ error: "Task title must be 120 characters or fewer" });
  if (!taskTypes.includes(type)) return res.status(400).json({ error: "Choose a valid task type" });
  if (!validDue) return res.status(400).json({ error: "Due date must be a valid calendar date" });
  const task = { id: crypto.randomUUID(), userId: req.user.id, title: cleanTitle, type, due, done: false, createdAt: new Date().toISOString() };
  await updateStore((data) => ({ ...data, farmTasks: [task, ...(data.farmTasks || [])] })); res.status(201).json(task);
});
app.patch("/api/farm-tasks/:taskId", requireAuth, async (req, res) => {
  if (typeof req.body?.done !== "boolean") return res.status(400).json({ error: "Task done status must be true or false" });
  let changed; await updateStore((data) => {
    const farmTasks = (data.farmTasks || []).map((task) => { if (task.id !== req.params.taskId || task.userId !== req.user.id) return task; changed = { ...task, done: req.body.done }; return changed; });
    const notifications = req.body.done ? (data.notifications || []).map((item) => item.userId === req.user.id && item.sourceTaskId === req.params.taskId ? { ...item, read: true } : item) : data.notifications || [];
    return { ...data, farmTasks, notifications };
  });
  if (!changed) return res.status(404).json({ error: "Task not found" }); res.json(changed);
});
app.delete("/api/farm-tasks/:taskId", requireAuth, async (req, res) => {
  let removed = false;
  await updateStore((data) => ({ ...data, farmTasks: (data.farmTasks || []).filter((task) => {
    if (task.id === req.params.taskId && task.userId === req.user.id) { removed = true; return false; }
    return true;
  }) }));
  if (!removed) return res.status(404).json({ error: "Task not found" });
  res.status(204).end();
});

app.patch("/api/fields/:fieldId", requireAuth, async (req, res) => {
  if (req.body?.sowingDate !== undefined && req.body.sowingDate !== "" && !validDateOnly(req.body.sowingDate)) return res.status(400).json({ error: "Sowing date must be a valid date that is not in the future" });
  let changed;
  await updateStore((data) => ({ ...data, fields: (data.fields || []).map((field) => {
    if (field.id !== req.params.fieldId || field.userId !== req.user.id) return field;
    changed = { ...field, ...req.body, id: field.id, userId: field.userId, updatedAt: new Date().toISOString() };
    return changed;
  }) }));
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
  const source = req.body?.readings;
  if (!source || typeof source !== "object" || Array.isArray(source)) return res.status(400).json({ error: "Provide a readings object" });
  const ranges = { moisture: [0, 100], temperature: [-50, 65], humidity: [0, 100], ph: [0, 14] };
  const entries = Object.entries(source);
  if (!entries.length || entries.some(([key, value]) => !ranges[key] || typeof value !== "number" || !Number.isFinite(value) || value < ranges[key][0] || value > ranges[key][1])) {
    return res.status(400).json({ error: "Readings must contain supported values: moisture (0–100%), temperature (-50–65°C), humidity (0–100%), or pH (0–14)" });
  }
  const suppliedTime = req.body?.recordedAt;
  const recordedAt = suppliedTime ? new Date(suppliedTime) : new Date();
  if (Number.isNaN(recordedAt.getTime())) return res.status(400).json({ error: "recordedAt must be a valid date and time" });
  const reading = {
    id: crypto.randomUUID(),
    sensorId: req.sensor.id,
    userId: req.sensor.userId,
    fieldId: req.sensor.fieldId,
    readings: Object.fromEntries(entries.map(([key, value]) => [key, Number(value)])),
    recordedAt: recordedAt.toISOString(),
    receivedAt: new Date().toISOString()
  };
  await updateStore((data) => ({
    ...data,
    sensors: (data.sensors || []).map((sensor) => sensor.id === req.sensor.id ? { ...sensor, lastSeenAt: reading.receivedAt } : sensor),
    sensorReadings: [reading, ...(data.sensorReadings || [])].slice(0, 10000)
  }));
  res.status(201).json({ id: reading.id, fieldId: reading.fieldId, readings: reading.readings, recordedAt: reading.recordedAt });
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

app.get("/api/notifications", requireAuth, async (req, res) => {
  const store = await readStore();
  const saved = (store.notifications || []).filter((item) => item.userId === req.user.id);
  const system = saved.length ? [] : [
    { id: "welcome-alert", userId: req.user.id, level: "Normal", title: "Farm alert center is active", detail: "You will see field, inventory, and weather warnings here.", read: false, createdAt: new Date().toISOString() },
    { id: "water-alert", userId: req.user.id, level: "Warning", title: "Review North Field soil moisture", detail: "A current moisture reading of 42% may require irrigation planning.", read: false, createdAt: new Date().toISOString() }
  ];
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const existingKeys = new Set(saved.map((item) => item.reminderKey).filter(Boolean));
  const taskReminders = (store.farmTasks || []).filter((task) => task.userId === req.user.id && !task.done && /^\d{4}-\d{2}-\d{2}$/.test(task.due || "")).flatMap((task) => {
    const due = Date.parse(`${task.due}T00:00:00Z`);
    const days = Math.round((due - today) / 86400000);
    if (days < -30 || days > 1) return [];
    const status = days < 0 ? "overdue" : days === 0 ? "today" : "tomorrow";
    const reminderKey = `${task.id}:${task.due}:${status}`;
    if (existingKeys.has(reminderKey)) return [];
    const title = status === "overdue" ? `Farm task overdue: ${task.title}` : status === "today" ? `Farm task due today: ${task.title}` : `Farm task due tomorrow: ${task.title}`;
    const detail = `${task.type} task · due ${task.due}. Open Farm Task Manager to update its status.`;
    return [{ id: crypto.randomUUID(), userId: req.user.id, sourceTaskId: task.id, reminderKey, level: status === "tomorrow" ? "Normal" : "Warning", title, detail, read: false, createdAt: new Date().toISOString() }];
  });
  const created = [...system, ...taskReminders];
  if (created.length) await updateStore((data) => ({ ...data, notifications: [...created, ...(data.notifications || [])] }));
  const refreshed = created.length ? await readStore() : store;
  res.json((refreshed.notifications || []).filter((item) => item.userId === req.user.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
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
  const field = req.body?.field || {};
  const moisture = number(field.moisture, NaN);
  const rainfall = number(field.rainfall, NaN);
  const humidity = number(field.humidity, NaN);
  const nutrients = [field.nitrogen, field.phosphorus, field.potassium].map((value) => number(value, NaN));
  const hasNutrients = nutrients.every(Number.isFinite);
  const nutrientAverage = hasNutrients ? nutrients.reduce((total, value) => total + value, 0) / nutrients.length : NaN;
  let answer = "For the best advice, record your crop, field, soil moisture, and recent weather first. Start with a field analysis in the dashboard.";
  let topic = "Farm planning";
  if (/water|irrig|paani|सिंचाई/.test(text)) {
    topic = "Irrigation";
    answer = "Check root-zone moisture before watering. Irrigate early morning or after sunset and avoid wetting leaves in humid conditions.";
    if (Number.isFinite(moisture)) answer += moisture < 35 ? ` Your current reading (${moisture}%) is low, so check the root zone and plan irrigation if the crop needs it.` : moisture > 65 ? ` Your current reading (${moisture}%) is high; hold off watering and monitor the field.` : ` Your current reading is ${moisture}%, so recheck the root zone before deciding.`;
    if (Number.isFinite(rainfall) && rainfall >= 15) answer += ` The entered rainfall (${rainfall} mm) may also reduce near-term water need.`;
  }
  else if (/disease|pest|leaf|disease|कीट|रोग/.test(text)) { topic = "Crop health"; answer = "Inspect leaves from the lower canopy first. Upload a clear leaf photo in the screening module, then consult an agronomist before applying treatment."; }
  else if (/fertili|npk|soil|fertilizer|खाद|मिट्टी/.test(text)) {
    topic = "Soil nutrition";
    answer = "Use a soil test to guide nutrient rates. Split fertilizer applications and use compost to support organic matter and water retention.";
    if (hasNutrients) answer += ` The entered NPK readings are ${nutrients.join("/")} mg/kg (average ${nutrientAverage.toFixed(0)}); confirm them against a recent lab test before changing rates.`;
    if (Number.isFinite(field.ph)) answer += ` The entered pH is ${number(field.ph, 0)}.`;
  }
  else if (/weather|rain|forecast|mausam|बारिश/.test(text)) { topic = "Weather"; answer = "Review live weather before irrigation, spraying, or harvesting. Avoid spraying ahead of rain and plan field work in dry forecast windows."; }
  else if (/market|price|mandi|profit|बाजार/.test(text)) { topic = "Farm economics"; answer = "Compare market rates with your cost and expected yield before selling. Keep seed, fertilizer, labour, and transport expenses updated in Farm Operations."; }
  if (Number.isFinite(humidity) && /disease|pest|leaf|कीट|रोग/.test(text)) answer += ` The entered humidity is ${humidity}%; monitor closely when foliage stays damp.`;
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
  const demand = Math.max(0, Math.round(55 + (temperature - 25) * 2 - humidity / 5 - rainfall / 8 - moisture / 3));
  const urgency = demand > 35 ? "High" : demand > 18 ? "Medium" : "Low";
  res.json({ litersPerAcre: demand * 100, urgency, message: demand > 18 ? "Irrigate early morning or after sunset to reduce evaporation." : "Soil moisture is adequate; monitor again tomorrow." });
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
    limitation: "Prototype planning estimate with illustrative crop/stage factors. It is not calibrated to local soil texture, crop coefficients, irrigation system efficiency, or field trials; check soil and local agronomy guidance before applying water."
  });
});

app.post("/api/disease-risk", (req, res) => {
  const temperature = number(req.body?.temperature, 28);
  const humidity = number(req.body?.humidity, 60);
  const moisture = number(req.body?.moisture, 45);
  const riskScore = Math.max(8, Math.min(92, Math.round((humidity - 42) * 1.2 + (moisture - 25) * 0.55 + (temperature > 31 ? 9 : 0))));
  const level = riskScore >= 65 ? "High" : riskScore >= 35 ? "Medium" : "Low";
  const disease = humidity > 75 ? "Fungal leaf spot" : temperature > 33 ? "Heat stress" : "No dominant risk";
  const action = level === "High"
    ? "Inspect lower leaves today, improve airflow, and consult a local agronomist before treatment."
    : level === "Medium"
      ? "Check leaves every two days and avoid wetting foliage during irrigation."
      : "Current conditions are stable. Continue weekly crop scouting.";
  res.json({ level, score: riskScore, disease, action, scannedAt: new Date().toISOString() });
});

app.get("/api/market-prices", (_req, res) => {
  res.json({
    market: "Indicative local market rates",
    updated: new Date().toISOString(),
    prices: [
      { crop: "Rice", price: 2350, unit: "₹ / quintal", trend: "+2.4%", direction: "up" },
      { crop: "Maize", price: 2180, unit: "₹ / quintal", trend: "+0.8%", direction: "up" },
      { crop: "Cotton", price: 6900, unit: "₹ / quintal", trend: "-1.1%", direction: "down" }
    ]
  });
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
