/*
 * Background (Firefox event page, Chrome service worker).
 *
 * - Migrates settings on install and update.
 * - Reflects the master switch in the toolbar icon.
 * - Handles the keyboard shortcut.
 * - Registers content scripts for platforms with optional host access once
 *   the user granted it, and injects into tabs that were open before.
 */
"use strict";

(function (root) {
  const NS = root.NoSpoiler;
  const api = NS.api;
  const pip = api.pipEnhancer;

  const ICONS = {
    on: { 16: "/icons/on-16.png", 32: "/icons/on-32.png", 48: "/icons/on-48.png", 128: "/icons/on-128.png" },
    off: { 16: "/icons/off-16.png", 32: "/icons/off-32.png", 48: "/icons/off-48.png", 128: "/icons/off-128.png" },
  };

  const scriptId = (platform) => `ns-${platform.id}`;

  /* ----------------------------- host access --------------------------- */

  async function hasAccess(platform) {
    try {
      return await api.permissions.contains({ origins: platform.matches });
    } catch {
      return false;
    }
  }

  /** Platforms the extension may run on right now. */
  async function grantedPlatforms() {
    const granted = [];
    for (const p of NS.platforms) {
      if (await hasAccess(p)) granted.push(p);
    }
    return granted;
  }

  /* ------------------------------- icon -------------------------------- */

  async function updateIcon() {
    const state = await NS.readState();
    await api.action.setIcon({ path: state.active ? ICONS.on : ICONS.off });
    await api.action.setTitle({ title: `No Spoilers+ · Spoiler protection ${state.active ? "on" : "off"}` });
    // "!" signals that website access has yet to be granted.
    const none = (await grantedPlatforms()).length === 0;
    await api.action.setBadgeText({ text: none ? "!" : "" });
    if (none) await api.action.setBadgeBackgroundColor({ color: "#d93025" });
  }

  /* --------------------------- content scripts ------------------------- */

  /**
   * Platforms with optional host access have no static content script.
   * Register it while access is granted, unregister it when access is gone.
   */
  async function syncContentScripts() {
    const optional = NS.platforms.filter((p) => p.hostAccess === "optional" && p.contentScript);
    if (!optional.length) return;
    const registered = new Map((await api.scripting.getRegisteredContentScripts()).map((s) => [s.id, s]));

    for (const p of optional) {
      const id = scriptId(p);
      const granted = await hasAccess(p);
      const current = registered.get(id);
      if (granted) {
        const script = {
          id,
          matches: p.matches,
          js: p.contentFiles.js,
          css: p.contentFiles.css,
          runAt: "document_start",
        };
        if (current) {
          // Registrations may survive extension reloads with the old file list.
          const files = (current.js || []).map((file) => file.replace(/^\//, ""));
          if (files.length !== script.js.length || files.some((file, index) => file !== script.js[index])) {
            await api.scripting.updateContentScripts([script]);
          }
        } else {
          try {
            await api.scripting.registerContentScripts([{ ...script, persistAcrossSessions: true }]);
          } catch {
            // Browsers without persistAcrossSessions: registered again on every startup.
            await api.scripting.registerContentScripts([script]);
          }
        }
      } else if (current) {
        await api.scripting.unregisterContentScripts({ ids: [id] });
      }
    }
  }

  /**
   * Manifest content scripts are not injected into tabs that were already
   * open (Chrome), and registered ones only apply to new page loads.
   * The content runtime ignores a second injection.
   */
  async function injectIntoOpenTabs(platforms) {
    for (const p of platforms) {
      if (!p.contentScript || !(await hasAccess(p))) continue;
      let tabs = [];
      try {
        tabs = await api.tabs.query({ url: p.matches });
      } catch {
        continue;
      }
      for (const tab of tabs) {
        const target = { tabId: tab.id };
        try {
          await api.scripting.insertCSS({ target, files: p.contentFiles.css });
          await api.scripting.executeScript({ target, files: p.contentFiles.js });
        } catch {
          /* tab not scriptable (discarded, error page): skip */
        }
      }
    }
  }

  /* ------------------------------ lifecycle ---------------------------- */

  let pipSync = Promise.resolve();

  function syncPiPMaster(restore = false) {
    if (!pip) return pipSync;
    // Read the latest value in order, even if the shortcut and popup are used together.
    const keys = [NS.KEYS.active, NS.LEGACY_LOCAL_ACTIVE];
    pipSync = pipSync.then(async () => {
      const local = await api.storage.local.get(keys);
      const active = local[NS.KEYS.active];
      if (typeof active === "boolean" || NS.LEGACY_LOCAL_ACTIVE in local) {
        await pip.updateSettings({ masterActive: typeof active === "boolean" ? active : local[NS.LEGACY_LOCAL_ACTIVE] === true });
      } else {
        const settings = await pip.getSettings();
        if (restore && !settings.masterActive && !(NS.KEYS.active in await api.storage.local.get(keys))) {
          // Removing a temporary add-on can clear Firefox's extension storage.
          await NS.setActive(false);
        }
      }
    }).catch((error) => console.error("No Spoilers+ could not sync native PiP protection", error));
    return pipSync;
  }

  async function setup(details) {
    await syncPiPMaster(true);
    const fromLegacy = details?.reason === "update" && NS.isLegacyVersion(details.previousVersion);
    await NS.runMigration({ fromLegacy });
    await syncContentScripts();
    await updateIcon();
  }

  /** Opens the settings page with the welcome banner, where sites are granted. */
  function openWelcome() {
    return api.tabs.create({ url: api.runtime.getURL("options/options.html#welcome") });
  }

  api.runtime.onInstalled.addListener(async (details) => {
    await setup(details);
    if (details.reason === "install" || details.reason === "update") {
      await injectIntoOpenTabs(NS.platforms);
    }
    // New users choose their sites. After an update, only users who lost all
    // site access (e.g. a browser that dropped the old grant) see the page.
    const noAccess = (await grantedPlatforms()).length === 0;
    if (details.reason === "install" || (details.reason === "update" && noAccess)) await openWelcome();
  });

  api.runtime.onStartup.addListener(() => setup());

  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && NS.KEYS.active in changes) {
      syncPiPMaster();
      updateIcon();
    }
  });

  api.permissions.onAdded.addListener(async (perms) => {
    await syncContentScripts();
    await updateIcon();
    const origins = perms.origins || [];
    const affected = NS.platforms.filter((p) => p.matches.some((m) => origins.includes(m)));
    await injectIntoOpenTabs(affected);
  });

  api.permissions.onRemoved.addListener(async () => {
    await syncContentScripts();
    await updateIcon();
  });

  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== "youtube-chat:load" || sender.id !== api.runtime.id || sender.frameId !== 0 ||
        !Number.isInteger(sender.tab?.id) || NS.platformForUrl(sender.url)?.id !== "youtube") return;
    const target = { tabId: sender.tab.id };
    if (sender.documentId) target.documentIds = [sender.documentId];
    api.scripting.executeScript({
      target, world: "MAIN", files: ["platforms/youtube/chat-page.js"], injectImmediately: true,
    }).then((results) => respond(results.length > 0 && !results[0].error), () => respond(false));
    return true;
  });

  api.commands.onCommand.addListener(async (command) => {
    if (command !== "toggle-addon") return;
    const state = await NS.readState();
    await NS.setActive(!state.active);
  });

  // Exposed for debugging from the background console, e.g. to test the
  // migration: NoSpoiler.background.setup({ reason: "update", previousVersion: "0.9.9" })
  NS.background = { setup, syncContentScripts, injectIntoOpenTabs, updateIcon };
  syncPiPMaster(true);
})(globalThis);
