/**
 * Nota discreta per la modalità finestra (un solo monitor): sta in fondo alla proiezione, non
 * intercetta click e non ruba spazio al tabellone. È informativa e statica, quindi `role="note"`
 * (non un `alert`/`status` che verrebbe annunciato come urgenza).
 */
export function ProjectionFallbackNote() {
  return (
    <p className="projection-banner" role="note">
      Nessun secondo monitor rilevato — modalità finestra
    </p>
  );
}
