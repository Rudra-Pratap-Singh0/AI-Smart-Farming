import { useCallback, useEffect, useMemo, useState } from "react";

export default function WeatherAlerts({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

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
    if (!token) { setFields([]); setFieldId(""); setResult(null); return; }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your fields.");
      setFields(data);
      setFieldId((current) => data.some((field) => field.id === current) ? current : data.find((field) => field.latitude != null && field.longitude != null)?.id || data[0]?.id || "");
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    loadFields();
    window.addEventListener("farm-fields-changed", loadFields);
    return () => window.removeEventListener("farm-fields-changed", loadFields);
  }, [loadFields]);

  const loadAlerts = useCallback(async () => {
    if (!fieldId || !token) { setResult(null); return; }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/weather-alerts`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load weather watches.");
      setResult(data);
      if (data.notificationsCreated > 0) window.dispatchEvent(new Event("farm-notifications-changed"));
    } catch (requestError) {
      setResult(null);
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, fieldId, headers, token]);

  useEffect(() => { loadAlerts(); }, [loadAlerts]);

  if (!token) return <section className="weather-alerts" id="weather-alerts"><p className="eyebrow">EXTREME-WEATHER WATCH · FR-41</p><h2>Sign in to see field weather watches.</h2></section>;

  return <section className="weather-alerts" id="weather-alerts" aria-labelledby="weather-alert-title">
    <div className="phase-heading"><p className="eyebrow">EXTREME-WEATHER WATCH · FR-41</p><h2 id="weather-alert-title">Check the forecast risks for each field.</h2><p>Location-specific watches for heat, frost, heavy rain, strong wind, and extended dry spells.</p></div>
    <article className="panel weather-alert-card">
      <div className="weather-alert-toolbar"><label htmlFor="weather-alert-field">Field</label><select id="weather-alert-field" value={fieldId} onChange={(event) => setFieldId(event.target.value)}>{fields.map((field) => <option key={field.id} value={field.id}>{field.name} · {field.crop}</option>)}</select><button type="button" className="refresh" onClick={loadAlerts} disabled={loading} aria-label="Refresh weather watches">↻</button></div>
      {loading ? <p className="empty">Checking the field forecast…</p> : result ? <>
        <div className="weather-alert-meta"><b>{result.field.name}</b><span>{result.live ? "Live forecast" : "Fallback forecast"} · {result.source}</span><span>7-day forecast</span></div>
        {result.live && result.alerts.length > 0 && <p className="weather-notification-note" role="status">Live forecast watches are also listed in the Alert Center until their forecast date passes.</p>}
        <div className="weather-thresholds"><span>Heat ≥ {result.thresholds.heatC}°C</span><span>Frost ≤ {result.thresholds.frostC}°C</span><span>Rain ≥ {result.thresholds.heavyRainMmPerDay} mm/day</span><span>Wind ≥ {result.thresholds.windKmh} km/h</span><span>Dry spell ≥ {result.thresholds.drySpellDays} days</span></div>
        {result.alerts.length ? <div className="weather-alert-list">{result.alerts.map((alert) => <article className="weather-alert-item" key={alert.id}><span>{new Date(`${alert.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span><div><b>{alert.hazard}</b><p>{alert.detail}</p></div></article>)}</div> : <div className="weather-all-clear">No configured hazard thresholds were crossed in this forecast. Conditions can still change.</div>}
        <small className="weather-alert-limit">{result.limitation}</small>
      </> : <div className="empty">{fields.length ? "Select a field with GPS coordinates to check local weather hazards." : "Add a field first to view weather watches."}</div>}
    </article>
    {error && <p className="weather-alert-error" role="alert">{error}</p>}
  </section>;
}
