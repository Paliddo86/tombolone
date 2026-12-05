import { useEffect } from "react";

import type { Toast } from "./useToasts";

const TOAST_DURATION_MS = 3200;

interface ToastStackProps {
  toasts: Toast[];
  onDismiss: (id: number) => void;
  /** `true` quando il drawer impostazioni è aperto: lo stack esce dal pannello laterale. */
  drawerOpen?: boolean;
}

/**
 * Toast non bloccanti in basso a destra: non coprono il tabellone né rubano il focus.
 * Con il drawer aperto lo stack sale in alto a sinistra del pannello e passa sopra l'overlay
 * (z-index 90): gli errori di salvataggio restano visibili invece di finire dietro al backdrop.
 * A drawer chiuso resta a z-index 50, sotto i dialoghi (60), così il ResetDialog non viene coperto.
 */
export function ToastStack({ toasts, onDismiss, drawerOpen = false }: ToastStackProps) {
  return (
    <div
      className={`toast-stack${drawerOpen ? " toast-stack--beside-drawer" : ""}`}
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
