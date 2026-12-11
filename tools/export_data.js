// Regenerates backend/data/travel_data.json from js/data.js (single source of truth).
// Run: node tools/export_data.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "..", "js", "data.js"), "utf8");
const ctx = {};
vm.runInNewContext(src + "\nthis.TTA_DATA = TTA_DATA;", ctx);
const out = path.join(__dirname, "..", "backend", "data", "travel_data.json");
fs.writeFileSync(out, JSON.stringify(ctx.TTA_DATA, null, 1));
console.log("Wrote", out);
