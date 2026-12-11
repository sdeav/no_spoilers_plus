# Security Policy

## Reporting a vulnerability

If you discover a security issue in this extension, please report it privately by opening a [security advisory](https://github.com/0skater0/no-spoiler/security/advisories/new) on GitHub. Do not open a public issue for security reports.

I aim to acknowledge reports within five working days and to publish a fix in the next release where practical.

## Supported versions

For No Spoilers+ updates, use packages from the same trusted source and follow the [in-place update instructions](README.md#updates-and-removal). The upstream store listings serve No Spoilers.

## What the extension can access

| Permission | Why |
|---|---|
| `storage` | Saves your settings and the on/off state. |
| `scripting` | Registers the content script of a site after you granted access to it, and applies the extension to tabs that were already open. |
| Optional host access to `*.youtube.com` | Runs the content script on YouTube, only after you allowed it. |
| Optional host access to `*.twitch.tv` | Runs the content script on Twitch, only after you allowed it. |
| Optional host access to `kick.com` and `*.kick.com` | Runs the content script on Kick, only after you allowed it. |

The extension asks for no site access at install time. You grant each site on the welcome page, in the popup or on the settings page, and can revoke it in the browser's extension settings.

The content scripts change the pages' appearance with CSS classes and, where CSS is not enough, small DOM changes (data attributes, inserted jump buttons, moved `title` attributes). They do not read form fields, cookies or account data, do not send anything anywhere, and load no remote code. The one exception: with "Start live streams from the beginning" on, the player volume that Twitch keeps in its page storage (`volume` in `localStorage`) and Kick in its `volume` cookie is read, and set back, or removed if it did not exist before, if the player saved the silenced volume there while the stream was covered. The extension makes no network requests.

The Gecko package also contains a native PiP Experiment that executes with browser chrome privileges. It uses native PiP window and media APIs to apply its styles and seek controls. See the [installation section](README.md#permanent-installation-in-zen) for the security implications of the profile preferences that permit unsigned installation.

## Dependency triage policy

The extension has no runtime dependencies; everything in `package.json` is a development dependency (test runner, DOM emulation, `web-ext`) and none of it ships in the packages. Dependabot alerts for these tools are assessed against how they are used, locally and in CI on trusted input. Alerts that cannot affect the build output or a developer machine running the documented commands are dismissed with the reason `Risk tolerated` and a comment pointing back to this section. Updates are only taken once a version has been published for at least seven days.
