// Builds AMENA_Presentation.pptx (and .pdf through Microsoft PowerPoint, if installed).
//   cd docs/presentation && npm install && npm run build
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
  name: "AMENA",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1B1F2A", lt1: "FFFFFF", dk2: "14213D", lt2: "EEF2F8",
    accent1: "E0A526", accent2: "14213D", accent3: "5B6B8C", accent4: "9AA5BD", accent5: "D6DCE8", accent6: "3D4A66",
    hlink: "1F5FBF", folHlink: "5B6B8C",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_16x9"; // 10 x 5.625 in
pres.author = "Team AMENA";
pres.title = "AMENA – every dinar, traced";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const NAVY = C.text2, GOLD = C.accent1, PALE = C.background2, WHITE = C.background1, MUTED = C.accent3, LINE = C.accent5;

// ------------------------------------------------------------------ layouts
const FOOT = { x: 0.5, y: 5.22, w: 6, h: 0.25, fontSize: 9, color: MUTED };
pres.defineSlideMaster({
  title: "AMENA_TITLE",
  background: { color: HEX.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 1.35, w: 8.8, h: 1.1, fontSize: 54, bold: true, color: WHITE, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.6, y: 2.5, w: 8.8, h: 0.6, fontSize: 24, color: GOLD, align: "left", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "AMENA_CONTENT",
  background: { color: HEX.lt1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.28, w: 9, h: 0.75, fontSize: 28, bold: true, color: NAVY, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { text: { text: "AMENA – every dinar, traced", options: { ...FOOT } } },
  ],
  slideNumber: { x: 9.0, y: 5.22, w: 0.5, h: 0.25, fontSize: 9, color: MUTED, align: "right" },
});
pres.defineSlideMaster({
  title: "AMENA_DARK",
  background: { color: HEX.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.28, w: 9, h: 0.75, fontSize: 28, bold: true, color: WHITE, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { text: { text: "AMENA – every dinar, traced", options: { ...FOOT, color: C.accent4 } } },
  ],
  slideNumber: { x: 9.0, y: 5.22, w: 0.5, h: 0.25, fontSize: 9, color: C.accent4, align: "right" },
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
const text = (slide, t, o) => slide.addText(t, { isTextBox: true, fontSize: 14, color: C.text1, valign: "top", margin: 0, ...o });
async function badge(slide, Comp, x, y, d, name, opts = {}) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: opts.fill || GOLD }, line: { type: "none" }, objectName: name + " circle" });
  const pad = d * 0.25;
  slide.addImage({ data: await icon(Comp, opts.iconHex || HEX.dk2), x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad, objectName: name + " icon", altText: "" });
}
function card(slide, x, y, w, h, name, fill = PALE) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: { type: "none" }, objectName: name });
}
function stat(slide, x, y, w, big, label, name, o = {}) {
  text(slide, big, { x, y, w, h: 0.75, fontSize: o.size || 36, bold: true, color: o.color || NAVY, valign: "bottom", objectName: name + " value" });
  text(slide, label, { x, y: y + 0.78, w, h: o.labelH || 0.5, fontSize: 12, color: o.labelColor || MUTED, objectName: name + " label" });
}
function notes(slide, speaker, lines) { slide.addNotes(`[${speaker}]\n` + lines.join("\n")); }
const ROUA = "Roua Smida", KOUSSAY = "Koussay Ghanmi", ROOYA = "Rooya Jelassi", GHAYTH = "Ghayth Hajji";

// ------------------------------------------------------------------ slides
async function build() {
  // 1. Title ------------------------------------------------------------
  pres.addSection({ title: "Introduction" });
  let s = pres.addSlide({ masterName: "AMENA_TITLE", sectionTitle: "Introduction" });
  s.addText("AMENA", { placeholder: "title" });
  s.addText("every dinar, traced", { placeholder: "body" });
  text(s, "Federated blockchain for traceable charity donations", { x: 0.6, y: 3.15, w: 8.8, h: 0.45, fontSize: 18, color: WHITE, objectName: "Subtitle" });
  text(s, "Roua Smida  ·  Ghayth Hajji  ·  Koussay Ghanmi  ·  Rooya Jelassi", { x: 0.6, y: 4.2, w: 8.8, h: 0.35, fontSize: 14, color: WHITE, objectName: "Team" });
  text(s, "Blockchain  ·  Tunis Business School  ·  December 2026", { x: 0.6, y: 4.6, w: 8.8, h: 0.3, fontSize: 12, color: C.accent4, objectName: "Course" });
  await badge(s, fa.FaLink, 8.35, 0.6, 1.0, "Logo");
  notes(s, ROUA, [
    "Good morning. We are team AMENA: Roua, Ghayth, Koussay and Rooya.",
    "AMENA means trust in Arabic, and our motto is 'every dinar, traced'.",
    "It is a federated blockchain that traces charity donations in Tunisia, from the payment to the goods delivered.",
    "In Parts 1 and 2 the project was called 'Transparent Charity Donations'.",
  ]);

  // 2. Problem ----------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Introduction" });
  s.addText("Donors cannot see where charity money goes", { placeholder: "title" });
  const probs = [
    [fa.FaMaskFace, "Fake campaigns", "Fraudulent organisations raise money for projects that do not exist"],
    [fa.FaArrowRightArrowLeft, "Diverted funds", "Money spent on overhead or other purposes than promised"],
    [fa.FaFileInvoiceDollar, "Fake invoices", "Inflated or fictitious invoices; collusion between NGO staff and suppliers"],
    [fa.FaEyeSlash, "Weak reporting", "No standard, verifiable record of what was bought and delivered"],
  ];
  for (let i = 0; i < 4; i++) {
    const x = 0.5 + i * 2.3;
    card(s, x, 1.35, 2.1, 2.75, `Problem card ${i + 1}`);
    await badge(s, probs[i][0], x + 0.7, 1.6, 0.7, `Problem ${i + 1}`);
    text(s, probs[i][1], { x: x + 0.15, y: 2.45, w: 1.8, h: 0.4, fontSize: 16, bold: true, color: NAVY, align: "center", objectName: `Problem ${i + 1} title` });
    text(s, probs[i][2], { x: x + 0.15, y: 2.9, w: 1.8, h: 1.1, fontSize: 12, color: C.text1, align: "center", objectName: `Problem ${i + 1} text` });
  }
  text(s, [{ text: "Result: ", options: { bold: true, color: NAVY } }, { text: "low trust in the whole sector, and honest charities suffer with the dishonest ones.", options: {} }],
    { x: 0.5, y: 4.4, w: 9, h: 0.5, fontSize: 16, objectName: "Problem conclusion" });
  notes(s, ROUA, [
    "Donors rarely know whether their money reached the right organisation, whether it was spent on the promised project, and whether the goods were delivered.",
    "In Part 1 we listed the main problems: fake campaigns, diverted funds, fake or inflated invoices, often through collusion between NGO staff and suppliers, and weak reporting.",
    "The consequence is low trust, which hurts honest charities too.",
    "There are also legal constraints in Tunisia: associations law, personal data protection, and banks carry the anti-money-laundering duties. So money must stay in the banking system, and personal data must stay off a shared ledger.",
  ]);

  // 3. Solution ---------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Introduction" });
  s.addText("AMENA: a shared ledger no single organisation controls", { placeholder: "title" });
  text(s, [{ text: "A supplier is paid ", options: {} }, { text: "only after", options: { bold: true, color: NAVY } },
    { text: " an independent representative confirms the delivery.", options: {} }],
  { x: 0.5, y: 1.2, w: 9, h: 0.6, fontSize: 22, italic: true, objectName: "Rule" });
  const steps = ["Order issued", "Delivery co-signed", "Invoice verified", "Payment approved", "Bank settles"];
  for (let i = 0; i < steps.length; i++) {
    const x = 0.5 + i * 1.82;
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 2.1, w: 1.9, h: 0.75,
      fill: { color: i === 1 ? GOLD : NAVY }, line: { type: "none" }, objectName: `Step ${i + 1}` });
    text(s, steps[i], { x: x + (i ? 0.3 : 0.1), y: 2.1, w: 1.45, h: 0.75, fontSize: 12, bold: true, color: i === 1 ? NAVY : WHITE, align: "center", valign: "middle", objectName: `Step ${i + 1} label` });
  }
  text(s, "Treasurer approves; above 1,000 TND the independent controller must co-sign", { x: 5.95, y: 2.95, w: 3.5, h: 0.45, fontSize: 10, color: MUTED, align: "center", objectName: "Approval note" });
  const facts = [
    [fa.FaBuildingColumns, "No cryptocurrency", "Real TND moves through the partner bank"],
    [fa.FaUserShield, "No personal data on-chain", "Documents stay off-chain; only their hash is stored"],
    [fa.FaFileSignature, "Every step signed", "By the responsible person; final once recorded"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.5 + i * 3.05;
    await badge(s, facts[i][0], x, 3.7, 0.6, `Fact ${i + 1}`);
    text(s, facts[i][1], { x: x + 0.75, y: 3.68, w: 2.2, h: 0.35, fontSize: 14, bold: true, color: NAVY, objectName: `Fact ${i + 1} title` });
    text(s, facts[i][2], { x: x + 0.75, y: 4.03, w: 2.2, h: 0.6, fontSize: 12, color: C.text1, objectName: `Fact ${i + 1} text` });
  }
  notes(s, ROUA, [
    "AMENA is a federated, permissioned blockchain shared by the organisations that handle donated money: NGOs, the partner bank and the regulator.",
    "Our core rule: a supplier is paid only after an independent beneficiary representative confirms the delivery, and the invoice is verified.",
    "Then the treasurer approves; strictly above 1,000 TND the independent controller must co-sign too; and only the bank settles.",
    "There is no cryptocurrency: real dinars move through the bank, the chain records and enforces the steps. No personal data is on-chain, only document hashes.",
    "Honest limit: the chain proves who confirmed what and when. It cannot by itself prove the goods arrived; that is why we require independent confirmations.",
  ]);

  // 4. Business network --------------------------------------------------
  pres.addSection({ title: "Design" });
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Design" });
  s.addText("Who is in the network", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "01-network.png"), 0.5, 1.1, 9, 3.3, "Network diagram",
    "Business network: NGO A, NGO B, partner bank and regulator run validators; controller and auditor are control functions; donors, suppliers, beneficiary representatives and public are users");
  const groups = [["4 members", "run a validator and govern"], ["2 control functions", "controller before, auditor after"], ["Users", "roles, but no node"]];
  for (let i = 0; i < 3; i++) {
    text(s, [{ text: groups[i][0] + "  ", options: { bold: true, color: NAVY } }, { text: groups[i][1], options: { color: MUTED } }],
      { x: 0.5 + i * 3.05, y: 4.6, w: 2.95, h: 0.4, fontSize: 13, objectName: `Group ${i + 1}` });
  }
  notes(s, ROUA, [
    "Following the Part 1 feedback we separate the business network from the participants.",
    "Network members run a validator node and take part in governance: NGO A, NGO B, the partner bank and the regulator.",
    "Independent control functions: the controller checks before money moves (co-signs above 1,000 TND, resolves disputes); the auditor checks after and publishes attestations.",
    "Application users have roles but no node: donors, suppliers (approved by the bank), beneficiary representatives (appointed outside the NGO), and the public.",
    "Key principle: the parties who confirm a delivery are independent of the NGO, so one dishonest NGO officer cannot pay a fake supplier alone.",
  ]);

  // 5. Why federated -----------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Design" });
  s.addText("Why a federated blockchain", { placeholder: "title" });
  const cols = [
    ["Public", fa.FaGlobe, ["Anonymous participants", "All data visible to everyone", "Fees in cryptocurrency"], false],
    ["Private", fa.FaBuilding, ["One operator controls the ledger", "It can rewrite or hide records", "The trust problem remains"], false],
    ["Federated", fa.FaHandshake, ["Known, accountable members", "No single party can rewrite: 3 of 4 validators", "No fees, immediate finality"], true],
  ];
  for (let i = 0; i < 3; i++) {
    const [name, ic, items, good] = cols[i];
    const x = 0.5 + i * 3.05;
    card(s, x, 1.2, 2.9, 3.6, `${name} column`, good ? NAVY : PALE);
    await badge(s, ic, x + 0.2, 1.4, 0.6, name, good ? {} : { fill: WHITE });
    text(s, name, { x: x + 0.95, y: 1.45, w: 1.8, h: 0.5, fontSize: 20, bold: true, color: good ? WHITE : NAVY, valign: "middle", objectName: `${name} title` });
    text(s, items.map((t, k) => ({ text: (good ? "✓  " : "✗  ") + t, options: { breakLine: k < items.length - 1 } })),
      { x: x + 0.25, y: 2.3, w: 2.45, h: 2.3, fontSize: 14, color: good ? WHITE : C.text1, paraSpaceAfter: 10, objectName: `${name} points` });
  }
  notes(s, ROUA, [
    "We compared the three types of blockchain from Chapter 2.",
    "Public chains fail our constraints: participants are anonymous, data is visible to all, and fees are paid in cryptocurrency, which is unclear in Tunisian law.",
    "A private chain run by the bank or by one NGO would bring back the exact problem we want to solve: that party could alter its own records.",
    "Federated: independent organisations check each other. Identities are known, a block needs 3 of the 4 validators, there are no fees and finality is immediate.",
    "Handover: Koussay will now present the assets, the smart contracts and the consensus.",
  ]);

  // 6. Assets -----------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Design" });
  s.addText("What the ledger tracks", { placeholder: "title" });
  const assets = [
    [fa.FaClipboardList, "Purchase order", "Supplier, designated representative, amount (millimes), receipt and invoice hashes", "Issued → Accepted → Delivered"],
    [fa.FaMoneyCheckDollar, "Payment", "Amount copied from the order, approvals, bank reference hash", "Requested → Approved → Settled"],
    [fa.FaTruck, "Supplier", "Approved or suspended by the bank (SUPPLIER_ROLE)", "Approved / Suspended"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 1.2 + i * 1.18;
    card(s, 0.5, y, 5.6, 1.05, `Asset ${i + 1} card`);
    await badge(s, assets[i][0], 0.68, y + 0.2, 0.65, `Asset ${i + 1}`);
    text(s, assets[i][1], { x: 1.5, y: y + 0.1, w: 2.2, h: 0.35, fontSize: 15, bold: true, color: NAVY, objectName: `Asset ${i + 1} title` });
    text(s, assets[i][3], { x: 3.7, y: y + 0.1, w: 2.3, h: 0.35, fontSize: 11, color: MUTED, align: "right", objectName: `Asset ${i + 1} states` });
    text(s, assets[i][2], { x: 1.5, y: y + 0.47, w: 4.5, h: 0.5, fontSize: 12, objectName: `Asset ${i + 1} text` });
  }
  text(s, "Implemented", { x: 0.5, y: 4.75, w: 2, h: 0.3, fontSize: 11, bold: true, color: GOLD, objectName: "Implemented label" });
  card(s, 6.4, 1.2, 3.1, 3.4, "Design-only card", WHITE);
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 6.4, y: 1.2, w: 3.1, h: 3.4, rectRadius: 0.08, fill: { type: "none" }, line: { color: LINE, width: 1 }, objectName: "Design-only frame" });
  text(s, "Design only (target)", { x: 6.6, y: 1.35, w: 2.8, h: 0.35, fontSize: 15, bold: true, color: NAVY, objectName: "Design-only title" });
  const dsg = ["Campaign", "Donation", "Budget allocation", "Milestone", "Audit attestation"];
  text(s, dsg.map((t, k) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: k < dsg.length - 1 } })),
    { x: 6.6, y: 1.8, w: 2.8, h: 2.0, fontSize: 14, paraSpaceAfter: 6, objectName: "Design-only list" });
  text(s, "Documents stay off-chain; only their hash (SHA-256) is recorded", { x: 6.6, y: 3.85, w: 2.8, h: 0.6, fontSize: 11, italic: true, color: MUTED, objectName: "Hash note" });
  notes(s, KOUSSAY, [
    "Part 2 defined seven assets. On-chain we store only what is needed to enforce the rules; descriptive data stays off-chain behind a hash.",
    "Implemented: the purchase order, which stands for the food delivered, with its receipt and invoice evidence; the payment, whose amount is copied from the order and never typed; and the supplier, which is approved or suspended by the bank through a role.",
    "Amounts are integers in millimes: 1 TND = 1,000 millimes, so no decimals.",
    "Campaign, donation, budget allocation, milestone and audit attestation are part of the design, not of this prototype.",
  ]);

  // 7. Smart contracts --------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Design" });
  s.addText("Three smart contracts, one-way dependencies", { placeholder: "title" });
  fitImage(s, path.join(DIR, "diagrams", "contracts-simple.png"), 0.5, 1.1, 9, 2.75, "Contracts diagram",
    "Accounts call AmenaProcurement and AmenaPayments; AmenaPayments reads isPayable and getOrder from AmenaProcurement; both read roles from AmenaRoles");
  const ctr = [
    ["AmenaRoles", "Who may do what; the bank approves suppliers; independent roles stay separate"],
    ["AmenaProcurement", "Orders, delivery receipt, co-signature or dispute, invoice verification"],
    ["AmenaPayments", "Request, treasurer and controller approvals, rejection, bank settlement"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.5 + i * 3.05;
    card(s, x, 3.95, 2.9, 0.95, `Contract ${i + 1} card`);
    text(s, ctr[i][0], { x: x + 0.15, y: 4.02, w: 2.6, h: 0.3, fontSize: 14, bold: true, color: NAVY, objectName: `Contract ${i + 1} name` });
    text(s, ctr[i][1], { x: x + 0.15, y: 4.33, w: 2.6, h: 0.55, fontSize: 11, objectName: `Contract ${i + 1} text` });
  }
  notes(s, KOUSSAY, [
    "The design has five business contracts: Campaign, Donation, Procurement, Payment and Audit, plus a role registry. For the required scenario we implemented three, in Solidity 0.8.28 with OpenZeppelin.",
    "AmenaRoles is the role registry. The bank administers the supplier role, and after the audit, supplier, representative, auditor and admin roles are exclusive.",
    "AmenaProcurement handles orders, the delivery receipt, the representative's co-signature or dispute, the controller's decision, and the invoice.",
    "AmenaPayments handles the request, approvals, rejection and settlement.",
    "Dependencies go one way: Payments reads Procurement and Roles; Procurement reads Roles. All calls between contracts are read-only, so there is no reentrancy surface. Every state change emits an event: that is the audit trail.",
  ]);

  // 8. Consensus --------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Design" });
  s.addText("Consensus: QBFT with 4 validators", { placeholder: "title" });
  card(s, 0.5, 1.2, 3.6, 3.6, "Consensus stats card", NAVY);
  stat(s, 0.8, 1.3, 3.1, "4", "validators: NGO A, NGO B, partner bank, regulator", "Validators", { color: GOLD, labelColor: WHITE, size: 40 });
  stat(s, 0.8, 2.4, 3.1, "3 of 4", "signatures make a block final, no forks", "Quorum", { color: GOLD, labelColor: WHITE, size: 40 });
  stat(s, 0.8, 3.5, 3.1, "f = 1", "faulty or dishonest validator tolerated", "Tolerance", { color: GOLD, labelColor: WHITE, size: 40 });
  const cons = [
    [{ text: "Protocol", options: { bold: true, color: WHITE, fill: { color: HEX.dk2 } } }, { text: "Why not / why", options: { bold: true, color: WHITE, fill: { color: HEX.dk2 } } }],
    ["Proof of Work", "Energy, anonymous miners, needs a reward token"],
    ["Proof of Stake", "Needs a staked cryptocurrency, which AMENA excludes"],
    ["Raft", "Crash faults only: a dishonest member is not tolerated"],
    [{ text: "QBFT", options: { bold: true, color: NAVY, fill: { color: HEX.accent1 } } }, { text: "Known validators, no token, immediate finality, tolerates 1 dishonest member", options: { bold: true, fill: { color: HEX.lt2 } } }],
  ];
  s.addTable(cons, { x: 4.4, y: 1.2, w: 5.1, colW: [1.4, 3.7], fontSize: 12, color: HEX.dk1, border: { type: "solid", pt: 0.75, color: HEX.accent5 }, rowH: 0.62, valign: "middle", objectName: "Consensus comparison" });
  text(s, "Part 2 already moved from Raft to BFT: our threat model includes a dishonest member (e.g. an NGO colluding with a supplier).", { x: 4.4, y: 4.45, w: 5.1, h: 0.55, fontSize: 11, italic: true, color: MUTED, objectName: "Consensus note" });
  notes(s, KOUSSAY, [
    "We use QBFT, a Byzantine fault tolerant protocol implemented in Hyperledger Besu. Each of the 4 members runs one validator.",
    "For each block one validator proposes, in rotation; the others validate and vote. A block is final as soon as 3 of the 4 have committed it. There are no forks, so no waiting for confirmations.",
    "With n = 4 = 3f + 1, we tolerate f = 1 faulty validator, whether it crashed or is dishonest.",
    "Proof of work and proof of stake need a token and make no sense among four known organisations. Raft only tolerates crashes; a malicious leader could reorder or censor. Our threat model includes a dishonest member, so we need BFT.",
  ]);

  // 9. Framework study ---------------------------------------------------
  pres.addSection({ title: "Development" });
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Development" });
  s.addText("Framework study: why Hyperledger Besu", { placeholder: "title" });
  const H = (t, hl) => ({ text: t, options: { bold: true, color: hl ? HEX.dk2 : HEX.lt1, fill: { color: hl ? HEX.accent1 : HEX.dk2 }, align: "center" } });
  const B = (t) => ({ text: t, options: { bold: true, fill: { color: HEX.lt2 }, align: "center" } });
  const N = (t) => ({ text: t, options: { align: "center" } });
  const fw = [
    [H(""), H("Besu + QBFT", true), H("Fabric"), H("Hedera"), H("Ethereum")],
    [{ text: "Run by our members", options: { bold: true } }, B("Yes"), N("Yes"), N("No (council)"), N("No (public)")],
    [{ text: "Dishonest member", options: { bold: true } }, B("BFT"), N("Crash only (Ch. 5)"), N("aBFT, third parties"), N("Public PoS")],
    [{ text: "Finality", options: { bold: true } }, B("Immediate"), N("Immediate"), N("Immediate"), N("About 13 min")],
    [{ text: "Fees", options: { bold: true } }, B("None"), N("None"), N("HBAR"), N("ETH gas")],
    [{ text: "Language / tools", options: { bold: true } }, B("Solidity, Hardhat"), N("Go / Java, heavier"), N("Solidity"), N("Solidity, Hardhat")],
  ];
  s.addTable(fw, { x: 0.5, y: 1.15, w: 9, colW: [1.9, 1.8, 1.8, 1.75, 1.75], fontSize: 12, color: HEX.dk1, border: { type: "solid", pt: 0.75, color: HEX.accent5 }, rowH: 0.42, valign: "middle", objectName: "Framework comparison" });
  await badge(s, fa.FaFlask, 0.5, 4.0, 0.55, "Hardhat");
  text(s, [{ text: "Hardhat ", options: { bold: true, color: NAVY } }, { text: "for tests and audit: same bytecode, 127 tests, coverage, gas", options: {} }], { x: 1.15, y: 4.0, w: 3.6, h: 0.6, fontSize: 12, valign: "middle", objectName: "Hardhat note" });
  await badge(s, fa.FaServer, 5.0, 4.0, 0.55, "Besu");
  text(s, [{ text: "Besu QBFT ", options: { bold: true, color: NAVY } }, { text: "4 validators in Docker for the federated deployment", options: {} }], { x: 5.65, y: 4.0, w: 3.85, h: 0.6, fontSize: 12, valign: "middle", objectName: "Besu note" });
  text(s, "Changed since Part 2 (Fabric): result of this study. Participants, roles, assets and the 1,000 TND rule are unchanged.", { x: 0.5, y: 4.7, w: 9, h: 0.35, fontSize: 11, italic: true, color: MUTED, objectName: "Part 2 note" });
  notes(s, KOUSSAY, [
    "Part 2 chose Hyperledger Fabric. In Phase 2 we compared four platforms on the constraints from our design.",
    "Besu with QBFT is the only one that meets all hard constraints at once: run by our members, BFT, no fees, immediate finality.",
    "Fabric is a valid alternative, but the ordering services we studied in Chapter 5 tolerate crashes only, and it meant a new language and a heavier test setup. Hedera and Ethereum mainnet are public: we would not control the nodes, and both need a cryptocurrency for fees.",
    "We use Hardhat to test and audit the contracts: it runs the same bytecode as Besu. And we deployed the unchanged contracts on a real 4-validator Besu network.",
    "Handover: Rooya will now walk through the scenario and the live demo.",
  ]);

  // 10. Scenario --------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Development" });
  s.addText("Scenario: pay a supplier only after verified delivery", { placeholder: "title" });
  fitImage(s, path.join(DIAG, "05-sequence.png"), 0.4, 1.1, 6.0, 3.95, "Sequence diagram",
    "Sequence: order, acceptance, receipt, rejected early payment request, co-signature, invoice, request, treasurer and controller approvals, bank settlement");
  card(s, 6.6, 1.15, 2.9, 3.85, "Rules card");
  text(s, "2,500 TND food order", { x: 6.8, y: 1.3, w: 2.6, h: 0.35, fontSize: 15, bold: true, color: NAVY, objectName: "Rules title" });
  const rules = ["Early request rejected: OrderNotPayable", "Only the named representative co-signs", "Amount copied from the order", "Requester cannot approve", "> 1,000 TND: controller ≠ treasurer", "One payment per order; only the bank settles"];
  text(s, rules.map((t, k) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: k < rules.length - 1 } })),
    { x: 6.8, y: 1.75, w: 2.6, h: 2.5, fontSize: 12, paraSpaceAfter: 6, objectName: "Rules list" });
  text(s, "10 transactions above 1,000 TND, 9 at or below", { x: 6.8, y: 4.35, w: 2.6, h: 0.55, fontSize: 11, bold: true, color: MUTED, objectName: "Tx count" });
  notes(s, ROOYA, [
    "Our scenario: a food-parcel order of 2,500 TND, which is above 1,000 TND, so the controller must co-sign.",
    "The finance officer issues the order to a bank-approved supplier and names the beneficiary representative. The supplier accepts, delivers and records the receipt hash.",
    "Here, in red, the finance officer tries to request payment too early. The payment contract asks procurement: is this order payable? No. The call reverts with OrderNotPayable and nothing changes.",
    "The named representative co-signs; the order becomes Delivered. The supplier submits the invoice, the finance officer verifies it and requests payment; the amount is read from the order.",
    "The treasurer approves, the controller co-signs, and after the real transfer the bank settles with its bank reference hash. 10 transactions in total; 9 at or below 1,000 TND.",
  ]);

  // 11. Live demo -------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_DARK", sectionTitle: "Development" });
  s.addText("Live demo on the 4-validator Besu network", { placeholder: "title" });
  const demo = [
    [fa.FaPowerOff, "Start", "4 validators: NGO A, NGO B, bank, regulator"],
    [fa.FaUpload, "Deploy", "The same 3 contracts, unchanged"],
    [fa.FaPlay, "Run the scenario", "Rejected early request, transaction hashes, proposer of each block"],
    [fa.FaPlugCircleXmark, "Stop 1 of 4 nodes", "Transactions still commit; then restart"],
  ];
  for (let i = 0; i < 4; i++) {
    const x = 0.5 + i * 2.3;
    await badge(s, demo[i][0], x + 0.65, 1.4, 0.8, `Demo ${i + 1}`);
    text(s, `${i + 1}. ${demo[i][1]}`, { x, y: 2.4, w: 2.1, h: 0.4, fontSize: 16, bold: true, color: WHITE, align: "center", objectName: `Demo ${i + 1} title` });
    text(s, demo[i][2], { x, y: 2.85, w: 2.1, h: 0.9, fontSize: 12, color: C.accent5, align: "center", objectName: `Demo ${i + 1} text` });
  }
  text(s, [{ text: "Backup: ", options: { bold: true, color: GOLD } }, { text: "same demo on Hardhat, or the recorded Besu run (docs/results/demo-besu-output.txt)", options: { color: WHITE } }],
    { x: 0.5, y: 4.35, w: 9, h: 0.4, fontSize: 13, objectName: "Backup" });
  notes(s, ROOYA, [
    "Now the live demo, on a real Hyperledger Besu network with 4 QBFT validators, one per member, running in Docker on this laptop.",
    "We deploy the same three contracts, unchanged, and run the scenario: you will see the rejected early request, the transaction hashes, and which validator proposed each block.",
    "Then we stop one of the four nodes live and show that transactions still commit, because 3 of 4 is still a quorum. Then we restart it.",
    "Follow docs/presentation/DEMO_SCRIPT.md. If Besu fails, run the same demo on Hardhat or show the recorded run.",
    "Handover: Ghayth will present the security audit and the evaluation.",
  ]);

  // 12. Security audit ---------------------------------------------------
  pres.addSection({ title: "Evaluation" });
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Evaluation" });
  s.addText("Security audit: all known attacks blocked in v2", { placeholder: "title" });
  card(s, 0.5, 1.2, 3.3, 3.75, "Attack stats card", NAVY);
  text(s, "Unauthorised operations rejected", { x: 0.75, y: 1.35, w: 2.8, h: 0.5, fontSize: 13, color: C.accent5, objectName: "Attack label" });
  stat(s, 0.75, 1.8, 2.8, "23 / 33", "v1, before the audit (69.7 %)", "v1", { color: WHITE, labelColor: C.accent5, size: 36 });
  stat(s, 0.75, 3.15, 2.8, "33 / 33", "v2, after the fixes (100 %)", "v2", { color: GOLD, labelColor: C.accent5, size: 36 });
  text(s, "14 findings", { x: 4.1, y: 1.2, w: 2.6, h: 0.4, fontSize: 18, bold: true, color: NAVY, objectName: "Findings title" });
  const sev = [["2", "High"], ["4", "Medium"], ["3", "Low"], ["5", "Info"]];
  for (let i = 0; i < 4; i++) {
    const x = 4.1 + i * 0.68;
    card(s, x, 1.7, 0.6, 0.8, `Severity ${sev[i][1]}`, i === 0 ? GOLD : PALE);
    text(s, sev[i][0], { x, y: 1.72, w: 0.6, h: 0.45, fontSize: 20, bold: true, color: NAVY, align: "center", objectName: `Severity ${sev[i][1]} count` });
    text(s, sev[i][1], { x, y: 2.15, w: 0.6, h: 0.3, fontSize: 9, color: i === 0 ? NAVY : MUTED, align: "center", objectName: `Severity ${sev[i][1]} label` });
  }
  const fixes = ["Suspended supplier could still be paid (High)", "Roles could be combined: bank approves itself as supplier, supplier confirms own delivery (High)", "7 fixed, 2 accepted (no per-NGO scoping; salted hashes off-chain)"];
  text(s, fixes.map((t, k) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: k < fixes.length - 1 } })),
    { x: 4.1, y: 2.7, w: 2.7, h: 2.3, fontSize: 12, paraSpaceAfter: 6, objectName: "Key findings" });
  card(s, 7.0, 1.2, 2.5, 3.75, "AI tools card");
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 7.0, y: 1.2, w: 2.5, h: 3.75, rectRadius: 0.08, fill: { type: "none" }, line: { color: HEX.accent1, width: 1.5, dashType: "dash" }, objectName: "AI tools frame" });
  await badge(s, fa.FaRobot, 7.95, 1.4, 0.6, "AI tools");
  text(s, "AI tools cross-check", { x: 7.15, y: 2.1, w: 2.2, h: 0.35, fontSize: 14, bold: true, color: NAVY, align: "center", objectName: "AI tools title" });
  text(s, "ChatGPT · Gemini · Copilot on the v1 contracts", { x: 7.15, y: 2.5, w: 2.2, h: 0.6, fontSize: 11, align: "center", objectName: "AI tools text" });
  text(s, "To be completed with the AI tools comparison", { x: 7.15, y: 3.3, w: 2.2, h: 0.8, fontSize: 12, bold: true, italic: true, color: GOLD, align: "center", objectName: "AI tools placeholder" });
  notes(s, GHAYTH, [
    "We froze version 1, reviewed every function against a checklist, and reproduced each finding as an attack test before fixing anything.",
    "14 findings: 2 high, 4 medium, 3 low, 5 informational. The two high ones: a supplier suspended by the bank could still be paid, and independent roles could be combined, so the bank could approve itself as a supplier, or a supplier could confirm its own delivery.",
    "7 were fixed in version 2; 2 were accepted with a mitigation: there is no per-NGO scoping yet, and short documents must be hashed with a salt off-chain.",
    "Result: the same 33 forbidden operations: v1 rejected 23, v2 rejects all 33. The 10 that got through v1 are exactly the audit attacks.",
    "AI tools cross-check: [to be completed once the ChatGPT, Gemini and Copilot columns of AUDIT.md are filled].",
  ]);

  // 13. KPIs ------------------------------------------------------------
  s = pres.addSlide({ masterName: "AMENA_CONTENT", sectionTitle: "Evaluation" });
  s.addText("Evaluation: measured KPIs", { placeholder: "title" });
  const kpis = [
    [fa.FaListCheck, "127 / 127", "tests pass (v1: 71 / 76 on the same suite)"],
    [fa.FaMagnifyingGlassChart, "100 % · 97.5 %", "line · branch coverage"],
    [fa.FaGasPump, "955,337", "gas per 2,500 TND flow (+2.79 % for the fixes)"],
    [fa.FaArrowsSpin, "10 / 9", "transactions above / at or below 1,000 TND"],
    [fa.FaClock, "1.98 s", "median confirmation on Besu QBFT (2 s blocks)"],
    [fa.FaServer, "1 down: OK", "2 of 4 down: halts safely; recovery 67.7 s"],
  ];
  for (let i = 0; i < 6; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.5 + col * 3.05, y = 1.2 + row * 1.75;
    card(s, x, y, 2.9, 1.55, `KPI ${i + 1} card`, i >= 4 ? NAVY : PALE);
    await badge(s, kpis[i][0], x + 0.18, y + 0.2, 0.5, `KPI ${i + 1}`, i >= 4 ? {} : { fill: WHITE });
    text(s, kpis[i][1], { x: x + 0.8, y: y + 0.15, w: 2.0, h: 0.6, fontSize: 22, bold: true, color: i >= 4 ? GOLD : NAVY, valign: "middle", objectName: `KPI ${i + 1} value` });
    text(s, kpis[i][2], { x: x + 0.2, y: y + 0.85, w: 2.55, h: 0.6, fontSize: 12, color: i >= 4 ? WHITE : C.text1, objectName: `KPI ${i + 1} label` });
  }
  text(s, "Besu: 4 validators in Docker on one laptop. Hardhat timings are not used as consensus performance.", { x: 0.5, y: 4.75, w: 9, h: 0.3, fontSize: 10, italic: true, color: MUTED, objectName: "KPI note" });
  notes(s, GHAYTH, [
    "All numbers come from commands we ran; raw outputs are in docs/results.",
    "Correctness: 127 of 127 tests pass. On the 76 tests written from the specification, v1 failed 5. Coverage is 100% of lines and 97.5% of branches.",
    "Cost: on Besu gas is free, so gas measures computation. A full 2,500 TND flow costs 955,337 gas, identical on Hardhat and Besu; the security fixes added 2.79%.",
    "Process: 10 signed transactions above 1,000 TND, 9 at or below.",
    "Network, on the 4-validator Besu network: median confirmation 1.98 s over 20 transactions, about one block period, and final immediately.",
    "Fault tolerance: with 1 of 4 validators stopped, 5 of 5 transactions committed. With 2 stopped, no new block: it halts safely, nothing is lost. After restart, the next block came after 67.7 s, mostly QBFT round-change timers doubling while quorum was lost; the pending transaction then committed.",
  ]);

  // 14. Limits, future work, conclusion ------------------------------------
  pres.addSection({ title: "Conclusion" });
  s = pres.addSlide({ masterName: "AMENA_DARK", sectionTitle: "Conclusion" });
  s.addText("Limits, future work and conclusion", { placeholder: "title" });
  const lim = ["4 validators on one laptop: no inter-site latency", "Crash faults tested, not a dishonest validator", "Small samples; no throughput test", "No per-NGO scoping yet (AUD-08)"];
  const fut = ["Per-NGO scoping in the contracts", "Campaign, Donation and Audit contracts", "Governance multisig instead of one admin", "Multi-site deployment and Byzantine test"];
  await badge(s, fa.FaTriangleExclamation, 0.5, 1.2, 0.5, "Limits");
  text(s, "Limits", { x: 1.15, y: 1.2, w: 3, h: 0.5, fontSize: 18, bold: true, color: GOLD, valign: "middle", objectName: "Limits title" });
  text(s, lim.map((t, k) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: k < lim.length - 1 } })),
    { x: 0.5, y: 1.85, w: 4.3, h: 1.8, fontSize: 14, color: WHITE, paraSpaceAfter: 6, objectName: "Limits list" });
  await badge(s, fa.FaRoad, 5.2, 1.2, 0.5, "Future");
  text(s, "Future work", { x: 5.85, y: 1.2, w: 3, h: 0.5, fontSize: 18, bold: true, color: GOLD, valign: "middle", objectName: "Future title" });
  text(s, fut.map((t, k) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: k < fut.length - 1 } })),
    { x: 5.2, y: 1.85, w: 4.3, h: 1.8, fontSize: 14, color: WHITE, paraSpaceAfter: 6, objectName: "Future list" });
  card(s, 0.5, 3.9, 9, 1.0, "Conclusion card", WHITE);
  text(s, "No single organisation can produce, rewrite or block the record of how donated money is spent.", { x: 0.75, y: 3.9, w: 8.5, h: 1.0, fontSize: 18, bold: true, color: NAVY, valign: "middle", align: "center", objectName: "Conclusion" });
  notes(s, GHAYTH, [
    "Our limits, stated honestly: the four validators run on one laptop, so there is no latency between sites; we tested crash faults, not a dishonest validator; samples are small; and per-NGO scoping is not enforced yet.",
    "Future work: per-NGO scoping, the Campaign, Donation and Audit contracts, a governance multisig, and a real multi-site deployment with a Byzantine test.",
    "To conclude: AMENA enforces 'pay only after verified delivery' without cryptocurrency and without personal data on-chain, and it runs on a real federated QBFT network: final in about 2 seconds, still working with one member down.",
    "No single organisation can produce, rewrite or block the record of how donated money is spent. Thank you; we are happy to take your questions.",
  ]);

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log(`pptx: ${path.relative(process.cwd(), OUT)}`);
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
