# No Spoilers+

No Spoilers+ builds on [No Spoilers by 0skater0](https://github.com/0skater0/no-spoiler), which hides spoilers and provides in-page jump controls on YouTube, Twitch and Kick. No Spoilers+ adds configurable seek buttons and optional timeline and timestamp hiding to native Picture-in-Picture (PiP) on compatible Firefox and Zen builds. It also improves YouTube chat collapse and hover-preview spoiler protection. The Chrome build supports the website features.

## Installation

Download the packages and SHA-256 checksums from the [v1.3.0 GitHub release](https://github.com/sdeav/no_spoilers_plus/releases/tag/v1.3.0). To build locally, use a Node.js version supported by `package.json`, then run `npm ci` and `npm run package`. The files are written to `dist/`.

### Permanent installation in Zen

**The safest route is a Mozilla-privileged-signed XPI.** With that signature, keep the browser’s default security preferences and install the file from `about:addons` → **Extensions** → gear menu → **Install Add-on From File…**. Mozilla uses a dedicated signing pipeline for privileged Experiments. Ordinary listed and unlisted AMO signing are unavailable for this build. The packaged `no-spoilers-plus-1.3.0-unsigned.xpi` is unsigned, so permanent installation with default security settings is blocked. [Mozilla Experiment and signing documentation](https://source.firefox.dev/docs/toolkit/components/extensions/webextensions/basics.html#adding-experimental-apis-in-privileged-extensions) · [Install an XPI from a file](https://support.mozilla.org/en-US/kb/find-and-install-add-ons-add-features-to-firefox)

**Permanent unsigned installation was verified on macOS with Zen 1.25.1b.** Both preferences below affect the entire profile. Only install an unsigned XPI from a source you trust. [Zen 1.25.1b release](https://github.com/zen-browser/desktop/releases/tag/1.25.1b) · [Gecko preference gates](https://searchfox.org/firefox-main/source/toolkit/mozapps/extensions/internal/AddonSettings.sys.mjs)

| Preference in `about:config` | Required for the unsigned XPI | Security effect |
|---|---|---|
| `xpinstall.signatures.required` | `false` | Allows unsigned extensions in the profile. The effect applies to other extensions as well. |
| `extensions.experiments.enabled` | `true` | Allows eligible extensions to supply browser-privileged code through Experiments. The effect applies to other extensions as well. |

1. If you choose local unsigned installation, use a dedicated Zen profile and set only the two preferences above in that profile. Keep both values while using this unsigned build. To keep signature enforcement enabled, use the temporary option below while privileged signing is unavailable.
2. If the temporary build is loaded in that profile, record any site choices you want to keep and remove it first. Gecko can clear website storage when the temporary extension is removed. The master switch and PiP settings have a separate backup in the same profile. If you switch profiles, record and reapply your PiP settings too.
3. Check the downloaded XPI with `shasum -a 256 no-spoilers-plus-1.3.0-unsigned.xpi` and compare the result with the release checksum. In `about:addons` → **Extensions**, open the gear menu, choose **Install Add-on From File…**, select the XPI and confirm installation.
4. Grant the sites you use in the popup, set a site option and a PiP interval, then check after a browser restart that the extension is still listed, the settings persist and the popup still shows **Enhanced PiP controls**.

### Temporary Firefox or Zen installation

Use Gecko 156 or later with Experiment support. On Zen 1.25.1b, `extensions.experiments.enabled=true` permits temporary loading with signature enforcement still enabled. Firefox Developer Edition and Nightly also support temporary Experiments. In `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and select `no-spoiler-firefox-1.3.0.zip` or the locally built `dist/firefox/manifest.json`. Use **Reload** for rebuilt files. Load it again after each browser restart. Standard Firefox release builds require privileged signing for native PiP support. [Mozilla Experiment documentation](https://source.firefox.dev/docs/toolkit/components/extensions/webextensions/basics.html#adding-experimental-apis-in-privileged-extensions) · [Temporary installation](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

### Chrome installation

Use Chrome 120 or later. Unpack `no-spoiler-chrome-1.3.0.zip` to a fixed folder, or use `dist/chrome` when building locally. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. The Chrome build provides the website features. [Chrome unpacked installation](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## Settings

The toolbar popup has the master **Spoiler protection** switch, a switch for each site, the independent **Enhanced PiP controls** switch, the saved seek intervals and **All settings**. Activating a site switch for the first time requests access to that site. The red `!` badge indicates that no website grants are available. PiP controls can work without website grants.

### Spoiler protection

Master protection starts on and controls which enabled sites apply protection. **Hide the native PiP timeline and timestamp** is on by default and follows the master switch across all eligible native PiP windows. The default shortcut is `Ctrl+Alt+U` in Firefox and Zen (`Command+Alt+U` on macOS) and `Alt+Shift+U` in Chrome (`Command+Shift+U` on macOS). Change it in **All settings** on Firefox or Zen, or in `chrome://extensions/shortcuts` on Chrome.

On YouTube, either thumbnail spoiler setting hides the timeline, timestamps and standalone countdown in hover previews while the video keeps playing. Turning both thumbnail settings off leaves the previews under the player time and progress settings.

YouTube’s automatic chat collapse closes chat on live streams and replays when native controls are available. It reclaims space in recognized watch layouts and leaves space for other visible sidebar panels.

| Option | Default |
|---|---|
| **YouTube** | |
| Hide current time in the player | on |
| Hide duration in the player | on |
| Hide progress bar and chapter title | on |
| Hide end screen and end cards | on |
| Turn off autoplay (switched back on when protection is turned off) | on |
| Start live streams from the beginning (as far back as YouTube allows, often the last 12 hours) | off |
| Jump buttons in the player bar, next to play (sizes selectable, default 5 and 10 min) | off |
| Jump buttons in the middle of the video (on hover, sizes selectable, default 1, 5 and 10 min) | off |
| Hide comments | on |
| Hide description and chapter list | on |
| Hide recommendations next to the video | on |
| Automatically collapse live chat and chat replay | on |
| Hide durations on thumbnails (home, search, recommendations) | on |
| Hide watch progress bars on thumbnails | on |
| Hide video titles (watch page, player, thumbnails, browser tab) | off |
| Hide the full title on hover (tooltip) | off |
| **Twitch** | |
| Hide current time in the player | on |
| Hide duration in the player | on |
| Hide seek bar | on |
| Hide seek bar hover preview | on |
| Hide recommendations at the end of a video | on |
| Jump buttons in the player bar on videos, next to play (sizes selectable, default 5 and 10 min) | off |
| Jump buttons in the middle of videos (on hover, sizes selectable, default 1, 5 and 10 min) | off |
| Collapse chat replay on videos (Twitch's own collapse button) | on |
| Collapse chat on live streams | off |
| Blur video and clip thumbnails | on |
| Blur live stream thumbnails | off |
| Hide video and clip lengths | on |
| Hide watch progress bars on videos | on |
| Disable video previews on hover | on |
| Hide category (on cards) | off |
| Hide tags (on cards) | off |
| Hide streamer avatar (on cards) | off |
| Hide streamer name (on cards) | off |
| Hide titles of streams, videos and clips | off |
| Hide the full title on hover (tooltip) | off |
| Hide featured carousel on the home page | off |
| Hide recommended channels in the sidebar | off |
| Hide recommended categories in the sidebar | off |
| Hide stream uptime | on |
| Hide stream time and distance to live in the player | on |
| Start live streams from the beginning (needs Twitch Turbo or a channel subscription) | off |
| **Kick** | |
| Hide current time in the player | on |
| Hide duration in the player | on |
| Hide seek bar | on |
| Hide seek bar hover preview | on |
| Jump buttons in the player bar on videos, next to play (sizes selectable, default 5 and 10 min) | off |
| Jump buttons in the middle of videos (on hover, sizes selectable, default 1, 5 and 10 min) | off |
| Collapse chat replay on videos (Kick's own collapse button) | on |
| Blur video and clip thumbnails | on |
| Blur live stream thumbnails | off |
| Hide video and clip lengths | on |
| Disable clip previews on hover | on |
| Hide category (on cards) | off |
| Hide tags (on cards) | off |
| Hide streamer avatar (on cards) | off |
| Hide streamer name (on cards) | off |
| Hide titles of streams, videos and clips | off |
| Hide the full title on hover (tooltip) | off |
| Hide featured carousel on the home page | off |
| Hide recommended channels in the sidebar | off |
| Hide stream uptime in the player | on |
| Start live streams from the beginning (Kick lets everyone rewind a running stream) | off |

### Enhanced PiP controls

Enhanced seeking starts on and works independently of master spoiler protection. Enter one to three distinct positive whole-second intervals and select **Save intervals**. The defaults are 15, 30 and 60 seconds. Changes apply to open PiP windows.

The custom buttons use Zen’s native-style seek arrows. Enhancement enlarges both native and custom seek buttons by 30%. The longest pair disappears first as the window narrows and pairs return shortest first. The browser’s compact player layout shows native controls. Tooltips and accessible names give the exact interval even when a longer label is rounded to fit the icon. On media without a seekable range, the custom controls are disabled. DVR streams can seek within their reported ranges.

## Migration and persistence

- No Spoilers+ has its own extension ID. The original No Spoilers site settings, shortcut customizations and host grants are isolated by that ID. Reapply your choices in **All settings** and grant the sites you use. The original site keys and defaults are retained, including `youtube.hideChat`. The upstream storage migration still handles older keys when they are already present in this extension’s own storage.
- On first use in the same Gecko profile, the integration copies available prototype values from `extensions.pip_enhancer.settings`. Its spoiler switch becomes the subordinate native PiP setting. The legacy Boolean `extensions.no_spoilers.pip.enabled` is the fallback when a saved prototype spoiler value is unavailable. Seek values stored solely in the old extension’s private storage must be entered manually.
- Permanent Gecko installs use the stable ID `no-spoilers-plus@local.invalid`. Website settings use WebExtension storage. Local state and site grants carry forward with in-place updates under the same ID and profile. The master switch and native PiP options also use the profile preference `extensions.no_spoilers_plus.pip.settings`. Temporary removal or restart may clear website settings. [Mozilla extension storage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage) · [Mozilla restart testing](https://extensionworkshop.com/documentation/develop/testing-persistent-and-restart-features/)

## Updates and removal

- **Zen and Firefox updates.** Install the newer trusted XPI using **Install Add-on From File…** over the existing permanent installation. Keep the same Gecko ID and profile. These packages have no automatic update feed. Reload already open site tabs after updating.
- **Chrome updates.** Replace the contents of the same unpacked folder with the new build, then choose **Reload** under `chrome://extensions`. Keeping that folder path preserves the local unpacked extension identity. Reload open site tabs after updating.
- **Removal.** Turn off **Spoiler protection** first so open sites can restore their layout and autoplay or chat settings. Remove the extension from `about:addons` or `chrome://extensions`, then reload affected pages. Native PiP returns to browser controls. Gecko keeps the separate PiP settings preference after uninstall. Reset `extensions.no_spoilers_plus.pip.settings` in `about:config` if you also want to clear that backup. If you opted into unsigned Experiments for this extension, reset both security preferences to the Zen defaults when you finish using it.

## Troubleshooting

- **Zen rejects the XPI.** Confirm the SHA-256 against the package source and check the exact Zen version. The unsigned package requires the two preferences above on Zen 1.25.1b. If your browser or policy requires signing, use a privileged-signed build or temporary loading where supported.
- **The PiP controls are missing.** Look for **Enhanced PiP controls** in the popup. If the row is missing on Gecko, verify Experiment access. If the row is present, widen native PiP and test a seekable video. Check whether another add-on or legacy `userChrome.css` manages the native PiP window. Browser updates can change the internal PiP player.
- **A website is unaffected.** Check the site’s grant, the master and site switches, and the option in **All settings**. Refresh the page after updating or switching builds. If YouTube chat is also managed by Improve YouTube, check that only the intended chat behavior is enabled.

## Security and compatibility

The native PiP Experiment runs with browser chrome privileges. It attaches bundled CSS to native PiP windows and uses Gecko’s PiP actor and message manager to seek the originating media. It honors the browser’s private-window permission. No Spoilers+ makes no network requests, loads no remote code and collects no telemetry. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md). [Gecko PiP player source](https://searchfox.org/firefox-main/source/toolkit/components/pictureinpicture/content/player.js)

## Verification

Run `npm test` for DOM, build and mocked Gecko tests. Use `unzip -t` to check each archive. `npm run lint` checks ordinary AMO eligibility and reports `MANIFEST_FIELD_PRIVILEGED` on `experiment_apis` for this build.

When ready for manual checks on an already configured setup:

1. Grant site access as needed. On YouTube, Twitch and Kick, check player spoiler settings, website jump controls, per-site switches, the master switch and the keyboard shortcut. Confirm changes apply to open tabs.
2. On YouTube, open a live stream and a chat replay in normal and theater modes. Navigate between them without reloading. Check that the sidebar collapses when chat becomes available and other panels remain usable. Turn protection off and check that chat visibility and player sizing return to the site layout.
3. Open a seekable recording in native PiP. Widen the window and check the default seek pairs, arrow styling and size, the flanking order around play/pause, keyboard activation, and the unchanged playback and volume controls. Test forward and backward with playback paused and running, then narrow and widen the window to verify paired hiding and restoration.
4. Keep PiP open while toggling master protection, the subordinate PiP timeline setting and enhanced controls. Check that seeking still works with master protection off. Save `300`, `600` and `900` and verify the immediate `5m`, `10m` and `15m` labels and exact tooltips. Check range limits and a non-seekable source using [the local media fixture](test/manual-media.html).
5. Reload with PiP open and check that a single set of controls appears with the saved settings. Remove the extension and check that PiP returns to the native buttons and visibility rules. Load it again to verify persistence. If relevant, also verify the browser’s private-window permission.

## Attribution

The upstream source is [No Spoilers, revision `9ce0a7d`](https://github.com/0skater0/no-spoiler/tree/9ce0a7d937fcf44ba2749211a1d67469e8f5277d), copyright © 2023 0skater0 under the [MIT license](LICENSE). The integrated PiP Enhancer includes seek arrow paths from Zen. The [Experiment source file](src/experiment/parent.js) containing those paths is available under the [Mozilla Public License 2.0](src/experiment/MPL-2.0.txt). The Gecko packages include the source file and license text. The Inter font used by the store tooling is distributed under the [SIL Open Font License](scripts/store/fonts/OFL.txt).
