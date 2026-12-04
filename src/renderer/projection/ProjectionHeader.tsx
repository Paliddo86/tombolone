interface ProjectionHeaderProps {
  title: string;
}

/**
 * Banda intestazione della proiezione: titolo a sinistra, logo a destra.
 *
 * È una riga reale della griglia (altezza `clamp`), mai un overlay: il tabellone riceve solo lo
 * spazio che resta. Il titolo è reso come testo, con ellipsis se supera lo spazio disponibile.
 */
export function ProjectionHeader({ title }: ProjectionHeaderProps) {
  return (
    <header className="projection-header">
      <h1 className="projection-title" title={title}>
        {title}
      </h1>
      <div className="projection-logo-slot">
        <AppMark />
      </div>
    </header>
  );
}

/** Logo di fallback (stessa identità dell'icona): forme piene, nessun testo dipendente da font. */
function AppMark() {
  return (
    <svg
      className="projection-logo"
      viewBox="0 0 120 120"
      role="img"
      aria-label="Tombolone"
      style={{ height: "100%", aspectRatio: "1 / 1" }}
    >
      <rect x="0" y="0" width="120" height="120" rx="26" fill="var(--brand)" />
      <rect x="28" y="26" width="64" height="16" rx="4" fill="var(--ink)" />
      <rect x="52" y="26" width="16" height="72" rx="4" fill="var(--ink)" />
      <circle cx="86" cy="88" r="12" fill="var(--accent)" />
    </svg>
  );
}
