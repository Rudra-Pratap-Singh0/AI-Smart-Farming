import { useEffect, useMemo, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage";

const blankField = { name: "", area: "", crop: "Maize", stage: "Planning", sowingDate: "", latitude: "", longitude: "", boundaryText: "" };
const mapColors = ["#36a66b", "#e0a83a", "#538ce0", "#bd70bd", "#e07055", "#33a5a5"];
const todayDate = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const hasGeoPoint = (field) => field.latitude !== null && field.latitude !== undefined && field.longitude !== null && field.longitude !== undefined && Number.isFinite(Number(field.latitude)) && Number.isFinite(Number(field.longitude));
const withQueuedFieldEdits = (fields, updates, creations = []) => {
  const result = fields.map((field) => {
    const update = updates.find((item) => item.fieldId === field.id);
    return update ? { ...field, ...update.changes, offlineSyncState: update.syncState, offlineSyncError: update.syncError, offlineRemoteField: update.remoteField } : field;
  });
  for (const item of creations) if (!result.some((field) => field.id === item.field.id)) result.push({ ...item.field, offlineCreateState: item.syncState, offlineCreateError: item.syncError, clientMutationId: item.clientMutationId });
  return result;
};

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
  const [editingFieldId, setEditingFieldId] = useState("");
  const [message, setMessage] = useState("");
  const [online, setOnline] = useState(() => navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [savingField, setSavingField] = useState(false);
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
      setFields(withQueuedFieldEdits(readOffline(token, "fields", []), readOffline(token, "pendingFieldUpdates", []), readOffline(token, "pendingFields", [])));
      setMessage("Offline · saved fields and new field drafts stay on this device until synced.");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { headers });
      if (!response.ok) { setMessage("Could not load your farm fields."); return; }
      let serverFields = await response.json();
      const createQueue = readOffline(token, "pendingFields", []);
      const remainingCreations = [];
      const createdFields = [];
      const queue = readOffline(token, "pendingFieldUpdates", []);
      setSyncing(queue.some((item) => item.syncState !== "needs-review") || createQueue.some((item) => item.syncState !== "needs-review"));
      for (const creation of createQueue) {
        if (creation.syncState === "needs-review") { remainingCreations.push(creation); continue; }
        try {
          const createResponse = await fetch(`${apiUrl}/api/fields`, { method: "POST", headers, body: JSON.stringify({ ...creation.fieldInput, clientMutationId: creation.clientMutationId }) });
          const data = await createResponse.json();
          if (createResponse.ok) { createdFields.push(data); serverFields = [data, ...serverFields.filter((field) => field.id !== data.id)]; }
          else if (createResponse.status >= 400 && createResponse.status < 500 && createResponse.status !== 401 && createResponse.status !== 429) remainingCreations.push({ ...creation, syncState: "needs-review", syncError: data.error || "The server rejected this field." });
          else remainingCreations.push(creation);
        } catch { remainingCreations.push(creation); }
      }
      writeOffline(token, "pendingFields", remainingCreations);
      const remaining = [];
      const synced = [];
      for (const update of queue) {
        if (update.syncState === "needs-review") { remaining.push(update); continue; }
        if (!serverFields.some((field) => field.id === update.fieldId)) {
          remaining.push({ ...update, syncState: "needs-review", syncError: "This field is no longer available on the server." });
          continue;
        }
        try {
          const updateResponse = await fetch(`${apiUrl}/api/fields/${update.fieldId}`, { method: "PATCH", headers, body: JSON.stringify({ ...update.changes, baseUpdatedAt: update.baseUpdatedAt, baseRevision: update.baseRevision }) });
          const data = await updateResponse.json();
          if (updateResponse.ok) { synced.push(data); serverFields = serverFields.map((field) => field.id === data.id ? data : field); }
          else if (updateResponse.status === 409) remaining.push({ ...update, syncState: "needs-review", syncError: data.error || "The field changed on the server.", remoteField: data.field });
          else if (updateResponse.status >= 400 && updateResponse.status < 500 && updateResponse.status !== 401 && updateResponse.status !== 429) remaining.push({ ...update, syncState: "needs-review", syncError: data.error || "The server rejected this edit." });
          else remaining.push(update);
        } catch { remaining.push(update); }
      }
      writeOffline(token, "pendingFieldUpdates", remaining);
      writeOffline(token, "fields", serverFields);
      setFields(withQueuedFieldEdits(serverFields, remaining, remainingCreations));
      setOnline(true);
      const needsReview = remaining.some((item) => item.syncState === "needs-review") || remainingCreations.some((item) => item.syncState === "needs-review");
      const syncedCount = synced.length + createdFields.length;
      setMessage(needsReview ? "Some field changes need your review before they can sync." : syncedCount ? `${syncedCount} offline field change${syncedCount === 1 ? "" : "s"} synced.` : "");
      if (createdFields.length) window.dispatchEvent(new Event("farm-fields-changed"));
    } catch { setOnline(false); setFields(withQueuedFieldEdits(readOffline(token, "fields", []), readOffline(token, "pendingFieldUpdates", []), readOffline(token, "pendingFields", []))); setMessage("Connection unavailable · showing saved fields and queued changes."); }
    finally { setSyncing(false); }
  };
  useEffect(() => { load(); }, [token]);
  useEffect(() => {
    const wentOnline = () => { setOnline(true); load(); };
    const wentOffline = () => { setOnline(false); setFields(withQueuedFieldEdits(readOffline(token, "fields", []), readOffline(token, "pendingFieldUpdates", []), readOffline(token, "pendingFields", []))); setMessage("Offline · saved fields and new field drafts stay on this device until synced."); };
    window.addEventListener("online", wentOnline); window.addEventListener("offline", wentOffline);
    return () => { window.removeEventListener("online", wentOnline); window.removeEventListener("offline", wentOffline); };
  }, [token]);

  const queueFieldCreation = (fieldInput, clientMutationId, syncState = "pending", syncError = "") => {
    const localField = { ...fieldInput, id: `offline-${clientMutationId}`, revision: 0, createdAt: new Date().toISOString(), clientMutationId, offlineCreateState: syncState, offlineCreateError: syncError };
    const queue = readOffline(token, "pendingFields", []);
    writeOffline(token, "pendingFields", [...queue.filter((item) => item.clientMutationId !== clientMutationId), { clientMutationId, fieldInput, field: localField, syncState, syncError }]);
    setFields((current) => [localField, ...current.filter((item) => item.id !== localField.id)]);
    setForm(blankField);
    setMessage(syncState === "needs-review" ? `Field draft needs review: ${syncError}` : "New field saved on this device. It will sync when you reconnect.");
  };

  const retryFieldCreation = (field) => {
    const queue = readOffline(token, "pendingFields", []).map((item) => item.clientMutationId === field.clientMutationId ? { ...item, syncState: "pending", syncError: "" } : item);
    writeOffline(token, "pendingFields", queue);
    setFields((current) => current.map((item) => item.id === field.id ? { ...item, offlineCreateState: "pending", offlineCreateError: "" } : item));
    if (navigator.onLine) load();
  };

  const discardFieldCreation = (field) => {
    writeOffline(token, "pendingFields", readOffline(token, "pendingFields", []).filter((item) => item.clientMutationId !== field.clientMutationId));
    setFields((current) => current.filter((item) => item.id !== field.id));
    setMessage("Unsynced field draft discarded.");
  };

  const startFieldEdit = (field) => {
    setEditingFieldId(field.id);
    setForm({ name: field.name, area: String(field.area), crop: field.crop || "Maize", stage: field.stage || "Planning", sowingDate: field.sowingDate || "", latitude: field.latitude ?? "", longitude: field.longitude ?? "", boundaryText: (field.boundaryPoints || []).map((point) => `${point.latitude}, ${point.longitude}`).join("\n") });
    setMessage("");
  };

  const cancelFieldEdit = () => { setEditingFieldId(""); setForm(blankField); setMessage(""); };

  const addField = async (event) => {
    event.preventDefault();
    if (savingField) return;
    const boundaryLines = form.boundaryText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    let boundaryPoints = [];
    if (boundaryLines.length) {
      boundaryPoints = boundaryLines.map((line) => {
        const parts = line.split(/[ ,]+/).map(Number);
        return parts.length === 2 ? { latitude: parts[0], longitude: parts[1] } : null;
      });
      if (boundaryPoints.some((point) => !point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || point.latitude < -90 || point.latitude > 90 || point.longitude < -180 || point.longitude > 180)) {
        setMessage("Enter valid latitude and longitude values for every boundary point.");
        return;
      }
      if (boundaryPoints.length < 3 || boundaryPoints.length > 50) {
        setMessage("A boundary needs 3 to 50 coordinate points.");
        return;
      }
    }
    if ((form.latitude === "") !== (form.longitude === "")) { setMessage("Enter both latitude and longitude, or leave both blank."); return; }
    const { boundaryText, ...formValues } = form;
    const fieldInput = { ...formValues, area: Number(form.area), sowingDate: form.sowingDate || "", latitude: form.latitude === "" ? null : Number(form.latitude), longitude: form.longitude === "" ? null : Number(form.longitude), boundaryPoints };
    if (editingFieldId) {
      const original = fields.find((field) => field.id === editingFieldId);
      if (!original) { setMessage("This field is no longer available to edit."); return; }
      if (original.clientMutationId) {
        const pendingFields = readOffline(token, "pendingFields", []).map((item) => item.clientMutationId === original.clientMutationId
          ? { ...item, fieldInput, field: { ...item.field, ...fieldInput }, syncState: "pending", syncError: "" }
          : item);
        writeOffline(token, "pendingFields", pendingFields);
        setFields((current) => current.map((item) => item.id === original.id ? { ...item, ...fieldInput, offlineCreateState: "pending", offlineCreateError: "" } : item));
        setEditingFieldId(""); setForm(blankField);
        setMessage("Offline field draft updated. It will sync when you reconnect.");
        return;
      }
      if (!navigator.onLine || !online) {
        queueFieldUpdate(original, fieldInput);
        setEditingFieldId(""); setForm(blankField); setOnline(false);
        setMessage("Field details saved on this device. They will sync when you reconnect.");
        return;
      }
      setSavingField(true);
      try {
        const response = await fetch(`${apiUrl}/api/fields/${original.id}`, { method: "PATCH", headers, body: JSON.stringify({ ...fieldInput, baseRevision: original.revision ?? 0 }) });
        const data = await response.json();
        if (response.status === 409) {
          queueFieldUpdate(original, fieldInput, "needs-review", data.error, data.field);
          setEditingFieldId(""); setForm(blankField); setMessage("This field changed elsewhere. Review both versions before syncing.");
          return;
        }
        if (!response.ok) { setMessage(data.error || "Could not update this field."); return; }
        setFields((current) => { const updated = current.map((item) => item.id === data.id ? data : item); const cached = readOffline(token, "fields", []).map((item) => item.id === data.id ? data : item); writeOffline(token, "fields", cached); return updated; });
        window.dispatchEvent(new Event("farm-fields-changed"));
        setEditingFieldId(""); setForm(blankField); setMessage("Field details updated.");
      } catch (error) {
        if (error instanceof TypeError) { queueFieldUpdate(original, fieldInput); setEditingFieldId(""); setForm(blankField); setOnline(false); setMessage("Connection lost. Field details saved on this device and will sync later."); }
        else setMessage(error.message || "Could not update this field.");
      } finally { setSavingField(false); }
      return;
    }
    const clientMutationId = crypto.randomUUID();
    if (!navigator.onLine || !online) { queueFieldCreation(fieldInput, clientMutationId); setOnline(false); return; }
    setSavingField(true);
    try {
      const response = await fetch(`${apiUrl}/api/fields`, { method: "POST", headers, body: JSON.stringify({ ...fieldInput, clientMutationId }) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.error || "Could not save this field."); return; }
      setFields((previous) => { const updated = [data, ...previous]; const cached = readOffline(token, "fields", []).filter((item) => item.id !== data.id); writeOffline(token, "fields", [data, ...cached]); return updated; });
      window.dispatchEvent(new Event("farm-fields-changed"));
      setForm(blankField);
      setMessage("Field and coordinates saved to your farm profile.");
    } catch (error) {
      if (error instanceof TypeError) { queueFieldCreation(fieldInput, clientMutationId); setOnline(false); }
      else setMessage(error.message || "Could not save this field.");
    } finally { setSavingField(false); }
  };

  const queueFieldUpdate = (field, changes, syncState = "pending", syncError = "", remoteField = null) => {
    const queue = readOffline(token, "pendingFieldUpdates", []);
    const existing = queue.find((item) => item.fieldId === field.id);
    const update = { fieldId: field.id, baseUpdatedAt: existing?.baseUpdatedAt || field.updatedAt || field.createdAt, baseRevision: existing?.baseRevision ?? field.revision ?? 0, changes: { ...(existing?.changes || {}), ...changes }, syncState, syncError, remoteField };
    writeOffline(token, "pendingFieldUpdates", [...queue.filter((item) => item.fieldId !== field.id), update]);
    setFields((current) => current.map((item) => item.id === field.id ? { ...item, ...changes, offlineSyncState: syncState, offlineSyncError: syncError, offlineRemoteField: remoteField } : item));
    return update;
  };

  const updateField = async (field, changes) => {
    if (!navigator.onLine || !online) {
      queueFieldUpdate(field, changes);
      setOnline(false);
      setMessage("Field edit saved on this device. It will sync when you reconnect.");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/fields/${field.id}`, { method: "PATCH", headers, body: JSON.stringify({ ...changes, baseUpdatedAt: field.updatedAt || field.createdAt, baseRevision: field.revision ?? 0 }) });
      const data = await response.json();
      if (response.status === 409) {
        queueFieldUpdate(field, changes, "needs-review", data.error, data.field);
        setMessage("This field changed elsewhere. Choose which version to keep before syncing.");
        return;
      }
      if (!response.ok) { setMessage(data.error || "Could not update this field."); return; }
      setFields((previous) => { const updated = previous.map((item) => item.id === data.id ? data : item); const cached = readOffline(token, "fields", []).map((item) => item.id === data.id ? data : item); writeOffline(token, "fields", cached); return updated; });
      window.dispatchEvent(new Event("farm-fields-changed"));
      setMessage("");
    } catch {
      queueFieldUpdate(field, changes);
      setOnline(false);
      setMessage("Connection lost. Field edit saved on this device and will sync later.");
    }
  };

  const resolveFieldUpdate = (field, keepLocal) => {
    const queue = readOffline(token, "pendingFieldUpdates", []);
    const update = queue.find((item) => item.fieldId === field.id);
    if (!update) return;
    if (keepLocal) {
      const base = field.offlineRemoteField;
      const next = queue.map((item) => item.fieldId === field.id ? { ...item, baseUpdatedAt: base?.updatedAt || base?.createdAt || item.baseUpdatedAt, baseRevision: base?.revision ?? item.baseRevision ?? 0, syncState: "pending", syncError: "", remoteField: null } : item);
      writeOffline(token, "pendingFieldUpdates", next);
      setFields((current) => current.map((item) => item.id === field.id ? { ...item, offlineSyncState: "pending", offlineSyncError: "", offlineRemoteField: null } : item));
      setMessage(navigator.onLine ? "Your version is queued to sync." : "Your version is saved on this device and will sync when you reconnect.");
      if (navigator.onLine) load();
      return;
    }
    const remaining = queue.filter((item) => item.fieldId !== field.id);
    writeOffline(token, "pendingFieldUpdates", remaining);
    const savedField = field.offlineRemoteField || readOffline(token, "fields", []).find((item) => item.id === field.id);
    if (savedField) {
      setFields((current) => {
        const updated = current.map((item) => item.id === field.id ? savedField : item);
        const cached = readOffline(token, "fields", []).map((item) => item.id === field.id ? savedField : item);
        writeOffline(token, "fields", cached);
        return updated;
      });
    } else {
      setFields((current) => current.filter((item) => item.id !== field.id));
      writeOffline(token, "fields", readOffline(token, "fields", []).filter((item) => item.id !== field.id));
    }
    setMessage(field.offlineRemoteField ? "Server version restored on this device." : savedField ? "Rejected edit discarded; saved version restored." : "Rejected local edit discarded because the server no longer has this field.");
  };

  if (!token) return <section className="field-manager" id="fields"><p className="eyebrow">FARM & FIELD MANAGEMENT</p><h2>Sign in to save farm fields and locations.</h2></section>;

  return <section className="field-manager" id="fields">
    <div className="phase-heading"><p className="eyebrow">FARM & FIELD MANAGEMENT · FR-31</p><h2>See your fields on a coordinate map.</h2><p>Save field locations and boundary points. The map shows a spatial preview and links field records to their coordinates.</p><div className="field-connectivity"><p className="offline-status" role="status">{online ? "Online · field edits sync with your farm" : "Offline · saved edits stay on this device until synced"}</p><button type="button" className="outline-button" disabled={!navigator.onLine || syncing} onClick={load}>{syncing ? "Syncing…" : "Refresh & sync"}</button></div></div>
    <article className="panel field-map-card"><div className="card-title"><div><h3>Farm field map</h3><small>GPS coordinate view</small></div></div><CoordinateMap fields={fields} /></article>
    <div className="fields-manager-grid">
      <article className="panel my-fields"><div className="card-title"><h3>My fields</h3><span>{fields.length} saved</span></div>
        {fields.length ? fields.map((field) => <div className="managed-field" key={field.id}><span>⌖</span><div><b>{field.name}</b><small>{field.area} acres · {field.crop}</small>{field.latitude !== null && field.latitude !== undefined && <small>{field.latitude}, {field.longitude} · {field.boundaryPoints?.length || 0} boundary points</small>}<label className="field-sowing-date">Sowing date<input type="date" disabled={syncing || field.offlineSyncState === "needs-review" || Boolean(field.offlineCreateState)} value={field.sowingDate || ""} max={todayDate()} onChange={(event) => updateField(field, { sowingDate: event.target.value })} /></label>{field.offlineCreateState && <div className="field-sync-review"><small role="status">{field.offlineCreateState === "needs-review" ? `Field draft needs review: ${field.offlineCreateError}` : "New field waiting to sync"}</small>{field.offlineCreateState === "needs-review" && <div><button type="button" className="outline-button" onClick={() => retryFieldCreation(field)} disabled={!navigator.onLine || syncing}>Retry</button><button type="button" className="outline-button" onClick={() => discardFieldCreation(field)}>Discard draft</button></div>}</div>}{field.offlineSyncState && <div className="field-sync-review"><small role="status">{field.offlineSyncState === "needs-review" ? `Needs review: ${field.offlineSyncError}` : "Waiting to sync this field edit"}</small>{field.offlineSyncState === "needs-review" && <><small>Server version: {field.offlineRemoteField ? `${field.offlineRemoteField.name} · ${field.offlineRemoteField.area} acres · ${field.offlineRemoteField.crop} · ${field.offlineRemoteField.stage} · ${field.offlineRemoteField.sowingDate || "No sowing date"}` : "Field unavailable"}</small><div><button type="button" className="outline-button" onClick={() => resolveFieldUpdate(field, false)}>{field.offlineRemoteField ? "Use server version" : "Discard edit"}</button>{field.offlineRemoteField && <button type="button" className="outline-button" onClick={() => resolveFieldUpdate(field, true)}>Keep my edit</button>}</div></>}</div>}</div><select disabled={syncing || field.offlineSyncState === "needs-review" || Boolean(field.offlineCreateState)} value={field.stage} onChange={(event) => updateField(field, { stage: event.target.value })} aria-label={`Crop stage for ${field.name}`}><option>Planning</option><option>Sowing</option><option>Vegetative</option><option>Flowering</option><option>Harvest ready</option></select><button type="button" className="outline-button field-edit-button" disabled={syncing || Boolean(field.offlineSyncState)} onClick={() => startFieldEdit(field)}>Edit</button></div>) : <div className="empty">Add your first field to begin tracking its crop lifecycle.</div>}
      </article>
      <article className="panel add-field"><p className="eyebrow">{editingFieldId ? "EDIT FIELD" : "ADD FIELD"}</p><form onSubmit={addField}>
        <input required maxLength={100} placeholder="Field name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <div><input required type="number" min="0.1" step="0.1" placeholder="Area (acres)" value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} /><select value={form.crop} onChange={(event) => setForm({ ...form, crop: event.target.value })}><option>Maize</option><option>Rice</option><option>Cotton</option><option>Millet</option><option>Other</option></select></div>
        <label htmlFor="new-field-sowing-date">Sowing date · optional</label><input id="new-field-sowing-date" type="date" max={todayDate()} value={form.sowingDate} onChange={(event) => setForm({ ...form, sowingDate: event.target.value })} />
        <div><input type="number" min="-90" max="90" step="any" placeholder="Latitude (optional)" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /><input type="number" min="-180" max="180" step="any" placeholder="Longitude (optional)" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></div>
        <label htmlFor="field-boundary">Boundary points <small>One `latitude, longitude` pair per line; at least 3 points</small></label>
        <textarea id="field-boundary" rows="4" placeholder={"26.8501, 80.9401\n26.8505, 80.9410\n26.8498, 80.9414"} value={form.boundaryText} onChange={(event) => setForm({ ...form, boundaryText: event.target.value })} />
        <button type="submit" disabled={savingField}>{savingField ? "Saving…" : editingFieldId ? (!navigator.onLine || !online ? "Save offline edit" : "Save changes") : navigator.onLine && online ? "Save field" : "Save offline"}</button>{editingFieldId && <button type="button" className="outline-button" onClick={cancelFieldEdit} disabled={savingField}>Cancel edit</button>}
      </form>{message && <small className="form-message" role="status">{message}</small>}</article>
    </div>
  </section>;
}
