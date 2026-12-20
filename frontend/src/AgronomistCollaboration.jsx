import { useCallback, useEffect, useMemo, useState } from "react";
import "./collaboration.css";

const dataSections = [["fieldProfile", "Field profile"], ["soilTests", "Soil test history"], ["sensorReadings", "Sensor readings"], ["postHarvestPlans", "Post-harvest plans"], ["profitabilityPlans", "Profitability and costs"], ["tasks", "Field tasks"]];
const today = () => { const now = new Date(); return String(now.getFullYear()) + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0"); };

export default function AgronomistCollaboration({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [email, setEmail] = useState("");
  const [fields, setFields] = useState([]);
  const [collaborations, setCollaborations] = useState([]);
  const [advisorLinks, setAdvisorLinks] = useState([]);
  const [form, setForm] = useState({ email: "", fieldIds: [], sections: [] });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: "Bearer " + token }), [token]);

  const load = useCallback(async () => {
    if (!token) { setFields([]); setCollaborations([]); setAdvisorLinks([]); setEmail(""); return; }
    try {
      const urls = ["/api/auth/me", "/api/fields", "/api/collaborations", "/api/advisor/collaborations"];
      const responses = await Promise.all(urls.map((url) => fetch(apiUrl + url, { headers })));
      const data = await Promise.all(responses.map((response) => response.json()));
      const failedIndex = responses.findIndex((response) => !response.ok);
      if (failedIndex >= 0) throw new Error(data[failedIndex]?.error || "Could not load collaboration data.");
      setEmail(data[0].email || ""); setFields(data[1]); setCollaborations(data[2]); setAdvisorLinks(data[3]);
    } catch (requestError) { setError(requestError.message || "Could not reach the collaboration service."); }
  }, [apiUrl, headers, token]);

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync); window.addEventListener("storage", sync); window.addEventListener("farm-fields-changed", load);
    load();
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); window.removeEventListener("farm-fields-changed", load); };
  }, [load]);

  const toggle = (value, collection) => setForm((current) => ({ ...current, [collection]: current[collection].includes(value) ? current[collection].filter((item) => item !== value) : [...current[collection], value] }));
  const invite = async (event) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl + "/api/collaborations", { method: "POST", headers, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create advisor invite.");
      setCollaborations((items) => [data, ...items]); setForm({ email: "", fieldIds: [], sections: [] }); setNotice("Invite created. Copy the invitation link and send it to the advisor yourself.");
    } catch (requestError) { setError(requestError.message || "Could not create the invite."); }
    finally { setSaving(false); }
  };
  const revoke = async (item) => {
    setError("");
    try {
      const response = await fetch(apiUrl + "/api/collaborations/" + item.id, { method: "DELETE", headers });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || "Could not revoke access."); }
      setCollaborations((items) => items.map((entry) => entry.id === item.id ? { ...entry, status: "revoked" } : entry)); setNotice("Advisor access revoked.");
    } catch (requestError) { setError(requestError.message || "Could not revoke access."); }
  };
  const renew = async (item) => {
    setError(""); setNotice(""); setSaving(true);
    try {
      const response = await fetch(apiUrl + "/api/collaborations/" + item.id + "/renew", { method: "POST", headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not renew this invitation.");
      setCollaborations((items) => items.map((entry) => entry.id === data.id ? data : entry));
      setNotice("Invitation renewed. Copy the new link and send it to the advisor.");
    } catch (requestError) { setError(requestError.message || "Could not renew this invitation."); }
    finally { setSaving(false); }
  };

  if (!token) return <section className="collaboration" id="agronomist-collaboration"><p className="eyebrow">AGRONOMIST COLLABORATION · FR-48</p><h2>Sign in to share selected field records with an advisor.</h2></section>;
  return <section className="collaboration" id="agronomist-collaboration" aria-labelledby="collaboration-title">
    <div className="phase-heading"><p className="eyebrow">AGRONOMIST COLLABORATION · FR-48</p><h2 id="collaboration-title">Invite an advisor to selected field records.</h2><p>Access is limited to selected fields and data sections. Pending invites expire after 14 days, and accepted access can be revoked. The invitee must sign in with the invited account email. This prototype does not verify email ownership, so share links only with trusted recipients.</p></div>
    <form className="panel collaboration-invite" onSubmit={invite}><h3>Invite an advisor</h3><label>Email address<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="advisor@example.com" /></label><fieldset><legend>Fields to share</legend><div>{fields.map((field) => <label key={field.id}><input type="checkbox" checked={form.fieldIds.includes(field.id)} onChange={() => toggle(field.id, "fieldIds")} />{field.name} · {field.crop}</label>)}</div></fieldset><fieldset><legend>Data sections to share</legend><div>{dataSections.map(([key, label]) => <label key={key}><input type="checkbox" checked={form.sections.includes(key)} onChange={() => toggle(key, "sections")} />{label}</label>)}</div><small>Only selected sections are returned to the advisor account. Sharing Field tasks also allows the advisor to create follow-up tasks for the farmer.</small></fieldset><button type="submit" disabled={saving || !fields.length}>{saving ? "Creating invite…" : "Create invitation link"}</button>{!fields.length && <p className="empty">Create a saved field before inviting an advisor.</p>}</form>
    {collaborations.length > 0 && <div className="collaboration-list"><div className="phase-heading"><p className="eyebrow">YOUR SHARING</p><h3>Advisor invitations and access</h3></div>{collaborations.map((item) => <article className="panel collaboration-card" key={item.id}><div className="collaboration-card-head"><div><h4>{item.invitedEmail}</h4><small>{item.status} · Fields: {item.fieldNames.join(", ") || "none"} · Sections: {item.sections.join(", ")}</small></div><span className={"collab-status " + item.status}>{item.status}</span></div>{item.status === "pending" && <InviteLink inviteCode={item.inviteCode} />}{item.status === "expired" && <button type="button" className="collab-renew" disabled={saving} onClick={() => renew(item)}>Renew invitation</button>}{["pending", "accepted", "expired"].includes(item.status) && <button type="button" className="collab-revoke" onClick={() => revoke(item)}>Revoke access</button>}{["accepted", "revoked"].includes(item.status) && <OwnerNotes apiUrl={apiUrl} headers={headers} collaboration={item} />}<AuditTrail apiUrl={apiUrl} headers={headers} collaboration={item} />{item.followUps?.length > 0 && <div className="collab-followups"><b>Advisor follow-up tasks</b>{item.followUps.map((task) => <p key={task.id}>{task.title} · {task.field || "Field"} · {task.due || "No due date"} · {task.done ? "Done" : "Open"}</p>)}</div>}</article>)}</div>}
    {advisorLinks.length > 0 && <div className="advisor-board"><div className="phase-heading"><p className="eyebrow">ADVISOR WORKSPACE · {email}</p><h3>Fields shared with this account</h3></div>{advisorLinks.map((item) => <AdvisorCard key={item.id} apiUrl={apiUrl} headers={headers} collaboration={item} />)}</div>}
    {notice && <p className="collab-notice" role="status">{notice}</p>}{error && <p className="collab-error" role="alert">{error}</p>}
  </section>;
}

function InviteLink({ inviteCode }) {
  const [copied, setCopied] = useState(false);
  const link = window.location.origin + "/advisor-invite/" + inviteCode;
  return <div className="invite-link"><a href={link}>{link}</a><button type="button" className="outline-button" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy invite link"}</button><small>Send this link directly to the invited email address. No email is sent automatically.</small></div>;
}

function OwnerNotes({ apiUrl, headers, collaboration }) {
  const [notes, setNotes] = useState([]);
  useEffect(() => { fetch(apiUrl + "/api/collaborations/" + collaboration.id + "/notes", { headers }).then((response) => response.ok ? response.json() : []).then(setNotes).catch(() => {}); }, [apiUrl, headers, collaboration.id]);
  return <div className="collab-notes"><b>Advisor notes</b>{notes.length ? notes.map((note) => <p key={note.id}>{note.text}<small>{new Date(note.createdAt).toLocaleString()}</small></p>) : <small>No advisor notes yet.</small>}</div>;
}

function AuditTrail({ apiUrl, headers, collaboration }) {
  const [events, setEvents] = useState([]);
  useEffect(() => {
    fetch(apiUrl + "/api/collaborations/" + collaboration.id + "/audit", { headers })
      .then((response) => response.ok ? response.json() : [])
      .then(setEvents)
      .catch(() => setEvents([]));
  }, [apiUrl, headers, collaboration.id]);
  const labels = { invite_created: "Invitation created", invite_renewed: "Invitation renewed", invite_accepted: "Advisor accepted access", access_revoked: "Farmer revoked access", note_shared: "Advisor shared a note", follow_up_created: "Advisor added a follow-up task" };
  return <div className="collab-audit"><b>Access and activity history</b>{events.length ? <ol>{events.map((event) => <li key={event.id}><span>{labels[event.action] || "Collaboration activity"}</span><small>{event.actorName} · {new Date(event.createdAt).toLocaleString()}</small>{(event.fieldNames.length > 0 || event.sections.length > 0) && <small>{event.fieldNames.length > 0 ? `Fields: ${event.fieldNames.join(", ")}` : ""}{event.fieldNames.length > 0 && event.sections.length > 0 ? " · " : ""}{event.sections.length > 0 ? `Sections: ${event.sections.join(", ")}` : ""}</small>}</li>)}</ol> : <small>No activity has been recorded yet.</small>}</div>;
}

function AdvisorCard({ apiUrl, headers, collaboration }) {
  const [shared, setShared] = useState(null);
  const [notes, setNotes] = useState([]);
  const [note, setNote] = useState("");
  const [fieldRef, setFieldRef] = useState(collaboration.fields[0]?.id || "");
  const [task, setTask] = useState({ title: "", type: "Harvest", due: "" });
  const [message, setMessage] = useState("");
  useEffect(() => {
    Promise.all([fetch(apiUrl + "/api/advisor/collaborations/" + collaboration.id + "/shared-data", { headers }), fetch(apiUrl + "/api/collaborations/" + collaboration.id + "/notes", { headers })]).then(async ([dataResponse, notesResponse]) => { const [data, notesData] = await Promise.all([dataResponse.json(), notesResponse.json()]); if (dataResponse.ok) setShared(data); if (notesResponse.ok) setNotes(notesData); }).catch(() => {});
  }, [apiUrl, headers, collaboration.id]);
  const sendNote = async (event) => {
    event.preventDefault(); setMessage("");
    const response = await fetch(apiUrl + "/api/collaborations/" + collaboration.id + "/notes", { method: "POST", headers, body: JSON.stringify({ text: note, fieldRef }) });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error || "Could not send note.");
    setNotes((items) => [data, ...items]); setNote(""); setMessage("Note shared with the farmer.");
  };
  const createTask = async (event) => {
    event.preventDefault(); setMessage("");
    const response = await fetch(apiUrl + "/api/collaborations/" + collaboration.id + "/tasks", { method: "POST", headers, body: JSON.stringify({ ...task, fieldRef }) });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error || "Could not create follow-up.");
    setTask({ title: "", type: "Harvest", due: "" }); setMessage("Follow-up task added to the farmer's task list.");
  };
  return <article className="panel advisor-collaboration"><div className="collaboration-card-head"><div><p className="eyebrow">ACCEPTED ADVISOR ACCESS</p><h4>{shared?.fields?.map((field) => field.name).join(", ") || "Shared field records"}</h4></div><small>{collaboration.sections.join(", ")}</small></div>{shared ? <div className="shared-data">{Object.entries(shared.data).map(([section, rows]) => <details key={section}><summary>{section.replace(/[A-Z]/g, (letter) => " " + letter.toLowerCase())} · {rows.length} records</summary><pre>{JSON.stringify(rows, null, 2)}</pre></details>)}</div> : <p>Loading shared records…</p>}<div className="advisor-actions"><label>Field<select value={fieldRef} onChange={(event) => setFieldRef(event.target.value)}>{(shared?.fields || collaboration.fields).map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}</select></label><form onSubmit={sendNote}><label>Advisor note<textarea required minLength="3" maxLength="1500" rows="3" value={note} onChange={(event) => setNote(event.target.value)} /></label><button type="submit">Share note</button></form>{collaboration.sections.includes("tasks") && <form onSubmit={createTask}><label>Follow-up task<input required maxLength="120" value={task.title} onChange={(event) => setTask({ ...task, title: event.target.value })} /></label><div><select value={task.type} onChange={(event) => setTask({ ...task, type: event.target.value })}><option>Harvest</option><option>Irrigation</option><option>Fertilizer</option><option>Sowing</option><option>Spray</option></select><input type="date" min={today()} value={task.due} onChange={(event) => setTask({ ...task, due: event.target.value })} /></div><button type="submit">Add farmer follow-up</button></form>}</div><div className="collab-notes"><b>Notes</b>{notes.map((entry) => <p key={entry.id}>{entry.text}<small>{new Date(entry.createdAt).toLocaleString()}</small></p>)}</div>{message && <small role="status">{message}</small>}</article>;
}

export function InviteAcceptance({ apiUrl, inviteCode }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const sync = () => setToken(localStorage.getItem("farmer-token") || ""); window.addEventListener("farmer-auth-changed", sync); window.addEventListener("storage", sync); return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); }; }, []);
  const accept = async () => {
    if (!token) return setError("Sign in with the email address the farmer invited, then accept this invitation.");
    setBusy(true); setError("");
    try { const response = await fetch(apiUrl + "/api/collaborations/invites/" + encodeURIComponent(inviteCode) + "/accept", { method: "POST", headers: { Authorization: "Bearer " + token } }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not accept invite."); setMessage("Access accepted. Open Agronomist Collaboration from the farm dashboard to view shared records."); }
    catch (requestError) { setError(requestError.message || "Could not accept invite."); }
    finally { setBusy(false); }
  };
  return <main className="public-traceability"><a className="traceability-brand" href="/">🌱 AI Smart Farming</a><article className="panel public-lot"><p className="eyebrow">AGRONOMIST INVITATION · FR-48</p><h1>Review field access</h1><p>Accept only if you signed in with the email address the farmer invited. The farmer selected the fields and data categories shown in the invitation.</p><button type="button" onClick={accept} disabled={busy}>{busy ? "Accepting…" : "Accept invitation"}</button>{message && <p role="status">{message}</p>}{error && <p className="collab-error" role="alert">{error}</p>}</article></main>;
}

