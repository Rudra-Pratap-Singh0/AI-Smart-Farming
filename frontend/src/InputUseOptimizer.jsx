import { useCallback, useEffect, useMemo, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage.js";
import "./input-use-optimizer.css";

const newPlan = (name) => ({ id: crypto.randomUUID(), name, seedKgPerAcre: "", seedPricePerKg: "", fertilizerKgPerAcre: "", fertilizerPricePerKg: "", waterLitersPerAcre: "", waterPricePer1000L: "" });
const defaultPlans = () => [newPlan("Plan A"), newPlan("Plan B")];

export default function InputUseOptimizer({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [plans, setPlans] = useState(defaultPlans);
  const [savedPlanSets, setSavedPlanSets] = useState({});
  const [planSetName, setPlanSetName] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [error, setError] = useState("");
  const [compared, setCompared] = useState(false);
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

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
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("farm-fields-changed", loadFields);
    loadFields();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); window.removeEventListener("farm-fields-changed", loadFields); };
  }, [loadFields]);

  useEffect(() => {
    const saved = readOffline(token, "input-optimizer-plans", {});
    setSavedPlanSets(saved);
    setPlans(fieldId && saved[fieldId]?.length ? saved[fieldId][0].plans : defaultPlans());
    setCompared(false);
  }, [token, fieldId]);

  const updatePlan = (id, key, value) => { setCompared(false); setPlans((items) => items.map((plan) => plan.id === id ? { ...plan, [key]: value } : plan)); };
  const field = fields.find((item) => item.id === fieldId);
  const prepared = plans.map((plan) => {
    const keys = ["seedKgPerAcre", "seedPricePerKg", "fertilizerKgPerAcre", "fertilizerPricePerKg", "waterLitersPerAcre", "waterPricePer1000L"];
    if (keys.some((key) => plan[key] === "" || !Number.isFinite(Number(plan[key])) || Number(plan[key]) < 0)) return null;
    const area = Number(field?.area || 0);
    const seedKg = Number(plan.seedKgPerAcre) * area;
    const fertilizerKg = Number(plan.fertilizerKgPerAcre) * area;
    const waterLiters = Number(plan.waterLitersPerAcre) * area;
    const seedCost = seedKg * Number(plan.seedPricePerKg);
    const fertilizerCost = fertilizerKg * Number(plan.fertilizerPricePerKg);
    const waterCost = waterLiters / 1000 * Number(plan.waterPricePer1000L);
    return { id: plan.id, name: plan.name, seedKg, fertilizerKg, waterLiters, seedCost, fertilizerCost, waterCost, totalCost: seedCost + fertilizerCost + waterCost };
  });
  const compare = (event) => {
    event.preventDefault(); setError("");
    if (!field) return setError("Select a saved field before comparing plans.");
    if (prepared.some((plan) => !plan)) return setError("Complete all quantity and price values for every plan before comparing.");
    setCompared(true);
  };
  const addPlan = () => { if (plans.length < 4) { setPlans((items) => [...items, newPlan(`Plan ${String.fromCharCode(65 + items.length)}`)]); setCompared(false); } };
  const removePlan = (id) => { if (plans.length > 2) { setPlans((items) => items.filter((plan) => plan.id !== id)); setCompared(false); } };
  const savePlanSet = () => {
    if (!field || !compared) return;
    const name = planSetName.trim() || `Comparison · ${new Date().toLocaleDateString()}`;
    const next = { ...savedPlanSets, [field.id]: [{ id: crypto.randomUUID(), name, plans: plans.map((plan) => ({ ...plan })), createdAt: new Date().toISOString() }, ...(savedPlanSets[field.id] || [])].slice(0, 20) };
    setSavedPlanSets(next);
    writeOffline(token, "input-optimizer-plans", next);
    setPlanSetName("");
    setSaveNotice("Comparison saved on this device for your account.");
  };
  const loadPlanSet = (set) => { setPlans(set.plans.map((plan) => ({ ...plan }))); setCompared(false); setSaveNotice(`Loaded “${set.name}”. Compare again to refresh totals.`); };
  const deletePlanSet = (setId) => {
    const next = { ...savedPlanSets, [fieldId]: (savedPlanSets[fieldId] || []).filter((set) => set.id !== setId) };
    setSavedPlanSets(next);
    writeOffline(token, "input-optimizer-plans", next);
  };
  const money = (value) => `₹${Math.round(value).toLocaleString("en-IN")}`;
  const relative = (value, baseline) => baseline === 0 ? (value === 0 ? "same as reference" : "reference is zero") : `${value <= baseline ? "−" : "+"}${Math.abs(Math.round((value - baseline) / baseline * 100))}% vs reference`;

  if (!token) return <section className="input-optimizer" id="input-optimizer"><p className="eyebrow">INPUT-USE COMPARISON · FR-45</p><h2>Sign in to compare field input plans.</h2></section>;
  return <section className="input-optimizer" id="input-optimizer" aria-labelledby="input-optimizer-title">
    <div className="phase-heading"><p className="eyebrow">INPUT-USE COMPARISON · FR-45</p><h2 id="input-optimizer-title">Compare input quantities, costs, and resource use.</h2><p>Enter alternatives for a saved field. The comparison uses your quantities and prices, without inserting market assumptions.</p></div>
    <form className="panel optimizer-form" onSubmit={compare}>
      <div className="optimizer-controls"><label>Farm field<select value={fieldId} onChange={(event) => { setFieldId(event.target.value); setCompared(false); }}><option value="">Select field</option>{fields.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.crop} · {item.area} acres</option>)}</select></label><span>{field ? `${field.crop} · ${field.area} acres` : "Add a field first"}</span></div>
      <div className="optimizer-plans">{plans.map((plan, index) => <fieldset className="optimizer-plan" key={plan.id}><legend><input aria-label={`Plan ${index + 1} name`} maxLength={40} value={plan.name} onChange={(event) => updatePlan(plan.id, "name", event.target.value)} />{index === 0 && <small>Reference plan</small>}</legend>{plans.length > 2 && <button className="remove-plan" type="button" onClick={() => removePlan(plan.id)} aria-label={`Remove ${plan.name}`}>Remove</button>}<div className="optimizer-inputs"><label>Seed <span>kg / acre</span><input type="number" min="0" step="any" value={plan.seedKgPerAcre} onChange={(event) => updatePlan(plan.id, "seedKgPerAcre", event.target.value)} /></label><label>Seed price <span>₹ / kg</span><input type="number" min="0" step="any" value={plan.seedPricePerKg} onChange={(event) => updatePlan(plan.id, "seedPricePerKg", event.target.value)} /></label><label>Fertilizer <span>kg / acre</span><input type="number" min="0" step="any" value={plan.fertilizerKgPerAcre} onChange={(event) => updatePlan(plan.id, "fertilizerKgPerAcre", event.target.value)} /></label><label>Fertilizer price <span>₹ / kg</span><input type="number" min="0" step="any" value={plan.fertilizerPricePerKg} onChange={(event) => updatePlan(plan.id, "fertilizerPricePerKg", event.target.value)} /></label><label>Irrigation water <span>L / acre / season</span><input type="number" min="0" step="any" value={plan.waterLitersPerAcre} onChange={(event) => updatePlan(plan.id, "waterLitersPerAcre", event.target.value)} /></label><label>Water cost <span>₹ / 1,000 L</span><input type="number" min="0" step="any" value={plan.waterPricePer1000L} onChange={(event) => updatePlan(plan.id, "waterPricePer1000L", event.target.value)} /></label></div></fieldset>)}</div>
      <div className="optimizer-actions"><button type="button" className="outline-button" onClick={addPlan} disabled={plans.length >= 4}>+ Add plan</button><button type="submit">Compare plans</button>{compared && <><input className="optimizer-save-name" aria-label="Saved comparison name" maxLength={60} value={planSetName} onChange={(event) => setPlanSetName(event.target.value)} placeholder="Name this comparison" /><button type="button" className="outline-button" onClick={savePlanSet}>Save comparison</button></>}</div>
      {!fields.length && <p className="empty">Save a field in Farm & Field Management first.</p>}
    </form>
    {saveNotice && <p className="optimizer-save-notice" role="status">{saveNotice}</p>}
    {field && (savedPlanSets[field.id] || []).length > 0 && <article className="panel optimizer-saved"><h3>Saved comparisons · {field.name}</h3><p>Stored on this device under your signed-in account.</p>{savedPlanSets[field.id].map((set) => <div className="optimizer-saved-row" key={set.id}><span><b>{set.name}</b><small>{new Date(set.createdAt).toLocaleString()}</small></span><button type="button" className="outline-button" onClick={() => loadPlanSet(set)}>Load</button><button type="button" className="remove-plan" onClick={() => deletePlanSet(set.id)}>Delete</button></div>)}</article>}
    {compared && <article className="panel optimizer-results"><p className="eyebrow">FIELD COMPARISON · {field.name} · {field.crop} · {field.area} ACRES</p><div className="optimizer-result-grid">{prepared.filter(Boolean).map((plan) => <section key={plan.id}><h3>{plan.name}</h3><b className="optimizer-cost">{money(plan.totalCost)}<small> estimated listed input cost</small></b><dl><div><dt>Seed</dt><dd>{plan.seedKg.toLocaleString()} kg · {money(plan.seedCost)}</dd></div><div><dt>Fertilizer</dt><dd>{plan.fertilizerKg.toLocaleString()} kg · {money(plan.fertilizerCost)}</dd></div><div><dt>Water</dt><dd>{plan.waterLiters.toLocaleString()} L · {money(plan.waterCost)}</dd></div></dl></section>)}</div><div className="optimizer-impact"><b>Resource-use comparison against {prepared.find(Boolean)?.name}</b>{prepared.filter(Boolean).slice(1).map((plan) => { const baseline = prepared.find(Boolean); return <p key={plan.id}><b>{plan.name}:</b> seed {relative(plan.seedKg, baseline.seedKg)}, fertilizer {relative(plan.fertilizerKg, baseline.fertilizerKg)}, irrigation water {relative(plan.waterLiters, baseline.waterLiters)}, listed cost {relative(plan.totalCost, baseline.totalCost)}.</p>; })}</div><small className="optimizer-limitation">These are arithmetic comparisons of farmer-entered quantities and prices. Lower input use does not prove the plan is agronomically adequate or will produce a better yield. Confirm seed rate, nutrient needs, and irrigation with local agronomic guidance before applying.</small></article>}
    {error && <p className="optimizer-error" role="alert">{error}</p>}
  </section>;
}
