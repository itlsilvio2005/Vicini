import React from "react";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/playfair-display/latin-500.css";
import "@fontsource/playfair-display/latin-600.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/playfair-display/latin-500-italic.css";
import "@fontsource/playfair-display/latin-600-italic.css";
import ReactDOM from "react-dom/client";
import { LucideProvider } from "lucide-react";
import "./index.css";
import App from "./App.tsx";
import { avviaRegistroErrori } from "./lib/errori";
import { avviaRecuperoVersioneNuova } from "./lib/versioneNuova";

avviaRegistroErrori();
avviaRecuperoVersioneNuova();

// Tutte le icone lucide con la classe "lucide" e la stessa linea (1,75) delle icone dei mockup.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <LucideProvider strokeWidth={1.75} className="lucide">
    <App />
  </LucideProvider>,
);
