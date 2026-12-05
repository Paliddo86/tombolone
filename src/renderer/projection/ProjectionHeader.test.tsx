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
