import { useCallback, useEffect, useMemo, useState } from "react";
import "./harvest-feedback.css";

const localDate = () => { const now = new Date(); return String(now.getFullYear()) + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0"); };
const blank = () => ({ season: String(new Date().getFullYear()), harvestedOn: localDate(), harvestedQuantityKg: "", qualityGrade: "", moisturePercent: "", rejectedKg: "", notes: "" });

export default function HarvestFeedback({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [form, setForm] = useState(blank);
  const [feedback, setFeedback] = useState(null);
  const [profitability, setProfitability] = useState(null);
  const [yieldHistory, setYieldHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: "Bearer " + token }), [token]);

  const loadFields = useCallback(async () => {
    if (!token) { setFields([]); setFieldId(""); return; }
    try {
      const response = await fetch(apiUrl + "/api/fields", { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load fields.");
      setFields(data); setFieldId((current) => data.some((field) => field.id === current) ? current : data[0]?.id || "");
    } catch (requestError) { setError(requestError.message || "Could not load fields."); }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync); window.addEventListener("storage", sync); window.addEventListener("farm-fields-changed", loadFields);
    loadFields();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); window.removeEventListener("farm-fields-changed", loadFields); };
  }, [loadFields]);
  useEffect(() => { setForm(blank()); setFeedback(null); setProfitability(null); setError(""); }, [fieldId]);

  const loadYieldHistory = useCallback(async () => {
    if (!token || !fieldId) { setYieldHistory(null); return; }
    setHistoryLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/fields/${fieldId}/yield-history`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load observed yield history.");
      setYieldHistory(data);
    } catch (requestError) { setError(requestError.message || "Could not load observed yield history."); }
    finally { setHistoryLoading(false); }
  }, [apiUrl, fieldId, headers, token]);
  useEffect(() => { loadYieldHistory(); }, [loadYieldHistory]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const loadSeason = async () => {
    if (!fieldId || !form.season) return;
    setError(""); setNotice("");
    try {
      const base = apiUrl + "/api/fields/" + fieldId;
      const responses = await Promise.all([fetch(base + "/harvest-feedback?season=" + form.season, { headers }), fetch(base + "/profitability?season=" + form.season, { headers })]);
      const data = await Promise.all(responses.map((response) => response.json()));
      if (!responses[1].ok) throw new Error(data[1].error || "Could not load the saved profitability estimate.");
      const savedFeedback = responses[0].ok ? data[0] : null;
      setFeedback(savedFeedback); setProfitability(data[1][0] || null);
      if (savedFeedback) setForm((current) => ({ ...current, season: String(savedFeedback.season), harvestedOn: savedFeedback.harvestedOn, harvestedQuantityKg: String(savedFeedback.harvestedQuantityKg), qualityGrade: savedFeedback.qualityGrade || "", moisturePercent: savedFeedback.moisturePercent ?? "", rejectedKg: savedFeedback.rejectedKg ?? "", notes: savedFeedback.notes || "" }));
      else setNotice("No saved harvest feedback for this season yet. Save your actual outcome below.");
    } catch (requestError) { setError(requestError.message || "Could not load the season record."); }
  };

  const save = async (event) => {
    event.preventDefault(); if (!fieldId || saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl + "/api/fields/" + fieldId + "/harvest-feedback", { method: "PUT", headers, body: JSON.stringify({ ...form, season: Number(form.season) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save harvest feedback.");
      setFeedback(data); setNotice("Harvest outcome saved. It is not automatically used to update recommendations or models.");
      await loadYieldHistory();
      const planResponse = await fetch(apiUrl + "/api/fields/" + fieldId + "/profitability?season=" + form.season, { headers });
      if (planResponse.ok) { const plans = await planResponse.json(); setProfitability(plans[0] || null); }
    } catch (requestError) { setError(requestError.message || "Could not save harvest feedback."); }
    finally { setSaving(false); }
  };
  const field = fields.find((item) => item.id === fieldId);
  const money = (value) => value == null ? "Not recorded" : "₹" + Number(value).toLocaleString("en-IN");
  const difference = (value, unit) => value == null ? "No saved estimate" : (value > 0 ? "+" : "") + Number(value).toLocaleString("en-IN") + unit;

  if (!token) return <section className="harvest-feedback" id="harvest-feedback"><p className="eyebrow">HARVEST OUTCOMES · FR-49</p><h2>Sign in to record harvest results.</h2></section>;
  return <section className="harvest-feedback" id="harvest-feedback" aria-labelledby="harvest-feedback-title">
    <div className="phase-heading"><p className="eyebrow">HARVEST OUTCOMES · FR-49</p><h2 id="harvest-feedback-title">Compare actual harvest with your earlier plan.</h2><p>Record actual quantity and quality for a field and season. Yield and cost comparisons use only the estimates and costs you entered in the Profitability Planner.</p></div>
    <form className="panel harvest-feedback-form" onSubmit={save}>
      <div className="feedback-controls"><label>Farm field<select value={fieldId} onChange={(event) => setFieldId(event.target.value)}><option value="">Select field</option>{fields.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.crop} · {item.area} acres</option>)}</select></label><label>Season year<input required type="number" min="2000" max="2100" value={form.season} onChange={(event) => { update("season", event.target.value); setFeedback(null); setProfitability(null); }} /></label><button type="button" className="outline-button" disabled={!fieldId} onClick={loadSeason}>Load comparison</button></div>
      <div className="feedback-inputs"><label>Actual harvest date<input required type="date" max={localDate()} value={form.harvestedOn} onChange={(event) => update("harvestedOn", event.target.value)} /></label><label>Harvested quantity <span>kg total</span><input required type="number" min="0.01" step="any" value={form.harvestedQuantityKg} onChange={(event) => update("harvestedQuantityKg", event.target.value)} /></label><label>Quality grade / description <span>Required; add an observed grade or note</span><input required maxLength="80" value={form.qualityGrade} onChange={(event) => update("qualityGrade", event.target.value)} placeholder="e.g. Grade A or farmer's note" /></label><label>Moisture <span>% · optional</span><input type="number" min="0" max="100" step="any" value={form.moisturePercent} onChange={(event) => update("moisturePercent", event.target.value)} /></label><label>Rejected quantity <span>kg · optional</span><input type="number" min="0" step="any" max={form.harvestedQuantityKg || undefined} value={form.rejectedKg} onChange={(event) => update("rejectedKg", event.target.value)} /></label></div>
      <label className="feedback-notes">Quality / outcome notes<textarea rows="3" maxLength="500" value={form.notes} onChange={(event) => update("notes", event.target.value)} placeholder="Optional farmer-entered notes" /></label>
      {!fields.length && <p className="empty">Save a farm field before recording harvest feedback.</p>}
      <button type="submit" disabled={saving || !fieldId}>{saving ? "Saving…" : "Save harvest outcome"}</button>
    </form>
    <article className="panel yield-history-card"><div><p className="eyebrow">FR-35 · OBSERVED OUTCOMES</p><h3>{field?.name || "Selected field"} yield history</h3><p>This is a summary of saved harvest results, not a future-yield prediction.</p></div>{historyLoading ? <p>Loading recorded outcomes…</p> : yieldHistory?.summary ? <><div className="yield-history-summary"><span><small>Seasons recorded</small><b>{yieldHistory.summary.seasons}</b></span><span><small>Observed low</small><b>{yieldHistory.summary.minTonsPerAcre} t/acre</b></span><span><small>Observed average</small><b>{yieldHistory.summary.averageTonsPerAcre} t/acre</b></span><span><small>Observed high</small><b>{yieldHistory.summary.maxTonsPerAcre} t/acre</b></span></div><div className="yield-history-list">{yieldHistory.records.map((record) => <div key={record.season}><b>{record.season}</b><span>{record.marketableYieldTonsPerAcre} t/acre net · {record.harvestedQuantityKg.toLocaleString()} kg harvested</span><small>{record.qualityGrade || "No grade"}{record.plannedYieldKgPerAcre == null ? " · no planned yield" : ` · planned ${record.plannedYieldKgPerAcre} kg/acre`}</small></div>)}</div><small className="yield-history-source">{yieldHistory.source} Values use this field's current area; changing field area can change the per-acre comparison.</small></> : <div className="empty">{fieldId ? "No harvest outcomes recorded for this field yet. Save one or more seasons to build an observed range." : "Select a field to view its recorded outcomes."}</div>}</article>
    {feedback && <article className="panel harvest-comparison"><div><p className="eyebrow">{field?.name || feedback.field.name} · {feedback.field.crop} · {feedback.season}</p><h3>Plan compared with actual</h3></div><div className="feedback-metrics"><section><small>Planned yield</small><b>{feedback.comparison.plannedYieldKg == null ? "Not recorded" : feedback.comparison.plannedYieldKg.toLocaleString() + " kg"}</b></section><section><small>Actual harvest</small><b>{feedback.comparison.actualYieldKg.toLocaleString()} kg</b></section><section><small>Yield difference</small><b>{difference(feedback.comparison.yieldDifferenceKg, " kg")}{feedback.comparison.yieldDifferencePercent == null ? "" : " (" + difference(feedback.comparison.yieldDifferencePercent, "%") + ")"}</b></section><section><small>Planned cost</small><b>{money(feedback.comparison.plannedCost)}</b></section><section><small>Actual cost entered</small><b>{money(feedback.comparison.actualCost)}</b></section><section><small>Cost difference</small><b>{difference(feedback.comparison.costDifference, "")}{feedback.comparison.costDifferencePercent == null ? "" : " (" + difference(feedback.comparison.costDifferencePercent, "%") + ")"}</b></section></div><div className="feedback-quality"><b>Recorded quality</b><span>Grade: {feedback.qualityGrade || "Not entered"}</span><span>Moisture: {feedback.moisturePercent == null ? "Not entered" : feedback.moisturePercent + "%"}</span><span>Rejected: {feedback.rejectedKg == null ? "Not entered" : feedback.rejectedKg + " kg"}</span>{feedback.notes && <p>{feedback.notes}</p>}</div><small>{feedback.provenance} Updated {new Date(feedback.updatedAt).toLocaleString()}. Feedback is not used to automatically train or change recommendations.</small></article>}
    {!feedback && profitability && <p className="feedback-plan-note">A saved profitability plan exists for this season. Enter and save the actual harvest above to compare it.</p>}
    {notice && <p className="feedback-notice" role="status">{notice}</p>}{error && <p className="feedback-error" role="alert">{error}</p>}
  </section>;
}
