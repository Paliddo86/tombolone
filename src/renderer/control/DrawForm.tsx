import { useState, type FormEvent } from "react";

interface DrawFormProps {
  /** `null` = input non numerico: il genitore mostra il toast, il backend non viene chiamato. */
  onSubmit: (n: number | null) => void;
  disabled: boolean;
}

/**
 * Estrazione da tastiera: numero + Invio.
 *
 * La validazione vera resta nel backend (range, duplicati); qui si scarta solo l'input non
 * numerico, così l'errore mostrato all'utente è quello del dominio.
 */
export function DrawForm({ onSubmit, disabled }: DrawFormProps) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    const parsed = Number.parseInt(trimmed, 10);

    if (trimmed.length === 0 || Number.isNaN(parsed) || !/^\d{1,3}$/.test(trimmed)) {
      setValue("");
      onSubmit(null);
      return;
    }

    setValue("");
    onSubmit(parsed);
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <label htmlFor="draw-input" className="text-sm font-semibold">
        Estrai un numero
      </label>
      <div className="flex gap-3">
        <input
          id="draw-input"
          className="field-input min-h-14 w-full"
          inputMode="numeric"
          autoComplete="off"
          placeholder="1–90"
          value={value}
          maxLength={3}
          disabled={disabled}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
        <button type="submit" className="btn btn-secondary shrink-0" disabled={disabled}>
          Estrai
        </button>
      </div>
    </form>
  );
}
