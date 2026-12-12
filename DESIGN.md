# Days With You — Design System: "Par Avion"

A love letter on paper. Read this before touching any UI.

## Direction

The app is a letter mailed between two people: cream paper with grain,
airmail stripes at the edges, typewriter text, a postage stamp in the
letterhead. Charm comes from the physical metaphor and typography —
never from gradients, glass, shadows-on-cards, or rounded pills.

Rejected (both read as AI slop): centered glass panels, pastel blush
gradients, floating rounded cards, dark "luxury" with gold rules.

## Tokens

```
Paper      #f5efe3 (base) · #faf6ec (highlight) · #ece3d1 (shadow)
Sheet      #fffdf6  — stamp paper, input backgrounds
Ink        #26211c  primary text
Ink-soft   #6b6259  secondary text, labels
Ink-faint  #9a9084  decorative ruler ticks and hairlines; small text uses Ink-soft
Wax        #a8372d  THE accent: active tab, primary button, day labels,
                    eyebrow, progress fill, stamp date
Air-blue   #2f4f7f  airmail stripe motif ONLY — never used alone
Rule       rgba(38,33,28,0.16) · Rule-soft rgba(38,33,28,0.09)
Radius     2px max — printed things have sharp corners
```

## Type

- **Fraunces** — display only: day number, headings, italic dates.
- **Courier Prime** — everything else: labels, body, entries, buttons.
  Diary entries are typed, so body copy is monospace by design.
- Exactly two families. Never a third. (No glyph outside these fonts
  may appear in UI — e.g. `⋮` is missing from Courier Prime; write
  the word instead.)

## Primitives

- **Airmail band** — 7px `repeating-linear-gradient(-45deg)` red/paper/
  blue/paper at the top of the sheet and above the tab bar. The only
  place air-blue appears.
- **Postage stamp** — `.stamp-wrap > .stamp`: sheet-white block, 7px
  padding, rotated -3.5°, scalloped edge via 4-layer radial-gradient
  mask with `mask-composite: intersect`, drop-shadow on the WRAPPER
  (filters apply before mask). Contains `icons/icon-192.png` + wax date.
- **Rule** — sections separated by 1px `--rule` hairlines, never boxes.
  Day labels: wax uppercase + flex hairline.
- **Ruler** — progress = 5px track with tick notches (repeating
  gradient, `inset: -3px 0`) over a wax fill.
- **Ledger cells** — h/m/s in a 3-col grid with dotted dividers.
- **Ruled textarea** — `repeating-linear-gradient` lines at 30px
  `line-height`, `background-attachment: local` so lines scroll with
  text.
- **Buttons** — radius 2, uppercase Courier 700, tracked 0.16em.
  Primary = wax bg + paper-hi text. Ghost = 1px rule border.
- **Tab bar** — paper, airmail hairline on top, active = wax + 26×2px
  underline bar.

## Do / Don't

- DO separate with whitespace and hairlines; sections are ruled.
- DON'T use cards, glass/backdrop-blur panels (except the tab bar),
  shadows on content, or radii > 2px.
- DO keep motion minimal (view fade, progress width, press feedback).
- DON'T animate the day number or anything every second.
- DO keep the ground flat paper + one grain layer (multiply, 0.055).
- DON'T add decorative gradients to components.
- Desktop (≥760px): the app is a SHEET on a dark desk (#211c18) with
  margin 36px top, flush to the viewport bottom where the tab bar sits.

## Verification

Every UI change: render headless at 390×844 (phone, iframe harness —
`--window-size` below ~500px clamps), 1440×900 (desktop), check
overflow at 375/390/412/430, run `/test.html` (11 checks).
Bump `CACHE` in `sw.js` on any shell change.
