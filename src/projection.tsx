import React from "react";
import ReactDOM from "react-dom/client";

import { ProjectionScreen } from "./renderer/projection/ProjectionScreen";
import "./styles/app.css";

// Bootstrap asincrono: il mock di sviluppo per gli screenshot (?mock=1) va installato prima del
// mount. L'import e' dinamico e dentro `import.meta.env.DEV`, quindi in produzione il ramo viene
// eliminato e il modulo devMock non entra nel bundle.
async function bootstrap() {
  if (import.meta.env.DEV) {
    const { installDevMock } = await import("./renderer/shared/devMock");
    installDevMock();
  }

  const container = document.getElementById("root");
  if (!container) {
    throw new Error('elemento #root mancante: controlla index.html/projection.html');
  }

  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <ProjectionScreen />
    </React.StrictMode>,
  );
}

void bootstrap();
