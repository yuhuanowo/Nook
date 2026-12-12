import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AgentTimeline } from "../ai/agent-timeline";
import { ChatComposer } from "../chat/chat-composer";
import { StreamingText } from "../chat/chat-streaming-text";

describe("AgentTimeline host additions", () => {
  it("renders a tool row action outside the disclosure button", async () => {
    const undo = vi.fn();
    render(
      <AgentTimeline
        blocks={[{ kind: "tool", id: "t1", verb: "Add tasks", summary: "2", status: "done", details: [{ id: "d", text: "one" }], action: <button onClick={undo}>Undo</button> }]}
      />,
    );
    const action = screen.getByRole("button", { name: "Undo" });
    expect(action.closest("[data-yunui='agent-tool-row-action']")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Add tasks/ }).contains(action)).toBe(false);
    await userEvent.click(action);
    expect(undo).toHaveBeenCalledOnce();
  });

  it("shimmers the summary while active, including a live empty reasoning row", () => {
    const { container, rerender } = render(<AgentTimeline active labels={{ summary: () => "Thinking · 2s" }} blocks={[{ kind: "reasoning", id: "r", label: "Thinking", content: "", active: true }]} />);
    expect(container.querySelector("[data-agent-timeline-active='true']")).toHaveTextContent("Thinking · 2s");
    rerender(<AgentTimeline labels={{ summary: () => "Done" }} blocks={[{ kind: "reasoning", id: "r", label: "Thought", content: "x" }]} />);
    expect(screen.getByRole("button", { name: /Done/ }).querySelector("[data-yunui='text-shimmer']")).toBeNull();
  });
});

describe("ChatComposer compact options", () => {
  it("hides source chips and menu buttons but keeps @ and / menus", async () => {
    const user = userEvent.setup();
    function Host() {
      return (
        <ChatComposer
          value=""
          onChange={() => {}}
          onSend={() => {}}
          minRows={1}
          sourceChips={false}
          menuButtons={false}
          sourceItems={[{ id: "a", label: "Tasks" }]}
          selectedSourceIds={["a"]}
          commandItems={[{ id: "c", label: "/plan" }]}
          labels={{ sources: "Sources", commands: "Commands", prompt: "Prompt" }}
        />
      );
    }
    render(<Host />);
    expect(screen.queryByRole("button", { name: "Remove Tasks" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sources" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Commands" })).toBeNull();
    const box = screen.getByRole("textbox", { name: "Prompt" });
    expect(box.className).not.toContain("min-h-[68px]");
    expect(box.style.minHeight).toBe("28px");
    await user.click(box);
  });
});

describe("StreamingText action reveal", () => {
  it("can reveal actions on hover and adds host controls to the row", () => {
    render(<StreamingText content={[{ text: "Done." }]} revealActions="hover" onAction={() => {}} extraActions={<button>Details</button>} />);
    const row = screen.getByRole("group", { name: "Answer actions" });
    expect(row).toHaveAttribute("data-reveal", "hover");
    expect(row.className).toContain("group-hover:opacity-100");
    expect(row).toContainElement(screen.getByRole("button", { name: "Details" }));
  });
});
