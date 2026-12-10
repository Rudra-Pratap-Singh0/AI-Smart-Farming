import { useCallback, useEffect, useMemo, useState } from "react";

const emptyResult = { nitrogen: "", phosphorus: "", potassium: "", ph: "", organicMatter: "", sampledOn: "", labName: "" };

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
      </article>
      <article className="panel soil-history-view"><div className="card-title"><div><p className="eyebrow">FIELD HISTORY</p><h3>{selectedField?.name || "Choose a field"}</h3></div><span>{tests.length} test{tests.length === 1 ? "" : "s"}</span></div>
        {loading ? <p>Loading soil history…</p> : chartTests.length ? <>
          <div className="soil-trend-grid"><TrendChart title="Nitrogen · mg/kg" tests={chartTests} field="nitrogen" /><TrendChart title="Phosphorus · mg/kg" tests={chartTests} field="phosphorus" /><TrendChart title="Potassium · mg/kg" tests={chartTests} field="potassium" /><TrendChart title="pH" tests={chartTests} field="ph" /></div>
          <div className="soil-test-list">{[...tests].reverse().map((test) => <div key={test.id}><span><b>{new Date(`${test.sampledOn}T00:00:00`).toLocaleDateString()}</b><small>{test.labName || "Lab not specified"}</small></span><span>N {test.nitrogen} · P {test.phosphorus} · K {test.potassium} mg/kg · pH {test.ph}{test.organicMatter !== undefined ? ` · OM ${test.organicMatter}%` : ""}</span></div>)}</div>
        </> : <div className="empty">{fields.length ? "No lab results for this field yet. Add a result to begin its trend." : "Add a field before recording soil tests."}</div>}
      </article>
    </div>
    <small className="soil-history-note">Results are entered from lab reports; file upload and automatic report extraction are not included yet. Use the same lab units for meaningful trends.</small>
    {error && <p className="soil-history-error" role="alert">{error}</p>}
  </section>;
}
