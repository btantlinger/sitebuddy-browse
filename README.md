# Site Buddy browser extension

Lets Buddy, the assistant in [Site Buddy](https://mysitebuddy.ai), work in your own browser. When you ask him to,
he opens a tab in the browser you are sitting at, signed in as you, and reads, clicks and types there while you
watch: a dashboard with no other way in, a report behind a login, a settings page.

This is a fork of [Browse](https://github.com/anomalyco/browse) by the OpenCode team, changed to connect to Site
Buddy and nothing else. If you want a browser for your own coding agent, use Browse itself.

## Install

The extension is not in the Chrome Web Store yet, so it is installed by hand, once.

1. Download [site-buddy-browser.zip](https://github.com/btantlinger/sitebuddy-browse/releases/latest/download/site-buddy-browser.zip)
   and unzip it. Keep the `site-buddy-browser` folder somewhere it can stay, such as your Documents folder: Chrome
   uses it from there.
2. In Chrome, open `chrome://extensions` and switch on **Developer mode** (top right).
3. Press **Load unpacked** and pick the `site-buddy-browser` folder.

Chrome may remind you now and then that an extension is running in developer mode. That is expected until the
extension is in the store. If you move or delete the folder, the extension stops working: install it again.

To update, download the newer zip, replace the folder's contents, and press the reload arrow on the extension's
card in `chrome://extensions`.

Chrome is the browser we test. Other Chromium browsers (Edge, Brave, Arc, Vivaldi) load it the same way.

## Connect it to Site Buddy

1. In Site Buddy, open your user menu (top right) and choose **Connect your browser**.
2. Press **Connect your browser**. A tab opens that names what it is about to connect to; confirm there.

The page shows your browser as connected a few seconds later. You have one connected browser at a time; connecting
a different one replaces it. **Disconnect** on the same page takes it away again.

If you don't see **Connect your browser** in your user menu, it is not switched on for your organization yet. Ask
Site Buddy support.

## What Buddy can do in your browser

- He opens tabs of his own, in a tab group named Buddy, and works only in those tabs and the popups they open. He
  does not see or touch your other tabs.
- In his tabs he is signed in as you, so he can do there what you could do, on any site you are signed in to.
- He uses your browser only on messages you send him in the Site Buddy chat. Scheduled tasks, other people's
  messages and messaging apps cannot reach it.
- When a page needs something only you can do (a password, a code sent to your phone, a payment), he hands the tab
  to you and carries on once you say so.
- To stop him in a tab and take it back, click the Site Buddy button in the toolbar while you are on that tab.

Some things are never allowed: opening `file:` or `chrome:` pages, clearing your cookies or cache, and using your
passkeys.

## What is different from Browse

- **It connects to Site Buddy only.** Browse talks to a relay on your own computer. This extension dials a relay
  that runs with your Site Buddy sites, over `wss://`, and accepts a pairing link only for a host under
  `mysitebuddy.site`, a domain that carries nothing but those relays.
- **Pairing is one link and one click.** The Site Buddy panel opens the extension's pairing page, which names what
  it is about to connect to and waits for you to confirm. A link works once, for ten minutes.
- **There is nothing to install besides the extension.** No command line tool, no native host.
- Its name, icons, settings page and messages are Site Buddy's.

The relay on the other end is the stock Browse relay, version 0.1.5.

## Development

```sh
bun install && bun run dev       # rebuilds the extension into dist/ on change; load it unpacked, reload to pick it up
bun run typecheck && bun test ./test
node scripts/package-site-buddy.mjs   # builds release/site-buddy-browser-<version>.zip
```

The manifest keeps its `key`, so an unpacked build has the extension ID that Site Buddy's relays admit. The
release zip lets only the Site Buddy panel open the pairing page and carries nothing of the checkout it was built
in. Publish it as a GitHub release with the asset named `site-buddy-browser.zip`: the download link above and the
one in Site Buddy point at the latest release's asset of that name.

`rust/` and `cli/` are Browse's relay and its earlier TypeScript implementation, kept as they came so the fork can
follow upstream. Site Buddy runs the upstream relay binary and does not build these.

## Questions and problems

Site Buddy customers: use the support contact in Site Buddy. For a bug in the extension itself,
[open an issue](https://github.com/btantlinger/sitebuddy-browse/issues) here.

## License

[MIT](LICENSE). Browse is copyright its authors; the Site Buddy changes are under the same license.
