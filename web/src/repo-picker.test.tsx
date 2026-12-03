import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "./cache.js";
import { RepoPicker } from "./repo-picker.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});

const listing = {
  platforms: [
    {
      platform: "github",
      repositories: [
        { fullName: "acme/api", private: true },
        { fullName: "acme/web", private: false },
        { fullName: "acme/docs", private: false },
      ],
    },
  ],
};

const open = async (onAdd = vi.fn()) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(listing)),
  );
  render(
    <RepoPicker
      platforms={["github"]}
      taken={[{ platform: "github", fullName: "ACME/api" }]}
      busy={false}
      error={null}
      onClose={() => {}}
      onAdd={onAdd}
    />,
  );
  await screen.findByRole("checkbox", { name: "acme/web" });
  return onAdd;
};
const search = (q: string) =>
  fireEvent.change(screen.getByLabelText("Search repositories"), { target: { value: q } });

describe("the repository picker", () => {
  it("shows a repository already added as such, and offers only the rest", async () => {
    await open();
    expect(screen.queryByRole("checkbox", { name: /acme\/api/ })).toBeNull();
    expect(screen.getByText("acme/api").closest(".dialog-row")?.textContent).toContain("Added");
    expect(screen.getByRole("button", { name: "Select all 2" })).toBeTruthy();
  });

  it("narrows the list to what is searched", async () => {
    await open();
    search("WE");
    expect(screen.getByRole("checkbox", { name: "acme/web" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "acme/docs" })).toBeNull();
  });

  it("offers a typed path the platform does not list, once, and never one already added", async () => {
    await open();
    search("acme/web");
    expect(screen.queryByRole("checkbox", { name: /^Add acme\/web/ })).toBeNull();
    search("acme/api");
    expect(screen.queryByRole("checkbox", { name: /^Add acme\/api/ })).toBeNull();
    search("zzz");
    expect(screen.queryByRole("checkbox", { name: /^Add / })).toBeNull();
    expect(screen.getByText("No match. Type its full path to add it.")).toBeTruthy();
    search("acme/old-api");
    fireEvent.click(screen.getByRole("checkbox", { name: "Add acme/old-api" }));
    expect(screen.getByRole("checkbox", { name: "acme/old-api" })).toHaveProperty("checked", true);
    expect(screen.queryByRole("checkbox", { name: "Add acme/old-api" })).toBeNull();
  });

  it("sends what was picked, listed or typed, with Mod+Enter", async () => {
    const onAdd = await open();
    fireEvent.click(screen.getByRole("checkbox", { name: "acme/docs" }));
    search("acme/old-api");
    fireEvent.click(screen.getByRole("checkbox", { name: "Add acme/old-api" }));
    expect(screen.getByRole("button", { name: "Add 2 repositories" })).toBeTruthy();
    await act(
      async () =>
        void fireEvent.keyDown(screen.getByLabelText("Search repositories"), {
          key: "Enter",
          metaKey: true,
        }),
    );
    expect(onAdd).toHaveBeenCalledWith([
      { platform: "github", fullName: "acme/docs", listed: true, private: false },
      { platform: "github", fullName: "acme/old-api", listed: false },
    ]);
  });

  it("sends nothing with Mod+Enter while nothing is picked", async () => {
    const onAdd = await open();
    await act(
      async () =>
        void fireEvent.keyDown(screen.getByLabelText("Search repositories"), {
          key: "Enter",
          ctrlKey: true,
        }),
    );
    expect(onAdd).not.toHaveBeenCalled();
  });
});
