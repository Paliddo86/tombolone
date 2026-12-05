// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ProjectionFallbackNote } from "./ProjectionFallbackNote";

afterEach(cleanup);

describe("ProjectionFallbackNote", () => {
  it("mostra il testo informativo come nota, non come banda", () => {
    render(<ProjectionFallbackNote />);

    const note = screen.getByRole("note");
    expect(note.textContent).toContain("Nessun secondo monitor rilevato");
    expect(note.className).toBe("projection-banner");
    // Non è un alert/status: è una nota statica in fondo alla finestra.
    expect(note.getAttribute("role")).toBe("note");
  });
});
