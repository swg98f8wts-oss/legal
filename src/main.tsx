import "@fontsource-variable/source-serif-4";
import "@fontsource/golos-text/400.css";
import "@fontsource/golos-text/500.css";
import "./index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initTheme } from "./lib/theme";

initTheme();

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const splashEl = document.getElementById("app-splash");
if (splashEl) {
  window.setTimeout(() => {
    splashEl.classList.add("splash-hide");
    window.setTimeout(() => splashEl.remove(), 280);
  }, 320);
}
