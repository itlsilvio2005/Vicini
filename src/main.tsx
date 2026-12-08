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
import "./index.css";
import App from "./App.tsx";
import { avviaRegistroErrori } from "./lib/errori";

avviaRegistroErrori();

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
