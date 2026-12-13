import { useCallback, useEffect, useMemo, useState } from "react";
import "./outbreak-map.css";

const today = () => new Date().toISOString().slice(0, 10);

export default function OutbreakMap({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [signals, setSignals] = useState([]);
  const [form, setForm] = useState({ region: "", crop: "", pest: "", observedOn: today() });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }), [token]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/community/outbreaks`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load regional signals.");
      setSignals(data.signals || []);
    } catch (requestError) { setError(requestError.message || "Could not reach the community service."); }
  }, [apiUrl]);

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync);
    window.addEventListener("storage", sync);
    load();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); };
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setError(""); setNotice(""); setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/community/outbreak-reports`, { method: "POST", headers, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not submit the report.");
      setNotice(data.message);
      setForm((current) => ({ ...current, pest: "" }));
      await load();
    } catch (requestError) { setError(requestError.message || "Could not submit the report."); }
    finally { setLoading(false); }
  };

  return <section className="outbreak-map" id="outbreak-map" aria-labelledby="outbreak-title">
    <div className="phase-heading"><p className="eyebrow">COMMUNITY PEST WATCH · FR-44</p><h2 id="outbreak-title">See regional pest reports from farmers.</h2><p>Signals combine reports from the last 30 days. They are unverified community observations, not official outbreak alerts.</p></div>
    <div className="outbreak-grid">
      <article className="panel outbreak-reports"><div className="card-title"><h3>Regional signals</h3><span>District level · no farm pins</span></div>{signals.length ? <div className="outbreak-list">{signals.map((signal) => <div className="outbreak-item" key={`${signal.region}-${signal.crop}-${signal.pest}`}><span className="outbreak-icon">!</span><div><b>{signal.pest} · {signal.crop}</b><small>{signal.region} · {signal.farmerCount} distinct farmers · last observed {signal.latestObservedOn}</small></div><em>{signal.status}</em></div>)}</div> : <p className="empty">No regional signals meet the minimum report threshold yet. Signals appear after at least three distinct farmers report the same crop issue in a region.</p>}</article>
      <article className="panel outbreak-form-card"><p className="eyebrow">SHARE AN OBSERVATION</p>{token ? <form onSubmit={submit}><label>District or broader region<input required maxLength={80} placeholder="e.g. Sitapur district" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} /></label><label>Crop<input required maxLength={50} placeholder="e.g. Maize" value={form.crop} onChange={(event) => setForm({ ...form, crop: event.target.value })} /></label><label>Pest or disease observed<input required maxLength={80} placeholder="e.g. Fall armyworm" value={form.pest} onChange={(event) => setForm({ ...form, pest: event.target.value })} /></label><label>Observation date<input required type="date" max={today()} min={new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)} value={form.observedOn} onChange={(event) => setForm({ ...form, observedOn: event.target.value })} /></label><small>Do not enter your name, exact village, address, field coordinates, or other identifying details. Reports are hidden from the public list until at least three different farmer accounts report the same issue and region.</small><button type="submit" disabled={loading}>{loading ? "Submitting…" : "Submit report"}</button></form> : <p>Sign in to submit a regional observation. Anyone can view aggregated signals.</p>}</article>
    </div>
    {notice && <p className="outbreak-notice" role="status">{notice}</p>}{error && <p className="outbreak-error" role="alert">{error}</p>}
  </section>;
}
