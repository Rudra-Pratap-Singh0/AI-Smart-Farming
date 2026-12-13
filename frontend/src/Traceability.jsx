import { useCallback, useEffect, useMemo, useState } from "react";
import "./traceability.css";

const sharedOptions = [
  ["crop", "Crop"], ["season", "Season"], ["harvestDate", "Harvest date"], ["quantityKg", "Harvest quantity"],
  ["grade", "Grade / quality note"], ["cropHistory", "Crop history"], ["inputRecords", "Input records"]
];
const emptyForm = () => ({ fieldId: "", lotName: "", season: String(new Date().getFullYear()), harvestDate: new Date().toISOString().slice(0, 10), quantityKg: "", grade: "", cropHistory: "", inputRecords: "", sharedFields: Object.fromEntries(sharedOptions.map(([key]) => [key, false])) });

export default function Traceability({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [lots, setLots] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

  const load = useCallback(async () => {
    if (!token) { setFields([]); setLots([]); return; }
    try {
      const [fieldResponse, lotResponse] = await Promise.all([fetch(`${apiUrl}/api/fields`, { headers }), fetch(`${apiUrl}/api/traceability/lots`, { headers })]);
      const [fieldData, lotData] = await Promise.all([fieldResponse.json(), lotResponse.json()]);
      if (!fieldResponse.ok || !lotResponse.ok) throw new Error(fieldData.error || lotData.error || "Could not load your traceability records.");
      setFields(fieldData); setLots(lotData);
      setForm((current) => ({ ...current, fieldId: fieldData.some((field) => field.id === current.fieldId) ? current.fieldId : fieldData[0]?.id || "" }));
    } catch (requestError) { setError(requestError.message || "Could not reach the traceability service."); }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync); window.addEventListener("storage", sync); window.addEventListener("farm-fields-changed", load);
    load();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); window.removeEventListener("farm-fields-changed", load); };
  }, [load]);

  const createLot = async (event) => {
    event.preventDefault(); setError(""); setNotice(""); setSaving(true);
    try {
      const response = await fetch(`${apiUrl}/api/traceability/lots`, { method: "POST", headers, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create harvest lot.");
      setLots((current) => [data, ...current]); setNotice("Harvest lot created. Only the fields you selected are visible through its public link.");
      setForm((current) => ({ ...emptyForm(), fieldId: current.fieldId }));
    } catch (requestError) { setError(requestError.message || "Could not create harvest lot."); }
    finally { setSaving(false); }
  };

  const updateLot = async (lot, update) => {
    setError(""); setNotice("");
    try {
      const response = await fetch(`${apiUrl}/api/traceability/lots/${lot.id}`, { method: "PATCH", headers, body: JSON.stringify(update) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update sharing settings.");
      setLots((current) => current.map((item) => item.id === data.id ? data : item));
      setNotice(update.active === false ? "Public lot link revoked." : "Buyer sharing choices saved.");
    } catch (requestError) { setError(requestError.message || "Could not update lot."); }
  };

  if (!token) return <section className="traceability-manager" id="traceability"><p className="eyebrow">PRODUCE TRACEABILITY · FR-47</p><h2>Sign in to create a harvest lot and buyer link.</h2></section>;
  return <section className="traceability-manager" id="traceability" aria-labelledby="traceability-title">
    <div className="phase-heading"><p className="eyebrow">PRODUCE TRACEABILITY · FR-47</p><h2 id="traceability-title">Create a shareable record for a harvest lot.</h2><p>Choose which crop, harvest, and record details a buyer can view. No field coordinates, farm identity, or private account details are shared.</p></div>
    <form className="panel traceability-form" onSubmit={createLot}>
      <div className="traceability-fields"><label>Farm field<select required value={form.fieldId} onChange={(event) => setForm({ ...form, fieldId: event.target.value })}><option value="">Select field</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.name} · {field.crop}</option>)}</select></label><label>Season year<input required type="number" min="2000" max="2100" value={form.season} onChange={(event) => setForm({ ...form, season: event.target.value })} /></label><label>Lot name <small>Private label</small><input maxLength="80" value={form.lotName} onChange={(event) => setForm({ ...form, lotName: event.target.value })} placeholder="e.g. North plot harvest" /></label><label>Harvest date<input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.harvestDate} onChange={(event) => setForm({ ...form, harvestDate: event.target.value })} /></label><label>Harvest quantity <small>kg</small><input required type="number" min="0.01" step="any" value={form.quantityKg} onChange={(event) => setForm({ ...form, quantityKg: event.target.value })} /></label><label>Grade / quality note<input maxLength="80" value={form.grade} onChange={(event) => setForm({ ...form, grade: event.target.value })} placeholder="Optional" /></label></div>
      <label className="traceability-textarea">Crop history <small>Farmer-entered, optional</small><textarea maxLength="500" rows="2" value={form.cropHistory} onChange={(event) => setForm({ ...form, cropHistory: event.target.value })} /></label>
      <label className="traceability-textarea">Input records <small>Farmer-entered summary, optional</small><textarea maxLength="500" rows="2" value={form.inputRecords} onChange={(event) => setForm({ ...form, inputRecords: event.target.value })} /></label>
      <fieldset className="traceability-consent"><legend>Buyer-visible information · choose explicitly</legend><div>{sharedOptions.map(([key, label]) => <label key={key}><input type="checkbox" checked={form.sharedFields[key]} onChange={(event) => setForm({ ...form, sharedFields: { ...form.sharedFields, [key]: event.target.checked } })} />{label}</label>)}</div><small>Nothing is shared by default. You can change these choices or revoke the link later.</small></fieldset>
      <button type="submit" disabled={saving || !fields.length}>{saving ? "Creating…" : "Create harvest lot link"}</button>
      {!fields.length && <p className="empty">Save a farm field before creating a traceability lot.</p>}
    </form>
    {lots.length > 0 && <div className="traceability-lots"><div className="phase-heading"><p className="eyebrow">YOUR HARVEST LOTS</p><h3>Manage buyer links and consent.</h3></div>{lots.map((lot) => <LotCard key={lot.id} lot={lot} field={fields.find((item) => item.id === lot.fieldId)} onSave={updateLot} />)}</div>}
    {notice && <p className="traceability-notice" role="status">{notice}</p>}{error && <p className="traceability-error" role="alert">{error}</p>}
  </section>;
}

function LotCard({ lot, field, onSave }) {
  const [shares, setShares] = useState(lot.sharedFields || {});
  const [copied, setCopied] = useState(false);
  const publicUrl = `${window.location.origin}${lot.publicPath}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(publicUrl)}`;
  return <article className="panel traceability-lot"><div className="traceability-lot-header"><div><p className="eyebrow">{field?.crop || "Harvest lot"} · {lot.details.season}</p><h4>{lot.lotName || lot.lotCode}</h4><small>{field?.name || "Saved field"} · Created {new Date(lot.createdAt).toLocaleDateString()}</small></div><span className={lot.active ? "lot-active" : "lot-revoked"}>{lot.active ? "Link active" : "Link revoked"}</span></div><div className="traceability-sharing">{sharedOptions.map(([key, label]) => <label key={key}><input type="checkbox" checked={shares[key] === true} disabled={!lot.active} onChange={(event) => setShares((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div><div className="traceability-lot-actions"><button type="button" className="outline-button" disabled={!lot.active} onClick={() => onSave(lot, { sharedFields: shares })}>Save sharing choices</button>{lot.active && <button type="button" className="traceability-revoke" onClick={() => onSave(lot, { active: false })}>Revoke public link</button>}</div>{lot.active && <div className="traceability-qr"><img src={qrUrl} alt={`QR code for harvest lot ${lot.lotCode}`} loading="lazy" /><div><b>Public buyer link</b><a href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</a><button type="button" className="outline-button" onClick={async () => { try { await navigator.clipboard.writeText(publicUrl); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy link"}</button><small>The QR image is requested from QRServer, which receives this public link to generate the code.</small></div></div>}</article>); }

export function PublicTraceability({ apiUrl, publicId }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`${apiUrl}/api/traceability/lots/${encodeURIComponent(publicId)}`).then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Lot link unavailable."); if (!cancelled) setRecord(data); }).catch((requestError) => { if (!cancelled) setError(requestError.message || "Could not load this lot."); });
    return () => { cancelled = true; };
  }, [apiUrl, publicId]);
  return <main className="public-traceability"><a className="traceability-brand" href="/">🌱 AI Smart Farming</a>{record ? <article className="panel public-lot"><p className="eyebrow">HARVEST LOT · {record.lotCode}</p><h1>Produce record</h1>{Object.entries(record.details).length ? <dl>{sharedOptions.filter(([key]) => Object.hasOwn(record.details, key)).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{key === "quantityKg" ? `${record.details[key]} kg` : record.details[key] || "—"}</dd></div>)}</dl> : <p>The farmer has not shared any lot details.</p>}<small>{record.provenance}. Recorded {new Date(record.recordedAt).toLocaleDateString()}.</small></article> : <article className="panel public-lot"><p>{error || "Loading harvest record…"}</p></article>}</main>;
}
