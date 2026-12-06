// Builds AMENA_Report.docx (and AMENA_Report.pdf through Microsoft Word, if installed) from report.md.
//   npm run build            render changed diagrams, build .docx, export .pdf
//   npm run diagrams         only render diagrams/*.mmd -> diagrams/*.png
// Markdown subset: front matter, # headings, paragraphs, **bold**, *italic*, `code`, links, lists
// (nested), GFM tables (+ "Table: caption" paragraph right after), fenced code, images
// (![caption](file.png) -> numbered figure), > blockquote (highlighted note), [[TOC]],
// <!-- pagebreak -->.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { marked } = require("marked");
const d = require("docx");

const DIR = __dirname;
const SRC = path.join(DIR, "report.md");
const OUT_DOCX = path.join(DIR, "AMENA_Report.docx");
const OUT_PDF = path.join(DIR, "AMENA_Report.pdf");
const args = process.argv.slice(2);

// ------------------------------------------------------------------ diagrams
function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return c.find((p) => p && fs.existsSync(p));
}
function renderDiagrams(force) {
  const ddir = path.join(DIR, "diagrams");
  const todo = fs.readdirSync(ddir).filter((f) => f.endsWith(".mmd")).filter((f) => {
    const png = path.join(ddir, f.replace(/\.mmd$/, ".png"));
    return force || !fs.existsSync(png) || fs.statSync(png).mtimeMs < fs.statSync(path.join(ddir, f)).mtimeMs;
  });
  if (!todo.length) return console.log("diagrams: up to date");
  const chrome = findChrome();
  if (!chrome) throw new Error("No Chrome/Edge found for Mermaid rendering (set CHROME_PATH)");
  const pcfg = path.join(DIR, ".puppeteer-config.json");
  fs.writeFileSync(pcfg, JSON.stringify({ executablePath: chrome, args: ["--no-sandbox"] }));
  const pkg = path.join(DIR, "node_modules", "@mermaid-js", "mermaid-cli");
  const bin = require(path.join(pkg, "package.json")).bin;
  const mmdc = path.join(pkg, typeof bin === "string" ? bin : bin.mmdc);
  for (const f of todo) {
    const r = spawnSync(process.execPath, [mmdc, "-q", "-i", path.join(ddir, f), "-o", path.join(ddir, f.replace(/\.mmd$/, ".png")),
      "-c", path.join(DIR, "mermaid-config.json"), "-p", pcfg, "-s", "3", "-b", "white", "-w", "1000"],
      { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`mmdc failed on ${f}`);
    console.log(`diagrams: rendered ${f}`);
  }
}

// ------------------------------------------------------------------ helpers
const FONT = "Calibri";
const MONO = "Consolas";
const ACCENT = "4A1942";             // plum, as in the slides
const GOLD = "C8577A", GOLD_TXT = "A8426A", GOLD_TINT = "F9E8EE"; // rose accent (names kept from the gold theme)
const PAGE_W = 11906, MARGIN = 1300; // A4, ~2.3 cm margins
const TEXT_W = PAGE_W - 2 * MARGIN;  // dxa
const PX_PER_DXA = 96 / 1440;
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}

// inline tokens -> runs
function inline(tokens, style = {}) {
  const out = [];
  for (const t of tokens || []) {
    switch (t.type) {
      case "strong": out.push(...inline(t.tokens, { ...style, bold: true })); break;
      case "em": out.push(...inline(t.tokens, { ...style, italics: true })); break;
      case "codespan":
        out.push(new d.TextRun({ text: decode(t.text), font: MONO, size: style.size ? style.size - 2 : 19, bold: style.bold, color: "333333" }));
        break;
      case "link":
        out.push(new d.ExternalHyperlink({ link: t.href, children: inline(t.tokens, { ...style, style: "Hyperlink" }) }));
        break;
      case "br": out.push(new d.TextRun({ break: 1 })); break;
      case "text":
        if (t.tokens && t.tokens.length) out.push(...inline(t.tokens, style));
        else out.push(new d.TextRun({ text: decode(t.text), ...style }));
        break;
      case "escape": out.push(new d.TextRun({ text: decode(t.text), ...style })); break;
      case "del": out.push(...inline(t.tokens, { ...style, strike: true })); break;
      default: out.push(new d.TextRun({ text: decode(t.raw || ""), ...style }));
    }
  }
  return out;
}

const plain = (tokens) => (tokens || []).map((t) => (t.tokens ? plain(t.tokens) : decode(t.text || t.raw || ""))).join("");

let figNo = 0, tabNo = 0, listInstance = 0;

function caption(text) {
  return new d.Paragraph({ style: "Caption", alignment: d.AlignmentType.CENTER, keepNext: false, children: [new d.TextRun(text)] });
}

function table(tok, cap) {
  const ncol = tok.header.length;
  // column widths: proportional to the longest text in each column (bounded)
  const len = tok.header.map((h, i) => {
    const all = [plain(h.tokens), ...tok.rows.map((r) => plain(r[i].tokens))];
    const longest = Math.max(...all.map((s) => s.length));
    const avg = all.reduce((a, s) => a + s.length, 0) / all.length;
    return Math.min(Math.max(avg * 0.7 + longest * 0.3, 6), 60);
  });
  const sum = len.reduce((a, b) => a + b, 0);
  const widths = len.map((l) => Math.round((l / sum) * TEXT_W));
  widths[ncol - 1] += TEXT_W - widths.reduce((a, b) => a + b, 0);
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: "D9CCD5" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const headBorders = { ...borders, top: { style: d.BorderStyle.SINGLE, size: 4, color: ACCENT }, bottom: { style: d.BorderStyle.SINGLE, size: 18, color: GOLD } };
  const cell = (tokens, i, header) => new d.TableCell({
    width: { size: widths[i], type: d.WidthType.DXA },
    borders: header ? headBorders : borders,
    shading: header ? { type: d.ShadingType.CLEAR, color: "auto", fill: ACCENT } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new d.Paragraph({ spacing: { before: 0, after: 0, line: 252 }, children: inline(tokens, header ? { size: 18, bold: true, color: "FFFFFF" } : { size: 18 }) })],
  });
  const rows = [
    new d.TableRow({ tableHeader: true, cantSplit: true, children: tok.header.map((h, i) => cell(h.tokens, i, true)) }),
    ...tok.rows.map((r) => new d.TableRow({ cantSplit: true, children: r.map((c, i) => cell(c.tokens, i, false)) })),
  ];
  const out = [];
  if (cap) out.push(new d.Paragraph({ style: "Caption", keepNext: true, children: [new d.TextRun(`Table ${++tabNo}: ${cap}`)] }));
  out.push(new d.Table({ width: { size: TEXT_W, type: d.WidthType.DXA }, columnWidths: widths, rows }));
  out.push(new d.Paragraph({ spacing: { before: 0, after: 120 }, children: [] }));
  return out;
}

function list(tok, level, out) {
  const ordered = tok.ordered;
  // an ordered list that starts after 1 (split by a code block) continues the previous numbering
  const inst = ordered ? (tok.start > 1 ? listInstance : ++listInstance) : 0;
  for (const item of tok.items) {
    let first = true;
    for (const sub of item.tokens) {
      if (sub.type === "list") { list(sub, level + 1, out); continue; }
      if (sub.type === "space") continue;
      const runs = inline(sub.tokens || [{ type: "text", text: sub.text || "" }]);
      out.push(new d.Paragraph({
        children: runs,
        spacing: { before: 0, after: 60 },
        ...(first
          ? { numbering: ordered ? { reference: "num", level, instance: inst } : { reference: "bullets", level } }
          : { indent: { left: 360 * (level + 1) } }),
      }));
      first = false;
    }
  }
}

function image(tok) {
  const file = path.join(DIR, tok.href);
  const { w, h, data } = pngSize(file);
  const maxW = TEXT_W * PX_PER_DXA, maxH = 500; // px at 96 dpi
  const k = Math.min(maxW / w, maxH / h);
  return [
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new d.ImageRun({ type: "png", data, transformation: { width: Math.round(w * k), height: Math.round(h * k) },
        altText: { title: tok.text, description: tok.text, name: path.basename(file) } })] }),
    caption(`Figure ${++figNo}: ${tok.text}`),
  ];
}

function code(tok) {
  const lines = tok.text.split("\n");
  return lines.map((l, i) => new d.Paragraph({
    keepNext: i < lines.length - 1,
    keepLines: true,
    shading: { type: d.ShadingType.CLEAR, color: "auto", fill: "F2F2F2" },
    spacing: { before: i === 0 ? 80 : 0, after: i === lines.length - 1 ? 140 : 0, line: 228 },
    indent: { left: 120, right: 120 },
    children: [new d.TextRun({ text: l || " ", font: MONO, size: 15 })],
  }));
}

function blocks(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    switch (t.type) {
      case "space": case "hr": break;
      case "heading": {
        const lvl = [null, d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3][Math.min(t.depth, 3)];
        out.push(new d.Paragraph({ heading: lvl, children: inline(t.tokens) }));
        break;
      }
      case "paragraph": {
        const txt = t.text.trim();
        if (txt === "[[TOC]]") {
          out.push(new d.Paragraph({ style: "TocHeading", children: [new d.TextRun("Contents")] }));
          out.push(new d.TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }));
          break;
        }
        if (/^Table: /.test(txt)) break; // consumed by the preceding table
        if (t.tokens.length === 1 && t.tokens[0].type === "image") { out.push(...image(t.tokens[0])); break; }
        out.push(new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, children: inline(t.tokens) }));
        break;
      }
      case "table": {
        let j = i + 1;
        while (j < tokens.length && tokens[j].type === "space") j++;
        const next = tokens[j];
        const cap = next && next.type === "paragraph" && /^Table: /.test(next.text) ? next.text.replace(/^Table: /, "").trim() : null;
        out.push(...table(t, cap));
        break;
      }
      case "list": list(t, 0, out); break;
      case "code": out.push(...code(t)); break;
      case "blockquote": {
        for (const p of t.tokens.filter((x) => x.type === "paragraph")) {
          out.push(new d.Paragraph({
            shading: { type: d.ShadingType.CLEAR, color: "auto", fill: GOLD_TINT },
            border: { left: { style: d.BorderStyle.SINGLE, size: 24, color: GOLD, space: 8 } },
            indent: { left: 200, right: 120 }, spacing: { before: 120, after: 160 },
            children: inline(p.tokens),
          }));
        }
        break;
      }
      case "html":
        if (/pagebreak/.test(t.text)) out.push(new d.Paragraph({ children: [new d.PageBreak()] }));
        break;
      default:
        console.warn(`unhandled token ${t.type}`);
    }
  }
  return out;
}

// ------------------------------------------------------------------ document
function titlePage(meta) {
  const p = (text, opts = {}, run = {}) => new d.Paragraph({ alignment: d.AlignmentType.CENTER, ...opts, children: [new d.TextRun({ text, ...run })] });
  return [
    p("", { spacing: { before: 2600 } }),
    p(meta.title, { spacing: { after: 200 } }, { size: 48, bold: true, color: ACCENT }),
    ...(meta.tagline ? [p(meta.tagline, { spacing: { after: 200 } }, { size: 30, bold: true, italics: true, color: GOLD_TXT })] : []),
    p(meta.subtitle, { spacing: { after: 600 },
      border: { bottom: { style: d.BorderStyle.SINGLE, size: 18, color: GOLD, space: 12 } } }, { size: 30, color: "404040" }),
    p("Final project report", { spacing: { after: 900 } }, { size: 26, italics: true }),
    p("Team", { spacing: { after: 60 } }, { size: 22, bold: true, color: ACCENT }),
    p(meta.team, { spacing: { after: 400 } }, { size: 24 }),
    p("Course", { spacing: { after: 60 } }, { size: 22, bold: true, color: ACCENT }),
    p(meta.course, { spacing: { after: 400 } }, { size: 24 }),
    p("Date", { spacing: { after: 60 } }, { size: 22, bold: true, color: ACCENT }),
    p(meta.date, { spacing: { after: 400 } }, { size: 24 }),
    p("Code", { spacing: { after: 60 } }, { size: 22, bold: true, color: ACCENT }),
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, children: [
      new d.ExternalHyperlink({ link: meta.github, children: [new d.TextRun({ text: meta.github, style: "Hyperlink", size: 24 })] })] }),
  ];
}

function build() {
  const raw = fs.readFileSync(SRC, "utf8").replace(/\r\n/g, "\n");
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  if (fm) for (const line of fm[1].split("\n")) { const m = line.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2]; }
  const body = fm ? raw.slice(fm[0].length) : raw;
  const content = blocks(marked.lexer(body, { gfm: true }));

  const heading = (size, before, after, color = ACCENT, rule = false) => ({
    run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, keepLines: true, ...(rule ? { border: { bottom: { style: d.BorderStyle.SINGLE, size: 12, color: GOLD, space: 4 } } } : {}) } });
  const doc = new d.Document({
    creator: "Team AMENA",
    title: `${meta.title} – ${meta.subtitle}`,
    description: "AMENA final project report",
    features: { updateFields: true },
    styles: {
      default: {
        document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { after: 120, line: 276 } } },
        heading1: heading(32, 360, 160, ACCENT, true),
        heading2: heading(26, 280, 120),
        heading3: heading(23, 220, 100, GOLD_TXT),
      },
      paragraphStyles: [
        { id: "Caption", name: "Caption", basedOn: "Normal", next: "Normal", quickFormat: true,
          run: { font: FONT, size: 18, italics: true, color: "404040" }, paragraph: { spacing: { before: 60, after: 200 } } },
        { id: "TocHeading", name: "TOC Heading", basedOn: "Normal", run: { font: FONT, size: 32, bold: true, color: ACCENT },
          paragraph: { spacing: { before: 0, after: 200 } } },
      ],
    },
    numbering: {
      config: [
        { reference: "bullets", levels: [0, 1, 2].map((level) => ({ level, format: d.LevelFormat.BULLET,
          text: ["\u2022", "\u2013", "\u25E6"][level], alignment: d.AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 280 } } } })) },
        { reference: "num", levels: [0, 1].map((level) => ({ level, format: level ? d.LevelFormat.LOWER_LETTER : d.LevelFormat.DECIMAL,
          text: `%${level + 1}.`, alignment: d.AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 300 } } } })) },
      ],
    },
    sections: [
      { properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: 1300, bottom: 1300, left: MARGIN, right: MARGIN } } },
        children: titlePage(meta) },
      { properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: 1300, bottom: 1300, left: MARGIN, right: MARGIN },
          pageNumbers: { start: 1 } } },
        headers: { default: new d.Header({ children: [new d.Paragraph({ alignment: d.AlignmentType.RIGHT,
          border: { bottom: { style: d.BorderStyle.SINGLE, size: 8, color: GOLD, space: 4 } },
          children: [new d.TextRun({ text: "AMENA – Accountable Multi-party Endorsement Network for Aid", size: 16, color: "595959" })] })] }) },
        footers: { default: new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.CENTER,
          children: [new d.TextRun({ children: [d.PageNumber.CURRENT], size: 18, bold: true, color: ACCENT })] })] }) },
        children: content },
    ],
  });
  return d.Packer.toBuffer(doc).then((buf) => {
    fs.writeFileSync(OUT_DOCX, buf);
    console.log(`docx: ${path.relative(process.cwd(), OUT_DOCX)} (${figNo} figures, ${tabNo} tables)`);
  });
}

// ------------------------------------------------------------------ PDF via Word
function exportPdf() {
  if (process.platform !== "win32") return console.log("pdf: skipped (needs Microsoft Word on Windows); export from Word or LibreOffice");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
    path.join(DIR, "export-pdf.ps1"), OUT_DOCX, OUT_PDF], { encoding: "utf8" });
  process.stdout.write(r.stdout || "");
  if (r.status !== 0) { process.stderr.write(r.stderr || ""); console.log("pdf: Word export failed; open the .docx in Word and save as PDF"); }
}

(async () => {
  renderDiagrams(args.includes("--force-diagrams"));
  if (args.includes("--diagrams-only")) return;
  await build();
  if (!args.includes("--no-pdf")) exportPdf();
})().catch((e) => { console.error(e); process.exit(1); });
