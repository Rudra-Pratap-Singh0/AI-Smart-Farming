import { useCallback, useEffect, useMemo, useState } from "react";

export default function IrrigationPlanner({ apiUrl, onApplyPlan }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [manualMoisture, setManualMoisture] = useState(45);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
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
    if (!token) { setFields([]); setFieldId(""); return; }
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

  const createPlan = async () => {
    if (!fieldId || loading) return;
    setLoading(true);
    setError("");
    setPlan(null);
    try {
      const response = await fetch(`${apiUrl}/api/irrigation-plan`, { method: "POST", headers, body: JSON.stringify({ fieldId, manualMoisture: Number(manualMoisture) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create an irrigation plan.");
      setPlan(data);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  };

  if (!token) return <section className="irrigation-planner" id="water-plan"><p className="eyebrow">CROP-AWARE IRRIGATION · FR-32</p><h2>Sign in to plan watering by field.</h2></section>;

  return <section className="irrigation-planner" id="water-plan" aria-labelledby="irrigation-plan-title">
    <div className="phase-heading"><p className="eyebrow">CROP-AWARE IRRIGATION · FR-32</p><h2 id="irrigation-plan-title">Plan water by crop, stage, and field.</h2><p>Uses the saved crop stage, recent sensor moisture when available, and local forecast data.</p></div>
    <div className="irrigation-plan-grid">
      <article className="panel irrigation-plan-controls">
        <label htmlFor="irrigation-field">Farm field</label>
        <select id="irrigation-field" value={fieldId} onChange={(event) => { setFieldId(event.target.value); setPlan(null); }}>
          {fields.map((field) => <option value={field.id} key={field.id}>{field.name} · {field.crop} · {field.stage}</option>)}
        </select>
        <label htmlFor="manual-moisture">Fallback soil moisture <b>{manualMoisture}%</b></label>
        <input id="manual-moisture" type="range" min="0" max="100" value={manualMoisture} onChange={(event) => setManualMoisture(event.target.value)} />
        <small>Used only when this field has no sensor moisture reading from the last 24 hours.</small>
        <button type="button" onClick={createPlan} disabled={loading || !fieldId}>{loading ? "Calculating…" : "Create irrigation estimate"}</button>
        {!fields.length && <p className="empty">Add a field in Farm & Field Management first.</p>}
      </article>
      <article className="panel irrigation-plan-result">
        {plan ? <>
          <div className="irrigation-result-head"><div><p className="eyebrow">{plan.field.name} · {plan.field.crop} · {plan.field.stage}</p><h3>{plan.urgency} priority</h3></div><button type="button" className="outline-button" onClick={() => onApplyPlan?.({ moisture: plan.inputs.moisturePercent, temperature: plan.inputs.temperatureC, humidity: plan.inputs.humidityPercent, rainfall: plan.inputs.forecastRainfallMm })}>Use readings in analysis</button></div>
          <div className="irrigation-amount"><b>{plan.litersPerAcre.toLocaleString()}</b><span>L / acre</span><small>About {plan.totalLiters.toLocaleString()} L for {plan.field.area} acres</small></div>
          <p className="irrigation-window">{plan.recommendedWindow}</p>
          <div className="irrigation-data-sources">{Object.entries(plan.dataSources).filter(([key]) => key !== "sensorRecordedAt").map(([key, value]) => <span key={key}>{key}: <b>{value}</b></span>)}</div>
          <details className="irrigation-calculation"><summary>View calculation assumptions</summary><p>Moisture: {plan.inputs.moisturePercent}% · Temperature: {plan.inputs.temperatureC}°C · Humidity: {plan.inputs.humidityPercent}% · Forecast rain: {plan.inputs.forecastRainfallMm} mm</p><p>Crop factor: {plan.inputs.cropFactor} · Stage factor: {plan.inputs.cropStageFactor} · Combined multiplier: {plan.explanation?.cropStageMultiplier ?? "—"}</p><ul><li>Soil-moisture demand: {plan.calculation.moistureDemandLitersPerAcre} L/acre</li><li>Heat adjustment: +{plan.calculation.heatAdjustmentLitersPerAcre} L/acre</li><li>Humidity relief: −{plan.calculation.humidityReliefLitersPerAcre} L/acre</li><li>Forecast-rain relief: −{plan.calculation.rainfallReliefLitersPerAcre} L/acre</li></ul>{plan.explanation?.factors && <><b>What raised or reduced the estimate</b><ul>{plan.explanation.factors.map((factor) => <li key={factor.name}>{factor.name} ({factor.value}): {factor.baseComponentLitersPerAcre} L/acre base component · approx. {factor.scaledContributionLitersPerAcre} L/acre after crop/stage multiplier · {factor.effect}</li>)}</ul><small>{plan.explanation.limitation}</small></>}<small>{plan.limitation}</small></details>
        </> : <div className="empty">Choose a saved field and create an estimate. Recent sensor readings are used automatically when available.</div>}
      </article>
    </div>
    {error && <p className="irrigation-plan-error" role="alert">{error}</p>}
  </section>;
}
