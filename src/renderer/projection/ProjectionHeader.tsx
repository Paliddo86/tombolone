import appIcon from "../../assets/app-icon.png";

interface ProjectionHeaderProps {
  title: string;
  /** Data URL del logo normalizzato; `null` = nessun logo custom, si usa il marchio app. */
  logoSrc?: string | null;
}

/**
 * Banda intestazione della proiezione: titolo a sinistra, logo a destra.
 *
 * È una riga reale della griglia (altezza `clamp`), mai un overlay: il tabellone riceve solo lo
 * spazio che resta. Il titolo è reso come testo, con ellipsis se supera lo spazio disponibile.
 */
export function ProjectionHeader({ title, logoSrc }: ProjectionHeaderProps) {
  return (
    <header className="projection-header">
      <h1 className="projection-title" title={title}>
        {title}
      </h1>
      <div className="projection-logo-slot">
        {logoSrc ? (
          <img className="projection-logo" src={logoSrc} alt="" />
        ) : (
          <img
            className="projection-logo projection-logo--app"
            src={appIcon}
            alt="Tombolone"
          />
        )}
      </div>
    </header>
  );
}
