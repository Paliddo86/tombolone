import { useCallback, useState } from "react";

export type ToastTone = "info" | "error";

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  /** I toast `sticky` non scadono: restano finché l'utente non li chiude. */
  sticky?: boolean;
}

export interface ToastOptions {
  sticky?: boolean;
}

let nextToastId = 0;

/**
 * Coda di toast non bloccanti: al massimo 3 visibili, i più vecchi cadono.
 *
 * Deduplica per messaggio: lo stesso testo (es. errore di persistenza ripetuto) non si accumula.
 */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = "info", options: ToastOptions = {}) => {
      setToasts((current) => {
        if (current.some((toast) => toast.message === message)) return current;
        const id = ++nextToastId;
        return [
          ...current.slice(-2),
          { id, message, tone, sticky: options.sticky ?? false },
        ];
      });
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return { toasts, pushToast, dismissToast };
}
