import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BRAND_ICONS, BrandTile, IconTile } from "../patterns/brand-icons";
import { ConnectedAccountRow } from "../patterns/connected-account-row";

describe("brand icons", () => {
  it("has a mark and a name for every service", () => {
    for (const [id, b] of Object.entries(BRAND_ICONS)) {
      expect(b.name, id).toBeTruthy();
      const { container, unmount } = render(<>{b.mark}</>);
      expect(container.querySelector("svg"), id).not.toBeNull();
      unmount();
    }
  });

  it("IconTile is a rounded square that scales its radius with size", () => {
    const { container, rerender } = render(<IconTile size={36}>x</IconTile>);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.style.width).toBe("36px");
    expect(tile.className).toContain("rounded-xl");
    expect(tile.className).not.toContain("rounded-full");
    rerender(<IconTile size={18}>x</IconTile>);
    expect((container.firstElementChild as HTMLElement).className).toContain("rounded-md");
  });

  it("BrandTile can name itself for screen readers", () => {
    render(<BrandTile brand="spotify" labelled />);
    expect(screen.getByRole("img", { name: "Spotify" })).toBeTruthy();
  });

  it("ConnectedAccountRow lets a long detail line wrap to two lines instead of cutting it to one", () => {
    render(<ConnectedAccountRow icon={<svg />} name="Apple Music" detail="Paste a link to play it in the official player. Controlling it needs an Apple developer account" />);
    const detail = screen.getByText(/Paste a link/);
    expect(detail.className).toContain("line-clamp-2");
    expect(detail.className).not.toContain("truncate");
  });

  it("ConnectedAccountRow shows a glyph in a rounded square, not a circle", () => {
    const { container } = render(<ConnectedAccountRow icon={<svg />} name="Spotify" />);
    const tile = container.querySelector("svg")!.parentElement!;
    expect(tile.className).toContain("rounded-xl");
    expect(tile.className).not.toContain("rounded-full");
  });
});

describe("tile surface", () => {
  it("IconTile uses bg-tile, not bg-muted (muted is the panel colour, so the tile vanished on panels)", async () => {
    const { IconTile } = await import("../patterns/brand-icons");
    const { container } = render(<IconTile size={36}><svg /></IconTile>);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.className).toMatch(/bg-tile/);
    expect(tile.className).not.toMatch(/bg-muted/);
  });
});
