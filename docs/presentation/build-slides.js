// Builds AMENA_Presentation.pptx (and .pdf through Microsoft PowerPoint, if installed).
//   cd docs/presentation && npm install && npm run build
// 24 slides, 16:9 widescreen (13.33 x 7.5 in), clean academic look inspired by the Beamer
// "Metropolis" theme: white background, one navy for text, one orange accent (progress bar, key
// numbers, highlights), slide title + progress bar, light footer (AMENA, slide number), tables with
// light horizontal rules and alternating row shading, code in Consolas on a light grey background.
// Diagrams: slide versions in diagrams/ (node render-diagrams.js); the report keeps its own copies.
// Every figure on the slides comes from docs/results/ (see the report, docs/report/report.md).
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa6");

const DIR = __dirname;
const OUT = path.join(DIR, "AMENA_Presentation.pptx");
const OUT_PDF = path.join(DIR, "AMENA_Presentation.pdf");
const DIAG = path.join(DIR, "diagrams");

const THEME = {
  name: "AMENA Navy Yellow Blue",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "0B1A2E", lt1: "FFFFFF", dk2: "0B1A2E", lt2: "EEF3F8",
    accent1: "E8B20E", accent2: "0A6FD6", accent3: "44546A", accent4: "8A96A3", accent5: "D5DEE8", accent6: "FBEFCF",
    hlink: "0A6FD6", folHlink: "44546A",
  },
};
const HEX = THEME.colors;
const MONO = "Consolas"; // code and function names
const CODEBG = "E6EEF8"; // light grey behind inline code
const TERM = "081424", TERM_TXT = "EEF3F8"; // dark terminal boxes for commands

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.author = "Team AMENA";
pres.title = "AMENA – Accountable Multi-party Endorsement Network for Aid";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const ACC_TXT = "0A6FD6", ACC_LIGHT = "E8B20E", SKY = "249DE0", ORANGE = "FF8A1F"; // highlighted words on light backgrounds are blue; yellow text only on navy
const NAVY = C.text1, ACC = C.accent1, TEAL = C.accent2, MUTED = C.accent3, PALE = C.accent4, RULE = C.accent5, SHADE = C.background2, WHITE = C.background1, WARM = C.accent6;

// ------------------------------------------------------------------ layouts
const W = 13.333, MX = 0.65, CW = W - 2 * MX, BAR_Y = 1.08, BAR_H = 0.07, FOOT_Y = 7.05;
pres.defineSlideMaster({
  title: "AMENA_TITLE",
  background: { color: HEX.dk1 },
  objects: [
    { rect: { x: 0, y: 0, w: 0.28, h: 7.5, fill: { color: HEX.accent1 } } },
    { rect: { x: 0, y: 7.2, w: 13.333, h: 0.3, fill: { color: "16263F" } } },
    { placeholder: { options: { name: "title", type: "title", x: 0.9, y: 1.1, w: 11.5, h: 1.15, fontSize: 72, bold: true, color: WHITE, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.9, y: 2.35, w: 11.5, h: 0.6, fontSize: 26, color: WHITE, align: "left", valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "AMENA_FRAME",
  background: { color: HEX.lt1 },
  objects: [
    { rect: { x: 0, y: 0, w: W, h: BAR_Y, fill: { color: HEX.dk1 } } },
    { rect: { x: 0, y: BAR_Y, w: W, h: BAR_H, fill: { color: "2A3B55" } } },
    { placeholder: { options: { name: "title", type: "title", x: MX, y: 0.12, w: CW, h: 0.86, fontSize: 30, bold: true, color: WHITE, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { text: { text: "AMENA", options: { x: MX, y: FOOT_Y, w: 3, h: 0.3, fontSize: 11, color: HEX.accent3, align: "left", valign: "middle", margin: 0 } } },
  ],
  slideNumber: { x: W - MX - 1.0, y: FOOT_Y, w: 1.0, h: 0.3, fontSize: 11, color: HEX.accent3, align: "right", valign: "middle" },
});

// ------------------------------------------------------------------ helpers
async function icon(Comp, hex, size = 256) {
  if (!Comp) throw new Error("missing icon");
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + hex, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}
async function glyph(slide, Comp, x, y, d, name, hex = HEX.dk1) {
  slide.addImage({ data: await icon(Comp, hex), x, y, w: d, h: d, objectName: name + " icon", altText: "" });
}
async function badge(slide, Comp, x, y, d, name, fill = HEX.accent1, hex = "FFFFFF") {
  if (fill === HEX.accent1 && hex === "FFFFFF") hex = HEX.dk1; // navy icon on yellow
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: name + " circle" });
  const pad = d * 0.24;
  slide.addImage({ data: await icon(Comp, hex), x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad, objectName: name + " icon", altText: "" });
}
function imgSize(file) { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
function fitImage(slide, file, x, y, maxW, maxH, name, alt) {
  const { w, h } = imgSize(file);
  const k = Math.min(maxW / w, maxH / h);
  const Wd = w * k, Hd = h * k;
  slide.addImage({ path: file, x: x + (maxW - Wd) / 2, y: y + (maxH - Hd) / 2, w: Wd, h: Hd, objectName: name, altText: alt });
}
// Grey (muted) text below 18 pt is set one point larger so it stays readable from the back of the room.
const text = (slide, t, o = {}) => {
  const fs = o.fontSize || 18;
  return slide.addText(t, { isTextBox: true, fontSize: 18, color: NAVY, valign: "top", margin: 0, ...o, ...(o.color === MUTED && fs < 18 ? { fontSize: fs + 1 } : {}) });
};
const code = (t, o = {}) => ({ text: t, options: { fontFace: MONO, fontSize: 14, highlight: CODEBG, ...o } });
const rect = (slide, x, y, w, h, fill, name) => slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { type: "none" }, objectName: name });
const accentBar = (slide, x, y, h, name, color = ACC) => rect(slide, x, y, 0.07, h, color, name);
// Card: tinted panel; "warm" = light orange, otherwise light navy; optional coloured top or left edge.
function card(slide, x, y, w, h, name, o = {}) {
  rect(slide, x, y, w, h, o.warm ? WARM : SHADE, name);
  if (o.top) rect(slide, x, y, w, 0.07, o.top, name + " edge");
  if (o.left) rect(slide, x, y, 0.07, h, o.left, name + " edge");
}
function terminal(slide, lines, x, y, w, h, name, fontSize = 15) {
  rect(slide, x, y, w, h, TERM, name + " panel");
  [HEX.accent1, ORANGE, HEX.accent2].forEach((c, i) => slide.addShape(pres.shapes.OVAL, { x: x + 0.18 + i * 0.22, y: y + 0.14, w: 0.13, h: 0.13, fill: { color: c }, line: { type: "none" }, objectName: `${name} dot ${i + 1}` }));
  text(slide, lines.map((l, k) => ({ text: l, options: { breakLine: k < lines.length - 1 } })), { x: x + 0.22, y: y + 0.42, w: w - 0.35, h: h - 0.5, fontSize, fontFace: MONO, color: TERM_TXT, paraSpaceAfter: 3, objectName: name + " text" });
}
function heading(slide, t, x, y, w, o = {}) { text(slide, t, { x, y, w, h: 0.4, fontSize: 20, bold: true, valign: "middle", ...o }); }
// Itemize with small triangle bullets; an item is a string, or { b: "bold lead", t: "rest", lvl: 1, mono: true }.
function bullets(slide, items, o) {
  const runs = [];
  items.forEach((it, k) => {
    const last = k === items.length - 1;
    const item = typeof it === "string" ? { t: it } : it;
    const para = { bullet: { code: item.lvl ? "2013" : "25B8", indent: 16 }, indentLevel: item.lvl || 0 };
    const body = item.mono ? { fontFace: MONO, highlight: CODEBG } : {};
    if (item.b) {
      runs.push({ text: item.b + (item.t ? " " : ""), options: { ...para, bold: true, color: o.leadColor || NAVY, breakLine: !item.t && !last } });
      if (item.t) runs.push({ text: item.t, options: { breakLine: !last } });
    } else runs.push({ text: item.t, options: { ...para, ...body, breakLine: !last } });
  });
  const { leadColor, ...rest } = o;
  text(slide, runs, { fontSize: 18, paraSpaceAfter: 6, ...rest });
}
// Table: light horizontal rules only, alternating very light row shading, no vertical lines.
function table(slide, header, rows, o) {
  const strong = { type: "solid", pt: 1.25, color: HEX.dk1 }, rule = { type: "solid", pt: 0.5, color: HEX.accent5 }, none = { type: "none" };
  const cell = (c, extra) => {
    const t = typeof c === "object" && c !== null && "text" in c ? c : { text: String(c), options: {} };
    return { text: t.text, options: { valign: "middle", ...extra, ...t.options } };
  };
  const data = [header.map((h) => cell(h, { bold: true, color: "FFFFFF", fill: { color: HEX.dk1 }, border: [none, none, strong, none] }))];
  rows.forEach((r, i) => {
    const b = [none, none, i === rows.length - 1 ? strong : rule, none];
    data.push(r.map((c) => cell(c, { border: b, fill: { color: i % 2 === 0 ? HEX.lt2 : HEX.lt1 } })));
  });
  slide.addTable(data, { fontSize: 14, color: HEX.dk1, margin: [3, 7, 3, 7], ...o });
}
function notes(slide, speaker, time, lines) { slide.addNotes(`[${speaker} · about ${time}]\n` + lines.join("\n")); }
const ROUA = "Roua Smida", KOUSSAY = "Koussay Ghanmi", ROOYA = "Rooya Jelassi", GHAYTH = "Ghayth Hajji";
const chartText = { titleFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt", catAxisLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt" };

// ------------------------------------------------------------------ slides
const PLAN = [];
const add = (sec, fn, master = "AMENA_FRAME") => PLAN.push({ sec, fn, master });

// 1. Title
add("Introduction", async (s) => {
  s.addText("AMENA", { placeholder: "title" });
  s.addText("Accountable Multi-party Endorsement Network for Aid", { placeholder: "body" });
  text(s, "Every dinar, traced.", { x: 0.9, y: 3.05, w: 11.5, h: 0.55, fontSize: 30, bold: true, italic: true, color: ACC_LIGHT, objectName: "Tagline" });
  rect(s, 0.9, 3.8, 3.2, 0.06, ACC, "Title rule");
  text(s, "A federated blockchain for traceable charity donations in Tunisia", { x: 0.9, y: 4.05, w: 11.5, h: 0.45, fontSize: 22, color: SKY, objectName: "Subtitle" });
  text(s, "Roua Smida  ·  Ghayth Hajji  ·  Koussay Ghanmi  ·  Rooya Jelassi", { x: 0.9, y: 4.85, w: 11.5, h: 0.45, fontSize: 22, bold: true, color: WHITE, objectName: "Authors" });
  text(s, "Blockchain course  ·  Tunis Business School  ·  December 2026", { x: 0.9, y: 5.38, w: 11.5, h: 0.4, fontSize: 18, color: "DCE3EE", objectName: "Institute and date" });
  notes(s, ROUA, "20 s", [
    "Good morning. We are team AMENA: Roua Smida, Ghayth Hajji, Koussay Ghanmi and Rooya Jelassi.",
    "AMENA stands for Accountable Multi-party Endorsement Network for Aid, and our tagline is 'Every dinar, traced'. The name also comes from the Tunisian word 'amena': trust, safekeeping.",
    "AMENA is a federated blockchain that traces charity donations in Tunisia, from the donor's payment to the goods delivered. In Parts 1 and 2 it was called 'Transparent Charity Donations'.",
  ]);
}, "AMENA_TITLE");

// 2. Outline
add("Introduction", async (s) => {
  s.addText("Outline", { placeholder: "title" });
  const rows = [
    ["Problem, solution, why federated, how the smart contracts work together", "and how each business rule becomes a contract check"],
    ["Design and development", "assets, the three smart contracts, QBFT consensus, framework study"],
    ["Scenario and live demo", "pay a supplier only after verified delivery, on a 4-validator Besu network"],
    ["Evaluation and conclusion", "security audit v1 vs v2, AI tools, KPIs, limits"],
  ];
  const fills = [HEX.accent1, HEX.dk1, HEX.accent2, HEX.dk1];
  rows.forEach((r, i) => {
    const y = 1.45 + i * 1.2;
    card(s, MX, y, CW, 1.05, `Outline card ${i + 1}`, { left: fills[i] });
    s.addShape(pres.shapes.OVAL, { x: MX + 0.3, y: y + 0.2, w: 0.65, h: 0.65, fill: { color: fills[i] }, line: { type: "none" }, objectName: `Outline ball ${i + 1}` });
    text(s, String(i + 1), { x: MX + 0.3, y: y + 0.2, w: 0.65, h: 0.65, fontSize: 24, bold: true, color: fills[i] === HEX.accent1 ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Outline number ${i + 1}` });
    text(s, r[0], { x: 1.85, y: y + 0.1, w: W - MX - 1.85 - 0.3, h: 0.48, fontSize: 22, bold: true, valign: "middle", objectName: `Outline item ${i + 1}` });
    text(s, r[1], { x: 1.85, y: y + 0.56, w: W - MX - 1.85 - 0.3, h: 0.38, fontSize: 18, italic: true, color: MUTED, objectName: `Outline detail ${i + 1}` });
  });
  text(s, "Questions after the talk.", { x: MX, y: 6.38, w: 6, h: 0.4, fontSize: 18, italic: true, color: MUTED, objectName: "Outline note" });
  notes(s, ROUA, "25 s", [
    "Our talk follows the three phases of the assignment: design, development and evaluation.",
    "I will present the problem, our solution, why we chose a federated blockchain, and how our three smart contracts work together to enforce the business rules.",
    "Koussay will then present the assets, each contract in detail, the consensus and the framework study. Rooya will walk through our scenario and run a live demo on a 4-validator Besu network. Ghayth will present the security audit, the KPIs and our conclusions. Questions at the end.",
  ]);
});

// 3. Problem
add("Introduction", async (s) => {
  s.addText("The problem: donors cannot see where the money goes", { placeholder: "title" });
  const probs = [
    [fa.FaMaskFace, "Fake campaigns", "Fraudulent organisations raise money for projects that do not exist"],
    [fa.FaArrowRightArrowLeft, "Diverted funds", "Money spent on overhead or on other purposes than promised"],
    [fa.FaFileInvoiceDollar, "Fake invoices", "Inflated or fictitious invoices; collusion between NGO staff and suppliers"],
    [fa.FaEyeSlash, "Weak reporting", "No standard, verifiable record of what was bought and delivered"],
  ];
  const cw = (CW - 3 * 0.25) / 4;
  for (let i = 0; i < 4; i++) {
    const x = MX + i * (cw + 0.25);
    card(s, x, 1.4, cw, 3.05, `Problem ${i + 1} card`, { top: ACC });
    await badge(s, probs[i][0], x + 0.25, 1.75, 0.7, `Problem ${i + 1}`, HEX.dk1);
    text(s, probs[i][1], { x: x + 0.25, y: 2.6, w: cw - 0.4, h: 0.4, fontSize: 21, bold: true, objectName: `Problem ${i + 1} title` });
    text(s, probs[i][2], { x: x + 0.25, y: 3.05, w: cw - 0.35, h: 1.35, fontSize: 17, color: MUTED, objectName: `Problem ${i + 1} text` });
  }
  card(s, MX, 4.62, CW, 2.25, "Constraints panel", { warm: true, left: ACC });
  await badge(s, fa.FaScaleBalanced, MX + 0.35, 4.78, 0.55, "Constraints", HEX.accent1);
  heading(s, "Constraints in Tunisia", MX + 1.1, 4.85, CW - 1.4, { objectName: "Constraints title" });
  bullets(s, [
    { b: "Law:", t: "associations (Decree-Law 2011-88), personal data (Organic Law 2004-63), anti-money-laundering duties on banks" },
    { b: "Therefore:", t: "real money stays in the banking system, and personal data stays off any shared ledger" },
  ], { x: MX + 1.1, y: 5.38, w: CW - 1.4, h: 1.35, paraSpaceAfter: 8 });
  notes(s, ROUA, "45 s", [
    "Donors to Tunisian charities rarely know whether their money reached the organisation they chose, whether it was spent on the promised project, and whether the goods were delivered.",
    "In Part 1 we listed four problems: fake campaigns, diverted funds, fake or inflated invoices, often through collusion between NGO staff and suppliers, and weak reporting. Each one reduces trust, and honest charities suffer with the dishonest ones.",
    "The law adds two constraints: Decree-Law 2011-88 for associations, Organic Law 2004-63 for personal data, and anti-money-laundering duties on banks. So real money must stay in the banking system, and personal data must stay off any shared ledger.",
  ]);
});

// 4. Solution
add("Introduction", async (s) => {
  s.addText("The solution: a shared ledger no single organisation controls", { placeholder: "title" });
  card(s, MX, 1.45, CW, 1.3, "Core rule panel", { warm: true, left: ACC });
  text(s, "Core rule (implemented scenario)", { x: MX + 0.35, y: 1.55, w: CW - 0.5, h: 0.32, fontSize: 16, bold: true, color: ACC_TXT, objectName: "Core rule label" });
  text(s, [{ text: "A supplier is paid ", options: {} }, { text: "only after", options: { bold: true, color: ACC_TXT } },
    { text: " an independent representative confirms the delivery and the invoice is verified.", options: {} }],
  { x: MX + 0.35, y: 1.88, w: CW - 0.5, h: 0.8, fontSize: 22, italic: true, valign: "middle", objectName: "Rule" });
  const steps = ["Order issued", "Delivery co-signed", "Invoice verified", "Payment approved", "Bank settles"];
  const fills = [HEX.dk1, HEX.accent1, HEX.dk1, HEX.dk1, HEX.accent2];
  for (let i = 0; i < steps.length; i++) {
    const x = MX + i * 2.37;
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 3.0, w: 2.6, h: 0.85,
      fill: { color: fills[i] }, line: { type: "none" }, objectName: `Step ${i + 1}` });
    text(s, steps[i], { x: x + (i ? 0.4 : 0.15), y: 3.0, w: 2.05, h: 0.85, fontSize: 15, bold: true, color: fills[i] === HEX.accent1 ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Step ${i + 1} label` });
  }
  text(s, "Treasurer approves; strictly above 1,000 TND the independent controller co-signs", { x: MX + 3 * 2.37, y: 3.92, w: 4.95, h: 0.55, fontSize: 15, italic: true, color: MUTED, align: "center", objectName: "Approval note" });
  const facts = [
    [fa.FaBuildingColumns, "No cryptocurrency", "Real TND moves through the partner bank; gas price is 0"],
    [fa.FaUserShield, "No personal data on-chain", "Documents stay off-chain; only their SHA-256 hash is stored"],
    [fa.FaFileSignature, "Every step signed", "By the responsible person; final once recorded"],
  ];
  const cw = (CW - 2 * 0.25) / 3;
  for (let i = 0; i < 3; i++) {
    const x = MX + i * (cw + 0.25);
    card(s, x, 4.5, cw, 1.55, `Fact ${i + 1} card`);
    await badge(s, facts[i][0], x + 0.2, 4.62, 0.5, `Fact ${i + 1}`, i === 0 ? HEX.accent2 : HEX.dk1);
    text(s, facts[i][1], { x: x + 0.82, y: 4.62, w: cw - 0.95, h: 0.5, fontSize: 19, bold: true, valign: "middle", objectName: `Fact ${i + 1} title` });
    text(s, facts[i][2], { x: x + 0.2, y: 5.2, w: cw - 0.4, h: 0.8, fontSize: 17, color: MUTED, objectName: `Fact ${i + 1} text` });
  }
  text(s, "Honest limit: the ledger proves who confirmed what, and when; not that the goods arrived (oracle problem). Hence independent confirmations.",
    { x: MX, y: 6.2, w: CW, h: 0.6, fontSize: 16, italic: true, color: MUTED, objectName: "Oracle note" });
  notes(s, ROUA, "50 s", [
    "AMENA is a shared ledger that no single organisation controls. Its participants are the network members who run the nodes, two NGOs, the partner bank and the regulator, plus an independent controller and auditor, and the app users: donors, suppliers and beneficiary representatives.",
    "Our core rule, and the scenario we implemented: a supplier is paid only after an independent representative confirms the delivery and the invoice is verified. Then the treasurer approves, strictly above 1,000 TND the controller co-signs, and only the bank settles.",
    "Three principles: no cryptocurrency, real dinars move through the bank; no personal data on-chain, only document hashes; and every step is signed.",
    "One honest limit: the ledger proves who confirmed what and when, not that the food arrived. That is the oracle problem, and it is why confirmations come from independent parties.",
  ]);
});

// 5. Why federated
add("Design", async (s) => {
  s.addText("Why a federated (consortium) blockchain", { placeholder: "title" });
  const cols = [
    ["Public", fa.FaGlobe, [["Anonymous participants"], ["All data visible to everyone"], ["Fees paid in cryptocurrency"]], false, "✗"],
    ["Private", fa.FaBuilding, [["One operator controls the ledger"], ["It can rewrite or hide records"], ["The trust problem remains"]], false, "✗"],
    ["Federated", fa.FaHandshake, [["Known, accountable members"], ["No single party can rewrite: ", "3\u00A0of\u00A04", " validators"], ["No fees, immediate finality"]], true, "✓"],
  ];
  const cw = (CW - 2 * 0.3) / 3;
  for (let i = 0; i < 3; i++) {
    const [name, ic, items, good, mark] = cols[i];
    const x = MX + i * (cw + 0.3);
    card(s, x, 1.45, cw, 4.55, `${name} card`, good ? { warm: true, top: ACC } : { top: PALE });
    await badge(s, ic, x + cw / 2 - 0.42, 1.75, 0.84, name, good ? HEX.accent1 : HEX.accent4);
    text(s, name, { x, y: 2.7, w: cw, h: 0.5, fontSize: 26, bold: true, color: good ? ACC_TXT : MUTED, align: "center", objectName: `${name} title` });
    const runs = [];
    items.forEach((it, k) => {
      runs.push({ text: `${mark}  `, options: { color: good ? TEAL : PALE, bold: true } });
      it.forEach((part, j) => runs.push({ text: part, options: { bold: good, color: j === 1 ? ACC_TXT : good ? NAVY : MUTED, breakLine: j === it.length - 1 && k < items.length - 1 } }));
    });
    text(s, runs, { x: x + 0.3, y: 3.4, w: cw - 0.5, h: 2.5, fontSize: 18, paraSpaceAfter: 12, objectName: `${name} points` });
  }
  text(s, "A shared, replicated, permissioned ledger among organisations that check each other.", { x: MX, y: 6.2, w: CW, h: 0.45, fontSize: 18, italic: true, color: MUTED, align: "center", objectName: "Federated note" });
  notes(s, ROUA, "40 s", [
    "Why a federated blockchain? We compared the three types from Chapter 2.",
    "A public chain fails: participants are anonymous, everyone sees all the data, and fees are paid in a cryptocurrency, whose use for payments is unclear in Tunisian law.",
    "A private chain run by the bank or by one NGO brings back the problem we want to solve: that operator could alter its own records.",
    "A federated chain gives known organisations that check each other: a block needs 3 of the 4 validators, there are no fees, and finality is immediate. On this ledger, the rules are enforced by smart contracts, so let me show how they work together.",
  ]);
});

// 6. How the 3 smart contracts work together
add("Design", async (s) => {
  s.addText("How the 3 smart contracts work together", { placeholder: "title" });
  const LN = (o) => ({ color: HEX.dk1, width: 1.75, ...o });
  card(s, MX, 1.45, CW, 0.5, "Callers", { warm: true, left: ACC });
  text(s, "Signed transactions from accounts that hold a role", { x: MX, y: 1.45, w: CW, h: 0.5, fontSize: 18, italic: true, align: "center", valign: "middle", objectName: "Callers label" });
  const BW = 3.0, BX = [MX, MX + (CW - BW) / 2, MX + CW - BW], BY = 2.3, BH = 2.95, TH = 0.5;
  BX.forEach((x, i) => s.addShape(pres.shapes.LINE, { x: x + BW / 2, y: 1.95, w: 0, h: BY - 1.95, line: LN({ endArrowType: "triangle" }), objectName: `Call arrow ${i + 1}` }));
  const boxes = [
    ["AmenaPayments", ["requestPayment", "approveAsTreasurer", "approveAsController", "rejectPayment", "settlePayment"]],
    ["AmenaProcurement", ["createOrder, acceptOrder", "submitDeliveryReceipt", "confirmDelivery", "disputeDelivery", "resolveDispute", "submitInvoice", "verifyInvoice", "isPayable (view)", "getOrder (view)"]],
    ["AmenaRoles", ["grantRole, revokeRole", "hasRole (view)", "exclusive roles", "(RoleConflict)"]],
  ];
  boxes.forEach(([name, fns], i) => {
    rect(s, BX[i], BY, BW, BH, SHADE, `${name} body`);
    rect(s, BX[i], BY, BW, TH, i === 0 ? ACC : NAVY, `${name} header`);
    text(s, name, { x: BX[i] + 0.15, y: BY, w: BW - 0.3, h: TH, fontSize: 18, bold: true, color: i === 0 ? NAVY : WHITE, valign: "middle", objectName: `${name} title` });
    text(s, fns.map((f, k) => ({ text: f, options: { breakLine: k < fns.length - 1 } })), { x: BX[i] + 0.15, y: BY + TH + 0.1, w: BW - 0.3, h: BH - TH - 0.15, fontSize: 14, fontFace: MONO, lineSpacingMultiple: 0.95, objectName: `${name} functions` });
  });
  const AY = BY + 1.25;
  [[0, "isPayable()", "getOrder()"], [1, "hasRole()", ""]].forEach(([i, l1, l2]) => {
    const x0 = BX[i] + BW, x1 = BX[i + 1];
    s.addShape(pres.shapes.LINE, { x: x0, y: AY, w: x1 - x0, h: 0, line: LN({ endArrowType: "triangle" }), objectName: `Read arrow ${i + 1}` });
    text(s, l1, { x: x0, y: AY - 0.38, w: x1 - x0, h: 0.32, fontSize: 15, fontFace: MONO, bold: true, color: ACC_TXT, align: "center", valign: "bottom", objectName: `Read label ${i + 1}` });
    if (l2) text(s, l2, { x: x0, y: AY + 0.06, w: x1 - x0, h: 0.32, fontSize: 15, fontFace: MONO, bold: true, color: ACC_TXT, align: "center", objectName: `Read label ${i + 1}b` });
  });
  const LY = BY + BH + 0.22, xa = BX[0] + BW / 2, xb = BX[2] + BW / 2;
  s.addShape(pres.shapes.LINE, { x: xa, y: BY + BH, w: 0, h: 0.22, line: LN(), objectName: "Roles link down" });
  s.addShape(pres.shapes.LINE, { x: xa, y: LY, w: xb - xa, h: 0, line: LN(), objectName: "Roles link across" });
  s.addShape(pres.shapes.LINE, { x: xb, y: BY + BH, w: 0, h: 0.22, flipV: true, line: LN({ endArrowType: "triangle" }), objectName: "Roles link up" });
  text(s, [{ text: "hasRole()", options: { fontFace: MONO, bold: true, color: ACC_TXT } }, { text: "  every restricted function checks the caller's role (and that the supplier is not suspended)", options: { italic: true, color: MUTED } }],
    { x: xa, y: LY + 0.05, w: xb - xa, h: 0.32, fontSize: 15, align: "center", objectName: "Roles link label" });
  const facts = [
    ["One-way", "Payments → Procurement → Roles; never the reverse"],
    ["Read-only cross-contract calls", "only view functions: no reentrancy surface"],
    ["An event on every state change", "e.g. PaymentRequested, DeliveryConfirmed: the audit trail"],
  ];
  facts.forEach((f, i) => {
    const x = MX + i * 4.09;
    card(s, x, 5.92, 3.85, 1.03, `Interaction fact ${i + 1} card`, { top: i === 0 ? ACC : i === 1 ? TEAL : NAVY });
    text(s, f[0], { x: x + 0.18, y: 6.02, w: 3.55, h: 0.32, fontSize: 16, bold: true, objectName: `Interaction fact ${i + 1} title` });
    text(s, f[1], { x: x + 0.18, y: 6.34, w: 3.55, h: 0.55, fontSize: 15, color: MUTED, objectName: `Interaction fact ${i + 1} text` });
  });
  notes(s, ROUA, "55 s", [
    "We implemented three smart contracts, and this is how they work together.",
    "Every action is a signed transaction from an account that holds a role. AmenaProcurement manages orders and evidence: the order, the delivery receipt and its co-signature, the invoice. AmenaPayments manages payments: request, approvals, rejection and bank settlement. AmenaRoles is the role registry.",
    "The calls between them go one way. When a payment is requested, AmenaPayments reads isPayable and getOrder from AmenaProcurement: is the order delivered and the invoice verified, and what is the amount and the supplier. Both contracts call hasRole on AmenaRoles in every restricted function.",
    "These cross-contract calls are read-only, so there is no reentrancy surface. And every state change emits an event, for example PaymentRequested or DeliveryConfirmed: that is the audit trail anyone in the consortium can replay.",
  ]);
});

// 7. From business rule to smart contract check
add("Design", async (s) => {
  s.addText("From business rule to smart contract check", { placeholder: "title" });
  const M = (t) => code(t);
  const E = (t) => code(t, { bold: true });
  const FN = (...ls) => ({ text: ls.map((l, k) => code(l, { breakLine: k < ls.length - 1 })), options: {} });
  table(s, ["Business rule", "Contract.function", "If broken (error)"], [
    ["Pay only after verified delivery (delivered and invoice verified)", M("AmenaPayments.requestPayment"), E("OrderNotPayable")],
    ["Only the named representative confirms the delivery", M("AmenaProcurement.confirmDelivery"), E("NotOrderBeneficiaryRep")],
    ["The requester cannot approve their own request", M("AmenaPayments.approveAsTreasurer"), E("RequesterCannotApprove")],
    ["Strictly above 1,000 TND the controller must also approve, and differ from the treasurer", M("AmenaPayments.approveAsController"), E("ControllerMustDifferFromTreasurer")],
    ["One payment per order", M("AmenaPayments.requestPayment"), E("PaymentAlreadyExists")],
    ["Only the bank settles, with its reference hash", M("AmenaPayments.settlePayment"), E("MissingRole")],
    ["A suspended supplier is not paid", FN("AmenaPayments.requestPayment", "AmenaPayments.settlePayment"), E("SupplierSuspended")],
  ], { x: MX, y: 1.4, w: CW, colW: [4.35, 3.75, 3.933], fontSize: 15, margin: [6, 7, 6, 7] });
  card(s, MX, 6.0, CW, 0.88, "Revert panel", { warm: true, left: ACC });
  text(s, [{ text: "A broken rule reverts the whole transaction: ", options: { bold: true } },
    { text: "no state change, and the attempt is still visible (demo step [4]: OrderNotPayable). Above 1,000 TND, a payment without the controller's approval stays Requested and cannot be settled.", options: { color: MUTED } }],
  { x: MX + 0.3, y: 6.0, w: CW - 0.5, h: 0.88, fontSize: 16, valign: "middle", objectName: "Revert note" });
  notes(s, ROUA, "1 min 5 s", [
    "This table is the heart of our design: each business rule from Part 2 becomes a check in a smart contract function, with a named error when the rule is broken.",
    "Pay only after verified delivery: requestPayment asks AmenaProcurement whether the order is payable, otherwise OrderNotPayable. Only the named representative can confirm the delivery: confirmDelivery, otherwise NotOrderBeneficiaryRep.",
    "The requester cannot approve: RequesterCannotApprove. Strictly above 1,000 TND the controller must also approve, and must be a different person from the treasurer: ControllerMustDifferFromTreasurer. One payment per order: PaymentAlreadyExists. Only the bank settles: MissingRole for anyone else. And since the audit, a suspended supplier is not paid: SupplierSuspended, checked at request and at settlement.",
    "When a rule is broken, the whole transaction reverts and nothing changes, but the attempt is visible. Rooya will show one live.",
    "Handover: Koussay will now present the assets, each smart contract in detail, the consensus and the framework study.",
  ]);
});

// 8. Assets
add("Design", async (s) => {
  s.addText("Assets: on-chain attributes and states", { placeholder: "title" });
  const D = (t) => ({ text: t, options: { italic: true, color: HEX.accent3 } });
  const I = (t) => ({ text: t, options: { bold: true, color: ACC_TXT } });
  table(s, ["Asset", "Main on-chain attributes", "States"], [
    [I("Purchase order"), "orderId, campaignId, allocationId, issuedBy, supplier, beneficiaryRep, totalAmount, itemsHash, receiptHash + status, invoiceHash + status", "Issued, Accepted, Delivered, Cancelled; evidence: None, Submitted, Verified, Disputed, Rejected"],
    [I("Payment"), "paymentId, orderId, supplier, amount (copied from the order), requestedBy, treasurer / controller approval, needsController, bankReferenceHash", "Requested, Approved, Settled, Rejected"],
    [I("Supplier"), "approval by the bank = holding SUPPLIER_ROLE; suspension = revocation", "Approved, Suspended"],
    [D("Campaign"), D("campaignId, purposeHash, ngoId, targetAmount, dates"), D("Draft, Active, Suspended, Closed")],
    [D("Donation"), D("donationId, campaignId, donorPseudonym, amount, bankReferenceHash"), D("Confirmed, Refunded")],
    [D("Allocation, milestone, audit attestation"), D("ceiling and spent amount; confirmations; auditor opinion + reportHash"), D("design only")],
  ], { x: MX, y: 1.45, w: CW, colW: [2.45, 5.95, 3.633], fontSize: 15, margin: [5, 7, 5, 7] });
  card(s, MX, 6.08, CW, 0.8, "Assets note panel", { left: ACC });
  text(s, [{ text: "Implemented ", options: { bold: true, color: ACC_TXT } }, { text: "(highlighted) and ", options: {} }, { text: "design only", options: { italic: true, color: MUTED } },
    { text: ". Amounts in millimes (1 TND = 1,000), so no decimals. Documents stay off-chain; only their SHA-256 hash is stored.", options: {} }],
  { x: MX + 0.3, y: 6.12, w: CW - 0.5, h: 0.72, fontSize: 16, valign: "middle", objectName: "Assets note" });
  notes(s, KOUSSAY, "45 s", [
    "Part 2 defined seven assets. On-chain we keep only the fields needed to enforce the rules; descriptive data, like item lists or documents, stays off-chain behind a hash.",
    "Three assets are implemented. The purchase order, with its delivery receipt and invoice evidence, each with its own status. The payment, whose amount is copied from the order, never typed by a person. And the supplier, whose approval by the bank is simply holding the supplier role; suspension is revocation.",
    "Campaign, donation, budget allocation, milestone and audit attestation are designed but not implemented in this prototype.",
    "All amounts are integers in millimes, 1 TND is 1,000 millimes, so there are no decimals and no rounding.",
  ]);
});

// 9. Contracts overview
add("Design", async (s) => {
  s.addText("Smart contracts: design and implemented subset", { placeholder: "title" });
  text(s, [{ text: "Design: ", options: { bold: true } }, { text: "Campaign, Donation, Procurement, Payment, Audit + role registry.  ", options: { color: MUTED } },
    { text: "Implemented for the scenario: ", options: { bold: true } }, { text: "3 contracts, Solidity 0.8.28 + OpenZeppelin.", options: { color: MUTED } }],
  { x: MX, y: 1.4, w: CW, h: 0.7, fontSize: 18, objectName: "Contracts intro" });
  fitImage(s, path.join(DIAG, "contracts-simple.png"), MX, 2.15, CW, 3.6, "Contracts diagram",
    "Accounts call AmenaProcurement and AmenaPayments; AmenaPayments reads isPayable and getOrder from AmenaProcurement; both read roles from AmenaRoles");
  const facts = [
    ["One-way dependencies", "Payments → Procurement → Roles"],
    ["Read-only cross-contract calls", "isPayable, getOrder, hasRole: no reentrancy surface"],
    ["Events and custom errors", "every state change emits an event: the audit trail"],
  ];
  facts.forEach((f, i) => {
    const x = MX + i * 4.09;
    card(s, x, 5.88, 3.85, 1.05, `Contract fact ${i + 1} card`, { top: i === 0 ? ACC : i === 1 ? TEAL : NAVY });
    text(s, f[0], { x: x + 0.22, y: 5.98, w: 3.5, h: 0.35, fontSize: 18, bold: true, objectName: `Contract fact ${i + 1} title` });
    text(s, f[1], { x: x + 0.22, y: 6.33, w: 3.5, h: 0.55, fontSize: 16, color: MUTED, objectName: `Contract fact ${i + 1} text` });
  });
  notes(s, KOUSSAY, "40 s", [
    "The design has five business contracts plus a role registry. The assignment asks for one scenario, so we implemented three contracts, in Solidity 0.8.28 with OpenZeppelin.",
    "The accounts on the left call two contracts: AmenaProcurement for orders and evidence, AmenaPayments for payments. Both read roles from AmenaRoles.",
    "Three properties. Dependencies go one way: Payments reads Procurement, Procurement reads Roles, never the reverse. All calls between contracts are read-only, so there is no reentrancy surface. And every state change emits an event, which is the audit trail; errors are custom errors.",
    "Let me show each contract.",
  ]);
});

// 10. AmenaRoles
add("Design", async (s) => {
  s.addText("AmenaRoles: who may do what", { placeholder: "title" });
  const F = (t) => code(t);
  table(s, ["Function", "Who may call", "Effect"], [
    [F("grantRole(role, account)"), "admin of the role", "assign a role; the bank approves a supplier"],
    [F("revokeRole(role, account)"), "admin of the role", "remove a role; the bank suspends a supplier"],
    [F("renounceRole(role, self)"), "the account itself", "give up its own role"],
    [F("hasRole(role, account)"), "anyone (view)", "read by the two other contracts"],
  ], { x: MX, y: 1.45, w: 7.4, colW: [3.2, 1.85, 2.35], fontSize: 15, margin: [5, 7, 5, 7] });
  heading(s, "Roles (OpenZeppelin AccessControl)", MX, 4.35, 7.4, { fontSize: 18, objectName: "Role list title" });
  const pairs = [["NGO_FINANCE_ROLE", "TREASURER_ROLE"], ["BANK_ROLE", "CONTROLLER_ROLE"], ["SUPPLIER_ROLE", "BENEFICIARY_REP_ROLE"], ["AUDITOR_ROLE", "ADMIN_ROLE"]];
  card(s, MX, 4.8, 7.4, 1.2, "Role constants panel", { left: NAVY });
  text(s, pairs.map((p, k) => ({ text: p[0].padEnd(20) + p[1], options: { breakLine: k < pairs.length - 1 } })),
    { x: MX + 0.2, y: 4.88, w: 7.0, h: 1.05, fontSize: 14, fontFace: MONO, objectName: "Role constants" });
  text(s, "BANK_ROLE is the admin of SUPPLIER_ROLE. In the prototype one deployer holds ADMIN_ROLE; in the target design, a governance multisig.", { x: MX, y: 6.1, w: 7.4, h: 0.75, fontSize: 15, italic: true, color: MUTED, objectName: "Role admin note" });
  card(s, 8.3, 1.4, W - MX - 8.3, 5.45, "Roles rules card", { warm: true, top: ACC });
  await badge(s, fa.FaUserShield, 8.5, 1.62, 0.55, "Roles");
  heading(s, "Rules enforced", 9.2, 1.7, 3.2, { objectName: "Roles rules title" });
  rect(s, 8.5, 2.3, W - MX - 8.7, 0.03, ACC, "Roles rules rule");
  bullets(s, [
    { b: "Only the bank", t: "approves or suspends suppliers" },
    { b: "Exclusive roles (v2):", t: "supplier, representative, auditor, admin cannot hold another role" },
    { lvl: 1, t: "RoleConflict", mono: true },
    { b: "Governance kept (v2):", t: "the last admin cannot be removed" },
    { lvl: 1, t: "LastAdminCannotBeRemoved", mono: true },
    { b: "No zero address", t: "and admin ≠ bank (ZeroAddress)" },
  ], { x: 8.5, y: 2.45, w: W - MX - 8.7, h: 4.3, fontSize: 17, paraSpaceAfter: 8 });
  notes(s, KOUSSAY, "45 s", [
    "AmenaRoles is the role registry, built on OpenZeppelin AccessControl. It has eight roles, from the finance officer to the admin.",
    "Its functions are the standard ones: grant, revoke, renounce, and hasRole, which the two other contracts read.",
    "Three rules matter. First, the bank is the admin of the supplier role, so only the bank can approve or suspend a supplier, not the NGO.",
    "Second, after the audit, independent roles are exclusive: an account that is a supplier, representative, auditor or admin cannot hold any other role; the contract reverts with RoleConflict.",
    "Third, the last admin cannot be removed, so the network can never lose its governance. In the prototype one deployer holds the admin role; in the target design it is a multisig of the members.",
  ]);
});

// 11. AmenaProcurement
add("Design", async (s) => {
  s.addText("AmenaProcurement: orders and delivery evidence", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "order-states.png"), MX, 1.22, CW, 2.6, "Order state diagram",
    "Order states: Issued, Accepted, Delivered, Cancelled");
  const F = (t) => code(t);
  table(s, ["Function", "Who may call", "Rule / effect"], [
    [F("createOrder(…, supplier, rep, amount, itemsHash)"), "NGO finance officer", "supplier is bank-approved; representative named; Issued"],
    [F("acceptOrder(id)"), "the order's supplier", "Issued → Accepted"],
    [F("submitDeliveryReceipt(id, receiptHash)"), "the order's supplier", "receipt Submitted; supplier still approved (v2)"],
    [F("confirmDelivery(id) / disputeDelivery(id, reason)"), "the named representative", "receipt Verified → order Delivered; or Disputed"],
    [F("resolveDispute(id, accepted)"), "independent controller", "Verified + Delivered, or Rejected (resubmit)"],
    [F("submitInvoice / verifyInvoice / rejectInvoice"), "supplier / finance officer", "only after delivery; reject needs a reason hash"],
    [F("cancelOrder(id)"), "NGO finance officer", "Issued or Accepted, no receipt pending"],
    [F("isPayable(id)"), "anyone (view)", "Delivered and invoice Verified"],
  ], { x: MX, y: 3.9, w: CW, colW: [5.45, 2.45, 4.133], fontSize: 14, margin: [2, 6, 2, 6] });
  notes(s, KOUSSAY, "55 s", [
    "AmenaProcurement manages the purchase order and its evidence. On top you see the order states: Issued, Accepted, Delivered, or Cancelled.",
    "The finance officer creates the order. The contract checks that the supplier is approved by the bank and records the named beneficiary representative and the amount.",
    "The supplier accepts and submits the delivery receipt hash. Then only the named representative can confirm the delivery, which moves the order to Delivered automatically, or dispute it with a reason.",
    "A dispute is resolved by the independent controller: accepted, or rejected so the supplier can resubmit.",
    "Only after delivery can the supplier submit the invoice, and the finance officer verify or reject it.",
    "Finally isPayable is the read-only function that the payment contract asks: is the order delivered and the invoice verified?",
  ]);
});

// 12. AmenaPayments
add("Design", async (s) => {
  s.addText("AmenaPayments: approvals and bank settlement", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "payment-states.png"), MX, 1.25, CW, 1.95, "Payment state diagram",
    "Payment states: Requested, Approved, Settled, Rejected");
  const F = (t) => code(t);
  table(s, ["Function", "Who may call", "Rules enforced"], [
    [F("requestPayment(orderId)"), "NGO finance officer", "isPayable; one active payment per order; amount and supplier read from the order; supplier not suspended (v2)"],
    [F("approveAsTreasurer(id)"), "treasurer", "caller ≠ requester; Approved at once if ≤ 1,000 TND"],
    [F("approveAsController(id)"), "independent controller", "only if > 1,000 TND; caller ≠ requester and ≠ treasurer"],
    [F("rejectPayment(id, reasonHash)"), "treasurer, controller, bank", "caller ≠ requester; frees the order for a new request"],
    [F("settlePayment(id, bankRefHash)"), "bank only", "status Approved; bank reference hash recorded; supplier not suspended (v2)"],
  ], { x: MX, y: 3.28, w: CW, colW: [3.75, 2.65, 5.633], fontSize: 15, margin: [3, 7, 3, 7] });
  card(s, MX, 5.92, CW, 1.05, "Threshold panel", { warm: true, left: ACC });
  text(s, "Controller threshold", { x: MX + 0.3, y: 5.97, w: 6, h: 0.36, fontSize: 18, bold: true, objectName: "Threshold title" });
  text(s, [{ text: "CONTROLLER_THRESHOLD = 1_000_000", options: { fontFace: MONO, bold: true, color: ACC_TXT, highlight: CODEBG } },
    { text: " millimes (1,000 TND). The controller is required when amount > threshold (strictly above).", options: {} }],
  { x: MX + 0.3, y: 6.32, w: CW - 0.5, h: 0.62, fontSize: 18, valign: "middle", objectName: "Threshold text" });
  notes(s, KOUSSAY, "55 s", [
    "AmenaPayments enforces the money rules. The payment goes from Requested to Approved to Settled, or to Rejected.",
    "The finance officer requests a payment. The contract asks procurement whether the order is payable, allows only one active payment per order, and reads the amount and the supplier from the order: nobody can type a different amount.",
    "The treasurer approves, and can never be the person who requested. Strictly above 1,000 TND, which is 1,000,000 millimes, the independent controller must also approve, and must be a different person from the treasurer.",
    "Any of these checkers can reject with a reason; a rejection frees the order for a new request.",
    "Only the bank settles, after the real transfer, and it records the hash of its bank reference. Since the audit, both the request and the settlement re-check that the supplier is not suspended.",
  ]);
});

// 13. Consensus
add("Design", async (s) => {
  s.addText("Consensus: QBFT with 4 validators", { placeholder: "title" });
  heading(s, "QBFT in AMENA", MX, 1.45, 3.7, { objectName: "Consensus stats title" });
  const stats = [["4", "validators: NGO A, NGO B, partner bank, regulator"], ["3 of 4", "commit seals make a block final: no forks"], ["f = 1", "faulty or dishonest validator tolerated (n = 3f + 1)"]];
  stats.forEach((st, i) => {
    const y = 2.0 + i * 1.6;
    card(s, MX, y - 0.08, 3.85, 1.5, `Consensus stat ${i + 1} card`, { left: i === 2 ? TEAL : ACC });
    text(s, st[0], { x: MX + 0.3, y, w: 3.45, h: 0.75, fontSize: 44, bold: true, color: ACC_TXT, valign: "middle", objectName: `Consensus stat ${i + 1}` });
    text(s, st[1], { x: MX + 0.3, y: y + 0.72, w: 3.45, h: 0.66, fontSize: 16, color: MUTED, objectName: `Consensus label ${i + 1}` });
  });
  const Q = (t) => ({ text: t, options: { bold: true, color: ACC_TXT, fill: { color: HEX.accent6 } } });
  table(s, ["Protocol", "Why not / why"], [
    ["Proof of Work", "energy, anonymous miners, needs a reward token"],
    ["Proof of Stake", "needs a staked cryptocurrency, which AMENA excludes"],
    ["Raft", "crash faults only: a dishonest member is not tolerated"],
    [Q("QBFT"), { text: "known validators, no token, immediate finality, tolerates 1 dishonest member", options: { bold: true, fill: { color: HEX.accent6 } } }],
  ], { x: 4.75, y: 1.45, w: W - MX - 4.75, colW: [2.2, W - MX - 4.75 - 2.2], fontSize: 18, margin: [11, 9, 11, 9] });
  card(s, 4.75, 5.3, W - MX - 4.75, 1.5, "Consensus note panel", { warm: true, left: ACC });
  text(s, "Proposers rotate: each block is proposed by one validator, validated and signed by the others. Our threat model (Part 1) includes a dishonest member, e.g. an NGO colluding with a supplier.",
    { x: 5.05, y: 5.4, w: W - MX - 5.25, h: 1.3, fontSize: 17, italic: true, color: MUTED, valign: "middle", objectName: "Consensus note" });
  notes(s, KOUSSAY, "50 s", [
    "For consensus we use QBFT, a Byzantine fault tolerant protocol implemented in Hyperledger Besu. Each of the four members runs one validator.",
    "For each block, one validator proposes, in rotation; the others check it and sign. A block is final as soon as 3 of the 4 have committed it. There are no forks, so no waiting for confirmations.",
    "With n equal to 4, which is 3f plus 1, we tolerate f equal to 1 faulty validator, whether it crashed or is dishonest.",
    "Why not the others? Proof of work and proof of stake need a token and make no sense among four known organisations. Raft only tolerates crashes: a malicious leader could reorder or censor. Our threat model includes a dishonest member, so we need BFT.",
  ]);
});

// 14. Framework study
add("Development", async (s) => {
  s.addText("Framework study: why Hyperledger Besu (and Hardhat)", { placeholder: "title" });
  const N = (t) => ({ text: t, options: { align: "center" } });
  const B = (t) => ({ text: t, options: { align: "center", bold: true, color: ACC_TXT, fill: { color: HEX.accent6 } } });
  table(s, ["", { text: "Besu + QBFT", options: { align: "center" } }, { text: "Fabric", options: { align: "center" } }, { text: "Hedera", options: { align: "center" } }, { text: "Ethereum", options: { align: "center" } }], [
    ["Run by our members", B("Yes"), N("Yes"), N("No (council)"), N("No (public)")],
    ["Dishonest member", B("BFT"), N("crash only (Ch. 5)"), N("aBFT, third parties"), N("public PoS")],
    ["Finality", B("Immediate"), N("Immediate"), N("Immediate"), N("about 13 min")],
    ["Fees", B("None"), N("None"), N("HBAR"), N("ETH gas")],
    ["Language / tools", B("Solidity, Hardhat"), N("Go / Java, heavier"), N("Solidity"), N("Solidity, Hardhat")],
  ], { x: MX, y: 1.45, w: CW, colW: [2.65, 2.4, 2.45, 2.3, 2.233], fontSize: 16, margin: [5, 7, 5, 7] });
  card(s, MX, 4.15, 5.9, 1.25, "Hardhat card", { top: TEAL });
  await badge(s, fa.FaFlask, MX + 0.2, 4.45, 0.62, "Hardhat", HEX.accent2);
  text(s, [{ text: "Hardhat: ", options: { bold: true } }, { text: "tests and audit. Same EVM bytecode, instant blocks: 127 tests, coverage, gas reports. No consensus.", options: { color: MUTED } }],
    { x: MX + 1.0, y: 4.28, w: 4.75, h: 1.05, fontSize: 18, valign: "middle", objectName: "Hardhat note" });
  card(s, 6.75, 4.15, W - MX - 6.75, 1.25, "Besu card", { top: ACC });
  await badge(s, fa.FaServer, 6.95, 4.45, 0.62, "Besu", HEX.accent1);
  text(s, [{ text: "Besu QBFT: ", options: { bold: true } }, { text: "4 validators in Docker (NGO A, NGO B, bank, regulator), the same contracts unchanged.", options: { color: MUTED } }],
    { x: 7.75, y: 4.28, w: W - MX - 7.9, h: 1.05, fontSize: 18, valign: "middle", objectName: "Besu note" });
  card(s, MX, 5.58, CW, 1.27, "Part 2 panel", { warm: true, left: ACC });
  text(s, "Changed since Part 2", { x: MX + 0.3, y: 5.66, w: 6, h: 0.38, fontSize: 18, bold: true, objectName: "Part 2 title" });
  text(s, "Part 2 chose Hyperledger Fabric; this study led us to Besu + QBFT. Participants, roles, identity issuers, assets, states and the 1,000 TND rule are unchanged.",
    { x: MX + 0.3, y: 6.04, w: CW - 0.5, h: 0.78, fontSize: 18, color: MUTED, objectName: "Part 2 text" });
  notes(s, KOUSSAY, "50 s", [
    "Part 2 chose Hyperledger Fabric. In Phase 2 we compared four platforms on the constraints of our design.",
    "Besu with QBFT is the only one that meets all the hard constraints at once: run by our members, Byzantine fault tolerant, no fees, immediate finality, and Solidity, which our team knows.",
    "Fabric remains a valid alternative, but the ordering services we studied in Chapter 5, Solo, Kafka and Raft, tolerate crashes only, and it meant a new language and a heavier test setup. Hedera and Ethereum mainnet are public: we would not control the nodes, and both need a cryptocurrency for fees.",
    "So we use two environments: Hardhat to test and audit the contracts quickly, since it runs the same bytecode, and a real 4-validator Besu network for the federated deployment.",
    "Handover: Rooya will now walk through the scenario and run the live demo.",
  ]);
});

// 15. Scenario
add("Development", async (s) => {
  s.addText("Scenario: a 2,500 TND food order, step by step", { placeholder: "title" });
  text(s, [
    { text: "The order is above 1,000 TND, so the controller must also approve. ", options: {} },
    { text: "Each step is one signed transaction.", options: { color: MUTED, breakLine: true } },
    { text: "The order goes through the three phases below, and the supplier is paid only at the end.", options: { bold: true } },
  ], { x: MX, y: 1.27, w: CW, h: 0.8, fontSize: 18, valign: "middle", paraSpaceAfter: 2, objectName: "Scenario subtitle" });
  const phases = [
    { t: "1  Order and delivery", ic: fa.FaTruck, col: HEX.accent1, steps: [
      ["The finance officer", " issues the order to an approved supplier."],
      ["The supplier", " accepts the order."],
      ["The supplier", " delivers and records the receipt."],
    ] },
    { t: "2  Evidence checked", ic: fa.FaClipboardCheck, col: HEX.accent2, steps: [
      ["The representative", " confirms the delivery."],
      ["The supplier", " sends the invoice."],
      ["The finance officer", " verifies the invoice."],
    ] },
    { t: "3  Payment", ic: fa.FaBuildingColumns, col: HEX.dk1, steps: [
      ["The finance officer", " requests payment of the order amount."],
      ["The treasurer", " approves the payment."],
      ["The controller,", " a different person, also approves."],
      ["The bank", " pays and records its reference."],
    ] },
  ];
  const gap = 0.4, cw = (CW - 2 * gap) / 3, top = 2.2, ch = 3.65;
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const p = phases[i], x = MX + i * (cw + gap);
    card(s, x, top, cw, ch, `Phase ${i + 1} card`, { top: p.col });
    await badge(s, p.ic, x + 0.2, top + 0.25, 0.55, `Phase ${i + 1}`, p.col);
    heading(s, p.t, x + 0.9, top + 0.3, cw - 1.0, { fontSize: 20, objectName: `Phase ${i + 1} title` });
    const rowH = 0.66;
    p.steps.forEach(([who, what], k) => {
      n++;
      const y = top + 0.95 + k * rowH;
      s.addShape(pres.shapes.OVAL, { x: x + 0.25, y: y + 0.05, w: 0.4, h: 0.4, fill: { color: NAVY }, line: { type: "none" }, objectName: `Step ${n} circle` });
      text(s, String(n), { x: x + 0.25, y: y + 0.05, w: 0.4, h: 0.4, fontSize: 14, bold: true, color: WHITE, align: "center", valign: "middle", objectName: `Step ${n} number` });
      text(s, [
        { text: who, options: { bold: true } },
        { text: what, options: {} },
      ], { x: x + 0.8, y, w: cw - 0.95, h: rowH, fontSize: 16, objectName: `Step ${n} text` });
    });
    if (i < 2) await glyph(s, fa.FaChevronRight, x + cw + 0.08, top + ch / 2 - 0.12, 0.24, `Arrow ${i + 1}`, HEX.accent3);
  }
  const by = 6.05, bh = 0.8;
  const bw = 2 * cw + gap, tx = MX + 2 * (cw + gap);
  card(s, MX, by, bw, bh, "Rejected attempt card", { warm: true, left: "C25E00" });
  await badge(s, fa.FaBan, MX + 0.25, by + 0.15, 0.55, "Rejected attempt", "C25E00");
  text(s, [
    { text: "Payment requested before step 4? ", options: { bold: true } },
    { text: "It is rejected with ", options: {} },
    code("OrderNotPayable", { fontSize: 16 }),
    { text: " and nothing changes.", options: {} },
  ], { x: MX + 1.0, y: by, w: bw - 1.15, h: bh, fontSize: 18, valign: "middle", objectName: "Rejected attempt text" });
  card(s, tx, by, cw, bh, "Transactions card", { left: TEAL });
  text(s, [
    { text: "10 transactions in total", options: { bold: true, color: ACC_TXT, breakLine: true } },
    { text: "9 for orders up to 1,000 TND", options: { color: MUTED, fontSize: 16 } },
  ], { x: tx + 0.3, y: by, w: cw - 0.4, h: bh, fontSize: 18, valign: "middle", objectName: "Tx count" });
  notes(s, ROOYA, "1 min", [
    "Our scenario: a food-parcel order of 2,500 TND, which is above 1,000 TND, so the controller must co-sign. Read the slide left to right, in three phases.",
    "Phase 1, order and delivery: the finance officer issues the order to a bank-approved supplier and names the beneficiary representative. The supplier accepts, delivers and records the hash of the delivery receipt.",
    "At this point, if the finance officer requests payment too early, the payment contract asks procurement whether the order is payable. It is not, so the call reverts with OrderNotPayable, and nothing changes. That is the box at the bottom.",
    "Phase 2, evidence checked: the named representative co-signs, and the order becomes Delivered. The supplier submits the invoice and the finance officer verifies it.",
    "Phase 3, payment: the finance officer requests payment; the amount is read from the order. The treasurer approves, the controller co-signs and must be a different person, and after the real transfer the bank settles with its bank reference hash.",
    "That is 10 signed transactions; at or below 1,000 TND it would be 9. Now let me show it live.",
  ]);
});

// 16. Live demo 1
add("Development", async (s) => {
  s.addText("Live demo (1/2): deploy and run the scenario on Besu", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "prototype.png"), MX - 0.3, 1.3, 7.7, 5.65, "Prototype diagram",
    "Same Solidity sources run on Hardhat for tests and on a 4-validator Besu QBFT network in Docker");
  const x = 8.05, w = W - MX - x;
  heading(s, "On the terminal (Git Bash)", x, 1.45, w, { objectName: "Demo commands title" });
  terminal(s, ["./besu/stop.sh && ./besu/start.sh", "npx hardhat run scripts/deploy.ts \\", "    --network besu", "npx hardhat run scripts/demo.ts \\", "    --network besu"], x, 1.95, w, 2.4, "Demo commands");
  card(s, x, 4.55, w, 2.3, "Watch for card", { warm: true, left: ACC });
  heading(s, "Watch for", x + 0.3, 4.62, w - 0.4, { objectName: "Watch for title" });
  rect(s, x + 0.3, 5.07, w - 0.5, 0.03, ACC, "Watch for rule");
  bullets(s, [
    { b: "Step [4]:", t: "REJECTED, OrderNotPayable" },
    "tx hash, block, proposing validator",
    "Final state: payment Settled",
  ], { x: x + 0.3, y: 5.2, w: w - 0.45, h: 1.6, fontSize: 18, paraSpaceAfter: 8 });
  notes(s, ROOYA, "3 min 30 s (demo)", [
    "This is a real Hyperledger Besu network with 4 QBFT validators, one per member: NGO A, NGO B, the partner bank and the regulator, in Docker on this laptop. The same Solidity code we tested on Hardhat.",
    "[Run start] Four nodes start; NGO A is connected to its 3 peers, and the 4 validators are listed. Block period 2 seconds, gas price zero, only these 4 nodes are allowed.",
    "[Run deploy] We deploy the same three contracts, unchanged, and give each actor its role.",
    "[Run demo] The 2,500 TND scenario. Look at step 4: the early payment request is rejected by the contract, OrderNotPayable, no state change.",
    "For every step you see the transaction hash, the block, and which validator proposed it: the proposer rotates, so no single member writes the ledger.",
    "At the end: payment Settled, treasurer and controller are two different addresses, and the bank reference hash is recorded. 10 successful transactions, 1 rejected attempt, about 2 seconds each. These timings come from 4 nodes on one machine, not a multi-site network.",
    "Exact commands and timing: docs/presentation/DEMO_SCRIPT.md.",
  ]);
});

// 17. Live demo 2
add("Development", async (s) => {
  s.addText("Live demo (2/2): stop 1 of the 4 validators", { placeholder: "title" });
  const nodes = [["NGO A", true, "JSON-RPC: never stopped"], ["NGO B", false, "docker stop amena-ngo-b"], ["Partner bank", true, ""], ["Regulator", true, ""]];
  for (let i = 0; i < 4; i++) {
    const x = MX + i * 3.045;
    const [name, up, sub] = nodes[i];
    card(s, x, 1.38, 2.9, 2.27, `Validator ${i + 1} card`, up ? { top: TEAL } : { warm: true, top: ACC });
    await badge(s, up ? fa.FaServer : fa.FaPlugCircleXmark, x + 1.05, 1.55, 0.8, `Validator ${i + 1}`, up ? HEX.dk1 : HEX.accent1);
    text(s, name, { x, y: 2.42, w: 2.9, h: 0.4, fontSize: 21, bold: true, color: up ? NAVY : MUTED, align: "center", objectName: `Validator ${i + 1} name` });
    text(s, up ? "running" : "stopped", { x, y: 2.82, w: 2.9, h: 0.35, fontSize: 17, italic: up, bold: true, color: up ? TEAL : "C25E00", align: "center", objectName: `Validator ${i + 1} state` });
    if (sub) text(s, [code(sub)], { x: x - 0.05, y: 3.2, w: 3.0, h: 0.32, fontSize: 14, color: MUTED, align: "center", objectName: `Validator ${i + 1} note` });
  }
  text(s, [{ text: "3 running ≥ quorum of 3", options: { color: ACC_TXT } }, { text: ": blocks continue", options: {} }], { x: MX, y: 3.8, w: CW, h: 0.5, fontSize: 26, bold: true, align: "center", objectName: "Quorum line" });
  heading(s, "Commands", MX, 4.55, 6.3, { objectName: "Fault commands title" });
  terminal(s, ["docker stop amena-ngo-b", "MODE=send N=3 TIMEOUT=30 npx hardhat run \\", "    scripts/besu-probe.ts --network besu", "docker start amena-ngo-b"], MX, 5.0, 6.3, 1.85, "Fault commands");
  const x = 7.35, w = W - MX - x;
  card(s, x, 4.5, w, 2.35, "Fault expectations card", { left: TEAL });
  heading(s, "What to expect", x + 0.3, 4.55, w - 0.4, { objectName: "Fault expectations title" });
  rect(s, x + 0.3, 5.02, w - 0.5, 0.03, TEAL, "Fault expectations rule");
  bullets(s, [
    { b: "3/3", t: "transactions committed" },
    "one may take about 5–6 s: round change when NGO B's turn to propose comes",
    "NGO B restarts and catches up: 3 peers again",
  ], { x: x + 0.3, y: 5.15, w: w - 0.45, h: 1.65, fontSize: 17, paraSpaceAfter: 6, leadColor: ACC_TXT });
  notes(s, ROOYA, "2 min 30 s (demo)", [
    "Now the most important property of a federated ledger: it does not depend on any single member.",
    "[Run docker stop amena-ngo-b] We stop NGO B's validator. Three validators are left, which is still the QBFT quorum of 3 out of 4.",
    "[Run the send command] We send 3 new transactions: all 3 commit. One of them may take 5 or 6 seconds instead of 2: when it is NGO B's turn to propose, nobody does, so QBFT times out and the next validator proposes. In our rehearsal it was 5,552 ms; in the recorded test 5,930 ms.",
    "[Run docker start amena-ngo-b] NGO B comes back, catches up with the chain, and NGO A shows 3 peers again.",
    "We do not stop a second node live: with 2 of 4 down the network halts safely, and recovery took 67.7 seconds in our test. Ghayth will show those results.",
    "Backup if anything fails: the same demo on Hardhat, or the recorded runs in docs/results.",
    "Handover: Ghayth will now present the security audit and the evaluation.",
  ]);
});

// 18. Audit method and result
add("Evaluation", async (s) => {
  s.addText("Security audit: method and result (v1 vs v2)", { placeholder: "title" });
  card(s, MX, 1.35, 4.6, 2.75, "Audit method card", { top: NAVY });
  heading(s, "Method", MX + 0.2, 1.5, 4.3, { objectName: "Audit method title" });
  text(s, ["Freeze v1 (tag v1-before-audit)", "Review every function against a checklist", "Write each finding as an attack test", "Fix in v2 (tag v2-after-audit), rerun all tests"]
    .map((t, k, a) => ({ text: t, options: { bullet: { type: "number" }, breakLine: k < a.length - 1 } })),
  { x: MX + 0.2, y: 1.98, w: 4.3, h: 2.05, fontSize: 17, paraSpaceAfter: 6, objectName: "Method steps" });
  text(s, "14 findings", { x: MX, y: 4.2, w: 4.6, h: 0.4, fontSize: 20, bold: true, objectName: "Findings title" });
  const sev = [["2", "High"], ["4", "Medium"], ["4", "Low"], ["4", "Info"]];
  sev.forEach((v, i) => {
    const x = MX + i * 1.18;
    rect(s, x, 4.68, 1.06, 1.05, [ACC, NAVY, TEAL, PALE][i], `Severity ${v[1]}`);
    text(s, v[0], { x, y: 4.7, w: 1.06, h: 0.62, fontSize: 32, bold: true, color: i === 0 || i === 3 ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Severity ${v[1]} count` });
    text(s, v[1], { x, y: 5.3, w: 1.06, h: 0.35, fontSize: 15, color: i === 0 || i === 3 ? NAVY : WHITE, align: "center", objectName: `Severity ${v[1]} label` });
  });
  text(s, "7 fixed · 3 accepted · 4 no issue", { x: MX, y: 5.9, w: 4.6, h: 0.4, fontSize: 17, italic: true, color: MUTED, objectName: "Findings status" });
  s.addChart(pres.charts.BAR, [
    { name: "v1 (before audit)", labels: ["Wrong role (17)", "Rule bypass (6)", "Audit attacks (10)"], values: [17, 6, 0] },
    { name: "v2 (after audit)", labels: ["Wrong role (17)", "Rule bypass (6)", "Audit attacks (10)"], values: [17, 6, 10] },
  ], {
    ...chartText, x: 5.6, y: 1.35, w: W - MX - 5.6, h: 4.45, barDir: "col", barGrouping: "clustered", barGapWidthPct: 60, chartColors: [HEX.accent4, HEX.accent2],
    showTitle: true, title: "Unauthorised operations rejected, per group", titleFontSize: 16, titleColor: HEX.dk1,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 16, dataLabelFontBold: true, dataLabelColor: HEX.dk1,
    catAxisLabelFontSize: 15, catAxisLabelColor: HEX.accent3, catAxisLineShow: true, valAxisHidden: true, valAxisMaxVal: 20,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 15, legendColor: HEX.accent3, objectName: "Attack chart",
  });
  card(s, 5.4, 5.92, W - MX - 5.4, 0.9, "Attack totals band", { left: ACC });
  text(s, [{ text: "23 / 33 (69.7 %)", options: { bold: true, color: MUTED } }, { text: "  →  ", options: {} }, { text: "33 / 33 (100 %)", options: { bold: true, color: ACC_TXT } }],
    { x: 5.5, y: 5.97, w: W - MX - 5.6, h: 0.8, fontSize: 30, align: "center", valign: "middle", objectName: "Attack totals" });
  notes(s, GHAYTH, "55 s", [
    "We audited our own contracts in a structured way. We froze version 1, reviewed every function against a checklist, wrote each finding as an attack test, and only then fixed it in version 2. Both versions are tagged in git.",
    "The audit found 14 issues: 2 high, 4 medium, 4 low and 4 informational. 7 were fixed, 3 were accepted as known limitations, and 4 checks found no issue.",
    "The chart shows the 33 forbidden operations in our security test file, in three groups. Version 1 already rejected all 17 wrong-role calls and all 6 business-rule bypasses, because it followed the specification. But it rejected none of the 10 attacks found in the audit.",
    "Version 2 rejects all 33. So the rejection rate went from 23 out of 33, 69.7 percent, to 100 percent.",
  ]);
});

// 19. Findings v1 -> v2
add("Evaluation", async (s) => {
  s.addText("Audit findings: what v1 allowed, what v2 does", { placeholder: "title" });
  const SV = (t) => ({ text: t, options: { bold: true, color: t === "High" ? "C25E00" : t === "Medium" ? HEX.dk1 : HEX.accent3, align: "center" } });
  const F = (t) => code(t);
  const A = (t) => ({ text: [{ text: t.slice(0, 8), options: { bold: true, color: ACC_TXT } }, { text: t.slice(8), options: { bold: true } }], options: {} });
  const FX = (t) => (t.startsWith("Fixed") ? { text: [{ text: "Fixed", options: { bold: true, color: HEX.accent2 } }, { text: t.slice(5), options: {} }], options: {} } : t);
  table(s, ["ID", "Finding in v1", { text: "Sev.", options: { align: "center" } }, "v2"], [
    [F("AUD-01"), "A supplier suspended by the bank could still be paid", SV("High"), FX("Fixed: role re-checked at each step (SupplierSuspended)")],
    [F("AUD-02"), "Independent roles could be combined (bank as supplier, supplier as representative)", SV("High"), FX("Fixed: exclusive roles (RoleConflict)")],
    [F("AUD-03"), "A revoked representative could still confirm or dispute", SV("Medium"), FX("Fixed: role re-checked")],
    [F("AUD-04"), "The admin could grant itself roles and run a payment alone", SV("Medium"), FX("Fixed: admin role exclusive; target: multisig")],
    [F("AUD-05"), "The last admin could renounce: governance lost", SV("Medium"), FX("Fixed: LastAdminCannotBeRemoved")],
    [F("AUD-06"), "Zero addresses accepted; admin = bank accepted", SV("Low"), FX("Fixed: ZeroAddress, RoleConflict")],
    [F("AUD-07"), "Payments could use another role registry", SV("Low"), FX("Fixed: RolesMismatch")],
    [F("AUD-08"), "No per-NGO scoping: NGO B can act on NGO A's orders", SV("Medium"), A("Accepted: future work")],
    [F("AUD-09"), "Hashes of short documents could be guessed", SV("Low"), A("Accepted: salted hash off-chain")],
    [F("AUD-13"), "An order stays blocked if the representative never confirms or disputes", SV("Low"), A("Accepted: known limitation")],
    [F("AUD-10–12, 14"), "Reentrancy, integers, front-running, events", SV("Info"), "No issue found"],
  ], { x: MX, y: 1.4, w: CW, colW: [1.75, 5.85, 1.05, 3.383], fontSize: 14, margin: [3, 6, 3, 6] });
  card(s, MX, 6.15, CW, 0.7, "Fix cost panel", { warm: true, left: ACC });
  text(s, "Cost of the fixes: +2.79 % gas on the 2,500 TND flow (929,391 → 955,337).", { x: MX + 0.3, y: 6.15, w: CW - 0.5, h: 0.7, fontSize: 17, italic: true, color: MUTED, valign: "middle", objectName: "Fix cost" });
  notes(s, GHAYTH, "55 s", [
    "Here are the findings one by one.",
    "The two high ones. AUD-01: a supplier suspended by the bank could still be paid, because the role was checked only when the order was issued. Now it is re-checked at every step. AUD-02: independent roles could be combined, so the bank could approve itself as a supplier, or a supplier could be the representative and confirm its own delivery. Now these roles are exclusive.",
    "The medium ones: a revoked representative could still act; the admin could run a payment alone; and the last admin could renounce, losing governance for good. All fixed.",
    "Three were accepted. AUD-08: there is no per-NGO scoping yet, which needs an organisation model on-chain. AUD-09: short documents must be hashed with a salt off-chain. AUD-13: if the named representative never confirms or disputes a delivery, the order stays blocked; nothing is paid, but nobody else can move it. We checked this on version 2 with a script and kept it as a known limitation.",
    "These fixes cost 2.79 percent more gas on the full payment flow.",
  ]);
});

// 20. AI tools comparison
add("Evaluation", async (s) => {
  s.addText("AI tools cross-check on the v1 contracts", { placeholder: "title" });
  const Y = { text: "Yes", options: { align: "center", bold: true, color: HEX.accent2 } };
  const N = { text: "No", options: { align: "center", color: HEX.accent4 } };
  const PT = { text: "Partly", options: { align: "center", italic: true, bold: true, color: ACC_TXT } };
  const SC = (t, best) => ({ text: t, options: { align: "center", bold: true, fontSize: 17, color: best ? ACC_TXT : HEX.dk1 } });
  const C2 = (t) => ({ text: t, options: { align: "center" } });
  const L = (id, t) => ({ text: [code(id), { text: " " + t, options: {} }], options: {} });
  table(s, ["Real issue (v1)", C2("Ours"), C2("ChatGPT"), C2("Gemini"), C2("Copilot")], [
    [L("AUD-01", "suspended supplier paid"), Y, Y, Y, Y],
    [L("AUD-02", "roles combined"), Y, Y, PT, Y],
    [L("AUD-03", "revoked representative"), Y, Y, Y, Y],
    [L("AUD-04", "admin pays alone"), Y, Y, N, PT],
    [L("AUD-05", "last admin renounces"), Y, N, N, N],
    [L("AUD-06", "zero addresses"), Y, Y, Y, Y],
    [L("AUD-07", "role-registry mismatch"), Y, N, N, Y],
    [L("AUD-08", "no per-NGO scoping"), Y, N, N, N],
    [L("AUD-09", "guessable hashes"), Y, N, N, N],
    [L("AUD-13", "order stuck (rep silent)"), N, N, PT, N],
    [{ text: "Found (of 10)", options: { bold: true } }, SC("9", true), SC("5"), SC("5"), SC("6")],
  ], { x: MX, y: 1.4, w: 7.55, colW: [3.6, 0.95, 1.05, 1.0, 0.95], fontSize: 14, margin: [5, 6, 5, 6] });
  const x = 8.6, w = W - MX - x;
  await badge(s, fa.FaRobot, x - 0.05, 1.42, 0.55, "AI tools", HEX.accent2);
  text(s, "Same prompt, new chat, our findings not given", { x: x + 0.6, y: 1.4, w: w - 0.6, h: 0.6, fontSize: 15, italic: true, color: MUTED, valign: "middle", objectName: "AI protocol" });
  card(s, x - 0.2, 2.12, w + 0.2, 4.73, "AI conclusion card", { warm: true, top: ACC });
  heading(s, "Conclusion", x, 2.28, w - 0.15, { objectName: "AI conclusion title" });
  rect(s, x, 2.76, w - 0.15, 0.03, ACC, "AI conclusion rule");
  bullets(s, [
    { b: "Together: 7 / 10.", t: "None found AUD-05, 08, 09" },
    { b: "Copilot alone:", t: "AUD-07, unique bank hash" },
    { b: "Gemini alone:", t: "AUD-13, which we missed; v2 does not handle it: known limitation" },
    { b: "ChatGPT:", t: "clearest scenarios, cleared 4 / 4 no-issue areas" },
    { b: "Takeaway:", t: "a cheap cross-check, not a substitute for tested review" },
  ], { x, y: 2.92, w: w - 0.15, h: 3.88, fontSize: 16, paraSpaceAfter: 7 });
  notes(s, GHAYTH, "45 s", [
    "We cross-checked our audit with three AI tools: ChatGPT, Gemini and Copilot. Each got the same prompt and the version 1 contracts, in a new chat, without our findings. I compared each answer with our list; our own audit counts as a fourth tool.",
    "Of the 10 real issues, our audit found 9, Copilot 6, ChatGPT and Gemini 5 each. Together the three tools found 7. None of them found the last-admin lockout, the missing per-NGO scoping, or the guessable hashes.",
    "Each tool caught something unique. Copilot alone found the role-registry mismatch and suggested a unique bank reference. And Gemini noticed something we had missed: AUD-13, an order stays blocked if the representative never confirms or disputes. We checked it on version 2: it is not handled, so we list it as a known limitation and did not change the contracts.",
    "Our takeaway: AI tools are a cheap cross-check that reaches different angles, but not a substitute for a tested, project-specific review.",
  ]);
});

// 21. KPIs Hardhat
add("Evaluation", async (s) => {
  s.addText("KPIs (1/2), Hardhat: tests, coverage, gas", { placeholder: "title" });
  const k = [
    [fa.FaListCheck, "127 / 127", "tests pass (v2, full suite)"],
    [fa.FaCodeCompare, "71 / 76 → 76 / 76", "same 76 specification tests, v1 → v2"],
    [fa.FaMagnifyingGlassChart, "100 % · 97.5 %", "lines (and statements, functions) · branches"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 1.5 + i * 1.3;
    card(s, MX, y - 0.1, 4.85, 1.2, `KPI H${i + 1} card`, { left: [ACC, TEAL, NAVY][i] });
    await badge(s, k[i][0], MX + 0.22, y + 0.22, 0.52, `KPI H${i + 1}`, [HEX.accent1, HEX.accent2, HEX.dk1][i]);
    text(s, k[i][1], { x: MX + 0.9, y, w: 3.9, h: 0.65, fontSize: 28, bold: true, color: ACC_TXT, valign: "middle", objectName: `KPI H${i + 1} value` });
    text(s, k[i][2], { x: MX + 0.9, y: y + 0.65, w: 3.9, h: 0.4, fontSize: 14, color: MUTED, objectName: `KPI H${i + 1} label` });
  }
  s.addChart(pres.charts.BAR, [
    { name: "v1 (before audit)", labels: ["2,500 TND flow (10 tx)", "800 TND flow (9 tx)"], values: [929391, 831628] },
    { name: "v2 (after audit)", labels: ["2,500 TND flow (10 tx)", "800 TND flow (9 tx)"], values: [955337, 857552] },
  ], {
    ...chartText, x: 5.75, y: 1.35, w: W - MX - 5.75, h: 4.5, barDir: "col", barGrouping: "clustered", barGapWidthPct: 70, chartColors: [HEX.accent4, HEX.accent2],
    showTitle: true, title: "Gas per payment flow (+2.79 % / +3.12 %)", titleFontSize: 16, titleColor: HEX.dk1,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 14, dataLabelFormatCode: "#,##0", dataLabelColor: HEX.dk1,
    catAxisLabelFontSize: 15, catAxisLabelColor: HEX.accent3, catAxisLineShow: true, valAxisHidden: true, valAxisMinVal: 0,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 15, legendColor: HEX.accent3, objectName: "Gas chart",
  });
  text(s, "Deployment gas (v2): AmenaRoles 724,814 · AmenaProcurement 1,218,834 · AmenaPayments 1,217,841. Rejected early request: 32,667.",
    { x: 5.75, y: 5.95, w: W - MX - 5.75, h: 0.85, fontSize: 15, color: MUTED, objectName: "Deployment gas" });
  card(s, MX, 5.42, 4.85, 1.43, "Hardhat note panel", { warm: true, left: ACC });
  text(s, "Note", { x: MX + 0.3, y: 5.5, w: 4.3, h: 0.35, fontSize: 16, bold: true, objectName: "Hardhat note title" });
  text(s, "Hardhat has no consensus: its timings are never used as network performance.", { x: MX + 0.3, y: 5.88, w: 4.4, h: 0.9, fontSize: 17, color: MUTED, objectName: "Hardhat note text" });
  notes(s, GHAYTH, "55 s", [
    "Every number on these two slides comes from a command we ran; the raw outputs are in docs/results.",
    "First, the Hardhat environment. Correctness: all 127 tests of version 2 pass. On the 76 tests written from the specification before the audit, version 1 failed 5, for example a suspended supplier could still be paid, and version 2 passes all 76.",
    "Coverage is 100 percent of statements, functions and lines, and 97.5 percent of branches.",
    "Cost: gas price is zero on our network, so gas measures computation. The full 2,500 TND flow costs 955,337 gas, 2.79 percent more than version 1; the 800 TND flow, with no controller, 3.12 percent more. The gas is identical on Besu.",
    "Hardhat mines instantly and has no consensus, so we never use its timings as network performance. Those come next, from Besu.",
  ]);
});

// 22. KPIs Besu
add("Evaluation", async (s) => {
  s.addText("KPIs (2/2), Besu QBFT: confirmation and fault tolerance", { placeholder: "title" });
  s.addChart(pres.charts.BAR, [
    { name: "Median confirmation (ms)", labels: ["20 sequential tx", "Demo scenario (10 tx)", "Burst of 20 tx"], values: [1981, 1974, 1721] },
  ], {
    ...chartText, x: MX - 0.1, y: 1.35, w: 6.0, h: 3.55, barDir: "col", barGapWidthPct: 55, chartColors: [HEX.accent1, HEX.accent4, HEX.accent4],
    showTitle: true, title: "Median confirmation time (ms), block period 2 s", titleFontSize: 16, titleColor: HEX.dk1,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 18, dataLabelFontBold: true, dataLabelFormatCode: "#,##0", dataLabelColor: HEX.dk1,
    catAxisLabelFontSize: 14, catAxisLabelColor: HEX.accent3, catAxisLineShow: true, valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 2400,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false, objectName: "Confirmation chart",
  });
  card(s, MX, 4.98, 5.95, 1.87, "Besu stats card", { left: ACC });
  bullets(s, [
    { b: "Sequential:", t: "mean 1,970 ms, p95 2,069 ms" },
    { b: "Proposers", t: "blocks 1–99: 24 / 25 / 25 / 24" },
    { b: "Burst:", t: "20 tx in 1 block, all in 2,153 ms (not a throughput test)" },
  ], { x: MX + 0.3, y: 5.08, w: 5.5, h: 1.7, fontSize: 17, paraSpaceAfter: 6 });
  const phases = [
    ["4 / 4", "all running", "3/3 tx committed", NAVY],
    ["3 / 4", "NGO B stopped", "5/5 committed (one in 5,930 ms)", MUTED],
    ["2 / 4", "regulator also stopped", "halted at block #156, tx pending", ACC],
    ["4 / 4", "both restarted", "block #157 after 67.7 s; pending tx committed", TEAL],
  ];
  const x0 = 7.0;
  heading(s, "Fault tolerance (n = 4, quorum 3)", x0, 1.45, W - MX - x0, { objectName: "Fault title" });
  phases.forEach((p, i) => {
    const y = 2.05 + i * 1.08;
    rect(s, x0, y, 1.5, 0.92, p[3], `Phase ${i} box`);
    card(s, x0 + 1.5, y, W - MX - x0 - 1.5, 0.92, `Phase ${i} panel`, i === 2 ? { warm: true } : {});
    text(s, p[0], { x: x0, y, w: 1.5, h: 0.92, fontSize: 28, bold: true, color: p[3] === ACC ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Phase ${i} validators` });
    text(s, p[1], { x: x0 + 1.7, y: y + 0.04, w: W - MX - x0 - 1.8, h: 0.32, fontSize: 15, italic: true, color: MUTED, objectName: `Phase ${i} action` });
    text(s, p[2], { x: x0 + 1.7, y: y + 0.34, w: W - MX - x0 - 1.8, h: 0.6, fontSize: 17, bold: true, objectName: `Phase ${i} result` });
  });
  text(s, "4 validators in Docker on one laptop: no inter-site latency.", { x: x0, y: 6.45, w: W - MX - x0, h: 0.38, fontSize: 15, italic: true, color: MUTED, objectName: "Besu note" });
  notes(s, GHAYTH, "1 min", [
    "Now the network figures, all from the 4-validator Besu network, with the same contracts.",
    "Confirmation time: the median is 1,981 milliseconds over 20 transactions sent one after the other, with a p95 of 2,069. That is about one block period of 2 seconds, and the transaction is final immediately, no waiting for confirmations. The four validators share the proposals almost equally: 24, 25, 25, 24 over the first 99 blocks.",
    "A burst of 20 transactions fitted in one block and all confirmed within 2,153 milliseconds; this is not a maximum-throughput test.",
    "Fault tolerance, as QBFT predicts. With one validator stopped, 5 of 5 transactions committed. With two stopped, below the quorum, block production stopped safely: no conflicting history and the transaction just waits. After restarting both, the next block came after 67.7 seconds and the pending transaction committed. The restart itself took about 6.7 seconds; the rest is QBFT round-change timers doubling while quorum was lost.",
    "All of this is on one laptop, so it shows consensus behaviour, not multi-site performance.",
  ]);
});

// 23. Limits and future work
add("Conclusion", async (s) => {
  s.addText("Limits and future work", { placeholder: "title" });
  const colW = (CW - 0.45) / 2, x2 = MX + colW + 0.45;
  card(s, MX, 1.35, colW, 5.5, "Limits card", { warm: true, top: ACC });
  await badge(s, fa.FaTriangleExclamation, MX + 0.2, 1.52, 0.55, "Limits", HEX.accent1);
  heading(s, "Limits (stated in the report)", MX + 0.9, 1.6, colW - 1.05, { fontSize: 22, objectName: "Limits title" });
  rect(s, MX + 0.2, 2.2, colW - 0.4, 0.03, ACC, "Limits rule");
  bullets(s, [
    "4 validators on one laptop: no inter-site latency",
    "Crash faults tested, not a dishonest validator",
    "Small samples; no throughput test",
    "No per-NGO scoping (AUD-08)",
    "Order blocked if the representative never acts (AUD-13)",
    "3 of 5 contracts; one admin account for governance",
    "Oracle problem: the chain proves who confirmed, not that goods arrived",
  ], { x: MX + 0.2, y: 2.35, w: colW - 0.35, h: 4.45, fontSize: 18, paraSpaceAfter: 8 });
  card(s, x2, 1.35, colW, 5.5, "Future card", { top: TEAL });
  await badge(s, fa.FaRoad, x2 + 0.2, 1.52, 0.55, "Future", HEX.accent2);
  heading(s, "Future work", x2 + 0.9, 1.6, colW - 1.05, { fontSize: 22, objectName: "Future title" });
  rect(s, x2 + 0.2, 2.2, colW - 0.4, 0.03, TEAL, "Future rule");
  bullets(s, [
    "Per-NGO scoping in the contracts",
    "Deadline or reassignment for a silent representative",
    "Campaign, Donation and Audit contracts",
    "Governance multisig; QBFT validator voting to admit NGOs",
    "Multi-site deployment: latency, throughput, Byzantine test",
    "Off-chain layer: salted document store, portals",
  ], { x: x2 + 0.2, y: 2.35, w: colW - 0.35, h: 4.45, fontSize: 18, paraSpaceAfter: 8 });
  notes(s, GHAYTH, "55 s", [
    "Our limits, stated honestly, as in the report.",
    "The four validators run on one laptop, so there is no latency between sites. We tested crash faults, not a dishonest validator. Our samples are small and we did not run a throughput test. Per-NGO scoping is not enforced yet, and an order can stay blocked if the representative never acts, AUD-13. Only three of the five contracts are implemented, and one admin account stands in for governance. And the oracle problem remains: the chain proves who confirmed a delivery, not that it happened.",
    "Future work follows directly: per-NGO scoping; a deadline or a reassignment for a silent representative; the Campaign, Donation and Audit contracts; a governance multisig and validator voting to admit new NGOs; a real multi-site deployment with latency, throughput and Byzantine tests; and the off-chain layer with salted document hashes and portals for donors, suppliers and representatives.",
  ]);
});

// 24. Conclusion
add("Conclusion", async (s) => {
  s.addText("Conclusion", { placeholder: "title" });
  const items = [
    [fa.FaFileContract, "Rules enforced in code", "pay only after verified delivery; 1,000 TND controller rule; bank-only settlement"],
    [fa.FaShieldHalved, "Audited", "14 findings; unauthorised operations rejected 69.7 % → 100 %, for +2.79 % gas"],
    [fa.FaServer, "Really federated", "4 QBFT validators: final in about 2 s, still working with one member down"],
  ];
  const cw = (CW - 2 * 0.25) / 3;
  for (let i = 0; i < 3; i++) {
    const x = MX + i * (cw + 0.25);
    card(s, x, 1.4, cw, 3.05, `Conclusion ${i + 1} card`, { top: [ACC, NAVY, TEAL][i] });
    await badge(s, items[i][0], x + cw / 2 - 0.4, 1.65, 0.8, `Conclusion ${i + 1}`, [HEX.accent1, HEX.dk1, HEX.accent2][i]);
    text(s, items[i][1], { x: x + 0.2, y: 2.6, w: cw - 0.4, h: 0.5, fontSize: 24, bold: true, align: "center", objectName: `Conclusion ${i + 1} title` });
    text(s, items[i][2], { x: x + 0.25, y: 3.15, w: cw - 0.5, h: 1.2, fontSize: 18, color: MUTED, align: "center", objectName: `Conclusion ${i + 1} text` });
  }
  rect(s, MX, 4.68, CW, 1.38, NAVY, "Main message band");
  rect(s, MX, 4.68, 0.1, 1.38, ACC, "Main message bar");
  text(s, "Main message", { x: MX + 0.4, y: 4.78, w: 6, h: 0.35, fontSize: 16, bold: true, color: ACC_LIGHT, objectName: "Main message title" });
  text(s, "No single organisation can produce, rewrite or block the record of how donated money is spent.", { x: MX + 0.4, y: 5.12, w: CW - 0.6, h: 0.85, fontSize: 24, bold: true, italic: true, color: WHITE, valign: "middle", objectName: "Conclusion message" });
  text(s, "AMENA – Accountable Multi-party Endorsement Network for Aid  ·  Every dinar, traced.", { x: MX, y: 6.2, w: 8.6, h: 0.35, fontSize: 16, italic: true, color: MUTED, objectName: "Conclusion name" });
  text(s, "Thank you. Questions?", { x: 8.9, y: 6.1, w: W - MX - 8.9, h: 0.55, fontSize: 26, bold: true, color: ACC_TXT, align: "right", valign: "middle", objectName: "Thanks" });
  notes(s, GHAYTH, "30 s", [
    "To conclude. AMENA, the Accountable Multi-party Endorsement Network for Aid, enforces the rule 'pay a supplier only after verified delivery' in code, with the 1,000 TND controller rule and bank-only settlement, without cryptocurrency and without personal data on-chain.",
    "We audited it: unauthorised operations rejected went from 69.7 to 100 percent, for under 3 percent more gas.",
    "And it is really federated: four QBFT validators, final in about two seconds, still working with one member down.",
    "No single organisation can produce, rewrite or block the record of how donated money is spent. Every dinar, traced. Thank you; we are happy to take your questions.",
  ]);
});

async function build() {
  let lastSec = null;
  for (let i = 0; i < PLAN.length; i++) {
    const p = PLAN[i];
    if (p.sec !== lastSec) { pres.addSection({ title: p.sec }); lastSec = p.sec; }
    const s = pres.addSlide({ masterName: p.master, sectionTitle: p.sec });
    if (p.master === "AMENA_FRAME") rect(s, 0, BAR_Y, (W * (i + 1)) / PLAN.length, BAR_H, ACC, "Progress bar");
    await p.fn(s);
  }
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log(`pptx: ${path.relative(process.cwd(), OUT)} (${PLAN.length} slides)`);
}

// Writes THEME's colours and fonts into the theme part (pptxgenjs cannot), so the scheme colours
// used on the slides resolve to the AMENA palette.
async function applyTheme(file, theme) {
  const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const order = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  const scheme = `<a:clrScheme name="${theme.name}">` + order.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k]}"/></a:${k}>`).join("") + "</a:clrScheme>";
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n))) {
    let xml = await zip.file(name).async("string");
    xml = xml.replace(/<a:clrScheme[^>]*>[\s\S]*?<\/a:clrScheme>/, scheme)
      .replace(/(<a:majorFont>\s*<a:latin typeface=")[^"]*"/, `$1${theme.headFontFace}"`)
      .replace(/(<a:minorFont>\s*<a:latin typeface=")[^"]*"/, `$1${theme.bodyFontFace}"`);
    zip.file(name, xml);
  }
  // copy files only: folder entries in the ZIP can stop cloud services from opening the deck
  const out = new JSZip();
  for (const [name, entry] of Object.entries(zip.files)) if (!entry.dir) out.file(name, await entry.async("nodebuffer"), { createFolders: false });
  fs.writeFileSync(file, await out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

function exportPdf() {
  if (process.platform !== "win32" || process.argv.includes("--no-pdf")) return;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(DIR, "export-pdf.ps1"), OUT, OUT_PDF], { encoding: "utf8" });
  process.stdout.write(r.stdout || "");
  if (r.status !== 0) { process.stderr.write(r.stderr || ""); console.log("pdf: PowerPoint export failed; open the .pptx and save as PDF"); }
}

build().then(exportPdf).catch((e) => { console.error(e); process.exit(1); });
