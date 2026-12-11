import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SettingRow, SettingsGroup } from "../patterns/setting-row";

describe("SettingsGroup", () => {
  it("titles a card of rows, with an action and a footnote", () => {
    render(
      <SettingsGroup title="Display" action={<button type="button">Reset</button>} footer="Applies right away.">
        <SettingRow title="24-hour" control={<input type="checkbox" aria-label="24-hour" />} />
        <SettingRow title="Blink" />
      </SettingsGroup>,
    );
    expect(screen.getByRole("heading", { name: "Display" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();
    expect(screen.getByText("Applies right away.")).toBeTruthy();
    expect(screen.getByText("Blink")).toBeTruthy();
  });

  it("works without a heading", () => {
    const { container } = render(
      <SettingsGroup>
        <SettingRow title="Only row" />
      </SettingsGroup>,
    );
    expect(container.querySelector("h3")).toBeNull();
  });
});
