# Days With You — iPhone widget (Scriptable)

Apple only allows true widgets from native apps built with Xcode on a
Mac (and that needs a paid Apple Developer account to install). The
free way to get the same home-screen widget on iPhone is
[**Scriptable**](https://scriptable.app) — a free app that runs
JavaScript widgets. This folder has that script, in the same
"Par Avion" design as the web app and the Android widget.

## Setup (about 2 minutes)

1. Install **Scriptable** from the App Store (free; the widgets are free too).
2. Open Scriptable → **+** (top right) → rename the script to
   **Days With You** → delete the sample code → paste the whole contents
   of [`days-with-you-widget.js`](days-with-you-widget.js) → **Done**.
3. Go to your home screen → long-press an empty area → **+** →
   search **Scriptable** → pick size **Medium** (or Small) → **Add Widget**.
4. Long-press the new widget → **Edit Widget**:
   - **Script:** Days With You
   - **Parameter:** `2026-02-13` (your start date — change it if yours differs)
5. Tap **Done**. The widget shows your days together, a small story-like
   caption, and (on medium/large sizes) progress to the next 100-day mark.
   Tapping it opens the web diary.

Optional parameter format: `Our Title|2026-02-13` sets a custom title
and start date. Leave the parameter blank for the defaults
("Days With You", 13 Feb 2026).

For a more personal widget, use a short shared name as the title (for example,
`Mia & Sam|2026-02-13`). Keep the date the same as **Settings → Start date**
in the PWA; Scriptable cannot read the PWA's private local storage.

## Good to know

- **Refresh timing:** the script asks iOS to refresh after midnight,
  but iOS decides when Scriptable widgets actually re-run (usually a
  few times a day) — so the number can lag the date flip by a bit.
  Tapping the widget opens the diary, which is always exact.
- **Date sync:** this widget's start date is the parameter above; the
  web diary keeps its own in its Settings. Keep both the same.
- **No Scriptable?** The plain PWA icon still works: open
  <https://0x-shadow.github.io/DaysWithYou/> in Safari →
  Share → **Add to Home Screen**.
- A fully native WidgetKit widget is possible later with a Mac +
  Xcode + Apple Developer Program ($99/year) — not needed for this.
