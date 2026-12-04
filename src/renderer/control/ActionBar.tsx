interface ActionBarProps {
  onOpenProjection: () => void;
  onUndo: () => void;
  onReset: () => void;
  canUndo: boolean;
  canReset: boolean;
  busy: boolean;
}

/** Azioni principali. Hit target ≥ 56 px e gap 12 px (vincolo di accessibilità di PLAN §6.3). */
export function ActionBar({
  onOpenProjection,
  onUndo,
  onReset,
  canUndo,
  canReset,
  busy,
}: ActionBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn btn-primary"
        onClick={onOpenProjection}
        disabled={busy}
      >
        Apri proiezione
      </button>
      <button type="button" className="btn btn-secondary" onClick={onUndo} disabled={busy || !canUndo}>
        Annulla ultima
      </button>
      <button type="button" className="btn btn-danger" onClick={onReset} disabled={busy || !canReset}>
        Reset
      </button>
    </div>
  );
}
