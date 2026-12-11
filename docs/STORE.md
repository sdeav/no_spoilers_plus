# Distribution

Build the release archives locally.

```bash
npm ci
npm run package
```

The build writes `dist/no-spoilers-plus-<version>-unsigned.xpi` and `dist/no-spoiler-firefox-<version>.zip` with identical contents, plus `dist/no-spoiler-chrome-<version>.zip`. The Gecko build includes the PiP Experiment and uses the ID `no-spoilers-plus@local.invalid`. See the [README](../README.md#installation) for installation and updates.

## Firefox and Zen

The full Gecko build needs Mozilla-privileged signing for permanent installation with default browser security settings. AMO’s regular listed and unlisted channels cannot sign it. The privileged lint mode also expects the `mozillaAddons` permission for privileged manifest fields. The local package leaves that additional permission out. The [Mozilla signing documentation](https://source.firefox.dev/docs/toolkit/components/extensions/webextensions/basics.html#adding-experimental-apis-in-privileged-extensions) describes the separate pipeline. The existing AMO listing is for upstream No Spoilers and uses a different ID.

## Chrome Web Store

Use a listing you control for No Spoilers+. The [upstream Chrome Web Store item](https://chromewebstore.google.com/detail/hmklilohlfdjlhpmdlidpfklabdopahk) belongs to the original No Spoilers release channel.

1. Create a new item in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and upload `no-spoiler-chrome-<version>.zip`.
2. Fill in the listing and use a privacy policy URL you control. [PRIVACY.md](../PRIVACY.md) describes the shipped extension.
3. Add screenshots of the released UI and use the package’s `icons/on-128.png` for the icon. Existing assets are listed under [Graphics](#graphics).
4. For subsequent updates, use the same listing and a higher manifest version.

### Optional upload script

`scripts/publish-chrome.mjs` uploads to an existing Chrome Web Store item and submits it for review. Use the credentials and item ID for your own listing. The package build is local and independent of this script.

The item has to exist first: create it once by hand (see above). Then:

1. In the developer dashboard, note the **item ID** of the extension and
   your **publisher ID** (shown in the dashboard URL).
2. In the [Google Cloud console](https://console.cloud.google.com/), create a
   project, enable the *Chrome Web Store API* and configure the OAuth consent
   screen (*Google Auth Platform*, audience *External*). Under *Branding*, fill
   in the support email, the home page (the repository URL), the privacy
   policy (`PRIVACY.md` on GitHub) and `github.com` as authorised domain, and
   leave the logo empty (a logo requires Google's verification). Then
   **publish** the app to production under *Audience*: in testing mode Google
   blocks the sign-in for anyone not listed as test user, and the refresh
   token expires after seven days.
3. Create an OAuth client ID (type *Web application*, authorised redirect URI
   `https://developers.google.com/oauthplayground`).
4. In the [OAuth Playground](https://developers.google.com/oauthplayground):
   gear icon → *Use your own OAuth credentials* (client ID and secret from
   step 3), scope `https://www.googleapis.com/auth/chromewebstore`,
   *Authorize APIs* (sign in with the account that owns the developer
   dashboard; on "Google hasn't verified this app" choose *Advanced* → *Go to
   …*), *Exchange authorization code for tokens*, copy the refresh token. If
   the exchange answers `internal_failure`, the new client is not active yet:
   wait a few minutes and authorize again, a code works only once.
5. Secrets: `CWS_EXTENSION_ID`, `CWS_PUBLISHER_ID`, `CWS_CLIENT_ID`,
   `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`.

## Texts

### Name

```
No Spoilers+
```

### Summary

```
Hide spoilers on YouTube, Twitch and Kick: video time, progress bars, durations, chat, titles and recommendations. Choose what you want to see, and jump through videos without seeing where you are.
```

### Description, Chrome (plain text, no Markdown)

```
Watch sports, esports and long streams without knowing how they end.

No Spoilers+ lets you choose which spoiler-prone elements to hide. Everything is switched per site in the toolbar popup and takes effect immediately, without reloading the page.

YOUTUBE
• Current time, duration and progress bar in the player
• Durations and watch progress on thumbnails
• Comments, description and chapters, recommendations, live chat
• End screen and end cards, autoplay
• Optional: video titles, including the browser tab

TWITCH
• Time and seek bar in the player, seek preview
• Lengths of videos and clips, watch progress, blurred thumbnails
• Chat on videos and live streams (collapsed with Twitch's own button)
• End-of-video recommendations, stream uptime
• Optional: titles, category, tags, streamer avatar and name, home page carousel, sidebar recommendations

KICK
• Time, seek bar and seek preview in the player, stream uptime
• Lengths of videos and clips, blurred thumbnails, clip previews on hover
• Chat replay on videos (collapsed with Kick's own button)
• Optional: start live streams from the beginning, titles, category, tags, streamer avatar and name, home page carousel, sidebar recommendations

JUMP BUTTONS
Jump back and forward without seeing where you are: buttons next to play and in the middle of the video. You choose the jump sizes.

GOOD TO KNOW
• The whole protection switches on and off with one click on the icon or with Alt+Shift+U.
• You choose the sites: the extension runs only on the sites you allowed (YouTube, Twitch, Kick).
• No data collection, no network requests.
• Based on No Spoilers by 0skater0.
```

### Single purpose (Chrome)

```
Hides spoiler-prone page elements (video time, progress bars, durations, chat, titles, recommendations) on video sites and adds jump buttons to their players.
```

### Permission justifications (Chrome)

- `storage`:
  ```
  Stores the user's settings and the on/off state.
  ```
- `scripting`:
  ```
  Registers the content script of a site (YouTube, Twitch, Kick) after the user granted the optional access to it, and applies the extension to tabs that were already open.
  ```
- Host permissions:
  ```
  The extension requests no host permissions at install time. Access to *://*.youtube.com/*, https://*.twitch.tv/*, https://kick.com/* and https://*.kick.com/* is optional and requested only when the user enables that site; the content script then hides elements on its pages.
  ```
- Remote code: none.

### Graphics

The files in `docs/store/` include images from the upstream listing. Use current release screenshots when preparing a No Spoilers+ listing.

| File | Use |
|---|---|
| `promo-small-440x280.png` | Chrome: small promo tile |
| `promo-marquee-1400x560.png` | Chrome: marquee promo tile |
| `screenshot-1-popup-1280x800.png`, `screenshot-2-jump-buttons-1280x800.png`, `screenshot-3-settings-1280x800.png` | Chrome and AMO: screenshots (RGB, no alpha), in this order |
| `captions.json` | AMO: caption per screenshot (English) |

All images are 8-bit RGB without alpha; `npm test` checks that.

#### Rendering the screenshots and promo tiles

```bash
npm ci
npm run store:screenshots
```

`scripts/store-screenshots.mjs` builds `dist/chrome`, loads it into one
headless, muted Google Chrome (must be installed), captures the popup and the
settings page at twice the size and composes `screenshot-1`, `screenshot-3`
and both promo tiles from `scripts/store/` (layout and texts in
`templates.mjs`, sizes and stored settings in `params.json`, font Inter under
the SIL Open Font License in `fonts/`). The list of sites in the texts comes
from the `label` and `order` of `src/platforms/*/platform.json`; if it gets too
long for a line, the line shrinks a little and then wraps.

Only `screenshot-2` is made by hand. Screenshots of the real
sites (YouTube, Twitch, Kick) have to be taken by hand too; resize them to 1280×800
without transparency and add a caption to `captions.json`. The file name order
is the display order.

#### Uploading screenshots

Add the current screenshots under **Store listing** in the Chrome developer dashboard. [Chrome Web Store publishing guide](https://developer.chrome.com/docs/webstore/publish)
