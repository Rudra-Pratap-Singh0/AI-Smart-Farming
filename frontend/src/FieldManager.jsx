import { useEffect, useMemo, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage";

const blankField = { name: "", area: "", crop: "Maize", stage: "Planning", sowingDate: "", latitude: "", longitude: "", boundaryText: "" };
const mapColors = ["#36a66b", "#e0a83a", "#538ce0", "#bd70bd", "#e07055", "#33a5a5"];
const todayDate = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const hasGeoPoint = (field) => field.latitude !== null && field.latitude !== undefined && field.longitude !== null && field.longitude !== undefined && Number.isFinite(Number(field.latitude)) && Number.isFinite(Number(field.longitude));

function CoordinateMap({ fields }) {
  const mappableFields = fields.filter((field) => (field.boundaryPoints?.length >= 3) || hasGeoPoint(field));
  const coordinates = mappableFields.flatMap((field) => [
    ...(field.boundaryPoints?.length >= 3 ? field.boundaryPoints : []),
    ...(hasGeoPoint(field) ? [{ latitude: Number(field.latitude), longitude: Number(field.longitude) }] : [])
  ]);
  const center = useMemo(() => coordinates.length ? {
    latitude: coordinates.reduce((sum, point) => sum + Number(point.latitude), 0) / coordinates.length,
    longitude: coordinates.reduce((sum, point) => sum + Number(point.longitude), 0) / coordinates.length
  } : { latitude: 0, longitude: 0 }, [fields]);
  const longitudeScale = Math.max(0.01, Math.cos(center.latitude * Math.PI / 180));
  const relative = coordinates.map((point) => ({ x: (Number(point.longitude) - center.longitude) * longitudeScale, y: Number(point.latitude) - center.latitude }));
  const spanX = Math.max(...relative.map((point) => Math.abs(point.x)), 0.001);
  const spanY = Math.max(...relative.map((point) => Math.abs(point.y)), 0.001);
  const scale = Math.min(330 / spanX, 165 / spanY);
  const project = (point) => ({ x: 400 + (Number(point.longitude) - center.longitude) * longitudeScale * scale, y: 220 - (Number(point.latitude) - center.latitude) * scale });

  if (!mappableFields.length) return <div className="field-map-empty">Add a GPS location or at least three boundary points to see fields on the coordinate map.</div>;

  return <div className="field-map-wrap">
    <svg className="field-map" viewBox="0 0 800 440" role="img" aria-label={`Coordinate map showing ${mappableFields.length} farm fields`}>
      <rect x="0" y="0" width="800" height="440" rx="16" fill="#f4f8f2" />
      {[80, 240, 400, 560, 720].map((position) => <line key={`v${position}`} x1={position} y1="35" x2={position} y2="385" />)}
      {[60, 140, 220, 300, 380].map((position) => <line key={`h${position}`} x1="45" y1={position} x2="755" y2={position} />)}
      {mappableFields.map((field, index) => {
        const color = mapColors[index % mapColors.length];
        const points = field.boundaryPoints?.length >= 3 ? field.boundaryPoints.map(project) : [];
        const markerCoordinate = hasGeoPoint(field) ? { latitude: field.latitude, longitude: field.longitude } : {
          latitude: field.boundaryPoints.reduce((sum, point) => sum + Number(point.latitude), 0) / field.boundaryPoints.length,
          longitude: field.boundaryPoints.reduce((sum, point) => sum + Number(point.longitude), 0) / field.boundaryPoints.length
        };
        const marker = project(markerCoordinate);
        const labelPoint = points.length ? { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length } : marker;
        return <g key={field.id}>
          {points.length >= 3 && <polygon points={points.map((point) => `${point.x},${point.y}`).join(" ")} fill={`${color}38`} stroke={color} strokeWidth="3" />}
          <circle cx={marker.x} cy={marker.y} r="7" fill={color} stroke="white" strokeWidth="3" />
          <text x={labelPoint.x} y={labelPoint.y - 12} textAnchor="middle">{field.name}</text>
        </g>;
      })}
      <text className="map-coordinate" x="48" y="418">Lat {center.latitude.toFixed(4)}° · Lon {center.longitude.toFixed(4)}° center</text>
    </svg>
    <div className="field-map-legend">{mappableFields.map((field, index) => <span key={field.id}><i style={{ background: mapColors[index % mapColors.length] }} />{field.name}{field.boundaryPoints?.length >= 3 ? " · boundary" : " · point"}</span>)}</div>
    {fields.length > mappableFields.length && <small className="unmapped-fields">{fields.length - mappableFields.length} field(s) have no coordinates yet.</small>}
    <small className="map-disclaimer">Coordinate preview only. A geographic basemap and GPS boundary drawing are not connected yet.</small>
  </div>;
}

export default function FieldManager({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [form, setForm] = useState(blankField);
  const [message, setMessage] = useState("");
  const [online, setOnline] = useState(() => navigator.onLine);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  useEffect(() => {
    const syncToken = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", syncToken);
    window.addEventListener("storage", syncToken);
    return () => {
      window.removeEventListener("farmer-auth-changed", syncToken);
      window.removeEventListener("storage", syncToken);
    };
  }, []);

  const load = async () => {
    if (!token) { setFields([]); return; }
    if (!navigator.onLine) {
      setOnline(false);
      setFields(readOffline(token, "fields", []));
      setMessage("Offline · showing the last saved field snapshot. Field edits need a connection.");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      if (response.ok) { const data = await response.json(); setFields(data); writeOffline(token, "fields", data); setOnline(true); setMessage(""); }
      else setMessage("Could not load your farm fields.");
    } catch { setOnline(false); setFields(readOffline(token, "fields", [])); setMessage("Connection unavailable · showing the last saved field snapshot."); }
  };
  useEffect(() => { load(); }, [token]);
  useEffect(() => {
    const wentOnline = () => { setOnline(true); load(); };
    const wentOffline = () => { setOnline(false); setFields(readOffline(token, "fields", [])); setMessage("Offline · showing the last saved field snapshot. Field edits need a connection."); };
    window.addEventListener("online", wentOnline); window.addEventListener("offline", wentOffline);
    return () => { window.removeEventListener("online", wentOnline); window.removeEventListener("offline", wentOffline); };
  }, [token]);

  const addField = async (event) => {
    event.preventDefault();
    if (!navigator.onLine) { setMessage("Reconnect to save a new field."); return; }
    const boundaryLines = form.boundaryText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    let boundaryPoints = [];
    if (boundaryLines.length) {
      boundaryPoints = boundaryLines.map((line) => {
        const parts = line.split(/[ ,]+/).map(Number);
        return parts.length === 2 ? { latitude: parts[0], longitude: parts[1] } : null;
      });
      if (boundaryPoints.some((point) => !point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude))) {
        setMessage("Enter one latitude, longitude pair per boundary line.");
        return;
      }
      if (boundaryPoints.length < 3 || boundaryPoints.length > 50) {
        setMessage("A boundary needs 3 to 50 coordinate points.");
        return;
      }
    }
    const { boundaryText, ...fieldInput } = form;
    const response = await fetch(`${apiUrl}/api/fields`, { method: "POST", headers, body: JSON.stringify({ ...fieldInput, boundaryPoints }) });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    setFields((previous) => { const updated = [data, ...previous]; writeOffline(token, "fields", updated); return updated; });
    window.dispatchEvent(new Event("farm-fields-changed"));
    setForm(blankField);
    setMessage("Field and coordinates saved to your farm profile.");
  };

  const updateField = async (field, changes) => {
    if (!navigator.onLine) { setMessage("Reconnect before changing field records."); return; }
    const response = await fetch(`${apiUrl}/api/fields/${field.id}`, { method: "PATCH", headers, body: JSON.stringify(changes) });
    if (response.ok) {
      const changed = await response.json();
      setFields((previous) => { const updated = previous.map((item) => item.id === changed.id ? changed : item); writeOffline(token, "fields", updated); return updated; });
      window.dispatchEvent(new Event("farm-fields-changed"));
    }
  };

  if (!token) return <section className="field-manager" id="fields"><p className="eyebrow">FARM & FIELD MANAGEMENT</p><h2>Sign in to save farm fields and locations.</h2></section>;

  return <section className="field-manager" id="fields">
    <div className="phase-heading"><p className="eyebrow">FARM & FIELD MANAGEMENT · FR-31</p><h2>See your fields on a coordinate map.</h2><p>Save field locations and boundary points. The map shows a spatial preview and links field records to their coordinates.</p>{!online && <p className="offline-status" role="status">Offline · read only snapshot</p>}</div>
    <article className="panel field-map-card"><div className="card-title"><div><h3>Farm field map</h3><small>GPS coordinate view</small></div></div><CoordinateMap fields={fields} /></article>
    <div className="fields-manager-grid">
      <article className="panel my-fields"><div className="card-title"><h3>My fields</h3><span>{fields.length} saved</span></div>
        {fields.length ? fields.map((field) => <div className="managed-field" key={field.id}><span>⌖</span><div><b>{field.name}</b><small>{field.area} acres · {field.crop}</small>{field.latitude !== null && field.latitude !== undefined && <small>{field.latitude}, {field.longitude} · {field.boundaryPoints?.length || 0} boundary points</small>}<label className="field-sowing-date">Sowing date<input type="date" disabled={!online} value={field.sowingDate || ""} max={todayDate()} onChange={(event) => updateField(field, { sowingDate: event.target.value })} /></label></div><select disabled={!online} value={field.stage} onChange={(event) => updateField(field, { stage: event.target.value })} aria-label={`Crop stage for ${field.name}`}><option>Planning</option><option>Sowing</option><option>Vegetative</option><option>Flowering</option><option>Harvest ready</option></select></div>) : <div className="empty">Add your first field to begin tracking its crop lifecycle.</div>}
      </article>
      <article className="panel add-field"><p className="eyebrow">ADD FIELD</p><form onSubmit={addField}>
        <input required maxLength={100} placeholder="Field name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <div><input required type="number" min="0.1" step="0.1" placeholder="Area (acres)" value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} /><select value={form.crop} onChange={(event) => setForm({ ...form, crop: event.target.value })}><option>Maize</option><option>Rice</option><option>Cotton</option><option>Millet</option><option>Other</option></select></div>
        <label htmlFor="new-field-sowing-date">Sowing date · optional</label><input id="new-field-sowing-date" type="date" max={todayDate()} value={form.sowingDate} onChange={(event) => setForm({ ...form, sowingDate: event.target.value })} />
        <div><input type="number" min="-90" max="90" step="any" placeholder="Latitude (optional)" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /><input type="number" min="-180" max="180" step="any" placeholder="Longitude (optional)" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></div>
        <label htmlFor="field-boundary">Boundary points <small>One `latitude, longitude` pair per line; at least 3 points</small></label>
        <textarea id="field-boundary" rows="4" placeholder={"26.8501, 80.9401\n26.8505, 80.9410\n26.8498, 80.9414"} value={form.boundaryText} onChange={(event) => setForm({ ...form, boundaryText: event.target.value })} />
        <button type="submit" disabled={!online}>Save field</button>
      </form>{message && <small className="form-message" role="status">{message}</small>}</article>
    </div>
  </section>;
}
