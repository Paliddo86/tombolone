import { useEffect, useRef } from "react";

interface ResetDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Conferma di reset: dialog in-app (non `window.confirm`), focus trap minimo su Tab/Shift+Tab,
 * Esc annulla, il focus torna all'elemento che aveva aperto il dialog.
 */
export function ResetDialog({ open, onCancel, onConfirm }: ResetDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-dialog-title"
        aria-describedby="reset-dialog-description"
      >
        <h2 id="reset-dialog-title" className="text-xl font-extrabold">
          Azzerare la partita?
        </h2>
        <p id="reset-dialog-description" className="mt-2 text-sm text-[var(--control-muted)]">
          I numeri estratti e lo storico ultimi 6 verranno cancellati. L&apos;operazione non è
          reversibile.
        </p>
        <div className="mt-6 flex gap-3">
          <button
            ref={cancelRef}
            type="button"
            className="btn btn-secondary flex-1"
            onClick={onCancel}
          >
            Annulla
          </button>
          <button type="button" className="btn btn-danger flex-1" onClick={onConfirm}>
            Azzera partita
          </button>
        </div>
      </div>
    </div>
  );
}
