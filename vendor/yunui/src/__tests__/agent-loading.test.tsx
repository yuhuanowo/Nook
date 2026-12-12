import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentLoading } from "../ai/agent-loading";

describe("AgentLoading", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:10Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("announces the label once and counts from the host's start time", () => {
    const started = Date.parse("2026-01-01T00:00:07Z");
    const { container } = render(<AgentLoading label="Waiting for the model" startedAt={started} />);
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the model");
    const clock = container.querySelector("[data-yunui='agent-loading-elapsed']");
    expect(clock).toHaveAttribute("aria-hidden", "true");
    expect(clock?.textContent).toBe("3.0s");
    act(() => vi.advanceTimersByTime(1500));
    expect(clock?.textContent).toBe("4.5s");
  });

  it("draws the variant's grid and formats with the host's formatter", () => {
    const { container, rerender } = render(<AgentLoading label="Working" variant="orbit" formatElapsed={(s) => `${Math.round(s)} 秒`} />);
    expect(container.querySelector("[data-variant='orbit']")).toBeInTheDocument();
    // orbit lights the 8 edge cells; the centre stays off
    expect(container.querySelectorAll(".yunui-pixel-cell[data-off]")).toHaveLength(1);
    expect(container.querySelector("[data-yunui='agent-loading-elapsed']")?.textContent).toBe("0 秒");
    rerender(<AgentLoading label="Working" variant="dots" showElapsed={false} />);
    expect(container.querySelectorAll(".yunui-pixel-cell.rounded-full")).toHaveLength(9);
    expect(container.querySelector("[data-yunui='agent-loading-elapsed']")).not.toBeInTheDocument();
  });
});
