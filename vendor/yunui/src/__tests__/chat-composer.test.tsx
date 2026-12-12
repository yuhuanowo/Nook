import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatComposer } from "../chat/chat-composer";

describe("ChatComposer IME keyboard handling", () => {
  it("does not send the final IME Enter event identified by legacy keyCode 229", () => {
    const onSend = vi.fn();
    render(<ChatComposer value="draft" onChange={() => {}} onSend={onSend} />);
    const input = screen.getByRole("textbox");

    fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 229, which: 229, isComposing: false });

    expect(onSend).not.toHaveBeenCalled();
  });

  it("still sends ordinary Enter and leaves Shift+Enter as a newline", () => {
    const onSend = vi.fn();
    render(<ChatComposer value="draft" onChange={() => {}} onSend={onSend} />);
    const input = screen.getByRole("textbox");

    fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13, which: 13, isComposing: false });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13, which: 13, shiftKey: true, isComposing: false });

    expect(onSend).toHaveBeenCalledOnce();
  });
});

describe("ChatComposer model trigger", () => {
  it("shows the selected model's icon next to its name", () => {
    render(
      <ChatComposer
        value=""
        onChange={() => {}}
        onSubmit={() => {}}
        modelItems={[
          { id: "a", label: "Qwen", icon: <svg data-testid="qwen-icon" /> },
          { id: "b", label: "Gemini", icon: <svg data-testid="gemini-icon" /> },
        ]}
        selectedModelId="a"
        onModelChange={() => {}}
      />,
    );
    const trigger = document.querySelector("[data-model-trigger]")!;
    expect(trigger.textContent).toContain("Qwen");
    expect(trigger.querySelector("[data-testid=qwen-icon]")).not.toBeNull();
  });
});
