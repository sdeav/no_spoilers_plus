/* Toolbar popup: protection switches and native PiP settings. */
"use strict";

(function (root) {
  const NS = root.NoSpoiler;
  const { api, ui } = NS;

  function siteToggle(platform, state, hasAccess) {
    const toggle = ui.toggle({
      id: `${platform.id}.enabled`,
      label: hasAccess ? platform.label : `${platform.label} (allow access)`,
      checked: hasAccess && state.platforms[platform.id].enabled,
      onChange: async (enabled) => {
        if (!hasAccess) {
          // Request permission directly from the user's click.
          if (!(await api.permissions.request({ origins: platform.matches }).catch(() => false))) {
            toggle.querySelector("input").checked = false;
            return;
          }
        }
        await NS.setPlatformEnabled(platform.id, enabled);
      },
    });
    return toggle;
  }

  function render({ state, access }) {
    return [
      ui.masterToggle(state),
      ui.h("div", { class: "ns-popup-group", role: "group", "aria-label": "Website spoiler protection" },
        NS.platforms.map((platform) => siteToggle(platform, state, access[platform.id]))),
    ];
  }

  function main() {
    document.getElementById("open-options").addEventListener("click", () => {
      api.runtime.openOptionsPage();
      window.close();
    });
    ui.mount(document.getElementById("content"), render);

    if (api.pipEnhancer) {
      document.getElementById("pip").hidden = false;
      const status = document.getElementById("pip-status");
      const toggle = ui.pipToggle("enhancedSeek", "Enhanced PiP controls", status);
      const input = toggle.querySelector("input");
      document.getElementById("enhanced-seek").append(toggle);
      ui.watchPiP(({ enhancedSeek, seekIntervals }) => {
        input.checked = enhancedSeek;
        input.disabled = false;
        const intervals = [...seekIntervals].sort((a, b) => a - b).map(ui.formatSeconds);
        document.getElementById("interval-summary").textContent = `Seek intervals · ${intervals.join(", ")}`;
      }, status);
    }
  }

  if (typeof document !== "undefined" && document.getElementById("open-options")) main();
})(globalThis);
