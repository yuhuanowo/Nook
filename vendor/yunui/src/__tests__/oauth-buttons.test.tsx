import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OAUTH_ICONS, OAuthButtons } from "../patterns";

const providers = [
    { id: "google", name: "Google", icon: OAUTH_ICONS.google },
    { id: "github", name: "GitHub", icon: OAUTH_ICONS.github, disabled: true },
];

describe("OAuthButtons", () => {
    it("names each provider and reports the one chosen", () => {
        const onSelect = vi.fn();
        render(<OAuthButtons providers={providers} onSelect={onSelect} dividerLabel="or" buttonLabel={(n) => `Continue with ${n}`} />);
        fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
        expect(onSelect).toHaveBeenCalledWith("google");
        expect((screen.getByRole("button", { name: "Continue with GitHub" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("or")).toBeTruthy();
    });

    it("locks every button while one redirects, and renders nothing without providers", () => {
        const { container, rerender } = render(<OAuthButtons providers={providers} onSelect={() => {}} loadingId="google" />);
        expect(screen.getAllByRole("button").every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
        expect(screen.getByRole("button", { name: "Google" }).getAttribute("aria-busy")).toBe("true");
        rerender(<OAuthButtons providers={[]} onSelect={() => {}} />);
        expect(container.innerHTML).toBe("");
    });
});
