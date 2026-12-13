import { useCallback, useEffect, useMemo, useState } from "react";

const emptyResult = { nitrogen: "", phosphorus: "", potassium: "", ph: "", organicMatter: "", sampledOn: "", labName: "" };
const csvTemplate = "sampledOn,nitrogen,phosphorus,potassium,ph,organicMatter,labName\n2024-04-15,42,18,155,6.4,2.1,Example Soil Lab\n";

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell); if (row.some((value) => value.trim())) rows.push(row); row = []; cell = "";
    } else cell += character;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted value.");
  row.push(cell); if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function normalizeCsvHeader(header) {
  const key = header.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases = { sampledOn: ["sampledon", "sampledate", "date"], nitrogen: ["nitrogen", "n", "nitrogenmgkg"], phosphorus: ["phosphorus", "p", "phosphorusmgkg"], potassium: ["potassium", "k", "potassiummgkg"], ph: ["ph", "soilph"], organicMatter: ["organicmatter", "om"], labName: ["labname", "lab", "laboratory"] };
  return Object.entries(aliases).find(([, values]) => values.includes(key))?.[0] || "";
}

function validateCsvRecord(record) {
  const sampledAt = Date.parse(`${record.sampledOn}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.sampledOn) || !Number.isFinite(sampledAt) || new Date(sampledAt).toISOString().slice(0, 10) !== record.sampledOn || record.sampledOn > todayLocal()) return "Sample date must be a valid past or current date (YYYY-MM-DD).";
  for (const field of ["nitrogen", "phosphorus", "potassium", "ph"]) if (record[field] === "" || !Number.isFinite(Number(record[field]))) return `Enter a numeric ${field} value.`;
  if ([record.nitrogen, record.phosphorus, record.potassium].some((value) => Number(value) < 0 || Number(value) > 10000)) return "NPK values must be 0–10000 mg/kg.";
  if (Number(record.ph) < 0 || Number(record.ph) > 14) return "pH must be between 0 and 14.";
  if (record.organicMatter !== "" && (!Number.isFinite(Number(record.organicMatter)) || Number(record.organicMatter) < 0 || Number(record.organicMatter) > 100)) return "Organic matter must be 0–100%.";
  return "";
}

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function TrendChart({ title, tests, field }) {
  const series = tests.map((test) => Number(test[field]));
  const min = Math.min(...series);
  const max = Math.max(...series);
  const points = series.map((value, index) => ({
    x: series.length === 1 ? 200 : 20 + (index * 360) / (series.length - 1),
    y: max === min ? 40 : 68 - ((value - min) / (max - min)) * 56,
    value
  }));
  const path = points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  const first = series[0];
  const latest = series.at(-1);
  const change = latest - first;
  return <article className="soil-trend-card">
    <div><b>{title}</b><small>First: {first} · Latest: {latest}{tests.length > 1 ? ` · Change: ${change > 0 ? "+" : ""}${Number(change.toFixed(2))}` : ""}</small></div>
    <svg viewBox="0 0 400 84" role="img" aria-label={`${title} trend across ${tests.length} soil tests`}>
      <line x1="20" y1="68" x2="380" y2="68" />
      <path d={path} />
      {points.map((point, index) => <circle key={`${tests[index].id}-${field}`} cx={point.x} cy={point.y} r="4"><title>{tests[index].sampledOn}: {point.value}</title></circle>)}
    </svg>
  </article>;
}

export default function SoilTestHistory({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [tests, setTests] = useState([]);
  const [form, setForm] = useState({ ...emptyResult, sampledOn: todayLocal() });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [csvPreview, setCsvPreview] = useState([]);
  const [csvErrors, setCsvErrors] = useState([]);
  const [csvFileName, setCsvFileName] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

  useEffect(() => {
    const syncToken = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", syncToken);
    window.addEventListener("storage", syncToken);
    return () => {
      window.removeEventListener("farmer-auth-changed", syncToken);
      window.removeEventListener("storage", syncToken);
    };
  }, []);

  const loadFields = useCallback(async () => {
    if (!token) { setFields([]); setFieldId(""); setTests([]); return; }
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your fields.");
      setFields(data);
      setFieldId((current) => data.some((field) => field.id === current) ? current : data[0]?.id || "");
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  }, [apiUrl, headers, token]);

  useEffect(() => { loadFields(); }, [loadFields]);

  const loadTests = useCallback(async () => {
    if (!fieldId || !token) { setTests([]); return; }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/soil-tests`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load soil-test history.");
      setTests(data);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, fieldId, headers, token]);

  useEffect(() => { loadTests(); }, [loadTests]);

  const saveResult = async (event) => {
    event.preventDefault();
    if (!fieldId || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/soil-tests`, { method: "POST", headers, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the soil-test result.");
      setTests((current) => [...current, data].sort((a, b) => a.sampledOn.localeCompare(b.sampledOn)));
      setMessage("Lab result saved to this field's history.");
      setForm({ ...emptyResult, sampledOn: todayLocal() });
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setSaving(false);
    }
  };

  const reviewCsv = async (event) => {
    const file = event.target.files?.[0];
    setCsvPreview([]); setCsvErrors([]); setCsvFileName(file?.name || ""); setError(""); setMessage("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 1024 * 1024) { setCsvErrors(["Choose a CSV file up to 1 MB."]); event.target.value = ""; return; }
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error("CSV needs a header and at least one data row.");
      if (rows.length > 101) throw new Error("Import up to 100 soil-test rows at a time.");
      const headers = rows[0].map(normalizeCsvHeader);
      const required = ["sampledOn", "nitrogen", "phosphorus", "potassium", "ph"];
      if (required.some((field) => !headers.includes(field))) throw new Error("CSV must include sampledOn, nitrogen, phosphorus, potassium, and ph columns.");
      const records = rows.slice(1).map((cells) => Object.fromEntries(headers.flatMap((field, index) => field ? [[field, cells[index]?.trim() || ""]] : [])));
      const errors = records.flatMap((record, index) => { const issue = validateCsvRecord(record); return issue ? [`Row ${index + 2}: ${issue}`] : []; });
      setCsvPreview(records); setCsvErrors(errors);
    } catch (parseError) { setCsvErrors([parseError.message || "Could not read this CSV file."]); }
    event.target.value = "";
  };

  const importCsv = async () => {
    if (!fieldId || !csvPreview.length || csvErrors.length || importingCsv) return;
    setImportingCsv(true); setError(""); setMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/soil-tests/import`, { method: "POST", headers, body: JSON.stringify({ records: csvPreview }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not import soil-test rows.");
      setTests((current) => [...current, ...data.tests].sort((a, b) => a.sampledOn.localeCompare(b.sampledOn)));
      setMessage(`${data.imported} soil result${data.imported === 1 ? "" : "s"} imported${data.duplicatesSkipped ? `; ${data.duplicatesSkipped} duplicate${data.duplicatesSkipped === 1 ? "" : "s"} skipped` : ""}.`);
      setCsvPreview([]); setCsvErrors([]); setCsvFileName("");
    } catch (importError) { setError(importError.message || "Could not import soil-test rows."); }
    finally { setImportingCsv(false); }
  };

  const selectedField = fields.find((field) => field.id === fieldId);
  const chartTests = tests.length > 8 ? tests.slice(-8) : tests;
  if (!token) return <section className="soil-history" id="soil-history"><p className="eyebrow">SOIL TEST HISTORY · FR-42</p><h2>Sign in to save field soil tests.</h2></section>;

  return <section className="soil-history" id="soil-history" aria-labelledby="soil-history-title">
    <div className="phase-heading"><p className="eyebrow">SOIL TEST HISTORY · FR-42</p><h2 id="soil-history-title">Track soil results season to season.</h2><p>Enter values from a lab report to compare NPK and pH trends for each field.</p></div>
    <div className="soil-history-grid">
      <article className="panel soil-test-form"><p className="eyebrow">ADD LAB RESULT</p>
        <form onSubmit={saveResult}>
          <label htmlFor="soil-field">Field</label><select id="soil-field" value={fieldId} onChange={(event) => setFieldId(event.target.value)} required>{fields.map((field) => <option value={field.id} key={field.id}>{field.name}</option>)}</select>
          <label htmlFor="soil-sampled-on">Sample date</label><input id="soil-sampled-on" type="date" max={todayLocal()} required value={form.sampledOn} onChange={(event) => setForm({ ...form, sampledOn: event.target.value })} />
          <div className="soil-input-grid">
            <label>Nitrogen (mg/kg)<input type="number" min="0" max="10000" step="any" required value={form.nitrogen} onChange={(event) => setForm({ ...form, nitrogen: event.target.value })} /></label>
            <label>Phosphorus (mg/kg)<input type="number" min="0" max="10000" step="any" required value={form.phosphorus} onChange={(event) => setForm({ ...form, phosphorus: event.target.value })} /></label>
            <label>Potassium (mg/kg)<input type="number" min="0" max="10000" step="any" required value={form.potassium} onChange={(event) => setForm({ ...form, potassium: event.target.value })} /></label>
            <label>pH<input type="number" min="0" max="14" step="0.1" required value={form.ph} onChange={(event) => setForm({ ...form, ph: event.target.value })} /></label>
          </div>
          <label>Organic matter (%) · optional<input type="number" min="0" max="100" step="any" value={form.organicMatter} onChange={(event) => setForm({ ...form, organicMatter: event.target.value })} /></label>
          <label>Laboratory name · optional<input maxLength="120" value={form.labName} onChange={(event) => setForm({ ...form, labName: event.target.value })} /></label>
          <button type="submit" disabled={saving || !fieldId || !fields.length}>{saving ? "Saving…" : "Save lab result"}</button>
        </form>
        {message && <p className="soil-success" role="status">{message}</p>}
        <div className="soil-csv-import"><div><b>Import a lab CSV</b><a href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate)}`} download="soil-test-template.csv">Download template</a></div><label htmlFor="soil-csv-file">CSV file · up to 100 rows, 1 MB<input id="soil-csv-file" type="file" accept=".csv,text/csv" onChange={reviewCsv} /></label>{csvFileName && <small>Reviewing {csvFileName} · {csvPreview.length} row(s)</small>}{csvErrors.length > 0 && <ul className="soil-csv-errors">{csvErrors.map((issue) => <li key={issue}>{issue}</li>)}</ul>}{csvPreview.length > 0 && <><div className="soil-csv-preview"><b>Preview before saving</b><small>{csvPreview.length} rows · units assumed NPK mg/kg, pH, organic matter %</small><div>{csvPreview.map((row, index) => <span key={`${row.sampledOn}-${index}`}>{row.sampledOn} · {row.labName || "Lab unspecified"} · N {row.nitrogen} · P {row.phosphorus} · K {row.potassium} · pH {row.ph} · OM {row.organicMatter || "not reported"}</span>)}</div></div><button type="button" onClick={importCsv} disabled={Boolean(csvErrors.length) || importingCsv || !fieldId}>{importingCsv ? "Importing…" : `Import ${csvPreview.length} reviewed row(s)`}</button></>}</div>
      </article>
      <article className="panel soil-history-view"><div className="card-title"><div><p className="eyebrow">FIELD HISTORY</p><h3>{selectedField?.name || "Choose a field"}</h3></div><span>{tests.length} test{tests.length === 1 ? "" : "s"}</span></div>
        {loading ? <p>Loading soil history…</p> : chartTests.length ? <>
          <div className="soil-trend-grid"><TrendChart title="Nitrogen · mg/kg" tests={chartTests} field="nitrogen" /><TrendChart title="Phosphorus · mg/kg" tests={chartTests} field="phosphorus" /><TrendChart title="Potassium · mg/kg" tests={chartTests} field="potassium" /><TrendChart title="pH" tests={chartTests} field="ph" /></div>
          <div className="soil-test-list">{[...tests].reverse().map((test) => <div key={test.id}><span><b>{new Date(`${test.sampledOn}T00:00:00`).toLocaleDateString()}</b><small>{test.labName || "Lab not specified"}</small></span><span>N {test.nitrogen} · P {test.phosphorus} · K {test.potassium} mg/kg · pH {test.ph}{test.organicMatter !== undefined ? ` · OM ${test.organicMatter}%` : ""}</span></div>)}</div>
        </> : <div className="empty">{fields.length ? "No lab results for this field yet. Add a result to begin its trend." : "Add a field before recording soil tests."}</div>}
      </article>
    </div>
    <small className="soil-history-note">CSV rows use NPK in mg/kg, pH on a 0–14 scale, and organic matter as a percentage. PDF/image extraction and automatic unit conversion are not included; use consistent lab units for meaningful trends.</small>
    {error && <p className="soil-history-error" role="alert">{error}</p>}
  </section>;
}
