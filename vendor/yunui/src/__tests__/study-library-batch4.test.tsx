import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArtifactCard, ArtifactKindTile, MistakeCard } from "../ai/quiz-card";
import { ModelUsageRow } from "../ai/model-usage-row";
import { ContextCards } from "../chat/chat-context-cards";
import { SessionItem } from "../patterns/session-item";

describe("ContextCards additions", () => {
  const chunk = { id: "a", title: "Chain rule", body: "snippet", source: "wikipedia.org", badge: "W", href: "https://wikipedia.org" };
  it("can hide its header and shows per-chunk actions", () => {
    const del = vi.fn();
    render(<ContextCards showHeader={false} chunks={[{ ...chunk, actions: <button type="button" onClick={del}>Delete</button> }]} />);
    expect(screen.queryByText("Retrieved context")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(del).toHaveBeenCalledOnce();
  });
  it("keeps the header by default", () => {
    render(<ContextCards chunks={[chunk]} />);
    expect(screen.getByText("Retrieved context")).toBeInTheDocument();
  });
});

describe("MistakeCard", () => {
  it("shows prompt, given and answer, and resolves", () => {
    const resolve = vi.fn();
    render(<MistakeCard prompt="2+2?" given="5" answer="4" explanation="Add." meta="missed 2 times" onResolve={resolve} labels={{ given: "你答", answer: "答案", resolve: "已經會了" }} />);
    expect(screen.getByText("2+2?")).toBeInTheDocument();
    expect(screen.getByText("你答：")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("Add.")).toBeInTheDocument();
    expect(screen.getByText("missed 2 times")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "已經會了" }));
    expect(resolve).toHaveBeenCalledOnce();
  });
  it("English defaults, a blank answer, and no button without onResolve", () => {
    render(<MistakeCard prompt="q" given="" answer="a" />);
    expect(screen.getByText("(no answer)")).toBeInTheDocument();
    expect(screen.getByText("Answer：")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("grades with the same tinted boxes as the quiz (error and success soft)", () => {
    const { container } = render(<MistakeCard prompt="q" given="x" answer="a" />);
    expect(container.querySelector(".bg-error-soft")).not.toBeNull();
    expect(container.querySelector(".bg-success-soft")).not.toBeNull();
  });
});

describe("ArtifactCard kind and row", () => {
  it("kind picks the mark; row drops the border", () => {
    const { container } = render(<ArtifactCard variant="row" kind="quiz" title="Quiz 1" meta="5 questions" onOpen={() => {}} />);
    const card = container.querySelector('[data-yunui="artifact-card"]')!;
    expect(card).toHaveAttribute("data-variant", "row");
    expect(card.className).not.toContain("border-border");
    expect(card.querySelector("svg")).not.toBeNull();
  });
  it("ArtifactKindTile renders a tile for every kind", () => {
    for (const kind of ["note", "pack", "quiz", "source"] as const) {
      const { container, unmount } = render(<ArtifactKindTile kind={kind} size={28} />);
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  });
});

describe("SessionItem row variant", () => {
  it("is a lean line: check when selected, time, and an action that does not bubble", () => {
    const outer = vi.fn();
    const act = vi.fn();
    render(
      <div onClick={outer}>
        <SessionItem variant="row" name="Chain rule" time="3m" selected onRevoke={act} labels={{ revoke: "Delete" }} />
      </div>,
    );
    expect(screen.getByText("Chain rule")).toBeInTheDocument();
    expect(screen.getByText("3m")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(act).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });
});

describe("ModelUsageRow narrow layout", () => {
  it("puts the detail in a block on narrow widths", () => {
    const { container } = render(<ModelUsageRow name="m" detail="chat, jobs" calls={1} />);
    expect(container.innerHTML).toContain("max-sm:block");
    expect(screen.getByText("chat, jobs")).toBeInTheDocument();
  });
});

describe("ContextCards icon, domain mark and compact density", () => {
  const base = { id: "a", title: "T", body: "B", source: "x" };
  it("draws the host's icon in a rounded tile, and a page chip has no letter", () => {
    const { container } = render(<ContextCards showHeader={false} chunks={[{ ...base, icon: <svg data-testid="ic" />, source: "Page 2" }]} />);
    expect(screen.getByTestId("ic").parentElement!.className).toContain("rounded-lg");
    expect(container.querySelector(".text-\\[7px\\]")).toBeNull();
    expect(screen.getByText("Page 2")).toBeInTheDocument();
  });
  it("marks a web source with the site's initial, and an IP or localhost with a globe", () => {
    const { container } = render(<ContextCards showHeader={false} chunks={[{ ...base, id: "w", source: "zh.wikipedia.org", domain: "zh.wikipedia.org" }, { ...base, id: "i", source: "127.0.0.1", domain: "127.0.0.1" }]} />);
    const marks = [...container.querySelectorAll("span.bg-tile")].filter((e) => e.className.includes("size-4"));
    expect(marks[0].textContent).toBe("W");
    expect(marks[1].textContent).toBe("");
    expect(marks[1].querySelector("svg")).not.toBeNull();
  });
  it("compact clamps the body and drops the divider", () => {
    const { container } = render(<ContextCards density="compact" showHeader={false} chunks={[base]} />);
    expect(container.querySelector(".line-clamp-2")).not.toBeNull();
    expect(container.querySelector(".border-b.border-border")).toBeNull();
  });
});
