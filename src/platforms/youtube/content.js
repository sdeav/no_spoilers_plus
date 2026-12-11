/*
 * YouTube: the parts CSS cannot do.
 * - Marks thumbnail badges that are not durations, so CSS can show them again.
 * - Marks the time left in the player, which gives the duration away.
 * - Inserts skip buttons and the centre overlay (core/player-controls.js).
 * - Switches autoplay off and back on.
 * - Closes chat natively and releases any space YouTube still reserves for it.
 * - Replaces the tab title and removes title tooltips.
 * - Starts live streams at the beginning of their rewind window.
 */
"use strict";

(function (root) {
  const NS = root.NoSpoiler;
  const { dom } = NS;

  const SEL = {
    badges: [
      "ytd-thumbnail-overlay-time-status-renderer",
      "yt-thumbnail-badge-view-model",
      "yt-thumbnail-view-model badge-shape",
    ],
    // Old layouts without a dedicated badge element: plain text inside the thumbnail
    badgeText: ["ytd-thumbnail #overlays span", "ytd-thumbnail #overlays div"],
    playButton: [".html5-video-player .ytp-play-button"],
    timeDisplay: [".ytp-time-display"],
    player: ["#movie_player", ".html5-video-player"],
    tooltips: [
      "#video-title[title]",
      "#video-title-link[title]",
      ".yt-lockup-metadata-view-model__title[title]",
      "ytd-watch-metadata #title [title]",
    ],
    autoplayToggle: [".ytp-autonav-toggle-button[aria-checked]", "[data-tooltip-target-id='ytp-autonav-toggle-button'] [aria-checked]"],
    mainVideo: "#movie_player video",
    liveTimeDisplay: [".ytp-time-display.ytp-live"],
    liveBadge: [".ytp-live-badge"],
    progressBar: [".ytp-progress-bar[aria-valuenow]"],
  };

  const KEEP = "data-ns-keep";
  const DURATION = "data-ns-duration";
  const REMAINING = "data-ns-remaining";
  const AUTOPLAY_RESTORE_KEY = "youtube.autoplayRestore";

  /* -------------------------- thumbnail badges ------------------------- */

  function markBadges(doc) {
    for (const el of dom.queryAll(doc, SEL.badges)) {
      const text = el.textContent.trim();
      // Empty badges stay hidden until their text is rendered (fail closed).
      if (text && !dom.isDuration(text)) el.setAttribute(KEEP, "");
      else el.removeAttribute(KEEP);
    }
    for (const el of dom.queryAll(doc, SEL.badgeText)) {
      if (el.children.length === 0 && dom.isDuration(el.textContent)) {
        dom.badgeFor(el, el.closest("ytd-thumbnail")).setAttribute(DURATION, "");
      }
    }
  }

  function unmarkBadges(doc) {
    dom.clearAttr(doc, KEEP);
    dom.clearAttr(doc, DURATION);
  }

  const INLINE_PREVIEW = "ytd-video-preview, ytd-thumbnail-overlay-inline-playback-renderer, #inline-preview-player, .ytp-inline-preview-mode, .ytp-inline-preview-ui";
  const PREVIEW_COUNTDOWN = "data-ns-preview-countdown";
  const PREVIEW_CLOCK = /^[-−]?\s*(?:\d{1,3}:)?\d{1,3}:[0-5]\d$/;
  const NON_CLOCK = "button, a, input, video, audio, iframe, [role='button'], [role='slider'], [contenteditable]";
  const NON_CLOCK_CONTENT = "script, style, .html5-video-container, .ytp-caption-window-container";
  const CLOCK_BOUNDARY = `${INLINE_PREVIEW}, .ytp-chrome-controls, .ytp-left-controls, .ytp-right-controls, .ytp-chrome-bottom`;
  const PREVIEW_SEEK_KEY = /^(?:ArrowLeft|ArrowRight|Home|End|[jl0-9])$/i;
  let previewClocks = new Set();

  // Standalone preview clocks can use a different markup path from .ytp-time-display.
  function findPreviewClocks(doc) {
    const clocks = new Set();
    for (const preview of doc.querySelectorAll(INLINE_PREVIEW)) {
      if (preview.parentElement?.closest(INLINE_PREVIEW)) continue;
      const text = doc.createTreeWalker(preview, 4 /* SHOW_TEXT */);
      for (let node = text.nextNode(); node; node = text.nextNode()) {
        const start = node.parentElement;
        if (!/[:\d]/.test(node.data) || start.closest(NON_CLOCK_CONTENT)) continue;
        const control = start.closest(NON_CLOCK);
        if (control && preview.contains(control)) continue;
        let clock;
        for (let el = start; el !== preview && !el.matches(CLOCK_BOUNDARY); el = el.parentElement) {
          if (el.querySelector(`${NON_CLOCK}, ${NON_CLOCK_CONTENT}, img, canvas, [role='img']`)) break;
          const label = el.textContent.trim();
          if (label.length > 12) break;
          if (PREVIEW_CLOCK.test(label)) clock = el;
          else if (clock) break;
        }
        if (clock) {
          // The clock's background can belong to a wrapper or a decorative sibling.
          clocks.add(clock);
        }
      }
    }
    return clocks;
  }

  function preventPreviewSeek(event) {
    if (root.NoSpoiler !== NS || NS.isContextInvalid()) {
      event.currentTarget.removeEventListener("keydown", preventPreviewSeek, true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !PREVIEW_SEEK_KEY.test(event.key)) return;
    if (!event.target.closest?.(INLINE_PREVIEW) ||
        event.target.closest("input, textarea, [contenteditable='true'], .ytp-volume-panel, .ytp-volume-slider")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function updatePreviewSeeking(ctx) {
    const opts = ctx.options;
    if (ctx.active && (opts.hideThumbnailDurations || opts.hideWatchProgress || opts.hideProgressBar)) {
      ctx.document.defaultView.addEventListener("keydown", preventPreviewSeek, true);
    } else {
      ctx.document.defaultView.removeEventListener("keydown", preventPreviewSeek, true);
    }
  }

  /* ----------------------------- time left ----------------------------- */

  // Matched by text, not by class: the time left may reuse the current time element.
  function markRemainingTime(doc) {
    for (const display of dom.queryAll(doc, SEL.timeDisplay)) {
      for (const el of display.querySelectorAll("*")) {
        if (el.children.length > 0) continue;
        const text = el.textContent.trim();
        const remaining = /^[-\u2212]/.test(text) && dom.isDuration(text.slice(1));
        el.toggleAttribute(REMAINING, remaining);
      }
    }
  }

  /* --------------------------- seek controls --------------------------- */

  const videoOf = (playerEl) => () => playerEl.querySelector("video");

  /** Idempotent: at most one skip bar per control bar. */
  function ensureSkipButtons(doc, amounts) {
    for (const playBtn of dom.queryAll(doc, SEL.playButton)) {
      const playerEl = playBtn.closest(".html5-video-player");
      if (playerEl) NS.player.ensureSkipBar(doc, playBtn, videoOf(playerEl), amounts);
    }
  }

  /** Idempotent: at most one overlay per player. */
  function ensureOverlay(doc, amounts) {
    for (const playerEl of dom.queryAll(doc, SEL.player)) {
      if (playerEl.querySelector(".ytp-play-button")) NS.player.ensureOverlay(doc, playerEl, videoOf(playerEl), amounts);
    }
  }

  /* ----------------------------- tab title ----------------------------- */

  const TAB_TITLE = "YouTube";
  let originalTabTitle = null;

  /** Replaces the tab title; YouTube rewrites it on navigation, so this runs on every tick. */
  function maskTabTitle(doc) {
    if (doc.title !== TAB_TITLE) {
      originalTabTitle = doc.title;
      doc.title = TAB_TITLE;
    }
  }

  function restoreTabTitle(doc) {
    if (originalTabTitle !== null && doc.title === TAB_TITLE) doc.title = originalTabTitle;
    originalTabTitle = null;
  }

  /* ------------------------------ autoplay ----------------------------- */

  let autoplayPending = true;

  function findAutoplayToggle(doc) {
    return dom.queryFirst(doc, SEL.autoplayToggle);
  }

  function clickToggle(toggle) {
    (toggle.closest("button") || toggle).click();
  }

  /**
   * Switches autoplay off while active. Remembers (in storage.local, so any
   * tab can undo it) that we switched it, and switches it back on only then.
   * Returns false while the toggle is not rendered yet.
   */
  function reconcileAutoplay(ctx) {
    const toggle = findAutoplayToggle(ctx.document);
    if (!toggle) return false;
    const isOn = toggle.getAttribute("aria-checked") === "true";
    const storage = NS.api.storage.local;

    if (ctx.active && ctx.options.disableAutoplay) {
      if (isOn) {
        clickToggle(toggle);
        storage.set({ [AUTOPLAY_RESTORE_KEY]: true });
      }
      return true;
    }

    storage.get(AUTOPLAY_RESTORE_KEY).then((data) => {
      if (!data[AUTOPLAY_RESTORE_KEY]) return;
      const current = findAutoplayToggle(ctx.document);
      if (current && current.getAttribute("aria-checked") === "false") clickToggle(current);
      storage.remove(AUTOPLAY_RESTORE_KEY);
    });
    return true;
  }

  /* ------------------------------ live chat ----------------------------- */

  const CHAT_FRAME = "ytd-live-chat-frame#chat";
  const WATCH = "ytd-watch-flexy, ytd-watch-grid";
  const CHAT_IFRAME = `${CHAT_FRAME} iframe#chatframe`;
  const CHAT_PANEL = 'ytd-engagement-panel-section-list-renderer[target-id*="live-chat"]';
  const PANEL_EXPANDED = '[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]';
  const HIDDEN = '[hidden], [inert], [aria-hidden="true"]';
  const CHAT_CLOSED = `[collapsed], [chat-collapsed], ${CHAT_PANEL}[visibility]:not(${PANEL_EXPANDED}), ${HIDDEN}`;
  const PANEL_CLOSE = "#visibility-button button, #close-button button, button#close-button";
  const CHAT_CLOSE = 'button[aria-label="Close"], button[aria-label="Hide chat"]';
  const IFRAME_CLOSE = `yt-live-chat-header-renderer :is(#close-button button, button#close-button, ${CHAT_CLOSE})`;
  const IMPROVE_YOUTUBE_CHAT = 'html:is([it-livechat="collapsed"], [it-livechat="hidden"])';
  const CHAT_HIDDEN = "data-ns-chat-hidden";
  const CHAT_RECLAIM = "data-ns-chat-reclaim";
  const CHAT_RESTORE_GRACE_MS = 1500;
  const WATCH_LAYOUT_FLAGS = ["theater", "is-theater-mode", "fullscreen", "full-bleed-player", "fixed-panels",
    "live-chat-present-and-expanded", "is-two-columns_", "is-single-column"];
  let chatVisit = null;
  let chatHidden = new Set();
  let chatReclaim = new Set();
  let chatBridge = null;
  let chatSizing = null;
  let resizeFrame = null;
  const pendingResizes = new Set();

  function chatWatch(ctx) {
    const url = new URL(ctx.url);
    const videoId = url.pathname === "/watch" && url.searchParams.get("v");
    if (!videoId) return null;
    const watches = [...ctx.document.querySelectorAll(WATCH)].filter((el) => !el.closest(HIDDEN));
    const watch = watches.find((el) => el.getAttribute("video-id") === videoId) ||
      watches.find((el) => !el.hasAttribute("video-id"));
    return watch ? { watch, videoId } : null;
  }

  function availableChatButton(button) {
    if (button.matches(':disabled, [aria-disabled="true"]') || button.closest(HIDDEN)) return false;
    const view = button.ownerDocument.defaultView;
    if (view.getComputedStyle(button).visibility !== "visible") return false;
    if (button.getClientRects().length) return true;

    // The panel may already be hidden by our CSS when its native button arrives.
    const hiddenByUs = `[${CHAT_HIDDEN}]`;
    if (!button.closest(hiddenByUs) && !view.frameElement?.closest(hiddenByUs)) return false;
    for (let el = button; el; el = el.parentElement || el.ownerDocument.defaultView.frameElement) {
      if (!el.matches(hiddenByUs) && el.ownerDocument.defaultView.getComputedStyle(el).display === "none") return false;
    }
    return true;
  }

  function nativeChatClose(panel, chat, attempted) {
    const iframe = chat?.querySelector("iframe#chatframe");
    const routes = [
      [panel, `${PANEL_CLOSE}, ${CHAT_CLOSE}`],
      [chat, `#show-hide-button button, ${CHAT_CLOSE}`],
      [iframe?.contentDocument, IFRAME_CLOSE],
    ];
    for (const [scope, selector] of routes) {
      if (!scope) continue;
      const target = scope === panel ? panel : chat;
      const button = [...scope.querySelectorAll(selector)].find((el) => !attempted.get(target)?.has(el) &&
        !el.matches('[aria-expanded="false"]') && availableChatButton(el));
      if (button) return { target, button };
    }
    return null;
  }

  function hasOtherSidebarContent(container, hidden, opts) {
    return [...container.children].some((el) => {
      if (hidden.has(el) || el.matches(`${HIDDEN}, script, style, template, ytd-engagement-panel-section-list-renderer[visibility]:not(${PANEL_EXPANDED})`)) return false;
      if (opts.hideRecommendations && el.matches("#related, ytd-watch-next-secondary-results-renderer")) return false;
      if (opts.hideDescription && el.matches('ytd-engagement-panel-section-list-renderer[target-id^="engagement-panel-macro-markers-"]')) return false;
      if (el.matches("#secondary-inner, #panels") || [...hidden].some((panel) => el.contains(panel))) {
        return hasOtherSidebarContent(el, hidden, opts);
      }
      return true;
    });
  }

  function syncMarks(previous, next, attr) {
    for (const el of previous) {
      if (!next.has(el)) el.removeAttribute(attr);
    }
    for (const el of next) {
      if (!el.hasAttribute(attr)) el.setAttribute(attr, "");
    }
    return next;
  }

  function requestChatBridge() {
    if (chatBridge || !NS.api.runtime.sendMessage) return;
    chatBridge = "pending";
    NS.api.runtime.sendMessage({ type: "youtube-chat:load" }).then((loaded) => {
      chatBridge = loaded ? "ready" : "unavailable";
    }, () => {
      chatBridge = "unavailable";
    }).finally(() => {
      if (chatSizing) queueChatResize(chatSizing.watch);
      NS.contentRuntime?.scheduleTick();
    });
  }

  function chatPageAction(target, action) {
    const { Event } = target.ownerDocument.defaultView;
    return !target.dispatchEvent(new Event(`ns-youtube-chat-${action}`, { bubbles: true, cancelable: true }));
  }

  function reconcileNativeChat(visit, panel, chat) {
    const openPanel = panel?.matches(PANEL_EXPANDED) && !panel.closest(HIDDEN) ? panel : null;
    const openFrame = chat && !chat.closest(CHAT_CLOSED) ? chat : null;
    for (const [el, open] of [[panel, openPanel], [chat, openFrame]]) {
      if (el && !open) {
        visit.nativeAttempts.delete(el);
        visit.buttons.delete(el);
      }
    }
    const target = openPanel || openFrame;
    if (!target || visit.nativeAttempts.has(target)) return;
    if (chatPageAction(target, "collapse")) {
      visit.nativeAttempts.add(target);
      visit.restore.set(target, Date.now());
      return;
    }
    const close = nativeChatClose(openPanel, openFrame, visit.buttons);
    if (close) {
      if (!visit.buttons.has(close.target)) visit.buttons.set(close.target, new WeakSet());
      visit.buttons.get(close.target).add(close.button);
      visit.restore.set(close.target, Date.now());
      close.button.click();
    }
  }

  function restoreNativeChat(visit) {
    for (const [el, requestedAt] of visit.restore) {
      if (!visit.watch.contains(el)) {
        visit.restore.delete(el);
        continue;
      }
      const closed = el.matches(CHAT_PANEL) ? !el.matches(PANEL_EXPANDED) : el.closest(CHAT_CLOSED);
      if (!closed) {
        // A native button or panel command can finish after protection switches off.
        if (Date.now() - requestedAt > CHAT_RESTORE_GRACE_MS) visit.restore.delete(el);
        continue;
      }
      visit.restore.delete(el);
      visit.nativeAttempts.delete(el);
      visit.buttons.delete(el);
      if (!chatPageAction(el, "expand") && el.matches(CHAT_FRAME)) {
        const button = [...el.querySelectorAll("#show-hide-button button")].find(availableChatButton);
        button?.click();
      }
    }
  }

  function queueChatResize(watch) {
    pendingResizes.add(watch);
    if (resizeFrame !== null) return;
    resizeFrame = root.requestAnimationFrame(() => {
      resizeFrame = null;
      for (const layout of pendingResizes) resizeChatPlayer(layout);
      pendingResizes.clear();
    });
  }

  function resizeChatPlayer(watch) {
    if (!watch?.isConnected || watch.closest(HIDDEN) || !watch.querySelector("#movie_player")) return;
    if (!chatPageAction(watch, "resize")) root.dispatchEvent(new root.Event("resize"));
  }

  function syncChatSizing(watch) {
    const player = watch?.querySelector("#movie_player");
    const track = player?.closest("#player-full-bleed-container, #primary");
    const previous = chatSizing;
    if (!player || player !== previous?.player || watch !== previous?.watch || track !== previous?.track) {
      previous?.observer?.disconnect();
      if (previous && previous.watch !== watch) queueChatResize(previous.watch);
      chatSizing = null;
      if (!player) return;
      const observer = root.ResizeObserver ? new root.ResizeObserver(() => queueChatResize(watch)) : null;
      observer?.observe(player);
      // The track can resize even when YouTube has not adjusted the player yet.
      if (track) observer?.observe(track);
      chatSizing = { watch, player, track, observer };
    }
    const flags = WATCH_LAYOUT_FLAGS.filter((attr) => watch.hasAttribute(attr));
    const layout = [...flags, ...[...chatReclaim].map((el) => el.id)].join(" ");
    if (layout !== chatSizing.layout) {
      chatSizing.layout = layout;
      queueChatResize(watch);
    }
  }

  function collapseChat(ctx) {
    const active = ctx.active && ctx.options.hideChat;
    const page = (active || chatVisit) && chatWatch(ctx);
    const previous = chatVisit;
    const sameVisit = page && previous?.watch === page.watch && previous.videoId === page.videoId;
    chatVisit = sameVisit ? previous : active && page ? {
      ...page, nativeAttempts: new WeakSet(), buttons: new WeakMap(), restore: new Map(),
    } : null;
    const hidden = new Set();
    const reclaim = new Set();
    const improveManagesChat = ctx.document.documentElement.matches(IMPROVE_YOUTUBE_CHAT);
    if (active && chatVisit) {
      const { watch } = chatVisit;
      const panel = watch.querySelector(CHAT_PANEL);
      const chat = watch.querySelector(CHAT_FRAME);
      if (panel || chat || watch.hasAttribute("live-chat-present-and-expanded")) {
        requestChatBridge();
        if (!improveManagesChat && chatBridge !== "pending") reconcileNativeChat(chatVisit, panel, chat);
      }

      const chatExpanded = watch.hasAttribute("live-chat-present-and-expanded");
      if (panel || chat || chatExpanded) {
        const chatContainer = chat?.closest("#chat-container") || watch.querySelector("#chat-container");
        for (const el of [panel, chat, chatContainer]) {
          if (el) hidden.add(el);
        }
        for (const id of ["#panels-full-bleed-container", "#secondary"]) {
          const shell = watch.querySelector(id);
          if (!shell) continue;
          const ownsChat = [...hidden].some((el) => shell.contains(el)) ||
            (id === "#panels-full-bleed-container" && (chatExpanded || watch.hasAttribute("fixed-panels") || chatHidden.has(shell)));
          const reclaimable = ownsChat && !hasOtherSidebarContent(shell, hidden, ctx.options);
          if (reclaimable) {
            hidden.add(shell);
            if (shell.parentElement.matches("#full-bleed-container, #columns")) reclaim.add(shell.parentElement);
          }
        }
      }
    }
    chatHidden = syncMarks(chatHidden, hidden, CHAT_HIDDEN);
    chatReclaim = syncMarks(chatReclaim, reclaim, CHAT_RECLAIM);
    if (!active && chatVisit) {
      if (!improveManagesChat) restoreNativeChat(chatVisit);
      if (improveManagesChat || !chatVisit.restore.size) chatVisit = null;
    }
    syncChatSizing(hidden.size ? page.watch : null);
  }

  /* ------------------------ live from the start ------------------------ */

  /*
   * The player API (seekTo, getVideoData) lives in the page and is out of
   * reach for a content script, so this works on the <video> element and on
   * what the player renders: the time display carries "ytp-live" on live
   * streams, and the seek bar's aria values are seconds on the stream
   * timeline, so valuenow - valuemin is how far the rewind window reaches
   * back from the current position.
   *
   * Every media load of the main player (loadstart) is looked at once. While
   * it is a live stream, the video is covered and silenced until the seek has
   * landed and a frame of the new position is ready. Each visit of a page is
   * handled once: a later reload of the media, the "Live" button or a seek
   * by the user is left alone. Covering and silencing: core/live-cover.js.
   */
  const LIVE_COVER = NS.liveCover.ATTR;
  // A shorter rewind window is not worth a seek.
  const LIVE_MIN_REWIND_SECONDS = 30;
  // Premieres carry "ytp-live" too. The page offers the content script no
  // language-independent sign of a premiere, so this matches the badge label
  // in the languages known here; an unknown label is treated as a live stream.
  const PREMIERE_RE = /premi|estreno|estreia|prömiyer|премьер|премиер|прем.єр|プレミア|최초 공개|首播|首映/i;
  const LIVE_MEDIA_EVENTS = ["loadstart", "loadedmetadata", "loadeddata", "canplay", "playing", "seeked", "volumechange"];

  const live = {
    ctx: null, // latest update context, read by the media event handler
    listening: null, // document with the media listeners
    load: null, // { video, seekTarget, finished } of the current media load
    doneUrl: null, // page handled last; forgotten when navigating to another page
  };

  const liveCover = NS.liveCover.create({
    onTimeout(playerEl) {
      live.doneUrl = currentUrl(playerEl.ownerDocument);
      finishLoad();
    },
  });

  function liveOptionOn(ctx) {
    return Boolean(ctx && ctx.active && ctx.options.liveFromStart);
  }

  /** "live", "premiere" or null for everything else (videos, ended streams). */
  function liveKind(playerEl) {
    if (!dom.queryFirst(playerEl, SEL.liveTimeDisplay)) return null;
    const badge = dom.queryFirst(playerEl, SEL.liveBadge);
    return badge && PREMIERE_RE.test(badge.textContent) ? "premiere" : "live";
  }

  /** Earliest position the stream can be rewound to, or null without a usable rewind window. */
  function rewindStart(playerEl, video) {
    const bar = dom.queryFirst(playerEl, SEL.progressBar);
    if (!bar || !bar.hasAttribute("aria-valuemin")) return null;
    const behind = Number(bar.getAttribute("aria-valuenow")) - Number(bar.getAttribute("aria-valuemin"));
    if (!Number.isFinite(behind) || behind < LIVE_MIN_REWIND_SECONDS) return null;
    const earliest = video.seekable && video.seekable.length ? video.seekable.start(0) : 0;
    return Math.max(earliest, video.currentTime - behind);
  }

  function finishLoad() {
    if (live.load) live.load.finished = true;
    liveCover.uncover();
  }

  function currentUrl(doc) {
    return doc.location ? doc.location.href : live.ctx?.url;
  }

  function evaluateLive() {
    const load = live.load;
    if (!load || load.finished) return;
    const video = load.video;
    if (!liveOptionOn(live.ctx)) {
      // Once the stream has been on screen, switching the option on must not jump back.
      // Before that the settings may simply not be read yet.
      if (video.readyState >= 2) finishLoad();
      else liveCover.uncover();
      return;
    }
    const playerEl = video.isConnected ? video.closest(".html5-video-player") : null;
    if (!playerEl) {
      finishLoad();
      return;
    }
    // Ads are no spoilers; the stream is looked at once they are over.
    if (playerEl.classList.contains("ad-showing")) {
      liveCover.uncover();
      return;
    }
    if (load.seekTarget !== null) {
      // Uncover only once a frame of the new position can be shown.
      if (!video.seeking && video.readyState >= 2) finishLoad();
      return;
    }

    const kind = liveKind(playerEl);
    if (kind !== "live") {
      if (kind === "premiere" || video.readyState >= 1) finishLoad();
      return;
    }
    const url = currentUrl(playerEl.ownerDocument);
    if (live.doneUrl === url) {
      finishLoad();
      return;
    }
    liveCover.cover(playerEl, video);
    // The player first seeks to the live edge itself; seeking before that would be overridden.
    if (video.readyState < 2 || video.seeking) return;

    live.doneUrl = url;
    const target = rewindStart(playerEl, video);
    if (target === null) {
      finishLoad();
      return;
    }
    load.seekTarget = target;
    video.currentTime = target;
    // Loading may have used up most of the time; the seek gets its own.
    liveCover.arm();
  }

  function onMediaEvent(event) {
    if (root.NoSpoiler !== NS || NS.isContextInvalid()) {
      // A newer copy of this script took over, or the extension is gone.
      stopLiveStart();
      return;
    }
    const video = event.target;
    if (!video.matches?.(SEL.mainVideo)) return;
    if (event.type === "volumechange") {
      liveCover.onVolumeChange(video);
      return;
    }
    if (event.type === "loadstart") {
      liveCover.uncover();
      live.load = { video, seekTarget: null, finished: false };
    }
    if (live.load?.video === video) evaluateLive();
  }

  function updateLiveStart(ctx) {
    live.ctx = ctx;
    if (live.listening !== ctx.document) {
      NS.liveCover.clearStale(ctx.document);
      // Media events do not bubble; capturing on the document sees every <video>.
      for (const type of LIVE_MEDIA_EVENTS) ctx.document.addEventListener(type, onMediaEvent, true);
      live.listening = ctx.document;
    }
    // Coming back to a page later is a new visit.
    if (ctx.reason === "navigate" && live.doneUrl !== currentUrl(ctx.document)) live.doneUrl = null;
    evaluateLive();
  }

  function stopLiveStart() {
    for (const type of LIVE_MEDIA_EVENTS) live.listening?.removeEventListener(type, onMediaEvent, true);
    live.listening = null;
    live.ctx = null;
    live.load = null;
    liveCover.uncover();
  }

  /* -------------------------------- hook ------------------------------- */

  NS.definePlatform("youtube", {
    navigationEvents: ["yt-navigate-finish"],
    stop({ document: doc, url }) {
      const watch = chatSizing?.watch;
      chatSizing?.observer?.disconnect();
      chatSizing = null;
      if (resizeFrame !== null) root.cancelAnimationFrame(resizeFrame);
      resizeFrame = null;
      pendingResizes.clear();
      chatHidden = syncMarks(chatHidden, new Set(), CHAT_HIDDEN);
      chatReclaim = syncMarks(chatReclaim, new Set(), CHAT_RECLAIM);
      if (chatVisit && !doc.documentElement.matches(IMPROVE_YOUTUBE_CHAT)) {
        const page = chatWatch({ document: doc, url });
        if (page?.watch === chatVisit.watch && page.videoId === chatVisit.videoId) restoreNativeChat(chatVisit);
      }
      chatVisit = null;
      resizeChatPlayer(watch);

      doc.defaultView.removeEventListener("keydown", preventPreviewSeek, true);
      previewClocks = syncMarks(previewClocks, new Set(), PREVIEW_COUNTDOWN);
      unmarkBadges(doc);
      dom.clearAttr(doc, REMAINING);
      NS.player.remove(doc, "skip-bar");
      NS.player.remove(doc, "overlay");
      restoreTabTitle(doc);
      dom.restoreTitles(doc);
      stopLiveStart();
    },
    observedAttributes: ["collapsed", "chat-collapsed", "visibility", "video-id", "it-livechat",
      "hidden", "inert", "aria-hidden", "disabled", "aria-disabled", "aria-expanded", ...WATCH_LAYOUT_FLAGS],
    resourceLoadSelector: CHAT_IFRAME,
    observedDocument(ctx) {
      if (!ctx.active || !ctx.options.hideChat || ctx.document.documentElement.matches(IMPROVE_YOUTUBE_CHAT)) return null;
      const chat = chatWatch(ctx)?.watch.querySelector(CHAT_FRAME);
      if (chat && !chat.closest(CHAT_CLOSED)) return chat.querySelector("iframe#chatframe")?.contentDocument;
    },

    update(ctx) {
      const doc = ctx.document;
      const opts = ctx.options;
      if (ctx.active && opts.hideThumbnailDurations) markBadges(doc);
      else if (ctx.reason === "state") unmarkBadges(doc);
      if (ctx.reason === "state") updatePreviewSeeking(ctx);
      if (ctx.active && (opts.hideThumbnailDurations || opts.hideWatchProgress)) {
        previewClocks = syncMarks(previewClocks, findPreviewClocks(doc), PREVIEW_COUNTDOWN);
      } else if (previewClocks.size) {
        previewClocks = syncMarks(previewClocks, new Set(), PREVIEW_COUNTDOWN);
      }

      if (ctx.active && opts.hideDuration) markRemainingTime(doc);
      else if (ctx.reason === "state") dom.clearAttr(doc, REMAINING);

      if (ctx.active && opts.skipButtons) ensureSkipButtons(doc, opts.skipButtonSteps);
      else if (ctx.reason === "state") NS.player.remove(doc, "skip-bar");

      if (ctx.active && opts.overlayControls) ensureOverlay(doc, opts.overlaySteps);
      else if (ctx.reason === "state") NS.player.remove(doc, "overlay");

      if (ctx.active && opts.maskTitles) maskTabTitle(doc);
      else if (ctx.reason === "state") restoreTabTitle(doc);

      if (ctx.active && opts.hideTooltips) dom.stashTitles(doc, SEL.tooltips);
      else if (ctx.reason === "state") dom.restoreTitles(doc);

      if (ctx.reason === "state" || ctx.reason === "navigate") autoplayPending = true;
      if (autoplayPending && reconcileAutoplay(ctx)) autoplayPending = false;

      collapseChat(ctx);
      updateLiveStart(ctx);
    },
  });

  // Exposed for tests.
  NS.youtube = { SEL, markBadges, markRemainingTime, ensureSkipButtons, ensureOverlay, AUTOPLAY_RESTORE_KEY, TAB_TITLE, LIVE_COVER, LIVE_COVER_TIMEOUT_MS: NS.liveCover.TIMEOUT_MS, LIVE_COVER_MAX_MS: NS.liveCover.MAX_MS };
})(globalThis);
