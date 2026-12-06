const pptxgen = require("C:/Users/User/AppData/Roaming/npm/node_modules/pptxgenjs");
const p = new pptxgen();
p.layout = "LAYOUT_WIDE";
p.author = "IKAN Feeder";
p.title = "IKAN Feeder — Repository Overview";

// Palette: aquaculture teal primary, amber accent
const BG = "FFFFFF", INK = "0E3A3C", PRIMARY = "0D9488", PRIM_D = "0B5D5A", ACCENT = "D97706",
  TEXT = "1F2937", MUTED = "64748B", TINT = "E8F4F2";
const W = 13.33, H = 7.5, M = 0.5;
const F = "Arial";
const bu = () => ({ code: "2022", indent: 12 });
const shadow = () => ({ type: "outer", color: "000000", blur: 6, offset: 2, angle: 45, opacity: 0.15 });

function titleBar(s, t, src) {
  s.addText(t, { x: M, y: 0.35, w: W - 2 * M, h: 0.7, fontSize: 32, bold: true, color: INK, fontFace: F, margin: 0 });
  if (src) s.addText(src, { x: M, y: H - 0.45, w: W - 2 * M, h: 0.3, fontSize: 12, color: MUTED, fontFace: F, margin: 0 });
}

// 1 — Cover (dark)
let s = p.addSlide();
s.background = { color: INK };
s.addText("IKAN Feeder", { x: 0.9, y: 2.0, w: 11.5, h: 1.3, fontSize: 60, bold: true, color: "FFFFFF", fontFace: F, margin: 0 });
s.addText("Feed tracking for fish farms that survives a dropped connection", {
  x: 0.9, y: 3.4, w: 10.5, h: 0.8, fontSize: 24, color: "9BD5CF", fontFace: F, margin: 0 });
s.addText([
  { text: "Android v1.3.0 testing preview · 3 simulated feeders across 2 ponds", options: { breakLine: true } },
  { text: "AskKina assistant in English & Bahasa Melayu" },
], { x: 0.9, y: 5.3, w: 10.5, h: 1.0, fontSize: 16, color: "CBD5E1", fontFace: F, margin: 0, paraSpaceAfter: 6 });
s.addShape(p.shapes.OVAL, { x: 10.6, y: 4.9, w: 2.0, h: 2.0, fill: { color: PRIMARY, transparency: 35 } });
s.addShape(p.shapes.OVAL, { x: 11.7, y: 4.3, w: 1.1, h: 1.1, fill: { color: ACCENT, transparency: 45 } });
s.addNotes("Sources: README.md intro and version line; mobile/package.json (v1.3.0).");

// 2 — Problem
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "The problem: did the fish actually get fed?", "Source: README.md — 'IKAN Feeder helps fish farmers track feeding across ponds…'");
s.addText("If a feeder hub stops responding mid-feed, the farmer has no record of what happened — and feeding twice wastes feed, feeding zero times starves fish.", {
  x: M, y: 1.3, w: 7.3, h: 1.6, fontSize: 20, color: TEXT, fontFace: F, margin: 0 });
s.addShape(p.shapes.ROUNDED_RECTANGLE, { x: 8.1, y: 1.25, w: 4.7, h: 1.75, fill: { color: TINT }, rectRadius: 0.08, shadow: shadow() });
s.addText([
  { text: "Intended users", options: { bold: true, color: PRIM_D, breakLine: true } },
  { text: "Fish farmers managing pond feeders, working in areas with unreliable connectivity.", options: {} },
], { x: 8.3, y: 1.45, w: 4.3, h: 1.4, fontSize: 15, color: TEXT, fontFace: F, margin: 0 });
const steps = [
  ["1", "Send feed", "App requests a feed; the hub normally confirms it."],
  ["2", "Connection drops", "The phone misses the acknowledgement — result shows unknown."],
  ["3", "Reconnect & reconcile", "The app retrieves the true outcome without re-dispensing."],
];
steps.forEach((st, i) => {
  const y = 3.3 + i * 1.25;
  s.addShape(p.shapes.OVAL, { x: M, y: y, w: 0.75, h: 0.75, fill: { color: i === 2 ? ACCENT : PRIMARY } });
  s.addText(st[0], { x: M, y: y, w: 0.75, h: 0.75, fontSize: 24, bold: true, color: "FFFFFF", align: "center", valign: "middle", fontFace: F, margin: 0 });
  s.addText([
    { text: st[1], options: { bold: true, fontSize: 18, color: INK, breakLine: true } },
    { text: st[2], options: { fontSize: 15, color: MUTED } },
  ], { x: 1.5, y: y - 0.08, w: 6.9, h: 1.1, fontFace: F, margin: 0, valign: "top" });
  if (i < 2) s.addShape(p.shapes.LINE, { x: 0.875, y: y + 0.75, w: 0, h: 0.5, line: { color: "94A3B8", width: 1.5 } });
});
s.addNotes("Sources: README.md problem paragraph; demo flow section 'Try the simulator'. No user-research metrics exist in the repo, so none are claimed.");

// 3 — Scope & features
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "What the app does today", "Source: README.md (features & AskKina table); docs/release-checklist.md");
const feats = [
  ["Manual feed with receipts", "Every feed request is recorded with amount, timestamp and outcome: completed, failed or unknown.", "README · Try the simulator"],
  ["Lost-reply reconciliation", "Records sync when the hub returns; no duplicate dispensing. Safe by design, not by luck.", "mobile/backend/service.mjs"],
  ["Daily schedules & history", "Review feeding schedules (Asia/Kuala_Lumpur time), feeder status and full activity history.", "mobile/OperatorApp.js"],
  ["AskKina assistant", "Bilingual (EN/BM). Farm summaries, guides and issue reports work offline; AI explanations use ILMU online.", "mobile/askKina.mjs · services/askkina"],
  ["Bluetooth check", "Read-only scan of a physical ESP32 hub; shareable JSON report for the hardware team.", "More → Bluetooth check"],
];
feats.forEach((f, i) => {
  const col = i % 3, row = Math.floor(i / 3), x = M + col * 4.24, y = 1.35 + row * 2.6;
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x, y, w: 3.95, h: 2.35, fill: { color: row === 0 ? TINT : "F1F5F9" }, rectRadius: 0.08 });
  s.addText([
    { text: f[0], options: { bold: true, fontSize: 17, color: PRIM_D, breakLine: true } },
    { text: f[1], options: { fontSize: 13.5, color: TEXT, breakLine: true } },
    { text: f[2], options: { fontSize: 11.5, color: MUTED } },
  ], { x: x + 0.2, y: y + 0.15, w: 3.55, h: 2.05, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 6 });
});
s.addShape(p.shapes.ROUNDED_RECTANGLE, { x: 8.98, y: 3.95, w: 3.95, h: 2.35, fill: { color: TINT }, rectRadius: 0.08, line: { color: PRIMARY, width: 1 } });
s.addText([
  { text: "Demo without hardware", options: { bold: true, fontSize: 17, color: PRIM_D, breakLine: true } },
  { text: "A built-in hub simulator runs the whole recovery flow — no physical feeder needed.", options: { fontSize: 13.5, color: TEXT } },
], { x: 9.18, y: 4.1, w: 3.55, h: 2.05, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 6 });
s.addNotes("Sources: README.md feature descriptions and AskKina offline/online table; services/README.md Route A description; docs/hardware-integration.md Bluetooth check.");

// 4 — Architecture
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "Architecture: one phone, one key, one source of truth", "Source: README.md mermaid diagram; services/README.md");
function box(x, y, w, h, label, fill, color, fs) {
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, rectRadius: 0.06, shadow: shadow() });
  s.addText(label, { x, y, w, h, fontSize: fs || 14, bold: true, color, align: "center", valign: "middle", fontFace: F, margin: 0 });
}
box(0.7, 1.6, 2.7, 1.0, "React Native app\n(Expo, Android)", PRIM_D, "FFFFFF");
box(0.7, 3.5, 2.7, 1.0, "SQLite on the phone\n(feed records)", PRIMARY, "FFFFFF", 12.5);
box(4.2, 1.6, 2.7, 1.0, "Hub simulator\n3 feeders · 2 ponds", TINT, PRIM_D, 12.5);
box(4.2, 3.5, 2.7, 1.0, "Local answers\nbilingual FAQ", TINT, PRIM_D, 12.5);
box(7.9, 2.55, 2.5, 1.0, "AskKina API\nFastAPI", ACCENT, "FFFFFF", 12.5);
box(11.0, 2.55, 1.9, 1.0, "ILMU\n(online AI)", "7C2D12", "FFFFFF", 12.5);
box(4.2, 5.4, 2.7, 1.0, "ESP32 hub + LoRa\nBLE — pending", "F1F5F9", MUTED, 12.5);
const ln = (x1, y1, x2, y2, dash) => s.addShape(p.shapes.LINE, { x: x1, y: y1, w: x2 - x1, h: y2 - y1, line: { color: "94A3B8", width: 1.5, dashType: dash || "solid" } });
ln(2.05, 2.6, 2.05, 3.5);           // app <-> SQLite
ln(3.4, 2.1, 4.2, 2.1);             // app <-> simulator
ln(5.55, 2.6, 5.55, 3.5);           // app <-> local answers
ln(3.4, 3.05, 7.9, 3.05);           // app -> API
ln(10.4, 3.05, 11.0, 3.05);         // API -> ILMU
ln(5.55, 4.5, 5.55, 5.4, "dash");   // BLE pending
s.addText("Talks to the app over HTTPS; the ILMU API key stays on the server — never in the APK.", {
  x: 7.6, y: 4.3, w: 5.2, h: 0.8, fontSize: 13, color: TEXT, fontFace: F, margin: 0 });
s.addText("BLE integration is connectable but every physical operation is refused with protocol_unconfirmed until firmware details arrive.", {
  x: 7.6, y: 5.5, w: 5.2, h: 1.0, fontSize: 13, color: MUTED, fontFace: F, margin: 0 });
s.addNotes("Sources: README.md Architecture mermaid; docs/hardware-integration.md 'Missing firmware information'. Dashed line = pending BLE verification.");

// 5 — Demo flow
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "The demo: drop a reply, then recover it", "Source: README.md 'Try the simulator'; docs/release-checklist.md Journey C");
const demo = [
  ["Enable 'Drop next reply'", "More → toggle the simulator to swallow the hub's next confirmation."],
  ["Feed Feeder A", "Feeders → Feeder A → Manual feed → 20 g → Confirm."],
  ["Activity shows unknown", "The phone missed the acknowledgement, so the outcome is unknown — not failed."],
  ["Reconnect & reconcile", "The app retrieves the true outcome without sending another feed request."],
];
demo.forEach((d, i) => {
  const x = M + i * 3.13;
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x, y: 1.7, w: 2.85, h: 2.6, fill: { color: i === 3 ? ACCENT : (i === 2 ? "FEF3E2" : TINT) }, rectRadius: 0.08 });
  s.addShape(p.shapes.OVAL, { x: x + 0.2, y: 1.9, w: 0.55, h: 0.55, fill: { color: i === 3 ? "FFFFFF" : PRIMARY } });
  s.addText(String(i + 1), { x: x + 0.2, y: 1.9, w: 0.55, h: 0.55, fontSize: 20, bold: true, color: i === 3 ? ACCENT : "FFFFFF", align: "center", valign: "middle", fontFace: F, margin: 0 });
  s.addText([
    { text: d[0], options: { bold: true, fontSize: 15, color: i === 3 ? "FFFFFF" : INK, breakLine: true } },
    { text: d[1], options: { fontSize: 12.5, color: i === 3 ? "FFF7E6" : TEXT } },
  ], { x: x + 0.2, y: 2.6, w: 2.45, h: 1.6, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 5 });
});
s.addText("Why it matters: 'unknown' is honest — the app never guesses. Reconciliation is idempotent, so recovering a lost reply can never double-feed.", {
  x: M, y: 4.8, w: W - 2 * M, h: 0.9, fontSize: 16, color: TEXT, fontFace: F, margin: 0 });
s.addText([
  { text: "Try it: ", options: { bold: true, color: PRIM_D } },
  { text: "the APK installs standalone (no Expo Go); the dashboard reads 'Simulator · Hub connected' on first launch.", options: {} },
], { x: M, y: 5.8, w: W - 2 * M, h: 0.6, fontSize: 16, color: TEXT, fontFace: F, margin: 0 });
s.addNotes("Sources: README.md 4-step simulator walkthrough; release-checklist.md manual scenario 3 (Journey C).");

// 6 — Tech stack
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "Implementation & technology stack", "Source: mobile/package.json; services/askkina/requirements.txt; docs/hardware-integration.md");
const stack = [
  ["Mobile app", "React Native + Expo (Android; iOS bundle checked in CI). TypeScript-typed hub contract.", "mobile/, apps/mobile/"],
  ["Local data", "SQLite stores feed records, schedules and labels on the device — the app works with no network.", "mobile/backend/"],
  ["AskKina service", "Python 3.12 FastAPI. Route A: farm answers from phone context (zero AI calls). Route B/C: FAQ RAG and ILMU.", "services/askkina/"],
  ["BLE transport", "react-native-ble-plx 3.5.1 behind a capability gate; simulator and hardware share one adapter contract.", "mobile/esp32ble.js"],
  ["CI & delivery", "GitHub Actions: lint + tests + bundle checks; per-ABI signed APK artifacts (arm64-v8a, x86_64) with 30-day retention.", ".github/workflows/"],
];
stack.forEach((r, i) => {
  const y = 1.35 + i * 1.15;
  s.addText([
    { text: r[0], options: { bold: true, fontSize: 17, color: PRIM_D } },
  ], { x: M, y: y, w: 3.1, h: 0.9, fontFace: F, margin: 0, valign: "top" });
  s.addText([
    { text: r[1], options: { fontSize: 13.5, color: TEXT, breakLine: true } },
    { text: r[2], options: { fontSize: 11.5, color: MUTED } },
  ], { x: 3.8, y: y, w: 9.0, h: 1.0, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 4 });
  if (i < stack.length - 1) s.addShape(p.shapes.LINE, { x: M, y: y + 1.02, w: W - 2 * M, h: 0, line: { color: "E2E8F0", width: 1 } });
});
s.addNotes("Sources: README.md Development section; docs/hardware-integration.md confirmed specs table; services/README.md routing description.");

// 7 — Test evidence & limits
s = p.addSlide();
s.background = { color: BG };
titleBar(s, "Test evidence and honest limitations", "Source: docs/release-checklist.md (verified-automatically table)");
s.addChart(p.charts.BAR, [{
  name: "Automated tests passing",
  labels: ["Feeder backend", "BLE transport", "AskKina backend", "Offline FAQ", "Help server"],
  values: [5, 15, 51, 4, 1],
}], {
  x: M, y: 1.4, w: 7.0, h: 4.6, barDir: "bar",
  chartColors: [PRIMARY, PRIMARY, ACCENT, PRIMARY, PRIMARY],
  varyColors: true, showValue: true, dataLabelPosition: "outEnd", dataLabelColor: TEXT, dataLabelFontSize: 12,
  catAxisLabelColor: MUTED, valAxisLabelColor: MUTED, catAxisLabelFontSize: 12, valAxisLabelFontSize: 12,
  valGridLine: { color: "E2E8F0", size: 0.5 }, catGridLine: { style: "none" }, showLegend: false,
  chartArea: { fill: { color: "FFFFFF" } },
});
s.addText("Automated tests passing (per suite)", { x: M, y: 6.1, w: 7.0, h: 0.4, fontSize: 13, color: MUTED, fontFace: F, margin: 0, align: "center" });
s.addText([
  { text: "What CI covers", options: { bold: true, fontSize: 17, color: PRIM_D, breakLine: true } },
  { text: "Feed lifecycle, sync and reconciliation logic", options: { bullet: bu(), breakLine: true } },
  { text: "BLE transport and mode gating (simulated)", options: { bullet: bu(), breakLine: true } },
  { text: "AskKina validation, quota, farm queries, workflows", options: { bullet: bu(), breakLine: true } },
  { text: "Lint, format, Android + iOS bundle export", options: { bullet: bu(), breakLine: true } },
], { x: 7.9, y: 1.4, w: 5.0, h: 2.7, fontSize: 14, color: TEXT, fontFace: F, margin: 0, paraSpaceAfter: 6 });
s.addShape(p.shapes.ROUNDED_RECTANGLE, { x: 7.9, y: 4.35, w: 4.93, h: 2.3, fill: { color: "FEF3E2" }, rectRadius: 0.08 });
s.addText([
  { text: "What is NOT verified", options: { bold: true, fontSize: 16, color: "9A3412", breakLine: true } },
  { text: "Physical dispensing is disabled until the ESP32 firmware protocol is confirmed. The recovery flow is proven in simulation only; BLE UUIDs and payload formats are still unconfirmed placeholders.", options: { fontSize: 13.5, color: TEXT } },
], { x: 8.1, y: 4.55, w: 4.55, h: 1.9, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 6 });
s.addNotes("Source: docs/release-checklist.md 'Core functionality (verified automatically)' and docs/hardware-integration.md. Chart shows documented test counts (5+15+51+4+1 = 76 automated tests); AskKina backend highlighted as the largest suite.");

// 8 — Closing
s = p.addSlide();
s.background = { color: INK };
s.addText("Try the recovery flow yourself", { x: 0.9, y: 1.6, w: 11.5, h: 1.0, fontSize: 44, bold: true, color: "FFFFFF", fontFace: F, margin: 0 });
const nxt = [
  ["1", "Download the APK", "GitHub Actions → Android Build → Artifacts (arm64-v8a for phones)."],
  ["2", "Run the demo journey", "Drop next reply → feed → unknown → reconnect → reconciled."],
  ["3", "Ask AskKina", "Farm questions in English or Bahasa Melayu — most work offline."],
];
nxt.forEach((n, i) => {
  const x = 0.9 + i * 4.0;
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x, y: 3.2, w: 3.6, h: 2.2, fill: { color: "12494C" }, rectRadius: 0.08 });
  s.addText([
    { text: n[0] + ". " + n[1], options: { bold: true, fontSize: 17, color: "9BD5CF", breakLine: true } },
    { text: n[2], options: { fontSize: 13.5, color: "CBD5E1" } },
  ], { x: x + 0.25, y: 3.45, w: 3.1, h: 1.7, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 6 });
});
s.addText("Release target: 8 December 2026, 12:00 MYT · ILMUcode: Jom Bina", {
  x: 0.9, y: 6.0, w: 11.5, h: 0.5, fontSize: 15, color: "9BD5CF", fontFace: F, margin: 0 });
s.addShape(p.shapes.OVAL, { x: 11.5, y: 5.4, w: 1.3, h: 1.3, fill: { color: ACCENT, transparency: 40 } });
s.addNotes("Sources: README.md install steps; docs/release-checklist.md deadline line.");

p.writeFile({ fileName: ".ilmucode/runs/2026-12-06-PPT/IKAN-Feeder-Overview.pptx" }).then(f => console.log("written:", f));
