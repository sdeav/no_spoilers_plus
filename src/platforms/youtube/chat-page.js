/* Runs in YouTube's page world to reach the native chat and player controls. */
"use strict";

(function () {
  const key = Symbol.for("no-spoilers-plus.youtube-chat");
  if (document[key]) return;
  document[key] = true;

  const WATCH = "ytd-watch-flexy, ytd-watch-grid";
  const CHAT_FRAME = "ytd-live-chat-frame#chat";
  const CHAT_PANEL = 'ytd-engagement-panel-section-list-renderer[target-id*="live-chat"]';
  const controller = (el) => el.polymerController || el.inst || el;

  function setChatState(event) {
    const el = event.target;
    const watch = el.closest?.(WATCH);
    if (!watch) return;
    const collapsed = event.type === "ns-youtube-chat-collapse";

    try {
      if (el.matches(CHAT_PANEL)) {
        const layout = controller(watch);
        if (typeof layout.resolveCommand !== "function") return;
        const panelIdentifier = controller(el).data?.panelIdentifier || el.getAttribute("target-id");
        const command = collapsed ? "hideEngagementPanelEndpoint" : "showEngagementPanelEndpoint";
        layout.resolveCommand({
          signalServiceEndpoint: { signal: "CLIENT_SIGNAL", actions: [{ [command]: { panelIdentifier } }] },
        }, {}, false);
      } else if (el.matches(CHAT_FRAME)) {
        const chat = controller(el);
        if (typeof chat.collapsed !== "boolean" || chat.collapsed === collapsed) return;
        chat.setCollapsedState?.({ setLiveChatCollapsedStateAction: { collapsed } });
        // Some frame versions expose only the reactive property.
        if (chat.collapsed !== collapsed) chat.collapsed = collapsed;
        if (chat.collapsed !== collapsed) return;
      } else {
        return;
      }
      event.preventDefault();
    } catch {
      // The isolated content script can still use the native button.
    }
  }

  function resizePlayer(event) {
    const watch = event.target;
    if (!watch.matches?.(WATCH)) return;
    try {
      const player = watch.querySelector("#movie_player");
      // YouTube measures the player box and lays out the video and controls together.
      if (typeof player?.setInternalSize === "function") {
        player.setInternalSize();
      } else {
        const layout = controller(watch);
        if (typeof layout.schedulePlayerSizeUpdate_ !== "function") return;
        layout.schedulePlayerSizeUpdate_();
      }
      event.preventDefault();
    } catch {
      // The isolated content script can still notify the window resize listener.
    }
  }

  document.addEventListener("ns-youtube-chat-collapse", setChatState);
  document.addEventListener("ns-youtube-chat-expand", setChatState);
  document.addEventListener("ns-youtube-chat-resize", resizePlayer);
})();
