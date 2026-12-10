import { useCallback, useEffect, useMemo, useState } from "react";

const emptyForm = { title: "", type: "Irrigation", due: "" };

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
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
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

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks`, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your farm tasks.");
      setTasks(data);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, headers, token]);

  useEffect(() => { load(); }, [load]);

  const add = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks`, { method: "POST", headers, body: JSON.stringify({ ...form, title }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save this task.");
      setTasks((current) => [data, ...current]);
      setForm(emptyForm);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (task) => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "PATCH", headers, body: JSON.stringify({ done: !task.done }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update this task.");
      setTasks((current) => current.map((item) => item.id === data.id ? data : item));
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  };

  const remove = async (task) => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/farm-tasks/${task.id}`, { method: "DELETE", headers });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not delete this task.");
      }
      setTasks((current) => current.filter((item) => item.id !== task.id));
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  };

  if (!token) return <section className="task-manager" id="tasks"><p className="eyebrow">FARM TASK MANAGER</p><h2>Sign in to save farm tasks and reminders.</h2></section>;

  return <section className="task-manager" id="tasks" aria-labelledby="task-manager-title">
    <div className="phase-heading"><p className="eyebrow">FARM TASK MANAGER</p><h2 id="task-manager-title">Turn crop plans into completed work.</h2><p>Add farm work and track what is done across the season.</p></div>
    <div className="task-manager-grid">
      <article className="panel task-form"><p className="eyebrow">NEW TASK</p><form onSubmit={add}>
        <label className="sr-only" htmlFor="farm-task-title">Task title</label>
        <input id="farm-task-title" required maxLength={120} placeholder="Task title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <label className="sr-only" htmlFor="farm-task-type">Task type</label>
        <select id="farm-task-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option>Irrigation</option><option>Fertilizer</option><option>Spray</option><option>Sowing</option><option>Harvest</option></select>
        <label className="sr-only" htmlFor="farm-task-due">Due date</label>
        <input id="farm-task-due" type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} />
        <button type="submit" disabled={saving || !form.title.trim()}>{saving ? "Saving…" : "Add task"}</button>
      </form></article>
      <article className="panel saved-tasks"><div className="card-title"><h3>Saved tasks</h3><span>{openTasks.length} open</span></div>
        <div className="task-summary"><span><b>{overdueCount}</b> overdue</span><span><b>{upcomingCount}</b> due in 7 days</span></div>
        {loading ? <p>Loading your tasks…</p> : tasks.length ? sortedTasks.map((task) => <div className="saved-task-row" key={task.id}><label className={task.done ? "done" : ""}><input type="checkbox" checked={task.done} onChange={() => toggle(task)} /><span><b>{task.title}</b><small>{task.type} · {task.due || "Not scheduled"}</small><small className={!task.done && dayNumber(task.due) !== null && dayNumber(task.due) < today ? "task-overdue" : "task-due-label"}>{task.done ? "Completed" : dueLabel(task.due, today)}</small></span></label><button type="button" className="delete-task" onClick={() => remove(task)} aria-label={`Delete task: ${task.title}`}>Delete</button></div>) : <div className="empty">Create your first task for this season.</div>}
      </article>
    </div>
    {error && <p className="task-error" role="alert">{error}</p>}
  </section>;
}
