import { useEffect, useState } from "react";
import { readOffline, writeOffline } from "./offlineStorage.js";
import "./market-prices.css";

const states = ["", "Andhra Pradesh", "Bihar", "Gujarat", "Haryana", "Karnataka", "Madhya Pradesh", "Maharashtra", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "West Bengal"];
const commodities = ["", "Apple", "Banana", "Cotton", "Maize", "Mustard", "Onion", "Potato", "Rice", "Soyabean", "Tomato", "Wheat"];
const marketDateValue = (value) => {
  const text = String(value || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T00:00:00Z`);
  const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return match ? Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : 0;
};

export default function MarketPrices({ apiUrl }) {
  const [state, setState] = useState("Uttar Pradesh");
  const [commodity, setCommodity] = useState("Wheat");
  const [district, setDistrict] = useState("");
  const [market, setMarket] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem("farmer-token") || "");
  const [watches, setWatches] = useState([]);
  const [offers, setOffers] = useState([]);
  const [offerBuyer, setOfferBuyer] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerQuantity, setOfferQuantity] = useState("");
  const [offerMessage, setOfferMessage] = useState("");
  const [direction, setDirection] = useState("above");
  const [targetPrice, setTargetPrice] = useState("");
  const [watchMessage, setWatchMessage] = useState("");

  useEffect(() => {
    const sync = () => setToken(localStorage.getItem("farmer-token") || "");
    window.addEventListener("farmer-auth-changed", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("farmer-auth-changed", sync); window.removeEventListener("storage", sync); };
  }, []);
  useEffect(() => {
    setWatches(readOffline(token, "market-price-watches", []));
    setOffers(readOffline(token, "market-price-offers", []));
  }, [token]);

  const saveWatches = (next) => { setWatches(next); writeOffline(token, "market-price-watches", next); };
  const saveOffers = (next) => { setOffers(next); writeOffline(token, "market-price-offers", next); };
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

  const addOffer = (event) => {
    event.preventDefault();
    const price = Number(offerPrice);
    const quantity = Number(offerQuantity);
    if (!token) { setOfferMessage("Sign in to save buyer offers on this device."); return; }
    if (!commodity.trim() || !Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0) { setOfferMessage("Enter a buyer price and quantity above zero."); return; }
    const offer = { id: crypto.randomUUID(), buyer: offerBuyer.trim(), price, quantity, commodity: commodity.trim(), state: state.trim(), district: district.trim(), market: market.trim(), status: "New", createdAt: new Date().toISOString() };
    saveOffers([offer, ...offers]);
    setOfferBuyer(""); setOfferPrice(""); setOfferQuantity("");
    setOfferMessage("Offer saved privately on this device. Buyer and terms are unverified.");
  };

  const checkWatches = (data) => {
    if (!data.live || data.status !== "current" || !data.prices?.length) return;
    const next = watches.map((watch) => {
      const row = data.prices.find((item) => ["state", "district", "market", "commodity"].every((key) => !watch[key] || String(item[key] || "").toLowerCase() === watch[key].toLowerCase()) && (watch.direction === "above" ? item.modalPrice >= watch.targetPrice : item.modalPrice <= watch.targetPrice));
      const hit = Boolean(row);
      return hit && watch.lastAlertDate !== row.arrivalDate ? { ...watch, lastAlertDate: row.arrivalDate, lastObservedPrice: row.modalPrice } : watch;
    });
    if (next.some((watch, index) => watch !== watches[index])) saveWatches(next);
  };

  const trend = result?.prices && market.trim() ? Object.values(result.prices
    .filter((row) => row.market.toLowerCase() === market.trim().toLowerCase() && (!commodity.trim() || row.commodity.toLowerCase() === commodity.trim().toLowerCase()))
    .reduce((days, row) => {
      if (!days[row.arrivalDate]) days[row.arrivalDate] = { date: row.arrivalDate, total: 0, count: 0 };
      days[row.arrivalDate].total += row.modalPrice;
      days[row.arrivalDate].count += 1;
      return days;
    }, {}))
    .map((day) => ({ ...day, average: day.total / day.count }))
    .sort((a, b) => marketDateValue(a.date) - marketDateValue(b.date)).slice(-10) : [];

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
      <section className="market-offers"><div><h3>Private buyer offer notes</h3><p>Record and compare a quote you received. This does not verify the buyer or offer.</p></div>
        <form className="market-offer-form" onSubmit={addOffer}>
          <label>Buyer · optional<input value={offerBuyer} maxLength={100} onChange={(event) => setOfferBuyer(event.target.value)} placeholder="Buyer or trader name" /></label>
          <label>Offer · ₹/quintal<input type="number" min="1" step="any" value={offerPrice} onChange={(event) => setOfferPrice(event.target.value)} placeholder="e.g. 2400" /></label>
          <label>Quantity · quintals<input type="number" min="0.1" step="any" value={offerQuantity} onChange={(event) => setOfferQuantity(event.target.value)} placeholder="e.g. 20" /></label>
          <button type="submit">Save private offer</button>
          <small>{token ? "Stored on this device for your signed-in account. Confirm buyer identity, grade, deductions, payment and pickup terms directly." : "Sign in to save offer notes."}</small>
        </form>
        {offerMessage && <p className="market-source-message" role="status">{offerMessage}</p>}
        {offers.length > 0 && <div className="market-offer-list">{offers.map((offer) => {
          const reference = result?.prices?.find((row) => row.commodity.toLowerCase() === offer.commodity.toLowerCase() && (!offer.market || row.market.toLowerCase() === offer.market.toLowerCase()));
          return <article className="market-offer" key={offer.id}><div><b>{offer.commodity}</b>{offer.market ? ` · ${offer.market}` : offer.district ? ` · ${offer.district}` : ""}<small>{offer.buyer || "Buyer not named"} · {offer.quantity} quintals · Entered {new Date(offer.createdAt).toLocaleDateString()}</small><p>Offer: ₹{offer.price.toLocaleString("en-IN")}/quintal</p>{reference && <small className="offer-reference">Source reference ({result.status} · {reference.arrivalDate}): modal ₹{reference.modalPrice.toLocaleString("en-IN")}/quintal, range ₹{reference.minPrice.toLocaleString("en-IN")}–₹{reference.maxPrice.toLocaleString("en-IN")}.</small>}</div><label>Status<select value={offer.status} onChange={(event) => saveOffers(offers.map((item) => item.id === offer.id ? { ...item, status: event.target.value } : item))}><option>New</option><option>Contacted</option><option>Accepted</option><option>Declined</option></select></label><button type="button" className="quiet-button" onClick={() => saveOffers(offers.filter((item) => item.id !== offer.id))}>Remove</button></article>;
        })}</div>}
      </section>
      {!result ? <p className="empty">Choose a region and commodity to check reported prices.</p> : <div className="market-price-results">
        <div className="market-result-meta"><span className={`market-data-status ${result.status || "unavailable"}`}>{result.status === "current" ? "Current source data" : result.status === "stale" ? "Stale source data" : "Data unavailable"}</span><small>Source: {result.source || "data.gov.in · AGMARKNET"}</small>{result.latestDate && <small>Latest arrival date: {result.latestDate}</small>}{result.fetchedAt && <small>Checked: {new Date(result.fetchedAt).toLocaleString()}</small>}</div>
        <p className="market-source-message">{result.message}</p>
        {result.prices?.length > 0 && <div className="market-price-table-wrap"><table className="market-price-table"><thead><tr><th>Market</th><th>Commodity / variety</th><th>Arrival date</th><th>Min</th><th>Modal</th><th>Max</th></tr></thead><tbody>{result.prices.map((row, index) => <tr key={`${row.market}-${row.commodity}-${row.arrivalDate}-${row.variety}-${index}`}><td>{row.market}<small>{row.district}, {row.state}</small></td><td>{row.commodity}<small>{row.variety || "All varieties"}</small></td><td>{row.arrivalDate}</td><td>₹{row.minPrice.toLocaleString("en-IN")}</td><td><b>₹{row.modalPrice.toLocaleString("en-IN")}</b></td><td>₹{row.maxPrice.toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>}
        {market.trim() && trend.length > 0 && <section className="market-trend" aria-label="Recent mandi price trend"><h3>Recent reported modal price · {market}</h3><p>Daily mean across matching source rows for {commodity || "all commodities"}. This is a reported history, not a forecast.</p><div className="market-trend-list">{trend.map((day) => <div className="market-trend-row" key={day.date}><time>{day.date}</time><div className="market-trend-track"><i style={{ width: `${Math.max(5, (day.average / Math.max(...trend.map((item) => item.average))) * 100)}%` }} /></div><b>₹{Math.round(day.average).toLocaleString("en-IN")}</b><small>{day.count} report{day.count === 1 ? "" : "s"}</small></div>)}</div></section>}
        <small className="market-caveat">Prices are wholesale market reports in ₹/quintal. Availability and reporting dates vary by mandi; confirm grade, fees, and final terms locally.</small>
      </div>}
    </article>
  </section>;
}
