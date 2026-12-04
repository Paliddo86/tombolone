import React from "react";
import ReactDOM from "react-dom/client";

import { ControlScreen } from "./renderer/control/ControlScreen";
import "./styles/app.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ControlScreen />
  </React.StrictMode>,
);
