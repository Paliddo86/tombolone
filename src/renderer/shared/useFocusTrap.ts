import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Elementi raggiungibili con Tab, con i gruppi di radio contati una volta sola (come fanno i
 * browser: un radio group è un solo tab stop). Senza questo, il "ultimo elemento" calcolato
 * sarebbe l'ultimo radio del gruppo e il Tab uscirebbe dal dialog.
 */
function focusableStops(container: HTMLElement): HTMLElement[] {
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));

  const radioStops = new Map<string, HTMLElement>();
  for (const element of items) {
    if (element instanceof HTMLInputElement && element.type === "radio" && element.name) {
      const current = radioStops.get(element.name);
      if (!current || element.checked) radioStops.set(element.name, element);
    }
  }

  return items.filter((element) => {
    if (element instanceof HTMLInputElement && element.type === "radio" && element.name) {
      return radioStops.get(element.name) === element;
    }
    return true;
  });
}

interface FocusTrapOptions {
  open: boolean;
  /** Contenitore dell'overlay: il Tab non esce da qui. */
  containerRef: RefObject<HTMLElement | null>;
  /** Elemento che riceve il focus all'apertura (default: primo focusable). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  onEscape: () => void;
}

/**
 * Focus trap minimo per gli overlay modali (dialog di reset e drawer impostazioni):
 * focus iniziale, Tab/Shift+Tab ciclici dentro il contenitore, Esc per chiudere e ripristino del
 * focus sull'elemento che aveva aperto l'overlay.
 *
 * Il ripristino usa l'elemento attivo al momento dell'apertura: chi apre l'overlay non deve
 * spostare il focus prima di questo effetto, altrimenti verrebbe "ripristinato" un elemento interno.
 */
export function useFocusTrap({ open, containerRef, initialFocusRef, onEscape }: FocusTrapOptions) {
  const escapeHandler = useRef(onEscape);
  escapeHandler.current = onEscape;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    const initial = initialFocusRef?.current ?? container?.querySelector<HTMLElement>(FOCUSABLE);
    initial?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        escapeHandler.current();
        return;
      }
      if (event.key !== "Tab") return;

      const currentContainer = containerRef.current;
      if (!currentContainer) return;

      const stops = focusableStops(currentContainer);
      if (stops.length === 0) return;

      const first = stops[0];
      const last = stops[stops.length - 1];
      const active = document.activeElement;
      const isFirst = active === first || active === currentContainer;
      // Il focus può essere su un radio non rappresentativo del gruppo: vale come "ultimo".
      const isLast =
        active === last ||
        (active instanceof HTMLInputElement &&
          active.type === "radio" &&
          last instanceof HTMLInputElement &&
          active.name === last.name);

      if (event.shiftKey && isFirst) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && isLast) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      // Ripristino solo se l'elemento è ancora nel documento.
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, containerRef, initialFocusRef]);
}
