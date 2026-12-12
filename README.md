# Days With You 💕

A tiny, beautiful PWA that counts **how many days you've been together** — with a
daily diary for your story. Installable on **Android and iOS**, works fully offline,
no accounts, no servers of our own, no tracking. By default your diary stays
on your device; if you connect sync (see below), it also lives in your own
private GitHub repository.

## Features

- **Live countdown** — days / hours / minutes / seconds together, plus weeks & months
- **Milestones** — progress bar to the next 100-day mark, monthiversaries & anniversaries,
  badges for everything you've reached
- **Daily diary** — write a note for any day; entries stack into a scrolling timeline
  (edit & delete included)
- **Settings** — change the start date or title anytime (both sync between
  phones when sync is connected), export/import your diary as JSON
- **PWA** — add to home screen, opens full-screen, works offline (service worker)
- **“Par Avion” theme** — a love letter on paper: airmail stripes,
  postage-stamp letterhead, typewriter diary, wax-seal red
  (see `DESIGN.md`)
- **Private by design** — by default everything lives in `localStorage` on
  your phone; sync, if you turn it on, goes only to your own private
  GitHub repository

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
(19 checks, ends with `[done]`). It restores the default settings when finished.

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
> per-device unless sync is connected: entries written on the PC copy
> don't appear on the phone until you connect sync (see below) or
> **Export** there and **Import** on the phone.

## Home-screen widgets

The PWA can be installed as an app icon, but a PWA by itself cannot add a
native home-screen widget. This repository includes an iPhone widget script
for Scriptable in [`ios/`](ios/README.md). It does not include Android widget
source code or an APK; Android needs a separate native companion app.

For Android, the companion should use the same paper, ink, and wax-red palette,
show the day count and next milestone at a glance, and open this diary when
tapped. Its saved start date must be kept in sync with Settings in the PWA.
Installing the PWA on Android still gives you the full-screen app, not a widget.

## Change your date

Open **Settings** → *Start date* → pick your day. It saves instantly.
The default is **13 February 2026**.

## Back up your diary

**Settings → Export** downloads a JSON file. **Import** restores it
(replaces the current diary) — handy when you get a new phone.

## Sync between phones

If you want the same diary on two phones, you can sync through a private
GitHub repository of your own — no server of ours is involved, and nothing
syncs until you connect it. Diary entries, deletions, and your title and
start date all travel, so both phones show the same diary and countdown;
if the same note is edited on both phones, the most recent edit wins. The
app checks for updates when it opens and when you return to it (at most
once every 30 seconds), and syncs each time you save, edit, or delete.

Open the app over HTTPS (the GitHub Pages URL above) on each phone — a
`file://` or plain-HTTP LAN copy won't work properly as the installed app,
because it has no usable secure origin for service workers and PWA install,
so its cached shell would not update.

1. Create a dedicated **private** repository just for your diary (for
   example at <https://github.com/new>). The app refuses to upload to a
   public repository.
2. Create a **fine-grained personal access token** scoped to only that
   repository, with **Contents: read and write**
   (<https://github.com/settings/personal-access-tokens/new>).
3. On *both* phones, open **Settings → Sync between phones**, fill in
   **GitHub username or organization**, **Private repository name**, and
   **Fine-grained access token**, then tap **Connect & sync**. The status
   line under the buttons tells you whether it worked. After that,
   **Sync now** forces a check, and **Disconnect** removes the connection
   (and the token) from that phone; your diary stays on the phone either way.

### Security

Please read this before connecting:

- The token is stored in this browser's `localStorage` and never leaves
  the device except in requests to `api.github.com`.
- The app loads **no third-party JavaScript**, so the origin's own script
  is the only reader of the token.
- Notes are **not encrypted**, and GitHub can read them. A private
  repository keeps them out of public view, not hidden from GitHub.
- Deleted notes remain in the repository's history — GitHub keeps every
  commit, so deleting a note on the phones does not erase it from history.
- If a phone is lost, revoke the token from GitHub settings.
- **Never paste your token into a chat, issue, or screenshot.** The only
  place it belongs is the **Fine-grained access token** field above.

## Deploy to GitHub Pages (free)

1. Push this folder to a GitHub repo.
2. Repo **Settings → Pages → Source: Deploy from a branch** (`main`, `/ (root)`).
3. Visit `https://<user>.github.io/<repo>/` and add it to your home screen.

After you edit any shell file (`index.html`, `styles.css`, `app.js`), bump
`CACHE` in `sw.js` (currently `dwy-v7` → `dwy-v8`, and so on) so phones pick
up the update — the app reloads itself once when a new service worker lands.

## Regenerate icons

```powershell
powershell -File scripts/generate-icons.ps1
```

## Stack

Vanilla HTML/CSS/JS — zero dependencies, zero build step.
Files: `index.html` · `styles.css` · `app.js` · `sync.js` · `manifest.webmanifest` · `sw.js` · `icons/`
Typography: **Fraunces** (display) + **Courier Prime** (typewriter) — Google Fonts,
cached by the service worker, falls back to system fonts offline.
Design system & do/don't rules: see [`DESIGN.md`](DESIGN.md).
