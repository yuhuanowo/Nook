import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentTimeline } from "../ai/agent-timeline";
import { ChatMessage } from "../chat/chat-message";
import { GenerationStats } from "../chat/generation-stats";
import { StreamingText, citationHref, parseCitationHref } from "../chat/chat-streaming-text";
import { Banner } from "../patterns/banner";

describe("GenerationStats model / first token / cost", () => {
  it("shows the extra chips with the host's labels and formatters", () => {
    render(
      <GenerationStats
        model="Claude"
        inputTokens={1200}
        outputTokens={300}
        latencyMs={4000}
        firstTokenMs={800}
        costUsd={0.0123}
        tokensPerSecond={null}
        formatLatency={(ms) => `${ms / 1000} 秒`}
        formatCost={(v) => `US$${v}`}
        labels={{ tokens: "tokens", inputTokens: "輸入", firstToken: "首字" }}
      />,
    );
    expect(screen.getByText("Claude")).toBeInTheDocument();
    expect(screen.getByText("1.20K 輸入")).toBeInTheDocument();
    expect(screen.getByText("300 tokens")).toBeInTheDocument();
    expect(screen.getByText("4 秒")).toBeInTheDocument();
    expect(screen.getByText("首字 0.8 秒")).toBeInTheDocument();
    expect(screen.getByText("US$0.0123")).toBeInTheDocument();
    expect(screen.queryByText(/tok\/s/)).not.toBeInTheDocument();
  });

  it("compact is one labelled button whose tooltip lists every metric", async () => {
    render(<GenerationStats compact model="Claude" outputTokens={300} latencyMs={4000} firstTokenMs={800} costUsd={0.5} labels={{ details: "細節", model: "模型", firstToken: "首字", cost: "費用" }} />);
    const trigger = screen.getByRole("button", { name: "細節" });
    fireEvent.focus(trigger);
    expect((await screen.findAllByText("首字")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("$0.5000").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Claude").length).toBeGreaterThan(0);
  });

  it("compact has an English default name and renders nothing without data", () => {
    const { container, rerender } = render(<GenerationStats compact />);
    expect(container).toBeEmptyDOMElement();
    rerender(<GenerationStats compact model="m" />);
    expect(screen.getByRole("button", { name: "Generation details" })).toBeInTheDocument();
  });
});

describe("StreamingText citations and error actions", () => {
  it("writes a resolved citation token into renderContent's text as a fragment link", () => {
    expect(parseCitationHref(citationHref("s 1"))).toBe("s 1");
    expect(parseCitationHref("https://x.com")).toBeUndefined();
    let seen = "";
    render(
      <StreamingText
        content={[{ text: "Chain rule " }, { text: "wikipedia.org", cite: true, sourceId: "s1" }, { text: "." }, { text: "[ghost]", cite: true, sourceId: "nope" }]}
        sources={[{ id: "s1", name: "Wikipedia", domain: "wikipedia.org", href: "https://wikipedia.org" }]}
        renderContent={(t) => {
          seen = t;
          return <p>{t}</p>;
        }}
      />,
    );
    expect(seen).toBe("Chain rule [wikipedia.org](#yunui-cite-s1).[ghost]");
  });

  it("shows errorActions under an error or cancelled message only", () => {
    const { rerender } = render(<StreamingText content={[]} state="error" errorActions={<button type="button">Try again</button>} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    rerender(<StreamingText content={[{ text: "ok" }]} state="complete" errorActions={<button type="button">Try again</button>} />);
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("ChatMessage inline and note variants", () => {
  it("inline is one quiet line with a leading glyph and no name header", () => {
    render(
      <ChatMessage role="system" variant="inline" avatar={<span data-testid="glyph" />}>
        Timer paused
      </ChatMessage>,
    );
    const row = screen.getByText("Timer paused").closest('[data-yunui="chat-message"]')!;
    expect(row).toHaveAttribute("data-variant", "inline");
    expect(screen.getByTestId("glyph")).toBeInTheDocument();
    expect(screen.queryByText("System")).not.toBeInTheDocument();
  });

  it("note is a card with badges, body and actions", () => {
    render(
      <ChatMessage role="system" variant="note" badges={<span>Focus ended</span>} actions={<button type="button">Take a break</button>}>
        Drink some water?
      </ChatMessage>,
    );
    const row = screen.getByText("Drink some water?").closest('[data-yunui="chat-message"]')!;
    expect(row).toHaveAttribute("data-variant", "note");
    expect(screen.getByText("Focus ended")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take a break" })).toBeInTheDocument();
  });
});

describe("Banner role and approval without a tool name", () => {
  it("passes role through", () => {
    render(<Banner role="status" tone="warning" title="Model gone" />);
    expect(screen.getByRole("status")).toHaveTextContent("Model gone");
  });

  it("an approval block with no verb shows only its title", () => {
    render(<AgentTimeline blocks={[{ kind: "approval", id: "a", title: "Read these pages?", allowLabel: "Allow", denyLabel: "Deny", argsText: "a\nb" }]} />);
    expect(screen.getByText("Read these pages?")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Read these pages?" })).toBeInTheDocument();
  });
});
