import React from "react";
import ReactDOM from "react-dom/client";

import { ProjectionScreen } from "./renderer/projection/ProjectionScreen";
import "./styles/app.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error('elemento #root mancante: controlla index.html/projection.html');
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <ProjectionScreen />
  </React.StrictMode>,
);
