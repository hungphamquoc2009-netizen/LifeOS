import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { watchForUpdate } from "./utils/pwaUpdate.js";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then(watchForUpdate)
      .catch((error) => {
        console.warn("Không thể chuẩn bị LifeOS để mở ngoại tuyến.", error);
      });
  });
}
