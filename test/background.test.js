// Exercises registered content script updates and native YouTube chat injection.
import { describe, expect, it, vi } from "vitest";
import { flush, loadExtension, runFile } from "./helpers/env.js";

describe("YouTube background integration", () => {
  it("updates a stale registered YouTube file list instead of skipping its existing ID", async () => {
    const { NS, api } = await loadExtension([], { granted: ["*://*.youtube.com/*"] });
    const youtube = NS.getPlatform("youtube");
    const files = youtube.contentFiles.js;
    const oldFiles = [...files];
    oldFiles.splice(-1, 0, "platforms/youtube/old-content.js");
    api.runtime.onStartup = api.runtime.onInstalled = api.commands.onCommand = { addListener: vi.fn() };
    api.scripting = {
      getRegisteredContentScripts: vi.fn().mockResolvedValueOnce([{ id: "ns-youtube", js: oldFiles }])
        .mockResolvedValueOnce([{ id: "ns-youtube", js: files.map((file) => `/${file}`) }]),
      registerContentScripts: vi.fn(),
      updateContentScripts: vi.fn(),
    };
    runFile("background/background.js");
    await NS.background.syncContentScripts();
    await NS.background.syncContentScripts();
    expect(api.scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(api.scripting.updateContentScripts).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({
      id: "ns-youtube", js: files, runAt: "document_start",
    })]);
  });

  it("loads the native chat script only into the requesting top-level YouTube document", async () => {
    const { api } = await loadExtension();
    api.runtime.onStartup = api.runtime.onInstalled = api.commands.onCommand = { addListener: vi.fn() };
    api.scripting = { executeScript: vi.fn().mockResolvedValue([{}]) };
    runFile("background/background.js");
    const sender = { id: api.runtime.id, url: "https://www.youtube.com/watch?v=x", tab: { id: 42 }, frameId: 0, documentId: "watch-document" };
    const message = { type: "youtube-chat:load" };
    const reply = vi.fn();
    api.runtime.onMessage._fire(message, { ...sender, frameId: 1 }, reply);
    api.runtime.onMessage._fire(message, { ...sender, url: "https://www.twitch.tv/" }, reply);
    api.runtime.onMessage._fire(message, sender, reply);
    await flush();
    expect(api.scripting.executeScript).toHaveBeenCalledExactlyOnceWith({
      files: ["platforms/youtube/chat-page.js"], world: "MAIN", injectImmediately: true,
      target: { tabId: 42, documentIds: ["watch-document"] },
    });
    expect(reply).toHaveBeenCalledExactlyOnceWith(true);
  });
});
