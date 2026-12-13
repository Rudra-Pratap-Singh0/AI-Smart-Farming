import { useEffect, useRef, useState } from "react";

const emptyCredentials = { name: "", email: "", password: "", location: "Lucknow, Uttar Pradesh" };

export default function PhaseTwo({ apiUrl, onWeatherUpdate }) {
  const [mode, setMode] = useState("login");
  const [credentials, setCredentials] = useState(emptyCredentials);
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("farmer-profile") || "null"));
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [message, setMessage] = useState("");
  const [weather, setWeather] = useState(null);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [imageDimensions, setImageDimensions] = useState(null);
  const [imageError, setImageError] = useState("");
  const [imageChecking, setImageChecking] = useState(false);
  const [crop, setCrop] = useState("Maize");
  const [fields, setFields] = useState([]);
  const [fieldId, setFieldId] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [screening, setScreening] = useState(null);
  const [screeningHistory, setScreeningHistory] = useState([]);
  const [visibleScreeningCount, setVisibleScreeningCount] = useState(5);
  const [screeningSearch, setScreeningSearch] = useState("");
  const [deletingScreeningId, setDeletingScreeningId] = useState("");
  const imageSelectionId = useRef(0);

  const loadWeather = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/weather`);
      const data = await response.json();
      setWeather(data);
      onWeatherUpdate?.(data);
    }
    catch {
      const fallback = { live: false, current: { temperature_2m: "--", relative_humidity_2m: "--", precipitation: "--" } };
      setWeather(fallback);
      onWeatherUpdate?.(fallback);
    }
  };
  useEffect(() => { loadWeather(); }, []);
  useEffect(() => {
    if (!token) { setFields([]); setFieldId(""); return; }
    let active = true;
    fetch(`${apiUrl}/api/fields`, { headers: { Authorization: `Bearer ${token}` } }).then(async (response) => {
      const data = await response.json();
      if (response.ok && active) { setFields(data); setFieldId((current) => data.some((field) => field.id === current) ? current : ""); }
    }).catch(() => {});
    return () => { active = false; };
  }, [apiUrl, token]);
  useEffect(() => {
    if (!token) { setScreeningHistory([]); return; }
    let active = true;
    fetch(`${apiUrl}/api/disease-screening`, { headers: { Authorization: `Bearer ${token}` } }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      if (active) setScreeningHistory(Array.isArray(data) ? data : []);
    }).catch(() => {});
    return () => { active = false; };
  }, [apiUrl, token]);
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);

  const submitAuth = async (event) => {
    event.preventDefault(); setMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setUser(data.user); setToken(data.token); localStorage.setItem("farmer-profile", JSON.stringify(data.user)); localStorage.setItem("farmer-token", data.token);
      window.dispatchEvent(new Event("farmer-auth-changed"));
      setMessage(`Welcome, ${data.user.name}. Your farmer profile is active.`);
    } catch (error) { setMessage(error.message || "Could not complete authentication."); }
  };
  const logout = () => { imageSelectionId.current += 1; setUser(null); setToken(""); setImage(null); setImagePreview(""); setImageDimensions(null); setImageChecking(false); setScreening(null); setScreeningHistory([]); localStorage.removeItem("farmer-profile"); localStorage.removeItem("farmer-token"); window.dispatchEvent(new Event("farmer-auth-changed")); setMessage("Signed out from this device."); };
  const selectImage = async (event) => {
    const selectionId = ++imageSelectionId.current;
    const file = event.target.files?.[0] || null;
    setImage(null); setImagePreview(""); setImageDimensions(null); setImageError(""); setImageChecking(false); setScreening(null);
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setImageError("Choose a JPG, PNG, or WEBP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setImageError("Image must be 5 MB or smaller."); return; }
    setImage(file); setImagePreview(URL.createObjectURL(file));
    if (typeof createImageBitmap === "function") {
      setImageChecking(true);
      try {
        const bitmap = await createImageBitmap(file);
        const dimensions = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        if (selectionId !== imageSelectionId.current) return;
        setImageDimensions(dimensions);
        if (dimensions.width < 256 || dimensions.height < 256) { setImage(null); setImageError("Use a clearer photo at least 256 × 256 pixels."); }
      } catch { if (selectionId === imageSelectionId.current) { setImage(null); setImageError("This image could not be opened. Choose another JPG, PNG, or WEBP file."); } }
      finally { if (selectionId === imageSelectionId.current) setImageChecking(false); }
    }
  };
  const uploadLeaf = async (event) => {
    event.preventDefault();
    if (!image || !token) return setScreening({ error: "Sign in and choose a leaf image first." });
    const body = new FormData(); body.append("leafImage", image); body.append("crop", crop); body.append("fieldId", fieldId); body.append("symptoms", symptoms);
    setScreening(null);
    try {
      const response = await fetch(`${apiUrl}/api/disease-screening`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      const data = await response.json();
      if (response.ok && data.upload) setScreeningHistory((current) => [data.upload, ...current].slice(0, 50));
      setScreening(response.ok ? data : { error: data.error || "Could not submit the image for review." });
    } catch { setScreening({ error: "Could not reach the server. Check your connection and try again." }); }
  };
  const deleteScreening = async (uploadId) => {
    setDeletingScreeningId(uploadId);
    try {
      const response = await fetch(`${apiUrl}/api/disease-screening/${encodeURIComponent(uploadId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete this record.");
      setScreeningHistory((current) => current.filter((item) => item.id !== uploadId));
      setScreening({ message: data.message });
    } catch (error) { setScreening({ error: error.message || "Could not reach the server. Check your connection and try again." }); }
    finally { setDeletingScreeningId(""); }
  };
  const filteredScreeningHistory = screeningHistory.filter((item) => `${item.crop} ${item.fieldName || ""} ${item.fileName} ${item.symptoms || ""} ${item.status} ${item.status === "pending-model-analysis" ? "awaiting model" : item.status}`.toLowerCase().includes(screeningSearch.trim().toLowerCase()));
  const exportScreeningHistory = () => {
    const csvCell = (value) => {
      let text = String(value ?? "").replace(/[\r\n]+/g, " ");
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = [["Submitted at", "Crop", "Field", "File name", "Symptoms", "Status"], ...filteredScreeningHistory.map((item) => [item.createdAt, item.crop, item.fieldName || "", item.fileName, item.symptoms || "", item.status === "pending-model-analysis" ? "Awaiting model" : item.status])];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `leaf-screening-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <section className="phase-two" id="phase-two">
    <div className="phase-heading"><p className="eyebrow">PHASE 2 · CONNECTED FARMER TOOLS</p><h2>Secure profile, live conditions, and crop-health intake.</h2><p>Live weather uses Open-Meteo. Leaf uploads are safely queued for a future trained vision model rather than presented as a medical-grade diagnosis.</p></div>
    <div className="phase-grid">
      <article className="panel auth-card"><p className="eyebrow">FARMER ACCOUNT</p>{user ? <><div className="profile-badge">{user.name.slice(0, 1).toUpperCase()}</div><h3>{user.name}</h3><p>{user.email}<br />{user.location}</p><button className="outline-button" onClick={logout}>Sign out</button></> : <><div className="auth-tabs"><button className={mode === "login" ? "selected" : ""} onClick={() => setMode("login")}>Sign in</button><button className={mode === "register" ? "selected" : ""} onClick={() => setMode("register")}>Create account</button></div><form onSubmit={submitAuth}>{mode === "register" && <input required placeholder="Full name" value={credentials.name} onChange={(event) => setCredentials({ ...credentials, name: event.target.value })} />}<input required type="email" placeholder="Email address" value={credentials.email} onChange={(event) => setCredentials({ ...credentials, email: event.target.value })} /><input required minLength="8" type="password" placeholder="Password (8+ characters)" value={credentials.password} onChange={(event) => setCredentials({ ...credentials, password: event.target.value })} />{mode === "register" && <input placeholder="Farm location" value={credentials.location} onChange={(event) => setCredentials({ ...credentials, location: event.target.value })} />}<button>{mode === "login" ? "Sign in" : "Create farmer account"}</button></form></>}{message && <small className="form-message">{message}</small>}</article>
      <article className="panel weather-card"><div className="card-title"><div><p className="eyebrow">LIVE WEATHER</p><h3>{weather?.live ? "Farm weather" : "Weather fallback"}</h3></div><button className="refresh" onClick={loadWeather}>↻</button></div>{weather ? <><div className="weather-reading"><b>{Math.round(weather.current.temperature_2m)}°C</b><span>Temperature</span></div><div className="weather-details"><span>Humidity <b>{weather.current.relative_humidity_2m}%</b></span><span>Rain now <b>{weather.current.precipitation} mm</b></span><span>{weather.live ? "Live from Open-Meteo" : "Provider unavailable"}</span></div></> : <div className="empty">Loading current conditions…</div>}</article>
      <article className="panel upload-card"><p className="eyebrow">LEAF IMAGE SCREENING · FR-29</p><h3>Send a crop image for review</h3><form onSubmit={uploadLeaf}><label>Crop<input list="leaf-crop-options" required maxLength={50} value={crop} onChange={(event) => setCrop(event.target.value)} /><datalist id="leaf-crop-options"><option>Maize</option><option>Rice</option><option>Cotton</option><option>Millet</option><option>Tomato</option><option>Wheat</option></datalist></label><label>Field · optional<select value={fieldId} onChange={(event) => { const selected = fields.find((field) => field.id === event.target.value); setFieldId(event.target.value); if (selected?.crop) setCrop(selected.crop); }}><option value="">Not linked to a field</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name} · {field.crop}</option>)}</select></label><label>What are you noticing? · optional<textarea rows="2" maxLength={500} value={symptoms} onChange={(event) => setSymptoms(event.target.value)} placeholder="Describe visible spots, curling, discoloration, or other symptoms" /></label><label className="file-input"><input accept="image/png,image/jpeg,image/webp" type="file" onChange={selectImage} /><span>{image ? image.name : "Choose JPG, PNG, or WEBP · max 5 MB"}</span></label>{imagePreview && <div className="leaf-image-preview"><img src={imagePreview} alt="Selected crop leaf preview" />{imageChecking && <small>Checking image dimensions…</small>}{imageDimensions && <small>{imageDimensions.width} × {imageDimensions.height} pixels</small>}</div>}{imageError && <small className="form-message error" role="alert">{imageError}</small>}<button disabled={!user || !image || imageChecking || Boolean(imageError)}>{user ? "Submit for review" : "Sign in to upload"}</button></form><small className="leaf-screening-note">This saves review metadata only; no image diagnosis or treatment recommendation is generated.</small>{screening && <small className={screening.error ? "form-message error" : "form-message"} role={screening.error ? "alert" : "status"}>{screening.error || screening.message}</small>}{user && <div className="screening-history"><div className="history-heading"><h4>Recent submissions</h4>{filteredScreeningHistory.length > 0 && <button className="history-export" type="button" onClick={exportScreeningHistory}>Export CSV</button>}</div>{screeningHistory.length > 0 && <label className="history-search">Search crop, field, file, or symptom notes<input type="search" value={screeningSearch} onChange={(event) => setScreeningSearch(event.target.value)} placeholder="e.g. maize or leaf spots" /></label>}{filteredScreeningHistory.length ? <><ul>{filteredScreeningHistory.slice(0, visibleScreeningCount).map((item) => <li key={item.id}><span><b>{item.crop}</b>{item.fieldName && ` · ${item.fieldName}`}<small>{item.fileName} · {new Date(item.createdAt).toLocaleDateString()}</small>{item.symptoms && <details className="history-symptoms"><summary>View symptom notes</summary><small>{item.symptoms}</small></details>}</span><em>{item.status === "pending-model-analysis" ? "Awaiting model" : item.status}<button className="history-delete" type="button" disabled={Boolean(deletingScreeningId)} onClick={() => deleteScreening(item.id)} aria-label={`Delete ${item.crop} image screening record`}>{deletingScreeningId === item.id ? "Deleting…" : "Delete"}</button></em></li>)}</ul>{visibleScreeningCount < filteredScreeningHistory.length && <button className="history-more" type="button" onClick={() => setVisibleScreeningCount((count) => count + 5)}>Load 5 more</button>}</> : <small>{screeningHistory.length ? "No matching submissions." : "No image submissions yet."}</small>}</div>}</article>
    </div>
  </section>;
}
