import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dock } from "./dock.js";

afterEach(cleanup);

it("keeps the focus where the user moved it when the page renders again", () => {
  const panel = (onClose: () => void) => (
    <>
      <button type="button">Elsewhere</button>
      <Dock title="Ask ocra" onClose={onClose}>
        <textarea aria-label="Question" />
      </Dock>
    </>
  );
  const { rerender } = render(panel(() => {}));
  expect(document.activeElement).toBe(screen.getByLabelText("Question"));
  screen.getByRole("button", { name: "Elsewhere" }).focus();
  const close = vi.fn();
  rerender(panel(close));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  screen.getByLabelText("Question").focus();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});
