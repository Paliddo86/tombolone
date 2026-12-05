import appIcon from "../../assets/app-icon.png";

interface ProjectionHeaderProps {
  title: string;
  /** Data URL del logo normalizzato; `null` = nessun logo custom, si usa l'icona app. */
  logoSrc?: string | null;
  /** Con entrambi i flag a false il componente non renderizza nulla: il tabellone prende tutto. */
  showTitle: boolean;
  showLogo: boolean;
}

/**
 * Banda intestazione della proiezione: titolo a sinistra, logo a destra.
 *
 * È una riga reale del layout flex (altezza `clamp`), mai un overlay: il tabellone riceve solo lo
 * spazio che resta. Titolo e logo sono indipendenti; se entrambi sono disattivati la banda collassa
 * (`null`) e non resta spazio vuoto. Il titolo è testo, con ellipsis se troppo lungo.
 */
export function ProjectionHeader({
  title,
  logoSrc,
  showTitle,
  showLogo,
}: ProjectionHeaderProps) {
  if (!showTitle && !showLogo) return null;

  // title-only non richiede override CSS: il titolo resta centrato nella colonna 2.
  const variant = showTitle && showLogo ? "" : showTitle ? " projection-header--title-only" : " projection-header--logo-only";

  return (
    <header className={`projection-header${variant}`}>
      {showTitle ? (
        <h1 className="projection-title" title={title}>
          {title}
        </h1>
      ) : null}
      {showLogo ? (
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
      ) : null}
    </header>
  );
}
