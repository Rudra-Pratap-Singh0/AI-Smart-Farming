import { useEffect, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage.js";

const taskTypes = ["Irrigation", "Sowing", "Fertilizer", "Spray", "Harvest"];
const timings = [{ key: "tomorrow", label: "One day before" }, { key: "today", label: "On due date" }, { key: "overdue", label: "When overdue" }];
const defaultPreferences = () => ({ taskTypes: Object.fromEntries(taskTypes.map((type) => [type, true])), timing: Object.fromEntries(timings.map(({ key }) => [key, true])) });

export default function Sustainability({ apiUrl, fieldValues }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [notifications, setNotifications] = useState([]);
  const [report, setReport] = useState(null);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [notice, setNotice] = useState("");
  const [desktopEnabled, setDesktopEnabled] = useState(false);
  const [seenDesktopAlerts, setSeenDesktopAlerts] = useState([]);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  useEffect(() => { const syncToken = () => setToken(localStorage.getItem("farmer-token") || ""); window.addEventListener("farmer-auth-changed", syncToken); window.addEventListener("storage", syncToken); return () => { window.removeEventListener("farmer-auth-changed", syncToken); window.removeEventListener("storage", syncToken); }; }, []);
  useEffect(() => {
    setDesktopEnabled(readOffline(token, "desktop-alerts-enabled", false));
    setSeenDesktopAlerts(readOffline(token, "desktop-alerts-seen", []));
  }, [token]);

  const load = async () => {
    if (!token) return;
    try {
      const [alerts, performance, savedPreferences] = await Promise.all([
        fetch(`${apiUrl}/api/notifications`, { headers }),
        fetch(`${apiUrl}/api/farm-performance`, { method: "POST", headers, body: JSON.stringify({ soilScore: 78, nutrientScore: 76, moisture: fieldValues.moisture, rainfall: fieldValues.rainfall }) }),
        fetch(`${apiUrl}/api/reminder-preferences`, { headers })
      ]);
      if (alerts.ok) setNotifications(await alerts.json());
      if (performance.ok) setReport(await performance.json());
      if (savedPreferences.ok) setPreferences(await savedPreferences.json());
    } catch { setNotice("Could not refresh the alert center."); }
  };
  useEffect(() => { setNotifications([]); setDesktopEnabled(false); load(); }, [token]);
  useEffect(() => {
    const refreshNotifications = async () => {
      if (!token) return;
      try { const response = await fetch(`${apiUrl}/api/notifications`, { headers }); if (response.ok) setNotifications(await response.json()); }
      catch { setNotice("Could not refresh the alert center."); }
    };
    window.addEventListener("farm-notifications-changed", refreshNotifications);
    return () => window.removeEventListener("farm-notifications-changed", refreshNotifications);
  }, [apiUrl, token]);

  useEffect(() => {
    if (!desktopEnabled || !token || !("Notification" in window) || Notification.permission !== "granted") return;
    const unseen = notifications.filter((entry) => !entry.read && !seenDesktopAlerts.includes(entry.id));
    if (!unseen.length) return;
    for (const entry of unseen) {
      try { new Notification(entry.title, { body: entry.detail, tag: `farm-alert-${entry.id}` }); } catch { /* Browser may block notifications outside a secure context. */ }
    }
    const next = [...seenDesktopAlerts, ...unseen.map((entry) => entry.id)];
    setSeenDesktopAlerts(next);
    writeOffline(token, "desktop-alerts-seen", next);
  }, [desktopEnabled, notifications, seenDesktopAlerts, token]);

  const toggleDesktopAlerts = async () => {
    if (desktopEnabled) {
      writeOffline(token, "desktop-alerts-enabled", false);
      setDesktopEnabled(false);
      setNotice("Browser alerts disabled for this account on this device.");
      return;
    }
    if (!("Notification" in window)) { setNotice("This browser does not support desktop notifications."); return; }
    let permission = Notification.permission;
    if (permission === "default") permission = await Notification.requestPermission();
    if (permission !== "granted") { setNotice("Browser notifications were not enabled. You can change this in browser site settings."); return; }
    const seen = notifications.map((entry) => entry.id);
    writeOffline(token, "desktop-alerts-enabled", true);
    writeOffline(token, "desktop-alerts-seen", seen);
    setSeenDesktopAlerts(seen);
    setDesktopEnabled(true);
    setNotice("Browser notifications enabled for new alerts while this app is open.");
  };

  const savePreferences = async (event) => {
    event.preventDefault();
    setSavingPreferences(true);
    setNotice("");
    try {
      const response = await fetch(`${apiUrl}/api/reminder-preferences`, { method: "PUT", headers, body: JSON.stringify({ preferences }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save reminder settings.");
      setPreferences(data);
      setNotice("Reminder preferences saved.");
      const alerts = await fetch(`${apiUrl}/api/notifications`, { headers });
      if (alerts.ok) setNotifications(await alerts.json());
    } catch (error) { setNotice(error.message || "Could not save reminder settings."); }
    finally { setSavingPreferences(false); }
  };

  const markRead = async (entry) => {
    const response = await fetch(`${apiUrl}/api/notifications/${entry.id}`, { method: "PATCH", headers, body: JSON.stringify({ read: true }) });
    if (response.ok) { const updated = await response.json(); setNotifications((items) => items.map((item) => item.id === updated.id ? updated : item)); }
  };
  if (!token) return <section className="sustainability"><p className="eyebrow">FARM SAFETY & SUSTAINABILITY</p><h2>Sign in to get personalized alerts and farm scores.</h2></section>;
  return <section className="sustainability" id="sustainability"><div className="phase-heading"><p className="eyebrow">FARM SAFETY & SUSTAINABILITY</p><h2>Measure farm health before small issues become big losses.</h2><p>Performance combines soil, nutrient, and water signals. Alerts are saved against the farmer account.</p></div><div className="sustainability-grid"><article className="panel score-card"><p className="eyebrow">FARM PERFORMANCE</p>{report ? <><div className="large-score"><b>{report.performance}</b><span>/100</span></div><div className="score-bars">{Object.entries(report.scores).map(([key, value]) => <div key={key}><span>{key}<b>{value}</b></span><i><em style={{ width: `${value}%` }} /></i></div>)}</div></> : <div className="empty">Calculating performance…</div>}</article><article className="panel score-card"><p className="eyebrow">SUSTAINABILITY SCORE</p>{report ? <><div className="large-score green"><b>{report.sustainability}</b><span>/100</span></div><ul className="tip-list">{report.tips.map((tip) => <li key={tip}>🌱 {tip}</li>)}</ul></> : <div className="empty">Loading resource-efficiency advice…</div>}</article><article className="panel notification-card"><div className="card-title"><div><p className="eyebrow">ALERT CENTER</p><h3>{notifications.filter((item) => !item.read).length} unread alerts</h3></div><button className="refresh" type="button" onClick={load}>↻</button></div>
    <form className="reminder-preferences" onSubmit={savePreferences}><p className="eyebrow">TASK REMINDER SETTINGS</p><fieldset><legend>Remind me about</legend><div className="reminder-options">{taskTypes.map((type) => <label key={type}><input type="checkbox" checked={preferences.taskTypes[type]} onChange={(event) => setPreferences((current) => ({ ...current, taskTypes: { ...current.taskTypes, [type]: event.target.checked } }))} />{type}</label>)}</div></fieldset><fieldset><legend>When</legend><div className="reminder-options">{timings.map(({ key, label }) => <label key={key}><input type="checkbox" checked={preferences.timing[key]} onChange={(event) => setPreferences((current) => ({ ...current, timing: { ...current.timing, [key]: event.target.checked } }))} />{label}</label>)}</div></fieldset><button type="submit" disabled={savingPreferences}>{savingPreferences ? "Saving…" : "Save preferences"}</button><button type="button" className="desktop-alert-toggle" onClick={toggleDesktopAlerts}>{desktopEnabled ? "Disable browser alerts" : "Enable browser alerts"}</button><small>Desktop alerts show new unread notices when this app is open or refreshed. Push, SMS, email, and background delivery are not configured.</small></form>
    {notifications.length ? notifications.map((entry) => <div className={`notification ${entry.read ? "read" : entry.level.toLowerCase()}`} key={entry.id}><span>{entry.level === "Warning" ? "!" : "✓"}</span><div><b>{entry.title}</b><small>{entry.detail}</small></div>{!entry.read && <button onClick={() => markRead(entry)}>Mark read</button>}</div>) : <div className="empty">No alerts yet.</div>}{notice && <p className="reminder-notice" role="status">{notice}</p>}</article></div></section>;
}
