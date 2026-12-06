// Renders the slide versions of the diagrams (presentation/diagrams/*.mmd -> .png) in the slide
// palette (navy #1F2A44, orange #E8772E, Calibri). The report keeps its own copies in report/diagrams.
// Uses the Mermaid CLI installed for the report:  cd docs/report && npm install  (once), then
//   cd docs/presentation && node render-diagrams.js
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const DIR = __dirname;
const DDIR = path.join(DIR, "diagrams");
const pkg = path.join(DIR, "..", "report", "node_modules", "@mermaid-js", "mermaid-cli");
const bin = require(path.join(pkg, "package.json")).bin;
const mmdc = path.join(pkg, typeof bin === "string" ? bin : bin.mmdc);
const chrome = process.env.CHROME_PATH || ["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
if (!chrome) throw new Error("No Chrome/Edge found (set CHROME_PATH)");
const pcfg = path.join(DIR, ".puppeteer-config.json");
fs.writeFileSync(pcfg, JSON.stringify({ executablePath: chrome, args: ["--no-sandbox"] }));
for (const f of fs.readdirSync(DDIR).filter((x) => x.endsWith(".mmd"))) {
  const r = spawnSync(process.execPath, [mmdc, "-q", "-i", path.join(DDIR, f), "-o", path.join(DDIR, f.replace(/\.mmd$/, ".png")),
    "-c", path.join(DIR, "mermaid-slides.json"), "-p", pcfg, "-s", "3", "-b", "white", "-w", "1200"], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`mmdc failed on ${f}`);
  console.log(`rendered ${f}`);
}
fs.unlinkSync(pcfg);
