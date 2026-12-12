# Days With You 💕

A tiny, beautiful PWA that counts **how many days you've been together** — with a
daily diary for your story. Installable on **Android and iOS**, works fully offline,
no accounts, no servers, no tracking. Your diary stays on your device.

## Features

- **Live countdown** — days / hours / minutes / seconds together, plus weeks & months
- **Milestones** — progress bar to the next 100-day mark, monthiversaries & anniversaries,
  badges for everything you've reached
- **Daily diary** — write a note for any day; entries stack into a scrolling timeline
  (edit & delete included)
- **Settings** — change the start date or title anytime, export/import your diary as JSON
- **PWA** — add to home screen, opens full-screen, works offline (service worker)
- **“Par Avion” theme** — a love letter on paper: airmail stripes,
  postage-stamp letterhead, typewriter diary, wax-seal red
  (see `DESIGN.md`)
- **Private by design** — everything lives in `localStorage` on your phone

## Run it locally

Any static server works:

```bash
cd DaysWithYou
python -m http.server 8080
# → open http://localhost:8080
```

> Open it over `http://localhost` (not `file://`, not a LAN IP like
> `192.168.x.x`) — browsers only allow install + service workers on
> **secure origins**, and plain-HTTP LAN addresses don't count.

## Tests

With the server running, open **`/test.html`** — it drives the real app through
save → reload → edit → delete → settings in an iframe and prints PASS/FAIL per step
(11 checks, ends with `[done]`). It restores the default settings when finished.

## Install on your phone

**Live (HTTPS — this is the installable one):**
<https://0x-shadow.github.io/DaysWithYou/> → <https://github.com/0x-Shadow/DaysWithYou>

Open that link in Chrome (Android) / Safari (iPhone), then:

| | Steps |
|---|---|
| **iPhone / iPad (Safari)** | Share button → **Add to Home Screen** |
| **Android (Chrome)** | ⋮ menu → **Install app** (or the install banner) |

> "App can't be installed" almost always means you opened a
> non-secure copy (`file://…/index.html` or `http://192.168.x.x:8087`)
> — use the HTTPS link above on the phone. Note the diary is
> per-device: entries written on the PC copy don't appear on the
> phone until you **Export** there and **Import** on the phone.

## Home-screen widget (Android)

A web app can be installed as an icon, but browsers may not place
**widgets** on the home screen — Android reserves those for native apps.
For a live countdown widget (like *Pretty Progress*), install the tiny
native companion in the sibling folder
[`../DaysWithYouWidget/`](../DaysWithYouWidget/README.md):

1. Copy `DaysWithYou-Widget.apk` to the phone and open it to install.
2. Long-press the home screen → **Widgets** → **Days With You** → drag it out.
3. The widget shows days together + progress to the next 100-day mark and
   opens this diary when tapped. Its start date is set in the widget app
   (default **13 February 2026**) — keep it in sync with Settings here.

**iPhone:** true widgets need a native app, but the free
[Scriptable](https://scriptable.app) app can run a JavaScript widget
with the same design — see [`ios/`](ios/README.md).

## Change your date

Open **Settings** → *Start date* → pick your day. It saves instantly.
The default is **13 February 2026**.

## Back up your diary

**Settings → Export** downloads a JSON file. **Import** restores it
(replaces the current diary) — handy when you get a new phone.

## Deploy to GitHub Pages (free)

1. Push this folder to a GitHub repo.
2. Repo **Settings → Pages → Source: Deploy from a branch** (`main`, `/ (root)`).
3. Visit `https://<user>.github.io/<repo>/` and add it to your home screen.

After you edit any shell file (`index.html`, `styles.css`, `app.js`), bump
`CACHE` in `sw.js` (currently `dwy-v4` → `dwy-v5`, and so on) so phones pick
up the update — the app reloads itself once when a new service worker lands.

## Regenerate icons

```powershell
powershell -File scripts/generate-icons.ps1
```

## Stack

Vanilla HTML/CSS/JS — zero dependencies, zero build step.
Files: `index.html` · `styles.css` · `app.js` · `manifest.webmanifest` · `sw.js` · `icons/`
Typography: **Fraunces** (display) + **Courier Prime** (typewriter) — Google Fonts,
cached by the service worker, falls back to system fonts offline.
Design system & do/don't rules: see [`DESIGN.md`](DESIGN.md).
