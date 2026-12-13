import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ArtifactCard, QuizCard, type QuizAnswer, type QuizResultItem } from "../ai/quiz-card";

const QS = [
  { id: "a", type: "single" as const, prompt: "2+2?", choices: ["3", "4"] },
  { id: "b", type: "multi" as const, prompt: "Even numbers", choices: ["1", "2", "4"] },
  { id: "c", type: "truefalse" as const, prompt: "The sky is green" },
  { id: "d", type: "short" as const, prompt: "Capital of France" },
];

function Host({ results, onSubmit }: { results?: QuizResultItem[] | null; onSubmit?: (a: Record<string, QuizAnswer>) => void }) {
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  return <QuizCard title="Quiz" questions={QS} answers={answers} onAnswersChange={setAnswers} results={results} onSubmit={() => onSubmit?.(answers)} />;
}

describe("QuizCard", () => {
  it("collects answers of every type and says what's unanswered", () => {
    const submit = vi.fn();
    render(<Host onSubmit={submit} />);
    expect(screen.getByText("4 unanswered")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /4/ }));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getAllByRole("checkbox")[2]);
    fireEvent.click(screen.getByRole("radio", { name: /False/ }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Paris" } });
    expect(screen.queryByText(/unanswered/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(submit).toHaveBeenCalledWith({ a: 1, b: [1, 2], c: false, d: "Paris" });
  });

  it("shows right and wrong, the answer, the explanation, and locks the inputs", () => {
    render(
      <QuizCard
        title="Quiz"
        questions={QS}
        answers={{ a: 0, b: [1, 2], c: false, d: "Lyon" }}
        onAnswersChange={() => {}}
        onSubmit={() => {}}
        onRetry={() => {}}
        results={[
          { id: "a", correct: false, answer: 1, explanation: "Two and two make four." },
          { id: "b", correct: true, answer: [1, 2] },
          { id: "c", correct: true, answer: false },
          { id: "d", correct: false, answer: "Paris", feedback: "Lyon is another city." },
        ]}
        labels={{ score: (r, t) => `${r}/${t}` }}
      />,
    );
    expect(screen.getByText("2/4")).toBeTruthy();
    expect(screen.getByText("Two and two make four.")).toBeTruthy();
    expect(screen.getByText("Paris")).toBeTruthy();
    expect(screen.getByText("Lyon is another city.")).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(true);
    expect(document.querySelectorAll('[data-state="wrong"]').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("ArtifactCard", () => {
  it("opens from its title", () => {
    const open = vi.fn();
    render(<ArtifactCard title="Midterm pack" meta="Study guide" onOpen={open} openLabel="Open Midterm pack" />);
    fireEvent.click(screen.getByRole("button", { name: "Open Midterm pack" }));
    expect(open).toHaveBeenCalled();
  });
});
