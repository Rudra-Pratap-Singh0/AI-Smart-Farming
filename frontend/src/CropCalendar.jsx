import { useCallback, useEffect, useMemo, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage.js";

export default function CropCalendar({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldsRevision, setFieldsRevision] = useState(0);
  const [fieldId, setFieldId] = useState("");
  const [calendar, setCalendar] = useState(null);
  const [loading, setLoading] = useState(false);
  const [addingAction, setAddingAction] = useState("");
  const [addedActions, setAddedActions] = useState(() => new Set());
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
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
  useEffect(() => setHistory(readOffline(token, "crop-calendar-decisions", [])), [token]);

  const loadFields = useCallback(async () => {
    if (!token) { setFields([]); setFieldId(""); setCalendar(null); return; }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your fields.");
      setFields(data);
      setFieldsRevision((revision) => revision + 1);
      setFieldId((current) => data.some((field) => field.id === current) ? current : data.find((field) => field.sowingDate)?.id || data[0]?.id || "");
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    loadFields();
    window.addEventListener("farm-fields-changed", loadFields);
    return () => window.removeEventListener("farm-fields-changed", loadFields);
  }, [loadFields]);

  const loadCalendar = useCallback(async () => {
    if (!fieldId || !token) { setCalendar(null); return; }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/calendar`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create the crop calendar.");
      setCalendar(data);
    } catch (requestError) {
      setCalendar(null);
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, fieldId, headers, token]);

  useEffect(() => { loadCalendar(); }, [loadCalendar, fieldsRevision]);

  const addRevisedTask = async (action) => {
    const actionKey = `${fieldId}:${action.type}:${action.title}:${action.date}`;
    setAddingAction(actionKey); setError(""); setNotice("");
    try {
      const existingResponse = await fetch(`${apiUrl}/api/farm-tasks`, { headers });
      if (!existingResponse.ok) throw new Error("Could not check your existing tasks.");
      const existing = await existingResponse.json();
      if (existing.some((task) => !task.done && task.title === action.title && task.type === action.type && task.due === action.date)) {
        recordDecision(action, "Accepted");
        setNotice("A matching task is already on your task list.");
        return;
      }
      const response = await fetch(`${apiUrl}/api/farm-tasks`, { method: "POST", headers, body: JSON.stringify({ title: action.title, type: action.type, due: action.date }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not add the reviewed task.");
      setAddedActions((current) => new Set(current).add(actionKey));
      recordDecision(action, "Accepted");
      setNotice(`Reviewed task added for ${action.date}.`);
    } catch (requestError) { setError(requestError.message || "Could not reach the farming service."); }
    finally { setAddingAction(""); }
  };

  const recordDecision = (action, decision) => {
    const entry = { id: `${fieldId}:${action.type}:${action.title}:${action.weatherChange?.fromDate || action.date}:${action.weatherChange?.toDate || action.date}`, fieldId, fieldName: calendar?.field.name || "Field", title: action.title, type: action.type, fromDate: action.weatherChange?.fromDate || action.date, toDate: action.weatherChange?.toDate || action.date, reason: action.weatherNote, decision, decidedAt: new Date().toISOString(), forecastLive: Boolean(calendar?.forecast.live) };
    const next = [entry, ...history.filter((item) => item.id !== entry.id)].slice(0, 50);
    setHistory(next);
    writeOffline(token, "crop-calendar-decisions", next);
  };

  if (!token) return <section className="crop-calendar" id="crop-calendar"><p className="eyebrow">ADAPTIVE CROP CALENDAR · FR-40</p><h2>Sign in to see field-specific crop actions.</h2></section>;

  return <section className="crop-calendar" id="crop-calendar" aria-labelledby="crop-calendar-title">
    <div className="phase-heading"><p className="eyebrow">ADAPTIVE CROP CALENDAR · FR-40</p><h2 id="crop-calendar-title">Review this week’s field actions.</h2><p>Suggestions use the saved crop stage, sowing date, and local forecast. Review each action before adding it to your farm routine.</p></div>
    <div className="panel crop-calendar-card">
      <div className="calendar-toolbar"><label htmlFor="calendar-field">Field</label><select id="calendar-field" value={fieldId} onChange={(event) => setFieldId(event.target.value)}>{fields.map((field) => <option value={field.id} key={field.id}>{field.name} · {field.crop} · {field.stage}</option>)}</select><button type="button" className="refresh" onClick={loadCalendar} disabled={loading} aria-label="Refresh crop calendar">↻</button></div>
      {loading ? <p className="empty">Building the field calendar…</p> : calendar ? <>
        <div className="calendar-context"><b>{calendar.field.name}</b><span>{calendar.field.crop} · {calendar.field.stage}</span><span>Sown {new Date(`${calendar.field.sowingDate}T00:00:00`).toLocaleDateString()} · Day {calendar.daysAfterSowing + 1}</span><span>{calendar.forecast.live ? "Live" : "Fallback"} rain forecast: {calendar.forecast.rainfallMm} mm</span></div>
        <div className="calendar-actions">{calendar.calendar.map((action) => { const actionKey = `${calendar.field.id}:${action.type}:${action.title}:${action.date}`; const decisionId = `${calendar.field.id}:${action.type}:${action.title}:${action.weatherChange?.fromDate || action.date}:${action.weatherChange?.toDate || action.date}`; const decision = history.find((item) => item.id === decisionId); return <article className={`calendar-action ${action.weatherChange ? "weather-shift" : ""}`} key={actionKey}><div><small>{new Date(`${action.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {action.type}</small><b>{action.title}</b><p>{action.weatherNote}</p>{action.weatherChange && <><span className="calendar-weather-change">Weather-based change · {new Date(`${action.weatherChange.fromDate}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })} → {new Date(`${action.weatherChange.toDate}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>{decision ? <span className="calendar-decision">Your decision: {decision.decision}</span> : <><button type="button" className="calendar-accept" onClick={() => addRevisedTask(action)} disabled={Boolean(addingAction) || addedActions.has(actionKey)}>{addedActions.has(actionKey) ? "Added to tasks" : addingAction === actionKey ? "Adding…" : "Use suggested date"}</button><button type="button" className="calendar-decline" onClick={() => { recordDecision(action, "Kept original schedule"); setNotice("Decision saved. Your existing schedule was kept."); }}>Keep original date</button></>}</>}</div></article>; })}</div>
        {history.some((item) => item.fieldId === fieldId) && <section className="calendar-history"><h3>Schedule review history</h3>{history.filter((item) => item.fieldId === fieldId).map((item) => <article key={item.id}><div><b>{item.title}</b><small>{item.type} · {new Date(`${item.fromDate}T00:00:00`).toLocaleDateString()} → {new Date(`${item.toDate}T00:00:00`).toLocaleDateString()}</small><small>{item.reason} · {item.forecastLive ? "Live forecast" : "Fallback forecast"}</small></div><span>{item.decision}</span></article>)}</section>}
        <small className="calendar-limitation">{calendar.limitation}</small>
      </> : <div className="empty">{fields.length ? "Select a field and add its sowing date in Farm & Field Management to generate the calendar." : "Add a field first to generate crop actions."}</div>}
    </div>
    {notice && <p className="calendar-notice" role="status">{notice}</p>}
    {error && <p className="calendar-error" role="alert">{error}</p>}
  </section>;
}
