interface ActionBarProps {
  onOpenProjection: () => void;
  onCloseProjection: () => void;
  onUndo: () => void;
  onReset: () => void;
  projectionOpen: boolean;
  canUndo: boolean;
  canReset: boolean;
  busy: boolean;
}

/**
 * Azioni principali. Hit target ≥ 56 px e gap 12 px (PLAN §6.3).
 * `Reset partita` non esegue nulla da solo: apre la conferma gestita dal genitore.
 */
export function ActionBar({
  onOpenProjection,
  onCloseProjection,
  onUndo,
  onReset,
  projectionOpen,
  canUndo,
  canReset,
  busy,
}: ActionBarProps) {
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        className="btn btn-primary w-full"
        onClick={onOpenProjection}
        disabled={busy}
      >
        <ScreenIcon />
        Apri proiezione
      </button>
      {projectionOpen && (
        <button type="button" className="btn btn-ghost w-full" onClick={onCloseProjection}>
          Chiudi proiezione
        </button>
      )}
      <button
        type="button"
        className="btn btn-secondary w-full"
        onClick={onUndo}
        disabled={busy || !canUndo}
      >
        <UndoIcon />
        Annulla ultima
      </button>
      <button
        type="button"
        className="btn btn-danger w-full"
        onClick={onReset}
        disabled={busy || !canReset}
      >
        <ResetIcon />
        Reset partita
      </button>
    </div>
  );
}

function iconProps() {
  return {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
}

function ScreenIcon() {
  return (
    <svg {...iconProps()}>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg {...iconProps()}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg {...iconProps()}>
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
    </svg>
  );
}
