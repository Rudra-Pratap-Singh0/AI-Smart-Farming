import { useCallback, useEffect, useMemo, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage";

const emptyForm = { title: "", type: "Irrigation", due: "" };
const withTaskMutations = (tasks, mutations) => {
  const result = tasks.map((task) => {
    const mutation = mutations.find((item) => item.taskId === task.id);
    if (!mutation) return task;
    return { ...task, ...(mutation.kind === "update" ? { done: mutation.done } : mutation.kind === "edit" ? mutation.changes : {}), syncState: mutation.kind === "delete" && mutation.syncState === "pending" ? "delete-pending" : mutation.syncState, syncError: mutation.syncError, remoteTask: mutation.remoteTask, mutationKind: mutation.kind, taskMutationId: mutation.mutationId };
  });
  for (const mutation of mutations) if (!result.some((task) => task.id === mutation.taskId) && mutation.snapshot) result.push({ ...mutation.snapshot, ...(mutation.kind === "update" ? { done: mutation.done } : mutation.kind === "edit" ? mutation.changes : {}), syncState: "needs-review", syncError: mutation.syncError || "Task is no longer available on the server.", remoteTask: mutation.remoteTask, mutationKind: mutation.kind, taskMutationId: mutation.mutationId });
  return result;
};

function dayNumber(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function dueLabel(value, today) {
  const due = dayNumber(value);
  if (due === null) return "No due date";
  const days = Math.round((due - today) / 86400000);
  if (days < 0) return `${Math.abs(days)} day${days === -1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days <= 7) return `Due in ${days} days`;
  return new Date(due).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

export default function TaskManager({ apiUrl }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingTaskId, setEditingTaskId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(() => navigator.onLine);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const openTasks = tasks.filter((task) => !task.done);
  const overdueCount = openTasks.filter((task) => {
    const due = dayNumber(task.due);
    return due !== null && due < today;
  }).length;
  const upcomingCount = openTasks.filter((task) => {
    const due = dayNumber(task.due);
    return due !== null && due >= today && due <= today + 7 * 86400000;
  }).length;
  const sortedTasks = [...tasks].sort((a, b) => {
    if (a.done !== b.done) return Number(a.done) - Number(b.done);
    const aDue = dayNumber(a.due) ?? Number.MAX_SAFE_INTEGER;
    const bDue = dayNumber(b.due) ?? Number.MAX_SAFE_INTEGER;
    return aDue - bDue;
  });

  useEffect(() => {
    const syncToken = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", syncToken);
    window.addEventListener("storage", syncToken);
    return () => {
      window.removeEventListener("farmer-auth-changed", syncToken);
      window.removeEventListener("storage", syncToken);
    };
  }, []);

  const syncPendingTasks = useCallback(async () => {
    const queue = readOffline(token, "pendingTasks", []);
    const remaining = [];
    const synced = [];
    for (const task of queue) {
      if (task.syncState === "needs-review") { remaining.push(task); continue; }
      try {
        const response = await fetch(`${apiUrl}/api/farm-tasks`, { method: "POST", headers, body: JSON.stringify({ title: task.title, type: task.type, due: task.due, clientMutationId: task.clientMutationId }) });
        const data = await response.json();
        if (response.ok) synced.push(data);
        else if (response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 429) remaining.push({ ...task, syncState: "needs-review", syncError: data.error || "Server rejected this task." });
        else remaining.push(task);
      } catch { remaining.push(task); }
    }
    writeOffline(token, "pendingTasks", remaining);
    return { remaining, synced };
  }, [apiUrl, headers, token]);

  const syncTaskMutations = useCallback(async (serverTasks) => {
    const queue = readOffline(token, "taskMutations", []);
    const remaining = [];
    let current = [...serverTasks];
    for (const mutation of queue) {
      if (mutation.syncState === "needs-review") { remaining.push(mutation); continue; }
      const task = current.find((item) => item.id === mutation.taskId);
      if (!task) {
        if (mutation.kind === "delete") continue;
        remaining.push({ ...mutation, syncState: "needs-review", syncError: "This task is no longer available on the server." });
        continue;
      }
      try {
        const response = mutation.kind === "delete"
          ? await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "DELETE", headers, body: JSON.stringify({ baseRevision: mutation.baseRevision }) })
          : await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "PATCH", headers, body: JSON.stringify({ ...(mutation.kind === "update" ? { done: mutation.done } : mutation.changes), baseRevision: mutation.baseRevision }) });
        const data = response.status === 204 ? null : await response.json();
        if (response.ok) current = mutation.kind === "delete" ? current.filter((item) => item.id !== task.id) : current.map((item) => item.id === task.id ? data : item);
        else if (response.status === 409) remaining.push({ ...mutation, syncState: "needs-review", syncError: data.error || "This task changed on the server.", remoteTask: data.task });
        else if (response.status === 404 && mutation.kind === "delete") current = current.filter((item) => item.id !== task.id);
        else if (response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 429) remaining.push({ ...mutation, syncState: "needs-review", syncError: data.error || "The server rejected this change." });
        else remaining.push(mutation);
      } catch { remaining.push(mutation); }
    }
    writeOffline(token, "taskMutations", remaining);
    return { remaining, serverTasks: current };
  }, [apiUrl, headers, token]);

  const load = useCallback(async () => {
    if (!token) { setTasks([]); return; }
    const cached = readOffline(token, "tasks", []);
    const pending = readOffline(token, "pendingTasks", []);
    if (!navigator.onLine) { setOnline(false); setTasks([...pending, ...withTaskMutations(cached, readOffline(token, "taskMutations", []))]); return; }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your farm tasks.");
      const sync = await syncPendingTasks();
      const baseTasks = [...sync.synced, ...data].filter((task, index, rows) => rows.findIndex((item) => item.id === task.id) === index);
      const mutationSync = await syncTaskMutations(baseTasks);
      setOnline(true);
      const all = [...sync.remaining, ...withTaskMutations(mutationSync.serverTasks, mutationSync.remaining)].filter((task, index, rows) => rows.findIndex((item) => item.id === task.id) === index);
      setTasks(all);
      writeOffline(token, "tasks", mutationSync.serverTasks);
    } catch (requestError) {
      setOnline(requestError instanceof TypeError ? false : navigator.onLine);
      setTasks([...readOffline(token, "pendingTasks", []), ...withTaskMutations(cached, readOffline(token, "taskMutations", []))]);
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, headers, syncPendingTasks, syncTaskMutations, token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const wentOnline = () => { setOnline(true); load(); };
    const wentOffline = () => setOnline(false);
    window.addEventListener("online", wentOnline);
    window.addEventListener("offline", wentOffline);
    return () => { window.removeEventListener("online", wentOnline); window.removeEventListener("offline", wentOffline); };
  }, [load]);

  const add = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title || saving) return;
    setSaving(true);
    setError("");
    const clientMutationId = crypto.randomUUID();
    const queuedTask = { id: `offline-${clientMutationId}`, clientMutationId, title, type: form.type, due: form.due, done: false, createdAt: new Date().toISOString(), syncState: "pending" };
    if (!navigator.onLine) {
      const queue = readOffline(token, "pendingTasks", []);
      writeOffline(token, "pendingTasks", [queuedTask, ...queue]);
      setTasks((current) => [queuedTask, ...current]);
      setForm(emptyForm);
      setOnline(false);
      setError("Task saved on this device. It will sync when you reconnect.");
      setSaving(false);
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks`, { method: "POST", headers, body: JSON.stringify({ ...form, title, clientMutationId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save this task.");
      setTasks((current) => [data, ...current]);
      writeOffline(token, "tasks", [data, ...readOffline(token, "tasks", []).filter((item) => item.id !== data.id)]);
      setForm(emptyForm);
    } catch (requestError) {
      if (requestError instanceof TypeError) {
        const queue = readOffline(token, "pendingTasks", []);
        writeOffline(token, "pendingTasks", [queuedTask, ...queue]);
        setTasks((current) => [queuedTask, ...current]);
        setForm(emptyForm);
        setOnline(false);
        setError("Connection lost. Task saved on this device and will sync later.");
      } else setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setSaving(false);
    }
  };

  const retryTask = (task) => {
    const queue = readOffline(token, "pendingTasks", []).map((item) => item.clientMutationId === task.clientMutationId ? { ...item, syncState: "pending", syncError: "" } : item);
    writeOffline(token, "pendingTasks", queue);
    setTasks((current) => current.map((item) => item.clientMutationId === task.clientMutationId ? { ...item, syncState: "pending", syncError: "" } : item));
    if (navigator.onLine) load();
  };

  const discardTask = (task) => {
    writeOffline(token, "pendingTasks", readOffline(token, "pendingTasks", []).filter((item) => item.clientMutationId !== task.clientMutationId));
    setTasks((current) => current.filter((item) => item.clientMutationId !== task.clientMutationId));
  };

  const queueTaskMutation = (task, mutation, syncState = "pending", syncError = "", remoteTask = null) => {
    const queue = readOffline(token, "taskMutations", []);
    const existing = queue.find((item) => item.taskId === task.id);
    const item = { mutationId: existing?.mutationId || crypto.randomUUID(), taskId: task.id, kind: mutation.kind, done: mutation.done, changes: mutation.changes, baseRevision: existing?.baseRevision ?? task.revision ?? 0, snapshot: existing?.snapshot || task, syncState, syncError, remoteTask };
    writeOffline(token, "taskMutations", [...queue.filter((entry) => entry.taskId !== task.id), item]);
    setTasks((current) => current.map((entry) => entry.id === task.id ? { ...entry, ...(item.kind === "update" ? { done: item.done } : item.kind === "edit" ? item.changes : {}), syncState: item.kind === "delete" && syncState === "pending" ? "delete-pending" : syncState, syncError, remoteTask, mutationKind: item.kind, taskMutationId: item.mutationId } : entry));
  };

  const resolveTaskMutation = (task, keepLocal) => {
    const queue = readOffline(token, "taskMutations", []);
    const mutation = queue.find((item) => item.mutationId === task.taskMutationId);
    if (!mutation) return;
    if (keepLocal && mutation.remoteTask) {
      writeOffline(token, "taskMutations", queue.map((item) => item.mutationId === mutation.mutationId ? { ...item, baseRevision: mutation.remoteTask.revision ?? 0, syncState: "pending", syncError: "", remoteTask: null } : item));
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, syncState: mutation.kind === "delete" ? "delete-pending" : "pending", syncError: "", remoteTask: null } : item));
      if (navigator.onLine) load();
      return;
    }
    writeOffline(token, "taskMutations", queue.filter((item) => item.mutationId !== mutation.mutationId));
    if (mutation.remoteTask) {
      setTasks((current) => current.map((item) => item.id === task.id ? mutation.remoteTask : item));
      writeOffline(token, "tasks", readOffline(token, "tasks", []).map((item) => item.id === task.id ? mutation.remoteTask : item));
    } else {
      setTasks((current) => current.filter((item) => item.id !== task.id));
      writeOffline(token, "tasks", readOffline(token, "tasks", []).filter((item) => item.id !== task.id));
    }
  };

  const cancelQueuedTaskMutation = (task) => {
    writeOffline(token, "taskMutations", readOffline(token, "taskMutations", []).filter((item) => item.mutationId !== task.taskMutationId));
    const saved = readOffline(token, "tasks", []).find((item) => item.id === task.id) || task;
    setTasks((current) => current.map((item) => item.id === task.id ? saved : item));
  };

  const startTaskEdit = (task) => {
    setEditingTaskId(task.id);
    setForm({ title: task.title, type: task.type, due: task.due || "" });
    setError("");
  };

  const cancelTaskEdit = () => { setEditingTaskId(""); setForm(emptyForm); setError(""); };

  const saveTaskEdit = async (event) => {
    event.preventDefault();
    if (!editingTaskId || saving) return;
    const task = tasks.find((item) => item.id === editingTaskId);
    if (!task) return cancelTaskEdit();
    const changes = { title: form.title.trim(), type: form.type, due: form.due };
    if (!changes.title) { setError("Task title is required."); return; }
    if (task.clientMutationId) {
      const queue = readOffline(token, "pendingTasks", []).map((item) => item.clientMutationId === task.clientMutationId
        ? { ...item, ...changes, syncState: "pending", syncError: "" }
        : item);
      writeOffline(token, "pendingTasks", queue);
      setTasks((current) => current.map((item) => item.clientMutationId === task.clientMutationId ? { ...item, ...changes, syncState: "pending", syncError: "" } : item));
      setEditingTaskId(""); setForm(emptyForm);
      setError("Offline task draft updated. It will sync when you reconnect.");
      return;
    }
    const mutation = { kind: "edit", changes };
    setError("");
    const finishEditing = () => { setEditingTaskId(""); setForm(emptyForm); };
    if (!navigator.onLine || !online) {
      queueTaskMutation(task, mutation);
      finishEditing(); setOnline(false); setError("Task edit saved on this device. It will sync when you reconnect."); return;
    }
    setSaving(true);
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "PATCH", headers, body: JSON.stringify({ ...changes, baseRevision: task.revision ?? 0 }) });
      const data = await response.json();
      if (response.status === 409) { queueTaskMutation(task, mutation, "needs-review", data.error, data.task); finishEditing(); setError("This task changed elsewhere. Review both versions before syncing."); return; }
      if (!response.ok) throw new Error(data.error || "Could not update this task.");
      setTasks((current) => current.map((item) => item.id === data.id ? data : item));
      writeOffline(token, "tasks", readOffline(token, "tasks", []).map((item) => item.id === data.id ? data : item));
      finishEditing();
    } catch (requestError) {
      if (requestError instanceof TypeError) { queueTaskMutation(task, mutation); finishEditing(); setOnline(false); setError("Connection lost. Task edit saved on this device and will sync later."); }
      else setError(requestError.message || "Could not update this task.");
    } finally { setSaving(false); }
  };

  const toggle = async (task) => {
    setError("");
    const mutation = { kind: "update", done: !task.done };
    if (!navigator.onLine || !online) { queueTaskMutation(task, mutation); setOnline(false); setError("Task update saved on this device. It will sync when you reconnect."); return; }
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "PATCH", headers, body: JSON.stringify({ done: mutation.done, baseRevision: task.revision ?? 0 }) });
      const data = await response.json();
      if (response.status === 409) { queueTaskMutation(task, mutation, "needs-review", data.error, data.task); setError("This task changed elsewhere. Review both versions before syncing."); return; }
      if (!response.ok) throw new Error(data.error || "Could not update this task.");
      setTasks((current) => current.map((item) => item.id === data.id ? data : item));
      writeOffline(token, "tasks", readOffline(token, "tasks", []).map((item) => item.id === data.id ? data : item));
    } catch (requestError) {
      if (requestError instanceof TypeError) { queueTaskMutation(task, mutation); setOnline(false); setError("Connection lost. Task update saved on this device and will sync later."); }
      else setError(requestError.message || "Could not reach the farming service.");
    }
  };

  const remove = async (task) => {
    setError("");
    const mutation = { kind: "delete" };
    if (!navigator.onLine || !online) { queueTaskMutation(task, mutation); setOnline(false); setError("Task deletion saved on this device. It will sync when you reconnect."); return; }
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "DELETE", headers, body: JSON.stringify({ baseRevision: task.revision ?? 0 }) });
      if (response.status === 409) { const data = await response.json(); queueTaskMutation(task, mutation, "needs-review", data.error, data.task); setError("This task changed elsewhere. Review it before confirming deletion."); return; }
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not delete this task.");
      }
      setTasks((current) => current.filter((item) => item.id !== task.id));
      writeOffline(token, "tasks", readOffline(token, "tasks", []).filter((item) => item.id !== task.id));
    } catch (requestError) {
      if (requestError instanceof TypeError) { queueTaskMutation(task, mutation); setOnline(false); setError("Connection lost. Task deletion saved on this device and will sync later."); }
      else setError(requestError.message || "Could not reach the farming service.");
    }
  };

  if (!token) return <section className="task-manager" id="tasks"><p className="eyebrow">FARM TASK MANAGER</p><h2>Sign in to save farm tasks and reminders.</h2></section>;

  return <section className="task-manager" id="tasks" aria-labelledby="task-manager-title">
    <div className="phase-heading"><p className="eyebrow">FARM TASK MANAGER</p><h2 id="task-manager-title">Turn crop plans into completed work.</h2><p>Add farm work and track what is done across the season.</p></div>
    <div className="task-manager-grid">
      <article className="panel task-form"><p className="eyebrow">{editingTaskId ? "EDIT TASK" : "NEW TASK"}</p><form onSubmit={editingTaskId ? saveTaskEdit : add}>
        <label className="sr-only" htmlFor="farm-task-title">Task title</label>
        <input id="farm-task-title" required maxLength={120} placeholder="Task title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <label className="sr-only" htmlFor="farm-task-type">Task type</label>
        <select id="farm-task-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option>Irrigation</option><option>Fertilizer</option><option>Spray</option><option>Sowing</option><option>Harvest</option></select>
        <label className="sr-only" htmlFor="farm-task-due">Due date</label>
        <input id="farm-task-due" type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} />
        <button type="submit" disabled={saving || !form.title.trim()}>{saving ? "Saving…" : editingTaskId ? (!online || !navigator.onLine ? "Save offline edit" : "Save changes") : online ? "Add task" : "Save offline"}</button>{editingTaskId && <button type="button" className="outline-button" onClick={cancelTaskEdit} disabled={saving}>Cancel edit</button>}
      </form></article>
      <article className="panel saved-tasks"><div className="card-title"><h3>Saved tasks</h3><span>{openTasks.length} open</span><button type="button" className="outline-button" disabled={!navigator.onLine || loading} onClick={load}>{loading ? "Syncing…" : "Refresh & sync"}</button></div>
        <p className="offline-status" role="status">{online ? "Online · changes sync with your farm" : "Offline · task changes stay on this device until synced"}</p>
        <div className="task-summary"><span><b>{overdueCount}</b> overdue</span><span><b>{upcomingCount}</b> due in 7 days</span></div>
        {loading ? <p>Loading your tasks…</p> : tasks.length ? sortedTasks.map((task) => <div className="saved-task-row" key={task.id}><label className={task.done ? "done" : ""}><input type="checkbox" checked={task.done} disabled={Boolean(task.syncState)} onChange={() => toggle(task)} /><span><b>{task.title}</b><small>{task.type} · {task.due || "Not scheduled"}</small><small className={!task.done && dayNumber(task.due) !== null && dayNumber(task.due) < today ? "task-overdue" : "task-due-label"}>{task.done ? "Completed" : dueLabel(task.due, today)}</small>{task.syncState && <small className="offline-status">{task.syncState === "delete-pending" ? "Delete waiting to sync" : task.syncState === "needs-review" ? `Needs review: ${task.syncError}` : task.taskMutationId ? "Task change waiting to sync" : "Waiting to sync"}</small>}{task.taskMutationId && task.syncState === "needs-review" && <small className="offline-status">Server version: {task.remoteTask ? `${task.remoteTask.done ? "Completed" : "Open"} · ${task.remoteTask.title} · ${task.remoteTask.type} · ${task.remoteTask.due || "No due date"}` : "Task unavailable"}</small>}</span></label>{task.taskMutationId && task.syncState === "needs-review" ? <span><button type="button" onClick={() => resolveTaskMutation(task, false)}>Use server version</button>{task.remoteTask && <button type="button" onClick={() => resolveTaskMutation(task, true)}>{task.mutationKind === "delete" ? "Keep my delete" : "Keep my change"}</button>}</span> : task.syncState === "needs-review" ? <span>{task.clientMutationId && <button type="button" className="outline-button" onClick={() => startTaskEdit(task)}>Edit draft</button>}<button type="button" onClick={() => retryTask(task)} disabled={!online}>Retry</button><button type="button" className="delete-task" onClick={() => discardTask(task)}>Discard</button></span> : task.syncState === "delete-pending" ? <button type="button" className="delete-task" onClick={() => cancelQueuedTaskMutation(task)}>Undo delete</button> : task.taskMutationId && task.syncState === "pending" ? <button type="button" className="outline-button" onClick={() => cancelQueuedTaskMutation(task)}>Cancel queued change</button> : task.clientMutationId && task.syncState ? <span><button type="button" className="outline-button" onClick={() => startTaskEdit(task)}>Edit draft</button><button type="button" className="delete-task" onClick={() => discardTask(task)}>Cancel queued task</button></span> : <span><button type="button" className="outline-button" disabled={Boolean(task.syncState)} onClick={() => startTaskEdit(task)}>Edit</button><button type="button" className="delete-task" disabled={Boolean(task.syncState)} onClick={() => remove(task)} aria-label={`Delete task: ${task.title}`}>Delete</button></span>}</div>) : <div className="empty">Create your first task for this season.</div>}
      </article>
    </div>
    {error && <p className="task-error" role="alert">{error}</p>}
  </section>;
}
