import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Combobox } from "../primitives";

const options = [
    { value: "qwen", label: "Qwen Embedding", iconUrl: "/qwen.svg" },
    { value: "gemini", label: "Gemini Embedding", iconUrl: "/google.svg" },
];

describe("Combobox visual state", () => {
    it("restores the committed label when filtering is cancelled", () => {
        render(<Combobox options={options} value="qwen" onChange={() => {}} allowCustom={false} />);
        const input = screen.getByRole("combobox");

        fireEvent.change(input, { target: { value: "Gemini" } });
        fireEvent.keyDown(input, { key: "Escape" });
        expect(input).toHaveValue("Qwen Embedding");

        fireEvent.change(input, { target: { value: "Gemini" } });
        fireEvent.mouseDown(document.body);
        expect(input).toHaveValue("Qwen Embedding");
    });

    it("can hide the clear action when the selected value represents a non-clearable default", () => {
        render(
            <Combobox
                options={options}
                value="qwen"
                onChange={() => {}}
                allowCustom={false}
                clearable={false}
            />,
        );

        expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Toggle options" })).toBeInTheDocument();
    });

    it("commits the display label immediately even when the controlled value is unchanged", () => {
        render(<Combobox options={options} value="qwen" onChange={() => {}} allowCustom={false} />);
        const input = screen.getByRole("combobox");

        fireEvent.change(input, { target: { value: "Qwen" } });
        fireEvent.click(screen.getByRole("option", { name: "Qwen Embedding" }));
        expect(input).toHaveValue("Qwen Embedding");
    });

    it("hides the committed option icon while the user filters for another option", () => {
        const { container } = render(
            <Combobox options={options} value="qwen" onChange={() => {}} allowCustom={false} />,
        );
        const input = screen.getByRole("combobox");

        expect(container.querySelector('img[src="/qwen.svg"]')).toBeInTheDocument();
        fireEvent.change(input, { target: { value: "Gemini" } });

        expect(container.querySelector('img[src="/qwen.svg"]')).toBeNull();
        expect(screen.getByRole("option", { name: "Gemini Embedding" })).toBeInTheDocument();
    });

    it("uses an opaque popover surface so underlying form text does not bleed through", () => {
        render(<Combobox options={options} value="qwen" onChange={() => {}} allowCustom={false} />);
        fireEvent.focus(screen.getByRole("combobox"));

        expect(screen.getByRole("listbox").parentElement).toHaveClass("bg-popover");
    });

    it("ellipsizes a committed label when the available field width is narrow", () => {
        render(<Combobox options={options} value="qwen" onChange={() => {}} allowCustom={false} />);

        expect(screen.getByRole("combobox")).toHaveClass("truncate");
    });

    it("pads the field only for the buttons it shows (an empty narrow field keeps its placeholder readable)", () => {
        const { rerender } = render(<Combobox options={options} value="" onChange={() => {}} placeholder="Subject" />);
        const input = screen.getByRole("combobox");
        expect(input.className).toMatch(/\bpr-8\b/);
        expect(input.className).not.toMatch(/\bpr-20\b/);
        rerender(<Combobox options={options} value="qwen" onChange={() => {}} placeholder="Subject" />);
        expect(screen.getByRole("combobox").className).toMatch(/\bpr-14\b/);
    });
});
