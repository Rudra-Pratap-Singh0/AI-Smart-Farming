import { useCallback, useEffect, useMemo, useState } from "react";
import "./post-harvest.css";

const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const emptyPlan = () => ({ season: String(new Date().getFullYear()), plannedHarvestDate: "", actualHarvestDate: "", expectedQuantityKg: "", harvestedQuantityKg: "", storageType: "Not selected", storageCapacityKg: "", moistureChecked: false, spoilageRisk: "Not assessed", transportMethod: "Not planned", pickupDate: "", destination: "", notes: "" });

export default function PostHarvestPlanner({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [form, setForm] = useState(emptyPlan);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

  const loadFields = useCallback(async () => {
    if (!token) { setFields([]); setFieldId(""); return; }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your fields.");
      setFields(data);
      setFieldId((current) => data.some((field) => field.id === current) ? current : data[0]?.id || "");
    } catch (requestError) { setError(requestError.message || "Could not reach the farm service."); }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    const syncToken = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", syncToken);
    window.addEventListener("storage", syncToken);
    window.addEventListener("farm-fields-changed", loadFields);
    loadFields();
    return () => { window.removeEventListener("farmer-auth-changed", syncToken); window.removeEventListener("storage", syncToken); window.removeEventListener("farm-fields-changed", loadFields); };
  }, [loadFields]);

  useEffect(() => { setForm(emptyPlan()); setSaved(null); setError(""); }, [fieldId]);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const loadSeason = async () => {
    if (!fieldId || !form.season) return;
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/post-harvest?season=${form.season}`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load the saved plan.");
      const record = data[0] || null;
      setSaved(record);
      if (record) setForm(Object.fromEntries(Object.keys(emptyPlan()).map((key) => [key, typeof emptyPlan()[key] === "boolean" ? record[key] === true : record[key] ?? ""]).map(([key, value]) => [key, key === "season" ? String(value) : value])));
    } catch (requestError) { setError(requestError.message || "Could not load the saved plan."); }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!fieldId || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/post-harvest`, { method: "PUT", headers, body: JSON.stringify({ ...form, season: Number(form.season) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the post-harvest plan.");
      setSaved(data);
    } catch (requestError) { setError(requestError.message || "Could not save the plan."); }
    finally { setSaving(false); }
  };
  const field = fields.find((item) => item.id === fieldId);
  const readinessItems = saved ? [
    ["Harvest quantity recorded", saved.readiness.quantityRecorded],
    ["Storage option selected", saved.readiness.storageSelected],
    ["Capacity entered", saved.readiness.capacityKnown],
    ["Moisture checked", saved.readiness.moistureChecked],
    ["Transport and pickup date planned", saved.readiness.transportPlanned]
  ] : [];

  if (!token) return <section className="post-harvest" id="post-harvest"><p className="eyebrow">POST-HARVEST PLANNING · FR-46</p><h2>Sign in to plan storage and transport by field.</h2></section>;
  return <section className="post-harvest" id="post-harvest" aria-labelledby="post-harvest-title">
    <div className="phase-heading"><p className="eyebrow">POST-HARVEST PLANNING · FR-46</p><h2 id="post-harvest-title">Prepare harvest handling, storage, and transport.</h2><p>Record your harvest window and quantities, storage capacity, moisture check, and pickup plan. The checklist tracks missing details; it does not predict spoilage.</p></div>
    <form className="panel post-harvest-form" onSubmit={save}>
      <div className="post-harvest-controls"><label>Farm field<select value={fieldId} onChange={(event) => setFieldId(event.target.value)}><option value="">Select field</option>{fields.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.crop} · {item.area} acres</option>)}</select></label><label>Season year<input required type="number" min="2000" max="2100" value={form.season} onChange={(event) => { update("season", event.target.value); setSaved(null); }} /></label><button type="button" className="outline-button" onClick={loadSeason} disabled={!fieldId}>Load saved season</button></div>
      <div className="post-harvest-fields">
        <label>Planned harvest date<input type="date" value={form.plannedHarvestDate} onChange={(event) => update("plannedHarvestDate", event.target.value)} /></label>
        <label>Actual harvest date<input type="date" max={localDate()} value={form.actualHarvestDate} onChange={(event) => update("actualHarvestDate", event.target.value)} /></label>
        <label>Expected quantity <span>kg</span><input type="number" min="0" step="any" value={form.expectedQuantityKg} onChange={(event) => update("expectedQuantityKg", event.target.value)} /></label>
        <label>Harvested quantity <span>kg</span><input type="number" min="0" step="any" value={form.harvestedQuantityKg} onChange={(event) => update("harvestedQuantityKg", event.target.value)} /></label>
        <label>Storage type<select value={form.storageType} onChange={(event) => update("storageType", event.target.value)}><option>Not selected</option><option>Dry on-farm store</option><option>Warehouse</option><option>Cold storage</option><option>Other</option></select></label>
        <label>Storage capacity <span>kg</span><input type="number" min="0" step="any" value={form.storageCapacityKg} onChange={(event) => update("storageCapacityKg", event.target.value)} /></label>
        <label>Farmer-assessed spoilage risk<select value={form.spoilageRisk} onChange={(event) => update("spoilageRisk", event.target.value)}><option>Not assessed</option><option>Low</option><option>Medium</option><option>High</option></select></label>
        <label>Transport method<select value={form.transportMethod} onChange={(event) => update("transportMethod", event.target.value)}><option>Not planned</option><option>Tractor/trolley</option><option>Truck</option><option>Other</option></select></label>
        <label>Pickup date<input type="date" value={form.pickupDate} onChange={(event) => update("pickupDate", event.target.value)} /></label>
        <label>Destination or buyer<input maxLength="120" value={form.destination} onChange={(event) => update("destination", event.target.value)} placeholder="Optional" /></label>
      </div>
      <label className="moisture-check"><input type="checkbox" checked={form.moistureChecked} onChange={(event) => update("moistureChecked", event.target.checked)} /> I checked crop/grain moisture before storage</label>
      <label className="post-harvest-notes">Handling notes<textarea rows="3" maxLength="500" value={form.notes} onChange={(event) => update("notes", event.target.value)} placeholder="Optional notes for this field and season" /></label>
      <button type="submit" disabled={saving || !fieldId}>{saving ? "Saving…" : "Save post-harvest plan"}</button>
      {!fields.length && <p className="empty">Create a field in Farm & Field Management to start.</p>}
    </form>
      {saved && <article className="panel post-harvest-readiness"><div><p className="eyebrow">{field?.name || saved.field.name} · {saved.field.crop} · {saved.season}</p><h3>Handling checklist</h3></div><ul>{readinessItems.map(([label, done]) => <li key={label} className={done ? "complete" : "pending"}><i>{done ? "✓" : "·"}</i>{label}</li>)}</ul>{saved.readiness.capacityShortfall && <p className="capacity-warning" role="status">Entered harvest quantity is greater than the storage capacity. Review your storage or transport arrangements.</p>}<small>Farmer-entered plan; the risk rating is not a modeled spoilage prediction. Updated {new Date(saved.updatedAt).toLocaleString()}.</small></article>}
    {error && <p className="post-harvest-error" role="alert">{error}</p>}
  </section>;
}
