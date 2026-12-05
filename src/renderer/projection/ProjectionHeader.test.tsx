// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ProjectionHeader } from "./ProjectionHeader";

afterEach(cleanup);

describe("ProjectionHeader", () => {
  it("mostra titolo e logo quando entrambi sono attivi", () => {
    render(<ProjectionHeader title="Tombolone" showTitle showLogo />);

    expect(screen.getByRole("heading", { name: "Tombolone" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Tombolone" })).toBeTruthy();
  });

  it("con il titolo disattivato non esiste alcun heading", () => {
    render(<ProjectionHeader title="Tombolone" showTitle={false} showLogo />);

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("img", { name: "Tombolone" })).toBeTruthy();
  });

  it("con il logo disattivato resta solo il titolo", () => {
    render(<ProjectionHeader title="Tombolone" showTitle showLogo={false} />);

    expect(screen.getByRole("heading", { name: "Tombolone" })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("con entrambi disattivati non renderizza nulla (la banda collassa)", () => {
    const { container } = render(
      <ProjectionHeader title="Tombolone" showTitle={false} showLogo={false} />,
    );

    expect(container.firstChild).toBeNull();
  });
});

describe("ProjectionHeader contratto di stile", () => {
  it("titolo lungo: ellipsis delegato al CSS, testo completo nel title", () => {
    const longTitle = "Tombolata della parrocchia di San Giovanni Battista - sala grande";
    render(<ProjectionHeader title={longTitle} showTitle showLogo />);

    const heading = screen.getByRole("heading");
    expect(heading.className).toContain("projection-title");
    expect(heading.getAttribute("title")).toBe(longTitle);
  });

  it("il logo non usa altezze percentuali inline", () => {
    render(<ProjectionHeader title="Tombolone" showTitle showLogo />);

    const logo = screen.getByRole("img") as HTMLImageElement;
    // Le percentuali vivono nel CSS (slot height 100% dentro banda ad altezza definita);
    // nessuno stile inline con % che possa sfuggire alla banda.
    expect(logo.getAttribute("style")).toBeNull();
    expect(logo.className).toContain("projection-logo");
  });

  it("le varianti title-only e logo-only cambiano la giustificazione della banda", () => {
    const { container, rerender } = render(
      <ProjectionHeader title="Tombolone" showTitle showLogo={false} />,
    );
    const header = container.querySelector(".projection-header");
    expect(header?.className).toContain("projection-header--title-only");

    rerender(<ProjectionHeader title="Tombolone" showTitle={false} showLogo />);
    const logoOnly = container.querySelector(".projection-header");
    expect(logoOnly?.className).toContain("projection-header--logo-only");
  });
});
