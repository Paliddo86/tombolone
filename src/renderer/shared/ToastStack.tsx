import { useEffect } from "react";

import type { Toast } from "./useToasts";

const TOAST_DURATION_MS = 3200;

interface ToastStackProps {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}

/** Toast non bloccanti in basso a destra: non coprono il tabellone né rubano il focus. */
export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-[min(360px,90vw)] flex-col gap-2"
      role="region"
      aria-label="Notifiche"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    // I toast sticky (es. errore di persistenza) restano finché l'utente non li chiude.
    if (toast.sticky) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.sticky, onDismiss]);

  return (
    <div
      className={`toast toast--${toast.tone} pointer-events-auto flex items-start gap-3`}
      role="status"
      aria-live="polite"
    >
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        className="toast-dismiss"
        aria-label="Chiudi notifica"
        onClick={() => onDismiss(toast.id)}
      >
        ✕
      </button>
    </div>
  );
}
