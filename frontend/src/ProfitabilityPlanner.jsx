import { useCallback, useEffect, useMemo, useState } from "react";
import "./profitability.css";

const blank = { yieldKgPerAcre: "", pricePerQuintal: "", costPerAcre: "" };
const emptyPlan = () => ({ season: String(new Date().getFullYear()), planned: { ...blank }, actual: { ...blank } });

export default function ProfitabilityPlanner({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [form, setForm] = useState(emptyPlan);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [priceReference, setPriceReference] = useState(null);
  const [priceLoading, setPriceLoading] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

  const loadFields = useCallback(async () => {
    if (!token) { setFields([]); setFieldId(""); return; }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load fields.");
      setFields(data);
      setFieldId((current) => data.some((field) => field.id === current) ? current : data[0]?.id || "");
    } catch (requestError) { setError(requestError.message || "Could not reach the farming service."); }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("farm-fields-changed", loadFields);
    loadFields();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); window.removeEventListener("farm-fields-changed", loadFields); };
  }, [loadFields]);

  useEffect(() => { setResult(null); setForm(emptyPlan()); setError(""); setPriceReference(null); }, [fieldId]);

  const changeValue = (kind, key, value) => setForm((current) => ({ ...current, [kind]: { ...current[kind], [key]: value } }));
  const save = async (event) => {
    event.preventDefault();
    if (!fieldId || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/profitability`, { method: "PUT", headers, body: JSON.stringify({ ...form, season: Number(form.season) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the profitability record.");
      setResult(data);
    } catch (requestError) { setError(requestError.message || "Could not reach the farming service."); }
    finally { setSaving(false); }
  };
  const load = async () => {
    if (!fieldId || !form.season) return;
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/profitability?season=${form.season}`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load saved records.");
      const saved = data[0];
      setResult(saved || null);
      if (saved) setForm({ season: String(saved.season), planned: Object.fromEntries(Object.keys(blank).map((key) => [key, saved.planned[key] ?? ""])), actual: Object.fromEntries(Object.keys(blank).map((key) => [key, saved.actual[key] ?? ""])) });
    } catch (requestError) { setError(requestError.message || "Could not load saved records."); }
  };
  const loadPriceReference = async () => {
    if (!field?.crop) return;
    setPriceLoading(true); setError(""); setPriceReference(null);
    try {
      const params = new URLSearchParams({ commodity: field.crop });
      const response = await fetch(`${apiUrl}/api/market-prices?${params}`);
      const data = await response.json();
      if (!response.ok || !data.prices?.length) throw new Error(data.message || "No mandi reference is currently available for this crop.");
      setPriceReference(data);
    } catch (requestError) { setError(requestError.message || "Could not load a market reference."); }
    finally { setPriceLoading(false); }
  };
  const field = fields.find((item) => item.id === fieldId);
  const renderInputs = (kind, label) => <fieldset className="profit-entry"><legend>{label}</legend><label>Yield <span>kg / acre</span><input type="number" min="0" step="any" value={form[kind].yieldKgPerAcre} onChange={(event) => changeValue(kind, "yieldKgPerAcre", event.target.value)} /></label><label>Selling price <span>₹ / quintal</span><input type="number" min="0" step="any" value={form[kind].pricePerQuintal} onChange={(event) => changeValue(kind, "pricePerQuintal", event.target.value)} /></label><label>Cost <span>₹ / acre</span><input type="number" min="0" step="any" value={form[kind].costPerAcre} onChange={(event) => changeValue(kind, "costPerAcre", event.target.value)} /></label></fieldset>;
  const money = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

  if (!token) return <section className="profitability-planner" id="profitability"><p className="eyebrow">PROFITABILITY PLANNER · FR-43</p><h2>Sign in to compare crop costs and returns.</h2></section>;
  return <section className="profitability-planner" id="profitability" aria-labelledby="profitability-title">
    <div className="phase-heading"><p className="eyebrow">PROFITABILITY PLANNER · FR-43</p><h2 id="profitability-title">Compare your plan with harvest results.</h2><p>Figures use only the yield, selling price, cost, and field area you enter. No market-price assumptions are added.</p></div>
    <form className="panel profitability-form" onSubmit={save}>
      <div className="profit-controls"><label>Farm field<select value={fieldId} onChange={(event) => setFieldId(event.target.value)}>{fields.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.crop} · {item.area} acres</option>)}</select></label><label>Season year<input type="number" min="2000" max="2100" value={form.season} onChange={(event) => { setForm((current) => ({ ...current, season: event.target.value })); setResult(null); }} /></label><button type="button" className="outline-button" onClick={load} disabled={!fieldId}>Load saved season</button></div>
      {renderInputs("planned", "Planned estimate")}{renderInputs("actual", "Actual harvest")}
      <section className="profit-market-reference"><div><b>Optional mandi price reference</b><small>Fetches the latest reported AGMARKNET records for {field?.crop || "this field’s crop"}. No price is added until you choose to use it.</small></div><button type="button" className="outline-button" onClick={loadPriceReference} disabled={!field || priceLoading}>{priceLoading ? "Fetching…" : "Get crop market price"}</button>{priceReference && <div className={`profit-market-data ${priceReference.status}`}><span>{priceReference.status === "current" ? "Current source data" : "Stale source data"} · {priceReference.latestDate} · data.gov.in AGMARKNET</span>{priceReference.prices.slice(0, 3).map((row, index) => <p key={`${row.market}-${row.arrivalDate}-${index}`}>{row.market}, {row.state}: modal ₹{row.modalPrice.toLocaleString("en-IN")}/quintal (₹{row.minPrice.toLocaleString("en-IN")}–₹{row.maxPrice.toLocaleString("en-IN")}) <button type="button" className="use-reference" onClick={() => { setForm((current) => ({ ...current, planned: { ...current.planned, pricePerQuintal: String(row.modalPrice) } })); setResult(null); }}>Use in planned estimate</button></p>)}</div>}</section>
      <p className="profit-units">Revenue = yield × field area × price per quintal ÷ 100. Cost = cost per acre × field area. Break-even is cost per quintal at entered yield.</p>
      <button type="submit" disabled={saving || !fieldId}>{saving ? "Saving…" : "Save season record"}</button>
      {!fields.length && <p className="empty">Create a field in Farm & Field Management to start.</p>}
    </form>
    {result && <article className="panel profit-results"><div><p className="eyebrow">{result.field.name} · {result.field.crop} · {result.season}</p><h3>Entered figures summary</h3></div><div className="profit-comparison">{[["Planned estimate", result.plannedSummary], ["Actual harvest", result.actualSummary]].map(([label, summary]) => <section key={label}><h4>{label}</h4>{summary ? <dl><div><dt>Revenue</dt><dd>{money(summary.revenue)}</dd></div><div><dt>Total cost</dt><dd>{money(summary.cost)}</dd></div><div><dt>Profit / loss</dt><dd className={summary.profit < 0 ? "negative" : ""}>{money(summary.profit)}</dd></div><div><dt>Break-even price</dt><dd>{summary.breakEvenPricePerQuintal == null ? "—" : `${money(summary.breakEvenPricePerQuintal)} / quintal`}</dd></div><div><dt>ROI</dt><dd>{summary.roiPercent == null ? "—" : `${summary.roiPercent}%`}</dd></div><div><dt>Total yield</dt><dd>{summary.totalYieldKg.toLocaleString()} kg</dd></div></dl> : <p className="empty">No complete figures entered.</p>}</section>)}</div><small>Saved {new Date(result.updatedAt).toLocaleString()}. These are farmer-entered records and arithmetic summaries, not forecasts or verified market rates.</small></article>}
    {error && <p className="profit-error" role="alert">{error}</p>}
  </section>;
}
