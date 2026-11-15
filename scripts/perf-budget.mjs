import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const NEXT_DIR = path.join(ROOT, ".next");
const MANIFEST_PATH = path.join(NEXT_DIR, "app-build-manifest.json");

const BUDGETS = {
  initialJsGzipKb: 170,
  largestChunkGzipKb: 75,
  initialCssGzipKb: 35
};

function readGzipKb(relPath) {
  const fullPath = path.join(NEXT_DIR, relPath);
  if (!fs.existsSync(fullPath)) return 0;
  const buf = fs.readFileSync(fullPath);
  return zlib.gzipSync(buf, { level: 9 }).length / 1024;
}

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error("Missing .next/app-build-manifest.json. Run `npm run build` first.");
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
const rootAssets = new Set([
  ...(manifest.rootMainFiles || []),
  ...((manifest.pages && manifest.pages["/layout"]) || []),
  ...((manifest.pages && manifest.pages["/page"]) || [])
]);

let totalJsGzipKb = 0;
let totalCssGzipKb = 0;
let largestJsChunk = { file: "", kb: 0 };

for (const asset of rootAssets) {
  if (typeof asset !== "string") continue;
  if (asset.endsWith(".js")) {
    const kb = readGzipKb(asset);
    totalJsGzipKb += kb;
    if (kb > largestJsChunk.kb) {
      largestJsChunk = { file: asset, kb };
    }
  } else if (asset.endsWith(".css")) {
    totalCssGzipKb += readGzipKb(asset);
  }
}

console.log(`Initial '/' JS (gzip): ${totalJsGzipKb.toFixed(1)} KB (budget <= ${BUDGETS.initialJsGzipKb} KB)`);
console.log(
  `Largest JS chunk (gzip): ${largestJsChunk.kb.toFixed(1)} KB [${largestJsChunk.file}] (budget <= ${BUDGETS.largestChunkGzipKb} KB)`
);
console.log(`Initial '/' CSS (gzip): ${totalCssGzipKb.toFixed(1)} KB (budget <= ${BUDGETS.initialCssGzipKb} KB)`);

const failures = [];
if (totalJsGzipKb > BUDGETS.initialJsGzipKb) {
  failures.push(
    `Initial JS ${totalJsGzipKb.toFixed(1)} KB exceeds ${BUDGETS.initialJsGzipKb} KB budget`
  );
}
if (largestJsChunk.kb > BUDGETS.largestChunkGzipKb) {
  failures.push(
    `Largest chunk ${largestJsChunk.file} (${largestJsChunk.kb.toFixed(1)} KB) exceeds ${BUDGETS.largestChunkGzipKb} KB budget`
  );
}
if (totalCssGzipKb > BUDGETS.initialCssGzipKb) {
  failures.push(
    `Initial CSS ${totalCssGzipKb.toFixed(1)} KB exceeds ${BUDGETS.initialCssGzipKb} KB budget`
  );
}

if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}

console.log("PASS: All bundle performance budgets met.");
