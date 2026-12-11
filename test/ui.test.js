import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flush, loadExtension, runFile, SRC } from "./helpers/env.js";

let NS, api;
beforeEach(async () => {
  document.body.innerHTML = "";
  ({ NS, api } = await loadExtension(["ui/settings-ui.js", "popup/popup.js", "options/options.js"]));
});

function mountPage(page) {
  const html = readFileSync(path.join(SRC, `${page}/${page}.html`), "utf8");
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  runFile(`${page}/${page}.js`);
}

const switchIds = () => [...document.querySelectorAll('input[role="switch"]')].map((input) => input.dataset.focusId);
const changeSwitch = (id) => document.querySelector(`input[data-focus-id="${id}"]`).click();

function mockPiP(settings = {}) {
  const listeners = [];
  let current = { masterActive: true, nativeSpoilerProtection: true, enhancedSeek: true, seekIntervals: [15, 30, 60], ...settings };
  api.pipEnhancer = {
    getSettings: async () => current,
    updateSettings: vi.fn(async (patch) => {
      current = { ...current, ...patch };
      listeners.forEach((listen) => listen(current));
    }),
    onSettingsChanged: { addListener: (listen) => listeners.push(listen) },
  };
  return api.pipEnhancer;
}

describe("popup", () => {
  it("renders the site and PiP switches and updates the interval summary", async () => {
    const pip = mockPiP();
    mountPage("popup");
    await flush();
    expect(switchIds()).toEqual(["master", "youtube.enabled", "twitch.enabled", "kick.enabled", "enhancedSeek"]);
    expect(document.getElementById("interval-summary").textContent).toContain("15 s, 30 s, 1 min");
    await pip.updateSettings({ seekIntervals: [300, 30] });
    expect(document.getElementById("interval-summary").textContent).toContain("30 s, 5 min");
    changeSwitch("master");
    changeSwitch("enhancedSeek");
    await flush();
    expect((await NS.readState()).active).toBe(false);
    expect((await pip.getSettings()).enhancedSeek).toBe(false);
  });

  it("requests optional site access from its switch and still works on Chrome", async () => {
    mountPage("popup");
    await flush();
    expect(switchIds()).toEqual(["master", "youtube.enabled", "twitch.enabled", "kick.enabled"]);
    expect(document.getElementById("pip").hidden).toBe(true);
    const twitch = NS.getPlatform("twitch");
    changeSwitch("twitch.enabled");
    await flush();
    expect(await api.permissions.contains({ origins: twitch.matches })).toBe(true);
    expect((await NS.readState()).platforms.twitch.enabled).toBe(true);
    changeSwitch("twitch.enabled");
    await flush();
    expect((await NS.readState()).platforms.twitch.enabled).toBe(false);
  });
});

describe("PiP settings", () => {
  it("writes the subordinate setting and validates intervals without changing enhancement", async () => {
    const pip = mockPiP({ enhancedSeek: false });
    mountPage("options");
    await flush();
    expect([...document.querySelectorAll("main > section > h2")].map((el) => el.textContent))
      .toEqual(["Spoiler protection", "Enhanced PiP controls"]);
    changeSwitch("nativeSpoilerProtection");
    const form = document.getElementById("seek-settings");
    const [first, second, third] = form.querySelectorAll("input");
    first.value = second.value = "25";
    third.value = "";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(document.getElementById("seek-status").textContent).toMatch(/distinct/);
    second.value = "";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(await pip.getSettings()).toMatchObject({ nativeSpoilerProtection: false, enhancedSeek: false, seekIntervals: [25] });
  });

  it("restores the saved Firefox master switch and forwards storage and shortcut updates", async () => {
    const pip = mockPiP({ masterActive: false });
    api.runtime.onInstalled = { addListener: vi.fn() };
    api.runtime.onStartup = { addListener: vi.fn() };
    api.commands.onCommand = { addListener: vi.fn() };
    api.action = { setIcon: vi.fn(), setTitle: vi.fn(), setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn() };
    api.scripting = { getRegisteredContentScripts: async () => [] };
    runFile("background/background.js");
    await NS.background.setup();
    expect((await NS.readState()).active).toBe(false);
    expect((await pip.getSettings()).masterActive).toBe(false);

    await NS.setActive(true);
    await flush();
    expect((await pip.getSettings()).masterActive).toBe(true);
    await api.commands.onCommand.addListener.mock.calls[0][0]("toggle-addon");
    await flush();
    expect((await pip.getSettings()).masterActive).toBe(false);
    expect((await pip.getSettings()).enhancedSeek).toBe(true);
  });
});

describe("platform section", () => {
  it("renders one switch per option plus the platform switch", async () => {
    const yt = NS.getPlatform("youtube");
    const { state } = await NS.ui.load();
    const el = NS.ui.platformSection(yt, state, true, {});
    const booleans = yt.options.filter((o) => NS.optionType(o) === "boolean");
    expect(el.querySelectorAll('input[role="switch"]')).toHaveLength(booleans.length + 1);
    expect(el.querySelectorAll(".ns-steps")).toHaveLength(yt.options.length - booleans.length);
    expect([...el.querySelectorAll("legend")].map((l) => l.textContent)).toEqual(["Player", "Jump buttons", "Watch page", "Thumbnails", "Titles"]);
  });

  it("writes changes to storage immediately", async () => {
    const yt = NS.getPlatform("youtube");
    const { state } = await NS.ui.load();
    const el = NS.ui.platformSection(yt, state, true, {});
    const input = el.querySelector('[data-focus-id="youtube.hideComments"]');
    input.checked = false;
    input.dispatchEvent(new Event("change"));
    await flush();
    expect(await api.storage.sync.get("youtube.hideComments")).toEqual({ "youtube.hideComments": false });
  });

  it("asks for access before showing options of an optional platform", async () => {
    const tw = NS.getPlatform("twitch");
    const { state, access } = await NS.ui.load();
    expect(access.twitch).toBe(false);
    const el = NS.ui.platformSection(tw, state, access.twitch, {});
    expect(el.querySelector('input[role="switch"]')).toBeNull();
    el.querySelector("button").click();
    expect((await NS.ui.load()).access.twitch).toBe(true);
  });

  it("summarises collapsed rows", async () => {
    const yt = NS.getPlatform("youtube");
    const { state } = await NS.ui.load();
    const booleans = yt.options.filter((o) => NS.optionType(o) === "boolean");
    const on = booleans.filter((o) => o.default).length;
    expect(NS.ui.summary(yt, state, true)).toBe(`${on} of ${booleans.length} on`);
    state.platforms.youtube.enabled = false;
    expect(NS.ui.summary(yt, state, true)).toBe("Off");
    expect(NS.ui.summary(yt, state, false)).toBe("No access yet");
  });

  it("re-renders on storage changes and keeps sections open", async () => {
    const box = document.createElement("div");
    document.body.appendChild(box);
    let renders = 0;
    await NS.ui.mount(box, ({ state, access }, { openIds }) => {
      renders++;
      return NS.platforms.map((p) => NS.ui.platformSection(p, state, access[p.id], { collapsible: true, open: openIds.has(p.id) }));
    });
    box.querySelector('details[data-platform="youtube"]').open = true;
    await NS.setOption("youtube", "hideChat", false);
    await flush();
    await flush();
    expect(renders).toBe(2);
    expect(box.querySelector('details[data-platform="youtube"]').open).toBe(true);
  });
});

describe("jump size picker", () => {
  it("is disabled while its switch is off and stores the chosen sizes", async () => {
    const yt = NS.getPlatform("youtube");
    let { state } = await NS.ui.load();
    let el = NS.ui.platformSection(yt, state, true, {});
    const chip = () => el.querySelector('[data-focus-id="youtube.skipButtonSteps.30"]');
    expect(chip().disabled).toBe(true);

    await NS.setOption("youtube", "skipButtons", true);
    ({ state } = await NS.ui.load());
    el = NS.ui.platformSection(yt, state, true, {});
    expect(chip().disabled).toBe(false);
    chip().click();
    await flush();
    expect((await api.storage.sync.get("youtube.skipButtonSteps"))["youtube.skipButtonSteps"]).toEqual([30, 300, 600]);
  });

  it("formats sizes", () => {
    expect([5, 60, 300, 3600].map(NS.ui.formatSeconds)).toEqual(["5 s", "1 min", "5 min", "1 h"]);
  });
});

describe("shortcut capture", () => {
  const ev = (o) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
  it("builds Firefox shortcut strings", () => {
    expect(NS.shortcutFromEvent(ev({ ctrlKey: true, altKey: true, code: "KeyU" }), false)).toBe("Ctrl+Alt+U");
    expect(NS.shortcutFromEvent(ev({ metaKey: true, shiftKey: true, code: "Digit5" }), true)).toBe("Command+Shift+5");
    expect(NS.shortcutFromEvent(ev({ ctrlKey: true, code: "F5" }), false)).toBe("Ctrl+F5");
  });
  it("rejects combinations without a primary modifier", () => {
    expect(NS.shortcutFromEvent(ev({ shiftKey: true, code: "KeyU" }), false)).toBeNull();
    expect(NS.shortcutFromEvent(ev({ ctrlKey: true, code: "ControlLeft" }), false)).toBeNull();
  });
});
