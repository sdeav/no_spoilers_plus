"use strict";

const LEGACY_SPOILER_PREF = "extensions.no_spoilers.pip.enabled";
const PROTOTYPE_SETTINGS_PREF = "extensions.pip_enhancer.settings";
const SETTINGS_PREF = "extensions.no_spoilers_plus.pip.settings";
const DEFAULT_SETTINGS = {
  masterActive: true,
  nativeSpoilerProtection: true,
  enhancedSeek: true,
  seekIntervals: [15, 30, 60],
};
const PLAYER_URL = "chrome://global/content/pictureinpicture/player.xhtml";
const PLAYER_TYPE = "Toolkit:PictureInPicture";
const SEEK_BUTTON_CLASS = "pip-enhancer-seek";
const SVG_NS = "http://www.w3.org/2000/svg";

// The arrow paths come from Zen's installed toolkit seek SVGs. Their source
// code is subject to the Mozilla Public License, v. 2.0 (https://mozilla.org/MPL/2.0/).
const SEEK_ARROW_PATHS = {
  backward: "M9.196 19.097A7.455 7.455 0 0 1 7 13.793a.625.625 0 1 1 1.25 0c0 1.669.65 3.239 1.831 4.419a6.207 6.207 0 0 0 4.419 1.83 6.257 6.257 0 0 0 6.25-6.25 6.257 6.257 0 0 0-6.25-6.25 6.211 6.211 0 0 0-2.978.773l1.125 1.125a.5.5 0 0 1-.354.853h-3.52L8.5 10.02V6.5a.5.5 0 0 1 .854-.353l1.251 1.25A7.451 7.451 0 0 1 14.5 6.294c4.136 0 7.5 3.364 7.5 7.5 0 4.136-3.364 7.5-7.5 7.5a7.456 7.456 0 0 1-5.304-2.196v-.001Z",
  forward: "M19.804 19.097A7.455 7.455 0 0 0 22 13.793a.624.624 0 1 0-1.25 0c0 1.669-.65 3.239-1.831 4.419a6.206 6.206 0 0 1-4.419 1.83 6.257 6.257 0 0 1-6.25-6.25 6.257 6.257 0 0 1 6.25-6.25c1.051 0 2.066.276 2.978.773L16.353 9.44a.5.5 0 0 0 .354.853h3.52l.273-.273V6.5a.5.5 0 0 0-.854-.353l-1.251 1.25A7.451 7.451 0 0 0 14.5 6.294C10.364 6.293 7 9.657 7 13.793c0 4.136 3.364 7.5 7.5 7.5 2.003 0 3.887-.78 5.304-2.196Z",
};

const COMPACT_YEARS = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumSignificantDigits: 2,
});

function formatSeekLabel(seconds, amount, minutes) {
  const exact = `${amount}${minutes ? "m" : ""}`;
  if (exact.length <= 4) {
    return exact;
  }

  // Reserve the full duration for the tooltip and accessible name when it
  // takes more than four characters. Round the icon label to a larger unit.
  for (const [unitSeconds, suffix] of [[60, "m"], [3600, "h"], [86400, "d"]]) {
    const rounded = Math.round(seconds / unitSeconds);
    if (rounded < 1000) {
      return `${rounded}${suffix}`;
    }
  }
  return `${COMPACT_YEARS.format(seconds / 31_536_000)}y`;
}

function createSeekIcon(doc, side, label) {
  const icon = doc.createElementNS(SVG_NS, "svg");
  icon.setAttribute("width", "28");
  icon.setAttribute("height", "28");
  icon.setAttribute("viewBox", "0 0 28 28");
  icon.setAttribute("aria-hidden", "true");

  const arrow = doc.createElementNS(SVG_NS, "path");
  arrow.setAttribute("d", SEEK_ARROW_PATHS[side]);
  if (side === "forward") {
    // Preserve the native forward asset's 16×16 clip at (6, 6).
    const clip = doc.createElementNS(SVG_NS, "svg");
    clip.setAttribute("x", "6");
    clip.setAttribute("y", "6");
    clip.setAttribute("width", "16");
    clip.setAttribute("height", "16");
    clip.setAttribute("viewBox", "6 6 16 16");
    clip.setAttribute("overflow", "hidden");
    clip.append(arrow);
    icon.append(clip);
  } else {
    icon.append(arrow);
  }

  const text = doc.createElementNS(SVG_NS, "text");
  text.setAttribute("x", "14.5");
  text.setAttribute("y", "17");
  text.setAttribute("text-anchor", "middle");
  if (label.length > 1) {
    // The arrow has just 10 units of clearance at the top and bottom of the glyphs.
    text.setAttribute("textLength", "10");
    text.setAttribute("lengthAdjust", "spacingAndGlyphs");
  }
  text.textContent = label;
  icon.append(text);
  return icon;
}

// Serialized into a frame script. Keep every child-side dependency local to
// this function. The message manager is that of the native PiP browser.
function installSeekReceiver(channel) {
  function seekTarget(ranges, target, delta) {
    let previousEnd;
    for (let index = 0; index < ranges.length; index++) {
      const start = ranges.start(index);
      const end = ranges.end(index);
      if (end <= start) {
        continue;
      }
      if (target < start) {
        return delta > 0 ? start : previousEnd ?? start;
      }
      if (target <= end) {
        return target;
      }
      previousEnd = end;
    }
    return previousEnd;
  }

  function receive({ data }) {
    if (data === "stop") {
      removeMessageListener(channel, receive);
      return;
    }

    let canSeek = false;
    try {
      const actor = content.windowGlobalChild?.getExistingActor("PictureInPicture");
      const video = actor?.getWeakVideo();
      const wrapper = actor?.videoWrapper;
      if (video?.isConnected && wrapper) {
        const current = wrapper.getCurrentTime(video);
        if (Number.isFinite(current)) {
          const ranges = video.seekable;
          const isJump = Number.isSafeInteger(data) && data !== 0;
          const delta = isJump ? data : 0;
          const target = seekTarget(ranges, current + delta, delta);
          canSeek = Number.isFinite(target);
          if (canSeek && isJump && Math.sign(target - current) === Math.sign(delta)) {
            const wasPlaying = !wrapper.getPaused(video) && !wrapper.getEnded(video);
            wrapper.setCurrentTime(video, target, wasPlaying);
          }
        }
      }
    } catch {
      // The originating video or player can disappear between IPC and the seek.
      canSeek = false;
    }
    sendAsyncMessage(channel, canSeek);
  }

  addMessageListener(channel, receive);
}

function validIntervals(intervals) {
  return Array.isArray(intervals) && intervals.length >= 1 && intervals.length <= 3 &&
    new Set(intervals).size === intervals.length &&
    intervals.every(value => Number.isSafeInteger(value) && value > 0);
}

class PiPControls {
  constructor(extension) {
    this.extension = extension;
    this.windows = new Map();
    this.pendingLoads = new Map();
    this.watching = false;
    this.intervals = [];
    this.seekCSS = extension.getURL("experiment/player.css");
    this.spoilerCSS = extension.getURL("experiment/spoiler.css");
    this.sheetType = Ci.nsIDOMWindowUtils.AUTHOR_SHEET;
    this.privateBrowsing = ChromeUtils.importESModule(
      "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    ).PrivateBrowsingUtils;
  }

  configure({ spoilerProtection, enhancedSeek, seekIntervals }) {
    const intervals = [...seekIntervals].sort((a, b) => a - b);
    const intervalsChanged = intervals.length !== this.intervals.length ||
      intervals.some((value, index) => value !== this.intervals[index]);
    this.spoilerProtection = spoilerProtection;
    this.enhancedSeek = enhancedSeek;
    this.intervals = intervals;
    if (!spoilerProtection && !enhancedSeek) {
      this.stop();
      return;
    }
    if (this.watching) {
      for (const player of this.windows.values()) {
        this.updateWindow(player, intervalsChanged);
      }
      return;
    }

    Services.ww.registerNotification(this);
    this.watching = true;
    for (const win of Services.wm.getEnumerator(PLAYER_TYPE)) {
      this.watch(win);
    }
  }

  observe(win, topic) {
    if (topic === "domwindowclosed") {
      this.detach(win);
    } else if (topic === "domwindowopened") {
      this.watch(win);
    }
  }

  watch(win) {
    if (win.closed || this.windows.has(win) || this.pendingLoads.has(win)) {
      return;
    }
    const doc = win.document;
    if (doc?.documentURI === PLAYER_URL && doc.readyState === "complete") {
      this.attach(win);
      return;
    }
    const onLoad = () => {
      this.pendingLoads.delete(win);
      this.attach(win);
    };
    this.pendingLoads.set(win, onLoad);
    win.addEventListener("load", onLoad, { once: true });
  }

  attach(win) {
    if (!this.watching || this.windows.has(win) || win.closed) {
      return;
    }
    const doc = win.document;
    if (doc?.documentURI !== PLAYER_URL ||
        doc.documentElement?.getAttribute("windowtype") !== PLAYER_TYPE ||
        (!this.extension.privateBrowsingAllowed && this.privateBrowsing.isWindowPrivate(win))) {
      return;
    }
    const player = { win, spoilerSheet: false, seek: null };
    this.windows.set(win, player);
    this.updateWindow(player, false);
  }

  updateWindow(player, intervalsChanged) {
    this.updateSpoilerSheet(player, this.spoilerProtection);
    if (!this.enhancedSeek) {
      this.detachSeek(player);
    } else if (!player.seek) {
      this.attachSeek(player);
    } else if (intervalsChanged) {
      this.renderButtons(player.seek);
    }
  }

  updateSpoilerSheet(player, enabled) {
    const { win } = player;
    if (win.closed || enabled === player.spoilerSheet) {
      return;
    }
    try {
      if (enabled) {
        win.windowUtils.loadSheetUsingURIString(this.spoilerCSS, this.sheetType);
      } else {
        win.windowUtils.removeSheetUsingURIString(this.spoilerCSS, this.sheetType);
      }
      player.spoilerSheet = enabled;
    } catch (error) {
      console.error("PiP Enhancer could not update the spoiler stylesheet", error);
    }
  }

  attachSeek(player) {
    const { win } = player;
    const doc = win.document;
    const lower = doc.querySelector("#controls-bottom > .controls-bottom-lower");
    const center = lower?.querySelector(":scope > .center-controls");
    const start = lower?.querySelector(":scope > .start-controls");
    const end = lower?.querySelector(":scope > .end-controls");
    const backward = doc.getElementById("seekBackward");
    const play = doc.getElementById("playpause");
    const forward = doc.getElementById("seekForward");
    if (!center || !start || !end ||
        ![backward, play, forward].every(button => button?.parentElement === center) ||
        center.querySelector(`.${SEEK_BUTTON_CLASS}`)) {
      return;
    }

    const channel = `PiPEnhancer:${Services.uuid.generateUUID()}`;
    const state = {
      win, lower, start, center, end, backward, play, forward,
      channel, canSeek: false, manager: null, pairs: [],
    };
    state.onState = ({ data }) => this.setSeekable(state, data === true);
    state.onClick = event => {
      const button = event.target;
      if (event.isTrusted && event.button === 0 && state.canSeek && !button.hidden &&
          button.classList.contains(SEEK_BUTTON_CLASS)) {
        this.send(state, Number(button.dataset.delta));
      }
    };

    try {
      win.windowUtils.loadSheetUsingURIString(this.seekCSS, this.sheetType);
    } catch (error) {
      console.error("PiP Enhancer could not load the seek stylesheet", error);
      return;
    }
    player.seek = state;
    try {
      center.addEventListener("click", state.onClick);
      this.renderButtons(state);
      state.observer = new win.ResizeObserver(() => this.fitButtons(state));
      for (const element of [lower, start, center, end, play]) {
        state.observer.observe(element, { box: "border-box" });
      }
      state.timer = win.setInterval(() => this.refresh(win, state), 1000);
      this.refresh(win, state);
    } catch (error) {
      this.detachSeek(player);
      console.error("PiP Enhancer could not attach the seek buttons", error);
    }
  }

  renderButtons(state) {
    const doc = state.center.ownerDocument;
    const oldButtons = state.pairs.flat();
    const focused = oldButtons.find(button => button === doc.activeElement);
    state.pairs = this.intervals.map(seconds => {
      const minutes = seconds % 60 === 0;
      const amount = minutes ? seconds / 60 : seconds;
      const unit = minutes ? "minute" : "second";
      const duration = `${amount} ${unit}${amount === 1 ? "" : "s"}`;
      const label = formatSeekLabel(seconds, amount, minutes);
      return [-1, 1].map(direction => {
        const button = doc.createElement("button");
        const side = direction < 0 ? "backward" : "forward";
        const tooltip = `Seek ${side} ${duration}`;
        button.type = "button";
        button.className = `control-item control-button tooltip-over-controls center-tooltip ${SEEK_BUTTON_CLASS}`;
        button.dataset.delta = direction * seconds;
        button.dataset.direction = side;
        button.setAttribute("tooltip", tooltip);
        button.setAttribute("aria-label", tooltip);
        button.disabled = !state.canSeek;
        button.hidden = true;
        button.append(createSeekIcon(doc, side, label));
        return button;
      });
    });
    for (const button of oldButtons) {
      button.remove();
    }
    state.backward.before(...state.pairs.map(([backward]) => backward).reverse());
    state.forward.after(...state.pairs.map(([, forward]) => forward));
    this.fitButtons(state);
    if (focused) {
      const replacement = state.pairs.flat().find(button =>
        button.dataset.delta === focused.dataset.delta && !button.hidden && !button.disabled
      );
      (replacement ?? state.play).focus();
    }
  }

  fitButtons(state) {
    const { win, lower, start, center, end, play } = state;
    const row = lower.getBoundingClientRect();
    const left = start.getBoundingClientRect();
    const right = end.getBoundingClientRect();
    const middle = center.getBoundingClientRect();
    const buttonWidth = play.getBoundingClientRect().width;
    const { columnGap, gridTemplateAreas } = win.getComputedStyle(center);
    const gap = Number.parseFloat(columnGap) || 0;
    const leftEdge = left.width ? Math.max(row.left, left.right + gap) : row.left;
    const rightEdge = right.width ? Math.min(row.right, right.left - gap) : row.right;
    const clearance = Math.min(middle.left - leftEdge, rightEdge - middle.right);
    const stride = buttonWidth + gap;
    // In the native compact layout, the center grid reserves just the play slot.
    const canExpand = buttonWidth > 0 && gridTemplateAreas.includes("seekbackward");

    for (const [index, pair] of state.pairs.entries()) {
      const visible = canExpand && (index + 1) * stride <= clearance;
      for (const button of pair) {
        if (!visible && button === center.ownerDocument.activeElement) {
          play.focus();
        }
        button.hidden = !visible;
        if (visible) {
          button.style.setProperty("--pip-enhancer-offset", `${gap + index * stride}px`);
        }
      }
    }
  }

  setSeekable(state, canSeek) {
    if (state.canSeek !== canSeek) {
      state.canSeek = canSeek;
      for (const button of state.pairs.flat()) {
        button.disabled = !canSeek;
      }
    }
  }

  refresh(win, state) {
    const playerBrowser = win.document?.getElementById("browser");
    const manager = playerBrowser?.getAttribute("messagemanagergroup") === "pip-player" &&
      playerBrowser.browsingContext?.currentWindowGlobal?.getExistingActor("PictureInPicture")
      ? playerBrowser.messageManager
      : null;
    if (manager !== state.manager) {
      this.disconnect(state);
      this.setSeekable(state, false);
      if (manager) {
        // Gecko supports data-URL frame scripts. Only packaged code and a
        // generated channel name go into this URL. No file reads in the child.
        const script = `(${installSeekReceiver.toString()})(${JSON.stringify(state.channel)});`;
        try {
          manager.addMessageListener(state.channel, state.onState);
          state.manager = manager;
          const frameURL = `data:application/javascript,${encodeURIComponent(script)}`;
          manager.loadFrameScript(frameURL, false, true);
        } catch (error) {
          this.disconnect(state);
          console.error("PiP Enhancer could not attach the seek receiver", error);
        }
      }
    }
    this.send(state, "probe");
  }

  send(state, message) {
    try {
      state.manager?.sendAsyncMessage(state.channel, message);
    } catch {
      this.setSeekable(state, false);
    }
  }

  disconnect(state) {
    if (state.manager) {
      this.send(state, "stop");
      try {
        state.manager.removeMessageListener(state.channel, state.onState);
      } catch {
        // The message manager can already be destroyed when the window closes.
      }
      state.manager = null;
    }
  }

  detach(win) {
    const onLoad = this.pendingLoads.get(win);
    if (onLoad) {
      win.removeEventListener("load", onLoad);
      this.pendingLoads.delete(win);
    }
    const player = this.windows.get(win);
    if (!player) {
      return;
    }
    this.windows.delete(win);
    this.updateSpoilerSheet(player, false);
    this.detachSeek(player);
  }

  detachSeek(player) {
    const { win, seek: state } = player;
    if (!state) {
      return;
    }
    player.seek = null;
    if (state.timer !== undefined) {
      win.clearInterval(state.timer);
    }
    state.observer?.disconnect();
    this.disconnect(state);
    state.center.removeEventListener("click", state.onClick);
    for (const button of state.pairs.flat()) {
      button.remove();
    }
    if (!win.closed) {
      try {
        win.windowUtils.removeSheetUsingURIString(this.seekCSS, this.sheetType);
      } catch (error) {
        console.error("PiP Enhancer could not remove the seek stylesheet", error);
      }
    }
  }

  stop() {
    if (!this.watching) {
      return;
    }
    this.watching = false;
    Services.ww.unregisterNotification(this);
    for (const win of this.pendingLoads.keys()) {
      this.detach(win);
    }
    for (const win of this.windows.keys()) {
      this.detach(win);
    }
  }
}

this.pipEnhancer = class extends ExtensionAPI {
  listeners = new Set();

  readPreference(key) {
    try {
      return JSON.parse(Services.prefs.getStringPref(key, "null"));
    } catch (error) {
      console.error("No Spoilers+ could not read its PiP settings", error);
      return null;
    }
  }

  readSettings() {
    const saved = this.readPreference(SETTINGS_PREF);
    const prototype = saved == null ? this.readPreference(PROTOTYPE_SETTINGS_PREF) : null;
    const settings = { ...DEFAULT_SETTINGS };
    if (typeof saved?.masterActive === "boolean") settings.masterActive = saved.masterActive;
    const native = saved?.nativeSpoilerProtection ?? prototype?.spoilerProtection;
    if (typeof native === "boolean") {
      settings.nativeSpoilerProtection = native;
    } else if (saved == null) {
      settings.nativeSpoilerProtection = Services.prefs.getBoolPref(LEGACY_SPOILER_PREF, settings.nativeSpoilerProtection);
    }
    const enhanced = saved?.enhancedSeek ?? prototype?.enhancedSeek;
    if (typeof enhanced === "boolean") settings.enhancedSeek = enhanced;
    const intervals = saved?.seekIntervals ?? prototype?.seekIntervals;
    if (validIntervals(intervals)) settings.seekIntervals = intervals;
    return settings;
  }

  applySettings(settings) {
    // Gecko can uninstall temporary extensions and clear storage.local at shutdown.
    Services.prefs.setStringPref(SETTINGS_PREF, JSON.stringify(settings));
    this.controls ??= new PiPControls(this.extension);
    this.controls.configure({
      spoilerProtection: settings.masterActive && settings.nativeSpoilerProtection,
      enhancedSeek: settings.enhancedSeek,
      seekIntervals: settings.seekIntervals,
    });
    this.settings = settings;
    for (const fire of this.listeners) fire.async(settings);
  }

  getAPI(context) {
    return {
      pipEnhancer: {
        getSettings: async () => {
          if (!this.settings) this.applySettings(this.readSettings());
          return this.settings;
        },
        updateSettings: async changes => {
          if (changes.seekIntervals !== undefined && !validIntervals(changes.seekIntervals)) {
            throw new ExtensionUtils.ExtensionError("Use distinct positive whole-second intervals.");
          }
          const current = this.settings ?? this.readSettings();
          if (!this.settings || Object.entries(changes).some(([key, value]) => current[key] !== value)) {
            this.applySettings({ ...current, ...changes });
          }
        },
        onSettingsChanged: new ExtensionCommon.EventManager({
          context,
          name: "pipEnhancer.onSettingsChanged",
          register: fire => {
            this.listeners.add(fire);
            return () => this.listeners.delete(fire);
          },
        }).api(),
      },
    };
  }

  onShutdown() {
    this.controls?.stop();
  }
};
