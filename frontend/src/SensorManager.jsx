import { useCallback, useEffect, useMemo, useState } from "react";

function freshness(lastSeenAt) {
  if (!lastSeenAt) return { label: "Waiting for first reading", stale: true };
  const age = Date.now() - Date.parse(lastSeenAt);
  if (!Number.isFinite(age) || age < 0 || age > 15 * 60 * 1000) return { label: "No recent reading", stale: true };
  return { label: "Reporting", stale: false };
}

export default function SensorManager({ apiUrl, onApplyReading }) {
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [fields, setFields] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [form, setForm] = useState({ name: "", fieldId: "" });
  const [deviceKey, setDeviceKey] = useState("");
  const [registeredSensor, setRegisteredSensor] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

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
      const [fieldResponse, sensorResponse] = await Promise.all([
        fetch(`${apiUrl}/api/fields`, { headers }),
        fetch(`${apiUrl}/api/sensors`, { headers })
      ]);
      const [fieldData, sensorData] = await Promise.all([fieldResponse.json(), sensorResponse.json()]);
      if (!fieldResponse.ok) throw new Error(fieldData.error || "Could not load farm fields.");
      if (!sensorResponse.ok) throw new Error(sensorData.error || "Could not load sensors.");
      setFields(fieldData);
      setSensors(sensorData);
      setForm((current) => ({ ...current, fieldId: current.fieldId || fieldData[0]?.id || "" }));
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, headers, token]);

  useEffect(() => { load(); }, [load]);

  const register = async (event) => {
    event.preventDefault();
    if (saving || !form.name.trim() || !form.fieldId) return;
    setSaving(true);
    setError("");
    setMessage("");
    setDeviceKey("");
    setRegisteredSensor(null);
    try {
      const response = await fetch(`${apiUrl}/api/sensors`, { method: "POST", headers, body: JSON.stringify({ ...form, name: form.name.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not register the sensor.");
      setDeviceKey(data.deviceKey);
      setRegisteredSensor(data.sensor);
      setMessage("Sensor registered. Copy its device key now; it will not be shown again.");
      setForm((current) => ({ ...current, name: "" }));
      await load();
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (sensor) => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/sensors/${sensor.id}`, { method: "DELETE", headers });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not revoke this sensor.");
      }
      setSensors((current) => current.filter((item) => item.id !== sensor.id));
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service.");
    }
  };

  const fieldName = (fieldId) => fields.find((field) => field.id === fieldId)?.name || "Unknown field";

  if (!token) return <section className="sensor-manager" id="sensors"><p className="eyebrow">FIELD SENSOR INTEGRATION</p><h2>Sign in to connect field sensors.</h2></section>;

  return <section className="sensor-manager" id="sensors" aria-labelledby="sensor-title">
    <div className="phase-heading"><p className="eyebrow">FIELD SENSOR INTEGRATION · FR-30</p><h2 id="sensor-title">Connect readings to your fields.</h2><p>Register a device for a field, send timestamped readings to the sensor API, and use the latest reading in field analysis.</p></div>
    <div className="sensor-grid">
      <article className="panel sensor-register"><p className="eyebrow">REGISTER SENSOR</p>
        {fields.length ? <form onSubmit={register}>
          <label htmlFor="sensor-name">Sensor name</label><input id="sensor-name" required maxLength={80} value={form.name} placeholder="North field soil node" onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <label htmlFor="sensor-field">Linked field</label><select id="sensor-field" value={form.fieldId} onChange={(event) => setForm({ ...form, fieldId: event.target.value })}>{fields.map((field) => <option value={field.id} key={field.id}>{field.name}</option>)}</select>
          <button type="submit" disabled={saving || !form.fieldId}>{saving ? "Registering…" : "Register sensor"}</button>
        </form> : <div className="empty">Create a field in Farm & Field Management before registering a sensor.</div>}
        {message && <p className="sensor-message" role="status">{message}</p>}
        {deviceKey && registeredSensor && <div className="device-key"><b>Device key (shown once)</b><code>{deviceKey}</code><b>Sensor ID</b><code>{registeredSensor.id}</code><small>Send the key as `Authorization: Bearer &lt;device-key&gt;`. Keep it private and store it in the device's secret configuration.</small><details><summary>Reading request format</summary><code>POST /api/sensors/{registeredSensor.id}/readings<br />Content-Type: application/json<br />{"{\"readings\":{\"moisture\":34,\"temperature\":26,\"humidity\":68,\"ph\":6.5}}"}</code></details></div>}
      </article>
      <article className="panel sensor-list"><div className="card-title"><h3>Connected sensors</h3><button type="button" className="refresh" onClick={load} aria-label="Refresh sensor status">↻</button></div>
        {loading ? <p>Loading sensors…</p> : sensors.length ? sensors.map((sensor) => {
          const status = freshness(sensor.lastReading?.recordedAt);
          return <div className="sensor-row" key={sensor.id}>
            <div className="sensor-row-head"><div><b>{sensor.name}</b><small>{fieldName(sensor.fieldId)} · {status.label}</small>{sensor.lastSeenAt && <small>Device last contacted: {new Date(sensor.lastSeenAt).toLocaleString()}</small>}</div><i className={status.stale ? "stale" : "online"} aria-label={status.label} /></div>
            {sensor.lastReading ? <div className="sensor-reading">
              {Object.entries(sensor.lastReading.readings).map(([key, value]) => <span key={key}>{key === "moisture" ? "Moisture" : key === "ph" ? "pH" : key === "temperature" ? "Temperature" : "Humidity"}<b>{value}{key === "moisture" || key === "humidity" ? "%" : key === "temperature" ? "°C" : ""}</b></span>)}
              <small>Reading time: {new Date(sensor.lastReading.recordedAt).toLocaleString()}</small>
              <button type="button" className="apply-reading" onClick={() => onApplyReading?.(sensor.lastReading.readings)}>Use in field analysis</button>
            </div> : <p className="sensor-empty">No readings received yet.</p>}
            <button type="button" className="revoke-sensor" onClick={() => revoke(sensor)}>Revoke device key</button>
          </div>;
        }) : <div className="empty">{fields.length ? "No sensors connected yet." : "Add a field before connecting a sensor."}</div>}
      </article>
    </div>
    {error && <p className="sensor-error" role="alert">{error}</p>}
  </section>;
}
