# Days With You — Design System: "Midnight Vow"

Dark editorial romantic. Read this before touching any UI.

## Direction

A love-letter ledger set at midnight: near-black warm ink, hairline rules
instead of cards, one display serif at dramatic scale, film-grain texture.
Luxury comes from typography, spacing and restraint — never from gradients,
glass or shadows.

## Tokens

```
Ground     #0a0609 (base) · #150d12 (top) · #0e080c (mid)
Surface    rgba(242,233,224,0.05)  — inputs only, never cards
Ivory      #f2e9e0  primary text
Ivory-dim  #a2938a  secondary text, micro-labels
Rose       #e2566d  THE accent: active states, primary buttons, progress, focus
Rose-deep  #b8324a  progress gradient start
Gold       #c9a24b  metallic only: rules, day-group labels, year chips, ♥
Hairline   1px solid rgba(242,233,224,0.12)
Radius     4px controls · 6px max · 0 for sections
```

## Type

- **Fraunces** — display only: day number, headings, italic dates. Optical sizing auto.
- **Instrument Sans** — everything else: labels, body, buttons.
- Exactly two families. Never a third.

## Primitives

- **Micro-label** — 0.66–0.7rem, uppercase, letter-spacing 0.16–0.2em, ivory-dim.
- **Rule** — hairline horizontal; sections are separated by rules, not boxes.
  Day labels: gold uppercase + flex hairline extending to the edge.
- **Ruler** — progress = 4px track with 10% tick notches over a rose fill.
- **Button** — radius 4, uppercase, tracked 0.12em, flat.
  Primary = rose bg + ink text. Ghost = hairline border + ivory.
- **Input** — surface tint bg, hairline border, radius 4; focus = rose border.
- **Tab bar** — full-width, hairline top, active = rose, inactive = ivory-dim.

## Do / Don't

- DO separate with whitespace and hairlines.
- DON'T use cards, glass/backdrop-blur panels, big shadows, or radii > 6px.
- DO keep motion minimal (view fade, progress width, press feedback).
- DON'T animate the day number, floating hearts, or anything every second.
- DO keep the ground flat + one restrained rose glow + film grain.
- DON'T add decorative gradients to components.

## Verification

Every UI change: render headless at 390×844 (phone), 1440×900 (desktop),
check overflow at 375/390/412/430, run `/test.html` (11 checks).
Bump `CACHE` in `sw.js` on any shell change.
