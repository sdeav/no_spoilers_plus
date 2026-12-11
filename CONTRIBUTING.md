# Contributing to No Spoilers+

Thanks for considering a contribution. This document covers how to set the project up, how it is built, what the code is expected to look like and how to get a change merged.

## Code of Conduct

Everyone taking part in this project is expected to follow the [Code of Conduct](https://github.com/0skater0/.github/blob/master/CODE_OF_CONDUCT.md).

## Ways to contribute

- **Bug reports and ideas:** open an [issue](https://github.com/0skater0/no-spoiler/issues). When a site changed its layout and something is no longer hidden, the page URL and the option name help most.
- **New sites and options:** see [Adding a platform](#adding-a-platform). For anything larger than a small fix, open an issue first so we can agree on the approach.
- **Selector fixes:** see [Finding selectors on a live site](#finding-selectors-on-a-live-site).
- **Code changes:** see below.

## Development setup

You need Node.js as required by the `engines` field in `package.json` (22.22.2 or newer 22.x, 24.15.0 or newer 24.x, or 26 and up; CI uses 24), npm, Git, and Firefox and/or Chrome for testing.

```bash
npm ci
npm run build      # dist/firefox and dist/chrome
npm test           # unit tests (vitest + jsdom)
npm run lint       # ordinary Gecko lint flags the privileged manifest key
npm run package    # build the local ZIP and unsigned XPI archives
```

Load the build as described in the [README](README.md#installation).
After a change, run `npm run build` and reload the extension
(`about:debugging` → *Reload* in Firefox, the reload icon on
`chrome://extensions` in Chrome).

### Dependencies

- Development dependencies only. The extension itself has no runtime
  dependencies and loads no remote code; ask in an issue before proposing one.
- Only versions that have been published for at least 7 days. Install with
  `npm install --before=<date seven days ago>` and commit the lockfile.
  Dependabot uses the same cooldown.

## Architecture

There is no bundler. The packages contain readable source. All scripts are classic scripts that
share the `globalThis.NoSpoiler` namespace, because MV3 content scripts cannot
be ES modules. The build copies `src/`, generates one manifest per browser and
`core/platforms.generated.js` from the `platform.json` files.

Browser differences are handled in `scripts/build.mjs`:

| | Firefox | Chrome |
|---|---|---|
| Background | `background.scripts` (event page) | `background.service_worker` |
| `browser_specific_settings` | Gecko ID, minimum version, data collection | removed |
| Native PiP | Bundled WebExtension Experiment | Website controls only |
| Shortcut | `Ctrl+Alt+U` | `Alt+Shift+U` (Chrome rejects `Ctrl+Alt`) |

At runtime `NoSpoiler.api` is `browser` in Firefox and `chrome` in Chrome;
both return Promises in MV3, so no polyfill is needed.

### Layout

```
src/
  core/            shared by all scripts (classic scripts, one namespace)
    api.js           browser/chrome shim
    registry.js      platform registry, settings model, html classes
    storage.js       storage access and migration from 0.9.x
    content-core.js  content runtime: classes, observer, SPA navigation, helpers
    player-controls.js skip bar and centre overlay shared by all platforms
    live-cover.js    covers and silences a live player while it is moved to the start
    content-start.js starts the runtime (last content script file)
  platforms/<id>/  one folder per site
    platform.json    id, label, match patterns, host access, options
    content.css      hiding rules
    content.js       optional: what CSS cannot do
  background/      install/update, icon, shortcut, content script registration
  popup/           toolbar popup
  options/         "All settings" page
  ui/              settings UI shared by popup and options page
  icons/           extension icons
scripts/
  build.mjs        builds dist/<browser> and the manifests
  manifest.base.json
  package.mjs      zips the builds
  dom-snapshot.js  console helper for finding selectors
  lib/, store/     build helpers and store listing tooling
test/              unit tests and DOM fixtures
docs/              store listing notes
```

### How hiding works

The content script runs at `document_start` and sets classes on `<html>`:
`ns-on` while protection is on for the site, and `ns-<platform>-<option>` for
every option that is on. All hiding rules in `content.css` hang on these
classes, so switching is a class change: instant, no reload, no flicker.
Until the settings are read, the defaults apply (fail closed).

JavaScript is used only where CSS cannot decide: checking whether a badge
shows a duration, inserting skip buttons, switching autoplay, removing
`title` tooltips. One throttled `MutationObserver` per page calls the
platform's `update(ctx)` hook. Every change made by JavaScript is undone when
the option or the protection is switched off.

The extension makes no network requests.

### Adding a platform

1. Create `src/platforms/<id>/platform.json`:

   ```json
   {
     "id": "example",
     "label": "Example",
     "matches": ["https://*.example.com/*"],
     "order": 30,
     "hostAccess": "optional",
     "contentScript": true,
     "options": [
       { "key": "hideDuration", "label": "Hide video duration", "default": true, "group": "Player" }
     ]
   }
   ```

   - `id` equals the folder name (lowercase letters and digits).
   - `hostAccess: "optional"` for every new site. Users grant access from the
     popup; a required permission would make Firefox hold the update for all
     existing users until they accept it.
   - Option keys are camelCase, `enabled` is reserved.
   - Options are switches by default. `"type": "steps"` with `"choices"`
     (seconds) and a `"default"` subset renders a picker for jump sizes.
     `"dependsOn": "<switch key>"` greys an option out while that switch is off.

2. Create `src/platforms/<id>/content.css`. Scope every rule to the classes:

   ```css
   html.ns-on.ns-example-hideDuration .player-duration {
     display: none !important;
   }
   ```

   Prefer stable attributes (`data-*`, `aria-*`, `href`) over class names
   and list fallback selectors for older and newer layouts.

3. Optional: `src/platforms/<id>/content.js` for what CSS cannot do:

   ```js
   "use strict";
   (function (root) {
     const NS = root.NoSpoiler;
     NS.definePlatform("example", {
       navigationEvents: [], // custom SPA events, if the site has any
       update(ctx) {
         // ctx.reason: "state" | "mutation" | "navigate"
         // ctx.active, ctx.options, ctx.document, ctx.url
         // Make the DOM match ctx; undo your changes when !ctx.active.
       },
     });
   })(globalThis);
   ```

   Helpers in `NoSpoiler.dom`: `isDuration`, `queryAll`, `queryFirst`,
   `badgeFor`, `stashTitles`, `restoreTitles`, `clearAttr`. Seek controls in
   `NoSpoiler.player`: `ensureSkipBar`, `ensureOverlay`, `remove`.

4. Add fixtures to `test/fixtures/` (see its README) and a test like
   `test/twitch.test.js`. Every option needs at least one
   `data-expect-hidden` element.

5. Add the site and its options to the option table in the README, in the
   order of `platform.json`, with their defaults. `test/readme.test.js`
   fails until the table matches; the same applies to every new option.

6. `npm test && npm run lint`. Popup, options page, manifest and permissions
   pick up the new platform automatically.

### Finding selectors on a live site

Sites change their markup. To see what the extension can target, open the
page, the browser console (F12) and run `scripts/dom-snapshot.js` there (copy
its content into the console). It waits six seconds, so you can hover a
tooltip or the seek bar, and stores a reduced structure of the page in
`nsDump`; `copy(nsDump)` puts it on the clipboard. It records tag names,
attributes and short text snippets only. Reduce the relevant part into a
fixture under `test/fixtures/` and remove personal data first.

Prefer, in this order: `data-a-target` / `data-test-selector` and similar
test attributes, `aria-*` and `role`, `href` patterns, tag names. Generated
class names (`ScCoreButton-sc-…`) change with every deploy.

## Code style

There is no formatter or style linter configured (`npm run lint` is
`web-ext lint` on the built extension). Match the surrounding code:

- Plain JavaScript (ES modules only in `scripts/` and `test/`), 2-space
  indentation, double quotes, semicolons.
- Content and background scripts are classic scripts: `"use strict"`, wrapped
  in an IIFE, sharing the `globalThis.NoSpoiler` namespace.
- `camelCase` for variables, functions and option keys, `UPPER_SNAKE_CASE`
  for frozen constants, lowercase file and folder names with hyphens.
- Start a file with a short comment on what it does. Comments and user-facing
  text are English. Explain why, not what.
- CSS first. JavaScript only where CSS cannot decide, and every change made
  by JavaScript is undone when the option or the protection is switched off.
- One throttled `MutationObserver` per page (the core's), no timers that
  retry, no `console` output in normal operation. The one exception is
  starting a live stream from the beginning: it polls player state the
  observer does not see, only while the player is covered, and the cover's
  safety timeout ends it.
- No network requests, no remote code, no new permissions without discussion.

## Commit conventions

- Short title, around 70 characters, imperative mood, no trailing period.
- Body explains why, not what. The diff already says what.
- No `Co-Authored-By` trailers, no emoji in titles.
- Reference the issue in the title when applicable: `Fix #42 ...`.
- Don't bump the version in a contribution. Releases are cut by the maintainer.

## Testing

`npm test` runs the unit tests with vitest and jsdom: the core, the settings
migration, every platform module against the DOM fixtures in
`test/fixtures/`, the build output, the changelog and the README option table.
`npm run lint` checks the built Firefox extension with `web-ext lint`. Both
run in CI.

The fixtures only prove that the selectors match the fixture markup. Whether
they still match the live sites has to be checked in a browser, see
[TESTING.md](TESTING.md) for the manual checklist. Run the parts that touch
your change in Firefox and Chrome.

## Pull requests

1. Fork the repo and create a branch from `master`.
2. Make your change. `npm test` and `npm run lint` must pass.
3. Add user-visible changes to `CHANGELOG.md` under `## [Unreleased]`. Selector changes come with an updated fixture.
4. Open the PR and fill in the template. Describe *what* changed and *why*, and reference any related issue.
5. Keep PRs small and focused, they are easier to review than large ones.

## AI-assisted contributions

AI tools are welcome here. Use whatever helps you write better code, issues or pull requests. Two things matter:

- **You stay responsible.** Only submit what you understand and can explain in your own words. Review and test AI output before you send it.
- **Say when AI did a meaningful part of the work.** A short note in the pull request description is enough, for example which tool you used and for what. It doesn't count against you.

Write issues, pull request descriptions and replies to review comments yourself. Using AI to fix grammar or translate is fine. Pull requests that look like unreviewed AI output will be closed.

## Release process

For maintainers preparing a new version, update the package version and finalize the changelog at release time. Keep the Gecko ID stable. Build with `npm run package` and verify the archives with `unzip -t`. See [distribution](docs/STORE.md) for the privileged signing requirement and instructions for a future Chrome listing.

## Security

Please don't report security problems in a public issue. Follow [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your work will be released under the [MIT License](LICENSE).
