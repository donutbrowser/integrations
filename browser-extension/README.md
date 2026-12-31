# Copy Session to Donut Browser

A browser extension for Firefox, Chrome, Edge and other Chromium browsers. It copies your session on the
site you are on into a profile of [Donut Browser](https://donutbrowser.com), an open source anti-detect
browser for macOS, Windows and Linux. You stay signed in, so you do not sign in again in Donut.

## Use it

1. In Donut Browser, open **Integrations > Local API**, turn on **Enable local API server** and copy the
   authentication token.
2. Open the site where you are signed in and click the extension's button. The first time, paste the token.
3. Choose a profile, or keep **New profile**, and click **Copy session**. The browser asks if the extension
   can read this site.

**Open in Donut** opens the site in that profile. It needs the Pro, Team or Enterprise plan. On other plans,
open the profile in Donut yourself. The copy works on every plan.

## What it copies

- The cookies of the site and its subdomains, also the ones that scripts cannot read. A private window and
  a Firefox container have their own cookies, and the extension takes those of the tab.
- The local storage of the page's origin.

It does not copy IndexedDB, session storage or passwords. Some sites tie a session to a device or an address,
and ask you to sign in again in the profile. The profile must be closed, without a password, and on this
computer.

## Install

- Chrome, Edge, Brave and other Chromium browsers, from version 125: download
  [copy-session-to-donut-browser-chromium.zip](https://github.com/donutbrowser/integrations/releases/latest/download/copy-session-to-donut-browser-chromium.zip)
  and unpack it into a folder that stays there. Open `chrome://extensions`, turn on **Developer mode**, click
  **Load unpacked** and choose the folder. To update, replace the files in the folder and click the reload
  button of the extension.
- Firefox, from version 142: build it as below, open `about:debugging`, click **This Firefox**, then **Load
  Temporary Add-on**, and choose `dist/firefox/manifest.json`. Firefox removes it when it closes.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | To know the site of the tab when you click the button |
| `cookies`, `scripting` | To read the session. They work only on sites that you allowed |
| `storage` | To keep the port and the token of your Donut in this browser |
| `http://127.0.0.1/*` | To reach the Donut app on this computer |

See [PRIVACY.md](PRIVACY.md).

## Build

There is no bundler: `src/` ships as it is written, and only the manifest differs. You need Node 22 or later
and `zip`.

```sh
npm ci
npm run build   # writes dist/
npm run lint    # types, and Mozilla's addons-linter
npm test        # needs `npx playwright install chromium`
```

`BROWSER=firefox npm test` runs the same tests in Firefox. The tests use a stand-in for the local API of
Donut.
