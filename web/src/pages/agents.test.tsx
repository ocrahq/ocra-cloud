import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetKeys } from "../account-keys.js";
import { PrefsProvider } from "../prefs.js";
import { forgetProviders } from "../ui.js";
import { Agents } from "./Agents.js";

afterEach(() => {
  forgetProviders();
  forgetKeys();
  cleanup();
  vi.unstubAllGlobals();
});

const chat = ["/v1/chat/completions"];
const PROVIDERS = ["openai", "openrouter", "deepseek", "groq"].map((name) => ({
  name,
  label: name,
  group: "Major",
  base: `https://${name}.example`,
  paths: chat,
}));
const prefs = { runtime: null, models: {}, agents: {}, settings: {}, version: "v1" };

function stubApi(preferences: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const path = String(input).replace(/^\/api/, "");
      if (path === "/providers") return Response.json({ providers: PROVIDERS });
      if (path === "/preferences") return Response.json(preferences);
      if (path === "/keys")
        return Response.json({ keys: PROVIDERS.map((p) => ({ provider: p.name })) });
      return Response.json({ models: [{ id: "m1", efforts: ["low", "high"] }] });
    }),
  );
}

describe("the Agents page", () => {
  it("asks each keyed provider for its models once, however the answers arrive (#35)", async () => {
    const asked: string[] = [];
    // Answers arrive one after another, each a moment later, as a slow provider's would.
    let delay = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const path = String(input).replace(/^\/api/, "");
        if (path === "/providers") return Response.json({ providers: PROVIDERS });
        if (path === "/preferences") return Response.json(prefs);
        if (path === "/keys")
          return Response.json({ keys: PROVIDERS.map((p) => ({ provider: p.name })) });
        asked.push(path);
        delay += 5;
        await new Promise((r) => setTimeout(r, delay));
        return Response.json({ models: [{ id: "m", efforts: [] }] });
      }),
    );
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    await screen.findByRole("heading", { name: "Agents & models" });
    await waitFor(() => expect(asked).toHaveLength(PROVIDERS.length));
    await new Promise((r) => setTimeout(r, 100));
    expect(asked.sort()).toEqual(PROVIDERS.map((p) => `/keys/${p.name}/models`).sort());
  });

  it("picks a tier's model from its provider's list, or takes an id typed in whole", async () => {
    stubApi({ ...prefs, models: { standard: ["ocra-openai/m1"] } });
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit the standard tier" }));
    fireEvent.click(screen.getByRole("button", { name: /^Model: / }));
    const listed = within(await screen.findByRole("listbox", { name: "Models" })).getAllByRole(
      "option",
    );
    expect(listed.map((o) => o.textContent)).toEqual(["M1m1"]);
    expect(listed[0]?.getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("tab", { name: "groq" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search models" }), {
      target: { value: "my-model-7" },
    });
    const customOption = within(screen.getByRole("listbox", { name: "Models" })).getByRole(
      "option",
      { name: /Use my-model-7/ },
    );
    expect(customOption.getAttribute("aria-selected")).toBe("false");
    fireEvent.click(customOption);
    expect(screen.getByRole("button", { name: "Model: My Model 7" })).toBeTruthy();

    // Re-opening and typing the currently selected unlisted id marks that option selected.
    fireEvent.click(screen.getByRole("button", { name: "Model: My Model 7" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Search models" }), {
      target: { value: "my-model-7" },
    });
    const selectedCustom = within(screen.getByRole("listbox", { name: "Models" })).getByRole(
      "option",
      { name: /Use my-model-7/ },
    );
    expect(selectedCustom.getAttribute("aria-selected")).toBe("true");
  });

  it("navigates provider tabs by keyboard with vertical orientation and roving tabindex", async () => {
    stubApi({ ...prefs, models: { standard: ["ocra-openai/m1"] } });
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit the standard tier" }));
    fireEvent.click(screen.getByRole("button", { name: /^Model: / }));

    const tablist = await screen.findByRole("tablist", { name: "Providers" });
    expect(tablist.getAttribute("aria-orientation")).toBe("vertical");
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);

    tabs[0]?.focus();
    fireEvent.keyDown(tabs[0] as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1, -1]);

    fireEvent.keyDown(tabs[1] as HTMLElement, { key: "End" });
    expect(document.activeElement).toBe(tabs[3]);
    expect(tabs[3]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, -1, -1, 0]);

    fireEvent.keyDown(tabs[3] as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(tabs[0]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(tabs[0] as HTMLElement, { key: "ArrowUp" });
    expect(document.activeElement).toBe(tabs[3]);
    expect(tabs[3]?.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(tabs[3] as HTMLElement, { key: "Home" });
    expect(document.activeElement).toBe(tabs[0]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");

    // While searching, one tab keeps tabIndex=0 so the rail remains reachable via Tab.
    const search = screen.getByRole("textbox", { name: "Search models" });
    fireEvent.change(search, { target: { value: "unlisted-id" } });
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual([
      "false",
      "false",
      "false",
      "false",
    ]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);

    // ArrowDown from a tab clears the search query and switches provider.
    tabs[0]?.focus();
    fireEvent.keyDown(tabs[0] as HTMLElement, { key: "ArrowDown" });
    expect((search as HTMLInputElement).value).toBe("");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
  });

  it("sums each tier up on one row and edits it in a dialog", async () => {
    const chained = {
      ...prefs,
      models: { standard: ["ocra-openai/model-a-1", "ocra-openai/model-b-2"] },
      agents: { effort: { standard: "high" } },
    };
    stubApi(chained);
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    await screen.findByText("Model A 1");
    expect(screen.getByText("then Model B 2 · effort high")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit the standard tier" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove fallback 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("then Model B 2 · effort high")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit the standard tier" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove fallback 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("effort high")).toBeTruthy();
    expect(screen.queryByText(/then Model B 2/)).toBeNull();
  });

  it("tags the chain's models that do not take the tier's effort", async () => {
    stubApi({
      ...prefs,
      models: { standard: ["ocra-openai/m1", "ocra-openai/model-b-2"] },
      agents: { effort: { standard: "high" } },
    });
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit the standard tier" }));
    const tags = await screen.findAllByText("No high");
    expect(tags).toHaveLength(1);
    expect(tags[0]?.closest(".chain-row")?.textContent).toContain("Model B 2");
  });

  it("turns an agent off with its switch, and back on", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const path = String(input).replace(/^\/api/, "");
        if (path === "/providers") return Response.json({ providers: PROVIDERS });
        if (path === "/preferences") return Response.json(prefs);
        if (path === "/keys")
          return Response.json({ keys: PROVIDERS.map((p) => ({ provider: p.name })) });
        return Response.json({ models: [] });
      }),
    );
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
    const on = await screen.findByRole("switch", { name: "security on" });
    expect(on.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(on);
    expect(on.getAttribute("aria-checked")).toBe("false");
    expect(on.closest("tr")?.className).toBe("agent-off");
    fireEvent.click(on);
    expect(on.getAttribute("aria-checked")).toBe("true");
  });
});

describe("a provider that speaks only Messages", () => {
  const anthropic = {
    name: "anthropic",
    label: "Anthropic",
    group: "Major",
    base: "https://anthropic.example",
    paths: ["/v1/messages"],
  };
  const show = (saved: object) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const path = String(input).replace(/^\/api/, "");
        if (path === "/providers") return Response.json({ providers: [anthropic] });
        if (path === "/preferences") return Response.json(saved);
        if (path === "/keys") return Response.json({ keys: [{ provider: "anthropic" }] });
        return Response.json({ models: [{ id: "claude", efforts: [] }] });
      }),
    );
    render(
      <PrefsProvider>
        <Agents />
      </PrefsProvider>,
    );
  };

  it("can be chosen for a tier", async () => {
    show(prefs);
    await screen.findByRole("heading", { name: "Tier defaults" });
    expect(screen.queryByText("Add a provider key first")).toBeNull();
  });

  it("offers the Direct runtime when one of its models is chosen under another", async () => {
    show({ ...prefs, models: { standard: ["ocra-anthropic/claude"] } });
    fireEvent.click(await screen.findByRole("button", { name: "Use Direct" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Use Direct" })).toBeNull());
  });

  it("says nothing of the runtime once it is Direct", async () => {
    show({ ...prefs, runtime: "direct", models: { standard: ["ocra-anthropic/claude"] } });
    await screen.findByRole("heading", { name: "Tier defaults" });
    expect(screen.queryByRole("button", { name: "Use Direct" })).toBeNull();
  });
});
