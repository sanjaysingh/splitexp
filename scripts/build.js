const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const outDir = path.join(root, "public");
const clientDir = path.join(root, "client");
const sharedDir = path.join(root, "shared");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "js"), { recursive: true });

for (const file of [
  "index.html",
  "styles.css",
  "icon.svg",
  "favicon.ico",
  "favicon-32.png",
  "apple-touch-icon.png"
]) {
  fs.copyFileSync(path.join(clientDir, file), path.join(outDir, file));
}

const shared = ["limits.js", "validation.js", "settlements.js"]
  .map((file) => fs.readFileSync(path.join(sharedDir, file), "utf8"))
  .join("\n");
fs.writeFileSync(path.join(outDir, "js", "shared.js"), shared);

for (const file of fs.readdirSync(path.join(clientDir, "js"))) {
  fs.copyFileSync(path.join(clientDir, "js", file), path.join(outDir, "js", file));
}
