import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { IconoirProvider } from "iconoir-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/source-serif-4";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/nav.css";
import "./styles/hero.css";
import "./styles/tabs.css";
import "./styles/zoom.css";
import "./styles/grid.css";
import "./styles/closing.css";
import "./styles/footer.css";
import App from "./App";
import { I18nProvider } from "./i18n/I18nProvider";

const root = document.getElementById("root");
if (!root) throw new Error("Root element #root is missing");

createRoot(root).render(
  <StrictMode>
    <IconoirProvider iconProps={{ strokeWidth: 1.5, width: "1em", height: "1em" }}>
      <I18nProvider>
        <App />
      </I18nProvider>
    </IconoirProvider>
  </StrictMode>,
);
