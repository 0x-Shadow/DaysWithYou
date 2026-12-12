// ════════════════════════════════════════════════════════════════
//  Days With You — iPhone home-screen widget (Scriptable)
//
//  Paste this whole file into a new Scriptable script named
//  "Days With You", then add a Scriptable widget (medium) and
//  point it at this script. Full steps: ios/README.md
//
//  Widget parameter (optional, set in Edit Widget):
//    "2026-02-13"                 → just the start date
//    "Our Days|2026-02-13"        → title | start date
//  Blank parameter = title "Days With You", starts 13 Feb 2026.
//  Tapping the widget opens the web diary.
// ════════════════════════════════════════════════════════════════

const DEFAULT_TITLE = "Days With You";
const DEFAULT_START = "2026-02-13";
const DIARY_URL = "https://0x-shadow.github.io/DaysWithYou/";

const PAPER = new Color("#F5EFE3");
const PAPER_LO = new Color("#E7DEC9");
const INK = new Color("#26211C");
const INK_SOFT = new Color("#6B6259");
const WAX = new Color("#A8372D");

function parseParam() {
  let p = (args.widgetParameter || "").trim();
  let title = DEFAULT_TITLE;
  let startIso = DEFAULT_START;
  if (p.length > 0) {
    const parts = p.split("|");
    if (parts.length >= 2 && parts[0].trim().length > 0) title = parts[0].trim();
    const datePart = (parts.length >= 2 ? parts[1] : parts[0]).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) startIso = datePart;
  }
  return { title: title, startIso: startIso };
}

function parseISODate(iso) {
  const p = iso.split("-");
  return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
}

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysBetween(a, b) {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}

function fmtDate(d) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

function serifFont(size) {
  try {
    return Font.custom("Georgia", size);
  } catch (e) {
    return Font.boldSystemFont(size);
  }
}

// graphical ruler bar; returns null if drawing fails (caller falls back)
function makeBarImage(frac) {
  try {
    const width = 640, height = 12;
    const dc = new DrawContext();
    dc.size = new Size(width, height);
    dc.opaque = false;
    dc.respectScreenScale = true;

    const track = new Path();
    track.addRoundedRect(new Rect(0, 0, width, height), 6, 6);
    dc.addPath(track);
    dc.setFillColor(PAPER_LO);
    dc.fillPath();

    if (frac > 0) {
      const fw = Math.max(height, width * frac);
      const fill = new Path();
      fill.addRoundedRect(new Rect(0, 0, fw, height), 6, 6);
      dc.addPath(fill);
      dc.setFillColor(WAX);
      dc.fillPath();
    }
    return dc.getImage();
  } catch (e) {
    return null;
  }
}

function textBar(frac) {
  const filled = Math.round(frac * 20);
  let s = "";
  for (let i = 0; i < 20; i++) s += i < filled ? "█" : "░";
  return s;
}

function buildWidget() {
  const settings = parseParam();
  const start = parseISODate(settings.startIso);
  const now = new Date();
  const days = daysBetween(start, now);
  const family = config.widgetFamily || "medium";
  const isSmall = family === "small";

  // ── values ──
  let big, caption, percent, rulerLeft, rulerRight, subLeft, subRight, frac;
  if (days < 0) {
    const toGo = -days;
    big = String(toGo);
    caption = isSmall ? (toGo === 1 ? "DAY TO GO" : "DAYS TO GO")
                      : "UNTIL OUR STORY BEGINS";
    percent = "0%";
    rulerLeft = "STARTS";
    rulerRight = fmtDate(start).toUpperCase();
    subLeft = "Starts " + fmtDate(start);
    subRight = "";
    frac = 0;
  } else {
    const prev = Math.floor(days / 100) * 100;
    const next = prev + 100;
    const toGo = next - days;
    const milestoneToday = days > 0 && days % 100 === 0;
    frac = milestoneToday ? 1 : (days - prev) / 100;
    const pct = milestoneToday ? 100 : Math.round(frac * 100);
    big = String(days);
    caption = isSmall
      ? (days === 1 ? "DAY OF US" : "DAYS OF US")
      : (days === 1 ? "DAY OF OUR STORY" : "DAYS OF OUR STORY");
    percent = pct + "%";
    rulerLeft = "DAY " + prev;
    rulerRight = "DAY " + next;
    subLeft = milestoneToday ? "Milestone reached today"
                               : toGo + (toGo === 1 ? " day to go" : " days to go");
    subRight = next + "-day mark";
  }

  // ── layout ──
  const w = new ListWidget();
  w.backgroundColor = PAPER;
  w.setPadding(16, 16, 12, 16);
  if (!isSmall) w.setPadding(18, 18, 14, 18);
  w.url = DIARY_URL;

  const headStack = w.addStack();
  headStack.layoutHorizontally();
  const titleText = headStack.addText(settings.title.toUpperCase());
  titleText.font = Font.mediumSystemFont(isSmall ? 10 : 12);
  titleText.textColor = INK;
  titleText.lineLimit = 1;
  headStack.addSpacer();
  const pctText = headStack.addText(percent);
  pctText.font = Font.mediumSystemFont(isSmall ? 10 : 12);
  pctText.textColor = WAX;

  w.addSpacer(isSmall ? 6 : 10);

  const countStack = w.addStack();
  countStack.layoutHorizontally();
  countStack.centerAlignContent();
  const bigText = countStack.addText(big);
  bigText.font = serifFont(isSmall ? 36 : family === "large" ? 56 : 46);
  bigText.textColor = INK;
  countStack.addSpacer(10);
  const capText = countStack.addText(caption);
  capText.font = Font.mediumSystemFont(isSmall ? 9 : 11);
  capText.textColor = WAX;

  if (!isSmall) {
    w.addSpacer(12);

    const barImg = makeBarImage(frac);
    if (barImg !== null) {
      const img = w.addImage(barImg);
      img.resizable = true;
      img.imageSize = new Size(family === "large" ? 360 : 300, 6);
    } else {
      const barText = w.addText(textBar(frac));
      barText.font = Font.regularMonospacedSystemFont(11);
      barText.textColor = WAX;
    }

    w.addSpacer(5);
    const rulerStack = w.addStack();
    rulerStack.layoutHorizontally();
    const rl = rulerStack.addText(rulerLeft);
    rl.font = Font.regularSystemFont(9);
    rl.textColor = INK_SOFT;
    rulerStack.addSpacer();
    const rr = rulerStack.addText(rulerRight);
    rr.font = Font.regularSystemFont(9);
    rr.textColor = INK_SOFT;

    w.addSpacer(3);
  } else {
    w.addSpacer(4);
  }

  const subStack = w.addStack();
  subStack.layoutHorizontally();
  const sl = subStack.addText(subLeft);
  sl.font = Font.regularSystemFont(isSmall ? 11 : 12);
  sl.textColor = INK_SOFT;
  subStack.addSpacer();
  if (subRight.length > 0) {
    const sr = subStack.addText(subRight);
    sr.font = Font.mediumSystemFont(isSmall ? 11 : 12);
    sr.textColor = INK;
  }

  // refresh again after midnight (iOS decides the exact timing)
  const tomorrow = startOfDay(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  w.refreshAfterDate = tomorrow;

  return w;
}

(async function () {
  const widget = buildWidget();
  Script.setWidget(widget);
  if (!config.runsInWidget) {
    await widget.presentMedium();
  }
  Script.complete();
})();
