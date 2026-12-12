import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GenerationStats } from "../chat/generation-stats";

describe("GenerationStats", () => {
  it("renders nothing without data and derives speed from tokens and latency", () => {
    const { container, rerender } = render(<GenerationStats />);
    expect(container).toBeEmptyDOMElement();
    rerender(<GenerationStats tokens={2570} latencyMs={2000} />);
    expect(screen.getByText("2.57K tokens")).toBeInTheDocument();
    expect(screen.getByText("1285.0 tok/s")).toBeInTheDocument();
    expect(screen.getByText("2000 ms")).toBeInTheDocument();
  });

  it("uses the host's labels and latency formatter", () => {
    render(<GenerationStats tokens={164} latencyMs={8802} labels={{ tokens: "字元", speed: "字/秒" }} formatLatency={(ms) => `${(ms / 1000).toFixed(1)} 秒`} />);
    expect(screen.getByText("164 字元")).toBeInTheDocument();
    expect(screen.getByText("8.8 秒")).toBeInTheDocument();
    expect(screen.queryByText(/8802/)).not.toBeInTheDocument();
  });
});
