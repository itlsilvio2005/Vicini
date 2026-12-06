import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/archivo/latin-400.css";
import "@fontsource/archivo/latin-500.css";
import "@fontsource/archivo/latin-600.css";
import "@fontsource/archivo/latin-700.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/latin-700.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/cormorant-garamond/latin-600-italic.css";
import "./index.css";
import App from "./App.tsx";
import { avviaRegistroErrori } from "./lib/errori";

avviaRegistroErrori();

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
