// Builds AMENA_Presentation.pptx (and .pdf through Microsoft PowerPoint, if installed).
//   cd docs/presentation && npm install && npm run build
// 24 slides, LaTeX Beamer look (headline with section navigation, frame-title bar, three-part
// footline, blocks, booktabs tables), AMENA navy / white / gold palette.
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
const DIAG = path.join(DIR, "..", "report", "diagrams");

const THEME = {
  name: "AMENA Beamer",
  headFontFace: "Arial",
  bodyFontFace: "Arial",
  colors: {
    dk1: "1B1F2A", lt1: "FFFFFF", dk2: "14213D", lt2: "EEF2F8",
    accent1: "E0A526", accent2: "14213D", accent3: "44516C", accent4: "9AA5BD", accent5: "D6DCE8", accent6: "3D4A66",
    hlink: "1F5FBF", folHlink: "5B6B8C",
  },
};
const HEX = THEME.colors;
const MONO = "Courier New"; // verbatim text (commands, function names)

const pres = new pptxgen();
pres.layout = "LAYOUT_16x9"; // 10 x 5.625 in
pres.author = "Team AMENA";
pres.title = "AMENA – Accountable Multi-party Endorsement Network for Aid";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const NAVY = C.text2, INK = C.text1, GOLD = C.accent1, PALE = C.background2, WHITE = C.background1;
const MUTED = C.accent3, SOFT = C.accent4, LINE = C.accent5, SLATE = C.accent6;

// ------------------------------------------------------------------ layouts
const HEAD_H = 0.27, BAR_Y = 0.27, BAR_H = 0.5, FOOT_Y = 5.385, FOOT_H = 0.24;
const footline = [
  { rect: { x: 0, y: FOOT_Y, w: 2.9, h: FOOT_H, fill: { color: HEX.dk2 } } },
  { rect: { x: 2.9, y: FOOT_Y, w: 4.2, h: FOOT_H, fill: { color: HEX.accent6 } } },
  { rect: { x: 7.1, y: FOOT_Y, w: 2.9, h: FOOT_H, fill: { color: HEX.accent5 } } },
  { text: { text: "R. Smida, G. Hajji, K. Ghanmi, R. Jelassi", options: { x: 0, y: FOOT_Y, w: 2.9, h: FOOT_H, fontSize: 8, color: WHITE, align: "center", valign: "middle", margin: 0 } } },
  { text: { text: "AMENA – Accountable Multi-party Endorsement Network for Aid", options: { x: 2.9, y: FOOT_Y, w: 4.2, h: FOOT_H, fontSize: 8, color: WHITE, align: "center", valign: "middle", margin: 0 } } },
  { text: { text: "Tunis Business School · December 2026", options: { x: 7.15, y: FOOT_Y, w: 2.3, h: FOOT_H, fontSize: 8, color: NAVY, align: "left", valign: "middle", margin: 0 } } },
  { rect: { x: 0, y: 0, w: 10, h: HEAD_H, fill: { color: HEX.dk1 } } },
];
const slideNumber = { x: 9.15, y: FOOT_Y + 0.01, w: 0.7, h: FOOT_H - 0.02, fontSize: 8, color: NAVY, align: "right", valign: "middle" };
pres.defineSlideMaster({
  title: "BEAMER_TITLE",
  background: { color: HEX.lt1 },
  objects: [
    ...footline,
    { placeholder: { options: { name: "title", type: "title", x: 1.0, y: 0.6, w: 8.0, h: 0.62, fontSize: 36, bold: true, color: WHITE, align: "center", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 1.0, y: 1.2, w: 8.0, h: 0.4, fontSize: 18, color: WHITE, align: "center", valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber,
});
pres.defineSlideMaster({
  title: "BEAMER_FRAME",
  background: { color: HEX.lt1 },
  objects: [
    ...footline,
    { rect: { x: 0, y: BAR_Y, w: 10, h: BAR_H, fill: { color: HEX.dk2 } } },
    { placeholder: { options: { name: "title", type: "title", x: 0.35, y: BAR_Y, w: 9.3, h: BAR_H, fontSize: 20, bold: true, color: WHITE, align: "left", valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber,
});

// ------------------------------------------------------------------ helpers
async function icon(Comp, hex, size = 256) {
  if (!Comp) throw new Error("missing icon");
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + hex, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}
function imgSize(file) { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
function fitImage(slide, file, x, y, maxW, maxH, name, alt) {
  const { w, h } = imgSize(file);
  const k = Math.min(maxW / w, maxH / h);
  const W = w * k, H = h * k;
  slide.addImage({ path: file, x: x + (maxW - W) / 2, y: y + (maxH - H) / 2, w: W, h: H, objectName: name, altText: alt });
}
// Projector readability: small text is bumped up (+1 pt below 10 pt, +0.5 pt up to 11.5 pt).
const bump = (f) => (f < 10 ? f + 1 : f <= 11.5 ? f + 0.5 : f);
const text = (slide, t, o) => {
  const opts = { isTextBox: true, fontSize: 12, color: INK, valign: "top", margin: 0, ...o };
  opts.fontSize = bump(opts.fontSize);
  return slide.addText(t, opts);
};
async function badge(slide, Comp, x, y, d, name, opts = {}) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: opts.fill || GOLD }, line: { type: "none" }, objectName: name + " circle" });
  const pad = d * 0.25;
  slide.addImage({ data: await icon(Comp, opts.iconHex || HEX.dk2), x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad, objectName: name + " icon", altText: "" });
}
// Beamer block: coloured title bar over a light body. Returns the body box.
const BLOCK = { block: [NAVY, WHITE], alert: [GOLD, NAVY], example: [SLATE, WHITE], muted: [MUTED, WHITE] };
function block(slide, x, y, w, h, title, name, kind = "block", bodyFill = PALE) {
  const [hd, fg] = BLOCK[kind];
  const th = 0.3;
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.06, fill: { color: bodyFill }, line: { type: "none" },
    shadow: { type: "outer", color: "000000", opacity: 0.18, blur: 3, offset: 1.5, angle: 90 }, objectName: name + " body" });
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: th, rectRadius: 0.06, fill: { color: hd }, line: { type: "none" }, objectName: name + " header" });
  slide.addShape(pres.shapes.RECTANGLE, { x, y: y + th / 2, w, h: th / 2, fill: { color: hd }, line: { type: "none" }, objectName: name + " header base" });
  text(slide, title, { x: x + 0.12, y, w: w - 0.24, h: th, fontSize: 12, bold: true, color: fg, valign: "middle", objectName: name + " title" });
  return { x: x + 0.12, y: y + th + 0.08, w: w - 0.24, h: h - th - 0.14 };
}
// Beamer itemize: triangle bullets; an item is a string, or { b: "bold lead", t: "rest", lvl: 1 }.
function bullets(slide, items, o) {
  const runs = [];
  items.forEach((it, k) => {
    const last = k === items.length - 1;
    const item = typeof it === "string" ? { t: it } : it;
    const para = { bullet: { code: item.lvl ? "2013" : "25B8", indent: 11 }, indentLevel: item.lvl || 0 };
    if (item.b) {
      runs.push({ text: item.b + (item.t ? " " : ""), options: { ...para, bold: true, color: o.leadColor || NAVY, breakLine: !item.t && !last } });
      if (item.t) runs.push({ text: item.t, options: { breakLine: !last } });
    } else runs.push({ text: item.t, options: { ...para, breakLine: !last } });
  });
  const { leadColor, ...rest } = o;
  text(slide, runs, { fontSize: 12, paraSpaceAfter: 4, ...rest });
}
// booktabs table: \toprule, \midrule, \bottomrule; no vertical lines.
function booktabs(slide, header, rows, o) {
  const top = { type: "solid", pt: 1.25, color: HEX.dk2 }, mid = { type: "solid", pt: 0.6, color: HEX.dk2 }, none = { type: "none" };
  const cell = (c, border, extra = {}) => {
    const t = typeof c === "object" && c !== null && "text" in c ? c : { text: String(c), options: {} };
    return { text: t.text, options: { border, valign: "middle", ...extra, ...t.options } };
  };
  const data = [header.map((h) => cell(h, [top, none, mid, none], { bold: true, color: HEX.dk2 }))];
  rows.forEach((r, i) => {
    const b = [i === 0 ? mid : none, none, i === rows.length - 1 ? top : none, none];
    data.push(r.map((c) => cell(c, b)));
  });
  const opts = { fontSize: 10, color: HEX.dk1, margin: [2, 5, 2, 5], ...o };
  opts.fontSize += 0.5;
  slide.addTable(data, opts);
}
const mono = (t, o = {}) => ({ text: t, options: { fontFace: MONO, ...o } });
const hl = (t, o = {}) => ({ text: t, options: { bold: true, fill: { color: HEX.lt2 }, ...o } });
function notes(slide, speaker, time, lines) { slide.addNotes(`[${speaker} · about ${time}]\n` + lines.join("\n")); }
const ROUA = "Roua Smida", KOUSSAY = "Koussay Ghanmi", ROOYA = "Rooya Jelassi", GHAYTH = "Ghayth Hajji";

// Headline navigation (Beamer "miniframes"): section names, one dot per slide, current slide filled.
const SECTIONS = ["Introduction", "Design", "Development", "Evaluation", "Conclusion"];
function navigation(slide, plan, idx) {
  const cur = plan[idx].sec;
  const sw = 10 / SECTIONS.length;
  SECTIONS.forEach((sec, si) => {
    const x0 = si * sw;
    text(slide, sec, { x: x0 + 0.1, y: 0.015, w: sw - 0.2, h: 0.13, fontSize: 7, color: sec === cur ? WHITE : SOFT, bold: sec === cur, align: "center", valign: "middle", objectName: `Nav ${sec}` });
    const members = plan.map((p, i) => ({ p, i })).filter((e) => e.p.sec === sec);
    const d = 0.055, gap = 0.035, total = members.length * d + (members.length - 1) * gap;
    members.forEach((e, k) => {
      const filled = e.i === idx;
      slide.addShape(pres.shapes.OVAL, { x: x0 + (sw - total) / 2 + k * (d + gap), y: 0.175, w: d, h: d,
        fill: filled ? { color: WHITE } : { type: "none" }, line: { color: sec === cur ? WHITE : SOFT, width: 0.5 }, objectName: `Nav dot ${e.i + 1}` });
    });
  });
}

// ------------------------------------------------------------------ slides
const PLAN = [];
const add = (sec, fn, master = "BEAMER_FRAME") => PLAN.push({ sec, fn, master });

// 1. Title
add("Introduction", async (s) => {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.8, y: 0.5, w: 8.4, h: 1.95, rectRadius: 0.1, fill: { color: NAVY }, line: { type: "none" },
    shadow: { type: "outer", color: "000000", opacity: 0.25, blur: 4, offset: 2, angle: 90 }, objectName: "Title block" });
  s.addText("AMENA", { placeholder: "title" });
  s.addText("Accountable Multi-party Endorsement Network for Aid", { placeholder: "body" });
  text(s, "Every dinar, traced.", { x: 1.0, y: 1.63, w: 8.0, h: 0.32, fontSize: 15, bold: true, italic: true, color: GOLD, align: "center", valign: "middle", objectName: "Tagline" });
  text(s, "A federated blockchain for traceable charity donations in Tunisia", { x: 1.0, y: 2.0, w: 8.0, h: 0.3, fontSize: 11, color: LINE, align: "center", valign: "middle", objectName: "Subtitle" });
  text(s, "Roua Smida  ·  Ghayth Hajji  ·  Koussay Ghanmi  ·  Rooya Jelassi", { x: 0.5, y: 2.65, w: 9, h: 0.35, fontSize: 15, color: NAVY, align: "center", objectName: "Authors" });
  text(s, "Blockchain course  ·  Tunis Business School  ·  December 2026", { x: 0.5, y: 3.07, w: 9, h: 0.3, fontSize: 12, italic: true, color: MUTED, align: "center", objectName: "Institute and date" });
  text(s, "The name also comes from the Tunisian word \u201camena\u201d (trust, safekeeping).", { x: 0.5, y: 3.5, w: 9, h: 0.3, fontSize: 11, italic: true, color: MUTED, align: "center", objectName: "Name origin" });
  await badge(s, fa.FaLink, 4.6, 4.05, 0.8, "Logo");
  notes(s, ROUA, "20 s", [
    "Good morning. We are team AMENA: Roua Smida, Ghayth Hajji, Koussay Ghanmi and Rooya Jelassi.",
    "AMENA stands for Accountable Multi-party Endorsement Network for Aid, and our tagline is 'Every dinar, traced'. The name also comes from the Tunisian word 'amena': trust, safekeeping.",
    "AMENA is a federated blockchain that traces charity donations in Tunisia, from the donor's payment to the goods delivered. In Parts 1 and 2 it was called 'Transparent Charity Donations'.",
  ]);
}, "BEAMER_TITLE");

// 2. Outline
add("Introduction", async (s) => {
  s.addText("Outline", { placeholder: "title" });
  const rows = [
    ["Problem, solution, why federated, how the smart contracts work together", "and how each business rule becomes a contract check", ROUA],
    ["Design and development", "assets, the three smart contracts, QBFT consensus, framework study", KOUSSAY],
    ["Scenario and live demo", "pay a supplier only after verified delivery, on a 4-validator Besu network", ROOYA],
    ["Evaluation and conclusion", "security audit v1 vs v2, AI tools, KPIs, limits", GHAYTH],
  ];
  rows.forEach((r, i) => {
    const y = 1.05 + i * 0.95;
    s.addShape(pres.shapes.OVAL, { x: 0.7, y: y + 0.05, w: 0.42, h: 0.42, fill: { color: NAVY }, line: { type: "none" },
      shadow: { type: "outer", color: "000000", opacity: 0.2, blur: 2, offset: 1, angle: 90 }, objectName: `Outline ball ${i + 1}` });
    text(s, String(i + 1), { x: 0.7, y: y + 0.05, w: 0.42, h: 0.42, fontSize: 14, bold: true, color: WHITE, align: "center", valign: "middle", objectName: `Outline number ${i + 1}` });
    text(s, r[0], { x: 1.35, y, w: 6.7, h: 0.3, fontSize: i === 0 ? 12.5 : 16, color: NAVY, valign: "middle", objectName: `Outline item ${i + 1}` });
    text(s, r[1], { x: 1.35, y: y + 0.32, w: 6.2, h: 0.28, fontSize: 11, italic: true, color: MUTED, objectName: `Outline detail ${i + 1}` });
    text(s, r[2], { x: 8.0, y, w: 1.5, h: 0.3, fontSize: 12, bold: true, color: NAVY, align: "right", valign: "middle", objectName: `Outline speaker ${i + 1}` });
  });
  text(s, "Questions after the talk.", { x: 1.35, y: 4.85, w: 6, h: 0.3, fontSize: 11, italic: true, color: MUTED, objectName: "Outline note" });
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
  for (let i = 0; i < 4; i++) {
    const x = 0.4 + i * 2.33;
    const b = block(s, x, 1.0, 2.15, 2.2, probs[i][1], `Problem ${i + 1}`);
    await badge(s, probs[i][0], x + 0.75, b.y + 0.05, 0.62, `Problem ${i + 1}`);
    text(s, probs[i][2], { x: b.x, y: b.y + 0.8, w: b.w, h: 1.1, fontSize: 11, align: "center", objectName: `Problem ${i + 1} text` });
  }
  const a = block(s, 0.4, 3.5, 9.2, 1.25, "Constraints in Tunisia (Part 1)", "Constraints", "alert");
  bullets(s, [
    { b: "Law:", t: "associations (Decree-Law 2011-88), personal data (Organic Law 2004-63), anti-money-laundering duties on banks" },
    { b: "Therefore:", t: "real money stays in the banking system, and personal data stays off any shared ledger" },
  ], { x: a.x, y: a.y, w: a.w, h: a.h, fontSize: 12 });
  notes(s, ROUA, "45 s", [
    "Donors to Tunisian charities rarely know whether their money reached the organisation they chose, whether it was spent on the promised project, and whether the goods were delivered.",
    "In Part 1 we listed four problems: fake campaigns, diverted funds, fake or inflated invoices, often through collusion between NGO staff and suppliers, and weak reporting. Each one reduces trust, and honest charities suffer with the dishonest ones.",
    "The law adds two constraints: Decree-Law 2011-88 for associations, Organic Law 2004-63 for personal data, and anti-money-laundering duties on banks. So real money must stay in the banking system, and personal data must stay off any shared ledger.",
  ]);
});

// 4. Solution
add("Introduction", async (s) => {
  s.addText("The solution: a shared ledger no single organisation controls", { placeholder: "title" });
  const d = block(s, 0.4, 0.95, 9.2, 0.85, "Core rule (implemented scenario)", "Core rule", "example");
  text(s, [{ text: "A supplier is paid ", options: {} }, { text: "only after", options: { bold: true, color: NAVY } },
    { text: " an independent representative confirms the delivery and the invoice is verified.", options: {} }],
  { x: d.x, y: d.y, w: d.w, h: d.h, fontSize: 13, italic: true, valign: "middle", objectName: "Rule" });
  const steps = ["Order issued", "Delivery co-signed", "Invoice verified", "Payment approved", "Bank settles"];
  for (let i = 0; i < steps.length; i++) {
    const x = 0.4 + i * 1.84;
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 2.05, w: 1.92, h: 0.66,
      fill: { color: i === 1 ? GOLD : NAVY }, line: { type: "none" }, objectName: `Step ${i + 1}` });
    text(s, steps[i], { x: x + (i ? 0.3 : 0.1), y: 2.05, w: 1.45, h: 0.66, fontSize: 11, bold: true, color: i === 1 ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Step ${i + 1} label` });
  }
  text(s, "Treasurer approves; strictly above 1,000 TND the independent controller co-signs", { x: 5.9, y: 2.78, w: 3.7, h: 0.4, fontSize: 9, italic: true, color: MUTED, align: "center", objectName: "Approval note" });
  const facts = [
    [fa.FaBuildingColumns, "No cryptocurrency", "Real TND moves through the partner bank; gas price is 0"],
    [fa.FaUserShield, "No personal data on-chain", "Documents stay off-chain; only their SHA-256 hash is stored"],
    [fa.FaFileSignature, "Every step signed", "By the responsible person; final once recorded"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.4 + i * 3.1;
    await badge(s, facts[i][0], x, 3.4, 0.58, `Fact ${i + 1}`);
    text(s, facts[i][1], { x: x + 0.72, y: 3.38, w: 2.3, h: 0.32, fontSize: 13, bold: true, color: NAVY, objectName: `Fact ${i + 1} title` });
    text(s, facts[i][2], { x: x + 0.72, y: 3.72, w: 2.3, h: 0.6, fontSize: 11, objectName: `Fact ${i + 1} text` });
  }
  text(s, "Honest limit: the ledger proves who confirmed what, and when; not that the goods arrived (oracle problem). Hence independent confirmations.",
    { x: 0.4, y: 4.6, w: 9.2, h: 0.5, fontSize: 10, italic: true, color: MUTED, objectName: "Oracle note" });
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
    ["Public", fa.FaGlobe, ["Anonymous participants", "All data visible to everyone", "Fees paid in cryptocurrency"], "muted", "✗"],
    ["Private", fa.FaBuilding, ["One operator controls the ledger", "It can rewrite or hide records", "The trust problem remains"], "muted", "✗"],
    ["Federated", fa.FaHandshake, ["Known, accountable members", "No single party can rewrite: 3 of 4 validators", "No fees, immediate finality"], "alert", "✓"],
  ];
  for (let i = 0; i < 3; i++) {
    const [name, ic, items, kind, mark] = cols[i];
    const x = 0.4 + i * 3.1;
    const b = block(s, x, 1.0, 2.9, 3.0, name, `${name} column`, kind);
    await badge(s, ic, x + 1.17, b.y + 0.05, 0.56, name, kind === "alert" ? {} : { fill: LINE });
    text(s, items.map((t, k) => ({ text: `${mark}  ${t}`, options: { breakLine: k < items.length - 1 } })),
      { x: b.x + 0.05, y: b.y + 0.8, w: b.w - 0.1, h: 1.9, fontSize: 13, color: kind === "alert" ? NAVY : INK, bold: kind === "alert", paraSpaceAfter: 8, objectName: `${name} points` });
  }
  text(s, "Chapter 1: a shared, replicated, permissioned ledger among organisations that check each other.", { x: 0.4, y: 4.3, w: 9.2, h: 0.4, fontSize: 12, italic: true, color: MUTED, align: "center", objectName: "Federated note" });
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
  const LN = (o) => ({ color: HEX.dk2, width: 1.5, ...o });
  // Callers
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.4, y: 0.95, w: 9.2, h: 0.36, rectRadius: 0.05, fill: { color: PALE }, line: { color: LINE, width: 0.75 }, objectName: "Callers" });
  text(s, "Signed transactions from accounts that hold a role", { x: 0.4, y: 0.95, w: 9.2, h: 0.36, fontSize: 11, italic: true, color: NAVY, align: "center", valign: "middle", objectName: "Callers label" });
  const BX = [0.4, 3.85, 7.3], BW = 2.3, BY = 1.55, BH = 2.3;
  BX.forEach((x, i) => s.addShape(pres.shapes.LINE, { x: x + BW / 2, y: 1.31, w: 0, h: BY - 1.31, line: LN({ endArrowType: "triangle" }), objectName: `Call arrow ${i + 1}` }));
  const boxes = [
    ["AmenaPayments", ["requestPayment", "approveAsTreasurer", "approveAsController", "rejectPayment", "settlePayment"]],
    ["AmenaProcurement", ["createOrder, acceptOrder", "submitDeliveryReceipt", "confirmDelivery", "disputeDelivery", "resolveDispute", "submitInvoice", "verifyInvoice", "isPayable (view)", "getOrder (view)"]],
    ["AmenaRoles", ["grantRole, revokeRole", "hasRole (view)", "exclusive roles", "(RoleConflict)"]],
  ];
  boxes.forEach(([name, fns], i) => {
    const b = block(s, BX[i], BY, BW, BH, name, `Contract ${name}`, i === 0 ? "alert" : "block");
    text(s, fns.map((f, k) => ({ text: f, options: { breakLine: k < fns.length - 1 } })), { x: b.x, y: b.y, w: b.w, h: b.h, fontSize: 8.5, fontFace: MONO, color: INK, paraSpaceAfter: 0, objectName: `${name} functions` });
  });
  // Payments -> Procurement, Procurement -> Roles
  const AY = BY + 0.75;
  [[0, "isPayable()", "getOrder()"], [1, "hasRole()", ""]].forEach(([i, l1, l2]) => {
    const x0 = BX[i] + BW, x1 = BX[i + 1];
    s.addShape(pres.shapes.LINE, { x: x0, y: AY, w: x1 - x0, h: 0, line: LN({ endArrowType: "triangle" }), objectName: `Read arrow ${i + 1}` });
    text(s, l1, { x: x0, y: AY - 0.3, w: x1 - x0, h: 0.26, fontSize: 9, fontFace: MONO, bold: true, color: NAVY, align: "center", valign: "bottom", objectName: `Read label ${i + 1}` });
    if (l2) text(s, l2, { x: x0, y: AY + 0.04, w: x1 - x0, h: 0.26, fontSize: 9, fontFace: MONO, bold: true, color: NAVY, align: "center", objectName: `Read label ${i + 1}b` });
  });
  // Payments -> Roles (under the boxes)
  const LY = BY + BH + 0.2, xa = BX[0] + BW / 2, xb = BX[2] + BW / 2;
  s.addShape(pres.shapes.LINE, { x: xa, y: BY + BH, w: 0, h: 0.2, line: LN(), objectName: "Roles link down" });
  s.addShape(pres.shapes.LINE, { x: xa, y: LY, w: xb - xa, h: 0, line: LN(), objectName: "Roles link across" });
  s.addShape(pres.shapes.LINE, { x: xb, y: BY + BH, w: 0, h: 0.2, flipV: true, line: LN({ endArrowType: "triangle" }), objectName: "Roles link up" });
  text(s, [{ text: "hasRole()", options: { fontFace: MONO, bold: true, color: NAVY } }, { text: "  every restricted function checks the caller's role (and that the supplier is not suspended)", options: { italic: true, color: MUTED } }],
    { x: xa + 0.3, y: LY + 0.03, w: xb - xa - 0.6, h: 0.28, fontSize: 9, align: "center", objectName: "Roles link label" });
  const facts = [
    ["One-way", "Payments → Procurement → Roles; never the reverse"],
    ["Read-only cross-contract calls", "only view functions: no reentrancy surface"],
    ["An event on every state change", "e.g. PaymentRequested, DeliveryConfirmed: the audit trail"],
  ];
  facts.forEach((f, i) => {
    const b = block(s, 0.4 + i * 3.1, 4.45, 2.9, 0.82, f[0], `Interaction fact ${i + 1}`, "example");
    text(s, f[1], { x: b.x, y: b.y - 0.03, w: b.w, h: b.h, fontSize: 9.5, objectName: `Interaction fact ${i + 1} text` });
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
  const M = (t) => mono(t, { fontSize: 8.5 });
  const E = (t) => mono(t, { fontSize: 8.5, bold: true, color: HEX.dk2 });
  const FN = (...ls) => ({ text: ls.map((l, k) => ({ text: l, options: { fontFace: MONO, fontSize: 8.5, breakLine: k < ls.length - 1 } })), options: {} });
  booktabs(s, ["Business rule", "Contract.function", "If broken (error)"], [
    ["Pay only after verified delivery (delivered and invoice verified)", M("AmenaPayments.requestPayment"), E("OrderNotPayable")],
    ["Only the named representative confirms the delivery", M("AmenaProcurement.confirmDelivery"), E("NotOrderBeneficiaryRep")],
    ["The requester cannot approve their own request", M("AmenaPayments.approveAsTreasurer"), E("RequesterCannotApprove")],
    ["Strictly above 1,000 TND the controller must also approve, and differ from the treasurer", M("AmenaPayments.approveAsController"), E("ControllerMustDifferFromTreasurer")],
    ["One payment per order", M("AmenaPayments.requestPayment"), E("PaymentAlreadyExists")],
    ["Only the bank settles, with its reference hash", M("AmenaPayments.settlePayment"), E("MissingRole")],
    ["A suspended supplier is not paid", FN("AmenaPayments.requestPayment", "AmenaPayments.settlePayment"), E("SupplierSuspended")],
  ], { x: 0.4, y: 0.92, w: 9.2, colW: [3.75, 2.85, 2.6], fontSize: 10, rowH: 0.44 });
  text(s, [{ text: "A broken rule reverts the whole transaction: ", options: { bold: true, color: NAVY } },
    { text: "no state change, and the attempt is still visible (demo step [4]: OrderNotPayable). Above 1,000 TND, a payment without the controller's approval stays Requested and cannot be settled.", options: {} }],
  { x: 0.4, y: 4.62, w: 9.2, h: 0.6, fontSize: 10, objectName: "Revert note" });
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
  booktabs(s, ["Asset", "Main on-chain attributes", "States"], [
    [hl("Purchase order"), "orderId, campaignId, allocationId, issuedBy, supplier, beneficiaryRep, totalAmount, itemsHash, receiptHash + status, invoiceHash + status", "Issued, Accepted, Delivered, Cancelled; evidence: None, Submitted, Verified, Disputed, Rejected"],
    [hl("Payment"), "paymentId, orderId, supplier, amount (copied from the order), requestedBy, treasurer / controller approval, needsController, bankReferenceHash", "Requested, Approved, Settled, Rejected"],
    [hl("Supplier"), "approval by the bank = holding SUPPLIER_ROLE; suspension = revocation", "Approved, Suspended"],
    [D("Campaign"), D("campaignId, purposeHash, ngoId, targetAmount, dates"), D("Draft, Active, Suspended, Closed")],
    [D("Donation"), D("donationId, campaignId, donorPseudonym, amount, bankReferenceHash"), D("Confirmed, Refunded")],
    [D("Allocation, milestone, audit attestation"), D("ceiling and spent amount; confirmations; auditor opinion + reportHash"), D("design only")],
  ], { x: 0.4, y: 0.92, w: 9.2, colW: [1.75, 4.45, 3.0], fontSize: 10.5, rowH: 0.48 });
  text(s, [{ text: "Implemented ", options: { bold: true, color: NAVY } }, { text: "(highlighted) and ", options: {} }, { text: "design only", options: { italic: true, color: MUTED } },
    { text: ". Amounts in millimes (1 TND = 1,000), so no decimals. Documents stay off-chain; only their SHA-256 hash is stored.", options: {} }],
  { x: 0.4, y: 4.8, w: 9.2, h: 0.5, fontSize: 10, objectName: "Assets note" });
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
  text(s, [{ text: "Design: ", options: { bold: true, color: NAVY } }, { text: "Campaign, Donation, Procurement, Payment, Audit + role registry.  ", options: {} },
    { text: "Implemented for the scenario: ", options: { bold: true, color: NAVY } }, { text: "3 contracts, Solidity 0.8.28 + OpenZeppelin.", options: {} }],
  { x: 0.4, y: 0.92, w: 9.2, h: 0.32, fontSize: 11, objectName: "Contracts intro" });
  fitImage(s, path.join(DIR, "diagrams", "contracts-simple.png"), 0.4, 1.28, 9.2, 2.85, "Contracts diagram",
    "Accounts call AmenaProcurement and AmenaPayments; AmenaPayments reads isPayable and getOrder from AmenaProcurement; both read roles from AmenaRoles");
  const facts = [
    ["One-way dependencies", "Payments → Procurement → Roles"],
    ["Read-only cross-contract calls", "isPayable, getOrder, hasRole: no reentrancy surface"],
    ["Events and custom errors", "every state change emits an event: the audit trail"],
  ];
  facts.forEach((f, i) => {
    const b = block(s, 0.4 + i * 3.1, 4.2, 2.9, 0.98, f[0], `Contract fact ${i + 1}`);
    text(s, f[1], { x: b.x, y: b.y - 0.02, w: b.w, h: b.h, fontSize: 10, objectName: `Contract fact ${i + 1} text` });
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
  const F = (t) => mono(t, { fontSize: 9 });
  booktabs(s, ["Function", "Who may call", "Effect"], [
    [F("grantRole(role, account)"), "admin of the role", "assign a role; the bank approves a supplier"],
    [F("revokeRole(role, account)"), "admin of the role", "remove a role; the bank suspends a supplier"],
    [F("renounceRole(role, self)"), "the account itself", "give up its own role"],
    [F("hasRole(role, account)"), "anyone (view)", "read by the two other contracts"],
  ], { x: 0.4, y: 0.95, w: 5.6, colW: [2.25, 1.45, 1.9], fontSize: 9.5, rowH: 0.42 });
  const b = block(s, 0.4, 3.2, 5.6, 1.95, "Roles (OpenZeppelin AccessControl)", "Role list", "example");
  const pairs = [["NGO_FINANCE_ROLE", "TREASURER_ROLE"], ["BANK_ROLE", "CONTROLLER_ROLE"], ["SUPPLIER_ROLE", "BENEFICIARY_REP_ROLE"], ["AUDITOR_ROLE", "ADMIN_ROLE"]];
  text(s, pairs.map((p, k) => ({ text: p[0].padEnd(20) + p[1], options: { breakLine: k < pairs.length - 1 } })),
    { x: b.x, y: b.y, w: b.w, h: 1.05, fontSize: 9, fontFace: MONO, color: NAVY, objectName: "Role constants" });
  text(s, "BANK_ROLE is the admin of SUPPLIER_ROLE. In the prototype one deployer holds ADMIN_ROLE; in the target design, a governance multisig.", { x: b.x, y: b.y + 1.05, w: b.w, h: 0.5, fontSize: 9.5, italic: true, color: MUTED, objectName: "Role admin note" });
  await badge(s, fa.FaUserShield, 6.3, 0.98, 0.55, "Roles");
  const r = block(s, 6.3, 1.65, 3.3, 3.5, "Rules enforced", "Roles rules", "alert");
  bullets(s, [
    { b: "Only the bank", t: "approves or suspends suppliers" },
    { b: "Exclusive roles (v2):", t: "supplier, representative, auditor, admin cannot hold another role" },
    { lvl: 1, t: "RoleConflict" },
    { b: "Governance kept (v2):", t: "the last admin cannot be removed" },
    { lvl: 1, t: "LastAdminCannotBeRemoved" },
    { b: "No zero address", t: "and admin ≠ bank (ZeroAddress)" },
  ], { x: r.x, y: r.y, w: r.w, h: r.h, fontSize: 10 });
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
  fitImage(s, path.join(DIAG, "04a-order-states.png"), 1.2, 0.9, 7.6, 1.3, "Order state diagram",
    "Order states: Issued, Accepted, Delivered, Cancelled");
  const F = (t) => mono(t, { fontSize: 8.5 });
  booktabs(s, ["Function", "Who may call", "Rule / effect"], [
    [F("createOrder(…, supplier, rep, amount, itemsHash)"), "NGO finance officer", "supplier is bank-approved; representative named; Issued"],
    [F("acceptOrder(id)"), "the order's supplier", "Issued → Accepted"],
    [F("submitDeliveryReceipt(id, receiptHash)"), "the order's supplier", "receipt Submitted; supplier still approved (v2)"],
    [F("confirmDelivery(id) / disputeDelivery(id, reason)"), "the named representative", "receipt Verified → order Delivered; or Disputed"],
    [F("resolveDispute(id, accepted)"), "independent controller", "Verified + Delivered, or Rejected (resubmit)"],
    [F("submitInvoice / verifyInvoice / rejectInvoice"), "supplier / finance officer", "only after delivery; reject needs a reason hash"],
    [F("cancelOrder(id)"), "NGO finance officer", "Issued or Accepted, no receipt pending"],
    [F("isPayable(id)"), "anyone (view)", "Delivered and invoice Verified"],
  ], { x: 0.4, y: 2.3, w: 9.2, colW: [4.0, 2.0, 3.2], fontSize: 9, rowH: 0.3 });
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
  fitImage(s, path.join(DIAG, "04b-payment-states.png"), 1.2, 0.88, 7.6, 1.15, "Payment state diagram",
    "Payment states: Requested, Approved, Settled, Rejected");
  const F = (t) => mono(t, { fontSize: 8.5 });
  booktabs(s, ["Function", "Who may call", "Rules enforced"], [
    [F("requestPayment(orderId)"), "NGO finance officer", "isPayable; one active payment per order; amount and supplier read from the order; supplier not suspended (v2)"],
    [F("approveAsTreasurer(id)"), "treasurer", "caller ≠ requester; Approved at once if ≤ 1,000 TND"],
    [F("approveAsController(id)"), "independent controller", "only if > 1,000 TND; caller ≠ requester and ≠ treasurer"],
    [F("rejectPayment(id, reasonHash)"), "treasurer, controller, bank", "caller ≠ requester; frees the order for a new request"],
    [F("settlePayment(id, bankRefHash)"), "bank only", "status Approved; bank reference hash recorded; supplier not suspended (v2)"],
  ], { x: 0.4, y: 2.08, w: 9.2, colW: [2.75, 1.85, 4.6], fontSize: 9, rowH: 0.33 });
  const a = block(s, 0.4, 4.48, 9.2, 0.75, "Controller threshold", "Threshold", "alert");
  text(s, [{ text: "CONTROLLER_THRESHOLD = 1_000_000", options: { fontFace: MONO, bold: true, color: NAVY } },
    { text: " millimes (1,000 TND). The controller is required when amount > threshold (strictly above).", options: {} }],
  { x: a.x, y: a.y - 0.03, w: a.w, h: a.h - 0.1, fontSize: 10, valign: "middle", objectName: "Threshold text" });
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
  const b = block(s, 0.4, 1.0, 3.5, 3.6, "QBFT in AMENA", "Consensus stats");
  const stats = [["4", "validators: NGO A, NGO B, partner bank, regulator"], ["3 of 4", "commit seals make a block final: no forks"], ["f = 1", "faulty or dishonest validator tolerated (n = 3f + 1)"]];
  stats.forEach((st, i) => {
    text(s, st[0], { x: b.x, y: b.y + i * 1.05, w: b.w, h: 0.5, fontSize: 28, bold: true, color: NAVY, objectName: `Consensus stat ${i + 1}` });
    text(s, st[1], { x: b.x, y: b.y + i * 1.05 + 0.5, w: b.w, h: 0.45, fontSize: 10, color: MUTED, objectName: `Consensus label ${i + 1}` });
  });
  booktabs(s, ["Protocol", "Why not / why"], [
    ["Proof of Work", "energy, anonymous miners, needs a reward token"],
    ["Proof of Stake", "needs a staked cryptocurrency, which AMENA excludes"],
    ["Raft", "crash faults only: a dishonest member is not tolerated"],
    [hl("QBFT", { color: HEX.dk2 }), hl("known validators, no token, immediate finality, tolerates 1 dishonest member")],
  ], { x: 4.2, y: 1.0, w: 5.4, colW: [1.35, 4.05], fontSize: 10.5, rowH: 0.52 });
  text(s, "Proposers rotate: each block is proposed by one validator, validated and signed by the others. Our threat model (Part 1) includes a dishonest member, e.g. an NGO colluding with a supplier.",
    { x: 4.2, y: 3.85, w: 5.4, h: 0.8, fontSize: 10, italic: true, color: MUTED, objectName: "Consensus note" });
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
  const B = (t) => hl(t, { align: "center", color: HEX.dk2 });
  booktabs(s, ["", { text: "Besu + QBFT", options: { align: "center" } }, { text: "Fabric", options: { align: "center" } }, { text: "Hedera", options: { align: "center" } }, { text: "Ethereum", options: { align: "center" } }], [
    ["Run by our members", B("Yes"), N("Yes"), N("No (council)"), N("No (public)")],
    ["Dishonest member", B("BFT"), N("crash only (Ch. 5)"), N("aBFT, third parties"), N("public PoS")],
    ["Finality", B("Immediate"), N("Immediate"), N("Immediate"), N("about 13 min")],
    ["Fees", B("None"), N("None"), N("HBAR"), N("ETH gas")],
    ["Language / tools", B("Solidity, Hardhat"), N("Go / Java, heavier"), N("Solidity"), N("Solidity, Hardhat")],
  ], { x: 0.4, y: 0.95, w: 9.2, colW: [1.9, 1.85, 1.85, 1.8, 1.8], fontSize: 10.5, rowH: 0.36 });
  await badge(s, fa.FaFlask, 0.4, 3.35, 0.55, "Hardhat");
  text(s, [{ text: "Hardhat: ", options: { bold: true, color: NAVY } }, { text: "tests and audit. Same EVM bytecode, instant blocks: 127 tests, coverage, gas reports. No consensus.", options: {} }],
    { x: 1.1, y: 3.3, w: 3.7, h: 0.75, fontSize: 10.5, valign: "middle", objectName: "Hardhat note" });
  await badge(s, fa.FaServer, 5.0, 3.35, 0.55, "Besu");
  text(s, [{ text: "Besu QBFT: ", options: { bold: true, color: NAVY } }, { text: "4 validators in Docker (NGO A, NGO B, bank, regulator), the same contracts unchanged.", options: {} }],
    { x: 5.7, y: 3.3, w: 3.9, h: 0.75, fontSize: 10.5, valign: "middle", objectName: "Besu note" });
  const a = block(s, 0.4, 4.25, 9.2, 0.92, "Changed since Part 2", "Part 2 change", "alert");
  text(s, "Part 2 chose Hyperledger Fabric; this study led us to Besu + QBFT. Participants, roles, identity issuers, assets, states and the 1,000 TND rule are unchanged.",
    { x: a.x, y: a.y - 0.03, w: a.w, h: a.h - 0.1, fontSize: 10, valign: "middle", objectName: "Part 2 text" });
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
  s.addText("Scenario: pay a supplier only after verified delivery", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "05-sequence.png"), 0.3, 0.9, 6.2, 4.3, "Sequence diagram",
    "Sequence: order, acceptance, receipt, rejected early payment request, co-signature, invoice, request, treasurer and controller approvals, bank settlement");
  const b = block(s, 6.65, 0.98, 2.95, 4.2, "2,500 TND food order", "Rules card");
  bullets(s, [
    { b: "Early request rejected:", t: "OrderNotPayable" },
    "Only the named representative co-signs",
    "Amount copied from the order",
    "Requester cannot approve",
    "> 1,000 TND: controller ≠ treasurer",
    "One payment per order; only the bank settles",
  ], { x: b.x, y: b.y, w: b.w, h: 2.75, fontSize: 10.5 });
  text(s, "10 transactions above 1,000 TND, 9 at or below", { x: b.x, y: b.y + 2.95, w: b.w, h: 0.5, fontSize: 10, bold: true, color: MUTED, objectName: "Tx count" });
  notes(s, ROOYA, "1 min", [
    "Our scenario: a food-parcel order of 2,500 TND, which is above 1,000 TND, so the controller must co-sign.",
    "The finance officer issues the order to a bank-approved supplier and names the beneficiary representative. The supplier accepts, delivers and records the hash of the delivery receipt.",
    "Here, in red, the finance officer tries to request payment too early. The payment contract asks procurement: is this order payable? No. The call reverts with OrderNotPayable, and nothing changes.",
    "Then the named representative co-signs, and the order becomes Delivered. The supplier submits the invoice, the finance officer verifies it and requests payment; the amount is read from the order.",
    "The treasurer approves, the controller co-signs, and after the real transfer the bank settles with its bank reference hash.",
    "That is 10 signed transactions; at or below 1,000 TND it would be 9. Now let me show it live.",
  ]);
});

// 16. Live demo 1
add("Development", async (s) => {
  s.addText("Live demo (1/2): deploy and run the scenario on Besu", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "06-prototype.png"), 0.3, 0.92, 5.4, 4.3, "Prototype diagram",
    "Same Solidity sources run on Hardhat for tests and on a 4-validator Besu QBFT network in Docker");
  const b = block(s, 5.85, 0.98, 3.75, 2.25, "On the terminal (Git Bash)", "Demo commands", "example");
  text(s, [
    { text: "./besu/stop.sh && ./besu/start.sh", options: { breakLine: true } },
    { text: "npx hardhat run scripts/deploy.ts \\", options: { breakLine: true } },
    { text: "    --network besu", options: { breakLine: true } },
    { text: "npx hardhat run scripts/demo.ts \\", options: { breakLine: true } },
    { text: "    --network besu", options: {} },
  ], { x: b.x, y: b.y + 0.02, w: b.w, h: b.h, fontSize: 9, fontFace: MONO, color: NAVY, paraSpaceAfter: 3, objectName: "Demo commands text" });
  const w = block(s, 5.85, 3.4, 3.75, 1.78, "Watch for", "Watch for", "alert");
  bullets(s, [
    { b: "Step [4]:", t: "REJECTED, OrderNotPayable" },
    "tx hash, block, proposing validator",
    "Final state: payment Settled",
  ], { x: w.x, y: w.y, w: w.w, h: w.h, fontSize: 10.5 });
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
    const x = 0.75 + i * 2.25;
    const [name, up, sub] = nodes[i];
    await badge(s, up ? fa.FaServer : fa.FaPlugCircleXmark, x + 0.35, 1.0, 0.8, `Validator ${i + 1}`, up ? {} : { fill: LINE, iconHex: HEX.accent3 });
    text(s, name, { x: x - 0.2, y: 1.88, w: 1.9, h: 0.3, fontSize: 13, bold: true, color: up ? NAVY : MUTED, align: "center", objectName: `Validator ${i + 1} name` });
    text(s, up ? "running" : "stopped", { x: x - 0.2, y: 2.16, w: 1.9, h: 0.25, fontSize: 10, italic: true, color: up ? MUTED : GOLD, bold: !up, align: "center", objectName: `Validator ${i + 1} state` });
    if (sub) text(s, sub, { x: x - 0.3, y: 2.4, w: 2.1, h: 0.25, fontSize: 8, fontFace: MONO, color: MUTED, align: "center", objectName: `Validator ${i + 1} note` });
  }
  text(s, "3 running ≥ quorum of 3: blocks continue", { x: 0.4, y: 2.72, w: 9.2, h: 0.35, fontSize: 14, bold: true, color: NAVY, align: "center", objectName: "Quorum line" });
  const b = block(s, 0.4, 3.2, 5.0, 1.98, "Commands", "Fault commands", "example");
  text(s, [
    { text: "docker stop amena-ngo-b", options: { breakLine: true } },
    { text: "MODE=send N=3 TIMEOUT=30 npx hardhat run \\", options: { breakLine: true } },
    { text: "    scripts/besu-probe.ts --network besu", options: { breakLine: true } },
    { text: "docker start amena-ngo-b", options: {} },
  ], { x: b.x, y: b.y + 0.02, w: b.w, h: b.h, fontSize: 9, fontFace: MONO, color: NAVY, paraSpaceAfter: 3, objectName: "Fault commands text" });
  const e = block(s, 5.6, 3.2, 4.0, 1.98, "What to expect", "Fault expectations", "alert");
  bullets(s, [
    { b: "3/3", t: "transactions committed" },
    "one may take about 5–6 s: round change when NGO B's turn to propose comes",
    "NGO B restarts and catches up: 3 peers again",
  ], { x: e.x, y: e.y, w: e.w, h: e.h, fontSize: 10 });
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
  const m = block(s, 0.4, 0.98, 3.9, 2.35, "Method", "Audit method");
  text(s, ["Freeze v1 (tag v1-before-audit)", "Review every function against a checklist", "Write each finding as an attack test", "Fix in v2 (tag v2-after-audit), rerun all tests"]
    .map((t, k, a) => ({ text: t, options: { bullet: { type: "number" }, breakLine: k < a.length - 1 } })),
  { x: m.x, y: m.y, w: m.w, h: m.h, fontSize: 10.5, paraSpaceAfter: 5, objectName: "Method steps" });
  text(s, "14 findings", { x: 0.4, y: 3.5, w: 3.9, h: 0.3, fontSize: 13, bold: true, color: NAVY, objectName: "Findings title" });
  const sev = [["2", "High"], ["4", "Medium"], ["4", "Low"], ["4", "Info"]];
  sev.forEach((v, i) => {
    const x = 0.4 + i * 0.98;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 3.85, w: 0.88, h: 0.8, rectRadius: 0.06, fill: { color: i === 0 ? GOLD : PALE }, line: { type: "none" }, objectName: `Severity ${v[1]}` });
    text(s, v[0], { x, y: 3.87, w: 0.88, h: 0.45, fontSize: 20, bold: true, color: NAVY, align: "center", objectName: `Severity ${v[1]} count` });
    text(s, v[1], { x, y: 4.3, w: 0.88, h: 0.3, fontSize: 9, color: NAVY, align: "center", objectName: `Severity ${v[1]} label` });
  });
  text(s, "7 fixed · 3 accepted · 4 no issue", { x: 0.4, y: 4.8, w: 3.9, h: 0.3, fontSize: 10.5, italic: true, color: MUTED, objectName: "Findings status" });
  s.addChart(pres.charts.BAR, [
    { name: "v1 (before audit)", labels: ["Wrong role (17)", "Rule bypass (6)", "Audit attacks (10)"], values: [17, 6, 0] },
    { name: "v2 (after audit)", labels: ["Wrong role (17)", "Rule bypass (6)", "Audit attacks (10)"], values: [17, 6, 10] },
  ], {
    x: 4.55, y: 0.95, w: 5.05, h: 3.55, barDir: "col", barGrouping: "clustered", chartColors: [HEX.accent4, HEX.dk2],
    showTitle: true, title: "Unauthorised operations rejected, per group", titleFontSize: 11, titleColor: HEX.dk2, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 10, dataLabelColor: HEX.dk1, dataLabelFontFace: "+mn-lt",
    catAxisLabelFontSize: 9, catAxisLabelColor: HEX.accent3, catAxisLabelFontFace: "+mn-lt", valAxisHidden: true, valAxisMaxVal: 20,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 9, legendFontFace: "+mn-lt", objectName: "Attack chart",
  });
  text(s, [{ text: "23 / 33 (69.7 %)", options: { bold: true, color: MUTED } }, { text: "  →  ", options: {} }, { text: "33 / 33 (100 %)", options: { bold: true, color: NAVY } }],
    { x: 4.55, y: 4.6, w: 5.05, h: 0.45, fontSize: 18, align: "center", objectName: "Attack totals" });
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
  const SV = (t) => ({ text: t, options: { bold: true, color: t === "High" ? HEX.dk2 : HEX.accent3, fill: t === "High" ? { color: HEX.accent1 } : undefined, align: "center" } });
  const F = (t) => mono(t, { fontSize: 8.5 });
  booktabs(s, ["ID", "Finding in v1", { text: "Sev.", options: { align: "center" } }, "v2"], [
    [F("AUD-01"), "A supplier suspended by the bank could still be paid", SV("High"), "Fixed: role re-checked at each step (SupplierSuspended)"],
    [F("AUD-02"), "Independent roles could be combined (bank as supplier, supplier as representative)", SV("High"), "Fixed: exclusive roles (RoleConflict)"],
    [F("AUD-03"), "A revoked representative could still confirm or dispute", SV("Medium"), "Fixed: role re-checked"],
    [F("AUD-04"), "The admin could grant itself roles and run a payment alone", SV("Medium"), "Fixed: admin role exclusive; target: multisig"],
    [F("AUD-05"), "The last admin could renounce: governance lost", SV("Medium"), "Fixed: LastAdminCannotBeRemoved"],
    [F("AUD-06"), "Zero addresses accepted; admin = bank accepted", SV("Low"), "Fixed: ZeroAddress, RoleConflict"],
    [F("AUD-07"), "Payments could use another role registry", SV("Low"), "Fixed: RolesMismatch"],
    [F("AUD-08"), "No per-NGO scoping: NGO B can act on NGO A's orders", SV("Medium"), hl("Accepted: future work", { color: HEX.dk2 })],
    [F("AUD-09"), "Hashes of short documents could be guessed", SV("Low"), hl("Accepted: salted hash off-chain", { color: HEX.dk2 })],
    [F("AUD-13"), "An order stays blocked if the representative never confirms or disputes", SV("Low"), hl("Accepted: known limitation", { color: HEX.dk2 })],
    [F("AUD-10–12, 14"), "Reentrancy, integers, front-running, events", SV("Info"), "No issue found"],
  ], { x: 0.4, y: 0.88, w: 9.2, colW: [1.1, 4.3, 0.7, 3.1], fontSize: 9, rowH: 0.32 });
  text(s, "Cost of the fixes: +2.79 % gas on the 2,500 TND flow (929,391 → 955,337).", { x: 0.4, y: 5.02, w: 9.2, h: 0.28, fontSize: 10, italic: true, color: MUTED, objectName: "Fix cost" });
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
  const Y = { text: "Yes", options: { align: "center", bold: true, color: HEX.dk2 } };
  const N = { text: "No", options: { align: "center", color: HEX.accent4 } };
  const PT = { text: "Partly", options: { align: "center", italic: true, color: HEX.accent3 } };
  const SC = (t, best) => ({ text: t, options: { align: "center", bold: true, color: HEX.dk2, fill: best ? { color: HEX.accent1 } : undefined } });
  const F = (t) => mono(t, { fontSize: 8.5 });
  const C = (t) => ({ text: t, options: { align: "center" } });
  booktabs(s, ["Real issue (v1)", C("Ours"), C("ChatGPT"), C("Gemini"), C("Copilot")], [
    [[F("AUD-01 "), { text: "suspended supplier paid" }], Y, Y, Y, Y],
    [[F("AUD-02 "), { text: "roles combined" }], Y, Y, PT, Y],
    [[F("AUD-03 "), { text: "revoked representative" }], Y, Y, Y, Y],
    [[F("AUD-04 "), { text: "admin pays alone" }], Y, Y, N, PT],
    [[F("AUD-05 "), { text: "last admin renounces" }], Y, N, N, N],
    [[F("AUD-06 "), { text: "zero addresses" }], Y, Y, Y, Y],
    [[F("AUD-07 "), { text: "role-registry mismatch" }], Y, N, N, Y],
    [[F("AUD-08 "), { text: "no per-NGO scoping" }], Y, N, N, N],
    [[F("AUD-09 "), { text: "guessable hashes" }], Y, N, N, N],
    [[F("AUD-13 "), { text: "order stuck (rep silent)" }], N, N, PT, N],
    [{ text: "Found (of 10)", options: { bold: true } }, SC("9", true), SC("5"), SC("5"), SC("6")],
  ].map((r) => r.map((c) => (Array.isArray(c) ? { text: c.map((x) => (x.options ? x : { text: x.text, options: {} })), options: {} } : c))),
  { x: 0.4, y: 0.88, w: 5.9, colW: [2.5, 0.8, 0.9, 0.85, 0.85], fontSize: 8.5, rowH: 0.33 });
  text(s, "Source: Ghayth Hajji's analysis, docs/LLMs_audit/ (“Partly” counts as found)", { x: 0.4, y: 5.0, w: 5.9, h: 0.25, fontSize: 8.5, italic: true, color: MUTED, objectName: "AI source" });
  await badge(s, fa.FaRobot, 6.55, 0.9, 0.5, "AI tools");
  text(s, "Same prompt, new chat, our findings not given", { x: 7.15, y: 0.9, w: 2.45, h: 0.5, fontSize: 9.5, italic: true, color: MUTED, valign: "middle", objectName: "AI protocol" });
  const m = block(s, 6.55, 1.55, 3.05, 3.65, "Conclusion (Ghayth Hajji)", "AI conclusion", "alert");
  bullets(s, [
    { b: "Together: 7 / 10.", t: "None found AUD-05, 08, 09" },
    { b: "Copilot alone:", t: "AUD-07, unique bank hash" },
    { b: "Gemini alone:", t: "AUD-13, which we missed; v2 does not handle it: known limitation" },
    { b: "ChatGPT:", t: "clearest scenarios, cleared 4 / 4 no-issue areas" },
    { b: "Takeaway:", t: "a cheap cross-check, not a substitute for tested review" },
  ], { x: m.x, y: m.y, w: m.w, h: m.h, fontSize: 10.5, paraSpaceAfter: 6 });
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
    const y = 0.98 + i * 1.15;
    await badge(s, k[i][0], 0.4, y + 0.08, 0.6, `KPI H${i + 1}`);
    text(s, k[i][1], { x: 1.15, y, w: 3.2, h: 0.45, fontSize: 20, bold: true, color: NAVY, objectName: `KPI H${i + 1} value` });
    text(s, k[i][2], { x: 1.15, y: y + 0.47, w: 3.2, h: 0.5, fontSize: 10, color: MUTED, objectName: `KPI H${i + 1} label` });
  }
  s.addChart(pres.charts.BAR, [
    { name: "v1 (before audit)", labels: ["2,500 TND flow (10 tx)", "800 TND flow (9 tx)"], values: [929391, 831628] },
    { name: "v2 (after audit)", labels: ["2,500 TND flow (10 tx)", "800 TND flow (9 tx)"], values: [955337, 857552] },
  ], {
    x: 4.5, y: 0.95, w: 5.1, h: 3.15, barDir: "col", barGrouping: "clustered", chartColors: [HEX.accent4, HEX.dk2],
    showTitle: true, title: "Gas per payment flow (+2.79 % / +3.12 %)", titleFontSize: 11, titleColor: HEX.dk2, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 9, dataLabelFormatCode: "#,##0", dataLabelColor: HEX.dk1, dataLabelFontFace: "+mn-lt",
    catAxisLabelFontSize: 9, catAxisLabelColor: HEX.accent3, catAxisLabelFontFace: "+mn-lt", valAxisHidden: true, valAxisMinVal: 0,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 9, legendFontFace: "+mn-lt", objectName: "Gas chart",
  });
  text(s, "Deployment gas (v2): AmenaRoles 724,814 · AmenaProcurement 1,218,834 · AmenaPayments 1,217,841. Rejected early request: 32,667.",
    { x: 4.5, y: 4.15, w: 5.1, h: 0.5, fontSize: 9.5, color: INK, objectName: "Deployment gas" });
  const a = block(s, 0.4, 4.5, 3.9, 0.68, "Note", "Hardhat note", "alert");
  text(s, "Hardhat has no consensus: its timings are never used as network performance.", { x: a.x, y: a.y - 0.06, w: a.w, h: 0.32, fontSize: 9, valign: "middle", objectName: "Hardhat note text" });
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
    x: 0.3, y: 0.95, w: 4.4, h: 2.85, barDir: "col", chartColors: [HEX.dk2],
    showTitle: true, title: "Median confirmation time (ms), block period 2 s", titleFontSize: 10.5, titleColor: HEX.dk2, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 10, dataLabelFormatCode: "#,##0", dataLabelColor: HEX.dk1, dataLabelFontFace: "+mn-lt",
    catAxisLabelFontSize: 9, catAxisLabelColor: HEX.accent3, catAxisLabelFontFace: "+mn-lt", valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 2400,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false, objectName: "Confirmation chart",
  });
  bullets(s, [
    { b: "Sequential:", t: "mean 1,970 ms, p95 2,069 ms" },
    { b: "Proposers", t: "blocks 1–99: 24 / 25 / 25 / 24" },
    { b: "Burst:", t: "20 tx in 1 block, all in 2,153 ms (not a throughput test)" },
  ], { x: 0.4, y: 3.9, w: 4.3, h: 1.3, fontSize: 10 });
  const phases = [
    ["4 / 4", "all running", "3/3 tx committed", PALE, NAVY],
    ["3 / 4", "NGO B stopped", "5/5 committed (one in 5,930 ms)", PALE, NAVY],
    ["2 / 4", "regulator also stopped", "halted at block #156, tx pending", GOLD, NAVY],
    ["4 / 4", "both restarted", "block #157 after 67.7 s; pending tx committed", NAVY, WHITE],
  ];
  text(s, "Fault tolerance (n = 4, quorum 3)", { x: 5.0, y: 0.95, w: 4.6, h: 0.32, fontSize: 12, bold: true, color: NAVY, objectName: "Fault title" });
  phases.forEach((p, i) => {
    const y = 1.35 + i * 0.86;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 5.0, y, w: 1.0, h: 0.72, rectRadius: 0.06, fill: { color: p[3] }, line: { type: "none" }, objectName: `Phase ${i} box` });
    text(s, p[0], { x: 5.0, y, w: 1.0, h: 0.72, fontSize: 16, bold: true, color: p[4], align: "center", valign: "middle", objectName: `Phase ${i} validators` });
    text(s, p[1], { x: 6.15, y: y + 0.04, w: 3.45, h: 0.28, fontSize: 10, italic: true, color: MUTED, objectName: `Phase ${i} action` });
    text(s, p[2], { x: 6.15, y: y + 0.32, w: 3.45, h: 0.36, fontSize: 11, bold: true, color: NAVY, objectName: `Phase ${i} result` });
  });
  text(s, "4 validators in Docker on one laptop: no inter-site latency.", { x: 5.0, y: 4.82, w: 4.6, h: 0.3, fontSize: 9.5, italic: true, color: MUTED, objectName: "Besu note" });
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
  await badge(s, fa.FaTriangleExclamation, 0.4, 0.98, 0.5, "Limits");
  const l = block(s, 1.05, 0.98, 3.95, 4.2, "Limits (stated in the report)", "Limits", "alert");
  bullets(s, [
    "4 validators on one laptop: no inter-site latency",
    "Crash faults tested, not a dishonest validator",
    "Small samples; no throughput test",
    "No per-NGO scoping (AUD-08)",
    "Order blocked if the representative never acts (AUD-13)",
    "3 of 5 contracts; one admin account for governance",
    "Oracle problem: the chain proves who confirmed, not that goods arrived",
  ], { x: l.x, y: l.y + 0.05, w: l.w, h: l.h, fontSize: 11.5, paraSpaceAfter: 7 });
  await badge(s, fa.FaRoad, 5.2, 0.98, 0.5, "Future");
  const f = block(s, 5.85, 0.98, 3.75, 4.2, "Future work", "Future", "block");
  bullets(s, [
    "Per-NGO scoping in the contracts",
    "Deadline or reassignment for a silent representative",
    "Campaign, Donation and Audit contracts",
    "Governance multisig; QBFT validator voting to admit NGOs",
    "Multi-site deployment: latency, throughput, Byzantine test",
    "Off-chain layer: salted document store, portals",
  ], { x: f.x, y: f.y + 0.05, w: f.w, h: f.h, fontSize: 11.5, paraSpaceAfter: 7 });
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
  for (let i = 0; i < 3; i++) {
    const y = 1.0 + i * 0.85;
    await badge(s, items[i][0], 0.6, y, 0.55, `Conclusion ${i + 1}`);
    text(s, items[i][1], { x: 1.35, y: y - 0.02, w: 8, h: 0.3, fontSize: 14, bold: true, color: NAVY, objectName: `Conclusion ${i + 1} title` });
    text(s, items[i][2], { x: 1.35, y: y + 0.28, w: 8, h: 0.3, fontSize: 11, color: INK, objectName: `Conclusion ${i + 1} text` });
  }
  const a = block(s, 0.6, 3.6, 8.8, 0.95, "Main message", "Main message", "alert");
  text(s, "No single organisation can produce, rewrite or block the record of how donated money is spent.", { x: a.x, y: a.y - 0.04, w: a.w, h: a.h - 0.1, fontSize: 13, bold: true, italic: true, color: NAVY, align: "center", valign: "middle", objectName: "Conclusion message" });
  text(s, "AMENA – Accountable Multi-party Endorsement Network for Aid  ·  Every dinar, traced.", { x: 0.6, y: 4.62, w: 8.8, h: 0.28, fontSize: 11, italic: true, color: MUTED, align: "center", objectName: "Conclusion name" });
  text(s, "Thank you. Questions?", { x: 0.6, y: 4.9, w: 8.8, h: 0.4, fontSize: 18, color: NAVY, align: "center", objectName: "Thanks" });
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
    navigation(s, PLAN, i);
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
