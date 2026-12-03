import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useReadingPlace } from "./reading-place.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const rect = (top: number, height: number) => ({ top, height }) as DOMRect;

function Page(props: { onOpen: (open: (on: boolean) => void) => void }) {
  const [docked, setDocked] = useReadingPlace(false);
  props.onOpen(setDocked);
  return (
    <main className="content">
      <p data-docked={docked}>a line of the diff</p>
    </main>
  );
}

it("scrolls by what the line being read moved when the page reflowed", () => {
  let open: (on: boolean) => void = () => {};
  render(<Page onOpen={(o) => (open = o)} />);
  const line = screen.getByText("a line of the diff");
  vi.spyOn(document.querySelector("main") as Element, "getBoundingClientRect").mockReturnValue(
    rect(0, 4000),
  );
  vi.spyOn(line, "getBoundingClientRect").mockImplementation(() =>
    rect(line.dataset.docked === "true" ? 420 : 300, 20),
  );
  document.elementFromPoint = vi.fn(() => line);
  const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
  act(() => open(true));
  expect(scrollBy).toHaveBeenCalledWith(0, 120);
  scrollBy.mockClear();
  act(() => open(false));
  expect(scrollBy).toHaveBeenCalledWith(0, -120);
});
