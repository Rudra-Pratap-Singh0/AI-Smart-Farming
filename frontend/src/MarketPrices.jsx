import { useEffect, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage.js";
import "./market-prices.css";

const states = ["", "Andhra Pradesh", "Bihar", "Gujarat", "Haryana", "Karnataka", "Madhya Pradesh", "Maharashtra", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "West Bengal"];
const commodities = ["", "Apple", "Banana", "Cotton", "Maize", "Mustard", "Onion", "Potato", "Rice", "Soyabean", "Tomato", "Wheat"];

export default function MarketPrices({ apiUrl }) {
  const [state, setState] = useState("Uttar Pradesh");
  const [commodity, setCommodity] = useState("Wheat");
  const [district, setDistrict] = useState("");
  const [market, setMarket] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [watches, setWatches] = useState([]);
  const [direction, setDirection] = useState("above");
  const [targetPrice, setTargetPrice] = useState("");
  const [watchMessage, setWatchMessage] = useState("");

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); };
  }, []);
  useEffect(() => setWatches(readOffline(token, "market-price-watches", [])), [token]);

  const saveWatches = (next) => { setWatches(next); writeOffline(token, "market-price-watches", next); };
  const addWatch = (event) => {
    event.preventDefault();
    const target = Number(targetPrice);
    if (!token) { setWatchMessage("Sign in to save price alerts on this device."); return; }
    if (!commodity.trim() || !Number.isFinite(target) || target <= 0) { setWatchMessage("Choose a commodity and enter a target above ₹0."); return; }
    const watch = { id: crypto.randomUUID(), state: state.trim(), district: district.trim(), market: market.trim(), commodity: commodity.trim(), direction, targetPrice: target, createdAt: new Date().toISOString(), lastAlertDate: "" };
    saveWatches([watch, ...watches]);
    setTargetPrice("");
    setWatchMessage("Price alert saved on this device.");
  };

  const checkWatches = (data) => {
    if (!data.live || data.status !== "current" || !data.prices?.length) return;
    const next = watches.map((watch) => {
      const row = data.prices.find((item) => ["state", "district", "market", "commodity"].every((key) => !watch[key] || String(item[key] || "").toLowerCase() === watch[key].toLowerCase()));
      const hit = row && (watch.direction === "above" ? row.modalPrice >= watch.targetPrice : row.modalPrice <= watch.targetPrice);
      return hit && watch.lastAlertDate !== row.arrivalDate ? { ...watch, lastAlertDate: row.arrivalDate, lastObservedPrice: row.modalPrice } : watch;
    });
    if (next.some((watch, index) => watch !== watches[index])) saveWatches(next);
  };

  const load = async (event) => {
    event?.preventDefault();
    setLoading(true);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ state, district, market, commodity })) if (value.trim()) params.set(key, value.trim());
    try {
      const response = await fetch(`${apiUrl}/api/market-prices?${params}`);
      const data = await response.json();
      setResult(data);
      checkWatches(data);
    } catch {
      setResult({ source: "data.gov.in · AGMARKNET", status: "unavailable", live: false, message: "Could not reach the farm service. Try again when connected." });
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  return <section className="market-prices" id="market-prices" aria-labelledby="market-prices-title">
    <div className="phase-heading"><p className="eyebrow">FR-38 · OFFICIAL MARKET DATA</p><h2 id="market-prices-title">Check reported mandi prices.</h2><p>Compare daily wholesale prices reported by selected markets. These are reference prices, not a guaranteed sale offer.</p></div>
    <article className="panel market-price-panel">
      <form className="market-filter-form" onSubmit={load}>
        <label>State<select value={state} onChange={(event) => setState(event.target.value)}>{states.map((item) => <option key={item} value={item}>{item || "All India"}</option>)}</select></label>
        <label>Commodity<select value={commodity} onChange={(event) => setCommodity(event.target.value)}>{commodities.map((item) => <option key={item} value={item}>{item || "All commodities"}</option>)}</select></label>
        <label>District · optional<input value={district} maxLength={80} onChange={(event) => setDistrict(event.target.value)} placeholder="e.g. Lucknow" /></label>
        <label>Market · optional<input value={market} maxLength={80} onChange={(event) => setMarket(event.target.value)} placeholder="e.g. Lucknow" /></label>
        <button type="submit" disabled={loading}>{loading ? "Checking…" : "Get market prices"}</button>
      </form>
      <form className="market-watch-form" onSubmit={addWatch}>
        <label>Alert when modal price<select value={direction} onChange={(event) => setDirection(event.target.value)}><option value="above">reaches or rises above</option><option value="below">falls to or below</option></select></label>
        <label>Target · ₹/quintal<input type="number" min="1" step="any" value={targetPrice} onChange={(event) => setTargetPrice(event.target.value)} placeholder="e.g. 2500" /></label>
        <button type="submit">Save price alert</button>
        <small>{token ? "Alerts are saved to this signed-in account on this device and checked when current source data is fetched." : "Sign in to save price alerts."}</small>
      </form>
      {watchMessage && <p className="market-source-message" role="status">{watchMessage}</p>}
      {watches.length > 0 && <div className="market-watches"><h3>Your price alerts</h3>{watches.map((watch) => <div className={`market-watch${watch.lastAlertDate ? " triggered" : ""}`} key={watch.id}><span><b>{watch.commodity}</b>{watch.market ? ` · ${watch.market}` : ""}{watch.district ? ` · ${watch.district}` : ""}{watch.state ? ` · ${watch.state}` : ""} — {watch.direction === "above" ? "≥" : "≤"} ₹{watch.targetPrice.toLocaleString("en-IN")}/quintal{watch.lastAlertDate && <small>Matched on {watch.lastAlertDate} at ₹{watch.lastObservedPrice.toLocaleString("en-IN")}/quintal</small>}</span><button type="button" className="quiet-button" onClick={() => saveWatches(watches.filter((item) => item.id !== watch.id))}>Remove</button></div>)}</div>}
      {!result ? <p className="empty">Choose a region and commodity to check reported prices.</p> : <div className="market-price-results">
        <div className="market-result-meta"><span className={`market-data-status ${result.status || "unavailable"}`}>{result.status === "current" ? "Current source data" : result.status === "stale" ? "Stale source data" : "Data unavailable"}</span><small>Source: {result.source || "data.gov.in · AGMARKNET"}</small>{result.latestDate && <small>Latest arrival date: {result.latestDate}</small>}{result.fetchedAt && <small>Checked: {new Date(result.fetchedAt).toLocaleString()}</small>}</div>
        <p className="market-source-message">{result.message}</p>
        {result.prices?.length > 0 && <div className="market-price-table-wrap"><table className="market-price-table"><thead><tr><th>Market</th><th>Commodity / variety</th><th>Arrival date</th><th>Min</th><th>Modal</th><th>Max</th></tr></thead><tbody>{result.prices.map((row, index) => <tr key={`${row.market}-${row.commodity}-${row.arrivalDate}-${row.variety}-${index}`}><td>{row.market}<small>{row.district}, {row.state}</small></td><td>{row.commodity}<small>{row.variety || "All varieties"}</small></td><td>{row.arrivalDate}</td><td>₹{row.minPrice.toLocaleString("en-IN")}</td><td><b>₹{row.modalPrice.toLocaleString("en-IN")}</b></td><td>₹{row.maxPrice.toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>}
        <small className="market-caveat">Prices are wholesale market reports in ₹/quintal. Availability and reporting dates vary by mandi; confirm grade, fees, and final terms locally.</small>
      </div>}
    </article>
  </section>;
}
