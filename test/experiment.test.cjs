const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "../src");
const source = fs.readFileSync(path.join(root, "experiment/parent.js"), "utf8");
const spoilerPref = "extensions.no_spoilers.pip.enabled";
const prototypePref = "extensions.pip_enhancer.settings";
const settingsPref = "extensions.no_spoilers_plus.pip.settings";
const playerURL = "chrome://global/content/pictureinpicture/player.xhtml";
const seekSheet = "moz-extension://test/experiment/player.css";
const spoilerSheet = "moz-extension://test/experiment/spoiler.css";

function nativeVideo(ranges, currentTime = 100, paused = true) {
  const jumps = [];
  const video = { isConnected: true };
  video.seekable = {
    get length() { return ranges.length; },
    start: index => ranges[index][0],
    end: index => ranges[index][1],
  };
  return {
    jumps,
    getWeakVideo: () => video,
    videoWrapper: {
      getCurrentTime: () => currentTime,
      getPaused: () => paused,
      getEnded: () => false,
      setCurrentTime(targetVideo, time, wasPlaying) {
        assert.equal(targetVideo, video);
        jumps.push([time, wasPlaying]);
        currentTime = time;
      },
    },
  };
}

function playerWindow(actor, { url = playerURL, privateWindow = false } = {}) {
  const parentListeners = new Map();
  const childListeners = new Map();
  const windowListeners = new Map();
  const timers = new Map();
  const sheets = new Set();
  const observers = new Map();
  let nextTimer = 0;
  let frameLoads = 0;
  let gridTemplateAreas;
  const doc = {
    documentURI: url,
    readyState: "complete",
    activeElement: null,
    documentElement: { getAttribute: () => "Toolkit:PictureInPicture" },
    createElement(name) {
      const listeners = new Map();
      const attributes = new Map();
      const properties = new Map();
      const element = {
        name, ownerDocument: doc, children: [], className: "", dataset: {}, listeners, attributes,
        classList: { contains: name => element.className.split(" ").includes(name) },
        style: { setProperty: (name, value) => properties.set(name, value), properties },
        addEventListener: (type, callback) => listeners.set(type, callback),
        removeEventListener: (type, callback) => {
          assert.equal(listeners.get(type), callback);
          listeners.delete(type);
        },
        setAttribute: (name, value) => attributes.set(name, value),
        append: (...children) => insert(element, element.children.length, children),
        before: (...children) => insert(element.parentElement, element.parentElement.children.indexOf(element), children),
        after: (...children) => insert(element.parentElement, element.parentElement.children.indexOf(element) + 1, children),
        querySelector: selector => element.children.find(child => child.classList.contains(selector.split(".").at(-1))),
        getBoundingClientRect: () => element.rect,
        focus: () => { doc.activeElement = element; },
        remove: () => {
          const parent = element.parentElement;
          parent.children.splice(parent.children.indexOf(element), 1);
          element.parentElement = null;
          if (doc.activeElement === element) {
            doc.activeElement = null;
          }
        },
      };
      return element;
    },
    createElementNS(namespaceURI, name) {
      return Object.assign(doc.createElement(name), { namespaceURI });
    },
    getElementById: id => ({ browser, seekBackward, playpause, seekForward, audio })[id],
    querySelector: selector => selector === "#controls-bottom > .controls-bottom-lower" ? lower : undefined,
  };
  function insert(parent, index, children) {
    for (const child of children) {
      child.parentElement = parent;
    }
    parent.children.splice(index, 0, ...children);
  }

  function resize({ width = 700, startWidth = 80, endWidth = 112, compact = false } = {}) {
    const rowLeft = 29;
    const middle = rowLeft + width / 2;
    const halfCenterWidth = compact ? 16 : 56;
    const setBounds = (element, left, right) => { element.rect = { left, right, width: right - left }; };
    setBounds(lower, rowLeft, rowLeft + width);
    setBounds(start, rowLeft, rowLeft + startWidth);
    setBounds(center, middle - halfCenterWidth, middle + halfCenterWidth);
    setBounds(end, rowLeft + width - endWidth, rowLeft + width);
    setBounds(playpause, middle - 16, middle + 16);
    gridTemplateAreas = compact ? "\"playpause\"" : "\"seekbackward playpause seekforward\"";
    for (const callback of observers.keys()) {
      callback();
    }
  }

  const manager = {
    addMessageListener: (name, callback) => parentListeners.set(name, callback),
    removeMessageListener(name, callback) {
      assert.equal(parentListeners.get(name), callback);
      parentListeners.delete(name);
    },
    sendAsyncMessage: (name, data) => childListeners.get(name)?.({ data }),
    loadFrameScript(url, delayed, globalScope) {
      assert.equal(delayed, false);
      assert.equal(globalScope, true);
      const prefix = "data:application/javascript,";
      assert.ok(url.startsWith(prefix));
      frameLoads++;
      vm.runInNewContext(decodeURIComponent(url.slice(prefix.length)), {
        content: { windowGlobalChild: { getExistingActor: () => actor } },
        addMessageListener: (name, callback) => childListeners.set(name, callback),
        removeMessageListener(name, callback) {
          assert.equal(childListeners.get(name), callback);
          childListeners.delete(name);
        },
        sendAsyncMessage: (name, data) => parentListeners.get(name)?.({ data }),
      });
    },
  };
  const lower = doc.createElement("div");
  const start = doc.createElement("div");
  const center = doc.createElement("div");
  const end = doc.createElement("div");
  const seekBackward = doc.createElement("button");
  const playpause = doc.createElement("button");
  const seekForward = doc.createElement("button");
  const audio = doc.createElement("button");
  const nativePlayback = [seekBackward, playpause, seekForward];
  for (const [element, className] of [[start, "start-controls"], [center, "center-controls"], [end, "end-controls"]]) {
    element.className = className;
  }
  for (const [button, id] of [[seekBackward, "seekBackward"], [playpause, "playpause"], [seekForward, "seekForward"], [audio, "audio"]]) {
    button.id = id;
    button.className = "control-item control-button";
  }
  lower.append(start, center, end);
  center.append(...nativePlayback);
  end.append(audio);
  resize();
  const browser = {
    getAttribute: () => "pip-player",
    browsingContext: { currentWindowGlobal: { getExistingActor: () => actor } },
    messageManager: manager,
  };
  return {
    document: doc,
    privateWindow,
    windowListeners,
    timers,
    sheets,
    parentListeners,
    childListeners,
    observers,
    resize,
    lower, start, center, end, nativePlayback, audio, playpause,
    getComputedStyle: () => ({ columnGap: "8px", gridTemplateAreas }),
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback;
        observers.set(callback, new Set());
      }
      observe(element) { observers.get(this.callback).add(element); }
      disconnect() { observers.delete(this.callback); }
    },
    get frameLoads() { return frameLoads; },
    get buttons() { return center.children.filter(button => button.classList.contains("pip-enhancer-seek")); },
    get visibleDeltas() { return this.buttons.filter(button => !button.hidden).map(button => button.dataset.delta); },
    click(delta, isTrusted = true, button = 0) {
      const target = typeof delta === "number" ? this.buttons.find(button => button.dataset.delta === delta) : delta;
      center.listeners.get("click")({ target, isTrusted, button });
    },
    addEventListener: (name, callback) => windowListeners.set(name, callback),
    removeEventListener: name => windowListeners.delete(name),
    setInterval(callback) {
      timers.set(++nextTimer, callback);
      return nextTimer;
    },
    clearInterval: id => timers.delete(id),
    windowUtils: {
      loadSheetUsingURIString(uri, type) {
        assert.equal(type, 2);
        assert.equal(sheets.has(uri), false);
        sheets.add(uri);
      },
      removeSheetUsingURIString(uri, type) {
        assert.equal(type, 2);
        assert.equal(sheets.delete(uri), true);
      },
    },
  };
}

function extension(existing = [], privateBrowsingAllowed = false, prefs = new Map()) {
  let observer;
  let nextId = 0;
  const context = {
    console,
    ExtensionAPI: class {
      constructor() {
        this.extension = { getURL: file => `moz-extension://test/${file}`, privateBrowsingAllowed };
      }
    },
    ExtensionUtils: { ExtensionError: Error },
    ExtensionCommon: { EventManager: class {
      constructor({ register }) { this.register = register; }
      api() { return { addListener: listener => this.register({ async: listener }) }; }
    } },
    Ci: { nsIDOMWindowUtils: { AUTHOR_SHEET: 2 } },
    ChromeUtils: {
      importESModule: () => ({ PrivateBrowsingUtils: { isWindowPrivate: win => win.privateWindow } }),
    },
    Services: {
      uuid: { generateUUID: () => ++nextId },
      prefs: {
        getBoolPref: (key, fallback) => prefs.get(key) ?? fallback,
        getStringPref: (key, fallback) => prefs.get(key) ?? fallback,
        setStringPref: (key, value) => prefs.set(key, value),
      },
      ww: {
        registerNotification: value => { observer = value; },
        unregisterNotification: value => {
          assert.equal(observer, value);
          observer = null;
        },
      },
      wm: {
        getEnumerator(type) {
          assert.equal(type, "Toolkit:PictureInPicture");
          return existing;
        },
      },
    },
  };
  vm.runInNewContext(source, context);
  const experiment = new context.pipEnhancer();
  return {
    api: experiment.getAPI().pipEnhancer,
    prefs,
    get observing() { return Boolean(observer); },
    notify: (win, topic) => observer.observe(win, topic),
    shutdown: () => experiment.onShutdown(),
  };
}

async function configureSeek(api, enhancedSeek, seekIntervals) {
  await api.updateSettings({ masterActive: false, enhancedSeek, seekIntervals });
}

test("the API matches the Experiment schema", () => {
  const [definition] = require(path.join(root, "experiment/schema.json"));
  const schemaNames = [...definition.functions, ...definition.events].map(member => member.name);
  assert.deepEqual(Object.keys(extension().api), schemaNames);
});

test("startup defaults protect the native timeline and add seek buttons to an existing player", async () => {
  const win = playerWindow(nativeVideo([[0, 1000]]));
  const { api, prefs, shutdown } = extension([win]);
  await api.getSettings();
  assert.deepEqual(JSON.parse(prefs.get(settingsPref)), {
    masterActive: true, nativeSpoilerProtection: true, enhancedSeek: true, seekIntervals: [15, 30, 60],
  });
  assert.deepEqual(win.visibleDeltas, [-60, -30, -15, 15, 30, 60]);
  assert.deepEqual([...win.sheets], [spoilerSheet, seekSheet]);
  shutdown();
});

test("startup imports prototype settings once and preserves the combined settings across reloads", async () => {
  const win = playerWindow(nativeVideo([[0, 1000]]));
  const { api, prefs, shutdown } = extension([win]);
  const prototype = { spoilerProtection: false, enhancedSeek: false, seekIntervals: [900, 300, 600] };
  prefs.set(prototypePref, JSON.stringify(prototype));
  prefs.set(spoilerPref, true);
  await api.getSettings();
  assert.deepEqual(JSON.parse(prefs.get(settingsPref)), {
    masterActive: true, nativeSpoilerProtection: false, enhancedSeek: false, seekIntervals: [900, 300, 600],
  });
  assert.deepEqual([...win.sheets], []);
  await api.updateSettings({ masterActive: false, nativeSpoilerProtection: true });
  await api.updateSettings({ enhancedSeek: true, seekIntervals: [900, 300, 120] });
  const current = { masterActive: false, nativeSpoilerProtection: true, enhancedSeek: true, seekIntervals: [900, 300, 120] };
  assert.deepEqual(JSON.parse(JSON.stringify(await api.getSettings())), current);
  assert.deepEqual(JSON.parse(prefs.get(prototypePref)), prototype);
  assert.equal(prefs.get(spoilerPref), true);
  shutdown();
  assertClean(win);

  const reloaded = extension([win], false, prefs);
  await reloaded.api.getSettings();
  assert.deepEqual(JSON.parse(prefs.get(settingsPref)), current);
  assert.deepEqual([...win.sheets], [seekSheet]);
  assert.deepEqual(win.visibleDeltas, [-900, -300, -120, 120, 300, 900]);
  reloaded.shutdown();
  assertClean(win);
});

test("falls back to the older spoiler preference when no prototype settings are available", async () => {
  const { api, prefs, shutdown } = extension();
  prefs.set(spoilerPref, false);
  assert.equal((await api.getSettings()).nativeSpoilerProtection, false);
  shutdown();
});

test("publishes updated settings and keeps the last valid intervals on input errors", async () => {
  const { api, shutdown } = extension();
  const changes = [];
  await api.getSettings();
  api.onSettingsChanged.addListener(settings => changes.push(settings));
  await assert.rejects(api.updateSettings({ seekIntervals: [25, 25] }), /distinct positive/);
  await api.updateSettings({ seekIntervals: [25] });
  assert.equal(changes.length, 1);
  assert.deepEqual([...changes[0].seekIntervals], [25]);
  shutdown();
});

test("spoiler CSS targets the native timeline and timestamp and stays independent of seeking", async () => {
  const css = fs.readFileSync(path.join(root, "experiment/spoiler.css"), "utf8");
  assert.match(css.trim(), /^#controls #scrubber,\s+#controls #timestamp\s*\{\s*display:\s*none !important;\s*\}$/);

  const win = playerWindow(nativeVideo([[0, 1000]]));
  const ext = extension([win]);
  const { api, shutdown } = ext;
  await api.updateSettings({ masterActive: false });
  const buttons = win.buttons;
  await api.updateSettings({ masterActive: true });
  assert.deepEqual([...win.sheets], [seekSheet, spoilerSheet]);
  assert.deepEqual(win.buttons, buttons);
  await api.updateSettings({ nativeSpoilerProtection: false });
  assert.deepEqual([...win.sheets], [seekSheet]);
  await api.updateSettings({ nativeSpoilerProtection: true });
  assert.deepEqual([...win.sheets], [seekSheet, spoilerSheet]);
  await api.updateSettings({ masterActive: false });
  assert.deepEqual([...win.sheets], [seekSheet]);
  assert.deepEqual(win.buttons, buttons);
  await api.updateSettings({ masterActive: true, enhancedSeek: false });
  assert.deepEqual([...win.sheets], [spoilerSheet]);
  assert.deepEqual(win.buttons, []);
  assert.equal(win.timers.size, 0);
  assert.equal(win.observers.size, 0);
  assert.equal(ext.observing, true);
  await api.updateSettings({ masterActive: false });
  assert.equal(ext.observing, false);
  assertClean(win);
  shutdown();
});

test("existing windows seek by configured deltas and clamp to the available range", async () => {
  const video = nativeVideo([[0, 360]], 100, false);
  const win = playerWindow(video);
  const { api, shutdown } = extension([win]);
  await configureSeek(api, true, [15, 60, 300]);
  assert.deepEqual(win.visibleDeltas, [-300, -60, -15, 15, 60, 300]);
  win.click(15, false);
  win.click(15, true, 1);
  win.click(win.nativePlayback[0]);
  win.click(win.playpause);
  win.click(win.nativePlayback[2]);
  win.click(15);
  win.click(-60);
  win.click(300);
  win.click(15);
  win.click(-300);
  win.click(-300);
  assert.deepEqual(video.jumps, [[115, true], [55, true], [355, true], [360, true], [60, true], [0, true]]);
  await configureSeek(api, true, [12]);
  assert.deepEqual(win.buttons.map(button => button.dataset.delta), [-12, 12]);
  win.click(12);
  assert.deepEqual(video.jumps.at(-1), [12, true]);
  assert.equal(win.frameLoads, 1);
  await assert.rejects(configureSeek(api, true, [12, 12]), /distinct positive/);
  shutdown();
});

test("minute pairs flank the original controls in DOM and keyboard order", async () => {
  const video = nativeVideo([[0, 2400]], 1000);
  const win = playerWindow(video);
  const { api, shutdown } = extension([win]);
  const intervals = [900, 300, 600];
  await configureSeek(api, true, intervals);
  assert.deepEqual(intervals, [900, 300, 600]);
  assert.deepEqual(win.center.children.map(button => button.id ?? button.dataset.delta), [
    -900, -600, -300, "seekBackward", "playpause", "seekForward", 300, 600, 900,
  ]);
  assert.deepEqual(win.buttons.map(button => button.children[0].children[1].textContent), [
    "15m", "10m", "5m", "5m", "10m", "15m",
  ]);
  assert.equal(win.buttons[0].attributes.get("tooltip"), "Seek backward 15 minutes");
  assert.equal(win.buttons[5].attributes.get("aria-label"), "Seek forward 15 minutes");
  assert.deepEqual(win.buttons.map(button => button.style.properties.get("--pip-enhancer-offset")), [
    "88px", "48px", "8px", "8px", "48px", "88px",
  ]);
  win.click(-900);
  win.click(900);
  assert.deepEqual(video.jumps, [[100, false], [1000, false]]);

  win.buttons[5].focus();
  await configureSeek(api, true, [15, 900]);
  assert.equal(win.document.activeElement.dataset.delta, 900);
  await configureSeek(api, true, [15, 60]);
  assert.equal(win.document.activeElement, win.playpause);
  assert.equal(win.frameLoads, 1);
  assert.equal(win.observers.size, 1);
  shutdown();
  assertClean(win);
});

test("seek icons use separate native directions and center a single fitted label", async () => {
  const win = playerWindow(nativeVideo([[0, 1200]]));
  const { api, shutdown } = extension([win]);
  await configureSeek(api, true, [5, 61]);
  for (const button of win.buttons) {
    const [icon] = button.children;
    const [shape, text] = icon.children;
    const forward = button.dataset.delta > 0;
    assert.equal(icon.namespaceURI, "http://www.w3.org/2000/svg");
    assert.equal(icon.attributes.get("aria-hidden"), "true");
    assert.equal(icon.attributes.get("viewBox"), "0 0 28 28");
    assert.equal(icon.attributes.get("width"), "28");
    assert.equal(icon.attributes.get("height"), "28");
    if (forward) {
      assert.equal(shape.attributes.get("viewBox"), "6 6 16 16");
      assert.equal(shape.attributes.get("overflow"), "hidden");
    }
    const arrow = forward ? shape.children[0] : shape;
    assert.match(arrow.attributes.get("d"), forward ? /^M19\.804.*V6\.5.*-1\.251/ : /^M9\.196.*V6\.5.*l1\.251/);
    assert.equal(text.attributes.get("x"), "14.5");
    assert.equal(text.attributes.get("y"), "17");
    assert.equal(text.attributes.get("text-anchor"), "middle");
    assert.equal(text.textContent, String(Math.abs(button.dataset.delta)));
    assert.equal(text.attributes.get("textLength"), text.textContent === "5" ? undefined : "10");
  }
  shutdown();
});

test("long intervals have compact icon labels and retain exact duration and seek values", async () => {
  const win = playerWindow(nativeVideo([[0, 1200]]));
  const { api, shutdown } = extension([win]);
  for (const [seconds, label, duration] of [
    [60, "1m", "1 minute"],
    [6000, "100m", "100 minutes"],
    [9999, "9999", "9999 seconds"],
    [10_001, "167m", "10001 seconds"],
    [60_000, "17h", "1000 minutes"],
    [Number.MAX_SAFE_INTEGER, "290My", `${Number.MAX_SAFE_INTEGER} seconds`],
  ]) {
    await configureSeek(api, true, [seconds]);
    assert.deepEqual(win.visibleDeltas, [-seconds, seconds]);
    for (const button of win.buttons) {
      const text = button.children[0].children[1];
      const exact = `Seek ${button.dataset.direction} ${duration}`;
      assert.equal(text.textContent, label);
      assert.equal(text.attributes.get("textLength"), "10");
      assert.equal(text.attributes.get("lengthAdjust"), "spacingAndGlyphs");
      assert.equal(button.attributes.get("tooltip"), exact);
      assert.equal(button.attributes.get("aria-label"), exact);
    }
  }
  shutdown();
});

test("fit follows the tighter side, hides longest pairs together, and tracks native layout changes", async () => {
  const win = playerWindow(nativeVideo([[0, 1000]]));
  const { api, shutdown } = extension([win]);
  await configureSeek(api, true, [30, 60, 15]);
  assert.deepEqual(win.visibleDeltas, [-60, -30, -15, 15, 30, 60]);
  win.buttons[0].focus();
  win.resize({ width: 540 });
  assert.deepEqual(win.visibleDeltas, [-30, -15, 15, 30]);
  assert.equal(win.document.activeElement, win.playpause);
  win.resize({ width: 450 });
  assert.deepEqual(win.visibleDeltas, [-15, 15]);
  win.resize({ width: 410 });
  assert.deepEqual(win.visibleDeltas, []);
  win.resize({ width: 410, endWidth: 40 });
  assert.deepEqual(win.visibleDeltas, [-15, 15]);
  win.resize({ width: 410, startWidth: 112, endWidth: 40 });
  assert.deepEqual(win.visibleDeltas, []);
  win.resize({ compact: true });
  assert.deepEqual(win.visibleDeltas, []);
  win.resize();
  assert.deepEqual(win.visibleDeltas, [-60, -30, -15, 15, 30, 60]);
  assert.deepEqual(win.end.children, [win.audio]);
  shutdown();
  assertClean(win);
});

test("no-range streams stay disabled, DVR becomes usable and seeks in the requested direction across gaps", async () => {
  const ranges = [];
  const video = nativeVideo(ranges, 105);
  const win = playerWindow(video);
  const { api, shutdown } = extension([win]);
  await configureSeek(api, true, [15, 60, 300]);
  assert.ok(win.buttons.every(button => button.disabled));
  win.click(15);
  assert.deepEqual(video.jumps, []);

  ranges.push([100, 110], [130, 200]);
  [...win.timers.values()][0]();
  assert.ok(win.buttons.every(button => !button.disabled));
  win.click(15);
  win.click(-15);
  assert.deepEqual(video.jumps, [[130, false], [110, false]]);

  ranges.length = 0;
  win.click(15);
  assert.ok(win.buttons.every(button => button.disabled));
  assert.equal(video.jumps.length, 2);
  shutdown();
});

test("new PiP windows attach after load and detach on close, disable, and unload", async () => {
  const win = playerWindow(nativeVideo([[0, 1000]]));
  const later = playerWindow(nativeVideo([[0, 1000]]));
  const pending = playerWindow(null);
  const other = playerWindow(null, { url: "about:blank" });
  later.document.readyState = "loading";
  pending.document.readyState = "loading";
  const ext = extension([win, other]);
  await configureSeek(ext.api, true, [15]);
  ext.notify(later, "domwindowopened");
  ext.notify(pending, "domwindowopened");
  assert.equal(later.buttons.length, 0);
  assert.equal(other.buttons.length, 0);
  const loaded = later.windowListeners.get("load");
  later.windowListeners.delete("load");
  later.document.readyState = "complete";
  loaded();
  assert.equal(later.buttons.length, 2);
  ext.notify(later, "domwindowopened");
  assert.equal(later.buttons.length, 2);
  ext.notify(later, "domwindowclosed");
  assertClean(later);
  await configureSeek(ext.api, false, [15]);
  assert.equal(ext.observing, false);
  assert.equal(pending.windowListeners.size, 0);
  assertClean(win);
  await configureSeek(ext.api, true, [15]);
  assert.equal(win.frameLoads, 2);
  ext.shutdown();
  assertClean(win);
  const reloaded = extension([win]);
  await configureSeek(reloaded.api, true, [15, 30, 60]);
  assert.equal(win.buttons.length, 6);
  assert.equal(win.frameLoads, 3);
  reloaded.shutdown();
  assertClean(win);
});

test("spoiler protection follows new windows and is cleaned up on window close and shutdown", async () => {
  const win = playerWindow(null);
  const later = playerWindow(null);
  const pending = playerWindow(null);
  const other = playerWindow(null, { url: "about:blank" });
  win.document.querySelector = () => null;
  later.document.readyState = pending.document.readyState = "loading";
  const ext = extension([win]);
  await ext.api.updateSettings({ enhancedSeek: false });
  await ext.api.updateSettings({ masterActive: true });
  assert.deepEqual([...win.sheets], [spoilerSheet]);
  ext.notify(later, "domwindowopened");
  ext.notify(pending, "domwindowopened");
  ext.notify(other, "domwindowopened");
  assert.equal(later.sheets.size, 0);
  for (const opened of [later, other]) {
    const loaded = opened.windowListeners.get("load");
    opened.windowListeners.delete("load");
    opened.document.readyState = "complete";
    loaded();
  }
  assert.deepEqual([...later.sheets], [spoilerSheet]);
  assert.equal(other.sheets.size, 0);
  ext.notify(later, "domwindowopened");
  ext.notify(later, "domwindowclosed");
  assertClean(later);
  ext.shutdown();
  assert.equal(ext.observing, false);
  assertClean(win);
  assertClean(pending);
});

function assertClean(win) {
  assert.deepEqual(win.lower.children, [win.start, win.center, win.end]);
  assert.deepEqual(win.center.children, win.nativePlayback);
  assert.deepEqual(win.end.children, [win.audio]);
  for (const native of [...win.nativePlayback, win.audio]) {
    assert.equal(native.className, "control-item control-button");
    assert.equal(native.hidden, undefined);
    assert.equal(native.disabled, undefined);
    assert.equal(native.attributes.size, 0);
    assert.equal(native.style.properties.size, 0);
  }
  for (const resources of [
    win.sheets, win.timers, win.parentListeners, win.childListeners, win.observers, win.center.listeners, win.windowListeners,
  ]) {
    assert.equal(resources.size, 0);
  }
}

test("private windows follow the extension's private browsing permission", async () => {
  const win = playerWindow(nativeVideo([[0, 1000]]), { privateWindow: true });
  const denied = extension([win]);
  await configureSeek(denied.api, true, [15]);
  await denied.api.updateSettings({ masterActive: true });
  assert.equal(win.sheets.size, 0);
  assert.equal(win.buttons.length, 0);
  denied.shutdown();
  const allowed = extension([win], true);
  await configureSeek(allowed.api, true, [15]);
  await allowed.api.updateSettings({ masterActive: true });
  assert.deepEqual([...win.sheets], [seekSheet, spoilerSheet]);
  assert.equal(win.buttons.length, 2);
  allowed.shutdown();
  assertClean(win);
});
