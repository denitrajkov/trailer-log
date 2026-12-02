// WCAG contrast check for the design tokens in app/globals.css.  Run: node scripts/contrast-check.mjs
const T = {
  navy: "#0f1e3d", accent: "#f59e0b", link: "#c2410c", ink: "#1e293b", secondary: "#475569", muted: "#5b6b7f",
  canvas: "#f4f6fa", panel: "#f8fafc", tint: "#e9eef6", white: "#ffffff", "on-navy": "#c9d3e6", "on-navy-muted": "#9fb0cf",
  "ok-ink": "#166534", "ok-soft": "#e7f6ec", "ok-solid": "#15803d", "info-ink": "#1d4ed8", "info-soft": "#e8f0fe", "info-solid": "#2563eb",
  "warn-ink": "#92400e", "warn-soft": "#fef3c7", "warn-solid": "#b45309", "danger-ink": "#b91c1c", "danger-soft": "#fdecec", "danger-solid": "#dc2626",
  "rep-ink": "#5b21b6", "rep-soft": "#f1eafe", "rep-solid": "#7c3aed", "navy-700": "#22386a", "accent-soft": "#fff4db",
};
const lum = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); };
const ratio = (a, b) => { const [x, y] = [lum(T[a]), lum(T[b])].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// [text, background, what it is used for]
const PAIRS = [
  ["ink", "white", "body text on cards"], ["ink", "canvas", "body text on the page"], ["navy", "white", "headings"], ["secondary", "white", "secondary text"],
  ["muted", "white", "muted text on cards"], ["muted", "canvas", "muted text on the page"], ["muted", "tint", "muted text on tinted headers"], ["secondary", "tint", "table header text"],
  ["link", "white", "links"], ["link", "accent-soft", "links on hover wash"], ["navy", "accent", "orange CTA button"], ["navy", "accent-soft", "text on the hover wash"],
  ["on-navy", "navy", "sidebar text"], ["on-navy-muted", "navy", "sidebar section labels"], ["white", "navy-700", "active sidebar item"], ["white", "navy", "primary buttons / sidebar names"],
  ["ok-ink", "ok-soft", "In Yard pill"], ["info-ink", "info-soft", "Checked Out pill"], ["warn-ink", "warn-soft", "amber pill"], ["danger-ink", "danger-soft", "red pill"], ["rep-ink", "rep-soft", "Replaced badge"],
  ["white", "ok-solid", "OK segment / green strip"], ["white", "info-solid", "blue strip"], ["white", "warn-solid", "amber solid"], ["white", "danger-solid", "Issue segment"], ["white", "rep-solid", "violet solid"],
  ["ok-ink", "white", "status text on white"], ["info-ink", "white", "status text on white"], ["danger-ink", "white", "error text"], ["warn-ink", "white", "warning text"],
];
let bad = 0;
for (const [fg, bg, use] of PAIRS) {
  const r = ratio(fg, bg);
  const ok = r >= 4.5;
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${r.toFixed(2).padStart(5)}:1  ${fg} on ${bg}  (${use})`);
}
console.log(bad ? `\n${bad} pair(s) below WCAG AA 4.5:1` : "\nAll token pairs meet WCAG AA (4.5:1).");
process.exit(bad ? 1 : 0);
