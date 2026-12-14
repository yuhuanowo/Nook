import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryGroup, MemoryItem, MemoryList } from "../ai/memory-list";
import { ModelManagerCard } from "../ai/model-manager-card";
import { ModelUsageRow } from "../ai/model-usage-row";
import { formatCostUsd, formatTokenCount } from "../chat/generation-stats";
import { MetricBar } from "../patterns/metric-bar";
import { PageEmptyState, PageLoadingState } from "../patterns/page-state";
import { QuotaRow } from "../patterns/quota-row";
import { RankedList } from "../patterns/ranked-list";

describe("shared stat formatters", () => {
  it("formats tokens and cost the way GenerationStats does", () => {
    expect(formatTokenCount(999)).toBe("999");
    expect(formatTokenCount(2570)).toBe("2.57K");
    expect(formatTokenCount(1_200_000)).toBe("1.20M");
    expect(formatCostUsd(0.0123)).toBe("$0.0123");
    expect(formatCostUsd(1.5, 2)).toBe("$1.50");
    expect(formatCostUsd(null)).toBe("—");
  });
});

describe("ModelUsageRow", () => {
  it("shows calls, tokens and cost with English defaults", () => {
    render(<ModelUsageRow name="claude-x" detail="chat" calls={3} tokens={2570} usd={0.5} />);
    expect(screen.getByText("claude-x")).toBeInTheDocument();
    expect(screen.getByText("3 calls · 2.57K tokens · $0.50")).toBeInTheDocument();
  });
  it("uses the host's labels and formatters, and shows — for an unknown price", () => {
    render(<ModelUsageRow name="m" calls={1} tokens={10} usd={null} labels={{ calls: (n) => `${n} 次`, tokens: (n) => `${n} 個` }} formatCost={(v) => (v == null ? "未知" : `$${v}`)} share={40} />);
    expect(screen.getByText("1 次 · 10 個 · 未知")).toBeInTheDocument();
  });
  it("leaves out what it is not given", () => {
    render(<ModelUsageRow name="m" calls={2} />);
    expect(screen.getByText("2 calls")).toBeInTheDocument();
  });
});

describe("RankedList", () => {
  it("numbers its rows and shows badges and values; empty shows the empty line", () => {
    const { rerender } = render(<RankedList ariaLabel="Top" items={[{ id: "a", title: "Ann", subtitle: "a@x.com", badges: <span>own key</span>, value: "5 calls" }, { id: "b", title: "Bo" }]} />);
    const list = screen.getByRole("list", { name: "Top" });
    expect(list.tagName).toBe("OL");
    expect(screen.getByText("Ann")).toBeInTheDocument();
    expect(screen.getByText("own key")).toBeInTheDocument();
    expect(screen.getByText("5 calls")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    rerender(<RankedList items={[]} empty="Nobody yet" />);
    expect(screen.getByText("Nobody yet")).toBeInTheDocument();
  });
});

describe("QuotaRow", () => {
  it("commits a limit on blur (empty = null) and toggles the pause", () => {
    const commit = vi.fn();
    const block = vi.fn();
    render(<QuotaRow name="Ann" subtitle="a@x.com" limits={[{ id: "turns", ariaLabel: "Ann turns", value: null, placeholder: "50", onCommit: commit }]} blocked={false} onBlockedChange={block} blockLabel="Pause Ann" blockText="暫停" />);
    const input = screen.getByRole("spinbutton", { name: "Ann turns" });
    expect(input).toHaveAttribute("placeholder", "50");
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.blur(input);
    expect(commit).toHaveBeenLastCalledWith(12);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(commit).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole("switch", { name: "Pause Ann" }));
    expect(block).toHaveBeenCalledWith(true);
    expect(screen.getByText("暫停")).toBeInTheDocument();
  });
});

describe("MemoryList / MemoryItem", () => {
  it("shows the sentence first, one quiet line under it, and forgets one", () => {
    const forget = vi.fn();
    render(
      <MemoryList ariaLabel="Memories" empty="Nothing yet">
        <MemoryItem key="a" kind="Fact" title="major" value="EE" onForget={forget} forgetLabel="Forget major" />
      </MemoryList>,
    );
    expect(screen.getByRole("list", { name: "Memories" })).toBeInTheDocument();
    const row = screen.getByText("EE").closest('[data-yunui="memory-item"]')!;
    expect(row.querySelector("p")!.textContent).toBe("Fact · major");
    // no pill: the kind is plain text
    expect(row.querySelector(".rounded-full")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Forget major" }));
    expect(forget).toHaveBeenCalledOnce();
  });
  it("the forget button is small, and revealed on hover only for pointer devices", () => {
    render(<MemoryItem title="t" value="v" onForget={() => {}} />);
    const b = screen.getByRole("button", { name: "Forget" });
    expect(b.className).toContain("size-8");
    expect(b.className).toContain("[@media(hover:hover)]:opacity-0");
    expect(b.className).toContain("group-focus-within/memory:opacity-100");
  });
  it("omits the quiet line when there is nothing for it, and the empty line shows without items", () => {
    const { container, rerender } = render(<MemoryItem value="v" />);
    expect(container.querySelector("p")).toBeNull();
    rerender(<MemoryList empty="Nothing yet" />);
    expect(screen.getByText("Nothing yet")).toBeInTheDocument();
  });
  it("a group names its section once", () => {
    render(
      <MemoryGroup label="Goals">
        <MemoryItem key="g" value="Pass calculus" />
      </MemoryGroup>,
    );
    expect(screen.getByRole("region", { name: "Goals" })).toBeInTheDocument();
    expect(screen.getByText("Pass calculus")).toBeInTheDocument();
  });
});

describe("ModelManagerCard row variant", () => {
  it("is one lean line with capabilities inline and the control at the end", () => {
    const { container } = render(<ModelManagerCard variant="row" name="Claude" ids={<span>claude-x</span>} nameBadges={<span>default</span>} capabilities={{ value: <span data-testid="cap" /> }} selectSlot={<button type="button">open</button>} fields={[{ label: "L", value: "hidden" }]} />);
    expect(container.querySelector('[data-yunui="model-manager-row"]')).not.toBeNull();
    expect(container.querySelector(".card")).toBeNull();
    // on a phone the control wraps under the text instead of squeezing it
    expect(container.querySelector('[data-yunui="model-manager-row"]')!.className).toContain("max-sm:flex-wrap");
    expect(screen.getByTestId("cap")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "open" })).toBeInTheDocument();
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  });
});

describe("page states, compact and tiled", () => {
  it("compact shrinks the room and the icon sits in a rounded tile", () => {
    const { container } = render(<PageEmptyState compact icon={() => <svg data-testid="i" />} title="Nothing" />);
    expect(container.firstElementChild!.className).toContain("py-5");
    expect(screen.getByTestId("i").parentElement!.className).toContain("rounded-xl");
    render(<PageLoadingState compact message="Loading" />);
    expect(screen.getByText("Loading")).toBeInTheDocument();
  });
});

describe("MetricBar icon={false}", () => {
  it("shows no leading mark", () => {
    const { container } = render(<MetricBar label="Quota" percentage={30} icon={false} />);
    expect(container.querySelector(".rounded-full.w-3")).toBeNull();
    expect(screen.getByRole("progressbar", { name: "Quota" })).toHaveAttribute("aria-valuenow", "30");
  });
});

describe("MetricBar minimum fill", () => {
  it("a tiny but non-zero value still draws a sliver; zero draws none; the announced value stays real", () => {
    const { rerender } = render(<MetricBar label="Q" percentage={1} icon={false} />);
    const bar = () => screen.getByRole("progressbar", { name: "Q" });
    expect(bar().style.width).toBe("3%");
    expect(bar()).toHaveAttribute("aria-valuenow", "1");
    rerender(<MetricBar label="Q" percentage={0} icon={false} />);
    expect(bar().style.width).toBe("0%");
  });
});
