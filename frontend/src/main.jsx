import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./advanced.css";
import "./phase-two.css";
import "./operations.css";
import "./sustainability.css";
import "./knowledge.css";
import "./copilot.css";
import "./field-manager.css";
import "./simulator.css";
import "./rotation.css";
import "./lifecycle.css";
import "./forecast.css";
import "./task-manager.css";
import "./recommendation.css";
import "./sensor-manager.css";
import "./field-map.css";
import "./irrigation-planner.css";
import "./soil-history.css";
import "./crop-calendar.css";
import "./weather-alerts.css";

createRoot(document.getElementById("root")).render(<App />);

if ("serviceWorker" in navigator && (import.meta.env.PROD || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}
